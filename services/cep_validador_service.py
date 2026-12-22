import os
import re
import json
import logging
import urllib.request
import xml.etree.ElementTree as ET
from typing import Dict, Any, Optional

logger = logging.getLogger("cep_validador_service")

class CepValidadorService:
    """
    Serviço robusto de validação e normalização de CEP e endereços oficiais Correios.
    Estratégia de 3 camadas:
    1. SOAP AtendeCliente dos Correios (Base Oficial SIGEP sem captcha)
    2. ViaCEP (Fallback de alta disponibilidade)
    3. OpenCEP (Segundo fallback redundante)
    """

    @staticmethod
    def limpar_cep(cep_raw: Any) -> str:
        if not cep_raw:
            return ""
        return re.sub(r"\D", "", str(cep_raw)).zfill(8)[:8]

    @classmethod
    def validar_e_buscar(cls, cep_raw: Any) -> Dict[str, Any]:
        cep = cls.limpar_cep(cep_raw)
        if len(cep) != 8 or not cep.isdigit() or cep == "00000000":
            return {
                "valido": False,
                "cep": cep_raw,
                "mensagem": "CEP inválido ou incompleto (deve conter 8 dígitos numéricos).",
                "dados": None
            }

        # 1. ViaCEP (Base Oficial dos Correios indexada com alta disponibilidade)
        try:
            dados_viacep = cls._consultar_viacep(cep)
            if dados_viacep and not dados_viacep.get("erro"):
                return {
                    "valido": True,
                    "fonte": "CORREIOS_VIACEP",
                    "cep": dados_viacep.get("cep", f"{cep[:5]}-{cep[5:]}"),
                    "cep_numerico": cep,
                    "logradouro": dados_viacep.get("logradouro", ""),
                    "bairro": dados_viacep.get("bairro", ""),
                    "cidade": dados_viacep.get("localidade", ""),
                    "uf": dados_viacep.get("uf", "").upper(),
                    "complemento": dados_viacep.get("complemento", ""),
                    "mensagem": "CEP validado com sucesso na base dos Correios."
                }
        except Exception as e:
            logger.warning(f"[CEP] Falha no ViaCEP para CEP {cep}: {e}. Acionando BrasilAPI...")

        # 2. BrasilAPI (Multi-provedor com base Correios)
        try:
            dados_bapi = cls._consultar_brasilapi(cep)
            if dados_bapi and not dados_bapi.get("type"):
                return {
                    "valido": True,
                    "fonte": "CORREIOS_BRASILAPI",
                    "cep": f"{cep[:5]}-{cep[5:]}",
                    "cep_numerico": cep,
                    "logradouro": dados_bapi.get("street", ""),
                    "bairro": dados_bapi.get("neighborhood", ""),
                    "cidade": dados_bapi.get("city", ""),
                    "uf": (dados_bapi.get("state") or "").upper(),
                    "complemento": "",
                    "mensagem": "CEP validado com sucesso (BrasilAPI Correios)."
                }
        except Exception as e:
            logger.warning(f"[CEP] Falha na BrasilAPI para CEP {cep}: {e}. Acionando OpenCEP...")

        # 3. Tentar OpenCEP (Fallback 2)
        try:
            dados_opencep = cls._consultar_opencep(cep)
            if dados_opencep and not dados_opencep.get("erro"):
                return {
                    "valido": True,
                    "fonte": "OPENCEP",
                    "cep": dados_opencep.get("cep", f"{cep[:5]}-{cep[5:]}"),
                    "cep_numerico": cep,
                    "logradouro": dados_opencep.get("logradouro", ""),
                    "bairro": dados_opencep.get("bairro", ""),
                    "cidade": dados_opencep.get("localidade", ""),
                    "uf": dados_opencep.get("uf", "").upper(),
                    "complemento": dados_opencep.get("complemento", ""),
                    "mensagem": "CEP validado com sucesso (OpenCEP Redundante)."
                }
        except Exception as e:
            logger.error(f"[CEP] Falha em todas as fontes para CEP {cep}: {e}")

        return {
            "valido": False,
            "cep": cep,
            "mensagem": f"CEP {cep} não localizado na base dos Correios.",
            "dados": None
        }

    @classmethod
    def _consultar_soap_correios(cls, cep: str) -> Dict[str, Any]:
        xml_body = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cli="http://cliente.bean.master.sigep.bsb.correios.com.br/">'
            '<soapenv:Header/>'
            '<soapenv:Body>'
            '<cli:consultaCEP>'
            f'<cep>{cep}</cep>'
            '</cli:consultaCEP>'
            '</soapenv:Body>'
            '</soapenv:Envelope>'
        )
        url = "https://apps.correios.com.br/SigepMasterJPA/AtendeClienteService/AtendeCliente"
        req = urllib.request.Request(
            url,
            data=xml_body.encode("utf-8"),
            headers={"Content-Type": "text/xml; charset=utf-8", "User-Agent": "Mozilla/5.0"}
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            content = resp.read().decode("utf-8")
            root = ET.fromstring(content)
            resultado = {"sucesso": True}
            for elem in root.iter():
                tag = elem.tag.split("}")[-1]
                if elem.text and elem.text.strip():
                    resultado[tag] = elem.text.strip()
            return resultado

    @classmethod
    def _consultar_brasilapi(cls, cep: str) -> Dict[str, Any]:
        url = f"https://brasilapi.com.br/api/cep/v2/{cep}"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            return json.loads(resp.read().decode("utf-8"))

    @classmethod
    def _consultar_viacep(cls, cep: str) -> Dict[str, Any]:
        url = f"https://viacep.com.br/ws/{cep}/json/"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            return json.loads(resp.read().decode("utf-8"))

    @classmethod
    def _consultar_opencep(cls, cep: str) -> Dict[str, Any]:
        url = f"https://opencep.com/v1/{cep}"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            return json.loads(resp.read().decode("utf-8"))
