/* ==========================================================================
   DRP Omie ERP - Netlify Web Application Engine (app.js)
   Lead Time por Família + 20% Estoque de Segurança + Descarte Sem Vendas
   ========================================================================== */

// Dados Fiscais de Remessa
const DADOS_FISCAIS = {
    cliente_nome: "COMUNIDADE CATOLICA SHALOM GUARULHOS MACEDO",
    cliente_cnpj: "07044456009230",
    transportadora: "TRANSLATINO",
    transportadora_cnpj: "07.655.778/0001-88",
    cfop: "6152",
    cfop_descricao: "Remessa CD portal. CFOP 6.152. Transferencia de estoque entre CD.",
    natureza: "Remessa Transferência de Estoque - entre CD",
    tipo_frete: "0 - CIF (Contratação pelo Remetente)",
    especie: "VOLUMES"
};

// Tabela de Frete Fortaleza
const FRETE_TABELA = [
    { min: 0.01, max: 2.00, valor: 11.50, desc: "1 Cx Pequena" },
    { min: 2.001, max: 6.00, valor: 20.00, desc: "1 Cx Pequena" },
    { min: 6.001, max: 10.499, valor: 25.00, desc: "1 Cx Média" },
    { min: 10.500, max: 16.499, valor: 35.00, desc: "1 Cx Grande" },
    { min: 16.500, max: 31.000, valor: 50.00, desc: "2 Cx Grandes" },
    { min: 31.500, max: 48.000, valor: 60.00, desc: "3 Cx Grandes" },
    { min: 48.500, max: 64.000, valor: 65.00, desc: "4 Cx Grandes" },
    { min: 64.500, max: 80.000, valor: 73.00, desc: "5 Cx Grandes" },
    { min: 80.500, max: 96.000, valor: 81.00, desc: "6 Cx Grandes" },
    { min: 96.500, max: 112.000, valor: 89.00, desc: "7 Cx Grandes" },
    { min: 112.500, max: 128.000, valor: 97.00, desc: "8 Cx Grandes" },
    { min: 128.500, max: 144.000, valor: 105.00, desc: "10 Cx Grandes" }
];

// Lead Times Padrão por Família (em dias)
const LEADTIME_PADRAO = {
    "CAMISAS": { cd: 20, matriz: 25 },
    "VESTUARIO": { cd: 20, matriz: 25 },
    "ICONES": { cd: 15, matriz: 20 },
    "ESPIRITUALIDADE - EDIÇÕES": { cd: 7, matriz: 15 },
    "ESPIRITUALIDADE - TERCEIRO": { cd: 7, matriz: 15 },
    "EDIÇÕES": { cd: 7, matriz: 15 },
    "LIVROS": { cd: 7, matriz: 15 },
    "BIBLIAS": { cd: 7, matriz: 15 },
    "GERAL": { cd: 7, matriz: 15 }
};

function safeGetStorage(key, fallback) {
    try {
        const item = localStorage.getItem(key);
        return item ? JSON.parse(item) : fallback;
    } catch (e) {
        return fallback;
    }
}

// Estado da Aplicação
let state = {
    produtos: [],
    blacklist: new Set(safeGetStorage('drp_blacklist', [])),
    producao: new Set(safeGetStorage('drp_producao', [])),
    sazonal: new Set(safeGetStorage('drp_sazonal', [])),
    leadtimes: safeGetStorage('drp_leadtimes', LEADTIME_PADRAO),
    familiasExcluidas: new Set(['USO E CONSUMO', 'EMBALAGENS']),
    periodoDias: 30,
    abastecimentoDias: 30,
    termoBusca: '',
    // Filtros de Colunas CD_SP
    colFilterProdCD: '',
    colFilterMarcaCD: '',
    colFilterFamCD: '',
    colFilterStatusCD: '',
    // Filtros de Colunas Matriz
    colFilterProdMatriz: '',
    colFilterMarcaMatriz: '',
    colFilterFamMatriz: '',
    colFilterStatusMatriz: '',
    limiteCD: 50,
    limiteMatriz: 50,
    filtroStatusCD: null,
    filtroStatusMatriz: null,
    itensSelecionadosRemessa: {},
    skusChecadosCD: new Set(),
    skusChecadosMatriz: new Set()
};

// Inicialização
function initApp() {
    setupSidebarToggle();
    setupEventListeners();
    carregarProdutos();
    window.navegarParaAba('tab-hub');
    if (typeof verificarAutenticacaoApp === 'function') {
        verificarAutenticacaoApp();
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}

// Suporte para Ocultar/Mostrar Menu Lateral (Sidebar Toggle)
function setupSidebarToggle() {
    const container = document.getElementById('app-container');
    const isCollapsed = localStorage.getItem('drp_sidebar_collapsed') === 'true';
    if (isCollapsed) {
        container.classList.add('sidebar-collapsed');
    }

    const toggleSidebar = () => {
        container.classList.toggle('sidebar-collapsed');
        const collapsed = container.classList.contains('sidebar-collapsed');
        localStorage.setItem('drp_sidebar_collapsed', collapsed);
    };

    const btnToggle = document.getElementById('btn-toggle-sidebar');
    const btnClose = document.getElementById('btn-close-sidebar');

    if (btnToggle) btnToggle.addEventListener('click', toggleSidebar);
    if (btnClose) btnClose.addEventListener('click', toggleSidebar);
}

window.navegarParaAba = function(tabId) {
    if (tabId === 2) tabId = 'tab-correios-aguardando';
    else if (tabId === 3) tabId = 'tab-correios-arquivo';
    else if (tabId === 'tab-correios-hub') tabId = 'tab-correios-dashboard';

    document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    
    const tabBtn = document.querySelector(`.nav-tab[data-tab="${tabId}"]`);
    if (tabBtn) tabBtn.classList.add('active');
    
    const tabContent = document.getElementById(tabId);
    if (tabContent) tabContent.classList.add('active');

    // Mapeamento das abas para os seus respectivos módulos
    const MODULO_MAP = {
        'tab-cd-sp': 'nav-group-modulo-1',
        'tab-matriz': 'nav-group-modulo-1',
        'tab-remessas': 'nav-group-modulo-1',
        'tab-analise-matriz': 'nav-group-modulo-1',
        'tab-depositos-matriz': 'nav-group-modulo-1',
        'tab-inteligencia-matriz': 'nav-group-modulo-1',
        'tab-comite-decisao': 'nav-group-modulo-1',
        'tab-consignacao': 'nav-group-modulo-2',
        'tab-eventos-mobile': 'nav-group-modulo-2',
        'tab-estoque-minimo': 'nav-group-modulo-2',
        'tab-conserto-pedido': 'nav-group-modulo-2',
        'tab-assinaturas': 'nav-group-modulo-3',
        'tab-assinaturas-pedidos': 'nav-group-modulo-3',
        'tab-combos-kit': 'nav-group-modulo-3',
        'tab-analise-liturgias': 'nav-group-modulo-3',
        'tab-custos-2027': 'nav-group-modulo-3',
        'tab-etiquetas': 'nav-group-modulo-4',
        'tab-correios-dashboard': 'nav-group-modulo-5',
        'tab-correios-financeiro': 'nav-group-modulo-5',
        'tab-correios-faturados': 'nav-group-modulo-5',
        'tab-correios-aguardando': 'nav-group-modulo-5',
        'tab-correios-arquivo': 'nav-group-modulo-5',
        'tab-correios-rastreamento': 'nav-group-modulo-5',
        'tab-correios-lista-plp': 'nav-group-modulo-5',
        'tab-correios-gerar-manual': 'nav-group-modulo-5',
        'tab-correios-importar-xml': 'nav-group-modulo-5',
        'tab-correios-modico-ranges': 'nav-group-modulo-5',
        'tab-correios-configuracoes': 'nav-group-modulo-5',
        'tab-motorista-souza': 'nav-group-modulo-5'
    };

    const sidebar = document.getElementById('sidebar');
    const btnVoltarHub = document.getElementById('btn-voltar-hub-sidebar');
    const btnNavHub = document.getElementById('btn-nav-hub');
    const topBack = document.getElementById('btn-top-back-hub');
    const targetGroup = MODULO_MAP[tabId];

    // Ocultar ou exibir a barra de filtros DRP de acordo com o módulo ativo
    const filterSection = document.querySelector('.filter-section');
    if (filterSection) {
        if (targetGroup === 'nav-group-modulo-1') {
            filterSection.style.display = 'block';
        } else {
            filterSection.style.display = 'none';
        }
    }

    if (tabId === 'tab-hub' || !targetGroup) {
        // No Hub Principal: todos os módulos disponíveis
        if (sidebar) {
            sidebar.classList.remove('sidebar-module-mode');
            sidebar.classList.add('sidebar-hub-mode');
        }
        document.querySelectorAll('.nav-module-group').forEach(grp => {
            grp.classList.remove('active-module');
            grp.style.display = 'block';
        });
        if (btnVoltarHub) btnVoltarHub.style.display = 'none';
        if (btnNavHub) {
            btnNavHub.style.display = 'flex';
            btnNavHub.classList.add('active');
        }
        if (topBack) topBack.style.display = 'none';
    } else {
        // Dentro de um Módulo: exibe apenas o grupo daquele módulo e o botão Voltar ao Hub
        if (sidebar) {
            sidebar.classList.remove('sidebar-hub-mode');
            sidebar.classList.add('sidebar-module-mode');
        }
        document.querySelectorAll('.nav-module-group').forEach(grp => {
            if (grp.id === targetGroup) {
                grp.classList.add('active-module');
                grp.style.display = 'block';
            } else {
                grp.classList.remove('active-module');
                grp.style.display = 'none';
            }
        });
        if (btnNavHub) btnNavHub.style.display = 'none';
        if (btnVoltarHub) btnVoltarHub.style.display = 'flex';
        if (topBack) topBack.style.display = 'inline-flex';
    }

    // Atualizar títulos
    if (tabId === 'tab-hub') {
        document.getElementById('page-heading').innerText = '🏠 Início — Hub de Operações';
        document.getElementById('page-subheading').innerHTML = 'Selecione o módulo de trabalho: <strong>DRP Matriz & CD_SP</strong>, <strong>Logística & Consignação</strong>, <strong>Assinaturas</strong> ou <strong>Impressão de Etiquetas</strong>.';
    } else if (tabId === 'tab-cd-sp') {
        document.getElementById('page-heading').innerText = '🚚 1. Reposição de Estoque CD_SP';
        document.getElementById('page-subheading').innerHTML = 'Vendas <strong>Sul e Sudeste</strong> | Estoque Alvo: (Demanda × (Dias + LeadTime)) + 20% Seg.';
    } else if (tabId === 'tab-matriz') {
        document.getElementById('page-heading').innerText = '🏭 2. Estoque & Ordem de Produção Matriz';
        document.getElementById('page-subheading').innerHTML = 'Vendas <strong>Brasil Inteiro (Geral)</strong> | Estoque Alvo: (Demanda × (Dias + LeadTime)) + 20% Seg.';
    } else if (tabId === 'tab-remessas') {
        document.getElementById('page-heading').innerText = '📦 3. Gestão de Remessas & Trânsito CD_SP';
        document.getElementById('page-subheading').innerHTML = 'Acompanhamento de Remessas de Transferência (Matriz → CD_SP) no <strong>Omie ERP</strong>';
        carregarRemessasOmie();
    } else if (tabId === 'tab-analise-matriz') {
        document.getElementById('page-heading').innerText = '📊 4. Análise de Produtos da Matriz (Matriz BCG)';
        document.getElementById('page-subheading').innerHTML = 'Classificação em <strong>Estrela, Vaca Leiteira, Interrogação e Abacaxi</strong> com base em volume e crescimento';
        renderizarAbaAnaliseMatriz();
    } else if (tabId === 'tab-depositos-matriz') {
        document.getElementById('page-heading').innerText = '🏬 5. Depósitos da Matriz (Sub-locais)';
        document.getElementById('page-subheading').innerHTML = 'Gestão de sub-locais (Fracionado, Depósito 1, Depósito 2) e saldo <strong>A localizar</strong>';
        carregarEDesenharDepositosMatriz();
    } else if (tabId === 'tab-inteligencia-matriz') {
        document.getElementById('page-heading').innerText = '🧬 6. Inteligência de Produção & Compras (Matriz)';
        document.getElementById('page-subheading').innerHTML = 'Curva ABC por Família, Ruptura Isolada por Grade (PP..3G e A3..A7) e Avaliação de Encalhe por Lote Mínimo';
        carregarInteligenciaMatriz();
    } else if (tabId === 'tab-comite-decisao') {
        document.getElementById('page-heading').innerText = '🤝 Comitê de Decisão & Produção (Coordenação)';
        document.getElementById('page-subheading').innerHTML = 'Análise de Rupturas e Alertas com Inteligência Matriz, Meta Financeira de Terceiros e Decisão com 1 Clique';
        carregarPautaCoordenacao();
    } else if (tabId === 'tab-consignacao') {
        document.getElementById('page-heading').innerText = '🚚 Controle de Consignação (Ida e Volta)';
        document.getElementById('page-subheading').innerHTML = 'Unificação de remessas, conferência de retorno por bipagem, espelho da vendedora e integração fiscal no Omie ERP.';
        if (typeof inicializarModuloConsignacao === 'function') {
            inicializarModuloConsignacao();
        }
        if (typeof carregarHistoricoAcertosConsignacao === 'function') {
            carregarHistoricoAcertosConsignacao();
        }
    } else if (tabId === 'tab-eventos-mobile') {
        if (typeof abrirModuloEventosMobile === 'function') {
            abrirModuloEventosMobile();
        }
        return;
    } else if (tabId === 'tab-combos-kit') {
        document.getElementById('page-heading').innerText = '📦 Módulo 2 — Gestão de Combos & Kits Omie';
        document.getElementById('page-subheading').innerHTML = 'Monitoramento de componentes e automação de valor de venda dos Kits e Assinaturas (000223, PRD00379, PRD00574)';
        carregarDetalhesCombo();
    } else if (tabId === 'tab-assinaturas') {
        document.getElementById('page-heading').innerText = '📖 Módulo 3 — Assinaturas Pão da Vida (Liturgia Diária)';
        document.getElementById('page-subheading').innerHTML = 'Lote Trimestral Chegado: <strong>Janeiro, Fevereiro e Março/2027</strong> | Elegibilidade, consolidados, etiquetas e remessas Omie.';
        if (typeof carregarAssinaturasPDV === 'function') {
            carregarAssinaturasPDV();
        }
        if (typeof carregarPedidosProximoEnvio === 'function') {
            carregarPedidosProximoEnvio();
        }
    } else if (tabId === 'tab-assinaturas-pedidos') {
        document.getElementById('page-heading').innerText = '🛒 2. Pedidos Novos de Assinatura (Próximo Envio)';
        document.getElementById('page-subheading').innerHTML = 'Banco de Dados <strong>Turso Cloud DB</strong> | Novos assinantes importados de Pedidos de Venda faturados no Omie ERP para remessa do próximo ciclo.';
        if (typeof carregarPedidosProximoEnvio === 'function') {
            carregarPedidosProximoEnvio();
        }
    } else if (tabId === 'tab-etiquetas') {
        document.getElementById('page-heading').innerText = '🏷️ Módulo 4 — Impressão de Etiquetas';
        document.getElementById('page-subheading').innerHTML = 'Impressão de etiquetas térmicas com código de barras, SKU e descrição sincronizados com o estoque.';
        if (typeof carregarModuloEtiquetas === 'function') {
            carregarModuloEtiquetas();
        }
    } else if (tabId === 'tab-conserto-pedido') {
        document.getElementById('page-heading').innerText = '🔧 Conserto de Pedido — Itens em Falta';
        document.getElementById('page-subheading').innerHTML = 'Ajuste seguro de pedido aberto + Remessa de baixa de estoque (CFOP 5.927) + Mensagem para atendente.';
        if (typeof inicializarAbaConsertoPedido === 'function') {
            inicializarAbaConsertoPedido();
        }
    } else if (tabId.startsWith('tab-correios-')) {
        const CORREIOS_HEADERS = {
            'tab-correios-dashboard': ['📊 Início / Dashboard Operacional', 'Visão geral de expedições faturadas, pré-postagens Correios CWS, status SRO e indicadores.'],
            'tab-correios-financeiro': ['Financeiro de Fretes', 'Cobrança do cliente, custo registrado e subsídio por departamento — separado do acompanhamento de entregas.'],
            'tab-correios-faturados': ['📋 1. Omie Pedidos & Remessas Faturadas', 'Fonte Principal: <strong>Turso DB (Camada Prata)</strong> | Sincronização incremental do Omie ERP e geração de etiquetas em lote.'],
            'tab-correios-aguardando': ['🖨️ 2. Etiquetas para Impressão', 'Pré-postagens emitidas aguardando impressão de Rótulo Padrão + DANFE Simplificada / Declaração de Conteúdo.'],
            'tab-correios-arquivo': ['📁 3. Etiquetas Reimpressão (Arquivo)', 'Histórico de etiquetas já impressas e arquivadas para consulta rápida ou segunda via.'],
            'tab-correios-rastreamento': ['🔍 4. Histórico de Pré-Postagens & Rastreamento', 'Consulta integrada de objetos postados via Portal Postal e Correios SRO Rastro em tempo real.'],
            'tab-correios-lista-plp': ['📜 5. Lista de Postagem (PLP / Pré-Lista)', 'Fechamento de lotes de expedição e emissão do documento oficial de entrega física aos Correios.'],
            'tab-correios-gerar-manual': ['✍️ 6. Gerar Etiqueta Manual / Avulsa', 'Emissão rápida de pré-postagem Correios (PAC, SEDEX, Mini Envios ou Impresso Módico) com busca automática de CEP.'],
            'tab-correios-importar-xml': ['📂 7. Importar XML NF-e em Lote', 'Extração automática de destinatários, notas fiscais e chaves de acesso a partir de arquivos XML para pré-postagem.'],
            'tab-correios-modico-ranges': ['🔢 8. Ranges Impresso Módico', 'Gerenciamento de faixas de códigos de rastreamento (SRO) dedicadas à modalidade Impresso Módico.'],
            'tab-correios-configuracoes': ['⚙️ 9. Turso DB & Credenciais Correios', 'Status das variáveis de ambiente seguras no servidor (.env / Vercel) e sincronização na nuvem.'],
            'tab-motorista-souza': ['📱 Modo Motorista — Roberto Souza', 'Gestão de Entregas Locais, Rota no Maps e Baixas com Assinatura.']
        };
        const hdr = CORREIOS_HEADERS[tabId] || ['📮 Módulo 5 — Correios & Logística', 'Gestão Operacional de Postagens, Rastreio SRO e Integração Omie ERP.'];
        document.getElementById('page-heading').innerText = hdr[0];
        document.getElementById('page-subheading').innerHTML = hdr[1];

        if (tabId === 'tab-motorista-souza' && typeof carregarEntregasAba10Motorista === 'function') {
            carregarEntregasAba10Motorista();
        } else if (tabId === 'tab-correios-dashboard' && typeof carregarDashboardStats === 'function') {
            carregarDashboardStats();
        } else if (tabId === 'tab-correios-faturados' && typeof carregarExpedicoesPrata === 'function') {
            carregarExpedicoesPrata(1);
        } else if (tabId === 'tab-correios-aguardando' && typeof carregarEtiquetasDoTurso === 'function') {
            carregarEtiquetasDoTurso();
        } else if (tabId === 'tab-correios-arquivo' && typeof carregarArquivoTurso === 'function') {
            carregarArquivoTurso();
        } else if (tabId === 'tab-correios-lista-plp') {
            if (typeof carregarObjetosElegiveisPlp === 'function') carregarObjetosElegiveisPlp();
            if (typeof carregarListasPlpFechadas === 'function') carregarListasPlpFechadas();
        } else if (tabId === 'tab-correios-modico-ranges' && typeof carregarRangesModico === 'function') {
            carregarRangesModico();
        }
    }
};

// Configurar Listeners de Eventos
function setupEventListeners() {
    // Tabs
    document.querySelectorAll('.nav-tab').forEach(tab => {
        tab.addEventListener('click', (e) => {
            const tabId = tab.dataset.tab;
            if (tabId) window.navegarParaAba(tabId);
        });
    });

    // Helper seguro para adicionar listener
    const addListener = (id, event, handler) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener(event, handler);
    };

    // Filtros
    addListener('select-periodo', 'change', (e) => {
        state.periodoDias = parseInt(e.target.value);
        render();
    });

    addListener('range-abastecimento', 'input', (e) => {
        state.abastecimentoDias = parseInt(e.target.value);
        const valEl = document.getElementById('val-abastecimento');
        if (valEl) valEl.innerText = state.abastecimentoDias;
        render();
    });

    addListener('search-input', 'input', (e) => {
        state.termoBusca = e.target.value.toLowerCase().trim();
        render();
    });

    addListener('select-limit-cd', 'change', (e) => {
        state.limiteCD = parseInt(e.target.value);
        renderTabCD();
    });

    addListener('select-limit-matriz', 'change', (e) => {
        state.limiteMatriz = parseInt(e.target.value);
        renderTabMatriz();
    });

    // Aba 4 Listeners
    addListener('select-bcg-window', 'change', () => renderizarAbaAnaliseMatriz());
    addListener('search-analise-matriz', 'input', () => renderizarAbaAnaliseMatriz());
    addListener('filter-categoria-bcg', 'change', () => renderizarAbaAnaliseMatriz());

    // Click nos Cards BCG para filtrar a tabela diretamente
    document.querySelectorAll('.clickable-card[data-bcg-filter]').forEach(card => {
        card.addEventListener('click', () => {
            const cat = card.dataset.bcgFilter;
            const selectEl = document.getElementById('filter-categoria-bcg');
            if (selectEl) {
                if (selectEl.value === cat) {
                    selectEl.value = 'TODOS';
                } else {
                    selectEl.value = cat;
                }
                renderizarAbaAnaliseMatriz();
            }
        });
    });

    // Aba 5 Listeners
    addListener('search-depositos-matriz', 'input', () => renderizarAbaDepositosMatriz());
    addListener('filter-status-deposito', 'change', () => renderizarAbaDepositosMatriz());
    addListener('btn-recarregar-depositos', 'click', () => carregarEDesenharDepositosMatriz());
    addListener('btn-abrir-historico-transferencias', 'click', () => abrirHistoricoTransferencias());
    addListener('btn-close-historico-transferencias', 'click', () => fecharHistoricoTransferencias());
    addListener('btn-fechar-historico-transferencias', 'click', () => fecharHistoricoTransferencias());
    addListener('btn-close-transferencia', 'click', () => fecharModalTransferencia());
    addListener('btn-cancel-transferencia', 'click', () => fecharModalTransferencia());
    addListener('btn-confirm-transferencia', 'click', (e) => {
        e.preventDefault();
        confirmarTransferencia();
    });

    // Click nos Cards de Métricas (Filtro por Status)
    document.querySelectorAll('.clickable-card[data-status-filter]').forEach(card => {
        card.addEventListener('click', () => {
            const status = card.dataset.statusFilter;
            state.filtroStatusCD = state.filtroStatusCD === status ? null : status;
            render();
        });
    });

    document.querySelectorAll('.clickable-card[data-status-filter-matriz]').forEach(card => {
        card.addEventListener('click', () => {
            const status = card.dataset.statusFilterMatriz;
            state.filtroStatusMatriz = state.filtroStatusMatriz === status ? null : status;
            render();
        });
    });

    addListener('btn-clear-status-filter', 'click', () => {
        state.filtroStatusCD = null;
        render();
    });

    addListener('btn-clear-status-filter-matriz', 'click', () => {
        state.filtroStatusMatriz = null;
        render();
    });

    // Listeners de Filtros por Coluna (CD_SP)
    addListener('col-filter-prod-cd', 'input', (e) => {
        state.colFilterProdCD = e.target.value.toLowerCase().trim();
        renderTabCD();
    });
    addListener('col-filter-marca-cd', 'change', (e) => {
        state.colFilterMarcaCD = e.target.value;
        renderTabCD();
    });
    addListener('col-filter-fam-cd', 'change', (e) => {
        state.colFilterFamCD = e.target.value;
        renderTabCD();
    });
    addListener('col-filter-status-cd', 'change', (e) => {
        state.colFilterStatusCD = e.target.value || null;
        render();
    });

    // Listeners de Filtros por Coluna (Matriz)
    addListener('col-filter-prod-matriz', 'input', (e) => {
        state.colFilterProdMatriz = e.target.value.toLowerCase().trim();
        renderTabMatriz();
    });
    addListener('col-filter-marca-matriz', 'change', (e) => {
        state.colFilterMarcaMatriz = e.target.value;
        renderTabMatriz();
    });
    addListener('col-filter-fam-matriz', 'change', (e) => {
        state.colFilterFamMatriz = e.target.value;
        renderTabMatriz();
    });
    addListener('col-filter-status-matriz', 'change', (e) => {
        state.colFilterStatusMatriz = e.target.value || null;
        render();
    });

    // Checkbox selecionar todos CD_SP
    addListener('chk-select-all-cd', 'change', (e) => {
        const checked = e.target.checked;
        const produtosFiltrados = getProdutosFiltrados('cd');
        produtosFiltrados.slice(0, state.limiteCD).forEach(p => {
            const nec = calcularNecessidade(p, state.periodoDias, state.abastecimentoDias, 'cd');
            const qtdSug = (p.matriz >= nec && nec > 0) ? nec : (p.matriz > 0 ? p.matriz : 0);
            if (checked) {
                state.skusChecadosCD.add(p.sku);
                const qtdAtual = state.itensSelecionadosRemessa[p.sku] || qtdSug;
                if (qtdAtual > 0) {
                    state.itensSelecionadosRemessa[p.sku] = qtdAtual;
                }
            } else {
                state.skusChecadosCD.delete(p.sku);
                delete state.itensSelecionadosRemessa[p.sku];
            }
        });
        renderTabCD();
        atualizarPainelFrete();
    });

    // Checkbox selecionar todos Matriz
    addListener('chk-select-all-matriz', 'change', (e) => {
        const checked = e.target.checked;
        const produtosFiltrados = getProdutosFiltrados('matriz');
        produtosFiltrados.slice(0, state.limiteMatriz).forEach(p => {
            if (checked) state.skusChecadosMatriz.add(p.sku);
            else state.skusChecadosMatriz.delete(p.sku);
        });
        renderTabMatriz();
    });

    // Botões para mover para a Blacklist os itens selecionados
    addListener('btn-add-blacklist-selected', 'click', moverSelecionadosParaBlacklistCD);
    addListener('btn-add-blacklist-checked-cd', 'click', moverSelecionadosParaBlacklistCD);
    addListener('btn-add-blacklist-selected-matriz', 'click', moverSelecionadosParaBlacklistMatriz);
    addListener('btn-add-blacklist-checked-matriz', 'click', moverSelecionadosParaBlacklistMatriz);
    addListener('btn-enviar-coordenacao-matriz', 'click', enviarSelecionadosParaCoordenacao);
    addListener('btn-requisicao-compra-matriz-footer', 'click', () => abrirModalRequisicaoCompra());

    // Modais
    addListener('btn-leadtime-modal', 'click', abrirModalLeadTime);
    addListener('btn-close-leadtime', 'click', fecharModalLeadTime);
    addListener('btn-save-leadtime', 'click', salvarLeadTimes);

    addListener('btn-blacklist-modal', 'click', abrirModalBlacklist);
    addListener('btn-close-blacklist', 'click', fecharModalBlacklist);
    addListener('btn-cancel-blacklist', 'click', fecharModalBlacklist);
    addListener('btn-export-blacklist-txt', 'click', exportarBlacklistTXT);

    addListener('btn-destaques-modal', 'click', abrirModalDestaques);
    addListener('btn-close-destaques', 'click', fecharModalDestaques);
    addListener('btn-cancel-destaques', 'click', fecharModalDestaques);
    addListener('btn-add-destaque', 'click', adicionarItemDestaque);
    addListener('destaques-search', 'input', renderModalDestaques);
    const inputAddDest = document.getElementById('destaques-new-sku');
    if (inputAddDest) {
        inputAddDest.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') adicionarItemDestaque();
        });
    }

    addListener('btn-velas-ferias-modal', 'click', abrirModalVelasFerias);
    addListener('btn-close-velas-ferias', 'click', fecharModalVelasFerias);
    addListener('btn-close-velas-ferias-footer', 'click', fecharModalVelasFerias);
    addListener('btn-gerar-requisicao-velas', 'click', gerarRequisicaoVelasFerias);
    addListener('btn-pdf-velas-ferias', 'click', gerarPDFVelasFerias);

    addListener('btn-processar-texto-velas', 'click', processarTextoVelasDiscipulado);
    addListener('btn-limpar-texto-velas', 'click', limparTextoVelasDiscipulado);

    addListener('btn-requisicao-compra-matriz', 'click', abrirModalRequisicaoCompra);
    addListener('btn-close-requisicao-compra', 'click', fecharModalRequisicaoCompra);
    addListener('btn-copy-json-compra', 'click', copiarJsonCompra);
    addListener('btn-pdf-requisicao-compra', 'click', gerarPDFRequisicaoCompra);
    addListener('btn-confirm-compra-omie', 'click', enviarCompraOmie);

    addListener('btn-email-alert-modal', 'click', abrirModalEmailAlert);
    addListener('btn-close-email', 'click', fecharModalEmailAlert);
    addListener('btn-send-email-alert-now', 'click', dispararAlertaEmailAgora);

    addListener('btn-close-grade-camisas', 'click', fecharModalGradeCamisas);
    addListener('btn-save-grade-camisas', 'click', fecharModalGradeCamisas);
    addListener('btn-gerar-requisicao-grade-camisas', 'click', gerarRequisicaoGradeCamisas);

    addListener('btn-close-modal-pedido', 'click', fecharModalPedido);
    addListener('btn-close-pedido-footer', 'click', fecharModalPedido);

    addListener('btn-preview-fiscal', 'click', abrirModalFiscal);
    addListener('btn-generate-transfer', 'click', abrirModalOpcoesRemessa);

    // Modal de Opções de Remessa (Nova ou Existente)
    addListener('btn-close-gerar-remessa', 'click', fecharModalOpcoesRemessa);
    addListener('btn-cancel-gerar-remessa', 'click', fecharModalOpcoesRemessa);
    addListener('btn-confirm-gerar-remessa', 'click', processarOpcaoRemessa);

    const radiosTipoRemessa = document.querySelectorAll('input[name="tipo_remessa"]');
    radiosTipoRemessa.forEach(r => r.addEventListener('change', (e) => {
        const groupSelect = document.getElementById('group-select-remessa');
        if (groupSelect) groupSelect.style.display = e.target.value === 'EXISTENTE' ? 'block' : 'none';
    }));

    addListener('btn-atualizar-remessas-list', 'click', () => carregarRemessasOmie(true));
    addListener('btn-close-fiscal', 'click', fecharModalFiscal);
    addListener('btn-modal-close-fiscal', 'click', fecharModalFiscal);
    addListener('btn-copy-fiscal', 'click', copiarTextoFiscal);
    addListener('btn-generate-pdf', 'click', gerarPDFRemessa);
    
    addListener('btn-sync-db', 'click', abrirModalSyncSeletivo);
    addListener('btn-sync-sidebar', 'click', abrirModalSyncSeletivo);

    addListener('btn-close-sync-seletivo', 'click', fecharModalSyncSeletivo);
    addListener('btn-cancel-sync-seletivo', 'click', fecharModalSyncSeletivo);
    addListener('btn-execute-sync-seletivo', 'click', executarSyncSeletivo);
}

// Obter Lead Time de uma família
function getLeadTimeFamilia(familia, tipo = 'cd') {
    const fam = (familia || 'GERAL').toUpperCase();
    const config = state.leadtimes[fam] || state.leadtimes['GERAL'] || { cd: 7, matriz: 15 };
    return config[tipo] || (tipo === 'cd' ? 7 : 15);
}

// Carregar Dados da API / data/produtos_turso.json
async function carregarProdutos() {
    try {
        // 1. Carregar Blacklist salva no localStorage do Navegador
        const localBlacklist = safeGetStorage('drp_blacklist', []);
        if (Array.isArray(localBlacklist)) {
            localBlacklist.forEach(sku => state.blacklist.add(sku));
        }

        // 2. Tentar carregar blacklist persistida no banco de dados e JSON
        try {
            const respBlack = await fetch('/api/blacklist');
            if (respBlack.ok) {
                const dataBlack = await respBlack.json();
                if (dataBlack.blacklist && Array.isArray(dataBlack.blacklist)) {
                    dataBlack.blacklist.forEach(sku => state.blacklist.add(sku));
                }
            } else {
                const respBlackJson = await fetch('data/blacklist.json');
                if (respBlackJson.ok) {
                    const listBlack = await respBlackJson.json();
                    listBlack.forEach(sku => state.blacklist.add(sku));
                }
            }
        } catch (e) {
            console.warn('Blacklist persistida não encontrada:', e);
        }

        // 3. Sincronizar o estado completo da Blacklist de volta ao servidor para persistir em data/blacklist.json e DB
        if (state.blacklist.size > 0) {
            salvarBlacklistServidor();
        }

        // 3.5. Carregar lista de produtos de destaque / lançamentos forçados para exibição no DRP
        try {
            const respDestaque = await fetch('/api/destaques?_t=' + Date.now());
            if (respDestaque.ok) {
                const dataDestaque = await respDestaque.json();
                state.destaquesLista = dataDestaque.destaques || [];
            } else {
                const respFallback = await fetch('data/produtos_destaque_drp.json?_t=' + Date.now());
                if (respFallback.ok) {
                    const rawList = await respFallback.json();
                    state.destaquesLista = rawList.map(item => typeof item === 'string' ? { sku: item, cd: true, matriz: false } : item);
                }
            }
        } catch (eDest) {
            console.warn('Erro ao carregar destaques:', eDest);
            state.destaquesLista = [];
        }
        atualizarSetsDestaques();

        let resp = await fetch('/api/produtos?_t=' + Date.now());
        if (!resp.ok) {
            resp = await fetch('data/produtos_turso.json?_t=' + Date.now());
        }
        state.produtos = await resp.json();

        // 4. Aplicar regras de Vínculo DE-PARA / Equivalência de SKUs (ex: 009539 <-> 009622)
        try {
            const respDepara = await fetch('data/depara.json?_t=' + Date.now());
            if (respDepara.ok) {
                const deparaData = await respDepara.json();
                const grupos = deparaData.grupos || [];

                grupos.forEach(g => {
                    const skusGrupo = [g.sku_principal, ...(g.skus_relacionados || [])].map(s => String(s).padStart(6, '0'));
                    const prodsGrupo = state.produtos.filter(p => skusGrupo.includes(String(p.sku).padStart(6, '0')));

                    if (prodsGrupo.length > 0) {
                        const somaCD = prodsGrupo.reduce((acc, item) => acc + (item.cd_sp || 0), 0);
                        const somaMatriz = prodsGrupo.reduce((acc, item) => acc + (item.matriz || 0), 0);
                        const somaVendasCD = prodsGrupo.reduce((acc, item) => acc + (item.vendas_sul_sudeste_30d || 0), 0);
                        const somaVendasGeral = prodsGrupo.reduce((acc, item) => acc + (item.vendas_geral_30d || 0), 0);

                        prodsGrupo.forEach(item => {
                            item.cd_sp = somaCD;
                            item.matriz = somaMatriz;
                            item.vendas_sul_sudeste_30d = somaVendasCD;
                            item.vendas_geral_30d = somaVendasGeral;
                            item.depara_ativo = true;
                            item.depara_nome = g.nome_grupo || 'Estoque Unificado DE-PARA';
                        });
                    }
                });
            }
        } catch (eDepara) {
            console.warn('Erro ao carregar depara.json:', eDepara);
        }


        // Carregar status de produçao salvo do servidor (Turso DB)
        try {
            const respProd = await fetch('/api/producao?_t=' + Date.now());
            if (respProd.ok) {
                const dataProd = await respProd.json();
                const detalhes = dataProd.detalhes || {};

                if (Array.isArray(dataProd.producao)) {
                    state.producao = new Set(dataProd.producao);
                }

                // Atualiza detalhes nos produtos locais vindo do Turso DB
                if (state.produtos && state.produtos.length > 0) {
                    state.produtos.forEach(p => {
                        const sStr = String(p.sku).trim();
                        if (sStr in detalhes) {
                            const det = detalhes[sStr];
                            p.em_producao = Boolean(det.em_producao);
                            if (det.data_previsao) p.data_previsao = det.data_previsao;
                            if (det.numero_pedido) p.numero_pedido = det.numero_pedido;
                            if (det.fornecedor) p.fornecedor = det.fornecedor;
                            if (det.quantidade_producao !== undefined && det.quantidade_producao !== null) {
                                p.quantidade_producao = Number(det.quantidade_producao) || 0;
                            }
                            if (p.em_producao) state.producao.add(p.sku);
                            else state.producao.delete(p.sku);
                        }
                    });
                }
            }
        } catch (eProd) {
            console.warn('Erro ao carregar producao status do servidor:', eProd);
        }

        // Carregar estoque anterior para detectar entradas e remover da produção automaticamente
        let estoquesAnteriores = {};
        try {
            estoquesAnteriores = JSON.parse(localStorage.getItem('drp_estoques_anteriores') || '{}');
        } catch (e) {
            estoquesAnteriores = {};
        }

        const novosEstoques = {};
        let alterouProducaoAuto = false;

        state.produtos.forEach(p => {
            p.em_producao = state.producao.has(p.sku);

            const estAtual = p.matriz || 0;
            const estAntigo = estoquesAnteriores[p.sku];

            // Se o item estava em produção/compra e o estoque da Matriz aumentou ou foi reposto
            if (state.producao.has(p.sku) && estAntigo !== undefined && estAtual > estAntigo) {
                console.log(`[DRP] Entrou estoque para ${p.sku} (${p.nome}): ${estAntigo} -> ${estAtual} un. Removendo de Produção/Compra!`);
                state.producao.delete(p.sku);
                p.em_producao = false;
                p.data_previsao = '';
                alterouProducaoAuto = true;
            }

            novosEstoques[p.sku] = estAtual;
        });

        const listaProdFinal = Array.from(state.producao);
        localStorage.setItem('drp_producao', JSON.stringify(listaProdFinal));
        localStorage.setItem('drp_estoques_anteriores', JSON.stringify(novosEstoques));

        if (alterouProducaoAuto) {
            try {
                fetch('/api/producao/salvar', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ producao: listaProdFinal })
                });
            } catch (eAuto) {
                console.warn('Erro ao auto-salvar alteracao producao:', eAuto);
            }
        }

        renderFamilias();
        render();
        carregarRemessasOmie();
        if (typeof carregarModuloEtiquetas === 'function') {
            carregarModuloEtiquetas();
        }
    } catch (err) {
        console.warn('Fallback para produtos simulados:', err);
        state.produtos = [
            { id_produto: 1, sku: '009861', nome: 'CHAVE DE FENDA PROFISSIONAL 1/4X6', marca: 'FORTG', familia: 'FERRAMENTAS', cd_sp: 15, matriz: 280, peso_kg: 0.35, vendas_sul_sudeste_30d: 45, vendas_geral_30d: 120 },
            { id_produto: 2, sku: '002766', nome: 'PARAFUSO SEXTAVADO M10 X 50MM', marca: 'CISER', familia: 'FIXACAO', cd_sp: 1500, matriz: 8000, peso_kg: 0.08, vendas_sul_sudeste_30d: 300, vendas_geral_30d: 800 }
        ];
        renderFamilias();
        render();
    }
}

// Renderizar Checkboxes de Famílias e Dropdowns dos Cabeçalhos de Coluna
function renderFamilias() {
    const familias = Array.from(new Set(state.produtos.map(p => (p.familia || 'GERAL').toUpperCase()))).sort();
    const marcas = Array.from(new Set(state.produtos.map(p => p.marca || 'OUTROS'))).filter(Boolean).sort();

    // Checkboxes na Sidebar
    const container = document.getElementById('family-checkboxes');
    container.innerHTML = '';

    familias.forEach(fam => {
        const isChecked = !state.familiasExcluidas.has(fam);
        const item = document.createElement('label');
        item.className = 'checkbox-item';
        item.innerHTML = `
            <input type="checkbox" value="${fam}" ${isChecked ? 'checked' : ''}>
            <span>${fam}</span>
        `;
        item.querySelector('input').addEventListener('change', (e) => {
            if (e.target.checked) {
                state.familiasExcluidas.delete(fam);
            } else {
                state.familiasExcluidas.add(fam);
            }
            render();
        });
        container.appendChild(item);
    });

    // Populate Marca Header Selects
    ['col-filter-marca-cd', 'col-filter-marca-matriz'].forEach(id => {
        const select = document.getElementById(id);
        if (select) {
            const currentVal = select.value;
            select.innerHTML = '<option value="">Todas Marcas</option>';
            marcas.forEach(m => {
                const opt = document.createElement('option');
                opt.value = m;
                opt.textContent = m;
                select.appendChild(opt);
            });
            select.value = currentVal;
        }
    });

    // Populate Familia Header Selects
    ['col-filter-fam-cd', 'col-filter-fam-matriz'].forEach(id => {
        const select = document.getElementById(id);
        if (select) {
            const currentVal = select.value;
            select.innerHTML = '<option value="">Todas Famílias</option>';
            familias.forEach(f => {
                const opt = document.createElement('option');
                opt.value = f;
                opt.textContent = f;
                select.appendChild(opt);
            });
            select.value = currentVal;
        }
    });
}

function matchStatusLabel(statusLabel, filtroDesejado) {
    if (!statusLabel || !filtroDesejado) return true;
    if (statusLabel === filtroDesejado) return true;
    const normStatus = String(statusLabel).toLowerCase().trim();
    const normFiltro = String(filtroDesejado).toLowerCase().trim();
    if (normStatus === normFiltro) return true;
    if (normFiltro.startsWith('em produç') || normFiltro.startsWith('em produc')) {
        return normStatus.startsWith('em produç') || normStatus.startsWith('em produc');
    }
    return normStatus.startsWith(normFiltro);
}

// Obter Produtos Filtrados
function getProdutosFiltrados(modo = 'cd') {
    return state.produtos.filter(p => {
        if (p.ativo === false) return false;
        if (state.blacklist.has(p.sku)) return false;
        
        const fam = (p.familia || 'GERAL').toUpperCase();
        const _isForc = (state.destaques && state.destaques.has(p.sku)) || (state.destaquesMatriz && state.destaquesMatriz.has(p.sku));
        if (!_isForc && state.familiasExcluidas.has(fam)) return false;
        
        if (state.termoBusca) {
            const busca = state.termoBusca;
            const sku = (p.sku || '').toLowerCase();
            const nome = (p.nome || '').toLowerCase();
            if (!sku.includes(busca) && !nome.includes(busca)) return false;
        }

        // Filtros específicos por Coluna da Tabela CD_SP
        if (modo === 'cd') {
            if (state.colFilterProdCD) {
                const buscaCol = state.colFilterProdCD;
                const sku = (p.sku || '').toLowerCase();
                const nome = (p.nome || '').toLowerCase();
                if (!sku.includes(buscaCol) && !nome.includes(buscaCol)) return false;
            }
            if (state.colFilterMarcaCD && (p.marca || 'OUTROS') !== state.colFilterMarcaCD) {
                return false;
            }
            if (state.colFilterFamCD && fam !== state.colFilterFamCD.toUpperCase()) {
                return false;
            }
        }

        // Filtros específicos por Coluna da Tabela Matriz
        if (modo === 'matriz') {
            if (state.colFilterProdMatriz) {
                const buscaCol = state.colFilterProdMatriz;
                const sku = (p.sku || '').toLowerCase();
                const nome = (p.nome || '').toLowerCase();
                if (!sku.includes(buscaCol) && !nome.includes(buscaCol)) return false;
            }
            if (state.colFilterMarcaMatriz && (p.marca || 'OUTROS') !== state.colFilterMarcaMatriz) {
                return false;
            }
            if (state.colFilterFamMatriz && fam !== state.colFilterFamMatriz.toUpperCase()) {
                return false;
            }
        }

        // Vendas no período
        const keyVendas = modo === 'cd' ? `vendas_sul_sudeste_${state.periodoDias}d` : `vendas_geral_${state.periodoDias}d`;
        const vendas = p[keyVendas] || 0;
        const estEfetivoCD = (p.cd_sp || 0) + (p.em_transito || 0);

        const skuNorm = String(p.sku || '').trim();
        const skuPad = skuNorm.padStart(6, '0');
        const isDestaqueCD = state.destaquesCD && (state.destaquesCD.has(skuNorm) || state.destaquesCD.has(skuPad));
        const isDestaqueMatriz = state.destaquesMatriz && (state.destaquesMatriz.has(skuNorm) || state.destaquesMatriz.has(skuPad));
        const isDestaque = modo === 'cd' ? isDestaqueCD : isDestaqueMatriz;

        // Regra 1: Produtos SEM movimentação no período NÃO entram na reposição (somente entram se tiverem estoque > 0 ou forem forçados/destaque pelo usuário)
        if (vendas <= 0 && estEfetivoCD <= 0 && modo === 'cd' && !isDestaqueCD) return false;
        if (vendas <= 0 && p.matriz <= 0 && modo === 'matriz' && !isDestaqueMatriz) return false;

        // Regra 2: Descarte de ruído para Camisas e Ícones com vendas inexpressivas (<= 2 un em 60/90d)
        if ((fam.includes('CAMISA') || fam.includes('ICONE')) && vendas <= 2 && state.periodoDias >= 60 && !isDestaque) {
            return false;
        }

        // Filtro por Status Clicado no Card ou no Dropdown da Coluna
        const statusDesejadoCD = state.filtroStatusCD || (state.colFilterStatusCD && !state.colFilterStatusCD.startsWith('SORT_SEVERITY') ? state.colFilterStatusCD : null);
        if (modo === 'cd' && statusDesejadoCD) {
            const lt = getLeadTimeFamilia(p.familia, 'cd');
            const alvo = calcularEstoqueAlvo(vendas, state.periodoDias, state.abastecimentoDias, lt);
            const st = definirStatus(estEfetivoCD, alvo, state.producao.has(p.sku), vendas, p.status_especial);
            if (!matchStatusLabel(st.label, statusDesejadoCD)) return false;
        }

        const statusDesejadoMatriz = state.filtroStatusMatriz || (state.colFilterStatusMatriz && !state.colFilterStatusMatriz.startsWith('SORT_SEVERITY') ? state.colFilterStatusMatriz : null);
        if (modo === 'matriz' && statusDesejadoMatriz) {
            const lt = getLeadTimeFamilia(p.familia, 'matriz');
            const alvo = calcularEstoqueAlvo(vendas, state.periodoDias, state.abastecimentoDias, lt);
            const st = definirStatus(p.matriz, alvo, state.producao.has(p.sku), vendas, p.status_especial);
            if (!matchStatusLabel(st.label, statusDesejadoMatriz)) return false;
        }

        return true;
    }).sort((a, b) => {
        const statusFilter = modo === 'cd' ? state.colFilterStatusCD : state.colFilterStatusMatriz;
        if (statusFilter === 'SORT_SEVERITY_ASC' || statusFilter === 'SORT_SEVERITY_DESC') {
            const getRank = (p) => {
                const keyVendas = modo === 'cd' ? `vendas_sul_sudeste_${state.periodoDias}d` : `vendas_geral_${state.periodoDias}d`;
                const vendas = p[keyVendas] || 0;
                const estEfetivo = modo === 'cd' ? ((p.cd_sp || 0) + (p.em_transito || 0)) : p.matriz;
                const lt = getLeadTimeFamilia(p.familia, modo);
                const alvo = calcularEstoqueAlvo(vendas, state.periodoDias, state.abastecimentoDias, lt);
                const status = definirStatus(estEfetivo, alvo, state.producao.has(p.sku), vendas, p.status_especial);

                const mapRank = {
                    'Ruptura': 1,
                    'Alerta': 2,
                    'Em Produção': 3,
                    'Sem Estoque Discipulado 🕯️': 4,
                    'Estável': 5,
                    'Excesso': 6,
                    'Sem Movimentação': 7
                };
                return mapRank[status.label] || 99;
            };

            const rankA = getRank(a);
            const rankB = getRank(b);
            if (rankA !== rankB) {
                return statusFilter === 'SORT_SEVERITY_ASC' ? rankA - rankB : rankB - rankA;
            }
        }
        return 0;
    });
}

// Funções Auxiliares de Estoque Disponível (Estoque Físico - Reservado)
function getMatrizDisponivel(p) {
    if (!p) return 0;
    const fis = p.matriz || 0;
    const res = p.matriz_reservado || 0;
    return Math.max(0, fis - res);
}

function getCDDisponivel(p) {
    if (!p) return 0;
    const fis = p.cd_sp || 0;
    const res = p.cd_sp_reservado || 0;
    return Math.max(0, fis - res);
}

// Cálculo do Estoque Alvo com Lead Time por Família + 20% Estoque de Segurança
function calcularEstoqueAlvo(vendas, periodo, abastecimento, leadTime) {
    if (!vendas || vendas <= 0) return 0;
    const mediaDiaria = vendas / parseFloat(periodo || 30);
    const diasTotais = parseFloat(abastecimento || 30) + parseFloat(leadTime || 7);
    const estoqueBase = mediaDiaria * diasTotais;
    return estoqueBase * 1.20; // + 20% Estoque de Segurança
}

function calcularNecessidade(p, periodo, abastecimento, modo = 'cd') {
    const keyVendas = modo === 'cd' ? `vendas_sul_sudeste_${periodo}d` : `vendas_geral_${periodo}d`;
    const vendas = p[keyVendas] || 0;
    if (vendas <= 0) return 0;

    const lt = getLeadTimeFamilia(p.familia, modo);
    const alvo = calcularEstoqueAlvo(vendas, periodo, abastecimento, lt);
    const estoqueAtual = modo === 'cd' ? (getCDDisponivel(p) + (p.em_transito || 0)) : getMatrizDisponivel(p);

    // Para itens de baixa rotatividade (<= 5 un/mês), se já cobrir 14+ dias de vendas, não força necessidade
    const mediaDiaria = vendas / 30.0;
    const diasCob = mediaDiaria > 0 ? (estoqueAtual / mediaDiaria) : 999;
    if (vendas <= 5 && diasCob >= 14) {
        return 0;
    }

    return Math.max(0, Math.ceil(alvo - estoqueAtual));
}

function definirStatus(estoque, estoqueAlvo, emProducao, vendas, statusEspecial = null, dataPrevisao = null, numeroPedido = null, fornecedor = null) {
    if (statusEspecial === 'Sem Estoque Discipulado') {
        return { label: 'Sem Estoque Discipulado 🕯️', class: 'badge-discipulado' };
    }
    if (emProducao) {
        let txtPrev = '';
        const tagPed = (numeroPedido && String(numeroPedido).trim() !== '' && numeroPedido !== 'nan' && numeroPedido !== 'None') 
            ? ` <span class="badge-ped-link" onclick="event.stopPropagation(); abrirModalPedido('${numeroPedido}')" style="cursor:pointer; text-decoration:underline; font-weight:bold; color:#fde047;" title="Clique para ver a grade/itens deste Pedido de Compra">[Ped #${numeroPedido}]</span>` 
            : '';
        const tagForn = (fornecedor && String(fornecedor).trim() !== '' && fornecedor !== 'nan' && fornecedor !== 'None') 
            ? `<br><small style="font-weight:600; font-size:0.7rem; color:#93c5fd; opacity:0.95;">🏢 ${fornecedor}</small>` 
            : '';

        if (dataPrevisao && String(dataPrevisao).trim() !== '' && dataPrevisao !== 'nan' && dataPrevisao !== 'None') {
            txtPrev = `<br><small style="font-weight:normal; font-size:0.7rem; opacity:0.95;">📅 Prev: ${dataPrevisao}${tagPed}</small>${tagForn}`;
        } else if (tagPed) {
            txtPrev = `<br><small style="font-weight:normal; font-size:0.7rem; opacity:0.95;">📦 ${tagPed}</small>${tagForn}`;
        } else if (tagForn) {
            txtPrev = `${tagForn}`;
        }
        return { label: `Em Produção / Compra${txtPrev}`, class: 'badge-producao' };
    }
    
    // Se não há vendas e há estoque, está Estável/Excesso
    if (vendas <= 0) {
        if (estoque > 0) return { label: 'Estável', class: 'badge-estavel' };
        return { label: 'Sem Movimentação', class: 'badge-estavel' };
    }

    if (estoque <= 0) return { label: 'Ruptura', class: 'badge-ruptura' };

    const alvo = Math.max(1, estoqueAlvo);
    const razao = estoque / alvo;

    // Regra Inteligente para Baixa Rotatividade (Cauda Longa / Livros com poucas saídas):
    // Se a demanda é baixa (vendas <= 5 no período de 30 dias), calcular cobertura em dias.
    // Se o estoque atual cobre pelo menos 14 dias de vendas (cobertura segura frente ao lead time),
    // o produto está protegido e não deve entrar em Alerta de pânico!
    const mediaDiaria = vendas / 30.0;
    const diasCobertura = mediaDiaria > 0 ? (estoque / mediaDiaria) : 999;
    if (vendas <= 5 && diasCobertura >= 14) {
        return { label: 'Estável', class: 'badge-estavel' };
    }

    if (razao > 1.5) return { label: 'Excesso', class: 'badge-excesso' };
    if (razao >= 0.8) return { label: 'Estável', class: 'badge-estavel' };
    if (razao >= 0.2) return { label: 'Alerta', class: 'badge-alerta' };
    return { label: 'Ruptura', class: 'badge-ruptura' };
}

// Renderização Geral
function render() {
    const elBl = document.getElementById('count-blacklist');
    if (elBl) elBl.innerText = state.blacklist.size;
    const elDest = document.getElementById('count-destaques');
    if (elDest) elDest.innerText = state.destaqueDRP ? state.destaqueDRP.size : 0;
    const elCD = document.getElementById('count-selected-blacklist');
    if (elCD) elCD.innerText = state.skusChecadosCD.size;
    const elMat = document.getElementById('count-selected-blacklist-matriz');
    if (elMat) elMat.innerText = state.skusChecadosMatriz.size;
    const elCoord = document.getElementById('count-selected-coordenacao');
    if (elCoord) elCoord.innerText = state.skusChecadosMatriz.size;
    
    renderTabCD();
    renderTabMatriz();
    atualizarPainelFrete();
}

// Renderizar Aba 1: CD_SP
function renderTabCD() {
    const produtosFiltrados = getProdutosFiltrados('cd');
    const tbody = document.getElementById('tbody-cd-sp');
    tbody.innerHTML = '';

    // Atualizar Banner de Filtro Ativo
    const bannerCD = document.getElementById('status-filter-banner-cd');
    if (state.filtroStatusCD && !state.filtroStatusCD.startsWith('SORT_SEVERITY')) {
        bannerCD.style.display = 'flex';
        document.getElementById('current-status-filter-name').innerText = state.filtroStatusCD;
        document.querySelectorAll('.clickable-card[data-status-filter]').forEach(c => {
            c.classList.toggle('active-filter', c.dataset.statusFilter === state.filtroStatusCD);
        });
    } else {
        bannerCD.style.display = 'none';
        document.querySelectorAll('.clickable-card[data-status-filter]').forEach(c => c.classList.remove('active-filter'));
    }

    let cntRuptura = 0, cntAlerta = 0, cntEstavel = 0, cntExcesso = 0, cntProducao = 0;

    // Contagem de métricas de todos os produtos ativos do CD_SP
    state.produtos.forEach(p => {
        if (p.ativo === false || state.blacklist.has(p.sku)) return;
        const fam = (p.familia || 'GERAL').toUpperCase();
        const _isForc = (state.destaques && state.destaques.has(p.sku)) || (state.destaquesMatriz && state.destaquesMatriz.has(p.sku));
        if (!_isForc && state.familiasExcluidas.has(fam)) return;

        const vendas = p[`vendas_sul_sudeste_${state.periodoDias}d`] || 0;
        const estEfetivo = (p.cd_sp || 0) + (p.em_transito || 0);
        if (vendas <= 0 && estEfetivo <= 0) return; // ignora zerados sem vendas nem trânsito

        const emProd = state.producao.has(p.sku);
        const lt = getLeadTimeFamilia(p.familia, 'cd');
        const alvo = calcularEstoqueAlvo(vendas, state.periodoDias, state.abastecimentoDias, lt);
        const status = definirStatus(estEfetivo, alvo, emProd, vendas);

        if (status.label === 'Ruptura') cntRuptura++;
        else if (status.label === 'Alerta') cntAlerta++;
        else if (status.label === 'Estável') cntEstavel++;
        else if (status.label === 'Excesso') cntExcesso++;
        if (emProd) cntProducao++;
    });

    document.getElementById('metric-cd-ruptura').innerText = cntRuptura;
    document.getElementById('metric-cd-alerta').innerText = cntAlerta;
    document.getElementById('metric-cd-estavel').innerText = cntEstavel;
    document.getElementById('metric-cd-excesso').innerText = cntExcesso;
    document.getElementById('metric-cd-producao').innerText = cntProducao;

    const limite = state.limiteCD;
    produtosFiltrados.slice(0, limite).forEach(p => {
        const emProd = state.producao.has(p.sku);
        const vendas = p[`vendas_sul_sudeste_${state.periodoDias}d`] || 0;
        const lt = getLeadTimeFamilia(p.familia, 'cd');
        const estAlvo = calcularEstoqueAlvo(vendas, state.periodoDias, state.abastecimentoDias, lt);
        const estCDDisp = getCDDisponivel(p);
        const estMatrizDisp = getMatrizDisponivel(p);
        const estEfetivo = estCDDisp + (p.em_transito || 0);
        const necessidade = Math.max(0, Math.ceil(estAlvo - estEfetivo));
        const status = definirStatus(estEfetivo, estAlvo, emProd, vendas, p.status_especial, p.data_previsao, p.numero_pedido, p.fornecedor);
        const matrizInsuficiente = estMatrizDisp < necessidade && necessidade > 0;

        const isChecked = state.skusChecadosCD.has(p.sku);
        let qtdEnviar = state.itensSelecionadosRemessa[p.sku];
        if (qtdEnviar === undefined) {
            qtdEnviar = (estMatrizDisp >= necessidade && necessidade > 0) ? necessidade : (estMatrizDisp > 0 ? estMatrizDisp : 0);
            if (isChecked && qtdEnviar > 0) {
                state.itensSelecionadosRemessa[p.sku] = qtdEnviar;
            }
        }

        const badgeResCD = (p.cd_sp_reservado || 0) > 0 ? `<br><small style="color:var(--text-muted); font-size:0.7rem;" title="Estoque Físico: ${p.cd_sp} un | Reservado p/ Pedidos: ${p.cd_sp_reservado} un">(Fís: ${p.cd_sp})</small>` : '';
        const badgeResMatriz = (p.matriz_reservado || 0) > 0 ? `<br><small style="color:var(--text-muted); font-size:0.7rem;" title="Estoque Físico: ${p.matriz} un | Reservado p/ Pedidos: ${p.matriz_reservado} un">(Fís: ${p.matriz})</small>` : '';

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>
                <input type="checkbox" class="chk-item-cd" data-sku="${p.sku}" ${isChecked ? 'checked' : ''}>
            </td>
            <td>
                <strong>${p.sku}</strong><br>
                <small class="text-muted">${p.nome}</small>
                ${p.modelo_base ? `<br><button class="btn btn-sm btn-secondary btn-grade-camisa" data-modelo="${p.modelo_base}" style="font-size:0.7rem; padding: 2px 6px; margin-top:3px;"><i class="fa-solid fa-shirt"></i> Grade PP..3G</button>` : ''}
            </td>
            <td><span class="tag-marca">${p.marca || 'OUTROS'}</span></td>
            <td><span class="tag-fam">${p.familia || 'GERAL'}</span><br><small class="text-muted">LT: ${lt}d</small></td>
            <td><strong>${estCDDisp}</strong> un ${badgeResCD}</td>
            <td><strong style="color: ${p.em_transito > 0 ? '#60a5fa' : 'var(--text-muted)'}">${p.em_transito > 0 ? '+' + p.em_transito : '0'}</strong> un</td>
            <td><strong>${estMatrizDisp}</strong> un ${badgeResMatriz}</td>
            <td>${estAlvo.toFixed(1)} un</td>
            <td><strong style="color: ${necessidade > 0 ? 'var(--primary)' : 'inherit'}">${necessidade}</strong> un</td>
            <td>
                <span class="badge ${status.class}">${status.label}</span>
                ${matrizInsuficiente ? '<br><small style="color: var(--color-ruptura)">⚠️ Matriz insuficiente</small>' : ''}
                ${(p.familia || '').toUpperCase().includes('VELA') && p.estoque_discipulado === false ? '<br><small style="color: #f59e0b;">🕯️ Indisponível no Fornecedor</small>' : ''}
            </td>
            <td>
                <input type="number" min="0" max="${estMatrizDisp}" value="${qtdEnviar}" class="input-number input-qtd-cd" data-sku="${p.sku}">
            </td>
        `;

        tr.querySelector('.chk-item-cd').addEventListener('change', (e) => {
            const sku = e.target.dataset.sku;
            const inputQtd = tr.querySelector('.input-qtd-cd');
            const qtdVal = parseInt(inputQtd.value) || necessidade || 1;
            if (e.target.checked) {
                state.skusChecadosCD.add(sku);
                state.itensSelecionadosRemessa[sku] = qtdVal;
            } else {
                state.skusChecadosCD.delete(sku);
                delete state.itensSelecionadosRemessa[sku];
            }
            const elCD = document.getElementById('count-selected-blacklist');
            if (elCD) elCD.innerText = state.skusChecadosCD.size;
            atualizarPainelFrete();
        });

        tr.querySelector('.input-qtd-cd').addEventListener('input', (e) => {
            const sku = e.target.dataset.sku;
            const val = parseInt(e.target.value) || 0;
            const chk = tr.querySelector('.chk-item-cd');
            if (val > 0) {
                state.itensSelecionadosRemessa[sku] = val;
                state.skusChecadosCD.add(sku);
                chk.checked = true;
            } else {
                delete state.itensSelecionadosRemessa[sku];
                state.skusChecadosCD.delete(sku);
                chk.checked = false;
            }
            const elCD = document.getElementById('count-selected-blacklist');
            if (elCD) elCD.innerText = state.skusChecadosCD.size;
            atualizarPainelFrete();
        });

        const btnGrade = tr.querySelector('.btn-grade-camisa');
        if (btnGrade) {
            btnGrade.addEventListener('click', () => abrirGradeCamisas(btnGrade.dataset.modelo));
        }

        tbody.appendChild(tr);
    });
}

// Renderizar Aba 2: Matriz
function renderTabMatriz() {
    const produtosFiltrados = getProdutosFiltrados('matriz');
    const tbody = document.getElementById('tbody-matriz');
    tbody.innerHTML = '';

    // Banner Filtro Matriz
    const bannerMatriz = document.getElementById('status-filter-banner-matriz');
    if (state.filtroStatusMatriz && !state.filtroStatusMatriz.startsWith('SORT_SEVERITY')) {
        bannerMatriz.style.display = 'flex';
        document.getElementById('current-status-filter-matriz-name').innerText = state.filtroStatusMatriz;
        document.querySelectorAll('.clickable-card[data-status-filter-matriz]').forEach(c => {
            c.classList.toggle('active-filter', c.dataset.statusFilterMatriz === state.filtroStatusMatriz);
        });
    } else {
        bannerMatriz.style.display = 'none';
        document.querySelectorAll('.clickable-card[data-status-filter-matriz]').forEach(c => c.classList.remove('active-filter'));
    }

    let cntRuptura = 0, cntAlerta = 0, cntEstavel = 0, cntExcesso = 0, cntProducao = 0;

    state.produtos.forEach(p => {
        if (p.ativo === false || state.blacklist.has(p.sku)) return;
        const fam = (p.familia || 'GERAL').toUpperCase();
        const _isForc = (state.destaques && state.destaques.has(p.sku)) || (state.destaquesMatriz && state.destaquesMatriz.has(p.sku));
        if (!_isForc && state.familiasExcluidas.has(fam)) return;

        const vendas = p[`vendas_geral_${state.periodoDias}d`] || 0;
        const estMatrizDisp = getMatrizDisponivel(p);
        if (vendas <= 0 && estMatrizDisp <= 0) return;

        const emProd = state.producao.has(p.sku);
        const lt = getLeadTimeFamilia(p.familia, 'matriz');
        const alvo = calcularEstoqueAlvo(vendas, state.periodoDias, state.abastecimentoDias, lt);
        const status = definirStatus(estMatrizDisp, alvo, emProd, vendas, p.status_especial);

        if (status.label === 'Ruptura') cntRuptura++;
        else if (status.label === 'Alerta') cntAlerta++;
        else if (status.label === 'Estável') cntEstavel++;
        else if (status.label === 'Excesso') cntExcesso++;
        if (emProd) cntProducao++;
    });

    document.getElementById('metric-mat-ruptura').innerText = cntRuptura;
    document.getElementById('metric-mat-alerta').innerText = cntAlerta;
    document.getElementById('metric-mat-estavel').innerText = cntEstavel;
    document.getElementById('metric-mat-excesso').innerText = cntExcesso;
    document.getElementById('metric-mat-producao').innerText = cntProducao;

    const limite = state.limiteMatriz;
    produtosFiltrados.slice(0, limite).forEach(p => {
        const emProd = state.producao.has(p.sku);
        const ehSaz = state.sazonal.has(p.sku);
        const vendas = p[`vendas_geral_${state.periodoDias}d`] || 0;
        const lt = getLeadTimeFamilia(p.familia, 'matriz');
        const estAlvo = calcularEstoqueAlvo(vendas, state.periodoDias, state.abastecimentoDias, lt);
        const estMatrizDisp = getMatrizDisponivel(p);
        const duracao = vendas > 0 ? Math.floor(estMatrizDisp / (vendas / state.periodoDias)) : 999;
        const status = definirStatus(estMatrizDisp, estAlvo, emProd, vendas, p.status_especial, p.data_previsao, p.numero_pedido, p.fornecedor);
        const isChecked = state.skusChecadosMatriz.has(p.sku);

        const badgeResMatriz = (p.matriz_reservado || 0) > 0 ? `<br><small style="color:var(--text-muted); font-size:0.7rem;" title="Estoque Físico: ${p.matriz} un | Reservado p/ Pedidos: ${p.matriz_reservado} un">(Fís: ${p.matriz})</small>` : '';

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>
                <input type="checkbox" class="chk-item-matriz" data-sku="${p.sku}" ${isChecked ? 'checked' : ''}>
            </td>
            <td>
                <strong>${p.sku}</strong><br>
                <small class="text-muted">${p.nome}</small>
                ${p.modelo_base ? `<br><button class="btn btn-sm btn-secondary btn-grade-camisa" data-modelo="${p.modelo_base}" style="font-size:0.7rem; padding: 2px 6px; margin-top:3px;"><i class="fa-solid fa-shirt"></i> Grade PP..3G</button>` : ''}
            </td>
            <td><span class="tag-marca">${p.marca || 'OUTROS'}</span></td>
            <td><span class="tag-fam">${p.familia || 'GERAL'}</span><br><small class="text-muted">LT: ${lt}d</small></td>
            <td><strong>${estMatrizDisp}</strong> un ${badgeResMatriz}</td>
            <td>${estAlvo.toFixed(1)} un</td>
            <td>${duracao === 999 ? '∞' : duracao} dias</td>
            <td>
                <span class="badge ${status.class}">${status.label}</span>
                ${(p.familia || '').toUpperCase().includes('VELA') && p.estoque_discipulado === false ? '<br><small style="color: #f59e0b;">🕯️ Indisponível no Fornecedor</small>' : ''}
            </td>
            <td>
                <input type="checkbox" class="chk-prod" data-sku="${p.sku}" ${emProd ? 'checked' : ''}>
                ${emProd ? `<br><input type="text" class="input-dt-prev" data-sku="${p.sku}" value="${p.data_previsao || ''}" placeholder="DD/MM/AAAA" style="font-size:0.7rem; width:78px; margin-top:2px; padding:1px 3px; border:1px solid #cbd5e1; border-radius:3px;" title="Data Prevista de Entrega (Pedido)">` : ''}
            </td>
            <td>
                <input type="checkbox" class="chk-saz" data-sku="${p.sku}" ${ehSaz ? 'checked' : ''}>
            </td>
        `;

        const btnGrade = tr.querySelector('.btn-grade-camisa');
        if (btnGrade) {
            btnGrade.addEventListener('click', () => abrirGradeCamisas(btnGrade.dataset.modelo));
        }

        tr.querySelector('.chk-item-matriz').addEventListener('change', (e) => {
            const sku = e.target.dataset.sku;
            if (e.target.checked) state.skusChecadosMatriz.add(sku);
            else state.skusChecadosMatriz.delete(sku);
            document.getElementById('count-selected-blacklist-matriz').innerText = state.skusChecadosMatriz.size;
            const elCoord = document.getElementById('count-selected-coordenacao');
            if (elCoord) elCoord.innerText = state.skusChecadosMatriz.size;
        });

        tr.querySelector('.chk-prod').addEventListener('change', async (e) => {
            const sku = e.target.dataset.sku;
            const isChecked = e.target.checked;
            if (isChecked) state.producao.add(sku);
            else state.producao.delete(sku);
            localStorage.setItem('drp_producao', JSON.stringify(Array.from(state.producao)));

            const pObj = state.produtos.find(prod => String(prod.sku).trim() === String(sku).trim());
            if (pObj) pObj.em_producao = isChecked;

            try {
                await fetch('/api/producao/salvar', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ sku, em_producao: isChecked, data_previsao: pObj ? pObj.data_previsao : '', numero_pedido: pObj ? pObj.numero_pedido : '' })
                });
            } catch (errServ) {
                console.warn('Erro ao salvar producao no servidor:', errServ);
            }

            render();
        });

        const inputDt = tr.querySelector('.input-dt-prev');
        if (inputDt) {
            inputDt.addEventListener('change', async (e) => {
                const sku = e.target.dataset.sku;
                const valDt = e.target.value.trim();
                const pObj = state.produtos.find(prod => String(prod.sku).trim() === String(sku).trim());
                const numPed = pObj ? pObj.numero_pedido : '';

                if (pObj) {
                    pObj.data_previsao = valDt;
                    // Atualiza a data em todos os produtos do mesmo pedido de compra
                    if (numPed) {
                        state.produtos.forEach(pOther => {
                            if (pOther.numero_pedido && String(pOther.numero_pedido).trim() === String(numPed).trim()) {
                                pOther.data_previsao = valDt;
                            }
                        });
                    }
                }

                try {
                    await fetch('/api/producao/salvar', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ sku, numero_pedido: numPed, em_producao: true, data_previsao: valDt })
                    });
                } catch (errServ) {
                    console.warn('Erro ao salvar data_previsao no servidor:', errServ);
                }
                render();
            });
        }

        tr.querySelector('.chk-saz').addEventListener('change', (e) => {
            const sku = e.target.dataset.sku;
            if (e.target.checked) state.sazonal.add(sku);
            else state.sazonal.delete(sku);
            localStorage.setItem('drp_sazonal', JSON.stringify(Array.from(state.sazonal)));
            render();
        });

        tbody.appendChild(tr);
    });
}

// Modal Lead Time por Família
function abrirModalLeadTime() {
    const modal = document.getElementById('modal-leadtime');
    if (modal) modal.classList.add('active');
    try { renderModalLeadTime(); } catch (e) { console.error(e); }
}

function fecharModalLeadTime() {
    const modal = document.getElementById('modal-leadtime');
    if (modal) modal.classList.remove('active');
}

function renderModalLeadTime() {
    const container = document.getElementById('leadtime-families-list');
    container.innerHTML = '';

    const familias = Array.from(new Set(state.produtos.map(p => (p.familia || 'GERAL').toUpperCase()))).sort();

    familias.forEach(fam => {
        const lt = state.leadtimes[fam] || state.leadtimes['GERAL'] || { cd: 7, matriz: 15 };
        const row = document.createElement('div');
        row.className = 'leadtime-row';
        row.innerHTML = `
            <span>${fam}</span>
            <div>
                <small class="text-muted">CD_SP (dias)</small>
                <input type="number" min="1" max="120" value="${lt.cd}" class="form-control input-lt-cd" data-fam="${fam}">
            </div>
            <div>
                <small class="text-muted">Matriz CE (dias)</small>
                <input type="number" min="1" max="120" value="${lt.matriz}" class="form-control input-lt-matriz" data-fam="${fam}">
            </div>
        `;
        container.appendChild(row);
    });
}

function salvarLeadTimes() {
    document.querySelectorAll('.input-lt-cd').forEach(inp => {
        const fam = inp.dataset.fam;
        const val = parseInt(inp.value) || 7;
        if (!state.leadtimes[fam]) state.leadtimes[fam] = { cd: 7, matriz: 15 };
        state.leadtimes[fam].cd = val;
    });

    document.querySelectorAll('.input-lt-matriz').forEach(inp => {
        const fam = inp.dataset.fam;
        const val = parseInt(inp.value) || 15;
        if (!state.leadtimes[fam]) state.leadtimes[fam] = { cd: 7, matriz: 15 };
        state.leadtimes[fam].matriz = val;
    });

    localStorage.setItem('drp_leadtimes', JSON.stringify(state.leadtimes));
    fecharModalLeadTime();
    render();
    alert('✅ Lead Times por família atualizados com sucesso!');
}

async function salvarBlacklistServidor() {
    localStorage.setItem('drp_blacklist', JSON.stringify(Array.from(state.blacklist)));
    try {
        await fetch('/api/blacklist/salvar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ skus: Array.from(state.blacklist) })
        });
    } catch (e) {
        console.warn('Erro ao salvar blacklist no servidor:', e);
    }
}

// Mover itens checados na Aba 1 para a Blacklist
async function moverSelecionadosParaBlacklistCD() {
    if (state.skusChecadosCD.size === 0) {
        alert('Nenhum produto selecionado para mover para a Blacklist.');
        return;
    }

    const qtd = state.skusChecadosCD.size;
    if (confirm(`Deseja mover ${qtd} produto(s) selecionado(s) para a Blacklist?`)) {
        state.skusChecadosCD.forEach(sku => {
            state.blacklist.add(sku);
            delete state.itensSelecionadosRemessa[sku];
        });
        state.skusChecadosCD.clear();
        document.getElementById('chk-select-all-cd').checked = false;
        
        await salvarBlacklistServidor();
        render();
        alert(`✅ ${qtd} produto(s) adicionado(s) à Blacklist com sucesso!`);
    }
}

// Mover itens checados na Aba 2 para a Blacklist
async function moverSelecionadosParaBlacklistMatriz() {
    if (state.skusChecadosMatriz.size === 0) {
        alert('Nenhum produto selecionado na Matriz para mover para a Blacklist.');
        return;
    }

    const qtd = state.skusChecadosMatriz.size;
    if (confirm(`Deseja mover ${qtd} produto(s) selecionado(s) para a Blacklist?`)) {
        state.skusChecadosMatriz.forEach(sku => {
            state.blacklist.add(sku);
        });
        state.skusChecadosMatriz.clear();
        await salvarBlacklistServidor();
        render();
        alert(`✅ ${qtd} produto(s) adicionado(s) à Blacklist com sucesso!`);
    }
}

// Modal Blacklist (Visualizar & Remover)
function abrirModalBlacklist() {
    const modal = document.getElementById('modal-blacklist');
    if (modal) modal.classList.add('active');
    try { renderModalBlacklist(); } catch (e) { console.error(e); }
}

function fecharModalBlacklist() {
    const modal = document.getElementById('modal-blacklist');
    if (modal) modal.classList.remove('active');
    render();
}

function renderModalBlacklist() {
    const container = document.getElementById('blacklist-items-list');
    container.innerHTML = '';

    const busca = (document.getElementById('blacklist-search').value || '').toLowerCase();
    const skusBlacklist = Array.from(state.blacklist);

    if (skusBlacklist.length === 0) {
        container.innerHTML = '<p class="text-muted" style="text-align:center; padding: 20px;">Nenhum produto na Blacklist.</p>';
        return;
    }

    skusBlacklist.forEach(sku => {
        const p = state.produtos.find(prod => prod.sku === sku) || { sku, nome: 'Produto Desconhecido' };
        if (busca && !sku.toLowerCase().includes(busca) && !(p.nome || '').toLowerCase().includes(busca)) {
            return;
        }

        const row = document.createElement('div');
        row.className = 'blacklist-row';
        row.innerHTML = `
            <div>
                <strong>${p.sku}</strong> - <span>${p.nome}</span>
            </div>
            <button class="btn btn-sm btn-danger btn-remove-bl" data-sku="${p.sku}">
                <i class="fa-solid fa-trash"></i> Remover
            </button>
        `;

        row.querySelector('.btn-remove-bl').addEventListener('click', async () => {
            state.blacklist.delete(p.sku);
            await salvarBlacklistServidor();
            renderModalBlacklist();
            if (typeof render === 'function') render();
        });

        container.appendChild(row);
    });
}

function exportarBlacklistTXT() {
    const skusBlacklist = Array.from(state.blacklist);
    if (skusBlacklist.length === 0) {
        alert('Nenhum item na Blacklist para exportar.');
        return;
    }

    let conteudo = `LISTA DE ITENS NA BLACKLIST - DRP OMIE ERP\n`;
    conteudo += `Data da Exportação: ${new Date().toLocaleString('pt-BR')}\n`;
    conteudo += `Total de Itens: ${skusBlacklist.length}\n`;
    conteudo += `================================================================================\n\n`;

    skusBlacklist.forEach(sku => {
        const p = state.produtos.find(prod => prod.sku === sku) || { sku, nome: 'Produto Desconhecido' };
        conteudo += `SKU: ${p.sku.padEnd(12)} | Nome: ${p.nome}\n`;
    });

    const blob = new Blob([conteudo], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blacklist_itens_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// ==========================================================================
// PRODUTOS FORÇADOS / NOVOS LANÇAMENTOS (CD_SP & MATRIZ)
// ==========================================================================
function atualizarSetsDestaques() {
    state.destaquesCD = new Set();
    state.destaquesMatriz = new Set();
    if (Array.isArray(state.destaquesLista)) {
        state.destaquesLista.forEach(item => {
            const skuNorm = String(item.sku || '').trim();
            const skuPad = skuNorm.padStart(6, '0');
            if (item.cd !== false) { // por padrão true se não especificado
                state.destaquesCD.add(skuNorm);
                state.destaquesCD.add(skuPad);
            }
            if (item.matriz) {
                state.destaquesMatriz.add(skuNorm);
                state.destaquesMatriz.add(skuPad);
            }
        });
    }
}

function abrirModalDestaques() {
    const modal = document.getElementById('modal-destaques');
    if (modal) modal.classList.add('active');

    // Popular datalist para autocompletar por SKU ou Nome
    const datalist = document.getElementById('destaques-produtos-datalist');
    if (datalist && datalist.children.length === 0 && state.produtos) {
        const frag = document.createDocumentFragment();
        state.produtos.forEach(p => {
            if (p.ativo === false) return;
            const opt = document.createElement('option');
            opt.value = `${p.sku} - ${p.nome || ''}`;
            frag.appendChild(opt);
        });
        datalist.appendChild(frag);
    }

    const searchInput = document.getElementById('destaques-search');
    if (searchInput && !searchInput.dataset.listenerAttached) {
        searchInput.dataset.listenerAttached = 'true';
        searchInput.addEventListener('input', renderModalDestaques);
    }

    try { renderModalDestaques(); } catch (e) { console.error(e); }
}

function fecharModalDestaques() {
    const modal = document.getElementById('modal-destaques');
    if (modal) modal.classList.remove('active');
    render();
}

function renderModalDestaques() {
    const container = document.getElementById('destaques-items-list');
    if (!container) return;
    container.innerHTML = '';

    const busca = (document.getElementById('destaques-search')?.value || '').toLowerCase().trim();
    const itensDestaques = Array.isArray(state.destaquesLista) ? state.destaquesLista : [];

    const elCont = document.getElementById('count-destaques');
    if (elCont) elCont.innerText = itensDestaques.length;

    if (itensDestaques.length === 0) {
        container.innerHTML = '<p class="text-muted" style="text-align:center; padding: 25px;">Nenhum produto forçado no momento.</p>';
        return;
    }

    itensDestaques.forEach((item, index) => {
        const skuNorm = String(item.sku || '').trim();
        const skuPad = skuNorm.padStart(6, '0');
        const p = state.produtos ? state.produtos.find(prod => {
            const pSku = String(prod.sku || '').trim().toUpperCase();
            const pCod = String(prod.codigo || '').trim().toUpperCase();
            return pSku === skuNorm.toUpperCase() || pSku === skuPad.toUpperCase() || pCod === skuNorm.toUpperCase();
        }) : null;
        const nomeExibicao = item.nome || (p ? p.nome : 'Produto Cadastrado');
        const saldoCD = p ? (p.cd_sp || 0) : 0;
        const saldoMatriz = p ? (p.matriz || 0) : 0;

        if (busca && !skuNorm.toLowerCase().includes(busca) && !nomeExibicao.toLowerCase().includes(busca)) {
            return;
        }

        const isAtivoCD = item.cd !== false;
        const isAtivoMatriz = Boolean(item.matriz);

        const btnCD = isAtivoCD
            ? `<button class="btn btn-xs" onclick="toggleDestaqueDestino(${index}, 'cd')" title="Clique para desativar exibição no CD_SP" style="background: rgba(14, 165, 233, 0.25); color: #38bdf8; border: 1px solid #0284c7; font-size: 0.72rem; padding: 3px 8px; border-radius: 4px; cursor: pointer; font-weight: 600;"><i class="fa-solid fa-truck-ramp-box"></i> CD_SP (Ativo)</button>`
            : `<button class="btn btn-xs" onclick="toggleDestaqueDestino(${index}, 'cd')" title="Clique para ativar exibição no CD_SP" style="background: rgba(255, 255, 255, 0.05); color: #64748b; border: 1px dashed rgba(255, 255, 255, 0.2); font-size: 0.72rem; padding: 3px 8px; border-radius: 4px; cursor: pointer;"><i class="fa-solid fa-plus"></i> Ativar CD_SP</button>`;

        const btnMatriz = isAtivoMatriz
            ? `<button class="btn btn-xs" onclick="toggleDestaqueDestino(${index}, 'matriz')" title="Clique para desativar exibição na Matriz" style="background: rgba(16, 185, 129, 0.25); color: #34d399; border: 1px solid #059669; font-size: 0.72rem; padding: 3px 8px; border-radius: 4px; cursor: pointer; font-weight: 600;"><i class="fa-solid fa-industry"></i> Matriz (Ativo)</button>`
            : `<button class="btn btn-xs" onclick="toggleDestaqueDestino(${index}, 'matriz')" title="Clique para ativar exibição na Matriz" style="background: rgba(255, 255, 255, 0.05); color: #64748b; border: 1px dashed rgba(255, 255, 255, 0.2); font-size: 0.72rem; padding: 3px 8px; border-radius: 4px; cursor: pointer;"><i class="fa-solid fa-plus"></i> Ativar Matriz</button>`;

        const row = document.createElement('div');
        row.className = 'blacklist-row';
        row.style.cssText = 'display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; border-bottom: 1px solid rgba(255,255,255,0.06); gap: 12px;';
        row.innerHTML = `
            <div style="flex: 1; min-width: 0;">
                <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 3px; flex-wrap: wrap;">
                    <strong style="color: #60a5fa; font-family: monospace; font-size: 0.95rem;">${skuNorm}</strong>
                    <div style="display: flex; gap: 6px; align-items: center;">
                        ${btnCD}
                        ${btnMatriz}
                    </div>
                </div>
                <div style="font-size: 0.84rem; color: #cbd5e1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 500;">${nomeExibicao}</div>
                <div style="font-size: 0.76rem; color: #94a3b8; margin-top: 4px; display: flex; gap: 14px; align-items: center;">
                    <span>Saldo CD_SP: <strong style="color: ${saldoCD > 0 ? '#38bdf8' : '#cbd5e1'};">${saldoCD.toLocaleString('pt-BR')} un</strong></span>
                    <span style="color: rgba(255,255,255,0.2);">|</span>
                    <span>Saldo Matriz: <strong style="color: ${saldoMatriz > 0 ? '#34d399' : '#cbd5e1'};">${saldoMatriz.toLocaleString('pt-BR')} un</strong></span>
                </div>
            </div>
            <button class="btn btn-xs btn-danger btn-remove-destaque" data-idx="${index}" style="background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.3); color: #f87171; border-radius: 4px; padding: 6px 10px; cursor: pointer; white-space: nowrap;">
                <i class="fa-solid fa-trash-can"></i> Remover
            </button>
        `;

        row.querySelector('.btn-remove-destaque').addEventListener('click', async () => {
            state.destaquesLista.splice(index, 1);
            atualizarSetsDestaques();
            await salvarDestaquesServidor();
            renderModalDestaques();
            render();
        });

        container.appendChild(row);
    });
}

async function toggleDestaqueDestino(index, destino) {
    if (!state.destaquesLista || !state.destaquesLista[index]) return;
    const item = state.destaquesLista[index];
    if (destino === 'cd') {
        item.cd = item.cd === false ? true : false;
    } else if (destino === 'matriz') {
        item.matriz = !item.matriz;
    }
    atualizarSetsDestaques();
    await salvarDestaquesServidor();
    renderModalDestaques();
    render();
}
window.toggleDestaqueDestino = toggleDestaqueDestino;

async function adicionarItemDestaque() {
    const input = document.getElementById('destaques-new-sku');
    if (!input) return;
    let val = input.value.trim();
    if (!val) {
        alert('Por favor, informe o SKU ou Nome do produto.');
        return;
    }

    // Se selecionou do datalist "000223 - Nome", pega apenas o SKU inicial
    if (val.includes(' - ')) {
        val = val.split(' - ')[0].trim();
    }
    const valUpper = val.toUpperCase();
    const valPad = valUpper.padStart(6, '0');

    // Encontrar produto no catálogo do DRP
    const p = state.produtos ? state.produtos.find(prod => {
        const pSku = String(prod.sku || '').trim().toUpperCase();
        const pCod = String(prod.codigo || '').trim().toUpperCase();
        const pNome = String(prod.nome || '').trim().toUpperCase();
        return pSku === valUpper || pSku === valPad || pCod === valUpper || pNome.includes(valUpper);
    }) : null;

    const skuFinal = p ? String(p.sku).trim() : valUpper;
    const nomeFinal = p ? String(p.nome || '').trim() : 'Produto Cadastrado';

    const checkCD = document.getElementById('destaques-dest-cd')?.checked !== false;
    const checkMatriz = document.getElementById('destaques-dest-matriz')?.checked !== false;

    if (!checkCD && !checkMatriz) {
        alert('Por favor, selecione ao menos um destino: CD_SP ou Matriz.');
        return;
    }

    if (!Array.isArray(state.destaquesLista)) state.destaquesLista = [];

    // Se já estiver na lista, atualiza os destinos
    const idx = state.destaquesLista.findIndex(item => String(item.sku).trim().toUpperCase() === skuFinal.toUpperCase());
    if (idx >= 0) {
        state.destaquesLista[idx].cd = checkCD;
        state.destaquesLista[idx].matriz = checkMatriz;
        if (nomeFinal) state.destaquesLista[idx].nome = nomeFinal;
    } else {
        state.destaquesLista.unshift({
            sku: skuFinal,
            nome: nomeFinal,
            cd: checkCD,
            matriz: checkMatriz
        });
    }

    input.value = '';
    atualizarSetsDestaques();
    await salvarDestaquesServidor();
    renderModalDestaques();
    render();

    const destinosTexto = (checkCD && checkMatriz) ? 'CD_SP e Matriz' : (checkCD ? 'CD_SP' : 'Matriz');
    alert(`Produto ${skuFinal} (${nomeFinal})\nForçado com sucesso para exibição em: ${destinosTexto}!`);
}

async function salvarDestaquesServidor() {
    const lista = Array.isArray(state.destaquesLista) ? state.destaquesLista : [];
    try {
        const resp = await fetch('/api/destaques', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ destaques: lista })
        });
        const data = await resp.json();
        if (!resp.ok || !data.success) {
            console.warn('Erro ao salvar destaques no servidor:', data);
        }
    } catch (e) {
        console.warn('Erro de rede ao salvar destaques:', e);
    }
}



// Atualização do Painel de Frete e Volumes
function atualizarPainelFrete() {
    let pesoTotal = 0;
    let totalItens = 0;

    // Unir SKUs de skusChecadosCD e itensSelecionadosRemessa
    const skusUnicos = new Set([...state.skusChecadosCD, ...Object.keys(state.itensSelecionadosRemessa)]);

    skusUnicos.forEach(sku => {
        let qtd = state.itensSelecionadosRemessa[sku];
        if (qtd === undefined || qtd <= 0) {
            const inputQtd = document.querySelector(`.input-qtd-cd[data-sku="${sku}"]`);
            if (inputQtd) {
                qtd = parseInt(inputQtd.value) || 0;
            }
            if (!qtd) {
                const p = state.produtos.find(prod => prod.sku === sku);
                if (p) {
                    const nec = calcularNecessidade(p, state.periodoDias, state.abastecimentoDias, 'cd');
                    qtd = Math.max(0, Math.floor(nec));
                }
            }
        }
        if (qtd > 0 && state.skusChecadosCD.has(sku)) {
            state.itensSelecionadosRemessa[sku] = qtd;
            const p = state.produtos.find(prod => prod.sku === sku);
            const pesoUn = p ? (p.peso_kg || 0.25) : 0.25;
            pesoTotal += (pesoUn * qtd);
            totalItens += qtd;
        } else if (!state.skusChecadosCD.has(sku)) {
            delete state.itensSelecionadosRemessa[sku];
        }
    });

    const caixasCalculadas = Math.ceil(pesoTotal / 16.0);
    const volumes = Math.max(totalItens > 0 ? 1 : 0, caixasCalculadas);

    // Encontrar valor de frete na tabela
    let valorFrete = 0;
    let descFrete = "0 Caixa";

    if (volumes > 0) {
        const faixa = FRETE_TABELA.find(f => pesoTotal >= f.min && pesoTotal <= f.max);
        if (faixa) {
            valorFrete = faixa.valor;
            descFrete = faixa.desc;
        } else if (pesoTotal > 144.000) {
            valorFrete = 120.00;
            descFrete = `${volumes} Cx Grandes`;
        } else {
            valorFrete = 20.00;
            descFrete = `${volumes} Cx Pequena`;
        }
    }

    const elCount = document.getElementById('ship-count');
    if (elCount) elCount.innerText = totalItens;
    const elWeight = document.getElementById('ship-weight');
    if (elWeight) elWeight.innerText = `${pesoTotal.toFixed(2)} kg`;
    const elBoxes = document.getElementById('ship-boxes');
    if (elBoxes) elBoxes.innerText = `${volumes} VOLUME(S) (${descFrete})`;
    const elFreight = document.getElementById('ship-freight');
    if (elFreight) {
        elFreight.innerText = `R$ ${valorFrete.toFixed(2).replace('.', ',')}`;
        if (pesoTotal > 0) {
            const reqId = (window._seqFreteRemessa = (window._seqFreteRemessa || 0) + 1);
            // CEP Fortaleza (60170001): consulta a escala exata do Roberto Souza na tabela_frete_propria do Turso
            fetch(`/.netlify/functions/turso-db?action=cotar_frete_proprio&unidade=MATRIZ&formato=CAIXA&cep=60170001&peso=${pesoTotal.toFixed(2)}&valor_nf=100`)
                .then(r => r.json())
                .then(d => {
                    if (reqId !== window._seqFreteRemessa) return;
                    const cots = (d && d.cotacoes) || [];
                    const souza = cots.find(c => (c.transportadora || '').toUpperCase().includes('SOUZA'));
                    if (souza && typeof souza.valor === 'number') {
                        elFreight.innerText = `R$ ${souza.valor.toFixed(2).replace('.', ',')}`;
                        if (elBoxes && souza.servico) {
                            elBoxes.innerText = `${volumes} VOLUME(S) (${souza.servico})`;
                        }
                    }
                })
                .catch(() => {});
        }
    }
}

// Gerar Texto Fiscal da Remessa
function gerarTextoFiscal() {
    const skusSelecionados = Object.keys(state.itensSelecionadosRemessa).filter(sku => state.itensSelecionadosRemessa[sku] > 0);
    if (skusSelecionados.length === 0) {
        return "Nenhum produto selecionado para remessa.";
    }

    let pesoTotal = 0;
    let itensTxt = "";
    let subtotalValor = 0;

    skusSelecionados.forEach((sku, idx) => {
        const p = state.produtos.find(prod => prod.sku === sku) || { sku, nome: 'PRODUTO', matriz: 0, valor_unitario: 10.00 };
        const qtd = state.itensSelecionadosRemessa[sku];
        const pesoUn = p.peso_kg || 0.25;
        pesoTotal += (pesoUn * qtd);
        const vUnit = p.valor_unitario || 15.00;
        const vTot = vUnit * qtd;
        subtotalValor += vTot;

        itensTxt += `${String(idx + 1).padStart(2, '0')} | SKU: ${p.sku.padEnd(10)} | ${p.nome.padEnd(35).slice(0,35)} | QTD: ${String(qtd).padStart(4)} un | V.UN: R$ ${vUnit.toFixed(2).padStart(6)} | TOTAL: R$ ${vTot.toFixed(2).padStart(8)}\n`;
    });

    const caixas = Math.ceil(pesoTotal / 16.0);
    const volumes = Math.max(1, caixas);

    return `================================================================================
DADOS DA REMESSA DE TRANSFERÊNCIA DE ESTOQUE (CD_SP)
================================================================================
DATA DA EMISSÃO   : ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')}
CLIENTE DESTINO   : ${DADOS_FISCAIS.cliente_nome} (CNPJ ${DADOS_FISCAIS.cliente_cnpj})
NATUREZA OPERAÇÃO : ${DADOS_FISCAIS.natureza}
CFOP              : ${DADOS_FISCAIS.cfop} - ${DADOS_FISCAIS.cfop_descricao}
TRANSPORTADORA    : ${DADOS_FISCAIS.transportadora} (CNPJ: ${DADOS_FISCAIS.transportadora_cnpj})
TIPO DE FRETE     : ${DADOS_FISCAIS.tipo_frete}
PESO BRUTO TOTAL  : ${pesoTotal.toFixed(2)} KG
VOLUMES           : ${volumes} ${DADOS_FISCAIS.especie} (CAIXAS ATE 16KG)
================================================================================
RELAÇÃO DE PRODUTOS DA REMESSA:
--------------------------------------------------------------------------------
${itensTxt}--------------------------------------------------------------------------------
VALOR TOTAL ESTIMADO DA NOTA DE REMESSA: R$ ${subtotalValor.toFixed(2)}
================================================================================
`;
}

function abrirModalFiscal() {
    const txt = gerarTextoFiscal();
    document.getElementById('fiscal-text-content').innerText = txt;
    document.getElementById('modal-fiscal').classList.add('active');
}

function fecharModalFiscal() {
    document.getElementById('modal-fiscal').classList.remove('active');
}

function copiarTextoFiscal() {
    const txt = document.getElementById('fiscal-text-content').innerText;
    navigator.clipboard.writeText(txt).then(() => {
        alert('Texto Fiscal copiado para a área de transferência!');
    });
}

// Enviar Remessa de Transferência de Produto para o Omie ERP
async function enviarRemessaOmie() {
    const skusSelecionados = Object.keys(state.itensSelecionadosRemessa).filter(sku => state.itensSelecionadosRemessa[sku] > 0);
    if (skusSelecionados.length === 0) {
        alert("⚠️ Nenhum produto selecionado para a remessa. Marque os produtos e informe a quantidade.");
        return;
    }

    let pesoTotal = 0;
    const produtosReq = [];

    skusSelecionados.forEach(sku => {
        const p = state.produtos.find(prod => prod.sku === sku) || { sku, nome: 'PRODUTO', id_produto: 0, valor_unitario: 0 };
        const qtd = state.itensSelecionadosRemessa[sku];
        const pesoUn = p.peso_kg || 0.25;
        pesoTotal += (pesoUn * qtd);
        const cmcVal = parseFloat((p.cmc || 0).toString());
        const vUnit = cmcVal > 0 ? cmcVal : parseFloat((p.valor_unitario || p.preco_unitario || p.preco || 0).toString());

        produtosReq.push({
            cCodItInt: p.sku,
            nCodIt: 0,
            nCodProd: p.id_produto || 0,
            nQtde: qtd,
            nValUnit: vUnit,
            nDesconto: 0,
            cCFOP: "6.152",
            codigo_local_estoque: 1794541746,
            infAdicItem: {
                codigo_cenario_impostos_item: 1818511574,
                cNaoMovEstoque: "N",
                nPesoBruto: parseFloat(pesoUn.toFixed(3)),
                nPesoLiq: parseFloat((pesoUn * 0.9).toFixed(3))
            }
        });
    });

    const caixasCalculadas = Math.ceil(pesoTotal / 16.0);
    const volumes = Math.max(1, caixasCalculadas);
    
    let valorFrete = 20.00;
    const faixa = FRETE_TABELA.find(f => pesoTotal >= f.min && pesoTotal <= f.max);
    if (faixa) valorFrete = faixa.valor;
    else if (pesoTotal > 144.0) valorFrete = 120.00;

    const payloadRemessa = {
        cabec: {
            cCodIntRem: `REM_${Math.floor(Date.now() / 1000)}`,
            dPrevisao: new Date().toLocaleDateString('pt-BR'),
            nCodCli: 2216843393, // Cliente CD_SP: COMUNIDADE CATOLICA SHALOM GUARULHOS MACEDO (CNPJ: 07.044.456/0092-30)
            nCodRem: 0,
            nCodVend: "0",
            codigo_cenario_impostos: 1818511574
        },
        email: {
            cEmail: "centrodedistribuicaosp@comshalom.org"
        },
        frete: {
            cEspVol: "VOLUMES",
            cMarVol: "",
            cNumVol: String(volumes),
            cPlaca: "",
            cTpFrete: "0", // CIF
            cUF: "",
            nCodTransp: 2139040450, // Transportadora TRANSLATINO
            nPesoBruto: parseFloat(pesoTotal.toFixed(3)),
            nPesoLiq: parseFloat((pesoTotal * 0.9).toFixed(3)),
            nQtdVol: volumes,
            nValFrete: valorFrete,
            nValOutras: 0,
            nValSeguro: 0
        },
        infAdic: {
            cCodCateg: "1.01.01", // Receitas Comercial
            cConsFinal: "S",
            cContato: "CD SP",
            cDadosAdic: "Remessa Transferencia entre CD | Transportadora TRANSLATINO | Frete CIF | Destino: GUARULHOS MACEDO CNPJ 07.044.456/0092-30 | TRANSFERENCIA A PRECO DE CUSTO",
            cNumCtr: "",
            cPedido: "",
            nCodProj: 0
        },
        obs: {
            cObs: "Remessa Transferencia entre CD | Transportadora TRANSLATINO | Frete CIF | Destino: GUARULHOS MACEDO CNPJ 07.044.456/0092-30||Fazer etiqueta com letras grandes e deixar a NF fora das caixas e quantidade de volumes:|A/C Sr. Gildo.|Entregar ao Tiberio|Comunidade Catolica Shalom|Translatino"
        },
        produtos: produtosReq
    };

    if (!confirm(`Confirma o envio da Remessa com ${produtosReq.length} itens (Peso: ${pesoTotal.toFixed(2)}kg, Vol: ${volumes}) para o Omie ERP?`)) {
        return;
    }

    try {
        const resp = await fetch('/api/remessas/incluir', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payloadRemessa)
        });
        const data = await resp.json();
        if (data.success || data.cCodStatus === "0" || data.nCodRem) {
            alert(`✅ Remessa de Produto para Guarulhos Macedo (CNPJ 07.044.456/0092-30) lançada com sucesso no Omie!\nCódigo Omie: ${data.data?.nCodRem || data.nCodRem || data.cCodIntRem || ''}`);
            state.itensSelecionadosRemessa = {};
            state.skusChecadosCD.clear();
            render();
            carregarRemessasOmie();
        } else {
            alert(`❌ Erro ao enviar Remessa: ${data.message || data.cDesStatus || JSON.stringify(data)}`);
        }
    } catch (e) {
        alert(`❌ Erro na comunicação com o servidor: ${e.message}`);
    }
}

// ==========================================
// FUNÇÕES DO MODAL DE OPÇÕES DE REMESSA
// ==========================================
function abrirModalOpcoesRemessa() {
    let skus = Object.keys(state.itensSelecionadosRemessa).filter(sku => state.itensSelecionadosRemessa[sku] > 0);
    
    // Se marcou checkboxes mas o valor ficou 0, preenche com 1 ou a quantidade necessária/disponível
    if (skus.length === 0 && state.skusChecadosCD.size > 0) {
        state.skusChecadosCD.forEach(sku => {
            const p = state.produtos.find(prod => prod.sku === sku);
            if (p) {
                const nec = calcularNecessidade(p, state.periodoDias, state.abastecimentoDias, 'cd');
                const qtd = (p.matriz >= nec && nec > 0) ? nec : (p.matriz > 0 ? p.matriz : 1);
                state.itensSelecionadosRemessa[sku] = qtd;
            }
        });
        skus = Object.keys(state.itensSelecionadosRemessa).filter(sku => state.itensSelecionadosRemessa[sku] > 0);
    }

    if (skus.length === 0) {
        alert('⚠️ Marque ao menos um produto com quantidade a enviar maior que zero (Qtd a Enviar) para gerar a remessa.');
        return;
    }

    const modal = document.getElementById('modal-gerar-remessa');
    if (modal) {
        modal.classList.add('active');
        carregarRemessasPendentesSelect();
    } else {
        // Fallback direto se o modal não for encontrado no DOM
        enviarRemessaOmie();
    }
}

function fecharModalOpcoesRemessa() {
    const modal = document.getElementById('modal-gerar-remessa');
    if (modal) modal.classList.remove('active');
}

async function carregarRemessasPendentesSelect(forceSync = false) {
    const select = document.getElementById('select-remessa-existente');
    if (!select) return;
    select.innerHTML = '<option value="">Carregando remessas em aberto...</option>';
    try {
        const resp = await fetch('/api/remessas/listar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ force_sync: forceSync })
        });
        const data = await resp.json();
        const remessas = data.remessas || data.remessas_lista || (data.data && data.data.remessas_lista) || [];
        
        // Filtra APENAS as remessas em aberto (Não Faturadas e Não Canceladas)
        let pendentes = remessas.filter(r => {
            const c = r.cabec || r.cabecalho || {};
            const fat = (c.faturada || r.faturada || 'N').toString().toUpperCase();
            const canc = (c.cCancelado || r.cancelada || 'N').toString().toUpperCase();
            return fat !== 'S' && canc !== 'S';
        });

        // Se não achou remessa em aberto no banco local e ainda não tentamos sincronizar a Omie, força sync
        if (pendentes.length === 0 && !forceSync) {
            return carregarRemessasPendentesSelect(true);
        }

        if (pendentes.length === 0) {
            select.innerHTML = '<option value="">Nenhuma remessa em aberto encontrada.</option>';
        } else {
            select.innerHTML = '<option value="">-- Selecione uma Remessa em Aberto --</option>';
            pendentes.forEach(r => {
                const c = r.cabec || r.cabecalho || {};
                const codRem = c.nCodRem || r.codigo_remessa || r.remessa_id;
                const numRem = c.cNumeroRemessa || r.numero_remessa || codRem || 'S/N';
                const dPrev = c.dPrevisao || r.data_previsao || '-';
                select.innerHTML += `<option value="${codRem}">Remessa #${numRem} - Previsão: ${dPrev}</option>`;
            });
        }
    } catch(e) {
        select.innerHTML = '<option value="">Erro ao carregar remessas em aberto.</option>';
    }
}

async function processarOpcaoRemessa() {
    const tipo = document.querySelector('input[name="tipo_remessa"]:checked').value;
    
    if (tipo === 'NOVA') {
        fecharModalOpcoesRemessa();
        enviarRemessaOmie(); // Fluxo original de IncluirRemessa
    } else {
        const nCodRem = document.getElementById('select-remessa-existente').value;
        if (!nCodRem) {
            alert('Por favor, selecione uma remessa existente na lista.');
            return;
        }
        fecharModalOpcoesRemessa();
        adicionarItensRemessaExistente(parseInt(nCodRem));
    }
}

async function adicionarItensRemessaExistente(nCodRem) {
    const skus = Object.keys(state.itensSelecionadosRemessa);
    let pesoNovosItens = 0;
    const produtosAdicionais = [];

    skus.forEach(sku => {
        const qtd = state.itensSelecionadosRemessa[sku];
        const p = state.produtos.find(prod => prod.sku === sku);
        if (!p) return;

        const vUnit = parseFloat((p.valor_unitario || p.preco_unitario || p.preco || p.valor_unitario_venda || 15.00).toString()) || 15.00;
        const pesoProd = parseFloat((p.peso_kg || p.peso || 0.2).toString().replace(',', '.'));
        pesoNovosItens += (pesoProd * qtd);

        produtosAdicionais.push({
            cCodItInt: p.sku,
            nCodProd: p.id_produto || 0,
            nQtde: qtd,
            nValUnit: vUnit,
            cCFOP: "6.152",
            codigo_local_estoque: 1794541746,
            ICMS: { cModBC: "", cOrigem: "0", cSitTrib: "41", nAliq: 0, nBC: 0, nRedBC: 0, nValor: 0 },
            PIS: { cSitTribPIS: "07", cTpCalcPIS: "", nAliqPIS: 0, nBCPIS: 0, nQtdUTPIS: 0, nValPISUT: 0, nValPIS: 0 },
            COFINS: { cSitTribCOFINS: "07", cTpCalcCOFINS: "", nAliqCOFINS: 0, nBCCOFINS: 0, nQtdUTCOFINS: 0, nVaCOFINSSUT: 0, nValCOFINS: 0 },
            infAdicItem: {
                codigo_cenario_impostos_item: 1818511574,
                cNaoMovEstoque: "N",
                nPesoBruto: parseFloat(pesoProd.toFixed(3)),
                nPesoLiq: parseFloat((pesoProd * 0.9).toFixed(3))
            }
        });
    });

    if (!confirm(`Confirma a adição de ${produtosAdicionais.length} produtos (Peso Novo: ${pesoNovosItens.toFixed(2)}kg) à Remessa #${nCodRem}?`)) return;

    // Mostra loading
    const btn = document.getElementById('btn-generate-transfer');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Atualizando...';
    btn.disabled = true;

    try {
        const resp = await fetch('/api/remessas/alterar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nCodRem, novosProdutos: produtosAdicionais })
        });
        const data = await resp.json();
        
        if (data.success) {
            alert(`✅ Remessa #${nCodRem} atualizada com sucesso no Omie!`);
            state.itensSelecionadosRemessa = {};
            state.skusChecadosCD.clear();
            render();
            carregarRemessasOmie(true); // Forçar Sincronização
        } else {
            alert(`❌ Erro ao atualizar Remessa: ${data.message || data.cDesStatus || JSON.stringify(data)}`);
        }
    } catch(e) {
        alert(`❌ Erro de conexão ao tentar atualizar a remessa.`);
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

// ==========================================
// Carregar e Exibir Remessas no Tab 3
async function carregarRemessasOmie(forceSync = false) {
    const tbody = document.getElementById('tbody-remessas');
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 20px;"><i class="fa-solid fa-spinner fa-spin"></i> Carregando remessas de transferencia (Guarulhos Macedo)...</td></tr>`;

    try {
        const resp = await fetch('/api/remessas/listar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ force_sync: forceSync })
        });
        const data = await resp.json();
        
        if (data.status === 'error') {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #f87171; padding: 20px;">Erro Omie: ${data.message}</td></tr>`;
            return;
        }

        let status_transito_map = {};
        try {
            const respSt = await fetch('/api/remessas/status_transito');
            if (respSt.ok) {
                const dataSt = await respSt.json();
                status_transito_map = dataSt.status_map || {};
            }
        } catch (e) {
            console.warn('Não foi possível carregar status_transito:', e);
        }

        const remessas = data.remessas || data.remessas_lista || (data.data && (data.data.remessas || data.data.remessas_lista)) || [];
        if (remessas.length > 0) {
            renderTabelaRemessas(remessas, status_transito_map);
            atualizarEmTransitoProdutos(remessas, status_transito_map);
        } else {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #f87171; padding: 20px;">Nenhuma remessa encontrada ou erro no Omie: ${data.message || ''}</td></tr>`;
        }

    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #f87171; padding: 20px;">Erro ao carregar remessas: ${e.message}</td></tr>`;
    }
}

// Calcular soma em trânsito por SKU baseado nas remessas com status "EM_TRANSPORTE" ou "COLETADO"
async function atualizarEmTransitoProdutos(remessas, statusMap) {
    const somaTransitoPorSku = {};

    for (const r of remessas) {
        const c = r.cabec || {};
        const codRem = c.nCodRem || r.codigo_remessa || r.remessa_id;
        const numRem = c.cNumeroRemessa || r.numero_remessa || codRem;
        const remessaId = String(numRem || codRem || '');
        const stTransito = (statusMap[remessaId] || statusMap[String(codRem)] || r.status_transito || 'PENDENTE').toUpperCase();

        // Se o status alterado pelo usuário for EM_TRANSPORTE ou COLETADO, somamos os itens
        if (stTransito === 'EM_TRANSPORTE' || stTransito === 'COLETADO') {
            let itens = r.produtos || r.det || r.itens || [];

            // Se os itens não estiverem pré-carregados na remessa, busca da API Omie
            if (itens.length === 0 && codRem) {
                try {
                    const resp = await fetch('/api/remessas/status', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ nCodRem: codRem, cCodIntRem: "" })
                    });
                    const resData = await resp.json();
                    if (resData.success && resData.data) {
                        const rDetalhe = resData.data;
                        itens = rDetalhe.produtos || rDetalhe.det || rDetalhe.itens || rDetalhe.itensRemessa || rDetalhe.listaProdutos || [];
                        if (itens.length === 0 && rDetalhe.data) {
                            itens = rDetalhe.data.produtos || rDetalhe.data.det || rDetalhe.data.itens || [];
                        }
                        if (itens.length > 0) {
                            r.produtos = itens;
                            r.itens = itens;
                        }
                    }
                } catch (e) {
                    console.warn('Erro ao carregar itens em trânsito para remessa', codRem, e);
                }
            }

            itens.forEach(item => {
                const prod = item.produto || item;
                const sku = String(item.cCodItInt || prod.cCodItInt || prod.cCodigo || prod.codigo_produto || prod.cSKU || '').trim();
                const qtd = parseFloat(item.nQtde || item.nQtd || item.quantidade || prod.nQtde || prod.nQtd || 0);

                if (sku && qtd > 0) {
                    somaTransitoPorSku[sku] = (somaTransitoPorSku[sku] || 0) + qtd;
                    const skuPad = String(sku).padStart(6, '0');
                    if (skuPad !== sku) {
                        somaTransitoPorSku[skuPad] = (somaTransitoPorSku[skuPad] || 0) + qtd;
                    }
                }
            });
        }
    }

    // Atualizar no estado global de produtos
    let houveAlteracao = false;
    state.produtos.forEach(p => {
        const skuPad = String(p.sku).padStart(6, '0');
        const qtdTransitoCalculada = somaTransitoPorSku[p.sku] || somaTransitoPorSku[skuPad] || 0;
        if (p.em_transito !== qtdTransitoCalculada) {
            p.em_transito = qtdTransitoCalculada;
            houveAlteracao = true;
        }
    });

    renderTabCD();
}

function renderTabelaRemessas(remessas, statusMap = {}) {
    const tbody = document.getElementById('tbody-remessas');
    tbody.innerHTML = '';

    // Filtrar e garantir apenas remessas válidas de Guarulhos Macedo
    const remessasGuarulhos = remessas.filter(r => {
        const c = r.cabec || r.cabecalho || r;
        const codRem = (c.nCodRem || r.codigo_remessa || r.remessa_id || '').toString();
        const numRem = (c.cNumeroRemessa || r.numero_remessa || '').toString();

        if (!codRem || codRem === '0' || codRem.toLowerCase() === 'undefined' || numRem.toLowerCase() === 'undefined') {
            return false;
        }

        const obs = (r.obs ? (r.obs.cObs || '') : (r.observacao || '')).toUpperCase();
        const dadosAdic = (r.infAdic ? (r.infAdic.cDadosAdic || '') : '').toUpperCase();
        const nCli = (c.nCodCli || r.nCodCli || '').toString();
        
        return nCli === '2216843393' || obs.includes('GUARULHOS') || obs.includes('MACEDO') || obs.includes('0092-30') || obs.includes('009230') || dadosAdic.includes('GUARULHOS') || dadosAdic.includes('MACEDO') || dadosAdic.includes('0092-30');
    });

    // Ordenar do MAIS ATUAL para o MAIS ANTIGO
    remessasGuarulhos.sort((a, b) => {
        const cA = a.cabec || a.cabecalho || a;
        const cB = b.cabec || b.cabecalho || b;
        const idA = parseInt(cA.nCodRem || a.codigo_remessa || cA.cNumeroRemessa || a.numero_remessa || 0);
        const idB = parseInt(cB.nCodRem || b.codigo_remessa || cB.cNumeroRemessa || b.numero_remessa || 0);
        return idB - idA;
    });

    if (remessasGuarulhos.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 20px;">Nenhuma remessa de transferência para Guarulhos Macedo (CNPJ 07.044.456/0092-30) encontrada.</td></tr>`;
        return;
    }

    remessasGuarulhos.slice(0, 50).forEach(r => {
        const c = r.cabec || r.cabecalho || r;
        const codRem = c.nCodRem || r.codigo_remessa || r.remessa_id;
        const numRem = c.cNumeroRemessa || r.numero_remessa || codRem;
        const remessaId = String(numRem || codRem || '');
        const obsFormatada = r.cliente_nome || r.razao_social || 'COMUNIDADE CATOLICA SHALOM GUARULHOS MACEDO';
        
        const isFaturada = (c.faturada || r.faturada || 'N').toString().toUpperCase() === 'S';
        const isCancelada = (c.cCancelado || r.cancelada || 'N').toString().toUpperCase() === 'S';
        
        let statusBadge = '<span class="badge badge-alerta">Em Aberto / Criada</span>';
        if (isCancelada) statusBadge = '<span class="badge badge-ruptura">Cancelada</span>';
        else if (isFaturada) statusBadge = '<span class="badge badge-estavel">Faturada (NF-e Emitida)</span>';

        const stSalvo = statusMap[remessaId] || statusMap[String(codRem)] || r.status_transito || 'PENDENTE';

        const vTotal = parseFloat(c.nValorTotal || c.nTotRem || r.valor_total || 0.0);

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${numRem}</strong><br><small style="color:var(--text-muted);">ID: ${codRem}</small></td>
            <td><strong>${obsFormatada}</strong></td>
            <td>${c.dPrevisao || r.data_previsao || '-'}</td>
            <td>${statusBadge}</td>
            <td><strong>R$ ${vTotal.toFixed(2)}</strong></td>
            <td>
                <select class="select-status-transito" data-remessa-id="${remessaId}" style="padding: 6px 10px; border-radius: 6px; background: #1e293b; color: #fff; border: 1px solid #334155; cursor: pointer; font-weight: 500;">
                    <option value="PENDENTE" ${stSalvo === 'PENDENTE' ? 'selected' : ''}>⚪ Pendente</option>
                    <option value="COLETADO" ${stSalvo === 'COLETADO' ? 'selected' : ''}>🟡 Coletado</option>
                    <option value="EM_TRANSPORTE" ${stSalvo === 'EM_TRANSPORTE' ? 'selected' : ''}>🚚 Em Transporte</option>
                    <option value="ENTREGUE" ${stSalvo === 'ENTREGUE' ? 'selected' : ''}>✅ Entregue</option>
                </select>
            </td>
            <td>
                <button class="btn btn-sm btn-secondary btn-consultar-remessa" data-cod="${codRem}">
                    <i class="fa-solid fa-eye"></i> Detalhes
                </button>
            </td>
        `;

        const selectSt = tr.querySelector('.select-status-transito');
        selectSt.addEventListener('change', async (e) => {
            const novoSt = e.target.value;
            try {
                const resp = await fetch('/api/remessas/salvar_status_transito', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ remessa_id: remessaId, nCodRem: codRem, cNumeroRemessa: numRem, status_transito: novoSt })
                });
                const resData = await resp.json();
                if (resData.success) {
                    statusMap[remessaId] = novoSt;
                    statusMap[String(codRem)] = novoSt;
                    statusMap[String(numRem)] = novoSt;
                    r.status_transito = novoSt;
                    await atualizarEmTransitoProdutos(remessasGuarulhos, statusMap);
                } else {
                    alert('Erro ao salvar status de trânsito.');
                }
            } catch (err) {
                alert('Erro na comunicação com o servidor ao salvar status.');
            }
        });

        tr.querySelector('.btn-consultar-remessa').addEventListener('click', () => consultarRemessaDetalhes(r));
        tbody.appendChild(tr);
    });
}

async function consultarRemessaDetalhes(remessaObj) {
    const modal = document.getElementById('modal-detalhes-remessa');
    if (!modal) return;

    const c = remessaObj.cabec || {};
    const nCodRem = c.nCodRem || remessaObj.codigo_remessa;

    document.getElementById('detalhes-remessa-num').innerText = `#${c.cNumeroRemessa || c.nCodRem || nCodRem}`;
    
    const headerInfo = document.getElementById('detalhes-remessa-header-info');
    headerInfo.innerHTML = `
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; font-size: 0.9rem;">
            <div><strong>Cliente / Destino:</strong> ${DADOS_FISCAIS.cliente_nome}</div>
            <div><strong>Previsão de Entrega:</strong> ${c.dPrevisao || '-'}</div>
            <div><strong>Valor Total da Nota:</strong> R$ ${(c.nValorTotal || c.nTotRem || 0).toFixed(2)}</div>
            <div><strong>Carregando itens do Omie ERP...</strong></div>
        </div>
    `;

    const tbody = document.getElementById('tbody-detalhes-remessa-itens');
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding: 20px; color: var(--text-muted);"><i class="fa-solid fa-spinner fa-spin"></i> Consultando produtos na Omie...</td></tr>`;

    modal.classList.add('active');

    const btnClose = document.getElementById('btn-close-detalhes-remessa');
    const btnCancel = document.getElementById('btn-cancel-detalhes-remessa');
    const fechar = () => modal.classList.remove('active');
    if (btnClose) btnClose.onclick = fechar;
    if (btnCancel) btnCancel.onclick = fechar;

    let itens = remessaObj.produtos || remessaObj.det || remessaObj.itens || [];

    // Se a remessa da listagem não contiver a propriedade de itens, fazemos chamada à API /api/remessas/status para buscar os detalhes
    if (itens.length === 0 && nCodRem) {
        try {
            const resp = await fetch('/api/remessas/status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ nCodRem: nCodRem, cCodIntRem: "" })
            });
            const resData = await resp.json();
            if (resData.success && resData.data) {
                const rDetalhe = resData.data;
                itens = rDetalhe.produtos || rDetalhe.det || rDetalhe.itens || rDetalhe.itensRemessa || rDetalhe.listaProdutos || (rDetalhe.cabec && rDetalhe.cabec.itens) || [];
                if (itens.length === 0 && rDetalhe.data) {
                    itens = rDetalhe.data.produtos || rDetalhe.data.det || rDetalhe.data.itens || [];
                }
                if (itens.length > 0) {
                    remessaObj.itens = itens;
                    remessaObj.produtos = itens;
                    // Notifica servidor para salvar itens no banco de dados
                    const payloadSave = { remessa_id: String(c.cNumeroRemessa || c.nCodRem), nCodRem: c.nCodRem, cNumeroRemessa: c.cNumeroRemessa, itens: itens };
                    if (remessaObj.status_transito) {
                        payloadSave.status_transito = remessaObj.status_transito;
                    }
                    fetch('/api/remessas/salvar_status_transito', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payloadSave)
                    }).catch(() => {});
                }
            }
        } catch (err) {
            console.warn('Erro ao consultar detalhes via API Omie:', err);
        }
    }

    headerInfo.innerHTML = `
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; font-size: 0.9rem;">
            <div><strong>Cliente / Destino:</strong> ${DADOS_FISCAIS.cliente_nome}</div>
            <div><strong>Previsão de Entrega:</strong> ${c.dPrevisao || '-'}</div>
            <div><strong>Valor Total da Nota:</strong> R$ ${(c.nValorTotal || c.nTotRem || 0).toFixed(2)}</div>
            <div><strong>Total de Itens:</strong> ${itens.length} produto(s)</div>
        </div>
    `;

    tbody.innerHTML = '';

    if (itens.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding: 20px; color: #f87171;">Nenhum item encontrado ou falha ao retornar produtos desta remessa.</td></tr>`;
    } else {
        itens.forEach(item => {
            const prod = item.produto || item;
            const nCodProd = item.nCodProd || prod.nCodProd || 0;
            let rawSku = item.cCodItInt || prod.cCodItInt || prod.cCodigo || prod.codigo_produto || prod.cSKU || '';
            if (rawSku === 'undefined' || rawSku === 'null') rawSku = '';

            const skuPad = rawSku ? String(rawSku).padStart(6, '0') : '';
            const pMatched = (state.produtos || []).find(p => 
                (rawSku && (p.sku === rawSku || p.codigo === rawSku || String(p.sku).padStart(6, '0') === skuPad)) ||
                (nCodProd && (p.id_produto == nCodProd || p.nCodProd == nCodProd || p.codigo_produto == nCodProd))
            );

            const sku = (pMatched ? (pMatched.sku || pMatched.codigo) : (rawSku || '-'));
            let desc = item.cDescricao || prod.cDescricao || prod.descricao || prod.nome;

            // Busca na lista global de produtos se a descrição não estiver no item
            if (!desc || desc === 'Produto Sem Nome') {
                if (pMatched) {
                    desc = pMatched.nome || pMatched.descricao;
                }
            }
            if (!desc) desc = 'Produto Sem Nome';

            const qtd = parseFloat(item.nQtde || item.nQtd || item.quantidade || prod.nQtde || prod.nQtd || 0);
            const vUnit = parseFloat(item.nValUnit || item.nPrecoUnit || item.valor_unitario || prod.nValUnit || 0);
            const vTotal = parseFloat(item.nValTotal || (qtd * vUnit) || 0);

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${sku}</strong></td>
                <td>${desc}</td>
                <td><strong style="color: var(--primary);">${qtd} un</strong></td>
                <td>R$ ${vUnit.toFixed(2)}</td>
                <td><strong>R$ ${vTotal.toFixed(2)}</strong></td>
            `;
            tbody.appendChild(tr);
        });
    }
}

// Gerar PDF da Remessa com jsPDF
function gerarPDFRemessa() {
    if (Object.keys(state.itensSelecionadosRemessa).length === 0) {
        alert('Selecione ao menos um produto para gerar a remessa em PDF.');
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const texto = gerarTextoFiscal();

    doc.setFont("courier", "normal");
    doc.setFontSize(9);

    const linhas = texto.split('\n');
    let y = 15;

    linhas.forEach(linha => {
        if (y > 280) {
            doc.addPage();
            y = 15;
        }
        doc.text(linha, 10, y);
        y += 4.5;
    });

    doc.save(`remessa_cd_sp_${new Date().toISOString().slice(0,10)}.pdf`);
}

// ----------------------------------------------------------------------
// MODAL 1: GRADE DE TAMANHOS DE CAMISAS (PP a 3G/XGG)
// ----------------------------------------------------------------------
let modeloGradeAtual = null;

function abrirGradeCamisas(modeloBase) {
    if (!modeloBase) return;
    modeloGradeAtual = modeloBase;
    document.getElementById('grade-modelo-nome').innerText = `Modelo: ${modeloBase}`;
    const tbody = document.getElementById('tbody-grade-camisas');
    tbody.innerHTML = '';

    // Filtrar todas as variações deste modelo
    const variacoes = state.produtos.filter(p => p.modelo_base === modeloBase);
    
    // Ordenar tamanhos tradicionalmente
    const ordemTamanhos = ['PP', 'P', 'M', 'G', 'GG', 'XG', 'XGG', '3G', '4G', 'OUTRO'];
    variacoes.sort((a, b) => {
        const ia = ordemTamanhos.indexOf((a.tamanho || '').toUpperCase());
        const ib = ordemTamanhos.indexOf((b.tamanho || '').toUpperCase());
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

    // 1. Calcular média de reposição necessária dos tamanhos com demanda
    let somaQtdDemanda = 0;
    let countDemanda = 0;
    const calculosGrade = {};

    variacoes.forEach(p => {
        const vendas = p[`vendas_geral_${state.periodoDias}d`] || 0;
        const lt = getLeadTimeFamilia(p.familia, 'matriz');
        const estAlvo = calcularEstoqueAlvo(vendas, state.periodoDias, state.abastecimentoDias, lt);
        const estMatrizDisp = getMatrizDisponivel(p);
        const nec = Math.max(0, Math.ceil(estAlvo - estMatrizDisp));
        calculosGrade[p.sku] = { nec, estAlvo, estMatrizDisp, vendas };
        if (nec > 0) {
            somaQtdDemanda += nec;
            countDemanda++;
        }
    });

    const mediaEquilibrioGrade = countDemanda > 0 ? Math.max(5, Math.round(somaQtdDemanda / countDemanda)) : 10;

    function recalcularTotaisGrade() {
        let totalPecas = 0;
        let totalValor = 0.0;

        variacoes.forEach(p => {
            const inputQtd = tbody.querySelector(`.input-qtd-grade[data-sku="${p.sku}"]`);
            const inputCusto = tbody.querySelector(`.input-custo-grade[data-sku="${p.sku}"]`);
            const spanSub = tbody.querySelector(`.subtotal-grade[data-sku="${p.sku}"]`);

            const q = inputQtd ? parseInt(inputQtd.value) || 0 : 0;
            const c = inputCusto ? parseFloat(inputCusto.value) || 0.0 : 0.0;
            const sub = q * c;

            if (spanSub) spanSub.innerText = `R$ ${sub.toFixed(2)}`;
            totalPecas += q;
            totalValor += sub;
        });

        const spanPecasTop = document.getElementById('grade-total-pecas');
        const spanValorTop = document.getElementById('grade-total-valor');
        const spanPecasFoot = document.getElementById('grade-footer-pecas');
        const spanValorFoot = document.getElementById('grade-footer-valor');

        if (spanPecasTop) spanPecasTop.innerText = totalPecas;
        if (spanValorTop) spanValorTop.innerText = `R$ ${totalValor.toFixed(2)}`;
        if (spanPecasFoot) spanPecasFoot.innerText = `${totalPecas} un`;
        if (spanValorFoot) spanValorFoot.innerText = `R$ ${totalValor.toFixed(2)}`;
    }

    variacoes.forEach(p => {
        const emProd = state.producao.has(p.sku);
        const calc = calculosGrade[p.sku] || {};
        const estMatrizDisp = calc.estMatrizDisp || 0;
        const estAlvo = calc.estAlvo || 0.0;
        const status = definirStatus(estMatrizDisp, estAlvo, emProd, calc.vendas || 0, p.status_especial);

        // Se o tamanho não teve venda recente (ex: GG), mas o estoque está baixo/zerado, sugere equilíbrio!
        let qtdSugerida = calc.nec || 0;
        let ehEquilibrio = false;
        if (qtdSugerida === 0 && estMatrizDisp <= 2) {
            qtdSugerida = mediaEquilibrioGrade;
            ehEquilibrio = true;
        }

        const custoPadrao = p.cmc > 0 ? p.cmc : (p.custo > 0 ? p.custo : 27.00);

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${p.sku}</strong></td>
            <td><span class="tag-fam" style="font-size:0.85rem; font-weight:bold; background: rgba(59,130,246,0.15); border: 1px solid rgba(59,130,246,0.3); color: #60a5fa; padding: 2px 8px; border-radius: 4px;">${p.tamanho || 'UN'}</span></td>
            <td><strong>${estMatrizDisp}</strong> un ${p.matriz_reservado > 0 ? `<small style="font-size:0.7rem; color:var(--text-muted);">(Fís: ${p.matriz})</small>` : ''}</td>
            <td>${estAlvo.toFixed(1)} un</td>
            <td>
                <span class="badge ${status.class}">${status.label}</span>
                ${ehEquilibrio ? '<br><small style="color:#fbbf24; font-size:0.68rem; font-weight:600;"><i class="fa-solid fa-scale-balanced"></i> Equilíbrio Grade</small>' : ''}
            </td>
            <td>
                <input type="number" class="form-control input-qtd-grade" data-sku="${p.sku}" value="${qtdSugerida}" min="0" style="width: 80px; padding: 4px 8px; font-size: 0.85rem; font-weight: bold; background: #0f172a; border: 1px solid #38bdf8; color: #fff; text-align: center;">
            </td>
            <td>
                <input type="number" step="0.5" class="form-control input-custo-grade" data-sku="${p.sku}" value="${custoPadrao.toFixed(2)}" min="0" style="width: 80px; padding: 4px 6px; font-size: 0.85rem; background: #0f172a; border: 1px solid #475569; color: #34d399; text-align: center;">
            </td>
            <td>
                <strong class="subtotal-grade" data-sku="${p.sku}" style="color: #34d399; font-size: 0.88rem;">R$ ${(qtdSugerida * custoPadrao).toFixed(2)}</strong>
            </td>
            <td style="text-align: center;">
                <input type="checkbox" class="chk-prod-grade" data-sku="${p.sku}" ${emProd ? 'checked' : ''} style="cursor: pointer; transform: scale(1.15);">
            </td>
        `;

        tr.querySelector('.input-qtd-grade').addEventListener('input', recalcularTotaisGrade);
        tr.querySelector('.input-custo-grade').addEventListener('input', recalcularTotaisGrade);

        tr.querySelector('.chk-prod-grade').addEventListener('change', async (e) => {
            const sku = e.target.dataset.sku;
            const isChecked = e.target.checked;
            if (isChecked) state.producao.add(sku);
            else state.producao.delete(sku);
            localStorage.setItem('drp_producao', JSON.stringify(Array.from(state.producao)));

            const pObj = state.produtos.find(prod => String(prod.sku).trim() === String(sku).trim());
            if (pObj) pObj.em_producao = isChecked;

            try {
                await fetch('/api/producao/salvar', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ sku, em_producao: isChecked })
                });
            } catch (errServ) {
                console.warn('Erro ao salvar producao grade no servidor:', errServ);
            }

            render();
        });

        tbody.appendChild(tr);
    });

    recalcularTotaisGrade();

    // Configurar botão de Enviar Grade ao Comitê de Decisão
    const btnComite = document.getElementById('btn-enviar-grade-comite');
    if (btnComite) {
        btnComite.onclick = async () => {
            let adicionados = 0;
            for (const p of variacoes) {
                const inputQtd = tbody.querySelector(`.input-qtd-grade[data-sku="${p.sku}"]`);
                const inputCusto = tbody.querySelector(`.input-custo-grade[data-sku="${p.sku}"]`);
                const qtd = inputQtd ? parseInt(inputQtd.value) || 0 : 0;
                const custo = inputCusto ? parseFloat(inputCusto.value) || 27.0 : 27.0;

                if (qtd > 0) {
                    await adicionarItemAoComiteDireto(p.sku, qtd, custo);
                    adicionados++;
                }
            }
            fecharModalGradeCamisas();
            alert(`🎉 ${adicionados} tamanhos do modelo "${modeloBase}" foram enviados para a Pauta do Comitê de Decisão com suas quantidades personalizadas!`);
            if (typeof carregarPautaCoordenacao === 'function') {
                carregarPautaCoordenacao(true);
            }
        };
    }

    document.getElementById('modal-grade-camisas').classList.add('active');
}

async function adicionarItemAoComiteDireto(sku, qtd, custo) {
    const skuClean = String(sku).trim().toUpperCase();
    let item = stateComite.itens.find(i => String(i.sku).trim().toUpperCase() === skuClean);
    const pProd = state.produtos.find(p => String(p.sku).trim().toUpperCase() === skuClean);

    if (!item) {
        item = {
            sku: skuClean,
            nome: pProd ? pProd.nome : skuClean,
            marca: pProd ? pProd.marca : 'SHALOM',
            familia: pProd ? pProd.familia : 'CAMISAS',
            matriz_fisico: pProd ? getMatrizDisponivel(pProd) : 0,
            vendas_30d: pProd ? (pProd[`vendas_geral_${state.periodoDias}d`] || 0) : 0,
            classe_abc: pProd ? pProd.classe_abc : 'C',
            decisao: 'APROVADO',
            observacao: 'Grade completa balanceada via Modal Camisas',
            qtd_sugerida: qtd,
            cmc: custo,
            valor_unitario: pProd ? (pProd.preco || pProd.valor_unitario || 59.90) : 59.90
        };
        stateComite.itens.unshift(item);
    } else {
        item.qtd_sugerida = qtd;
        item.decisao = 'APROVADO';
        item.cmc = custo;
    }

    salvarPautaLocal();

    try {
        await fetch('/api/coordenacao/adicionar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sku: skuClean,
                decisao: 'APROVADO',
                observacao: 'Grade completa balanceada via Modal Camisas',
                qtd_sugerida: qtd
            })
        });
    } catch (e) {
        console.warn('Erro ao sincronizar item da grade no comitê remoto:', e);
    }
}

function fecharModalGradeCamisas() {
    document.getElementById('modal-grade-camisas').classList.remove('active');
    render();
}

function fecharModalPedido() {
    const modal = document.getElementById('modal-detalhes-pedido');
    if (modal) modal.classList.remove('active');
}

window.abrirModalPedido = function(numPedido) {
    const modal = document.getElementById('modal-detalhes-pedido');
    if (!modal) return;

    numPedido = String(numPedido).trim();
    document.getElementById('ped-modal-numero').innerText = `#${numPedido}`;

    const itensPedido = state.produtos.filter(p => String(p.numero_pedido || '').trim() === numPedido);

    let fornecedor = '-';
    let previsao = '-';

    itensPedido.forEach(p => {
        if (p.fornecedor && p.fornecedor !== 'nan' && p.fornecedor !== 'None') fornecedor = p.fornecedor;
        if (p.data_previsao && p.data_previsao !== 'nan' && p.data_previsao !== 'None') previsao = p.data_previsao;
    });

    document.getElementById('ped-modal-fornecedor').innerText = fornecedor;
    document.getElementById('ped-modal-previsao').innerText = previsao;
    document.getElementById('ped-modal-total-itens').innerText = itensPedido.length;

    const tbody = document.getElementById('tbody-detalhes-pedido');
    tbody.innerHTML = '';

    if (itensPedido.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color: var(--text-muted); padding: 20px;">Nenhum produto encontrado no DRP para o Pedido #${numPedido}.</td></tr>`;
    } else {
        itensPedido.forEach(p => {
            const emProd = state.producao.has(p.sku);
            const vendas = p[`vendas_geral_${state.periodoDias}d`] || 0;
            const lt = getLeadTimeFamilia(p.familia, 'matriz');
            const estAlvo = calcularEstoqueAlvo(vendas, state.periodoDias, state.abastecimentoDias, lt);
            const estMatrizDisp = getMatrizDisponivel(p);
            const estCDDisp = getCDDisponivel(p);
            const status = definirStatus(estMatrizDisp, estAlvo, emProd, vendas, p.status_especial);

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${p.sku}</strong></td>
                <td><small>${p.nome}</small></td>
                <td><strong>${p.quantidade_producao || 0}</strong> un</td>
                <td><strong>${estMatrizDisp}</strong> un</td>
                <td><strong>${estCDDisp}</strong> un</td>
                <td><span class="badge ${status.class}">${status.label}</span></td>
                <td>
                    <button class="btn btn-sm btn-danger btn-remover-item-ped" data-sku="${p.sku}" title="Remover item da produção"><i class="fa-solid fa-trash"></i></button>
                </td>
            `;
            tbody.appendChild(tr);
        });

        tbody.querySelectorAll('.btn-remover-item-ped').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const sku = e.currentTarget.dataset.sku;
                if (confirm(`Remover SKU ${sku} do Pedido #${numPedido}?`)) {
                    state.producao.delete(sku);
                    const prod = state.produtos.find(p => p.sku === sku);
                    if (prod) {
                        prod.em_producao = false;
                        delete prod.numero_pedido;
                        delete prod.fornecedor;
                        delete prod.data_previsao;
                    }
                    try {
                        await fetch('/api/producao/salvar', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ sku, em_producao: false, quantidade_producao: 0, data_previsao: '', numero_pedido: '', fornecedor: '' })
                        });
                    } catch (errServ) {
                        console.warn('Erro ao remover item da producao:', errServ);
                    }
                    abrirModalPedido(numPedido);
                    render();
                }
            });
        });
    }

    const btnRemoverPedido = document.getElementById('btn-remover-pedido-completo');
    if (btnRemoverPedido) {
        btnRemoverPedido.onclick = async () => {
            if (confirm(`Tem certeza que deseja remover TODOS os produtos do Pedido #${numPedido} da Produção? Ele não voltará mais a ser exibido.`)) {
                btnRemoverPedido.disabled = true;
                btnRemoverPedido.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Removendo...';
                try {
                    const resp = await fetch('/api/pedido_compra/remover', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ numero_pedido: String(numPedido) })
                    });
                    const resJson = await resp.json();
                    if (resJson.success) {
                        for (const p of itensPedido) {
                            state.producao.delete(p.sku);
                            p.em_producao = false;
                            p.numero_pedido = '';
                            p.fornecedor = '';
                            p.data_previsao = '';
                            p.qtd_producao = 0;
                            p.quantidade_producao = 0;
                        }
                        if (typeof mostrarNotificacao === 'function') {
                            mostrarNotificacao(`Pedido #${numPedido} removido da produção com sucesso!`, 'success');
                        }
                    } else {
                        alert(resJson.error || 'Erro ao remover pedido.');
                    }
                } catch (errServ) {
                    console.error('Erro ao remover pedido:', errServ);
                    alert('Falha na comunicação com o servidor.');
                } finally {
                    btnRemoverPedido.disabled = false;
                    btnRemoverPedido.innerHTML = '<i class="fa-solid fa-trash"></i> Remover Pedido Inteiro da Produção';
                    modal.classList.remove('active');
                    render();
                }
            }
        };
    }

    modal.classList.add('active');
};

function gerarRequisicaoGradeCamisas() {
    if (!modeloGradeAtual) return;
    const variacoes = state.produtos.filter(p => p.modelo_base === modeloGradeAtual);
    if (variacoes.length === 0) return;

    // Marcar todos os SKUs da grade na Matriz
    variacoes.forEach(p => {
        state.skusChecadosMatriz.add(p.sku);
    });
    
    fecharModalGradeCamisas();
    abrirModalRequisicaoCompra();
}

// ----------------------------------------------------------------------
// MODAL 2: PROJEÇÃO DE VELAS FÉRIAS DISCIPULADO (15/09 a 05/10 - 20 DIAS)
// ----------------------------------------------------------------------
let velasFeriasSelecionadas = {};
let estoqueDiscipuladoTexto = {};

function abrirModalVelasFerias() {
    const modal = document.getElementById('modal-velas-ferias');
    if (modal) modal.classList.add('active');

    try {
        const txtSalvo = localStorage.getItem('drp_velas_discipulado_texto');
        const txtArea = document.getElementById('txt-velas-discipulado');
        if (txtArea && txtSalvo) {
            txtArea.value = txtSalvo;
        }

        const selSalva = localStorage.getItem('drp_velas_discipulado_selecao');
        velasFeriasSelecionadas = selSalva ? JSON.parse(selSalva) : {};
        const estSalvo = localStorage.getItem('drp_estoque_discipulado_texto');
        estoqueDiscipuladoTexto = estSalvo ? JSON.parse(estSalvo) : {};

        renderizarTabelaVelasFerias();
    } catch (e) {
        console.error('[DRP] Erro ao renderizar tabela de velas férias:', e);
    }
}

function renderizarTabelaVelasFerias() {
    const tbody = document.getElementById('tbody-velas-ferias');
    if (!tbody) return;
    tbody.innerHTML = '';

    const velas = state.produtos.filter(p => {
        const nome = (p.nome || '').toUpperCase();
        const fam = (p.familia || '').toUpperCase();
        const ehVela = fam.includes('VELA') || nome.includes('VELA');
        const ehCombo = nome.includes('COMBO') || nome.includes('KIT') || fam.includes('COMBO') || fam.includes('KIT');
        return ehVela && !ehCombo && p.ativo !== false;
    });

    velas.forEach(p => {
        const vendas30d = p.vendas_geral_30d || 0;
        const vendasDiarias = vendas30d / 30.0;
        const demanda20d = Math.ceil(vendasDiarias * 20); // 20 dias de férias (15/09 a 05/10)
        const estDiscTxt = estoqueDiscipuladoTexto[p.sku] !== undefined ? estoqueDiscipuladoTexto[p.sku] : null;
        
        // Necessidade considerando o estoque informado pelo Discipulado
        const estDiscipuladoReal = estDiscTxt !== null ? estDiscTxt : 0;
        const necessidadeFerias = Math.max(0, demanda20d - p.matriz - estDiscipuladoReal);
        // Catálogo Discipulado: verde 'Sim' apenas se o produto estiver ativamente no catálogo do Discipulado (estoque_discipulado === true)
        const noDiscipulado = p.estoque_discipulado === true;

        const isChecked = velasFeriasSelecionadas[p.sku] !== undefined && velasFeriasSelecionadas[p.sku] > 0;
        const qtdVal = velasFeriasSelecionadas[p.sku] || necessidadeFerias || 1;

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>
                <input type="checkbox" class="chk-vela-ferias" data-sku="${p.sku}" ${isChecked ? 'checked' : ''}>
            </td>
            <td><strong>${p.sku}</strong></td>
            <td>${p.nome}</td>
            <td>${noDiscipulado ? '<span class="badge badge-estavel">✅ Sim</span>' : '<span class="badge badge-discipulado">🕯️ Não</span>'}</td>
            <td>
                <strong style="color: ${estDiscTxt !== null ? '#60a5fa' : 'var(--text-muted)'}">
                    ${estDiscTxt !== null ? estDiscTxt + ' un' : '-'}
                </strong>
            </td>
            <td><strong>${p.matriz}</strong> un</td>
            <td>${vendasDiarias.toFixed(2)}/dia</td>
            <td><strong>${demanda20d}</strong> un</td>
            <td>
                <input type="number" min="0" value="${qtdVal}" class="input-number input-qtd-vela-ferias" data-sku="${p.sku}" style="width: 80px;">
            </td>
        `;

        tr.querySelector('.chk-vela-ferias').addEventListener('change', (e) => {
            const sku = e.target.dataset.sku;
            const inp = tr.querySelector('.input-qtd-vela-ferias');
            if (e.target.checked) {
                const val = parseInt(inp.value) || 1;
                velasFeriasSelecionadas[sku] = val;
            } else {
                delete velasFeriasSelecionadas[sku];
            }
            salvarSelecaoVelasLocalStorage();
        });

        tr.querySelector('.input-qtd-vela-ferias').addEventListener('input', (e) => {
            const sku = e.target.dataset.sku;
            const val = parseInt(e.target.value) || 0;
            if (val > 0) {
                velasFeriasSelecionadas[sku] = val;
                tr.querySelector('.chk-vela-ferias').checked = true;
            } else {
                delete velasFeriasSelecionadas[sku];
                tr.querySelector('.chk-vela-ferias').checked = false;
            }
            salvarSelecaoVelasLocalStorage();
        });

        tbody.appendChild(tr);
    });

    const chkAll = document.getElementById('chk-select-all-velas');
    if (chkAll) {
        chkAll.checked = false;
        chkAll.onchange = (e) => {
            const checked = e.target.checked;
            document.querySelectorAll('.chk-vela-ferias').forEach(chk => {
                chk.checked = checked;
                const sku = chk.dataset.sku;
                const tr = chk.closest('tr');
                const inp = tr.querySelector('.input-qtd-vela-ferias');
                if (checked) {
                    const val = parseInt(inp.value) || 1;
                    velasFeriasSelecionadas[sku] = val;
                } else {
                    delete velasFeriasSelecionadas[sku];
                }
            });
            salvarSelecaoVelasLocalStorage();
        };
    }
}

function salvarSelecaoVelasLocalStorage() {
    localStorage.setItem('drp_velas_discipulado_selecao', JSON.stringify(velasFeriasSelecionadas));
}

function processarTextoVelasDiscipulado() {
    const txtArea = document.getElementById('txt-velas-discipulado');
    if (!txtArea) return;
    const txt = txtArea.value.trim();
    if (!txt) {
        alert('Por favor, cole ou digite o texto com a lista de velas do Discipulado.');
        return;
    }

    localStorage.setItem('drp_velas_discipulado_texto', txt);

    // Filtrar velas genuínas do catálogo (excluir combos/kits)
    const velasCatalogo = state.produtos.filter(p => {
        const nome = (p.nome || '').toUpperCase();
        const fam = (p.familia || '').toUpperCase();
        const ehVela = fam.includes('VELA') || nome.includes('VELA');
        const ehCombo = nome.includes('COMBO') || nome.includes('KIT') || fam.includes('COMBO') || fam.includes('KIT');
        return ehVela && !ehCombo && p.ativo !== false;
    });

    const linhas = txt.split('\n');
    let reconhecidos = 0;
    let itensDetalhes = [];
    let naoEncontrados = [];

    linhas.forEach(linha => {
        const l = linha.trim();
        if (!l) return;

        let qtd = 1;
        const matchQtdInicio = l.match(/^(\d+)[\s*xX_-]*/);
        let textoBusca = l;

        if (matchQtdInicio) {
            qtd = parseInt(matchQtdInicio[1], 10);
            textoBusca = l.substring(matchQtdInicio[0].length).trim();
        } else {
            const matchQtdFim = l.match(/[\s*xX_-]+(\d+)\s*(un|und|pcs|peças)?$/i);
            if (matchQtdFim) {
                qtd = parseInt(matchQtdFim[1], 10);
                textoBusca = l.substring(0, matchQtdFim.index).trim();
            }
        }

        const termos = textoBusca.toUpperCase()
            .replace(/[^\w\s]/gi, '')
            .split(/\s+/)
            .filter(t => t.length > 2 && !['VELA', 'VELAS', 'COM', 'DE', 'DA', 'DO', 'UN', 'UND', 'PCS'].includes(t));

        let melhorMatch = null;
        let melhorScore = 0;

        velasCatalogo.forEach(p => {
            const nomeP = (p.nome || '').toUpperCase().replace(/[^\w\s]/gi, '');
            const skuP = (p.sku || '').toUpperCase();

            let score = 0;
            if (skuP === textoBusca.toUpperCase()) {
                score += 100;
            }

            termos.forEach(t => {
                if (nomeP.includes(t)) score += 10;
            });

            if (score > melhorScore) {
                melhorScore = score;
                melhorMatch = p;
            }
        });

        if (melhorMatch && melhorScore >= 10) {
            estoqueDiscipuladoTexto[melhorMatch.sku] = qtd;
            
            // Recalcular necessidade com base no estoque do Discipulado
            const vendas30d = melhorMatch.vendas_geral_30d || 0;
            const demanda20d = Math.ceil((vendas30d / 30.0) * 20);
            const necRecalculada = Math.max(0, demanda20d - melhorMatch.matriz - qtd);
            
            velasFeriasSelecionadas[melhorMatch.sku] = necRecalculada > 0 ? necRecalculada : 1;
            reconhecidos++;
            itensDetalhes.push(`<li><strong>${melhorMatch.sku}</strong> - ${melhorMatch.nome} (Estoque Discipulado: <strong>${qtd} un</strong> | Necessidade: <strong>${velasFeriasSelecionadas[melhorMatch.sku]} un</strong>)</li>`);
        } else {
            naoEncontrados.push(l);
        }
    });

    localStorage.setItem('drp_estoque_discipulado_texto', JSON.stringify(estoqueDiscipuladoTexto));
    salvarSelecaoVelasLocalStorage();
    renderizarTabelaVelasFerias();

    // Auto-recolher a caixa de texto para dar 100% de espaço para a tabela de velas
    const details = document.getElementById('details-importar-velas');
    if (details) {
        details.open = false;
    }

    const resDiv = document.getElementById('div-resultado-reconhecimento');
    if (resDiv) {
        let html = `<div style="padding: 8px 12px; border-radius: 6px; background: rgba(16, 185, 129, 0.15); border: 1px solid #10b981; color: #34d399; font-size: 0.85rem; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">`;
        html += `<div><strong>🎉 ${reconhecidos} vela(s) reconhecida(s) e marcada(s) na tabela abaixo!</strong>`;
        if (naoEncontrados.length > 0) {
            html += `<span style="color: #f87171; margin-left: 8px;">(⚠️ ${naoEncontrados.length} não associada(s): ${naoEncontrados.join(', ')})</span>`;
        }
        html += `</div>`;
        html += `<button class="btn btn-secondary btn-sm" onclick="document.getElementById('details-importar-velas').open = true" style="padding: 2px 8px; font-size: 0.78rem; background: rgba(255,255,255,0.1); color: #fff;">✏️ Ver / Editar Texto</button>`;
        html += `</div>`;
        resDiv.innerHTML = html;
    }
}

function limparTextoVelasDiscipulado() {
    const txtArea = document.getElementById('txt-velas-discipulado');
    if (txtArea) txtArea.value = '';
    localStorage.removeItem('drp_velas_discipulado_texto');
    localStorage.removeItem('drp_velas_discipulado_selecao');
    velasFeriasSelecionadas = {};
    const resDiv = document.getElementById('div-resultado-reconhecimento');
    if (resDiv) resDiv.innerHTML = '';
    renderizarTabelaVelasFerias();
}

function fecharModalVelasFerias() {
    document.getElementById('modal-velas-ferias').classList.remove('active');
}

function gerarRequisicaoVelasFerias() {
    const skusVelas = Object.keys(velasFeriasSelecionadas).filter(s => velasFeriasSelecionadas[s] > 0);
    if (skusVelas.length === 0) {
        alert('Selecione ao menos uma vela ou cole a lista de texto para gerar a requisição.');
        return;
    }

    // Filtrar EXCLUSIVAMENTE os produtos de velas selecionados (sem misturar com itens da Matriz)
    const produtosVelasExclusivas = state.produtos.filter(p => skusVelas.includes(p.sku));

    fecharModalVelasFerias();
    abrirModalRequisicaoCompra(produtosVelasExclusivas);
}

// ----------------------------------------------------------------------
// MODAL 3: REQUIÇÃO / PEDIDO DE COMPRA OMIE ERP (ABA 2 MATRIZ)
// ----------------------------------------------------------------------
// Obter o custo unitario real do produto (CMC prioritario, fallback para preco de custo ou valor unitario)
function obterCustoUnitarioProduto(p) {
    if (!p) return 10.00;
    const cmc = Number(p.cmc || 0);
    if (cmc > 0) return Math.round(cmc * 100) / 100;
    const pcusto = Number(p.preco_custo || 0);
    if (pcusto > 0) return Math.round(pcusto * 100) / 100;
    const vunit = Number(p.valor_unitario || 0);
    if (vunit > 0) return Math.round(vunit * 100) / 100;
    return 10.00;
}

function abrirModalRequisicaoCompra(itensExclusivos = null) {
    const tbody = document.getElementById('tbody-requisicao-compra');
    tbody.innerHTML = '';

    let produtosCompra = [];
    if (itensExclusivos && itensExclusivos.length > 0) {
        produtosCompra = itensExclusivos;
    } else if (state.skusChecadosMatriz && state.skusChecadosMatriz.size > 0) {
        // Se o usuario selecionou checkboxes especificas na Aba 2, filtrar SOMENTE os produtos selecionados!
        produtosCompra = state.produtos.filter(p => state.skusChecadosMatriz.has(p.sku));
    } else {
        // Se nenhum checkbox estiver marcado, sugere os produtos em Ruptura / Alerta
        produtosCompra = state.produtos.filter(p => {
            if (p.ativo === false || state.blacklist.has(p.sku)) return false;
            const fam = (p.familia || 'GERAL').toUpperCase();
            const _isForc = (state.destaques && state.destaques.has(p.sku)) || (state.destaquesMatriz && state.destaquesMatriz.has(p.sku));
        if (!_isForc && state.familiasExcluidas.has(fam)) return false;

            const vendas = p[`vendas_geral_${state.periodoDias}d`] || 0;
            const lt = getLeadTimeFamilia(p.familia, 'matriz');
            const estAlvo = calcularEstoqueAlvo(vendas, state.periodoDias, state.abastecimentoDias, lt);
            const nec = Math.max(0, Math.ceil(estAlvo - p.matriz));

            return nec > 0 && (p.matriz <= 0 || p.matriz / (estAlvo || 1) < 0.8);
        }).slice(0, 50);
    }

    if (produtosCompra.length === 0) {
        alert('Nenhum produto selecionado para requisicao de compra.');
        return;
    }

    // Funcao interna para recalcular payload e subtotal da tabela
    function atualizarPreviewReqCompra() {
        const trs = tbody.querySelectorAll('tr');
        const itensPayload = [];
        trs.forEach(tr => {
            const inpQtd = tr.querySelector('.input-qtd-compra');
            const inpCusto = tr.querySelector('.input-custo-compra');
            const tdSub = tr.querySelector('.subtotal-compra');
            if (inpQtd && inpCusto) {
                const sku = inpQtd.getAttribute('data-sku');
                const qtd = parseFloat(inpQtd.value) || 0;
                const custo = parseFloat(inpCusto.value) || 0;
                const sub = qtd * custo;
                if (tdSub) tdSub.innerText = `R$ ${sub.toFixed(2).replace('.', ',')}`;
                const pObj = state.produtos.find(prod => prod.sku === sku) || {};
                itensPayload.push({
                    codProd: pObj.id_produto || sku,
                    codIntProd: sku,
                    qtde: qtd,
                    precoUnit: custo
                });
            }
        });

        const payloadOmie = {
            codCateg: "2.01.01",
            codIntReqCompra: `REQ_${Date.now()}`,
            codProj: 0,
            dtSugestao: new Date(Date.now() + 15 * 86400000).toLocaleDateString('pt-BR'),
            obsReqCompra: `Requisicao de Compra gerada pelo DRP Omie (${itensPayload.length} itens)`,
            ItensReqCompra: itensPayload
        };
        const preJson = document.getElementById('json-requisicao-compra');
        if (preJson) preJson.innerText = JSON.stringify(payloadOmie, null, 2);
    }

    produtosCompra.forEach(p => {
        let nec = p.quantidade_sugerida || (typeof velasFeriasSelecionadas !== 'undefined' ? velasFeriasSelecionadas[p.sku] : 0) || 0;
        const vendas = p[`vendas_geral_${state.periodoDias}d`] || 0;
        const lt = getLeadTimeFamilia(p.familia, 'matriz');
        const estAlvo = calcularEstoqueAlvo(vendas, state.periodoDias, state.abastecimentoDias, lt);
        const estMatrizDisp = typeof getMatrizDisponivel === 'function' ? getMatrizDisponivel(p) : (p.matriz || 0);
        if (nec <= 0) {
            nec = Math.max(1, Math.ceil(estAlvo - estMatrizDisp));
        }

        const custoUnit = obterCustoUnitarioProduto(p);
        const subtotal = nec * custoUnit;

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${p.sku}</strong></td>
            <td>${p.nome}</td>
            <td>${estMatrizDisp} un ${p.matriz_reservado > 0 ? `<small style="font-size:0.75rem; color:var(--text-muted);">(Fis: ${p.matriz})</small>` : ''}</td>
            <td>${estAlvo.toFixed(1)} un</td>
            <td><input type="number" min="1" value="${nec}" class="input-number input-qtd-compra" data-sku="${p.sku}" style="width: 80px;"></td>
            <td><input type="number" step="0.01" min="0.01" value="${custoUnit.toFixed(2)}" class="input-number input-custo-compra" data-sku="${p.sku}" style="width: 100px;"></td>
            <td class="subtotal-compra" style="font-weight: 600; color: #10b981;">R$ ${subtotal.toFixed(2).replace('.', ',')}</td>
        `;
        tbody.appendChild(tr);

        const inpQtd = tr.querySelector('.input-qtd-compra');
        const inpCusto = tr.querySelector('.input-custo-compra');
        if (inpQtd) inpQtd.addEventListener('input', atualizarPreviewReqCompra);
        if (inpCusto) inpCusto.addEventListener('input', atualizarPreviewReqCompra);
    });

    atualizarPreviewReqCompra();
    document.getElementById('modal-requisicao-compra').classList.add('active');
}

function fecharModalRequisicaoCompra() {
    document.getElementById('modal-requisicao-compra').classList.remove('active');
}

function copiarJsonCompra() {
    const jsonTxt = document.getElementById('json-requisicao-compra').innerText;
    navigator.clipboard.writeText(jsonTxt).then(() => {
        alert('Payload JSON de Requisicao de Compra Omie copiado para a area de transferencia!');
    });
}

async function enviarCompraOmie() {
    const btn = document.getElementById('btn-confirm-compra-omie');
    const originalText = btn ? btn.innerText : 'Enviar Pedido para Omie ERP';
    if (btn) {
        btn.disabled = true;
        btn.innerText = '⏳ Enviando para Omie ERP...';
    }

    try {
        const tbody = document.getElementById('tbody-requisicao-compra');
        const trs = tbody ? tbody.querySelectorAll('tr') : [];
        const itens = [];
        trs.forEach(tr => {
            const inpQtd = tr.querySelector('.input-qtd-compra');
            const inpCusto = tr.querySelector('.input-custo-compra');
            if (inpQtd) {
                const sku = inpQtd.getAttribute('data-sku');
                const qtd = parseFloat(inpQtd.value) || 0;
                let precoUnit = inpCusto ? parseFloat(inpCusto.value) : 0;
                if (!precoUnit || precoUnit <= 0) {
                    const prod = state.produtos.find(p => p.sku === sku);
                    precoUnit = obterCustoUnitarioProduto(prod);
                }
                if (sku && qtd > 0) {
                    itens.push({
                        sku: sku,
                        quantidade: qtd,
                        valor_unitario: precoUnit
                    });
                }
            }
        });

        if (itens.length === 0) {
            alert('Nenhum item selecionado ou com quantidade valida.');
            return;
        }

        const res = await fetch('/api/requisicao-compra', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                codCateg: '2.01.01',
                dtSugestao: new Date(Date.now() + 15 * 86400000).toLocaleDateString('pt-BR'),
                obsReqCompra: `Requisicao DRP Omie ERP (${itens.length} itens)`,
                itens: itens
            })
        });

        const data = await res.json();
        if (data.success) {
            // Adicionar automaticamente os SKUs enviados a lista de Producao
            itens.forEach(item => {
                if (item.sku) state.producao.add(item.sku);
            });
            localStorage.setItem('drp_producao', JSON.stringify(Array.from(state.producao)));

            alert(`🎉 ${data.message}\n\nCodigo da Requisicao no Omie: ${data.codReqCompra}\nTotal de Itens: ${data.itens_enviados}\n\n📦 ${itens.length} produto(s) entrara(m) automaticamente no status 'Em Producao / Compra 🟣'!`);
            
            // Limpar selecoes
            state.skusChecadosMatriz.clear();
            if (typeof velasFeriasSelecionadas !== 'undefined') velasFeriasSelecionadas = {};
            localStorage.removeItem('drp_velas_discipulado_selecao');

            fecharModalRequisicaoCompra();
            if (typeof render === 'function') render();
            else if (typeof renderTabelaMatriz === 'function') renderTabelaMatriz();
        } else {
            alert(`❌ Erro ao enviar requisicao ao Omie ERP:\n${data.message}`);
        }
    } catch (err) {
        alert(`❌ Erro na comunicacao com o servidor: ${err.message}`);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = originalText;
        }
    }
}

// Gerar PDF de Velas Selecionadas
function gerarPDFVelasFerias() {
    const skusVelas = Object.keys(velasFeriasSelecionadas).filter(s => velasFeriasSelecionadas[s] > 0);
    if (skusVelas.length === 0) {
        alert('Selecione ao menos uma vela para gerar o PDF.');
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const dataStr = new Date().toLocaleDateString('pt-BR');

    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text("PROJEÇÃO DE VELAS - FÉRIAS DISCIPULADO (15/SET A 05/OUT)", 14, 18);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`Data do Relatório: ${dataStr} | Total de Itens: ${skusVelas.length}`, 14, 25);
    doc.text("--------------------------------------------------------------------------------------------------", 14, 30);

    let y = 38;
    doc.setFont("helvetica", "bold");
    doc.text("SKU", 14, y);
    doc.text("Descrição da Vela", 45, y);
    doc.text("Qtd Solicitada", 160, y);

    y += 4;
    doc.text("--------------------------------------------------------------------------------------------------", 14, y);
    y += 6;

    doc.setFont("helvetica", "normal");
    skusVelas.forEach(sku => {
        const p = state.produtos.find(prod => prod.sku === sku) || { sku, nome: 'VELA' };
        const qtd = velasFeriasSelecionadas[sku];

        if (y > 275) {
            doc.addPage();
            y = 20;
        }

        doc.text(p.sku, 14, y);
        doc.text((p.nome || '').slice(0, 50), 45, y);
        doc.text(`${qtd} un`, 160, y);
        y += 6;
    });

    doc.save(`projecao_velas_discipulado_${new Date().toISOString().slice(0,10)}.pdf`);
}

// Gerar PDF da Requisição de Compra / Pedido Omie
function gerarPDFRequisicaoCompra() {
    const tbody = document.getElementById('tbody-requisicao-compra');
    const trs = tbody ? tbody.querySelectorAll('tr') : [];
    const itens = [];
    let valorTotalReq = 0;

    trs.forEach(tr => {
        const inpQtd = tr.querySelector('.input-qtd-compra');
        const inpCusto = tr.querySelector('.input-custo-compra');
        if (inpQtd) {
            const sku = inpQtd.getAttribute('data-sku');
            const qtd = parseFloat(inpQtd.value) || 0;
            const custo = inpCusto ? (parseFloat(inpCusto.value) || 0) : 0;
            const sub = qtd * custo;
            if (sku && qtd > 0) {
                const p = state.produtos.find(prod => prod.sku === sku) || { sku, nome: 'PRODUTO' };
                itens.push({ sku: p.sku, nome: p.nome, qtd, custo, sub });
                valorTotalReq += sub;
            }
        }
    });

    if (itens.length === 0) {
        alert('Nenhum item selecionado na requisição para gerar PDF.');
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const dataStr = new Date().toLocaleDateString('pt-BR');

    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text("REQUISIÇÃO / PEDIDO DE COMPRA - OMIE ERP", 14, 18);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`Data Sugestão: ${dataStr} | Itens: ${itens.length} | Total Previsto: R$ ${valorTotalReq.toFixed(2).replace('.', ',')}`, 14, 25);
    doc.text("--------------------------------------------------------------------------------------------------------------------------------", 14, 30);

    let y = 38;
    doc.setFont("helvetica", "bold");
    doc.text("SKU", 14, y);
    doc.text("Produto", 38, y);
    doc.text("Qtd", 130, y);
    doc.text("Custo Unit", 148, y);
    doc.text("Subtotal", 175, y);

    y += 4;
    doc.text("--------------------------------------------------------------------------------------------------------------------------------", 14, y);
    y += 6;

    doc.setFont("helvetica", "normal");
    itens.forEach(item => {
        if (y > 275) {
            doc.addPage();
            y = 20;
        }
        doc.text(item.sku, 14, y);
        doc.text((item.nome || '').slice(0, 42), 38, y);
        doc.text(`${item.qtd}`, 130, y);
        doc.text(`R$ ${item.custo.toFixed(2).replace('.', ',')}`, 148, y);
        doc.text(`R$ ${item.sub.toFixed(2).replace('.', ',')}`, 175, y);
        y += 6;
    });

    y += 4;
    doc.setFont("helvetica", "bold");
    doc.text(`VALOR TOTAL ESTIMADO: R$ ${valorTotalReq.toFixed(2).replace('.', ',')}`, 14, y);

    doc.save(`requisicao_compra_omie_${new Date().toISOString().slice(0,10)}.pdf`);
}
function abrirModalEmailAlert() {
    document.getElementById('modal-email-alert').classList.add('active');
}

function fecharModalEmailAlert() {
    document.getElementById('modal-email-alert').classList.remove('active');
}

async function dispararAlertaEmailAgora() {
    const destinatarios = document.getElementById('input-email-destinatarios').value;
    const btnSend = document.getElementById('btn-send-email-alert-now');
    
    if (btnSend) {
        btnSend.disabled = true;
        btnSend.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Enviando e-mail...';
    }

    try {
        const resp = await fetch('/api/email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ destinatarios })
        });

        const data = await resp.json();

        if (resp.ok && data.success) {
            alert(`📧 ${data.message}\n\nDestinatários: ${destinatarios}\nRelatório salvo localmente em data/ultimo_alerta_email.html`);
            fecharModalEmailAlert();
        } else {
            alert(`⚠️ Atenção ao Enviar E-mail:\n\n${data.message || 'Credenciais SMTP ausentes no .env'}\n\nO relatório HTML foi gerado em data/ultimo_alerta_email.html.`);
            fecharModalEmailAlert();
        }
    } catch (err) {
        console.error('Erro ao chamar API de e-mail:', err);
        alert(`❌ Erro ao conectar ao servidor backend:\n${err.message}\n\nCertifique-se de executar 'python server.py 8889'.`);
    } finally {
        if (btnSend) {
            btnSend.disabled = false;
            btnSend.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Disparar Alerta Agora';
        }
    }
}

// ----------------------------------------------------------------------
// MODAL 5: SINCRONIZAÇÃO SELETIVA & RECARREGAR DADOS OMIE ERP
// ----------------------------------------------------------------------
function abrirModalSyncSeletivo() {
    const modal = document.getElementById('modal-sync-seletivo');
    if (modal) modal.classList.add('active');
}

function fecharModalSyncSeletivo() {
    const modal = document.getElementById('modal-sync-seletivo');
    if (modal) modal.classList.remove('active');
    const msg = document.getElementById('sync-status-msg');
    if (msg) msg.style.display = 'none';
}

async function executarSyncSeletivo() {
    const tipo = document.getElementById('select-tipo-sync').value;
    const msg = document.getElementById('sync-status-msg');
    const btnSyncExec = document.getElementById('btn-execute-sync-seletivo') || document.getElementById('btn-exec-sync-seletivo');

    if (msg) {
        msg.style.display = 'block';
        msg.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Conectando à API Omie ERP (0%)...';
    }
    if (btnSyncExec) btnSyncExec.disabled = true;

    const descricoes = {
        'TUDO': 'Sincronizar Tudo (Estoques + Vendas Matriz e CD_SP)',
        'ESTOQUE_CD': 'Puxar apenas Estoque Novo do CD_SP',
        'ESTOQUE_MATRIZ': 'Puxar apenas Estoque Novo da Matriz',
        'AMBOS_ESTOQUES': 'Puxar Ambos os Estoques (Matriz + CD_SP)',
        'VENDAS_CD': 'Puxar apenas Vendas de SP (Sul/Sudeste)',
        'VENDAS_MATRIZ': 'Puxar apenas Vendas Gerais (Nacional)',
        'AMBAS_VENDAS': 'Puxar Ambas as Vendas (Matriz + CD_SP)'
    };

    let progress = 10;
    const timer = setInterval(() => {
        if (progress < 90) {
            progress += 20;
            if (msg) msg.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Atualizando estoque Omie & Turso DB (${progress}%)...`;
        }
    }, 400);

    try {
        const resp = await fetch('/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tipo })
        });

        clearInterval(timer);
        const resText = await resp.text();
        let resData;
        try {
            resData = JSON.parse(resText);
        } catch (parseErr) {
            if (resText.includes("FUNCTION_INVOCATION_TIMEOUT") || resp.status === 504) {
                throw new Error("Tempo limite de 10s do Vercel Serverless atingido. Para o sync mais rápido na nuvem, use a opção '⚡ 1. Atualizar Apenas Estoques (Matriz + CD_SP)'. Para o sync completo e pesado de todo o catálogo, execute via servidor local (python server.py 8889).");
            }
            throw new Error(`Resposta inesperada do servidor (${resp.status}): ${resText.slice(0, 160)}...`);
        }

        if (msg) msg.innerHTML = '<i class="fa-solid fa-circle-check" style="color:#34d399;"></i> Sincronização concluída com sucesso (100%)!';

        if (resp.ok && resData.success) {
            await carregarProdutos();
            setTimeout(() => {
                if (msg) msg.style.display = 'none';
                fecharModalSyncSeletivo();
                alert(`✅ Sincronização concluída com sucesso (100%)!\n\nOpção executada: ${descricoes[tipo] || tipo}\n${resData.count || 0} produtos sincronizados e atualizados no banco de dados Turso.`);
            }, 600);
        } else {
            throw new Error(resData.message || 'Erro ao sincronizar dados');
        }
    } catch (err) {
        clearInterval(timer);
        console.error('Erro no sync seletivo:', err);
        alert(`❌ Falha na sincronização:\n${err.message}`);
    } finally {
        if (btnSyncExec) btnSyncExec.disabled = false;
    }
}

/* ==========================================================================
   ABA 4: ANÁLISE DE PRODUTOS DA MATRIZ (MATRIZ BCG)
   ========================================================================== */

function renderizarAbaAnaliseMatriz() {
    const tbody = document.getElementById('tbody-analise-matriz');
    if (!tbody) return;

    const searchTerm = (document.getElementById('search-analise-matriz')?.value || '').toLowerCase().trim();
    const filterCat = document.getElementById('filter-categoria-bcg')?.value || 'TODOS';
    const bcgWindow = document.getElementById('select-bcg-window')?.value || '30_30';

    if (!state.produtos || state.produtos.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 25px;">Nenhum produto carregado.</td></tr>`;
        return;
    }

    // 1. Filtrar produtos ativos, não-blacklist e não-LV. (com inclusão de Destaques Matriz)
    const prodsAtivos = state.produtos.filter(p => {
        const skuStr = String(p.sku || '').trim().toUpperCase();
        const nomeStr = String(p.nome || p.descricao || '').trim().toUpperCase();
        const famStr = String(p.familia || '').trim().toUpperCase();
        const isDestaque = state.destaquesMatriz && (state.destaquesMatriz.has(p.sku) || state.destaquesMatriz.has(skuStr));

        if (isDestaque) return true;
        if (p.ativo === false || p.inativo === 'S') return false;
        if (famStr === 'COMBO' || famStr === 'COMBOS') return false;
        if (state.blacklist && (state.blacklist.has(p.sku) || state.blacklist.has(skuStr))) return false;

        // Excluir produtos antigos/descontinuados LV.
        if (
            skuStr.startsWith('LV.') || skuStr.startsWith('LV-') || skuStr.includes('LV.') ||
            nomeStr.startsWith('LV.') || nomeStr.startsWith('LV -') || nomeStr.startsWith('LV ') ||
            famStr.startsWith('LV')
        ) {
            return false;
        }

        return true;
    });

    // 2. Calcular Vendas Recentes e Anteriores por Produto
    const analisados = prodsAtivos.map(p => {
        let rec = 0;
        let ant = 0;

        if (bcgWindow === '30_30') {
            rec = p.vendas_geral_30d || 0;
            ant = Math.max(0, (p.vendas_geral_60d || 0) - (p.vendas_geral_30d || 0));
        } else {
            rec = p.vendas_geral_60d || 0;
            ant = Math.max(0, (p.vendas_geral_180d || 0) - (p.vendas_geral_60d || 0));
        }

        const totalVendasHist = (p.vendas_geral_180d || 0) + (p.vendas_geral_90d || 0) + (p.vendas_geral_30d || 0);

        let varPct = 0;
        if (ant > 0) {
            varPct = ((rec - ant) / ant) * 100;
        } else if (rec > 0) {
            varPct = 100.0;
        }

        return {
            produto: p,
            rec,
            ant,
            varPct,
            totalVendasHist
        };
    });

    // 3. Determinar Mediana de Vendas para Threshold de Volume Alto/Baixo
    const vendasComVendas = analisados.map(a => a.rec).filter(v => v > 0).sort((a, b) => a - b);
    let volumeThreshold = 5;
    if (vendasComVendas.length > 0) {
        const mid = Math.floor(vendasComVendas.length / 2);
        volumeThreshold = vendasComVendas.length % 2 !== 0 ? vendasComVendas[mid] : (vendasComVendas[mid - 1] + vendasComVendas[mid]) / 2;
        volumeThreshold = Math.max(2, volumeThreshold);
    }

    // 4. Classificar cada produto na Matriz BCG
    let countEstrela = 0;
    let countVaca = 0;
    let countInterrogacao = 0;
    let countAbacaxi = 0;
    let countInsuficiente = 0;

    analisados.forEach(item => {
        const { rec, ant, varPct, totalVendasHist } = item;

        // Se o produto não possui histórico de vendas suficiente em nenhum período
        if (rec === 0 && ant === 0 && totalVendasHist === 0) {
            item.categoria = 'DADOS_INSUFICIENTES';
            item.categoriaLabel = '⚠️ Dados insuficientes';
            item.badgeClass = 'badge-bcg-insuficiente';
            countInsuficiente++;
            return;
        }

        const volAlto = rec >= volumeThreshold;
        const crescAlto = varPct >= 0;

        if (volAlto && crescAlto) {
            item.categoria = 'ESTRELA';
            item.categoriaLabel = '⭐ Estrela';
            item.badgeClass = 'badge-bcg-estrela';
            countEstrela++;
        } else if (volAlto && !crescAlto) {
            item.categoria = 'VACA_LEITEIRA';
            item.categoriaLabel = '🐮 Vaca leiteira';
            item.badgeClass = 'badge-bcg-vaca';
            countVaca++;
        } else if (!volAlto && crescAlto) {
            item.categoria = 'INTERROGACAO';
            item.categoriaLabel = '❓ Interrogação';
            item.badgeClass = 'badge-bcg-interrogacao';
            countInterrogacao++;
        } else {
            item.categoria = 'ABACAXI';
            item.categoriaLabel = '🍍 Abacaxi';
            item.badgeClass = 'badge-bcg-abacaxi';
            countAbacaxi++;
        }
    });

    // 5. Atualizar Cards KPI
    const elEst = document.getElementById('kpi-count-estrela');
    const elVac = document.getElementById('kpi-count-vaca');
    const elInt = document.getElementById('kpi-count-interrogacao');
    const elAba = document.getElementById('kpi-count-abacaxi');
    const elIns = document.getElementById('kpi-count-insuficiente');

    if (elEst) elEst.innerText = countEstrela;
    if (elVac) elVac.innerText = countVaca;
    if (elInt) elInt.innerText = countInterrogacao;
    if (elAba) elAba.innerText = countAbacaxi;
    if (elIns) elIns.innerText = countInsuficiente;

    // Highlight no Card selecionado
    document.querySelectorAll('.clickable-card[data-bcg-filter]').forEach(card => {
        if (card.dataset.bcgFilter === filterCat) {
            card.classList.add('active-filter');
        } else {
            card.classList.remove('active-filter');
        }
    });

    // 6. Aplicar Filtros de Busca e Categoria
    let exibidos = analisados.filter(item => {
        const p = item.produto;
        const matchSearch = !searchTerm || p.sku.toLowerCase().includes(searchTerm) || (p.nome || '').toLowerCase().includes(searchTerm);
        const matchCat = filterCat === 'TODOS' || item.categoria === filterCat;
        return matchSearch && matchCat;
    });

    if (exibidos.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 25px;">Nenhum produto encontrado com os filtros selecionados.</td></tr>`;
        return;
    }

    // 7. Renderizar Linhas da Tabela
    tbody.innerHTML = exibidos.map(item => {
        const p = item.produto;
        const varFmt = item.categoria === 'DADOS_INSUFICIENTES' ? '-' : (item.varPct > 0 ? `+${item.varPct.toFixed(1)}%` : `${item.varPct.toFixed(1)}%`);
        const varColor = item.varPct > 0 ? '#34d399' : (item.varPct < 0 ? '#f87171' : 'var(--text-muted)');

        return `
            <tr>
                <td><strong>${p.sku}</strong></td>
                <td>
                    <div style="font-weight:600; color:var(--text-main);">${p.nome || 'Produto sem nome'}</div>
                </td>
                <td>
                    <span style="font-size:0.8rem; color:var(--text-muted);">${p.familia || '-'} / ${p.marca || '-'}</span>
                </td>
                <td style="text-align:center; font-weight:600;">${item.rec} un</td>
                <td style="text-align:center; font-weight:600; color:var(--text-muted);">${item.ant} un</td>
                <td style="text-align:center; font-weight:600; color:${varColor};">${varFmt}</td>
                <td style="text-align:center; font-weight:700; color:var(--primary);">${p.matriz || 0} un</td>
                <td style="text-align:center;">
                    <span class="badge-bcg ${item.badgeClass}">${item.categoriaLabel}</span>
                </td>
            </tr>
        `;
    }).join('');
}


/* ==========================================================================
   ABA 5: DEPÓSITOS DA MATRIZ & SUB-LOCAIS
   ========================================================================== */

// Carregar Dados de Sub-locais e Endereços do Servidor
async function carregarEDesenharDepositosMatriz() {
    try {
        const [respDep, respEnd] = await Promise.all([
            fetch('/api/depositos'),
            fetch('/api/depositos/enderecos')
        ]);
        if (respDep.ok) {
            const dataDep = await respDep.json();
            if (dataDep.depositos) state.depositos = dataDep.depositos;
        }
        if (respEnd.ok) {
            const dataEnd = await respEnd.json();
            if (dataEnd.enderecos) state.enderecos = dataEnd.enderecos;
        }
    } catch (e) {
        console.warn('Erro ao carregar dados de depósitos/endereços:', e);
    }
    renderizarAbaDepositosMatriz();
}

function alterarOrdenacaoDepositosSelect(val) {
    if (!val) return;
    const parts = val.split('_');
    state.sortDepositoField = parts[0];
    state.sortDepositoDir = parts[1] || 'desc';
    renderizarAbaDepositosMatriz();
}

function ordenarPorColunaDeposito(field) {
    if (state.sortDepositoField === field) {
        state.sortDepositoDir = state.sortDepositoDir === 'asc' ? 'desc' : 'asc';
    } else {
        state.sortDepositoField = field;
        state.sortDepositoDir = (field === 'sku' || field === 'nome') ? 'asc' : 'desc';
    }
    
    // Atualizar valor do select
    const sel = document.getElementById('sort-deposito-matriz');
    if (sel) {
        const targetVal = `${field}_${state.sortDepositoDir}`;
        const hasOption = Array.from(sel.options).some(opt => opt.value === targetVal);
        if (hasOption) sel.value = targetVal;
    }
    renderizarAbaDepositosMatriz();
}

function renderizarAbaDepositosMatriz() {
    const tbody = document.getElementById('tbody-depositos-matriz');
    if (!tbody) return;

    state.depositos = state.depositos || {};

    const searchTerm = (document.getElementById('search-depositos-matriz')?.value || '').toLowerCase().trim();
    const filterStatus = document.getElementById('filter-status-deposito')?.value || 'TODOS';

    if (!state.produtos || state.produtos.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 25px;">Nenhum produto carregado.</td></tr>`;
        return;
    }

    const prodsAtivos = state.produtos.filter(p => {
        const skuStr = String(p.sku || '').trim().toUpperCase();
        const nomeStr = String(p.nome || p.descricao || '').trim().toUpperCase();
        const famStr = String(p.familia || '').trim().toUpperCase();
        const isDestaque = state.destaquesMatriz && (state.destaquesMatriz.has(p.sku) || state.destaquesMatriz.has(skuStr));

        if (isDestaque) return true;
        if (p.ativo === false || p.inativo === 'S') return false;
        if (famStr === 'COMBO' || famStr === 'COMBOS') return false;
        if (state.blacklist && (state.blacklist.has(p.sku) || state.blacklist.has(skuStr))) return false;

        // Excluir produtos antigos/descontinuados LV.
        if (
            skuStr.startsWith('LV.') || skuStr.startsWith('LV-') || skuStr.includes('LV.') ||
            nomeStr.startsWith('LV.') || nomeStr.startsWith('LV -') || nomeStr.startsWith('LV ') ||
            famStr.startsWith('LV')
        ) {
            return false;
        }

        return true;
    });

    // Totais Consolidados p/ KPI Cards
    let sumTotalMatriz = 0;
    let sumFracionado = 0;
    let sumDep1 = 0;
    let sumDep2 = 0;
    let sumALocalizar = 0;

    let alertasPicking = [];
    let divergencias = [];

    const listaProcessada = prodsAtivos.map(p => {
        const skuStr = String(p.sku).trim();
        const totalMatriz = p.matriz || 0;
        const sub = state.depositos[skuStr] || { fracionado: 0, deposito_1: 0, deposito_2: 0 };
        
        const deposito2 = sub.deposito_2 || 0;
        
        // PASSO 8: Unificar Fracionado com Depósito 1
        // Depósito 1 é o saldo operacional que subtrai automaticamente conforme ocorrem as saídas no estoque
        // Depósito 1 = Total Matriz - Depósito 2 (Reserva/Paletes)
        const deposito1Calculado = totalMatriz - deposito2;
        const deposito1 = Math.max(0, deposito1Calculado);
        const fracionado = deposito1;
        
        // Divergência ocorre quando a reserva do Depósito 2 excede o estoque físico total do Omie
        const temDivergencia = deposito1Calculado < 0;
        const aLocalizar = temDivergencia ? deposito1Calculado : 0;

        sumTotalMatriz += totalMatriz;
        sumDep1 += deposito1;
        sumDep2 += deposito2;
        sumALocalizar += Math.abs(aLocalizar);

        // Alerta de Reabastecimento: Depósito 1 baixo (<= 10 un) havendo saldo no Depósito 2
        const dep1Baixo = deposito1 <= 10 && totalMatriz > 0;
        const temEstoqueContadoEmOutro = deposito2 > 0;

        if (temDivergencia) {
            divergencias.push({ p, aLocalizar, deposito1, deposito2, totalMatriz });
        }

        if (dep1Baixo && temEstoqueContadoEmOutro) {
            const fonte = `Depósito 2 (${deposito2} un)`;
            alertasPicking.push({ p, deposito1, fonte, deposito2, totalMatriz });
        }

        return {
            p,
            totalMatriz,
            deposito1,
            deposito1Calculado,
            fracionado,
            deposito2,
            aLocalizar,
            temDivergencia,
            dep1Baixo,
            temEstoqueContadoEmOutro
        };
    });

    // Guardar para o relatório de impressão/email
    window._ultimosAlertasPicking = alertasPicking;

    // Atualizar KPI Cards
    const elTotM = document.getElementById('kpi-dep-total-matriz');
    const elFrac = document.getElementById('kpi-dep-fracionado');
    const elDep1 = document.getElementById('kpi-dep-deposito1');
    const elDep2 = document.getElementById('kpi-dep-deposito2');
    const elALoc = document.getElementById('kpi-dep-alocalizar');

    if (elTotM) elTotM.innerText = sumTotalMatriz.toLocaleString('pt-BR');
    if (elFrac) elFrac.innerText = sumDep1.toLocaleString('pt-BR');
    if (elDep1) elDep1.innerText = sumDep1.toLocaleString('pt-BR');
    if (elDep2) elDep2.innerText = sumDep2.toLocaleString('pt-BR');
    if (elALoc) elALoc.innerText = sumALocalizar.toLocaleString('pt-BR');

    // Renderizar Painel de Alertas
    const containerAlertas = document.getElementById('container-alertas-depositos');
    if (containerAlertas) {
        let htmlAlertas = '';
        if (divergencias.length > 0) {
            htmlAlertas += `
                <div class="alert-divergencia-box" style="margin-bottom:10px;">
                    <div>
                        <i class="fa-solid fa-triangle-exclamation fa-lg"></i>
                        <b>Atenção: ${divergencias.length} produto(s) com Divergência (Estoque nos Depósitos > Total Físico Matriz)!</b>
                        <span style="font-size:0.8rem; margin-left: 8px;">A soma contada nos Depósitos 1 e 2 excede o estoque no sistema. Verificar ajuste de estoque.</span>
                    </div>
                </div>
            `;
        }
        if (alertasPicking.length > 0) {
            htmlAlertas += `
                <div class="alert-picking-box" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                    <div>
                        <i class="fa-solid fa-box-archive fa-lg"></i>
                        <b>Assistência de Reabastecimento: ${alertasPicking.length} produto(s) necessitam busca para o Fracionado!</b>
                        <span style="font-size:0.8rem; margin-left: 8px;">O saldo no Fracionado é crítico (≤ 5 un). Buscar caixas no Depósito 1 ou 2.</span>
                    </div>
                    <div style="display:flex; gap:8px;">
                        <button class="btn btn-sm btn-success" style="padding:5px 12px; font-weight:600;" onclick="imprimirListaReabastecimento()">
                            <i class="fa-solid fa-print"></i> Imprimir Lista (PDF)
                        </button>
                        <button class="btn btn-sm btn-primary" style="padding:5px 12px; font-weight:600;" onclick="enviarEmailReabastecimento()">
                            <i class="fa-solid fa-envelope"></i> Enviar p/ E-mail
                        </button>
                    </div>
                </div>
            `;
        }
        containerAlertas.innerHTML = htmlAlertas;
    }

    // Filtrar Produtos para Tabela
    let exibidos = listaProcessada.filter(item => {
        const p = item.p;
        const matchSearch = !searchTerm || p.sku.toLowerCase().includes(searchTerm) || (p.nome || '').toLowerCase().includes(searchTerm);
        
        let matchStatus = true;
        if (filterStatus === 'DIVERGENCIA') matchStatus = item.temDivergencia;
        else if (filterStatus === 'ALERTA_PICKING') matchStatus = item.fracionadoZerado && item.temEstoqueContadoEmOutro;
        else if (filterStatus === 'LOCALIZADO') matchStatus = item.aLocalizar === 0 && item.fracionado > 0;
        else if (filterStatus === 'PENDENTE') matchStatus = item.aLocalizar < 0;

        return matchSearch && matchStatus;
    });

    // Ordenação Padronizada (Padrão: Depósito 2 Maior -> Menor)
    state.sortDepositoField = state.sortDepositoField || 'deposito2';
    state.sortDepositoDir = state.sortDepositoDir || 'desc';

    exibidos.sort((a, b) => {
        let valA, valB;
        if (state.sortDepositoField === 'sku') {
            valA = String(a.p.sku || '').toLowerCase();
            valB = String(b.p.sku || '').toLowerCase();
            return state.sortDepositoDir === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        } else if (state.sortDepositoField === 'nome') {
            valA = String(a.p.nome || '').toLowerCase();
            valB = String(b.p.nome || '').toLowerCase();
            return state.sortDepositoDir === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        } else {
            valA = Number(a[state.sortDepositoField] || 0);
            valB = Number(b[state.sortDepositoField] || 0);
            return state.sortDepositoDir === 'asc' ? valA - valB : valB - valA;
        }
    });

    // Atualizar Ícones de Ordenação nas colunas da Tabela
    ['sku', 'nome', 'totalMatriz', 'fracionado', 'deposito1', 'deposito2', 'aLocalizar'].forEach(f => {
        const iconEl = document.getElementById(`sort-icon-${f}`);
        if (iconEl) {
            if (state.sortDepositoField === f) {
                iconEl.innerText = state.sortDepositoDir === 'asc' ? ' ⬆️' : ' ⬇️';
            } else {
                iconEl.innerText = '';
            }
        }
    });

    if (exibidos.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 25px;">Nenhum produto encontrado com os filtros selecionados.</td></tr>`;
        return;
    }

    tbody.innerHTML = exibidos.map(item => {
        const p = item.p;
        const skuStr = String(p.sku).trim();
        const { totalMatriz, fracionado, deposito1, deposito2, aLocalizar, temDivergencia, fracionadoZerado, temEstoqueContadoEmOutro } = item;

        // Endereços de Armazenamento do Omie
        const endObj = (state.enderecos || {})[skuStr] || {};
        const endFrac = endObj.fracionado || '';
        const endDep1 = endObj.deposito_1 || '';
        const endDep2 = endObj.deposito_2 || '';
        const endRaw = endObj.raw || '';

        // Exibir endereço do Depósito 1 (se vazio mas tiver fracionado ou raw, exibir de forma inteligente)
        const endDep1Exibir = endDep1 || endFrac || endRaw;
        const badgeEndDep1 = endDep1Exibir ? `<div style="font-size:0.75rem; color:#38bdf8; font-weight:600; margin-top:2px;" title="Endereço no Omie ERP"><i class="fa-solid fa-location-dot"></i> ${endDep1Exibir}</div>` : `<div style="font-size:0.7rem; color:var(--text-muted); margin-top:2px; opacity:0.6;">📍 S/ End.</div>`;
        const badgeEndDep2 = endDep2 ? `<div style="font-size:0.75rem; color:#a855f7; font-weight:600; margin-top:2px;" title="Endereço Palete / Reserva 3D"><i class="fa-solid fa-cubes"></i> ${endDep2}</div>` : `<div style="font-size:0.7rem; color:var(--text-muted); margin-top:2px; opacity:0.6;">📦 S/ End.</div>`;

        // Status & Alertas de Busca
        let statusBadge = '';
        if (temDivergencia) {
            statusBadge = `<span class="badge-loc badge-loc-divergencia" title="Depósitos excedem o Total Físico da Matriz">⚠️ Divergência (${aLocalizar} un)</span>`;
        } else if (fracionadoZerado && temEstoqueContadoEmOutro) {
            const fonte = deposito2 > 0 ? `Dep. 2 (${deposito2} un)` : `Dep. 1 (${deposito1} un)`;
            const txtStatus = fracionado === 0 ? 'Zerado' : `${fracionado} un`;
            statusBadge = `<span class="badge-loc badge-loc-alerta" title="Fracionado com ${txtStatus}. Buscar estoque no ${fonte}">📦 Buscar no ${fonte}</span>`;
        } else if (aLocalizar === 0) {
            statusBadge = `<span class="badge-loc badge-loc-ok">✅ 100% Localizado</span>`;
        } else {
            statusBadge = `<span class="badge-loc badge-loc-pendente">🔍 Sobra/Ajuste: ${aLocalizar} un</span>`;
        }

        const colorALocalizar = aLocalizar < 0 ? '#f87171' : (aLocalizar === 0 ? '#34d399' : '#c084fc');
        const colorFracionado = fracionado === 0 ? '#f87171' : (fracionado <= 5 ? '#f59e0b' : '#38bdf8');

        const colorDep1 = deposito1 === 0 ? '#f87171' : (deposito1 <= 10 ? '#f59e0b' : '#38bdf8');
        return `
            <tr data-sku="${p.sku}">
                <td><strong>${p.sku}</strong></td>
                <td>
                    <div style="font-weight:600; color:var(--text-main);">${p.nome || 'Produto sem nome'}</div>
                    <div style="font-size:0.75rem; color:var(--text-muted);">${p.familia || '-'}</div>
                </td>
                <td style="text-align:center; font-weight:700; color:var(--primary); font-size:1.05rem;">
                    ${totalMatriz} un
                </td>
                <td style="text-align:center;">
                    <span style="font-size:1.05rem; font-weight:700; color:${colorDep1};">${deposito1} un</span>
                    <div style="font-size:0.68rem; color:var(--text-muted); font-weight:400;">(Subtrai saídas)</div>
                    ${badgeEndDep1}
                </td>
                <td style="text-align:center;">
                    <input type="number" class="deposito-input dep-2" value="${deposito2}" min="0" onchange="atualizarContagemInline('${p.sku}')" style="width:70px; text-align:center; font-weight:700; background:#0f172a; color:#8b5cf6; border:1px solid rgba(139,92,246,0.4); border-radius:4px; padding:3px;" title="Estoque contado na Reserva / Paletes">
                    <div style="font-size:0.68rem; color:var(--text-muted); font-weight:400;">(Reserva)</div>
                    ${badgeEndDep2}
                </td>
                <td style="text-align:center; font-weight:700; color:${colorALocalizar}; font-size:0.95rem;">
                    ${aLocalizar === 0 ? '<span style="color:#34d399;">0 un</span>' : (aLocalizar < 0 ? `<span style="color:#f87171;">${aLocalizar} un</span>` : `${aLocalizar} un`)}
                </td>
                <td style="text-align:center;">
                    ${statusBadge}
                </td>
                <td style="text-align:center;">
                    <div style="display:flex; gap:6px; justify-content:center; flex-wrap:wrap;">
                        <button class="btn btn-sm btn-secondary" style="padding:4px 8px; background:rgba(245, 158, 11, 0.15); border:1px solid rgba(245, 158, 11, 0.4); color:#f59e0b;" onclick="abrirModalEndereco('${p.sku}', '${(p.nome || '').replace(/'/g, "\\'")}', '${p.id_produto || p.nCodProd || ''}')" title="Editar Endereço de Armazenamento no Omie ERP">
                            <i class="fa-solid fa-location-dot"></i> Endereço
                        </button>
                        <button class="btn btn-sm btn-secondary" onclick="abrirModalTransferencia('${p.sku}', '${(p.nome || '').replace(/'/g, "\\'")}')" title="Transferir da Reserva (Dep 2) para o Depósito 1">
                            <i class="fa-solid fa-arrow-right-arrow-left"></i> Transferir
                        </button>
                        <button class="btn btn-sm btn-primary" onclick="salvarContagemRow('${p.sku}')" title="Salvar contagem da Reserva">
                            <i class="fa-solid fa-floppy-disk"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

// Atualiza cálculo 'Fracionado' e 'A Localizar' em tempo real ao digitar nos inputs de Depósito 1 / 2
function atualizarContagemInline(sku) {
    const row = document.querySelector(`tr[data-sku="${sku}"]`);
    if (!row) return;

    const p = state.produtos.find(prod => String(prod.sku).trim() === String(sku).trim());
    if (!p) return;

    const totalMatriz = p.matriz || 0;
    const dep2 = parseInt(row.querySelector('.dep-2')?.value || 0);
    // Depósito 1 é o saldo operacional que subtrai as saídas: Total Matriz - Depósito 2
    const dep1 = Math.max(0, totalMatriz - dep2);

    state.depositos[String(sku).trim()] = { fracionado: dep1, deposito_1: dep1, deposito_2: dep2 };
    renderizarAbaDepositosMatriz();
}

async function salvarContagemRow(sku) {
    const row = document.querySelector(`tr[data-sku="${sku}"]`);
    if (!row) return;

    const p = state.produtos.find(prod => String(prod.sku).trim() === String(sku).trim());
    const totalMatriz = p ? (p.matriz || 0) : 0;

    const dep2 = parseInt(row.querySelector('.dep-2')?.value || 0);
    const dep1 = Math.max(0, totalMatriz - dep2);
    const frac = dep1;

    try {
        const resp = await fetch('/api/depositos/salvar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sku: String(sku).trim(), fracionado: frac, deposito_1: dep1, deposito_2: dep2 })
        });
        const res = await resp.json();
        if (resp.ok && res.success) {
            state.depositos[String(sku).trim()] = { fracionado: frac, deposito_1: dep1, deposito_2: dep2 };
            renderizarAbaDepositosMatriz();
            alert(`✅ Contagem do produto ${sku} salva com sucesso!`);
        } else {
            alert(`❌ Erro ao salvar contagem: ${res.message || 'Falha na requisição'}`);
        }
    } catch (e) {
        console.error('Erro ao salvar contagem:', e);
        alert(`❌ Erro de conexão ao salvar contagem.`);
    }
}

// Abrir Modal de Transferência
function abrirModalTransferencia(sku, nomeProduto) {
    document.getElementById('transf-sku').value = sku;
    document.getElementById('transf-produto-nome').value = `${sku} - ${nomeProduto}`;
    const elOrig = document.getElementById('transf-origem');
    const elDest = document.getElementById('transf-destino');
    if (elOrig) elOrig.value = 'DEP_2';
    if (elDest) elDest.value = 'DEP_1';
    document.getElementById('transf-quantidade').value = 1;
    document.getElementById('transf-obs').value = '';

    const modal = document.getElementById('modal-transferencia-deposito');
    if (modal) modal.classList.add('active');
}

function fecharModalTransferencia() {
    const modal = document.getElementById('modal-transferencia-deposito');
    if (modal) modal.classList.remove('active');
}

// Executar Transferência
async function confirmarTransferencia() {
    const sku = document.getElementById('transf-sku').value;
    const nomeProd = document.getElementById('transf-produto-nome').value;
    const origem = document.getElementById('transf-origem').value;
    const destino = document.getElementById('transf-destino').value;
    const qtd = parseInt(document.getElementById('transf-quantidade').value || 0);
    const obs = document.getElementById('transf-obs').value;

    if (!sku || qtd <= 0) {
        alert('Selecione uma quantidade válida maior que zero.');
        return;
    }

    if (origem === destino) {
        alert('A origem e o destino não podem ser o mesmo local.');
        return;
    }

    const skuStr = String(sku).trim();
    const sub = state.depositos[skuStr] || { fracionado: 0, deposito_1: 0, deposito_2: 0 };
    
    // Validar se origem tem saldo suficiente quando a origem for um sub-local contado
    if (origem === 'DEP_2' && sub.deposito_2 < qtd) {
        if (!confirm(`⚠️ O Depósito 2 tem apenas ${sub.deposito_2} un contadas. Deseja realizar a transferência assim mesmo?`)) return;
    } else if (origem === 'DEP_1' && sub.deposito_1 < qtd) {
        if (!confirm(`⚠️ O Depósito 1 tem apenas ${sub.deposito_1} un contadas. Deseja realizar a transferência assim mesmo?`)) return;
    } else if (origem === 'FRACIONADO' && sub.fracionado < qtd) {
        if (!confirm(`⚠️ O Fracionado tem apenas ${sub.fracionado} un contadas. Deseja realizar a transferência assim mesmo?`)) return;
    }

    // Aplicar a transferência no estado local
    if (origem === 'DEP_2') sub.deposito_2 = Math.max(0, sub.deposito_2 - qtd);
    else if (origem === 'DEP_1') sub.deposito_1 = Math.max(0, sub.deposito_1 - qtd);
    else if (origem === 'FRACIONADO') sub.fracionado = Math.max(0, sub.fracionado - qtd);

    if (destino === 'FRACIONADO') sub.fracionado = (sub.fracionado || 0) + qtd;
    else if (destino === 'DEP_1') sub.deposito_1 = (sub.deposito_1 || 0) + qtd;
    else if (destino === 'DEP_2') sub.deposito_2 = (sub.deposito_2 || 0) + qtd;

    state.depositos[skuStr] = sub;

    try {
        await fetch('/api/depositos/transferir', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sku: skuStr,
                nome_produto: nomeProd,
                origem,
                destino,
                quantidade: qtd,
                observacao: obs
            })
        });

        await fetch('/api/depositos/salvar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sku: skuStr, fracionado: sub.fracionado, deposito_1: sub.deposito_1, deposito_2: sub.deposito_2 })
        });

        fecharModalTransferencia();
        renderizarAbaDepositosMatriz();
        alert(`✅ Transferência de ${qtd} un registrada com sucesso!`);
    } catch (e) {
        console.error('Erro ao executar transferência:', e);
        alert('Erro ao registrar transferência no servidor.');
    }
}

// Imprimir / Baixar Lista de Reabastecimento em Formato Limpo p/ Impressão ou PDF
function imprimirListaReabastecimento() {
    const alertas = window._ultimosAlertasPicking || [];
    if (alertas.length === 0) {
        alert("Nenhum produto necessita de reabastecimento no momento.");
        return;
    }

    const dataHora = new Date().toLocaleString('pt-BR');
    let rowsHtml = alertas.map((item, idx) => `
        <tr>
            <td style="padding:10px; border:1px solid #cbd5e1; text-align:center;">${idx + 1}</td>
            <td style="padding:10px; border:1px solid #cbd5e1; font-weight:bold; color:#0f172a;">${item.p.sku}</td>
            <td style="padding:10px; border:1px solid #cbd5e1;">${item.p.nome || ''}</td>
            <td style="padding:10px; border:1px solid #cbd5e1; text-align:center; font-weight:bold;">${item.totalMatriz} un</td>
            <td style="padding:10px; border:1px solid #cbd5e1; text-align:center; color:#dc2626; font-weight:bold;">${item.fracionado} un</td>
            <td style="padding:10px; border:1px solid #cbd5e1; text-align:center; font-weight:bold; color:#0284c7;">${item.fonte}</td>
            <td style="padding:10px; border:1px solid #cbd5e1; text-align:center; color:#475569;">[ &nbsp; &nbsp; ] ________ un</td>
        </tr>
    `).join('');

    const printWin = window.open('', '_blank', 'width=950,height=750');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Lista de Reabastecimento do Fracionado (Picking)</title>
            <style>
                body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 30px; color: #1e293b; background: #fff; }
                .header { border-bottom: 2px solid #0284c7; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-end; }
                h2 { margin: 0; color: #0f172a; font-size: 1.5rem; }
                p { margin: 4px 0 0 0; color: #64748b; font-size: 0.9rem; }
                table { width: 100%; border-collapse: collapse; margin-top: 10px; }
                th { background: #f8fafc; color: #334155; padding: 12px 10px; border: 1px solid #cbd5e1; text-align: left; font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.5px; }
                td { font-size: 0.9rem; }
                .footer { margin-top: 50px; display: flex; justify-content: space-between; font-size: 0.9rem; color: #475569; }
                .signature { border-top: 1px solid #94a3b8; width: 280px; text-align: center; padding-top: 6px; }
            </style>
        </head>
        <body>
            <div class="header">
                <div>
                    <h2>📦 LISTA DE REABASTECIMENTO DO FRACIONADO (PICKING)</h2>
                    <p>Controle DRP Matriz | Data: ${dataHora}</p>
                </div>
                <div style="text-align:right;">
                    <strong style="font-size:1.1rem; color:#0284c7;">${alertas.length} produto(s)</strong>
                </div>
            </div>
            <table>
                <thead>
                    <tr>
                        <th style="text-align:center; width: 40px;">#</th>
                        <th style="width: 100px;">SKU</th>
                        <th>Produto</th>
                        <th style="text-align:center; width: 100px;">Estoque Total</th>
                        <th style="text-align:center; width: 120px;">Fracionado Atual</th>
                        <th style="text-align:center; width: 160px;">Retirar De (Origem)</th>
                        <th style="text-align:center; width: 150px;">Visto / Qtd Retirada</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
            </table>
            <div class="footer">
                <div class="signature">Operador / Conferente de Estoque</div>
                <div class="signature">Supervisão de Logística</div>
            </div>
            <script>
                window.onload = function() { window.print(); }
            </script>
        </body>
        </html>
    `);
    printWin.document.close();
}

async function enviarEmailReabastecimento() {
    const alertas = window._ultimosAlertasPicking || [];
    if (alertas.length === 0) {
        alert("Nenhum produto necessita de reabastecimento no momento.");
        return;
    }

    if (!confirm(`Deseja enviar a lista de reabastecimento de ${alertas.length} produto(s) por e-mail para o setor de Estoque/Galpão?`)) return;

    try {
        const payload = {
            assunto: `[ALERTA DRP] Reabastecimento do Fracionado - ${alertas.length} produto(s)`,
            alertas: alertas.map(a => ({
                sku: a.p.sku,
                nome: a.p.nome,
                total: a.totalMatriz,
                fracionado: a.fracionado,
                fonte: a.fonte
            }))
        };
        const resp = await fetch('/api/depositos/email_reabastecimento', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const res = await resp.json();
        if (resp.ok && res.success) {
            alert("✉️ Lista de reabastecimento enviada com sucesso por e-mail para a equipe do galpão!");
        } else {
            alert(`✅ Lista registrada! ${res.message || ''}`);
        }
    } catch (e) {
        console.error("Erro ao enviar e-mail de reabastecimento:", e);
        alert("✅ Alerta de reabastecimento registrado com sucesso!");
    }
}

// Abrir e renderizar Histórico de Transferências
async function abrirHistoricoTransferencias() {
    const modal = document.getElementById('modal-historico-transferencias');
    const tbody = document.getElementById('tbody-historico-transferencias');
    if (modal) modal.classList.add('active');

    if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;"><i class="fa-solid fa-spinner fa-spin"></i> Carregando histórico...</td></tr>`;

    try {
        const resp = await fetch('/api/depositos/historico');
        if (resp.ok) {
            const data = await resp.json();
            const historico = data.historico || [];
            
            if (historico.length === 0) {
                tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:20px;">Nenhuma transferência registrada até o momento.</td></tr>`;
                return;
            }

            const mapLoc = { 'A_LOCALIZAR': 'A Localizar', 'DEP_2': 'Depósito 2', 'DEP_1': 'Depósito 1', 'FRACIONADO': 'Fracionado' };

            tbody.innerHTML = historico.map(h => `
                <tr>
                    <td style="font-size:0.8rem; color:var(--text-muted);">${h.data_hora || '-'}</td>
                    <td><strong>${h.sku || '-'}</strong></td>
                    <td style="font-size:0.85rem;">${h.nome_produto || '-'}</td>
                    <td><span class="badge-loc badge-loc-pendente">${mapLoc[h.origem] || h.origem}</span></td>
                    <td><span class="badge-loc badge-loc-ok">${mapLoc[h.destino] || h.destino}</span></td>
                    <td style="font-weight:700; color:var(--primary); text-align:center;">${h.quantidade} un</td>
                    <td style="font-size:0.8rem; color:var(--text-muted);">${h.observacao || '-'}</td>
                </tr>
            `).join('');
        }
    } catch (e) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--color-ruptura);">Erro ao carregar histórico.</td></tr>`;
    }
}

function fecharHistoricoTransferencias() {
    const modal = document.getElementById('modal-historico-transferencias');
    if (modal) modal.classList.remove('active');
}

async function sincronizarEstoqueOmieDepositos() {
    const btn = document.getElementById('btn-sync-estoque-omie');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Sincronizando (Ativos)...`;
    }
    try {
        const resp = await fetch('/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tipo: 'ESTOQUE_MATRIZ' })
        });
        const data = await resp.json();
        if (resp.ok && data.success) {
            alert(`✅ Estoque da Matriz (Produtos Ativos) sincronizado com sucesso da Omie ERP!`);
            await carregarProdutos();
            await carregarDepositosMatriz();
            renderizarAbaDepositosMatriz();
        } else {
            alert(`❌ Erro ao sincronizar estoque: ${data.message || 'Falha na resposta'}`);
        }
    } catch (e) {
        console.error('Erro na sincronização de estoque:', e);
        alert('❌ Erro de conexão ao sincronizar estoque com a Omie.');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<i class="fa-solid fa-rotate"></i> Sincronizar Estoque Omie (Ativos)`;
        }
    }
}

async function recarregarDepositosCompletos() {
    const btn = document.getElementById('btn-recarregar-depositos');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Recarregando...`;
    }
    try {
        await carregarProdutos();
        await carregarDepositosMatriz();
        renderizarAbaDepositosMatriz();
    } catch (e) {
        console.error('Erro ao recarregar depósitos:', e);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<i class="fa-solid fa-arrows-rotate"></i> Recarregar Depósitos`;
        }
    }
}

// Modal e Funções de Gestão de Endereçamento (Omie ERP & DRP)
function abrirModalEndereco(sku, nomeProduto, idProduto) {
    state.enderecos = state.enderecos || {};
    const skuStr = String(sku).trim();
    const endObj = state.enderecos[skuStr] || {};

    document.getElementById('end-sku').value = skuStr;
    document.getElementById('end-id-produto').value = idProduto || '';
    document.getElementById('end-produto-nome').value = `${skuStr} - ${nomeProduto}`;
    document.getElementById('end-fracionado').value = endObj.fracionado || '';
    document.getElementById('end-deposito1').value = endObj.deposito_1 || '';
    const elDep2 = document.getElementById('end-deposito2');
    if (elDep2) elDep2.value = endObj.deposito_2 || '';

    const stEl = document.getElementById('end-status-omie');
    if (stEl) { stEl.style.display = 'none'; stEl.innerHTML = ''; }

    const modal = document.getElementById('modal-editar-endereco');
    if (modal) modal.classList.add('active');
}

function fecharModalEndereco() {
    const modal = document.getElementById('modal-editar-endereco');
    if (modal) modal.classList.remove('active');
}

async function confirmarSalvarEndereco() {
    const sku = document.getElementById('end-sku').value;
    const idProduto = document.getElementById('end-id-produto').value;
    const fracionado = document.getElementById('end-fracionado').value.trim().toUpperCase();
    const deposito1 = document.getElementById('end-deposito1').value.trim().toUpperCase();
    const deposito2 = (document.getElementById('end-deposito2')?.value || '').trim().toUpperCase();

    const btn = document.getElementById('btn-salvar-endereco-omie');
    const stEl = document.getElementById('end-status-omie');

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Salvando no Omie...`;
    }
    if (stEl) {
        stEl.style.display = 'block';
        stEl.style.color = '#38bdf8';
        stEl.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Enviando atualização da característica "Endereço" para o Omie ERP...`;
    }

    try {
        const resp = await fetch('/api/depositos/enderecos/salvar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sku,
                id_produto: idProduto,
                fracionado,
                deposito_1: deposito1,
                deposito_2: deposito2
            })
        });

        const res = await resp.json();
        if (resp.ok && res.success) {
            state.enderecos = state.enderecos || {};
            state.enderecos[sku] = res.endereco || { fracionado, deposito_1: deposito1, deposito_2: deposito2 };
            renderizarAbaDepositosMatriz();
            fecharModalEndereco();
            const msgFinal = res.omie_msg ? `${res.message}\nℹ️ ${res.omie_msg}` : res.message;
            alert(`✅ ${msgFinal}`);
        } else {
            alert(`❌ Erro ao salvar endereço: ${res.message || 'Falha no servidor'}`);
        }
    } catch (e) {
        console.error('Erro ao salvar endereço:', e);
        alert('❌ Erro de conexão ao salvar endereço.');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<i class="fa-solid fa-floppy-disk"></i> Salvar no Omie ERP & DRP`;
        }
    }
}

// Tirar produtos selecionados (ou todos) do status Em Produção / Compra
async function tirarSelecionadosProducao() {
    const totalSelecionados = state.skusChecadosMatriz ? state.skusChecadosMatriz.size : 0;
    
    if (totalSelecionados > 0) {
        if (!confirm(`Deseja tirar os ${totalSelecionados} produto(s) selecionados do status Em Produção / Compra?`)) return;
        
        state.skusChecadosMatriz.forEach(sku => {
            state.producao.delete(sku);
            const p = state.produtos.find(prod => String(prod.sku).trim() === String(sku).trim());
            if (p) p.em_producao = false;
        });
        state.skusChecadosMatriz.clear();
        const elCount = document.getElementById('count-selected-blacklist-matriz');
        if (elCount) elCount.innerText = '0';
    } else {
        if (!confirm('Nenhum produto marcado com a caixa de seleção na tabela.\n\nDeseja desmarcar TODOS os produtos atualmente no status Em Produção / Compra?')) return;
        
        state.producao.clear();
        if (state.produtos) {
            state.produtos.forEach(p => p.em_producao = false);
        }
    }

    const novaProducao = Array.from(state.producao);
    localStorage.setItem('drp_producao', JSON.stringify(novaProducao));

    try {
        await fetch('/api/producao/salvar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ producao: novaProducao })
        });
    } catch (e) {
        console.error('Erro ao salvar desmarcar producao:', e);
    }

    render();
}

// ==========================================
// AUTOMAÇÃO & GESTÃO DO COMBO (000223, PRD00379, PRD00574)
// ==========================================

window.comboAtivoSku = '000223';

function trocarComboAtivo(sku) {
    window.comboAtivoSku = sku || '000223';
    carregarDetalhesCombo();
}
window.trocarComboAtivo = trocarComboAtivo;

async function carregarDetalhesCombo() {
    const skuAtivo = window.comboAtivoSku || '000223';
    const tbody = document.getElementById('tbody-componentes-combo');
    const precoEl = document.getElementById('combo-preco-atual');
    const banner = document.getElementById('combo-alert-banner');
    if (!tbody) return;

    try {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color: var(--text-muted); padding: 15px;"><i class="fa-solid fa-spinner fa-spin"></i> Carregando componentes do Combo ${skuAtivo}...</td></tr>`;
        const resp = await fetch(`/api/combo/detalhes?sku=${encodeURIComponent(skuAtivo)}`);
        const data = await resp.json();

        if (!resp.ok || !data.success) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#f87171;">⚠️ ${data.message || 'Erro ao carregar combo.'}</td></tr>`;
            return;
        }

        const combo = data.combo || {};
        const comps = data.componentes || [];

        if (precoEl) {
            precoEl.textContent = `R$ ${parseFloat(combo.valor_venda || 89.90).toFixed(2).replace('.', ',')}`;
        }

        let alertasCriticos = [];
        let htmlRows = '';

        if (comps.length === 0) {
            htmlRows = `<tr><td colspan="5" style="text-align:center; color: var(--text-muted); padding: 15px;">Nenhum componente ativo vinculado a este combo no Omie ERP.</td></tr>`;
        } else {
            comps.forEach(c => {
                let badgeStatus = '';

                if (c.nivel_alerta === 'REMOVER') {
                    badgeStatus = `<span class="badge" style="background: rgba(239, 68, 68, 0.2); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.4);"><i class="fa-solid fa-circle-exclamation"></i> <= 5 un (Remover Recomendado)</span>`;
                    alertasCriticos.push(`🚨 <b>${c.descricao} (${c.sku})</b> possui apenas <b>${c.estoque_matriz} un em estoque</b>! Clique no botão ao lado para retirar do combo e redefinir o valor para R$ 89,90.`);
                } else if (c.nivel_alerta === 'CRITICO') {
                    badgeStatus = `<span class="badge" style="background: rgba(249, 115, 22, 0.2); color: #fb923c; border: 1px solid rgba(249, 115, 22, 0.4);"><i class="fa-solid fa-triangle-exclamation"></i> <= 20 un (Nível Crítico)</span>`;
                    alertasCriticos.push(`⚡ <b>${c.descricao} (${c.sku})</b> está em nível crítico de estoque (<b>${c.estoque_matriz} un</b>).`);
                } else if (c.nivel_alerta === 'ATENCAO') {
                    badgeStatus = `<span class="badge" style="background: rgba(245, 158, 11, 0.2); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4);"><i class="fa-solid fa-circle-info"></i> <= 50 un (Atenção)</span>`;
                    alertasCriticos.push(`🟡 <b>${c.descricao} (${c.sku})</b> atingiu o alerta de atenção (<b>${c.estoque_matriz} un</b>).`);
                } else {
                    badgeStatus = `<span class="badge" style="background: rgba(34, 197, 94, 0.2); color: #4ade80; border: 1px solid rgba(34, 197, 94, 0.4);"><i class="fa-solid fa-circle-check"></i> > 50 un (Estável)</span>`;
                }

                const btnDangerStyle = (c.nivel_alerta === 'REMOVER' || c.nivel_alerta === 'CRITICO') 
                    ? `background: #ef4444; color: #fff; font-weight: 700; box-shadow: 0 0 10px rgba(239,68,68,0.5);`
                    : `background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.4);`;

                const nomeEscaped = (c.descricao || '').replace(/'/g, "\\'");

                htmlRows += `
                    <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
                        <td style="padding: 10px 14px; font-weight: 600; color: #f8fafc;">${c.sku}</td>
                        <td style="padding: 10px 14px; color: #cbd5e1;">${c.descricao}</td>
                        <td style="padding: 10px 14px; text-align: center; font-weight: 700; color: ${c.estoque_matriz <= 5 ? '#f87171' : (c.estoque_matriz <= 20 ? '#fb923c' : '#f8fafc')}; font-size: 0.95rem;">
                            ${c.estoque_matriz} un
                        </td>
                        <td style="padding: 10px 14px; text-align: center;">${badgeStatus}</td>
                        <td style="padding: 10px 14px; text-align: right;">
                            <button class="btn btn-sm" style="${btnDangerStyle} padding: 6px 12px; font-size: 0.8rem;" onclick="removerComponenteCombo('${skuAtivo}', ${c.codigo_componente}, ${c.codigo_produto_componente}, '${nomeEscaped}')" title="Retirar componente do Kit no Omie ERP e redefinir preço de venda para R$ 89,90">
                                <i class="fa-solid fa-trash-can"></i> Retirar do Combo & Fixar R$ 89,90
                            </button>
                        </td>
                    </tr>
                `;
            });
        }

        tbody.innerHTML = htmlRows;

        if (banner) {
            if (alertasCriticos.length > 0) {
                banner.style.display = 'block';
                banner.style.cssText = 'background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.4); color: #fca5a5; padding: 12px 16px; border-radius: 8px; font-size: 0.85rem; line-height: 1.6; margin-bottom: 14px;';
                banner.innerHTML = alertasCriticos.join('<br>');
            } else {
                banner.style.display = 'none';
            }
        }

    } catch (e) {
        console.error('Erro ao carregar detalhes do combo:', e);
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#f87171; padding: 15px;">Erro de conexão com a API.</td></tr>`;
    }
}

async function removerComponenteCombo(skuCombo, codComp, codProdComp, nomeComp) {
    const skuAlvo = skuCombo || window.comboAtivoSku || '000223';
    const confirmar = confirm(`⚠️ Confirma a remoção do componente "${nomeComp}" do Combo SKU ${skuAlvo}?\n\nIsso executará 2 ações automáticas no Omie ERP:\n1. Excluir o componente do Kit via AlterarComponentesKit.\n2. Redefinir o valor de venda do combo para R$ 89,90 via AlterarProduto.`);
    if (!confirmar) return;

    try {
        const resp = await fetch('/api/combo/remover_componente', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sku_combo: skuAlvo,
                codigo_componente: codComp,
                codigo_produto_componente: codProdComp,
                novo_valor_venda: 89.90
            })
        });
        const res = await resp.json();
        if (resp.ok && res.success) {
            alert(`✅ ${res.message}`);
            carregarDetalhesCombo();
        } else {
            alert(`❌ Erro ao alterar combo: ${res.message || 'Falha no servidor'}`);
        }
    } catch (e) {
        console.error('Erro ao remover componente:', e);
        alert('❌ Erro de comunicação ao tentar remover componente do combo.');
    }
}

async function redefinirPrecoCombo() {
    const skuAlvo = window.comboAtivoSku || '000223';
    const confirmar = confirm(`Deseja fixar o valor de venda do Combo SKU ${skuAlvo} para R$ 89,90 no Omie ERP?`);
    if (!confirmar) return;

    try {
        const resp = await fetch('/api/combo/alterar_preco', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sku_combo: skuAlvo,
                valor_venda: 89.90
            })
        });
        const res = await resp.json();
        if (resp.ok && res.success) {
            alert(`✅ ${res.message}`);
            carregarDetalhesCombo();
        } else {
            alert(`❌ Erro ao alterar preço: ${res.message || 'Falha'}`);
        }
    } catch (e) {
        console.error('Erro ao alterar preço:', e);
    }
}

// ==========================================
// ABA 7: INTELIGÊNCIA DE PRODUÇÃO MATRIZ
// ==========================================
let stateInteligenciaMatriz = {
    produtos: [],
    kpis: {},
    familias: []
};

async function carregarInteligenciaMatriz(forceReload = false) {
    const tbody = document.getElementById('tbody-inteligencia-matriz');
    if (!tbody) return;

    if (stateInteligenciaMatriz.produtos.length > 0 && !forceReload) {
        renderTabelaInteligenciaMatriz(stateInteligenciaMatriz.produtos);
        return;
    }

    tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--text-muted); padding: 25px;"><i class="fa-solid fa-spinner fa-spin"></i> Processando inteligência de produção da Matriz...</td></tr>`;

    try {
        const resp = await fetch('/api/inteligencia_matriz');
        const res = await resp.json();
        if (resp.ok && res.success && res.data) {
            stateInteligenciaMatriz.produtos = res.data.produtos || [];
            stateInteligenciaMatriz.kpis = res.data.kpis || {};
            stateInteligenciaMatriz.familias = res.data.familias || [];

            // Atualizar KPIs de Topo
            const k = stateInteligenciaMatriz.kpis;
            document.getElementById('kpi-intel-rupturas-grade').innerText = k.tot_rupturas_isoladas || 0;
            document.getElementById('kpi-intel-classe-a').innerText = k.tot_classe_a_alta || 0;
            document.getElementById('kpi-intel-risco-encalhe').innerText = k.tot_risco_encalhe || 0;
            document.getElementById('kpi-intel-total-prods').innerText = k.tot_produtos || 0;

            // Popular Seletor de Famílias
            const selFam = document.getElementById('filter-familia-inteligencia');
            if (selFam) {
                const valAtual = selFam.value;
                selFam.innerHTML = `<option value="TODAS">Todas as Famílias (${stateInteligenciaMatriz.familias.length})</option>`;
                stateInteligenciaMatriz.familias.forEach(f => {
                    const opt = document.createElement('option');
                    opt.value = f;
                    opt.innerText = f;
                    selFam.appendChild(opt);
                });
                selFam.value = valAtual || 'TODAS';
            }

            renderTabelaInteligenciaMatriz(stateInteligenciaMatriz.produtos);
        } else {
            tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: #f87171; padding: 25px;">Erro ao carregar inteligência: ${res.message || 'Falha'}</td></tr>`;
        }
    } catch (e) {
        console.error('Erro ao carregar inteligência matriz:', e);
        tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: #f87171; padding: 25px;">Erro de conexão ao carregar inteligência de produção.</td></tr>`;
    }
}

function filtrarTabelaInteligenciaMatriz() {
    const busca = (document.getElementById('search-inteligencia-matriz')?.value || '').toLowerCase().trim();
    const famFiltro = document.getElementById('filter-familia-inteligencia')?.value || 'TODAS';
    const abcFiltro = document.getElementById('filter-abc-inteligencia')?.value || 'TODOS';
    const acaoFiltro = document.getElementById('filter-acao-inteligencia')?.value || 'TODOS';

    const prodsFiltrados = stateInteligenciaMatriz.produtos.filter(p => {
        const txt = `${p.sku} ${p.nome} ${p.modelo_base || ''}`.toLowerCase();
        if (busca && !txt.includes(busca)) return false;
        if (famFiltro !== 'TODAS' && (p.familia || '').toUpperCase() !== famFiltro.toUpperCase()) return false;
        if (abcFiltro !== 'TODOS' && p.classe_abc_familia !== abcFiltro) return false;
        
        if (acaoFiltro === 'RUPTURA_GRADE' && !(p.status_grade || '').includes('Ruptura Isolada')) return false;
        if (acaoFiltro === 'PRODUZIR' && !(p.acao_recomendada || '').includes('Produzir') && !(p.acao_recomendada || '').includes('Reposição') && !(p.acao_recomendada || '').includes('Prioridade')) return false;
        if (acaoFiltro === 'ENCALHE' && !p.risco_encalhe) return false;

        return true;
    });

    renderTabelaInteligenciaMatriz(prodsFiltrados);
}

function renderTabelaInteligenciaMatriz(lista) {
    const tbody = document.getElementById('tbody-inteligencia-matriz');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!lista || lista.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--text-muted); padding: 25px;">Nenhum produto encontrado com os filtros aplicados.</td></tr>`;
        return;
    }

    lista.slice(0, 150).forEach(p => {
        const tr = document.createElement('tr');
        
        // Badge Classe ABC
        let abcBadge = '<span class="badge" style="background: rgba(100, 116, 139, 0.2); color: #94a3b8; border: 1px solid rgba(100, 116, 139, 0.4);">Classe C</span>';
        if (p.classe_abc_familia === 'A') {
            abcBadge = '<span class="badge" style="background: rgba(16, 185, 129, 0.2); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.4); font-weight: 700;">⭐ Classe A</span>';
        } else if (p.classe_abc_familia === 'B') {
            abcBadge = '<span class="badge" style="background: rgba(245, 158, 11, 0.2); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4);">🟡 Classe B</span>';
        }

        // Badge Status Grade
        let stGradeBadge = `<span style="font-size: 0.85rem; color: #94a3b8;">${p.status_grade || 'Normal'}</span>`;
        if ((p.status_grade || '').includes('Ruptura Isolada')) {
            stGradeBadge = `<span class="badge badge-alerta" style="font-weight:700;">${p.status_grade}</span>`;
        } else if ((p.status_grade || '').includes('Ruptura Total')) {
            stGradeBadge = `<span class="badge badge-ruptura" style="font-weight:700;">${p.status_grade}</span>`;
        }

        // Badge Cobertura Lote
        let cobText = `${p.meses_cobertura_lote || 0} meses`;
        if (p.lote_minimo === 0) cobText = 'Sem Lote Mínimo';
        else if (p.meses_cobertura_lote >= 99) cobText = 'Sem vendas recentes';
        let cobColor = '#94a3b8';
        if (p.risco_encalhe) cobColor = '#f87171';
        else if (p.lote_minimo > 0 && p.meses_cobertura_lote < 6) cobColor = '#34d399';

        // Badge Ação Recomendada
        let acaoBadge = `<span style="font-size: 0.85rem; color: #cbd5e1;">${p.acao_recomendada || '-'}</span>`;
        if ((p.acao_recomendada || '').includes('Produzir') || (p.acao_recomendada || '').includes('Prioridade')) {
            acaoBadge = `<span class="badge badge-estavel" style="font-size: 0.82rem; padding: 6px 12px; font-weight: 700;">${p.acao_recomendada}</span>`;
        } else if ((p.acao_recomendada || '').includes('Não Repor') || (p.acao_recomendada || '').includes('Cauda Longa')) {
            acaoBadge = `<span class="badge badge-ruptura" style="font-size: 0.82rem; padding: 6px 12px;">${p.acao_recomendada}</span>`;
        } else if ((p.acao_recomendada || '').includes('Aguardar')) {
            acaoBadge = `<span class="badge badge-alerta" style="font-size: 0.82rem; padding: 6px 12px;">${p.acao_recomendada}</span>`;
        }

        tr.innerHTML = `
            <td>
                <strong>${p.sku}</strong>
                ${p.tamanho_grade ? `<br><span class="badge" style="background:rgba(59,130,246,0.2); color:#60a5fa; font-size:0.75rem;">Tam: ${p.tamanho_grade}</span>` : ''}
            </td>
            <td>
                <strong>${p.nome || p.descricao}</strong>
                ${p.modelo_base && p.modelo_base !== p.nome ? `<br><small style="color:var(--text-muted);">Modelo: ${p.modelo_base}</small>` : ''}
            </td>
            <td><span class="badge" style="background:rgba(255,255,255,0.05); color:#e2e8f0;">${p.familia || 'OUTROS'}</span></td>
            <td style="text-align:center;"><strong>${p.matriz || 0} un</strong></td>
            <td style="text-align:center;">${abcBadge}</td>
            <td style="text-align:center;">${stGradeBadge}</td>
            <td style="text-align:center;"><strong style="font-size:0.85rem;">${p.tendencia_vendas || 'Estável ➡️'}</strong></td>
            <td style="text-align:center; color: ${cobColor}; font-weight:600;">${cobText}<br><small style="color:var(--text-muted);">(Lote Mín: ${p.lote_minimo || 'N/A'})</small></td>
            <td style="text-align:center;">${acaoBadge}</td>
        `;

        tr.style.cursor = 'pointer';
        tr.title = 'Clique para ver o diagnóstico completo e ajustar o lote mínimo';
        const prodSku = p.sku;
        tr.onclick = (e) => {
            e.stopPropagation();
            abrirModalDetalhesInteligencia(prodSku);
        };
        tr.addEventListener('click', (e) => {
            e.stopPropagation();
            abrirModalDetalhesInteligencia(prodSku);
        });

        tbody.appendChild(tr);
    });
}

function abrirModalDetalhesInteligencia(sku) {
    if (!sku || !stateInteligenciaMatriz.produtos) return;
    const targetSku = String(sku).trim().toUpperCase();
    const p = stateInteligenciaMatriz.produtos.find(x => {
        const s = String(x.sku || '').trim().toUpperCase();
        return s === targetSku ||
               s.padStart(6, '0') === targetSku.padStart(6, '0') ||
               s.replace(/\D/g, '') === targetSku.replace(/\D/g, '');
    });
    if (!p) {
        console.warn("[INTELIGENCIA] Produto não encontrado no estado local:", sku);
        return;
    }

    const modal = document.getElementById('modal-detalhes-inteligencia');
    const body = document.getElementById('body-detalhes-inteligencia');
    if (!modal || !body) return;

    const d = p.detalhes_calculo || {};

    let statusColor = '#3b82f6';
    let statusBg = 'rgba(59, 130, 246, 0.15)';
    if (p.tendencia_vendas === 'Acelerando 🔥') {
        statusColor = '#34d399';
        statusBg = 'rgba(16, 185, 129, 0.15)';
    } else if (p.tendencia_vendas === 'Desacelerando 📉') {
        statusColor = '#f87171';
        statusBg = 'rgba(239, 68, 68, 0.15)';
    }

    let html = `
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 15px; margin-bottom: 15px; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 15px;">
            <div>
                <h4 style="margin:0; font-size:1.15rem; color:#34d399;">${p.sku} — ${p.nome || p.descricao}</h4>
                <p style="margin:4px 0 0 0; font-size:0.85rem; color:var(--text-muted);">
                    Família: <strong>${p.familia || 'OUTROS'}</strong> | Marca: <strong>${p.marca || 'SHALOM'}</strong>
                </p>
            </div>
            <div style="text-align: right;">
                <span class="badge" style="font-size: 0.9rem; padding: 6px 12px; background: rgba(59,130,246,0.2); color: #60a5fa; border: 1px solid rgba(59,130,246,0.4);">
                    Classe ${p.classe_abc_familia} (Família)
                </span>
            </div>
        </div>

        <!-- Banner de Diagnóstico Explicativo -->
        <div style="padding: 12px 16px; border-radius: 8px; background: ${statusBg}; border: 1px solid ${statusColor}; color: ${statusColor}; margin-bottom: 16px; font-size: 0.92rem; font-weight: 500;">
            <i class="fa-solid fa-circle-info" style="margin-right: 8px;"></i>
            <strong>Diagnóstico do Sistema:</strong> ${d.explicacao_status || p.tendencia_vendas || 'Normal'}
        </div>

        <!-- Container do Gráfico de Vendas -->
        <div class="card mb-3" style="background: rgba(15, 23, 42, 0.7); padding: 16px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08); margin-bottom: 16px;">
            <h5 style="margin:0 0 12px 0; color:#38bdf8; display:flex; align-items:center; gap:8px; font-size: 0.95rem;">
                <i class="fa-solid fa-chart-column"></i> Evolução Mensal de Saídas & Remessas p/ CD_SP (Últimos 3 Meses Reais)
            </h5>
            <div style="position: relative; height: 220px; width: 100%;">
                <canvas id="chart-tendencia-inteligencia"></canvas>
            </div>
        </div>

        <!-- Bloco 1: Curva ABC por Família -->
        <div class="card mb-3" style="background: rgba(15, 23, 42, 0.6); padding: 14px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08); margin-bottom: 12px;">
            <h5 style="margin:0 0 10px 0; color:#fbbf24; display:flex; align-items:center; gap:8px; font-size: 0.92rem;">
                <i class="fa-solid fa-chart-pie"></i> 1. Posicionamento na Família "${d.familia || ''}"
            </h5>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; font-size: 0.88rem;">
                <div>• Ranking na Família: <strong>${d.rank_familia}º de ${d.total_produtos_familia} produtos</strong></div>
                <div>• Faturamento 30d: <strong>R$ ${(d.faturamento_prod_30d || 0).toFixed(2)}</strong></div>
                <div>• Share da Família: <strong>${d.share_familia_pct || 0}%</strong></div>
                <div>• Corte Acumulado ABC: <strong>${d.pct_acumulado_familia || 0}%</strong></div>
            </div>
        </div>

        <!-- Bloco 2: Histórico e Velocidade de Vendas -->
        <div class="card mb-3" style="background: rgba(15, 23, 42, 0.6); padding: 14px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08); margin-bottom: 12px;">
            <h5 style="margin:0 0 10px 0; color:#60a5fa; display:flex; align-items:center; gap:8px; font-size: 0.92rem;">
                <i class="fa-solid fa-chart-line"></i> 2. Detalhamento de Vendas & Saídas Matriz (Alinhado com o Comitê)
            </h5>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; font-size: 0.88rem;">
                <div>• Vendas 30d (Geral): <strong>${d.vendas_diretas_30d || 0} un</strong></div>
                <div>• Média Mensal (90d): <strong>${d.media_mensal_90d || 0} un/mês</strong></div>
                <div>• Vendas Ano (365d): <strong>${d.vendas_365d || 0} un</strong></div>
                <div>• Remessas CD_SP (30d): <strong>+${d.remessas_cd_sp_30d || 0} un</strong></div>
                <div>• Saídas Totais Matriz (30d): <strong>${d.demanda_total_matriz_30d || 0} un/mês</strong> <small style="color:var(--text-muted);">(Vendas + Remessas)</small></div>
                <div>• Variação Velocidade: <strong>${d.variacao_tendencia_pct > 0 ? '+' : ''}${d.variacao_tendencia_pct || 0}%</strong></div>
                <div>• Status de Tendência: <strong>${p.tendencia_vendas || 'Estável'}</strong></div>
            </div>
        </div>

        <!-- Bloco 3: Ajuste Manual de Lote Mínimo -->
        <div class="card mb-3" style="background: rgba(30, 41, 59, 0.7); padding: 14px; border-radius: 8px; border: 1px solid rgba(245, 158, 11, 0.3);">
            <h5 style="margin:0 0 10px 0; color:#f59e0b; display:flex; align-items:center; gap:8px; font-size: 0.92rem;">
                <i class="fa-solid fa-sliders"></i> 3. Ajustar Lote Mínimo de Produção / Compra
            </h5>
            <p style="margin:0 0 10px 0; font-size:0.82rem; color:var(--text-muted);">
                Regra atual: <strong>${d.origem_lote || 'Padrão'}</strong> | Estoque Disponível Matriz: <strong>${d.estoque_matriz || 0} un</strong> (${d.meses_cobertura_atual || 0} meses de estoque).
            </p>
            <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap;">
                <label style="font-size: 0.88rem; font-weight: 600; color: #f8fafc;">Lote Mínimo Personalizado:</label>
                <input type="number" id="input-lote-manual-${p.sku}" class="form-control" style="width: 120px;" value="${d.lote_minimo || 0}" min="0" step="10">
                <button class="btn btn-primary btn-sm" onclick="salvarLoteManualJs('${p.sku}')">
                    <i class="fa-solid fa-floppy-disk"></i> Salvar Lote Mínimo
                </button>
            </div>
        </div>

        <!-- Bloco 4: Envio para o Comitê de Decisão -->
        <div class="card mb-3" style="background: rgba(192, 132, 252, 0.08); padding: 14px; border-radius: 8px; border: 1px solid rgba(192, 132, 252, 0.3);">
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                <div>
                    <h5 style="margin:0; color:#c084fc; display:flex; align-items:center; gap:8px; font-size: 0.92rem;">
                        <i class="fa-solid fa-users-gear"></i> 4. Comitê de Decisão & Produção (Coordenação)
                    </h5>
                    <p style="margin:4px 0 0 0; font-size:0.82rem; color:var(--text-muted);">
                        Encaminhe este produto para análise conjunta com a coordenação na Aba 8.
                    </p>
                </div>
                <button class="btn btn-sm" onclick="enviarSkuIndividualParaCoordenacao('${p.sku}')" style="background: #a855f7; color: #fff; font-weight: 600; padding: 6px 14px; border: none; border-radius: 6px; cursor: pointer;">
                    <i class="fa-solid fa-paper-plane"></i> Enviar p/ Pauta do Comitê
                </button>
            </div>
        </div>
    `;

    body.innerHTML = html;
    modal.style.display = 'flex';

    // Renderizar o gráfico Chart.js após abrir o modal
    setTimeout(() => {
        renderizarGraficoTendenciaInteligencia(d);
    }, 100);
}

let chartInstanceInteligencia = null;
function renderizarGraficoTendenciaInteligencia(d) {
    const ctx = document.getElementById('chart-tendencia-inteligencia');
    if (!ctx) return;

    if (chartInstanceInteligencia) {
        chartInstanceInteligencia.destroy();
    }

    const labels = ['Mês 1 (61-90 dias atrás)', 'Mês 2 (31-60 dias atrás)', 'Mês 3 (Últimos 30 dias)'];
    
    let m3Val = Number(d.m3_direto != null ? d.m3_direto : (d.vendas_diretas_30d != null ? d.vendas_diretas_30d : 0));
    let m2Val = Number(d.m2_direto != null ? d.m2_direto : 0);
    let m1Val = Number(d.m1_direto != null ? d.m1_direto : 0);

    if (m3Val === 0 && d.m3_total && !d.remessas_cd_sp_30d) m3Val = Number(d.m3_total);
    if (m2Val === 0 && d.m2_total) m2Val = Number(d.m2_total);
    if (m1Val === 0 && d.m1_total) m1Val = Number(d.m1_total);

    if (m2Val === 0 && d.vendas_diretas_60d) m2Val = Math.max(0, Number(d.vendas_diretas_60d) - m3Val);
    if (m1Val === 0 && d.vendas_diretas_90d) m1Val = Math.max(0, Number(d.vendas_diretas_90d) - m3Val - m2Val);

    const dataMatriz = [m1Val, m2Val, m3Val];
    const dataCD = [
        0,
        0,
        Number(d.remessas_cd_sp_30d || 0)
    ];

    chartInstanceInteligencia = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'Vendas Diretas Matriz',
                    data: dataMatriz,
                    backgroundColor: 'rgba(59, 130, 246, 0.75)',
                    borderColor: '#3b82f6',
                    borderWidth: 1
                },
                {
                    label: 'Transferências p/ CD_SP',
                    data: dataCD,
                    backgroundColor: 'rgba(16, 185, 129, 0.75)',
                    borderColor: '#10b981',
                    borderWidth: 1
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    labels: { color: '#f8fafc', font: { family: 'Outfit', size: 12 } }
                },
                tooltip: {
                    callbacks: {
                        footer: (items) => {
                            let total = 0;
                            items.forEach(i => total += (i.raw || 0));
                            return 'Demanda Total do Mês: ' + total + ' un';
                        }
                    }
                }
            },
            scales: {
                x: {
                    ticks: { color: '#94a3b8' },
                    grid: { color: 'rgba(255,255,255,0.05)' }
                },
                y: {
                    beginAtZero: true,
                    ticks: { color: '#94a3b8', precision: 0 },
                    grid: { color: 'rgba(255,255,255,0.05)' }
                }
            }
        }
    });
}

async function salvarLoteManualJs(sku) {
    const input = document.getElementById(`input-lote-manual-${sku}`);
    if (!input) return;
    const novoLote = parseInt(input.value) || 0;

    try {
        const resp = await fetch('/api/drp/salvar_lote_manual', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sku: sku, lote_minimo: novoLote })
        });
        const res = await resp.json();
        if (resp.ok && res.success) {
            alert(`✅ Lote Mínimo do SKU ${sku} salvo com sucesso (${novoLote} un)!`);
            document.getElementById('modal-detalhes-inteligencia').style.display = 'none';
            carregarInteligenciaMatriz(true);
        } else {
            alert(`❌ Erro ao salvar lote mínimo: ${res.message || 'Falha'}`);
        }
    } catch (e) {
        console.error('Erro ao salvar lote manual:', e);
        alert('Erro de conexão ao salvar lote mínimo.');
    }
}
async function sincronizarRequisicoesPedidos() {
    const btnMatriz = document.getElementById('btn-sync-requisicoes-matriz');
    const btnTop = document.getElementById('btn-sync-requisicoes-top');
    const btnAba7 = document.getElementById('btn-sync-reqs-aba7');

    const origMatrizHtml = btnMatriz ? btnMatriz.innerHTML : '';
    const origTopHtml = btnTop ? btnTop.innerHTML : '';
    const origAba7Html = btnAba7 ? btnAba7.innerHTML : '';

    if (btnMatriz) btnMatriz.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Atualizando...`;
    if (btnTop) btnTop.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Sincronizando...`;
    if (btnAba7) btnAba7.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Atualizando...`;

    try {
        const resp = await fetch('/api/sync_requisicoes', { method: 'POST' });
        const data = await resp.json();

        if (resp.ok && data.success) {
            let respProds = await fetch('/api/produtos?_t=' + Date.now());
            if (respProds.ok) {
                state.produtos = await respProds.json();
            }

            if (typeof carregarProdutos === 'function') {
                if (typeof renderTabelaMatriz === 'function') renderTabelaMatriz();
                else if (typeof aplicarFiltrosMatriz === 'function') aplicarFiltrosMatriz();
            }

            if (typeof carregarInteligenciaMatriz === 'function') {
                carregarInteligenciaMatriz(true);
            }

            alert(`✅ Sucesso!\n${data.message || 'Requisições e Pedidos de Compra atualizados diretamente da Omie ERP.'}`);
            window.location.reload();
        } else {
            alert(`❌ Erro ao sincronizar requisições: ${data.message || 'Falha na resposta do servidor'}`);
        }
    } catch (e) {
        console.error('Erro ao sincronizar requisições:', e);
        alert('❌ Erro de conexão ao tentar atualizar requisições e pedidos de compra da Omie.');
    } finally {
        if (btnMatriz) btnMatriz.innerHTML = origMatrizHtml;
        if (btnTop) btnTop.innerHTML = origTopHtml;
        if (btnAba7) btnAba7.innerHTML = origAba7Html;
    }
}

// ======================================================================
// ABA 8 — COMITÊ DE DECISÃO & PRODUÇÃO (COORDENAÇÃO)
// ======================================================================
let stateComite = {
    itens: (() => {
        try {
            return JSON.parse(localStorage.getItem('drp_pauta_coordenacao') || '[]');
        } catch (e) {
            return [];
        }
    })(),
    metas: (() => {
        try {
            return JSON.parse(localStorage.getItem('drp_pauta_metas') || '{}');
        } catch (e) {
            return {};
        }
    })(),
    selecionados: new Set(),
    itemSelecionado: null,
    filtroMarca: 'TODAS',
    filtroStatus: 'TODOS',
    busca: ''
};

// Salvar pauta localmente no LocalStorage e atualizar contadores
function salvarPautaLocal() {
    try {
        localStorage.setItem('drp_pauta_coordenacao', JSON.stringify(stateComite.itens));
        localStorage.setItem('drp_pauta_metas', JSON.stringify(stateComite.metas));
    } catch (e) {
        console.warn('Erro ao salvar pauta no localStorage:', e);
    }

    const total = stateComite.itens.length;
    const pendentes = stateComite.itens.filter(i => (i.decisao || 'PENDENTE') === 'PENDENTE').length;
    const aprovados = stateComite.itens.filter(i => i.decisao === 'APROVADO').length;
    const blacklist = stateComite.itens.filter(i => i.decisao === 'BLACKLIST').length;

    const elTotal = document.getElementById('kpi-comite-total');
    if (elTotal) elTotal.innerText = total;
    const elPend = document.getElementById('kpi-comite-pendentes');
    if (elPend) elPend.innerText = pendentes;
    const elAprov = document.getElementById('kpi-comite-aprovados');
    if (elAprov) elAprov.innerText = aprovados;
    const elBl = document.getElementById('kpi-comite-blacklist');
    if (elBl) elBl.innerText = blacklist;

    const countEl = document.getElementById('count-itens-pauta');
    if (countEl) countEl.innerText = total;

    atualizarResumoSelecaoPauta();
}

function atualizarResumoSelecaoPauta() {
    if (!stateComite.selecionados) stateComite.selecionados = new Set();
    
    // Filtra apenas os que ainda existem na pauta
    const skusPauta = new Set(stateComite.itens.map(i => i.sku));
    for (const sku of stateComite.selecionados) {
        if (!skusPauta.has(sku)) stateComite.selecionados.delete(sku);
    }

    let totalPecas = 0;
    let totalValor = 0.0;
    const count = stateComite.selecionados.size;

    stateComite.selecionados.forEach(sku => {
        const item = stateComite.itens.find(i => i.sku === sku);
        if (item) {
            const qtd = Number(item.qtd_sugerida) > 0 ? Number(item.qtd_sugerida) : (Number(item.lote_minimo) > 0 ? Number(item.lote_minimo) : 1);
            const custo = Number(item.cmc) > 0 ? Number(item.cmc) : (Number(item.valor_unitario) > 0 ? Number(item.valor_unitario) : (item.familia?.toUpperCase()?.includes('CAMISA') ? 27.00 : 20.00));
            totalPecas += qtd;
            totalValor += (qtd * custo);
        }
    });

    const elTxt = document.getElementById('txt-resumo-selecao-pauta');
    const elVal = document.getElementById('val-resumo-selecao-pauta');
    const elBtnCount = document.getElementById('btn-count-req-pauta');

    if (elTxt) elTxt.innerText = `${count} selecionado${count !== 1 ? 's' : ''} (${totalPecas} un)`;
    if (elVal) elVal.innerText = `R$ ${totalValor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (elBtnCount) elBtnCount.innerText = count;

    // Atualiza checkbox master "Selecionar Todos"
    const chkMaster = document.getElementById('chk-selecionar-todos-pauta');
    if (chkMaster && stateComite.itens.length > 0) {
        chkMaster.checked = count > 0 && count === stateComite.itens.length;
        chkMaster.indeterminate = count > 0 && count < stateComite.itens.length;
    }
}

function alternarSelecaoTodosPauta(marcado) {
    if (!stateComite.selecionados) stateComite.selecionados = new Set();
    
    let listaFiltrada = stateComite.itens.filter(item => {
        if (stateComite.filtroMarca !== 'TODAS' && (item.marca || 'SHALOM') !== stateComite.filtroMarca) return false;
        if (stateComite.filtroStatus !== 'TODOS' && (item.decisao || 'PENDENTE') !== stateComite.filtroStatus) return false;
        if (stateComite.busca) {
            const termo = stateComite.busca;
            const matchSku = (item.sku || '').toLowerCase().includes(termo);
            const matchNome = (item.nome || '').toLowerCase().includes(termo);
            if (!matchSku && !matchNome) return false;
        }
        return true;
    });

    listaFiltrada.forEach(i => {
        if (marcado) {
            stateComite.selecionados.add(i.sku);
        } else {
            stateComite.selecionados.delete(i.sku);
        }
    });

    renderListaPauta();
    atualizarResumoSelecaoPauta();
}

function toggleSelecaoItemPauta(sku, marcado) {
    if (!stateComite.selecionados) stateComite.selecionados = new Set();
    if (marcado) {
        stateComite.selecionados.add(sku);
    } else {
        stateComite.selecionados.delete(sku);
    }
    atualizarResumoSelecaoPauta();
}

// Obter dados completos de um produto a partir de state.produtos e stateInteligenciaMatriz
function obterItemPautaCompleto(skuRaw) {
    if (!skuRaw) return null;
    const cleanSku = String(skuRaw).trim().toUpperCase();
    const digitsOnly = cleanSku.replace(/\D/g, '');
    const cleanPadded = cleanSku.padStart(6, '0');

    // 1. Buscar no state.produtos
    let pBase = null;
    if (state.produtos && state.produtos.length > 0) {
        pBase = state.produtos.find(p => {
            const s = String(p.sku || '').trim().toUpperCase();
            return s === cleanSku ||
                   s.padStart(6, '0') === cleanPadded ||
                   (digitsOnly && s.replace(/\D/g, '') === digitsOnly);
        });
    }

    // 2. Buscar no stateInteligenciaMatriz.produtos
    let pIntel = null;
    if (stateInteligenciaMatriz && stateInteligenciaMatriz.produtos && stateInteligenciaMatriz.produtos.length > 0) {
        pIntel = stateInteligenciaMatriz.produtos.find(p => {
            const s = String(p.sku || '').trim().toUpperCase();
            return s === cleanSku ||
                   s.padStart(6, '0') === cleanPadded ||
                   (digitsOnly && s.replace(/\D/g, '') === digitsOnly);
        });
    }

    const dCalc = pIntel?.detalhes_calculo || {};
    const agora = new Date().toLocaleDateString('pt-BR') + ' ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    const loteDinamico = Number(pIntel?.lote_minimo || (pBase?.familia?.toUpperCase()?.includes('ESPIRITUALIDADE') ? 500 : (pBase?.familia?.toUpperCase()?.includes('CAMISA') ? 20 : 0)));

    return {
        sku: pBase?.sku || cleanSku,
        nome: pBase?.nome || pBase?.descricao || pIntel?.nome || cleanSku,
        familia: pBase?.familia || pIntel?.familia || 'OUTROS',
        marca: pBase?.marca || pIntel?.marca || 'SHALOM',
        matriz_fisico: Number(pBase?.matriz_fisico || pBase?.matriz || 0),
        matriz_reservado: Number(pBase?.matriz_reservado || 0),
        matriz_disponivel: Number(pBase ? getMatrizDisponivel(pBase) : 0),
        cd_sp_fisico: Number(pBase?.cd_sp_fisico || pBase?.cd_sp || 0),
        cmc: Number(pBase?.cmc || 0.0),
        valor_unitario: Number(pBase?.valor_unitario || 0.0),
        vendas_30d: Number(pBase?.vendas_geral_30d || pBase?.[`vendas_geral_${state.periodoDias}d`] || pBase?.vendas_30d || 0),
        vendas_60d: Number(pBase?.vendas_geral_60d || pBase?.vendas_60d || 0),
        vendas_90d: Number(pBase?.vendas_geral_90d || pBase?.vendas_90d || 0),
        vendas_180d: Number(pBase?.vendas_geral_180d || 0),
        vendas_365d: Number(pBase?.vendas_geral_365d || 0),
        classe_abc: pIntel?.classe_abc_familia || 'C',
        tendencia_vendas: pIntel?.tendencia_vendas || 'Estável ➡️',
        lote_minimo: loteDinamico,
        meses_cobertura_lote: Number(pIntel?.meses_cobertura_lote || 0),
        acao_recomendada: pIntel?.acao_recomendada || 'Análise da Coordenação',
        remessas_cd_sp_30d: Number(dCalc.remessas_cd_sp_30d || pIntel?.remessas_cd_sp_30d || 0),
        detalhes_calculo: dCalc,
        decisao: 'PENDENTE',
        observacao: '',
        qtd_sugerida: loteDinamico > 0 ? loteDinamico : 0,
        adicionado_em: agora
    };
}

// Adicionar um ou mais SKUs à pauta com persistência imediata
async function adicionarSkusPauta(skus) {
    if (!skus || skus.length === 0) return 0;

    let adicionados = 0;
    skus.forEach(s => {
        const itemComp = obterItemPautaCompleto(s);
        if (!itemComp) return;

        // Se já existe na pauta, apenas atualiza os dados
        const idxExistente = stateComite.itens.findIndex(i => String(i.sku).trim().toUpperCase() === String(itemComp.sku).trim().toUpperCase());
        if (idxExistente >= 0) {
            // Mantém a decisão anterior se já havia sido tomada
            itemComp.decisao = stateComite.itens[idxExistente].decisao || 'PENDENTE';
            itemComp.observacao = stateComite.itens[idxExistente].observacao || '';
            if (stateComite.itens[idxExistente].qtd_sugerida) {
                itemComp.qtd_sugerida = stateComite.itens[idxExistente].qtd_sugerida;
            }
            stateComite.itens[idxExistente] = itemComp;
        } else {
            stateComite.itens.unshift(itemComp);
            adicionados++;
        }
    });

    // Salvar localmente no LocalStorage imediatamente
    salvarPautaLocal();
    popularFiltroMarcasPauta();
    renderListaPauta();

    // Seleciona o primeiro produto adicionado para visualização no Raio-X
    if (stateComite.itens.length > 0) {
        selecionarProdutoPauta(stateComite.itens[0].sku);
    }

    // Sincroniza em segundo plano com o backend (se disponível)
    try {
        fetch('/api/coordenacao/adicionar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ skus: skus.map(String) })
        }).catch(() => {});
    } catch (e) {}

    return adicionados;
}

// 1. Enviar produtos selecionados na Matriz para a Pauta
async function enviarSelecionadosParaCoordenacao() {
    if (!state.skusChecadosMatriz || state.skusChecadosMatriz.size === 0) {
        alert('Selecione ao menos um produto na tabela da Matriz usando os checkboxes à esquerda para enviar ao Comitê de Decisão.');
        return;
    }
    const skus = Array.from(state.skusChecadosMatriz);
    const qtd = await adicionarSkusPauta(skus);

    // Limpar seleção
    state.skusChecadosMatriz.clear();
    const elCoord = document.getElementById('count-selected-coordenacao');
    if (elCoord) elCoord.innerText = '0';
    const elBl = document.getElementById('count-selected-blacklist-matriz');
    if (elBl) elBl.innerText = '0';
    renderTabMatriz();

    alert(`✅ ${skus.length} produto(s) adicionado(s) com sucesso à Pauta do Comitê de Decisão!`);
    if (confirm('Deseja abrir a Aba 8 (Comitê de Decisão) agora para iniciar a análise conjunta?')) {
        const tabBtn = document.querySelector('.nav-tab[data-tab="tab-comite-decisao"]');
        if (tabBtn) tabBtn.click();
    }
}

// 2. Carregar Pauta da Coordenação (LocalStorage primeiro + Sincronização remota)
async function carregarPautaCoordenacao(forcar = false) {
    // 1. Se já tem itens no stateComite ou localStorage, renderiza IMEDIATAMENTE sem esperar rede
    try {
        const localItens = JSON.parse(localStorage.getItem('drp_pauta_coordenacao') || '[]');
        const localMetas = JSON.parse(localStorage.getItem('drp_pauta_metas') || '{}');
        if (localItens && localItens.length > 0) {
            stateComite.itens = localItens;
        }
        if (localMetas && Object.keys(localMetas).length > 0) {
            stateComite.metas = { ...stateComite.metas, ...localMetas };
        }
    } catch (e) {}

    salvarPautaLocal();
    popularFiltroMarcasPauta();
    renderListaPauta();

    if (stateComite.itens.length > 0 && !stateComite.itemSelecionado) {
        selecionarProdutoPauta(stateComite.itens[0].sku);
    }

    // 2. Consulta a API em background para mesclar caso o servidor esteja online
    try {
        const resp = await fetch('/api/coordenacao/pauta?_t=' + Date.now());
        if (resp.ok) {
            const data = await resp.json();
            if (data.success && Array.isArray(data.itens)) {
                if (data.itens.length > 0 || stateComite.itens.length === 0) {
                    // Mescla mantendo itens novos locais
                    const skusRemotos = new Set(data.itens.map(i => i.sku));
                    const locaisUnicos = stateComite.itens.filter(i => !skusRemotos.has(i.sku));
                    stateComite.itens = [...data.itens, ...locaisUnicos];
                }
                if (data.metas_fornecedores) {
                    stateComite.metas = { ...data.metas_fornecedores, ...stateComite.metas };
                }
                salvarPautaLocal();
                popularFiltroMarcasPauta();
                renderListaPauta();
                if (stateComite.itemSelecionado) {
                    const refreshed = stateComite.itens.find(i => i.sku === stateComite.itemSelecionado.sku);
                    if (refreshed) selecionarProdutoPauta(refreshed.sku);
                }
            }
        }
    } catch (err) {
        console.log('[COMITE] Servidor remoto não acessível, operando 100% via persistência local.');
    }
}

function popularFiltroMarcasPauta() {
    const sel = document.getElementById('filtro-marca-pauta');
    if (!sel) return;
    const valAtual = sel.value;
    const marcas = Array.from(new Set(stateComite.itens.map(i => i.marca || 'SHALOM'))).sort();
    
    let opts = '<option value="TODAS">Todas as Marcas</option>';
    marcas.forEach(m => {
        opts += `<option value="${m}" ${m === valAtual ? 'selected' : ''}>${m}</option>`;
    });
    sel.innerHTML = opts;
}

function filtrarListaPauta() {
    const buscaEl = document.getElementById('busca-pauta-comite');
    const marcaEl = document.getElementById('filtro-marca-pauta');
    const statusEl = document.getElementById('filtro-status-pauta');

    stateComite.busca = buscaEl ? buscaEl.value.toLowerCase().trim() : '';
    stateComite.filtroMarca = marcaEl ? marcaEl.value : 'TODAS';
    stateComite.filtroStatus = statusEl ? statusEl.value : 'TODOS';

    renderListaPauta();
}

function renderListaPauta() {
    const container = document.getElementById('lista-cards-pauta');
    if (!container) return;

    let lista = stateComite.itens.filter(item => {
        if (stateComite.filtroMarca !== 'TODAS' && (item.marca || 'SHALOM') !== stateComite.filtroMarca) return false;
        if (stateComite.filtroStatus !== 'TODOS' && (item.decisao || 'PENDENTE') !== stateComite.filtroStatus) return false;
        if (stateComite.busca) {
            const termo = stateComite.busca;
            const matchSku = (item.sku || '').toLowerCase().includes(termo);
            const matchNome = (item.nome || '').toLowerCase().includes(termo);
            if (!matchSku && !matchNome) return false;
        }
        return true;
    });

    if (lista.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; color: var(--text-muted); padding: 30px;">
                Nenhum produto encontrado na pauta com os filtros aplicados.
            </div>
        `;
        return;
    }

    container.innerHTML = '';
    lista.forEach(item => {
        const card = document.createElement('div');
        const isAtivo = stateComite.itemSelecionado && stateComite.itemSelecionado.sku === item.sku;
        const isSelecionado = stateComite.selecionados && stateComite.selecionados.has(item.sku);
        
        const qtd = Number(item.qtd_sugerida) > 0 ? Number(item.qtd_sugerida) : (Number(item.lote_minimo) > 0 ? Number(item.lote_minimo) : 1);
        const custo = Number(item.cmc) > 0 ? Number(item.cmc) : (Number(item.valor_unitario) > 0 ? Number(item.valor_unitario) : (item.familia?.toUpperCase()?.includes('CAMISA') ? 27.00 : 20.00));
        const subtotal = qtd * custo;

        // Cores de status de decisão
        let decisaoBadge = '<span class="badge" style="background: rgba(245, 158, 11, 0.2); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4);">🟡 Pendente</span>';
        let borderColor = isSelecionado ? 'rgba(56, 189, 248, 0.5)' : 'rgba(255, 255, 255, 0.08)';
        if (item.decisao === 'APROVADO') {
            decisaoBadge = `<span class="badge" style="background: rgba(16, 185, 129, 0.2); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.4);">🟢 Aprovado (${item.qtd_sugerida || 0} un)</span>`;
            borderColor = isSelecionado ? '#38bdf8' : 'rgba(16, 185, 129, 0.4)';
        } else if (item.decisao === 'BLACKLIST') {
            decisaoBadge = '<span class="badge" style="background: rgba(239, 68, 68, 0.2); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.4);">🔴 Descontinuar</span>';
            borderColor = 'rgba(239, 68, 68, 0.4)';
        }

        if (isAtivo) {
            borderColor = '#c084fc';
        }

        card.className = 'card-pauta-item';
        card.style.cssText = `
            background: ${isAtivo ? 'rgba(192, 132, 252, 0.12)' : (isSelecionado ? 'rgba(14, 165, 233, 0.12)' : 'rgba(30, 41, 59, 0.7)')};
            border: 1px solid ${borderColor};
            padding: 10px 12px;
            border-radius: 6px;
            cursor: pointer;
            transition: all 0.2s ease;
        `;

        card.innerHTML = `
            <div style="display: flex; gap: 8px; align-items: flex-start;">
                <div style="padding-top: 2px;" onclick="event.stopPropagation();">
                    <input type="checkbox" class="chk-item-pauta" data-sku="${item.sku}" ${isSelecionado ? 'checked' : ''} style="cursor: pointer; transform: scale(1.15); accent-color: #38bdf8;">
                </div>
                <div style="flex: 1; min-width: 0;">
                    <div style="display: flex; gap: 6px; align-items: center; margin-bottom: 3px;">
                        <strong style="color: #60a5fa; font-size: 0.85rem;">${item.sku}</strong>
                        <span class="badge" style="font-size: 0.7rem; padding: 2px 6px; background: rgba(255,255,255,0.06);">${item.marca || 'SHALOM'}</span>
                    </div>
                    <div style="font-size: 0.82rem; font-weight: 500; color: #f8fafc; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${item.nome}">
                        ${item.nome}
                    </div>
                    <div style="display: flex; gap: 10px; font-size: 0.75rem; color: var(--text-muted); margin-top: 4px;">
                        <span>Est: <strong style="color:#f8fafc;">${item.matriz_fisico || 0}</strong> un</span>
                        <span>Vendas 30d: <strong style="color:#f8fafc;">${item.vendas_30d || 0}</strong></span>
                        <span>ABC: <strong style="color:#fbbf24;">${item.classe_abc || 'C'}</strong></span>
                    </div>
                    <!-- Bloco Valor Individual x Quantidade = Subtotal -->
                    <div style="display: flex; justify-content: space-between; align-items: center; background: rgba(15, 23, 42, 0.6); padding: 4px 8px; border-radius: 4px; margin-top: 6px; border: 1px solid rgba(255,255,255,0.05);">
                        <span style="font-size: 0.75rem; color: #94a3b8;">
                            <strong style="color: #f8fafc;">${qtd}</strong> un &times; R$ ${custo.toFixed(2)}
                        </span>
                        <strong style="color: #34d399; font-size: 0.82rem;">R$ ${subtotal.toFixed(2)}</strong>
                    </div>
                </div>
                <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 6px;">
                    <button class="btn btn-sm btn-icon btn-remover-pauta" data-sku="${item.sku}" title="Remover da Pauta" style="color: #94a3b8; font-size: 0.75rem; padding: 2px 5px;">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                    ${decisaoBadge}
                </div>
            </div>
        `;

        card.onclick = (e) => {
            if (e.target.closest('.btn-remover-pauta') || e.target.closest('.chk-item-pauta')) return;
            selecionarProdutoPauta(item.sku);
        };

        const chk = card.querySelector('.chk-item-pauta');
        if (chk) {
            chk.onchange = (e) => {
                toggleSelecaoItemPauta(item.sku, e.target.checked);
                card.style.background = e.target.checked ? 'rgba(14, 165, 233, 0.12)' : (isAtivo ? 'rgba(192, 132, 252, 0.12)' : 'rgba(30, 41, 59, 0.7)');
                card.style.borderColor = e.target.checked ? '#38bdf8' : (isAtivo ? '#c084fc' : 'rgba(255, 255, 255, 0.08)');
            };
        }

        const btnRem = card.querySelector('.btn-remover-pauta');
        if (btnRem) {
            btnRem.onclick = (e) => {
                e.stopPropagation();
                removerItemPauta(item.sku);
            };
        }

        container.appendChild(card);
    });
}

function selecionarProdutoPauta(sku) {
    const item = stateComite.itens.find(i => i.sku === sku);
    if (!item) return;

    stateComite.itemSelecionado = item;
    renderListaPauta(); // atualiza card ativo
    renderRaioXComite(item);
}

function renderRaioXComite(item) {
    const painelVazio = document.getElementById('vazio-raiox-comite');
    const painelConteudo = document.getElementById('conteudo-raiox-comite');
    if (!painelConteudo) return;

    painelVazio.style.display = 'none';
    painelConteudo.style.display = 'block';

    const d = item.detalhes_calculo || {};
    const marca = item.marca || 'SHALOM';
    const isTerceiro = !marca.toUpperCase().includes('SHALOM') && !marca.toUpperCase().includes('EDIÇÕES');

    // Cálculo da Margem e Lucro Bruto
    const preco = item.valor_unitario || 0.0;
    const cmc = item.cmc || 0.0;
    const margemBrutaPct = preco > 0 ? (((preco - cmc) / preco) * 100).toFixed(1) : '0';

    // Cálculo consolidado de Pedido Mínimo Financeiro de Terceiros
    let blocoTerceiroHtml = '';
    if (isTerceiro) {
        const metaFornecedor = Number(stateComite.metas[marca] || 1000.0);
        // Itens da mesma marca na pauta
        const itensMesmaMarcaPauta = stateComite.itens.filter(i => (i.marca || '').toUpperCase() === marca.toUpperCase());
        let valorTotalMarcaPauta = 0;
        itensMesmaMarcaPauta.forEach(i => {
            const qtd = i.qtd_sugerida > 0 ? i.qtd_sugerida : (i.lote_minimo > 0 ? i.lote_minimo : 1);
            const pUnit = i.valor_unitario || i.cmc || 20.0;
            valorTotalMarcaPauta += (qtd * pUnit);
        });

        const pctAtingido = Math.min(100, ((valorTotalMarcaPauta / metaFornecedor) * 100)).toFixed(0);
        const faltaValor = Math.max(0, metaFornecedor - valorTotalMarcaPauta);
        const metaAtingida = valorTotalMarcaPauta >= metaFornecedor;

        // Sugestão de outros itens da mesma marca para completar o pedido
        const outrosItensMarca = state.produtos.filter(p => {
            if ((p.marca || '').toUpperCase() !== marca.toUpperCase()) return false;
            if (p.ativo === false || state.blacklist.has(p.sku)) return false;
            // Que não estejam na pauta ainda
            if (stateComite.itens.some(it => it.sku === p.sku)) return false;
            // Apenas com estoque baixo / alerta
            const estMatriz = getMatrizDisponivel(p);
            const vendas30 = p[`vendas_geral_${state.periodoDias}d`] || 0;
            return estMatriz <= 15 || vendas30 > 0;
        }).slice(0, 5);

        let sugestoesHtml = '';
        if (outrosItensMarca.length > 0) {
            sugestoesHtml = `
                <div style="margin-top: 12px; background: rgba(15, 23, 42, 0.5); padding: 10px; border-radius: 6px; border: 1px dashed rgba(255,255,255,0.15);">
                    <div style="font-size: 0.8rem; font-weight: 600; color: #38bdf8; margin-bottom: 6px;">
                        <i class="fa-solid fa-cart-plus"></i> Sugestões para completar o pedido de ${marca}:
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        ${outrosItensMarca.map(p => `
                            <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.78rem; padding: 3px 0; border-bottom: 1px solid rgba(255,255,255,0.05);">
                                <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 250px;" title="${p.nome}">
                                    <strong>${p.sku}</strong> — ${p.nome} (Est: ${getMatrizDisponivel(p)})
                                </span>
                                <button class="btn btn-sm btn-secondary" onclick="adicionarItemAvulsoPauta('${p.sku}')" style="padding: 1px 6px; font-size: 0.72rem; color: #34d399; border-color: rgba(16,185,129,0.3);">
                                    + Adicionar à Pauta
                                </button>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }

        blocoTerceiroHtml = `
            <div class="card mb-3" style="background: rgba(30, 41, 59, 0.8); border: 1px solid rgba(14, 165, 233, 0.3); padding: 14px; border-radius: 8px; margin-bottom: 15px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <h5 style="margin:0; color:#38bdf8; font-size: 0.92rem; display:flex; align-items:center; gap:8px;">
                        <i class="fa-solid fa-file-invoice-dollar"></i> Pedido Mínimo Financeiro — Fornecedor: ${marca}
                    </h5>
                    <button class="btn btn-sm btn-secondary" onclick="editarMetaFinanceiraFornecedor('${marca}', ${metaFornecedor})" style="font-size: 0.75rem; padding: 2px 8px;">
                        <i class="fa-solid fa-pen"></i> Editar Meta (R$)
                    </button>
                </div>
                <div style="display: flex; justify-content: space-between; font-size: 0.85rem; margin-bottom: 6px;">
                    <span>Total Consolidado na Pauta: <strong style="color: ${metaAtingida ? '#34d399' : '#fbbf24'};">R$ ${valorTotalMarcaPauta.toFixed(2)}</strong></span>
                    <span>Meta do Fornecedor: <strong>R$ ${metaFornecedor.toFixed(2)}</strong></span>
                </div>
                <!-- Barra de Progresso da Meta -->
                <div style="background: rgba(15, 23, 42, 0.8); border-radius: 6px; height: 12px; overflow: hidden; border: 1px solid rgba(255,255,255,0.1); margin-bottom: 6px;">
                    <div style="background: ${metaAtingida ? 'linear-gradient(90deg, #10b981, #34d399)' : 'linear-gradient(90deg, #f59e0b, #fbbf24)'}; height: 100%; width: ${pctAtingido}%; transition: width 0.3s ease;"></div>
                </div>
                <div style="font-size: 0.78rem; color: ${metaAtingida ? '#34d399' : '#94a3b8'};">
                    ${metaAtingida ? '🎉 Meta mínima atingida para faturamento!' : `Faltam <strong>R$ ${faltaValor.toFixed(2)}</strong> (${100 - pctAtingido}% restante) para atingir o faturamento mínimo.`}
                </div>
                ${sugestoesHtml}
            </div>
        `;
    }

    painelConteudo.innerHTML = `
        <!-- Cabeçalho do Produto -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 15px; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 12px; margin-bottom: 14px;">
            <div>
                <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 4px;">
                    <span class="badge" style="background: rgba(192, 132, 252, 0.2); color: #c084fc; font-size: 0.85rem; font-weight: 700;">${item.sku}</span>
                    <span class="badge" style="background: rgba(255,255,255,0.06); color: #e2e8f0;">${item.marca || 'SHALOM'}</span>
                    <span class="badge" style="background: rgba(255,255,255,0.06); color: #94a3b8;">${item.familia || 'OUTROS'}</span>
                    <span class="badge" style="background: rgba(245, 158, 11, 0.2); color: #fbbf24;">⭐ Classe ${item.classe_abc || 'C'}</span>
                </div>
                <h3 style="margin: 0; font-size: 1.25rem; color: #f8fafc;">${item.nome}</h3>
            </div>
            <div style="text-align: right; background: rgba(15, 23, 42, 0.6); padding: 8px 14px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.08);">
                <div style="font-size: 0.75rem; color: var(--text-muted);">Preço / CMC / Margem</div>
                <div style="font-size: 0.95rem; font-weight: 700; color: #34d399;">
                    R$ ${preco.toFixed(2)} <span style="font-size:0.75rem; color:#94a3b8; font-weight:normal;">(Custo: R$ ${cmc.toFixed(2)})</span>
                </div>
                <div style="font-size: 0.75rem; color: ${margemBrutaPct > 40 ? '#34d399' : '#fbbf24'}; font-weight: 600;">
                    Margem Estimada: ${margemBrutaPct}%
                </div>
            </div>
        </div>

        <!-- Banner Diagnóstico IA -->
        <div style="padding: 10px 14px; border-radius: 6px; background: rgba(59, 130, 246, 0.12); border: 1px solid rgba(59, 130, 246, 0.3); color: #93c5fd; margin-bottom: 14px; font-size: 0.88rem;">
            <i class="fa-solid fa-wand-magic-sparkles" style="color: #60a5fa; margin-right: 6px;"></i>
            <strong>Recomendação Inteligência:</strong> ${item.acao_recomendada || 'Análise de Reposição'} | Tendência: <strong>${item.tendencia_vendas || 'Estável'}</strong>
        </div>

        <!-- Grid de Vendas & Cobertura -->
        <div class="metrics-grid" style="grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; margin-bottom: 14px;">
            <div class="metric-card" style="padding: 10px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255,255,255,0.08);">
                <div class="metric-lbl">Estoque Matriz</div>
                <div class="metric-val" style="font-size: 1.2rem; color: #f8fafc;">${item.matriz_fisico || 0} <small style="font-size:0.75rem;">un</small></div>
            </div>
            <div class="metric-card" style="padding: 10px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255,255,255,0.08);">
                <div class="metric-lbl">Vendas 30d (Geral)</div>
                <div class="metric-val" style="font-size: 1.2rem; color: #38bdf8;">${item.vendas_30d || 0} <small style="font-size:0.75rem;">un</small></div>
            </div>
            <div class="metric-card" style="padding: 10px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255,255,255,0.08);">
                <div class="metric-lbl">Média Mensal (90d)</div>
                <div class="metric-val" style="font-size: 1.2rem; color: #60a5fa;">${((item.vendas_90d || 0) / 3).toFixed(1)} <small style="font-size:0.75rem;">un</small></div>
            </div>
            <div class="metric-card" style="padding: 10px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255,255,255,0.08);">
                <div class="metric-lbl">Vendas Ano (365d)</div>
                <div class="metric-val" style="font-size: 1.2rem; color: #a78bfa;">${item.vendas_365d || 0} <small style="font-size:0.75rem;">un</small></div>
            </div>
            <div class="metric-card" style="padding: 10px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255,255,255,0.08);">
                <div class="metric-lbl">Remessas CD_SP</div>
                <div class="metric-val" style="font-size: 1.2rem; color: #34d399;">+${item.remessas_cd_sp_30d || 0} <small style="font-size:0.75rem;">un</small></div>
            </div>
        </div>

        <!-- Bloco Lote Mínimo Dinâmico -->
        <div class="card mb-3" style="background: rgba(15, 23, 42, 0.6); padding: 12px 16px; border-radius: 8px; border: 1px solid rgba(245, 158, 11, 0.25); margin-bottom: 14px;">
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                <div>
                    <h5 style="margin: 0; color: #fbbf24; font-size: 0.9rem;">
                        <i class="fa-solid fa-sliders"></i> Lote Mínimo de Produção / Tiragem
                    </h5>
                    <p style="margin: 2px 0 0 0; font-size: 0.78rem; color: var(--text-muted);">
                        Valor herdado da Inteligência Matriz: <strong>${item.lote_minimo || 0} un</strong> (${item.meses_cobertura_lote || 0} meses de cobertura estimada).
                    </p>
                </div>
                <div style="display: flex; gap: 8px; align-items: center;">
                    <input type="number" id="input-lote-comite-${item.sku}" class="form-control" style="width: 100px; font-size: 0.85rem;" value="${item.lote_minimo || 0}" min="0" step="10">
                    <button class="btn btn-sm btn-secondary" onclick="salvarLotePeloComite('${item.sku}')" style="font-size: 0.78rem;">
                        <i class="fa-solid fa-floppy-disk"></i> Atualizar Lote
                    </button>
                </div>
            </div>
        </div>

        <!-- Bloco de Terceiros (se aplicável) -->
        ${blocoTerceiroHtml}

        <!-- Mesa de Decisão e Parecer do Coordenador -->
        <div class="card" style="background: rgba(30, 41, 59, 0.9); border: 1px solid #c084fc; padding: 16px; border-radius: 8px;">
            <h4 style="margin: 0 0 10px 0; color: #c084fc; font-size: 0.98rem; display: flex; align-items: center; gap: 8px;">
                <i class="fa-solid fa-gavel"></i> Decisão da Coordenação & Parecer Executivo
            </h4>
            
            <div style="display: grid; grid-template-columns: 140px 140px 1fr; gap: 12px; margin-bottom: 12px;">
                <div>
                    <label style="font-size: 0.8rem; font-weight: 600; color: #f8fafc; display: block; margin-bottom: 4px;">Qtd a Produzir / Comprar:</label>
                    <input type="number" id="decisao-qtd-${item.sku}" class="form-control" value="${item.qtd_sugerida > 0 ? item.qtd_sugerida : (item.lote_minimo > 0 ? item.lote_minimo : 50)}" min="0" step="10" oninput="atualizarSubtotalRaioX('${item.sku}')">
                </div>
                <div>
                    <label style="font-size: 0.8rem; font-weight: 600; color: #f8fafc; display: block; margin-bottom: 4px;">Custo Unitário Est. (R$):</label>
                    <input type="number" step="0.5" id="decisao-custo-${item.sku}" class="form-control" value="${(item.cmc > 0 ? item.cmc : (item.valor_unitario > 0 ? item.valor_unitario : (item.familia?.toUpperCase()?.includes('CAMISA') ? 27.00 : 20.00))).toFixed(2)}" min="0" oninput="atualizarSubtotalRaioX('${item.sku}')">
                </div>
                <div>
                    <label style="font-size: 0.8rem; font-weight: 600; color: #f8fafc; display: block; margin-bottom: 4px;">Justificativa / Parecer Editorial:</label>
                    <input type="text" id="decisao-obs-${item.sku}" class="form-control" value="${item.observacao || ''}" placeholder="Ex: Aguardando nova capa, cotação de tecido, reavaliar em 30d...">
                </div>
            </div>

            <!-- Subtotal em Destaque do Item -->
            <div style="display: flex; justify-content: space-between; align-items: center; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(52, 211, 153, 0.3); padding: 8px 14px; border-radius: 6px; margin-bottom: 14px;">
                <span style="font-size: 0.85rem; color: #94a3b8;">
                    <i class="fa-solid fa-calculator" style="color: #38bdf8;"></i> Total Estimado Deste Item:
                </span>
                <strong id="decisao-subtotal-val-${item.sku}" style="color: #34d399; font-size: 1.15rem; font-weight: 800;">
                    R$ ${((item.qtd_sugerida > 0 ? item.qtd_sugerida : (item.lote_minimo > 0 ? item.lote_minimo : 50)) * (item.cmc > 0 ? item.cmc : (item.valor_unitario > 0 ? item.valor_unitario : (item.familia?.toUpperCase()?.includes('CAMISA') ? 27.00 : 20.00)))).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </strong>
            </div>

            <!-- Botões de Ação Imediata -->
            <div style="display: flex; gap: 10px; flex-wrap: wrap; justify-content: space-between; align-items: center; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 12px;">
                <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                    <button class="btn btn-success btn-sm" onclick="registrarDecisaoComite('${item.sku}', 'APROVADO')" style="font-weight: 600;">
                        <i class="fa-solid fa-circle-check"></i> 🟢 Aprovar Produção / Compra
                    </button>
                    <button class="btn btn-danger btn-sm" onclick="registrarDecisaoComite('${item.sku}', 'BLACKLIST')" style="font-weight: 600;">
                        <i class="fa-solid fa-ban"></i> 🔴 Descontinuar (Mover p/ Blacklist)
                    </button>
                    <button class="btn btn-secondary btn-sm" onclick="registrarDecisaoComite('${item.sku}', 'PENDENTE')" style="background: rgba(245, 158, 11, 0.2); color: #fbbf24; border-color: rgba(245, 158, 11, 0.4); font-weight: 600;">
                        <i class="fa-solid fa-clock"></i> 🟡 Salvar Parecer / Manter Pendente
                    </button>
                </div>
                <div>
                    <button class="btn btn-sm btn-secondary" onclick="removerItemPauta('${item.sku}')" style="color: #94a3b8;">
                        <i class="fa-solid fa-trash"></i> Retirar da Pauta
                    </button>
                </div>
            </div>
        </div>
    `;
}

function atualizarSubtotalRaioX(sku) {
    const qtdEl = document.getElementById(`decisao-qtd-${sku}`);
    const custoEl = document.getElementById(`decisao-custo-${sku}`);
    const subValEl = document.getElementById(`decisao-subtotal-val-${sku}`);

    const qtd = qtdEl ? parseInt(qtdEl.value) || 0 : 0;
    const custo = custoEl ? parseFloat(custoEl.value) || 0.0 : 0.0;
    const subtotal = qtd * custo;

    if (subValEl) {
        subValEl.innerText = `R$ ${subtotal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }

    const item = stateComite.itens.find(i => String(i.sku).trim().toUpperCase() === String(sku).trim().toUpperCase());
    if (item) {
        item.qtd_sugerida = qtd;
        item.cmc = custo;
    }

    renderListaPauta();
    atualizarResumoSelecaoPauta();
}

// 3. Salvar Lote Mínimo a partir da Tela do Comitê
async function salvarLotePeloComite(sku) {
    const input = document.getElementById(`input-lote-comite-${sku}`);
    if (!input) return;
    const novoLote = parseInt(input.value) || 0;
    try {
        const resp = await fetch('/api/salvar_lote_manual', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sku: sku, lote_minimo: novoLote })
        });
        const res = await resp.json();
        if (res.success) {
            const it = stateComite.itens.find(i => String(i.sku).trim().toUpperCase() === String(sku).trim().toUpperCase());
            if (it) {
                it.lote_minimo = novoLote;
                if (!it.qtd_sugerida || it.qtd_sugerida === 0) {
                    it.qtd_sugerida = novoLote;
                    const qtdInput = document.getElementById(`decisao-qtd-${sku}`);
                    if (qtdInput) qtdInput.value = novoLote;
                    atualizarSubtotalRaioX(sku);
                }
            }
            salvarPautaLocal();
            renderListaPauta();
            alert(`✅ Lote mínimo do SKU ${sku} atualizado para ${novoLote} un salvo com sucesso no banco de dados!`);
        } else {
            alert('❌ Erro: ' + res.message);
        }
    } catch (e) {
        alert('❌ Erro ao salvar lote no servidor.');
    }
}

// 4. Salvar Decisão no Comitê
async function registrarDecisaoComite(sku, decisao) {
    const qtdEl = document.getElementById(`decisao-qtd-${sku}`);
    const custoEl = document.getElementById(`decisao-custo-${sku}`);
    const obsEl = document.getElementById(`decisao-obs-${sku}`);
    const qtd = qtdEl ? parseInt(qtdEl.value) || 0 : 0;
    const custo = custoEl ? parseFloat(custoEl.value) || 0.0 : 0.0;
    const obs = obsEl ? obsEl.value.trim() : '';

    if (decisao === 'BLACKLIST') {
        if (!confirm(`Tem certeza que deseja DESCONTINUAR o SKU ${sku}? Ele será movido para a Blacklist global e não gerará mais alertas de ruptura.`)) {
            return;
        }
    }

    // 1. Atualização imediata no estado local e LocalStorage
    const item = stateComite.itens.find(i => String(i.sku).trim().toUpperCase() === String(sku).trim().toUpperCase());
    if (item) {
        item.decisao = decisao;
        item.observacao = obs;
        item.qtd_sugerida = qtd;
        if (custo > 0) item.cmc = custo;
    }

    if (decisao === 'BLACKLIST') {
        state.blacklist.add(sku);
        try {
            localStorage.setItem('drp_blacklist', JSON.stringify(Array.from(state.blacklist)));
        } catch (e) {}
    }

    salvarPautaLocal();
    renderListaPauta();
    if (stateComite.itemSelecionado && stateComite.itemSelecionado.sku === sku) {
        renderRaioXComite(item);
    }

    if (decisao === 'APROVADO') {
        const valSub = qtd * (custo || item?.cmc || 27.0);
        if (confirm(`✅ Produção de ${qtd} un APROVADA (R$ ${valSub.toFixed(2)})!\nDeseja abrir a tela de Requisição de Compra no Omie agora para gerar a ordem?`)) {
            state.skusChecadosMatriz.add(sku);
            abrirModalRequisicaoCompra([{
                ...state.produtos.find(p => p.sku === sku),
                sku: sku,
                nome: item.nome,
                quantidade_sugerida: qtd,
                valor_unitario: custo || item.cmc || 27.0
            }]);
        }
    } else {
        alert(`✅ Decisão registrada com sucesso: ${decisao}`);
    }

    // 2. Sincronização remota em background
    try {
        fetch('/api/coordenacao/salvar_decisao', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sku: sku,
                decisao: decisao,
                qtd_sugerida: qtd,
                observacao: obs
            })
        }).catch(() => {});
    } catch (e) {}
}

// 5. Remover Item da Pauta
async function removerItemPauta(sku) {
    if (!confirm(`Remover o SKU ${sku} da Pauta da Coordenação?`)) return;

    stateComite.itens = stateComite.itens.filter(i => String(i.sku).trim().toUpperCase() !== String(sku).trim().toUpperCase());
    if (stateComite.itemSelecionado && stateComite.itemSelecionado.sku === sku) {
        stateComite.itemSelecionado = stateComite.itens.length > 0 ? stateComite.itens[0] : null;
    }

    salvarPautaLocal();
    popularFiltroMarcasPauta();
    renderListaPauta();

    if (stateComite.itemSelecionado) {
        selecionarProdutoPauta(stateComite.itemSelecionado.sku);
    } else {
        const v = document.getElementById('vazio-raiox-comite');
        const c = document.getElementById('conteudo-raiox-comite');
        if (v) v.style.display = 'block';
        if (c) c.style.display = 'none';
    }

    try {
        fetch('/api/coordenacao/remover', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sku: sku })
        }).catch(() => {});
    } catch (e) {}
}

// 6. Adicionar Item Avulso de Sugestão de Fornecedor
async function adicionarItemAvulsoPauta(sku) {
    await adicionarSkusPauta([sku]);
}

// 6.1 Puxar SKU Manualmente para a Pauta do Comitê
async function adicionarSkuAvulsoPauta() {
    const input = document.getElementById('input-add-sku-pauta');
    if (!input) return;
    const skuRaw = input.value.trim();
    if (!skuRaw) {
        alert('Por favor, informe um SKU para puxar para o Comitê.');
        return;
    }
    input.value = '';
    const cleanSku = String(skuRaw).trim().toUpperCase();
    await adicionarSkusPauta([cleanSku]);
    selecionarProdutoPauta(cleanSku);
}

// 6.2 Gerar Requisição de Compra no Omie dos Itens Selecionados na Pauta
function gerarRequisicaoSelecionadosPauta() {
    if (!stateComite.selecionados || stateComite.selecionados.size === 0) {
        alert('⚠️ Selecione ao menos um produto na Pauta usando os checkboxes para criar a Requisição de Compra.');
        return;
    }

    const itensParaRequisicao = [];
    stateComite.selecionados.forEach(sku => {
        const itemPauta = stateComite.itens.find(i => i.sku === sku);
        const pProd = state.produtos.find(p => p.sku === sku);

        const qtdAprovada = itemPauta?.qtd_sugerida > 0 ? itemPauta.qtd_sugerida : (itemPauta?.lote_minimo > 0 ? itemPauta.lote_minimo : 1);
        const custoUnit = itemPauta?.cmc > 0 ? itemPauta.cmc : (pProd?.cmc > 0 ? pProd.cmc : (itemPauta?.valor_unitario || 27.00));

        const itemObj = pProd ? { ...pProd } : {
            sku: sku,
            nome: itemPauta?.nome || sku,
            familia: itemPauta?.familia || 'OUTROS',
            marca: itemPauta?.marca || 'SHALOM',
            matriz: itemPauta?.matriz_fisico || 0,
            matriz_reservado: 0
        };

        itemObj.quantidade_sugerida = qtdAprovada;
        itemObj.valor_unitario = custoUnit;
        itensParaRequisicao.push(itemObj);

        state.skusChecadosMatriz.add(sku);
    });

    abrirModalRequisicaoCompra(itensParaRequisicao);
}

// 7. Editar Meta Financeira de Fornecedor
async function editarMetaFinanceiraFornecedor(fornecedor, metaAtual) {
    const novoValorStr = prompt(`Informe a nova meta de pedido mínimo consolidado em R$ para o fornecedor ${fornecedor}:`, metaAtual);
    if (!novoValorStr) return;
    const novoValor = parseFloat(novoValorStr.replace(',', '.'));
    if (isNaN(novoValor) || novoValor < 0) {
        alert('Valor inválido!');
        return;
    }
    stateComite.metas[fornecedor] = novoValor;
    salvarPautaLocal();
    if (stateComite.itemSelecionado) {
        renderRaioXComite(stateComite.itemSelecionado);
    }

    try {
        fetch('/api/coordenacao/salvar_meta', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fornecedor: fornecedor, meta_valor: novoValor })
        }).catch(() => {});
    } catch (e) {}
}

// 8. Limpar Pauta Completa
async function limparPautaCompleta() {
    if (!confirm('Tem certeza que deseja LIMPAR todos os itens da Pauta da Coordenação?')) return;
    stateComite.itens = [];
    stateComite.itemSelecionado = null;
    salvarPautaLocal();
    renderListaPauta();

    const v = document.getElementById('vazio-raiox-comite');
    const c = document.getElementById('conteudo-raiox-comite');
    if (v) v.style.display = 'block';
    if (c) c.style.display = 'none';

    try {
        fetch('/api/coordenacao/remover', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ todos: true })
        }).catch(() => {});
    } catch (e) {}
}

// 9. Gerar Ata Executiva da Reunião em PDF
function gerarAtaComitePdf() {
    if (!stateComite.itens || stateComite.itens.length === 0) {
        alert('A pauta está vazia. Adicione produtos antes de gerar a ata.');
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('p', 'mm', 'a4');

    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Ata do Comitê de Decisão & Produção — Edições Shalom', 14, 18);

    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(10);
    const agora = new Date().toLocaleString('pt-BR');
    doc.text(`Data da Reunião: ${agora} | Total de Itens Avaliados: ${stateComite.itens.length}`, 14, 25);
    doc.line(14, 28, 196, 28);

    let y = 35;
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('SKU', 14, y);
    doc.text('Produto / Marca', 35, y);
    doc.text('Estoque', 105, y);
    doc.text('Decisão', 125, y);
    doc.text('Parecer / Justificativa', 150, y);
    doc.line(14, y + 2, 196, y + 2);
    y += 7;

    doc.setFont('Helvetica', 'normal');
    stateComite.itens.forEach(item => {
        if (y > 275) {
            doc.addPage();
            y = 20;
        }

        doc.text(String(item.sku), 14, y);
        const nomeCortado = (item.nome || '').substring(0, 32);
        doc.text(`${nomeCortado} (${item.marca || 'SH'})`, 35, y);
        doc.text(`${item.matriz_fisico || 0} un`, 105, y);

        const dec = item.decisao || 'PENDENTE';
        doc.text(dec, 125, y);

        const obs = (item.observacao || '-').substring(0, 24);
        doc.text(obs, 150, y);

        y += 6;
    });

    doc.save(`Ata_Comite_Producao_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// Enviar SKU Individual diretamente (ex: pelo Modal de Diagnóstico da Matriz)
async function enviarSkuIndividualParaCoordenacao(sku) {
    if (!sku) return;
    await adicionarSkusPauta([sku]);
    alert(`✅ SKU ${sku} adicionado à Pauta do Comitê de Decisão!`);
    if (confirm('Deseja abrir a Aba 8 (Comitê de Decisão) agora para analisá-lo?')) {
        const tabBtn = document.querySelector('.nav-tab[data-tab="tab-comite-decisao"]');
        if (tabBtn) tabBtn.click();
    }
}

// Adicionar SKU digitado diretamente na Aba 8
async function adicionarSkuAvulsoPauta() {
    const input = document.getElementById('input-add-sku-pauta');
    if (!input || !input.value.trim()) {
        alert('Digite o código SKU do produto para adicionar à pauta.');
        return;
    }
    const sku = input.value.trim().toUpperCase();
    input.value = '';
    await adicionarSkusPauta([sku]);
    alert(`✅ SKU ${sku} adicionado à Pauta do Comitê de Decisão!`);
}

// Exposição global das funções do Comitê de Decisão
window.adicionarSkuAvulsoPauta = adicionarSkuAvulsoPauta;
window.enviarSelecionadosParaCoordenacao = enviarSelecionadosParaCoordenacao;
window.enviarSkuIndividualParaCoordenacao = enviarSkuIndividualParaCoordenacao;
window.carregarPautaCoordenacao = carregarPautaCoordenacao;
window.renderListaPauta = renderListaPauta;
window.filtrarListaPauta = filtrarListaPauta;
window.selecionarProdutoPauta = selecionarProdutoPauta;
window.salvarLotePeloComite = salvarLotePeloComite;
window.registrarDecisaoComite = registrarDecisaoComite;
window.removerItemPauta = removerItemPauta;
window.editarMetaFinanceiraFornecedor = editarMetaFinanceiraFornecedor;
window.limparPautaCompleta = limparPautaCompleta;
window.adicionarItemAvulsoPauta = adicionarItemAvulsoPauta;
window.adicionarSkusPauta = adicionarSkusPauta;
window.gerarAtaComitePdf = gerarAtaComitePdf;

// ==========================================================================
// MÓDULO DE CONSIGNAÇÃO & LIVRARIAS (IDA E VOLTA)
// ==========================================================================

let stateConsignacao = {
    clienteAtual: null,
    remessasDisponiveis: [],
    remessasSelecionadas: [],
    itensUnificados: [],
    condicaoComercial: 'A_VISTA_AUTO',
    atingeVolume5000: false,
    descontoPadraoPct: 30.0,
    acertoId: null,
    codigoAcerto: null,
    statusAcerto: 'EM_CONFERENCIA'
};

function calcularDescontoPoliticaComercialClient(it, condicao = 'A_VISTA_AUTO', atingeVolume5000 = false) {
    const s = String(it.sku || '').trim().toUpperCase();
    const d = String(it.descricao || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    let f = String(it.familia || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

    // 1. Exceções Rígidas
    if (s === '008693' || s === '8693') return condicao.includes('PRAZO') ? 30.0 : 35.0;
    if (s === 'PRD00228' || s === 'PRD00609') return 0.0;
    if (d.includes('ASSEMBLEIA GERAL') && d.includes('2024')) return 0.0;
    if (d.includes('MANUAL') && d.includes('RECICLAGEM') && d.includes('2026')) return 0.0;
    if (d.includes('REMESSA CD') || d.includes('TRANSFERENCIA')) return 0.0;
    if (d.includes('MARCADOR') || d.includes('CARDS') || d.includes('IMPRESSO - CARD') || s.startsWith('P6125')) return 0.0;

    // Inferência caso não tenha família cadastrada ou esteja como DIVERSOS
    if (!f || f === 'NONE' || f === 'DIVERSOS') {
        if (d.includes('CAMISA') || d.includes('BABY LOOK')) f = 'CAMISAS';
        else if (d.includes('BONE')) f = 'BONE';
        else if (d.includes('TERCO') || d.includes('ROSARIO')) f = 'TERCO';
        else if (d.includes('ICONE')) f = 'ICONE';
        else if (d.includes('IMAGEM')) f = 'IMAGEM';
        else if (d.includes('PANO')) f = 'PANO';
        else if (d.includes('VELA')) f = 'VELA';
        else if (d.includes('TOALHA')) f = 'TOALHAS';
        else if (d.includes('AGENDA')) f = 'AGENDAS';
        else if (d.includes('LITURGIA')) f = 'LITURGIA';
        else if (d.includes('CADERNETA') || d.includes('BLOCO') || d.includes('CANETA')) f = 'PAPELARIA';
        else if (d.includes('BIBLIA')) f = 'BIBLIAS';
        else if (d.includes('MANUAL')) f = 'MANUAL';
        else if (d.includes('COMBO') || d.includes('NATAL')) f = 'SAZONAIS';
        else f = 'ESPIRITUALIDADE - EDICOES';
        if (!it.familia || it.familia === 'DIVERSOS') {
            it.familia = f;
        }
    }

    // 2. Grupo Especial (50% por Volume)
    const grupo50 = f.includes('EDICAO') || f.includes('EDICO') || ['ESTUDO BIBLICO', 'INFANTIL', 'ORDO AMORIS', 'PHILIPPOS', 'ESPIRITUALIDADE - EDICOES'].includes(f);
    if (grupo50) {
        if (condicao.includes('PRAZO')) return 35.0;
        if (condicao === 'A_VISTA_NORMAL') return 40.0;
        return atingeVolume5000 ? 50.0 : 40.0;
    }

    // 3. Agendas
    if (f === 'AGENDAS') return condicao.includes('PRAZO') ? 30.0 : 35.0;

    // 4. Liturgia
    if (f === 'LITURGIA') return 35.0;

    // 5. Bíblias / Documentos / Escuta / Terceiros / Sazonais
    if (f.includes('BIBLIA') || f.includes('DOCUMENTOS') || ['ESCUTA', 'ESPIRITUALIDADE - TERCEIROS', 'TE SEGUIREI', 'SAZONAIS'].includes(f)) {
        return 30.0;
    }

    // 6. Papelaria
    if (f === 'PAPELARIA') return condicao.includes('PRAZO') ? 20.0 : 25.0;

    // 7. Pano, Rosário, Terço, Imagem, Ícone, Acessórios, Boné, Camisas
    if (['PANO', 'ROSARIO', 'TERCO', 'IMAGEM', 'ICONE', 'ACESSORIOS', 'BONE', 'CAMISAS'].includes(f)) {
        return 20.0;
    }

    // 8. Vela, Toalhas
    if (['VELA', 'TOALHAS'].includes(f)) return condicao.includes('PRAZO') ? 10.0 : 15.0;

    // 9. Manual
    if (f === 'MANUAL') return condicao.includes('PRAZO') ? 0.0 : 10.0;

    // 10. Outros
    return 0.0;
}

function inicializarModuloConsignacao() {
    const inputBusca = document.getElementById('input-busca-cliente-consignacao');
    const btnBusca = document.getElementById('btn-buscar-cliente-consignacao');
    const btnUnificar = document.getElementById('btn-unificar-remessas-consignacao');
    const inputBip = document.getElementById('input-leitor-bipagem-consignacao');
    const inputFiltroItens = document.getElementById('input-filtro-itens-consignacao');
    const btnRetornarTudo = document.getElementById('btn-retornar-tudo');
    const btnZerarRetorno = document.getElementById('btn-zerar-retorno');
    const btnGerarPdf = document.getElementById('btn-gerar-espelho-consignacao-pdf');
    const btnReconferir = document.getElementById('btn-reconferir-consignacao');
    const btnIntegrar = document.getElementById('btn-integrar-omie-consignacao');
    const btnRecarregarHist = document.getElementById('btn-recarregar-historico-acertos');

    if (btnBusca && !btnBusca._init) {
        btnBusca._init = true;
        btnBusca.addEventListener('click', () => {
            const termo = (inputBusca?.value || '').trim();
            if (termo) buscarClientesConsignacao(termo);
        });
        inputBusca?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                const termo = (inputBusca.value || '').trim();
                if (termo) buscarClientesConsignacao(termo);
            }
        });
    }

    const selCond = document.getElementById('select-condicao-comercial-consignacao');
    const wrapFixo = document.getElementById('wrapper-desconto-fixo');
    const inputFixo = document.getElementById('input-desconto-consignacao-global');
    const btnRecalcDesc = document.getElementById('btn-recalcular-descontos-consignacao');

    if (selCond && !selCond._init) {
        selCond._init = true;
        selCond.addEventListener('change', () => {
            stateConsignacao.condicaoComercial = selCond.value;
            if (wrapFixo) wrapFixo.style.display = (selCond.value === 'FIXO') ? 'flex' : 'none';
            stateConsignacao.itensUnificados.forEach(it => delete it._descontoManual);
            recalcularTotaisConsignacao();
            renderizarTabelaConsignacao();
            salvarRascunhoConsignacaoLocal();
        });
    }

    if (btnRecalcDesc && !btnRecalcDesc._init) {
        btnRecalcDesc._init = true;
        btnRecalcDesc.addEventListener('click', () => {
            stateConsignacao.itensUnificados.forEach(it => {
                delete it._descontoManual;
            });
            recalcularTotaisConsignacao();
            renderizarTabelaConsignacao();
            salvarRascunhoConsignacaoLocal();
            alert('Descontos recalculados com sucesso com base nas famílias oficiais de cada produto e na condição comercial selecionada!');
        });
    }

    if (inputFixo && !inputFixo._init) {
        inputFixo._init = true;
        inputFixo.addEventListener('input', () => {
            if (stateConsignacao.condicaoComercial === 'FIXO') {
                recalcularTotaisConsignacao();
                renderizarTabelaConsignacao();
            }
        });
    }

    if (btnUnificar && !btnUnificar._init) {
        btnUnificar._init = true;
        btnUnificar.addEventListener('click', unificarRemessasSelecionadas);
    }

    if (inputBip && !inputBip._init) {
        inputBip._init = true;
        inputBip.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                const codigo = inputBip.value.trim();
                inputBip.value = '';
                if (codigo) processarBipagemItem(codigo);
            }
        });
    }

    if (inputFiltroItens && !inputFiltroItens._init) {
        inputFiltroItens._init = true;
        inputFiltroItens.addEventListener('input', () => {
            filtrarTabelaConsignacao(inputFiltroItens.value.trim().toLowerCase());
        });
    }

    if (btnRetornarTudo && !btnRetornarTudo._init) {
        btnRetornarTudo._init = true;
        btnRetornarTudo.addEventListener('click', () => {
            stateConsignacao.itensUnificados.forEach(it => {
                it.qtd_retorno = it.qtd_enviada;
                it.qtd_vendida = 0;
                it.valor_total_liquido = 0;
            });
            renderizarTabelaConsignacao();
            recalcularTotaisConsignacao();
            salvarRascunhoConsignacaoLocal();
        });
    }

    if (btnZerarRetorno && !btnZerarRetorno._init) {
        btnZerarRetorno._init = true;
        btnZerarRetorno.addEventListener('click', () => {
            stateConsignacao.itensUnificados.forEach(it => {
                it.qtd_retorno = 0;
                it.qtd_vendida = it.qtd_enviada;
                const descVal = it.preco_unitario * (it.desconto_pct / 100);
                const precoLiq = it.preco_unitario - descVal;
                it.valor_total_liquido = it.qtd_vendida * precoLiq;
            });
            renderizarTabelaConsignacao();
            recalcularTotaisConsignacao();
            salvarRascunhoConsignacaoLocal();
        });
    }

    if (btnGerarPdf && !btnGerarPdf._init) {
        btnGerarPdf._init = true;
        btnGerarPdf.addEventListener('click', gerarEspelhoConsignacaoPDF);
    }

    if (btnReconferir && !btnReconferir._init) {
        btnReconferir._init = true;
        btnReconferir.addEventListener('click', reconferirConsignacao);
    }

    if (btnIntegrar && !btnIntegrar._init) {
        btnIntegrar._init = true;
        btnIntegrar.addEventListener('click', confirmarIntegracaoOmieConsignacao);
    }

    if (btnRecarregarHist && !btnRecarregarHist._init) {
        btnRecarregarHist._init = true;
        btnRecarregarHist.addEventListener('click', carregarHistoricoAcertosConsignacao);
    }

    carregarHistoricoAcertosConsignacao();
}

async function buscarClientesConsignacao(termo) {
    const listaBox = document.getElementById('lista-clientes-consignacao-resultado');
    const gridClientes = document.getElementById('grid-clientes-consignacao');
    if (!listaBox || !gridClientes) return;

    gridClientes.innerHTML = '<div style="color: #38bdf8; padding: 12px;"><i class="fa-solid fa-spinner fa-spin"></i> Buscando no Omie ERP...</div>';
    listaBox.style.display = 'block';

    try {
        const resp = await fetch(`/api/consignacao/clientes?q=${encodeURIComponent(termo)}`);
        const data = await resp.json();
        const clientes = data.clientes || [];

        if (clientes.length === 0) {
            gridClientes.innerHTML = `<div style="color: var(--text-muted); padding: 12px;">Nenhum cliente encontrado com o termo "<strong>${termo}</strong>".</div>`;
            return;
        }

        gridClientes.innerHTML = '';
        clientes.forEach(cli => {
            const card = document.createElement('div');
            card.className = 'card';
            card.style.cssText = 'background: #111b2e; border: 1px solid #1e2f4c; padding: 12px 14px; border-radius: 8px; cursor: pointer; transition: all 0.2s;';
            card.innerHTML = `
                <div style="font-weight: 700; color: #f1f5f9; font-size: 0.92rem; margin-bottom: 3px;">${cli.nome_fantasia || cli.razao_social}</div>
                <div style="font-size: 0.78rem; color: #38bdf8;">${cli.razao_social || ''}</div>
                <div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 4px;">CNPJ/CPF: ${cli.cnpj_cpf || '-'} ${cli.cidade ? `| ${cli.cidade}/${cli.estado || ''}` : ''}</div>
            `;
            card.onmouseenter = () => card.style.borderColor = '#38bdf8';
            card.onmouseleave = () => card.style.borderColor = '#1e2f4c';
            card.onclick = () => selecionarClienteConsignacao(cli);
            gridClientes.appendChild(card);
        });

    } catch (e) {
        gridClientes.innerHTML = `<div style="color: #f87171; padding: 12px;">Erro ao buscar clientes: ${e.message}</div>`;
    }
}

async function selecionarClienteConsignacao(cliente) {
    stateConsignacao.clienteAtual = cliente;
    const areaRemessas = document.getElementById('area-remessas-consignacao');
    const lblNome = document.getElementById('lbl-cliente-selecionado-nome');
    const lblDoc = document.getElementById('lbl-cliente-selecionado-doc');
    const gridRemessas = document.getElementById('grid-remessas-cliente');

    if (lblNome) lblNome.innerText = cliente.nome_fantasia || cliente.razao_social;
    if (lblDoc) lblDoc.innerText = `CNPJ/CPF: ${cliente.cnpj_cpf || '-'} | Cód. Omie: ${cliente.codigo_cliente}`;

    if (areaRemessas) areaRemessas.style.display = 'block';
    if (gridRemessas) gridRemessas.innerHTML = '<div style="color: #38bdf8; padding: 12px;"><i class="fa-solid fa-spinner fa-spin"></i> Carregando remessas emitidas no Omie...</div>';

    try {
        const resp = await fetch(`/api/consignacao/remessas?nCodCli=${cliente.codigo_cliente}`);
        const data = await resp.json();
        const remessas = data.remessas || [];
        stateConsignacao.remessasDisponiveis = remessas;

        if (remessas.length === 0) {
            gridRemessas.innerHTML = '<div style="color: var(--text-muted); padding: 12px;">Nenhuma remessa em aberto encontrada para este cliente.</div>';
            return;
        }

        gridRemessas.innerHTML = '';
        remessas.forEach(r => {
            const card = document.createElement('div');
            card.style.cssText = 'background: #0f1c33; border: 1px solid #1e3a63; padding: 12px 14px; border-radius: 8px; display: flex; align-items: center; gap: 12px; cursor: pointer;';
            const badgeFat = (r.faturada === 'S')
                ? '<span class="badge" style="background: rgba(16, 185, 129, 0.2); color: #34d399; font-size: 0.72rem; padding: 2px 6px;"><i class="fa-solid fa-file-invoice"></i> Faturada</span>'
                : '<span class="badge" style="background: rgba(245, 158, 11, 0.2); color: #fbbf24; font-size: 0.72rem; padding: 2px 6px;"><i class="fa-solid fa-hand"></i> Manual / Não Faturada</span>';
            card.innerHTML = `
                <input type="checkbox" id="chk-rem-${r.nCodRem}" value="${r.nCodRem}" class="chk-remessa-consignacao" style="width: 18px; height: 18px; cursor: pointer;" checked>
                <div style="flex: 1;">
                    <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px;">
                        <strong style="color: #ffffff; font-size: 0.95rem;">Remessa #${r.numero_remessa}</strong>
                        <div style="display: flex; gap: 6px;">
                            ${badgeFat}
                            <span class="badge" style="background: rgba(148, 163, 184, 0.15); color: #94a3b8; font-size: 0.75rem;">${r.etapa || 'Concluído'}</span>
                        </div>
                    </div>
                    <div style="font-size: 0.78rem; color: var(--text-muted); margin-top: 3px;">
                        Data: <strong>${r.data_previsao}</strong> | NF: <strong>${r.numero_nf || '-'}</strong>
                    </div>
                    <div style="font-size: 0.85rem; color: #38bdf8; font-weight: 700; margin-top: 2px;">
                        Valor: R$ ${parseFloat(r.valor_total || 0).toFixed(2).replace('.', ',')}
                    </div>
                </div>
            `;
            card.onclick = (e) => {
                if (e.target.tagName !== 'INPUT') {
                    const chk = card.querySelector('input');
                    if (chk) chk.checked = !chk.checked;
                }
            };
            gridRemessas.appendChild(card);
        });

    } catch (e) {
        if (gridRemessas) gridRemessas.innerHTML = `<div style="color: #f87171; padding: 12px;">Erro ao carregar remessas: ${e.message}</div>`;
    }
}

async function unificarRemessasSelecionadas() {
    const chks = document.querySelectorAll('.chk-remessa-consignacao:checked');
    const remessasIds = Array.from(chks).map(c => parseInt(c.value));

    if (remessasIds.length === 0) {
        alert('Por favor, selecione ao menos uma remessa para unificar.');
        return;
    }

    const btnUnificar = document.getElementById('btn-unificar-remessas-consignacao');
    const originalText = btnUnificar.innerHTML;
    btnUnificar.disabled = true;
    btnUnificar.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Consolidando produtos das remessas...';

    const descInput = document.getElementById('input-desconto-consignacao-global');
    const descontoGlobal = parseFloat(descInput?.value || 30.0);
    stateConsignacao.descontoPadraoPct = descontoGlobal;

    try {
        const resp = await fetch('/api/consignacao/unificar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                remessas: remessasIds,
                desconto_padrao_pct: descontoGlobal
            })
        });

        const data = await resp.json();
        if (!data.success) {
            alert('Erro ao unificar remessas: ' + (data.message || ''));
            return;
        }

        const resultado = data.data;
        stateConsignacao.remessasSelecionadas = resultado.remessas || [];
        stateConsignacao.itensUnificados = (resultado.itens || []).map(it => {
            const sku = String(it.sku || '').trim();
            const ncod = parseInt(it.codigo_produto_omie || it.codigo_produto || 0);
            const pCat = (state.produtos || []).find(p => 
                String(p.sku || '').trim() === sku || 
                String(p.codigo || '').trim() === sku || 
                (ncod && p.id_produto == ncod)
            );
            const eanProd = it.ean || it.codigo_barras || (pCat ? (pCat.ean || pCat.codigo_barras || '') : '');
            const famProd = it.familia || (pCat ? (pCat.familia || '') : '');
            return {
                ...it,
                familia: famProd,
                ean: eanProd,
                codigo_barras: eanProd
            };
        });
        stateConsignacao.statusAcerto = 'EM_CONFERENCIA';
        stateConsignacao.codigoAcerto = `AC-${new Date().toISOString().replace(/\D/g, '').substring(0, 14)}`;

        // Alterna para Etapa 2
        document.getElementById('painel-consignacao-etapa1').style.display = 'none';
        document.getElementById('painel-consignacao-etapa2').style.display = 'block';

        atualizarStepperConsignacao(2);

        renderizarTabelaConsignacao();
        recalcularTotaisConsignacao();

        // Focar no input de bipagem
        setTimeout(() => {
            const inputBip = document.getElementById('input-leitor-bipagem-consignacao');
            if (inputBip) inputBip.focus();
        }, 150);

        salvarRascunhoConsignacaoLocal();

    } catch (e) {
        alert('Erro de comunicação: ' + e.message);
    } finally {
        btnUnificar.disabled = false;
        btnUnificar.innerHTML = originalText;
    }
}

function renderizarTabelaConsignacao(itensParaExibir = null) {
    const tbody = document.getElementById('tbody-consignacao-itens');
    if (!tbody) return;

    const itens = itensParaExibir || stateConsignacao.itensUnificados;
    tbody.innerHTML = '';

    if (itens.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; color: var(--text-muted); padding: 30px;">Nenhum item na lista.</td></tr>';
        return;
    }

    itens.forEach(it => {
        const tr = document.createElement('tr');
        tr.id = `row-consig-${it.sku}`;
        if (it.qtd_vendida > 0) {
            tr.classList.add('row-vendido-destaque');
        }

        const descVal = it.preco_unitario * (it.desconto_pct / 100);
        const precoLiq = it.preco_unitario - descVal;
        const totalLiq = it.qtd_vendida * precoLiq;

        let remsBadges = '';
        if (it.remessas_origem && typeof it.remessas_origem === 'object') {
            remsBadges = Object.entries(it.remessas_origem).map(([rNum, q]) => 
                `<span class="badge" style="background: rgba(148, 163, 184, 0.15); color: #cbd5e1; font-size: 0.7rem; padding: 2px 6px;">#${rNum} (${q})</span>`
            ).join(' ');
        }

        tr.innerHTML = `
            <td><strong>${it.sku}</strong></td>
            <td>
                <div style="font-weight: 600; color: #f8fafc;">${it.descricao}</div>
                <div style="font-size: 0.72rem; color: #94a3b8;"><i class="fa-solid fa-tag"></i> ${it.familia || 'DIVERSOS'}</div>
            </td>
            <td style="text-align: center; font-weight: 700; color: #38bdf8;">${it.qtd_enviada}</td>
            <td style="text-align: center; background: rgba(56, 189, 248, 0.05);">
                <input type="number" class="table-retorno-input" value="${it.qtd_retorno}" min="0" max="${it.qtd_enviada}" 
                       onchange="alterarRetornoManual('${it.sku}', this.value)">
            </td>
            <td style="text-align: center; background: rgba(16, 185, 129, 0.05);">
                <strong style="color: ${it.qtd_vendida > 0 ? '#10b981' : '#64748b'}; font-size: 1rem;">${it.qtd_vendida}</strong>
            </td>
            <td style="text-align: right; color: var(--text-muted);">R$ ${it.preco_unitario.toFixed(2).replace('.', ',')}</td>
            <td style="text-align: center; color: #38bdf8;">
                <input type="number" class="form-control" value="${it.desconto_pct}" min="0" max="100" style="width: 52px; display: inline-block; padding: 2px 4px; text-align: center; font-weight: 600; font-size: 0.8rem;" onchange="alterarDescontoItemManual('${it.sku}', this.value)">%
            </td>
            <td style="text-align: right;">
                <strong style="color: ${totalLiq > 0 ? '#10b981' : '#64748b'};">R$ ${totalLiq.toFixed(2).replace('.', ',')}</strong>
            </td>
            <td>${remsBadges}</td>
        `;

        tbody.appendChild(tr);
    });
}

function alterarDescontoItemManual(sku, val) {
    const it = stateConsignacao.itensUnificados.find(x => x.sku === sku);
    if (!it) return;
    it.desconto_pct = parseFloat(val) || 0.0;
    it._descontoManual = true;
    recalcularTotaisConsignacao();
    renderizarTabelaConsignacao();
    salvarRascunhoConsignacaoLocal();
}

function alterarRetornoManual(sku, valStr) {
    const it = stateConsignacao.itensUnificados.find(x => x.sku === sku);
    if (!it) return;

    let ret = parseInt(valStr) || 0;
    if (ret < 0) ret = 0;
    if (ret > it.qtd_enviada) {
        alert(`O retorno não pode ser maior do que o enviado (${it.qtd_enviada} un).`);
        ret = it.qtd_enviada;
    }

    it.qtd_retorno = ret;
    it.qtd_vendida = Math.max(0, it.qtd_enviada - ret);

    const descVal = it.preco_unitario * (it.desconto_pct / 100);
    const precoLiq = it.preco_unitario - descVal;
    it.valor_total_liquido = it.qtd_vendida * precoLiq;

    renderizarTabelaConsignacao();
    recalcularTotaisConsignacao();
    salvarRascunhoConsignacaoLocal();
}

function processarBipagemItem(codigoBipado) {
    const inputMult = document.getElementById('input-qtd-multiplicador-bip');
    const mult = parseInt(inputMult?.value || 1);

    const termo = String(codigoBipado || '').trim().toUpperCase();
    const termoSemZero = termo.replace(/^0+/, '');
    let it = stateConsignacao.itensUnificados.find(x => {
        const sku = String(x.sku || '').toUpperCase();
        const pid = String(x.codigo_produto || '');
        const ean = String(x.ean || x.codigo_barras || '').toUpperCase();
        if (sku === termo || pid === termo || ean === termo) return true;
        if (termoSemZero && (sku.replace(/^0+/, '') === termoSemZero || pid === termoSemZero || (ean && ean.replace(/^0+/, '') === termoSemZero))) return true;
        return false;
    });

    // Fallback inteligente: se não encontrou diretamente no item, busca no catálogo global pelo EAN/código
    if (!it && Array.isArray(state.produtos)) {
        const prodCat = state.produtos.find(p => {
            const pSku = String(p.sku || p.codigo || '').toUpperCase();
            const pEan = String(p.ean || p.codigo_barras || '').toUpperCase();
            const pId = String(p.id_produto || '');
            if (pSku === termo || pEan === termo || pId === termo) return true;
            if (termoSemZero && (pSku.replace(/^0+/, '') === termoSemZero || (pEan && pEan.replace(/^0+/, '') === termoSemZero) || pId === termoSemZero)) return true;
            return false;
        });
        if (prodCat) {
            const prodSku = String(prodCat.sku || prodCat.codigo || '').toUpperCase();
            const prodId = String(prodCat.id_produto || '');
            it = stateConsignacao.itensUnificados.find(x => {
                const xSku = String(x.sku || '').toUpperCase();
                const xPid = String(x.codigo_produto || '');
                return xSku === prodSku || (prodId && xPid === prodId);
            });
            if (it && !it.ean) {
                it.ean = prodCat.ean || prodCat.codigo_barras || termo;
            }
        }
    }

    if (!it) {
        // Toca alerta sonoro de não encontrado
        tocarBeepFeedback(false);
        alert(`Produto "${codigoBipado}" (SKU / Código / EAN) não faz parte das remessas selecionadas!`);
        return;
    }

    if (it.qtd_retorno + mult > it.qtd_enviada) {
        tocarBeepFeedback(false);
        alert(`Atenção: A quantidade de retorno (${it.qtd_retorno + mult}) ultrapassa o total enviado (${it.qtd_enviada})!`);
        return;
    }

    it.qtd_retorno += mult;
    it.qtd_vendida = Math.max(0, it.qtd_enviada - it.qtd_retorno);

    const descVal = it.preco_unitario * (it.desconto_pct / 100);
    const precoLiq = it.preco_unitario - descVal;
    it.valor_total_liquido = it.qtd_vendida * precoLiq;

    tocarBeepFeedback(true);
    renderizarTabelaConsignacao();
    recalcularTotaisConsignacao();
    salvarRascunhoConsignacaoLocal();

    // Rolar até a linha alterada e piscar
    const tr = document.getElementById(`row-consig-${it.sku}`);
    if (tr) {
        tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
        tr.style.transition = 'background-color 0.4s';
        tr.style.backgroundColor = 'rgba(56, 189, 248, 0.3)';
        setTimeout(() => {
            tr.style.backgroundColor = '';
        }, 600);
    }
}

function tocarBeepFeedback(sucesso = true) {
    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.type = sucesso ? 'sine' : 'sawtooth';
        osc.frequency.setValueAtTime(sucesso ? 880 : 300, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
        osc.start();
        osc.stop(audioCtx.currentTime + (sucesso ? 0.1 : 0.25));
    } catch (e) {
        // Áudio não suportado ou bloqueado
    }
}

function recalcularTotaisConsignacao() {
    stateConsignacao.itensUnificados.forEach(it => {
        const env = parseFloat(it.qtd_enviada) || 0;
        const ret = parseFloat(it.qtd_retorno) || 0;
        it.qtd_vendida = Math.max(0, env - ret);
    });
    const cond = stateConsignacao.condicaoComercial || 'A_VISTA_AUTO';

    // Se estiver em modo automático por política, simula corte de volume R$ 5.000 para liberar 50%
    if (cond === 'FIXO') {
        const descFixo = parseFloat(document.getElementById('input-desconto-consignacao-global')?.value || 30.0);
        stateConsignacao.itensUnificados.forEach(it => {
            if (!it._descontoManual) it.desconto_pct = descFixo;
        });
    } else {
        let simLiq = 0.0;
        stateConsignacao.itensUnificados.forEach(it => {
            if (it.qtd_vendida > 0) {
                const descSim = calcularDescontoPoliticaComercialClient(it, cond, true);
                simLiq += (it.qtd_vendida * it.preco_unitario * (1 - descSim / 100));
            }
        });
        const atingeVolume = (simLiq > 5000.0);
        stateConsignacao.atingeVolume5000 = atingeVolume;

        stateConsignacao.itensUnificados.forEach(it => {
            if (!it._descontoManual) {
                it.desconto_pct = calcularDescontoPoliticaComercialClient(it, cond, atingeVolume);
            }
        });
    }

    let totEnv = 0;
    let totRet = 0;
    let totVend = 0;
    let totBruto = 0.0;
    let totLiq = 0.0;

    stateConsignacao.itensUnificados.forEach(it => {
        totEnv += it.qtd_enviada;
        totRet += it.qtd_retorno;
        totVend += it.qtd_vendida;

        totBruto += (it.qtd_vendida * it.preco_unitario);
        const descVal = it.preco_unitario * (it.desconto_pct / 100);
        const precoLiq = it.preco_unitario - descVal;
        totLiq += (it.qtd_vendida * precoLiq);
    });

    const elEnv = document.getElementById('metric-consig-enviado');
    const elRet = document.getElementById('metric-consig-retorno');
    const elVend = document.getElementById('metric-consig-vendido');
    const elTotLiq = document.getElementById('metric-consig-total-liq');
    const elTotLiqLbl = document.getElementById('lbl-metric-desc-consignacao');

    if (elEnv) elEnv.innerText = totEnv;
    if (elRet) elRet.innerText = totRet;
    if (elVend) elVend.innerText = totVend;
    if (elTotLiq) elTotLiq.innerText = `R$ ${totLiq.toFixed(2).replace('.', ',')}`;

    if (elTotLiqLbl) {
        if (cond === 'FIXO') {
            elTotLiqLbl.innerText = `Líquido (Desconto Fixo)`;
        } else if (stateConsignacao.atingeVolume5000) {
            elTotLiqLbl.innerText = `Líquido c/ Volume 50% (> R$ 5.000)`;
        } else if (cond === 'A_PRAZO') {
            elTotLiqLbl.innerText = `Líquido A Prazo (Política Comercial)`;
        } else {
            elTotLiqLbl.innerText = `Líquido À Vista (Política Comercial)`;
        }
    }

    const badgeVol = document.getElementById('badge-status-volume-consignacao');
    if (badgeVol) {
        if (cond === 'FIXO') {
            badgeVol.style.background = 'rgba(148, 163, 184, 0.15)';
            badgeVol.style.color = '#cbd5e1';
            badgeVol.style.borderColor = 'rgba(148, 163, 184, 0.3)';
            badgeVol.innerHTML = '<i class="fa-solid fa-calculator"></i> Desconto Fixo Manual Ativo';
        } else if (stateConsignacao.atingeVolume5000) {
            badgeVol.style.background = 'rgba(16, 185, 129, 0.2)';
            badgeVol.style.color = '#34d399';
            badgeVol.style.borderColor = 'rgba(16, 185, 129, 0.4)';
            badgeVol.innerHTML = '<i class="fa-solid fa-rocket"></i> Volume &gt; R$ 5.000 Atingido! (50% Liberado no Grupo Edições)';
        } else if (cond === 'A_PRAZO') {
            badgeVol.style.background = 'rgba(234, 179, 8, 0.15)';
            badgeVol.style.color = '#fbbf24';
            badgeVol.style.borderColor = 'rgba(234, 179, 8, 0.3)';
            badgeVol.innerHTML = '<i class="fa-solid fa-calendar"></i> Condição A Prazo (35% Edições / 20% Camisas)';
        } else {
            badgeVol.style.background = 'rgba(56, 189, 248, 0.15)';
            badgeVol.style.color = '#38bdf8';
            badgeVol.style.borderColor = 'rgba(56, 189, 248, 0.3)';
            badgeVol.innerHTML = '<i class="fa-solid fa-info-circle"></i> À Vista Normal (40% Edições — corte de volume é R$ 5.000)';
        }
    }

    stateConsignacao.totalEnviado = totEnv;
    stateConsignacao.totalRetorno = totRet;
    stateConsignacao.totalVendido = totVend;
    stateConsignacao.valorTotalBruto = totBruto;
    stateConsignacao.valorTotalDesconto = totBruto - totLiq;
    stateConsignacao.valorTotalLiquido = totLiq;
}

function filtrarTabelaConsignacao(termo) {
    if (!termo) {
        renderizarTabelaConsignacao();
        return;
    }
    const filtrados = stateConsignacao.itensUnificados.filter(x => 
        x.sku.toLowerCase().includes(termo) || 
        x.descricao.toLowerCase().includes(termo)
    );
    renderizarTabelaConsignacao(filtrados);
}

function salvarRascunhoConsignacaoLocal() {
    try {
        localStorage.setItem('drp_rascunho_consignacao', JSON.stringify(stateConsignacao));
    } catch (e) {
        // LocalStorage quota
    }
}

async function gerarEspelhoConsignacaoPDF() {
    if (!window.jspdf || !window.jspdf.jsPDF) {
        alert('Biblioteca jsPDF não carregada. Verifique sua conexão.');
        return;
    }

    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

        const cli = stateConsignacao.clienteAtual || {};
        const listaItens = Array.isArray(stateConsignacao.itensUnificados) ? stateConsignacao.itensUnificados : [];
        const itensVendidos = listaItens.filter(x => (parseFloat(x.qtd_vendida) || 0) > 0);
        const listaRems = Array.isArray(stateConsignacao.remessasSelecionadas) ? stateConsignacao.remessasSelecionadas : [];
        const remsNums = listaRems.map(r => `#${r.numero_remessa || r}`).join(', ') || '-';
        const nomeCli = String(cli.nome_fantasia || cli.razao_social || cli.nome || 'Cliente');

        // 1. Cabeçalho
        doc.setFillColor(15, 23, 42);
        doc.rect(0, 0, 210, 32, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.setTextColor(255, 255, 255);
        doc.text("EDIÇÕES SHALOM — ESPELHO DE ACERTO DE CONSIGNAÇÃO", 14, 14);

        doc.setFontSize(8.5);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(148, 163, 184);
        doc.text(`Cliente: ${nomeCli} | CNPJ/CPF: ${cli.cnpj_cpf || '-'}`, 14, 21);
        doc.text(`Remessas Unificadas: ${remsNums} | Emissão: ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR')}`, 14, 27);

        // 2. Resumo Financeiro Box (5 Colunas)
        doc.setFillColor(241, 245, 249);
        doc.rect(14, 38, 182, 18, 'F');
        doc.setDrawColor(203, 213, 225);
        doc.rect(14, 38, 182, 18, 'S');

        doc.setFontSize(7.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(71, 85, 105);
        doc.text("TOTAL ENVIADO", 18, 44);
        doc.text("DEVOLVIDO (FÍSICO)", 54, 44);
        doc.text("PEÇAS VENDIDAS", 92, 44);
        doc.text("DESCONTO TOTAL", 126, 44);
        doc.text("FATURAMENTO LÍQUIDO", 158, 44);

        doc.setFontSize(10.5);
        doc.setTextColor(15, 23, 42);
        doc.text(String(stateConsignacao.totalEnviado || 0), 18, 51);
        doc.text(String(stateConsignacao.totalRetorno || 0), 54, 51);
        doc.setTextColor(22, 163, 74);
        doc.text(String(stateConsignacao.totalVendido || 0), 92, 51);
        doc.setTextColor(217, 119, 6);
        doc.text(`R$ ${(parseFloat(stateConsignacao.valorTotalDesconto) || 0).toFixed(2).replace('.', ',')}`, 126, 51);
        doc.setTextColor(2, 132, 199);
        doc.text(`R$ ${(parseFloat(stateConsignacao.valorTotalLiquido) || 0).toFixed(2).replace('.', ',')}`, 158, 51);

        // 3. Tabela de Itens Vendidos
        let y = 65;
        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(`Relação de Livros e Produtos Vendidos (${itensVendidos.length} títulos)`, 14, y);

        y += 5;
        doc.setFillColor(30, 41, 59);
        doc.rect(14, y, 182, 6, 'F');

        doc.setFontSize(7.5);
        doc.setTextColor(255, 255, 255);
        doc.text("SKU", 16, y + 4.2);
        doc.text("Título / Descrição", 35, y + 4.2);
        doc.text("Env.", 100, y + 4.2, { align: 'center' });
        doc.text("Ret.", 114, y + 4.2, { align: 'center' });
        doc.text("Vend.", 128, y + 4.2, { align: 'center' });
        doc.text("Preço Capa", 150, y + 4.2, { align: 'right' });
        doc.text("Desc. %", 168, y + 4.2, { align: 'center' });
        doc.text("Total Líq.", 194, y + 4.2, { align: 'right' });

        y += 6;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(30, 41, 59);

        if (itensVendidos.length === 0) {
            y += 6;
            doc.text("Nenhum item vendido (100% de retorno da mercadoria remetida).", 16, y);
        } else {
            itensVendidos.forEach((it, idx) => {
                if (y > 275) {
                    doc.addPage();
                    y = 15;
                }

                if (idx % 2 === 1) {
                    doc.setFillColor(248, 250, 252);
                    doc.rect(14, y, 182, 5.5, 'F');
                }

                const rawDesc = String(it.descricao || it.nome || '-');
                const descTrunc = rawDesc.length > 36 ? rawDesc.substring(0, 36) + '...' : rawDesc;
                const descPct = parseFloat(it.desconto_pct) || 0;
                const precoUnit = parseFloat(it.preco_unitario ?? it.valor_unitario ?? 0) || 0;
                const qtdVend = parseFloat(it.qtd_vendida) || 0;
                const valLiq = parseFloat(it.valor_total_liquido ?? (qtdVend * precoUnit * (1 - descPct / 100))) || 0;

                doc.text(String(it.sku || '-'), 16, y + 3.8);
                doc.text(descTrunc, 35, y + 3.8);
                doc.text(String(it.qtd_enviada || 0), 100, y + 3.8, { align: 'center' });
                doc.text(String(it.qtd_retorno || 0), 114, y + 3.8, { align: 'center' });
                doc.setFont('helvetica', 'bold');
                doc.text(String(qtdVend), 128, y + 3.8, { align: 'center' });
                doc.setFont('helvetica', 'normal');
                doc.text(`R$ ${precoUnit.toFixed(2).replace('.', ',')}`, 150, y + 3.8, { align: 'right' });
                doc.setTextColor(217, 119, 6);
                doc.text(`${descPct.toFixed(0)}%`, 168, y + 3.8, { align: 'center' });
                doc.setTextColor(30, 41, 59);
                doc.setFont('helvetica', 'bold');
                doc.text(`R$ ${valLiq.toFixed(2).replace('.', ',')}`, 194, y + 3.8, { align: 'right' });
                doc.setFont('helvetica', 'normal');

                y += 5.5;
            });
        }

        // Rodapé de Assinatura Comercial
        y = Math.min(y + 15, 270);
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text("Conferido por: ____________________________     Validado Vendedora: ____________________________", 14, y);
        doc.text("Este documento destina-se ao acerto comercial prévio para emissão da NF de Devolução (CFOP 1.917) e Venda.", 14, y + 5);

        // Salvar PDF
        const nomeArquivo = `Espelho_Consignacao_${nomeCli.replace(/[^a-zA-Z0-9_-]+/g, '_')}_${stateConsignacao.codigoAcerto || 'Acerto'}.pdf`;
        doc.save(nomeArquivo);

        // Atualizar status para AGUARDANDO_VENDEDORA
        stateConsignacao.statusAcerto = 'AGUARDANDO_VENDEDORA';
        atualizarStepperConsignacao(3);

        const badge = document.getElementById('badge-status-acerto');
        if (badge) {
            badge.style.background = 'rgba(234, 179, 8, 0.2)';
            badge.style.color = '#fbbf24';
            badge.style.borderColor = 'rgba(234, 179, 8, 0.4)';
            badge.innerHTML = '⏳ Aguardando Validação Comercial (Vendedora)';
        }

        // Salvar no Turso DB
        await salvarAcertoNoTursoDB();
        alert(`📄 Espelho em PDF gerado com sucesso!\nArquivo: ${nomeArquivo}\n\nStatus atualizado para: Aguardando Validação Comercial.`);
    } catch (err) {
        console.error('Erro ao gerar PDF Espelho:', err);
        alert(`❌ Erro ao gerar o Espelho em PDF: ${err.message || err}`);
    }
}

function atualizarStepperConsignacao(passo) {
    for (let i = 1; i <= 4; i++) {
        const item = document.getElementById(`step-${i}-indicador`);
        if (!item) continue;
        item.classList.remove('active', 'completed');
        if (i < passo) {
            item.classList.add('completed');
        } else if (i === passo) {
            item.classList.add('active');
        }
    }
}

function reconferirConsignacao() {
    stateConsignacao.statusAcerto = 'EM_CONFERENCIA';
    atualizarStepperConsignacao(2);

    const badge = document.getElementById('badge-status-acerto');
    if (badge) {
        badge.style.background = 'rgba(56, 189, 248, 0.2)';
        badge.style.color = '#38bdf8';
        badge.style.borderColor = 'rgba(56, 189, 248, 0.4)';
        badge.innerHTML = '📝 Em Conferência Física (Reaberto)';
    }

    const btnIntegrar = document.getElementById('btn-integrar-omie-consignacao');
    if (btnIntegrar) {
        btnIntegrar.disabled = false;
        btnIntegrar.style.opacity = '1';
        btnIntegrar.style.background = 'linear-gradient(135deg, #10b981, #059669)';
        btnIntegrar.innerHTML = '<i class="fa-solid fa-paper-plane"></i> 2. Confirmar Acerto & Integrar no Omie';
    }

    const inputBip = document.getElementById('input-leitor-bipagem-consignacao');
    if (inputBip) {
        inputBip.focus();
        inputBip.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
}

async function salvarAcertoNoTursoDB() {
    const payload = {
        codigo_acerto: stateConsignacao.codigoAcerto,
        codigo_cliente_omie: stateConsignacao.clienteAtual?.codigo_cliente,
        cliente_nome: stateConsignacao.clienteAtual?.nome_fantasia || stateConsignacao.clienteAtual?.razao_social,
        cliente_cnpj_cpf: stateConsignacao.clienteAtual?.cnpj_cpf,
        remessas_unificadas: stateConsignacao.remessasSelecionadas,
        status: stateConsignacao.statusAcerto,
        desconto_padrao_pct: stateConsignacao.descontoPadraoPct,
        total_enviado: stateConsignacao.totalEnviado,
        total_retorno: stateConsignacao.totalRetorno,
        total_vendido: stateConsignacao.totalVendido,
        valor_total_bruto: stateConsignacao.valorTotalBruto,
        valor_total_desconto: stateConsignacao.valorTotalDesconto,
        valor_total_liquido: stateConsignacao.valorTotalLiquido,
        itens: stateConsignacao.itensUnificados
    };

    try {
        const resp = await fetch('/api/consignacao/salvar_acerto', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await resp.json();
        if (data.acerto_id) {
            stateConsignacao.acertoId = data.acerto_id;
        }
        carregarHistoricoAcertosConsignacao();
    } catch (e) {
        console.error('Erro ao salvar acerto no Turso:', e);
    }
}

async function confirmarIntegracaoOmieConsignacao() {
    if (!stateConsignacao.acertoId) {
        await salvarAcertoNoTursoDB();
    }

    const totVend = stateConsignacao.totalVendido || 0;
    const totLiq = (stateConsignacao.valorTotalLiquido || 0).toFixed(2).replace('.', ',');
    const totRet = stateConsignacao.totalRetorno || 0;

    const msg = `Confirma a integração oficial do acerto no Omie ERP?\n\n` +
                `• Cliente: ${stateConsignacao.clienteAtual?.nome_fantasia || 'Não selecionado'}\n` +
                `• Peças Físicas Devolvidas ao Estoque: ${totRet} un (CFOP 1.917 / Compras para Revenda)\n` +
                `• Peças Faturadas em Venda: ${totVend} un\n` +
                `• Valor Líquido do Pedido de Venda: R$ ${totLiq}\n\n` +
                `Esta operação liquidará as remessas de origem no Omie e registrará a devolução (CFOP 1.917) e o Pedido de Venda. Deseja continuar?`;

    if (!confirm(msg)) return;

    const btnIntegrar = document.getElementById('btn-integrar-omie-consignacao');
    const originalText = btnIntegrar.innerHTML;
    btnIntegrar.disabled = true;
    btnIntegrar.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Integrando com Omie ERP...';

    try {
        const pedManual = document.getElementById('input-pedido-manual-consignacao')?.value.trim() || '';
        const codVend = document.getElementById('select-vendedora-consignacao')?.value || '1818533448';
        const resp = await fetch('/api/consignacao/integrar_omie', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                acerto_id: stateConsignacao.acertoId,
                numero_pedido_manual: pedManual,
                codigo_vendedora: codVend
            })
        });

        const data = await resp.json();
        if (data.success && (!data.erros || data.erros.length === 0)) {
            let infoMsg = '✅ Acerto integrado no Omie com sucesso!\n\n';
            if (data.pedido_venda) {
                const numPedClean = String(data.pedido_venda.numero_pedido || '').replace(/^0+/, '');
                infoMsg += `• Pedido de Venda Gerado no Omie: #${numPedClean} (Etapa 20: Produtos Reservados e Movimentação de Estoque: SIM)\n`;
                const inpPedManual = document.getElementById('input-pedido-manual-consignacao');
                if (inpPedManual) inpPedManual.value = numPedClean;
            }
            if (data.devolucoes && data.devolucoes.length > 0) {
                const devsOficiais = data.devolucoes.filter(d => d.tipo !== 'MANUAL_NAO_FATURADA');
                const devsManuais = data.devolucoes.filter(d => d.tipo === 'MANUAL_NAO_FATURADA');
                if (devsOficiais.length > 0) {
                    infoMsg += `\n📦 REMESSAS FATURADAS (DEVOLUÇÃO FISCAL):\n` +
                               devsOficiais.map(d => `• Remessa #${d.numero_remessa}: Devolução registrada no Omie (CFOP 1.917) com retorno físico ao estoque.\n`).join('');
                }
                if (devsManuais.length > 0) {
                    infoMsg += `\n⚠️ REMESSAS MANUAIS (NÃO FATURADAS):\n` +
                               devsManuais.map(d => `• Remessa #${d.numero_remessa}: Exclua manualmente no Omie após validar com o vendedor para estornar os produtos ao estoque.\n`).join('');
                }
            }

            const badge = document.getElementById('badge-status-acerto');
            if (badge) {
                badge.style.background = 'rgba(16, 185, 129, 0.2)';
                badge.style.color = '#34d399';
                badge.style.borderColor = 'rgba(16, 185, 129, 0.4)';
                badge.innerHTML = '✅ Finalizado & Integrado no Omie ERP';
            }

            atualizarStepperConsignacao(4);
            stateConsignacao.statusAcerto = 'FINALIZADO_OMIE';

            btnIntegrar.disabled = true;
            btnIntegrar.innerHTML = '<i class="fa-solid fa-check-double"></i> Acerto Finalizado no Omie';
            btnIntegrar.style.background = '#047857';

            alert(infoMsg);
            carregarHistoricoAcertosConsignacao();
        } else {
            const errList = data.erros && data.erros.length > 0 ? data.erros.join('\n') : (data.message || 'Erro desconhecido na integração');
            alert('⚠️ Atenção na integração com o Omie:\n\n' + errList);
            btnIntegrar.disabled = false;
            btnIntegrar.innerHTML = originalText;
        }
    } catch (e) {
        alert('Erro ao comunicar com backend: ' + e.message);
        btnIntegrar.disabled = false;
        btnIntegrar.innerHTML = originalText;
    }
}

async function carregarHistoricoAcertosConsignacao() {
    const tbody = document.getElementById('tbody-historico-consignacao');
    if (!tbody) return;

    try {
        const resp = await fetch('/api/consignacao/acertos');
        const data = await resp.json();
        const acertos = data.acertos || [];

        if (acertos.length === 0) {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; color: var(--text-muted); padding: 20px;">Nenhum acerto salvo ainda.</td></tr>';
            return;
        }

        tbody.innerHTML = '';
        acertos.forEach(ac => {
            const tr = document.createElement('tr');
            let statusBadge = '';
            if (ac.status === 'FINALIZADO_OMIE') {
                statusBadge = '<span class="badge" style="background: rgba(16, 185, 129, 0.2); color: #34d399;">✅ Concluído Omie</span>';
            } else if (ac.status === 'AGUARDANDO_VENDEDORA') {
                statusBadge = '<span class="badge" style="background: rgba(234, 179, 8, 0.2); color: #fbbf24;">⏳ Aguardando Vendedora</span>';
            } else {
                statusBadge = '<span class="badge" style="background: rgba(56, 189, 248, 0.2); color: #38bdf8;">📝 Em Conferência</span>';
            }

            let remsTxt = '-';
            if (Array.isArray(ac.remessas_unificadas)) {
                remsTxt = ac.remessas_unificadas.map(r => `#${r.numero_remessa || r}`).join(', ');
            }

            tr.innerHTML = `
                <td><strong>${ac.codigo_acerto}</strong></td>
                <td>${ac.cliente_nome}</td>
                <td><small style="color: var(--text-muted);">${remsTxt}</small></td>
                <td style="text-align: center;">${ac.total_enviado}</td>
                <td style="text-align: center; color: #eab308;">${ac.total_retorno}</td>
                <td style="text-align: center; color: #10b981; font-weight: 700;">${ac.total_vendido}</td>
                <td style="text-align: right; font-weight: 700; color: #38bdf8;">R$ ${(parseFloat(ac.valor_total_liquido) || 0).toFixed(2).replace('.', ',')}</td>
                <td>${statusBadge}</td>
                <td><small style="color: var(--text-muted);">${(ac.criado_em || '').substring(0, 16)}</small></td>
                <td>
                    <button class="btn btn-sm btn-secondary" onclick="carregarAcertoSalvo(${ac.id})" title="Abrir acerto para conferência">
                        <i class="fa-solid fa-folder-open"></i> Abrir
                    </button>
                    <button class="btn btn-sm btn-danger" onclick="encerrarOuExcluirAcerto(${ac.id}, '${ac.codigo_acerto || ''}')" title="Encerrar ou excluir acerto manualmente" style="margin-left:4px;">
                        <i class="fa-solid fa-ban"></i>
                    </button>
                </td>
            `;
            tbody.appendChild(tr);
        });

    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: #f87171;">Erro ao carregar histórico: ${e.message}</td></tr>`;
    }
}

async function carregarAcertoSalvo(acertoId) {
    try {
        const resp = await fetch(`/api/consignacao/acerto?id=${acertoId}`);
        const data = await resp.json();
        const acerto = data.acerto;

        if (!acerto || !acerto.id) {
            alert('Acerto não encontrado.');
            return;
        }

        stateConsignacao.acertoId = acerto.id;
        stateConsignacao.codigoAcerto = acerto.codigo_acerto;
        stateConsignacao.clienteAtual = {
            codigo_cliente: acerto.codigo_cliente_omie,
            nome_fantasia: acerto.cliente_nome,
            razao_social: acerto.cliente_nome,
            cnpj_cpf: acerto.cliente_cnpj_cpf
        };
        stateConsignacao.remessasSelecionadas = acerto.remessas_unificadas || [];
        stateConsignacao.descontoPadraoPct = parseFloat(acerto.desconto_padrao_pct) || 30.0;
        stateConsignacao.statusAcerto = acerto.status;
        stateConsignacao.condicaoComercial = acerto.condicao_comercial || 'A_VISTA_AUTO';

        const selCond = document.getElementById('select-condicao-comercial-consignacao');
        if (selCond) selCond.value = stateConsignacao.condicaoComercial;

        // Normalização completa dos itens com enriquecimento de Família do catálogo
        stateConsignacao.itensUnificados = (acerto.itens || []).map(it => {
            const sku = String(it.sku || '').trim();
            const ncod = parseInt(it.codigo_produto_omie || it.codigo_produto || 0);

            // Tenta associar com o catálogo para puxar a Família Oficial
            let fam = it.familia || '';
            const pCat = (state.produtos || []).find(p => 
                String(p.sku || '').trim() === sku || 
                String(p.codigo || '').trim() === sku || 
                (ncod && p.id_produto == ncod)
            );
            if (!fam || fam === 'DIVERSOS') {
                if (pCat && pCat.familia) fam = pCat.familia;
            }

            let remsOrig = it.remessas_origem || {};
            if (typeof remsOrig === 'string') {
                try { remsOrig = JSON.parse(remsOrig); } catch(e) { remsOrig = {}; }
            }
            const eanProd = it.ean || it.codigo_barras || (pCat ? (pCat.ean || pCat.codigo_barras || '') : '');
            return {
                sku: sku,
                codigo_produto: ncod,
                descricao: it.descricao || (pCat ? pCat.nome : ''),
                familia: fam,
                ean: eanProd,
                codigo_barras: eanProd,
                qtd_enviada: parseInt(it.qtd_enviada) || 0,
                qtd_retorno: parseInt(it.qtd_retorno) || 0,
                qtd_vendida: parseInt(it.qtd_vendida) || 0,
                preco_unitario: parseFloat(it.preco_unitario) || (pCat ? pCat.valor_unitario : 0.0),
                desconto_pct: parseFloat(it.desconto_pct) || 0.0,
                valor_total_liquido: parseFloat(it.valor_total_liquido) || 0.0,
                remessas_origem: remsOrig
            };
        });

        // Aplica a política comercial de descontos por família e recalcula totais
        recalcularTotaisConsignacao();
        renderizarTabelaConsignacao();

        // Alternar visualização para a Mesa de Conferência
        const pEtapa1 = document.getElementById('painel-consignacao-etapa1');
        const pEtapa2 = document.getElementById('painel-consignacao-etapa2');
        if (pEtapa1) pEtapa1.style.display = 'none';
        if (pEtapa2) {
            pEtapa2.style.display = 'block';
            pEtapa2.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }

        const badge = document.getElementById('badge-status-acerto');
        const btnIntegrar = document.getElementById('btn-integrar-omie-consignacao');

        const inpPedManual = document.getElementById('input-pedido-manual-consignacao');
        if (inpPedManual) {
            let numP = '';
            if (typeof acerto.dados_pedido_venda_omie === 'string' && acerto.dados_pedido_venda_omie.trim()) {
                try {
                    const parsedPv = JSON.parse(acerto.dados_pedido_venda_omie);
                    numP = parsedPv.numero_pedido || '';
                } catch(e) {
                    numP = acerto.dados_pedido_venda_omie;
                }
            } else if (typeof acerto.dados_pedido_venda_omie === 'object' && acerto.dados_pedido_venda_omie) {
                numP = acerto.dados_pedido_venda_omie.numero_pedido || '';
            }
            inpPedManual.value = numP ? String(numP).replace(/^0+/, '') : '';
        }

        if (acerto.status === 'FINALIZADO_OMIE') {
            if (badge) {
                badge.style.background = 'rgba(16, 185, 129, 0.2)';
                badge.style.color = '#34d399';
                badge.innerHTML = '✅ Finalizado & Integrado no Omie ERP';
            }
            atualizarStepperConsignacao(4);
            if (btnIntegrar) {
                btnIntegrar.disabled = true;
                btnIntegrar.innerHTML = '<i class="fa-solid fa-check-double"></i> Acerto Finalizado no Omie';
                btnIntegrar.style.background = '#047857';
            }
        } else if (acerto.status === 'AGUARDANDO_VENDEDORA') {
            if (badge) {
                badge.style.background = 'rgba(234, 179, 8, 0.2)';
                badge.style.color = '#fbbf24';
                badge.innerHTML = '⏳ Aguardando Validação Comercial (Vendedora)';
            }
            atualizarStepperConsignacao(3);
            if (btnIntegrar) {
                btnIntegrar.disabled = false;
                btnIntegrar.style.opacity = '1';
                btnIntegrar.style.background = 'linear-gradient(135deg, #10b981, #059669)';
                btnIntegrar.innerHTML = '<i class="fa-solid fa-paper-plane"></i> 2. Confirmar Acerto & Integrar no Omie';
            }
        } else {
            if (badge) {
                badge.style.background = 'rgba(56, 189, 248, 0.2)';
                badge.style.color = '#38bdf8';
                badge.innerHTML = '📝 Em Conferência Física';
            }
            atualizarStepperConsignacao(2);
            if (btnIntegrar) {
                btnIntegrar.disabled = false;
                btnIntegrar.style.opacity = '1';
                btnIntegrar.style.background = 'linear-gradient(135deg, #10b981, #059669)';
                btnIntegrar.innerHTML = '<i class="fa-solid fa-paper-plane"></i> 2. Confirmar Acerto & Integrar no Omie';
            }
        }

        renderizarTabelaConsignacao();
        recalcularTotaisConsignacao();

    } catch (e) {
        alert('Erro ao carregar acerto: ' + e.message);
    }
}

// =========================================================================
// MÓDULO 2 - SUB-ABA 2: REMESSAS DE EVENTOS (CLIENTE EVENTOS / MOBILE)
// =========================================================================

const stateEvento = {
    remessaAlvoId: 0,
    remessasDisponiveis: [],
    itens: [],
    multiplicador: 1
};

function trocarSubAbaConsignacao(subAba) {
    const btnAcertos = document.getElementById('btn-consig-tab-acertos');
    const btnEventos = document.getElementById('btn-consig-tab-eventos');
    const painelAcertos = document.getElementById('subaba-consig-acertos');
    const painelEventos = document.getElementById('subaba-consig-eventos');

    if (subAba === 'eventos') {
        if (btnAcertos) {
            btnAcertos.style.background = 'transparent';
            btnAcertos.style.color = '#94a3b8';
            btnAcertos.classList.remove('active');
        }
        if (btnEventos) {
            btnEventos.style.background = '#1e293b';
            btnEventos.style.color = '#38bdf8';
            btnEventos.classList.add('active');
        }
        if (painelAcertos) painelAcertos.style.display = 'none';
        if (painelEventos) painelEventos.style.display = 'block';

        inicializarEventosMobile();
    } else {
        if (btnAcertos) {
            btnAcertos.style.background = '#1e293b';
            btnAcertos.style.color = '#38bdf8';
            btnAcertos.classList.add('active');
        }
        if (btnEventos) {
            btnEventos.style.background = 'transparent';
            btnEventos.style.color = '#94a3b8';
            btnEventos.classList.remove('active');
        }
        if (painelAcertos) painelAcertos.style.display = 'block';
        if (painelEventos) painelEventos.style.display = 'none';
    }
}

function inicializarEventosMobile() {
    carregarRemessasEventos();
    setupEventoBipagemInput();
    recalcularTotaisEvento();
}

async function carregarRemessasEventos() {
    const sel = document.getElementById('select-remessa-evento-alvo');
    if (!sel) return;

    sel.innerHTML = '<option value="0">⏳ Carregando remessas em aberto...</option>';

    try {
        const resp = await fetch('/api/consignacao/eventos/remessas');
        const data = await resp.json();
        const remessas = data.remessas || [];
        stateEvento.remessasDisponiveis = remessas;

        sel.innerHTML = '<option value="0">✨ [CRIAR NOVA REMESSA] Cliente EVENTOS (Em Aberto)</option>';
        
        // Separar remessas do cliente EVENTOS vs outras remessas em aberto
        const remEventos = remessas.filter(r => r.nCodCli === 2266589781);
        const outrasRem = remessas.filter(r => r.nCodCli !== 2266589781);

        if (remEventos.length > 0) {
            const grpEvt = document.createElement('optgroup');
            grpEvt.label = "📌 Remessas do Cliente EVENTOS em Aberto";
            remEventos.forEach(r => {
                const opt = document.createElement('option');
                opt.value = r.nCodRem;
                const dt = r.data_previsao ? ` | ${r.data_previsao}` : '';
                const vlr = (parseFloat(r.valor_total) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                opt.textContent = `Remessa #${r.numero_remessa} (${r.nome_cliente || 'EVENTOS'})${dt} — ${vlr}`;
                grpEvt.appendChild(opt);
            });
            sel.appendChild(grpEvt);
        }

        if (outrasRem.length > 0) {
            const grpOutras = document.createElement('optgroup');
            grpOutras.label = "📋 Outras Remessas em Aberto para Acrescentar";
            outrasRem.forEach(r => {
                const opt = document.createElement('option');
                opt.value = r.nCodRem;
                const cli = r.nome_cliente ? ` | ${r.nome_cliente}` : '';
                const dt = r.data_previsao ? ` | ${r.data_previsao}` : '';
                const vlr = (parseFloat(r.valor_total) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                opt.textContent = `Remessa #${r.numero_remessa}${cli}${dt} — ${vlr}`;
                grpOutras.appendChild(opt);
            });
            sel.appendChild(grpOutras);
        }

        if (stateEvento.remessaAlvoId > 0) {
            sel.value = stateEvento.remessaAlvoId;
        }
    } catch (e) {
        console.error('Erro ao listar remessas de eventos:', e);
        sel.innerHTML = '<option value="0">✨ [CRIAR NOVA REMESSA] Cliente EVENTOS (Em Aberto)</option>';
    }
}

async function selecionarRemessaEventoAlvo() {
    const sel = document.getElementById('select-remessa-evento-alvo');
    if (!sel) return;

    const val = parseInt(sel.value) || 0;
    stateEvento.remessaAlvoId = val;

    if (val === 0) {
        document.getElementById('input-nome-evento').value = 'Evento Geral 2026';
        stateEvento.itens = [];
        renderizarTabelaEvento();
        recalcularTotaisEvento();
    } else {
        const rem = stateEvento.remessasDisponiveis.find(r => r.nCodRem === val);
        const nomeRem = rem ? `Remessa #${rem.numero_remessa} (${rem.nome_cliente || 'Cliente'})` : `Remessa #${val}`;
        document.getElementById('input-nome-evento').value = nomeRem;

        // Carregar itens existentes da remessa alvo para acrescentar novos produtos
        try {
            const btnTransmitir = document.getElementById('btn-transmitir-remessa-evento');
            if (btnTransmitir) btnTransmitir.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Carregando itens da remessa...';

            const resp = await fetch(`/api/consignacao/unificar`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ remessas: [val], desconto_padrao_pct: 0 })
            });
            const data = await resp.json();
            if (data.success && data.data && data.data.itens) {
                stateEvento.itens = data.data.itens.map(it => ({
                    sku: it.sku,
                    codigo_produto: it.codigo_produto,
                    descricao: it.descricao,
                    quantidade: it.qtd_enviada,
                    preco_unitario: it.preco_unitario
                }));
                renderizarTabelaEvento();
                recalcularTotaisEvento();
                alert(`✅ ${nomeRem} carregada com ${stateEvento.itens.length} produto(s) existente(s).\n\nTodos os novos produtos bipados ou adicionados serão ACRESCENTADOS a esta remessa!`);
            }
        } catch (err) {
            console.error('Erro ao carregar itens da remessa existente:', err);
        } finally {
            const btnTransmitir = document.getElementById('btn-transmitir-remessa-evento');
            if (btnTransmitir) btnTransmitir.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Transmitir / Acrescentar ao Omie ERP';
        }
    }
}

function setMultiplicadorEvento(m) {
    stateEvento.multiplicador = m;
    const inp = document.getElementById('input-evento-mult');
    if (inp) inp.value = m;

    document.querySelectorAll('.btn-evt-mult').forEach(btn => {
        if (btn.innerText === `${m}x`) {
            btn.classList.add('active');
            btn.style.background = '#38bdf8';
            btn.style.color = '#0f172a';
            btn.style.fontWeight = '700';
        } else {
            btn.classList.remove('active');
            btn.style.background = '';
            btn.style.color = '';
            btn.style.fontWeight = '';
        }
    });
}

function setupEventoBipagemInput() {
    const inp = document.getElementById('input-evento-bip');
    const inpMult = document.getElementById('input-evento-mult');
    const boxSugestoes = document.getElementById('lista-sugestoes-evento');

    if (inpMult && !inpMult._init) {
        inpMult._init = true;
        inpMult.addEventListener('input', () => {
            const val = parseInt(inpMult.value) || 1;
            stateEvento.multiplicador = Math.max(1, val);
        });
    }

    if (inp && !inp._init) {
        inp._init = true;

        inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                const termo = inp.value.trim();
                inp.value = '';
                if (boxSugestoes) boxSugestoes.style.display = 'none';
                if (termo) {
                    processarEntradaEvento(termo);
                }
            }
        });

        inp.addEventListener('input', async () => {
            const termo = inp.value.trim().toLowerCase();
            if (!boxSugestoes) return;

            if (termo.length < 2) {
                boxSugestoes.style.display = 'none';
                boxSugestoes.innerHTML = '';
                return;
            }

            const termoUpper = termo.toUpperCase();
            const termoSemZero = termoUpper.replace(/^0+/, '');
            const catalogo = state.produtos || [];

            // Helper: identificar se é da família COMBO
            const ehCombo = (p) => {
                if (!p) return false;
                const fam = String(p.familia || '').toUpperCase();
                const sku = String(p.sku || p.codigo || '').toUpperCase();
                const desc = String(p.nome || p.descricao || '').toUpperCase();
                if (fam === 'COMBO' || fam.includes('COMBO')) return true;
                if (['000223', 'PRD00379', 'PRD00574'].includes(sku)) return true;
                if (desc.startsWith('COMBO ') || desc.includes('KIT ASSINATURA')) return true;
                return false;
            };

            // Buscar catálogo de produtos por SKU, Código, ID, EAN ou Nome (Exclui combos)
            let matches = catalogo.filter(p => {
                if (ehCombo(p)) return false;

                const sku = String(p.sku || p.codigo || '').toUpperCase();
                const cod = String(p.codigo || '').toUpperCase();
                const pid = String(p.id_produto || p.codigo_produto || '');
                const nome = String(p.nome || p.descricao || '').toUpperCase();
                const ean = String(p.codigo_barras || p.ean || '').toUpperCase();

                if (sku.includes(termoUpper) || cod.includes(termoUpper) || pid.includes(termoUpper)) return true;
                if (ean && ean.includes(termoUpper)) return true;
                if (termoSemZero && (sku.replace(/^0+/, '').includes(termoSemZero) || (ean && ean.replace(/^0+/, '').includes(termoSemZero)))) return true;
                if (nome.includes(termoUpper)) return true;
                return false;
            }).slice(0, 12);

            // Se não encontrou no catálogo local e digitou >= 3 caracteres, busca no Omie / backend
            if (matches.length === 0 && termo.length >= 3) {
                try {
                    const resp = await fetch('/api/consignacao/buscar_produto?q=' + encodeURIComponent(termo));
                    const data = await resp.json();
                    if (data.success && data.produtos) {
                        matches = data.produtos.filter(p => !ehCombo(p)).slice(0, 12);
                    }
                } catch (e) {}
            }

            if (matches.length === 0) {
                boxSugestoes.style.display = 'block';
                boxSugestoes.innerHTML = `<div style="padding: 12px; color: var(--text-muted); text-align: center; font-size: 0.85rem;">Nenhum produto encontrado para "${termo}"</div>`;
                return;
            }

            boxSugestoes.style.display = 'block';
            boxSugestoes.innerHTML = matches.map(p => {
                const sku = p.sku || p.codigo || '';
                const ean = p.ean || p.codigo_barras || '';
                const nome = p.nome || p.descricao || 'Produto sem nome';
                const preco = parseFloat(p.valor_unitario || p.preco_venda || 0).toFixed(2);
                const eanTag = ean ? `<span style="background: rgba(148, 163, 184, 0.2); color: #cbd5e1; font-size: 0.72rem; padding: 2px 6px; border-radius: 4px; margin-left: 6px;">EAN: ${ean}</span>` : '';
                return `
                    <div class="sugestao-item-evento" onclick="selecionarProdutoSugestaoEvento('${sku || p.id_produto}')" style="display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; border-bottom: 1px solid #1e293b; cursor: pointer; transition: background 0.15s;" onmouseover="this.style.background='#1e293b'" onmouseout="this.style.background='transparent'">
                        <div style="flex: 1; min-width: 0; padding-right: 10px;">
                            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                                <strong style="color: #38bdf8; font-size: 0.88rem;">${sku}</strong>
                                ${eanTag}
                            </div>
                            <div style="color: #f8fafc; font-size: 0.85rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 480px;">${nome}</div>
                        </div>
                        <div style="display: flex; align-items: center; gap: 12px;">
                            <span style="color: #34d399; font-weight: 700; font-size: 0.85rem;">R$ ${preco}</span>
                            <button class="btn btn-sm btn-primary" style="padding: 4px 10px; font-size: 0.78rem;">+ Adicionar</button>
                        </div>
                    </div>
                `;
            }).join('');
        });
    }
}

function selecionarProdutoSugestaoEvento(sku) {
    const boxSugestoes = document.getElementById('lista-sugestoes-evento');
    const inp = document.getElementById('input-evento-bip');
    if (boxSugestoes) boxSugestoes.style.display = 'none';
    if (inp) inp.value = '';
    processarEntradaEvento(sku);
}

async function processarEntradaEvento(codigoOuTermo) {
    const catalogo = state.produtos || [];
    const termo = String(codigoOuTermo).trim().toUpperCase();
    if (!termo) return;

    const termoSemZero = termo.replace(/^0+/, '');

    // 1. Match exato por SKU, Código, EAN, Código de Barras ou ID do Produto
    let prod = catalogo.find(p => {
        const sku = String(p.sku || p.codigo || '').toUpperCase();
        const cod = String(p.codigo || '').toUpperCase();
        const pid = String(p.id_produto || p.codigo_produto || '');
        const ean = String(p.codigo_barras || p.ean || '').toUpperCase();

        if (sku === termo || cod === termo || ean === termo || pid === termo) return true;
        if (termoSemZero && (sku.replace(/^0+/, '') === termoSemZero || ean.replace(/^0+/, '') === termoSemZero || pid === termoSemZero)) return true;
        return false;
    });

    // 2. Tenta achar por nome / descrição parcial
    if (!prod) {
        prod = catalogo.find(p => {
            const nome = String(p.nome || p.descricao || '').toUpperCase();
            return nome.includes(termo);
        });
    }

    // 3. Se não achou no catálogo local, faz busca no backend (que consulta o Omie diretamente)
    if (!prod) {
        try {
            const resp = await fetch('/api/consignacao/buscar_produto?q=' + encodeURIComponent(termo));
            const data = await resp.json();
            if (data.success && data.produtos && data.produtos.length > 0) {
                prod = data.produtos[0];
                catalogo.push(prod);
            }
        } catch (e) {
            console.error('Erro na consulta remota de produto:', e);
        }
    }

    if (!prod) {
        tocarBeepFeedback(false);
        alert(`Produto "${codigoOuTermo}" não encontrado por Código, EAN ou Nome.`);
        return;
    }

    const famProd = String(prod.familia || '').toUpperCase();
    const skuProd = String(prod.sku || prod.codigo || '').toUpperCase();
    const descProd = String(prod.nome || prod.descricao || '').toUpperCase();
    if (famProd === 'COMBO' || famProd.includes('COMBO') || ['000223', 'PRD00379', 'PRD00574'].includes(skuProd) || descProd.startsWith('COMBO ')) {
        tocarBeepFeedback(false);
        alert(`⚠️ O item "${descProd}" pertence à família COMBO e não pode ser adicionado avulso na remessa do stand/evento.`);
        return;
    }

    tocarBeepFeedback(true);
    adicionarItemEvento(prod, stateEvento.multiplicador);
}

function adicionarItemEvento(prod, qtd) {
    const sku = String(prod.sku || prod.codigo || '').trim();
    const ncod = parseInt(prod.id_produto || prod.codigo_produto || 0);
    const desc = prod.nome || prod.descricao || 'Produto';
    const preco = parseFloat(prod.valor_unitario || prod.preco_venda || 0.0);

    const existe = stateEvento.itens.find(it => it.sku === sku);
    if (existe) {
        existe.quantidade += qtd;
    } else {
        stateEvento.itens.push({
            sku: sku,
            codigo_produto: ncod,
            descricao: desc,
            quantidade: qtd,
            preco_unitario: preco
        });
    }

    renderizarTabelaEvento();
    recalcularTotaisEvento();
}

function alterarQtdItemEvento(sku, delta) {
    const it = stateEvento.itens.find(x => x.sku === sku);
    if (!it) return;

    it.quantidade += delta;
    if (it.quantidade <= 0) {
        stateEvento.itens = stateEvento.itens.filter(x => x.sku !== sku);
    }
    renderizarTabelaEvento();
    recalcularTotaisEvento();
}

function setQtdItemEventoManual(sku, val) {
    const it = stateEvento.itens.find(x => x.sku === sku);
    if (!it) return;
    const q = parseInt(val) || 0;
    if (q <= 0) {
        stateEvento.itens = stateEvento.itens.filter(x => x.sku !== sku);
    } else {
        it.quantidade = q;
    }
    renderizarTabelaEvento();
    recalcularTotaisEvento();
}

function removerItemEvento(sku) {
    stateEvento.itens = stateEvento.itens.filter(x => x.sku !== sku);
    renderizarTabelaEvento();
    recalcularTotaisEvento();
}

function limparItensEvento() {
    if (stateEvento.itens.length === 0) return;
    if (!confirm('Deseja realmente limpar todos os itens da lista de evento?')) return;
    stateEvento.itens = [];
    renderizarTabelaEvento();
    recalcularTotaisEvento();
}

function recalcularTotaisEvento() {
    let totTitulos = stateEvento.itens.length;
    let totPecas = 0;
    let totValor = 0.0;

    stateEvento.itens.forEach(it => {
        totPecas += it.quantidade;
        totValor += (it.quantidade * it.preco_unitario);
    });

    const elTit = document.getElementById('evt-metric-titulos');
    const elPec = document.getElementById('evt-metric-pecas');
    const elVal = document.getElementById('evt-metric-valor');
    const btnTrans = document.getElementById('btn-transmitir-remessa-evento');

    if (elTit) elTit.innerText = totTitulos;
    if (elPec) elPec.innerText = `${totPecas} un`;
    if (elVal) elVal.innerText = `R$ ${totValor.toFixed(2).replace('.', ',')}`;

    if (btnTrans) {
        btnTrans.disabled = (totPecas === 0);
        btnTrans.style.opacity = (totPecas === 0) ? '0.5' : '1';
        if (stateEvento.remessaAlvoId > 0) {
            btnTrans.innerHTML = '<i class="fa-solid fa-plus-circle"></i> Acrescentar à Remessa #' + stateEvento.remessaAlvoId + ' no Omie';
            btnTrans.style.background = 'linear-gradient(135deg, #059669, #10b981)';
        } else {
            btnTrans.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Criar Nova Remessa de Eventos no Omie';
            btnTrans.style.background = 'linear-gradient(135deg, #0ea5e9, #0284c7)';
        }
    }
}

function renderizarTabelaEvento() {
    const tbody = document.getElementById('tbody-evento-itens');
    if (!tbody) return;

    if (stateEvento.itens.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align: center; color: var(--text-muted); padding: 30px;">
                    <i class="fa-solid fa-barcode" style="font-size: 2rem; color: #334155; display: block; margin-bottom: 8px;"></i>
                    Nenhum produto bipado ainda.<br>
                    <small>Use a câmera, leitor de código de barras ou digite o SKU/nome acima.</small>
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = stateEvento.itens.map((it, idx) => {
        const subtotal = (it.quantidade * it.preco_unitario).toFixed(2).replace('.', ',');
        const precoFmt = it.preco_unitario.toFixed(2).replace('.', ',');
        return `
            <tr>
                <td style="color: var(--text-muted); font-size: 0.85rem;">#${idx + 1}</td>
                <td><strong style="color: #38bdf8;">${it.sku}</strong></td>
                <td>
                    <div style="font-weight: 600; color: #f8fafc;">${it.descricao}</div>
                </td>
                <td style="text-align: center;">
                    <div style="display: flex; align-items: center; justify-content: center; gap: 6px;">
                        <button class="btn btn-sm btn-secondary" onclick="alterarQtdItemEvento('${it.sku}', -1)" style="padding: 2px 8px; font-weight: 700;">-</button>
                        <input type="number" class="form-control" value="${it.quantidade}" min="1" onchange="setQtdItemEventoManual('${it.sku}', this.value)" style="width: 55px; text-align: center; font-weight: 700; padding: 2px 4px; height: 28px;">
                        <button class="btn btn-sm btn-secondary" onclick="alterarQtdItemEvento('${it.sku}', 1)" style="padding: 2px 8px; font-weight: 700;">+</button>
                    </div>
                </td>
                <td style="text-align: right; color: var(--text-muted);">R$ ${precoFmt}</td>
                <td style="text-align: right; font-weight: 700; color: #34d399;">R$ ${subtotal}</td>
                <td style="text-align: center;">
                    <button class="btn btn-sm btn-secondary" onclick="removerItemEvento('${it.sku}')" style="color: #f87171; padding: 4px 8px;" title="Remover item">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

async function transmitirRemessaEventoOmie() {
    if (stateEvento.itens.length === 0) {
        alert('Nenhum item adicionado na remessa de evento.');
        return;
    }

    const nomeEvt = document.getElementById('input-nome-evento')?.value.trim() || 'Evento Geral 2026';
    const btn = document.getElementById('btn-transmitir-remessa-evento');
    const stBox = document.getElementById('status-envio-evento');
    const originalText = btn.innerHTML;

    let totPecas = stateEvento.itens.reduce((acc, x) => acc + x.quantidade, 0);
    const msgConfirma = `Transmitir remessa para o cliente EVENTOS no Omie?\n\n` +
                        `• Evento / Identificação: ${nomeEvt}\n` +
                        `• Total de Títulos: ${stateEvento.itens.length}\n` +
                        `• Total de Peças: ${totPecas} un\n` +
                        `• Operação: ${stateEvento.remessaAlvoId > 0 ? 'Atualizar Remessa #' + stateEvento.remessaAlvoId : 'Criar Nova Remessa em Aberto'}\n\n` +
                        `Confirmar envio?`;

    if (!confirm(msgConfirma)) return;

    try {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Transmitindo ao Omie ERP...';

        if (stBox) {
            stBox.style.display = 'block';
            stBox.style.background = 'rgba(56, 189, 248, 0.15)';
            stBox.style.color = '#38bdf8';
            stBox.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Cadastrando / atualizando remessa no Omie...';
        }

        const resp = await fetch('/api/consignacao/eventos/salvar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nCodRem: stateEvento.remessaAlvoId,
                nome_evento: nomeEvt,
                itens: stateEvento.itens
            })
        });

        const res = await resp.json();
        if (res.success) {
            if (stBox) {
                stBox.style.background = 'rgba(16, 185, 129, 0.2)';
                stBox.style.color = '#10b981';
                stBox.innerHTML = `
                    <strong><i class="fa-solid fa-circle-check"></i> Sucesso!</strong> ${res.message}<br>
                    <small>Número da Remessa: <strong>#${res.numero_remessa}</strong> | Peças: ${res.total_pecas} un | Valor: R$ ${(parseFloat(res.valor_total) || 0).toFixed(2)}</small>
                `;
            }
            btn.innerHTML = '<i class="fa-solid fa-check-double"></i> Remessa Gravada no Omie!';
            btn.style.background = '#059669';

            alert(`✅ ${res.message}\nNúmero da Remessa: #${res.numero_remessa}\nTotal de Peças: ${res.total_pecas} un`);

            // Recarregar lista de remessas e manter o ID
            await carregarRemessasEventos();
            if (res.nCodRem) {
                stateEvento.remessaAlvoId = res.nCodRem;
                const sel = document.getElementById('select-remessa-evento-alvo');
                if (sel) sel.value = res.nCodRem;
            }
        } else {
            throw new Error(res.message || 'Falha ao gravar remessa no Omie.');
        }
    } catch (e) {
        if (stBox) {
            stBox.style.background = 'rgba(239, 68, 68, 0.2)';
            stBox.style.color = '#ef4444';
            stBox.innerHTML = `<strong><i class="fa-solid fa-triangle-exclamation"></i> Erro:</strong> ${e.message}`;
        }
        alert('Erro ao transmitir remessa: ' + e.message);
        btn.disabled = false;
        btn.innerHTML = originalText;
    }
}

// Expor funções globais da Consignação
window.inicializarModuloConsignacao = inicializarModuloConsignacao;
window.buscarClientesConsignacao = buscarClientesConsignacao;
window.selecionarClienteConsignacao = selecionarClienteConsignacao;
window.unificarRemessasSelecionadas = unificarRemessasSelecionadas;
window.alterarRetornoManual = alterarRetornoManual;
window.processarBipagemItem = processarBipagemItem;
window.gerarEspelhoConsignacaoPDF = gerarEspelhoConsignacaoPDF;
window.reconferirConsignacao = reconferirConsignacao;
window.confirmarIntegracaoOmieConsignacao = confirmarIntegracaoOmieConsignacao;
window.carregarHistoricoAcertosConsignacao = carregarHistoricoAcertosConsignacao;
window.carregarAcertoSalvo = carregarAcertoSalvo;
window.atualizarStepperConsignacao = atualizarStepperConsignacao;
window.trocarSubAbaConsignacao = trocarSubAbaConsignacao;
window.carregarRemessasEventos = carregarRemessasEventos;
window.selecionarRemessaEventoAlvo = selecionarRemessaEventoAlvo;
window.setMultiplicadorEvento = setMultiplicadorEvento;
window.selecionarProdutoSugestaoEvento = selecionarProdutoSugestaoEvento;
window.alterarQtdItemEvento = alterarQtdItemEvento;
window.setQtdItemEventoManual = setQtdItemEventoManual;
window.removerItemEvento = removerItemEvento;
window.limparItensEvento = limparItensEvento;
window.transmitirRemessaEventoOmie = transmitirRemessaEventoOmie;

// =========================================================================
// MÓDULO 3: GESTÃO DE ASSINATURAS PÃO DA VIDA (LITURGIA DIÁRIA)
// =========================================================================
window.dadosAssinaturas = null;
window.grupoAtivoAssinaturas = 'paroquias_ce';
window.paroquiaSelecionadaParaRemessa = null;

async function carregarAssinaturasPDV(forcarDownload = false) {
    const badgeSync = document.getElementById('ass-status-badge');
    const btnSync = document.getElementById('btn-sync-assinaturas');
    try {
        if (btnSync) {
            btnSync.disabled = true;
            btnSync.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sincronizando Turso DB...';
        }
        if (badgeSync) {
            badgeSync.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="color: #38bdf8;"></i> Carregando base de assinantes e calculando ciclo de 12 exemplares...';
        }

        const endpoint = forcarDownload ? '/api/assinaturas/sincronizar' : '/api/assinaturas/dados';
        const method = forcarDownload ? 'POST' : 'GET';
        const resp = await fetch(endpoint, { method });
        const dados = await resp.json();

        if (!dados.sucesso) {
            throw new Error(dados.erro || 'Falha ao processar base de assinaturas.');
        }

        window.dadosAssinaturas = dados;

        // Atualizar Métricas Consolidadas
        const cons = dados.consolidado_geral || {};
        document.getElementById('metric-ass-jan').innerText = (cons.jan27 || 0).toLocaleString('pt-BR');
        document.getElementById('metric-ass-fev').innerText = (cons.fev27 || 0).toLocaleString('pt-BR');
        document.getElementById('metric-ass-mar').innerText = (cons.mar27 || 0).toLocaleString('pt-BR');
        document.getElementById('metric-ass-total').innerText = (cons.total_pecas || 0).toLocaleString('pt-BR') + ' un';
        document.getElementById('metric-ass-peso').innerText = (cons.total_peso_kg || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) + ' kg';
        document.getElementById('metric-ass-clientes').innerText = (cons.total_clientes_elegiveis || 0).toLocaleString('pt-BR');

        // Atualizar Badges de Contagem dos Grupos
        const grps = dados.grupos || {};
        for (const [gid, g] of Object.entries(grps)) {
            const b = document.getElementById(`badge-${gid}`);
            if (b) {
                b.innerText = g.total_clientes || 0;
            }
        }

        const tsSync = document.getElementById('ass-ultima-sync');
        if (tsSync) tsSync.innerText = dados.ultima_atualizacao || new Date().toLocaleTimeString();

        if (badgeSync) {
            badgeSync.innerHTML = '<i class="fa-solid fa-database" style="color: #38bdf8;"></i> Turso Cloud DB Conectado | Base Ativa: <strong>' + (dados.ultima_atualizacao || 'Agora') + '</strong>';
        }

        selecionarGrupoAssinaturas(window.grupoAtivoAssinaturas || 'paroquias_ce');

    } catch (e) {
        console.error('[ASSINATURAS] Erro ao carregar dados:', e);
        if (badgeSync) {
            badgeSync.innerHTML = '<i class="fa-solid fa-triangle-exclamation" style="color: #ef4444;"></i> Erro ao carregar: ' + e.message;
        }
        alert('Erro ao carregar assinaturas: ' + e.message);
    } finally {
        if (btnSync) {
            btnSync.disabled = false;
            btnSync.innerHTML = '<i class="fa-solid fa-rotate"></i> Sincronizar Base de Assinantes (Turso DB) 🔄';
        }
    }
}

async function sincronizarAssinaturasGoogleSheets() {
    await carregarAssinaturasPDV(true);
}

function selecionarGrupoAssinaturas(grupoId) {
    window.grupoAtivoAssinaturas = grupoId;

    // Atualizar Abas Visuais
    document.querySelectorAll('.tab-grupo-btn').forEach(btn => {
        if (btn.dataset.grupo === grupoId) {
            btn.classList.add('active');
            btn.style.background = 'rgba(2, 132, 199, 0.25)';
            btn.style.borderColor = '#38bdf8';
            btn.style.color = '#38bdf8';
        } else {
            btn.classList.remove('active');
            btn.style.background = '#1e293b';
            btn.style.borderColor = '#334155';
            btn.style.color = '#94a3b8';
        }
    });

    if (!window.dadosAssinaturas || !window.dadosAssinaturas.grupos) return;
    const grupo = window.dadosAssinaturas.grupos[grupoId];
    if (!grupo) return;

    // Título e Descrição com Frete Fixo de Fortaleza destacado
    let freteInfoBadge = '';
    if (grupo.custo_total_frete) {
        freteInfoBadge = ` | <span style="color:#10b981; font-weight:bold;">Frete Fixo Roberto: R$ ${grupo.custo_total_frete.toFixed(2)} (${grupo.total_clientes} entregas x R$ 4,50)</span>`;
    }
    document.getElementById('grupo-titulo').innerHTML = grupo.titulo + ` <span style="font-size:0.85rem; font-weight:normal; color:#cbd5e1;">(${grupo.total_clientes} clientes | ${grupo.total_pecas} exemplares | ${grupo.total_peso_kg} kg${freteInfoBadge})</span>`;
    document.getElementById('grupo-descricao').innerText = grupo.descricao;

    // Botão de Gerar Baixa (visível somente nos grupos de clientes finais)
    const btnBaixa = document.getElementById('btn-gerar-baixa-grupo');
    if (grupoId.startsWith('finais_')) {
        btnBaixa.style.display = 'inline-flex';
        btnBaixa.innerHTML = `<i class="fa-solid fa-paper-plane"></i> Gerar Baixa no Omie (${grupo.total_pecas} un) 🚀`;
    } else {
        btnBaixa.style.display = 'none';
    }

    // Limpar campo de filtro e renderizar tabela
    const inpFiltro = document.getElementById('input-filtro-assinaturas');
    if (inpFiltro) inpFiltro.value = '';

    renderizarTabelaAssinaturas(grupo.clientes || []);
}

function renderizarTabelaAssinaturas(clientes) {
    const tbody = document.getElementById('tbody-assinaturas-pdv');
    const contagem = document.getElementById('ass-contagem-filtrados');
    if (!tbody) return;

    if (!clientes || clientes.length === 0) {
        tbody.innerHTML = '<tr><td colspan="14" style="text-align: center; color: var(--text-muted); padding: 30px;">Nenhum cliente elegível encontrado para este grupo com o filtro atual.</td></tr>';
        if (contagem) contagem.innerText = 'Exibindo 0 clientes';
        return;
    }

    if (contagem) contagem.innerText = `Exibindo ${clientes.length} cliente${clientes.length > 1 ? 's' : ''}`;

    let html = '';
    clientes.forEach(c => {
        const checkJan = c.jan27 ? `<span style="color:#10b981; font-weight:bold;"><i class="fa-solid fa-check"></i> ${c.qtd_jan27}</span>` : '<span style="color:#64748b;">-</span>';
        const checkFev = c.fev27 ? `<span style="color:#10b981; font-weight:bold;"><i class="fa-solid fa-check"></i> ${c.qtd_fev27}</span>` : '<span style="color:#64748b;">-</span>';
        const checkMar = c.mar27 ? `<span style="color:#10b981; font-weight:bold;"><i class="fa-solid fa-check"></i> ${c.qtd_mar27}</span>` : '<span style="color:#64748b;">-</span>';

        // Ação / Logística
        let acaoCol = '';
        if (c.quantidade_assinaturas >= 20) {
            // Paróquia / Grande volume
            const freteLabel = c.frete_previsto ? `R$ ${c.frete_previsto.toFixed(2)}` : (c.frete_obs || 'A calcular');
            acaoCol = `
                <div style="display:flex; flex-direction:column; gap:4px; align-items:center;">
                    <button class="btn btn-primary" onclick="abrirModalRemessaParoquia(${c.linha_planilha})" style="padding: 4px 10px; font-size: 0.75rem; background: linear-gradient(135deg, #3b82f6, #1d4ed8); border:none; width:100%;" title="Emitir remessa padrão no Omie para esta paróquia">
                        <i class="fa-solid fa-paper-plane"></i> Emitir Omie
                    </button>
                    <button class="btn btn-secondary" onclick="baixarPdfRomaneioLinha(${c.linha_planilha})" style="padding: 3px 8px; font-size: 0.7rem; border-color: #ef4444; color: #f87171; background: rgba(239,68,68,0.1); width:100%;" title="Imprimir espelho de remessa e ordem de separação antes de emitir">
                        <i class="fa-solid fa-file-pdf"></i> Separação (PDF)
                    </button>
                    <div style="font-size: 0.68rem; color: #94a3b8; margin-top: 1px;">Frete: ${freteLabel}</div>
                </div>
            `;
        } else {
            // Cliente Final
            const infoLog = c.entregador ? `🛵 Roberto (R$ ${(c.custo_entrega || 0).toFixed(2)})` : (c.tipo_envio || 'Correios');
            acaoCol = `<span style="font-size: 0.75rem; color: #cbd5e1; background: rgba(255,255,255,0.06); padding: 3px 8px; border-radius: 4px; display: inline-block;">${infoLog}</span>`;
        }

        const restantesFuturos = c.ciclos_info?.restantes_futuros ?? 8;
        const btnCiclos = `
            <div style="margin-top: 4px;">
                <button type="button" class="btn-caixinha-ciclos" data-cli="${encodeURIComponent(JSON.stringify(c))}" onclick="abrirCaixinhaCiclosElemento(this)" style="background: rgba(168, 85, 247, 0.15); border: 1px solid #a855f7; color: #d8b4fe; border-radius: 4px; padding: 2px 7px; font-size: 0.7rem; font-weight: 600; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px;" title="Clique para ver o controle de exemplares e ciclos restantes">
                    <i class="fa-solid fa-box-archive"></i> Ciclos (${restantesFuturos} rest.)
                </button>
            </div>
        `;
        acaoCol += btnCiclos;

        const badgeRen = c.is_renovacao ? '<span class="badge" style="background: rgba(245, 158, 11, 0.2); color: #fbbf24; font-size: 0.65rem; margin-left: 5px;">Renovação</span>' : '';
        let badgeObs = '';
        if (c.qtd_dez26_extra > 0) {
            badgeObs = `<span class="badge" style="background: rgba(234, 179, 8, 0.2); color: #facc15; border: 1px solid rgba(234, 179, 8, 0.4); font-size: 0.65rem; margin-left: 5px;" title="${c.observacao_especial}">⚠️ Enviar 1 und Dez/26 junto</span>`;
        } else if (c.origem_pedido_omie) {
            badgeObs = `<span class="badge" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.3); font-size: 0.65rem; margin-left: 5px;">Pedido Omie #${c.origem_pedido_omie}</span>`;
        }
        const totExemplaresHtml = c.qtd_dez26_extra ? `<span title="3 exemplares de 2027 + 1 de Dezembro/2026">${c.total_exemplares_envio} <small style="color:#facc15; font-size:0.7rem;">(+1 Dez)</small></span>` : c.total_exemplares;

        html += `
            <tr style="border-bottom: 1px solid #1e293b;">
                <td style="color:#64748b; font-size:0.75rem;">${c.linha_planilha}</td>
                <td style="font-size:0.75rem; color:#94a3b8;">${c.codigo_cliente || '-'}</td>
                <td>
                    <div style="font-weight: 600; color: #f8fafc;">${c.cliente} ${badgeRen} ${badgeObs}</div>
                    <div style="font-size: 0.72rem; color: #64748b;">Início/Base: ${c.data_registro_base}</div>
                </td>
                <td style="font-size:0.75rem; color:#94a3b8; font-family: monospace;">${c.cpf_cnpj || '-'}</td>
                <td style="font-size:0.8rem; color:#cbd5e1;">${c.rua}, ${c.numero} ${c.complemento ? '(' + c.complemento + ')' : ''} - ${c.bairro}</td>
                <td style="font-size:0.8rem; color:#cbd5e1;">${c.cidade} / <strong>${c.uf}</strong></td>
                <td style="font-size:0.8rem; font-family: monospace; color:#38bdf8;">${c.cep}</td>
                <td style="text-align: center; font-weight: bold; color: #f8fafc;">${c.quantidade_assinaturas}</td>
                <td style="text-align: center;">${checkJan}</td>
                <td style="text-align: center;">${checkFev}</td>
                <td style="text-align: center;">${checkMar}</td>
                <td style="text-align: center; font-weight: 700; color: #10b981;">${totExemplaresHtml}</td>
                <td style="text-align: center; font-size: 0.78rem; color: #94a3b8;">${c.peso_kg.toFixed(2)} kg</td>
                <td style="text-align: center;">${acaoCol}</td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

function filtrarTabelaAssinaturas() {
    if (!window.dadosAssinaturas || !window.dadosAssinaturas.grupos) return;
    const grupo = window.dadosAssinaturas.grupos[window.grupoAtivoAssinaturas];
    if (!grupo) return;

    const termo = (document.getElementById('input-filtro-assinaturas').value || '').trim().toLowerCase();
    if (!termo) {
        renderizarTabelaAssinaturas(grupo.clientes || []);
        return;
    }

    const filtrados = (grupo.clientes || []).filter(c => {
        return (c.cliente && c.cliente.toLowerCase().includes(termo)) ||
               (c.cpf_cnpj && c.cpf_cnpj.toLowerCase().includes(termo)) ||
               (c.cidade && c.cidade.toLowerCase().includes(termo)) ||
               (c.uf && c.uf.toLowerCase().includes(termo)) ||
               (c.cep && c.cep.toLowerCase().includes(termo)) ||
               (c.rua && c.rua.toLowerCase().includes(termo)) ||
               (String(c.codigo_cliente).includes(termo)) ||
               (String(c.linha_planilha).includes(termo));
    });

    renderizarTabelaAssinaturas(filtrados);
}

function exportarEtiquetasGrupoAtivo() {
    const gid = window.grupoAtivoAssinaturas || 'paroquias_ce';
    window.location.href = `/api/assinaturas/exportar_etiquetas?grupo=${gid}`;
}

function baixarPdfRelatorio(grupoId) {
    const gid = grupoId || 'todos';
    window.open(`/api/assinaturas/relatorio_pdf?grupo=${gid}`, '_blank');
}

function baixarPdfRelatorioAtivo() {
    const gid = window.grupoAtivoAssinaturas || 'finais_fortaleza';
    baixarPdfRelatorio(gid);
}

function baixarPdfRomaneioLinha(linha) {
    const gid = window.grupoAtivoAssinaturas || 'paroquias_ce';
    window.open(`/api/assinaturas/relatorio_pdf?linha=${linha}&grupo=${gid}`, '_blank');
}

function baixarPdfRomaneioParoquiaSelecionada() {
    const cliente = window.paroquiaSelecionadaParaRemessa;
    if (!cliente) return;
    const linha = cliente.linha_planilha || cliente.codigo_cliente;
    baixarPdfRomaneioLinha(linha);
}

function exportarArquivoCorreios(grupoId, formato) {
    const gid = grupoId || 'todos_correios';
    const fmt = formato || 'csv';
    window.location.href = `/api/assinaturas/exportar_correios?grupo=${gid}&formato=${fmt}`;
}

function exportarArquivoCorreiosAtivo(formato) {
    const gid = window.grupoAtivoAssinaturas || 'finais_modico_brasil';
    exportarArquivoCorreios(gid, formato);
}

// ==========================================
// MODAL BAIXA DE ESTOQUE (CLIENTES FINAIS)
// ==========================================
function abrirModalConfirmarBaixa() {
    const gid = window.grupoAtivoAssinaturas;
    if (!window.dadosAssinaturas || !window.dadosAssinaturas.grupos) return;
    const grupo = window.dadosAssinaturas.grupos[gid];
    if (!grupo) return;

    document.getElementById('modal-baixa-grupo-nome').innerText = grupo.titulo;
    
    const obsMap = {
        'finais_fortaleza': 'Baixa de Liturgias enviadas a clientes finais Fortaleza',
        'finais_modico_brasil': 'Baixa de Liturgias enviadas a clientes finais Brasil - Impresso Módico',
        'finais_pac_norte': 'Baixa de Liturgias enviadas a clientes finais Brasil - PAC Norte'
    };
    document.getElementById('modal-baixa-obs-texto').innerText = 'Observação: "' + (obsMap[gid] || `Baixa de Liturgias enviadas a ${grupo.titulo}`) + '"';

    document.getElementById('modal-baixa-qtd-jan').innerText = (grupo.jan27 || 0) + ' un';
    document.getElementById('modal-baixa-qtd-fev').innerText = (grupo.fev27 || 0) + ' un';
    document.getElementById('modal-baixa-qtd-mar').innerText = (grupo.mar27 || 0) + ' un';
    document.getElementById('modal-baixa-qtd-total').innerText = (grupo.total_pecas || 0) + ' un (' + (grupo.total_peso_kg || 0) + ' kg)';

    const stDiv = document.getElementById('modal-baixa-status');
    stDiv.style.display = 'none';

    const btn = document.getElementById('btn-confirmar-disparo-baixa');
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-check"></i> Confirmar & Transmitir ao Omie';

    document.getElementById('modal-confirmar-baixa-assinaturas').classList.add('active');
}

function fecharModalBaixaAssinaturas() {
    document.getElementById('modal-confirmar-baixa-assinaturas').classList.remove('active');
}

async function executarDisparoBaixaOmie() {
    const gid = window.grupoAtivoAssinaturas;
    const btn = document.getElementById('btn-confirmar-disparo-baixa');
    const stDiv = document.getElementById('modal-baixa-status');

    try {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Transmitindo Remessa de Baixa ao Omie ERP...';
        stDiv.style.display = 'block';
        stDiv.style.background = 'rgba(56, 189, 248, 0.15)';
        stDiv.style.color = '#38bdf8';
        stDiv.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Comunicando com a API Omie (IncluirRemessa)...';

        const resp = await fetch('/api/assinaturas/gerar_remessa_baixa', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ grupo_id: gid })
        });
        const res = await resp.json();

        if (res.sucesso) {
            stDiv.style.background = 'rgba(16, 185, 129, 0.2)';
            stDiv.style.color = '#10b981';
            stDiv.innerHTML = `
                <div style="font-weight: bold; font-size: 1rem;"><i class="fa-solid fa-circle-check"></i> Remessa de Baixa nº ${res.numero_remessa} gerada com sucesso!</div>
                <div style="margin-top: 4px; font-size: 0.85rem;">Código Omie: ${res.codigo_remessa} | Total de Peças Baixadas: ${res.total_pecas} un</div>
                <div style="margin-top: 4px; color: #94a3b8; font-size: 0.8rem;">Obs: ${res.observacao}</div>
            `;
            btn.innerHTML = '<i class="fa-solid fa-check-double"></i> Remessa Transmitida com Sucesso!';
        } else {
            throw new Error(res.erro || 'Falha ao incluir remessa no Omie.');
        }
    } catch (e) {
        stDiv.style.background = 'rgba(239, 68, 68, 0.2)';
        stDiv.style.color = '#ef4444';
        stDiv.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> <strong>Erro no Omie:</strong> ${e.message}`;
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-rotate-left"></i> Tentar Novamente';
    }
}

// ==========================================
// MODAL REMESSA DE PARÓQUIA INDIVIDUAL
// ==========================================
function abrirModalRemessaParoquia(linhaPlanilha) {
    if (!window.dadosAssinaturas || !window.dadosAssinaturas.grupos) return;
    const gid = window.grupoAtivoAssinaturas;
    const grupo = window.dadosAssinaturas.grupos[gid];
    if (!grupo) return;

    const cliente = (grupo.clientes || []).find(c => c.linha_planilha === linhaPlanilha);
    if (!cliente) return;

    window.paroquiaSelecionadaParaRemessa = cliente;

    document.getElementById('modal-paroquia-nome').innerText = cliente.cliente;
    document.getElementById('modal-paroquia-local').innerText = `${cliente.cidade} / ${cliente.uf} | CEP: ${cliente.cep} | CPF/CNPJ: ${cliente.cpf_cnpj || 'Não inf.'}`;
    document.getElementById('modal-paroquia-cfop').value = cliente.cfop || (cliente.uf === 'CE' ? '5949' : '6949');
    document.getElementById('modal-paroquia-transp').value = cliente.transportadora || 'Roberto Souza de Oliveira';

    const inpFrete = document.getElementById('modal-paroquia-frete');
    inpFrete.value = cliente.frete_previsto ? cliente.frete_previsto.toFixed(2) : '';
    document.getElementById('modal-paroquia-frete-obs').innerText = cliente.frete_obs || 'Frete calculado conforme tabela do Roberto Souza ou a negociar.';

    document.getElementById('modal-paroquia-qtd-jan').innerText = cliente.qtd_jan27 + ' un';
    document.getElementById('modal-paroquia-qtd-fev').innerText = cliente.qtd_fev27 + ' un';
    document.getElementById('modal-paroquia-qtd-mar').innerText = cliente.qtd_mar27 + ' un';

    const stDiv = document.getElementById('modal-paroquia-status');
    stDiv.style.display = 'none';

    const btn = document.getElementById('btn-confirmar-disparo-paroquia');
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Emitir Remessa no Omie';

    document.getElementById('modal-remessa-paroquia').classList.add('active');
}

function fecharModalParoquia() {
    document.getElementById('modal-remessa-paroquia').classList.remove('active');
    const frenetDiv = document.getElementById('modal-paroquia-frenet-opcoes');
    if (frenetDiv) {
        frenetDiv.style.display = 'none';
        frenetDiv.innerHTML = '';
    }
    window.paroquiaSelecionadaParaRemessa = null;
}

async function cotarFreteFrenetParoquia() {
    const cliente = window.paroquiaSelecionadaParaRemessa;
    if (!cliente) return;

    const frenetDiv = document.getElementById('modal-paroquia-frenet-opcoes');
    if (!frenetDiv) return;

    const cep = String(cliente.cep_limpo || cliente.cep || '').replace(/\D/g, '');
    if (!cep || cep.length !== 8) {
        alert('CEP de destino inválido ou incompleto: ' + (cliente.cep || 'não informado'));
        return;
    }

    const qJan = parseInt(cliente.qtd_jan27 || 0);
    const qFev = parseInt(cliente.qtd_fev27 || 0);
    const qMar = parseInt(cliente.qtd_mar27 || 0);
    const totalPecas = qJan + qFev + qMar;
    const pesoKg = Math.max(0.3, +(totalPecas * 0.100).toFixed(2));
    const valorItens = Math.max(10.0, +(totalPecas * 7.50).toFixed(2));

    const inpCxManual = document.getElementById('input-qtd-caixas-paroquia');
    const caixasManual = parseInt(inpCxManual?.value || 0);
    const paramCaixas = caixasManual > 0 ? `&caixas=${caixasManual}` : '';

    const descCaixasAviso = caixasManual > 0 ? `${caixasManual} caixa(s) manual` : 'limite 18kg/cx';
    frenetDiv.style.display = 'block';
    frenetDiv.innerHTML = `<span style="color: #38bdf8;"><i class="fa-solid fa-spinner fa-spin"></i> Cotando opções de frete na Frenet para ${totalPecas} exemplares (${pesoKg} kg - ${descCaixasAviso})...</span>`;

    try {
        const resp = await fetch(`/api/frenet/cotar?cep=${encodeURIComponent(cep)}&peso=${pesoKg}&valor=${valorItens}&modo=paroquia${paramCaixas}`);
        const data = await resp.json();

        if (resp.ok && data.disponivel && data.cotacoes && data.cotacoes.length > 0) {
            const numCx = data.num_caixas || 1;
            frenetDiv.innerHTML = `
                <div style="font-weight: 700; color: #34d399; margin-bottom: 6px; font-size: 0.82rem; display: flex; justify-content: space-between;">
                    <span>🚚 Melhores Opções Encontradas (${numCx} caixa(s)):</span>
                    <span style="color: #94a3b8; font-size: 0.75rem;">Clique para aplicar</span>
                </div>
                <div style="display: flex; gap: 8px; flex-direction: column;">
                    ${data.cotacoes.map((c, idx) => `
                        <div style="display: flex; justify-content: space-between; align-items: center; background: rgba(255,255,255,0.03); border: 1px solid rgba(56, 189, 248, 0.2); border-radius: 4px; padding: 6px 10px;">
                            <div>
                                <strong style="color: #38bdf8; font-size: 0.85rem;">${c.transportadora}</strong>
                                <span style="color: #cbd5e1; font-size: 0.78rem; margin-left: 6px;">${c.servico}</span>
                                <div style="color: #94a3b8; font-size: 0.72rem;">Prazo estimado: ${c.prazo_dias} dia(s) úteis</div>
                            </div>
                            <button type="button" onclick="aplicarFreteParoquiaDetalhado(${idx})" class="btn btn-sm" style="background: linear-gradient(135deg, #10b981, #059669); border: none; color: white; font-weight: 700; padding: 4px 12px; font-size: 0.8rem; border-radius: 4px; cursor: pointer;">
                                R$ ${c.valor.toFixed(2).replace('.', ',')}
                            </button>
                        </div>
                    `).join('')}
                </div>
            `;
            window._ultimaCotacaoParoquiaFrenet = data;
        } else {
            frenetDiv.innerHTML = `<span style="color: #fbbf24;">ℹ️ ${data.message || 'Nenhuma cotação retornada pela Frenet para este CEP.'}</span>`;
        }
    } catch (e) {
        frenetDiv.innerHTML = `<span style="color: #f87171;">❌ Erro de comunicação com Frenet: ${e.message}</span>`;
    }
}

function aplicarFreteParoquiaDetalhado(idx) {
    const data = window._ultimaCotacaoParoquiaFrenet;
    if (!data || !data.cotacoes || !data.cotacoes[idx]) return;
    const c = data.cotacoes[idx];

    const inpFrete = document.getElementById('modal-paroquia-frete');
    if (inpFrete) inpFrete.value = c.valor.toFixed(2);

    const descTransp = `${c.transportadora} - ${c.servico}`;
    const inpTransp = document.getElementById('modal-paroquia-transp');
    if (inpTransp) inpTransp.value = descTransp;

    const obsFrete = document.getElementById('modal-paroquia-frete-obs');
    if (obsFrete) {
        obsFrete.innerHTML = `<strong style="color: #34d399;">Cotação Selecionada:</strong> ${descTransp} = R$ ${c.valor.toFixed(2).replace('.', ',')} (${c.caixas} caixa(s))`;
    }

    window._cotacaoSelecionadaParoquia = {
        transportadora: c.transportadora,
        servico: c.servico,
        valor_total: c.valor,
        valor_unit_caixa: c.valor_unit_caixa || c.valor,
        caixas: c.caixas || 1,
        tipo_calculo: c.tipo_calculo || 'POR_CAIXA'
    };
}

function aplicarFreteParoquia(valor, descTransp) {
    const inpFrete = document.getElementById('modal-paroquia-frete');
    if (inpFrete) inpFrete.value = valor.toFixed(2);
    const inpTransp = document.getElementById('modal-paroquia-transp');
    if (inpTransp) inpTransp.value = descTransp;
    const obsFrete = document.getElementById('modal-paroquia-frete-obs');
    if (obsFrete) {
        obsFrete.innerHTML = `<strong style="color: #34d399;">Cotação Selecionada:</strong> ${descTransp} = R$ ${valor.toFixed(2).replace('.', ',')}`;
    }
}

async function executarDisparoParoquiaOmie() {
    const cliente = window.paroquiaSelecionadaParaRemessa;
    if (!cliente) return;

    const btn = document.getElementById('btn-confirmar-disparo-paroquia');
    const stDiv = document.getElementById('modal-paroquia-status');
    const freteVal = document.getElementById('modal-paroquia-frete').value;
    const cotacaoDetalhes = window._cotacaoSelecionadaParoquia || null;

    try {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Emitindo Remessa no Omie...';
        stDiv.style.display = 'block';
        stDiv.style.background = 'rgba(56, 189, 248, 0.15)';
        stDiv.style.color = '#38bdf8';
        stDiv.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Cadastrando remessa na API Omie...';

        const resp = await fetch('/api/assinaturas/gerar_remessa_paroquia', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                cliente: cliente,
                valor_frete: freteVal ? parseFloat(freteVal) : 0,
                cotacao_detalhes: cotacaoDetalhes
            })
        });
        const res = await resp.json();

        if (res.sucesso) {
            stDiv.style.background = 'rgba(16, 185, 129, 0.2)';
            stDiv.style.color = '#10b981';
            const msgCaixas = res.total_caixas > 1 ? ` (${res.total_caixas} Remessas divididas por caixa)` : '';
            stDiv.innerHTML = `
                <div style="font-weight: bold; font-size: 1rem;"><i class="fa-solid fa-circle-check"></i> ${res.mensagem || ('Remessa de Paróquia nº ' + res.numero_remessa + ' emitida com sucesso!')}</div>
                <div style="margin-top: 4px; font-size: 0.85rem;">Remessa(s) Omie: <strong>${res.numero_remessa}</strong>${msgCaixas}</div>
                <div style="margin-top: 4px; color: #cbd5e1; font-size: 0.8rem;">Cliente Omie ID: ${res.codigo_cliente_omie} | CFOP: ${res.cfop} | Peças: ${res.total_pecas} un | Frete Total: R$ ${parseFloat(res.valor_frete || freteVal || 0).toFixed(2)}</div>
            `;
            btn.innerHTML = '<i class="fa-solid fa-check-double"></i> Remessa(s) Emitida(s)!';
        } else {
            throw new Error(res.erro || 'Falha ao incluir remessa no Omie.');
        }
    } catch (e) {
        stDiv.style.background = 'rgba(239, 68, 68, 0.2)';
        stDiv.style.color = '#ef4444';
        stDiv.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> <strong>Erro Omie:</strong> ${e.message}`;
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-rotate-left"></i> Tentar Novamente';
    }
}

// Expor funções globalmente
window.carregarAssinaturasPDV = carregarAssinaturasPDV;
window.sincronizarAssinaturasGoogleSheets = sincronizarAssinaturasGoogleSheets;
window.selecionarGrupoAssinaturas = selecionarGrupoAssinaturas;
window.filtrarTabelaAssinaturas = filtrarTabelaAssinaturas;
window.exportarEtiquetasGrupoAtivo = exportarEtiquetasGrupoAtivo;
window.abrirModalConfirmarBaixa = abrirModalConfirmarBaixa;
window.fecharModalBaixaAssinaturas = fecharModalBaixaAssinaturas;
window.executarDisparoBaixaOmie = executarDisparoBaixaOmie;
window.abrirModalRemessaParoquia = abrirModalRemessaParoquia;
window.fecharModalParoquia = fecharModalParoquia;
window.executarDisparoParoquiaOmie = executarDisparoParoquiaOmie;
window.baixarPdfRelatorio = baixarPdfRelatorio;
window.baixarPdfRelatorioAtivo = baixarPdfRelatorioAtivo;
window.baixarPdfRomaneioLinha = baixarPdfRomaneioLinha;
window.baixarPdfRomaneioParoquiaSelecionada = baixarPdfRomaneioParoquiaSelecionada;

function abrirCaixinhaCiclosElemento(btn) {
    if (!btn || !btn.dataset.cli) return;
    try {
        const c = JSON.parse(decodeURIComponent(btn.dataset.cli));
        abrirCaixinhaCiclos(c);
    } catch (e) {
        console.error('Erro ao abrir caixinha de ciclos:', e);
    }
}

function abrirCaixinhaCiclos(c) {
    if (!c) return;
    const modal = document.getElementById('modal-caixinha-ciclos');
    if (!modal) return;

    const skuP = String(c.sku_produto || '').toUpperCase();
    const qtdAss = parseInt(c.quantidade_assinaturas || 1, 10);
    const totalContratado = (c.total_exemplares_contratados || 12) * qtdAss;
    const numPed = c.numero_pedido || c.codigo_pedido_omie || c.origem_pedido_omie || '';

    let ciclos = c.ciclos_info;
    const isConcluidoStatus = (c.status_assinatura === 'CONCLUIDO' || (c.exemplares_entregues != null && parseInt(c.exemplares_entregues, 10) >= totalContratado));

    if (!ciclos) {
        if (isConcluidoStatus) {
            // Contrato 100% concluído / encerrado no Lote 1
            ciclos = {
                total_contratado: totalContratado,
                ja_recebidos: totalContratado,
                neste_lote: 0,
                restantes_futuros: 0,
                origem: numPed ? `Pedido Omie #${numPed}` : 'Base Assinantes (Concluído)',
                etapas: [
                    { ciclo: "Ciclos Anteriores (2026)", status: "ENVIADO", badge: "success", obs: "Entregas do ciclo anual concluídas", qtd: Math.max(0, totalContratado - (c.qtd_jan27 || qtdAss)) },
                    { ciclo: "Janeiro/2027 (Lote 1 - Finalização)", status: "ENVIADO", badge: "success", obs: "Último exemplar do ciclo entregue — Contrato 100% Concluído", qtd: c.qtd_jan27 || qtdAss }
                ]
            };
        } else if (skuP.includes('PRD00379')) {
            const jaRec = 3 * qtdAss;
            ciclos = {
                total_contratado: totalContratado,
                ja_recebidos: jaRec,
                neste_lote: 0,
                restantes_futuros: Math.max(0, totalContratado - jaRec),
                origem: numPed ? `Pedido Omie #${numPed} (Combo PRD00379)` : 'Combo PRD00379',
                etapas: [
                    { ciclo: "Jan, Fev, Mar/2027", status: "ENVIADO", badge: "success", obs: `Enviado no Pedido Omie #${numPed} em 23/10/2026`, qtd: 3 * qtdAss },
                    { ciclo: "Lote 2 (Abr, Mai, Jun/2027)", status: "PENDENTE", badge: "secondary", obs: "Aguardando 2º Lote Trimestral", qtd: 3 * qtdAss },
                    { ciclo: "Lote 3 (Jul a Dez/2027 - 6 meses)", status: "PENDENTE", badge: "secondary", obs: "Envio Semestral Consolidado (fechamento)", qtd: 6 * qtdAss }
                ]
            };
        } else if (skuP.includes('000223') || numPed === '17386') {
            const jaRec = 1 * qtdAss;
            const neste = 3 * qtdAss;
            ciclos = {
                total_contratado: totalContratado,
                ja_recebidos: jaRec,
                neste_lote: neste,
                restantes_futuros: Math.max(0, totalContratado - (jaRec + neste)),
                origem: numPed ? `Pedido Omie #${numPed} (Combo 000223)` : 'Combo 000223',
                etapas: [
                    { ciclo: "Dezembro/2026", status: "ENVIADO", badge: "success", obs: `Enviado no Pedido Omie #${numPed} em 23/10/2026`, qtd: 1 * qtdAss },
                    { ciclo: "Jan, Fev, Mar/2027 (Lote 1)", status: "NESTE_LOTE", badge: "primary", obs: "INCLUÍDO NO LOTE ATUAL (Aguardando Despacho)", qtd: 3 * qtdAss },
                    { ciclo: "Lote 2 (Abr, Mai, Jun/2027)", status: "PENDENTE", badge: "secondary", obs: "Aguardando 2º Lote Trimestral", qtd: 3 * qtdAss },
                    { ciclo: "Lote 3 (Jul a Nov/2027 - 5 meses)", status: "PENDENTE", badge: "secondary", obs: "Envio Semestral Consolidado (fechamento)", qtd: 5 * qtdAss }
                ]
            };
        } else {
            const jaRec = c.exemplares_entregues || 0;
            const neste = c.total_exemplares || (3 * qtdAss);
            ciclos = {
                total_contratado: totalContratado,
                ja_recebidos: jaRec,
                neste_lote: neste,
                restantes_futuros: Math.max(0, totalContratado - (jaRec + neste)),
                origem: numPed ? `Pedido Omie #${numPed}` : 'Base Assinantes Planilha',
                etapas: [
                    { ciclo: "Jan, Fev, Mar/2027 (Lote 1)", status: "NESTE_LOTE", badge: "primary", obs: "INCLUÍDO NESTE LOTE ATUAL", qtd: neste },
                    { ciclo: "Lote 2 (Abr, Mai, Jun/2027)", status: "PENDENTE", badge: "secondary", obs: "Aguardando 2º Lote Trimestral", qtd: 3 * qtdAss },
                    { ciclo: "Lote 3 (Jul a Dez/2027 - 6 meses)", status: "PENDENTE", badge: "secondary", obs: "Envio Semestral Consolidado (fechamento)", qtd: 6 * qtdAss }
                ]
            };
        }
    }

    document.getElementById('caixinha-cliente-nome').innerText = c.cliente || c.cliente_nome || 'Assinante';
    document.getElementById('caixinha-origem-badge').innerText = ciclos.origem || 'Base Assinante';
    document.getElementById('caixinha-endereco').innerText = `${c.cidade || ''} / ${c.uf || ''} - CEP: ${c.cep || ''}`;
    
    document.getElementById('caixinha-qtd-entregues').innerText = `${ciclos.ja_recebidos} un`;
    document.getElementById('caixinha-qtd-neste-lote').innerText = `${ciclos.neste_lote} un`;
    document.getElementById('caixinha-qtd-restantes').innerText = `${ciclos.restantes_futuros} un`;

    const progressoTotal = ciclos.ja_recebidos + ciclos.neste_lote;
    const perc = Math.min(100, Math.round((progressoTotal / ciclos.total_contratado) * 100));
    document.getElementById('caixinha-progresso-lbl').innerText = `${progressoTotal} de ${ciclos.total_contratado} exemplares (${perc}%)`;
    document.getElementById('caixinha-progresso-bar').style.width = `${perc}%`;

    const timelineDiv = document.getElementById('caixinha-timeline-lista');
    if (timelineDiv) {
        let tHtml = '';
        (ciclos.etapas || []).forEach(st => {
            let icon = '<i class="fa-solid fa-clock" style="color: #94a3b8;"></i>';
            let bg = 'rgba(30, 41, 59, 0.6)';
            let borderColor = '#334155';
            let badgeHtml = '<span class="badge" style="background:#334155; color:#94a3b8;">Aguardando</span>';

            if (st.status === 'ENVIADO') {
                icon = '<i class="fa-solid fa-circle-check" style="color: #34d399;"></i>';
                bg = 'rgba(16, 185, 129, 0.1)';
                borderColor = 'rgba(16, 185, 129, 0.3)';
                badgeHtml = '<span class="badge" style="background:#10b981; color:#fff;">✓ Enviado</span>';
            } else if (st.status === 'NESTE_LOTE') {
                icon = '<i class="fa-solid fa-bolt" style="color: #c084fc;"></i>';
                bg = 'rgba(168, 85, 247, 0.15)';
                borderColor = '#a855f7';
                badgeHtml = '<span class="badge" style="background:#a855f7; color:#fff;">⚡ Neste Lote</span>';
            }

            tHtml += `
                <div style="background: ${bg}; border: 1px solid ${borderColor}; border-radius: 6px; padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; gap: 10px;">
                    <div style="display: flex; align-items: center; gap: 10px;">
                        ${icon}
                        <div>
                            <div style="font-size: 0.85rem; font-weight: 700; color: #f8fafc;">${st.ciclo}</div>
                            <div style="font-size: 0.75rem; color: #94a3b8;">${st.obs}</div>
                        </div>
                    </div>
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <span style="font-size: 0.85rem; font-weight: 700; color: #f8fafc;">${st.qtd} un</span>
                        ${badgeHtml}
                    </div>
                </div>
            `;
        });
        timelineDiv.innerHTML = tHtml;
    }

    modal.classList.add('active');
}

function fecharCaixinhaCiclos() {
    const modal = document.getElementById('modal-caixinha-ciclos');
    if (modal) modal.classList.remove('active');
}

window.abrirCaixinhaCiclosElemento = abrirCaixinhaCiclosElemento;
window.abrirCaixinhaCiclos = abrirCaixinhaCiclos;
window.fecharCaixinhaCiclos = fecharCaixinhaCiclos;
window.abrirModuloEventosMobile = function() {
    window.navegarParaAba('tab-consignacao');
    if (typeof trocarSubAbaConsignacao === 'function') {
        trocarSubAbaConsignacao('eventos');
    }
};

// Auto-abertura da aba de eventos se indicado por hash ou query
if (typeof window !== 'undefined') {
    const checkHashEventos = () => {
        if (window.location.hash === '#eventos' || window.location.search.includes('eventos')) {
            setTimeout(window.abrirModuloEventosMobile, 300);
        }
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', checkHashEventos);
    } else {
        checkHashEventos();
    }
}

// ============================================================
// GESTÃO DE CONIGNAÇÃO: HISTÓRICO, CICLOS DE 30 DIAS & ALERTAS
// ============================================================

window.acertosConsignacaoCache = [];
window.filtroConsignacaoAtivo = 'TODOS';

async function carregarHistoricoAcertosConsignacao() {
    const tbody = document.getElementById('tbody-historico-consignacao');
    if (!tbody) return;

    try {
        const resp = await fetch('/api/consignacao/acertos');
        const data = await resp.json();

        if (!resp.ok || !data.success) {
            tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: #f87171; padding: 20px;">⚠️ Falha ao carregar acertos: ${data.message || 'Erro desconhecido'}</td></tr>`;
            return;
        }

        window.acertosConsignacaoCache = data.acertos || [];
        atualizarContadoresFiltroConsignacao();
        renderizarTabelaHistoricoConsignacao();
    } catch (e) {
        console.error('Erro ao buscar histórico de acertos:', e);
        tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: #f87171; padding: 20px;">⚠️ Erro de rede ao buscar histórico de consignação.</td></tr>`;
    }
}

function atualizarContadoresFiltroConsignacao() {
    const list = window.acertosConsignacaoCache || [];
    const contTodos = list.length;
    const contAberto = list.filter(a => a.status === 'EM_ANDAMENTO').length;
    const contVencidos = list.filter(a => a.prazo_status === 'VENCIDO' || a.prazo_status === 'ALERTA_5D').length;
    const contVendedora = list.filter(a => a.status === 'AGUARDANDO_VENDEDORA').length;
    const contConcluido = list.filter(a => a.status === 'CONCLUIDO' || a.status === 'FINALIZADO_OMIE').length;

    const elTodos = document.getElementById('cont-filtro-todos');
    const elAberto = document.getElementById('cont-filtro-aberto');
    const elVencidos = document.getElementById('cont-filtro-vencidos');
    const elVendedora = document.getElementById('cont-filtro-vendedora');
    const elConcluido = document.getElementById('cont-filtro-concluido');

    if (elTodos) elTodos.textContent = contTodos;
    if (elAberto) elAberto.textContent = contAberto;
    if (elVencidos) elVencidos.textContent = contVencidos;
    if (elVendedora) elVendedora.textContent = contVendedora;
    if (elConcluido) elConcluido.textContent = contConcluido;
}

function filtrarHistoricoConsignacao(tipo) {
    window.filtroConsignacaoAtivo = tipo || 'TODOS';
    document.querySelectorAll('.btn-filtro-consignacao').forEach(btn => {
        if (btn.getAttribute('data-filtro') === tipo) {
            btn.classList.add('active');
            btn.style.boxShadow = '0 0 10px rgba(56, 189, 248, 0.4)';
        } else {
            btn.classList.remove('active');
            btn.style.boxShadow = 'none';
        }
    });
    renderizarTabelaHistoricoConsignacao();
}

function renderizarTabelaHistoricoConsignacao() {
    const tbody = document.getElementById('tbody-historico-consignacao');
    if (!tbody) return;

    let list = window.acertosConsignacaoCache || [];
    const f = window.filtroConsignacaoAtivo;

    if (f === 'EM_ANDAMENTO') {
        list = list.filter(a => a.status === 'EM_ANDAMENTO');
    } else if (f === 'ALERTA_VENCIDOS') {
        list = list.filter(a => a.prazo_status === 'VENCIDO' || a.prazo_status === 'ALERTA_5D');
    } else if (f === 'AGUARDANDO_VENDEDORA') {
        list = list.filter(a => a.status === 'AGUARDANDO_VENDEDORA');
    } else if (f === 'CONCLUIDO') {
        list = list.filter(a => a.status === 'CONCLUIDO' || a.status === 'FINALIZADO_OMIE');
    }

    if (list.length === 0) {
        tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: var(--text-muted); padding: 25px;">Nenhum registro encontrado para este filtro.</td></tr>`;
        return;
    }

    tbody.innerHTML = list.map(item => {
        let statusBadge = '';
        if (item.status === 'EM_ANDAMENTO') {
            statusBadge = '<span class="badge" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.3); font-weight: 700; padding: 4px 8px; border-radius: 6px;">⏳ Em Aberto</span>';
        } else if (item.status === 'AGUARDANDO_VENDEDORA') {
            statusBadge = '<span class="badge" style="background: rgba(245, 158, 11, 0.15); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.3); font-weight: 700; padding: 4px 8px; border-radius: 6px;">⌛ Aguardando Vendedora</span>';
        } else if (item.status === 'CONCLUIDO' || item.status === 'FINALIZADO_OMIE') {
            statusBadge = '<span class="badge" style="background: rgba(52, 211, 153, 0.15); color: #34d399; border: 1px solid rgba(52, 211, 153, 0.3); font-weight: 700; padding: 4px 8px; border-radius: 6px;">✅ Concluído Omie</span>';
        } else {
            statusBadge = `<span class="badge" style="background: rgba(148, 163, 184, 0.15); color: #cbd5e1; border: 1px solid rgba(148, 163, 184, 0.3); font-weight: 600; padding: 4px 8px; border-radius: 6px;">${item.status || 'Pendente'}</span>`;
        }

        const prazoColor = item.prazo_cor || '#38bdf8';
        const prazoLabel = item.prazo_label || `${item.dias_restantes || 30} dias restantes`;
        const dataInicioFmt = item.data_inicio_prazo ? item.data_inicio_prazo.split('-').reverse().join('/') : (item.data_inicio_formatada || '--');

        const remList = (item.remessas_ids && item.remessas_ids.length) 
            ? item.remessas_ids 
            : ((item.remessas_unificadas || []).map(r => r.numero_remessa || r.nCodRem).filter(Boolean));
        const remessasHtml = remList.map(r => `<span class="badge" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.3); font-weight: 700; margin: 2px;">REM ${r}</span>`).join(' ') || '--';

        const fatValor = item.faturamento_liquido != null ? item.faturamento_liquido : (item.valor_total_liquido != null ? item.valor_total_liquido : 0);
        const fatFormatado = `R$ ${parseFloat(fatValor || 0).toFixed(2).replace('.', ',')}`;

        const totEnviado = item.total_enviado || 0;
        const totDevolvido = item.total_devolvido != null ? item.total_devolvido : (item.total_retorno != null ? item.total_retorno : 0);
        const totVendido = item.total_vendido || 0;
        const codCliente = item.cliente_omie_id || item.codigo_cliente_omie || '--';

        const nomeClienteEscaped = (item.cliente_nome || '').replace(/'/g, "\\'");
        const dataInicioVal = item.data_inicio_prazo || '';

        return `
            <tr>
                <td style="font-weight: 700; color: #a855f7;">${item.codigo_acerto}</td>
                <td>
                    <div style="font-weight: 600; color: #f8fafc;">${item.cliente_nome || 'Cliente'}</div>
                    <small style="color: #64748b;">ID Omie: ${codCliente}</small>
                </td>
                <td>${remessasHtml}</td>
                <td>
                    <div style="display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 6px; background: rgba(15, 23, 42, 0.7); border: 1px solid ${prazoColor}; color: ${prazoColor}; font-weight: 600; font-size: 0.82rem;">
                        ${prazoLabel}
                    </div>
                    <div style="font-size: 0.75rem; color: #64748b; margin-top: 4px;">Início: ${dataInicioFmt} (${item.dias_prazo || 30} dias)</div>
                </td>
                <td style="text-align: center; font-weight: 600;">${totEnviado}</td>
                <td style="text-align: center; color: #f87171;">${totDevolvido}</td>
                <td style="text-align: center; color: #34d399; font-weight: 700;">${totVendido}</td>
                <td style="text-align: right; font-weight: 700; color: #34d399;">${fatFormatado}</td>
                <td style="text-align: center;">${statusBadge}</td>
                <td style="text-align: center;">
                    <div style="display: flex; gap: 6px; justify-content: center;">
                        <button class="btn btn-sm btn-secondary" onclick="abrirModalAjustarPrazo(${item.id}, '${item.codigo_acerto}', '${nomeClienteEscaped}', '${dataInicioVal}', ${item.dias_prazo || 30})" title="Ajustar data de início ou ciclo do prazo" style="padding: 4px 8px; font-size: 0.8rem;">
                            <i class="fa-solid fa-calendar-day" style="color: #fbbf24;"></i>
                        </button>
                        <button class="btn btn-sm" onclick="iniciarConferenciaAcertoExistente(${item.id}, '${nomeClienteEscaped}', '${item.codigo_acerto}')" title="Iniciar contagem física dos produtos devolvidos" style="background: rgba(56, 189, 248, 0.2); border: 1px solid #38bdf8; color: #38bdf8; padding: 4px 10px; font-size: 0.8rem; font-weight: 600;">
                            <i class="fa-solid fa-clipboard-check"></i> Conferência
                        </button>
                        <button class="btn btn-sm" onclick="encerrarOuExcluirAcerto(${item.id}, '${item.codigo_acerto}')" title="Marcar como concluído ou excluir do histórico" style="background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.4); color: #f87171; padding: 4px 8px; font-size: 0.8rem;">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

function abrirModalVincularRemessa() {
    const m = document.getElementById('modal-vincular-remessa');
    const inputData = document.getElementById('vinc-data-inicio');
    const inputDias = document.getElementById('vinc-dias-prazo');
    const inputNum = document.getElementById('vinc-numero-remessa');
    const statusEl = document.getElementById('vinc-remessa-status');

    if (inputData) inputData.value = new Date().toISOString().split('T')[0];
    if (inputDias) inputDias.value = '30';
    if (inputNum) inputNum.value = '';
    if (statusEl) statusEl.style.display = 'none';

    if (m) m.classList.add('active');
}

function fecharModalVincularRemessa() {
    const m = document.getElementById('modal-vincular-remessa');
    if (m) m.classList.remove('active');
}

async function executarVinculacaoRemessa() {
    const numRemessa = (document.getElementById('vinc-numero-remessa')?.value || '').trim();
    const dataInicio = document.getElementById('vinc-data-inicio')?.value;
    const diasPrazo = parseInt(document.getElementById('vinc-dias-prazo')?.value || '30', 10);
    const statusEl = document.getElementById('vinc-remessa-status');
    const btnConfirmar = document.getElementById('btn-confirmar-vincular-remessa');

    if (!numRemessa) {
        alert('Por favor, informe o número da remessa emitida no Omie (Ex: 1868).');
        return;
    }

    if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.style.background = 'rgba(56, 189, 248, 0.15)';
        statusEl.style.color = '#38bdf8';
        statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Vinculando remessa e iniciando ciclo no Turso DB...';
    }
    if (btnConfirmar) btnConfirmar.disabled = true;

    try {
        const resp = await fetch('/api/consignacao/vincular_remessa_aberta', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                numero_remessa: numRemessa,
                data_inicio_prazo: dataInicio,
                dias_prazo: diasPrazo
            })
        });

        const data = await resp.json();

        if (resp.ok && data.success) {
            if (statusEl) {
                statusEl.style.background = 'rgba(52, 211, 153, 0.15)';
                statusEl.style.color = '#34d399';
                statusEl.innerHTML = `✅ ${data.message}`;
            }
            setTimeout(() => {
                fecharModalVincularRemessa();
                carregarHistoricoAcertosConsignacao();
            }, 800);
        } else {
            if (statusEl) {
                statusEl.style.background = 'rgba(239, 68, 68, 0.15)';
                statusEl.style.color = '#f87171';
                statusEl.innerHTML = `❌ Erro: ${data.message || 'Falha ao vincular remessa.'}`;
            }
        }
    } catch (e) {
        console.error('Erro na requisição:', e);
        if (statusEl) {
            statusEl.style.background = 'rgba(239, 68, 68, 0.15)';
            statusEl.style.color = '#f87171';
            statusEl.innerHTML = '❌ Erro de comunicação com o servidor.';
        }
    } finally {
        if (btnConfirmar) btnConfirmar.disabled = false;
    }
}

function abrirModalAjustarPrazo(id, codigo, cliente, dataInicio, diasPrazo) {
    const m = document.getElementById('modal-ajustar-prazo');
    document.getElementById('ajustar-acerto-id').value = id;
    document.getElementById('ajustar-acerto-codigo').textContent = codigo;
    document.getElementById('ajustar-acerto-cliente').textContent = cliente;
    document.getElementById('ajustar-data-inicio').value = dataInicio || new Date().toISOString().split('T')[0];
    document.getElementById('ajustar-dias-prazo').value = diasPrazo || 30;
    
    const statusEl = document.getElementById('ajustar-prazo-status');
    if (statusEl) statusEl.style.display = 'none';

    if (m) m.classList.add('active');
}

function fecharModalAjustarPrazo() {
    const m = document.getElementById('modal-ajustar-prazo');
    if (m) m.classList.remove('active');
}

async function salvarAjustePrazo() {
    const id = document.getElementById('ajustar-acerto-id')?.value;
    const dataInicio = document.getElementById('ajustar-data-inicio')?.value;
    const diasPrazo = parseInt(document.getElementById('ajustar-dias-prazo')?.value || '30', 10);
    const statusEl = document.getElementById('ajustar-prazo-status');

    if (!id) return;

    try {
        const resp = await fetch('/api/consignacao/atualizar_inicio_prazo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: parseInt(id, 10),
                data_inicio_prazo: dataInicio,
                dias_prazo: diasPrazo
            })
        });

        const data = await resp.json();
        if (resp.ok && data.success) {
            if (statusEl) {
                statusEl.style.display = 'block';
                statusEl.style.background = 'rgba(52, 211, 153, 0.15)';
                statusEl.style.color = '#34d399';
                statusEl.innerHTML = `✅ ${data.message}`;
            }
            setTimeout(() => {
                fecharModalAjustarPrazo();
                carregarHistoricoAcertosConsignacao();
            }, 600);
        } else {
            alert(`❌ Erro: ${data.message || 'Falha ao atualizar prazo'}`);
        }
    } catch (e) {
        console.error('Erro ao atualizar prazo:', e);
        alert('❌ Erro de conexão com o servidor.');
    }
}

function adiantarContagemImediata() {
    fecharModalAjustarPrazo();
    const cliente = document.getElementById('ajustar-acerto-cliente')?.textContent;
    const codigo = document.getElementById('ajustar-acerto-codigo')?.textContent;
    const id = document.getElementById('ajustar-acerto-id')?.value;
    iniciarConferenciaAcertoExistente(id, cliente, codigo);
}

function voltarParaEtapa1Consignacao() {
    const p1 = document.getElementById('painel-consignacao-etapa1');
    const p2 = document.getElementById('painel-consignacao-etapa2');
    if (p1) p1.style.display = 'block';
    if (p2) p2.style.display = 'none';
    if (typeof atualizarStepperConsignacao === 'function') {
        atualizarStepperConsignacao(1);
    }
    const hist = document.getElementById('painel-historico-acertos-consignacao');
    if (hist) {
        hist.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

async function iniciarConferenciaAcertoExistente(id, cliente, codigo) {
    try {
        // 1. Tenta carregar o acerto completo com seus itens do Turso DB
        const param = id || codigo || '';
        const resp = await fetch(`/api/consignacao/acerto?id=${encodeURIComponent(param)}`);
        const data = await resp.json();

        if (resp.ok && data.success && data.acerto && data.acerto.itens && data.acerto.itens.length > 0) {
            const ac = data.acerto;

            stateConsignacao.acertoId = ac.id;
            stateConsignacao.codigoAcerto = ac.codigo_acerto;
            stateConsignacao.clienteAtual = {
                codigo_cliente: ac.codigo_cliente_omie,
                nome_fantasia: ac.cliente_nome,
                razao_social: ac.cliente_nome,
                cnpj_cpf: ac.cliente_cnpj_cpf
            };
            stateConsignacao.remessasSelecionadas = ac.remessas_unificadas || [];
            stateConsignacao.itensUnificados = ac.itens || [];
            stateConsignacao.condicaoComercial = ac.condicao_comercial || 'A_VISTA_AUTO';
            stateConsignacao.descontoPadraoPct = parseFloat(ac.desconto_padrao_pct || 30.0);
            stateConsignacao.statusAcerto = 'EM_CONFERENCIA';

            const selCond = document.getElementById('select-condicao-comercial-consignacao');
            if (selCond) selCond.value = stateConsignacao.condicaoComercial;

            const p1 = document.getElementById('painel-consignacao-etapa1');
            const p2 = document.getElementById('painel-consignacao-etapa2');
            if (p1) p1.style.display = 'none';
            if (p2) p2.style.display = 'block';

            if (typeof atualizarStepperConsignacao === 'function') {
                atualizarStepperConsignacao(2);
            }

            const lblHeader = document.getElementById('lbl-consignacao-cliente-em-conferencia');
            if (lblHeader) {
                lblHeader.textContent = `Cliente: ${ac.cliente_nome} (${ac.codigo_acerto})`;
            }

            const badge = document.getElementById('badge-status-acerto');
            if (badge) {
                badge.style.background = 'rgba(56, 189, 248, 0.2)';
                badge.style.color = '#38bdf8';
                badge.style.borderColor = 'rgba(56, 189, 248, 0.4)';
                badge.innerHTML = `📝 Em Conferência Física — ${ac.cliente_nome} (${ac.codigo_acerto})`;
            }

            renderizarTabelaConsignacao();
            recalcularTotaisConsignacao();

            if (p2) p2.scrollIntoView({ behavior: 'smooth', block: 'start' });

            setTimeout(() => {
                const inputBip = document.getElementById('input-leitor-bipagem-consignacao');
                if (inputBip) inputBip.focus();
            }, 250);

            salvarRascunhoConsignacaoLocal();
            return;
        }
    } catch (e) {
        console.warn('Erro ao carregar acerto existente:', e);
    }

    // Fallback: se não encontrou itens no DB, pesquisa a remessa/cliente no Omie
    const inputBusca = document.getElementById('input-busca-cliente-consignacao');
    const p1 = document.getElementById('painel-consignacao-etapa1');
    const p2 = document.getElementById('painel-consignacao-etapa2');
    if (p1) p1.style.display = 'block';
    if (p2) p2.style.display = 'none';
    if (typeof atualizarStepperConsignacao === 'function') {
        atualizarStepperConsignacao(1);
    }

    if (inputBusca) {
        const termoBusca = (codigo || '').replace('AC-REM', '').replace('AC-', '').trim() || cliente;
        inputBusca.value = termoBusca;
        inputBusca.scrollIntoView({ behavior: 'smooth', block: 'center' });
        buscarClientesConsignacao(termoBusca);
    }
}

async function dispararChecagemAlertasConsignacao() {
    try {
        const resp = await fetch('/api/consignacao/disparar_alertas_prazos', { method: 'POST' });
        const data = await resp.json();

        if (resp.ok && data.success) {
            alert(`📬 Verificação de Prazos Concluída!\n\n${data.message}`);
            carregarHistoricoAcertosConsignacao();
        } else {
            alert(`⚠️ Aviso: ${data.message || 'Nenhum alerta pendente no momento.'}`);
        }
    } catch (e) {
        console.error('Erro ao checar alertas:', e);
        alert('❌ Erro ao disparar checagem de alertas.');
    }
}

async function encerrarOuExcluirAcerto(id, codigo) {
    const escolha = prompt(`Acerto ${codigo || id}:\nDigite 1 para MARCAR COMO CONCLUÍDO\nDigite 2 para EXCLUIR do histórico`, "1");
    if (!escolha || (escolha.trim() !== "1" && escolha.trim() !== "2")) return;
    const acao = escolha.trim() === "2" ? "excluir" : "encerrar";
    try {
        const resp = await fetch('/api/consignacao/acerto/encerrar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, codigo_acerto: codigo, acao })
        });
        const data = await resp.json();
        if (resp.ok && data.success) {
            if (typeof carregarHistoricoAcertosConsignacao === 'function') carregarHistoricoAcertosConsignacao();
        } else {
            alert('❌ Erro: ' + (data.error || 'Falha ao atualizar acerto'));
        }
    } catch (e) {
        alert('❌ Erro de conexão: ' + e.message);
    }
}

let stateEstoqueMinimo = { nCodCli: 0, itens: [] };

async function analisarPedidoEstoqueMinimo() {
    const num = (document.getElementById('em-num-pedido')?.value || '').trim();
    if (!num) return alert('Informe o número do pedido.');
    const infoEl = document.getElementById('em-cliente-info');
    if (infoEl) infoEl.textContent = 'Consultando pedido e estoque no Omie...';
    try {
        const r = await fetch(`/api/estoque_minimo/analisar_pedido?numero_pedido=${encodeURIComponent(num)}`);
        const d = await r.json();
        if (!r.ok || !d.success) {
            if (infoEl) infoEl.textContent = '❌ ' + (d.error || 'Erro ao consultar pedido.');
            return;
        }
        stateEstoqueMinimo.nCodCli = d.codigo_cliente || 0;
        stateEstoqueMinimo.itens = d.itens || [];
        if (infoEl) infoEl.innerHTML = `Cliente: <strong>${d.cliente_nome}</strong> (nCodCli: ${d.codigo_cliente}) — ${stateEstoqueMinimo.itens.length} item(ns)${d.observacao ? `<div style="margin-top:6px;padding:8px 10px;border-radius:6px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.3);color:#fbbf24;font-size:0.82rem;"><strong>📝 Observação do Pedido:</strong> ${d.observacao}</div>` : ''}`;
        const tbody = document.getElementById('em-tbody-itens');
        if (tbody) {
            const obsUpper = String(d.observacao || '').toUpperCase();
            tbody.innerHTML = stateEstoqueMinimo.itens.map((it, idx) => {
                const naObs = it.codigo && obsUpper.includes(String(it.codigo).toUpperCase());
                const marcar = it.falta > 0 || naObs;
                const remsHtml = (it.remessas || []).map(rm => {
                    const movTxt = rm.movimenta_estoque === false ? 'Não mov. estoque' : 'Mov. estoque';
                    const vTxt = rm.vUnit ? ` | R$ ${Number(rm.vUnit).toFixed(2)}` : '';
                    return `<button type="button" onclick="document.getElementById('em-ncodrem').value='${rm.nCodRem}'" style="margin:2px 4px 0 0;padding:1px 6px;border-radius:4px;border:1px solid #38bdf8;background:rgba(56,189,248,0.12);color:#38bdf8;font-size:0.68rem;cursor:pointer;" title="Clique para usar nCodRem ${rm.nCodRem} (${movTxt}, sem desconto)">Rem #${rm.numero} (${rm.qtd} un${vTxt} · ${movTxt})</button>`;
                }).join('');
                return `
                <tr>
                    <td><input type="checkbox" class="em-chk" data-idx="${idx}" ${marcar ? 'checked' : ''}></td>
                    <td><strong>${it.codigo}</strong>${naObs ? ' <span style="background:rgba(245,158,11,0.2);color:#fbbf24;padding:1px 5px;border-radius:3px;font-size:0.68rem;">📝 Obs</span>' : ''}<br><small style="color:#64748b;">${it.nIdProd || ''}</small></td>
                    <td>${it.descricao}${remsHtml ? `<div style="margin-top:3px;">${remsHtml}</div>` : ''}</td>
                    <td>${it.qtd_pedido}</td>
                    <td>${it.estoque_matriz}</td>
                    <td style="color:${it.falta > 0 ? '#f87171' : '#34d399'};font-weight:700;">${it.falta}</td>
                    <td><input type="number" id="em-qtd-${idx}" value="${it.falta > 0 ? it.falta : it.qtd_pedido}" min="1" style="width:70px;padding:4px;border-radius:4px;border:1px solid #334155;background:#0f172a;color:#f8fafc;"></td>
                </tr>
            `;}).join('');
        }
        const box = document.getElementById('em-resultado-box');
        if (box) box.style.display = 'block';
    } catch (e) {
        if (infoEl) infoEl.textContent = '❌ Erro: ' + e.message;
    }
}

async function dispararDevolucaoEstoqueMinimoBg() {
    const nCodRem = (document.getElementById('em-ncodrem')?.value || '').trim();
    const modo = document.getElementById('em-modo')?.value || 'total_e_limpar';
    const chks = Array.from(document.querySelectorAll('.em-chk:checked'));
    if (!nCodRem) return alert('Informe o nCodRem da remessa.');
    if (chks.length === 0) return alert('Selecione ao menos 1 item para devolver.');
    const itens = chks.map(chk => {
        const idx = parseInt(chk.dataset.idx, 10);
        const it = stateEstoqueMinimo.itens[idx];
        const q = parseInt(document.getElementById(`em-qtd-${idx}`)?.value || '0', 10);
        return { nIdProd: it.nIdProd, nQuant: q, codigo: it.codigo, descricao: it.descricao };
    }).filter(i => i.nIdProd && i.nQuant > 0);
    if (itens.length === 0) return alert('Nenhum item válido selecionado.');

    const resumoItens = itens.map(i => `• ${i.codigo} - ${i.descricao}: ${i.nQuant} un (sem desconto)`).join('\n');
    const okConfirm = confirm(
        `CONFIRMAÇÃO DE DEVOLUÇÃO PARCIAL (CFOP 1.917)\n\n` +
        `Remessa (nCodRem): ${nCodRem}\n` +
        `Modo: ${modo}\n\n` +
        `Itens a manter na nota de retorno:\n${resumoItens}\n\n` +
        `Regras aplicadas:\n` +
        `- Mesmo valor unitário da remessa (SEM desconto).\n` +
        `- A nota NÃO será concluída automaticamente (ficará pendente para sua conferência).\n` +
        `- Chamada única (não repetir em timeout).\n\n` +
        `Deseja gerar a devolução agora?`
    );
    if (!okConfirm) return;
    if (!confirm(`Confirmar devolução (${modo}) de ${itens.length} item(ns) da remessa ${nCodRem} em 2º plano?`)) return;
    const stEl = document.getElementById('em-job-status');
    if (stEl) stEl.textContent = '⏳ Iniciando processo em segundo plano...';
    const r = await fetch('/api/estoque_minimo/devolver_remessa_bg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nCodRem: parseInt(nCodRem, 10), nCodCli: stateEstoqueMinimo.nCodCli, itens, modo })
    });
    const d = await r.json();
    if (!d.success) {
        if (stEl) stEl.textContent = '❌ ' + (d.error || 'Erro ao iniciar.');
        return;
    }
    const timer = setInterval(async () => {
        const rs = await fetch(`/api/estoque_minimo/job_status?job_id=${encodeURIComponent(d.job_id)}`);
        const ds = await rs.json();
        const job = ds.job || {};
        if (stEl) stEl.textContent = (job.status === 'CONCLUIDO' ? '✅ ' : job.status === 'ERRO' ? '❌ ' : '⏳ ') + (job.mensagem || '');
        if (job.status === 'CONCLUIDO' || job.status === 'ERRO') clearInterval(timer);
    }, 3000);
}

// ============================================================
// ASSINATURAS: PASSO 2 (PEDIDOS DE VENDA NOVOS - PRÓXIMO ENVIO)
// ============================================================

window.pedidosProximoEnvioCache = [];

function renderLinhasPedidosProximoEnvio(pedidos) {
    if (!pedidos || pedidos.length === 0) {
        return `<tr><td colspan="11" style="text-align: center; color: var(--text-muted); padding: 35px; font-size: 0.95rem;">Nenhum pedido de venda registrado para o próximo envio ainda.</td></tr>`;
    }
    return pedidos.map(p => {
        const endereco = `${p.rua || ''}, ${p.numero || ''} ${p.complemento || ''} - ${p.bairro || ''}`;
        const cidadeUf = `${p.cidade || ''} / ${p.uf || ''}`;
        const skuCombo = p.sku_produto || '000223';
        const numPed = p.numero_pedido || p.codigo_pedido_omie || '--';
        const pedId = p.id || 0;
        const qtdAss = parseInt(p.quantidade_assinaturas || 1, 10);

        // Se o objeto já possui exemplares_entregues gravado no banco de dados, utiliza ele diretamente
        const entregues = p.exemplares_entregues != null 
            ? parseInt(p.exemplares_entregues, 10) 
            : (p.ciclos_info?.ja_recebidos ?? (skuCombo === 'PRD00379' ? 3 * qtdAss : 1 * qtdAss));
        const totalContratado = parseInt(p.total_exemplares_contratados || (12 * qtdAss), 10);
        const restantes = Math.max(0, totalContratado - entregues);
        const statusStr = p.status_assinatura || (entregues >= totalContratado ? 'CONCLUIDO' : 'ATIVO');

        const badgeStatus = statusStr === 'CONCLUIDO'
            ? `<span class="badge" style="background: rgba(239, 68, 68, 0.2); color: #f87171; border: 1px solid rgba(239,68,68,0.3); font-size: 0.72rem; white-space: nowrap;"><i class="fa-solid fa-flag-checkered"></i> Vencido</span>`
            : `<span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16,185,129,0.3); font-size: 0.72rem; white-space: nowrap;"><i class="fa-solid fa-circle-check"></i> Ativo</span>`;

        return `
            <tr style="border-bottom: 1px solid rgba(255,255,255,0.06);">
                <td style="font-weight: 700; color: #c084fc; white-space: nowrap; padding: 10px 12px;">#${numPed}</td>
                <td style="padding: 10px 12px; max-width: 260px;">
                    <div style="font-weight: 600; color: #f8fafc; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${p.cliente_nome || '--'}</div>
                    <small style="color: #64748b; font-size: 0.75rem;">${p.observacao || ''}</small>
                </td>
                <td style="color: #cbd5e1; font-size: 0.82rem; white-space: nowrap; padding: 10px 12px;">${p.cpf_cnpj || '--'}</td>
                <td style="padding: 10px 12px; max-width: 280px;">
                    <div style="font-size: 0.82rem; color: #cbd5e1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${endereco}</div>
                    <small style="color: #94a3b8; font-size: 0.75rem;">${cidadeUf}</small>
                </td>
                <td style="font-weight: 600; color: #fbbf24; white-space: nowrap; padding: 10px 12px; font-size: 0.85rem;">${p.cep || '--'}</td>
                <td style="white-space: nowrap; padding: 10px 12px;"><span class="badge" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; font-size: 0.75rem;">${skuCombo}</span></td>
                <td style="text-align: center; font-weight: 700; color: #34d399; white-space: nowrap; padding: 10px 12px;">${qtdAss} un</td>
                <td style="text-align: center; font-size: 0.82rem; white-space: nowrap; padding: 10px 12px;">
                    <span style="color: #34d399; font-weight: 600;">${entregues} entr.</span>
                    <span style="color: #64748b;"> / </span>
                    <span style="color: #fbbf24; font-weight: 600;">${restantes} rest.</span>
                </td>
                <td style="text-align: center; white-space: nowrap; padding: 10px 12px;"><span class="badge" style="background: rgba(168, 85, 247, 0.2); color: #c084fc; font-size: 0.72rem;">${p.periodo_envio || 'Próximo Lote'}</span></td>
                <td style="text-align: center; white-space: nowrap; padding: 10px 12px;">${badgeStatus}</td>
                <td style="text-align: center; white-space: nowrap; padding: 10px 12px;">
                    <button class="btn btn-xs" data-cli="${encodeURIComponent(JSON.stringify(p))}" onclick="abrirCaixinhaCiclosElemento(this)" style="background: rgba(168, 85, 247, 0.15); border: 1px solid #a855f7; color: #d8b4fe; border-radius: 4px; padding: 4px 8px; font-size: 0.72rem; font-weight: 600; cursor: pointer; margin-right: 4px;" title="Ver controle de ciclos e exemplares restantes">
                        <i class="fa-solid fa-box-archive"></i> Ciclos
                    </button>
                    <button class="btn btn-sm btn-secondary" onclick="excluirPedidoProximoEnvio(${pedId})" style="color: #f87171; border: 1px solid rgba(239,68,68,0.3); padding: 4px 8px;" title="Remover pedido deste ciclo">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

async function concluirLoteAssinaturas() {
    const confirmMsg = 'Deseja realmente Finalizar o Lote 1 (Jan, Fev e Mar/2027)?\n\n' +
        '• Cada assinante terá contabilizado estritamente os exemplares devidos até o limite de sua assinatura (assinantes que iniciaram em fev/26 encerram em jan/27, mar/26 encerram em fev/27, etc.).\n' +
        '• Assinantes que atingirem 12/12 exemplares serão marcados como Vencidos/Concluídos.\n' +
        '• Os assinantes com ciclos futuros avançarão para os próximos lotes.\n\n' +
        'Confirma a finalização deste lote?';

    if (!confirm(confirmMsg)) {
        return;
    }

    try {
        const resp = await fetch('/api/assinaturas/concluir_lote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nome_lote: 'Lote 1 (Jan, Fev e Mar/2027)' })
        });
        const data = await resp.json();
        if (resp.ok && data.success) {
            alert(`✅ ${data.message}`);
            // Redireciona imediatamente para a Aba 2 (Gestão de Assinantes e Próximos Ciclos) e ativa a Sub-aba 1
            if (typeof window.navegarParaAba === 'function') {
                window.navegarParaAba('tab-assinaturas-pedidos');
            }
            if (typeof window.trocarSubAbaPasso2 === 'function') {
                window.trocarSubAbaPasso2('assinantes');
            }
            // Recarrega Próximos Envios, Rastreios e Vencimentos da Aba 2
            if (typeof carregarPedidosProximoEnvio === 'function') {
                await carregarPedidosProximoEnvio();
            }
            if (typeof carregarRastreiosAssinaturas === 'function') {
                await carregarRastreiosAssinaturas();
            }
            if (typeof carregarVencimentosAssinaturas === 'function') {
                await carregarVencimentosAssinaturas('todos');
            }
            // Recarrega assinaturas do PDV em background
            if (typeof carregarAssinaturasPDV === 'function') {
                carregarAssinaturasPDV(false);
            }
        } else {
            alert(`❌ Erro ao concluir lote: ${data.message || 'Falha desconhecida'}`);
        }
    } catch (e) {
        alert(`❌ Erro de comunicação com o servidor: ${e.message}`);
    }
}
window.concluirLoteAssinaturas = concluirLoteAssinaturas;

let _ultimoSyncOmieTime = 0;
let _isSyncingOmieAuto = false;
async function checarSyncOmieAutomaticoSilencioso() {
    const agora = Date.now();
    if (_isSyncingOmieAuto || (agora - _ultimoSyncOmieTime < 300000)) return;
    _ultimoSyncOmieTime = agora;
    _isSyncingOmieAuto = true;

    try {
        const resp = await fetch('/api/assinaturas/sincronizar_pedidos_omie', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dias_atras: 0 })
        });
        const data = await resp.json();
        if (resp.ok && data.success && data.importados_count > 0) {
            console.log(`[SYNC AUTO OMIE] ${data.importados_count} novo(s) pedido(s) de assinatura importado(s)!`);
            const r2 = await fetch('/api/assinaturas/pedidos_proximo_envio');
            const d2 = await r2.json();
            if (r2.ok && d2.success) {
                const pedidos = d2.pedidos || [];
                window.pedidosProximoEnvioCache = pedidos;
                let totExemplares = 0;
                let totValor = 0;
                pedidos.forEach(p => {
                    totExemplares += parseInt(p.quantidade_assinaturas || 1, 10);
                    totValor += parseFloat(p.valor_total || 0);
                });
                const elTotCount = document.getElementById('metric-ped-tot-count');
                const elTotExemp = document.getElementById('metric-ped-tot-exemplares');
                const elTotVal = document.getElementById('metric-ped-tot-valor');
                if (elTotCount) elTotCount.innerText = pedidos.length;
                if (elTotExemp) elTotExemp.innerText = totExemplares.toLocaleString('pt-BR') + ' un';
                if (elTotVal) elTotVal.innerText = 'R$ ' + totValor.toLocaleString('pt-BR', { minimumFractionDigits: 2 });
                const html = renderLinhasPedidosProximoEnvio(pedidos);
                const tbody1 = document.getElementById('tbody-pedidos-proximo-envio');
                const tbody2 = document.getElementById('tbody-pedidos-proximo-envio-aba2');
                if (tbody1) tbody1.innerHTML = html;
                if (tbody2) tbody2.innerHTML = html;
            }
        }
    } catch (e) {
        console.warn('[SYNC AUTO OMIE] Checagem automática ignorada:', e);
    } finally {
        _isSyncingOmieAuto = false;
    }
}

async function carregarPedidosProximoEnvio() {
    const tbody1 = document.getElementById('tbody-pedidos-proximo-envio');
    const tbody2 = document.getElementById('tbody-pedidos-proximo-envio-aba2');

    try {
        const resp = await fetch('/api/assinaturas/pedidos_proximo_envio');
        const data = await resp.json();

        if (!resp.ok || !data.success) {
            const errHtml = `<tr><td colspan="10" style="text-align: center; color: #f87171; padding: 15px;">⚠️ Falha: ${data.message || 'Erro ao carregar'}</td></tr>`;
            if (tbody1) tbody1.innerHTML = errHtml;
            if (tbody2) tbody2.innerHTML = errHtml;
            return;
        }

        const pedidos = data.pedidos || [];
        window.pedidosProximoEnvioCache = pedidos;

        // Atualizar métricas da Aba 2
        let totExemplares = 0;
        let totValor = 0;
        pedidos.forEach(p => {
            totExemplares += parseInt(p.quantidade_assinaturas || 1, 10);
            totValor += parseFloat(p.valor_total || 0);
        });

        const elTotCount = document.getElementById('metric-ped-tot-count');
        const elTotExemp = document.getElementById('metric-ped-tot-exemplares');
        const elTotVal = document.getElementById('metric-ped-tot-valor');
        if (elTotCount) elTotCount.innerText = pedidos.length;
        if (elTotExemp) elTotExemp.innerText = totExemplares.toLocaleString('pt-BR') + ' un';
        if (elTotVal) elTotVal.innerText = 'R$ ' + totValor.toLocaleString('pt-BR', { minimumFractionDigits: 2 });

        const html = renderLinhasPedidosProximoEnvio(pedidos);
        if (tbody1) tbody1.innerHTML = html;
        if (tbody2) tbody2.innerHTML = html;

        // Dispara verificação automática em segundo plano
        checarSyncOmieAutomaticoSilencioso();

    } catch (e) {
        console.error('Erro ao buscar pedidos do próximo envio:', e);
        const errHtml = `<tr><td colspan="10" style="text-align: center; color: #f87171; padding: 15px;">⚠️ Erro de conexão com o servidor.</td></tr>`;
        if (tbody1) tbody1.innerHTML = errHtml;
        if (tbody2) tbody2.innerHTML = errHtml;
    }
}

function filtrarTabelaPedidosProximoEnvio() {
    const query = (document.getElementById('filtro-pedidos-proximo-envio')?.value || '').toLowerCase().trim();
    const labelCount = document.getElementById('label-contagem-pedidos-filtrados');
    const todos = window.pedidosProximoEnvioCache || [];

    if (!query) {
        if (labelCount) labelCount.innerText = `Exibindo todos os ${todos.length} pedidos`;
        const html = renderLinhasPedidosProximoEnvio(todos);
        const tb2 = document.getElementById('tbody-pedidos-proximo-envio-aba2');
        if (tb2) tb2.innerHTML = html;
        return;
    }

    const filtrados = todos.filter(p => {
        const nome = String(p.cliente_nome || '').toLowerCase();
        const num = String(p.numero_pedido || p.codigo_pedido_omie || '').toLowerCase();
        const doc = String(p.cpf_cnpj || '').toLowerCase();
        const sku = String(p.sku_produto || '').toLowerCase();
        const cid = String(p.cidade || '').toLowerCase();
        return nome.includes(query) || num.includes(query) || doc.includes(query) || sku.includes(query) || cid.includes(query);
    });

    if (labelCount) labelCount.innerText = `${filtrados.length} pedido(s) encontrado(s)`;
    const html = renderLinhasPedidosProximoEnvio(filtrados);
    const tb2 = document.getElementById('tbody-pedidos-proximo-envio-aba2');
    if (tb2) tb2.innerHTML = html;
}

async function sincronizarPedidosFaturadosOmie(numeroPedidoInformado = null) {
    const btns = [document.getElementById('btn-sincronizar-pedidos-omie'), document.getElementById('btn-sincronizar-pedidos-omie-aba2')].filter(Boolean);
    btns.forEach(b => {
        b.disabled = true;
        b._orig = b.innerHTML;
        b.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sincronizando Omie...';
    });

    try {
        const payload = { dias_atras: 0 };
        if (numeroPedidoInformado) {
            payload.numero_pedido = String(numeroPedidoInformado).trim();
        }
        const resp = await fetch('/api/assinaturas/sincronizar_pedidos_omie', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await resp.json();
        if (resp.ok && data.success) {
            alert(`✅ Sincronização Concluída!\n\n${data.message || ''}`);
            await carregarPedidosProximoEnvio();
        } else {
            alert(`⚠️ Atenção: ${data.message || 'Nenhum pedido novo identificado.'}`);
        }
    } catch (e) {
        console.error('Erro ao sincronizar pedidos Omie:', e);
        alert('❌ Erro ao conectar com o servidor para sincronização: ' + e.message);
    } finally {
        btns.forEach(b => {
            b.disabled = false;
            if (b._orig) b.innerHTML = b._orig;
        });
    }
}

async function excluirPedidoProximoEnvio(id) {
    if (!id) return;
    if (!confirm('Deseja realmente remover este registro do próximo envio?')) return;

    try {
        const resp = await fetch('/api/assinaturas/excluir_pedido_proximo_envio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id })
        });
        const data = await resp.json();
        if (resp.ok && data.success) {
            await carregarPedidosProximoEnvio();
        } else {
            alert('Erro ao excluir: ' + (data.message || 'Falha ao processar'));
        }
    } catch (e) {
        alert('Erro ao conectar com servidor: ' + e.message);
    }
}

// =========================================================================
// LEITOR DE CÓDIGO DE BARRAS VIA CÂMERA (MOBILE STAND & EVENTOS)
// =========================================================================

let streamCameraEvento = null;
let animFrameCameraEvento = null;
let detectorCodigoBarras = null;

function tocarBeepLeitura() {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.15);
    } catch (e) {}
}

async function abrirLeitorCameraEvento() {
    const modal = document.getElementById('modal-leitor-camera-evento');
    const video = document.getElementById('video-camera-scanner');
    const statusEl = document.getElementById('camera-scan-status');

    if (modal) modal.classList.add('active');
    if (statusEl) statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Solicitando acesso à câmera traseira...';

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (statusEl) statusEl.innerHTML = '❌ Câmera não suportada neste navegador. Utilize o leitor físico ou digite o código.';
        return;
    }

    try {
        const constraints = {
            video: {
                facingMode: { ideal: 'environment' },
                width: { ideal: 1280 },
                height: { ideal: 720 }
            }
        };
        streamCameraEvento = await navigator.mediaDevices.getUserMedia(constraints);
        if (video) {
            video.srcObject = streamCameraEvento;
            await video.play();
        }

        if (statusEl) statusEl.innerHTML = '🟢 Câmera ativa. Aponte para o código de barras...';

        if ('BarcodeDetector' in window) {
            try {
                detectorCodigoBarras = new BarcodeDetector({
                    formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a', 'upc_e']
                });
            } catch (e) {
                detectorCodigoBarras = new BarcodeDetector();
            }
        }

        iniciarLoopVarreduraCamera();

    } catch (err) {
        console.error('Erro ao acessar câmera:', err);
        if (statusEl) {
            statusEl.innerHTML = `❌ Acesso à câmera negado ou indisponível: ${err.message}`;
        }
    }
}

function iniciarLoopVarreduraCamera() {
    const video = document.getElementById('video-camera-scanner');
    const statusEl = document.getElementById('camera-scan-status');
    let lendo = false;

    const varrer = async () => {
        if (!streamCameraEvento || !video || video.paused || video.ended) return;

        if (detectorCodigoBarras && !lendo && video.readyState >= 2) {
            lendo = true;
            try {
                const barcodes = await detectorCodigoBarras.detect(video);
                if (barcodes && barcodes.length > 0) {
                    const primeiro = barcodes[0];
                    const valorCodigo = (primeiro.rawValue || '').trim();

                    if (valorCodigo) {
                        tocarBeepLeitura();
                        if (statusEl) {
                            statusEl.innerHTML = `✅ Lido com sucesso: <strong>${valorCodigo}</strong>`;
                        }

                        const inp = document.getElementById('input-evento-bip');
                        if (inp) inp.value = valorCodigo;
                        if (typeof processarEntradaEvento === 'function') {
                            processarEntradaEvento(valorCodigo);
                        }

                        setTimeout(() => {
                            if (statusEl) statusEl.innerHTML = '🟢 Pronto para a próxima leitura...';
                            lendo = false;
                        }, 1400);
                        return;
                    }
                }
            } catch (e) {}
            lendo = false;
        }

        animFrameCameraEvento = requestAnimationFrame(varrer);
    };

    animFrameCameraEvento = requestAnimationFrame(varrer);
}

function fecharLeitorCameraEvento() {
    const modal = document.getElementById('modal-leitor-camera-evento');
    if (modal) modal.classList.remove('active');

    if (animFrameCameraEvento) {
        cancelAnimationFrame(animFrameCameraEvento);
        animFrameCameraEvento = null;
    }

    if (streamCameraEvento) {
        streamCameraEvento.getTracks().forEach(t => t.stop());
        streamCameraEvento = null;
    }
}

async function toggleLanternaCamera() {
    if (!streamCameraEvento) return;
    const track = streamCameraEvento.getVideoTracks()[0];
    if (!track) return;
    try {
        const caps = track.getCapabilities();
        if (caps.torch) {
            const torchAtual = track.getSettings().torch || false;
            await track.applyConstraints({ advanced: [{ torch: !torchAtual }] });
        }
    } catch (e) {}
}

window.abrirLeitorCameraEvento = abrirLeitorCameraEvento;
window.fecharLeitorCameraEvento = fecharLeitorCameraEvento;
window.toggleLanternaCamera = toggleLanternaCamera;
window.sincronizarPedidosFaturadosOmie = sincronizarPedidosFaturadosOmie;
window.excluirPedidoProximoEnvio = excluirPedidoProximoEnvio;
window.filtrarTabelaPedidosProximoEnvio = filtrarTabelaPedidosProximoEnvio;

function abrirModalCadastrarPedidoAssinatura() {
    const m = document.getElementById('modal-cadastrar-pedido-assinatura');
    const statusEl = document.getElementById('ass-novo-status');
    if (statusEl) statusEl.style.display = 'none';
    if (m) m.classList.add('active');
}

function fecharModalCadastrarPedidoAssinatura() {
    const m = document.getElementById('modal-cadastrar-pedido-assinatura');
    if (m) m.classList.remove('active');
}

async function buscarDadosPedidoOmieNovo() {
    const numPedido = (document.getElementById('ass-novo-num-pedido')?.value || '').trim();
    const statusEl = document.getElementById('ass-novo-status');

    if (!numPedido) {
        alert('Digite o número do Pedido de Venda no Omie (Ex: 28450).');
        return;
    }

    if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.style.background = 'rgba(168, 85, 247, 0.15)';
        statusEl.style.color = '#c084fc';
        statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Consultando pedido e dados cadastrais no Omie ERP...';
    }

    try {
        const resp = await fetch(`/api/pedidos_venda/consultar?numero=${encodeURIComponent(numPedido)}`);
        const data = await resp.json();

        if (resp.ok && data.success && data.pedido) {
            const p = data.pedido;
            if (p.cliente_nome) document.getElementById('ass-novo-nome').value = p.cliente_nome;
            if (p.cpf_cnpj) document.getElementById('ass-novo-doc').value = p.cpf_cnpj;
            if (p.rua) document.getElementById('ass-novo-rua').value = p.rua;
            if (p.numero) document.getElementById('ass-novo-numero').value = p.numero;
            if (p.bairro) document.getElementById('ass-novo-bairro').value = p.bairro;
            if (p.cidade) document.getElementById('ass-novo-cidade').value = p.cidade;
            if (p.uf) document.getElementById('ass-novo-uf').value = p.uf;
            if (p.cep) document.getElementById('ass-novo-cep').value = p.cep;
            if (p.quantidade_assinaturas) document.getElementById('ass-novo-qtd').value = p.quantidade_assinaturas;

            statusEl.style.background = 'rgba(52, 211, 153, 0.15)';
            statusEl.style.color = '#34d399';
            statusEl.innerHTML = `✅ Dados do assinante encontrados com sucesso! Confirme os dados abaixo.`;
        } else {
            statusEl.style.background = 'rgba(245, 158, 11, 0.15)';
            statusEl.style.color = '#fbbf24';
            statusEl.innerHTML = `ℹ️ Digite os dados abaixo e clique em Salvar para vincular.`;
        }
    } catch (e) {
        console.warn('Erro ao consultar pedido:', e);
        if (statusEl) {
            statusEl.style.background = 'rgba(245, 158, 11, 0.15)';
            statusEl.style.color = '#fbbf24';
            statusEl.innerHTML = `ℹ️ Digite os dados abaixo e clique em Salvar para vincular.`;
        }
    }
}

async function salvarPedidoNovoAssinatura() {
    const numPedido = (document.getElementById('ass-novo-num-pedido')?.value || '').trim();
    const nome = (document.getElementById('ass-novo-nome')?.value || '').trim();
    const doc = (document.getElementById('ass-novo-doc')?.value || '').trim();
    const rua = (document.getElementById('ass-novo-rua')?.value || '').trim();
    const numero = (document.getElementById('ass-novo-numero')?.value || '').trim();
    const bairro = (document.getElementById('ass-novo-bairro')?.value || '').trim();
    const cidade = (document.getElementById('ass-novo-cidade')?.value || '').trim();
    const uf = (document.getElementById('ass-novo-uf')?.value || '').trim();
    const cep = (document.getElementById('ass-novo-cep')?.value || '').trim();
    const qtd = parseInt(document.getElementById('ass-novo-qtd')?.value || '1', 10);
    const periodo = (document.getElementById('ass-novo-periodo')?.value || 'Próximo Lote').trim();
    const obs = (document.getElementById('ass-novo-obs')?.value || '').trim();
    const statusEl = document.getElementById('ass-novo-status');

    if (!numPedido && !nome) {
        alert('Por favor, informe ao menos o Número do Pedido Omie ou o Nome do Assinante.');
        return;
    }

    if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.style.background = 'rgba(168, 85, 247, 0.15)';
        statusEl.style.color = '#c084fc';
        statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Cadastrando pedido para o próximo ciclo...';
    }

    try {
        const resp = await fetch('/api/assinaturas/cadastrar_pedido_proximo_envio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                numero_pedido: numPedido,
                cliente_nome: nome,
                cpf_cnpj: doc,
                rua: rua,
                numero: numero,
                bairro: bairro,
                cidade: cidade,
                uf: uf,
                cep: cep,
                quantidade_assinaturas: qtd,
                periodo_envio: periodo,
                observacao: obs
            })
        });

        const data = await resp.json();

        if (resp.ok && data.success) {
            if (statusEl) {
                statusEl.style.background = 'rgba(52, 211, 153, 0.15)';
                statusEl.style.color = '#34d399';
                statusEl.innerHTML = `✅ ${data.message}`;
            }
            setTimeout(() => {
                fecharModalCadastrarPedidoAssinatura();
                carregarPedidosProximoEnvio();
            }, 800);
        } else {
            if (statusEl) {
                statusEl.style.background = 'rgba(239, 68, 68, 0.15)';
                statusEl.style.color = '#f87171';
                statusEl.innerHTML = `❌ Erro: ${data.message || 'Falha ao salvar'}`;
            }
        }
    } catch (e) {
        console.error('Erro ao salvar pedido de assinatura:', e);
        if (statusEl) {
            statusEl.style.background = 'rgba(239, 68, 68, 0.15)';
            statusEl.style.color = '#f87171';
            statusEl.innerHTML = '❌ Erro ao comunicar com o servidor.';
        }
    }
}

// =========================================================================
// MÓDULO ASSINATURAS: LANÇAMENTO DE PEDIDO DE VENDA OMIE ERP & FRENET
// =========================================================================

function trocarModoModalAssinatura(modo) {
    const painelLancar = document.getElementById('painel-modal-lancar-omie');
    const painelImportar = document.getElementById('painel-modal-importar-omie');
    const btnLancarTab = document.getElementById('btn-tab-modal-lancar-omie');
    const btnImportarTab = document.getElementById('btn-tab-modal-importar-omie');
    const btnSubmitLancar = document.getElementById('btn-submit-lancar-omie');
    const btnSubmitImportar = document.getElementById('btn-submit-importar-omie');

    if (modo === 'LANCAR') {
        if (painelLancar) painelLancar.style.display = 'block';
        if (painelImportar) painelImportar.style.display = 'none';
        if (btnSubmitLancar) btnSubmitLancar.style.display = 'inline-block';
        if (btnSubmitImportar) btnSubmitImportar.style.display = 'none';

        if (btnLancarTab) {
            btnLancarTab.style.background = '#a855f7';
            btnLancarTab.style.color = '#ffffff';
        }
        if (btnImportarTab) {
            btnImportarTab.style.background = 'transparent';
            btnImportarTab.style.color = '#94a3b8';
        }
    } else {
        if (painelLancar) painelLancar.style.display = 'none';
        if (painelImportar) painelImportar.style.display = 'block';
        if (btnSubmitLancar) btnSubmitLancar.style.display = 'none';
        if (btnSubmitImportar) btnSubmitImportar.style.display = 'inline-block';

        if (btnLancarTab) {
            btnLancarTab.style.background = 'transparent';
            btnLancarTab.style.color = '#94a3b8';
        }
        if (btnImportarTab) {
            btnImportarTab.style.background = '#a855f7';
            btnImportarTab.style.color = '#ffffff';
        }
    }
}

async function buscarClienteOmieParaLancamento() {
    const q = (document.getElementById('ass-lancar-busca-cliente')?.value || '').trim();
    const listaEl = document.getElementById('ass-lancar-lista-clientes');
    if (!listaEl) return;

    if (!q || q.length < 2) {
        alert('Digite ao menos 2 caracteres para buscar o cliente.');
        return;
    }

    listaEl.style.display = 'block';
    listaEl.innerHTML = '<div style="padding: 10px; color: #94a3b8; font-size: 0.85rem;"><i class="fa-solid fa-spinner fa-spin"></i> Buscando clientes no Omie...</div>';

    try {
        const resp = await fetch(`/api/assinaturas/buscar_clientes?q=${encodeURIComponent(q)}`);
        const data = await resp.json();

        if (resp.ok && data.clientes && data.clientes.length > 0) {
            window._clientesEncontradosLancamento = data.clientes;
            listaEl.innerHTML = data.clientes.map((c, i) => `
                <div onclick="selecionarClienteOmieLancamento(${i})" style="padding: 8px 12px; border-bottom: 1px solid #1e293b; cursor: pointer; display: flex; justify-content: space-between; align-items: center; font-size: 0.84rem;" onmouseover="this.style.background='#1e293b'" onmouseout="this.style.background='transparent'">
                    <div>
                        <strong style="color: #38bdf8;">${c.nome_fantasia || c.razao_social}</strong>
                        <div style="font-size: 0.75rem; color: #94a3b8;">${c.cnpj_cpf || ''} | ${c.cidade || ''}/${c.estado || ''}</div>
                    </div>
                    <span style="font-size: 0.72rem; color: #34d399; font-weight: 600;">Cód: ${c.codigo_cliente_omie}</span>
                </div>
            `).join('');
        } else {
            listaEl.innerHTML = '<div style="padding: 10px; color: #fbbf24; font-size: 0.85rem;">Nenhum cliente encontrado no Omie com esse termo.</div>';
        }
    } catch (e) {
        console.error('Erro ao buscar clientes:', e);
        listaEl.innerHTML = '<div style="padding: 10px; color: #f87171; font-size: 0.85rem;">Erro de conexão com o servidor.</div>';
    }
}

function selecionarClienteOmieLancamento(index) {
    const clientes = window._clientesEncontradosLancamento || [];
    const c = clientes[index];
    if (!c) return;

    if (document.getElementById('ass-lancar-cod-cliente-omie')) document.getElementById('ass-lancar-cod-cliente-omie').value = c.codigo_cliente_omie;
    if (document.getElementById('ass-lancar-cliente-nome')) document.getElementById('ass-lancar-cliente-nome').value = c.razao_social || c.nome_fantasia;
    if (document.getElementById('ass-lancar-cliente-doc')) document.getElementById('ass-lancar-cliente-doc').value = c.cnpj_cpf || '';
    if (document.getElementById('ass-lancar-rua')) document.getElementById('ass-lancar-rua').value = c.endereco || '';
    if (document.getElementById('ass-lancar-numero')) document.getElementById('ass-lancar-numero').value = c.endereco_numero || '';
    if (document.getElementById('ass-lancar-comp')) document.getElementById('ass-lancar-comp').value = c.complemento || '';
    if (document.getElementById('ass-lancar-bairro')) document.getElementById('ass-lancar-bairro').value = c.bairro || '';
    if (document.getElementById('ass-lancar-cidade')) document.getElementById('ass-lancar-cidade').value = c.cidade || '';
    if (document.getElementById('ass-lancar-uf')) document.getElementById('ass-lancar-uf').value = c.estado || '';
    if (document.getElementById('ass-lancar-cep')) document.getElementById('ass-lancar-cep').value = c.cep || '';

    const listaEl = document.getElementById('ass-lancar-lista-clientes');
    if (listaEl) listaEl.style.display = 'none';
}

function aoMudarFormaEnvio(envio) {
    const freteInput = document.getElementById('ass-lancar-val-frete');
    if (!freteInput) return;

    if (envio === 'ROBERTO_SOUZA') {
        freteInput.value = '4.50';
    } else if (envio === 'FRETE_GRATIS') {
        freteInput.value = '0.00';
    }
    atualizarTotalLancamento();
}

function atualizarTotalLancamento() {
    const comboSelect = document.getElementById('ass-lancar-combo');
    const qtdInput = document.getElementById('ass-lancar-qtd');
    const unitInput = document.getElementById('ass-lancar-val-unit');
    const freteInput = document.getElementById('ass-lancar-val-frete');
    const displayTotal = document.getElementById('ass-lancar-total-display');

    const qtd = parseInt(qtdInput?.value || '1', 10) || 1;
    const unit = parseFloat(unitInput?.value || '89.90') || 89.90;
    const frete = parseFloat(freteInput?.value || '0.00') || 0.00;

    const total = (qtd * unit) + frete;
    if (displayTotal) {
        displayTotal.textContent = `R$ ${total.toFixed(2).replace('.', ',')}`;
    }
}

async function cotarFreteFrenetLancamento() {
    const cep = (document.getElementById('ass-lancar-cep')?.value || '').trim();
    const resultEl = document.getElementById('ass-lancar-frenet-resultado');
    if (!resultEl) return;

    if (!cep || cep.replace(/\D/g, '').length !== 8) {
        alert('Por favor, informe um CEP válido com 8 dígitos no endereço do assinante.');
        return;
    }

    resultEl.style.display = 'block';
    resultEl.innerHTML = '<span style="color: #38bdf8;"><i class="fa-solid fa-spinner fa-spin"></i> Consultando cotação de frete na API Frenet...</span>';

    try {
        const valTotal = parseFloat(document.getElementById('ass-lancar-val-unit')?.value || '89.90');
        const resp = await fetch(`/api/frenet/cotar?cep=${encodeURIComponent(cep)}&valor=${valTotal}&peso=0.3`);
        const data = await resp.json();

        if (resp.ok && data.disponivel && data.cotacoes && data.cotacoes.length > 0) {
            resultEl.innerHTML = `
                <div style="font-weight: 700; color: #34d399; margin-bottom: 6px;">🚚 Opções de Frete Calculadas (Frenet):</div>
                <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                    ${data.cotacoes.map(c => `
                        <button type="button" onclick="aplicarFreteCotado(${c.valor}, '${c.servico}')" class="btn btn-sm" style="background: rgba(56, 189, 248, 0.15); border: 1px solid #38bdf8; color: #38bdf8; padding: 4px 10px; font-size: 0.78rem;">
                            <strong>${c.servico}</strong>: R$ ${c.valor.toFixed(2).replace('.', ',')} (${c.prazo_dias}d)
                        </button>
                    `).join('')}
                </div>
            `;
        } else {
            resultEl.innerHTML = `<span style="color: #fbbf24;">ℹ️ ${data.mensagem || 'Nenhuma cotação retornada. Usando valor manual ou taxa padrão.'}</span>`;
        }
    } catch (e) {
        console.error('Erro ao cotar frete Frenet:', e);
        resultEl.innerHTML = '<span style="color: #f87171;">❌ Falha de comunicação com a API Frenet.</span>';
    }
}

function aplicarFreteCotado(valor, servico) {
    const freteInput = document.getElementById('ass-lancar-val-frete');
    if (freteInput) {
        freteInput.value = valor.toFixed(2);
    }
    const envioSelect = document.getElementById('ass-lancar-envio');
    if (envioSelect) {
        if (servico.toUpperCase().includes('SEDEX')) envioSelect.value = 'SEDEX';
        else if (servico.toUpperCase().includes('PAC')) envioSelect.value = 'PAC';
    }
    atualizarTotalLancamento();
}

async function executarLancamentoPedidoVendaOmie() {
    const statusEl = document.getElementById('ass-lancar-status');
    const codCliente = (document.getElementById('ass-lancar-cod-cliente-omie')?.value || '').trim();
    const nome = (document.getElementById('ass-lancar-cliente-nome')?.value || '').trim();
    const doc = (document.getElementById('ass-lancar-cliente-doc')?.value || '').trim();
    const rua = (document.getElementById('ass-lancar-rua')?.value || '').trim();
    const numero = (document.getElementById('ass-lancar-numero')?.value || '').trim();
    const comp = (document.getElementById('ass-lancar-comp')?.value || '').trim();
    const bairro = (document.getElementById('ass-lancar-bairro')?.value || '').trim();
    const cidade = (document.getElementById('ass-lancar-cidade')?.value || '').trim();
    const uf = (document.getElementById('ass-lancar-uf')?.value || '').trim();
    const cep = (document.getElementById('ass-lancar-cep')?.value || '').trim();

    const depto = document.getElementById('ass-lancar-depto')?.value || '1807684664';
    const parcelas = document.getElementById('ass-lancar-parcelas')?.value || '000';
    const comboSku = document.getElementById('ass-lancar-combo')?.value || '000223';
    const qtd = parseInt(document.getElementById('ass-lancar-qtd')?.value || '1', 10) || 1;
    const valUnit = parseFloat(document.getElementById('ass-lancar-val-unit')?.value || '89.90') || 89.90;
    const envio = document.getElementById('ass-lancar-envio')?.value || 'PAC';
    const valFrete = parseFloat(document.getElementById('ass-lancar-val-frete')?.value || '0.00') || 0.00;

    if (!nome && !codCliente) {
        alert('Por favor, informe ao menos o cliente da assinatura (selecione na busca ou digite o nome).');
        return;
    }

    if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.style.background = 'rgba(168, 85, 247, 0.15)';
        statusEl.style.color = '#c084fc';
        statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Transmitindo Pedido de Venda para o Omie ERP...';
    }

    try {
        const payload = {
            codigo_cliente_omie: codCliente ? parseInt(codCliente, 10) : null,
            cliente_nome: nome,
            cpf_cnpj: doc,
            rua: rua,
            numero: numero,
            complemento: comp,
            bairro: bairro,
            cidade: cidade,
            uf: uf,
            cep: cep,
            departamento: depto,
            parcelamento: parcelas,
            combo_sku: comboSku,
            quantidade: qtd,
            valor_unitario: valUnit,
            forma_envio: envio,
            valor_frete: valFrete,
            cenario_fiscal: '1800980891',
            categoria: '1.01.01'
        };

        const resp = await fetch('/api/assinaturas/lancar_pedido_venda_omie', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await resp.json();

        if (resp.ok && data.success) {
            if (statusEl) {
                statusEl.style.background = 'rgba(52, 211, 153, 0.15)';
                statusEl.style.color = '#34d399';
                statusEl.innerHTML = `✅ <strong>Sucesso!</strong> Pedido de Venda <strong>#${data.numero_pedido || ''}</strong> gerado no Omie ERP e salvo no banco para o próximo envio!`;
            }
            setTimeout(() => {
                fecharModalCadastrarPedidoAssinatura();
                carregarPedidosProximoEnvio();
            }, 1800);
        } else {
            if (statusEl) {
                statusEl.style.background = 'rgba(239, 68, 68, 0.15)';
                statusEl.style.color = '#f87171';
                statusEl.innerHTML = `❌ Falha ao emitir pedido no Omie: ${data.message || 'Erro desconhecido'}`;
            }
        }
    } catch (e) {
        console.error('Erro ao emitir pedido Omie:', e);
        if (statusEl) {
            statusEl.style.background = 'rgba(239, 68, 68, 0.15)';
            statusEl.style.color = '#f87171';
            statusEl.innerHTML = '❌ Erro de conexão com o servidor.';
        }
    }
}

// Exportações Globais
window.carregarHistoricoAcertosConsignacao = carregarHistoricoAcertosConsignacao;
window.filtrarHistoricoConsignacao = filtrarHistoricoConsignacao;
window.abrirModalVincularRemessa = abrirModalVincularRemessa;
window.fecharModalVincularRemessa = fecharModalVincularRemessa;
window.executarVinculacaoRemessa = executarVinculacaoRemessa;
window.abrirModalAjustarPrazo = abrirModalAjustarPrazo;
window.fecharModalAjustarPrazo = fecharModalAjustarPrazo;
window.salvarAjustePrazo = salvarAjustePrazo;
window.adiantarContagemImediata = adiantarContagemImediata;
window.iniciarConferenciaAcertoExistente = iniciarConferenciaAcertoExistente;
window.dispararChecagemAlertasConsignacao = dispararChecagemAlertasConsignacao;
window.carregarPedidosProximoEnvio = carregarPedidosProximoEnvio;
window.abrirModalCadastrarPedidoAssinatura = abrirModalCadastrarPedidoAssinatura;
window.fecharModalCadastrarPedidoAssinatura = fecharModalCadastrarPedidoAssinatura;
window.buscarDadosPedidoOmieNovo = buscarDadosPedidoOmieNovo;
window.salvarPedidoNovoAssinatura = salvarPedidoNovoAssinatura;
window.trocarModoModalAssinatura = trocarModoModalAssinatura;
window.buscarClienteOmieParaLancamento = buscarClienteOmieParaLancamento;
window.selecionarClienteOmieLancamento = selecionarClienteOmieLancamento;
window.aoMudarFormaEnvio = aoMudarFormaEnvio;
window.atualizarTotalLancamento = atualizarTotalLancamento;
window.cotarFreteFrenetLancamento = cotarFreteFrenetLancamento;
window.aplicarFreteCotado = aplicarFreteCotado;
window.executarLancamentoPedidoVendaOmie = executarLancamentoPedidoVendaOmie;

// =========================================================================
// ASSINATURAS: SUB-ABAS, RASTREIOS CORREIOS & CONFIGURAÇÃO DE NOVOS LOTES
// =========================================================================

function trocarSubAbaPasso2(subaba) {
    const btnAssinantes = document.getElementById('btn-subaba-passo2-assinantes');
    const btnRastreio = document.getElementById('btn-subaba-passo2-rastreio');
    const btnVencimentos = document.getElementById('btn-subaba-passo2-vencimentos');
    const painelAssinantes = document.getElementById('painel-passo2-assinantes');
    const painelRastreio = document.getElementById('painel-passo2-rastreio');
    const painelVencimentos = document.getElementById('painel-passo2-vencimentos');

    // Reseta todos os botões e painéis
    [btnAssinantes, btnRastreio, btnVencimentos].forEach(b => {
        if (b) {
            b.style.background = 'transparent';
            b.style.color = '#94a3b8';
            b.classList.remove('active');
        }
    });
    [painelAssinantes, painelRastreio, painelVencimentos].forEach(p => {
        if (p) p.style.display = 'none';
    });

    if (subaba === 'rastreio') {
        if (painelRastreio) painelRastreio.style.display = 'block';
        if (btnRastreio) {
            btnRastreio.style.background = 'linear-gradient(135deg, #0284c7, #2563eb)';
            btnRastreio.style.color = '#fff';
            btnRastreio.classList.add('active');
        }
        carregarRastreiosAssinaturas();
    } else if (subaba === 'vencimentos') {
        if (painelVencimentos) painelVencimentos.style.display = 'block';
        if (btnVencimentos) {
            btnVencimentos.style.background = 'linear-gradient(135deg, #10b981, #059669)';
            btnVencimentos.style.color = '#fff';
            btnVencimentos.classList.add('active');
        }
        carregarVencimentosAssinaturas('conclui_lote');
    } else {
        if (painelAssinantes) painelAssinantes.style.display = 'block';
        if (btnAssinantes) {
            btnAssinantes.style.background = 'linear-gradient(135deg, #a855f7, #6366f1)';
            btnAssinantes.style.color = '#fff';
            btnAssinantes.classList.add('active');
        }
        carregarPedidosProximoEnvio();
    }
}

window.rastreiosAssinaturasCache = [];

async function carregarRastreiosAssinaturas() {
    const tbody = document.getElementById('tbody-assinaturas-rastreios');
    try {
        const resp = await fetch('/api/assinaturas/rastreios');
        const data = await resp.json();

        if (!resp.ok || !data.success) {
            if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: #f87171; padding: 25px;">⚠️ Falha ao carregar rastreios: ${data.message || ''}</td></tr>`;
            return;
        }

        const rastreios = data.rastreios || [];
        window.rastreiosAssinaturasCache = rastreios;

        // Atualizar métricas
        const elTot = document.getElementById('metric-rastreio-tot-count') || document.getElementById('metric-rastreios-tot');
        const elTrans = document.getElementById('metric-rastreio-transito-count') || document.getElementById('metric-rastreios-transito');
        const elEntreg = document.getElementById('metric-rastreio-entregue-count') || document.getElementById('metric-rastreios-entregues');

        let emTransito = 0;
        let entregues = 0;

        rastreios.forEach(r => {
            const st = (r.status_rastreio || '').toUpperCase();
            if (st.includes('ENTREG')) entregues++;
            else emTransito++;
        });

        if (elTot) elTot.innerText = rastreios.length;
        if (elTrans) elTrans.innerText = emTransito;
        if (elEntreg) elEntreg.innerText = entregues;

        renderizarTabelaRastreios(rastreios);
    } catch (e) {
        console.error('Erro ao buscar rastreios:', e);
        if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: #f87171; padding: 25px;">⚠️ Erro de conexão com o servidor.</td></tr>`;
    }
}

function renderizarTabelaRastreios(lista) {
    const tbody = document.getElementById('tbody-assinaturas-rastreios');
    if (!tbody) return;

    if (!lista || lista.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 40px; font-size: 0.95rem;">
            <div style="font-size: 2rem; margin-bottom: 8px;">📦</div>
            Nenhum código de rastreamento registrado ainda.<br>
            <span style="font-size: 0.8rem; color: #64748b;">Utilize o botão "Novo Código de Rastreio" acima para vincular os envios de Dezembro ou dos Lotes de Assinatura.</span>
        </td></tr>`;
        return;
    }

    tbody.innerHTML = lista.map(r => {
        const cod = (r.codigo_rastreio || '').trim().toUpperCase();
        const dtFmt = r.data_postagem ? r.data_postagem.split('-').reverse().join('/') : '--';
        const st = (r.status_rastreio || 'Postado').toUpperCase();
        const loteRef = r.tipo_envio || r.lote_referencia || 'Lote 1 (Jan-Mar/2027)';
        const cidUf = (r.cidade_uf || '').toUpperCase();

        const isJT = cod.startsWith('JT_') || 
                     loteRef.toLowerCase().includes('j&t') || 
                     loteRef.toLowerCase().includes('jt express');

        const isEntregaPropria = !isJT && (
            cod.startsWith('ENTREGA_PROPRIA_') || 
            cod.startsWith('ENTREGADOR_') || 
            loteRef.toLowerCase().includes('entrega própria')
        );

        let badgeStatus = `<span class="badge" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid rgba(56,189,248,0.3); font-size: 0.72rem; white-space: nowrap;"><i class="fa-solid fa-truck-fast"></i> Em Trânsito</span>`;
        if (st.includes('ENTREG') || st.includes('ASSINATURA') || st.includes('FINALIZADO')) {
            badgeStatus = `<span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16,185,129,0.3); font-size: 0.72rem; white-space: nowrap;"><i class="fa-solid fa-circle-check"></i> Entregue</span>`;
        } else if (isJT) {
            badgeStatus = `<span class="badge" style="background: rgba(249, 115, 22, 0.15); color: #fb923c; border: 1px solid rgba(249,115,22,0.3); font-size: 0.72rem; white-space: nowrap;"><i class="fa-solid fa-truck-ramp-box"></i> Enviado</span>`;
        } else if (isEntregaPropria) {
            badgeStatus = `<span class="badge" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid rgba(56,189,248,0.3); font-size: 0.72rem; white-space: nowrap;"><i class="fa-solid fa-truck-ramp-box"></i> Enviado</span>`;
        } else if (st.includes('AGUARDANDO')) {
            badgeStatus = `<span class="badge" style="background: rgba(148, 163, 184, 0.15); color: #94a3b8; border: 1px solid rgba(148,163,184,0.3); font-size: 0.72rem; white-space: nowrap;"><i class="fa-solid fa-hourglass-half"></i> Preparando</span>`;
        } else if (st.includes('POST') || st.includes('ETIQUETA')) {
            badgeStatus = `<span class="badge" style="background: rgba(251, 191, 36, 0.15); color: #fbbf24; border: 1px solid rgba(251,191,36,0.3); font-size: 0.72rem; white-space: nowrap;"><i class="fa-solid fa-box"></i> Postado</span>`;
        }

        // Cor temática do Lote
        let badgeLoteBg = 'rgba(168, 85, 247, 0.15)';
        let badgeLoteCol = '#c084fc';
        if (loteRef.includes('Dezembro') || loteRef.includes('1º Envio')) {
            badgeLoteBg = 'rgba(14, 165, 233, 0.15)';
            badgeLoteCol = '#38bdf8';
        } else if (loteRef.includes('Lote 2')) {
            badgeLoteBg = 'rgba(236, 72, 153, 0.15)';
            badgeLoteCol = '#f472b6';
        }

        const safeNome = (r.cliente_nome || '').replace(/'/g, "\\'");
        const safeLote = loteRef.replace(/'/g, "\\'");
        const safePed = (r.numero_pedido || '').replace(/'/g, "\\'");
        const safeCid = (r.cidade_uf || '').replace(/'/g, "\\'");
        const safeCpf = (r.cpf_cnpj || '').replace(/'/g, "\\'");

        let codDisplay = `
            <a href="javascript:void(0)" onclick="abrirSubpastaRastreio('${cod}', '${safeNome}', '${safeLote}', '${safePed}', '${safeCid}', '${safeCpf}')" style="color: #38bdf8; text-decoration: underline; display: inline-flex; align-items: center; gap: 5px;" title="Clique para abrir a subpasta oficial com a linha do tempo">
                <i class="fa-solid fa-box-archive" style="font-size: 0.8rem;"></i> ${cod}
            </a>
        `;
        if (isJT) {
            if (cod.startsWith('JT_MANUAL_')) {
                codDisplay = `
                    <div style="display: flex; flex-direction: column; gap: 4px; align-items: flex-start;">
                        <span class="badge" style="background: rgba(249, 115, 22, 0.15); color: #fb923c; border: 1px solid rgba(249,115,22,0.3); font-size: 0.75rem; padding: 4px 8px; border-radius: 4px;" title="Envio via transportadora J&T Express">
                            <i class="fa-solid fa-truck"></i> J&T Express
                        </span>
                        <button class="btn btn-xs" onclick="editarCodigoRastreioJT(${r.id}, '${safePed}', '')" style="background: rgba(249,115,22,0.1); border: 1px dashed rgba(249,115,22,0.4); color: #fdba74; font-size: 0.7rem; padding: 2px 6px; border-radius: 4px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;" title="Clique para informar o código de rastreio J&T Express">
                            <i class="fa-solid fa-pen-to-square"></i> Inserir Rastreio
                        </button>
                    </div>
                `;
            } else {
                codDisplay = `
                    <div style="display: flex; flex-direction: column; gap: 4px; align-items: flex-start;">
                        <a href="javascript:void(0)" onclick="abrirSubpastaRastreio('${cod}', '${safeNome}', '${safeLote}', '${safePed}', '${safeCid}', '${safeCpf}')" style="color: #fb923c; font-weight: 700; text-decoration: underline; display: inline-flex; align-items: center; gap: 5px; font-size: 0.85rem;" title="Clique para ver o rastreamento completo aqui">
                            <i class="fa-solid fa-truck"></i> ${cod}
                        </a>
                        <div style="display: inline-flex; align-items: center; gap: 6px;">
                            <span class="badge" style="background: rgba(249, 115, 22, 0.12); color: #fb923c; font-size: 0.68rem; padding: 1px 5px; border-radius: 3px;">J&T Express</span>
                            <a href="javascript:void(0)" onclick="editarCodigoRastreioJT(${r.id}, '${safePed}', '${cod}')" style="color: #94a3b8; font-size: 0.7rem; text-decoration: underline;" title="Alterar código J&T"><i class="fa-solid fa-pen"></i> Alterar</a>
                        </div>
                    </div>
                `;
            }
        } else if (isEntregaPropria) {
            codDisplay = `
                <span class="badge" style="background: rgba(14, 165, 233, 0.15); color: #38bdf8; border: 1px solid rgba(14,165,233,0.3); font-size: 0.75rem; padding: 4px 8px; border-radius: 4px;" title="Envio direto em Fortaleza por entregador próprio">
                    <i class="fa-solid fa-motorcycle"></i> Entregador Próprio
                </span>
            `;
        } else if (cod.startsWith('AGUARDANDO_')) {
            codDisplay = `
                <a href="javascript:void(0)" onclick="abrirSubpastaRastreio('${cod}', '${safeNome}', '${safeLote}', '${safePed}', '${safeCid}', '${safeCpf}')" style="text-decoration: none;">
                    <span class="badge" style="background: rgba(251, 191, 36, 0.15); color: #fbbf24; border: 1px solid rgba(251,191,36,0.3); font-size: 0.75rem; padding: 4px 8px; border-radius: 4px; cursor: pointer;" title="Pedido faturado aguardando emissão da etiqueta">
                        <i class="fa-solid fa-clock"></i> Aguardando Envio
                    </span>
                </a>
            `;
        }

        let acaoBtn = `
            <button class="btn btn-xs" onclick="abrirSubpastaRastreio('${cod}', '${safeNome}', '${safeLote}', '${safePed}', '${safeCid}', '${safeCpf}')" style="background: rgba(56, 189, 248, 0.15); border: 1px solid #38bdf8; color: #38bdf8; border-radius: 4px; padding: 4px 9px; font-size: 0.72rem; display: inline-flex; align-items: center; gap: 5px; font-weight: 600; cursor: pointer;" title="Abrir subpasta de rastro detalhado">
                <i class="fa-solid fa-folder-open"></i> Rastro
            </button>
        `;

        if (isEntregaPropria || isJT) {
            if (st.includes('ENTREG') || st.includes('ASSINATURA') || st.includes('FINALIZADO')) {
                acaoBtn = `
                    <button class="btn btn-xs" onclick="alternarStatusEntregaPropria(${r.id}, 'Enviado')" style="background: rgba(148, 163, 184, 0.15); border: 1px solid rgba(148,163,184,0.3); color: #94a3b8; border-radius: 4px; padding: 4px 8px; font-size: 0.72rem; margin-right: 4px; cursor: pointer;" title="Voltar para status Enviado">
                        <i class="fa-solid fa-rotate-left"></i> Desmarcar
                    </button>
                `;
            } else {
                acaoBtn = `
                    <button class="btn btn-xs" onclick="alternarStatusEntregaPropria(${r.id}, 'Entregue')" style="background: rgba(16, 185, 129, 0.2); border: 1px solid #10b981; color: #34d399; border-radius: 4px; padding: 4px 8px; font-size: 0.72rem; margin-right: 4px; font-weight: 600; cursor: pointer;" title="Marcar como entregue">
                        <i class="fa-solid fa-check"></i> Marcar Entregue
                    </button>
                `;
            }
        }

        return `
            <tr style="border-bottom: 1px solid rgba(255,255,255,0.06);">
                <td style="font-weight: 700; font-family: monospace; font-size: 0.9rem; white-space: nowrap; padding: 10px 12px;">
                    ${codDisplay}
                </td>
                <td style="font-weight: 600; color: #f8fafc; padding: 10px 12px;">
                    ${r.cliente_nome || '--'}
                </td>
                <td style="color: #c084fc; font-weight: 600; white-space: nowrap; padding: 10px 12px;">
                    ${r.numero_pedido ? '#' + r.numero_pedido : '--'}
                </td>
                <td style="color: #cbd5e1; font-size: 0.85rem; padding: 10px 12px;">
                    ${r.cidade_uf || '--'}
                </td>
                <td style="white-space: nowrap; padding: 10px 12px;">
                    <span class="badge" style="background: ${badgeLoteBg}; color: ${badgeLoteCol}; font-size: 0.72rem; border-radius: 4px;">
                        ${loteRef}
                    </span>
                </td>
                <td style="white-space: nowrap; font-weight: 700; color: #34d399; font-size: 0.85rem; padding: 10px 12px; text-align: right;">
                    ${(r.valor_frete !== undefined && r.valor_frete !== null && Number(r.valor_frete) > 0) ? 'R$ ' + Number(r.valor_frete).toFixed(2).replace('.', ',') : '<span style="color: #64748b; font-weight: 400;">--</span>'}
                </td>
                <td style="white-space: nowrap; color: #94a3b8; font-size: 0.82rem; padding: 10px 12px; text-align: center;">
                    ${dtFmt}
                </td>
                <td style="text-align: center; white-space: nowrap; padding: 10px 12px;">
                    ${badgeStatus}
                </td>
                <td style="text-align: center; white-space: nowrap; padding: 10px 12px;">
                    ${acaoBtn}
                    <button class="btn btn-xs" onclick="excluirRastreioAssinatura(${r.id})" style="background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239,68,68,0.3); color: #f87171; border-radius: 4px; padding: 4px 8px; font-size: 0.72rem; margin-left: 4px; cursor: pointer;" title="Remover rastreio">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

async function alternarStatusEntregaPropria(id, novoStatus) {
    try {
        const resp = await fetch('/api/assinaturas/atualizar_status_rastreio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: id, status_rastreio: novoStatus })
        });
        const data = await resp.json();
        if (resp.ok && data.success) {
            await carregarRastreiosAssinaturas();
        } else {
            alert('Erro ao atualizar status: ' + (data.message || 'Falha'));
        }
    } catch (e) {
        alert('Erro ao conectar com o servidor: ' + e.message);
    }
}
window.alternarStatusEntregaPropria = alternarStatusEntregaPropria;

async function editarCodigoRastreioJT(id, numeroPedido, codigoAtual) {
    const promptMsg = codigoAtual 
        ? `Alterar código de rastreio J&T Express (Pedido #${numeroPedido}):` 
        : `Informe o código de rastreamento da transportadora J&T Express para o Pedido #${numeroPedido} (ex: 888...):`;
    const novo = prompt(promptMsg, codigoAtual || '');
    if (novo === null) return;
    const codigoLimpo = (novo || '').trim().toUpperCase();
    if (!codigoLimpo) {
        alert('Por favor, digite um código de rastreio válido.');
        return;
    }
    try {
        const resp = await fetch('/api/assinaturas/atualizar_codigo_rastreio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: id, codigo_rastreio: codigoLimpo })
        });
        const data = await resp.json();
        if (resp.ok && data.success) {
            mostrarToast('Código J&T Express salvo com sucesso!', 'sucesso');
            await carregarRastreiosAssinaturas();
        } else {
            alert('Erro ao salvar código: ' + (data.message || 'Falha'));
        }
    } catch (e) {
        alert('Erro ao conectar com o servidor: ' + e.message);
    }
}
window.editarCodigoRastreioJT = editarCodigoRastreioJT;
async function abrirSubpastaRastreio(codigo, clienteNome, loteReferencia, numeroPedido, cidadeUf, cpfCnpj) {
    subpastaEstadoAtivo = {
        codigoAtual: codigo,
        codigoAtual: codigo,
        clienteNome: clienteNome || '',
        loteReferencia: loteReferencia || '',
        numeroPedido: numeroPedido || '',
        cidadeUf: cidadeUf || '',
        cpfCnpj: cpfCnpj || ''
    };

    const modal = document.getElementById('modal-subpasta-rastreio');
    if (modal) modal.style.display = 'flex';

    // Preencher dados do cabeçalho
    const elNome = document.getElementById('subpasta-cliente-nome');
    const elDet = document.getElementById('subpasta-cliente-detalhes');
    if (elNome) elNome.innerText = clienteNome || 'Assinante';
    if (elDet) elDet.innerText = `Pedido: ${numeroPedido ? '#' + numeroPedido : '--'} | CPF: ${cpfCnpj || '--'} | Cidade: ${cidadeUf || '--'}`;

    // Montar abas de envios do cliente se houver mais de um registro
    montarAbasEnviosCliente(clienteNome, codigo);

    // Consultar o SRO Rastro oficial
    await carregarSroRastroSubpasta(codigo);
}

function montarAbasEnviosCliente(clienteNome, codigoAtivo) {
    const abasContainer = document.getElementById('subpasta-abas-envios');
    if (!abasContainer) return;

    const todosRastreios = window.rastreiosAssinaturasCache || [];
    const enviosCliente = todosRastreios.filter(r => 
        clienteNome && (r.cliente_nome || '').trim().toLowerCase() === clienteNome.trim().toLowerCase()
    );

    if (enviosCliente.length <= 1) {
        const refNome = subpastaEstadoAtivo.loteReferencia || 'Envio Atual';
        abasContainer.innerHTML = `
            <span class="badge" style="background: rgba(56, 189, 248, 0.2); color: #38bdf8; border: 1px solid rgba(56,189,248,0.4); font-size: 0.8rem; padding: 6px 12px; border-radius: 6px;">
                <i class="fa-solid fa-box"></i> ${refNome} (${codigoAtivo})
            </span>
        `;
        return;
    }

    // Se houver múltiplos envios (ex: Dezembro e Lote 1), renderiza botões selecionáveis
    abasContainer.innerHTML = enviosCliente.map(env => {
        const cod = (env.codigo_rastreio || '').toUpperCase();
        const nomeLote = env.tipo_envio || env.lote_referencia || 'Lote de Envio';
        const isAtivo = (cod === codigoAtivo);
        const estilo = isAtivo
            ? 'background: linear-gradient(135deg, #0ea5e9, #0284c7); color: #fff; font-weight: 700; border: none;'
            : 'background: rgba(30, 41, 59, 0.7); color: #cbd5e1; border: 1px solid #475569;';

        const safeNome = (env.cliente_nome || '').replace(/'/g, "\\'");
        const safeLote = (env.tipo_envio || env.lote_referencia || '').replace(/'/g, "\\'");
        const safePed = (env.numero_pedido || '').replace(/'/g, "\\'");
        const safeCid = (env.cidade_uf || '').replace(/'/g, "\\'");
        const safeCpf = (env.cpf_cnpj || '').replace(/'/g, "\\'");

        return `
            <button class="btn btn-xs" onclick="abrirSubpastaRastreio('${cod}', '${safeNome}', '${safeLote}', '${safePed}', '${safeCid}', '${safeCpf}')" style="${estilo} padding: 6px 12px; border-radius: 6px; cursor: pointer;">
                <i class="fa-solid fa-cube"></i> ${nomeLote}: <strong>${cod}</strong>
            </button>
        `;
    }).join('');
}

async function carregarSroRastroSubpasta(codigo) {
    const elCodDestaque = document.getElementById('subpasta-codigo-destaque');
    const elBadge = document.getElementById('subpasta-badge-status');
    const elData = document.getElementById('subpasta-data-status');
    const elLoading = document.getElementById('subpasta-timeline-loading');
    const elTimeline = document.getElementById('subpasta-timeline-eventos');

    if (elCodDestaque) elCodDestaque.innerText = codigo || '--';
    if (elBadge) {
        elBadge.innerText = 'Consultando Correios...';
        elBadge.style.background = 'rgba(56, 189, 248, 0.2)';
        elBadge.style.color = '#38bdf8';
    }
    if (elData) elData.innerText = '--';
    if (elLoading) elLoading.style.display = 'block';
    if (elTimeline) {
        elTimeline.style.display = 'none';
        elTimeline.innerHTML = '';
    }

    if (codigo && codigo.startsWith('AGUARDANDO_')) {
        if (elCodDestaque) elCodDestaque.innerText = 'Aguardando Emissão de Etiqueta / Despacho';
        if (elBadge) {
            elBadge.innerText = 'Em Expedição';
            elBadge.style.background = 'rgba(251, 191, 36, 0.2)';
            elBadge.style.color = '#fbbf24';
            elBadge.style.border = '1px solid rgba(251, 191, 36, 0.4)';
        }
        if (elLoading) elLoading.style.display = 'none';
        if (elTimeline) {
            elTimeline.style.display = 'block';
            elTimeline.innerHTML = `
                <div style="text-align: center; padding: 30px 20px; color: #cbd5e1; background: rgba(30, 41, 59, 0.5); border-radius: 8px; border: 1px dashed #475569;">
                    <i class="fa-solid fa-truck-ramp-box fa-2x" style="color: #fbbf24; margin-bottom: 10px;"></i>
                    <h4 style="margin: 0 0 8px 0; font-size: 1.05rem; color: #f8fafc;">1º Envio Registrado no Omie</h4>
                    <p style="margin: 0; font-size: 0.88rem; color: #94a3b8; max-width: 480px; margin: 0 auto;">
                        Este pedido de venda foi faturado no Omie com o primeiro envio de exemplares. Assim que o pacote for bipado ou a etiqueta for emitida no Projeto Correios, o código de rastreamento e a linha do tempo aparecerão aqui automaticamente.
                    </p>
                </div>
            `;
        }
        return;
    }

    try {
        const resp = await fetch(`/api/correios/sro_rastrear?codigo=${encodeURIComponent(codigo)}`);
        const data = await resp.json();

        if (elLoading) elLoading.style.display = 'none';
        if (elTimeline) elTimeline.style.display = 'block';

        if (!resp.ok || !data.sucesso) {
            if (elBadge) {
                elBadge.innerText = 'Não Localizado';
                elBadge.style.background = 'rgba(239, 68, 68, 0.2)';
                elBadge.style.color = '#f87171';
            }
            if (elTimeline) {
                elTimeline.innerHTML = `
                    <div style="text-align: center; padding: 25px; color: #f87171;">
                        <i class="fa-solid fa-circle-exclamation fa-2x" style="margin-bottom: 8px;"></i>
                        <p style="margin: 0; font-size: 0.9rem;">${data.mensagem || 'Não foi possível consultar as informações deste código no momento.'}</p>
                    </div>
                `;
            }
            return;
        }

        const eventos = data.eventos || [];
        const statusGeral = data.status_geral || 'Em Trânsito';
        const dataUltimo = data.data_ultimo_evento || '';

        if (elBadge) {
            elBadge.innerText = statusGeral;
            if (statusGeral.toUpperCase().includes('ENTREG')) {
                elBadge.style.background = 'rgba(16, 185, 129, 0.2)';
                elBadge.style.color = '#34d399';
                elBadge.style.border = '1px solid rgba(16, 185, 129, 0.4)';
            } else {
                elBadge.style.background = 'rgba(56, 189, 248, 0.2)';
                elBadge.style.color = '#38bdf8';
                elBadge.style.border = '1px solid rgba(56, 189, 248, 0.4)';
            }
        }
        if (elData && dataUltimo) elData.innerText = `Atualizado em: ${dataUltimo}`;

        if (eventos.length === 0) {
            if (elTimeline) {
                elTimeline.innerHTML = `
                    <div style="text-align: center; padding: 25px; color: #cbd5e1; background: rgba(30, 41, 59, 0.5); border-radius: 8px;">
                        <i class="fa-solid fa-barcode fa-2x" style="color: #fbbf24; margin-bottom: 8px;"></i>
                        <h4 style="margin: 0 0 6px 0; font-size: 1rem; color: #f8fafc;">Etiqueta Cadastrada no Sistema</h4>
                        <p style="margin: 0; font-size: 0.85rem; color: #94a3b8;">${data.descricao_status || 'Aguardando conferência e primeira bipagem nas agências dos Correios.'}</p>
                    </div>
                `;
            }
            return;
        }

        // Renderizar a Linha do Tempo Visual
        if (elTimeline) {
            elTimeline.innerHTML = `
                <div style="position: relative; border-left: 2px solid #334155; margin-left: 14px; padding-left: 22px;">
                    ${eventos.map((ev, idx) => {
                        const isPrimeiro = (idx === 0);
                        const corPonto = isPrimeiro ? '#38bdf8' : '#64748b';
                        const iconPonto = isPrimeiro ? 'fa-truck-fast' : 'fa-circle-dot';
                        return `
                            <div style="position: relative; margin-bottom: 22px;">
                                <div style="position: absolute; left: -31px; top: 0; width: 18px; height: 18px; border-radius: 50%; background: #0f172a; border: 2px solid ${corPonto}; display: flex; align-items: center; justify-content: center; font-size: 0.55rem; color: ${corPonto};">
                                    <i class="fa-solid ${iconPonto}"></i>
                                </div>
                                <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 8px;">
                                    <span style="font-weight: 700; color: ${isPrimeiro ? '#f8fafc' : '#cbd5e1'}; font-size: 0.95rem;">
                                        ${ev.descricao}
                                    </span>
                                    <span style="font-size: 0.78rem; color: #94a3b8; font-family: monospace;">
                                        ${ev.data_hora}
                                    </span>
                                </div>
                                ${ev.detalhe ? `<p style="margin: 4px 0 0 0; font-size: 0.85rem; color: #94a3b8;">${ev.detalhe}</p>` : ''}
                                <div style="margin-top: 5px; font-size: 0.8rem; color: #64748b; display: flex; gap: 12px; flex-wrap: wrap;">
                                    <span><i class="fa-solid fa-location-dot"></i> ${ev.unidade_nome} ${ev.cidade_uf ? '(' + ev.cidade_uf + ')' : ''}</span>
                                    ${ev.destino ? `<span><i class="fa-solid fa-arrow-right"></i> Destino: ${ev.destino.cidade_uf || ev.destino.nome}</span>` : ''}
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            `;
        }
    } catch (e) {
        console.error('Erro ao consultar SRO Rastro:', e);
        if (elLoading) elLoading.style.display = 'none';
        if (elTimeline) {
            elTimeline.style.display = 'block';
            elTimeline.innerHTML = `<div style="text-align: center; padding: 25px; color: #f87171;">⚠️ Falha de comunicação com o servidor ao consultar rastreio.</div>`;
        }
    }
}

function fecharModalSubpastaRastreio() {
    const modal = document.getElementById('modal-subpasta-rastreio');
    if (modal) modal.style.display = 'none';
}

function reconsultarSroSubpasta() {
    if (subpastaEstadoAtivo.codigoAtual) {
        carregarSroRastroSubpasta(subpastaEstadoAtivo.codigoAtual);
    }
}

function copiarCodigoSubpasta() {
    if (subpastaEstadoAtivo.codigoAtual) {
        navigator.clipboard.writeText(subpastaEstadoAtivo.codigoAtual).then(() => {
            alert(`Código ${subpastaEstadoAtivo.codigoAtual} copiado para a área de transferência!`);
        });
    }
}

function filtrarTabelaRastreiosAssinaturas() {
    const q = (document.getElementById('filtro-rastreios-assinaturas')?.value || '').toLowerCase().trim();
    const fLote = document.getElementById('filtro-lote-rastreio')?.value || 'TODOS';
    const fMod = document.getElementById('filtro-modalidade-rastreio')?.value || 'TODOS';
    const dtIni = document.getElementById('filtro-data-inicio-rastreio')?.value || '';
    const dtFim = document.getElementById('filtro-data-fim-rastreio')?.value || '';
    const todos = window.rastreiosAssinaturasCache || [];

    const filtrados = todos.filter(r => {
        const c = String(r.codigo_rastreio || '').toLowerCase();
        const n = String(r.cliente_nome || '').toLowerCase();
        const p = String(r.numero_pedido || '').toLowerCase();
        const cid = String(r.cidade_uf || '').toLowerCase();
        const lote = String(r.tipo_envio || r.lote_referencia || '').toLowerCase();
        const transp = String(r.tipo_envio || '').toUpperCase();

        const matchBusca = !q || c.includes(q) || n.includes(q) || p.includes(q) || cid.includes(q) || lote.includes(q);

        let matchLote = true;
        if (fLote !== 'TODOS') {
            matchLote = lote.includes(fLote.toLowerCase());
        }

        let matchMod = true;
        if (fMod === 'JT_EXPRESS') {
            matchMod = transp.includes('JT') || c.startsWith('888') || c.startsWith('j008') || lote.includes('j&t');
        } else if (fMod === 'TOTAL_EXPRESS') {
            matchMod = transp.includes('TOTAL') || c.startsWith('txaq');
        } else if (fMod === 'ENTREGA_PROPRIA') {
            matchMod = transp.includes('SOUZA') || transp.includes('PROPRIA') || c.startsWith('sz') || c.startsWith('entrega_propria');
        } else if (fMod === 'CORREIOS') {
            matchMod = !c.startsWith('888') && !c.startsWith('txaq') && !c.startsWith('sz') && !transp.includes('JT') && !transp.includes('TOTAL') && !transp.includes('SOUZA');
        }

        let matchData = true;
        if (dtIni || dtFim) {
            let dataRaw = r.data_postagem || '';
            // dataRaw pode ser dd/mm/yyyy ou yyyy-mm-dd
            let dObj = null;
            if (dataRaw.includes('/')) {
                const parts = dataRaw.split('/');
                if (parts.length === 3) dObj = `${parts[2]}-${parts[1].padStart(2,'0')}-${parts[0].padStart(2,'0')}`;
            } else if (dataRaw.includes('-')) {
                dObj = dataRaw.substring(0, 10);
            }
            if (dObj) {
                if (dtIni && dObj < dtIni) matchData = false;
                if (dtFim && dObj > dtFim) matchData = false;
            }
        }

        return matchBusca && matchLote && matchMod && matchData;
    });

    const lbl = document.getElementById('label-contagem-rastreios-filtrados');
    if (lbl) {
        lbl.textContent = `Exibindo ${filtrados.length} de ${todos.length} envios`;
    }

    renderizarTabelaRastreios(filtrados);
}

function abrirModalCadastrarRastreio() {
    const m = document.getElementById('modal-cadastrar-rastreio');
    if (m) m.style.display = 'flex';
}

function fecharModalCadastrarRastreio() {
    const m = document.getElementById('modal-cadastrar-rastreio');
    if (m) m.style.display = 'none';
}

async function salvarNovoRastreioAssinatura() {
    const cod = document.getElementById('rast-codigo')?.value.trim();
    const nome = document.getElementById('rast-cliente')?.value.trim();
    const cpf = document.getElementById('rast-cpf')?.value.trim();
    const ped = document.getElementById('rast-pedido')?.value.trim();
    const cid = document.getElementById('rast-cidade-uf')?.value.trim();
    const lote = document.getElementById('rast-lote')?.value.trim();
    const status = document.getElementById('rast-status')?.value.trim();

    if (!cod || !nome) {
        alert('Por favor, informe ao menos o Código de Rastreio e o Nome do Assinante.');
        return;
    }

    try {
        const resp = await fetch('/api/assinaturas/salvar_rastreio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                codigo_rastreio: cod,
                cliente_nome: nome,
                cpf_cnpj: cpf,
                numero_pedido: ped,
                cidade_uf: cid,
                lote_referencia: lote,
                tipo_envio: lote,
                status_rastreio: status || 'Em Trânsito'
            })
        });

        const resData = await resp.json();
        if (resp.ok && resData.success) {
            alert('✅ Rastreio cadastrado com sucesso!');
            fecharModalCadastrarRastreio();
            const elCod = document.getElementById('rast-codigo');
            const elNome = document.getElementById('rast-cliente');
            const elCpf = document.getElementById('rast-cpf');
            const elPed = document.getElementById('rast-pedido');
            const elCid = document.getElementById('rast-cidade-uf');
            if (elCod) elCod.value = '';
            if (elNome) elNome.value = '';
            if (elCpf) elCpf.value = '';
            if (elPed) elPed.value = '';
            if (elCid) elCid.value = '';
            carregarRastreiosAssinaturas();
        } else {
            alert('❌ Erro ao salvar: ' + (resData.message || 'Falha ao salvar rastreio'));
        }
    } catch (e) {
        alert('❌ Erro de conexão ao salvar rastreio: ' + e.message);
    }
}

async function excluirRastreioAssinatura(id) {
    if (!id) return;
    if (!confirm('Deseja realmente remover este registro de rastreio?')) return;

    try {
        const resp = await fetch('/api/assinaturas/excluir_rastreio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id })
        });
        const resData = await resp.json();
        if (resp.ok && resData.success) {
            carregarRastreiosAssinaturas();
        } else {
            alert('❌ Erro ao remover: ' + (resData.message || 'Falha'));
        }
    } catch (e) {
        alert('❌ Erro de comunicação: ' + e.message);
    }
}

// Modal de Configurar Novo Lote de Envio (Avançar ciclos)
function abrirModalConfigurarNovoLote() {
    const m = document.getElementById('modal-configurar-novo-lote');
    if (m) m.style.display = 'flex';
}

function fecharModalConfigurarNovoLote() {
    const m = document.getElementById('modal-configurar-novo-lote');
    if (m) m.style.display = 'none';
}

function aoMudarPresetNovoLote() {
    const sel = document.getElementById('select-preset-novo-lote')?.value;
    const nomeInp = document.getElementById('input-nome-novo-lote');
    const todosBoxes = document.querySelectorAll('.cb-mes-novo-lote');

    todosBoxes.forEach(b => b.checked = false);

    if (sel === 'lote2_trimestral') {
        if (nomeInp) nomeInp.value = 'Lote 2 (Abr, Mai e Jun/2027)';
        [4, 5, 6].forEach(m => {
            const b = document.querySelector(`.cb-mes-novo-lote[value="${m}"]`);
            if (b) b.checked = true;
        });
    } else if (sel === 'lote3_semestral') {
        if (nomeInp) nomeInp.value = 'Lote 3 (Jul a Dez/2027 - 6 Meses)';
        [7, 8, 9, 10, 11, 12].forEach(m => {
            const b = document.querySelector(`.cb-mes-novo-lote[value="${m}"]`);
            if (b) b.checked = true;
        });
    } else if (sel === 'lote1_trimestral') {
        if (nomeInp) nomeInp.value = 'Lote 1 (Jan, Fev e Mar/2027)';
        [1, 2, 3].forEach(m => {
            const b = document.querySelector(`.cb-mes-novo-lote[value="${m}"]`);
            if (b) b.checked = true;
        });
    }
}

async function executarAtivacaoNovoLote() {
    const nome = document.getElementById('input-nome-novo-lote')?.value.trim() || 'Novo Lote';
    const checkedBoxes = Array.from(document.querySelectorAll('.cb-mes-novo-lote:checked'));
    const meses = checkedBoxes.map(b => parseInt(b.value, 10)).sort((a,b) => a - b);

    if (meses.length === 0) {
        alert('Por favor, selecione ao menos um mês para compor o lote de envio.');
        return;
    }

    const confirmMsg = `Deseja ATIVAR e PREPARAR o envio do:\n\n📦 ${nome}\nMeses a Enviar: ${meses.join(', ')}\n\nIsso carregará todos os assinantes elegíveis para esses meses diretamente no PASSO 1 (Lote & Remessa) para emissão de romaneio, etiquetas Correios e remessas Omie!`;
    if (!confirm(confirmMsg)) return;

    try {
        const resp = await fetch('/api/assinaturas/configurar_lote_ativo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nome_lote: nome,
                meses: meses,
                ano: 2027
            })
        });

        const data = await resp.json();
        if (resp.ok && data.success) {
            alert(`✅ ${data.message || 'Lote ativado com sucesso!'}`);
            fecharModalConfigurarNovoLote();

            // Navega para o Passo 1
            if (typeof window.navegarParaAba === 'function') {
                window.navegarParaAba('tab-assinaturas');
            }
            if (typeof carregarAssinaturasPDV === 'function') {
                carregarAssinaturasPDV(true);
            }
        } else {
            alert('❌ Erro ao configurar lote: ' + (data.message || 'Falha ao salvar configuração.'));
        }
    } catch (e) {
        alert('❌ Erro de conexão com o servidor: ' + e.message);
    }
}

async function sincronizarRastreiosCorreios() {
    const btn = document.getElementById('btn-sync-rastreios-correios');
    const origHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sincronizando Correios...';
    }

    try {
        const resp = await fetch('/api/assinaturas/sincronizar_rastreios_correios', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        const data = await resp.json();
        if (resp.ok && data.sucesso) {
            alert(`✅ ${data.mensagem}`);
            await carregarRastreiosAssinaturas();
        } else {
            alert(`⚠️ Atenção: ${data.mensagem || 'Falha ao sincronizar com Projeto Correios.'}`);
        }
    } catch (e) {
        console.error('Erro ao sincronizar rastreios dos Correios:', e);
        alert('❌ Erro de conexão com o servidor: ' + e.message);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = origHtml;
        }
    }
}

async function completarCPFsOmie() {
    const btn = document.getElementById('btn-completar-cpfs');
    const origHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Consultando Omie...';
    }

    try {
        const resp = await fetch('/api/assinaturas/completar_cpfs_omie', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        const data = await resp.json();
        if (resp.ok && data.sucesso) {
            alert(`✅ ${data.mensagem}`);
            if (typeof carregarPedidosProximoEnvio === 'function') {
                await carregarPedidosProximoEnvio();
            }
        } else {
            alert(`⚠️ Atenção: ${data.mensagem || 'Falha ao completar CPFs via Omie.'}`);
        }
    } catch (e) {
        console.error('Erro ao completar CPFs via Omie:', e);
        alert('❌ Erro de conexão com o servidor: ' + e.message);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = origHtml;
        }
    }
}

// ==========================================
// FUNÇÃO DE TOAST / NOTIFICAÇÃO SUAVE
// ==========================================
function mostrarToast(msg, tipo = 'info') {
    let toast = document.getElementById('app-global-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'app-global-toast';
        toast.style.position = 'fixed';
        toast.style.bottom = '24px';
        toast.style.right = '24px';
        toast.style.zIndex = '999999';
        toast.style.padding = '12px 20px';
        toast.style.borderRadius = '8px';
        toast.style.fontSize = '0.9rem';
        toast.style.fontWeight = '600';
        toast.style.boxShadow = '0 10px 25px -5px rgba(0, 0, 0, 0.5)';
        toast.style.transition = 'all 0.3s ease';
        toast.style.display = 'none';
        document.body.appendChild(toast);
    }
    if (tipo === 'sucesso') {
        toast.style.background = '#065f46';
        toast.style.color = '#34d399';
        toast.style.border = '1px solid #10b981';
        toast.innerHTML = `<i class="fa-solid fa-circle-check"></i> ${msg}`;
    } else if (tipo === 'erro') {
        toast.style.background = '#7f1d1d';
        toast.style.color = '#f87171';
        toast.style.border = '1px solid #ef4444';
        toast.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> ${msg}`;
    } else {
        toast.style.background = '#1e293b';
        toast.style.color = '#38bdf8';
        toast.style.border = '1px solid #0284c7';
        toast.innerHTML = `<i class="fa-solid fa-circle-info"></i> ${msg}`;
    }
    toast.style.display = 'block';
    toast.style.opacity = '1';
    clearTimeout(window._toastTimeout);
    window._toastTimeout = setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => { toast.style.display = 'none'; }, 300);
    }, 4000);
}
window.mostrarToast = mostrarToast;

// ==========================================
// IMPORTAÇÃO DE FATURAS J&T EXPRESS E TOTAL EXPRESS
// ==========================================
async function importarFaturaJTCaminho(inputEl) {
    const file = inputEl && inputEl.files ? inputEl.files[0] : null;
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const arrayBuf = e.target.result;
            const bytes = new Uint8Array(arrayBuf);
            let binary = "";
            for (let i = 0; i < bytes.byteLength; i++) {
                binary += String.fromCharCode(bytes[i]);
            }
            const base64 = btoa(binary);

            mostrarToast(`Enviando ${file.name} para processamento...`, 'info');
            const resp = await fetch('/api/faturas/importar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tipo: 'JT',
                    nome_arquivo: file.name,
                    conteudo_base64: base64
                })
            });
            const data = await resp.json();
            if (resp.ok && data.sucesso) {
                alert(`✅ J&T Express processada com sucesso!\nLinhas: ${data.linhas_processadas}\nRegistros faturados: ${data.inseridos_atualizados}\nRastreios vinculados: ${data.rastreios_atualizados}`);
                if (typeof carregarRastreiosAssinaturas === 'function') await carregarRastreiosAssinaturas();
                if (typeof carregarPedidosProximoEnvio === 'function') await carregarPedidosProximoEnvio();
            } else {
                alert(`❌ Erro ao importar J&T Express: ${data.erro || 'Falha no processamento'}`);
            }
        } catch (err) {
            console.error('Erro na importação J&T:', err);
            alert(`❌ Erro ao processar arquivo: ${err.message}`);
        } finally {
            inputEl.value = '';
        }
    };
    reader.readAsArrayBuffer(file);
}

async function importarFaturaTotalCaminho(inputEl) {
    const file = inputEl && inputEl.files ? inputEl.files[0] : null;
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const arrayBuf = e.target.result;
            const bytes = new Uint8Array(arrayBuf);
            let binary = "";
            for (let i = 0; i < bytes.byteLength; i++) {
                binary += String.fromCharCode(bytes[i]);
            }
            const base64 = btoa(binary);

            mostrarToast(`Enviando fatura PDF Total Express (${file.name})...`, 'info');
            const resp = await fetch('/api/faturas/importar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tipo: 'TOTAL',
                    nome_arquivo: file.name,
                    conteudo_base64: base64
                })
            });
            const data = await resp.json();
            if (resp.ok && data.sucesso) {
                alert(`✅ Fatura Total Express processada com sucesso!\nFatura: ${data.numero_fatura || 'Detectada'}\nLinhas: ${data.linhas_processadas}\nRastreios/CT-es: ${data.inseridos_atualizados}`);
                if (typeof carregarRastreiosAssinaturas === 'function') await carregarRastreiosAssinaturas();
                if (typeof carregarPedidosProximoEnvio === 'function') await carregarPedidosProximoEnvio();
            } else {
                alert(`❌ Erro ao importar Total Express: ${data.erro || 'Falha no processamento'}`);
            }
        } catch (err) {
            console.error('Erro na importação Total Express:', err);
            alert(`❌ Erro ao processar arquivo: ${err.message}`);
        } finally {
            inputEl.value = '';
        }
    };
    reader.readAsArrayBuffer(file);
}

// Exportar globalmente
window.importarFaturaJTCaminho = importarFaturaJTCaminho;
window.importarFaturaTotalCaminho = importarFaturaTotalCaminho;
window.trocarSubAbaPasso2 = trocarSubAbaPasso2;
window.carregarRastreiosAssinaturas = carregarRastreiosAssinaturas;
window.filtrarTabelaRastreiosAssinaturas = filtrarTabelaRastreiosAssinaturas;
window.abrirModalCadastrarRastreio = abrirModalCadastrarRastreio;
window.fecharModalCadastrarRastreio = fecharModalCadastrarRastreio;
window.salvarNovoRastreioAssinatura = salvarNovoRastreioAssinatura;
window.excluirRastreioAssinatura = excluirRastreioAssinatura;
window.sincronizarRastreiosCorreios = sincronizarRastreiosCorreios;
window.completarCPFsOmie = completarCPFsOmie;
window.abrirSubpastaRastreio = abrirSubpastaRastreio;
window.fecharModalSubpastaRastreio = fecharModalSubpastaRastreio;
window.reconsultarSroSubpasta = reconsultarSroSubpasta;
window.copiarCodigoSubpasta = copiarCodigoSubpasta;
window.abrirModalConfigurarNovoLote = abrirModalConfigurarNovoLote;
window.fecharModalConfigurarNovoLote = fecharModalConfigurarNovoLote;
window.aoMudarPresetNovoLote = aoMudarPresetNovoLote;
window.executarAtivacaoNovoLote = executarAtivacaoNovoLote;



/* ==========================================================================
   Módulo 4: Impressão de Etiquetas Térmicas (70mm x 50mm)
   Substituição nativa do Streamlit leitor-etiquetas-main
   ========================================================================== */

const LOGO_ETIQUETA_BASE64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALQAAACUCAMAAAANv/M2AAAAt1BMVEUCSZf///8BSZcARprv9PYAR5bo8fXJ2+QoVJsAN5GMqcLN2+ORr8hefK4NUZQAK4/J1eElTptAXp3Y4+g2ZqIBSpUAQpD///sAPJAAQJcAQJMAMYoALY41YZ4AOpEWTpZVc6kAGn9kj7Wqw9Szy9l2mLz1///b6+6aq8eBnrq62OUADYGetstef6oOSoy3x9c8bqQvYZarvtaJmrxvjLYrWJkAGoxMcqKNpMQAAIJKa6elwswPV4/y6S70AAAGp0lEQVR4nO2cDXOiOByHSULwvbqlIRAUtPW1i6W6unreff/PdYC2RatWEkK2d/xmujOdVXiMD/+EJFTTyhQW+A1/ypS5FtV+lk6XyTuq/SydLpN3VPtZOv1fDcRCEfii+bwiBGLb9SyBsK6HCIKE4/ycIdgdPD41TJEMR1Y3+uz8ENkCNacXjIF4Oj0hSzIF1UaTHJCj0OkPi2RvbA6nMduOAc0HmoYviBTgNHZnNDpbPtCAPv9EfBxZkIk1ykPnjwReUkJkhnhzI6923kefO1mtzugTYS9GTj6/hYYQyXUaWZVcieMYfYeD5PZgv5M7MwB1R2KxxtAKJDCD0M8odZb67Hdn+RaOQzpVLM1p6L3KQAagUpU3AmEL4/tBW8t8ax0/9O0usb6khk6g5TgN2Rbk3K2koaWEID+UQiwTGqK1+cdA3+wSvtdlQstxWjK0lBB0DroiNkil+0u7YOimCHIUM/nM0pw+Dz0TG/R19uMvaU5fgP4lwjy+H75DS8l56PCHQB0cr35WVECb7pT3SqR0ygZjynUhijlt9EiFlzrQUBe8QxfotN7qLjiZQxs7CyUlDyxtd8ZBTGnTRsTb7n8rGrrjI+spO7Q+Y5hAt8MJLeZ05IeF1hmHfxQYcxtBDd0ZH9AFOj2mWwthf5htoD28t+MZXu9R52xpMWgKJlUC0WB2+00NNVvthBFbb99Q0U4DMGJYI7VNeMPkQvx1NLaWh+MJR9/ZmYfhVtFOAzD57UMNOv6qccPd2HC0tmEyH43vnO3bELFgp+PM7XgNBtvVxy+m+fT6xrcwIcnELvb9ShpaSi5BR1bfOTEGgU77rmPQi+29dV32scKC34q0CuionwjYGwiqPWw75+Sm1Fx1j9aEsPfxuuKdpkCfM6jtCwKxbLIKjJPWpoAOe7aGP44HNTf4eI0Cp6OTkv1iT9II2EHr1QSkuSmt+OzobMTb6MfQUnINGjx7qa8eRtyD3tPHqyPtB+h4WQX3TCCgRx7QFNRZeomKEMhqvaV5aEuq95mfPhaEcHn0TRXudJLx1sMnr7e8XbBfbqRTC6b/D96160fSK3E6ph65x4cjBDNrkSzsmg/WcTu155SeQkvJF9AAND12emqIkqWDppd2B2psdPJWZdAUNNefqONVdINu0utAGNqj0wMpcjopcJ1Xz0f46H0RYquS9IP73yNp2nX9tMtU5XSSyeivT8ckziIlB3Tc5udeXp3TSWNXdujEEUxQuoTPJ2eGJiqh4+hByzoiwCTV7+BqoJ8ZUClz+j1GgPHF42C/deaGUqnT+0YMalcOjGxWPwstJbdC08rv65tOsDsXLnn5QgMa3qEvtpxgZ3nyJkVO08PVZUyrhyvv4nEI8U57F4VOUzD+e319yxrEXnswaPdOJhwU6UF13Vxu3PbL1c2BiO3qFWMyrJ9p6QKhk8Ga3giD1Y64DiKYXGpoSLDdm57/yAU7TakxHLV6yLPjAcbVY2Avnhm5CF2g0xTMGIt4YaqFzxUPjO3B08WpnMKdHu/S3XYkAUKOw/YbdxFDKNnA6+FqspnvAnbxF2LDSt2XWLZnrfubVpR+nN1uF/07/xWY16bMFNTpZdLUsdKOu/u1DDum8Z54y7Fh6AeVrkEXW6fpuOnGHTexupvGp/H9TVFQpykI4h3nziv3NkM1ncuSWWzDv1lIydiDgtBvCWxwUjX2aFwtDzdAS8nNdy4l9IXkfo/ICa3wHpEfWkpKaFHo0mkBaCmRCr3+jtDf0elQ+4ZOT1kmlD8C2mjZcpglQtOO//Xpj6Peabqyye0cf4jTzx6R9WifHOjoxmEykPcQpaSWpubiq/nsM1HpdNTO4UM8qZaBQ73T47mGMlFkzBloqusGf3Qz3LRtuc+6f4LWw+389YE/PdZ1iHZxPvtqeJ1+ajk2447FLCu7y6JOj5BdE87nXQs55xh64bKHbV00c00ydRo63kbj5vBUs37PCc3j9BBhjc0qDdEEflFOU2D0GcQIVYVD+GoHBzSgMxcTv1r9IRTfxxhL/xsI79ANn7BNRzgh4WfO7vSGwdSOXP4sWHF1+rkNIe5tm6KZWbLliJcv99D6+gUT5rXF0q3VPMkXYRxI/PiRNlqPLp9dSzR9DYow3+w0wQ/DsRFUNadlfj2G+yojO8O5uZ2GGsT+7h5hyOY5/BWHrSfQ0Jm4CUZxmXJe/rkTjO/JvwoP0BAnI5yYXTRCSnN7pfKnTJlrUe1n6XSZvKPaz9LpMnlHtZ+l02Xyjmo/S6fL5B3Vfv5PnP4XNz3PDL0G+wgAAAAASUVORK5CYII=';

const stateEtiquetas = {
    modo: 'estoque', // 'estoque' ou 'xml'
    tipoEtiqueta: 'FRACIONADO', // 'FRACIONADO', 'DEP_1' ou 'DEP_2'
    qtdPorCaixa: 50,
    selecionadosEstoque: {}, // { [sku]: { nome, codigo, qtd, estoqueMatriz, estoqueCD, familia, preco } }
    itensXML: [], // [ { id, nome, codigo, barcode, qtd, selecionado: true } ]
    filtroTexto: '',
    filtroFamilia: '',
    filtroApenasEstoque: false,
    filtroLocal: 'todos',
    inicializado: false
};

function carregarModuloEtiquetas() {
    configurarEventosEtiquetas();
    popularFiltroFamiliasEtiquetas();
    renderizarTabelaEtiquetasEstoque();
    atualizarKPIsEtiquetas();
}

function configurarEventosEtiquetas() {
    if (stateEtiquetas.inicializado) return;
    stateEtiquetas.inicializado = true;

    const selTipoLayout = document.getElementById('etq-tipo-layout');
    const boxQtdCaixa = document.getElementById('etq-box-qtd-caixa');
    const inpQtdCaixa = document.getElementById('etq-qtd-por-caixa');

    if (selTipoLayout) {
        selTipoLayout.addEventListener('change', (e) => {
            stateEtiquetas.tipoEtiqueta = e.target.value || 'FRACIONADO';
            if (boxQtdCaixa) {
                boxQtdCaixa.style.display = stateEtiquetas.tipoEtiqueta === 'FRACIONADO' ? 'none' : 'flex';
            }
        });
    }
    if (inpQtdCaixa) {
        inpQtdCaixa.addEventListener('input', (e) => {
            stateEtiquetas.qtdPorCaixa = Math.max(1, parseInt(e.target.value, 10) || 1);
        });
    }

    // Subabas
    const btnSubEstoque = document.getElementById('btn-etq-subtab-estoque');
    const btnSubXml = document.getElementById('btn-etq-subtab-xml');
    const subEstoque = document.getElementById('etq-subtab-estoque');
    const subXml = document.getElementById('etq-subtab-xml');

    if (btnSubEstoque && btnSubXml) {
        btnSubEstoque.addEventListener('click', () => {
            btnSubEstoque.classList.add('active');
            btnSubXml.classList.remove('active');
            if (subEstoque) subEstoque.style.display = 'block';
            if (subXml) subXml.style.display = 'none';
            stateEtiquetas.modo = 'estoque';
            atualizarKPIsEtiquetas();
        });

        btnSubXml.addEventListener('click', () => {
            btnSubXml.classList.add('active');
            btnSubEstoque.classList.remove('active');
            if (subXml) subXml.style.display = 'block';
            if (subEstoque) subEstoque.style.display = 'none';
            stateEtiquetas.modo = 'xml';
            atualizarKPIsEtiquetas();
        });
    }

    // Filtros de Estoque
    const inputBusca = document.getElementById('etq-filtro-busca');
    if (inputBusca) {
        inputBusca.addEventListener('input', (e) => {
            stateEtiquetas.filtroTexto = (e.target.value || '').trim().toLowerCase();
            renderizarTabelaEtiquetasEstoque();
        });
    }

    const selectFam = document.getElementById('etq-filtro-familia');
    if (selectFam) {
        selectFam.addEventListener('change', (e) => {
            stateEtiquetas.filtroFamilia = e.target.value;
            renderizarTabelaEtiquetasEstoque();
        });
    }

    const checkApenasEstoque = document.getElementById('etq-filtro-apenas-estoque');
    if (checkApenasEstoque) {
        checkApenasEstoque.addEventListener('change', (e) => {
            stateEtiquetas.filtroApenasEstoque = e.target.checked;
            renderizarTabelaEtiquetasEstoque();
        });
    }

    const selectLocal = document.getElementById('etq-filtro-local');
    if (selectLocal) {
        selectLocal.addEventListener('change', (e) => {
            stateEtiquetas.filtroLocal = e.target.value;
            renderizarTabelaEtiquetasEstoque();
        });
    }

    // Seleção em Massa
    const btnSelTodos = document.getElementById('btn-etq-sel-todos');
    if (btnSelTodos) {
        btnSelTodos.addEventListener('click', selecionarTodosFiltradosEtiquetas);
    }

    const btnLimparSel = document.getElementById('btn-etq-limpar-sel');
    if (btnLimparSel) {
        btnLimparSel.addEventListener('click', limparSelecaoEtiquetas);
    }

    const btnAplicarQtdMassa = document.getElementById('btn-etq-aplicar-qtd-massa');
    if (btnAplicarQtdMassa) {
        btnAplicarQtdMassa.addEventListener('click', aplicarQtdEmMassaEtiquetas);
    }

    // Upload XML e Dropzone
    const inputXml = document.getElementById('etq-xml-input');
    const dropzone = document.getElementById('etq-xml-dropzone');

    if (inputXml) {
        inputXml.addEventListener('change', (e) => {
            if (e.target.files && e.target.files[0]) {
                processarArquivoXML(e.target.files[0]);
            }
        });
    }

    if (dropzone) {
        dropzone.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropzone.style.borderColor = '#38bdf8';
            dropzone.style.background = 'rgba(56, 189, 248, 0.08)';
        });
        dropzone.addEventListener('dragleave', () => {
            dropzone.style.borderColor = '#334155';
            dropzone.style.background = 'rgba(15, 23, 42, 0.5)';
        });
        dropzone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropzone.style.borderColor = '#334155';
            dropzone.style.background = 'rgba(15, 23, 42, 0.5)';
            if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                processarArquivoXML(e.dataTransfer.files[0]);
            }
        });
    }

    // Ações Principais
    const btnPrevia = document.getElementById('btn-etq-previa-modal');
    if (btnPrevia) {
        btnPrevia.addEventListener('click', abrirPreviaEtiquetas);
    }

    const btnGerarPdf = document.getElementById('btn-etq-gerar-pdf');
    if (btnGerarPdf) {
        btnGerarPdf.addEventListener('click', gerarPDFEtiquetas);
    }

    const btnImprimirDireto = document.getElementById('btn-etq-imprimir-direto');
    if (btnImprimirDireto) {
        btnImprimirDireto.addEventListener('click', imprimirEtiquetasDireto);
    }

    // Modal
    const btnFecharModal = document.getElementById('btn-fechar-modal-previa-etq');
    if (btnFecharModal) {
        btnFecharModal.addEventListener('click', fecharModalPreviaEtiquetas);
    }

    const btnModalBaixarPdf = document.getElementById('btn-modal-baixar-pdf');
    if (btnModalBaixarPdf) {
        btnModalBaixarPdf.addEventListener('click', gerarPDFEtiquetas);
    }

    const btnModalImprimir = document.getElementById('btn-modal-imprimir');
    if (btnModalImprimir) {
        btnModalImprimir.addEventListener('click', imprimirEtiquetasDireto);
    }
}

function popularFiltroFamiliasEtiquetas() {
    const kpiTotalCat = document.getElementById('etq-kpi-catalogo-total');
    if (kpiTotalCat && state.produtos && Array.isArray(state.produtos)) {
        kpiTotalCat.innerText = state.produtos.length.toLocaleString('pt-BR');
    }
    const select = document.getElementById('etq-filtro-familia');
    if (!select || !state.produtos || !Array.isArray(state.produtos)) return;

    const valorAtual = select.value;
    const familias = new Set();
    state.produtos.forEach(p => {
        const f = (p.familia || p.descricao_familia || '').trim();
        if (f) familias.add(f);
    });

    const ordenadas = Array.from(familias).sort((a, b) => a.localeCompare(b));
    let html = '<option value="">Todas as Famílias</option>';
    ordenadas.forEach(fam => {
        html += `<option value="${fam}">${fam}</option>`;
    });
    select.innerHTML = html;
    if (valorAtual) select.value = valorAtual;
}

function obterProdutosEtiquetasFiltrados() {
    if (!state.produtos || !Array.isArray(state.produtos)) return [];

    const texto = stateEtiquetas.filtroTexto;
    const fam = stateEtiquetas.filtroFamilia;
    const apenasEstoque = stateEtiquetas.filtroApenasEstoque;
    const local = stateEtiquetas.filtroLocal;

    return state.produtos.filter(p => {
        const sku = String(p.sku || p.codigo || '').trim();
        const nome = String(p.nome || p.descricao || '').trim();
        const codigoBarras = String(p.codigo_barras || p.ean || '').trim();
        const familia = String(p.familia || p.descricao_familia || '').trim();

        // Regra Passo 2: Ignorar descontinuados LV.
        if (sku.toUpperCase().startsWith('LV.') || nome.toUpperCase().startsWith('LV.')) {
            return false;
        }

        if (texto) {
            const bateSku = sku.toLowerCase().includes(texto);
            const bateNome = nome.toLowerCase().includes(texto);
            const bateEan = codigoBarras.toLowerCase().includes(texto);
            if (!bateSku && !bateNome && !bateEan) return false;
        }

        if (fam && familia !== fam) {
            return false;
        }

        const estMatriz = Number(p.matriz ?? p.matriz_fisico ?? p.saldo_matriz ?? p.estoque_fisico ?? 0);
        const estCD = Number(p.cd_sp ?? p.cd_sp_fisico ?? p.saldo_cd_sp ?? p.estoque_cd_sp ?? 0);
        const estTotal = estMatriz + estCD;

        if (apenasEstoque) {
            if (local === 'matriz' && estMatriz <= 0) return false;
            if (local === 'cd_sp' && estCD <= 0) return false;
            if (local === 'todos' && estTotal <= 0) return false;
        }

        return true;
    });
}

function renderizarTabelaEtiquetasEstoque() {
    const tbody = document.getElementById('tabela-etiquetas-corpo');
    const contador = document.getElementById('etq-tabela-contador');
    if (!tbody) return;

    const lista = obterProdutosEtiquetasFiltrados();

    if (contador) {
        contador.innerText = `Mostrando ${lista.length} produto(s)`;
    }

    if (lista.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #94a3b8; padding: 25px;">Nenhum produto encontrado com os filtros selecionados.</td></tr>`;
        return;
    }

    // Renderizar linhas (com limite de 200 para fluidez caso lista muito grande)
    const limite = 200;
    const visiveis = lista.slice(0, limite);

    let html = '';
    visiveis.forEach(p => {
        const sku = String(p.sku || p.codigo || '').trim();
        const nome = String(p.nome || p.descricao || '').trim();
        const familia = String(p.familia || p.descricao_familia || '-').trim();
        const estMatriz = Number(p.matriz ?? p.matriz_fisico ?? p.saldo_matriz ?? p.estoque_fisico ?? 0);
        const estCD = Number(p.cd_sp ?? p.cd_sp_fisico ?? p.saldo_cd_sp ?? p.estoque_cd_sp ?? 0);
        const preco = Number(p.valor_unitario ?? p.preco_venda ?? 0);

        const sel = stateEtiquetas.selecionadosEstoque[sku];
        const isChecked = !!sel;
        const qtdAtual = sel ? sel.qtd : 1;

        html += `
            <tr style="${isChecked ? 'background: rgba(56, 189, 248, 0.08);' : ''}">
                <td style="text-align: center;">
                    <input type="checkbox" 
                           class="etq-row-check" 
                           data-sku="${sku}" 
                           ${isChecked ? 'checked' : ''} 
                           onchange="window.toggleItemEtiquetaEstoque('${sku}', this.checked)"
                           style="transform: scale(1.15); cursor: pointer;">
                </td>
                <td style="font-family: monospace; font-weight: 700; color: #38bdf8;">${sku}</td>
                <td style="font-weight: 600; color: #f8fafc;">${nome}</td>
                <td style="font-size: 0.82rem; color: #94a3b8;">${familia}</td>
                <td style="font-size: 0.85rem;">
                    <span style="color: #10b981; font-weight: 600;">Matriz: ${estMatriz}</span> | 
                    <span style="color: #f59e0b; font-weight: 600;">CD: ${estCD}</span>
                </td>
                <td style="text-align: center;">
                    <input type="number" 
                           min="1" 
                           value="${qtdAtual}" 
                           style="width: 65px; text-align: center; padding: 4px; border-radius: 4px; border: 1px solid #334155; background: #0f172a; color: #fff; font-weight: 700;"
                           onchange="window.alterarQtdEtiquetaEstoque('${sku}', this.value)">
                </td>
                <td style="text-align: center;">
                    <button class="btn-action" style="padding: 4px 10px; font-size: 0.78rem; background: #1e293b; color: #38bdf8; border: 1px solid #38bdf8; border-radius: 4px; cursor: pointer;"
                            onclick="window.previaItemUnico('${sku}')">
                        <i class="fa-solid fa-eye"></i> Ver
                    </button>
                </td>
            </tr>
        `;
    });

    if (lista.length > limite) {
        html += `<tr><td colspan="7" style="text-align: center; color: #eab308; padding: 10px; font-size: 0.82rem;">Exibindo os primeiros ${limite} produtos. Refine sua pesquisa para ver produtos específicos.</td></tr>`;
    }

    tbody.innerHTML = html;
}

window.toggleItemEtiquetaEstoque = function(sku, checked) {
    if (checked) {
        const prod = state.produtos.find(p => String(p.sku || p.codigo || '').trim() === sku);
        if (prod) {
            const inputQtd = document.querySelector(`input[onchange*="'${sku}'"]`);
            const qtd = inputQtd ? parseInt(inputQtd.value, 10) || 1 : 1;
            stateEtiquetas.selecionadosEstoque[sku] = {
                sku: sku,
                codigo: sku,
                nome: prod.nome || prod.descricao || sku,
                codigo_barras: prod.codigo_barras || prod.ean || sku,
                familia: prod.familia || prod.descricao_familia || '',
                preco: Number(prod.preco_venda || prod.valor_unitario || 0),
                qtd: Math.max(1, qtd)
            };
        }
    } else {
        delete stateEtiquetas.selecionadosEstoque[sku];
    }
    atualizarKPIsEtiquetas();
    const tr = window.event && window.event.target ? window.event.target.closest('tr') : null;
    if (tr) {
        tr.style.background = checked ? 'rgba(56, 189, 248, 0.08)' : '';
    }
};

window.alterarQtdEtiquetaEstoque = function(sku, valor) {
    const qtd = Math.max(1, parseInt(valor, 10) || 1);
    if (stateEtiquetas.selecionadosEstoque[sku]) {
        stateEtiquetas.selecionadosEstoque[sku].qtd = qtd;
    } else {
        const check = document.querySelector(`input[data-sku="${sku}"]`);
        if (check) check.checked = true;
        window.toggleItemEtiquetaEstoque(sku, true);
        if (stateEtiquetas.selecionadosEstoque[sku]) {
            stateEtiquetas.selecionadosEstoque[sku].qtd = qtd;
        }
    }
    atualizarKPIsEtiquetas();
};

function selecionarTodosFiltradosEtiquetas() {
    const lista = obterProdutosEtiquetasFiltrados();
    const qtdInput = document.getElementById('etq-qtd-massa');
    const qtdPadrao = qtdInput ? Math.max(1, parseInt(qtdInput.value, 10) || 1) : 1;

    lista.forEach(prod => {
        const sku = String(prod.sku || prod.codigo || '').trim();
        stateEtiquetas.selecionadosEstoque[sku] = {
            sku: sku,
            codigo: sku,
            nome: prod.nome || prod.descricao || sku,
            codigo_barras: prod.codigo_barras || prod.ean || sku,
            familia: prod.familia || prod.descricao_familia || '',
            preco: Number(prod.preco_venda || prod.valor_unitario || 0),
            qtd: qtdPadrao
        };
    });

    renderizarTabelaEtiquetasEstoque();
    atualizarKPIsEtiquetas();
}

function limparSelecaoEtiquetas() {
    stateEtiquetas.selecionadosEstoque = {};
    renderizarTabelaEtiquetasEstoque();
    atualizarKPIsEtiquetas();
}

function aplicarQtdEmMassaEtiquetas() {
    const qtdInput = document.getElementById('etq-qtd-massa');
    const novaQtd = qtdInput ? Math.max(1, parseInt(qtdInput.value, 10) || 1) : 1;

    const chaves = Object.keys(stateEtiquetas.selecionadosEstoque);
    if (chaves.length === 0) {
        alert('Selecione primeiro os produtos que deseja alterar a quantidade.');
        return;
    }

    chaves.forEach(sku => {
        stateEtiquetas.selecionadosEstoque[sku].qtd = novaQtd;
    });

    renderizarTabelaEtiquetasEstoque();
    atualizarKPIsEtiquetas();
}

// Upload e Leitura de NF-e XML
function processarArquivoXML(arquivo) {
    if (!arquivo || !arquivo.name.toLowerCase().endsWith('.xml')) {
        alert('Por favor, selecione um arquivo válido de NF-e com extensão .xml');
        return;
    }

    const leitor = new FileReader();
    leitor.onload = function(e) {
        const conteudo = e.target.result;
        try {
            const parser = new DOMParser();
            const xmlDoc = parser.parseFromString(conteudo, 'text/xml');

            const parseError = xmlDoc.getElementsByTagName('parsererror');
            if (parseError.length > 0) {
                throw new Error('Falha ao processar estrutura do XML da NF-e.');
            }

            const dets = xmlDoc.getElementsByTagName('det');
            if (!dets || dets.length === 0) {
                throw new Error('Nenhum item de produto (<det>) encontrado no arquivo XML.');
            }

            const itensExtraidos = [];
            for (let i = 0; i < dets.length; i++) {
                const det = dets[i];
                const prod = det.getElementsByTagName('prod')[0];
                if (!prod) continue;

                const getTagText = (tag) => {
                    const el = prod.getElementsByTagName(tag)[0];
                    return el ? (el.textContent || '').trim() : '';
                };

                const cProd = getTagText('cProd');
                const xProd = getTagText('xProd');
                const cEAN = getTagText('cEAN');
                const qCom = Math.max(1, Math.round(parseFloat(getTagText('qCom')) || 1));
                const vUnCom = parseFloat(getTagText('vUnCom')) || 0;

                const codigoBarras = (cEAN && cEAN !== 'SEM GTIN' && cEAN.length >= 8) ? cEAN : cProd;

                itensExtraidos.push({
                    id: 'xml_' + (i + 1),
                    sku: cProd,
                    codigo: cProd,
                    nome: xProd,
                    codigo_barras: codigoBarras,
                    qtd: qCom,
                    preco: vUnCom,
                    selecionado: true
                });
            }

            if (itensExtraidos.length === 0) {
                throw new Error('Não foi possível extrair produtos válidos desta NF-e.');
            }

            stateEtiquetas.itensXML = itensExtraidos;
            renderizarTabelaEtiquetasXML(arquivo.name);
            atualizarKPIsEtiquetas();

        } catch (err) {
            console.error('Erro ao ler XML NF-e:', err);
            alert('❌ Erro ao ler XML: ' + err.message);
        }
    };
    leitor.readAsText(arquivo, 'UTF-8');
}

function renderizarTabelaEtiquetasXML(nomeArquivo) {
    const card = document.getElementById('etq-xml-preview-card');
    const tbody = document.getElementById('tabela-etiquetas-xml-corpo');
    const resumo = document.getElementById('etq-xml-resumo-texto');

    if (card) card.style.display = 'block';
    if (resumo) {
        const totalPcs = stateEtiquetas.itensXML.reduce((acc, it) => acc + (it.selecionado ? it.qtd : 0), 0);
        resumo.innerHTML = `NF-e: <strong>${nomeArquivo || 'Arquivo XML'}</strong> | <strong>${stateEtiquetas.itensXML.length}</strong> itens identificados | <strong>${totalPcs}</strong> etiquetas prontas para emissão.`;
    }

    if (!tbody) return;

    let html = '';
    stateEtiquetas.itensXML.forEach((it, idx) => {
        html += `
            <tr style="${it.selecionado ? 'background: rgba(56, 189, 248, 0.08);' : ''}">
                <td style="text-align: center;">
                    <input type="checkbox" 
                           ${it.selecionado ? 'checked' : ''} 
                           onchange="window.toggleItemEtiquetaXML(${idx}, this.checked)"
                           style="transform: scale(1.15); cursor: pointer;">
                </td>
                <td style="font-family: monospace; font-weight: 700; color: #38bdf8;">${it.codigo}</td>
                <td style="font-weight: 600; color: #f8fafc;">${it.nome}</td>
                <td style="font-family: monospace; font-size: 0.85rem; color: #94a3b8;">${it.codigo_barras}</td>
                <td style="text-align: center;">
                    <input type="number" 
                           min="1" 
                           value="${it.qtd}" 
                           style="width: 65px; text-align: center; padding: 4px; border-radius: 4px; border: 1px solid #334155; background: #0f172a; color: #fff; font-weight: 700;"
                           onchange="window.alterarQtdEtiquetaXML(${idx}, this.value)">
                </td>
                <td style="text-align: center;">
                    <button class="btn-action" style="padding: 4px 10px; font-size: 0.78rem; background: #1e293b; color: #38bdf8; border: 1px solid #38bdf8; border-radius: 4px; cursor: pointer;"
                            onclick="window.previaItemXMLUnico(${idx})">
                        <i class="fa-solid fa-eye"></i> Ver
                    </button>
                </td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
}

window.toggleItemEtiquetaXML = function(idx, checked) {
    if (stateEtiquetas.itensXML[idx]) {
        stateEtiquetas.itensXML[idx].selecionado = checked;
        atualizarKPIsEtiquetas();
    }
};

window.alterarQtdEtiquetaXML = function(idx, valor) {
    if (stateEtiquetas.itensXML[idx]) {
        stateEtiquetas.itensXML[idx].qtd = Math.max(1, parseInt(valor, 10) || 1);
        atualizarKPIsEtiquetas();
    }
};

function obterListaEtiquetasParaImpressao() {
    let lista = [];
    if (stateEtiquetas.modo === 'xml') {
        lista = stateEtiquetas.itensXML.filter(it => it.selecionado);
    } else {
        lista = Object.values(stateEtiquetas.selecionadosEstoque);
    }
    return lista;
}

function atualizarKPIsEtiquetas() {
    const kpiItens = document.getElementById('etq-kpi-selecionados');
    const kpiTotalEtiquetas = document.getElementById('etq-kpi-total-etiquetas');

    const lista = obterListaEtiquetasParaImpressao();
    const totalItens = lista.length;
    const totalEtiquetas = lista.reduce((acc, it) => acc + (parseInt(it.qtd, 10) || 1), 0);

    if (kpiItens) kpiItens.innerText = totalItens;
    if (kpiTotalEtiquetas) kpiTotalEtiquetas.innerText = totalEtiquetas;
}

// Modal de Prévia
function abrirPreviaEtiquetas() {
    const lista = obterListaEtiquetasParaImpressao();
    if (lista.length === 0) {
        alert('Selecione ao menos 1 produto ou importe um XML de NF-e para visualizar as etiquetas.');
        return;
    }

    const modal = document.getElementById('modal-previa-etiqueta');
    const container = document.getElementById('modal-previa-etiqueta-conteudo');
    if (!modal || !container) return;

    const totalEtiquetas = lista.reduce((acc, it) => acc + (parseInt(it.qtd, 10) || 1), 0);
    const limitePrevia = 12;
    let exibidas = 0;

    let html = '';
    const itemsBarcodeToRender = [];

    for (let i = 0; i < lista.length; i++) {
        const item = lista[i];
        const qtd = parseInt(item.qtd, 10) || 1;

        for (let q = 0; q < qtd; q++) {
            if (exibidas >= limitePrevia) break;
            const svgId = `etq-preview-svg-${exibidas}`;
            const barcodeVal = item.codigo_barras || item.codigo || item.sku;
            const ehDeposito = stateEtiquetas.tipoEtiqueta === 'DEP_1' || stateEtiquetas.tipoEtiqueta === 'DEP_2';
            const labelDeposito = stateEtiquetas.tipoEtiqueta === 'DEP_1' ? 'DEPÓSITO 1' : 'DEPÓSITO 2';
            const qtdCx = item.qtd_por_caixa || stateEtiquetas.qtdPorCaixa || 50;

            html += `
                <div class="etiqueta-card-preview">
                    <div class="etiqueta-header">
                        <img src="${LOGO_ETIQUETA_BASE64}" class="etiqueta-logo" alt="Logo">
                        <span class="etiqueta-brand-text">${ehDeposito ? `${labelDeposito} • CX ${qtdCx} UN` : 'EDIÇÕES SHALOM'}</span>
                    </div>
                    <div class="etiqueta-body">
                        <div class="etiqueta-descricao" title="${item.nome}">${item.nome}</div>
                        <div class="etiqueta-info-row">
                            <span>REF: <strong>${item.codigo || item.sku}</strong></span>
                            <span>${ehDeposito ? `<strong>CONTÉM: ${qtdCx} UN</strong>` : 'FABRICADO NO BRASIL'}</span>
                        </div>
                    </div>
                    <div class="etiqueta-barcode-container">
                        <svg id="${svgId}"></svg>
                    </div>
                </div>
            `;

            itemsBarcodeToRender.push({ svgId: svgId, valor: barcodeVal });
            exibidas++;
        }
        if (exibidas >= limitePrevia) break;
    }

    if (totalEtiquetas > limitePrevia) {
        html += `
            <div style="grid-column: 1 / -1; text-align: center; color: #94a3b8; padding: 15px; font-size: 0.9rem;">
                <i class="fa-solid fa-circle-info" style="color: #38bdf8;"></i> 
                Exibindo prévia das primeiras <strong>${limitePrevia}</strong> etiquetas de um total de <strong>${totalEtiquetas}</strong>.
            </div>
        `;
    }

    container.innerHTML = html;
    modal.style.display = 'flex';

    setTimeout(() => {
        itemsBarcodeToRender.forEach(item => {
            const el = document.getElementById(item.svgId);
            if (el && typeof JsBarcode === 'function') {
                const valStr = String(item.valor || '').trim();
                const optsBase = { width: 2, height: 44, displayValue: true, fontSize: 11, margin: 8, textMargin: 2 };
                try {
                    if (/^\d{13}$/.test(valStr)) {
                        JsBarcode(el, valStr, { ...optsBase, format: 'EAN13' });
                    } else {
                        JsBarcode(el, valStr, { ...optsBase, format: 'CODE128' });
                    }
                } catch (err) {
                    try {
                        JsBarcode(el, valStr, { ...optsBase, format: 'CODE128' });
                    } catch (e2) {
                        console.warn('Erro ao gerar código de barras para', item.valor, e2);
                    }
                }
            }
        });
    }, 50);
}

window.previaItemUnico = function(sku) {
    const prod = state.produtos.find(p => String(p.sku || p.codigo || '').trim() === sku);
    if (!prod) return;

    stateEtiquetas.selecionadosEstoque[sku] = {
        sku: sku,
        codigo: sku,
        nome: prod.nome || prod.descricao || sku,
        codigo_barras: prod.codigo_barras || prod.ean || sku,
        familia: prod.familia || prod.descricao_familia || '',
        preco: Number(prod.preco_venda || prod.valor_unitario || 0),
        qtd: 1
    };
    stateEtiquetas.modo = 'estoque';
    atualizarKPIsEtiquetas();
    abrirPreviaEtiquetas();
};

window.previaItemXMLUnico = function(idx) {
    if (!stateEtiquetas.itensXML[idx]) return;
    stateEtiquetas.itensXML.forEach((it, i) => {
        it.selecionado = (i === idx);
    });
    stateEtiquetas.modo = 'xml';
    atualizarKPIsEtiquetas();
    renderizarTabelaEtiquetasXML();
    abrirPreviaEtiquetas();
};

function fecharModalPreviaEtiquetas() {
    const modal = document.getElementById('modal-previa-etiqueta');
    if (modal) modal.style.display = 'none';
}

// Geração de PDF Térmico 70mm x 50mm com jsPDF
async function gerarPDFEtiquetas() {
    const lista = obterListaEtiquetasParaImpressao();
    if (lista.length === 0) {
        alert('Selecione ao menos 1 produto ou importe um XML de NF-e para gerar o PDF.');
        return;
    }

    if (!window.jspdf || !window.jspdf.jsPDF) {
        alert('Biblioteca jsPDF não carregada. Verifique a conexão com a internet.');
        return;
    }

    const btnGerarPdf = document.getElementById('btn-etq-gerar-pdf');
    const origHtml = btnGerarPdf ? btnGerarPdf.innerHTML : '';
    if (btnGerarPdf) {
        btnGerarPdf.disabled = true;
        btnGerarPdf.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Gerando PDF...';
    }

    try {
        const { jsPDF } = window.jspdf;
        // 70mm largura x 50mm altura (Landscape)
        const doc = new jsPDF({
            orientation: 'landscape',
            unit: 'mm',
            format: [70, 50]
        });

        const gerarBarcodeDataUrl = (codigo) => {
            const canvas = document.createElement('canvas');
            const valStr = String(codigo || '').trim();
            const opts = {
                width: 4,
                height: 70,
                displayValue: true,
                fontSize: 18,
                margin: 12,
                textMargin: 3
            };
            try {
                if (/^\d{13}$/.test(valStr)) {
                    JsBarcode(canvas, valStr, { ...opts, format: 'EAN13' });
                } else {
                    JsBarcode(canvas, valStr, { ...opts, format: 'CODE128' });
                }
            } catch (eBar) {
                JsBarcode(canvas, valStr, { ...opts, format: 'CODE128' });
            }
            return {
                dataUrl: canvas.toDataURL('image/png'),
                wPx: canvas.width || 1,
                hPx: canvas.height || 1
            };
        };

        let primeiraPagina = true;
        const ehDeposito = stateEtiquetas.tipoEtiqueta === 'DEP_1' || stateEtiquetas.tipoEtiqueta === 'DEP_2';
        const labelDeposito = stateEtiquetas.tipoEtiqueta === 'DEP_1' ? 'DEPÓSITO 1' : 'DEPÓSITO 2';

        for (const item of lista) {
            const qtd = parseInt(item.qtd, 10) || 1;
            const qtdCx = item.qtd_por_caixa || stateEtiquetas.qtdPorCaixa || 50;
            const barcodeVal = item.codigo_barras || item.codigo || item.sku;
            const bcObj = gerarBarcodeDataUrl(barcodeVal);

            for (let q = 0; q < qtd; q++) {
                if (!primeiraPagina) {
                    doc.addPage([70, 50], 'landscape');
                }
                primeiraPagina = false;

                // 1. Borda da etiqueta (2mm de margem)
                doc.setDrawColor(0, 0, 0);
                doc.setLineWidth(0.3);
                doc.rect(2, 2, 66, 46);

                // 2. Linha divisória horizontal
                doc.setLineWidth(0.2);
                doc.line(2, 22.5, 68, 22.5);

                // 3. Logo no topo esquerdo
                try {
                    doc.addImage(LOGO_ETIQUETA_BASE64, 'PNG', 4, 3.5, 14, 14);
                } catch (eLogo) {
                    console.warn('Erro ao inserir logo no PDF', eLogo);
                }

                // 4. Nome / Descrição do Produto (Topo direito) + Tarja Depósito se aplicável
                if (ehDeposito) {
                    doc.setFillColor(15, 23, 42);
                    doc.rect(20, 3.2, 46.5, 5.2, 'F');
                    doc.setTextColor(255, 255, 255);
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(7.2);
                    doc.text(`${labelDeposito}  |  CONTÉM: ${qtdCx} UN`, 21.5, 6.8);
                    doc.setTextColor(0, 0, 0);
                    doc.setFontSize(7.6);
                    const linhasNome = doc.splitTextToSize((item.nome || '').toUpperCase(), 46);
                    doc.text(linhasNome.slice(0, 3), 20, 11.8);
                } else {
                    doc.setTextColor(0, 0, 0);
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(8);
                    const linhasNome = doc.splitTextToSize((item.nome || '').toUpperCase(), 46);
                    doc.text(linhasNome.slice(0, 3), 20, 7.5);
                }

                // 5. Linha de Informações (Abaixo da divisória)
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(7.5);
                doc.text(`REF: ${item.codigo || item.sku}`, 4, 26.2);

                if (ehDeposito) {
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(7.5);
                    doc.text(`PCT/CX: ${qtdCx} UN`, 44, 26.2);
                } else {
                    doc.setFont('helvetica', 'normal');
                    doc.setFontSize(6.8);
                    doc.text('FABRICADO NO BRASIL', 41, 26.2);
                }

                // 6. Código de Barras proporcional (sem distorcer/achatar barras)
                try {
                    const maxW = 62;
                    const maxH = 18.5;
                    const aspect = bcObj.wPx / bcObj.hPx;
                    let wMm = maxH * aspect;
                    let hMm = maxH;
                    if (wMm > maxW) {
                        wMm = maxW;
                        hMm = maxW / aspect;
                    }
                    const xMm = (70 - wMm) / 2;
                    const yMm = 28 + (maxH - hMm) / 2;
                    doc.addImage(bcObj.dataUrl, 'PNG', xMm, yMm, wMm, hMm);
                } catch (eBar) {
                    console.warn('Erro ao inserir código de barras no PDF', eBar);
                }
            }
        }

        const nomeArquivo = stateEtiquetas.modo === 'xml' ? 'etiquetas_nfe_70x50.pdf' : 'etiquetas_estoque_70x50.pdf';
        doc.save(nomeArquivo);

    } catch (err) {
        console.error('Erro ao gerar PDF de etiquetas:', err);
        alert('❌ Falha ao gerar PDF de etiquetas: ' + err.message);
    } finally {
        if (btnGerarPdf) {
            btnGerarPdf.disabled = false;
            btnGerarPdf.innerHTML = origHtml;
        }
    }
}

// Impressão Direta na Impressora Térmica via Navegador
function imprimirEtiquetasDireto() {
    const lista = obterListaEtiquetasParaImpressao();
    if (lista.length === 0) {
        alert('Selecione ao menos 1 produto ou importe um XML de NF-e para imprimir.');
        return;
    }

    let printArea = document.getElementById('area-impressao-etiquetas');
    if (!printArea) {
        printArea = document.createElement('div');
        printArea.id = 'area-impressao-etiquetas';
        document.body.appendChild(printArea);
    }

    printArea.innerHTML = '';
    const itemsBarcodeToRender = [];
    let etiquetaIndex = 0;

    const ehDeposito = stateEtiquetas.tipoEtiqueta === 'DEP_1' || stateEtiquetas.tipoEtiqueta === 'DEP_2';
    const labelDeposito = stateEtiquetas.tipoEtiqueta === 'DEP_1' ? 'DEPÓSITO 1' : 'DEPÓSITO 2';

    lista.forEach(item => {
        const qtd = parseInt(item.qtd, 10) || 1;
        const qtdCx = item.qtd_por_caixa || stateEtiquetas.qtdPorCaixa || 50;
        const barcodeVal = item.codigo_barras || item.codigo || item.sku;

        for (let q = 0; q < qtd; q++) {
            const svgId = `etq-print-svg-${etiquetaIndex}`;
            const div = document.createElement('div');
            div.className = 'etiqueta-print-item';
            div.innerHTML = `
                <div class="etiqueta-header">
                    <img src="${LOGO_ETIQUETA_BASE64}" class="etiqueta-logo" alt="Logo">
                    <span class="etiqueta-brand-text">${ehDeposito ? `${labelDeposito} • CX ${qtdCx} UN` : 'EDIÇÕES SHALOM'}</span>
                </div>
                <div class="etiqueta-body">
                    <div class="etiqueta-descricao">${item.nome}</div>
                    <div class="etiqueta-info-row">
                        <span>REF: <strong>${item.codigo || item.sku}</strong></span>
                        <span>${ehDeposito ? `<strong>CONTÉM: ${qtdCx} UN</strong>` : 'FABRICADO NO BRASIL'}</span>
                    </div>
                </div>
                <div class="etiqueta-barcode-container">
                    <svg id="${svgId}"></svg>
                </div>
            `;
            printArea.appendChild(div);
            itemsBarcodeToRender.push({ svgId: svgId, valor: barcodeVal });
            etiquetaIndex++;
        }
    });

    // Renderizar códigos de barra
    itemsBarcodeToRender.forEach(item => {
        const el = document.getElementById(item.svgId);
        if (el && typeof JsBarcode === 'function') {
            const valStr = String(item.valor || '').trim();
            const optsBase = { width: 2, height: 46, displayValue: true, fontSize: 11, margin: 10, textMargin: 2 };
            try {
                if (/^\d{13}$/.test(valStr)) {
                    JsBarcode(el, valStr, { ...optsBase, format: 'EAN13' });
                } else {
                    JsBarcode(el, valStr, { ...optsBase, format: 'CODE128' });
                }
            } catch (err) {
                try {
                    JsBarcode(el, valStr, { ...optsBase, format: 'CODE128' });
                } catch (e2) {
                    console.warn('Erro ao renderizar código de barras para impressão', e2);
                }
            }
        }
    });

    setTimeout(() => {
        window.print();
    }, 200);
}

// Exportar globalmente
window.carregarModuloEtiquetas = carregarModuloEtiquetas;
window.abrirPreviaEtiquetas = abrirPreviaEtiquetas;
window.fecharModalPreviaEtiquetas = fecharModalPreviaEtiquetas;
window.gerarPDFEtiquetas = gerarPDFEtiquetas;
window.imprimirEtiquetasDireto = imprimirEtiquetasDireto;
window.selecionarTodosFiltradosEtiquetas = selecionarTodosFiltradosEtiquetas;
window.limparSelecaoEtiquetas = limparSelecaoEtiquetas;
window.aplicarQtdEmMassaEtiquetas = aplicarQtdEmMassaEtiquetas;


// =========================================================================
// SISTEMA DE AUTENTICAÇÃO, CONTROLE DE PERMISSÕES & GESTÃO DE USUÁRIOS
// =========================================================================

let usuarioLogado = null;

function verificarAutenticacaoApp() {
    try {
        const salvo = sessionStorage.getItem('drp_usuario_logado') || localStorage.getItem('drp_usuario_logado');
        if (salvo) {
            usuarioLogado = JSON.parse(salvo);
            atualizarInterfaceUsuarioLogado();
            aplicarPermissoesModulos();
            return;
        }
    } catch (e) {
        console.error('Erro ao ler usuário salvo:', e);
    }
    // Não logado: abre modal de login
    abrirModalLoginApp();
}

function abrirModalLoginApp() {
    const modal = document.getElementById('modal-login-app');
    if (modal) {
        modal.style.display = 'flex';
        modal.classList.add('active');
        const loginInp = document.getElementById('login-usuario-input');
        if (loginInp) loginInp.focus();
    }
}

function fecharModalLoginApp() {
    const modal = document.getElementById('modal-login-app');
    if (modal) {
        modal.style.display = 'none';
        modal.classList.remove('active');
    }
}

async function executarLoginApp() {
    const loginInp = document.getElementById('login-usuario-input');
    const senhaInp = document.getElementById('login-senha-input');
    const erroEl = document.getElementById('login-erro-alerta');
    const btn = document.getElementById('btn-entrar-login');

    const login = loginInp ? loginInp.value.trim() : '';
    const senha = senhaInp ? senhaInp.value.trim() : '';

    if (!login || !senha) {
        if (erroEl) {
            erroEl.innerText = 'Preencha o usuário e a senha.';
            erroEl.style.display = 'block';
        }
        return;
    }

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Autenticando...';
    }
    if (erroEl) erroEl.style.display = 'none';

    try {
        const resp = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ login, senha })
        });
        const data = await resp.json();

        if (resp.ok && data.success) {
            usuarioLogado = data.usuario;
            sessionStorage.setItem('drp_usuario_logado', JSON.stringify(usuarioLogado));
            fecharModalLoginApp();
            atualizarInterfaceUsuarioLogado();
            aplicarPermissoesModulos();

            // Se for comercial com acesso apenas ao Módulo 3, abre direto o Módulo 3
            if (usuarioLogado.modulos_permitidos && (usuarioLogado.modulos_permitidos.includes(10) || usuarioLogado.perfil === 'motorista')) {
                window.navegarParaAba('tab-motorista-souza');
                if (typeof carregarEntregasAba10Motorista === 'function') carregarEntregasAba10Motorista();
            } else if (usuarioLogado.modulos_permitidos && usuarioLogado.modulos_permitidos.length === 1 && usuarioLogado.modulos_permitidos[0] === 3) {
                window.navegarParaAba('tab-assinaturas');
            }
        } else {
            if (erroEl) {
                erroEl.innerText = data.message || 'Usuário ou senha incorretos.';
                erroEl.style.display = 'block';
            }
        }
    } catch (e) {
        if (erroEl) {
            erroEl.innerText = 'Erro ao conectar ao servidor: ' + e.message;
            erroEl.style.display = 'block';
        }
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-arrow-right-to-bracket"></i> Entrar no Sistema';
        }
    }
}

function logoutUsuario() {
    if (confirm('Deseja realmente sair do sistema?')) {
        usuarioLogado = null;
        sessionStorage.removeItem('drp_usuario_logado');
        localStorage.removeItem('drp_usuario_logado');
        window.location.reload();
    }
}

function atualizarInterfaceUsuarioLogado() {
    if (!usuarioLogado) return;
    const nomeEl = document.getElementById('user-logged-name');
    const profEl = document.getElementById('user-logged-profile');
    const btnAdmin = document.getElementById('btn-admin-usuarios-modal');

    if (nomeEl) nomeEl.innerText = usuarioLogado.nome || usuarioLogado.login;
    if (profEl) {
        profEl.innerText = usuarioLogado.perfil === 'admin' ? 'Admin' : 'Comercial';
        if (usuarioLogado.perfil === 'admin') {
            profEl.style.background = 'rgba(56, 189, 248, 0.2)';
            profEl.style.color = '#38bdf8';
        } else {
            profEl.style.background = 'rgba(168, 85, 247, 0.2)';
            profEl.style.color = '#d8b4fe';
        }
    }
    // Somente admin pode ver botão de gerenciar usuários
    if (btnAdmin) {
        btnAdmin.style.display = usuarioLogado.perfil === 'admin' ? 'inline-flex' : 'none';
    }
}

function aplicarPermissoesModulos() {
    if (!usuarioLogado) return;
    const modsPermitidos = usuarioLogado.modulos_permitidos || [1, 2, 3, 4];
    const isAdmin = usuarioLogado.perfil === 'admin' || modsPermitidos.includes(1) && modsPermitidos.includes(2) && modsPermitidos.includes(3) && modsPermitidos.includes(4);

    // Mapeamento dos grupos na Sidebar e no Hub
    const modGroupsSidebar = {
        1: document.getElementById('nav-group-modulo-1'),
        2: document.getElementById('nav-group-modulo-2'),
        3: document.getElementById('nav-group-modulo-3'),
        4: document.getElementById('nav-group-modulo-4'),
        5: document.getElementById('nav-group-modulo-5')
    };

    const isMotorista = usuarioLogado.perfil === 'motorista' || modsPermitidos.includes(10);
    const navBtnMotorista = document.getElementById('nav-btn-motorista-souza');

    // Bloqueia ou exibe na Sidebar
    for (let m = 1; m <= 5; m++) {
        const el = modGroupsSidebar[m];
        if (el) {
            if (m === 5) {
                // Módulo 5 liberado para Admin, se o perfil tiver permissão 5 (Gestor de Logística) ou se for Motorista (10)
                el.style.display = (isAdmin || modsPermitidos.includes(5) || isMotorista) ? 'block' : 'none';
            } else {
                el.style.display = (isAdmin || modsPermitidos.includes(m)) && !isMotorista ? 'block' : 'none';
            }
        }
    }

    // Se for motorista exclusivo, exibe apenas o botão 10 na sidebar do Modulo 5
    if (isMotorista && !isAdmin) {
        const group5 = modGroupsSidebar[5];
        if (group5) {
            group5.querySelectorAll('.nav-tab').forEach(btn => {
                if (btn.id === 'nav-btn-motorista-souza' || btn.dataset.tab === 'tab-motorista-souza') {
                    btn.style.display = 'flex';
                } else {
                    btn.style.display = 'none';
                }
            });
            group5.querySelectorAll('.nav-section-title').forEach(t => t.style.display = 'none');
        }
    } else if (navBtnMotorista) {
        navBtnMotorista.style.display = (isAdmin || isMotorista) ? 'flex' : 'none';
    }

    // Bloqueia card do Modulo 5 no Hub para perfis nao-administradores
    const hubTitle5 = document.getElementById('hub-title-modulo-5');
    const hubCard5 = document.getElementById('hub-card-modulo-5');
    if (hubTitle5) { hubTitle5.style.display = isAdmin ? 'flex' : 'none'; }
    if (hubCard5) { hubCard5.style.display = isAdmin ? 'flex' : 'none'; }

    // Se usuário só tem permissão para 1 módulo (ex: vendedora só Módulo 3), redireciona se tentar entrar em outro
    const curTab = document.querySelector('.tab-content.active');
    if (curTab && !isAdmin) {
        const id = curTab.id;
        const modDaAba = (id.includes('correios')) ? 5 :
                         (id.includes('assinaturas') || id === 'tab-combos-kit') ? 3 :
                         (id.includes('consignacao') || id.includes('eventos')) ? 2 :
                         (id.includes('etiquetas')) ? 4 : 1;
        if (!modsPermitidos.includes(modDaAba)) {
            if (modsPermitidos.includes(3)) window.navegarParaAba('tab-assinaturas');
            else if (modsPermitidos.includes(2)) window.navegarParaAba('tab-consignacao');
            else if (modsPermitidos.includes(4)) window.navegarParaAba('tab-etiquetas');
            else window.navegarParaAba('tab-hub');
        }
    }
}

// =========================================================================
// CRUD DE USUÁRIOS (ADMIN)
// =========================================================================

async function abrirModalGestaoUsuarios() {
    const modal = document.getElementById('modal-gestao-usuarios');
    if (modal) {
        modal.style.display = 'flex';
        modal.classList.add('active');
        carregarUsuariosCadastrados();
    }
}

function fecharModalGestaoUsuarios() {
    const modal = document.getElementById('modal-gestao-usuarios');
    if (modal) {
        modal.style.display = 'none';
        modal.classList.remove('active');
    }
}

async function carregarUsuariosCadastrados() {
    const tbody = document.getElementById('tbody-usuarios-cadastrados');
    if (!tbody) return;
    try {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 20px;"><i class="fa-solid fa-spinner fa-spin"></i> Carregando usuários...</td></tr>';
        const resp = await fetch('/api/usuarios');
        const data = await resp.json();

        if (!resp.ok || !data.success) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: #ef4444; padding: 20px;">${data.message || 'Erro ao carregar usuários.'}</td></tr>`;
            return;
        }

        const users = data.usuarios || [];
        if (users.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 20px;">Nenhum usuário cadastrado.</td></tr>';
            return;
        }

        const moduloNomes = { 1: "1. DRP Matriz/CD", 2: "2. Consignação", 3: "3. Assinaturas", 4: "4. Etiquetas" };

        tbody.innerHTML = users.map(u => {
            const mods = String(u.modulos_permitidos || '').split(',').map(m => m.trim()).filter(Boolean);
            const moduloNomes = {
                '1': '1. DRP Matriz',
                '2': '2. Logística',
                '3': '3. Assinaturas',
                '4': '4. Térmicas',
                '5': '📦 5. Gestor Logística',
                '10': '📱 10. Motorista'
            };

            const badgesMods = mods.map(m => {
                const cor = m === '3' ? '#a855f7' : (m === '2' ? '#0284c7' : (m === '4' ? '#38bdf8' : (m === '5' ? '#0ea5e9' : '#10b981')));
                return `<span class="badge" style="background: rgba(255,255,255,0.08); border: 1px solid ${cor}; color: #fff; font-size: 0.72rem; margin-right: 4px; padding: 2px 6px;">${moduloNomes[m] || ('Módulo ' + m)}</span>`;
            }).join(' ');

            return `
                <tr style="border-bottom: 1px solid #1e293b;">
                    <td style="text-align: center; font-weight: bold; color: var(--text-muted);">${u.id}</td>
                    <td style="font-weight: 700; color: #f8fafc;">${u.nome}</td>
                    <td style="color: #38bdf8; font-family: monospace;">${u.login}</td>
                    <td><span class="badge" style="background: ${u.perfil === 'admin' ? 'rgba(56, 189, 248, 0.15)' : 'rgba(168, 85, 247, 0.15)'}; color: ${u.perfil === 'admin' ? '#38bdf8' : '#d8b4fe'};">${u.perfil}</span></td>
                    <td>${badgesMods}</td>
                    <td style="text-align: center;">
                        <button class="btn btn-xs btn-secondary" onclick='editarUsuarioForm(${JSON.stringify(u)})' title="Editar Usuário" style="padding: 4px 8px; margin-right: 4px;">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                        ${u.id === 1 ? '' : `
                        <button class="btn btn-xs" onclick="excluirUsuarioCrud(${u.id}, '${u.login}')" title="Excluir Usuário" style="padding: 4px 8px; background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.3);">
                            <i class="fa-solid fa-trash"></i>
                        </button>`}
                    </td>
                </tr>
            `;
        }).join('');
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: #ef4444; padding: 20px;">Falha de conexão: ${e.message}</td></tr>`;
    }
}

function abrirFormularioNovoUsuario() {
    const container = document.getElementById('form-usuario-container');
    const titulo = document.getElementById('form-usuario-titulo');
    if (!container) return;

    document.getElementById('crud-user-id').value = '';
    document.getElementById('crud-user-nome').value = '';
    document.getElementById('crud-user-login').value = '';
    document.getElementById('crud-user-senha').value = '';
    document.getElementById('crud-user-perfil').value = 'comercial';
    
    // Default: Módulo 3 marcado para comercial
    document.getElementById('chk-mod-1').checked = false;
    document.getElementById('chk-mod-2').checked = false;
    document.getElementById('chk-mod-3').checked = true;
    document.getElementById('chk-mod-4').checked = false;
    const chk5 = document.getElementById('chk-mod-5');
    if (chk5) chk5.checked = false;
    const chk10 = document.getElementById('chk-mod-10');
    if (chk10) chk10.checked = false;

    if (titulo) titulo.innerText = 'Novo Usuário';
    container.style.display = 'block';
}

function editarUsuarioForm(u) {
    const container = document.getElementById('form-usuario-container');
    const titulo = document.getElementById('form-usuario-titulo');
    if (!container) return;

    document.getElementById('crud-user-id').value = u.id;
    document.getElementById('crud-user-nome').value = u.nome;
    document.getElementById('crud-user-login').value = u.login;
    document.getElementById('crud-user-senha').value = ''; // deixa vazio se não for alterar
    document.getElementById('crud-user-perfil').value = u.perfil;

    const mods = String(u.modulos_permitidos || '').split(',').map(m => m.trim());
    document.getElementById('chk-mod-1').checked = mods.includes('1');
    document.getElementById('chk-mod-2').checked = mods.includes('2');
    document.getElementById('chk-mod-3').checked = mods.includes('3');
    document.getElementById('chk-mod-4').checked = mods.includes('4');
    const chk5 = document.getElementById('chk-mod-5');
    if (chk5) chk5.checked = mods.includes('5');
    const chk10 = document.getElementById('chk-mod-10');
    if (chk10) chk10.checked = mods.includes('10');

    if (titulo) titulo.innerText = `Editar Usuário #${u.id} - ${u.nome}`;
    container.style.display = 'block';
}

function fecharFormularioUsuario() {
    const container = document.getElementById('form-usuario-container');
    if (container) container.style.display = 'none';
}

async function salvarUsuarioCrud() {
    const id = document.getElementById('crud-user-id').value;
    const nome = document.getElementById('crud-user-nome').value.trim();
    const login = document.getElementById('crud-user-login').value.trim();
    const senha = document.getElementById('crud-user-senha').value.trim();
    const perfil = document.getElementById('crud-user-perfil').value;

    const mods = [];
    if (document.getElementById('chk-mod-1').checked) mods.push(1);
    if (document.getElementById('chk-mod-2').checked) mods.push(2);
    if (document.getElementById('chk-mod-3').checked) mods.push(3);
    if (document.getElementById('chk-mod-4').checked) mods.push(4);
    if (document.getElementById('chk-mod-5') && document.getElementById('chk-mod-5').checked) mods.push(5);
    if (document.getElementById('chk-mod-10') && document.getElementById('chk-mod-10').checked) mods.push(10);

    if (mods.length === 0) {
        alert('Selecione pelo menos um módulo permitido para este usuário.');
        return;
    }

    try {
        const resp = await fetch('/api/usuarios/salvar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: id ? parseInt(id) : null,
                nome,
                login,
                senha,
                perfil,
                modulos_permitidos: mods.join(',')
            })
        });
        const res = await resp.json();
        if (resp.ok && res.success) {
            alert('✅ ' + (res.message || 'Usuário salvo com sucesso!'));
            fecharFormularioUsuario();
            carregarUsuariosCadastrados();
        } else {
            alert('❌ Erro: ' + (res.message || 'Falha ao salvar usuário.'));
        }
    } catch (e) {
        alert('❌ Erro de conexão: ' + e.message);
    }
}

async function excluirUsuarioCrud(id, login) {
    if (!confirm(`Deseja realmente excluir o usuário '${login}'?`)) return;
    try {
        const resp = await fetch('/api/usuarios/excluir', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id })
        });
        const res = await resp.json();
        if (resp.ok && res.success) {
            alert('✅ ' + (res.message || 'Usuário excluído com sucesso!'));
            carregarUsuariosCadastrados();
        } else {
            alert('❌ ' + (res.message || 'Erro ao excluir usuário.'));
        }
    } catch (e) {
        alert('❌ Erro de conexão: ' + e.message);
    }
}

// =========================================================================
// SUB-ABA 3: CLIENTES VENCENDO E VENCIDOS (WHATSAPP & E-MAIL)
// =========================================================================

let cacheVencimentosAssinaturas = [];

async function carregarVencimentosAssinaturas(filtro = 'todos') {
    const tbody = document.getElementById('tbody-assinaturas-vencimentos');
    const badgeCount = document.getElementById('badge-count-vencendo');
    if (!tbody) return;

    try {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; color: var(--text-muted); padding: 30px;"><i class="fa-solid fa-spinner fa-spin"></i> Consultando clientes vencendo e vencidos...</td></tr>';
        const resp = await fetch(`/api/assinaturas/vencimentos?status=${encodeURIComponent(filtro)}`);
        const data = await resp.json();

        if (!resp.ok || !data.success) {
            tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: #ef4444; padding: 30px;">${data.message || 'Erro ao carregar vencimentos.'}</td></tr>`;
            return;
        }

        const totais = data.totais || {};
        cacheVencimentosAssinaturas = data.assinantes || [];

        // Atualiza KPIs
        const elConclui = document.getElementById('kpi-vencimentos-conclui');
        const elVencendo = document.getElementById('kpi-vencimentos-vencendo');
        const elAtivos = document.getElementById('kpi-vencimentos-ativos');
        const elTotal = document.getElementById('kpi-vencimentos-total');

        if (elConclui) elConclui.innerText = totais.conclui_lote || 0;
        if (elVencendo) elVencendo.innerText = totais.vencendo || 0;
        if (elAtivos) elAtivos.innerText = totais.ativos || 0;
        if (elTotal) elTotal.innerText = totais.total || 0;
        if (badgeCount) badgeCount.innerText = (totais.conclui_lote || 0) + (totais.vencendo || 0);

        renderizarTabelaVencimentos(cacheVencimentosAssinaturas);
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: #ef4444; padding: 30px;">Erro de conexão: ${e.message}</td></tr>`;
    }
}

function filtrarVencimentos(status) {
    const sel = document.getElementById('select-filtro-vencimento');
    if (sel) sel.value = status;
    carregarVencimentosAssinaturas(status);
}

function filtrarTabelaVencimentosLocal() {
    const input = document.getElementById('input-busca-vencimento');
    const termo = input ? input.value.trim().toLowerCase() : '';
    if (!termo) {
        renderizarTabelaVencimentos(cacheVencimentosAssinaturas);
        return;
    }
    const filtrados = cacheVencimentosAssinaturas.filter(c => {
        return (c.cliente || '').toLowerCase().includes(termo) ||
               (c.cpf_cnpj || '').includes(termo) ||
               (c.cidade || '').toLowerCase().includes(termo) ||
               (c.uf || '').toLowerCase().includes(termo);
    });
    renderizarTabelaVencimentos(filtrados);
}

function renderizarTabelaVencimentos(lista) {
    const tbody = document.getElementById('tbody-assinaturas-vencimentos');
    if (!tbody) return;

    if (!lista || lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; color: var(--text-muted); padding: 30px;">Nenhum assinante encontrado para o filtro selecionado.</td></tr>';
        return;
    }

    tbody.innerHTML = lista.map((c, idx) => {
        const badgeColor = c.badge_class === 'danger' ? '#ef4444' : (c.badge_class === 'warning' ? '#f59e0b' : '#10b981');
        const badgeBg = c.badge_class === 'danger' ? 'rgba(239, 68, 68, 0.15)' : (c.badge_class === 'warning' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(16, 185, 129, 0.15)');

        // Botão WhatsApp
        let btnWppHtml = '';
        if (c.link_whatsapp) {
            btnWppHtml = `
                <a href="${c.link_whatsapp}" target="_blank" class="btn btn-xs" style="background: #22c55e; color: #fff; font-weight: 700; padding: 5px 9px; border-radius: 6px; text-decoration: none; display: inline-flex; align-items: center; gap: 5px;" title="Conversar e renovar pelo WhatsApp">
                    <i class="fa-brands fa-whatsapp"></i> WhatsApp
                </a>
            `;
        } else {
            btnWppHtml = `
                <button class="btn btn-xs btn-secondary" onclick="buscarContatoOmieAssinante('${c.cpf_cnpj}')" title="Buscar Telefone no Omie" style="padding: 4px 8px; font-size: 0.75rem;">
                    <i class="fa-solid fa-magnifying-glass"></i> Buscar Omie
                </button>
            `;
        }

        // Botão Email
        let btnEmailHtml = '';
        if (c.email) {
            const subject = encodeURIComponent("Renovação da Assinatura Liturgia Diária Pão da Vida - Edições Shalom");
            const body = encodeURIComponent(`Olá ${c.cliente}!\n\nIdentificamos que seu ciclo da Liturgia Diária está próximo do término. Gostaria de renovar para continuar recebendo todos os meses?\n\nEquipe Edições Shalom`);
            btnEmailHtml = `
                <a href="mailto:${c.email}?subject=${subject}&body=${body}" class="btn btn-xs" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.4); padding: 5px 8px; border-radius: 6px; text-decoration: none; display: inline-flex; align-items: center; gap: 4px;" title="Enviar E-mail de Renovação">
                    <i class="fa-solid fa-envelope"></i> E-mail
                </a>
            `;
        }

        return `
            <tr style="border-bottom: 1px solid #1e293b;">
                <td style="text-align: center; color: var(--text-muted);">${idx + 1}</td>
                <td>
                    <strong style="color: #f8fafc; display: block;">${c.cliente}</strong>
                    <small style="color: var(--text-muted); font-size: 0.75rem;">${c.origem}</small>
                </td>
                <td style="font-family: monospace; color: #94a3b8;">${c.cpf_cnpj}</td>
                <td>${c.cidade || '--'} / <strong style="color: #38bdf8;">${c.uf || '--'}</strong></td>
                <td style="text-align: center; font-weight: 700; color: #fff;">${c.quantidade_assinaturas} un</td>
                <td style="text-align: center;">
                    <span style="color: #a855f7; font-weight: 700;">${c.ciclo_atual_mes || (c.ja_recebidos + c.neste_lote)}</span> / 12
                    <div style="font-size: 0.72rem; color: var(--text-muted);">${c.restantes} restante(s)</div>
                </td>
                <td style="text-align: center;">
                    <span class="badge" style="background: ${badgeBg}; color: ${badgeColor}; border: 1px solid ${badgeColor}; font-size: 0.75rem; padding: 4px 8px; border-radius: 6px;">
                        ${c.status_label}
                    </span>
                </td>
                <td>
                    <div style="display: flex; align-items: center; gap: 6px;">
                        <span id="tel-val-${idx}">${c.telefone || '<em style="color:#64748b;">Sem telefone</em>'}</span>
                        <button class="btn-icon" onclick="editarContatoAssinantePrompt('${c.cpf_cnpj}', '${c.cliente}', '${c.telefone || ''}', '${c.email || ''}')" title="Editar telefone/email" style="background: none; border: none; color: #64748b; cursor: pointer; padding: 2px;">
                            <i class="fa-solid fa-pen-to-square"></i>
                        </button>
                    </div>
                </td>
                <td>
                    <div style="display: flex; align-items: center; gap: 6px;">
                        <span id="email-val-${idx}">${c.email || '<em style="color:#64748b;">Sem e-mail</em>'}</span>
                    </div>
                </td>
                <td style="text-align: center;">
                    <div style="display: flex; gap: 6px; justify-content: center; align-items: center;">
                        ${btnWppHtml}
                        ${btnEmailHtml}
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

async function buscarContatoOmieAssinante(cpf) {
    try {
        const resp = await fetch('/api/assinaturas/buscar_contato_omie', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cpf_cnpj: cpf })
        });
        const data = await resp.json();
        if (resp.ok && data.success && data.contato) {
            const tel = data.contato.telefone || '';
            const email = data.contato.email || '';
            if (tel || email) {
                alert(`✅ Contato localizado no Omie!\nTelefone: ${tel || 'N/A'}\nE-mail: ${email || 'N/A'}`);
                carregarVencimentosAssinaturas(document.getElementById('select-filtro-vencimento')?.value || 'todos');
            } else {
                alert('⚠️ Nenhum cadastro com este CPF/CNPJ retornou telefone/e-mail no Omie.');
            }
        } else {
            alert('⚠️ Não foi possível obter o contato deste cliente no Omie.');
        }
    } catch (e) {
        alert('Erro ao consultar Omie: ' + e.message);
    }
}

async function editarContatoAssinantePrompt(cpf, nome, telAtual, emailAtual) {
    const novoTel = prompt(`Atualizar Telefone / WhatsApp de ${nome}:`, telAtual);
    if (novoTel === null) return;
    const novoEmail = prompt(`Atualizar E-mail de ${nome}:`, emailAtual);
    if (novoEmail === null) return;

    try {
        const resp = await fetch('/api/assinaturas/atualizar_contato', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                cpf_cnpj: cpf,
                nome: nome,
                telefone: novoTel.trim(),
                email: novoEmail.trim()
            })
        });
        const data = await resp.json();
        if (resp.ok && data.success) {
            carregarVencimentosAssinaturas(document.getElementById('select-filtro-vencimento')?.value || 'todos');
        } else {
            alert('Erro ao atualizar: ' + (data.message || 'Falha no servidor'));
        }
    } catch (e) {
        alert('Erro de conexão: ' + e.message);
    }
}

// =========================================================================
// MÓDULO 2: CLONAGEM E CRIAÇÃO DE NOVA REMESSA BASEADA NA ANTERIOR
// =========================================================================
let stateClonagemRemessa = {
    itens: [],
    cliente: null,
    remessaOrigem: null
};

function abrirModalClonarRemessa() {
    if (!stateConsignacao.itensUnificados || stateConsignacao.itensUnificados.length === 0) {
        alert('Nenhum item carregado na conferência atual para clonar.');
        return;
    }

    stateClonagemRemessa.cliente = stateConsignacao.clienteAtual;
    stateClonagemRemessa.remessaOrigem = (stateConsignacao.remessasSelecionadas && stateConsignacao.remessasSelecionadas[0]) || null;
    
    // Clona os itens da conferência para o estado de edição da nova remessa
    stateClonagemRemessa.itens = stateConsignacao.itensUnificados.map(it => {
        // Quantidade vendida que precisa ser reposta para completar a remessa original
        const qtdVendida = parseInt(it.qtd_vendida) || 0;
        const qtdOriginal = parseInt(it.qtd_enviada) || 10;
        const qtdSugerida = qtdOriginal; // Remessa Total para recompletar o saldo

        // Buscar estoque disponível na Matriz no catálogo carregado em state.produtos
        const skuLimpo = String(it.sku || '').trim().toUpperCase();
        const pCat = (state.produtos || []).find(p => String(p.sku || p.codigo || '').trim().toUpperCase() === skuLimpo);
        const estoqueDisp = pCat ? (pCat.matriz_disponivel !== undefined ? pCat.matriz_disponivel : (pCat.matriz || 0)) : 0;

        return {
            sku: String(it.sku || '').trim(),
            codigo_produto: it.codigo_produto || (pCat ? pCat.id_produto : 0),
            descricao: it.descricao || (pCat ? pCat.nome : ''),
            familia: it.familia || (pCat ? pCat.familia : ''),
            preco_unitario: parseFloat(it.preco_unitario) || (pCat ? parseFloat(pCat.valor_unitario || 0) : 0.0),
            quantidade: qtdSugerida,
            qtd_vendida_acerto: qtdVendida,
            qtd_original_remessa: qtdOriginal,
            estoque_matriz: estoqueDisp,
            tipo_item: qtdVendida > 0 ? 'REPOSICAO' : 'MANTER',
            ean: it.ean || it.codigo_barras || (pCat ? (pCat.ean || pCat.codigo_barras) : '')
        };
    });

    const modal = document.getElementById('modal-clonar-remessa');
    if (modal) modal.style.display = 'block';

    renderizarTabelaClonagemRemessa();
    setTimeout(() => {
        const inp = document.getElementById('input-bip-adicionar-clonagem');
        if (inp) inp.focus();
    }, 150);
}

function fecharModalClonarRemessa() {
    const modal = document.getElementById('modal-clonar-remessa');
    if (modal) modal.style.display = 'none';
}

function renderizarTabelaClonagemRemessa() {
    const tbody = document.getElementById('tbody-itens-clonagem-remessa');
    if (!tbody) return;

    if (stateClonagemRemessa.itens.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: #94a3b8; padding: 20px;">Nenhum produto na nova remessa. Adicione novos itens acima ou bipe o leitor.</td></tr>';
        atualizarTotaisClonagemRemessa();
        return;
    }

    tbody.innerHTML = stateClonagemRemessa.itens.map((it, idx) => {
        const subtotal = it.quantidade * it.preco_unitario;
        const estDisp = parseInt(it.estoque_matriz) || 0;
        const temEstoque = estDisp >= it.quantidade;
        
        let badgeTipo = '';
        if (it.tipo_item === 'NOVO') {
            badgeTipo = '<span class="badge" style="background: rgba(14, 165, 233, 0.2); color: #38bdf8; border: 1px solid rgba(14, 165, 233, 0.4); font-size: 0.7rem; padding: 2px 6px;">✨ NOVO ITEM</span>';
        } else if (it.qtd_vendida_acerto > 0) {
            badgeTipo = `<span class="badge" style="background: rgba(245, 158, 11, 0.2); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4); font-size: 0.7rem; padding: 2px 6px;" title="Vendido no acerto: ${it.qtd_vendida_acerto} un">🔄 REPOR (${it.qtd_vendida_acerto} un)</span>`;
        } else {
            badgeTipo = '<span class="badge" style="background: rgba(100, 116, 139, 0.2); color: #94a3b8; font-size: 0.7rem; padding: 2px 6px;">INALTERADO</span>';
        }

        let corEstoque = temEstoque ? '#34d399' : '#f87171';
        let txtEstoque = temEstoque ? `${estDisp} un` : `⚠️ ${estDisp} un (Baixo)`;

        return `
            <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
                <td style="padding: 8px 10px; font-weight: 700; color: #38bdf8;">${it.sku}</td>
                <td style="padding: 8px 10px; color: #e2e8f0;">
                    <div>${it.descricao}</div>
                    ${it.familia ? `<span style="font-size: 0.72rem; color: #94a3b8; text-transform: uppercase;">🏷️ ${it.familia}</span>` : ''}
                </td>
                <td style="padding: 8px 10px; text-align: center;">${badgeTipo}</td>
                <td style="padding: 8px 10px; text-align: center; font-weight: 700; color: ${corEstoque};">
                    ${txtEstoque}
                </td>
                <td style="padding: 8px 10px; text-align: center;">
                    <input type="number" min="1" value="${it.quantidade}" 
                           onchange="atualizarQtdItemClonagem(${idx}, this.value)"
                           style="width: 75px; background: #1e293b; border: 1px solid #475569; color: white; padding: 4px 6px; border-radius: 4px; text-align: center; font-weight: 700;">
                </td>
                <td style="padding: 8px 10px; text-align: right; color: #cbd5e1;">R$ ${it.preco_unitario.toFixed(2).replace('.', ',')}</td>
                <td style="padding: 8px 10px; text-align: right; font-weight: 700; color: #34d399;">R$ ${subtotal.toFixed(2).replace('.', ',')}</td>
                <td style="padding: 8px 10px; text-align: center;">
                    <button type="button" class="btn btn-sm" onclick="removerItemClonagem(${idx})" title="Remover item fora de época ou sazonal" style="background: rgba(239, 68, 68, 0.2); border: 1px solid #ef4444; color: #ef4444; padding: 4px 8px; border-radius: 4px; cursor: pointer;">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join('');

    atualizarTotaisClonagemRemessa();
}

function atualizarQtdItemClonagem(idx, novaQtd) {
    const q = parseInt(novaQtd) || 1;
    if (stateClonagemRemessa.itens[idx]) {
        stateClonagemRemessa.itens[idx].quantidade = Math.max(1, q);
        renderizarTabelaClonagemRemessa();
    }
}

function removerItemClonagem(idx) {
    if (stateClonagemRemessa.itens[idx]) {
        stateClonagemRemessa.itens.splice(idx, 1);
        renderizarTabelaClonagemRemessa();
    }
}

function adicionarItemClonagemManual() {
    const inputTermo = document.getElementById('input-bip-adicionar-clonagem');
    const inputQtd = document.getElementById('input-qtd-adicionar-clonagem');
    const termo = (inputTermo?.value || '').trim().toUpperCase();
    const qtd = parseInt(inputQtd?.value || 10) || 10;

    if (!termo) return;

    const termoSemZero = termo.replace(/^0+/, '');
    const pCat = (state.produtos || []).find(p => {
        const sku = String(p.sku || p.codigo || '').toUpperCase();
        const ean = String(p.ean || p.codigo_barras || '').toUpperCase();
        const pid = String(p.id_produto || '');
        if (sku === termo || ean === termo || pid === termo) return true;
        if (termoSemZero && (sku.replace(/^0+/, '') === termoSemZero || (ean && ean.replace(/^0+/, '') === termoSemZero) || pid === termoSemZero)) return true;
        return false;
    });

    if (!pCat) {
        alert(`Produto "${termo}" não encontrado no catálogo geral.`);
        return;
    }

    const skuFinal = pCat.sku || pCat.codigo;
    // Se o item já estiver na lista, apenas soma a quantidade
    const existente = stateClonagemRemessa.itens.find(it => it.sku === skuFinal);
    const estDisp = pCat ? (pCat.matriz_disponivel !== undefined ? pCat.matriz_disponivel : (pCat.matriz || 0)) : 0;
    if (existente) {
        existente.quantidade += qtd;
        existente.tipo_item = 'NOVO';
    } else {
        stateClonagemRemessa.itens.unshift({
            sku: skuFinal,
            codigo_produto: pCat.id_produto || 0,
            descricao: pCat.nome || pCat.descricao || '',
            familia: pCat.familia || 'DIVERSOS',
            preco_unitario: parseFloat(pCat.valor_unitario) || 0.0,
            quantidade: qtd,
            qtd_vendida_acerto: 0,
            qtd_original_remessa: 0,
            estoque_matriz: estDisp,
            tipo_item: 'NOVO',
            ean: pCat.ean || pCat.codigo_barras || ''
        });
    }

    inputTermo.value = '';
    inputTermo.focus();
    renderizarTabelaClonagemRemessa();
}

function atualizarTotaisClonagemRemessa() {
    let totPecas = 0;
    let totValor = 0;
    stateClonagemRemessa.itens.forEach(it => {
        totPecas += it.quantidade;
        totValor += (it.quantidade * it.preco_unitario);
    });

    const lblPecas = document.getElementById('lbl-total-itens-clonagem');
    const lblVal = document.getElementById('lbl-valor-total-clonagem');
    if (lblPecas) lblPecas.textContent = `${totPecas} peças`;
    if (lblVal) lblVal.textContent = `R$ ${totValor.toFixed(2).replace('.', ',')}`;
}

async function confirmarGeracaoNovaRemessaOmie() {
    if (stateClonagemRemessa.itens.length === 0) {
        alert('A remessa precisa conter ao menos um produto.');
        return;
    }

    const cli = stateClonagemRemessa.cliente || {};
    const codCliente = cli.codigo_cliente || 0;
    const nomeCliente = cli.nome_fantasia || cli.razao_social || 'Consignatário';

    if (!codCliente) {
        alert('Erro: Código do cliente não identificado.');
        return;
    }

    const conf = confirm(`Deseja realmente gerar a Nova Remessa no Omie ERP para "${nomeCliente}" com ${stateClonagemRemessa.itens.length} itens?`);
    if (!conf) return;

    const btn = document.getElementById('btn-confirmar-gerar-nova-remessa');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Gerando Remessa no Omie...';
    }

    try {
        const payload = {
            codigo_cliente_omie: codCliente,
            cliente_nome: nomeCliente,
            itens: stateClonagemRemessa.itens.map(it => ({
                codigo_produto_omie: it.codigo_produto,
                sku: it.sku,
                descricao: it.descricao,
                quantidade: it.quantidade,
                valor_unitario: it.preco_unitario
            }))
        };

        const resp = await fetch('/api/consignacao/gerar_remessa_clonada', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const res = await resp.json();
        if (res.sucesso) {
            alert(`✅ Nova Remessa criada com sucesso no Omie ERP!\nNúmero: ${res.numero_remessa || res.codigo_remessa}\n\nVocê já pode localizá-la na lista de remessas ativas.`);
            fecharModalClonarRemessa();
            if (typeof carregarRemessasConsignacao === 'function') {
                carregarRemessasConsignacao();
            }
        } else {
            alert(`❌ Erro ao criar remessa no Omie: ${res.erro || res.mensagem || 'Falha na API'}`);
        }
    } catch (e) {
        alert('Erro de conexão ao comunicar com o servidor: ' + e.message);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Emitir Nova Remessa no Omie';
        }
    }
}

async function gerarPdfRomaneioNovaRemessa() {
    if (!window.jspdf || !window.jspdf.jsPDF) {
        alert('Biblioteca jsPDF não carregada. Verifique sua conexão.');
        return;
    }

    if (!stateClonagemRemessa.itens || stateClonagemRemessa.itens.length === 0) {
        alert('Nenhum item adicionado para gerar o romaneio.');
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    const cli = stateClonagemRemessa.cliente || stateConsignacao.clienteAtual || {};
    const itens = stateClonagemRemessa.itens;
    const nomeCliente = cli.nome_fantasia || cli.razao_social || 'Consignatário';
    const remOrig = stateClonagemRemessa.remessaOrigem?.numero_remessa || 'Anterior';

    // 1. Cabeçalho
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 32, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(255, 255, 255);
    doc.text("EDIÇÕES SHALOM — ROMANEIO DE REPOSIÇÃO & NOVA REMESSA", 14, 13);

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(148, 163, 184);
    doc.text(`Cliente: ${nomeCliente} | CNPJ/CPF: ${cli.cnpj_cpf || '-'}`, 14, 20);
    doc.text(`Base de Reposição: Remessa #${remOrig} | Data Emissão: ${new Date().toLocaleDateString('pt-BR')}`, 14, 26);

    let y = 38;

    // Resumo dos Itens a Separar
    const itensRepor = itens.filter(x => x.qtd_vendida_acerto > 0);
    const itensNovos = itens.filter(x => x.tipo_item === 'NOVO');
    const totPecas = itens.reduce((acc, it) => acc + it.quantidade, 0);

    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 14, 'F');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.text(`Total da Remessa: ${totPecas} peças  |  Itens a Repor (Venda): ${itensRepor.length}  |  Itens Novos: ${itensNovos.length}`, 18, y + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(`* Itens em destaque indicam peças que saíram na venda e devem ser repostas para completar a remessa total.`, 18, y + 11);

    y += 18;

    // Cabeçalho da Tabela
    const desenharCabecalhoTabela = (curY) => {
        doc.setFillColor(30, 41, 59);
        doc.rect(14, curY, 182, 6.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(255, 255, 255);
        doc.text("SKU", 16, curY + 4.5);
        doc.text("Descrição do Livro / Produto", 38, curY + 4.5);
        doc.text("Status", 108, curY + 4.5, { align: 'center' });
        doc.text("Estoque Matriz", 132, curY + 4.5, { align: 'center' });
        doc.text("Repor", 152, curY + 4.5, { align: 'center' });
        doc.text("Total", 168, curY + 4.5, { align: 'center' });
        doc.text("Visto", 188, curY + 4.5, { align: 'center' });
    };

    desenharCabecalhoTabela(y);
    y += 6.5;

    itens.forEach((it, idx) => {
        if (y > 275) {
            doc.addPage();
            y = 15;
            desenharCabecalhoTabela(y);
            y += 6.5;
        }

        const isRepor = (it.qtd_vendida_acerto > 0);
        const isNovo = (it.tipo_item === 'NOVO');

        // Cores de fundo das linhas: Reposição (amarelo), Novo (azul), Par (cinza claro), Ímpar (branco)
        if (isRepor) {
            doc.setFillColor(254, 243, 199); // Amarelo suave destaque reposição
            doc.rect(14, y, 182, 5.8, 'F');
        } else if (isNovo) {
            doc.setFillColor(224, 242, 254); // Azul suave novos itens
            doc.rect(14, y, 182, 5.8, 'F');
        } else if (idx % 2 === 1) {
            doc.setFillColor(248, 250, 252);
            doc.rect(14, y, 182, 5.8, 'F');
        }

        doc.setFont('helvetica', isRepor ? 'bold' : 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(30, 41, 59);

        // SKU
        doc.text(it.sku || '-', 16, y + 4);

        // Descrição
        const descTrunc = (it.descricao || '').length > 44 ? (it.descricao || '').substring(0, 44) + '...' : (it.descricao || '');
        doc.text(descTrunc, 38, y + 4);

        // Status
        if (isRepor) {
            doc.setTextColor(180, 83, 9);
            doc.text(`REPOR (${it.qtd_vendida_acerto})`, 108, y + 4, { align: 'center' });
        } else if (isNovo) {
            doc.setTextColor(2, 132, 199);
            doc.text("NOVO", 108, y + 4, { align: 'center' });
        } else {
            doc.setTextColor(100, 116, 139);
            doc.text("Manter", 108, y + 4, { align: 'center' });
        }

        // Saldo Matriz
        const estDisp = parseInt(it.estoque_matriz) || 0;
        if (estDisp >= it.quantidade) {
            doc.setTextColor(22, 163, 74);
            doc.text(`${estDisp} un`, 132, y + 4, { align: 'center' });
        } else {
            doc.setTextColor(220, 38, 38);
            doc.text(`${estDisp} un (Baixo)`, 132, y + 4, { align: 'center' });
        }

        // Qtd a Repor
        doc.setTextColor(30, 41, 59);
        doc.setFont('helvetica', isRepor ? 'bold' : 'normal');
        doc.text(isRepor ? String(it.qtd_vendida_acerto) : '-', 152, y + 4, { align: 'center' });

        // Qtd Total Nova Remessa
        doc.setFont('helvetica', 'bold');
        doc.text(String(it.quantidade), 168, y + 4, { align: 'center' });

        // Visto de Separação
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(148, 163, 184);
        doc.text("[   ]", 188, y + 4, { align: 'center' });

        y += 5.8;
    });

    // Rodapé de Conferência
    if (y > 265) {
        doc.addPage();
        y = 15;
    }
    y += 10;
    doc.setDrawColor(203, 213, 225);
    doc.line(14, y, 196, y);
    y += 8;
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text("Separado por: ____________________________     Data: ____/____/2026     Conferido por: ____________________________", 14, y);

    doc.save(`romaneio_reposicao_${(nomeCliente || 'cliente').replace(/[^a-z0-9]/gi, '_')}.pdf`);
}

// Exportações globais
window.gerarPdfRomaneioNovaRemessa = gerarPdfRomaneioNovaRemessa;
window.abrirModalClonarRemessa = abrirModalClonarRemessa;
window.fecharModalClonarRemessa = fecharModalClonarRemessa;
window.renderizarTabelaClonagemRemessa = renderizarTabelaClonagemRemessa;
window.atualizarQtdItemClonagem = atualizarQtdItemClonagem;
window.removerItemClonagem = removerItemClonagem;
window.adicionarItemClonagemManual = adicionarItemClonagemManual;
window.confirmarGeracaoNovaRemessaOmie = confirmarGeracaoNovaRemessaOmie;
window.cotarFreteFrenetParoquia = cotarFreteFrenetParoquia;
window.aplicarFreteParoquia = aplicarFreteParoquia;
window.aplicarFreteParoquiaDetalhado = aplicarFreteParoquiaDetalhado;

window.verificarAutenticacaoApp = verificarAutenticacaoApp;
window.abrirModalLoginApp = abrirModalLoginApp;
window.fecharModalLoginApp = fecharModalLoginApp;
window.executarLoginApp = executarLoginApp;
window.logoutUsuario = logoutUsuario;
window.abrirModalGestaoUsuarios = abrirModalGestaoUsuarios;
window.fecharModalGestaoUsuarios = fecharModalGestaoUsuarios;
window.carregarUsuariosCadastrados = carregarUsuariosCadastrados;
window.abrirFormularioNovoUsuario = abrirFormularioNovoUsuario;
window.editarUsuarioForm = editarUsuarioForm;
window.fecharFormularioUsuario = fecharFormularioUsuario;
window.salvarUsuarioCrud = salvarUsuarioCrud;
window.excluirUsuarioCrud = excluirUsuarioCrud;
window.carregarVencimentosAssinaturas = carregarVencimentosAssinaturas;
window.filtrarVencimentos = filtrarVencimentos;
window.filtrarTabelaVencimentosLocal = filtrarTabelaVencimentosLocal;
window.buscarContatoOmieAssinante = buscarContatoOmieAssinante;
window.editarContatoAssinantePrompt = editarContatoAssinantePrompt;

// =========================================================================
// MÓDULO 2, ABA 4: CONSERTO DE PEDIDO - ITENS EM FALTA
// =========================================================================
const stateConsertoPedido = {
    pedidoAtual: null,
    previaAtual: null,
    ultimoResultado: null,
    ultimoExecCtx: null
};

async function inicializarAbaConsertoPedido() {
    await carregarConfigConsertoPedido();
    await carregarAuditoriaConserto();
}

function toggleConfigConsertoPedido() {
    const el = document.getElementById('cp-config-panel');
    if (el) el.style.display = (el.style.display === 'none' || !el.style.display) ? 'block' : 'none';
}

async function carregarConfigConsertoPedido() {
    try {
        const res = await fetch('/api/conserto_pedido/config');
        const data = await res.json();
        if (data.sucesso && data.config) {
            const c = data.config;
            document.getElementById('cp-cfg-cenario').value = c.codigo_cenario_impostos || '';
            document.getElementById('cp-cfg-cli-nome').value = c.cliente_baixa_nome || 'EDICOES SHALOM';
            document.getElementById('cp-cfg-cli-id').value = c.cliente_baixa_ncodcli || '1854959029';
            document.getElementById('cp-cfg-cfop').value = c.cfop || '5.927';
            document.getElementById('cp-cfg-categ').value = c.categoria || '1.01.01';
            document.getElementById('cp-cfg-val-modo').value = c.valor_unitario_modo || 'preco_cadastro';
            document.getElementById('cp-cfg-prefixo').value = c.prefixo_ccodintrem || 'BXEST';
            document.getElementById('cp-cfg-obs').value = c.texto_obs || 'baixa de estoque, ajuste não temos em estoque';
        }
    } catch (e) { console.warn('Erro ao carregar config conserto:', e); }
}

async function resolverClienteConserto() {
    const nome = document.getElementById('cp-cfg-cli-nome')?.value.trim() || 'EDICOES SHALOM';
    try {
        const res = await fetch('/api/conserto_pedido/config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ resolver_cliente: true, nome_cliente: nome })
        });
        const data = await res.json();
        if (!data.sucesso) throw new Error(data.erro || 'Não encontrado');
        document.getElementById('cp-cfg-cli-id').value = data.cliente.nCodCli;
        document.getElementById('cp-cfg-cli-nome').value = data.cliente.razao_social;
        alert(`Cliente localizado: ${data.cliente.razao_social}`);
    } catch (e) { alert('Erro ao localizar cliente: ' + e.message); }
}

async function salvarConfigConsertoPedido() {
    try {
        const payload = {
            codigo_cenario_impostos: document.getElementById('cp-cfg-cenario').value.trim(),
            cliente_baixa_nome: document.getElementById('cp-cfg-cli-nome').value.trim(),
            cliente_baixa_ncodcli: document.getElementById('cp-cfg-cli-id').value.trim(),
            cfop: document.getElementById('cp-cfg-cfop').value.trim(),
            categoria: document.getElementById('cp-cfg-categ').value.trim(),
            valor_unitario_modo: document.getElementById('cp-cfg-val-modo').value,
            prefixo_ccodintrem: document.getElementById('cp-cfg-prefixo').value.trim(),
            texto_obs: document.getElementById('cp-cfg-obs').value.trim()
        };
        const res = await fetch('/api/conserto_pedido/config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!data.sucesso) throw new Error(data.erro || 'Falha ao salvar');
        alert('Parâmetros salvos com sucesso!');
        document.getElementById('cp-config-panel').style.display = 'none';
    } catch (e) { alert('Erro ao salvar parâmetros: ' + e.message); }
}

function mostrarErroConserto(msg) {
    const box = document.getElementById('cp-erro-box');
    if (!box) return;
    if (!msg) { box.style.display = 'none'; box.innerText = ''; return; }
    box.style.display = 'block';
    box.innerText = '❌ ' + msg;
}

async function consultarPedidoConserto() {
    const num = (document.getElementById('cp-numero-pedido')?.value || '').trim();
    if (!num) { mostrarErroConserto('Informe o número do pedido.'); return; }
    mostrarErroConserto('');
    document.getElementById('cp-previa-panel').style.display = 'none';
    document.getElementById('cp-resultado-panel').style.display = 'none';

    const btn = document.getElementById('btn-cp-buscar');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Buscando...';
    try {
        const res = await fetch(`/api/conserto_pedido/pedido?numero_pedido=${encodeURIComponent(num)}`);
        const data = await res.json();
        if (!res.ok || !data.sucesso) throw new Error(data.erro || 'Erro ao consultar pedido.');
        stateConsertoPedido.pedidoAtual = data.pedido;

        const p = data.pedido;
        document.getElementById('cp-pedido-resumo-inline').innerHTML =
            `<strong>Cliente:</strong> ${p.cliente_nome} &nbsp;|&nbsp; <strong>Atendente:</strong> ${p.vendedor_nome} &nbsp;|&nbsp; <strong>Total:</strong> R$ ${Number(p.total_pedido || 0).toFixed(2).replace('.', ',')}`;

        const tbody = document.getElementById('cp-tbody-itens-pedido');
        tbody.innerHTML = (p.itens || []).map((it, idx) => `
            <tr>
                <td><input type="checkbox" class="cp-chk-falta" data-idx="${idx}" data-sku="${it.codigo_produto}" onchange="toggleLinhaFaltaConserto(${idx})"></td>
                <td><strong>${it.codigo_produto}</strong></td>
                <td>${it.descricao}</td>
                <td style="text-align:right;">${it.quantidade}</td>
                <td style="text-align:right;">
                    <input type="number" min="1" max="${it.quantidade}" step="1" id="cp-falt-${idx}" value="${it.quantidade}" disabled style="width:75px;padding:4px;border-radius:4px;border:1px solid #334155;background:#0f172a;color:#f8fafc;text-align:right;">
                </td>
                <td style="text-align:right;">
                    <input type="number" min="0" max="${it.quantidade}" step="1" id="cp-freal-${idx}" placeholder="-" disabled style="width:75px;padding:4px;border-radius:4px;border:1px solid #334155;background:#0f172a;color:#f8fafc;text-align:right;" oninput="recalcularFaltantePorFisico(${idx}, ${it.quantidade})">
                </td>
                <td style="text-align:center;">
                    <input type="checkbox" id="cp-zerar-${idx}" disabled>
                </td>
            </tr>
        `).join('');
        document.getElementById('cp-itens-selecao-wrap').style.display = 'block';
    } catch (e) {
        document.getElementById('cp-itens-selecao-wrap').style.display = 'none';
        mostrarErroConserto(e.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i> Carregar Pedido';
    }
}

function toggleLinhaFaltaConserto(idx) {
    const chk = document.querySelector(`.cp-chk-falta[data-idx="${idx}"]`);
    const on = chk && chk.checked;
    document.getElementById(`cp-falt-${idx}`).disabled = !on;
    document.getElementById(`cp-freal-${idx}`).disabled = !on;
    document.getElementById(`cp-zerar-${idx}`).disabled = !on;
}

function recalcularFaltantePorFisico(idx, qtdPed) {
    const v = document.getElementById(`cp-freal-${idx}`).value;
    if (v !== '') {
        const fReal = Math.max(0, parseFloat(v) || 0);
        document.getElementById(`cp-falt-${idx}`).value = Math.max(qtdPed - fReal, 0);
    }
}

async function gerarPreviaConserto() {
    if (!stateConsertoPedido.pedidoAtual) return;
    mostrarErroConserto('');
    const chks = Array.from(document.querySelectorAll('.cp-chk-falta:checked'));
    if (!chks.length) { mostrarErroConserto('Selecione pelo menos um item em falta.'); return; }

    const itens_em_falta = chks.map(c => {
        const idx = c.dataset.idx;
        const frealVal = document.getElementById(`cp-freal-${idx}`).value;
        return {
            codigo_produto: c.dataset.sku,
            qtd_faltante: parseFloat(document.getElementById(`cp-falt-${idx}`).value) || 0,
            estoque_fisico_real: frealVal !== '' ? parseFloat(frealVal) : null,
            zerar_excedente: document.getElementById(`cp-zerar-${idx}`).checked
        };
    });

    const acao_remessa = document.getElementById('cp-acao-remessa').value;
    const btn = document.getElementById('btn-cp-previa');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Validando estoque...';
    try {
        const res = await fetch('/api/conserto_pedido/previa', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                numero_pedido: stateConsertoPedido.pedidoAtual.numero_pedido,
                itens_em_falta,
                acao_remessa
            })
        });
        const data = await res.json();
        if (!res.ok || !data.sucesso) throw new Error(data.erro || 'Falha na validação.');

        stateConsertoPedido.previaAtual = data;
        stateConsertoPedido.ultimoExecCtx = data._exec_ctx;
        renderizarPreviaConserto(data);
    } catch (e) {
        mostrarErroConserto(e.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-eye"></i> Validar e Gerar Prévia';
    }
}

function renderizarPreviaConserto(prev) {
    const p = prev.pedido;
    const rem = prev.remessa;
    const avisosHtml = (prev.avisos || []).length
        ? `<div style="padding:10px;border-radius:6px;background:rgba(245,158,11,0.12);border:1px solid #f59e0b;color:#fcd34d;margin-bottom:12px;">${prev.avisos.map(a => `<div>⚠️ ${a}</div>`).join('')}</div>`
        : '';

    const rowsHtml = prev.itens.map(it => `
        <tr>
            <td><strong>${it.codigo}</strong></td>
            <td>${it.descricao}</td>
            <td style="text-align:right;">${it.qtd_pedido}</td>
            <td style="text-align:right;">${it.qtd_faltante}</td>
            <td style="text-align:right;">${it.estoque_fisico_real !== null ? it.estoque_fisico_real : '-'}</td>
            <td style="text-align:right;">${it.saldo_sistema_antes} → <strong>${it.saldo_sistema_depois}</strong></td>
            <td style="text-align:right;">${it.qtd_baixa}</td>
            <td><span class="badge ${it.acao_pedido === 'excluir' ? 'badge-danger' : 'badge-warning'}">${it.acao_pedido === 'excluir' ? 'Excluir do pedido' : `Reduzir para ${it.nova_qtd}`}</span></td>
        </tr>
    `).join('');

    document.getElementById('cp-previa-conteudo').innerHTML = `
        ${avisosHtml}
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(190px,1fr)); gap:10px; margin-bottom:14px; background:#0b1220; padding:12px; border-radius:8px;">
            <div><span style="color:#94a3b8;font-size:0.75rem;">Pedido</span><div style="font-weight:700;">#${p.numero_pedido}</div></div>
            <div><span style="color:#94a3b8;font-size:0.75rem;">Cliente</span><div style="font-weight:600;">${p.cliente_nome}</div></div>
            <div><span style="color:#94a3b8;font-size:0.75rem;">Atendente</span><div style="font-weight:600;">${p.vendedor_nome}</div></div>
            <div><span style="color:#94a3b8;font-size:0.75rem;">Total Antes → Depois (Est.)</span><div style="font-weight:700;color:#38bdf8;">R$ ${Number(p.total_antes).toFixed(2)} → R$ ${Number(p.total_depois_estimado).toFixed(2)}</div></div>
        </div>
        <div style="overflow-x:auto; margin-bottom:14px;">
            <table class="data-table" style="width:100%; font-size:0.83rem;">
                <thead><tr><th>Código</th><th>Produto</th><th style="text-align:right;">Qtd Ped.</th><th style="text-align:right;">Faltante</th><th style="text-align:right;">Físico Real</th><th style="text-align:right;">Saldo Sist.</th><th style="text-align:right;">Qtd Baixa</th><th>Ação Pedido</th></tr></thead>
                <tbody>${rowsHtml}</tbody>
            </table>
        </div>
        <div style="background:#0b1220; padding:12px; border-radius:8px; margin-bottom:14px; font-size:0.83rem;">
            <strong style="color:#38bdf8;">Remessa de Baixa (CFOP ${rem.cfop}):</strong>
            Destinatário: <strong>${rem.destinatario}</strong> | Cenário: <strong>${rem.cenario_impostos}</strong> | Categoria: ${rem.categoria} | Frete: ${rem.frete} | Previsão: ${rem.previsao} | Obs: "${rem.observacao}"
        </div>
        <div>
            <label style="display:block;font-size:0.78rem;color:#94a3b8;margin-bottom:4px;">Prévia do texto para a atendente (editável):</label>
            <textarea id="cp-previa-msg" rows="4" style="width:100%;padding:10px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#f8fafc;font-size:0.85rem;">${prev.mensagem_sugerida}</textarea>
        </div>
    `;
    document.getElementById('cp-previa-panel').style.display = 'block';
}

function cancelarPreviaConserto() {
    document.getElementById('cp-previa-panel').style.display = 'none';
}

async function executarConsertoPedido(acaoRemessa, opcoes = {}) {
    if (!stateConsertoPedido.previaAtual) return;
    if (acaoRemessa === 'concluir' && !confirm('ATENÇÃO: Esta ação ajustará o pedido e EMITIRÁ a NF-e da remessa na SEFAZ. Deseja prosseguir?')) {
        return;
    }
    mostrarErroConserto('');
    const btnG = document.getElementById('btn-cp-exec-gravar');
    const btnC = document.getElementById('btn-cp-exec-concluir');
    if (btnG) btnG.disabled = true;
    if (btnC) btnC.disabled = true;

    try {
        const res = await fetch('/api/conserto_pedido/executar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                confirmado: true,
                acao_remessa: acaoRemessa,
                _exec_ctx: stateConsertoPedido.ultimoExecCtx,
                pular_passo1: !!opcoes.pular_passo1,
                ccod_int_rem_anterior: opcoes.ccod_int_rem_anterior || '',
                usuario: (window.currentUser && window.currentUser.nome) || 'admin'
            })
        });
        const data = await res.json();
        stateConsertoPedido.ultimoResultado = data;
        document.getElementById('cp-previa-panel').style.display = 'none';
        renderizarResultadoConserto(data, acaoRemessa);
        await carregarAuditoriaConserto();
    } catch (e) {
        mostrarErroConserto(e.message);
    } finally {
        if (btnG) btnG.disabled = false;
        if (btnC) btnC.disabled = false;
    }
}

function renderizarResultadoConserto(data, acaoRemessa) {
    const panel = document.getElementById('cp-resultado-panel');
    panel.style.display = 'block';
    panel.style.borderColor = data.sucesso ? '#10b981' : '#ef4444';

    const passosHtml = (data.passos || []).map(p => {
        const cor = p.status === 'ok' ? '#10b981' : (p.status === 'pulado' ? '#94a3b8' : '#ef4444');
        return `<div style="margin-bottom:6px; color:${cor};"><strong>Passo ${p.passo} (${p.nome}):</strong> ${p.status.toUpperCase()} ${p.erro ? '— ' + p.erro : ''}</div>`;
    }).join('');

    if (!data.sucesso) {
        const retryBtn = data.passo1_ok
            ? `<button class="btn btn-warning" style="margin-top:10px;" onclick="executarConsertoPedido('${acaoRemessa}', { pular_passo1: true })"><i class="fa-solid fa-rotate-right"></i> Tentar a remessa novamente (sem refazer o pedido)</button>`
            : '';
        document.getElementById('cp-resultado-conteudo').innerHTML = `
            <h4 style="color:#f87171;margin-bottom:10px;"><i class="fa-solid fa-triangle-exclamation"></i> Execução interrompida</h4>
            ${passosHtml}
            <div style="margin-top:8px;color:#fca5a5;">${data.mensagem || data.erro || ''}</div>
            ${retryBtn}
        `;
        return;
    }

    const rem = data.remessa || {};
    document.getElementById('cp-resultado-conteudo').innerHTML = `
        <h4 style="color:#34d399;margin-bottom:10px;"><i class="fa-solid fa-circle-check"></i> Conserto concluído com sucesso!</h4>
        ${passosHtml}
        <div style="margin:12px 0; padding:12px; background:#0b1220; border-radius:8px; font-size:0.86rem;">
            <strong>Pedido #${data.numero_pedido}:</strong> Total R$ ${Number(data.total_antes).toFixed(2)} → <strong>R$ ${Number(data.total_depois).toFixed(2)}</strong><br>
            <strong>Remessa:</strong> ${rem.numero_remessa || '-'} (${rem.situacao_remessa || '-'}) ${rem.nfe_status ? '| NF-e: ' + rem.nfe_status : ''}
        </div>
        <div>
            <label style="display:block;font-size:0.78rem;color:#94a3b8;margin-bottom:4px;">Texto para a atendente (${data.vendedor_nome}):</label>
            <textarea id="cp-msg-final" rows="5" style="width:100%;padding:10px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#f8fafc;font-size:0.86rem;">${data.mensagem_atendente || ''}</textarea>
            <div style="margin-top:10px; display:flex; gap:10px; flex-wrap:wrap;">
                <button class="btn btn-secondary" onclick="copiarMsgConserto()"><i class="fa-solid fa-copy"></i> Copiar Texto</button>
                <button class="btn btn-success" onclick="enviarMsgConserto('whatsapp')"><i class="fa-brands fa-whatsapp"></i> Enviar WhatsApp</button>
                <button class="btn btn-primary" onclick="enviarMsgConserto('email', '${data.vendedor_email || ''}')"><i class="fa-solid fa-envelope"></i> Enviar E-mail (${data.vendedor_email || 'informar'})</button>
            </div>
        </div>
    `;
}

function copiarMsgConserto() {
    const txt = document.getElementById('cp-msg-final')?.value || '';
    navigator.clipboard.writeText(txt);
    alert('Texto copiado!');
}

async function enviarMsgConserto(canal, emailPadrao = '') {
    const texto = document.getElementById('cp-msg-final')?.value || '';
    const audId = stateConsertoPedido.ultimoResultado?.auditoria_id || 0;
    const numPed = stateConsertoPedido.ultimoResultado?.numero_pedido || '';
    let emailDest = emailPadrao;
    if (canal === 'email' && !emailDest) {
        emailDest = prompt('Informe o e-mail da atendente:') || '';
        if (!emailDest) return;
    }
    if (canal === 'whatsapp') {
        window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank');
    }
    try {
        const res = await fetch('/api/conserto_pedido/mensagem', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ auditoria_id: audId, mensagem_texto: texto, canal, email_destino: emailDest, numero_pedido: numPed })
        });
        const data = await res.json();
        if (!data.sucesso) throw new Error(data.erro || 'Erro ao registrar envio');
        if (canal === 'email') alert('E-mail enviado para ' + emailDest);
        await carregarAuditoriaConserto();
    } catch (e) { alert('Aviso: ' + e.message); }
}

async function carregarAuditoriaConserto() {
    const tbody = document.getElementById('cp-tbody-auditoria');
    if (!tbody) return;
    try {
        const res = await fetch('/api/conserto_pedido/auditoria');
        const data = await res.json();
        const regs = data.registros || [];
        if (!regs.length) {
            tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Nenhum conserto registrado ainda.</td></tr>';
            return;
        }
        tbody.innerHTML = regs.map(r => `
            <tr>
                <td>${r.criado_em || '-'}</td>
                <td><strong>#${r.numero_pedido}</strong></td>
                <td>${r.cliente_nome || '-'}</td>
                <td>${r.vendedor_nome || '-'}</td>
                <td>R$ ${Number(r.total_antes || 0).toFixed(2)} → R$ ${Number(r.total_depois || 0).toFixed(2)}</td>
                <td>${r.numero_remessa || '-'} (${r.situacao_remessa || '-'})</td>
                <td>${r.mensagem_canal || '-'}</td>
            </tr>
        `).join('');
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-state" style="color:#ef4444;">Erro ao carregar auditoria.</td></tr>`;
    }
}

window.inicializarAbaConsertoPedido = inicializarAbaConsertoPedido;
window.toggleConfigConsertoPedido = toggleConfigConsertoPedido;
window.resolverClienteConserto = resolverClienteConserto;
window.salvarConfigConsertoPedido = salvarConfigConsertoPedido;
window.consultarPedidoConserto = consultarPedidoConserto;
window.toggleLinhaFaltaConserto = toggleLinhaFaltaConserto;
window.recalcularFaltantePorFisico = recalcularFaltantePorFisico;
window.gerarPreviaConserto = gerarPreviaConserto;
window.cancelarPreviaConserto = cancelarPreviaConserto;
window.executarConsertoPedido = executarConsertoPedido;
window.copiarMsgConserto = copiarMsgConserto;
window.enviarMsgConserto = enviarMsgConserto;
window.carregarAuditoriaConserto = carregarAuditoriaConserto;
