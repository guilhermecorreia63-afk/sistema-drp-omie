import os
import json
import sqlite3
import datetime
from typing import Dict, Any, List, Optional

class JtQueueService:
    """
    Gerenciador de Fila de Trabalhos e Persistência de Lotes J&T:
    - Compatível com SQLite local e expansível para Turso DB (Vercel).
    - Registra id do lote, pedidos vinculados, XMLs, status, logs de progresso e resultados.
    """

    if os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV") or os.path.exists("/var/task"):
        DB_PATH = os.path.join("/tmp", "jt_queue.db")
    else:
        DB_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "jt_queue.db")

    @classmethod
    def get_connection(cls) -> sqlite3.Connection:
        os.makedirs(os.path.dirname(cls.DB_PATH), exist_ok=True)
        conn = sqlite3.connect(cls.DB_PATH)
        conn.row_factory = sqlite3.Row
        return conn

    @classmethod
    def inicializar_banco(cls):
        with cls.get_connection() as conn:
            cur = conn.cursor()
            cur.execute("""
            CREATE TABLE IF NOT EXISTS jt_jobs (
                id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                status TEXT NOT NULL,
                pedidos_json TEXT NOT NULL,
                total_pedidos INTEGER NOT NULL,
                xmls_dir TEXT,
                resultado_json TEXT,
                etapa_atual TEXT,
                mensagem TEXT,
                erros TEXT
            )
            """)
            conn.commit()

    @classmethod
    def criar_job(cls, job_id: str, pedidos: List[Dict[str, Any]], xmls_dir: str) -> Dict[str, Any]:
        cls.inicializar_banco()
        agora = datetime.datetime.now().isoformat()
        with cls.get_connection() as conn:
            cur = conn.cursor()
            cur.execute("""
            INSERT OR REPLACE INTO jt_jobs 
            (id, created_at, updated_at, status, pedidos_json, total_pedidos, xmls_dir, etapa_atual, mensagem)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                job_id,
                agora,
                agora,
                "XML_PREPARADO",
                json.dumps(pedidos, ensure_ascii=False),
                len(pedidos),
                xmls_dir,
                "XML_PREPARADO",
                f"{len(pedidos)} XML(s) preparado(s) e aguardando Agente Local."
            ))
            conn.commit()
        return {"job_id": job_id, "status": "XML_PREPARADO"}

    @classmethod
    def atualizar_status(cls, job_id: str, status: str, etapa: str, mensagem: str, resultado: Optional[Dict[str, Any]] = None, erro: Optional[str] = None):
        agora = datetime.datetime.now().isoformat()
        with cls.get_connection() as conn:
            cur = conn.cursor()
            cur.execute("""
            UPDATE jt_jobs 
            SET updated_at = ?, status = ?, etapa_atual = ?, mensagem = ?,
                resultado_json = COALESCE(?, resultado_json),
                erros = COALESCE(?, erros)
            WHERE id = ?
            """, (
                agora,
                status,
                etapa,
                mensagem,
                json.dumps(resultado, ensure_ascii=False) if resultado else None,
                erro,
                job_id
            ))
            conn.commit()

    @classmethod
    def obter_job(cls, job_id: str) -> Optional[Dict[str, Any]]:
        cls.inicializar_banco()
        with cls.get_connection() as conn:
            cur = conn.cursor()
            cur.execute("SELECT * FROM jt_jobs WHERE id = ?", (job_id,))
            row = cur.fetchone()
            if not row:
                return None
            return {
                "id": row["id"],
                "created_at": row["created_at"],
                "updated_at": row["updated_at"],
                "status": row["status"],
                "etapa_atual": row["etapa_atual"],
                "mensagem": row["mensagem"],
                "total_pedidos": row["total_pedidos"],
                "pedidos": json.loads(row["pedidos_json"]) if row["pedidos_json"] else [],
                "xmls_dir": row["xmls_dir"],
                "resultado": json.loads(row["resultado_json"]) if row["resultado_json"] else None,
                "erros": row["erros"]
            }

    @classmethod
    def obter_proximo_job_pendente(cls) -> Optional[Dict[str, Any]]:
        cls.inicializar_banco()
        with cls.get_connection() as conn:
            cur = conn.cursor()
            cur.execute("SELECT * FROM jt_jobs WHERE status IN ('XML_PREPARADO', 'AGUARDANDO_AGENTE') ORDER BY created_at ASC LIMIT 1")
            row = cur.fetchone()
            if not row:
                return None
            return cls.obter_job(row["id"])
