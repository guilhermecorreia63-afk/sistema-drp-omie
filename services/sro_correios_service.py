"""
Serviço Oficial de Consulta ao SRO Rastro dos Correios.
Consome a API v1 dos Correios utilizando a credencial segura CWS_TOKEN_SRO / TOKEN_SRO.
"""
import os
import sys
import json
import urllib.request
import urllib.error
from typing import Dict, Any, List

raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if raiz not in sys.path:
    sys.path.insert(0, raiz)

from dotenv import load_dotenv
load_dotenv(os.path.join(raiz, ".env"))

def consultar_sro_objeto(codigo_objeto: str) -> Dict[str, Any]:
    """
    Consulta o rastreamento de um objeto na API Oficial SRO Rastro dos Correios,
    ou diretamente na tabela de faturas/rastreio se for transportadora privada (J&T Express ou Total Express).
    Retorna a linha do tempo completa e normalizada de eventos.
    """
    cod = str(codigo_objeto or "").strip().upper()
    if not cod:
        return {"sucesso": False, "mensagem": "Código de objeto não informado."}

    # =========================================================================
    # 0. VERIFICAÇÃO TRANSPORTADORAS PRIVADAS (J&T Express e Total Express)
    # =========================================================================
    is_jt = cod.startswith("888") or cod.startswith("J008") or cod.startswith("JT_") or (cod.isdigit() and len(cod) >= 14)
    is_total = cod.startswith("TXAQ") or "TOTAL" in cod

    if is_jt or is_total:
        try:
            import database as db
            df_fat = db.executar_query(
                "SELECT * FROM fretes_transportadoras_faturados WHERE codigo_rastreio = ? OR codigo_rastreio LIKE ? ORDER BY id DESC LIMIT 1",
                [cod, f"%{cod}%"]
            )
            if df_fat is not None and not df_fat.empty:
                r_fat = df_fat.iloc[0]
                transp_nome = "J&T Express" if is_jt else "Total Express"
                status_op = str(r_fat.get("status_operacao") or ("Entregue" if is_jt else "Faturado / Em Trânsito"))
                dt_op = str(r_fat.get("data_operacao") or r_fat.get("data_postagem") or "")
                dest = str(r_fat.get("destinatario") or "")
                cid_uf = f"{r_fat.get('cidade_destino') or ''}/{r_fat.get('uf_destino') or ''}".strip("/")
                frete_v = float(r_fat.get("valor_frete") or 0.0)
                peso_v = float(r_fat.get("peso_kg") or 0.0)
                num_nf = str(r_fat.get("numero_nf") or "")
                num_ped = str(r_fat.get("numero_pedido") or "")

                eventos_privados = []
                eventos_privados.append({
                    "codigo": "TR-01",
                    "tipo": transp_nome.upper(),
                    "descricao": status_op,
                    "detalhe": f"Frete faturado: R$ {frete_v:.2f} | Peso: {peso_v:.2f} kg | Destino: {cid_uf}" + (f" | Pedido Omie #{num_ped}" if num_ped else ""),
                    "data_hora": dt_op,
                    "unidade_nome": f"Centro de Distribuição {transp_nome}",
                    "cidade_uf": cid_uf
                })

                if r_fat.get("data_postagem") and r_fat.get("data_postagem") != dt_op:
                    eventos_privados.append({
                        "codigo": "TR-00",
                        "tipo": transp_nome.upper(),
                        "descricao": "Postagem / Coleta realizada",
                        "detalhe": f"Despacho originado para {dest or cid_uf}",
                        "data_hora": str(r_fat.get("data_postagem")),
                        "unidade_nome": "Origem / Expedição Shalom Aquiraz",
                        "cidade_uf": "Aquiraz/CE"
                    })

                status_geral_ret = status_op
                if "assinatura" in status_op.lower() or "entreg" in status_op.lower():
                    status_geral_ret = "Entregue"
                elif "trânsito" in status_op.lower() or "envio" in status_op.lower() or "centro" in status_op.lower() or "chegada" in status_op.lower():
                    status_geral_ret = "Em Trânsito"

                return {
                    "sucesso": True,
                    "codigo": cod,
                    "transportadora": transp_nome,
                    "status_geral": status_geral_ret,
                    "descricao_status": f"{transp_nome}: {status_op}",
                    "data_postagem": str(r_fat.get("data_postagem") or dt_op)[:10],
                    "data_ultimo_evento": dt_op,
                    "local_ultimo_evento": cid_uf,
                    "eventos": eventos_privados
                }
            else:
                # Caso o código ainda não esteja nas faturas importadas
                transp_nome = "J&T Express" if is_jt else "Total Express"
                return {
                    "sucesso": True,
                    "codigo": cod,
                    "transportadora": transp_nome,
                    "status_geral": "Em Trânsito",
                    "descricao_status": f"Objeto sob responsabilidade da {transp_nome}. Consulta direta via sistema da transportadora.",
                    "data_postagem": "",
                    "data_ultimo_evento": "",
                    "local_ultimo_evento": "",
                    "eventos": [{
                        "codigo": "TR-01",
                        "tipo": transp_nome.upper(),
                        "descricao": "Em Trânsito na Transportadora",
                        "detalhe": f"Código de AWB {cod} gerado para envio via {transp_nome}.",
                        "data_hora": "",
                        "unidade_nome": f"Base Operacional {transp_nome}",
                        "cidade_uf": ""
                    }]
                }
        except Exception as e_priv:
            print(f"[SRO RASTRO] Erro ao buscar transportadora privada {cod}: {e_priv}")

    # =========================================================================
    # CORREIOS SRO OFICIAL
    # =========================================================================
    token = os.getenv("CWS_TOKEN_SRO") or os.getenv("TOKEN_SRO")
    if not token:
        return {
            "sucesso": False,
            "mensagem": "Token do SRO Rastro (CWS_TOKEN_SRO) não configurado no arquivo .env."
        }

    url = f"https://api.correios.com.br/srorastro/v1/objetos/{cod}?resultado=T"
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
            "Accept-Language": "pt-BR"
        }
    )

    # 1. Consulta prévia ao Portal Postal WebService
    dados_portal_postal = None
    try:
        from services import portal_postal_service
        resp_pp = portal_postal_service.consultar_por_sro(cod)
        if resp_pp.get("sucesso"):
            dados_portal_postal = resp_pp
    except Exception as e_pp:
        pass

    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            objetos = data.get("objetos", [])
            if not objetos:
                if dados_portal_postal:
                    return {
                        "sucesso": True,
                        "codigo": cod,
                        "origem": "PORTAL_POSTAL",
                        "status_geral": dados_portal_postal.get("situacao") or "Objeto em Trânsito",
                        "descricao_status": f"Status Portal Postal: {dados_portal_postal.get('situacao')} (NF {dados_portal_postal.get('nf')})",
                        "destinatario": dados_portal_postal.get("destinatario"),
                        "data_postagem": dados_portal_postal.get("data_postagem"),
                        "eventos": [{
                            "codigo": "PP-01",
                            "tipo": "PORTAL_POSTAL",
                            "descricao": dados_portal_postal.get("situacao"),
                            "detalhe": f"Postado em {dados_portal_postal.get('data_postagem')} | Prazo estimado: {dados_portal_postal.get('data_prazo')}",
                            "data_hora": dados_portal_postal.get("data_situacao") or dados_portal_postal.get("data_postagem"),
                            "unidade_nome": "Agência dos Correios / Portal Postal",
                            "cidade_uf": ""
                        }]
                    }
                return {
                    "sucesso": False,
                    "codigo": cod,
                    "mensagem": f"Objeto {cod} não localizado no SRO Rastro."
                }

            obj = objetos[0]
            msg_obj = obj.get("mensagem")
            raw_eventos = obj.get("eventos", [])

            if not raw_eventos:
                # Se não tem eventos no SRO, mas o Portal Postal tem a postagem
                if dados_portal_postal:
                    return {
                        "sucesso": True,
                        "codigo": cod,
                        "origem": "PORTAL_POSTAL",
                        "status_geral": dados_portal_postal.get("situacao") or "Objeto em Trânsito",
                        "descricao_status": f"{dados_portal_postal.get('situacao')} (NF {dados_portal_postal.get('nf')})",
                        "destinatario": dados_portal_postal.get("destinatario"),
                        "data_postagem": dados_portal_postal.get("data_postagem"),
                        "eventos": [{
                            "codigo": "PP-01",
                            "tipo": "PORTAL_POSTAL",
                            "descricao": dados_portal_postal.get("situacao"),
                            "detalhe": f"Postado em {dados_portal_postal.get('data_postagem')} | Prazo estimado: {dados_portal_postal.get('data_prazo')}",
                            "data_hora": dados_portal_postal.get("data_situacao") or dados_portal_postal.get("data_postagem"),
                            "unidade_nome": "Agência dos Correios / Portal Postal",
                            "cidade_uf": ""
                        }]
                    }
                return {
                    "sucesso": True,
                    "codigo": cod,
                    "status_geral": "Etiqueta Gerada / Em Processamento",
                    "descricao_status": msg_obj or "Objeto cadastrado no sistema dos Correios. Aguardando primeira bipagem na agência.",
                    "eventos": []
                }

            eventos_norm = []
            for ev in raw_eventos:
                unidade = ev.get("unidade", {})
                end_unidade = unidade.get("endereco", {})
                cidade_uf_origem = ""
                if end_unidade:
                    cidade_uf_origem = f"{end_unidade.get('cidade', '')}/{end_unidade.get('uf', '')}".strip("/")

                dest_info = None
                unidade_dest = ev.get("unidadeDestino")
                if unidade_dest:
                    end_dest = unidade_dest.get("endereco", {})
                    dest_info = {
                        "tipo": unidade_dest.get("tipo", ""),
                        "nome": unidade_dest.get("nome", ""),
                        "cidade_uf": f"{end_dest.get('cidade', '')}/{end_dest.get('uf', '')}".strip("/")
                    }

                dt_raw = ev.get("dtHrCriado") or ev.get("dtCriacao") or ""
                eventos_norm.append({
                    "codigo": ev.get("codigo", ""),
                    "tipo": ev.get("tipo", ""),
                    "descricao": ev.get("descricao", ""),
                    "detalhe": ev.get("detalhe", ""),
                    "data_hora": dt_raw,
                    "unidade_nome": unidade.get("nome") or unidade.get("tipo", ""),
                    "cidade_uf": cidade_uf_origem,
                    "destino": dest_info
                })

            ultimo = eventos_norm[0] if eventos_norm else {}
            status_geral = ultimo.get("descricao", "Em Trânsito")

            # Localiza a data de postagem real (evento PO ou primeiro evento de postagem cronológico)
            data_postagem_real = None
            for ev_cron in reversed(eventos_norm):
                if ev_cron.get("codigo") in ["PO", "PIC", "PIX", "PAR"] or "POSTADO" in str(ev_cron.get("descricao", "")).upper():
                    data_postagem_real = ev_cron.get("data_hora", "")[:10]
                    break
            if not data_postagem_real and eventos_norm:
                data_postagem_real = eventos_norm[-1].get("data_hora", "")[:10]

            return {
                "sucesso": True,
                "codigo": cod,
                "status_geral": status_geral,
                "data_postagem": data_postagem_real,
                "data_ultimo_evento": ultimo.get("data_hora", ""),
                "local_ultimo_evento": ultimo.get("cidade_uf", ""),
                "eventos": eventos_norm
            }

    except urllib.error.HTTPError as e:
        err_msg = f"HTTP {e.code}"
        try:
            err_body = json.loads(e.read().decode("utf-8"))
            err_msg = err_body.get("msgs", [err_msg])[0] if isinstance(err_body.get("msgs"), list) else err_body.get("mensagem", err_msg)
        except Exception:
            pass
        return {"sucesso": False, "codigo": cod, "mensagem": f"Erro na consulta aos Correios: {err_msg}"}
    except Exception as e:
        return {"sucesso": False, "codigo": cod, "mensagem": f"Falha de conexão com os Correios: {str(e)}"}
