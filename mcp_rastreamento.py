# -*- coding: utf-8 -*-
"""
mcp_rastreamento.py
===================
Servidor MCP (Model Context Protocol) via stdio para consulta autônoma de rastreamento
de pedidos, notas fiscais e códigos de rastreio (Correios, J&T Express, Total Express e Roberto Souza).

Pode ser conectado a qualquer cliente MCP (Gemini CLI, Claude Desktop, n8n, bots de WhatsApp, etc.)
para que atendentes ou clientes consultem o status de entrega em linguagem natural.
"""

import json
import sys
import os
from typing import Any, Dict

# Garantir que o diretório raiz do projeto esteja no PYTHONPATH
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import database as db
from services.correios_hub_service import CorreiosHubService


def _buscar_rastreio(termo: str) -> Dict[str, Any]:
    """Busca um pedido por número do pedido, NF ou código de rastreio."""
    termo = (termo or "").strip()
    if not termo:
        return {"sucesso": False, "erro": "Informe o número do pedido, NF ou código de rastreio."}

    # 1. Buscar na tabela unificada de fretes/rastreios
    df = db.executar_query(
        """
        SELECT transportadora, codigo_rastreio, numero_pedido, numero_nf,
               destinatario, cidade_destino, uf_destino, status_operacao,
               data_postagem, data_operacao, data_previsao, valor_frete
        FROM fretes_transportadoras_faturados
        WHERE UPPER(codigo_rastreio) = UPPER(?)
           OR numero_pedido = ?
           OR numero_nf = ?
           OR numero_nf LIKE ?
        ORDER BY id DESC LIMIT 5
        """,
        [termo, termo, termo, f"%{termo}%"]
    )

    resultados = []
    if df is not None and not df.empty:
        for _, r in df.iterrows():
            cod = str(r.get("codigo_rastreio") or "")
            detalhes_sro = {}
            if cod:
                status_code, resp_sro = CorreiosHubService.handle_sro_rastro_consulta({"codigoObjeto": [cod]})
                if status_code == 200 and resp_sro.get("sucesso"):
                    detalhes_sro = {
                        "ultimo_evento": resp_sro.get("ultimoEvento"),
                        "previsao_entrega": resp_sro.get("previsaoEntrega"),
                        "eventos": resp_sro.get("eventos", [])[:5]
                    }

            resultados.append({
                "transportadora": str(r.get("transportadora") or ""),
                "codigo_rastreio": cod,
                "numero_pedido": str(r.get("numero_pedido") or ""),
                "numero_nf": str(r.get("numero_nf") or ""),
                "destinatario": str(r.get("destinatario") or ""),
                "destino": f"{r.get('cidade_destino') or ''}/{r.get('uf_destino') or ''}".strip("/"),
                "situacao_atual": str(r.get("status_operacao") or ""),
                "data_postagem": str(r.get("data_postagem") or ""),
                "ultima_atualizacao": str(r.get("data_operacao") or ""),
                "previsao_entrega": str(r.get("data_previsao") or "") or detalhes_sro.get("previsao_entrega", ""),
                "timeline": detalhes_sro.get("eventos", [])
            })

    if not resultados:
        return {"sucesso": False, "mensagem": f"Nenhum envio encontrado para '{termo}'."}

    return {"sucesso": True, "total": len(resultados), "envios": resultados}


def handle_mcp_message(msg: Dict[str, Any]) -> Dict[str, Any]:
    """Processa mensagens JSON-RPC 2.0 do protocolo MCP."""
    msg_id = msg.get("id")
    method = msg.get("method")
    params = msg.get("params") or {}

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": msg_id,
            "result": {
                "protocolVersion": "2024-11-05",
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "drp-shalom-rastreamento", "version": "1.0.0"}
            }
        }

    if method == "tools/list":
        return {
            "jsonrpc": "2.0",
            "id": msg_id,
            "result": {
                "tools": [
                    {
                        "name": "rastrear_pedido",
                        "description": "Consulta a situação atual, última movimentação, transportadora e previsão de entrega de um pedido, nota fiscal (NF) ou código de rastreio (Correios, J&T Express, Total Express ou Roberto Souza).",
                        "inputSchema": {
                            "type": "object",
                            "properties": {
                                "termo": {
                                    "type": "string",
                                    "description": "Número do pedido, número da NF ou código de rastreio (ex: 18772, 69414, TXAQ657538450tx, 888031040688901, SZ100000357BR)."
                                }
                            },
                            "required": ["termo"]
                        }
                    }
                ]
            }
        }

    if method == "tools/call":
        name = params.get("name")
        args = params.get("arguments") or {}
        if name == "rastrear_pedido":
            res = _buscar_rastreio(args.get("termo", ""))
            return {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "content": [{"type": "text", "text": json.dumps(res, ensure_ascii=False, indent=2)}]
                }
            }

    return {"jsonrpc": "2.0", "id": msg_id, "error": {"code": -32601, "message": f"Método não suportado: {method}"}}


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
            if "id" not in msg:
                continue  # Notificação sem resposta esperada
            resp = handle_mcp_message(msg)
            sys.stdout.write(json.dumps(resp, ensure_ascii=False) + "\n")
            sys.stdout.flush()
        except Exception as e:
            sys.stderr.write(f"[MCP ERROR] {e}\n")
            sys.stderr.flush()


if __name__ == "__main__":
    main()
