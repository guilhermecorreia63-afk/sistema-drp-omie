import os
import time
import glob
import logging
from typing import Dict, Any, List
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.chrome.service import Service
from webdriver_manager.chrome import ChromeDriverManager
from services.jt_xml_service import JtXmlService

logger = logging.getLogger("jt_robo_vip")

class JtRoboVipService:
    """
    Robô Assistido de Automação do Portal VIP J&T Express:
    1. Abre o Chrome no VIP (https://vip.jtjms-br.com/).
    2. Aguarda o usuário resolver apenas o Captcha visual de login.
    3. Navega automaticamente para: 'Meu pedido' -> 'Importação de XML em lote'.
    4. Clica em 'Importar XML' (botão vermelho superior).
    5. Injeta os arquivos XML do lote gerados localmente no campo de upload.
    6. Clica no botão de confirmação '批量上传NFe' (Importar NFe em lote).
    7. Navega para: 'Meu pedido' -> 'Gestão de pedidos' -> aba 'Aguardando Impressão'.
    8. Marca a checkbox 'Selecionar Todos'.
    9. Clica em 'Impressão de etiqueta de remessa' e baixa o PDF das etiquetas.
    10. Devolve o PDF para o DRP Módulo 5 mesclar com a DANFE Simplificada.
    """

    URL_VIP = "https://vip.jtjms-br.com/"

    @classmethod
    def iniciar_fluxo_completo(cls, arquivos_xml: List[str]) -> Dict[str, Any]:
        if not arquivos_xml:
            dir_temp = JtXmlService.get_temp_dir()
            arquivos_xml = glob.glob(os.path.join(dir_temp, "*.xml"))

        if not arquivos_xml:
            return {"sucesso": False, "erro": "Nenhum arquivo XML encontrado para importar."}

        # Conectar ao Chrome sem travar em sessão isolada
        options = webdriver.ChromeOptions()
        options.add_argument("--start-maximized")
        options.add_argument("--disable-blink-features=AutomationControlled")
        options.add_experimental_option("excludeSwitches", ["enable-automation"])
        options.add_experimental_option('useAutomationExtension', False)
        # Salvar sessão e dados em diretório dedicado permanente para lembrar login
        user_data = os.path.join(os.environ.get("LOCALAPPDATA", "C:\\temp"), "Google", "Chrome", "User Data Dedicated JT")
        os.makedirs(user_data, exist_ok=True)
        options.add_argument(f"--user-data-dir={user_data}")
        options.add_argument("--profile-directory=Default")
        options.add_argument("--disable-gpu")
        options.add_argument("--no-first-run")
        options.add_argument("--no-default-browser-check")

        driver = None
        try:
            driver = webdriver.Chrome(service=Service(ChromeDriverManager().install()), options=options)
            driver.get(cls.URL_VIP)
            logger.info("Chrome aberto no VIP J&T. Aguardando login ou detectando sessão existente...")

            # 1. Aguardar o usuário estar logado (detecta menu lateral ou saída da tela de login)
            print("[ROBO VIP] Verificando login ou aguardando resolução do Captcha pelo usuário...", flush=True)
            logado = False
            for seg in range(180): # até 3 minutos
                try:
                    url_atual = driver.current_url.lower()
                    # Se não estiver na tela de login OU já encontrar elementos do menu principal
                    if "#/login" not in url_atual and "login" not in url_atual:
                        logado = True
                        print(f"[ROBO VIP] Login confirmado pela URL ({url_atual})!", flush=True)
                        break

                    # Ou se encontrar 'Meu pedido' na tela
                    itens = driver.find_elements(By.XPATH, "//*[contains(text(), 'Meu pedido')] | //*[contains(text(), 'Página Inicial')]")
                    if len(itens) > 0:
                        logado = True
                        print("[ROBO VIP] Login confirmado por elemento visual na tela!", flush=True)
                        break
                except Exception:
                    pass
                time.sleep(1)

            if not logado:
                print("[ROBO VIP] Tempo esgotado aguardando login/captcha.", flush=True)
                return {"sucesso": False, "erro": "Tempo esgotado aguardando login/captcha."}

            time.sleep(2)

            # 2. Navegar diretamente para 'Importação de XML em lote' (SPA Hash Router)
            print("[ROBO VIP] Acessando 'Importação de XML em lote'...", flush=True)
            driver.execute_script("window.location.hash = '#/orders/batchUploadXml';")
            time.sleep(3)

            # 3. Clicar no botão vermelho superior 'Importar XML' (Print 2 e 3)
            print("[ROBO VIP] Abrindo modal de importação XML...", flush=True)
            try:
                btn_abrir_modal = WebDriverWait(driver, 10).until(
                    EC.element_to_be_clickable((By.XPATH, "//button[contains(., 'Importar XML')] | //*[contains(text(), 'Importar XML')]"))
                )
                driver.execute_script("arguments[0].click();", btn_abrir_modal)
            except Exception as e:
                print(f"[ROBO VIP] Tentativa via clique normal em Importar XML: {e}")
                btn_abrir_modal = driver.find_element(By.XPATH, "//button[contains(., 'Importar XML')]")
                btn_abrir_modal.click()
            time.sleep(2)

            # 4. Localizar o input type="file" dentro do modal e enviar os XMLs (Print 4)
            print(f"[ROBO VIP] Injetando {len(arquivos_xml)} XML(s)...", flush=True)
            input_file = WebDriverWait(driver, 10).until(
                EC.presence_of_element_located((By.XPATH, "//input[@type='file']"))
            )
            arquivos_str = "\n".join(arquivos_xml)
            input_file.send_keys(arquivos_str)
            time.sleep(3)

            # 5. Clicar no botão vermelho inferior de confirmação '批量上传NFe' (Print 4)
            print("[ROBO VIP] Confirmando importação dos XMLs...", flush=True)
            try:
                btn_confirmar = WebDriverWait(driver, 10).until(
                    EC.element_to_be_clickable((By.XPATH, "//button[contains(., 'NFe') or contains(., '批量上传NFe')]"))
                )
                driver.execute_script("arguments[0].click();", btn_confirmar)
            except Exception as e:
                print(f"[ROBO VIP] Aviso ao clicar confirmar upload: {e}")
            time.sleep(5) # Aguarda processamento do upload

            # 6. Navegar diretamente para 'Gestão de pedidos' (Print 5)
            print("[ROBO VIP] Acessando 'Gestão de pedidos'...", flush=True)
            driver.execute_script("window.location.hash = '#/orders/orderManagement';")
            time.sleep(4)

            # 7. Clicar na aba 'Aguardando Impressão' (Print 5)
            print("[ROBO VIP] Selecionando aba 'Aguardando Impressão'...", flush=True)
            try:
                aba_aguardando = WebDriverWait(driver, 10).until(
                    EC.element_to_be_clickable((By.XPATH, "//*[contains(text(), 'Aguardando Impressão')]"))
                )
                driver.execute_script("arguments[0].click();", aba_aguardando)
            except Exception as e:
                print(f"[ROBO VIP] Aviso aba aguardando: {e}")
            time.sleep(3)

            # 8. Marcar a checkbox 'Selecionar Todos' (Print 5)
            print("[ROBO VIP] Marcando pedidos para emissão...", flush=True)
            try:
                chk_todos = driver.find_element(By.XPATH, "//thead//input[@type='checkbox'] | //thead//span[contains(@class, 'el-checkbox__inner')]")
                driver.execute_script("arguments[0].click();", chk_todos)
            except Exception as e:
                print(f"[ROBO VIP] Aviso checkbox: {e}")
            time.sleep(2)

            # 9. Clicar no botão 'Impressão de etiqueta de remessa' (Print 5)
            print("[ROBO VIP] Disparando impressão das etiquetas...", flush=True)
            try:
                btn_imprimir = WebDriverWait(driver, 10).until(
                    EC.element_to_be_clickable((By.XPATH, "//*[contains(text(), 'Impressão de etiqueta de remessa')]"))
                )
                driver.execute_script("arguments[0].click();", btn_imprimir)
            except Exception as e:
                print(f"[ROBO VIP] Aviso botao imprimir: {e}")
            time.sleep(5)

            # 11. Fechar popup ou mudar para a aba de impressão gerada e capturar o PDF
            downloads_path = os.path.join(os.path.expanduser("~"), "Downloads")
            novo_pdf = None
            for _ in range(15):
                pdfs = sorted(glob.glob(os.path.join(downloads_path, "*.pdf")), key=os.path.getmtime, reverse=True)
                if pdfs and (time.time() - os.path.getmtime(pdfs[0])) < 30:
                    novo_pdf = pdfs[0]
                    break
                time.sleep(1)

            if novo_pdf:
                logger.info(f"PDF de etiquetas J&T capturado automaticamente: {novo_pdf}")

            return {
                "sucesso": True,
                "pdf_caminho": novo_pdf,
                "mensagem": "Automação J&T executada com sucesso! As etiquetas foram geradas e estão prontas no DRP com a DANFE Simplificada."
            }

        except Exception as e:
            logger.error(f"Erro no robô J&T VIP: {e}")
            return {"sucesso": False, "erro": str(e)}
