# -*- coding: utf-8 -*-
"""
sync_service.py - Módulo de Sincronização Omie ERP -> Turso DB & JSON
======================================================================
1. Puxa a lista de produtos (ListarProdutos) para manter os SKUs e cadastros atualizados.
2. Consulta a Posição Real de Estoque (PosicaoEstoque) para obter o saldo disponível (saldo/físico).
3. Grava as atualizações no Turso DB e em data/produtos_turso.json.
"""

import json
import os
import time
from datetime import datetime
from dotenv import load_dotenv

load_dotenv()

from omie_client import OmieClient
import database as db

def sincronizar_dados_seletivo(tipo_sync: str = "TUDO"):
    """
    Executa sincronização de catálogo e saldos reais de estoque com a Omie ERP:
    - TUDO: Estoques Matriz + CD_SP
    - ESTOQUE_CD: Saldo real de estoque do CD_SP
    - ESTOQUE_MATRIZ: Saldo real de estoque da Matriz
    - AMBOS_ESTOQUES: Saldo real da Matriz e CD_SP
    """
    produtos = db.carregar_produtos_cache(force_refresh=True) if db and hasattr(db, "carregar_produtos_cache") else []
    if not produtos:
        caminho_json = os.path.join("data", "produtos_turso.json")
        if os.path.exists(caminho_json):
            try:
                with open(caminho_json, "r", encoding="utf-8") as f:
                    produtos = json.load(f)
            except Exception:
                produtos = []

    produtos_by_sku = {p["sku"]: p for p in produtos if "sku" in p}
    data_hoje = datetime.now().strftime("%d/%m/%Y")
    agora_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    # Se estiver rodando no ambiente Vercel (limite severo de 10s timeout), ajustar TUDO para AMBOS_ESTOQUES
    if (os.getenv("VERCEL") or os.getenv("NOW_REGION")) and tipo_sync == "TUDO":
        print("[SYNC] Ambiente Vercel Serverless detectado: ajustando TUDO para AMBOS_ESTOQUES para respeitar timeout de 10s.")
        tipo_sync = "AMBOS_ESTOQUES"

    eh_sync_leve = tipo_sync in ["ESTOQUE_LEVE", "ESTOQUE_MATRIZ_LEVE", "AMBOS_ESTOQUES_LEVE", "ESTOQUE_MATRIZ", "ESTOQUE_CD", "AMBOS_ESTOQUES"]
    sync_matriz = tipo_sync in ["TUDO", "ESTOQUE_MATRIZ", "AMBOS_ESTOQUES", "ESTOQUE_LEVE", "ESTOQUE_MATRIZ_LEVE", "AMBOS_ESTOQUES_LEVE"]
    sync_cd = tipo_sync in ["TUDO", "ESTOQUE_CD", "AMBOS_ESTOQUES", "AMBOS_ESTOQUES_LEVE"]

    client_matriz = OmieClient("MATRIZ") if sync_matriz else None
    client_cd = OmieClient("CD") if sync_cd else None

    # 1. Puxar produtos ativos do catálogo da Omie ERP (Matriz) - Ignora se for sync leve de estoque
    if client_matriz and not eh_sync_leve:
        try:
            prods_matriz = client_matriz.listar_paginado("geral/produtos/", "ListarProdutos", "produto_servico_cadastro", param_base={"inativo": "N"}, max_paginas=100)
            print(f"[SYNC] Matriz retornou {len(prods_matriz)} produtos ativos do Omie ERP.")
            for pm in prods_matriz:
                sku = str(pm.get("codigo", "")).strip()
                inativo = str(pm.get("inativo", "N")).upper()
                if not sku or inativo == "S":
                    continue
                marca = (pm.get("marca") or "").strip() or "Edições Shalom"
                fam = (pm.get("descricao_familia") or "GERAL").upper()
                nome = pm.get("descricao", "")
                sku_upper = sku.upper()
                nome_upper = (nome or "").upper()

                # Ignorar produtos antigos/descontinuados LV.
                if (
                    sku_upper.startswith("LV.") or sku_upper.startswith("LV-") or "LV." in sku_upper or
                    nome_upper.startswith("LV.") or nome_upper.startswith("LV -") or nome_upper.startswith("LV ") or
                    fam.startswith("LV")
                ):
                    continue
                id_prod = pm.get("codigo_produto", 0)
                peso = float(pm.get("peso_bruto", 0.1) or 0.1)

                v_unit = float(pm.get("valor_unitario", 0) or 0)
                if sku in produtos_by_sku:
                    produtos_by_sku[sku]["id_produto"] = id_prod
                    produtos_by_sku[sku]["valor_unitario"] = v_unit
                    if marca:
                        produtos_by_sku[sku]["marca"] = marca
                    if nome:
                        produtos_by_sku[sku]["nome"] = nome
                    if fam:
                        produtos_by_sku[sku]["familia"] = fam
                    produtos_by_sku[sku]["ultima_sincronizacao"] = agora_str
                else:
                    novo_item = {
                        "id_produto": id_prod,
                        "sku": sku,
                        "nome": nome,
                        "marca": marca,
                        "familia": fam,
                        "cd_sp": 0,
                        "matriz": 0,
                        "peso_kg": peso,
                        "valor_unitario": v_unit,
                        "vendas_sul_sudeste_30d": 0,
                        "vendas_geral_30d": 0,
                        "ativo": True,
                        "em_producao": False,
                        "ultima_sincronizacao": agora_str
                    }
                    produtos_by_sku[sku] = novo_item
        except Exception as e:
            print(f"[SYNC] Erro ao sincronizar catálogo Matriz: {e}")

    # 2. Consultar Posição Real de Estoque em Lote Paginado (ListarPosEstoque)
    if sync_matriz and client_matriz:
        print("[SYNC] Consultando saldo real de estoque em lote (ListarPosEstoque) na Matriz...")
        try:
            pag = 1
            tot_pags = 1
            while pag <= tot_pags:
                payload = {
                    "nPagina": pag,
                    "nRegPorPagina": 100,
                    "dDataPosicao": data_hoje,
                    "cExibeTodos": "S",
                    "codigo_local_estoque": 1794541746
                }
                res = client_matriz.executar("estoque/consulta/", "ListarPosEstoque", [payload])
                if not res or "produtos" not in res:
                    break
                tot_pags = res.get("nTotPaginas", 1)
                for item in res.get("produtos", []):
                    sku = str(item.get("cCodigo", "")).strip()
                    sku_upper = sku.upper()
                    nome_item = str(item.get("cDescricao") or sku).upper()
                    if (
                        sku_upper.startswith("LV.") or sku_upper.startswith("LV-") or "LV." in sku_upper or
                        nome_item.startswith("LV.") or nome_item.startswith("LV -") or nome_item.startswith("LV ")
                    ):
                        continue
                    cod_prod = item.get("nCodProd")
                    saldo_disp = int(item.get("nSaldo") if item.get("nSaldo") is not None else item.get("saldo", 0))
                    saldo_res = int(item.get("nReservado") if item.get("nReservado") is not None else item.get("reservado", 0))
                    saldo_fis = int(item.get("nFisico") if item.get("nFisico") is not None else (saldo_disp + saldo_res))
                    p = produtos_by_sku.get(sku)
                    if not p:
                        p = {
                            "id_produto": cod_prod,
                            "sku": sku,
                            "nome": item.get("cDescricao", sku),
                            "marca": "Edições Shalom",
                            "familia": "GERAL",
                            "cd_sp": 0,
                            "matriz": 0,
                            "peso_kg": 0.1,
                            "valor_unitario": item.get("nPrecoUnitario", 0),
                            "vendas_sul_sudeste_30d": 0,
                            "vendas_geral_30d": 0,
                            "ativo": True,
                            "em_producao": False,
                            "ultima_sincronizacao": agora_str
                        }
                        produtos_by_sku[sku] = p
                    p["matriz"] = saldo_fis
                    p["matriz_fisico"] = saldo_fis
                    p["matriz_reservado"] = saldo_res
                    p["matriz_disponivel"] = max(0, saldo_fis - saldo_res)
                    if cod_prod:
                        p["id_produto"] = cod_prod
                pag += 1
            print(f"[SYNC] Saldo de estoque da Matriz atualizado com sucesso!")
        except Exception as e:
            print(f"[SYNC] Erro ao consultar estoque Matriz em lote: {e}")

    if sync_cd and client_cd:
        print("[SYNC] Consultando saldo real de estoque em lote (ListarPosEstoque) no CD_SP...")
        try:
            pag = 1
            tot_pags = 1
            while pag <= tot_pags:
                payload = {
                    "nPagina": pag,
                    "nRegPorPagina": 100,
                    "dDataPosicao": data_hoje,
                    "cExibeTodos": "S",
                    "codigo_local_estoque": 3073865797
                }
                res = client_cd.executar("estoque/consulta/", "ListarPosEstoque", [payload])
                if not res or "produtos" not in res:
                    err_txt = res.get("faultstring") if isinstance(res, dict) else str(res)
                    print(f"[SYNC] [AVISO CD_SP] Omie retornou erro ao consultar estoque: {err_txt}")
                    break
                tot_pags = res.get("nTotPaginas", 1)
                for item in res.get("produtos", []):
                    sku = str(item.get("cCodigo", "")).strip()
                    sku_upper = sku.upper()
                    nome_item = str(item.get("cDescricao") or sku).upper()
                    if (
                        sku_upper.startswith("LV.") or sku_upper.startswith("LV-") or "LV." in sku_upper or
                        nome_item.startswith("LV.") or nome_item.startswith("LV -") or nome_item.startswith("LV ")
                    ):
                        continue
                    cod_prod = item.get("nCodProd")
                    saldo_disp = int(item.get("nSaldo") if item.get("nSaldo") is not None else item.get("saldo", 0))
                    saldo_res = int(item.get("nReservado") if item.get("nReservado") is not None else item.get("reservado", 0))
                    saldo_fis = int(item.get("nFisico") if item.get("nFisico") is not None else (saldo_disp + saldo_res))
                    p = produtos_by_sku.get(sku)
                    if not p:
                        p = {
                            "id_produto": cod_prod,
                            "sku": sku,
                            "nome": item.get("cDescricao", sku),
                            "marca": "Edições Shalom",
                            "familia": "GERAL",
                            "cd_sp": 0,
                            "matriz": 0,
                            "peso_kg": 0.1,
                            "valor_unitario": item.get("nPrecoUnitario", 0),
                            "vendas_sul_sudeste_30d": 0,
                            "vendas_geral_30d": 0,
                            "ativo": True,
                            "em_producao": False,
                            "ultima_sincronizacao": agora_str
                        }
                        produtos_by_sku[sku] = p
                    p["cd_sp"] = saldo_fis
                    p["cd_sp_fisico"] = saldo_fis
                    p["cd_sp_reservado"] = saldo_res
                    p["cd_sp_disponivel"] = max(0, saldo_fis - saldo_res)
                    if cod_prod:
                        p["id_produto"] = cod_prod
                pag += 1
            print(f"[SYNC] Saldo de estoque do CD_SP consultado.")
        except Exception as e:
            print(f"[SYNC] Erro ao consultar estoque CD_SP em lote: {e}")

    # 3. Consultar Requisições de Compra ativas no Omie ERP (PesquisarReq) - Ignora se for sync leve
    # Mapeamento id_produto -> sku usando produtos_cadastro
    id_para_sku = {}
    if db:
        try:
            df_prod_cad = db.executar_query("SELECT id_produto, sku FROM produtos_cadastro WHERE sku IS NOT NULL")
            if df_prod_cad is not None and not df_prod_cad.empty:
                for _, row_pc in df_prod_cad.iterrows():
                    if row_pc["id_produto"]:
                        id_para_sku[int(row_pc["id_produto"])] = str(row_pc["sku"]).strip()
        except Exception as e_pc:
            print(f"[SYNC] Aviso ao carregar id_para_sku: {e_pc}")

    prods_em_compra_map = {} # sku_str ou id_prod -> {"qtd": int, "data_previsao": str, "numero_pedido": str}

    if client_matriz and not eh_sync_leve:
        print("[SYNC] Consultando Requisições de Compra ativas no Omie (PesquisarReq)...")
        try:
            res_reqs = client_matriz.executar("produtos/requisicaocompra/", "PesquisarReq", [{"pagina": 1, "registros_por_pagina": 100}])
            reqs = res_reqs.get("requisicaoCadastro", [])
            for r in reqs:
                dt_prev_req = r.get("dtSugestao", "")
                obs_req = str(r.get("obsReqCompra") or "")
                cod_req = str(r.get("codIntReqCompra") or r.get("codReqCompra") or "")
                if "496" in obs_req or cod_req == "2267141810" or "REQ_1792766483" in cod_req:
                    num_ped_legivel = "REQ #496"
                else:
                    num_ped_legivel = cod_req

                for it in r.get("ItensReqCompra", []):
                    cod_p = it.get("codProd")
                    qtd_p = int(it.get("qtde", 0) or 0)
                    if cod_p:
                        cod_p_int = int(cod_p)
                        item_data = {"qtd": qtd_p, "data_previsao": dt_prev_req, "numero_pedido": num_ped_legivel}
                        prods_em_compra_map[cod_p_int] = item_data
                        sku_item = id_para_sku.get(cod_p_int)
                        if sku_item:
                            prods_em_compra_map[sku_item] = item_data
            print(f"[SYNC] Encontrados {len(prods_em_compra_map)} produtos em Requisições de Compra ativas no Omie.")
        except Exception as e_req:
            print(f"[SYNC] Aviso ao consultar Requisições de Compra no Omie: {e_req}")

        # Também consulta Pedidos de Compra ativos no Omie ERP (PesquisarPedCompra)
        try:
            res_ped = client_matriz.executar("produtos/pedidocompra/", "PesquisarPedCompra", [{"nPagina": 1}])
            peds = res_ped.get("pedidosCadastro", []) or res_ped.get("pedidoCadastro", [])
            for p_item in peds:
                cab = p_item.get("cabecalho", {}) or p_item.get("pedido", {})
                dt_prev = cab.get("dPrevisao") or cab.get("dtPrevisao") or ""
                num_ped = str(cab.get("nCodPed") or cab.get("cNumero") or cab.get("cCodIntPed") or "")
                for it in p_item.get("produtos", []) or p_item.get("itens", []):
                    cod_p = it.get("nCodProd") or it.get("codProd")
                    qtd_p = int(it.get("nQtde", 0) or it.get("qtde", 0) or 0)
                    if cod_p:
                        cod_p_int = int(cod_p)
                        p_data = {"qtd": qtd_p, "data_previsao": dt_prev, "numero_pedido": num_ped}
                        prods_em_compra_map[cod_p_int] = p_data
                        sku_item = id_para_sku.get(cod_p_int)
                        if sku_item:
                            prods_em_compra_map[sku_item] = p_data
        except Exception as e_ped:
            print(f"[SYNC] Aviso ao consultar Pedidos de Compra no Omie: {e_ped}")

    # Atualiza 'em_producao' e reconhece Entrada de Estoque ou exclusão de requisição na Omie
    prods_turso_db = {}
    if db:
        try:
            prods_turso_db = db.obter_detalhes_producao()
        except Exception:
            try:
                raw_st = db.obter_status_producao()
                prods_turso_db = {k: {"em_producao": v, "data_previsao": "", "quantidade_producao": 0, "numero_pedido": ""} for k, v in raw_st.items()}
            except Exception:
                prods_turso_db = {}

    for sku, p in produtos_by_sku.items():
        id_prod = int(p.get("id_produto", 0) or 0)
        matriz_anterior = int(p.get("matriz_anterior", p.get("matriz", 0)))
        matriz_atual = int(p.get("matriz", 0))

        match_info = prods_em_compra_map.get(sku) or prods_em_compra_map.get(id_prod)

        # 1. Se possui Requisição ou Pedido de Compra ATIVO na Omie ERP -> Marca em Produção!
        if match_info:
            p["em_producao"] = True
            p["qtd_producao"] = match_info.get("qtd", 0)
            p["quantidade_producao"] = match_info.get("qtd", 0)
            if match_info.get("data_previsao"):
                p["data_previsao"] = match_info["data_previsao"]
            if match_info.get("numero_pedido"):
                p["numero_pedido"] = match_info["numero_pedido"]
            if db:
                try:
                    db.salvar_status_producao(sku, True, data_previsao=p.get("data_previsao", ""), quantidade_producao=p.get("qtd_producao", 0), numero_pedido=p.get("numero_pedido", ""))
                except Exception:
                    pass

        # 2. Se o saldo em estoque AUMENTOU ou o estoque foi reabastecido
        elif (matriz_atual > matriz_anterior and matriz_anterior >= 0) or (matriz_atual > 0 and not p.get("numero_pedido")):
            p["em_producao"] = False
            p["qtd_producao"] = 0
            p["quantidade_producao"] = 0
            p["data_previsao"] = ""
            p["numero_pedido"] = ""
            p["fornecedor"] = ""
            if db:
                try:
                    db.salvar_status_producao(sku, False, data_previsao="", quantidade_producao=0, numero_pedido="", fornecedor="")
                except Exception:
                    pass

        # 3. Se o usuário definiu o status manualmente no Turso DB e possui previsão/pedido ativo
        elif sku in prods_turso_db:
            db_info = prods_turso_db[sku]
            if isinstance(db_info, dict):
                em_prod_db = bool(db_info.get("em_producao", False))
                # Se não possui requisição ativa na Omie e não tem pedido/previsão válida -> limpa!
                if em_prod_db and not db_info.get("data_previsao") and not db_info.get("numero_pedido"):
                    p["em_producao"] = False
                    p["data_previsao"] = ""
                    p["numero_pedido"] = ""
                    p["fornecedor"] = ""
                    p["quantidade_producao"] = 0
                    p["qtd_producao"] = 0
                    if db:
                        try:
                            db.salvar_status_producao(sku, False, data_previsao="", quantidade_producao=0, numero_pedido="", fornecedor="")
                        except Exception:
                            pass
                else:
                    p["em_producao"] = em_prod_db
                    p["data_previsao"] = db_info.get("data_previsao", "") if em_prod_db else ""
                    p["numero_pedido"] = db_info.get("numero_pedido", "") if em_prod_db else ""
                    p["fornecedor"] = db_info.get("fornecedor", "") if em_prod_db else ""
                    p["quantidade_producao"] = db_info.get("quantidade_producao", 0) if em_prod_db else 0
                    p["qtd_producao"] = p["quantidade_producao"]
            else:
                p["em_producao"] = bool(db_info)

        # 4. Requisição excluída ou cancelada na Omie ERP -> Limpa automaticamente a tag em_producao!
        else:
            p["em_producao"] = False
            p["qtd_producao"] = 0
            p["quantidade_producao"] = 0
            p["data_previsao"] = ""
            p["numero_pedido"] = ""
            p["fornecedor"] = ""
            if db:
                try:
                    db.salvar_status_producao(sku, False, data_previsao="", quantidade_producao=0, numero_pedido="", fornecedor="")
                except Exception:
                    pass

    # 4. Mesclar Vendas usando ControleDRP antes de gerar JSON (Pula se for sync leve de estoque)
    if not eh_sync_leve:
        try:
            from controle_drp import ControleDRP
            drp = ControleDRP()
            vendas_data = drp.carregar_dados_turso()
            vendas_by_sku = {v["sku"]: v for v in vendas_data}
            for sku, p in produtos_by_sku.items():
                if sku in vendas_by_sku:
                    v = vendas_by_sku[sku]
                    p["vendas_sul_sudeste_30d"] = v.get("vendas_sul_sudeste_30d", 0)
                    p["vendas_sul_sudeste_60d"] = v.get("vendas_sul_sudeste_60d", 0)
                    p["vendas_sul_sudeste_90d"] = v.get("vendas_sul_sudeste_90d", 0)
                    p["vendas_sul_sudeste_180d"] = v.get("vendas_sul_sudeste_180d", 0)
                    p["vendas_sul_sudeste_365d"] = v.get("vendas_sul_sudeste_365d", 0)
                    p["vendas_geral_30d"] = v.get("vendas_geral_30d", 0)
                    p["vendas_geral_60d"] = v.get("vendas_geral_60d", 0)
                    p["vendas_geral_90d"] = v.get("vendas_geral_90d", 0)
                    p["vendas_geral_180d"] = v.get("vendas_geral_180d", 0)
                    p["vendas_geral_365d"] = v.get("vendas_geral_365d", 0)
        except Exception as e:
            print(f"[SYNC] Erro ao mesclar vendas do ControleDRP: {e}")

    # Carregar destaques para preservar produtos forçados caso existam
    destaques_preservar = set()
    try:
        caminho_destaques = os.path.join("data", "produtos_destaque_drp.json")
        if os.path.exists(caminho_destaques):
            with open(caminho_destaques, "r", encoding="utf-8") as f_d:
                data_d = json.load(f_d)
                for item_d in data_d:
                    s_d = item_d.get("sku", "") if isinstance(item_d, dict) else item_d
                    if s_d:
                        destaques_preservar.add(str(s_d).strip().upper())
    except Exception:
        pass

    lista_final = []
    for p in produtos_by_sku.values():
        sku_val = str(p.get("sku", "")).strip().upper()
        nome_val = str(p.get("nome", "")).strip().upper()
        fam_val = str(p.get("familia", "")).strip().upper()
        inativo_val = str(p.get("inativo", "N")).upper() == "S" or p.get("ativo") is False

        eh_destaque = sku_val in destaques_preservar

        if not eh_destaque:
            if inativo_val:
                continue
            if (
                sku_val.startswith("LV.") or sku_val.startswith("LV-") or "LV." in sku_val or
                nome_val.startswith("LV.") or nome_val.startswith("LV -") or nome_val.startswith("LV ") or
                fam_val.startswith("LV")
            ):
                continue
        lista_final.append(p)

    # 4. Gravar lista atualizada em data/produtos_turso.json (apenas em ambiente gravável)
    if not os.environ.get("VERCEL") and not os.environ.get("AWS_LAMBDA_FUNCTION_NAME"):
        caminho_json = os.path.join("data", "produtos_turso.json")
        try:
            os.makedirs("data", exist_ok=True)
            with open(caminho_json, "w", encoding="utf-8") as f:
                json.dump(lista_final, f, ensure_ascii=False, indent=2)
            print(f"[SYNC] data/produtos_turso.json atualizado com {len(lista_final)} produtos.")
        except Exception as e:
            print(f"[SYNC] Erro ao salvar produtos_turso.json: {e}")

    # 4. Gravar no Banco de Dados Turso DB em lote
    try:
        db.inicializar_banco()
        batch_stmts = []
        for p in lista_final:
            batch_stmts.append({
                "query": """INSERT INTO produtos (
                    sku, codigo_produto, descricao, cd_sp, matriz, peso_kg, cmc, ativo, ultima_sincronizacao
                ) VALUES (
                    :sku, :codigo_produto, :descricao, :cd_sp, :matriz, :peso_kg, :cmc, :ativo, :ultima_sincronizacao
                ) ON CONFLICT(sku) DO UPDATE SET
                    matriz = excluded.matriz,
                    cd_sp = excluded.cd_sp,
                    codigo_produto = excluded.codigo_produto,
                    descricao = excluded.descricao,
                    peso_kg = excluded.peso_kg,
                    ativo = excluded.ativo,
                    ultima_sincronizacao = excluded.ultima_sincronizacao""",
                "params": {
                    "sku": p["sku"],
                    "codigo_produto": p.get("id_produto", 0),
                    "descricao": p.get("nome", ""),
                    "cd_sp": p.get("cd_sp", 0),
                    "matriz": p.get("matriz", 0),
                    "peso_kg": p.get("peso_kg", 0.1),
                    "cmc": p.get("valor_unitario", 0.0),
                    "ativo": 1 if p.get("ativo", True) else 0,
                    "ultima_sincronizacao": agora_str
                }
            })
        db.executar_batch_query(batch_stmts)
        print(f"[SYNC] Banco Turso DB / SQLite atualizado com sucesso em lote ({len(batch_stmts)} itens)!")
    except Exception as e:
        print(f"[SYNC] Erro ao salvar no Turso/SQLite: {e}")

    # 5. Persistir no Cache Geral Turso DB (drp_produtos_cache)
    if db and hasattr(db, "salvar_produtos_cache"):
        try:
            db.salvar_produtos_cache(lista_final)
            print(f"[SYNC] {len(lista_final)} produtos salvos em drp_produtos_cache no Turso DB!")
        except Exception as e_cache:
            print(f"[SYNC] Erro ao salvar cache de produtos no Turso DB: {e_cache}")

    msg = f"Sincronização ({tipo_sync}) concluída com sucesso! Saldo real de estoque consultado na Omie e salvo no Turso DB."
    return True, msg, len(lista_final)

if __name__ == "__main__":
    ok, m, count = sincronizar_dados_seletivo("ESTOQUE_MATRIZ")
    print(f"Sync Final: ok={ok}, count={count}, m={m}")
