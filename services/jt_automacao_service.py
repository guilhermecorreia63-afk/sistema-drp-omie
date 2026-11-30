import os
import time
import json
import logging
import subprocess
import uuid
import datetime
from typing import Dict, Any, List, Optional
from services.jt_xml_service import JtXmlService
from services.jt_queue_service import JtQueueService
import database as db

logger = logging.getLogger("jt_automacao_service")

class JtAutomacaoService:
    """
    Controlador de automação assistida para o Portal VIP da J&T Express (https://vip.jtjms-br.com/).
    - Prepara o lote de XMLs em pasta temporária exclusiva identificada por job_id.
    - Valida duplicidades no Turso DB e histórico antes do envio.
    - Aciona o Agente Local Playwright direcionado exclusivamente aos arquivos do lote atual.
    """

    CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
    URL_VIP = "https://vip.jtjms-br.com/"

    @classmethod
    def verificar_duplicidade_pedido(cls, chave_nfe: str, num_pedido: str) -> Optional[Dict[str, Any]]:
        """
        Verifica se a NF-e ou Pedido já possuem envio anterior confirmado na J&T Express.
        """
        try:
            q = chr(39)
            if chave_nfe:
                sql = f"SELECT * FROM fretes_transportadoras_faturados WHERE chave_nfe = {q}{chave_nfe}{q} LIMIT 1"
                df = db.executar_query(sql)
                if df is not None and not df.empty:
                    row = df.iloc[0].to_dict()
                    return {
                        "duplicado": True,
                        "motivo": f"A Chave NF-e já possui registro na J&T com código {row.get('codigo_rastreio') or 'JMS'}.",
                        "codigo_rastreio": row.get("codigo_rastreio"),
                        "status": row.get("status_operacao")
                    }

            # Checar também na tabela prepostagens se ela existir no banco
            if num_pedido:
                try:
                    from services.correios_hub_service import execute_turso_query
                    res_p = execute_turso_query(
                        "SELECT id, codigo_objeto, servico, status_impressao FROM prepostagens WHERE pedido = ? AND servico LIKE '%JT%' AND cancelado = 0 LIMIT 1",
                        [str(num_pedido)]
                    )
                    rows = res_p.get("rows") or []
                    if rows:
                        cod_obj = rows[0][1].get("value") if len(rows[0]) > 1 else ""
                        status_imp = rows[0][3].get("value") if len(rows[0]) > 3 else ""
                        return {
                            "duplicado": True,
                            "motivo": f"O Pedido #{num_pedido} já possui etiqueta emitida no DRP: {cod_obj}.",
                            "codigo_rastreio": cod_obj,
                            "status": status_imp
                        }
                except Exception:
                    pass
        except Exception as e:
            logger.warning(f"Erro ao verificar duplicidade: {e}")
        return None

    @classmethod
    def preparar_lote_xmls(cls, pedidos: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Cria um lote exclusivo (job_id), valida duplicidades e gera os XMLs oficiais.
        """
        job_id = f"job_jt_{datetime.datetime.now().strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:6]}"
        dir_xmls = JtXmlService.get_temp_dir(job_id)

        gerados = []
        falhas = []
        duplicados = []

        for p in pedidos:
            chave = str(p.get("chave_nfe") or "").strip()
            num_ped = str(p.get("numero_pedido") or p.get("numero_nf") or "").strip()

            # Verificação de Duplicidade
            dup = cls.verificar_duplicidade_pedido(chave, num_ped)
            if dup:
                duplicados.append({
                    "pedido": num_ped,
                    "chave_nfe": chave,
                    "motivo": dup["motivo"],
                    "codigo_rastreio": dup.get("codigo_rastreio")
                })
                continue

            try:
                res = JtXmlService.gerar_xml_nfe_jt(p, job_id=job_id)
                gerados.append(res)
            except Exception as e:
                logger.error(f"Erro ao gerar XML do pedido {num_ped}: {e}")
                falhas.append({"pedido": num_ped, "erro": str(e)})

        # Criar e registrar o Job na fila oficial
        if gerados:
            JtQueueService.criar_job(job_id=job_id, pedidos=pedidos, xmls_dir=dir_xmls)

        return {
            "sucesso": len(gerados) > 0,
            "job_id": job_id,
            "diretorio_xmls": dir_xmls,
            "total_gerados": len(gerados),
            "total_falhas": len(falhas),
            "total_duplicados": len(duplicados),
            "itens": gerados,
            "falhas": falhas,
            "duplicados": duplicados,
            "xmls": [
                {"nome": os.path.basename(xp), "conteudo": open(xp, "r", encoding="utf-8").read()}
                for xp in sorted(__import__("glob").glob(os.path.join(dir_xmls, "*.xml")))
            ] if dir_xmls and os.path.isdir(dir_xmls) else []
        }

    @classmethod
    def abrir_portal_vip_chrome(cls) -> Dict[str, Any]:
        """
        Abre o Google Chrome diretamente na página do VIP J&T Express com flags operacionais.
        """
        try:
            if not os.path.exists(cls.CHROME_PATH):
                # Fallback para comando start direto do Windows
                subprocess.Popen(f'start "" "{cls.URL_VIP}"', shell=True)
            else:
                subprocess.Popen([cls.CHROME_PATH, cls.URL_VIP])

            return {
                "sucesso": True,
                "url": cls.URL_VIP,
                "mensagem": "Portal VIP J&T Express aberto no Google Chrome com sucesso."
            }
        except Exception as e:
            logger.error(f"Erro ao abrir Google Chrome: {e}")
            return {"sucesso": False, "mensagem": str(e)}

    @classmethod
    def abrir_pasta_xmls(cls) -> Dict[str, Any]:
        """
        Abre a pasta local descompactada dos XMLs no Explorer do Windows para facilitar o arrasto em lote.
        """
        dir_xmls = JtXmlService.get_temp_dir()
        try:
            os.startfile(dir_xmls)
            return {"sucesso": True, "diretorio": dir_xmls}
        except Exception as e:
            return {"sucesso": False, "erro": str(e)}
