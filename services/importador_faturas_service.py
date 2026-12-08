# -*- coding: utf-8 -*-
"""
services/importador_faturas_service.py
======================================
Serviço Unificado de Importação de Faturas e Fretes Efetivos:
1. J&T Express (CSV / XLSX / XLS / Texto delimitado)
2. Total Express (Faturas em PDF ou planilhas)
3. Correios (Relatórios / Faturas AGF)

Atualiza simultaneamente e sem duplicidade:
- Tabela central `fretes_transportadoras_faturados`
- Aba 2: `assinaturas_rastreios` (Rastreio e Histórico de Postagens)
- Liturgias: `assinaturas_pedidos_proximo_envio` (Custo de frete real do envio)
- Módulo Financeiro: `data/frete_financeiro/` (Conciliação de frete)
"""

import os
import re
import csv
import io
import json
import logging
from datetime import datetime
from typing import Dict, Any, List, Tuple
import database as db

logger = logging.getLogger("importador_faturas")

class ImportadorFaturasService:

    @staticmethod
    def importar_csv_jt(conteudo: Any, nome_arquivo: str = "fatura_jt.xlsx") -> Dict[str, Any]:
        """
        Processa arquivo CSV ou Excel (.xlsx) exportado do painel da J&T Express.
        Campos chave:
        - Número da Fatura (NFe/DC/DIR) -> numero_nf
        - Chave da Fatura (NFe/DC/DIR) -> chave_nfe
        - Número de pedido JMS -> codigo_rastreio (código de rastreio oficial J&T)
        - Nome do destinatário -> destinatario
        - Frete total -> valor_frete
        - Horário da última operação -> data_operacao
        - Tipo da última operação -> status_operacao
        - Cidade Destino / UF Destino / CEP Destino
        """
        linhas_processadas = 0
        inseridos_atualizados = 0
        rastreios_atualizados = 0
        liturgias_atualizadas = 0
        detalhes = []

        rows_dict = []
        if isinstance(conteudo, bytes):
            if nome_arquivo.lower().endswith(".xlsx") or nome_arquivo.lower().endswith(".xls"):
                import pandas as pd
                df_excel = pd.read_excel(io.BytesIO(conteudo))
                rows_dict = df_excel.to_dict(orient="records")
            else:
                conteudo_str = conteudo.decode("utf-8", errors="replace")
                reader = csv.DictReader(io.StringIO(conteudo_str.strip()))
                rows_dict = list(reader)
        elif isinstance(conteudo, str):
            reader = csv.DictReader(io.StringIO(conteudo.strip()))
            rows_dict = list(reader)

        stmts_batch = []
        for row in rows_dict:
            linhas_processadas += 1
            nf_raw = str(row.get("Número da Fatura (NFe/DC/DIR)") or "").strip()
            if nf_raw.endswith(".0"): nf_raw = nf_raw[:-2]
            chave_nfe = str(row.get("Chave da Fatura (NFe/DC/DIR)") or "").strip()
            cod_jms = str(row.get("Número de pedido JMS") or "").strip()
            destinatario = str(row.get("Nome do destinatário") or "").strip()
            cidade = str(row.get("Cidade Destino") or "").strip()
            uf = str(row.get("UF Destino") or "").strip()
            cep = re.sub(r"\D", "", str(row.get("CEP Destino") or ""))
            hora_envio = str(row.get("Hora de envio") or "").strip()
            status_op = str(row.get("Tipo da última operação") or "").strip()
            data_op = str(row.get("Horário da última operação") or "").strip()

            # Peso
            try:
                peso = float(str(row.get("Peso Faturado") or row.get("Peso Real Cliente") or 0).replace(",", "."))
            except Exception:
                peso = 0.0

            # Frete
            try:
                frete_val = float(str(row.get("Frete total") or 0).replace(",", "."))
            except Exception:
                frete_val = 0.0

            if not cod_jms and not nf_raw and not chave_nfe:
                continue

            # Previsão estimada de entrega (5 dias corridos após o envio)
            previsao_calculada = None
            if hora_envio:
                try:
                    dt_env = datetime.strptime(hora_envio[:19], "%Y-%m-%d %H:%M:%S")
                    previsao_calculada = (dt_env + timedelta(days=5)).strftime("%Y-%m-%d")
                except Exception:
                    pass

            num_fatura = "FAT_JT_" + (data_op[:10] if data_op else datetime.now().strftime("%Y-%m-%d"))

            # Upsert de altíssima performance com ON CONFLICT(transportadora, codigo_rastreio)
            sql_upsert = """
            INSERT INTO fretes_transportadoras_faturados (
                transportadora, numero_fatura, codigo_rastreio, numero_cte,
                numero_pedido, numero_nf, chave_nfe, destinatario,
                cidade_destino, uf_destino, cep_destino, peso_kg,
                valor_frete, status_operacao, data_postagem, data_operacao,
                data_previsao, arquivo_origem
            ) VALUES (
                :transportadora, :numero_fatura, :codigo_rastreio, :numero_cte,
                :numero_pedido, :numero_nf, :chave_nfe, :destinatario,
                :cidade_destino, :uf_destino, :cep_destino, :peso_kg,
                :valor_frete, :status_operacao, :data_postagem, :data_operacao,
                :data_previsao, :arquivo_origem
            )
            ON CONFLICT(transportadora, codigo_rastreio) DO UPDATE SET
                numero_fatura = excluded.numero_fatura,
                valor_frete = CASE WHEN excluded.valor_frete > 0 THEN excluded.valor_frete ELSE fretes_transportadoras_faturados.valor_frete END,
                status_operacao = CASE WHEN excluded.status_operacao != '' THEN excluded.status_operacao ELSE fretes_transportadoras_faturados.status_operacao END,
                data_operacao = CASE WHEN excluded.data_operacao != '' THEN excluded.data_operacao ELSE fretes_transportadoras_faturados.data_operacao END,
                numero_nf = CASE WHEN excluded.numero_nf != '' THEN excluded.numero_nf ELSE fretes_transportadoras_faturados.numero_nf END,
                chave_nfe = CASE WHEN excluded.chave_nfe != '' THEN excluded.chave_nfe ELSE fretes_transportadoras_faturados.chave_nfe END,
                destinatario = CASE WHEN excluded.destinatario != '' THEN excluded.destinatario ELSE fretes_transportadoras_faturados.destinatario END,
                cidade_destino = CASE WHEN excluded.cidade_destino != '' THEN excluded.cidade_destino ELSE fretes_transportadoras_faturados.cidade_destino END,
                uf_destino = CASE WHEN excluded.uf_destino != '' THEN excluded.uf_destino ELSE fretes_transportadoras_faturados.uf_destino END,
                cep_destino = CASE WHEN excluded.cep_destino != '' THEN excluded.cep_destino ELSE fretes_transportadoras_faturados.cep_destino END,
                peso_kg = CASE WHEN excluded.peso_kg > 0 THEN excluded.peso_kg ELSE fretes_transportadoras_faturados.peso_kg END,
                data_previsao = COALESCE(excluded.data_previsao, fretes_transportadoras_faturados.data_previsao),
                arquivo_origem = excluded.arquivo_origem
            """
            stmts_batch.append({
                "query": sql_upsert,
                "params": {
                    "transportadora": "JT_EXPRESS",
                    "numero_fatura": num_fatura,
                    "codigo_rastreio": cod_jms,
                    "numero_cte": "",
                    "numero_pedido": "",
                    "numero_nf": nf_raw,
                    "chave_nfe": chave_nfe,
                    "destinatario": destinatario,
                    "cidade_destino": cidade,
                    "uf_destino": uf,
                    "cep_destino": cep,
                    "peso_kg": peso,
                    "valor_frete": frete_val,
                    "status_operacao": status_op,
                    "data_postagem": hora_envio,
                    "data_operacao": data_op,
                    "data_previsao": previsao_calculada,
                    "arquivo_origem": nome_arquivo
                }
            })
            inseridos_atualizados += 1

        if stmts_batch:
            db.executar_batch_query(stmts_batch)

        return {
            "sucesso": True,
            "transportadora": "JT_EXPRESS",
            "linhas_processadas": linhas_processadas,
            "inseridos_atualizados": inseridos_atualizados,
            "rastreios_atualizados": rastreios_atualizados,
            "liturgias_atualizadas": liturgias_atualizadas,
            "detalhes": detalhes
        }

    @staticmethod
    def importar_pdf_total(pdf_bytes: bytes, nome_arquivo: str = "fatura_total.pdf") -> Dict[str, Any]:
        """
        Lê e extrai a tabela da fatura PDF oficial da Total Express.
        Linhas padrão:
        Data | AWB | CT-e | Pedido | Origem | Destino | Peso | Frete | Outros | Total
        Exemplo:
        12/11/2026 TXAQ630866572tx 7347823 18465 AQUIRAZ Petrolina 9.77 45.38 0.00 45.38
        """
        import pypdf
        reader = pypdf.PdfReader(io.BytesIO(pdf_bytes))
        texto_completo = ""
        for p in reader.pages:
            texto_completo += "\n" + (p.extract_text() or "")

        # Extrair Cabeçalho da Fatura: No. Fatura e Valor Total
        num_fatura = ""
        m_fat = re.search(r'No\.?\s*Fatura:\s*(\d+)', texto_completo, re.IGNORECASE)
        if m_fat:
            num_fatura = m_fat.group(1)

        # Regex flexível para linhas de encomendas da Total Express aceitando acentos, traços e espaços nas cidades
        # Data | AWB | CT-e | Pedido | Origem | Destino | Peso | Frete | Outros | Total
        pattern = re.compile(
            r'(\d{2}/\d{2}/\d{4})\s+(TXAQ\w+tx)\s+(\d+)\s+(\d+)\s+([A-Z\s~áàâãéèêíïóôõöúçñÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇÑ\.\-]+?)\s+([A-Za-z\s~áàâãéèêíïóôõöúçñÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇÑ\.\-]+?)\s+(\d+\.\d{2})\s+(\d+\.\d{2})\s+(\d+\.\d{2})\s+(\d+\.\d{2})'
        )
        matches = pattern.findall(texto_completo)

        linhas_processadas = 0
        inseridos_atualizados = 0
        rastreios_atualizados = 0
        liturgias_atualizadas = 0
        detalhes = []

        for m in matches:
            linhas_processadas += 1
            data_postagem, awb, cte, pedido, origem, destino, peso_str, frete_str, outros_str, total_str = m
            peso = float(peso_str)
            valor_frete = float(total_str)

            # 1. Salvar na tabela central fretes_transportadoras_faturados
            fat_ref = f"FAT_TOTAL_{num_fatura}" if num_fatura else "FAT_TOTAL_AVULSA"
            sql_upsert = """
            INSERT INTO fretes_transportadoras_faturados (
                transportadora, numero_fatura, codigo_rastreio, numero_cte,
                numero_pedido, numero_nf, chave_nfe, destinatario,
                cidade_destino, uf_destino, cep_destino, peso_kg,
                valor_frete, status_operacao, data_postagem, data_operacao,
                arquivo_origem
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(transportadora, codigo_rastreio) DO UPDATE SET
                numero_fatura = excluded.numero_fatura,
                valor_frete = excluded.valor_frete,
                peso_kg = excluded.peso_kg,
                numero_cte = excluded.numero_cte,
                data_postagem = excluded.data_postagem
            """
            db.executar_query(sql_upsert, [
                "TOTAL_EXPRESS", fat_ref, awb, cte,
                pedido, "", "", "",
                destino.strip(), "", "", peso,
                valor_frete, "FATURADO", data_postagem, datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                nome_arquivo
            ])
            inseridos_atualizados += 1

            # 2. Atualizar Aba 2: assinaturas_rastreios (se o pedido bater)
            df_r = db.executar_query("SELECT id FROM assinaturas_rastreios WHERE numero_pedido = ? OR codigo_rastreio = ? LIMIT 1", [pedido, awb])
            if df_r is not None and not df_r.empty:
                id_rastreio = int(df_r.iloc[0]["id"])
                db.executar_query("""
                UPDATE assinaturas_rastreios
                SET codigo_rastreio = ?,
                    status_rastreio = 'Enviado',
                    ultimo_evento = ?
                WHERE id = ?
                """, [awb, f"Total Express: CT-e {cte} emitido (R$ {valor_frete:.2f})", id_rastreio])
                rastreios_atualizados += 1

            # 3. Atualizar assinaturas_pedidos_proximo_envio
            res_ped = db.executar_query("UPDATE assinaturas_pedidos_proximo_envio SET valor_frete = ? WHERE numero_pedido = ?", [valor_frete, pedido])
            liturgias_atualizadas += 1

            detalhes.append({
                "awb": awb,
                "cte": cte,
                "pedido": pedido,
                "destino": destino.strip(),
                "peso": peso,
                "valor_frete": valor_frete
            })

        return {
            "sucesso": True,
            "transportadora": "TOTAL_EXPRESS",
            "numero_fatura": num_fatura,
            "linhas_processadas": linhas_processadas,
            "inseridos_atualizados": inseridos_atualizados,
            "rastreios_atualizados": rastreios_atualizados,
            "liturgias_atualizadas": liturgias_atualizadas,
            "detalhes": detalhes
        }
