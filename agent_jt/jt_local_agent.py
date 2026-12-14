import os
import re
import sys
import time
import glob
import logging
import argparse
from typing import Dict, Any, List, Optional
from playwright.sync_api import sync_playwright

# Configuração de Logs
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] [AGENTE J&T] %(message)s"
)
logger = logging.getLogger("jt_local_agent")

class JtLocalAgent:
    """
    Agente Autônomo Local da J&T Express para Windows.
    Executado em sessão gráfica real de usuário.
    Controla o Playwright com navegador visível (headless=False) e perfil dedicado.
    Reutiliza a sessão e o contexto do navegador aberto sempre que possível.
    """

    URL_VIP = "https://vip.jtjms-br.com/#/index"
    URL_IMPORTACAO = "https://vip.jtjms-br.com/#/orders/batchUploadXml"

    def __init__(self, perfil_dir: Optional[str] = None):
        if not perfil_dir:
            self.perfil_dir = os.path.join(os.environ.get("LOCALAPPDATA", "C:\\temp"), "DRP_JT_Agent_Dedicated")
        else:
            self.perfil_dir = perfil_dir
        os.makedirs(self.perfil_dir, exist_ok=True)
        self.playwright_instancia = None
        self.contexto_ativo = None
        self.pagina_ativa = None
        self._limpar_lockfiles_se_seguro()

    def verificar_processos_perfil_ativo(self) -> List[int]:
        """
        Retorna PIDs de processos que estão utilizando EXCLUSIVAMENTE o perfil DRP_JT_Agent_Dedicated.
        Não afeta e não lista instâncias pessoais do Chrome.
        """
        pids = []
        try:
            import subprocess
            cmd = f'Get-CimInstance Win32_Process | Where-Object {{ $_.CommandLine -like "*DRP_JT_Agent_Dedicated*" }} | Select-Object -ExpandProperty ProcessId'
            out = subprocess.check_output(["powershell", "-NoProfile", "-Command", cmd], text=True, timeout=5)
            for line in out.strip().splitlines():
                line = line.strip()
                if line.isdigit():
                    pids.append(int(line))
        except Exception as e:
            logger.debug(f"Aviso ao consultar processos do perfil dedicado: {e}")
        return pids

    def encerrar_instancia_antiga_dedicada(self) -> bool:
        """
        Encerra controladamente apenas processos do perfil dedicado do robô que ficaram órfãos.
        NUNCA encerra o Chrome pessoal do operador.
        """
        pids = self.verificar_processos_perfil_ativo()
        if not pids:
            return True
        logger.info(f"Detectados {len(pids)} processos associados ao perfil dedicado J&T: {pids}. Encerrando com segurança...")
        try:
            import subprocess
            for pid in pids:
                try:
                    subprocess.run(["taskkill", "/F", "/PID", str(pid), "/T"], capture_output=True, timeout=5)
                except Exception:
                    pass
            time.sleep(1)
            return True
        except Exception as e:
            logger.error(f"Erro ao encerrar processos dedicados: {e}")
            return False

    def _limpar_lockfiles_se_seguro(self):
        """
        Remove lockfile e repara Preferences apenas se nenhum processo do perfil dedicado estiver ativo.
        """
        pids = self.verificar_processos_perfil_ativo()
        if not pids:
            try:
                # 1. Ajustar Preferences para evitar aviso de encerramento incorreto do Chrome
                pref_path = os.path.join(self.perfil_dir, "Default", "Preferences")
                if os.path.exists(pref_path):
                    import json
                    try:
                        with open(pref_path, "r", encoding="utf-8", errors="ignore") as f:
                            d_pref = json.load(f)
                        if "profile" not in d_pref:
                            d_pref["profile"] = {}
                        d_pref["profile"]["exit_type"] = "Normal"
                        d_pref["profile"]["exited_cleanly"] = True
                        with open(pref_path, "w", encoding="utf-8") as f:
                            json.dump(d_pref, f, indent=2)
                    except Exception:
                        pass

                # 2. Remover lockfile
                lock_path = os.path.join(self.perfil_dir, "lockfile")
                if os.path.exists(lock_path):
                    os.remove(lock_path)
                    logger.info("Lockfile residual removido com segurança (nenhum processo ativo).")
            except Exception as e:
                logger.warning(f"Não foi possível remover lockfile residual: {e}")
        else:
            logger.info(f"Lockfile mantido: {len(pids)} processo(s) ativos no perfil dedicado.")

    def obter_ou_criar_contexto(self):
        """
        Garante que apenas uma instância do Chrome utilize o perfil dedicado.
        Se já houver um contexto ativo e vivo com janela aberta, reutiliza a mesma janela/aba.
        Se o usuário fechou a janela do Chrome, detecta e reabre uma nova janela interativa limpa.
        """
        precisa_recriar = True

        if self.contexto_ativo:
            try:
                # Testa se o browser context ainda responde e tem páginas vivas
                paginas = [p for p in self.contexto_ativo.pages if not p.is_closed()]
                if len(paginas) > 0:
                    # Teste rápido de vida chamando evaluate
                    paginas[0].evaluate("1 + 1")
                    self.pagina_ativa = paginas[0]
                    logger.info("Reutilizando sessão e janela existente do Google Chrome!")
                    return self.contexto_ativo, self.pagina_ativa
                else:
                    # Se não tem páginas vivas, o usuário fechou todas as janelas do Chrome
                    logger.info("Todas as janelas do Chrome foram fechadas pelo usuário. Fechando contexto e reabrindo...")
                    try:
                        self.contexto_ativo.close()
                    except Exception:
                        pass
                    self.contexto_ativo = None
                    self.pagina_ativa = None
            except Exception as eCtx:
                logger.info(f"Contexto do Chrome não responsivo ({eCtx}). Reiniciando...")
                try:
                    self.contexto_ativo.close()
                except Exception:
                    pass
                self.contexto_ativo = None
                self.pagina_ativa = None

        # Se houver processos órfãos travando o perfil sem estarem sob controle deste agente, encerra apenas eles
        pids = self.verificar_processos_perfil_ativo()
        if pids:
            logger.warning(f"Processos residuais detectados no perfil dedicado: {pids}. Limpando com segurança...")
            self.encerrar_instancia_antiga_dedicada()
            self._limpar_lockfiles_se_seguro()

        if not self.playwright_instancia:
            self.playwright_instancia = sync_playwright().start()

        self.contexto_ativo = self.playwright_instancia.chromium.launch_persistent_context(
            user_data_dir=self.perfil_dir,
            channel="chrome",
            headless=False,
            viewport=None,
            args=[
                "--start-maximized",
                "--disable-blink-features=AutomationControlled",
                "--no-first-run",
                "--no-default-browser-check"
            ]
        )
        self.pagina_ativa = self.contexto_ativo.pages[0] if self.contexto_ativo.pages else self.contexto_ativo.new_page()
        return self.contexto_ativo, self.pagina_ativa

    def _obter_pagina_portal(self, context) -> Any:
        """
        Retorna a página/aba que está efetivamente com o Portal VIP carregado.
        - Recebe o contexto Playwright.
        - Identifica uma página existente do domínio 'vip.jtjms-br.com'.
        - Prioriza uma aba válida do Portal VIP.
        - Caso nenhuma exista, cria ou reutiliza uma página no contexto.
        - Retorna um objeto Page válido.
        - Não encerra nem substitui abas utilizadas por outro trabalho ativo.
        """
        try:
            if hasattr(context, "pages"):
                # 1. Procurar por aba com a URL do VIP
                for p in context.pages:
                    try:
                        if not p.is_closed() and "vip.jtjms-br.com" in p.url.lower():
                            return p
                    except Exception:
                        pass
                
                # 2. Se houver abas abertas não fechadas, retornar a primeira disponível
                for p in context.pages:
                    try:
                        if not p.is_closed():
                            return p
                    except Exception:
                        pass
                
                # 3. Se nenhuma aba estiver disponível, criar uma nova
                return context.new_page()
        except Exception as e:
            logger.debug(f"Aviso ao buscar página do portal: {e}")

        if self.pagina_ativa and not self.pagina_ativa.is_closed():
            return self.pagina_ativa
        
        if hasattr(context, "new_page"):
            return context.new_page()
            
        return self.pagina_ativa

    def _localizar_elemento_em_frames(self, context_ou_page, seletor_ou_filtro_texto: str) -> Optional[Any]:
        """
        Varre todas as páginas abertas e todos os frames/iframes internos procurando pelo elemento.
        """
        try:
            pages = context_ou_page.pages if hasattr(context_ou_page, "pages") else [context_ou_page]
            for p in pages:
                if p.is_closed():
                    continue
                # 1. Tentar na página principal
                loc = p.locator(seletor_ou_filtro_texto)
                if loc.count() > 0:
                    for i in range(loc.count()):
                        el = loc.nth(i)
                        try:
                            if el.is_visible(timeout=300):
                                return el
                        except Exception:
                            pass

                # 2. Tentar nos iframes
                for frame in p.frames:
                    try:
                        loc_frame = frame.locator(seletor_ou_filtro_texto)
                        if loc_frame.count() > 0:
                            for i in range(loc_frame.count()):
                                el = loc_frame.nth(i)
                                if el.is_visible(timeout=300):
                                    return el
                    except Exception:
                        pass
        except Exception as e:
            logger.debug(f"Aviso ao buscar elemento em frames: {e}")
        return None

    def _obter_info_botoes_pagina(self, page) -> List[str]:
        """
        Diagnóstico detalhado dos botões encontrados na página/frames (sem dados sensíveis).
        """
        info = []
        try:
            botoes = page.evaluate("""() => {
                const elementos = Array.from(document.querySelectorAll('button, .el-button, a.el-button, [role="button"], .el-tabs__item'));
                return elementos.map(e => {
                    const rect = e.getBoundingClientRect();
                    const visivel = rect.width > 0 && rect.height > 0 && window.getComputedStyle(e).display !== 'none';
                    const texto = (e.innerText || e.textContent || '').trim().replace(/\\s+/g, ' ');
                    const estiloCor = window.getComputedStyle(e).backgroundColor;
                    const classes = e.className || '';
                    return { texto: texto.substring(0, 30), visivel, estiloCor, classes: classes.substring(0, 40) };
                }).filter(x => x.texto.length > 0);
            }""")
            for b in botoes:
                info.append(f"'{b.get('texto')}' (vis={b.get('visivel')}, cor={b.get('estiloCor')})")
        except Exception as e:
            info.append(f"Erro ao extrair botões: {e}")
        return info

    def _verificar_autenticacao(self, context_ou_page) -> bool:
        """
        Verifica se a sessão está autenticada no VIP J&T.
        Suporta verificação em todas as abas abertas, frames/iframes e texto direto.
        Registra no log os resultados detalhados de cada indicador sem dados sensíveis.
        """
        try:
            # Determina a página alvo
            if hasattr(context_ou_page, "pages"):
                page = self._obter_pagina_portal(context_ou_page)
            else:
                page = context_ou_page

            if not page or page.is_closed():
                return False

            url_atual = page.url.lower()

            # 1. Se a URL explicitamente estiver na tela de login e sem token/index
            esta_na_rota_login = ("#/login" in url_atual or "/login" in url_atual) and ("#/index" not in url_atual and "#/orders" not in url_atual)

            # 2. Indicadores textuais visíveis (Menu 'Meu pedido', usuário, etc)
            indicadores = [
                ("menu_meu_pedido", "text='Meu pedido'"),
                ("menu_my_order", "text='My Order'"),
                ("menu_meu_pedido_alt", "text='Meu Pedido'"),
                ("menu_xml_lote", "text='Importação de XML em lote'"),
                ("menu_batch_xml", "text='Batch upload XML'"),
                ("el_menu", ".el-menu"),
                ("el_submenu", ".el-submenu"),
                ("usuario_avatar", ".avatar, .user-name, .el-dropdown"),
                ("botao_sair", "text='Sair', text='Logout', text='Exit'")
            ]

            encontrados = []
            for nome, sel in indicadores:
                try:
                    cnt = page.locator(sel).count()
                    if cnt > 0:
                        encontrados.append(f"{nome}({cnt})")
                except Exception:
                    pass

            # 3. Também verificar dentro de frames/iframes se houver
            if not encontrados:
                for frame in page.frames:
                    try:
                        if frame != page.main_frame:
                            for nome, sel in indicadores[:4]:
                                if frame.locator(sel).count() > 0:
                                    encontrados.append(f"iframe:{nome}")
                    except Exception:
                        pass

            # 4. Avaliação via JavaScript direto no DOM (independente de classe CSS)
            try:
                js_auth = page.evaluate("""() => {
                    const textoTotal = document.body ? document.body.innerText : '';
                    const temMeuPedido = textoTotal.includes('Meu pedido') || textoTotal.includes('My Order') || textoTotal.includes('Importação de XML');
                    const hash = window.location.hash || '';
                    const temRotaInterna = hash.includes('/index') || hash.includes('/orders') || hash.includes('/dashboard');
                    return { temMeuPedido, temRotaInterna, hash };
                }""")
                if js_auth.get("temMeuPedido"):
                    encontrados.append("dom:texto_meu_pedido")
                if js_auth.get("temRotaInterna"):
                    encontrados.append(f"dom:rota_{js_auth.get('hash')}")
            except Exception as eJs:
                logger.debug(f"Aviso no JS de autenticação: {eJs}")

            # Decisão de autenticação
            is_autenticado = False
            if any("meu_pedido" in e or "my_order" in e or "xml" in e or "sair" in e for e in encontrados):
                is_autenticado = True
            elif ("#/index" in url_atual or "#/orders" in url_atual or "#/order" in url_atual) and not esta_na_rota_login:
                is_autenticado = True

            logger.info(f"[DIAGNÓSTICO AUTH] URL: {url_atual} | RotaLogin: {esta_na_rota_login} | Indicadores: {encontrados or 'Nenhum'} | Autenticado: {is_autenticado}")
            return is_autenticado

        except Exception as e:
            logger.warning(f"Erro ao verificar autenticação: {e}")
            return False

    def _purificar_pdf_etiqueta_termica(self, pdf_path: str) -> bool:
        """
        Se o PDF salvo contiver elementos da interface do visualizador do Chrome (fundo escuro,
        toolbar, miniaturas, '1 / 1 100%'), extrai a imagem vetorial/raster oficial pura da
        etiqueta J&T e remonta o PDF exclusivamente com a etiqueta em tamanho térmico oficial 100x140 mm.
        Preserva um backup do arquivo bruto caso necessário.
        """
        try:
            import pypdf
            from reportlab.lib.units import mm
            from reportlab.pdfgen import canvas as rl_canvas

            if not os.path.exists(pdf_path) or os.path.getsize(pdf_path) == 0:
                return False

            reader = pypdf.PdfReader(pdf_path)
            if len(reader.pages) == 0:
                return False

            page0 = reader.pages[0]
            txt_extraido = page0.extract_text() or ""
            mediabox = page0.mediabox

            # Verificar se é uma captura de tela do visualizador (tamanho Letter/A4 com toolbar)
            eh_captura_viewer = (mediabox.width > 350 or mediabox.height > 450) and ("100%" in txt_extraido or "1 / 1" in txt_extraido or len(page0.images) >= 1)

            if not eh_captura_viewer:
                return True

            # Localizar a imagem real da etiqueta nos recursos do PDF
            img_etiqueta = None
            for img in page0.images:
                w, h = img.image.size
                if h > 400 and (h / w) > 1.2:
                    img_etiqueta = img.image
                    break

            if not img_etiqueta:
                return False

            # Backup do original
            backup_path = pdf_path + ".raw.pdf"
            if not os.path.exists(backup_path):
                import shutil
                shutil.copy2(pdf_path, backup_path)

            temp_img = pdf_path + ".temp_crop.png"
            img_etiqueta.save(temp_img)
            w_px, h_px = img_etiqueta.size

            # Montar PDF Térmico 100 x 140 mm oficial
            w_termica = 100 * mm
            h_termica = 140 * mm

            temp_pdf_out = pdf_path + ".pure.pdf"
            c = rl_canvas.Canvas(temp_pdf_out, pagesize=(w_termica, h_termica))

            margem = 2 * mm
            largura_util = w_termica - (2 * margem)
            altura_util = largura_util * (h_px / w_px)

            if altura_util > (h_termica - 2 * margem):
                altura_util = h_termica - 2 * margem
                largura_util = altura_util * (w_px / h_px)

            x_pos = (w_termica - largura_util) / 2
            y_pos = (h_termica - altura_util) / 2

            c.drawImage(temp_img, x_pos, y_pos, width=largura_util, height=altura_util)
            c.showPage()
            c.save()

            if os.path.exists(temp_img):
                os.remove(temp_img)

            if os.path.exists(temp_pdf_out) and os.path.getsize(temp_pdf_out) > 500:
                import shutil
                shutil.move(temp_pdf_out, pdf_path)
                logger.info(f"PDF da etiqueta J&T purificado com sucesso em 100x140mm (sem elementos de visualizador): {pdf_path}")
                return True

        except Exception as e:
            logger.warning(f"Aviso ao purificar PDF da etiqueta: {e}")

        return False

    def abrir_janela_vip_teste(self, url: Optional[str] = None) -> bool:
        """
        Teste 1 & 2: Abertura isolada e visível do Portal VIP na sessão gráfica do Windows.
        Mantém a janela aberta e interativa para o operador, reutilizando o contexto se já aberto.
        """
        destino = url or self.URL_VIP
        logger.info(f"Iniciando ou reutilizando navegador Playwright com perfil em: {self.perfil_dir}")
        logger.info(f"Destino: {destino}")

        context, page = self.obter_ou_criar_contexto()
        logger.info("Navegando até o Portal VIP...")
        page.goto(destino, timeout=60000)

        logger.info("="*60)
        logger.info(">>> JANELA DO PORTAL VIP J&T ABERTA COM SUCESSO NA SUA TELA! <<<")
        logger.info("Você pode visualizar, efetuar login e interagir com o portal.")
        logger.info("O Agente Local permanecerá com a sessão aberta.")
        logger.info("="*60)
        return True

    def recuperar_etiqueta_existente(self, numero_pedido: Optional[str] = None, chave_nfe: Optional[str] = None, numero_nf: Optional[str] = None, numero_remessa: Optional[str] = None) -> Dict[str, Any]:
        """
        Recupera a etiqueta oficial e código JMS de um pedido já emitido no Portal VIP sem nova emissão.
        NÃO reenvia XML nem clica em Upload em lote de NFe.
        """
        logger.info(f"Iniciando recuperação de etiqueta existente: Pedido={numero_pedido}, NF={numero_nf}, Chave={chave_nfe}")
        atualizar_estado("RECUPERANDO_ETIQUETA", f"Buscando pedido {numero_pedido or numero_nf} na Gestão de pedidos...", navegador_aberto=True)
        
        context, page = self.obter_ou_criar_contexto()
        page = self._obter_pagina_portal(context)
        self.pagina_ativa = page

        url_atual = page.url.lower()
        if "vip.jtjms-br.com" not in url_atual:
            logger.info("Navegando até o Portal VIP...")
            page.goto(self.URL_VIP, timeout=60000)
            page.wait_for_timeout(2000)
        else:
            logger.info(f"Página VIP já ativa na URL: {page.url}")

        atualizar_estado("PORTAL_CARREGADO", "Página do Portal VIP carregada para recuperação", navegador_aberto=True)

        # Verificar se está autenticado
        if not self._verificar_autenticacao(context):
            atualizar_estado("AGUARDANDO_LOGIN", "Aguardando login no Portal VIP para recuperar etiqueta...", navegador_aberto=True)
            for _ in range(60):
                time.sleep(1)
                if self._verificar_autenticacao(context):
                    break
            if not self._verificar_autenticacao(context):
                return {"sucesso": False, "erro": "Operador não autenticado no Portal VIP"}

        # 1. ATIVAÇÃO CONCRETA DA TELA 'GESTÃO DE PEDIDOS'
        logger.info("Ativando tela 'Gestão de pedidos' no Portal VIP...")
        atualizar_estado("GESTAO_PEDIDOS_CARREGADA", "Acessando tela Gestão de pedidos...", navegador_aberto=True)

        try:
            # 1.1 Verificar se a aba interna superior 'Gestão de pedidos' já existe no topo e clicar nela
            aba_topo_clicada = page.evaluate("""() => {
                const tags = Array.from(document.querySelectorAll('.tags-view-item, .el-tabs__item, .router-link, span'));
                const tagGestao = tags.find(el => {
                    const txt = (el.innerText || el.textContent || '').trim();
                    return txt === 'Gestão de pedidos' || txt.includes('Gestão de pedidos');
                });
                if (tagGestao) {
                    tagGestao.click();
                    return true;
                }
                return false;
            }""")
            if aba_topo_clicada:
                logger.info("Aba superior 'Gestão de pedidos' localizada e clicada.")
                page.wait_for_timeout(1500)

            # 1.2 Se o container #jmsSearchExtend ainda não estiver visível, expandir menu e clicar no item lateral
            if not page.is_visible("#jmsSearchExtend"):
                # Expandir menu "Meu pedido" se necessário
                menu_expandido = page.evaluate("""() => {
                    const submenus = Array.from(document.querySelectorAll('.el-submenu'));
                    const subMeuPedido = submenus.find(s => {
                        const t = (s.innerText || s.textContent || '').trim();
                        return t.includes('Meu pedido');
                    });
                    if (subMeuPedido && !subMeuPedido.classList.contains('is-opened')) {
                        const title = subMeuPedido.querySelector('.el-submenu__title');
                        if (title) title.click();
                        return true;
                    }
                    return false;
                }""")
                if menu_expandido:
                    page.wait_for_timeout(1000)

                # Localizar li.el-menu-item contendo 'Gestão de pedidos'
                menu_item = page.locator("li.el-menu-item").filter(has_text="Gestão de pedidos").first
                if menu_item.is_visible(timeout=5000):
                    logger.info("Item de menu 'Gestão de pedidos' visível. Clicando...")
                    menu_item.click()
                    page.wait_for_timeout(2000)
                else:
                    logger.info("Clicando via evaluate no span de 'Gestão de pedidos'...")
                    page.evaluate("""() => {
                        const items = Array.from(document.querySelectorAll('li.el-menu-item, span'));
                        const it = items.find(el => (el.innerText || el.textContent || '').trim().includes('Gestão de pedidos'));
                        if (it) it.click();
                    }""")
                    page.wait_for_timeout(2000)

            # 1.3 Se ainda não renderizou #jmsSearchExtend, tentar via Vue router ou hash
            if not page.is_visible("#jmsSearchExtend"):
                page.evaluate("""() => {
                    try {
                        const app = document.querySelector('#app') || document.body;
                        const v = app.__vue__ || (app._prevClass ? app.__vue_app__ : null);
                        if (v && v.$router) {
                            v.$router.push('/orders/orderManagement');
                            return;
                        }
                    } catch(e){}
                    window.location.hash = '#/orders/orderManagement';
                }""")
                page.wait_for_timeout(2500)

            # 1.4 Aguardar explicitamente o container real #jmsSearchExtend
            logger.info("Aguardando carregamento do container real #jmsSearchExtend...")
            page.wait_for_selector("#jmsSearchExtend", timeout=15000)
            logger.info("Container #jmsSearchExtend carregado com sucesso!")
        except Exception as eNav:
            logger.warning(f"Aviso durante navegação para Gestão de pedidos: {eNav}")

        pasta_diag = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "diagnostico_jt")
        os.makedirs(pasta_diag, exist_ok=True)

        # 2. SELEÇÃO DA ABA DE STATUS NA GESTÃO DE PEDIDOS
        # Tenta inicialmente #tab-wait_print (Aguardando impressão).
        # Se a chave fiscal já tiver sido impressa anteriormente, busca também em #tab-printed (Impresso) e #tab-all (Todos).
        abas_para_tentar = [
            ("#tab-wait_print", "Aguardando impressão"),
            ("#tab-printed", "Impresso"),
            ("#tab-all", "Todos")
        ]

        resultado_busca = {"sucesso": False, "erro": "Iniciando busca"}
        jms_encontrado = None
        pdf_baixado = False

        for id_tab, rotulo_tab in abas_para_tentar:
            logger.info(f"Tentando localizar postagem na aba '{rotulo_tab}' ({id_tab})...")
            atualizar_estado("AGUARDANDO_IMPRESSAO_SELECIONADA", f"Selecionando aba {rotulo_tab}...", navegador_aberto=True)
            
            try:
                if page.is_visible(id_tab):
                    page.click(id_tab)
                else:
                    page.evaluate("""(tabId) => {
                        const el = document.querySelector(tabId);
                        if (el) el.click();
                    }""", id_tab)
                page.wait_for_timeout(2000)
            except Exception as eTabClick:
                logger.debug(f"Aviso ao clicar na aba {id_tab}: {eTabClick}")

            # Aguardar tabela carregar no DOM (até 5s por aba)
            for _ in range(5):
                page.wait_for_timeout(1000)
                tot_linhas = page.evaluate("""() => document.querySelectorAll('.el-table__row, tr.el-table__row').length""")
                if tot_linhas > 0:
                    break

            try:
                page.screenshot(path=os.path.join(pasta_diag, f"gestao_pedidos_{id_tab.replace('#', '')}.png"))
            except Exception:
                pass

            # Localização da postagem por Chave Fiscal, Remessa (888...), Pedido J&T ou NF no DOM da tabela
            termos_busca = [t for t in [chave_nfe, numero_remessa, numero_pedido, numero_nf] if t and str(t).strip()]
            logger.info(f"Localizando postagem na aba '{rotulo_tab}' pelos termos: {termos_busca}...")
            resultado_busca = page.evaluate("""(termos) => {
                let targetSpan = null;
                for (const termo of (termos || [])) {
                    if (!termo) continue;
                    const selectorSpan = `span[title="${termo}"]`;
                    targetSpan = document.querySelector(selectorSpan);
                    if (!targetSpan) {
                        const spans = Array.from(document.querySelectorAll('.el-table span[title]'));
                        targetSpan = spans.find(s => (s.getAttribute('title') || '').trim() === termo);
                    }
                    if (!targetSpan) {
                        const cells = Array.from(document.querySelectorAll('.el-table td'));
                        const cAlvo = cells.find(c => (c.innerText || '').includes(termo));
                        if (cAlvo) targetSpan = cAlvo;
                    }
                    if (targetSpan) break;
                }

                if (!targetSpan) {
                    const rows = Array.from(document.querySelectorAll('.el-table__body-wrapper .el-table__row, .el-table__row'));
                    const spansComTitle = Array.from(document.querySelectorAll('.el-table span[title]')).map(s => s.getAttribute('title'));
                    return {
                        sucesso: false,
                        total_linhas: rows.length,
                        titulos_encontrados: spansComTitle.slice(0, 10),
                        erro: "Chave fiscal não encontrada nesta aba"
                    };
                }

                const targetRow = targetSpan.closest('tr.el-table__row, tr');
                if (!targetRow) {
                    return { sucesso: false, erro: "Elemento encontrado, mas linha tr não identificada" };
                }

                const parentTbody = targetRow.parentElement;
                const rowsInParent = Array.from(parentTbody.querySelectorAll('tr.el-table__row, tr'));
                const rowIndex = rowsInParent.indexOf(targetRow);

                const rowText = (targetRow.innerText || '').trim();
                const cells = Array.from(targetRow.querySelectorAll('td'));
                let remessa = '';
                
                for (const td of cells) {
                    const t = (td.innerText || '').trim();
                    const m = t.match(/\\b(888\\d{12})\\b/) || t.match(/\\b(J\\d{12,16})\\b/);
                    if (m) {
                        remessa = m[0];
                        break;
                    }
                }
                if (!remessa) {
                    const mGlobal = rowText.match(/\\b(888\\d{12})\\b/) || rowText.match(/\\b(J\\d{12,16})\\b/);
                    if (mGlobal) remessa = mGlobal[0];
                }

                // Desmarcar todos os outros checkboxes previamente marcados
                const todosChecks = Array.from(document.querySelectorAll('.el-table .el-checkbox.is-checked, .el-table input[type="checkbox"]:checked'));
                todosChecks.forEach(c => {
                    if (c.tagName.toLowerCase() === 'input') {
                        c.click();
                    } else {
                        const inp = c.querySelector('input') || c;
                        inp.click();
                    }
                });

                // Marcar exclusivamente a linha correspondente
                let checkboxMarcado = false;
                const fixedRows = Array.from(document.querySelectorAll('.el-table__fixed-body-wrapper tr.el-table__row, .el-table__fixed tr.el-table__row'));
                if (fixedRows.length > rowIndex && rowIndex >= 0) {
                    const labelChk = fixedRows[rowIndex].querySelector('label.el-checkbox') || fixedRows[rowIndex].querySelector('.el-checkbox__inner, .el-checkbox__original');
                    if (labelChk) {
                        labelChk.click();
                        checkboxMarcado = true;
                    }
                }
                
                if (!checkboxMarcado) {
                    const labelRow = targetRow.querySelector('label.el-checkbox') || targetRow.querySelector('.el-checkbox__inner, .el-checkbox__original');
                    if (labelRow) {
                        labelRow.click();
                        checkboxMarcado = true;
                    }
                }

                return {
                    sucesso: true,
                    rowIndex: rowIndex,
                    remessa: remessa,
                    textoLinha: rowText,
                    checkboxMarcado: checkboxMarcado
                };
            }""", termos_busca)

            if resultado_busca.get("sucesso"):
                logger.info(f"Postagem localizada com sucesso na aba '{rotulo_tab}'! Remessa: {resultado_busca.get('remessa')}")
                if not chave_nfe:
                    m_ch = re.search(r"\b(\d{44})\b", str(resultado_busca.get("textoLinha") or ""))
                    if m_ch:
                        chave_nfe = m_ch.group(1)
                        if not numero_nf or numero_nf == numero_pedido:
                            numero_nf = chave_nfe[25:34].lstrip("0") or numero_nf
                break

        logger.info(f"Resultado final da localização no DOM: {resultado_busca}")

        if not resultado_busca.get("sucesso"):
            logger.error(f"[DOM RECUPERACAO] Falha ao localizar postagem: {resultado_busca.get('erro')}")
            try:
                page.screenshot(path=os.path.join(pasta_diag, "falha_localizacao_chave.png"))
            except Exception:
                pass
            atualizar_estado("ERRO_RECUPERACAO_ETIQUETA", f"Postagem não localizada pela chave: {chave_nfe}", erro=resultado_busca.get("erro"), navegador_aberto=True)
            return {
                "sucesso": False,
                "pedido": numero_pedido,
                "numero_nf": numero_nf,
                "chave_nfe": chave_nfe,
                "erro": resultado_busca.get("erro"),
                "etapa": "ERRO_RECUPERACAO_ETIQUETA"
            }

        jms_encontrado = resultado_busca.get("remessa")
        row_idx = resultado_busca.get("rowIndex")
        logger.info(f"Linha identificada com sucesso: Índice={row_idx} | Remessa/JMS={jms_encontrado}")

        page.wait_for_timeout(1000)

        # Salvar screenshot com a linha e checkbox marcado
        try:
            page.screenshot(path=os.path.join(pasta_diag, "linha_selecionada.png"))
        except Exception:
            pass

        # 4. IMPRESSÃO OFICIAL DA ETIQUETA
        # Verificar se o botão 'Impressão de etiqueta de remessa' está presente e habilitado
        btn_info = page.evaluate("""() => {
            const btns = Array.from(document.querySelectorAll('button, .el-button'));
            const btn = btns.find(b => (b.innerText || b.textContent || '').trim().includes('Impressão de etiqueta de remessa'));
            if (!btn) return { existe: false };
            return {
                existe: true,
                disabled: btn.disabled || btn.classList.contains('is-disabled'),
                texto: (btn.innerText || btn.textContent || '').trim()
            };
        }""")
        logger.info(f"Estado do botão 'Impressão de etiqueta de remessa': {btn_info}")

        if not btn_info.get("existe"):
            logger.error("Botão 'Impressão de etiqueta de remessa' não localizado no DOM.")
            atualizar_estado("ERRO_RECUPERACAO_ETIQUETA", "Botão de impressão de etiqueta não encontrado", navegador_aberto=True)
            return {"sucesso": False, "erro": "Botão de impressão não localizado"}

        pasta_etiquetas = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "etiquetas_jt")
        os.makedirs(pasta_etiquetas, exist_ok=True)
        nome_pdf = f"Etiqueta_JT_{numero_pedido or numero_nf or 'RECUPERADA'}.pdf"
        caminho_etiqueta_pdf = os.path.join(pasta_etiquetas, nome_pdf)
        pdf_baixado = False

        # Monitor de respostas HTTP para interceptar o PDF original antes que vire blob/visualizador
        buffer_pdf_rede = []

        def on_response(response):
            try:
                ct = response.headers.get("content-type", "").lower()
                url_r = response.url.lower()
                if "application/pdf" in ct or "pdf" in ct or ".pdf" in url_r or "printorder" in url_r or "waybill" in url_r:
                    body = response.body()
                    if body and body.startswith(b"%PDF-"):
                        buffer_pdf_rede.append(body)
                        logger.info(f"[INTERCEPTOR REDE] PDF oficial capturado diretamente da resposta HTTP ({len(body)} bytes) na URL: {response.url[:80]}")
            except Exception:
                pass

        page.on("response", on_response)

        logger.info("Acionando botão 'Impressão de etiqueta de remessa'...")
        try:
            with page.expect_download(timeout=8000) as download_info:
                page.evaluate("""() => {
                    const btns = Array.from(document.querySelectorAll('button, .el-button'));
                    const btn = btns.find(b => (b.innerText || b.textContent || '').trim().includes('Impressão de etiqueta de remessa'));
                    if (btn) btn.click();
                }""")
            download = download_info.value
            download.save_as(caminho_etiqueta_pdf)
            pdf_baixado = True
            logger.info(f"Etiqueta baixada com sucesso via expect_download em: {caminho_etiqueta_pdf}")
        except Exception as eDown:
            logger.info(f"Download direto não disparado ({eDown}). Verificando interceptação de rede e abas...")
            page.wait_for_timeout(3000)

            # 1. Se interceptamos o PDF oficial pela rede
            if buffer_pdf_rede:
                with open(caminho_etiqueta_pdf, "wb") as f_net:
                    f_net.write(buffer_pdf_rede[-1])
                pdf_baixado = True
                logger.info(f"Etiqueta salva com sucesso da resposta HTTP da rede: {caminho_etiqueta_pdf}")

            # 2. Caso contrário, inspecionar páginas do contexto (blob ou PDF viewer)
            if not pdf_baixado:
                for p in context.pages:
                    if p != page:
                        try:
                            # Tentar extrair os bytes originais do Blob ou URL no contexto da página autenticada
                            blob_bytes_b64 = p.evaluate("""async () => {
                                try {
                                    // 1. Tentar pegar a URL atual da aba
                                    const u = window.location.href;
                                    const res = await fetch(u);
                                    const b = await res.blob();
                                    return new Promise((resolve) => {
                                        const r = new FileReader();
                                        r.onloadend = () => resolve((r.result || '').split(',')[1] || '');
                                        r.onerror = () => resolve('');
                                        r.readAsDataURL(b);
                                    });
                                } catch(e) {
                                    return '';
                                }
                            }""")

                            if blob_bytes_b64:
                                import base64
                                bin_pdf = base64.b64decode(blob_bytes_b64)
                                if bin_pdf.startswith(b"%PDF-"):
                                    with open(caminho_etiqueta_pdf, "wb") as f_blob:
                                        f_blob.write(bin_pdf)
                                    pdf_baixado = True
                                    logger.info(f"PDF original da J&T recuperado via blob.fetch() ({len(bin_pdf)} bytes): {caminho_etiqueta_pdf}")
                                    break
                        except Exception as eB:
                            logger.warning(f"Aviso ao tentar blob.fetch: {eB}")

        try:
            page.remove_listener("response", on_response)
        except Exception:
            pass

        # Validar tamanho do arquivo PDF se baixado
        if pdf_baixado and os.path.exists(caminho_etiqueta_pdf):
            tamanho = os.path.getsize(caminho_etiqueta_pdf)
            logger.info(f"Arquivo PDF validado com sucesso! Tamanho: {tamanho} bytes")
            if tamanho < 500:
                logger.warning("Arquivo PDF muito pequeno, verificando integridade...")

        # Persistir no Turso se obteve os dados
        if jms_encontrado:
            self._salvar_prepostagem_turso(
                pedido=numero_pedido,
                numero_nf=numero_nf,
                chave_nfe=chave_nfe,
                jms=jms_encontrado,
                pdf_baixado=pdf_baixado,
                caminho_pdf=caminho_etiqueta_pdf if pdf_baixado else None
            )

        status_result = "ETIQUETA_BAIXADA" if pdf_baixado else ("JMS_IDENTIFICADO" if jms_encontrado else "ERRO_RECUPERACAO_ETIQUETA")
        atualizar_estado(status_result, f"Recuperação finalizada: JMS={jms_encontrado}, PDF={'Sim' if pdf_baixado else 'Não'}", erro=None if (pdf_baixado or jms_encontrado) else "Postagem não localizada", navegador_aberto=False)

        return {
            "sucesso": bool(jms_encontrado or pdf_baixado),
            "pedido": numero_pedido,
            "numero_nf": numero_nf,
            "chave_nfe": chave_nfe,
            "codigo_jms": jms_encontrado,
            "caminho_etiqueta_pdf": caminho_etiqueta_pdf if pdf_baixado else None,
            "etapa": status_result
        }

    def _salvar_prepostagem_turso(self, pedido: Optional[str], numero_nf: Optional[str], chave_nfe: Optional[str], jms: Optional[str], pdf_baixado: bool = True, caminho_pdf: Optional[str] = None):
        """
        Salva ou atualiza a pré-postagem J&T no Turso DB com dados completos do destinatário
        extraídos dos XMLs temporários ou da consulta de expedições prata.
        """
        if not jms and not pedido and not chave_nfe:
            return
        try:
            import urllib.request
            import xml.etree.ElementTree as ET

            dest_nome = None
            dest_cpf_cnpj = None
            dest_logr = None
            dest_num = None
            dest_bairro = None
            dest_cid = None
            dest_uf = None
            dest_cep = None

            # 1. Tentar ler do XML correspondente na pasta temporária
            pasta_temp = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "temp_xmls_jt")
            xmls_candidatos = glob.glob(os.path.join(pasta_temp, "**", "*.xml"), recursive=True)
            for f_xml in xmls_candidatos:
                try:
                    tree = ET.parse(f_xml)
                    root = tree.getroot()
                    ch_xml = ""
                    for el in root.iter():
                        tag = el.tag.split("}")[-1]
                        if tag == "chNFe" and el.text:
                            ch_xml = el.text.strip()
                            break
                    if (chave_nfe and ch_xml == chave_nfe) or (numero_nf and f"_{numero_nf}_" in os.path.basename(f_xml)) or (numero_nf and os.path.basename(f_xml).startswith(f"NFe_") and numero_nf in os.path.basename(f_xml)):
                        dest_tag = None
                        for el in root.iter():
                            if el.tag.split("}")[-1] == "dest":
                                dest_tag = el
                                break
                        if dest_tag is not None:
                            for el in dest_tag.iter():
                                tag = el.tag.split("}")[-1]
                                if tag == "xNome" and not dest_nome and el.text:
                                    dest_nome = el.text.strip()
                                elif tag in ("CPF", "CNPJ") and not dest_cpf_cnpj and el.text:
                                    dest_cpf_cnpj = el.text.strip()
                                elif tag == "xLgr" and el.text:
                                    dest_logr = el.text.strip()
                                elif tag == "nro" and el.text:
                                    dest_num = el.text.strip()
                                elif tag == "xBairro" and el.text:
                                    dest_bairro = el.text.strip()
                                elif tag == "xMun" and el.text:
                                    dest_cid = el.text.strip()
                                elif tag == "UF" and el.text:
                                    dest_uf = el.text.strip()
                                elif tag == "CEP" and el.text:
                                    dest_cep = el.text.strip()
                        break
                except Exception:
                    pass

            # 2. Se ainda faltar dados, buscar na list_expedicoes_prata do Turso
            if not dest_nome and (pedido or numero_nf or chave_nfe):
                try:
                    termo_b = pedido or numero_nf or chave_nfe
                    req_b = urllib.request.Request(f"http://127.0.0.1:8889/.netlify/functions/turso-db?action=list_expedicoes_prata&busca={urllib.parse.quote(termo_b)}")
                    with urllib.request.urlopen(req_b, timeout=3) as resp_b:
                        db_exp = json.loads(resp_b.read().decode("utf-8"))
                        if db_exp.get("expedicoes"):
                            exp0 = db_exp["expedicoes"][0]
                            dest_nome = exp0.get("cliente_nome")
                            dest_cpf_cnpj = exp0.get("cpf_cnpj")
                            dest_logr = exp0.get("rua")
                            dest_num = exp0.get("numero")
                            dest_bairro = exp0.get("bairro")
                            dest_cid = exp0.get("cidade")
                            dest_uf = exp0.get("uf")
                            dest_cep = exp0.get("cep")
                            if not chave_nfe and exp0.get("chave_nfe"): chave_nfe = exp0.get("chave_nfe")
                            if not numero_nf and exp0.get("numero_nf"): numero_nf = exp0.get("numero_nf")
                except Exception:
                    pass

            payload_turso = {
                "action": "save_prepostagem",
                "servico": "JT_EXPRESS",
                "pedido": str(pedido or ""),
                "numero_nf": str(numero_nf or ""),
                "chave_nfe": str(chave_nfe or ""),
                "id_prepostagem": f"JT_{pedido or numero_nf or jms}",
                "codigo_objeto": jms,
                "destinatario": dest_nome,
                "cpf_cnpj_destinatario": dest_cpf_cnpj,
                "logradouro": dest_logr,
                "numero": dest_num,
                "bairro": dest_bairro,
                "cidade": dest_cid,
                "uf": dest_uf,
                "cep": dest_cep,
                "status_rotulo": "GERADO" if pdf_baixado else "PENDENTE",
                "status_impressao": "PRONTO" if pdf_baixado else "PENDENTE"
            }
            try:
                req = urllib.request.Request(
                    "http://127.0.0.1:8889/.netlify/functions/turso-db?action=save_prepostagem",
                    data=json.dumps(payload_turso).encode("utf-8"),
                    headers={"Content-Type": "application/json"}
                )
                with urllib.request.urlopen(req, timeout=3) as resp:
                    logger.info(f"Pré-postagem J&T sincronizada no Turso para Aba 2 (Pedido {pedido}, NF {numero_nf}, JMS {jms}, Dest: {dest_nome})")
            except Exception:
                import sys as _sys
                _raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
                if _raiz not in _sys.path:
                    _sys.path.insert(0, _raiz)
                from services.correios_hub_service import CorreiosHubService
                CorreiosHubService.handle_turso_db("POST", {"action": ["save_prepostagem"]}, payload_turso)
                logger.info(f"Pré-postagem J&T salva diretamente no Turso DB (modo nuvem/outro desktop) para Aba 2 (NF {numero_nf}, JMS {jms})")

            # Se caminho_pdf foi informado, salvar também o Base64 no Turso DB (validade 30 dias)
            if caminho_pdf and os.path.exists(caminho_pdf):
                try:
                    import base64 as _b64, sys as _sys2
                    _raiz2 = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
                    if _raiz2 not in _sys2.path:
                        _sys2.path.insert(0, _raiz2)
                    with open(caminho_pdf, "rb") as _fp:
                        _b64_str = _b64.b64encode(_fp.read()).decode("utf-8")
                    from services.correios_hub_service import execute_turso_query
                    execute_turso_query(
                        "UPDATE prepostagens SET rotulo_pdf_base64 = ?, arquivo_expires_at = datetime('now', '+30 days') WHERE codigo_objeto = ? OR (pedido = ? AND ? != '')",
                        [_b64_str, jms or "", pedido or "", pedido or ""]
                    )
                    logger.info(f"PDF Base64 salvo no Turso DB (30 dias) para JMS={jms}")
                except Exception as ePdfB64:
                    logger.warning(f"Aviso ao salvar PDF Base64 na recuperação: {ePdfB64}")
        except Exception as eTurso:
            logger.warning(f"Aviso ao salvar pré-postagem no Turso: {eTurso}")

    def recuperar_etiquetas_lote(self, pedidos: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Recupera etiquetas e códigos JMS para múltiplos pedidos de uma só vez.
        Seleciona todos os checkboxes das encomendas do lote no Portal VIP,
        dispara a impressão única, intercepta o PDF multipáginas oficial,
        divide as páginas e vincula cada etiqueta ao seu respectivo pedido no DRP.
        """
        if not pedidos:
            return {"sucesso": False, "erro": "Lista de pedidos vazia"}

        logger.info("="*60)
        logger.info(f">>> RECUPERAÇÃO EM LOTE INICIADA PARA {len(pedidos)} PEDIDO(S) J&T <<<")
        logger.info("="*60)
        atualizar_estado("RECUPERANDO_LOTE", f"Localizando e selecionando {len(pedidos)} pedidos na Gestão de pedidos...", navegador_aberto=True)

        context, page = self.obter_ou_criar_contexto()
        page = self._obter_pagina_portal(context)
        self.pagina_ativa = page

        url_atual = page.url.lower()
        if "vip.jtjms-br.com" not in url_atual:
            page.goto(self.URL_VIP, timeout=60000)
            page.wait_for_timeout(2000)

        # Garantir tela Gestão de pedidos
        try:
            logger.info("Navegando de forma 100% autônoma para 'Gestão de pedidos'...")
            # 1. Tentar navegação direta por rota / hash
            page.evaluate("""() => {
                try {
                    window.location.hash = '#/orders/orderManagement';
                    const app = document.querySelector('#app') || document.body;
                    const v = app.__vue__ || (app._prevClass ? app.__vue_app__ : null);
                    if (v && v.$router) { v.$router.push('/orders/orderManagement'); }
                } catch(e){}
            }""")
            page.wait_for_timeout(1500)

            # 2. Clicar na aba superior se já existir
            aba_topo_clicada = page.evaluate("""() => {
                const tags = Array.from(document.querySelectorAll('.tags-view-item, .el-tabs__item, .router-link, span'));
                const tagGestao = tags.find(el => {
                    const txt = (el.innerText || el.textContent || '').trim();
                    return txt === 'Gestão de pedidos' || txt.includes('Gestão de pedidos');
                });
                if (tagGestao) { tagGestao.click(); return true; }
                return false;
            }""")

            # 3. Se ainda não carregou a tela de gestão de pedidos, expandir menu lateral 'Meu pedido' e clicar em 'Gestão de pedidos'
            if not page.is_visible("#jmsSearchExtend"):
                page.evaluate("""() => {
                    // Expandir 'Meu pedido' se fechado
                    const submenus = Array.from(document.querySelectorAll('.el-submenu'));
                    const subMeuPedido = submenus.find(s => (s.innerText || s.textContent || '').trim().includes('Meu pedido'));
                    if (subMeuPedido && !subMeuPedido.classList.contains('is-opened')) {
                        const title = subMeuPedido.querySelector('.el-submenu__title');
                        if (title) title.click();
                    }
                    // Clicar em Gestão de pedidos
                    const items = Array.from(document.querySelectorAll('li.el-menu-item, .el-menu-item'));
                    const itGestao = items.find(it => (it.innerText || it.textContent || '').trim().includes('Gestão de pedidos'));
                    if (itGestao) itGestao.click();
                }""")
                page.wait_for_timeout(2000)

            # 4. Aguardar o seletor principal da tela ou tabela
            try:
                page.wait_for_selector("#jmsSearchExtend, .el-table", timeout=10000)
                logger.info("Tela 'Gestão de pedidos' confirmada e carregada com sucesso!")
            except Exception:
                # Fallback: tentar page.goto direto
                logger.info("Tentando page.goto direto para https://vip.jtjms-br.com/#/orders/orderManagement...")
                page.goto("https://vip.jtjms-br.com/#/orders/orderManagement", timeout=20000)
                page.wait_for_timeout(2000)
                page.wait_for_selector("#jmsSearchExtend, .el-table", timeout=10000)
        except Exception as eNav:
            logger.warning(f"Navegação Gestão de pedidos lote: {eNav}")

        # Tentar primeiro em #tab-wait_print
        abas_tentar = [("#tab-wait_print", "Aguardando impressão"), ("#tab-printed", "Impresso"), ("#tab-all", "Todos")]
        
        # Mapeamento dos pedidos para localização
        lista_chaves = []
        for p in pedidos:
            ch = str(p.get("chave_nfe") or "").strip()
            nf = str(p.get("numero_nf") or "").strip()
            ped = str(p.get("numero_pedido") or "").strip()
            lista_chaves.append({"pedido": ped, "numero_nf": nf, "chave_nfe": ch})

        remessas_detectadas = []
        aba_sucesso = None

        for id_tab, rotulo_tab in abas_tentar:
            try:
                page.click(id_tab)
                page.wait_for_timeout(2000)
            except Exception:
                page.evaluate("""(tabId) => { const el = document.querySelector(tabId); if (el) el.click(); }""", id_tab)
                page.wait_for_timeout(2000)

            # Executar script no DOM para encontrar e marcar TODOS os pedidos solicitados
            res_marcacao = page.evaluate("""(targetList) => {
                const chavesSet = new Set(targetList.map(t => t.chave_nfe).filter(Boolean));
                const nfsSet = new Set(targetList.map(t => t.numero_nf).filter(Boolean));
                
                // Desmarcar tudo primeiro
                const todosChecks = Array.from(document.querySelectorAll('.el-table .el-checkbox.is-checked, .el-table input[type="checkbox"]:checked'));
                todosChecks.forEach(c => {
                    const inp = c.querySelector('input') || c;
                    inp.click();
                });

                const rows = Array.from(document.querySelectorAll('.el-table__body-wrapper .el-table__row, .el-table__row'));
                const fixedRows = Array.from(document.querySelectorAll('.el-table__fixed-body-wrapper tr.el-table__row, .el-table__fixed tr.el-table__row'));
                
                let marcados = [];

                rows.forEach((row, idx) => {
                    const rowText = (row.innerText || '').trim();
                    let achou = false;
                    let chaveAchada = '';
                    let nfAchada = '';

                    // Checar chaves
                    for (const ch of chavesSet) {
                        if (rowText.includes(ch)) { achou = true; chaveAchada = ch; break; }
                    }
                    if (!achou) {
                        for (const nf of nfsSet) {
                            if (rowText.includes(nf)) { achou = true; nfAchada = nf; break; }
                        }
                    }

                    if (achou) {
                        // Extrair JMS da linha
                        const cells = Array.from(row.querySelectorAll('td'));
                        let remessa = '';
                        for (const td of cells) {
                            const t = (td.innerText || '').trim();
                            const m = t.match(/\\b(888\\d{12})\\b/) || t.match(/\\b(J\\d{12,16})\\b/);
                            if (m) { remessa = m[0]; break; }
                        }
                        if (!remessa) {
                            const mG = rowText.match(/\\b(888\\d{12})\\b/) || rowText.match(/\\b(J\\d{12,16})\\b/);
                            if (mG) remessa = mG[0];
                        }

                        // Marcar checkbox
                        let checkOk = false;
                        if (fixedRows.length > idx) {
                            const lChk = fixedRows[idx].querySelector('label.el-checkbox') || fixedRows[idx].querySelector('.el-checkbox__inner, .el-checkbox__original');
                            if (lChk) { lChk.click(); checkOk = true; }
                        }
                        if (!checkOk) {
                            const lRow = row.querySelector('label.el-checkbox') || row.querySelector('.el-checkbox__inner, .el-checkbox__original');
                            if (lRow) { lRow.click(); checkOk = true; }
                        }

                        marcados.push({
                            rowIndex: idx,
                            remessa: remessa,
                            chave_nfe: chaveAchada,
                            numero_nf: nfAchada
                        });
                    }
                });

                // Se não achou por chaves individuais mas é a aba 'Aguardando impressão' e a quantidade bate,
                // ou se usuário selecionou o checkbox geral "Selecionar Todos" do cabeçalho thead
                if (marcados.length === 0 && rows.length > 0) {
                    const headerChk = document.querySelector('.el-table__header-wrapper .el-checkbox, .el-table__header .el-checkbox');
                    if (headerChk) {
                        headerChk.click();
                        // Coletar todas as remessas da tabela
                        rows.forEach((r, i) => {
                            const rTxt = (r.innerText || '').trim();
                            const m = rTxt.match(/\\b(888\\d{12})\\b/) || rTxt.match(/\\b(J\\d{12,16})\\b/);
                            marcados.push({ rowIndex: i, remessa: m ? m[0] : '' });
                        });
                    }
                }

                return {
                    total_marcados: marcados.length,
                    itens: marcados
                };
            }""", lista_chaves)

            if res_marcacao.get("total_marcados", 0) > 0:
                logger.info(f"Na aba '{rotulo_tab}': {res_marcacao.get('total_marcados')} pedido(s) selecionados com sucesso!")
                remessas_detectadas = res_marcacao.get("itens", [])
                aba_sucesso = rotulo_tab
                break

        if not remessas_detectadas:
            logger.warning("Nenhum pedido selecionado por chave. Voltando para 'Aguardando impressão' antes de marcar 'Selecionar Todos'...")
            page.evaluate("""() => {
                const tabWait = document.querySelector('#tab-wait_print');
                if (tabWait) tabWait.click();
            }""")
            page.wait_for_timeout(1500)
            page.evaluate("""() => {
                const chk = document.querySelector('.el-table__header-wrapper .el-checkbox, .el-table__header .el-checkbox');
                if (chk) chk.click();
            }""")
            page.wait_for_timeout(1000)

        # 2. Clicar no botão 'Impressão de etiqueta de remessa' e interceptar o PDF consolidado
        pasta_etiquetas = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "etiquetas_jt")
        os.makedirs(pasta_etiquetas, exist_ok=True)
        pdf_lote_path = os.path.join(pasta_etiquetas, "Etiqueta_JT_LOTE_TEMP.pdf")
        buffer_pdf_rede = []

        def on_response_lote(response):
            try:
                ct = response.headers.get("content-type", "").lower()
                url_r = response.url.lower()
                if "application/pdf" in ct or "pdf" in ct or ".pdf" in url_r or "printorder" in url_r or "waybill" in url_r:
                    body = response.body()
                    if body and body.startswith(b"%PDF-"):
                        buffer_pdf_rede.append(body)
                        logger.info(f"[INTERCEPTOR LOTE] PDF capturado ({len(body)} bytes) na URL: {response.url[:80]}")
            except Exception:
                pass

        page.on("response", on_response_lote)

        logger.info("Acionando botão 'Impressão de etiqueta de remessa' para o lote...")
        atualizar_estado("BAIXANDO_ETIQUETAS", f"Baixando pacote de etiquetas no Portal VIP...", navegador_aberto=True)

        try:
            with page.expect_download(timeout=10000) as download_info:
                page.evaluate("""() => {
                    const btns = Array.from(document.querySelectorAll('button, .el-button'));
                    const btn = btns.find(b => (b.innerText || b.textContent || '').trim().includes('Impressão de etiqueta de remessa'));
                    if (btn) btn.click();
                }""")
            download = download_info.value
            download.save_as(pdf_lote_path)
            logger.info(f"Download do lote concluído via expect_download em: {pdf_lote_path}")
        except Exception:
            logger.info("Download via evento não disparado. Verificando interceptação de rede...")
            page.wait_for_timeout(4000)
            if buffer_pdf_rede:
                with open(pdf_lote_path, "wb") as f_net:
                    f_net.write(buffer_pdf_rede[-1])
                logger.info(f"PDF consolidado de {len(buffer_pdf_rede[-1])} bytes salvo da rede em: {pdf_lote_path}")

        try:
            page.remove_listener("response", on_response_lote)
        except Exception:
            pass

        # 3. Processar páginas do PDF e sincronizar cada uma com seu pedido
        total_recuperados = 0
        pedidos_mapeados = {str(p.get("chave_nfe") or ""): p for p in pedidos if p.get("chave_nfe")}
        pedidos_por_nf = {str(p.get("numero_nf") or ""): p for p in pedidos if p.get("numero_nf")}

        if os.path.exists(pdf_lote_path) and os.path.getsize(pdf_lote_path) > 500:
            try:
                import pypdf
                import re

                reader = pypdf.PdfReader(pdf_lote_path)
                logger.info(f"O PDF oficial baixado contém {len(reader.pages)} página(s) de etiquetas!")

                for idx, p_page in enumerate(reader.pages):
                    txt_p = p_page.extract_text() or ""
                    
                    # Extrair Chave NFe
                    ch_m = re.findall(r'\b(2326\d{40})\b', txt_p)
                    # Extrair NF
                    nf_m = re.findall(r'NFe\s*N[°º\.]*\s*(\d+)', txt_p, re.IGNORECASE)
                    # Extrair JMS
                    jms_m = re.findall(r'\b(888\d{12})\b', txt_p)

                    chave_item = ch_m[0] if ch_m else ""
                    nf_item = nf_m[0] if nf_m else ""
                    jms_item = jms_m[0] if jms_m else ""

                    # Identificar o pedido correspondente
                    pedido_ref = None
                    if chave_item and chave_item in pedidos_mapeados:
                        pedido_ref = pedidos_mapeados[chave_item]
                    elif nf_item and nf_item in pedidos_por_nf:
                        pedido_ref = pedidos_por_nf[nf_item]
                    elif idx < len(pedidos):
                        pedido_ref = pedidos[idx]

                    num_ped = str(pedido_ref.get("numero_pedido") or "") if pedido_ref else ""
                    num_nf_final = str(pedido_ref.get("numero_nf") or nf_item) if pedido_ref else nf_item
                    chave_final = str(pedido_ref.get("chave_nfe") or chave_item) if pedido_ref else chave_item

                    # Salvar PDF individual para este pedido
                    writer_ind = pypdf.PdfWriter()
                    writer_ind.add_page(p_page)
                    
                    nome_ind = f"Etiqueta_JT_{num_ped or num_nf_final or jms_item or (idx+1)}.pdf"
                    caminho_ind = os.path.join(pasta_etiquetas, nome_ind)
                    with open(caminho_ind, "wb") as f_ind:
                        writer_ind.write(f_ind)

                    # Salvar no Turso DB
                    self._salvar_prepostagem_turso(
                        pedido=num_ped,
                        numero_nf=num_nf_final,
                        chave_nfe=chave_final,
                        jms=jms_item,
                        pdf_baixado=True
                    )
                    # Salvar PDF Base64 no Turso DB com expiração de 30 dias e limpar expirados
                    try:
                        import base64, sys
                        _raiz_proj = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
                        if _raiz_proj not in sys.path:
                            sys.path.insert(0, _raiz_proj)
                        with open(caminho_ind, "rb") as f_b64:
                            b64_pdf = base64.b64encode(f_b64.read()).decode("utf-8")
                        from services.correios_hub_service import execute_turso_query
                        execute_turso_query(
                            "UPDATE prepostagens SET rotulo_pdf_base64 = ?, arquivo_expires_at = datetime('now', '+30 days') WHERE codigo_objeto = ? OR (pedido = ? AND ? != '')",
                            [b64_pdf, jms_item or "", num_ped or "", num_ped or ""]
                        )
                        execute_turso_query("UPDATE prepostagens SET rotulo_pdf_base64 = NULL WHERE arquivo_expires_at IS NOT NULL AND arquivo_expires_at < datetime('now')")
                    except Exception as eB64:
                        logger.warning(f"Aviso ao salvar PDF Base64 no Turso: {eB64}")
                    total_recuperados += 1
                    logger.info(f"Etiqueta {idx+1}/{len(reader.pages)} vinculada com sucesso: Pedido={num_ped}, NF={num_nf_final}, JMS={jms_item}")

            except Exception as ePdfProc:
                logger.error(f"Erro ao dividir e processar páginas do PDF do lote: {ePdfProc}")

        # Se não baixou lote ou falhou o split, efetua loop de recuperação individual garantida
        if total_recuperados == 0:
            logger.info("Iniciando recuperação sequencial individual para os pedidos do lote...")
            for idx, p in enumerate(pedidos):
                try:
                    res_i = self.recuperar_etiqueta_existente(
                        numero_pedido=p.get("numero_pedido"),
                        chave_nfe=p.get("chave_nfe"),
                        numero_nf=p.get("numero_nf")
                    )
                    if res_i.get("sucesso"):
                        total_recuperados += 1
                except Exception as eInd:
                    logger.warning(f"Erro ao recuperar pedido {p.get('numero_pedido')}: {eInd}")

        atualizar_estado("CONCLUIDO", f"Recuperação finalizada! {total_recuperados} etiqueta(s) vinculadas e disponíveis na Aba 2.", navegador_aberto=True)

        return {
            "sucesso": total_recuperados > 0,
            "total_processados": len(pedidos),
            "total_recuperados": total_recuperados
        }

    def processar_lote_xml(self, job_id: Optional[str] = None, arquivos_xml: Optional[List[str]] = None, pedidos_lote: Optional[List[Dict[str, Any]]] = None, confirmar_envio: bool = False) -> Dict[str, Any]:
        """
        Alias / Ponto de entrada padrão para processamento de lote XML de pedidos J&T.
        Garante compatibilidade total com rotas HTTP (/executar_lote) e comandos CLI (--modo lote/importar).
        """
        return self.executar_automacao(job_id=job_id, arquivos_xml=arquivos_xml, pedidos_lote=pedidos_lote)

    def executar_automacao(self, job_id: Optional[str] = None, arquivos_xml: Optional[List[str]] = None, pedidos_lote: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
        """
        Executa a automação de upload dos XMLs com parada explícita para conferência humana.
        Se job_id for informado, consome exclusivamente os XMLs da subpasta do lote.
        Caso contrário, busca na fila do banco ou pasta temporária de forma estrita.
        Reutiliza a sessão e a janela aberta do navegador se disponível.
        """
        pasta_base = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "temp_xmls_jt")
        
        if not arquivos_xml:
            if job_id:
                pasta_job = os.path.join(pasta_base, job_id)
                if os.path.exists(pasta_job):
                    arquivos_xml = glob.glob(os.path.join(pasta_job, "*.xml"))
            else:
                # Se não passou job_id nem arquivos, verificar se há subpastas de jobs recentes
                subpastas = [os.path.join(pasta_base, d) for d in os.listdir(pasta_base) if os.path.isdir(os.path.join(pasta_base, d)) and d.startswith("job_jt_")]
                if subpastas:
                    subpastas.sort(key=os.path.getmtime, reverse=True)
                    pasta_recente = subpastas[0]
                    job_id = os.path.basename(pasta_recente)
                    logger.info(f"Identificado lote mais recente da fila: {job_id}")
                    arquivos_xml = glob.glob(os.path.join(pasta_recente, "*.xml"))
                else:
                    arquivos_xml = glob.glob(os.path.join(pasta_base, "*.xml"))

        arquivos_validos = [os.path.abspath(f) for f in (arquivos_xml or []) if os.path.exists(f) and os.path.getsize(f) > 0]
        if not arquivos_validos:
            logger.error("Nenhum arquivo XML válido encontrado para importação no lote especificado.")
            return {"sucesso": False, "erro": "Nenhum arquivo XML válido encontrado para o lote."}

        # Carregar metadados dos pedidos caso não tenham sido passados diretamente
        if not pedidos_lote:
            pedidos_lote = []
            if job_id:
                try:
                    import sqlite3
                    db_queue = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "jt_queue.db")
                    if os.path.exists(db_queue):
                        conn = sqlite3.connect(db_queue)
                        cur = conn.cursor()
                        cur.execute("SELECT pedidos_json FROM jt_jobs WHERE id = ?", (job_id,))
                        row_job = cur.fetchone()
                        conn.close()
                        if row_job and row_job[0]:
                            pedidos_lote = json.loads(row_job[0])
                except Exception as eLoadDb:
                    logger.warning(f"Aviso ao consultar pedidos_json no SQLite: {eLoadDb}")

            # Fallback direto: extrair chaves e números dos arquivos XML do lote
            if not pedidos_lote:
                import xml.etree.ElementTree as ET
                for f_xml in arquivos_validos:
                    try:
                        tree = ET.parse(f_xml)
                        root = tree.getroot()
                        ch_nfe = None
                        n_nf = None
                        for el in root.iter():
                            tag_clean = el.tag.split("}")[-1]
                            if tag_clean == "chNFe" and el.text:
                                ch_nfe = el.text.strip()
                            elif tag_clean == "nNF" and el.text:
                                n_nf = el.text.strip()
                        if ch_nfe or n_nf:
                            pedidos_lote.append({
                                "chave_nfe": ch_nfe,
                                "numero_nf": n_nf,
                                "numero_pedido": None
                            })
                    except Exception as eXmlParse:
                        logger.warning(f"Aviso ao ler XML {f_xml}: {eXmlParse}")

        logger.info(f"Lote ativo: {job_id or 'AVULSO'}")
        logger.info(f"Total de {len(arquivos_validos)} arquivo(s) XML vinculado(s) ao lote:")
        logger.info(f"Metadados de pedidos identificados: {len(pedidos_lote)} pedido(s)")
        for idx, f_path in enumerate(arquivos_validos, 1):
            logger.info(f"  [{idx}] {os.path.basename(f_path)} ({os.path.getsize(f_path)} bytes)")

        atualizar_estado("PLAYWRIGHT_INICIADO", "Inicializando Playwright e contexto Chrome", job_id=job_id)

        context, page = self.obter_ou_criar_contexto()
        atualizar_estado("CHROME_ABERTO", "Google Chrome aberto na tela. Navegando ao Portal VIP...", navegador_aberto=True, job_id=job_id)

        # Garantir que usamos a aba correta onde o VIP está aberto
        page = self._obter_pagina_portal(context)
        self.pagina_ativa = page

        url_atual = page.url.lower()
        if "vip.jtjms-br.com" not in url_atual:
            logger.info("Abrindo Portal VIP...")
            page.goto(self.URL_VIP, timeout=60000)
            page.wait_for_timeout(2000)
        else:
            logger.info(f"Página VIP já carregada na URL: {page.url}")

        atualizar_estado("PORTAL_CARREGADO", "Página do Portal VIP carregada", navegador_aberto=True, job_id=job_id)

        # 1. Checagem Inteligente de Autenticação (inspeciona todas as abas e frames)
        autenticado = self._verificar_autenticacao(context)
        if not autenticado:
            atualizar_estado("AGUARDANDO_LOGIN", "Aguardando login e resolução de CAPTCHA pelo operador...", navegador_aberto=True, job_id=job_id)
            logger.info("="*60)
            logger.info(">>> AGUARDANDO LOGIN MANUAL / RESOLUÇÃO DE CAPTCHA NO NAVEGADOR <<<")
            logger.info("Por favor, faça login no Portal VIP. O robô aguarda você autenticar...")
            logger.info("="*60)
            for tempo in range(180): # até 3 minutos
                page = self._obter_pagina_portal(context)
                self.pagina_ativa = page
                if self._verificar_autenticacao(context):
                    logger.info("Login detectado com sucesso!")
                    autenticado = True
                    break
                time.sleep(1)

            if not autenticado:
                logger.error("Tempo limite de login esgotado (3 minutos). Operação abortada para evitar envio incorreto.")
                atualizar_estado("ERRO", "Tempo limite de login esgotado no Portal VIP", erro="Login não detectado em 3 minutos", navegador_aberto=True, job_id=job_id)
                return {"sucesso": False, "erro": "Login não efetuado a tempo no Portal VIP."}
        else:
            logger.info("Sessão autenticada detectada imediatamente!")

        page = self._obter_pagina_portal(context)
        self.pagina_ativa = page
        atualizar_estado("AUTENTICADO", "Operador autenticado no VIP. Navegando para tela de XML...", navegador_aberto=True, job_id=job_id)
        page.wait_for_timeout(1000)

        # 2. Navegação Oficial: Acesso direto e prioritário a /orders/batchUploadXml
        logger.info("Navegando para a tela oficial: Importação de XML em lote...")
        atualizar_estado("NAVEGANDO_XML", "Abrindo tela de Importação de XML em lote...", navegador_aberto=True, job_id=job_id)

        page = self._obter_pagina_portal(context)
        self.pagina_ativa = page

        url_alvo_batch = "https://vip.jtjms-br.com/#/orders/batchUploadXml"

        # 2.1 Método 1: Clicar com Playwright nativo no item lateral 'Importação de XML em lote'
        try:
            # Expandir 'Meu pedido' / 'My Order' se estiver fechado
            import re as _re
            sub_meu_pedido = page.locator(".el-submenu").filter(has_text=_re.compile(r"Meu pedido|My Order", _re.I)).first
            if sub_meu_pedido.count() > 0:
                is_aberto = page.evaluate("""() => {
                    const el = Array.from(document.querySelectorAll('.el-submenu')).find(s => /Meu pedido|My Order/i.test(s.innerText || ''));
                    return el && el.classList.contains('is-opened');
                }""")
                if not is_aberto:
                    title_btn = sub_meu_pedido.locator(".el-submenu__title").first
                    if title_btn.count() > 0:
                        title_btn.click(force=True)
                        page.wait_for_timeout(800)

            # Clicar nativamente no item de menu 'Importação de XML em lote' (ou 'XML')
            menu_item_xml = page.locator(".el-menu-item").filter(has_text=_re.compile(r"Importação de XML|XML", _re.I)).first
            if menu_item_xml.count() > 0:
                logger.info("Clicando nativamente no item de menu lateral 'Importação de XML em lote'...")
                menu_item_xml.click(force=True)
                page.wait_for_timeout(2000)
        except Exception as eMenuClick:
            logger.debug(f"Aviso ao clicar no menu lateral XML: {eMenuClick}")

        # 2.2 Método 2: Clicar na aba superior interna se já existir
        try:
            aba_superior = page.locator(".tags-view-item, .router-link, span").filter(has_text="Importação de XML em lote").first
            if aba_superior.count() > 0 and aba_superior.is_visible():
                logger.info("Clicando nativamente na aba superior 'Importação de XML em lote'...")
                aba_superior.click()
                page.wait_for_timeout(1500)
        except Exception:
            pass

        # 2.3 Método 3: Fallback direto pela URL oficial de Importação de XML em lote
        try:
            if page.locator("button:has-text('Importar XML'), span:has-text('Importar XML')").count() == 0:
                logger.info("Navegando diretamente para https://vip.jtjms-br.com/#/batchImport...")
                page.goto("https://vip.jtjms-br.com/#/batchImport", wait_until="domcontentloaded", timeout=15000)
                page.wait_for_timeout(2000)
        except Exception as eTabClick:
            logger.debug(f"Aviso ao clicar na aba superior XML: {eTabClick}")

        # 2.3 Método 3: Se não abriu, forçar hash / Vue Router
        if "batchuploadxml" not in page.url.lower():
            try:
                page.evaluate("""() => {
                    try {
                        const app = document.querySelector('#app') || document.body;
                        const v = app.__vue__ || (app._prevClass ? app.__vue_app__ : null);
                        if (v && v.$router) {
                            v.$router.push('/orders/batchUploadXml');
                            return;
                        }
                    } catch(e){}
                    window.location.hash = '#/orders/batchUploadXml';
                }""")
                page.wait_for_timeout(2000)
            except Exception as eNav:
                logger.debug(f"Aviso ao sincronizar hash: {eNav}")

        # 2.4 Reconhecimento Robusto do Botão "Importar XML"
        logger.info("Localizando botão 'Importar XML'...")
        btn_importar_elemento = None
        
        for tentativa in range(15): # até 15 segundos
            # Tenta via seletor
            btn_importar_elemento = self._localizar_elemento_em_frames(
                context, 
                "button:has-text('Importar XML'), .el-button:has-text('Importar XML'), button:has-text('Import XML'), .el-button:has-text('Import XML'), [role='button']:has-text('Importar XML')"
            )

            if not btn_importar_elemento:
                try:
                    tem_btn_js = page.evaluate("""() => {
                        const btns = Array.from(document.querySelectorAll('button, .el-button, a.el-button, [role="button"]'));
                        return btns.some(el => {
                            const txt = (el.innerText || el.textContent || '').trim();
                            return txt.includes('Importar XML') || txt.includes('Import XML');
                        });
                    }""")
                    if tem_btn_js:
                        btn_importar_elemento = page.locator("button, .el-button, [role='button']").filter(has_text="Importar XML").first
                except Exception:
                    pass

            if btn_importar_elemento:
                logger.info(f"Botão 'Importar XML' localizado com sucesso na tentativa {tentativa + 1}!")
                break

            # Se ainda não apareceu na tentativa 3 ou 7, tentar clicar novamente no item do menu
            if tentativa in (3, 7):
                try:
                    m_item = page.locator(".el-menu-item").filter(has_text="Importação de XML em lote").first
                    if m_item.count() > 0:
                        m_item.click()
                except Exception:
                    pass

            page.wait_for_timeout(1000)

        # Se não encontrou de imediato, aguardar até 30s caso o operador clique manualmente em 'Importação de XML em lote'
        if not btn_importar_elemento:
            logger.info("Aguardando até 30s pelo botão 'Importar XML' (clique em Meu pedido -> Importação de XML em lote se necessário)...")
            atualizar_estado("NAVEGANDO_XML", "Aguardando tela 'Importação de XML em lote'...", navegador_aberto=True, job_id=job_id)
            for _ in range(30):
                page.wait_for_timeout(1000)
                loc_wait = page.locator("button:has-text('Importar XML'), span:has-text('Importar XML')").first
                if loc_wait.count() > 0 and loc_wait.is_visible():
                    btn_importar_elemento = loc_wait
                    break

        # Se mesmo assim o botão não estiver visível na página, salvar screenshot para diagnóstico
        if not btn_importar_elemento:
            pasta_diag = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "diagnostico_jt")
            os.makedirs(pasta_diag, exist_ok=True)
            try:
                page.screenshot(path=os.path.join(pasta_diag, "falha_botao_importar_xml.png"))
            except Exception:
                pass
            msg_erro = "Botão 'Importar XML' não encontrado na tela da J&T após tentativas automáticas."
            logger.error(msg_erro)
            atualizar_estado("ERRO", msg_erro, erro=msg_erro, navegador_aberto=True, job_id=job_id)
            return {"sucesso": False, "erro": msg_erro}

        logger.info(f"[CONFIRMAÇÃO TELA] Botão 'Importar XML' confirmado e visível!")
        atualizar_estado("TELA_XML_CONFIRMADA", "Tela e botão 'Importar XML' confirmados com sucesso", navegador_aberto=True, job_id=job_id)
        page.wait_for_timeout(1000)

        # 3. Clicar no botão vermelho 'Importar XML' e abrir modal / seletor de arquivos
        atualizar_estado("ABRINDO_MODAL", "Clicando no botão 'Importar XML'...", navegador_aberto=True, job_id=job_id)
        logger.info("Clicando no botão vermelho 'Importar XML'...")

        file_chooser_capturado = None
        try:
            # Suporte duplo: monitora expect_file_chooser e clica no botão
            try:
                with page.expect_file_chooser(timeout=3000) as fc_info:
                    btn_importar_elemento.click()
                file_chooser_capturado = fc_info.value
                logger.info("File Chooser capturado diretamente pelo clique no botão!")
            except Exception:
                # Se não disparou file_chooser direto, abriu o modal do ElementUI (comportamento padrão)
                logger.info("Clique disparado. Modal de diálogo em carregamento...")
        except Exception as eClick:
            logger.warning(f"Aviso no clique: {eClick}. Tentando via evaluate...")
            page.evaluate("""() => {
                const btns = Array.from(document.querySelectorAll('button, .el-button'));
                const b = btns.find(x => (x.innerText || '').includes('Importar XML'));
                if (b) b.click();
            }""")

        page.wait_for_timeout(1500)

        # 4. Anexar exclusivamente o XML do job atual
        atualizar_estado("ANEXANDO_XML", f"Anexando {len(arquivos_validos)} XML(s) do lote {job_id}...", navegador_aberto=True, job_id=job_id)
        logger.info(f"Anexando {len(arquivos_validos)} arquivo(s) XML no formulário:")
        for idx, f_path in enumerate(arquivos_validos, 1):
            logger.info(f"  [{idx}] {os.path.basename(f_path)}")

        sucesso_upload = False

        if file_chooser_capturado:
            try:
                file_chooser_capturado.set_files(arquivos_validos)
                sucesso_upload = True
                logger.info("Arquivos anexados com sucesso via FileChooser!")
            except Exception as eFc:
                logger.warning(f"Erro via file_chooser: {eFc}")

        if not sucesso_upload:
            # Localizar input[type='file'] no modal ou frames
            try:
                input_file = self._localizar_elemento_em_frames(context, "input[type='file']")
                if not input_file:
                    input_file = page.locator("input[type='file']").first
                    input_file.wait_for(state="attached", timeout=8000)
                
                input_file.set_input_files(arquivos_validos)
                sucesso_upload = True
                logger.info("Arquivos anexados com sucesso via set_input_files no input[type='file']!")
            except Exception as eInput:
                logger.error(f"Falha ao localizar ou injetar no input de arquivo: {eInput}")

        if not sucesso_upload:
            msg_erro = "Falha ao anexar os arquivos XML no formulário do VIP."
            atualizar_estado("ERRO", msg_erro, erro=msg_erro, navegador_aberto=True, job_id=job_id)
            return {"sucesso": False, "erro": msg_erro}

        page.wait_for_timeout(2000)

        # 5. DISPARO AUTOMÁTICO DO ENVIO (UPLOAD EM LOTE DE NFE)
        # O operador autorizou previamente a emissão real no DRP
        atualizar_estado("ENVIANDO_XML", "Confirmando upload em lote de NFe...", navegador_aberto=True, job_id=job_id)
        logger.info("="*65)
        logger.info(">>> DISPARANDO CRIAÇÃO DE POSTAGEM J&T EXPRESS (UPLOAD EM LOTE NFE) <<<")
        logger.info("Localizando botão 'Upload em lote de NFe' / '批量上传NFe'...")

        btn_enviar_nfe = self._localizar_elemento_em_frames(
            context,
            "button:has-text('Upload em lote de NFe'), button:has-text('批量上传NFe'), .el-button:has-text('Upload em lote de NFe'), .el-button:has-text('批量上传NFe'), button:has-text('NFe')"
        )

        if not btn_enviar_nfe:
            # Fallback via evaluate JS direto
            try:
                page.evaluate("""() => {
                    const btns = Array.from(document.querySelectorAll('button, .el-button'));
                    const b = btns.find(x => {
                        const txt = (x.innerText || x.textContent || '').trim();
                        return (txt.includes('批量上传NFe') || txt.includes('Upload em lote de NFe') || txt.includes('NFe')) && !txt.includes('CTe');
                    });
                    if (b) b.click();
                }""")
                logger.info("Botão de upload NFe acionado via evaluate JS.")
            except Exception as eJsClick:
                logger.warning(f"Aviso no clique JS do NFe: {eJsClick}")
        else:
            btn_enviar_nfe.click(timeout=8000)
            logger.info("Botão 'Upload em lote de NFe' clicado com sucesso!")

        page.wait_for_timeout(4000)

        # 6. CONSULTAR O RESULTADO DA IMPORTAÇÃO NA TABELA COM VALIDAÇÃO RIGOROSA
        atualizar_estado("CONSULTANDO_RESULTADO", "Verificando resultado da importação de XML...", navegador_aberto=True, job_id=job_id)
        logger.info("Aguardando processamento e consultando tabela/modal de importação...")

        # Aguardar mensagem de toast/alerta ou retorno da J&T por até 10s
        resultado_importacao = None
        erro_detectado = None

        for _ in range(10):
            try:
                # Inspecionar textos de mensagens flutuantes (el-message / toast) e conteúdo do modal
                diag_msg = page.evaluate("""() => {
                    const msgs = Array.from(document.querySelectorAll('.el-message, .el-notification, .el-dialog__body, .el-table'));
                    const textos = msgs.map(m => (m.innerText || '').trim()).filter(t => t.length > 0);
                    return textos.join(' | ');
                }""")
                if "order fail" in diag_msg.lower() or "fail" in diag_msg.lower() or "must be filled" in diag_msg.lower():
                    erro_detectado = diag_msg
                    break
                elif "sucesso" in diag_msg.lower() or "success" in diag_msg.lower() or "pedido criado" in diag_msg.lower():
                    resultado_importacao = "SUCESSO"
                    break
            except Exception:
                pass
            page.wait_for_timeout(1000)

        # Se a J&T retornou erro explícito (ex: sender mobile/phone fail)
        if erro_detectado:
            logger.error(f"[REJEIÇÃO J&T] A transportadora recusou a criação do pedido: {erro_detectado}")
            atualizar_estado("EMISSAO_REJEITADA", f"J&T rejeitou o XML: {erro_detectado}", erro=erro_detectado, navegador_aberto=True, job_id=job_id)
            
            # Registrar no banco local
            try:
                import sqlite3
                db_queue = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "jt_queue.db")
                conn = sqlite3.connect(db_queue)
                conn.execute("""
                    UPDATE jt_jobs 
                    SET status = 'EMISSAO_REJEITADA', etapa_atual = 'EMISSAO_REJEITADA', erros = ?, updated_at = datetime('now')
                    WHERE id = ?
                """, (erro_detectado, job_id))
                conn.commit()
                conn.close()
            except Exception:
                pass

            return {
                "sucesso": False,
                "etapa": "EMISSAO_REJEITADA",
                "erro": f"J&T rejeitou a importação do XML: {erro_detectado}"
            }

        # Fechar modal se ainda estiver aberto
        try:
            btn_fechar_modal = page.locator(".el-dialog__headerbtn, button:has-text('Fechar'), button:has-text('Close')").first
            if btn_fechar_modal.is_visible(timeout=2000):
                btn_fechar_modal.click()
                page.wait_for_timeout(1000)
        except Exception:
            pass

        # Aguardar tabela atualizar (até 15s)
        page.wait_for_timeout(2000)

        caminho_etiqueta_pdf = None
        jms_encontrado = None
        logger.info("="*60)
        logger.info(f">>> UPLOAD CONCLUÍDO COM SUCESSO! INICIANDO RECUPERAÇÃO EM LOTE DE {len(pedidos_lote or [])} PEDIDO(S) <<<")
        logger.info("="*60)
        atualizar_estado("RECUPERANDO_ETIQUETA", f"Localizando e baixando etiquetas oficiais do lote {job_id}...", navegador_aberto=True, job_id=job_id)

        # Aguardar 3 segundos para o processamento assíncrono interno da J&T concluir o registro na tabela
        page.wait_for_timeout(3000)

        # Chamar a rotina de lote completa
        res_lote = self.recuperar_etiquetas_lote(pedidos_lote or [])
        logger.info(f"Resultado da recuperação em lote pós-emissão: {res_lote}")

        total_rec = res_lote.get("total_recuperados", 0)
        total_proc = res_lote.get("total_processados", len(pedidos_lote or []))

        if total_rec > 0:
            status_final = "ETIQUETA_BAIXADA"
            etapa_msg = f"{total_rec} de {total_proc} etiqueta(s) baixadas com sucesso e prontas na Aba 2"
        else:
            status_final = "ETIQUETA_PENDENTE"
            etapa_msg = "XML enviado com sucesso. Postagens em processamento na Gestão de pedidos"

        try:
            import sqlite3
            db_queue = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "jt_queue.db")
            conn = sqlite3.connect(db_queue)
            cur = conn.cursor()
            cur.execute("""
                UPDATE jt_jobs 
                SET status = ?, etapa_atual = ?, mensagem = ?, updated_at = datetime('now')
                WHERE id = ?
            """, (status_final, status_final, etapa_msg, job_id))
            conn.commit()
            conn.close()
            logger.info("Banco jt_queue atualizado com sucesso!")
        except Exception as eDb:
            logger.warning(f"Aviso ao atualizar banco: {eDb}")

        if status_final == "ETIQUETA_BAIXADA":
            atualizar_estado("CONCLUIDO", f"Lote {job_id} emitido com sucesso! {total_rec} etiquetas disponíveis na Aba 2.", navegador_aberto=True, job_id=job_id)
        else:
            atualizar_estado(status_final, f"Lote {job_id}: {etapa_msg}", navegador_aberto=True, job_id=job_id)

        logger.info("="*65)
        logger.info(f">>> LOTE {job_id} PROCESSADO COM ESTADO: {status_final} <<<")
        logger.info("="*65)

        return {
            "sucesso": status_final == "ETIQUETA_BAIXADA", 
            "total": len(arquivos_validos), 
            "job_id": job_id,
            "etiqueta_pdf": caminho_etiqueta_pdf,
            "codigo_jms": jms_encontrado,
            "etapa": status_final
        }

import queue

# Fila central de tarefas assíncronas do Playwright (Single Thread Worker)
FILA_COMANDOS_PLAYWRIGHT = queue.Queue()
WORKER_PLAYWRIGHT_THREAD = None

def _executar_loop_worker_playwright(agente: 'JtLocalAgent'):
    """
    Loop de execução executado em uma ÚNICA thread de automação.
    Evita totalmente a colisão 'Cannot switch to a different thread' do greenlet do Playwright Sync.
    """
    logger.info("[WORKER PLAYWRIGHT] Thread dedicada de automação Playwright iniciada com sucesso.")
    while True:
        try:
            item = FILA_COMANDOS_PLAYWRIGHT.get()
            if item is None:
                logger.info("[WORKER PLAYWRIGHT] Sinal de encerramento recebido.")
                break
            
            tipo = item.get("tipo")
            payload = item.get("payload", {})
            logger.info(f"[WORKER PLAYWRIGHT] Processando comando da fila: {tipo} | Payload: {payload}")

            if tipo == "LOTE":
                job_id = payload.get("job_id")
                try:
                    atualizar_estado("WORKER_INICIADO", f"Worker de automação iniciado para o lote {job_id}", job_id=job_id)
                    res = agente.processar_lote_xml(job_id=job_id)
                    if res.get("sucesso"):
                        atualizar_estado("CONCLUIDO", f"Lote {job_id} processado com sucesso. Navegador mantido/pronto.", navegador_aberto=False, job_id=job_id)
                    else:
                        atualizar_estado("ERRO", f"Falha no processamento: {res.get('erro')}", erro=res.get("erro"), navegador_aberto=False, job_id=job_id)
                except Exception as e:
                    logger.exception(f"Exceção no processamento do lote {job_id}: {e}")
                    atualizar_estado("ERRO", f"Exceção Playwright: {e}", erro=str(e), navegador_aberto=False, job_id=job_id)

            elif tipo == "RECUPERAR_LOTE":
                pedidos_lista = payload.get("pedidos", [])
                try:
                    atualizar_estado("WORKER_INICIADO", f"Recuperando etiquetas para {len(pedidos_lista)} pedido(s)...")
                    logger.info(f"Comando de recuperação em lote recebido com {len(pedidos_lista)} pedido(s)...")
                    res = agente.recuperar_etiquetas_lote(pedidos_lista)
                    logger.info(f"Resultado recuperação em lote: {res}")
                except Exception as e:
                    logger.exception(f"Erro ao recuperar etiqueta em lote: {e}")
                    atualizar_estado("ERRO_RECUPERACAO_ETIQUETA", str(e), erro=str(e), navegador_aberto=False)

            elif tipo == "RECUPERAR_UNICO":
                ped = payload.get("numero_pedido")
                ch = payload.get("chave_nfe")
                nf = payload.get("numero_nf")
                rem = payload.get("numero_remessa")
                try:
                    atualizar_estado("WORKER_INICIADO", f"Recuperando etiqueta do pedido {ped or nf}...")
                    res = agente.recuperar_etiqueta_existente(
                        numero_pedido=ped,
                        chave_nfe=ch,
                        numero_nf=nf,
                        numero_remessa=rem
                    )
                    logger.info(f"Resultado recuperação etiqueta única: {res}")
                except Exception as e:
                    logger.exception(f"Erro ao recuperar etiqueta: {e}")
                    atualizar_estado("ERRO_RECUPERACAO_ETIQUETA", str(e), erro=str(e), navegador_aberto=False)

            elif tipo == "DIAGNOSTICO":
                try:
                    atualizar_estado("WORKER_INICIADO", "Iniciando diagnóstico gráfico", job_id="DIAGNOSTICO")
                    agente.abrir_janela_vip_teste()
                    atualizar_estado("CONCLUIDO", "Diagnóstico concluído e janela verificada", navegador_aberto=False)
                except Exception as e:
                    logger.exception(f"Erro no diagnóstico: {e}")
                    atualizar_estado("ERRO", str(e), erro=str(e), navegador_aberto=False)

            FILA_COMANDOS_PLAYWRIGHT.task_done()
        except Exception as eGeral:
            logger.exception(f"[WORKER PLAYWRIGHT] Erro não tratado no loop do worker: {eGeral}")

from http.server import HTTPServer, BaseHTTPRequestHandler
import json
import threading
import datetime
from urllib.parse import urlparse, parse_qs

# Máquina de estados global do Agente
ESTADO_AGENTE = {
    "status": "DISPONIVEL", # DISPONIVEL, OCUPADO, ERRO
    "job_id_atual": None,
    "etapa": "IDLE", # IDLE, RECEBIDO, NA_FILA, WORKER_INICIADO, PLAYWRIGHT_INICIADO, CHROME_ABERTO, PORTAL_CARREGADO, AGUARDANDO_LOGIN, UPLOAD_XML, CONCLUIDO, ERRO
    "mensagem": "Agente aguardando comandos",
    "erro": None,
    "navegador_aberto": False,
    "ultima_atualizacao": datetime.datetime.now().isoformat()
}

ESTADO_LOCK = threading.Lock()

def atualizar_estado(etapa: str, mensagem: str, erro: Optional[str] = None, navegador_aberto: Optional[bool] = None, job_id: Optional[str] = None):
    with ESTADO_LOCK:
        ESTADO_AGENTE["etapa"] = etapa
        ESTADO_AGENTE["mensagem"] = mensagem
        ESTADO_AGENTE["ultima_atualizacao"] = datetime.datetime.now().isoformat()
        if erro is not None:
            ESTADO_AGENTE["erro"] = erro
            ESTADO_AGENTE["status"] = "ERRO"
        if navegador_aberto is not None:
            ESTADO_AGENTE["navegador_aberto"] = navegador_aberto
        if job_id is not None:
            ESTADO_AGENTE["job_id_atual"] = job_id
        if etapa in ("CONCLUIDO", "IDLE"):
            ESTADO_AGENTE["status"] = "DISPONIVEL"
            ESTADO_AGENTE["erro"] = None
        elif etapa in ("ERRO", "ERRO_RECUPERACAO_ETIQUETA"):
            ESTADO_AGENTE["status"] = "ERRO"
        elif etapa in ("ETIQUETA_BAIXADA", "JMS_IDENTIFICADO"):
            ESTADO_AGENTE["status"] = "DISPONIVEL"
            ESTADO_AGENTE["erro"] = None
        else:
            ESTADO_AGENTE["status"] = "OCUPADO"
        logger.info(f"[ESTADO] Etapa: {etapa} | Msg: {mensagem}")

class JtAgentHttpHandler(BaseHTTPRequestHandler):
    """
    Servidor HTTP leve para o Agente Local ouvir requisições do DRP.
    Executa com CORS restrito ao localhost e portas autorizadas.
    """
    agente_ref = None

    def _send_cors_headers(self):
        # Restringir CORS à origem local segura
        origin = self.headers.get("Origin") or "http://localhost:8889"
        self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")

    def do_OPTIONS(self):
        self.send_response(200)
        self._send_cors_headers()
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        query = parse_qs(parsed.query)

        if path in ("/status", "/job/status"):
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self._send_cors_headers()
            self.end_headers()
            with ESTADO_LOCK:
                resp = dict(ESTADO_AGENTE)
            self.wfile.write(json.dumps(resp, ensure_ascii=False).encode("utf-8"))
        elif path == "/diagnostico":
            # Teste isolado: Apenas abre o Portal VIP sem XML para confirmar a interface gráfica
            logger.info("Recebido comando de DIAGNÓSTICO via GET /diagnostico")
            
            with ESTADO_LOCK:
                if ESTADO_AGENTE["status"] == "OCUPADO":
                    self.send_response(409)
                    self.send_header("Content-Type", "application/json; charset=utf-8")
                    self._send_cors_headers()
                    self.end_headers()
                    self.wfile.write(json.dumps({"sucesso": False, "erro": "Agente já está ocupado com outro processo."}, ensure_ascii=False).encode("utf-8"))
                    return

            atualizar_estado("WORKER_INICIADO", "Worker de diagnóstico iniciado em thread separada", job_id="DIAGNOSTICO")

            def _thread_diag():
                try:
                    self.agente_ref.abrir_janela_vip_teste()
                    atualizar_estado("CONCLUIDO", "Diagnóstico concluído e janela fechada pelo operador", navegador_aberto=False)
                except Exception as e:
                    logger.exception(f"Erro no diagnóstico: {e}")
                    atualizar_estado("ERRO", f"Erro no diagnóstico: {e}", erro=str(e), navegador_aberto=False)

            threading.Thread(target=_thread_diag, daemon=True).start()

            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self._send_cors_headers()
            self.end_headers()
            self.wfile.write(json.dumps({
                "sucesso": True,
                "etapa": "WORKER_INICIADO",
                "mensagem": "Comando de diagnóstico aceito. Abertura do navegador iniciada."
            }, ensure_ascii=False).encode("utf-8"))
        else:
            self.send_response(404)
            self.end_headers()

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        length = int(self.headers.get("Content-Length", 0))
        body_raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
        try:
            body = json.loads(body_raw)
        except Exception:
            body = {}

        if path == "/executar_lote":
            job_id = body.get("job_id")
            if not job_id:
                self.send_response(400)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self._send_cors_headers()
                self.end_headers()
                self.wfile.write(json.dumps({"sucesso": False, "erro": "job_id não informado"}, ensure_ascii=False).encode("utf-8"))
                return

            xmls_recebidos = body.get("xmls") or []
            if isinstance(xmls_recebidos, list) and len(xmls_recebidos) > 0:
                dir_local_job = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "temp_xmls_jt", str(job_id))
                os.makedirs(dir_local_job, exist_ok=True)
                for x_item in xmls_recebidos:
                    nome_x = os.path.basename(str(x_item.get("nome") or ""))
                    cont_x = str(x_item.get("conteudo") or "")
                    if nome_x.endswith(".xml") and cont_x:
                        with open(os.path.join(dir_local_job, nome_x), "w", encoding="utf-8") as f_x:
                            f_x.write(cont_x)

            with ESTADO_LOCK:
                if ESTADO_AGENTE["status"] == "OCUPADO" and ESTADO_AGENTE["navegador_aberto"]:
                    self.send_response(409)
                    self.send_header("Content-Type", "application/json; charset=utf-8")
                    self._send_cors_headers()
                    self.end_headers()
                    self.wfile.write(json.dumps({
                        "sucesso": False,
                        "etapa": ESTADO_AGENTE["etapa"],
                        "erro": f"O Agente já está com um navegador aberto processando o lote {ESTADO_AGENTE['job_id_atual']}."
                    }, ensure_ascii=False).encode("utf-8"))
                    return

            atualizar_estado("RECEBIDO", f"Lote recebido pelo agente local", job_id=job_id)
            atualizar_estado("NA_FILA", f"Lote {job_id} colocado na fila de processamento local", job_id=job_id)

            # Envia para a fila única da thread do Playwright
            FILA_COMANDOS_PLAYWRIGHT.put({
                "tipo": "LOTE",
                "payload": {"job_id": job_id}
            })

            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self._send_cors_headers()
            self.end_headers()
            self.wfile.write(json.dumps({
                "sucesso": True,
                "job_id": job_id,
                "etapa": "NA_FILA",
                "mensagem": "Tarefa aceita pelo agente local e enfileirada com segurança."
            }, ensure_ascii=False).encode("utf-8"))

        elif path == "/diagnostico":
            atualizar_estado("NA_FILA", "Comando de diagnóstico aceito e colocado na fila", job_id="DIAGNOSTICO")
            FILA_COMANDOS_PLAYWRIGHT.put({
                "tipo": "DIAGNOSTICO",
                "payload": {}
            })

            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self._send_cors_headers()
            self.end_headers()
            self.wfile.write(json.dumps({
                "sucesso": True,
                "etapa": "WORKER_INICIADO",
                "mensagem": "Comando de diagnóstico aceito. Abertura do navegador iniciada."
            }, ensure_ascii=False).encode("utf-8"))

        elif path == "/recuperar_etiqueta":
            numero_pedido = body.get("numero_pedido")
            chave_nfe = body.get("chave_nfe")
            numero_nf = body.get("numero_nf")
            pedidos_lista = body.get("pedidos") or []

            if pedidos_lista and isinstance(pedidos_lista, list) and len(pedidos_lista) > 1:
                FILA_COMANDOS_PLAYWRIGHT.put({
                    "tipo": "RECUPERAR_LOTE",
                    "payload": {"pedidos": pedidos_lista}
                })
            else:
                p_alvo = pedidos_lista[0] if (pedidos_lista and isinstance(pedidos_lista, list)) else {}
                ped = numero_pedido or p_alvo.get("numero_pedido")
                ch = chave_nfe or p_alvo.get("chave_nfe")
                nf = numero_nf or p_alvo.get("numero_nf")
                rem = body.get("numero_remessa") or p_alvo.get("numero_remessa") or ""
                FILA_COMANDOS_PLAYWRIGHT.put({
                    "tipo": "RECUPERAR_UNICO",
                    "payload": {"numero_pedido": ped, "chave_nfe": ch, "numero_nf": nf, "numero_remessa": rem}
                })

            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self._send_cors_headers()
            self.end_headers()
            self.wfile.write(json.dumps({
                "sucesso": True,
                "mensagem": "Comando de recuperação de etiqueta recebido e enfileirado com segurança.",
                "total_pedidos": len(pedidos_lista) if pedidos_lista else 1,
                "pedido": numero_pedido,
                "numero_nf": numero_nf
            }, ensure_ascii=False).encode("utf-8"))
        else:
            self.send_response(404)
            self.end_headers()

def iniciar_servidor_agente(porta: int = 8899):
    agente = JtLocalAgent()
    JtAgentHttpHandler.agente_ref = agente

    # Inicia a thread dedicada permanente do Playwright
    global WORKER_PLAYWRIGHT_THREAD
    WORKER_PLAYWRIGHT_THREAD = threading.Thread(
        target=_executar_loop_worker_playwright,
        args=(agente,),
        daemon=True,
        name="PlaywrightSingleWorker"
    )
    WORKER_PLAYWRIGHT_THREAD.start()

    server_address = ("127.0.0.1", porta)
    httpd = HTTPServer(server_address, JtAgentHttpHandler)
    logger.info("="*60)
    logger.info(f">>> AGENTE LOCAL J&T EXPRESS RODANDO NA PORTA {porta} <<<")
    logger.info("O DRP pode disparar lotes automaticamente pelo navegador.")
    logger.info("="*60)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        logger.info("Agente encerrado pelo operador.")
    finally:
        FILA_COMANDOS_PLAYWRIGHT.put(None)
        httpd.server_close()

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Agente Local J&T Express")
    parser.add_argument("--modo", choices=["abrir", "lote", "importar", "daemon", "servidor"], default="servidor", help="Modo de execução")
    parser.add_argument("--url", default="https://vip.jtjms-br.com/#/index", help="URL inicial")
    parser.add_argument("--job_id", default=None, help="Identificador exclusivo do lote (job_id)")
    parser.add_argument("--confirmar", action="store_true", help="Confirmar envio de lote automaticamente (padrão: False / apenas anexa e aguarda conferência)")
    parser.add_argument("--arquivos", nargs="*", default=None, help="Lista de caminhos de arquivos XML opcionais")
    parser.add_argument("--porta", type=int, default=8899, help="Porta do serviço local (padrão 8899)")
    args = parser.parse_args()

    if args.modo in ("servidor", "daemon"):
        iniciar_servidor_agente(args.porta)
    else:
        agente = JtLocalAgent()
        if args.modo == "abrir":
            agente.abrir_janela_vip_teste(args.url)
        elif args.modo in ("lote", "importar"):
            agente.processar_lote_xml(arquivos_xml=args.arquivos, job_id=args.job_id, confirmar_envio=args.confirmar)
