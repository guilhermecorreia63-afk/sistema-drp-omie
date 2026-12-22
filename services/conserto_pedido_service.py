# -*- coding: utf-8 -*-
"""
services/conserto_pedido_service.py
Rotina de Conserto de Pedido - Itens em Falta (Módulo 2, Aba 4).
Fluxo: entrada -> validação -> prévia -> confirmação -> execução -> verificação -> relatório/auditoria.
"""

import json
import os
import re
import time
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

import requests
import database as db


OMIE_BASE = "https://app.omie.com.br/api/v1"

DEFAULT_CONFIG = {
    "cliente_baixa_ncodcli": "1854959029",
    "cliente_baixa_nome": "EDICOES SHALOM",
    "codigo_cenario_impostos": "1818512707",
    "cfop": "5.927",
    "categoria": "1.01.01",
    "texto_obs": "baixa de estoque, ajuste não temos em estoque",
    "tipo_frete": "0",
    "valor_frete": "0",
    "valor_unitario_modo": "preco_cadastro",
    "prefixo_ccodintrem": "BXEST",
}


def _credenciais_matriz() -> Tuple[str, str]:
    ak = (os.getenv("APP_KEY_MATRIZ") or os.getenv("APP_KEY") or "").strip()
    as_ = (os.getenv("APP_SECRET_MATRIZ") or os.getenv("APP_SECRET") or "").strip()
    return ak, as_


def _traduzir_erro_omie(raw_err: str) -> str:
    import unicodedata
    txt = str(raw_err or "").strip()
    up = unicodedata.normalize("NFKD", txt).encode("ASCII", "ignore").decode("ASCII").upper()
    if "CONFIGURE O CODIGO DO CENARIO" in up or "DECISAO MANUAL" in up or "NAO ENCONTRADO" in up:
        return txt
    if "REDUNDANT" in up or "CONSUMO REDUNDANTE" in up:
        return "A API do Omie bloqueou a repetição imediata desta mesma chamada (aguarde 1 minuto)."
    if "FATURAD" in up:
        return "O pedido já está faturado e não aceita alterações ou exclusões de itens."
    if "CANCELAD" in up:
        return "O pedido está cancelado e não pode ser alterado."
    if "PERMISS" in up or "AUTORIZ" in up:
        return "O usuário/chave da API não possui permissão para faturar ou concluir esta operação no Omie."
    if "CENARIO" in up or "IMPOSTO" in up:
        return "Cenário fiscal inválido ou não configurado. Verifique o código do cenário na configuração da aba."
    if "REJEICAO 176" in up or "IE EM BRANCO" in up:
        return "Inscrição Estadual do local de entrega em branco para contribuinte (Rejeição SEFAZ 176)."
    if "REJEICAO 971" in up:
        return "Inscrição Estadual de outro estado no local de entrega (Rejeição SEFAZ 971)."
    if "CONCLUID" in up:
        return "A remessa já foi concluída anteriormente e não pode ser concluída novamente."
    if "ESTOQUE" in up and "INSUFICIENTE" in up:
        return "Saldo de estoque insuficiente no Omie para concluir esta movimentação."
    if "TIMEOUT" in up or "READ TIMED OUT" in up:
        return "Tempo limite excedido ao comunicar com o Omie. Verifique antes de tentar novamente para evitar duplicidade."
    # Limpar detalhes técnicos de faultstring mantendo frase legível
    m = re.search(r'"faultstring"\s*:\s*"([^"]+)"', txt)
    if m:
        return re.sub(r"^ERROR:\s*", "", m.group(1)).strip()
    return "Não foi possível concluir a operação no Omie. Verifique os dados e tente novamente."


def _omie_call(servico: str, call: str, param: Dict[str, Any], timeout: int = 30) -> Dict[str, Any]:
    ak, as_ = _credenciais_matriz()
    if not ak or not as_:
        raise RuntimeError("Credenciais APP_KEY_MATRIZ / APP_SECRET_MATRIZ não configuradas no backend.")
    url = f"{OMIE_BASE}/{servico.lstrip('/')}"
    payload = {"call": call, "app_key": ak, "app_secret": as_, "param": [param]}
    resp = requests.post(
        url,
        json=payload,
        headers={"Content-Type": "application/json", "User-Agent": "DRP-Omie/1.0"},
        timeout=timeout,
    )
    if resp.status_code >= 400:
        raise RuntimeError(resp.text or f"HTTP {resp.status_code}")
    data = resp.json()
    if isinstance(data, dict) and data.get("faultstring"):
        raise RuntimeError(json.dumps(data, ensure_ascii=False))
    return data


def _df_records(df: Any) -> List[Dict[str, Any]]:
    if df is None:
        return []
    if hasattr(df, "to_dict"):
        return df.to_dict(orient="records")
    if isinstance(df, list):
        return [dict(x) for x in df]
    return []


def obter_config() -> Dict[str, str]:
    cfg = dict(DEFAULT_CONFIG)
    try:
        df = db.executar_query("SELECT chave, valor FROM conserto_pedido_config")
        for r in _df_records(df):
            k = str(r.get("chave") or "").strip()
            v = str(r.get("valor") or "").strip()
            if k in cfg and v != "":
                cfg[k] = v
    except Exception:
        pass
    return cfg


def salvar_config(novos: Dict[str, Any]) -> Dict[str, str]:
    agora = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    cfg = obter_config()
    for k in DEFAULT_CONFIG:
        if k in novos and novos[k] is not None:
            val = str(novos[k]).strip()
            cfg[k] = val
            db.executar_query(
                """
                INSERT INTO conserto_pedido_config (chave, valor, atualizado_em)
                VALUES (:k, :v, :dt)
                ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em
                """,
                {"k": k, "v": val, "dt": agora},
                is_select=False,
            )
    return cfg


def resolver_cliente_edicoes_shalom(nome: str = "EDICOES SHALOM") -> Dict[str, Any]:
    res = _omie_call(
        "geral/clientes/",
        "ListarClientes",
        {"pagina": 1, "registros_por_pagina": 10, "clientesFiltro": {"razao_social": nome}},
    )
    cads = res.get("clientes_cadastro") or []
    if not cads:
        raise ValueError(f"Cliente '{nome}' não encontrado no cadastro do Omie.")
    cli = cads[0]
    return {
        "nCodCli": str(cli.get("codigo_cliente_omie") or ""),
        "razao_social": str(cli.get("razao_social") or nome),
        "cnpj_cpf": str(cli.get("cnpj_cpf") or ""),
    }


def _resolver_vendedor(cod_vend: Any) -> Tuple[str, str]:
    if not cod_vend:
        return "Atendente", ""
    try:
        cod_int = int(cod_vend)
    except Exception:
        return "Atendente", ""
    try:
        for pag in (1, 2):
            res = _omie_call("geral/vendedores/", "ListarVendedores", {"pagina": pag, "registros_por_pagina": 50})
            for v in res.get("cadastro") or []:
                if int(v.get("codigo") or 0) == cod_int:
                    return str(v.get("nome") or "Atendente").strip(), str(v.get("email") or "").strip()
            if pag >= int(res.get("total_de_paginas") or 1):
                break
    except Exception:
        pass
    return "Atendente", ""


def _resolver_cliente_nome(cod_cli: Any) -> str:
    if not cod_cli:
        return "Cliente"
    try:
        res = _omie_call("geral/clientes/", "ConsultarCliente", {"codigo_cliente_omie": int(cod_cli)})
        return str(res.get("nome_fantasia") or res.get("razao_social") or "Cliente").strip()
    except Exception:
        return "Cliente"


def _consultar_estoque_produto(cod_prod: int, cod_local: int) -> Dict[str, Any]:
    hoje = datetime.now().strftime("%d/%m/%Y")
    res = _omie_call("estoque/resumo/", "ObterEstoqueProduto", {"nIdProduto": int(cod_prod), "dDia": hoje})
    if int(res.get("nIdProduto") or 0) == 0 and not res.get("cCodigo"):
        raise ValueError("Produto inativo ou excluído no Omie (não encontrado na consulta de estoque).")
    lista = res.get("listaEstoque") or []
    local_sel = None
    for loc in lista:
        if cod_local and int(loc.get("nIdlocal") or 0) == int(cod_local):
            local_sel = loc
            break
    if local_sel is None and lista:
        local_sel = lista[0]
    if local_sel is None:
        return {"fisico": 0.0, "reservado": 0.0, "nSaldo": 0.0, "nCMC": 0.0, "nPrecoUnitario": 0.0, "local_desc": ""}
    return {
        "fisico": float(local_sel.get("fisico") or 0.0),
        "reservado": float(local_sel.get("reservado") or 0.0),
        "nSaldo": float(local_sel.get("nSaldo") or 0.0),
        "nCMC": float(local_sel.get("nCMC") or 0.0),
        "nPrecoUnitario": float(local_sel.get("nPrecoUnitario") or 0.0),
        "local_desc": str(local_sel.get("cDescricaoLocal") or ""),
    }


def _verificar_kit(cod_prod: int, desc: str) -> bool:
    try:
        prod = _omie_call("geral/produtos/", "ConsultarProduto", {"codigo_produto": int(cod_prod)})
        tipo = str(prod.get("tipoItem") or "").strip().upper()
        if tipo in ("KIT", "K"):
            return True
        if prod.get("componentes_kit"):
            return True
    except Exception:
        pass
    return False


def _gerar_texto_atendente(
    vendedor_nome: str,
    numero_pedido: str,
    cliente_nome: str,
    itens_resumo: List[Dict[str, Any]],
    total_depois: float,
    itens_restantes: List[str],
) -> str:
    primeiro_nome = (vendedor_nome or "Atendente").split()[0]
    if len(itens_resumo) == 1:
        it = itens_resumo[0]
        faltas_str = f"{it['codigo']} - {it['descricao']}, {int(it['qtd_faltante'])} un."
        if it["acao_pedido"] == "excluir":
            acao_str = "retirei o item"
        else:
            acao_str = f"reduzi de {int(it['qtd_pedido'])} para {int(it['nova_qtd'])}"
    else:
        partes_f = [f"{it['codigo']} - {it['descricao']} ({int(it['qtd_faltante'])} un)" for it in itens_resumo]
        partes_a = [
            f"{it['codigo']}: retirei" if it["acao_pedido"] == "excluir" else f"{it['codigo']}: de {int(it['qtd_pedido'])} para {int(it['nova_qtd'])}"
            for it in itens_resumo
        ]
        faltas_str = "; ".join(partes_f)
        acao_str = "; ".join(partes_a)

    total_fmt = f"{total_depois:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    msg = (
        f"Olá, {primeiro_nome}! Tudo bem?\n"
        f"No pedido {numero_pedido} ({cliente_nome}) não temos fisicamente em estoque: {faltas_str}\n"
        f"Já ajustei o pedido ({acao_str}). Novo total: R$ {total_fmt}. As parcelas foram refeitas.\n"
        f"Se o cliente ainda quiser o item, me avise para tratarmos reposição ou substituição."
    )

    if itens_restantes:
        msg += "\n\nItens que continuam no pedido:\n- " + "\n- ".join(itens_restantes)
    return msg


def consultar_pedido_resumo(numero_pedido: str) -> Dict[str, Any]:
    num = str(numero_pedido or "").strip()
    if not num:
        raise ValueError("Informe o número do pedido.")
    res = _omie_call("produtos/pedido/", "ConsultarPedido", {"numero_pedido": num})
    pv = res.get("pedido_venda_produto") or {}
    cab = pv.get("cabecalho") or {}
    if not cab.get("codigo_pedido"):
        raise ValueError(f"Pedido {num} não encontrado no Omie.")
    inf_cad = pv.get("infoCadastro") or {}
    if str(inf_cad.get("faturado") or "N").upper() == "S":
        raise ValueError(f"Pedido {num} já está faturado e não aceita ajustes.")
    if str(inf_cad.get("cancelado") or "N").upper() == "S":
        raise ValueError(f"Pedido {num} está cancelado e não pode ser ajustado.")

    inf_adic = pv.get("informacoes_adicionais") or {}
    vendedor_nome, vendedor_email = _resolver_vendedor(inf_adic.get("codVend"))
    cliente_nome = _resolver_cliente_nome(cab.get("codigo_cliente"))
    itens = []
    for d in pv.get("det") or []:
        p = d.get("produto") or {}
        itens.append({
            "codigo_produto": str(p.get("codigo") or "").strip(),
            "descricao": str(p.get("descricao") or "").strip(),
            "quantidade": float(p.get("quantidade") or 0),
            "valor_unitario": float(p.get("valor_unitario") or 0),
            "valor_total": float(p.get("valor_total") or 0),
        })
    return {
        "numero_pedido": str(cab.get("numero_pedido") or num),
        "cliente_nome": cliente_nome,
        "vendedor_nome": vendedor_nome,
        "vendedor_email": vendedor_email,
        "etapa": str(cab.get("etapa") or ""),
        "total_pedido": float((pv.get("total_pedido") or {}).get("valor_total_pedido") or 0.0),
        "itens": itens,
    }


def preparar_previa(payload: Dict[str, Any]) -> Dict[str, Any]:
    num_ped = str(payload.get("numero_pedido") or "").strip()
    itens_in = payload.get("itens_em_falta") or []
    acao_remessa = str(payload.get("acao_remessa") or "gravar").strip().lower()
    if acao_remessa not in ("gravar", "concluir"):
        acao_remessa = "gravar"

    if not num_ped:
        raise ValueError("Informe o número do pedido.")
    if not itens_in or not isinstance(itens_in, list):
        raise ValueError("Informe pelo menos um item em falta.")

    cfg = obter_config()
    if isinstance(payload.get("config"), dict):
        for k, v in payload["config"].items():
            if k in cfg and v is not None and str(v).strip() != "":
                cfg[k] = str(v).strip()

    # 1. ConsultarPedido
    res_pv = _omie_call("produtos/pedido/", "ConsultarPedido", {"numero_pedido": num_ped})
    pv = res_pv.get("pedido_venda_produto") or {}
    cab = pv.get("cabecalho") or {}
    cod_ped = int(cab.get("codigo_pedido") or 0)
    if not cod_ped:
        raise ValueError(f"Pedido {num_ped} não encontrado no Omie.")

    inf_cad = pv.get("infoCadastro") or {}
    if str(inf_cad.get("faturado") or "N").upper() == "S":
        raise ValueError(f"Pedido {num_ped} já está faturado. Pedidos faturados não aceitam alterar ou excluir itens.")
    if str(inf_cad.get("cancelado") or "N").upper() == "S":
        raise ValueError(f"Pedido {num_ped} está cancelado.")

    inf_adic = pv.get("informacoes_adicionais") or {}
    vendedor_nome, vendedor_email = _resolver_vendedor(inf_adic.get("codVend"))
    cliente_nome = _resolver_cliente_nome(cab.get("codigo_cliente"))
    total_antes = float((pv.get("total_pedido") or {}).get("valor_total_pedido") or 0.0)
    parcelas_antes = (pv.get("lista_parcelas") or {}).get("parcela") or []
    det_list = pv.get("det") or []

    # Mapear det por codigo de exibicao
    det_by_sku = {}
    for d in det_list:
        p = d.get("produto") or {}
        sku_k = str(p.get("codigo") or "").strip().upper()
        if sku_k:
            det_by_sku[sku_k] = d

    itens_previa = []
    itens_remessa = []
    reducao_total_est = 0.0
    avisos = []
    skus_afetados = set()

    for idx_in, it_req in enumerate(itens_in, 1):
        sku = str(it_req.get("codigo_produto") or "").strip().upper()
        if not sku:
            raise ValueError(f"Item #{idx_in}: código do produto não informado.")
        if sku in skus_afetados:
            raise ValueError(f"Produto {sku} informado mais de uma vez na mesma solicitação.")
        skus_afetados.add(sku)

        d = det_by_sku.get(sku)
        if not d:
            raise ValueError(f"Produto {sku} não encontrado nos itens do pedido {num_ped}.")

        ide = d.get("ide") or {}
        prod = d.get("produto") or {}
        inf_it = d.get("inf_adic") or {}

        cod_item = int(ide.get("codigo_item") or 0)
        cod_prod = int(prod.get("codigo_produto") or 0)
        desc_prod = str(prod.get("descricao") or "").strip()
        q_ped = float(prod.get("quantidade") or 0)
        v_unit_ped = float(prod.get("valor_unitario") or 0)
        v_tot_item = float(prod.get("valor_total") or 0)
        local_est = int(inf_it.get("codigo_local_estoque") or 0)

        if _verificar_kit(cod_prod, desc_prod):
            raise ValueError(f"O produto {sku} ({desc_prod}) é um kit ou componente de kit. Decisão manual necessária antes de prosseguir.")

        f_real_raw = it_req.get("estoque_fisico_real")
        f_real = float(f_real_raw) if (f_real_raw is not None and str(f_real_raw).strip() != "") else None
        zerar_exc = bool(it_req.get("zerar_excedente", False))

        if f_real is not None:
            if f_real < 0:
                raise ValueError(f"Produto {sku}: estoque físico real não pode ser negativo.")
            qtd_faltante = max(q_ped - f_real, 0.0)
        else:
            qtd_faltante = float(it_req.get("qtd_faltante") or 0)

        if qtd_faltante <= 0 or qtd_faltante > q_ped:
            raise ValueError(
                f"Produto {sku}: quantidade faltante ({qtd_faltante:g}) deve ser maior que zero e menor ou igual à quantidade do pedido ({q_ped:g})."
            )

        est = _consultar_estoque_produto(cod_prod, local_est)
        s_sis = est["nSaldo"] if est["reservado"] > 0 else est["fisico"]

        if f_real is not None:
            divergencia = s_sis - f_real
        else:
            divergencia = None

        if zerar_exc:
            if f_real is None:
                raise ValueError(f"Produto {sku}: informe o estoque físico real para usar 'zerar excedente'.")
            qtd_baixa = max(divergencia, 0.0)
            if divergencia <= 0:
                avisos.append(f"{sku}: divergência ({divergencia:g}) <= 0; nenhuma remessa será gerada para este item.")
        else:
            qtd_baixa = qtd_faltante

        acao_ped = "excluir" if abs(qtd_faltante - q_ped) < 1e-6 else "reduzir"
        nova_qtd = 0.0 if acao_ped == "excluir" else (q_ped - qtd_faltante)
        if q_ped > 0:
            reducao_total_est += (v_tot_item * (qtd_faltante / q_ped))

        val_unit_rem = est["nPrecoUnitario"] if cfg["valor_unitario_modo"] == "preco_cadastro" else est["nCMC"]
        if val_unit_rem <= 0:
            val_unit_rem = v_unit_ped

        saldo_depois = max(s_sis - qtd_baixa, 0.0)

        itens_previa.append({
            "codigo": sku,
            "descricao": desc_prod,
            "qtd_pedido": q_ped,
            "qtd_faltante": qtd_faltante,
            "estoque_fisico_real": f_real,
            "saldo_sistema_antes": s_sis,
            "qtd_baixa": qtd_baixa,
            "saldo_sistema_depois": saldo_depois,
            "zerar_excedente": zerar_exc,
            "acao_pedido": acao_ped,
            "nova_qtd": nova_qtd,
            "local_descricao": est["local_desc"] or "Padrão",
            # Dados internos usados apenas pelo backend na execução
            "_codigo_item": cod_item,
            "_codigo_produto": cod_prod,
            "_local_estoque": local_est,
            "_valor_unitario_remessa": round(val_unit_rem, 2),
        })

        if qtd_baixa > 0:
            itens_remessa.append({
                "codigo": sku,
                "descricao": desc_prod,
                "qtd_baixa": qtd_baixa,
                "valor_unitario": round(val_unit_rem, 2),
                "_codigo_produto": cod_prod,
                "_local_estoque": local_est,
            })

    if itens_remessa and not str(cfg.get("codigo_cenario_impostos") or "").strip():
        avisos.append("Atenção: o Código do Cenário Fiscal (baixa de estoque 5.927) ainda não foi configurado nos parâmetros da aba.")

    total_depois_est = round(max(total_antes - reducao_total_est, 0.0), 2)

    itens_restantes = []
    for d in det_list:
        p = d.get("produto") or {}
        sku_d = str(p.get("codigo") or "").strip().upper()
        desc_d = str(p.get("descricao") or "").strip()
        q_d = float(p.get("quantidade") or 0)
        match_it = next((x for x in itens_previa if x["codigo"] == sku_d), None)
        if not match_it:
            itens_restantes.append(f"{sku_d} - {desc_d} ({int(q_d)} un)")
        elif match_it["acao_pedido"] == "reduzir":
            itens_restantes.append(f"{sku_d} - {desc_d} ({int(match_it['nova_qtd'])} un)")

    has_reducao = any(x["acao_pedido"] == "reduzir" for x in itens_previa)
    mensagem = _gerar_texto_atendente(
        vendedor_nome, str(cab.get("numero_pedido") or num_ped), cliente_nome,
        itens_previa, total_depois_est, itens_restantes if has_reducao else []
    )

    hoje_br = datetime.now().strftime("%d/%m/%Y")
    remessa_resumo = {
        "destinatario": cfg["cliente_baixa_nome"],
        "cfop": cfg["cfop"],
        "cenario_impostos": cfg["codigo_cenario_impostos"] or "(não configurado)",
        "categoria": f"{cfg['categoria']} (Receitas Comercial)",
        "frete": f"CIF ({cfg['tipo_frete']}) - R$ {float(cfg['valor_frete'] or 0):.2f}",
        "previsao": hoje_br,
        "observacao": cfg["texto_obs"],
        "itens": [{"codigo": x["codigo"], "descricao": x["descricao"], "qtd": x["qtd_baixa"], "valor_unitario": x["valor_unitario"]} for x in itens_remessa],
    }

    return {
        "sucesso": True,
        "pedido": {
            "numero_pedido": str(cab.get("numero_pedido") or num_ped),
            "cliente_nome": cliente_nome,
            "vendedor_nome": vendedor_nome,
            "vendedor_email": vendedor_email,
            "etapa": str(cab.get("etapa") or ""),
            "qtd_itens_antes": len(det_list),
            "total_antes": total_antes,
            "total_depois_estimado": total_depois_est,
            "_codigo_pedido": cod_ped,
            "_parcelas_antes": parcelas_antes,
        },
        "itens": itens_previa,
        "remessa": remessa_resumo,
        "acao_remessa": acao_remessa,
        "mensagem_sugerida": mensagem,
        "avisos": avisos,
        "_exec_ctx": {
            "codigo_pedido": cod_ped,
            "numero_pedido": str(cab.get("numero_pedido") or num_ped),
            "cliente_nome": cliente_nome,
            "vendedor_nome": vendedor_nome,
            "vendedor_email": vendedor_email,
            "total_antes": total_antes,
            "qtd_itens_antes": len(det_list),
            "parcelas_antes": parcelas_antes,
            "itens_previa": itens_previa,
            "itens_remessa": itens_remessa,
            "itens_restantes": itens_restantes if has_reducao else [],
            "config": cfg,
        },
    }


def _incluir_e_tratar_remessa(
    exec_ctx: Dict[str, Any],
    acao_remessa: str,
    ccod_int_anterior: str = "",
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    cfg = exec_ctx["config"]
    itens_rem = exec_ctx["itens_remessa"]
    if not itens_rem:
        return {"status": "pulado", "motivo": "Sem quantidade para baixar em remessa."}, {}

    cenario = str(cfg.get("codigo_cenario_impostos") or "").strip()
    if not cenario:
        raise ValueError("Configure o Código do Cenário Fiscal (baixa de estoque 5.927) antes de gerar a remessa.")

    num_ped = exec_ctx["numero_pedido"]
    prefixo = str(cfg.get("prefixo_ccodintrem") or "BXEST").strip() or "BXEST"
    n_cod_rem = 0
    num_remessa = ""
    c_cod_int_rem = ""
    raw_rem = {}

    # Em retentativa, verificar se o cCodIntRem anterior já foi criado no Omie para não duplicar
    if ccod_int_anterior:
        try:
            cons = _omie_call("produtos/remessa/", "ConsultarRemessa", {"cCodIntRem": ccod_int_anterior})
            cab_c = cons.get("cabec") or {}
            if cab_c.get("nCodRem"):
                n_cod_rem = int(cab_c["nCodRem"])
                num_remessa = str(cab_c.get("cNumRem") or "")
                c_cod_int_rem = ccod_int_anterior
                raw_rem = cons
        except Exception:
            pass

    if not n_cod_rem:
        c_cod_int_rem = f"{prefixo}-{num_ped}-{datetime.now().strftime('%Y%m%d%H%M%S')}"
        hoje_br = datetime.now().strftime("%d/%m/%Y")
        prods_payload = []
        for idx, it in enumerate(itens_rem, 1):
            prods_payload.append({
                "cCodItInt": str(idx),
                "nCodProd": int(it["_codigo_produto"]),
                "cCFOP": str(cfg.get("cfop") or "5.927"),
                "nQtde": int(it["qtd_baixa"]) if float(it["qtd_baixa"]).is_integer() else float(it["qtd_baixa"]),
                "nValUnit": float(it["valor_unitario"]),
                "infAdicItem": {
                    "codigo_cenario_impostos_item": int(cenario) if cenario.isdigit() else cenario,
                    "cInfItemNF": str(cfg.get("texto_obs") or "baixa de estoque, ajuste não temos em estoque"),
                },
                "codigo_local_estoque": int(it["_local_estoque"]),
            })

        rem_param = {
            "cabec": {
                "cCodIntRem": c_cod_int_rem,
                "nCodCli": int(cfg["cliente_baixa_ncodcli"]),
                "dPrevisao": hoje_br,
                "codigo_cenario_impostos": int(cenario) if cenario.isdigit() else cenario,
            },
            "frete": {
                "cTpFrete": str(cfg.get("tipo_frete") or "0"),
                "nValFrete": float(cfg.get("valor_frete") or 0),
            },
            "infAdic": {
                "cCodCateg": str(cfg.get("categoria") or "1.01.01"),
                "cDadosAdic": str(cfg.get("texto_obs") or "baixa de estoque, ajuste não temos em estoque"),
            },
            "obs": {
                "cObs": str(cfg.get("texto_obs") or "baixa de estoque, ajuste não temos em estoque"),
            },
            "produtos": prods_payload,
        }
        raw_rem = _omie_call("produtos/remessa/", "IncluirRemessa", rem_param, timeout=45)
        n_cod_rem = int(raw_rem.get("nCodRem") or 0)
        num_remessa = str(raw_rem.get("cNumRem") or "")

    situacao_rem = "gravada"
    nfe_status = ""

    if n_cod_rem and acao_remessa == "concluir":
        raw_conc = _omie_call("produtos/remessafat/", "ConcluirRemessa", {"nCodRem": n_cod_rem}, timeout=60)
        raw_rem["conclusao"] = raw_conc
        situacao_rem = "concluida"
        try:
            st_rem = _omie_call("produtos/remessa/", "StatusRemessa", {"nCodRem": n_cod_rem}, timeout=30)
            raw_rem["status_nfe"] = st_rem
            nfe_status = str(st_rem.get("cStatusNFe") or st_rem.get("cDesStatus") or "Concluída").strip()
        except Exception as e_st:
            nfe_status = _traduzir_erro_omie(str(e_st))
    elif n_cod_rem:
        try:
            conf = _omie_call("produtos/remessafat/", "ConferirRemessa", {"nCodRem": n_cod_rem}, timeout=30)
            raw_rem["conferencia"] = conf
            situacao_rem = "conferida"
        except Exception:
            situacao_rem = "gravada"

    return {
        "status": "ok",
        "cCodIntRem": c_cod_int_rem,
        "nCodRem": n_cod_rem,
        "numero_remessa": num_remessa,
        "situacao_remessa": situacao_rem,
        "nfe_status": nfe_status,
    }, raw_rem


def _gravar_auditoria(
    usuario: str,
    exec_ctx: Dict[str, Any],
    total_depois: float,
    parcelas_depois: List[Any],
    rem_info: Dict[str, Any],
    passos: List[Dict[str, Any]],
    mensagem_texto: str,
    mensagem_canal: str = "",
) -> int:
    agora = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    itens_clean = [
        {
            "codigo": x["codigo"],
            "descricao": x["descricao"],
            "qtd_pedido": x["qtd_pedido"],
            "qtd_faltante": x["qtd_faltante"],
            "nova_qtd": x["nova_qtd"],
            "qtd_baixa": x["qtd_baixa"],
            "acao_pedido": x["acao_pedido"],
        }
        for x in exec_ctx["itens_previa"]
    ]
    db.executar_query(
        """
        INSERT INTO conserto_pedido_auditoria (
            usuario, criado_em, numero_pedido, codigo_pedido, cliente_nome, vendedor_nome,
            itens_json, total_antes, total_depois, parcelas_antes_json, parcelas_depois_json,
            ccod_int_rem, ncod_rem, numero_remessa, situacao_remessa, nfe_status,
            passos_json, mensagem_texto, mensagem_canal
        ) VALUES (
            :usr, :dt, :num_ped, :cod_ped, :cli, :vend,
            :itens, :tot_a, :tot_d, :parc_a, :parc_d,
            :ccod_int, :ncod_rem, :num_rem, :sit_rem, :nfe_st,
            :passos, :msg, :canal
        )
        """,
        {
            "usr": usuario or "admin",
            "dt": agora,
            "num_ped": exec_ctx["numero_pedido"],
            "cod_ped": exec_ctx["codigo_pedido"],
            "cli": exec_ctx["cliente_nome"],
            "vend": exec_ctx["vendedor_nome"],
            "itens": json.dumps(itens_clean, ensure_ascii=False),
            "tot_a": exec_ctx["total_antes"],
            "tot_d": total_depois,
            "parc_a": json.dumps(exec_ctx["parcelas_antes"], ensure_ascii=False),
            "parc_d": json.dumps(parcelas_depois, ensure_ascii=False),
            "ccod_int": rem_info.get("cCodIntRem", ""),
            "ncod_rem": rem_info.get("nCodRem", 0),
            "num_rem": rem_info.get("numero_remessa", ""),
            "sit_rem": rem_info.get("situacao_remessa", rem_info.get("status", "")),
            "nfe_st": rem_info.get("nfe_status", ""),
            "passos": json.dumps(passos, ensure_ascii=False),
            "msg": mensagem_texto,
            "canal": mensagem_canal,
        },
        is_select=False,
    )
    df_id = db.executar_query("SELECT MAX(id) AS ultimo_id FROM conserto_pedido_auditoria")
    recs = _df_records(df_id)
    return int(recs[0]["ultimo_id"]) if recs and recs[0].get("ultimo_id") else 0


def executar_conserto(payload: Dict[str, Any], usuario: str = "admin") -> Dict[str, Any]:
    if not payload.get("confirmado"):
        raise ValueError("Execução bloqueada: confirmação explícita do usuário é obrigatória.")

    exec_ctx = payload.get("_exec_ctx")
    if not exec_ctx:
        prev = preparar_previa(payload)
        exec_ctx = prev["_exec_ctx"]

    acao_remessa = str(payload.get("acao_remessa") or "gravar").strip().lower()
    if acao_remessa not in ("gravar", "concluir"):
        acao_remessa = "gravar"

    pular_passo1 = bool(payload.get("pular_passo1", False))
    ccod_int_anterior = str(payload.get("ccod_int_rem_anterior") or "").strip()

    passos: List[Dict[str, Any]] = []
    cod_ped = int(exec_ctx["codigo_pedido"])
    num_ped = exec_ctx["numero_pedido"]
    total_depois = exec_ctx["total_antes"]
    parcelas_depois = exec_ctx["parcelas_antes"]

    # PASSO 1 — Ajustar pedido
    if pular_passo1:
        passos.append({"passo": 1, "nome": "Ajustar pedido", "status": "pulado", "detalhe": "Pedido já ajustado anteriormente."})
    else:
        resps_p1 = []
        try:
            for it in exec_ctx["itens_previa"]:
                if it["acao_pedido"] == "excluir":
                    r = _omie_call(
                        "produtos/pedidovenda/",
                        "ExcluirItemPedido",
                        {"codigo_pedido": cod_ped, "codigo_item": int(it["_codigo_item"])},
                    )
                    resps_p1.append({"sku": it["codigo"], "acao": "ExcluirItemPedido", "resp": r})
                else:
                    r = _omie_call(
                        "produtos/pedidovenda/",
                        "AlterarItemPedido",
                        {
                            "codigo_pedido": cod_ped,
                            "codigo_item": int(it["_codigo_item"]),
                            "quantidade": int(it["nova_qtd"]) if float(it["nova_qtd"]).is_integer() else float(it["nova_qtd"]),
                        },
                    )
                    resps_p1.append({"sku": it["codigo"], "acao": "AlterarItemPedido", "resp": r})

            # Verificação obrigatória pós-ajuste
            time.sleep(0.6)
            pv_check = (_omie_call("produtos/pedido/", "ConsultarPedido", {"codigo_pedido": cod_ped})).get("pedido_venda_produto") or {}
            total_depois = float((pv_check.get("total_pedido") or {}).get("valor_total_pedido") or 0.0)
            if abs(total_depois - exec_ctx["total_antes"]) < 0.01:
                try:
                    _omie_call("produtos/pedidovenda/", "TotalizarPedido", {"codigo_pedido": cod_ped})
                    pv_check = (_omie_call("produtos/pedido/", "ConsultarPedido", {"codigo_pedido": cod_ped})).get("pedido_venda_produto") or {}
                    total_depois = float((pv_check.get("total_pedido") or {}).get("valor_total_pedido") or 0.0)
                except Exception:
                    pass

            parcelas_depois = (pv_check.get("lista_parcelas") or {}).get("parcela") or []
            det_depois = pv_check.get("det") or []

            # Validar se itens foram realmente removidos/reduzidos
            det_map = {str((d.get("produto") or {}).get("codigo") or "").strip().upper(): d for d in det_depois}
            for it in exec_ctx["itens_previa"]:
                d_aft = det_map.get(it["codigo"])
                if it["acao_pedido"] == "excluir" and d_aft is not None:
                    raise RuntimeError(f"Item {it['codigo']} ainda consta no pedido após exclusão.")
                if it["acao_pedido"] == "reduzir":
                    q_aft = float((d_aft or {}).get("produto", {}).get("quantidade") or 0)
                    if abs(q_aft - it["nova_qtd"]) > 1e-4:
                        raise RuntimeError(f"Item {it['codigo']} ficou com quantidade {q_aft} diferente de {it['nova_qtd']}.")

            passos.append({
                "passo": 1,
                "nome": "Ajustar e verificar pedido",
                "status": "ok",
                "total_antes": exec_ctx["total_antes"],
                "total_depois": total_depois,
                "qtd_itens_depois": len(det_depois),
                "resposta_bruta": resps_p1,
            })
        except Exception as e1:
            msg_amigavel = _traduzir_erro_omie(str(e1))
            passos.append({"passo": 1, "nome": "Ajustar e verificar pedido", "status": "falhou", "erro": msg_amigavel, "resposta_bruta": str(e1)})
            return {"sucesso": False, "passo_falhou": 1, "mensagem": msg_amigavel, "passos": passos}

    # PASSO 2 — Remessa de baixa de estoque
    rem_info: Dict[str, Any] = {}
    try:
        rem_info, raw_rem = _incluir_e_tratar_remessa(exec_ctx, acao_remessa, ccod_int_anterior)
        passos.append({
            "passo": 2,
            "nome": "Remessa de baixa de estoque (CFOP 5.927)",
            "status": rem_info.get("status", "ok"),
            "detalhes": rem_info,
            "resposta_bruta": raw_rem,
        })
    except Exception as e2:
        msg_amigavel = _traduzir_erro_omie(str(e2))
        passos.append({"passo": 2, "nome": "Remessa de baixa de estoque (CFOP 5.927)", "status": "falhou", "erro": msg_amigavel, "resposta_bruta": str(e2)})
        # Grava auditoria parcial para rastreabilidade
        _gravar_auditoria(usuario, exec_ctx, total_depois, parcelas_depois, {"situacao_remessa": "falhou"}, passos, "")
        return {
            "sucesso": False,
            "passo_falhou": 2,
            "passo1_ok": True,
            "mensagem": msg_amigavel,
            "passos": passos,
            "total_depois": total_depois,
            "_exec_ctx": exec_ctx,
        }

    # PASSO 3 — Gerar texto atualizado para a atendente
    mensagem_final = _gerar_texto_atendente(
        exec_ctx["vendedor_nome"], num_ped, exec_ctx["cliente_nome"],
        exec_ctx["itens_previa"], total_depois, exec_ctx.get("itens_restantes") or []
    )
    passos.append({"passo": 3, "nome": "Gerar texto para atendente", "status": "ok"})

    auditoria_id = _gravar_auditoria(usuario, exec_ctx, total_depois, parcelas_depois, rem_info, passos, mensagem_final)

    return {
        "sucesso": True,
        "auditoria_id": auditoria_id,
        "numero_pedido": num_ped,
        "cliente_nome": exec_ctx["cliente_nome"],
        "vendedor_nome": exec_ctx["vendedor_nome"],
        "vendedor_email": exec_ctx.get("vendedor_email", ""),
        "total_antes": exec_ctx["total_antes"],
        "total_depois": total_depois,
        "remessa": rem_info,
        "mensagem_atendente": mensagem_final,
        "passos": passos,
    }


def registrar_envio_mensagem(auditoria_id: int, mensagem_texto: str, canal: str) -> Dict[str, Any]:
    db.executar_query(
        "UPDATE conserto_pedido_auditoria SET mensagem_texto = :msg, mensagem_canal = :can WHERE id = :id",
        {"msg": mensagem_texto, "can": canal, "id": int(auditoria_id)},
        is_select=False,
    )
    return {"sucesso": True}


def listar_auditoria(limite: int = 30) -> List[Dict[str, Any]]:
    df = db.executar_query(
        f"SELECT id, usuario, criado_em, numero_pedido, cliente_nome, vendedor_nome, total_antes, total_depois, ccod_int_rem, numero_remessa, situacao_remessa, nfe_status, mensagem_canal, itens_json FROM conserto_pedido_auditoria ORDER BY id DESC LIMIT {int(limite)}"
    )
    return _df_records(df)
