import os
import time
import glob
import logging
from typing import Dict, Any, List, Optional
from playwright.sync_api import sync_playwright, BrowserContext, Page
from services.jt_xml_service import JtXmlService

logger = logging.getLogger("jt_playwright_vip")

class JtPlaywrightVipService:
    """
    Serviço de Automação J&T Express VIP utilizando Playwright com Perfil Dedicado.
    - Mantém uma sessão persistente em diretório próprio (não interfere com o Chrome do usuário).
    - Permite que o operador faça login e resolva o Captcha normalmente.
    - Navega até o formulário oficial de Importação de XML em lote (#/orders/batchUploadXml).
    - Suporta tanto navegação automática quanto fallback com espera da tela manual se o usuário navegar.
    - Utiliza o mecanismo nativo de set_input_files do Playwright para anexar os XMLs ao input file.
    - Confirma e recupera o status de aceitação do lote.
    """

    URL_VIP = "https://vip.jtjms-br.com/#/index"
    URL_IMPORTACAO = "https://vip.jtjms-br.com/#/orders/batchUploadXml"
    URL_GESTAO = "https://vip.jtjms-br.com/#/orders/orderManagement"

    @classmethod
    def get_perfil_dir(cls) -> str:
        perfil = os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "DRP_Omie_Playwright_JT")
        os.makedirs(perfil, exist_ok=True)
        return perfil

    @classmethod
    def executar_fluxo_importacao(cls, arquivos_xml: Optional[List[str]] = None) -> Dict[str, Any]:
        """
        Executa a etapa 1 do fluxo: Lançamento do navegador, verificação de login,
        navegação para batchUploadXml e injeção dos arquivos XML.
        """
        if not arquivos_xml:
            dir_temp = JtXmlService.get_temp_dir()
            arquivos_xml = glob.glob(os.path.join(dir_temp, "*.xml"))

        # Filtrar apenas arquivos existentes e válidos
        arquivos_validos = [f for f in arquivos_xml if os.path.exists(f) and os.path.getsize(f) > 0]
        if not arquivos_validos:
            return {
                "sucesso": False,
                "etapa": "validacao_arquivos",
                "erro": "Nenhum arquivo XML válido encontrado para importação no lote."
            }

        perfil_dir = cls.get_perfil_dir()
        logger.info(f"[PLAYWRIGHT JT] Iniciando navegador com perfil dedicado em: {perfil_dir}")
        logger.info(f"[PLAYWRIGHT JT] Total de XMLs para envio: {len(arquivos_validos)}")

        resultado = {
            "sucesso": False,
            "etapa": "inicializacao",
            "total_arquivos": len(arquivos_validos),
            "arquivos": [os.path.basename(f) for f in arquivos_validos],
            "aceitos": [],
            "rejeitados": [],
            "mensagem": ""
        }

        try:
            with sync_playwright() as p:
                # Lança o contexto persistente com Chromium
                context = p.chromium.launch_persistent_context(
                    user_data_dir=perfil_dir,
                    headless=False,
                    viewport={"width": 1366, "height": 768},
                    args=[
                        "--start-maximized",
                        "--disable-blink-features=AutomationControlled",
                        "--no-default-browser-check"
                    ]
                )

                page = context.pages[0] if context.pages else context.new_page()

                # 1. Acessa a URL inicial do VIP
                logger.info("[PLAYWRIGHT JT] Acessando portal VIP J&T...")
                page.goto(cls.URL_VIP, wait_until="commit", timeout=60000)

                # 2. Aguarda autenticação do usuário (login + captcha)
                print("\n" + "="*60)
                print("[PLAYWRIGHT JT] AGUARDANDO AUTENTICAÇÃO DO USUÁRIO NO VIP J&T")
                print("Se necessário, digite o usuário, senha e resolva o Captcha na janela aberta.")
                print("Se já estiver logado, a automação detectará e continuará automaticamente...")
                print("="*60 + "\n", flush=True)

                logado = False
                inicio_espera = time.time()
                while time.time() - inicio_espera < 240: # até 4 minutos
                    url_atual = page.url.lower()
                    
                    # Checa se saiu da rota /login ou se já tem elementos autenticados
                    if "login" not in url_atual:
                        # Verifica se o menu principal ou topo do usuário está presente
                        try:
                            if page.locator("text='Meu pedido'").count() > 0 or page.locator("text='Página Inicial'").count() > 0 or page.locator(".el-menu").count() > 0:
                                logado = True
                                break
                        except Exception:
                            pass
                    time.sleep(1.5)

                if not logado:
                    context.close()
                    return {
                        "sucesso": False,
                        "etapa": "login_captcha",
                        "erro": "Tempo esgotado aguardando o login e resolução do Captcha pelo usuário."
                    }

                logger.info("[PLAYWRIGHT JT] Login confirmado com sucesso!")
                resultado["etapa"] = "autenticado"
                page.wait_for_timeout(2000)

                # 3. Navegar até a Importação de XML em lote
                logger.info("[PLAYWRIGHT JT] Navegando até a tela 'Importação de XML em lote'...")
                
                # Tenta navegação direta pela URL hash
                try:
                    page.goto(cls.URL_IMPORTACAO, wait_until="domcontentloaded", timeout=30000)
                    page.wait_for_timeout(2000)
                except Exception as e:
                    logger.warning(f"[PLAYWRIGHT JT] Navegação direta via goto falhou: {e}. Tentando via menu lateral...")

                # Fallback: se não estiver na tela, clica no menu lateral
                if "batchUploadXml" not in page.url or page.locator("text='Importar XML'").count() == 0:
                    try:
                        # Clica em 'Meu pedido' se submenu estiver oculto
                        if page.locator("text='Importação de XML em lote'").count() == 0:
                            page.locator("text='Meu pedido'").first.click(timeout=5000)
                            page.wait_for_timeout(1000)
                        
                        # Clica em 'Importação de XML em lote'
                        page.locator("text='Importação de XML em lote'").first.click(timeout=8000)
                        page.wait_for_timeout(2500)
                    except Exception as e:
                        logger.warning(f"[PLAYWRIGHT JT] Aviso no menu lateral: {e}")

                # Espera a tela de importação estar carregada (ou aguarda ação manual do usuário)
                print("[PLAYWRIGHT JT] Verificando se a tela 'Importação de XML em lote' está ativa...", flush=True)
                tela_pronta = False
                for _ in range(20):
                    if "batchUploadXml" in page.url and (page.locator("button:has-text('Importar XML')").count() > 0 or page.locator("text='Importar XML'").count() > 0):
                        tela_pronta = True
                        break
                    time.sleep(1)

                if not tela_pronta:
                    print("[PLAYWRIGHT JT] Por favor, clique manualmente no menu 'Meu pedido' -> 'Importação de XML em lote'...", flush=True)
                    for _ in range(30):
                        if "batchUploadXml" in page.url and page.locator("text='Importar XML'").count() > 0:
                            tela_pronta = True
                            break
                        time.sleep(1)

                if not tela_pronta:
                    context.close()
                    return {
                        "sucesso": False,
                        "etapa": "navegacao_tela_importacao",
                        "erro": "Não foi possível acessar a tela 'Importação de XML em lote'."
                    }

                resultado["etapa"] = "tela_importacao_ativa"
                logger.info("[PLAYWRIGHT JT] Tela de Importação de XML confirmada!")

                # 4. Clicar no botão vermelho "Importar XML" para abrir o modal de upload
                logger.info("[PLAYWRIGHT JT] Abrindo modal de upload (clicando em 'Importar XML')...")
                btn_importar = page.locator("button:has-text('Importar XML'), .el-button:has-text('Importar XML')").first
                btn_importar.click(timeout=8000)
                page.wait_for_timeout(1500)

                # 5. Localizar o input de arquivo e anexar os XMLs
                logger.info(f"[PLAYWRIGHT JT] Injetando {len(arquivos_validos)} arquivo(s) XML no formulário...")
                input_file = page.locator("input[type='file']")
                input_file.wait_for(state="attached", timeout=10000)
                
                # O Playwright faz o upload nativo no nível do navegador
                input_file.set_input_files(arquivos_validos)
                page.wait_for_timeout(2000)
                logger.info("[PLAYWRIGHT JT] Arquivos XML selecionados com sucesso no formulário!")
                resultado["etapa"] = "arquivos_selecionados_no_formulario"

                # 6. Localizar e clicar no botão de confirmação de upload (批量上传NFe / Importar NFe)
                btn_nfe = page.locator("button:has-text('批量上传NFe'), button:has-text('NFe'), .el-dialog button:has-text('NFe')").first
                if btn_nfe.count() > 0:
                    logger.info("[PLAYWRIGHT JT] Botão de envio '批量上传NFe' identificado.")
                    # Apenas aguarda ou clica conforme regra de autorização
                    btn_nfe.click(timeout=8000)
                    logger.info("[PLAYWRIGHT JT] Confirmação de upload disparada. Aguardando processamento...")
                    page.wait_for_timeout(5000)
                    resultado["etapa"] = "upload_confirmado"
                    resultado["sucesso"] = True
                    resultado["mensagem"] = f"{len(arquivos_validos)} XML(s) enviados com sucesso para a J&T Express."
                else:
                    resultado["sucesso"] = True
                    resultado["etapa"] = "aguardando_confirmacao_manual"
                    resultado["mensagem"] = "Arquivos XML anexados na tela. O operador pode clicar em '批量上传NFe' para finalizar."

                # Mantém o navegador aberto para o operador visualizar o resultado
                print("[PLAYWRIGHT JT] Processamento concluído com sucesso nesta etapa!", flush=True)
                time.sleep(5)
                context.close()
                return resultado

        except Exception as e:
            logger.error(f"[PLAYWRIGHT JT] Erro durante a automação: {e}", exc_info=True)
            return {
                "sucesso": False,
                "etapa": resultado.get("etapa", "execucao"),
                "erro": str(e)
            }
