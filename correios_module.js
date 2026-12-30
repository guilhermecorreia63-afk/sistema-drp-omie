// Garante definicao global de mostrarToast caso app.js ainda nao tenha carregado
if (typeof window.mostrarToast !== 'function') {
  window.mostrarToast = function(msg, tipo) {
    if (typeof mostrarToast === 'function') {
      try { return mostrarToast(msg, tipo); } catch(e) {}
    }
    console.log('[' + (tipo || 'info') + '] ' + msg);
  };
}

// ==========================================================================
// SERVIÇO GLOBAL DE VALIDAÇÃO DE CEP DOS CORREIOS
// ==========================================================================
async function validarCepCorreios(cep) {
  const limpo = String(cep || '').replace(/\D/g, '');
  if (limpo.length !== 8) {
    return { valido: false, mensagem: 'CEP deve conter 8 dígitos numéricos.' };
  }
  try {
    const res = await fetch(`/api/correios/validar_cep?cep=${limpo}`);
    const data = await safeFetchJson(res);
    return data;
  } catch (err) {
    console.error('Erro ao consultar CEP:', err);
    return { valido: false, mensagem: 'Erro de conexão ao validar CEP.' };
  }
}
window.validarCepCorreios = validarCepCorreios;

function vincularAutoBuscaCep(inputId, camposMap = {}) {
  const el = document.getElementById(inputId);
  if (!el || el._hasCepListener) return;
  el._hasCepListener = true;

  el.addEventListener('blur', async () => {
    const raw = el.value.trim();
    const limpo = raw.replace(/\D/g, '');
    if (limpo.length === 8) {
      const resp = await validarCepCorreios(limpo);
      if (resp && resp.valido) {
        if (camposMap.logradouro && document.getElementById(camposMap.logradouro)) {
          document.getElementById(camposMap.logradouro).value = resp.logradouro || '';
        }
        if (camposMap.bairro && document.getElementById(camposMap.bairro)) {
          document.getElementById(camposMap.bairro).value = resp.bairro || '';
        }
        if (camposMap.cidade && document.getElementById(camposMap.cidade)) {
          document.getElementById(camposMap.cidade).value = resp.cidade || '';
        }
        if (camposMap.uf && document.getElementById(camposMap.uf)) {
          document.getElementById(camposMap.uf).value = resp.uf || '';
        }
        if (camposMap.complemento && document.getElementById(camposMap.complemento) && resp.complemento) {
          document.getElementById(camposMap.complemento).value = resp.complemento;
        }
        if (typeof window.mostrarToast === 'function') {
          window.mostrarToast(`✅ CEP ${resp.cep} validado (${resp.cidade}/${resp.uf})`, 'sucesso');
        }
      } else {
        if (typeof window.mostrarToast === 'function') {
          window.mostrarToast(`⚠️ CEP ${raw}: ${resp?.mensagem || 'não localizado'}`, 'erro');
        }
      }
    }
  });
}
window.vincularAutoBuscaCep = vincularAutoBuscaCep;
function sanitizeWinAnsi(str) {
  if (!str) return "";
  let s = String(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove acentos decompostos se houver
    .replace(/[\u2600-\u26FF]/g, "!") // Converte qualquer simbolo tipo aviso/triangulo (U+26A0, etc) para !
    .replace(/[\u2700-\u27BF]/g, "*") // Dingbats
    .replace(/\uFE0F/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, "-")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ""); // Remove emojis 4-bytes

  // Blindagem definitiva para fonte WinAnsi (Helvetica/StandardFonts): aceita apenas caracteres validos da tabela WinAnsi
  return s.replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

// Helper para quebra de linhas automática no PDF
function splitTextIntoLines(text, font, fontSize, maxWidth) {
  if (!text) return [];
  const sanitized = sanitizeWinAnsi(text);
  const words = sanitized.replace(/\r\n/g, "\n").split(/\s+/);
  const lines = [];
  let currentLine = "";

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    try {
      const width = font.widthOfTextAtSize(candidate, fontSize);
      if (width <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) lines.push(currentLine);
        currentLine = word;
      }
    } catch (e) {
      currentLine = candidate;
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines;
}

// 🚚 GERADOR DE RÓTULO TÉRMICO DEDICADO - ENTREGA PRÓPRIA (SOUZA - FORTALEZA / RMF)
async function gerarRotuloSouzaLocalPdf(item) {
  const { PDFDocument, rgb, StandardFonts } = PDFLib;
  const pdfDoc = await PDFDocument.create();

  const W = 283.46; // 100mm térmico (72 pt/in = 28.346 pt/cm)
  const H = 396.85; // 140mm térmico

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const ped = item.dadosPedido || {};
  const destInfo = ped.destinatario || {};
  const enderInfo = destInfo.endereco || {};

  const destNome = (item.destinatario || destInfo.nome || "CLIENTE").toUpperCase();
  const destDoc = (destInfo.cpfCnpj || ped.cpf_cnpj_destinatario || item.cpf_cnpj || "").trim();
  const destLog = (enderInfo.logradouro || ped.logradouro || item.logradouro || "Rua").toUpperCase();
  const destNum = (enderInfo.numero || ped.numero || item.numero || "S/N").toUpperCase();
  const destCompl = (enderInfo.complemento || ped.complemento || item.complemento || "").toUpperCase();
  const destBairro = (enderInfo.bairro || ped.bairro || item.bairro || "").toUpperCase();
  const destCidade = (enderInfo.cidade || ped.cidade || item.cidade || "FORTALEZA").toUpperCase();
  const destUf = (enderInfo.uf || ped.uf || item.uf || "CE").toUpperCase();

  const destCepRaw = (enderInfo.cep || ped.cep || item.cep || "").replace(/\D/g, "");
  const destCep = destCepRaw.padStart(8, "0").substring(0, 8);
  const cepFmt = destCep.length === 8 ? `${destCep.substring(0,5)}-${destCep.substring(5)}` : destCep;

  const numPedido = ped.numero_pedido || item.pedido || "S/N";
  const numNf = item.nf || ped.numero_nf || "";
  const sroCode = (item.objeto || item.codigo_objeto || `SZ${String(numPedido).replace(/\D/g, '')}BR`).toUpperCase();
  const obsEntrega = (item.obs_entrega || ped.obs_entrega || ped.obs_venda || "").trim();

  const servStr = (item.servico || ped.forma_envio || ped.servico || "").toUpperCase();
  const transpStr = (ped.transportadora_normalizada || "").toUpperCase();
  const isTranslatino = servStr.includes("TRANSLATINO") || transpStr.includes("TRANSLATINO") || (ped.observacoes || "").toUpperCase().includes("TRANSLATINO") || obsEntrega.toUpperCase().includes("TRANSLATINO");

  // Identificar total de volumes informado (1 código SRO para N etiquetas térmicas)
  let totalVolumes = Math.max(1, parseInt(item.volumes || ped.qtd_etiquetas || ped.volumes || 1, 10) || 1);
  if (totalVolumes === 1 && obsEntrega) {
    const mVol = obsEntrega.match(/\[(\d+)\s+Volumes/i) || obsEntrega.match(/Vol\.\s*\d+\/(\d+)/i);
    if (mVol && mVol[1]) totalVolumes = Math.max(1, parseInt(mVol[1], 10) || 1);
  }

  const desenharPaginaVolume = async (volAtual, totalVols) => {
    const page = pdfDoc.addPage([W, H]);

    const drawText = (text, options) => {
      const ptX = options.x;
      const ptY = H - options.yTop - (options.size || 8);
      page.drawText(sanitizeWinAnsi(text), { ...options, x: ptX, y: ptY });
    };

    const drawRect = (options) => {
      const ptX = options.x;
      const ptW = options.w;
      const ptH = options.h;
      const ptY = H - options.yTop - ptH;
      page.drawRectangle({
        x: ptX,
        y: ptY,
        width: ptW,
        height: ptH,
        color: options.color,
        borderColor: options.borderColor,
        borderWidth: options.borderWidth || 0
      });
    };

    const drawLine = (x1, yTop1, x2, yTop2, thickness = 0.6, color = rgb(0.1, 0.1, 0.1)) => {
      page.drawLine({
        start: { x: x1, y: H - yTop1 },
        end: { x: x2, y: yTop2 === yTop1 ? H - yTop1 : H - yTop2 },
        thickness: thickness,
        color: color
      });
    };

    const drawBarcode = async (options, x, yTop, w, h) => {
      try {
        const canvas = document.createElement("canvas");
        bwipjs.toCanvas(canvas, options);
        const pngUrl = canvas.toDataURL("image/png");
        const pngImageBytes = await fetch(pngUrl).then(res => res.arrayBuffer());
        const pngImage = await pdfDoc.embedPng(pngImageBytes);
        page.drawImage(pngImage, { x: x, y: H - yTop - h, width: w, height: h });
      } catch (eBar) {
        console.error("Erro ao gerar barcode bwipjs (Souza):", eBar);
      }
    };

    // Borda Externa Térmica 100x140
    drawRect({ x: 8, yTop: 8, w: W - 16, h: H - 16, borderColor: rgb(0,0,0), borderWidth: 1.2 });

    // 1. CABEÇALHO
    drawRect({ x: 8, yTop: 8, w: W - 16, h: 36, color: rgb(0.08, 0.12, 0.20) });
    drawText("COMUNIDADE CATOLICA SHALOM", { x: 16, yTop: 14, size: 9.5, font: fontBold, color: rgb(1,1,1) });
    if (isTranslatino) {
      drawText("TRANSLATINO  (REDESPACHO VIA SOUZA)", { x: 16, yTop: 26, size: 8.5, font: fontBold, color: rgb(0.22, 0.74, 0.97) });
    } else {
      drawText("ENTREGA LOCAL  -  ROBERTO SOUZA", { x: 16, yTop: 26, size: 8.5, font: fontBold, color: rgb(0.22, 0.74, 0.97) });
    }

    // 2. PEDIDO & NOTA FISCAL & VOLUME
    drawRect({ x: 8, yTop: 44, w: W - 16, h: 22, color: rgb(0.94, 0.96, 0.98) });
    drawLine(8, 66, W - 8, 66, 0.8);
    drawText(`PED: #${numPedido}`, { x: 14, yTop: 51, size: 8.8, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
    drawText(`NF: ${numNf ? numNf : 'S/N'}`, { x: 105, yTop: 51, size: 8.8, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
    drawText(`VOL: ${volAtual}/${totalVols}`, { x: 200, yTop: 51, size: 9.5, font: fontBold, color: rgb(0.8, 0.1, 0.1) });

    // 3. CÓDIGO DE RASTREIO BIPÁVEL (CODE 128) - MESMO CÓDIGO PARA TODOS OS VOLUMES DO PEDIDO
    drawText("RASTREIO / BIPAGEM MOTORISTA:", { x: 16, yTop: 72, size: 7.5, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    if (sroCode) {
      await drawBarcode({
        bcid: 'code128',
        text: sroCode,
        scale: 3,
        height: 16,
        includetext: false
      }, 16, 82, W - 32, 42);
    }
    drawText(sroCode, { x: 75, yTop: 128, size: 11.5, font: fontBold, color: rgb(0, 0, 0) });
    drawLine(8, 142, W - 8, 142, 0.8);

    // 4. DESTINATÁRIO
    drawRect({ x: 8, yTop: 142, w: W - 16, h: 16, color: rgb(0.12, 0.16, 0.24) });
    drawText(isTranslatino ? "DESTINO: TRANSLATINO (REDESPACHO)" : "DESTINATARIO (ENTREGA)", { x: 16, yTop: 146, size: 8, font: fontBold, color: rgb(1,1,1) });

    drawText(destNome.substring(0, 38), { x: 16, yTop: 164, size: 9, font: fontBold });
    if (destDoc) {
      drawText(`CPF/CNPJ: ${destDoc}`, { x: 16, yTop: 175, size: 7.2, font: fontReg, color: rgb(0.25, 0.25, 0.25) });
    }

    // Endereço de Entrega
    const linhaEnd = `${destLog}, ${destNum}${destCompl ? ' - ' + destCompl : ''}`;
    drawText(linhaEnd.substring(0, 48), { x: 16, yTop: 188, size: 8.5, font: fontBold });
    drawText(`BAIRRO: ${destBairro}`, { x: 16, yTop: 199, size: 8, font: fontReg });
    drawText(`${destCidade} - ${destUf}  |  CEP: ${cepFmt}`, { x: 16, yTop: 210, size: 8.5, font: fontBold });

    const foneDest = item.telefone || destInfo.telefone || destInfo.celular || ped.telefone_destinatario || "";
    if (foneDest) {
      drawText(`CONTATO: ${foneDest}`, { x: 16, yTop: 221, size: 7.5, font: fontBold, color: rgb(0.1, 0.3, 0.7) });
    }

    // 5. BOX DE CANHOTO / ASSINATURA DE RECEBIMENTO
    drawLine(8, 233, W - 8, 233, 0.8);
    drawText("CANHOTO DE ENTREGA / RECEBIMENTO:", { x: 16, yTop: 238, size: 7, font: fontBold });
    
    drawText("RECEBEDOR:", { x: 16, yTop: 250, size: 6.5, font: fontBold });
    drawLine(65, 256, W - 16, 256, 0.5);

    drawText("DOC / RG:", { x: 16, yTop: 264, size: 6.5, font: fontBold });
    drawLine(60, 270, 160, 270, 0.5);
    drawText("DATA:", { x: 170, yTop: 264, size: 6.5, font: fontBold });
    drawLine(195, 270, W - 16, 270, 0.5);

    drawText("ASSINATURA:", { x: 16, yTop: 278, size: 6.5, font: fontBold });
    drawLine(72, 286, W - 16, 286, 0.5);

    // 6. REMETENTE
    drawLine(8, 296, W - 8, 296, 0.8);
    drawText("REMETENTE: COMUNIDADE CATOLICA SHALOM - DIACONIA", { x: 16, yTop: 302, size: 7, font: fontBold });
    drawText("Estrada do Aquiraz, 501 - CE 040 KM 16 - Aquiraz/CE | CEP: 61700-000", { x: 16, yTop: 311, size: 6.2, font: fontReg });
    drawText("CNPJ: 07.044.456/0003-64 | Telefone: (85) 3218-7800", { x: 16, yTop: 320, size: 6.2, font: fontReg });

    // 7. RODAPÉ DE OBSERVAÇÃO
    drawLine(8, 330, W - 8, 330, 0.8);
    drawRect({ x: 8, yTop: 330, w: W - 16, h: H - 338, color: obsEntrega ? rgb(0.99, 0.95, 0.88) : rgb(0.96, 0.97, 0.98) });
    if (obsEntrega) {
      drawText("! ATENCAO: POSSUI OBSERVACOES ESPECIAIS (VER SLIP)", { x: 14, yTop: 338, size: 6.8, font: fontBold, color: rgb(0.8, 0.2, 0) });
      drawText(obsEntrega.substring(0, 52), { x: 14, yTop: 349, size: 6.5, font: fontReg });
    } else if (isTranslatino) {
      drawText(`REDESPACHO TRANSLATINO: ${totalVols} VOLUME(S) LEVADOS POR SOUZA`, { x: 14, yTop: 342, size: 6.5, font: fontBold, color: rgb(0.08, 0.4, 0.6) });
    } else {
      drawText(`ENTREGA SOUZA - VOLUME ${volAtual} DE ${totalVols} - CONFERIR NF NO ATO`, { x: 14, yTop: 342, size: 6.8, font: fontBold, color: rgb(0.2, 0.2, 0.2) });
    }
  };

  // Gerar cada volume solicitado
  for (let v = 1; v <= totalVolumes; v++) {
    await desenharPaginaVolume(v, totalVolumes);
  }

  // =========================================================================
  // PÁGINA 2: ETIQUETA / SLIP DE OBSERVAÇÕES E RESTRIÇÕES DE ENTREGA (SOUZA)
  // =========================================================================
  if (obsEntrega) {
    const page2 = pdfDoc.addPage([W, H]);

    const drawText2 = (text, options) => {
      const ptX = options.x;
      const ptY = H - options.yTop - (options.size || 8);
      page2.drawText(sanitizeWinAnsi(text), { ...options, x: ptX, y: ptY });
    };

    const drawRect2 = (options) => {
      const ptX = options.x;
      const ptW = options.w;
      const ptH = options.h;
      const ptY = H - options.yTop - ptH;
      page2.drawRectangle({
        x: ptX,
        y: ptY,
        width: ptW,
        height: ptH,
        color: options.color,
        borderColor: options.borderColor,
        borderWidth: options.borderWidth || 0
      });
    };

    const drawLine2 = (x1, yTop1, x2, yTop2, thickness = 0.6, color = rgb(0.1, 0.1, 0.1)) => {
      page2.drawLine({
        start: { x: x1, y: H - yTop1 },
        end: { x: x2, y: yTop2 === yTop1 ? H - yTop1 : H - yTop2 },
        thickness: thickness,
        color: color
      });
    };

    // Borda Externa Página 2
    drawRect2({ x: 8, yTop: 8, w: W - 16, h: H - 16, borderColor: rgb(0,0,0), borderWidth: 1.2 });

    // Cabeçalho de Destaque
    drawRect2({ x: 8, yTop: 8, w: W - 16, h: 36, color: rgb(0.85, 0.15, 0.15) });
    drawText2("INSTRUCOES DE ENTREGA - SOUZA", { x: 16, yTop: 14, size: 10, font: fontBold, color: rgb(1,1,1) });
    drawText2("VIA DE OBSERVACAO / ATENCAO ESPECIAL", { x: 16, yTop: 26, size: 7.8, font: fontBold, color: rgb(1,1,1) });

    // Mini Cabeçalho
    drawRect2({ x: 8, yTop: 44, w: W - 16, h: 26, color: rgb(0.95, 0.96, 0.98) });
    drawLine2(8, 70, W - 8, 70, 0.8);
    drawText2(`PEDIDO: #${numPedido}   |   NF: ${numNf || 'S/N'}`, { x: 16, yTop: 51, size: 9, font: fontBold });
    drawText2(`RASTREIO: ${sroCode}`, { x: 16, yTop: 61, size: 8, font: fontBold, color: rgb(0.1, 0.3, 0.7) });

    drawText2(`DESTINATARIO: ${destNome.substring(0, 36)}`, { x: 16, yTop: 78, size: 8.5, font: fontBold });
    drawText2(`ENDERECO: ${destLog}, ${destNum} ${destCompl}`, { x: 16, yTop: 89, size: 7.8, font: fontReg });
    drawText2(`BAIRRO: ${destBairro} - ${destCidade}/${destUf}`, { x: 16, yTop: 99, size: 7.8, font: fontReg });

    // Caixa de Destaque com as Observações
    drawRect2({ x: 14, yTop: 114, w: W - 28, h: 185, color: rgb(1, 0.98, 0.92), borderColor: rgb(0.85, 0.45, 0.1), borderWidth: 1.2 });
    drawText2("OBSERVACOES REGISTRADAS NO PEDIDO:", { x: 22, yTop: 122, size: 8.5, font: fontBold, color: rgb(0.7, 0.2, 0) });

    const lines = splitTextIntoLines(obsEntrega, fontBold, 9.2, W - 48);
    let curY = 140;
    for (const l of lines) {
      if (curY > 285) break;
      drawText2(l, { x: 22, yTop: curY, size: 9, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
      curY += 14;
    }

    // Alerta Inferior para o Motorista
    drawRect2({ x: 8, yTop: 310, w: W - 16, h: H - 318, color: rgb(0.08, 0.12, 0.20) });
    drawText2("ATENCAO MOTORISTA / ENTREGADOR:", { x: 16, yTop: 318, size: 8, font: fontBold, color: rgb(1, 0.8, 0.2) });
    drawText2("- Entregar impreterivelmente conforme orientacoes acima.", { x: 16, yTop: 330, size: 7, font: fontReg, color: rgb(1,1,1) });
    drawText2("- Se houver recusa ou ausencia, entrar em contato com a Diaconia.", { x: 16, yTop: 341, size: 7, font: fontReg, color: rgb(1,1,1) });
    drawText2("- Bipar o codigo de rastreio SZ no app para confirmar entrega.", { x: 16, yTop: 352, size: 7, font: fontBold, color: rgb(0.4, 0.8, 1) });
  }

  const pdfBytes = await pdfDoc.save();
  return base64ArrayBuffer(pdfBytes);
}

async function gerarRotuloRetiradaLocalPdf(item) {
  const { PDFDocument, rgb, StandardFonts } = PDFLib;
  const pdfDoc = await PDFDocument.create();
  const W = 283.46;
  const H = 396.85;
  const page = pdfDoc.addPage([W, H]);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const drawText = (text, x, yTop, size, font = regular, color = rgb(0.1, 0.1, 0.1)) => {
    page.drawText(sanitizeWinAnsi(text || ""), { x, y: H - yTop - size, size, font, color, maxWidth: W - x - 12 });
  };
  const drawLine = (y) => page.drawLine({ start: { x: 10, y: H - y }, end: { x: W - 10, y: H - y }, thickness: 0.7, color: rgb(0.55, 0.6, 0.66) });
  const service = String(item.servico || "").toUpperCase();
  const isGuarita = service === "RETIRADA_GUARITA";
  const titulo = isGuarita ? "RETIRADA NA GUARITA" : "RETIRADA NO ESTOQUE";
  const pedido = item.dadosPedido || {};
  const recipient = pedido.destinatario || {};
  const address = recipient.endereco || {};
  const observations = String(item.obs_entrega || pedido.obs_entrega || "").trim();
  page.drawRectangle({ x: 8, y: H - 8 - 42, width: W - 16, height: 42, color: rgb(0.08, 0.12, 0.2) });
  drawText("COMUNIDADE CATOLICA SHALOM", 16, 15, 10, bold, rgb(1, 1, 1));
  drawText(titulo, 16, 29, 9, bold, rgb(0.35, 0.82, 1));
  drawText(`PEDIDO: #${pedido.numero_pedido || item.pedido || "S/N"}`, 16, 62, 10, bold);
  drawText(`NF-e: ${item.nf || pedido.numero_nf || "S/N"}`, 16, 77, 8, regular);
  drawLine(92);
  drawText("RETIRADA LOCAL - SEM RASTREIO", 16, 101, 8, bold, rgb(0.15, 0.35, 0.55));
  drawText("DESTINATARIO", 16, 124, 7, bold, rgb(0.35, 0.4, 0.46));
  drawText(String(item.destinatario || recipient.nome || "CLIENTE").toUpperCase().slice(0, 44), 16, 137, 10, bold);
  drawText(`CPF/CNPJ: ${recipient.cpfCnpj || pedido.cpf_cnpj_destinatario || "-"}`, 16, 153, 7, regular);
  drawText(`PEDIDO / NF: ${pedido.numero_pedido || item.pedido || "S/N"} / ${item.nf || pedido.numero_nf || "S/N"}`, 16, 173, 7.5, regular);
  if (address.cep) drawText(`CEP: ${String(address.cep).replace(/(\d{5})(\d{3})/, "$1-$2")}`, 16, 188, 8, bold);
  drawText(titulo, 16, 220, 12, bold, rgb(0.04, 0.38, 0.62));
  drawLine(242);
  drawText("OBSERVACOES DO PEDIDO", 16, 256, 8, bold, rgb(0.65, 0.27, 0.05));
  const obsLines = splitTextIntoLines(observations || (isGuarita ? "Aguardar retirada do pedido na guarita." : "Retirada diretamente no estoque."), regular, 9, W - 32);
  let y = 273;
  for (const line of obsLines.slice(0, 7)) {
    drawText(line, 16, y, 8.5, regular);
    y += 13;
  }
  drawLine(354);
  drawText("CONFERIR PEDIDO E DOCUMENTO NO ATO DA RETIRADA", 16, 366, 6.5, bold);
  return base64ArrayBuffer(await pdfDoc.save());
}

// 🏷️ GERADOR UNIFICADO DE RÓTULOS (MÓDICO, PAC, SEDEX, MINI ENVIOS)
async function gerarRotuloPadronizadoInternoPdf(item, servicoOverride = null) {
  const { PDFDocument, rgb, StandardFonts } = PDFLib;
  const pdfDoc = await PDFDocument.create();

  const W = 300;
  const H = 453;
  const page = pdfDoc.addPage([W, H]);

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const drawTextTopPt = (text, options) => {
    const ptX = options.x;
    const ptY = H - options.yTop - (options.size || 8);
    page.drawText(sanitizeWinAnsi(text), { ...options, x: ptX, y: ptY });
  };

  const drawRectTopPt = (options) => {
    const ptX = options.x;
    const ptW = options.w;
    const ptH = options.h;
    const ptY = H - options.yTop - ptH;
    page.drawRectangle({
      x: ptX,
      y: ptY,
      width: ptW,
      height: ptH,
      color: options.color,
      borderColor: options.borderColor,
      borderWidth: options.borderWidth || 0
    });
  };

  const drawLineTopPt = (x1, yTop1, x2, yTop2, thickness = 0.5, color = rgb(0,0,0)) => {
    page.drawLine({
      start: { x: x1, y: H - yTop1 },
      end: { x: x2, y: yTop2 === yTop1 ? H - yTop1 : H - yTop2 },
      thickness: thickness,
      color: color
    });
  };

  const drawBarcodeTopPt = async (options, x, yTop, w, h) => {
    try {
      const canvas = document.createElement("canvas");
      bwipjs.toCanvas(canvas, options);
      const pngUrl = canvas.toDataURL("image/png");
      const pngImageBytes = await fetch(pngUrl).then(res => res.arrayBuffer());
      const pngImage = await pdfDoc.embedPng(pngImageBytes);

      const ptX = x;
      const ptW = w;
      const ptH = h;
      const ptY = H - yTop - ptH;
      page.drawImage(pngImage, { x: ptX, y: ptY, width: ptW, height: ptH });
    } catch (eBar) {
      console.error("Erro ao gerar barcode bwipjs:", eBar);
    }
  };

  const ped = item.dadosPedido || {};
  const destInfo = ped.destinatario || {};
  const enderInfo = destInfo.endereco || {};

  const destNome = (item.destinatario || destInfo.nome || "CLIENTE").toUpperCase();
  const destLog = (enderInfo.logradouro || ped.logradouro || item.logradouro || "Rua").toUpperCase();
  const destNum = (enderInfo.numero || ped.numero || item.numero || "S/N").toUpperCase();
  const destCompl = (enderInfo.complemento || ped.complemento || item.complemento || "").toUpperCase();
  const destBairro = (enderInfo.bairro || ped.bairro || item.bairro || "").toUpperCase();
  const destCidade = (enderInfo.cidade || ped.cidade || item.cidade || "").toUpperCase();
  const destUf = (enderInfo.uf || ped.uf || item.uf || "CE").toUpperCase();

  const destCepRaw = (enderInfo.cep || ped.cep || item.cep || "").replace(/\D/g, "");
  const destCep = destCepRaw.padStart(8, "0").substring(0, 8);
  const cepFmt = destCep.length === 8 ? `${destCep.substring(0,5)}-${destCep.substring(5)}` : destCep;

  const origCep = "61700000";
  const numNf = item.nf || ped.numero_nf || "";
  const sroCode = (item.objeto || item.codigo_objeto || "YD156330147BR").toUpperCase();
  const cartaoPost = "0066578957";

  // Identificação do Serviço Real
  const servRaw = (servicoOverride || item.servico || "").toUpperCase();
  let servType = "MODICO";
  if (servRaw.includes("SEDEX") || sroCode.startsWith("AD")) servType = "SEDEX";
  else if (servRaw.includes("MINI") || sroCode.startsWith("AV")) servType = "MINI";
  else if (servRaw.includes("PAC") || sroCode.startsWith("AP")) servType = "PAC";

  // Configurações Específicas por Serviço
  let tituloServico = "IMPRESSO";
  let xTituloServico = 119.1;
  let simboloTopRight = null; // 'STANDARD', 'EXPRESSA', 'ECONOMICO'
  let simboloBotRightText = null; // 'PEA', 'SIM', '- - -'

  if (servType === "PAC") {
    tituloServico = "PAC";
    xTituloServico = 134.95;
    simboloTopRight = "STANDARD";
    simboloBotRightText = "PEA";
  } else if (servType === "SEDEX") {
    tituloServico = "SEDEX";
    xTituloServico = 128.55;
    simboloTopRight = "EXPRESSA";
    simboloBotRightText = "SIM";
  } else if (servType === "MINI") {
    tituloServico = "MINI_ENVIOS";
    xTituloServico = 113.27;
    simboloTopRight = "ECONOMICO";
    simboloBotRightText = "- - -";
  } else {
    // MÓDICO
    simboloTopRight = null;
    simboloBotRightText = "- - -";
  }

  // Payload Data Matrix de 160 Caracteres
  const somaCep = destCep.split("").reduce((acc, digit) => acc + parseInt(digit, 10), 0);
  const proximoMultiplo10 = Math.ceil(somaCep / 10) * 10;
  const validadorCep = String(proximoMultiplo10 - somaCep);

  const dComplDest = "00000";
  const dComplOrig = "00000";
  const idv = "51";
  const blocoFixo = `${destCep}${dComplDest}${origCep}${dComplOrig}${validadorCep}${idv}`;

  const sroPadded = sroCode.padEnd(13, " ").substring(0, 13);
  const servAdic = "25000000"; // Adicional 025 (Registro Módico / RM)
  const cartaoPadded = cartaoPost.padStart(10, "0").substring(0, 10);
  const codServ = servType === "SEDEX" ? "03220" : (servType === "PAC" ? "03298" : (servType === "MINI" ? "04227" : "20192"));
  const agrupamento = "00";

  let numEndClean = destNum.replace(/\D/g, "");
  if (!numEndClean || numEndClean === "") numEndClean = "0";
  const numLogrPadded = numEndClean.padStart(5, "0").substring(0, 5);

  const complLogrPadded = destCompl.padEnd(20, " ").substring(0, 20);
  const valDeclarado = "00000";
  const destTelRaw = (destInfo.fone || ped.fone || "").replace(/\D/g, "");
  const telDest = destTelRaw.length >= 10 ? destTelRaw.substring(0, 12).padEnd(12, "0") : "000000000000";
  const lat = "-00.000000";
  const lng = "-00.000000";
  const pipe = "|";
  const reservaCliente = "".padEnd(30, " ").substring(0, 30);

  const blocoVariavel = `${sroPadded}${servAdic}${cartaoPadded}${codServ}${agrupamento}${numLogrPadded}${complLogrPadded}${valDeclarado}${telDest}${lat}${lng}${pipe}${reservaCliente}`;
  const dataMatrixPayload = `${blocoFixo}${blocoVariavel}`;

  // RENDERIZAÇÃO DA GEOMETRIA EXATA DO PDF OFICIAL
  // Data Matrix (Dimensionado fielmente ao Portal Postal: 47x47pt centralizado no quadrante)
  await drawBarcodeTopPt({
    bcid: 'datamatrix',
    text: dataMatrixPayload,
    scale: 3,
    padding: 0
  }, 121, 16, 47.0, 48.0);

    if (simboloTopRight === "STANDARD") {
    // Desenhar círculo PAC usando drawEllipse com x=222.25..252.25 (w=30, h=30) em yTop=22
    page.drawEllipse({ x: 237.25, y: H - 37, xScale: 15.0, yScale: 15.0, color: rgb(0,0,0) });
    drawTextTopPt("STANDARD", { x: 217, yTop: 63, size: 7.0, font: fontBold });
  } else if (simboloTopRight === "EXPRESSA") {
    // Simbolo EXPRESSA oficial
    const b64Str = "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";
    const imgBytes = Uint8Array.from(atob(b64Str), c => c.charCodeAt(0));
    const expressaImg = await pdfDoc.embedJpg(imgBytes);
    page.drawImage(expressaImg, { x: 216, y: H - 22 - 50, width: 42.5, height: 50 });
  } else if (simboloTopRight === "ECONOMICO") {
    drawRectTopPt({ x: 222.25, yTop: 22, w: 30, h: 30, color: rgb(0,0,0) });
    drawTextTopPt("ECONÔMICO", { x: 215, yTop: 63, size: 7.0, font: fontBold });
  }
  // NF, Contrato, Peso (Sem a linha PP desnecessária)
  drawTextTopPt(`NF: ${numNf ? numNf + ' - 1' : '-'}`, { x: 27, yTop: 72.68, size: 8.0, font: fontReg });
  drawTextTopPt("Contrato: 9912293215 / 66578957", { x: 27, yTop: 82.68, size: 8.0, font: fontBold });

  drawTextTopPt("Peso", { x: 188, yTop: 82.68, size: 8.0, font: fontReg });

  // Nome do Serviço (IMPRESSO, PAC, SEDEX, MINI_ENVIOS)
  drawTextTopPt(tituloServico, { x: xTituloServico, yTop: 92.48, size: 10.0, font: fontBold });

  // Rastreio Visível (Ex: AE171003285BR colado, idêntico ao modelo Portal Postal da Ana Lúcia)
  const sroFmt = sroCode;
  const xRastreioVisivel = servType === "SEDEX" ? 95 : 98;
  drawTextTopPt(sroFmt, { x: xRastreioVisivel, yTop: 104.5, size: 12.0, font: fontBold });

  // RM (se for Módico)
  if (servType === "MODICO") {
    drawTextTopPt("RM", { x: 268.56, yTop: 130.68, size: 8.0, font: fontBold });
  }

  // Barcode Principal (Code 128 padrão Portal Postal / CWS sem o (91))
  await drawBarcodeTopPt({
    bcid: 'code128',
    text: sroCode,
    scale: 2,
    height: 15,
    includetext: false
  }, 40, 118, 220, 56);

  // Recebedor / Assinatura / Documento
  drawTextTopPt("Recebedor", { x: 34, yTop: 179.53, size: 7.0, font: fontReg });
  drawLineTopPt(74, 188.5, 266, 188.5, 0.5);

  drawTextTopPt("Assinatura", { x: 34, yTop: 190.53, size: 7.0, font: fontReg });
  drawLineTopPt(74, 198.5, 155, 198.5, 0.5);

  drawTextTopPt("Document", { x: 156, yTop: 190.53, size: 7.0, font: fontReg });
  drawLineTopPt(195, 198.5, 266, 198.5, 0.5);

  // ENTREGA NO VIZINHO e NÃO AUTORIZADA
  drawRectTopPt({ x: 35, yTop: 200, w: 231, h: 9, color: rgb(0,0,0) });
  drawTextTopPt("ENTREGA NO VIZINHO", { x: 35, yTop: 200.28, size: 7.0, font: fontBold, color: rgb(1,1,1) });
  drawTextTopPt("NÃO AUTORIZADA", { x: 35, yTop: 209.53, size: 7.0, font: fontReg });

  // DESTINATÁRIO
  drawRectTopPt({ x: 27, yTop: 219, w: 254, h: 130, borderColor: rgb(0,0,0), borderWidth: 1.0 });
  drawRectTopPt({ x: 34, yTop: 219, w: 98, h: 11, color: rgb(0,0,0) });
  drawTextTopPt("DESTINATÁRIO", { x: 53, yTop: 219.68, size: 8.0, font: fontBold, color: rgb(1,1,1) });

  drawTextTopPt(`${destNome} -`, { x: 35, yTop: 237.18, size: 8.0, font: fontReg });
  drawTextTopPt(`${destLog}, ${destNum}`, { x: 35, yTop: 254.04, size: 8.0, font: fontReg });
  if (destCompl || destBairro) {
    const bLine = `${destCompl ? destCompl + ' ' : ''}${destBairro}`;
    drawTextTopPt(bLine.substring(0, 48), { x: 35, yTop: 263.77, size: 8.0, font: fontReg });
  }
  drawTextTopPt(cepFmt, { x: 35, yTop: 286.28, size: 7.0, font: fontBold });
  drawTextTopPt(`${destCidade} / ${destUf}`, { x: 109, yTop: 285.68, size: 8.0, font: fontReg });
  drawTextTopPt("Brasil", { x: 157, yTop: 296.28, size: 7.0, font: fontReg });

  // Barcode CEP Code 128C
  if (destCep.length === 8) {
    await drawBarcodeTopPt({
      bcid: 'code128',
      text: destCep,
      scale: 2,
      height: 15,
      includetext: false
    }, 35, 298, 106, 48);
  }

  // Observações
  drawTextTopPt("Obs: Email do Destinatario:", { x: 156, yTop: 314.03, size: 6.0, font: fontReg });
  const emailDest = item.email || destInfo.email || ped.email || 'gabrielpsantos.bel@gmail.com; Inf.';
  drawTextTopPt(emailDest.substring(0, 42), { x: 156, yTop: 321.32, size: 6.0, font: fontReg });
  drawTextTopPt("Contribuinte: Produto destinado a Consumid", { x: 156, yTop: 328.62, size: 6.0, font: fontReg });

  // Bloco Remetente
  drawTextTopPt("Remetente:", { x: 28, yTop: 350.68, size: 8.0, font: fontBold });
  drawTextTopPt("ASSOCIACAO SHALOM", { x: 28, yTop: 360.68, size: 8.0, font: fontBold });
  drawTextTopPt("Sem Departamento", { x: 28, yTop: 370.04, size: 7.0, font: fontReg });
  drawTextTopPt("ESTRADA DO AQUIRAZ, 501, , 501, CE 040 KM16, -", { x: 28, yTop: 379.04, size: 7.0, font: fontReg });
  drawTextTopPt("LAGOA DO JUNCO", { x: 28, yTop: 387.54, size: 7.0, font: fontReg });
  drawTextTopPt("61700-000", { x: 28, yTop: 397.68, size: 8.0, font: fontBold });
  drawTextTopPt("AQUIRAZ / CE", { x: 102, yTop: 398.89, size: 6.0, font: fontReg });

  // Símbolo / Marcador Inferior Direito (PEA, SIM, - - -)
  drawRectTopPt({ x: 251, yTop: 351, w: 30, h: 58, color: rgb(0,0,0) });
  if (simboloBotRightText === "PEA") {
    // Texto PEA vertical 18pt Helvetica-Bold inteiramente visível e centralizado
    page.drawText("PEA", {
      x: 275,
      y: H - 398,
      size: 18.0,
      font: fontBold,
      color: rgb(1,1,1),
      rotate: PDFLib.degrees(90)
    });
  } else if (simboloBotRightText === "SIM") {
    // Texto SIM vertical 18pt Helvetica-Bold inteiramente visível e centralizado
    page.drawText("SIM", {
      x: 275,
      y: H - 397,
      size: 18.0,
      font: fontBold,
      color: rgb(1,1,1),
      rotate: PDFLib.degrees(90)
    });
  } else {
    // 3 marcas brancas para Módico e Mini
    drawRectTopPt({ x: 264.5, yTop: 372, w: 3, h: 6, color: rgb(1,1,1) });
    drawRectTopPt({ x: 264.5, yTop: 383, w: 3, h: 6, color: rgb(1,1,1) });
    drawRectTopPt({ x: 264.5, yTop: 394, w: 3, h: 6, color: rgb(1,1,1) });
  }

  // Página 2 para Correios / Módico se houver observações de entrega
  const obsModico = (item.obs_entrega || ped.obs_entrega || ped.obs_venda || "").trim();
  if (obsModico) {
    const page2 = pdfDoc.addPage([W, H]);
    const drawTextMod2 = (text, options) => {
      const ptX = options.x;
      const ptY = H - options.yTop - (options.size || 8);
      page2.drawText(sanitizeWinAnsi(text), { ...options, x: ptX, y: ptY });
    };
    page2.drawRectangle({ x: 10, y: 10, width: 280, height: 433, borderColor: rgb(0,0,0), borderWidth: 1.5 });
    page2.drawRectangle({ x: 10, y: H - 52, width: 280, height: 42, color: rgb(0.12, 0.25, 0.45) });
    drawTextMod2("INSTRUCOES / OBSERVACOES DO PEDIDO", { x: 22, yTop: 18, size: 10, font: fontBold, color: rgb(1,1,1) });
    drawTextMod2(`PEDIDO: #${numNf || item.pedido || "S/N"}  |  RASTREIO: ${sroCode}`, { x: 22, yTop: 32, size: 8, font: fontBold, color: rgb(1,1,1) });
    drawTextMod2(`DESTINATARIO: ${destNome.substring(0, 42)}`, { x: 16, yTop: 65, size: 8.5, font: fontBold });
    drawTextMod2(`ENDERECO: ${destLog}, ${destNum} ${destCompl}`, { x: 16, yTop: 78, size: 8, font: fontReg });
    drawTextMod2(`${destCidade}/${destUf} - CEP: ${cepFmt}`, { x: 16, yTop: 90, size: 8, font: fontReg });
    page2.drawRectangle({ x: 16, y: H - 380, width: 268, height: 260, color: rgb(1, 0.98, 0.92), borderColor: rgb(0.85, 0.45, 0.1), borderWidth: 1.5 });
    drawTextMod2("OBSERVACOES REGISTRADAS:", { x: 24, yTop: 130, size: 8.5, font: fontBold, color: rgb(0.7, 0.2, 0) });
    const linesMod = splitTextIntoLines(obsModico, fontBold, 9.5, 250);
    let curY = 150;
    for (const l of linesMod) {
      if (curY > 360) break;
      drawTextMod2(l, { x: 24, yTop: curY, size: 9.5, font: fontBold });
      curY += 15;
    }
  }

  const pdfBytes = await pdfDoc.save();
  return base64ArrayBuffer(pdfBytes);
}

// Manter compatibilidade com a função Módico chamando o gerador padronizado
async function gerarRotuloModicoInternoPdf(item) {
  return await gerarRotuloPadronizadoInternoPdf(item, "MODICO");
}

// Helper seguro para parsing de respostas HTTP (Evita "Unexpected token 'E'... is not valid JSON")
async function safeFetchJson(response) {
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      return await response.json();
    } catch (eJson) {
      const rawText = await response.text();
      return { ok: false, error: "JSON_PARSE_ERROR", message: rawText.substring(0, 300) };
    }
  } else {
    const rawText = await response.text();
    return { ok: false, error: "HTTP_NON_JSON_RESPONSE", message: rawText.substring(0, 300) };
  }
}

let todosPedidos = [];
let etiquetasGeradas = [];
let filtroAtual = "TODOS";

document.addEventListener("DOMContentLoaded", () => {
  try { initDashboard(); } catch (e) { console.error("initDashboard:", e); }
  try { initFaturadosTab(); } catch (e) { console.error("initFaturadosTab:", e); }
  try { initGeradasTab(); } catch (e) { console.error("initGeradasTab:", e); }
  try { initArquivoTab(); } catch (e) { console.error("initArquivoTab:", e); }
  try { if (typeof initXmlImport === "function") initXmlImport(); } catch (e) { console.error("initXmlImport:", e); }
  try { if (typeof initRangesModico === "function") initRangesModico(); } catch (e) { console.error("initRangesModico:", e); }
  try { if (typeof initPlpTab === "function") initPlpTab(); } catch (e) { console.error("initPlpTab:", e); }
  try { if (typeof initManualTab === "function") initManualTab(); } catch (e) { console.error("initManualTab:", e); }
});

async function carregarEtiquetasDoTurso() {
  try {
    const res = await fetch("/.netlify/functions/turso-db?action=list_prepostagens");
    const data = await safeFetchJson(res);
    if (!res.ok || data.ok === false || data.error) {
      console.error("Erro ao carregar pré-postagens do Turso:", data);
      const tbody = document.getElementById("tableBodyAguardando");
      if (tbody) {
        const errMsg = data.error || data.message || `Status HTTP ${res.status}`;
        tbody.innerHTML = `<tr><td colspan="6" class="empty-state" style="color: #f87171;">
          ⚠️ Erro ao consultar pré-postagens no Turso DB: <strong>${errMsg}</strong><br>
          <small style="color: #94a3b8;">Verifique se as variáveis <code>CORREIOS_TURSO_URL</code> e <code>CORREIOS_TURSO_TOKEN</code> estão configuradas na Vercel (Project Settings &rarr; Environment Variables) com o banco gestoretiquetas.</small>
        </td></tr>`;
      }
      return;
    }
    if (data.prepostagens && data.prepostagens.length > 0) {
      etiquetasGeradas = data.prepostagens.filter(p => {
        const estaCancelado = p.cancelado === 1 || p.cancelado === "1" || p.cancelado === true || p.status_cancelamento === "CANCELADO";
        const statusImp = (p.status_impressao || "PENDENTE").toUpperCase();
        return (statusImp === "PRONTO" || statusImp === "PENDENTE" || !p.status_impressao) && !estaCancelado;
      })
        .map(p => ({
          id: p.id,
          idRegistro: p.id,
          statusImpressao: p.status_impressao || "PENDENTE",
          cancelado: p.cancelado || 0,
        idPrePostagem: p.id_prepostagem,
        objeto: p.codigo_objeto || p.id_prepostagem || `OBJ_${p.id}`,
        servico: p.servico,
        destinatario: p.destinatario,
        cidadeUf: `${p.cidade || ''}/${p.uf || ''}`,
        nf: p.numero_nf,
        chaveNfe: p.chave_nfe || "",
        data: formatarDataHoraBR(p.created_at),
        idRecibo: p.id_recibo_atual,
        statusRotulo: p.status_rotulo || "PENDENTE",
        obs_entrega: p.obs_entrega || "",
        pdfBase64: null,
        dadosPedido: {
          numero_pedido: p.pedido,
          numero_nf: p.numero_nf,
          chave_nfe: p.chave_nfe,
          forma_envio: p.servico,
          obs_entrega: p.obs_entrega || "",
          destinatario: {
            nome: p.destinatario,
            cpfCnpj: p.cpf_cnpj_destinatario,
            endereco: {
              logradouro: p.logradouro,
              numero: p.numero,
              complemento: p.complemento || "",
              bairro: p.bairro || "",
              cidade: p.cidade,
              uf: p.uf,
              cep: p.cep
            }
          }
        }
      }));
      renderEtiquetasGeradas();
    } else {
      etiquetasGeradas = [];
      renderEtiquetasGeradas();
    }
  } catch (err) {
    console.error("Erro ao carregar etiquetas do Turso no F5:", err);
  }
  try {
    await carregarEtiquetasTotalExpress();
  } catch (eTotal) {
    console.error("Erro Total Express:", eTotal);
  }
}

// Navegação integrada via sidebar principal do DRP Omie

// ABA 1: EXPEDIÇÕES FATURADAS (FONTE PRINCIPAL TURSO PRATA)
let expedicoesPrataState = {
  pagina: 1,
  limit: 25,
  periodo: "3d",
  tipoOrigem: "TODOS",
  transportadora: "TODOS",
  busca: "",
  dataInicio: "",
  dataFim: "",
  listaExpedicoes: [],
  totalPaginas: 1
};

// todosPedidos re-used from top declaration

function initFaturadosTab() {
  const btnBuscarPrata = document.getElementById("btnBuscarPrata");
  const btnAtualizarOmie = document.getElementById("btnAtualizarOmie");
  const btnEmitirLote = document.getElementById("btnEmitirLote");
  const chkSelectAll = document.getElementById("chkSelectAll");
  const inputBuscaPrata = document.getElementById("inputBuscaPrata");
  const selectPageLimit = document.getElementById("selectPageLimit");
  const btnPagAnterior = document.getElementById("btnPagAnterior");
  const btnPagProxima = document.getElementById("btnPagProxima");
  const inputDataInicio = document.getElementById("inputDataInicio");
  const inputDataFim = document.getElementById("inputDataFim");

  // Chips Período
  document.querySelectorAll("#periodoChips .chip").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#periodoChips .chip").forEach(c => c.classList.remove("active"));
      btn.classList.add("active");
      expedicoesPrataState.periodo = btn.dataset.periodo;
      if (btnAtualizarOmie) {
        if (btn.dataset.periodo === "hoje") btnAtualizarOmie.textContent = "↻ Atualizar do Omie (Hoje)";
        else if (btn.dataset.periodo === "ontem") btnAtualizarOmie.textContent = "↻ Atualizar do Omie (Ontem e Hoje)";
        else if (btn.dataset.periodo === "3d") btnAtualizarOmie.textContent = "↻ Atualizar do Omie (Últimos 3 dias)";
        else btnAtualizarOmie.textContent = `↻ Atualizar do Omie (${btn.textContent})`;
      }
      carregarExpedicoesPrata(1);
    });
  });

  // Chips Tipo Origem
  document.querySelectorAll("#tipoOrigemChips .chip").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#tipoOrigemChips .chip").forEach(c => c.classList.remove("active"));
      btn.classList.add("active");
      expedicoesPrataState.tipoOrigem = btn.dataset.origem;
      carregarExpedicoesPrata(1);
    });
  });

  // Chips Transportadora
  document.querySelectorAll("#filterChips .chip").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#filterChips .chip").forEach(c => c.classList.remove("active"));
      btn.classList.add("active");
      expedicoesPrataState.transportadora = btn.dataset.filter;
      carregarExpedicoesPrata(1);
    });
  });

  // Busca Local (Turso)
  if (btnBuscarPrata) {
    btnBuscarPrata.addEventListener("click", () => {
      expedicoesPrataState.busca = inputBuscaPrata ? inputBuscaPrata.value.trim() : "";
      expedicoesPrataState.dataInicio = inputDataInicio ? inputDataInicio.value : "";
      expedicoesPrataState.dataFim = inputDataFim ? inputDataFim.value : "";
      carregarExpedicoesPrata(1);
    });
  }

  if (inputBuscaPrata) {
    inputBuscaPrata.addEventListener("keyup", (e) => {
      if (e.key === "Enter") {
        expedicoesPrataState.busca = inputBuscaPrata.value.trim();
        carregarExpedicoesPrata(1);
      }
    });
  }

  // Sincronizar do Omie
  if (btnAtualizarOmie) {
    btnAtualizarOmie.addEventListener("click", sincronizarComOmie);
  }

  // Paginação
  if (selectPageLimit) {
    selectPageLimit.addEventListener("change", () => {
      expedicoesPrataState.limit = Number(selectPageLimit.value);
      carregarExpedicoesPrata(1);
    });
  }

  if (btnPagAnterior) {
    btnPagAnterior.addEventListener("click", () => {
      if (expedicoesPrataState.pagina > 1) {
        carregarExpedicoesPrata(expedicoesPrataState.pagina - 1);
      }
    });
  }

  if (btnPagProxima) {
    btnPagProxima.addEventListener("click", () => {
      if (expedicoesPrataState.pagina < expedicoesPrataState.totalPaginas) {
        carregarExpedicoesPrata(expedicoesPrataState.pagina + 1);
      }
    });
  }

  if (chkSelectAll) {
    chkSelectAll.addEventListener("change", (e) => {
      document.querySelectorAll(".chk-pedido").forEach(chk => {
        chk.checked = e.target.checked;
      });
      atualizarBotaoEmissao();
    });
  }

  if (btnEmitirLote) {
    btnEmitirLote.addEventListener("click", emitirSelecionados);
  }

  // ABRIR ABA 1: CONSULTA TURSO IMEDIATA (ZERO CHAMADAS AO OMIE)
  carregarExpedicoesPrata(1);
}

async function carregarExpedicoesPrata(pagina = 1) {
  const tableBody = document.getElementById("tableBody");
  const totalCount = document.getElementById("totalCount");
  const lblUltimaAtualizacaoOmie = document.getElementById("lblUltimaAtualizacaoOmie");
  const lblPaginacaoInfo = document.getElementById("lblPaginacaoInfo");
  const btnPagAnterior = document.getElementById("btnPagAnterior");
  const btnPagProxima = document.getElementById("btnPagProxima");

  expedicoesPrataState.pagina = pagina;

  if (tableBody) {
    tableBody.innerHTML = `<tr><td colspan="9" class="empty-state">⏳ Carregando expedições do Turso DB...</td></tr>`;
  }

  try {
    const params = new URLSearchParams({
      action: "list_expedicoes_prata",
      page: pagina.toString(),
      limit: expedicoesPrataState.limit.toString(),
      busca: expedicoesPrataState.busca,
      tipo_origem: expedicoesPrataState.tipoOrigem,
      periodo: expedicoesPrataState.periodo,
      data_inicio: expedicoesPrataState.dataInicio,
      data_fim: expedicoesPrataState.dataFim,
      transportadora: expedicoesPrataState.transportadora
    });

    const res = await fetch(`/.netlify/functions/turso-db?${params.toString()}`);
    const data = await safeFetchJson(res);

    if (!res.ok || data.ok === false || data.error) {
      const errMsg = data.error || data.message || `Status HTTP ${res.status}`;
      if (tableBody) {
        tableBody.innerHTML = `<tr><td colspan="9" class="empty-state" style="color: #f87171;">
          ⚠️ Erro ao consultar expedições no Turso DB: <strong>${errMsg}</strong><br>
          <small style="color: #94a3b8;">Se estiver acessando via Vercel, certifique-se de configurar as variáveis de ambiente <code>CORREIOS_TURSO_URL</code> e <code>CORREIOS_TURSO_TOKEN</code> no painel da Vercel (Project Settings &rarr; Environment Variables) com o banco gestoretiquetas.</small>
        </td></tr>`;
      }
      return;
    }

    const expedicoes = data.expedicoes || [];
    expedicoesPrataState.listaExpedicoes = expedicoes;
    expedicoesPrataState.totalPaginas = data.total_paginas || 1;

    // Atualizar total e info de sync
    if (totalCount) totalCount.textContent = data.total_registros || expedicoes.length;
    if (lblUltimaAtualizacaoOmie && data.ultima_atualizacao_omie) {
      const u = data.ultima_atualizacao_omie;
      const dtStr = u.finalizado_em ? u.finalizado_em.replace('T', ' ').substring(0, 16) : '--/--/----';
      lblUltimaAtualizacaoOmie.innerHTML = `${dtStr} <small style="color: #94a3b8;">(Novos: ${u.novos || 0}, Erros: ${u.erros || 0})</small>`;
    }

    // Mapear para todosPedidos para permitir emissão de rótulo/prepostagem
    todosPedidos = expedicoes.map(item => ({
      numero_pedido: item.tipo_origem === 'PEDIDO' ? (item.numero_pedido || item.codigo_pedido_omie) : (item.numero_remessa || item.codigo_remessa_omie),
      numero_remessa: item.numero_remessa,
      tipo_origem: item.tipo_origem,
      numero_nf: item.numero_nf,
      serie_nf: item.serie_nf || "1",
      chave_nfe: item.chave_nfe,
      data_emissao: item.data_emissao,
      destinatario: {
        nome: item.cliente_nome,
        cpfCnpj: item.cliente_cpf_cnpj,
        telefone: item.telefone_destinatario || "",
        email: item.email_destinatario || "",
        endereco: {
          logradouro: item.logradouro,
          numero: item.numero,
          complemento: item.complemento,
          bairro: item.bairro,
          cidade: item.cidade,
          uf: item.uf,
          cep: item.cep
        }
      },
      valor_nf: item.valor_nf,
      valor_frete: item.valor_frete,
      peso_kg: item.peso_kg,
      data_emissao: item.data_emissao,
      serie_nf: item.serie_nf,
      codigo_nf: item.codigo_nf,
      telefone_destinatario: item.telefone_destinatario || "",
      email_destinatario: item.email_destinatario || "",
      natureza: item.natureza || "",
      obs_venda: item.obs_venda,
      codigo_transportadora: item.codigo_transportadora,
      forma_envio: item.servico_normalizado || "PAC",
      forma_envio_raw: item.transportadora_normalizada || "Outros",
      servico: item.servico_normalizado || "PAC",
      transportadora_normalizada: item.transportadora_normalizada,
      etiqueta_status: item.etiqueta_status || "PENDENTE",
      etiqueta_codigo: item.etiqueta_codigo || "",
      lista_numero: item.lista_numero || "",
      qtd_etiquetas: 1
    }));

    // Renderizar tabela
    if (expedicoes.length === 0) {
      if (tableBody) {
        tableBody.innerHTML = `<tr><td colspan="9" class="empty-state">Nenhuma expedição encontrada na base local para os filtros selecionados.</td></tr>`;
      }
    } else {
      renderTabelaPrata(expedicoes);
    }

    // Atualizar Paginação UI
    if (lblPaginacaoInfo) {
      lblPaginacaoInfo.textContent = `Página ${data.pagina || 1} de ${data.total_paginas || 1} (${data.total_registros || 0} registros)`;
    }
    if (btnPagAnterior) btnPagAnterior.disabled = (data.pagina || 1) <= 1;
    if (btnPagProxima) btnPagProxima.disabled = (data.pagina || 1) >= (data.total_paginas || 1);

  } catch (err) {
    console.error("Erro ao carregar expedições da Prata:", err);
    if (tableBody) {
      tableBody.innerHTML = `<tr><td colspan="9" class="empty-state" style="color: #f87171;">Erro ao carregar dados do Turso DB: ${err.message}</td></tr>`;
    }
  }
}


function atualizarBotaoEmissao() {
  const btnEmitirLote = document.getElementById("btnEmitirLote");
  const btnEmitirLoteJT = document.getElementById("btnEmitirLoteJT");
  if (!btnEmitirLote) return;
  const chks = Array.from(document.querySelectorAll(".chk-pedido:checked"));
  const selecionados = chks.length;
  btnEmitirLote.disabled = selecionados === 0;

  // Detectar se há pedidos J&T selecionados
  let temJT = false;
  chks.forEach(chk => {
    const idx = parseInt(chk.dataset.idx, 10);
    const p = todosPedidos[idx];
    if (p) {
      const transp = (p.transportadora_normalizada || p.forma_envio || "").toUpperCase();
      if (transp.includes("J&T") || transp.includes("JT")) temJT = true;
    }
  });

  if (btnEmitirLoteJT) {
    if (temJT && selecionados > 0) {
      btnEmitirLoteJT.style.display = "inline-flex";
      btnEmitirLoteJT.textContent = `🚀 Emitir J&T Express no VIP (${selecionados})`;
    } else {
      btnEmitirLoteJT.style.display = "none";
    }
  }

  if (selecionados > 0) {
    btnEmitirLote.textContent = `🚀 Gerar Pré-Postagens Selecionadas (${selecionados})`;
  } else {
    btnEmitirLote.textContent = `🚀 Gerar Pré-Postagens Selecionadas`;
  }
}

// Fluxo 100% Automático J&T Express com VIP e Captcha
async function executarFluxoAutomaticoJT() {
  const chks = Array.from(document.querySelectorAll(".chk-pedido:checked"));
  if (chks.length === 0) {
    alert("Selecione pelo menos um pedido da J&T Express para emitir.");
    return;
  }

  const pedidosSel = [];
  chks.forEach(chk => {
    const idx = parseInt(chk.dataset.idx, 10);
    const p = todosPedidos[idx];
    if (p) {
      pedidosSel.push({
        numero_pedido: p.numero_pedido || p.numero_nf,
        numero_nf: p.numero_nf,
        chave_nfe: p.chave_nfe,
        cliente_nome: p.destinatario?.nome || p.cliente_nome,
        cpf_cnpj: p.destinatario?.cpfCnpj || p.cpf_cnpj,
        rua: p.destinatario?.endereco?.logradouro || p.rua,
        numero: p.destinatario?.endereco?.numero || p.numero || "S/N",
        complemento: p.destinatario?.endereco?.complemento || p.complemento || "",
        bairro: p.destinatario?.endereco?.bairro || p.bairro || "Centro",
        cidade: p.destinatario?.endereco?.cidade || p.cidade,
        uf: p.destinatario?.endereco?.uf || p.uf || "CE",
        cep: p.destinatario?.endereco?.cep || p.cep,
        telefone: p.destinatario?.telefone || p.telefone || "",
        valor_total: p.valor_nf || p.valor_total || 100.0,
        peso_bruto: p.peso_kg || 1.0,
        sku_produto: p.sku_produto || "PRD00379"
      });
    }
  });

  const btn = document.getElementById("btnEmitirLoteJT");
  const origText = btn ? btn.textContent : "";

  // CONFIRMAÇÃO EXPRESSA DE EMISSÃO REAL NA J&T EXPRESS
  const listaPedidosStr = pedidosSel.map(p => `• Pedido #${p.numero_pedido} | NF-e ${p.numero_nf || 'S/N'} (${p.cliente_nome})`).join("\n");
  const msgConfirmacao = `⚠️ CONFIRMAÇÃO DE EMISSÃO REAL NA J&T EXPRESS\n\n` +
    `Você está prestes a criar uma postagem real na J&T Express para os pedidos selecionados.\n` +
    `Essa operação poderá gerar custos de transporte e emissão de etiquetas definitivas.\n\n` +
    `• Transportadora: J&T Express\n` +
    `• Total de Pedidos: ${pedidosSel.length}\n` +
    `• Quantidade de Volumes: ${pedidosSel.length}\n` +
    `• Quantidade de Etiquetas: ${pedidosSel.length}\n\n` +
    `Pedidos Selecionados:\n${listaPedidosStr}\n\n` +
    `Deseja continuar com a emissão automática no Portal VIP?`;

  if (!confirm(msgConfirmacao)) {
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = "⏳ Emitindo na J&T Express & Gerando Etiquetas...";
  }

  try {
    // 1. Prepara os XMLs em lote com isolamento por Job ID e checagem de duplicidade
    const resXml = await fetch("/api/jt/preparar_lote_xmls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pedidos: pedidosSel })
    });
    const dataXml = await resXml.json();
    if (!dataXml.sucesso) {
      if (dataXml.total_duplicados > 0) {
        const msgDups = dataXml.duplicados.map(d => `• Pedido #${d.pedido}: ${d.motivo}`).join("\n");
        alert(`⚠️ Emissão bloqueada para evitar duplicidade:\n\n${msgDups}`);
        return;
      }
      throw new Error(dataXml.erro || "Falha ao preparar XMLs para J&T");
    }

    if (dataXml.total_duplicados > 0) {
      const msgDups = dataXml.duplicados.map(d => `• Pedido #${d.pedido}: ${d.motivo}`).join("\n");
      alert(`⚠️ Aviso: ${dataXml.total_duplicados} pedido(s) foram ignorados por já possuírem emissão:\n${msgDups}`);
    }

    // 2. Aciona o Agente Local Playwright diretamente na máquina do operador (porta 8899) com fallback pelo server
    const jobId = dataXml.job_id;
    let agenteAcionado = false;
    let mensagemRetorno = "";

    try {
      // Tentar acionar o agente local rodando na sessão gráfica da máquina
      const resAgente = await fetch("http://127.0.0.1:8899/executar_lote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ job_id: jobId, xmls: dataXml.xmls || [] })
      });
      const dataAg = await resAgente.json().catch(() => ({}));
      if (resAgente.ok) {
        agenteAcionado = true;
        mensagemRetorno = dataAg.mensagem || "Lote enfileirado no navegador dedicado com sucesso.";
      } else if (resAgente.status === 409) {
        alert(`⚠️ O Agente Local J&T já está ocupado:\n\n${dataAg.erro || "Existe outro lote ou navegador aberto no momento."}`);
        return;
      }
    } catch (eAg) {
      console.warn("Agente local na porta 8899 não respondeu, acionando pelo backend...", eAg);
    }

    if (!agenteAcionado) {
      // Fallback via backend local
      const resBk = await fetch("/api/jt/abrir_portal_vip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ job_id: jobId, modo: "lote" })
      });
      const dataBk = await resBk.json().catch(() => ({}));
      if (!resBk.ok) {
        alert(`⚠️ Atenção:\n\n${dataBk.erro || "Não foi possível abrir o navegador J&T."}`);
        return;
      }
      mensagemRetorno = dataBk.mensagem || "Agente J&T iniciado.";
    }

    if (typeof window.mostrarToast === 'function') {
      window.mostrarToast(`🚀 Lote [${jobId}] enviado ao Agente J&T! Emissão e geração de etiquetas em andamento...`, 'sucesso');
    }

    alert(`✅ Emissão J&T Express iniciada!\n\n` +
          `• Identificador: ${jobId}\n` +
          `• Pedidos vinculados: ${dataXml.total_gerados}\n` +
          `• Status: Emissão automática autorizada\n\n` +
          `O Agente Local Playwright efetuará a importação dos XMLs, capturará os códigos de envio (JMS) e disponibilizará as etiquetas na Aba 2 — Aguardando Impressão.`);

    // Iniciar polling leve de status para recarregar a Aba 2 assim que o robô concluir a emissão
    let tentativasPolling = 0;
    const intervalPolling = setInterval(async () => {
      tentativasPolling++;
      try {
        const rSt = await fetch("http://127.0.0.1:8899/status").catch(() => null);
        if (rSt && rSt.ok) {
          const stData = await rSt.json();
          if (stData.etapa === "CONCLUIDO" || stData.status === "DISPONIVEL") {
            clearInterval(intervalPolling);
            if (typeof window.mostrarToast === 'function') {
              window.mostrarToast(`🎉 Emissão J&T concluída! Atualizando lista de impressão...`, 'sucesso');
            }
            if (typeof carregarPrePostagensAguardando === 'function') {
              carregarPrePostagensAguardando();
            }
          }
        }
      } catch (ePoll) {}
      if (tentativasPolling > 60) clearInterval(intervalPolling); // para após 3 minutos
    }, 3000);

  } catch (err) {
    console.error("Erro no fluxo J&T:", err);
    alert(`❌ Erro no fluxo automático J&T: ${err.message}`);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }
}
window.executarFluxoAutomaticoJT = executarFluxoAutomaticoJT;

function atualizarQtdEtiquetasLinha(idx, val) {
  const qtd = Math.max(1, Math.min(20, parseInt(val, 10) || 1));
  if (todosPedidos[idx]) {
    todosPedidos[idx].qtd_etiquetas = qtd;
  }
  const inp = document.getElementById(`qtdEtqRow_${idx}`);
  if (inp && parseInt(inp.value, 10) !== qtd) {
    inp.value = qtd;
  }
}

function renderTabelaPrata(expedicoes) {
  const tableBody = document.getElementById("tableBody");
  if (!tableBody) return;

  let html = "";
  expedicoes.forEach((exp, idx) => {
    const isPedido = exp.tipo_origem === "PEDIDO";
    const badgeBg = isPedido ? "rgba(59, 130, 246, 0.2)" : "rgba(245, 158, 11, 0.2)";
    const badgeColor = isPedido ? "#60a5fa" : "#fbbf24";
    const badgeBorder = isPedido ? "#3b82f6" : "#f59e0b";
    const tipoLabel = isPedido ? "PEDIDO" : "REMESSA";
    
    const numOrigemDisplay = isPedido 
      ? (exp.numero_pedido || (exp.codigo_pedido_omie ? `#${exp.codigo_pedido_omie}` : "S/N"))
      : (exp.numero_remessa || (exp.codigo_remessa_omie ? `#${exp.codigo_remessa_omie}` : "S/N"));

    const transpTag = exp.transportadora_normalizada || "OUTROS";
    const servicoTag = exp.servico_normalizado || "OUTROS";
    const qtdAtual = (todosPedidos[idx] && todosPedidos[idx].qtd_etiquetas) ? todosPedidos[idx].qtd_etiquetas : 1;

    const seletorQtdHtml = `<div style="display: inline-flex; align-items: center; gap: 3px; background: rgba(56, 189, 248, 0.12); border: 1px solid rgba(56, 189, 248, 0.45); border-radius: 6px; padding: 2px 5px;" title="Quantidade de etiquetas / volumes a gerar para esta Nota Fiscal">
           <span style="font-size: 0.7rem; color: #38bdf8; font-weight: 700;">🏷️</span>
           <input type="number" id="qtdEtqRow_${idx}" min="1" max="20" value="${qtdAtual}" onchange="atualizarQtdEtiquetasLinha(${idx}, this.value)" onclick="this.select()" style="width: 38px; text-align: center; background: #0f172a; color: #38bdf8; border: 1px solid #334155; border-radius: 4px; padding: 2px; font-weight: 800; font-size: 0.82rem;">
         </div>`;

    const stEtq = exp.etiqueta_status || "PENDENTE";
    const isGerada = stEtq === "GERADA";
    const etqBadgeHtml = isGerada
      ? `<div style="margin-top:3px;"><span style="background:rgba(16,185,129,0.15);color:#34d399;border:1px solid rgba(16,185,129,0.35);padding:1px 6px;border-radius:4px;font-size:0.68rem;font-weight:700;">✅ ${exp.etiqueta_codigo || 'Gerada'}</span>${exp.lista_numero ? ` <span style="background:rgba(56,189,248,0.15);color:#38bdf8;padding:1px 5px;border-radius:4px;font-size:0.66rem;">Lista #${exp.lista_numero}</span>` : ''}</div>`
      : (stEtq === "CANCELADA"
        ? `<div style="margin-top:3px;"><span style="background:rgba(245,158,11,0.15);color:#fbbf24;border:1px solid rgba(245,158,11,0.35);padding:1px 6px;border-radius:4px;font-size:0.68rem;font-weight:700;">⚠️ Cancelada (Liberado reemitir)</span></div>`
        : `<div style="margin-top:3px;"><span style="background:rgba(100,116,139,0.15);color:#94a3b8;padding:1px 6px;border-radius:4px;font-size:0.66rem;">⏳ Pendente</span></div>`);

    html += `
      <tr>
        <td><input type="checkbox" class="chk-pedido" data-idx="${idx}" onchange="atualizarBotaoEmissao()" ${isGerada ? 'disabled title="Etiqueta já gerada para este pedido/NF"' : ''}></td>
        <td>
          <span style="background: ${badgeBg}; color: ${badgeColor}; border: 1px solid ${badgeBorder}; padding: 2px 8px; border-radius: 4px; font-size: 0.75rem; font-weight: 700;">
            ${tipoLabel}
          </span>
        </td>
        <td><strong style="color: #f8fafc;">${numOrigemDisplay}</strong>${etqBadgeHtml}</td>
        <td>
          <div><strong style="color: #e2e8f0;">NF ${exp.numero_nf || 'S/N'}</strong></div>
          <div style="font-size: 0.74rem; color: #38bdf8; font-weight: 600; margin-top: 2px;">📅 ${exp.data_emissao || '--/--/----'}${(!String(exp.data_emissao || '').includes(':') && exp.created_at && String(exp.created_at).length >= 16) ? ' ' + new Date(String(exp.created_at).replace(' ', 'T') + 'Z').toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'}) : ''}</div>
          <small style="color: #64748b; font-size: 0.7rem;">${exp.chave_nfe ? exp.chave_nfe.substring(0, 14) + '...' : ''}</small>
        </td>
        <td>
          <div><strong style="color: #f1f5f9;">${exp.cliente_nome || 'CLIENTE OMIE'}</strong></div>
          <small style="color: #94a3b8; font-size: 0.75rem;">CPF/CNPJ: ${exp.cliente_cpf_cnpj || 'N/I'}</small>
        </td>
        <td>
          <div style="color: #e2e8f0; font-weight: 500;">${exp.cidade || 'N/I'} / ${exp.uf || ''}</div>
          <small style="color: #64748b; font-size: 0.72rem;">${exp.cep ? 'CEP: ' + exp.cep : ''}</small>
        </td>
        <td>
          <div><strong style="color: #38bdf8;">${transpTag}</strong></div>
          <small style="color: #94a3b8; font-size: 0.75rem;">${servicoTag}</small>
        </td>
        <td><strong style="color: #10b981;">R$ ${Number(exp.valor_nf || 0).toFixed(2)}</strong></td>
        <td>
          <div style="display: flex; align-items: center; gap: 6px;">
            ${seletorQtdHtml}
            <button class="btn btn-sm btn-primary" onclick="abrirModalEditarPedido(${idx})" title="Visualizar / Editar Endereço e Quantidade de Etiquetas">✏️</button>
            <button class="btn btn-sm btn-success" onclick="emitirUnico(${idx})" ${isGerada ? 'disabled style="opacity:0.4;cursor:not-allowed;" title="Etiqueta já gerada — cancele na Aba 2 para reemitir"' : 'title="Gerar Pré-Postagem"'}>🚀</button>
          </div>
        </td>
      </tr>
    `;
  });

  tableBody.innerHTML = html;
  atualizarBotaoEmissao();
  carregarEtiquetasTotalExpress();
}

async function sincronizarComOmie() {
  const btnAtualizarOmie = document.getElementById("btnAtualizarOmie");
  const origText = btnAtualizarOmie ? btnAtualizarOmie.textContent : "";

  if (btnAtualizarOmie) {
    btnAtualizarOmie.disabled = true;
    btnAtualizarOmie.textContent = "⏳ Sincronizando com Omie (Últimos 3 dias)...";
  }

  const periodoAtual = expedicoesPrataState.periodo || "3d";
  let diasParaSincronizar = 3;
  if (periodoAtual === "hoje") diasParaSincronizar = 1;
  else if (periodoAtual === "ontem") diasParaSincronizar = 2;
  else if (periodoAtual === "7d") diasParaSincronizar = 7;
  else if (periodoAtual === "15d") diasParaSincronizar = 15;
  else if (periodoAtual === "30d") diasParaSincronizar = 30;

  try {
    const res = await fetch("/.netlify/functions/omie-sync-bronze-prata", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dias: diasParaSincronizar })
    });

    const data = await safeFetchJson(res);

    if (data.sucesso) {
      const m = data.metricas || {};
      alert(
        `✅ Sincronização Incremental Concluída!

` +
        `• NFs encontradas no Omie: ${m.quantidade_encontrada || 0}
` +
        `• NFs já existentes no Bronze: ${m.quantidade_existente || 0}
` +
        `• Novas NFs baixadas: ${m.quantidade_nova || 0}
` +
        `• Expedições enriquecidas Prata: ${m.quantidade_enriquecida || 0}
` +
        `• Remessas faturadas recentes: ${m.remessas_faturadas_encontradas || 0}
` +
        `• Remessas novas incluídas: ${m.remessas_novas || 0}
` +
        (m.remessas_erros ? `• Falhas ao consultar remessas: ${m.remessas_erros}
` : "") +
        (m.remessas_aviso ? `• Aviso: ${m.remessas_aviso}
` : "") +
        `• ConsultarPedido executados: ${m.consultar_pedido_executados || 0}
` +
        `• ConsultarRemessa executados: ${m.consultar_remessa_executados || 0}
` +
        `• Erros: ${m.quantidade_erro || 0}`
      );
      // Recarregar Turso DB Prata
      await carregarExpedicoesPrata(1);
    } else {
      alert("⚠️ Erro na sincronização com Omie: " + (data.erro || "Erro desconhecido"));
      if ((data.remessas_sync?.novas || 0) > 0) {
        await carregarExpedicoesPrata(1);
        alert(`As notas não concluíram a sincronização, mas ${data.remessas_sync.novas} remessa(s) nova(s) faturada(s) já foram incluídas na lista.`);
      }
    }
  } catch (err) {
    alert("❌ Falha na chamada de sincronização: " + err.message);
  } finally {
    if (btnAtualizarOmie) {
      btnAtualizarOmie.disabled = false;
      btnAtualizarOmie.textContent = origText;
    }
  }
}

// ABA 2: ETIQUETAS GERADAS / REIMPRESSÃO / CANCELAMENTO
function initGeradasTab() {
  const chkAll = document.getElementById("chkSelectAllAguardando");
  if (chkAll) {
    chkAll.addEventListener("change", (e) => {
      const isChecked = e.target.checked;
      const checkboxes = document.querySelectorAll("#tableBodyAguardando .chk-gerada");
      checkboxes.forEach(chk => {
        chk.checked = isChecked;
      });
    });
  }

  const tbody = document.getElementById("tableBodyAguardando");
  if (tbody) {
    tbody.addEventListener("change", (e) => {
      if (e.target && e.target.classList.contains("chk-gerada")) {
        const allChks = Array.from(document.querySelectorAll("#tableBodyAguardando .chk-gerada"));
        const allChecked = allChks.length > 0 && allChks.every(c => c.checked);
        const chkAllHeader = document.getElementById("chkSelectAllAguardando");
        if (chkAllHeader) chkAllHeader.checked = allChecked;
      }
    });
  }

  // BOTÃO EXCLUIR / CANCELAR SELECIONADOS
  document.getElementById("btnExcluirEtiquetas").addEventListener("click", async () => {
    const selecionados = Array.from(document.querySelectorAll("#tableBodyAguardando .chk-gerada:checked"));
    if (selecionados.length === 0) {
      alert("Selecione pelo menos uma pré-postagem para cancelar.");
      return;
    }

    const itensParaCancelar = selecionados.map(chk => {
      const idx = parseInt(chk.dataset.idx);
      return { idx, item: etiquetasGeradas[idx] };
    }).filter(x => x.item);

    let msg = `Deseja realmente cancelar ${itensParaCancelar.length} pré-postagens?

`;
    itensParaCancelar.forEach(x => {
      const p = x.item;
      const pedNum = p.dadosPedido?.numero_pedido || p.nf || '-';
      const nfStr = p.nf ? ` / NF ${p.nf}` : '';
      msg += `- Ped #${pedNum}${nfStr} — ${p.servico || '-'}
`;
    });
    msg += `
Esta ação cancelará as pré-postagens selecionadas.`;

    if (!confirm(msg)) return;

    const btn = document.getElementById("btnExcluirEtiquetas");
    const origText = btn ? btn.textContent : "Cancelar Selecionados";
    if (btn) { btn.disabled = true; btn.textContent = "Cancelando..."; }

    let sucessos = 0;
    const falhas = [];
    const indicesRemover = [];

    try {
      for (const x of itensParaCancelar) {
        const res = await executarCancelamentoItem(x.item);
        if (res.sucesso) {
          sucessos++;
          indicesRemover.push(x.idx);
        } else {
          falhas.push({ item: x.item, erro: res.erro });
        }
      }

      // Remover os cancelados de etiquetasGeradas (em ordem decrescente)
      indicesRemover.sort((a, b) => b - a).forEach(i => {
        etiquetasGeradas.splice(i, 1);
      });

      renderEtiquetasGeradas();
      if (typeof carregarDashboardStats === "function") carregarDashboardStats();

      let msgResumo = `Cancelados com sucesso: ${sucessos}
Falharam: ${falhas.length}`;
      if (falhas.length > 0) {
        msgResumo += `

Itens com falha:
` + falhas.map(f => `- ${f.item.objeto || f.item.nf}: ${f.erro}`).join('\n');
      }
      alert(msgResumo);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = origText; }
    }
  });

  // BOTÃO IMPRIMIR SELECIONADOS (RÓTULO + DANFE EM LOTE)
  document.getElementById("btnImprimirSelecionados").addEventListener("click", async () => {
    const selecionados = Array.from(document.querySelectorAll("#tableBodyAguardando .chk-gerada:checked"));
    if (selecionados.length === 0) {
      alert("Selecione pelo menos uma pré-postagem para imprimir os documentos.");
      return;
    }

    const btn = document.getElementById("btnImprimirSelecionados");
    const origText = btn ? btn.textContent : "Imprimir Selecionados";
    if (btn) { btn.disabled = true; btn.textContent = "Unificando Documentos..."; }

    try {
      const layoutSel = document.getElementById("selLayoutImpressao")?.value || "TERMICA_100X140";
      const { PDFDocument } = PDFLib;
      const pdfFinal = await PDFDocument.create();
      const itensComSucesso = [];

      for (const chk of selecionados) {
        const idx = parseInt(chk.dataset.idx);
        const item = etiquetasGeradas[idx];
        if (!item) continue;

        try {
          // 1. Obter Rótulo
          const rotuloBase64 = await obterPdfRotulo(item, btn);
          let jaContemDanfe = false;
          if (rotuloBase64) {
            const docRotulo = await PDFDocument.load(rotuloBase64);
            jaContemDanfe = rotuloJaContemDanfe(item, docRotulo);

            if (layoutSel === "A4_4") {
              // Layout Folha A4 - 4 por folha (distribuição em quadrantes de 105 x 148.5 mm)
              const [embRotulo] = await pdfFinal.embedPdf(docRotulo, [0]);
              const pageA4 = pdfFinal.addPage([595.28, 841.89]); // A4 Retrato
              const W_A4 = 595.28;
              const H_A4 = 841.89;
              const quadW = (W_A4 - 30) / 2;
              const quadH = (H_A4 - 30) / 2;
              const scale = Math.min(quadW / embRotulo.width, quadH / embRotulo.height);
              const drawW = embRotulo.width * scale;
              const drawH = embRotulo.height * scale;
              // Desenhar no quadrante superior esquerdo com margem
              pageA4.drawPage(embRotulo, {
                x: 10 + (quadW - drawW) / 2,
                y: H_A4 - 10 - quadH + (quadH - drawH) / 2,
                width: drawW,
                height: drawH
              });
            } else {
              // Layout Térmica 100x140 mm
              const paginasRotulo = await pdfFinal.copyPages(docRotulo, docRotulo.getPageIndices());
              paginasRotulo.forEach(p => pdfFinal.addPage(p));
            }
          }

          // 2. Obter DANFE Simplificada (ou Declaração) em página separada (apenas se o rótulo já não incluir)
          if (!jaContemDanfe) {
            const danfeBase64 = await obterPdfDanfeOuDeclaracao(item);
            if (danfeBase64) {
              const docDanfe = await PDFDocument.load(danfeBase64);
              const paginasDanfe = await pdfFinal.copyPages(docDanfe, docDanfe.getPageIndices());
              paginasDanfe.forEach(p => pdfFinal.addPage(p));
            }
          }

          itensComSucesso.push(item);
        } catch (errItem) {
          console.error(`Erro ao gerar PDF para ${item.objeto}:`, errItem);
          alert(`Erro ao gerar PDF para Pedido/NF ${item.nf || item.objeto}: ${errItem.message}`);
        }
      }

      if (itensComSucesso.length > 0) {
        // Registrar impressao no Turso (PRONTO -> ARQUIVADO) SOMENTE após geração com sucesso
        for (const item of itensComSucesso) {
          await registrarImpressaoNoTurso(item.idPrePostagem, item.objeto);
          item.statusImpressao = "ARQUIVADO";
        }

        // Remove itens impressos da Aba 2 e recarrega Aba 3
        etiquetasGeradas = etiquetasGeradas.filter(e => !itensComSucesso.includes(e));
        renderEtiquetasGeradas();
        if (typeof carregarArquivoTurso === "function") carregarArquivoTurso();

        const finalBytes = await pdfFinal.save();
        const finalBase64 = base64ArrayBuffer(finalBytes);
        imprimirPdfBase64(finalBase64);
      }
    } catch (err) {
      alert("Erro na unificação em lote: " + err.message);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = origText; }
    }
  });
}

function renderEtiquetasGeradas() {
  const tbody = document.getElementById("tableBodyAguardando");
  if (!tbody) return;

  const temTotalExpress = tbody.querySelectorAll("tr[data-total-express]").length > 0;

  if (etiquetasGeradas.length === 0) {
    if (!temTotalExpress) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Nenhuma etiqueta para impressão.</td></tr>';
    } else {
      // Remove apenas linhas que não sejam da Total Express
      tbody.querySelectorAll("tr:not([data-total-express])").forEach(row => row.remove());
    }
    const chkAll = document.getElementById("chkSelectAllAguardando");
    if (chkAll) chkAll.checked = false;
    return;
  }

  const htmlCorreios = etiquetasGeradas.map((e, idx) => {
    const pedNum = e.dadosPedido?.numero_pedido || e.nf || '-';
    const nfStr = e.nf ? (' / NF ' + e.nf) : '';
    const pedNfDisplay = 'Ped #' + pedNum + nfStr;
    const temDanfe = Boolean(e.chaveNfe && e.chaveNfe.length === 44);
    const servStr = e.servico || '-';
    const destStr = e.destinatario || '-';
    const cidStr = e.cidadeUf || '-';

    let badgeServ = '<span class="badge badge-info">' + servStr + '</span>';
    if (servStr.includes("TRANSLATINO")) {
      badgeServ = '<span class="badge" style="background: rgba(14, 165, 233, 0.2); color: #38bdf8; border: 1px solid #0284c7;">🚚 TRANSLATINO (Via Souza)</span>';
    } else if (servStr.includes("SOUZA") || servStr.includes("ENTREGA_PROPRIA")) {
      badgeServ = '<span class="badge" style="background: rgba(14, 165, 233, 0.2); color: #38bdf8; border: 1px solid #0284c7;">🚚 SOUZA</span>';
    }

    return('<tr>' +
      '<td><input type="checkbox" class="chk-gerada" data-idx="' + idx + '" checked></td>' +
      '<td><strong>' + pedNfDisplay + '</strong></td>' +
      '<td>' + badgeServ + '</td>' + 
      '<td>' + destStr + '</td>' + 
      '<td>' + cidStr + '</td>' + 
      '<td>' + 
        '<div class="btn-action-group" style="display: flex; gap: 4px; flex-wrap: wrap;">' +
          '<button class="btn btn-secondary" style="padding: 3px 6px; font-size: 0.72rem;" onclick="visualizarDocumentosObjeto(' + idx + ', this)">Visualizar Rótulo</button>' + 
          (temDanfe ? '<button class="btn btn-info" style="padding: 3px 6px; font-size: 0.72rem; background: #0284c7; color: #fff;" onclick="visualizarDanfeObjeto(' + idx + ', this)">DANFE Simplificada</button>' : ((/PAC|SEDEX|MINI|IMPRESSO|CORREIOS/i.test(servStr)) ? '<button class="btn btn-warning" style="padding: 3px 6px; font-size: 0.72rem; background: #d97706; color: #fff;" onclick="imprimirDaceCorreios(' + idx + ', this)" title="Imprimir DACE oficial dos Correios">📄 DACE</button>' : '<button class="btn btn-secondary" style="padding: 3px 6px; font-size: 0.72rem; opacity: 0.5;" disabled title="Sem Nota Fiscal">Sem NF</button>')) + 
          '<button class="btn btn-primary" style="padding: 3px 6px; font-size: 0.72rem;" onclick="imprimirDocumentosObjeto(' + idx + ', this)">Imprimir</button>' + 
          '<button class="btn btn-danger" style="padding: 3px 6px; font-size: 0.72rem;" onclick="cancelarPrePostagem(' + idx + ')">Cancelar</button>' + 
        '</div>' + 
      '</td>' + 
    '</tr>');
  }).join('');

  if (temTotalExpress) {
    tbody.querySelectorAll("tr:not([data-total-express])").forEach(row => row.remove());
    tbody.insertAdjacentHTML("beforeend", htmlCorreios);
  } else {
    tbody.innerHTML = htmlCorreios;
  }

  const chkAll = document.getElementById("chkSelectAllAguardando");
  if (chkAll) chkAll.checked = true;
}



// ==========================================================================

// Funções utilitárias de Data e Horário no Fuso de Brasília (UTC-3)
function formatarDataHoraBR(dataStr, incluirHora = true) {
  if (!dataStr) return "-";
  try {
    let s = String(dataStr).trim();
    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?(\.\d+)?$/.test(s)) {
      s = s.replace(" ", "T") + "Z";
    }
    const d = new Date(s);
    if (isNaN(d.getTime())) return String(dataStr);
    const options = {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    };
    if (incluirHora) {
      options.hour = "2-digit";
      options.minute = "2-digit";
    }
    return new Intl.DateTimeFormat("pt-BR", options).format(d);
  } catch (err) {
    return String(dataStr);
  }
}

function getHojeBrasiliaISO() {
  try {
    const d = new Date();
    const partes = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(d);
    const ano = partes.find(p => p.type === "year")?.value;
    const mes = partes.find(p => p.type === "month")?.value;
    const dia = partes.find(p => p.type === "day")?.value;
    return `${ano}-${mes}-${dia}`;
  } catch (err) {
    return new Date().toISOString().substring(0, 10);
  }
}

function getDataBrasiliaISO(dataStr) {
  if (!dataStr) return "";
  try {
    let s = String(dataStr).trim();
    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?(\.\d+)?$/.test(s)) {
      s = s.replace(" ", "T") + "Z";
    }
    const d = new Date(s);
    if (isNaN(d.getTime())) return "";
    const partes = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(d);
    const ano = partes.find(p => p.type === "year")?.value;
    const mes = partes.find(p => p.type === "month")?.value;
    const dia = partes.find(p => p.type === "day")?.value;
    return `${ano}-${mes}-${dia}`;
  } catch (err) {
    return "";
  }
}

// ABA 3: ETIQUETAS REIMPRESSÃO (ARQUIVO DE IMPRESSOS)
// ==========================================================================

let etiquetasArquivo = [];
let etiquetasArquivoFiltrados = [];

function initArquivoTab() {
  const chkAll = document.getElementById("chkSelectAllArquivo");
  if (chkAll) {
    chkAll.addEventListener("change", (e) => {
      const isChecked = e.target.checked;
      const checkboxes = document.querySelectorAll("#tableBodyArquivo .chk-arquivo");
      checkboxes.forEach(chk => {
        chk.checked = isChecked;
      });
    });
  }

  const tbody = document.getElementById("tableBodyArquivo");
  if (tbody) {
    tbody.addEventListener("change", (e) => {
      if (e.target && e.target.classList.contains("chk-arquivo")) {
        const allChks = Array.from(document.querySelectorAll("#tableBodyArquivo .chk-arquivo"));
        const allChecked = allChks.length > 0 && allChks.every(c => c.checked);
        const chkAllHeader = document.getElementById("chkSelectAllArquivo");
        if (chkAllHeader) chkAllHeader.checked = allChecked;
      }
    });
  }

  const btnFiltrar = document.getElementById("btnFiltrarArquivo");
  if (btnFiltrar) {
    btnFiltrar.addEventListener("click", async () => {
      await carregarArquivoTurso();
    });
  }

  const inputBusca = document.getElementById("filterArqBusca");
  if (inputBusca) {
    inputBusca.addEventListener("input", aplicarFiltrosArquivo);
  }

  const selServico = document.getElementById("filterArqServico");
  if (selServico) {
    selServico.addEventListener("change", aplicarFiltrosArquivo);
  }

  const inputDtInicio = document.getElementById("filterArqDataInicio");
  const inputDtFim = document.getElementById("filterArqDataFim");
  const hoje = getHojeBrasiliaISO();
  // Inicializa o filtro de reimpressão com os últimos 15 dias para exibir histórico recente
  const d15 = new Date(Date.now() - 15 * 86400000);
  const ano15 = d15.getFullYear();
  const mes15 = String(d15.getMonth() + 1).padStart(2, '0');
  const dia15 = String(d15.getDate()).padStart(2, '0');
  const d15Str = `${ano15}-${mes15}-${dia15}`;
  if (inputDtInicio && !inputDtInicio.value) inputDtInicio.value = d15Str;
  if (inputDtFim && !inputDtFim.value) inputDtFim.value = hoje;
  if (inputDtInicio) inputDtInicio.addEventListener("change", aplicarFiltrosArquivo);
  if (inputDtFim) inputDtFim.addEventListener("change", aplicarFiltrosArquivo);

  const btnReimprimirSel = document.getElementById("btnReimprimirSelecionados");
  if (btnReimprimirSel) {
    btnReimprimirSel.addEventListener("click", async () => {
      const selecionados = Array.from(document.querySelectorAll("#tableBodyArquivo .chk-arquivo:checked"));
      if (selecionados.length === 0) {
        alert("Selecione pelo menos uma pré-postagem para reimprimir.");
        return;
      }

      const origText = btnReimprimirSel.textContent;
      btnReimprimirSel.disabled = true;
      btnReimprimirSel.textContent = "⏳ Unificando Reimpressões...";

      try {
        const { PDFDocument } = PDFLib;
        const pdfFinal = await PDFDocument.create();
        let gerouAlgum = false;

        for (const chk of selecionados) {
          const idx = parseInt(chk.dataset.idx);
          const item = etiquetasArquivoFiltrados[idx];
          if (!item) continue;

          try {
            const rotuloBase64 = await obterPdfRotulo(item, btnReimprimirSel);
            let jaContemDanfe = false;
            if (rotuloBase64) {
              const docRotulo = await PDFDocument.load(rotuloBase64);
              jaContemDanfe = rotuloJaContemDanfe(item, docRotulo);
              const paginasRotulo = await pdfFinal.copyPages(docRotulo, docRotulo.getPageIndices());
              paginasRotulo.forEach(p => pdfFinal.addPage(p));
            }

            if (!jaContemDanfe) {
              const danfeBase64 = await obterPdfDanfeOuDeclaracao(item);
              if (danfeBase64) {
                const docDanfe = await PDFDocument.load(danfeBase64);
                const paginasDanfe = await pdfFinal.copyPages(docDanfe, docDanfe.getPageIndices());
                paginasDanfe.forEach(p => pdfFinal.addPage(p));
              }
            }

            gerouAlgum = true;
          } catch (errItem) {
            console.error(`Erro ao reimprimir item ${item.objeto}:`, errItem);
          }
        }

        if (gerouAlgum) {
          const finalBytes = await pdfFinal.save();
          const finalBase64 = base64ArrayBuffer(finalBytes);
          imprimirPdfBase64(finalBase64);
        }
      } catch (err) {
        alert("Erro na reimpressão em lote: " + err.message);
      } finally {
        btnReimprimirSel.disabled = false;
        btnReimprimirSel.textContent = origText;
      }
    });
  }
}

async function carregarArquivoTurso() {
  try {
    const dtIni = document.getElementById("filterArqDataInicio")?.value || "";
    const dtFim = document.getElementById("filterArqDataFim")?.value || "";
    const qs = new URLSearchParams({ action: "list_prepostagens", limit: "500" });
    if (dtIni) qs.append("data_inicio", dtIni);
    if (dtFim) qs.append("data_fim", dtFim);
    const res = await fetch(`/.netlify/functions/turso-db?${qs.toString()}`);
    const data = await safeFetchJson(res);
    if (!res.ok || data.ok === false || data.error) {
      console.error("Erro ao carregar arquivo Turso:", data);
      const tbody = document.getElementById("tableBodyArquivo");
      if (tbody) {
        const errMsg = data.error || data.message || `Status HTTP ${res.status}`;
        tbody.innerHTML = `<tr><td colspan="6" class="empty-state" style="color: #f87171;">
          ⚠️ Erro ao consultar arquivo no Turso DB: <strong>${errMsg}</strong><br>
          <small style="color: #94a3b8;">Verifique se as variáveis <code>CORREIOS_TURSO_URL</code> e <code>CORREIOS_TURSO_TOKEN</code> estão configuradas na Vercel (Project Settings &rarr; Environment Variables) com o banco gestoretiquetas.</small>
        </td></tr>`;
      }
      return;
    }
    if (data.prepostagens && data.prepostagens.length > 0) {
      etiquetasArquivo = data.prepostagens.filter(p => {
        const estaCancelado = p.cancelado === 1 || p.cancelado === "1" || p.cancelado === true || p.status_cancelamento === "CANCELADO";
        const statusImp = (p.status_impressao || "").toUpperCase();
        return (statusImp === "ARQUIVADO" || statusImp === "IMPRESSO") && !estaCancelado;
      }).map(p => ({
        id: p.id,
        idRegistro: p.id,
        idPrePostagem: p.id_prepostagem,
        objeto: p.codigo_objeto || p.id_prepostagem || `OBJ_${p.id}`,
        servico: p.servico,
        destinatario: p.destinatario,
        cidadeUf: `${p.cidade || ''}/${p.uf || ''}`,
        nf: p.numero_nf,
        chaveNfe: p.chave_nfe || "",
        createdAt: p.created_at || "",
        idRecibo: p.id_recibo_atual,
        statusRotulo: p.status_rotulo || "PENDENTE",
        statusImpressao: p.status_impressao || "IMPRESSO",
        obs_entrega: p.obs_entrega || "",
        dadosPedido: {
          numero_pedido: p.pedido,
          numero_nf: p.numero_nf,
          chave_nfe: p.chave_nfe,
          forma_envio: p.servico,
          obs_entrega: p.obs_entrega || "",
          destinatario: {
            nome: p.destinatario,
            cpfCnpj: p.cpf_cnpj_destinatario,
            endereco: {
              logradouro: p.logradouro,
              numero: p.numero,
              complemento: p.complemento || "",
              bairro: p.bairro || "",
              cidade: p.cidade,
              uf: p.uf,
              cep: p.cep
            }
          }
        }
      }));
    } else {
      etiquetasArquivo = [];
    }
    aplicarFiltrosArquivo();
  } catch (err) {
    console.error("Erro ao carregar arquivo de reimpressão do Turso:", err);
  }
}

function aplicarFiltrosArquivo() {
  const busca = (document.getElementById("filterArqBusca")?.value || "").toLowerCase().trim();
  const servicoSel = document.getElementById("filterArqServico")?.value || "TODOS";
  const dtInicioStr = document.getElementById("filterArqDataInicio")?.value || "";
  const dtFimStr = document.getElementById("filterArqDataFim")?.value || "";

  etiquetasArquivoFiltrados = etiquetasArquivo.filter(item => {
    // Filtro Texto
    if (busca) {
      const ped = String(item.dadosPedido?.numero_pedido || "").toLowerCase();
      const nf = String(item.nf || "").toLowerCase();
      const dest = String(item.destinatario || "").toLowerCase();
      const obj = String(item.objeto || "").toLowerCase();
      if (!ped.includes(busca) && !nf.includes(busca) && !dest.includes(busca) && !obj.includes(busca)) {
        return false;
      }
    }

    // Filtro Servico
    if (servicoSel !== "TODOS") {
      const s = (item.servico || "").toUpperCase();
      if (servicoSel === "IMPRESSO_MODICO" && !s.includes("MODICO")) return false;
      if (servicoSel === "PAC" && !s.includes("PAC")) return false;
      if (servicoSel === "SEDEX" && !s.includes("SEDEX")) return false;
      if (servicoSel === "MINI ENVIOS" && !s.includes("MINI")) return false;
      if (servicoSel === "TOTAL_EXPRESS" && !s.includes("TOTAL") && !s.includes("EXP") && !s.includes("STD")) return false;
      if (servicoSel === "ENTREGA_PROPRIA" && !s.includes("SOUZA") && !s.includes("ENTREGA") && !s.includes("GUARITA") && !s.includes("ESTOQUE")) return false;
    }

    // Filtro Data já aplicado diretamente no backend (list_prepostagens)
    return true;
  });

  renderEtiquetasArquivo(etiquetasArquivoFiltrados);
}

let paginaAtualArquivo = 1;
let itensPorPaginaArquivo = 25;

function mudarLimiteArquivo() {
  const sel = document.getElementById("selLimitArquivo");
  itensPorPaginaArquivo = parseInt(sel ? sel.value : "25", 10) || 25;
  paginaAtualArquivo = 1;
  renderEtiquetasArquivo(etiquetasArquivoFiltrados);
}
window.mudarLimiteArquivo = mudarLimiteArquivo;

function mudarPaginaArquivo(delta) {
  const totalPags = Math.max(1, Math.ceil((etiquetasArquivoFiltrados || []).length / itensPorPaginaArquivo));
  const nova = paginaAtualArquivo + delta;
  if (nova >= 1 && nova <= totalPags) {
    paginaAtualArquivo = nova;
    renderEtiquetasArquivo(etiquetasArquivoFiltrados);
  }
}
window.mudarPaginaArquivo = mudarPaginaArquivo;

function renderEtiquetasArquivo(lista) {
  const tbody = document.getElementById("tableBodyArquivo");
  const countSpan = document.getElementById("totalCountArquivo");
  if (countSpan) countSpan.textContent = lista.length;

  const totalPags = Math.max(1, Math.ceil(lista.length / itensPorPaginaArquivo));
  if (paginaAtualArquivo > totalPags) paginaAtualArquivo = totalPags;
  const infoSpan = document.getElementById("infoPaginacaoArquivo");
  if (infoSpan) infoSpan.textContent = `Página ${paginaAtualArquivo} de ${totalPags}`;
  const btnPrev = document.getElementById("btnPrevArquivo");
  const btnNext = document.getElementById("btnNextArquivo");
  if (btnPrev) btnPrev.disabled = paginaAtualArquivo <= 1;
  if (btnNext) btnNext.disabled = paginaAtualArquivo >= totalPags;

  if (!tbody) return;

  if (lista.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Nenhuma etiqueta no arquivo de reimpressão.</td></tr>';
    const chkAll = document.getElementById("chkSelectAllArquivo");
    if (chkAll) chkAll.checked = false;
    return;
  }

  const inicio = (paginaAtualArquivo - 1) * itensPorPaginaArquivo;
  const paginaLista = lista.slice(inicio, inicio + itensPorPaginaArquivo);

  tbody.innerHTML = paginaLista.map((e, idx) => {
    const pedNum = e.dadosPedido?.numero_pedido || e.nf || '-';
    const nfStr = e.nf ? (' / NF ' + e.nf) : '';
    const pedNfDisplay = 'Ped #' + pedNum + nfStr;
    const temDanfe = Boolean(e.chaveNfe && e.chaveNfe.length === 44);
    const servStr = e.servico || '-';
    const destStr = e.destinatario || '-';
    const dataHoraStr = formatarDataHoraBR(e.createdAt);

    return('<tr>' +
      '<td><input type="checkbox" class="chk-arquivo" data-idx="' + idx + '" checked></td>' +
      '<td><strong>' + pedNfDisplay + '</strong></td>' +
      '<td><span class="badge badge-info">' + servStr + '</span></td>' +
      '<td>' + destStr + '</td>' +
      '<td>' + ((e.numeroLista || e.numero_lista) ? '<span class="badge badge-success" style="background:#059669;color:#fff;">Lista #' + (e.numeroLista || e.numero_lista) + '</span>' : '<span class="badge badge-secondary">Não gerada</span>') + '</td>' +
      '<td style="font-size: 0.8rem; color: #94a3b8; white-space: nowrap;">' + dataHoraStr + '</td>' +
      '<td>' +
        '<div class="btn-action-group" style="display: flex; gap: 4px; flex-wrap: wrap;">' +
          '<button class="btn btn-secondary" style="padding: 3px 6px; font-size: 0.72rem;" onclick="visualizarDocumentosObjetoArquivo(' + idx + ', this)">Visualizar Rótulo</button>' +
          (temDanfe ? '<button class="btn btn-info" style="padding: 3px 6px; font-size: 0.72rem; background: #0284c7; color: #fff;" onclick="visualizarDanfeObjetoArquivo(' + idx + ', this)">DANFE Simplificada</button>' : ((/PAC|SEDEX|MINI|IMPRESSO|CORREIOS/i.test(servStr)) ? '<button class="btn btn-warning" style="padding: 3px 6px; font-size: 0.72rem; background: #d97706; color: #fff;" onclick="imprimirDaceDireto(\'' + (e.codigoObjeto || e.codigo_objeto || '') + '\', \'' + (e.idPrePostagem || e.id_prepostagem || '') + '\', this)" title="Imprimir DACE oficial dos Correios">📄 DACE</button>' : '<button class="btn btn-secondary" style="padding: 3px 6px; font-size: 0.72rem; opacity: 0.5;" disabled title="Sem Nota Fiscal">Sem NF</button>')) +
          '<button class="btn btn-primary" style="padding: 3px 6px; font-size: 0.72rem;" onclick="reimprimirDocumentosObjetoArquivo(' + idx + ', this)">Reimprimir</button>' +
          '<button class="btn btn-danger" style="padding: 3px 6px; font-size: 0.72rem;" onclick="cancelarPrePostagemArquivo(' + idx + ')">Cancelar</button>' +
        '</div>' +
      '</td>' +
    '</tr>');
  }).join('');

  const chkAll = document.getElementById("chkSelectAllArquivo");
  if (chkAll) chkAll.checked = true;
}

async function visualizarDocumentosObjetoArquivo(idx, btnElement = null) {
  const item = etiquetasArquivoFiltrados[idx];
  if (!item) return;

  const btnOriginal = btnElement ? btnElement.textContent : "";
  if (btnElement) { btnElement.disabled = true; btnElement.textContent = "⌛ Processando..."; }

  try {
    const rotuloBase64 = await obterPdfRotulo(item, btnElement);
    await visualizarPdfBase64(rotuloBase64);
  } catch (err) {
    alert(`[ERRO_ABERTURA_PDF]: ${err.message}`);
  } finally {
    if (btnElement) { btnElement.disabled = false; btnElement.textContent = btnOriginal; }
  }
}

async function visualizarDanfeObjetoArquivo(idx, btnElement = null) {
  const item = etiquetasArquivoFiltrados[idx];
  if (!item) return;

  const btnOriginal = btnElement ? btnElement.textContent : "";
  if (btnElement) { btnElement.disabled = true; btnElement.textContent = "⌛ Processando..."; }

  try {
    const danfeBase64 = await obterPdfDanfeOuDeclaracao(item);
    const blob = base64ToBlob(danfeBase64, "application/pdf");
    const blobUrl = URL.createObjectURL(blob);
    const win = window.open(blobUrl, "_blank");
    if (win) {
      win.focus();
    } else {
      alert("Bloqueador de pop-ups impediu a abertura do documento fiscal. Por favor, libere os pop-ups.");
    }
  } catch (err) {
    alert(err.message);
  } finally {
    if (btnElement) { btnElement.disabled = false; btnElement.textContent = btnOriginal; }
  }
}

async function reimprimirDocumentosObjetoArquivo(idx, btnElement = null) {
  const item = etiquetasArquivoFiltrados[idx];
  if (!item) return;

  const btnOriginal = btnElement ? btnElement.textContent : "";
  if (btnElement) { btnElement.disabled = true; btnElement.textContent = "⌛ Processando..."; }

  try {
    const rotuloBase64 = await obterPdfRotulo(item, btnElement);
    const { PDFDocument } = PDFLib;
    const pdfItem = await PDFDocument.create();

    let jaContemDanfe = false;
    if (rotuloBase64) {
      const docRotulo = await PDFDocument.load(rotuloBase64);
      jaContemDanfe = rotuloJaContemDanfe(item, docRotulo);
      const paginasRotulo = await pdfItem.copyPages(docRotulo, docRotulo.getPageIndices());
      paginasRotulo.forEach(p => pdfItem.addPage(p));
    }

    if (!jaContemDanfe) {
      const danfeBase64 = await obterPdfDanfeOuDeclaracao(item);
      if (danfeBase64) {
        const docDanfe = await PDFDocument.load(danfeBase64);
        const paginasDanfe = await pdfItem.copyPages(docDanfe, docDanfe.getPageIndices());
        paginasDanfe.forEach(p => pdfItem.addPage(p));
      }
    }

    const finalBytes = await pdfItem.save();
    const finalBase64 = base64ArrayBuffer(finalBytes);

    imprimirPdfBase64(finalBase64);
  } catch (err) {
    alert(`[ERRO_REIMPRESSAO]: ${err.message}`);
  } finally {
    if (btnElement) { btnElement.disabled = false; btnElement.textContent = btnOriginal; }
  }
}



// ==========================================================================
// OBTENÇÃO E VISUALIZAÇÃO DE RÓTULOS E DOCUMENTOS
// ==========================================================================

function visualizarPdfBase64(pdfBase64) {
  if (!pdfBase64) return;
  const blob = base64ToBlob(pdfBase64, "application/pdf");
  const blobUrl = URL.createObjectURL(blob);
  const win = window.open(blobUrl, "_blank");
  if (win) {
    win.focus();
  } else {
    alert("Bloqueador de pop-ups impediu a abertura do documento. Por favor, libere os pop-ups.");
  }
}

async function obterPdfRotulo(item, btnElement = null) {
  if (!item) return null;

  // 1. Se ja houver pdfBase64 em memoria no item
  if (item.pdfBase64) {
    return item.pdfBase64;
  }

  const serv = (item.servico || "").toUpperCase();
  const idPre = item.idPrePostagem || item.id_prepostagem || "";
  const isJT = serv.includes("J&T") || /^JT(?:_|\s)/.test(serv) || idPre.startsWith("JT_");
  if (isJT) {
    const billCode = item.billCode || item.objeto || item.codigoObjeto || item.codigo_objeto;
    const numPed = item.pedido || item.dadosPedido?.numero_pedido || item.numero_pedido || "";
    const numNf = item.numero_nf || item.dadosPedido?.numero_nf || "";

    // 0. Tentar primeiro resgatar o PDF salvo no banco Turso DB (rotulo_pdf_base64)
    if (item.rotulo_pdf_base64 && String(item.rotulo_pdf_base64).length > 50) {
      return item.rotulo_pdf_base64;
    }
    try {
      const resDbRot = await fetch(`/.netlify/functions/turso-db?action=get_rotulo_jt&codigo_objeto=${encodeURIComponent(billCode)}&numero_nf=${encodeURIComponent(numNf || numPed || '')}`);
      const dataDbRot = await resDbRot.json();
      if (dataDbRot && dataDbRot.sucesso && dataDbRot.rotulo_pdf_base64 && String(dataDbRot.rotulo_pdf_base64).length > 50) {
        return dataDbRot.rotulo_pdf_base64;
      }
    } catch (eDbRot) {
      console.warn("Aviso ao buscar rotulo_pdf_base64 no Turso DB:", eDbRot);
    }

    // 1. Tentar resgatar o PDF oficial baixado pelo Agente Local em data/etiquetas_jt
    try {
      const termoArq = numPed || numNf || billCode;
      if (termoArq) {
        const resLocal = await fetch(`data/etiquetas_jt/Etiqueta_JT_${termoArq}.pdf`);
        if (resLocal.ok) {
          const blobLocal = await resLocal.blob();
          const buf = await blobLocal.arrayBuffer();
          
          // Ajustar proporcionalmente para formato térmico oficial 100x140 mm (283.46 x 396.85 pt)
          try {
            const { PDFDocument } = PDFLib;
            const srcDoc = await PDFDocument.load(buf);
            const p0 = srcDoc.getPages()[0];
            const mediaBox = p0.getMediaBox();

            const W_TARGET = 100 * (72 / 25.4); // 283.46 pt
            const H_TARGET = 140 * (72 / 25.4); // 396.85 pt

            // Se o documento não for exatamente 100x140mm (ex: original J&T 215x368 pt ou folha grande),
            // centralizar proporcionalmente na folha térmica padrão 100x140mm
            const diffW = Math.abs(mediaBox.width - W_TARGET);
            const diffH = Math.abs(mediaBox.height - H_TARGET);

            if (diffW > 5 || diffH > 5) {
              const outDoc = await PDFDocument.create();
              const [embedded] = await outDoc.embedPdf(srcDoc, [0]);
              const outPage = outDoc.addPage([W_TARGET, H_TARGET]);

              // Margem segura de 4pt
              const scale = Math.min((W_TARGET - 8) / embedded.width, (H_TARGET - 8) / embedded.height);
              const drawW = embedded.width * scale;
              const drawH = embedded.height * scale;
              const drawX = (W_TARGET - drawW) / 2;
              const drawY = (H_TARGET - drawH) / 2;

              outPage.drawPage(embedded, {
                x: drawX,
                y: drawY,
                width: drawW,
                height: drawH
              });

              const outBytes = await outDoc.save();
              const b64Ajustado = base64ArrayBuffer(outBytes);
              item.pdfBase64 = b64Ajustado;
              return b64Ajustado;
            }
          } catch (eFit) {
            console.warn("Aviso ao ajustar proporções do PDF J&T:", eFit);
          }

          const b64 = base64ArrayBuffer(buf);
          if (b64) {
            item.pdfBase64 = b64;
            return b64;
          }
        }
      }
    } catch (eLocal) {
      console.warn("Aviso ao buscar PDF local J&T:", eLocal);
    }

    // 2. Se não encontrou o arquivo local, tentar via API J&T se houver billCode
    if (!billCode) throw new Error("Etiqueta J&T sem código de envio confirmado ou arquivo PDF local.");
    const response = await fetch("/.netlify/functions/jt-express?action=printOrder", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ billCode, printSize: 0 })
    });
    const data = await safeFetchJson(response);
    if (!response.ok || !data.sucesso || !data.pdfBase64) {
      throw new Error(data.erro || "Não foi possível obter o PDF oficial da etiqueta J&T.");
    }
    item.pdfBase64 = data.pdfBase64;
    return data.pdfBase64;
  }
  if (serv === "RETIRADA_GUARITA" || serv === "RETIRADA_ESTOQUE") {
    const pdfB64 = await gerarRotuloRetiradaLocalPdf(item);
    item.pdfBase64 = pdfB64;
    return pdfB64;
  }
  const isTotalExpress = serv.includes("TOTAL") || serv === "EXP" || serv === "STD" || idPre.startsWith("TOTAL_EXPRESS_") || (item.objeto && item.objeto.toUpperCase().startsWith("TX"));
  if (isTotalExpress) {
    const awb = item.objeto || idPre.replace("TOTAL_EXPRESS_", "");
    try {
      const resTot = await fetch("/.netlify/functions/total-express?action=etiqueta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ awb: awb, pedido: item.dadosPedido || item })
      });
      const dataTot = await safeFetchJson(resTot);
      if (dataTot && dataTot.pdfBase64) {
        item.pdfBase64 = dataTot.pdfBase64;
        return dataTot.pdfBase64;
      }
      throw new Error(dataTot?.erro || "Não foi possível carregar a etiqueta oficial da Total Express.");
    } catch (eTot) {
      console.error("Falha ao obter rótulo Total Express:", eTot);
      throw eTot;
    }
  }

  const isSouza = serv.includes("SOUZA") || serv.includes("ENTREGA_PROPRIA") || serv.includes("LOCAL") || serv.includes("TRANSLATINO") || (item.objeto && item.objeto.startsWith("SZ")) || idPre.startsWith("SOUZA_");
  const isModico = serv.includes("MODICO") || serv.includes("20133") || serv.includes("20192") || (item.objeto && (item.objeto.startsWith("YD") || item.objeto.startsWith("YK") || item.objeto.startsWith("JA"))) || idPre.startsWith("MODICO_");

  // Rótulo Dedicado Souza / Entrega Própria (Fortaleza e RMF)
  if (isSouza) {
    const pdfB64 = await gerarRotuloSouzaLocalPdf(item);
    item.pdfBase64 = pdfB64;
    return pdfB64;
  }

  // 2. Se for SEDEX, PAC ou MINI ENVIOS -> sempre priorizar o gerador padronizado interno fiel ao Portal Postal
  // Se for Impresso Modico ou idPre local -> usar gerador padronizado interno
  const isCwsEncomenda = serv.includes("SEDEX") || serv.includes("PAC") || serv.includes("MINI") || (item.objeto && (item.objeto.startsWith("AE") || item.objeto.startsWith("AP") || item.objeto.startsWith("AV")));

  if (isModico || isCwsEncomenda || !idPre || idPre.startsWith("MODICO_") || idPre.startsWith("ID_")) {
    const pdfB64 = await gerarRotuloPadronizadoInternoPdf(item, isModico ? "MODICO" : null);
    item.pdfBase64 = pdfB64;
    return pdfB64;
  }

  // 3. Se for CWS PAC/SEDEX/MINI com idPrePostagem -> consultar endpoint correios-rotulo
  try {
    const payloadRot = {
      tipoRotulo: "P",
      formatoRotulo: "ET"
    };
    if (item.objeto || item.codigo_objeto) {
      payloadRot.codigosObjeto = [item.objeto || item.codigo_objeto];
    }
    if (idPre && !idPre.startsWith("MODICO_") && !idPre.startsWith("ID_")) {
      payloadRot.idsPrePostagem = [idPre];
    }

    const resRot = await fetch("/.netlify/functions/correios-rotulo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payloadRot)
    });
    const dataRot = await safeFetchJson(resRot);
    if (dataRot && dataRot.pdfBase64) {
      // Ajusta para formato térmico (100x150mm) se o CWS retornar em folha A4
      let finalPdfB64 = dataRot.pdfBase64;
      try {
        const { PDFDocument } = PDFLib;
        const binPdf = window.atob(dataRot.pdfBase64);
        const u8 = new Uint8Array(binPdf.length);
        for (let i = 0; i < binPdf.length; i++) u8[i] = binPdf.charCodeAt(i);
        const cwsDoc = await PDFDocument.load(u8);
        const pages = cwsDoc.getPages();
        if (pages.length > 0) {
          const p0 = pages[0];
          const mediaBox = p0.getMediaBox();
          if (mediaBox.width > 400 || mediaBox.height > 600) {
            // Documento veio em folha A4 (595 x 842 pt). Aplica crop na etiqueta (300 x 453 pt)
            p0.setCropBox(9.6, 488.0, 290.0, 348.0);
            p0.setMediaBox(9.6, 488.0, 290.0, 348.0);
            finalPdfB64 = base64ArrayBuffer(await cwsDoc.save());
          }
        }
      } catch (eCrop) {
        console.warn("Aviso ao ajustar crop da etiqueta CWS:", eCrop);
      }
      item.pdfBase64 = finalPdfB64;
      return finalPdfB64;
    }
  } catch (errCws) {
    console.warn("Falha ao obter rotulo CWS, usando gerador padronizado interno:", errCws);
  }

  // Fallback: Gerador padronizado interno
  const pdfFallback = await gerarRotuloPadronizadoInternoPdf(item);
  item.pdfBase64 = pdfFallback;
  return pdfFallback;
}

async function visualizarDocumentosObjeto(idx, btnElement = null) {
  const item = etiquetasGeradas[idx];
  if (!item) return;

  const btnOriginal = btnElement ? btnElement.textContent : "";
  if (btnElement) { btnElement.disabled = true; btnElement.textContent = "⌛ Processando..."; }

  try {
    const rotuloBase64 = await obterPdfRotulo(item, btnElement);
    visualizarPdfBase64(rotuloBase64);
  } catch (err) {
    alert(`[ERRO_ABERTURA_PDF]: ${err.message}`);
  } finally {
    if (btnElement) { btnElement.disabled = false; btnElement.textContent = btnOriginal; }
  }
}

async function visualizarDanfeObjeto(idx, btnElement = null) {
  const item = etiquetasGeradas[idx];
  if (!item) return;

  const btnOriginal = btnElement ? btnElement.textContent : "";
  if (btnElement) { btnElement.disabled = true; btnElement.textContent = "⌛ Processando..."; }

  try {
    const danfeBase64 = await obterPdfDanfeOuDeclaracao(item);
    visualizarPdfBase64(danfeBase64);
  } catch (err) {
    alert(err.message);
  } finally {
    if (btnElement) { btnElement.disabled = false; btnElement.textContent = btnOriginal; }
  }
}



// ==========================================================================
// HELPERS CONVERSÃO E NAVEGAÇÃO DE PDF (BASE64 / BLOB / TURSO / FISCAL)
// ==========================================================================

function base64ArrayBuffer(arrayBuffer) {
  let binary = "";
  const bytes = new Uint8Array(arrayBuffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function base64ToBlob(base64, type = "application/pdf") {
  const binStr = window.atob(base64);
  const len = binStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new Blob([bytes], { type });
}

function imprimirPdfBase64(pdfBase64) {
  if (!pdfBase64) return;
  const blob = base64ToBlob(pdfBase64, "application/pdf");
  const blobUrl = URL.createObjectURL(blob);
  const win = window.open(blobUrl, "_blank");
  if (win) {
    win.focus();
  } else {
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = `documento_${Date.now()}.pdf`;
    link.click();
  }
}

async function registrarImpressaoNoTurso(idPrePostagem, codigoObjeto) {
  try {
    await fetch("/.netlify/functions/turso-db?action=register_impressao", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id_prepostagem: idPrePostagem || "",
        codigo_objeto: codigoObjeto || "",
        usuario_impressao: "OPERADOR"
      })
    });
  } catch (err) {
    console.error("Erro ao registrar status de impressão no Turso:", err);
  }
}

function extrairDadosFiscaisReais(item) {
  const ped = item.dadosPedido || {};
  const chaveNfe = item.chaveNfe || ped.chave_nfe || "";
  const nf = item.nf || ped.numero_nf || "";
  const temChaveReal = Boolean(chaveNfe && chaveNfe.length === 44);

  return {
    temChaveReal,
    chaveNfe,
    nf,
    origemChave: temChaveReal ? "DADOS_NFE" : "AUSENTE",
    valorTotal: ped.valor_total !== undefined ? ped.valor_total : null,
    protocolo: ped.protocolo || null,
    dataEmissao: ped.data_emissao || null,
    dataAutorizacao: ped.data_autorizacao || null,
    emitente: ped.emitente || null,
    destinatario: ped.destinatario || null
  };
}

async function obterPdfDanfeOuDeclaracao(item) {
  if (!item) return null;

  // Pedidos do Roberto Souza, Retirada em Estoque ou Retirada em Guarita NÃO precisam de DANFE Simplificada (apenas etiqueta principal)
  const transpUpper = ((item.transportadora || "") + " " + (item.transportadora_normalizada || "") + " " + (item.servico || "")).toUpperCase();
  const isSouza = transpUpper.includes("SOUZA") || transpUpper.includes("ENTREGA_PROPRIA") || (item.objeto && String(item.objeto).startsWith("SZ"));
  const isRetirada = transpUpper.includes("RETIRADA_ESTOQUE") || transpUpper.includes("RETIRADA_GUARITA") || transpUpper.includes("RETIRADA");
  if (isSouza || isRetirada) {
    return null;
  }

  const fiscal = extrairDadosFiscaisReais(item);

  if (fiscal.temChaveReal) {
    const ped = item.dadosPedido || {};
    const emit = fiscal.emitente || {
      nome: "COMUNIDADE CATOLICA SHALOM",
      cnpj: "07.044.456/0003-64",
      ie: "068937741",
      logradouro: "RUA BERRA BODE - JAMBREIRO",
      numero: "S/N",
      bairro: "BERRA BODE",
      cidade: "Aquiraz",
      uf: "CE",
      cep: "61700-000"
    };

    // Buscar dados do destinatário com fallback prioritário em múltiplos níveis:
    // 1. fiscal.destinatario (se veio dos dados da NFe / dadosPedido)
    // 2. item.dadosPedido?.destinatario (objeto estruturado)
    // 3. item direto (destinatario, cpf_cnpj_destinatario, logradouro, numero, bairro, cidade, uf, cep salvos no Turso)
    // 4. Fallback padrão
    const destP = ped.destinatario || {};
    const endP = destP.endereco || {};

    const nomeDest = fiscal.destinatario?.nome || destP.nome || item.destinatario || "Cliente";
    const docDest = fiscal.destinatario?.cpfCnpj || destP.cpfCnpj || ped.cpf_cnpj_destinatario || item.cpf_cnpj_destinatario || "";
    const logrDest = fiscal.destinatario?.logradouro || endP.logradouro || ped.logradouro || item.logradouro || "";
    const numDest = fiscal.destinatario?.numero || endP.numero || ped.numero || item.numero || "S/N";
    const cidDest = fiscal.destinatario?.cidade || endP.cidade || ped.cidade || item.cidade || "";
    const ufDest = fiscal.destinatario?.uf || endP.uf || ped.uf || item.uf || "";
    const cepDest = fiscal.destinatario?.cep || endP.cep || ped.cep || item.cep || "";

    const dest = {
      nome: nomeDest,
      cpfCnpj: String(docDest).replace(/\D/g, ""),
      logradouro: logrDest,
      numero: numDest,
      cidade: cidDest,
      uf: ufDest,
      cep: cepDest
    };

    const payloadDanfe = {
      chaveNfe: fiscal.chaveNfe,
      nNF: String(fiscal.nf),
      serie: "1",
      dhEmi: fiscal.dataEmissao || new Date().toLocaleString(),
      nProt: fiscal.protocolo || null,
      dhRecbto: fiscal.dataAutorizacao || null,
      tpNF: "1",
      vNF: fiscal.valorTotal !== null ? fiscal.valorTotal : 0.00,
      emitente: emit,
      destinatario: dest
    };

    const resDanfe = await fetch("/.netlify/functions/danfe-simplificada", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ danfe: payloadDanfe })
    });

    const dataDanfe = await safeFetchJson(resDanfe);
    if (dataDanfe && dataDanfe.pdfBase64) return dataDanfe.pdfBase64;
    throw new Error(dataDanfe?.error || "Erro ao gerar DANFE Simplificada");
  }

  // Se for entrega avulsa (SEM_NF) ou serviço sem nota fiscal, não lançar erro impeditivo de DANFE
  const pedInfo = item.dadosPedido || {};
  const isAvulso = item.tipo_item === "AVULSO" || pedInfo.tipo_item === "AVULSO" || fiscal.nf === "SEM_NF" || item.pedido === "AVULSO" || item.nf === "SEM_NF";
  if (isAvulso || !fiscal.nf || fiscal.nf === "-" || fiscal.nf === "0") {
    return null;
  }

  if (fiscal.nf && fiscal.nf !== "-" && fiscal.nf !== "0") {
    throw new Error(`[CHAVE_NFE_AUSENTE] Não é possível gerar DANFE Simplificada para a NF ${fiscal.nf} pois a Chave NF-e está ausente.`);
  }

  // Declaração de Conteúdo fallback
  const { PDFDocument, StandardFonts } = PDFLib;
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

  page.drawText("DECLARAÇÃO DE CONTEÚDO", { x: 180, y: 800, size: 14, font: fontBold });
  page.drawText(`Destinatário: ${item.destinatario || "-"}`, { x: 50, y: 760, size: 10, font: fontReg });
  page.drawText(`Cidade/UF: ${item.cidadeUf || "-"}`, { x: 50, y: 740, size: 10, font: fontReg });

  const bytes = await pdfDoc.save();
  return base64ArrayBuffer(bytes);
}

function rotuloJaContemDanfe(item, docRotulo) {
  if (docRotulo && docRotulo.getPageCount() > 1) return true;
  const serv = String(item?.servico || "").toUpperCase();
  const idPre = String(item?.idPrePostagem || "");
  const obj = String(item?.objeto || "").toUpperCase();
  return serv.includes("TOTAL") || serv === "EXP" || serv === "STD" || idPre.startsWith("TOTAL_EXPRESS_") || obj.startsWith("TX");
}

async function imprimirDocumentosObjeto(idx, btnElement = null) {
  const item = etiquetasGeradas[idx];
  if (!item) return;

  const btnOriginal = btnElement ? btnElement.textContent : "";
  if (btnElement) { btnElement.disabled = true; btnElement.textContent = "⌛ Processando..."; }

  try {
    const rotuloBase64 = await obterPdfRotulo(item, btnElement);
    const { PDFDocument } = PDFLib;
    const pdfItem = await PDFDocument.create();

    let jaContemDanfe = false;
    if (rotuloBase64) {
      const docRotulo = await PDFDocument.load(rotuloBase64);
      jaContemDanfe = rotuloJaContemDanfe(item, docRotulo);
      const paginasRotulo = await pdfItem.copyPages(docRotulo, docRotulo.getPageIndices());
      paginasRotulo.forEach(p => pdfItem.addPage(p));
    }

    if (!jaContemDanfe) {
      const danfeBase64 = await obterPdfDanfeOuDeclaracao(item);
      if (danfeBase64) {
        const docDanfe = await PDFDocument.load(danfeBase64);
        const paginasDanfe = await pdfItem.copyPages(docDanfe, docDanfe.getPageIndices());
        paginasDanfe.forEach(p => pdfItem.addPage(p));
      }
    }

    const finalBytes = await pdfItem.save();
    const finalBase64 = base64ArrayBuffer(finalBytes);

    await registrarImpressaoNoTurso(item.idPrePostagem, item.objeto);
    item.statusImpressao = "ARQUIVADO";
    etiquetasGeradas.splice(idx, 1);
    renderEtiquetasGeradas();
    if (typeof carregarArquivoTurso === "function") carregarArquivoTurso();

    imprimirPdfBase64(finalBase64);
  } catch (err) {
    alert(`[ERRO_GERACAO_PDF]: ${err.message}`);
  } finally {
    if (btnElement) { btnElement.disabled = false; btnElement.textContent = btnOriginal; }
  }
}


// ==================================================
// ABA 4: HISTÓRICO DE PRÉ-POSTAGENS & PORTAL POSTAL
// ==================================================
let dadosRastreioPortalCache = [];
let dadosRastreioPortalFiltrados = [];
let paginaAtualRastreio = 1;
let itensPorPaginaRastreio = 50;

function mudarItensPorPaginaRastreio(val) {
  itensPorPaginaRastreio = val === "TODOS" ? 999999 : parseInt(val, 10) || 50;
  paginaAtualRastreio = 1;
  renderTabelaRastreioPortal(dadosRastreioPortalFiltrados);
}

function mudarPaginaRastreio(delta) {
  const total = dadosRastreioPortalFiltrados.length;
  const maxPag = Math.max(1, Math.ceil(total / itensPorPaginaRastreio));
  const nova = paginaAtualRastreio + delta;
  if (nova >= 1 && nova <= maxPag) {
    paginaAtualRastreio = nova;
    renderTabelaRastreioPortal(dadosRastreioPortalFiltrados);
  }
}

function setRastreioAtalhoData(opcao) {
  const iniInput = document.getElementById("rastreioDataInicio");
  const fimInput = document.getElementById("rastreioDataFim");
  if (!iniInput || !fimInput) return;

  const hoje = new Date();
  const fmt = d => d.toISOString().split("T")[0];

  fimInput.value = fmt(hoje);

  if (opcao === "hoje") {
    iniInput.value = fmt(hoje);
  } else if (opcao === "7dias") {
    const d = new Date(hoje.getTime() - 7 * 24 * 60 * 60 * 1000);
    iniInput.value = fmt(d);
  } else if (opcao === "15dias") {
    const d = new Date(hoje.getTime() - 15 * 24 * 60 * 60 * 1000);
    iniInput.value = fmt(d);
  } else if (opcao === "30dias") {
    const d = new Date(hoje.getTime() - 30 * 24 * 60 * 60 * 1000);
    iniInput.value = fmt(d);
  }
}

async function consultarPortalPostalIndependente() {
  const btn = document.getElementById("btnConsultarPortalPostal");
  const tbody = document.getElementById("tableBodyRastreamentoPortal");
  const dIni = document.getElementById("rastreioDataInicio")?.value || "";
  const dFim = document.getElementById("rastreioDataFim")?.value || "";
  const sro = document.getElementById("rastreioBuscaSro")?.value || "";

  if (btn) {
    btn.disabled = true;
    btn.textContent = "⏳ Consulta Geral...";
  }

  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="10" class="empty-state">Consultando transportadoras (Correios, Total Express e Banco)...</td></tr>`;
  }

  try {
    const params = new URLSearchParams();
    params.append("action", "consultar_periodo");
    if (sro.trim()) {
      params.append("sro", sro.trim());
    } else {
      if (dIni) params.append("data_inicio", dIni);
      if (dFim) params.append("data_fim", dFim);
    }

    let registrosUnificados = [];
    try {
      const res = await fetch(`/.netlify/functions/portalpostal-rastreio?${params.toString()}`);
      const data = await safeFetchJson(res);
      if (data && data.sucesso && Array.isArray(data.registros)) {
        registrosUnificados = data.registros;
      } else {
        console.warn("Portal Postal indisponível no momento:", data?.erro || data?.error);
      }
    } catch (ePortal) {
      console.warn("Timeout/erro ao consultar Portal Postal (seguindo com base local/Turso):", ePortal);
    }

    // Sincronizar Correios (SRO CWS), Total Express e J&T Express pendentes via API antes de listar
    try {
      await Promise.allSettled([
        fetch('/.netlify/functions/turso-db?action=sincronizar_total_express_pendentes'),
        fetch('/.netlify/functions/turso-db?action=atualizar_rastreamentos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ limit: 50 })
        })
      ]);
    } catch (eTx) {}

    // Criar Map para garantir sem duplicidade de SRO/Rastreio
    const sroMap = new Map();
    registrosUnificados.forEach(item => {
      if (item && item.sro) {
        sroMap.set(String(item.sro).trim().toUpperCase(), item);
      }
    });

    // Mesclar prepostagens + objeto_rastreamento (Total Express API, J&T API, Roberto Souza e Gestor local)
    try {
      const pLoc = new URLSearchParams();
      pLoc.append("action", "list_historico_rastreamento_local");
      if (sro.trim()) {
        pLoc.append("sro", sro.trim());
      } else {
        if (dIni) pLoc.append("data_inicio", dIni);
        if (dFim) pLoc.append("data_fim", dFim);
      }
      const resLoc = await fetch(`/.netlify/functions/turso-db?${pLoc.toString()}`);
      const dataLoc = await safeFetchJson(resLoc);
      if (dataLoc && dataLoc.sucesso && Array.isArray(dataLoc.registros)) {
        dataLoc.registros.forEach(loc => {
          if (!loc || !loc.sro) return;
          const sroKey = String(loc.sro).trim().toUpperCase();
          if (!sroMap.has(sroKey)) {
            sroMap.set(sroKey, loc);
            registrosUnificados.push(loc);
          } else {
            const regExist = sroMap.get(sroKey);
            if ((!regExist.nf || regExist.nf === "-") && loc.nf) regExist.nf = loc.nf;
            if ((!regExist.destinatario || regExist.destinatario === "-") && loc.destinatario) regExist.destinatario = loc.destinatario;
            if ((!regExist.data_prazo || regExist.data_prazo === "-") && loc.data_prazo && loc.data_prazo !== "-") regExist.data_prazo = loc.data_prazo;
            if (!regExist.valor_frete && loc.valor_frete) regExist.valor_frete = loc.valor_frete;
          }
        });
      }
    } catch (eLoc) {
      console.warn("Aviso ao mesclar prepostagens/objeto_rastreamento:", eLoc);
    }

    // Mesclar fretes pagos importados via CSV J&T / PDF Total Express
    try {
      const resFaturas = await fetch('/api/faturas/listar');
      const dataFaturas = await resFaturas.json();
      if (dataFaturas && dataFaturas.sucesso) {
        if (dataFaturas.metadados) {
          atualizarCardsUltimaImportacao(dataFaturas.metadados);
        }
        if (Array.isArray(dataFaturas.faturados)) {
          dataFaturas.faturados.forEach(f => {
            if (f.codigo_rastreio) {
              const sroKey = String(f.codigo_rastreio).trim().toUpperCase();
              if (!sroMap.has(sroKey)) {
                const novoRegistro = {
                  sro: f.codigo_rastreio,
                  nf: f.numero_nf || f.numero_pedido || "-",
                  servico: f.transportadora || "TRANSPORTADORA",
                  destinatario: f.destinatario || "-",
                  cep: f.cep_destino || "-",
                  situacao: f.status_operacao || "EM CONCILIAÇÃO",
                  data_postagem: f.data_postagem || f.data_operacao || "-",
                  data_situacao: f.data_operacao || "-",
                  data_prazo: "-",
                  origem: f.transportadora || "FATURA_TRANSPORTADORA",
                  valor_frete: f.valor_frete
                };
                sroMap.set(sroKey, novoRegistro);
                registrosUnificados.push(novoRegistro);
              } else {
                // Atualizar dados fiscais e frete no registro já existente se faltavam
                const regExist = sroMap.get(sroKey);
                if ((!regExist.nf || regExist.nf === "-") && f.numero_nf) regExist.nf = f.numero_nf;
                if ((!regExist.destinatario || regExist.destinatario === "-") && f.destinatario) regExist.destinatario = f.destinatario;
                if ((!regExist.data_situacao || regExist.data_situacao === "-") && f.data_operacao) regExist.data_situacao = f.data_operacao;
                if (!regExist.valor_frete && f.valor_frete) regExist.valor_frete = f.valor_frete;
              }
            }
          });
        }
      }
    } catch (eF) {
      console.warn("Aviso ao mesclar faturas de transportadoras no rastreamento:", eF);
    }

    dadosRastreioPortalCache = registrosUnificados;
    dadosRastreioPortalFiltrados = dadosRastreioPortalCache;
    paginaAtualRastreio = 1;
    renderTabelaRastreioPortal(dadosRastreioPortalFiltrados);
  } catch (err) {
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="10" class="empty-state" style="color: #ef4444;">❌ ${err.message}</td></tr>`;
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "🔍 Consultar";
    }
  }
}

function renderTabelaRastreioPortal(lista) {
  const tbody = document.getElementById("tableBodyRastreamentoPortal");
  const countTotal = document.getElementById("totalCountRastreioPortal");
  const countGestor = document.getElementById("countRastreioGestor");
  const countExternos = document.getElementById("countRastreioExternos");
  const labelPag = document.getElementById("labelPaginaAtualRastreio");
  const btnAnt = document.getElementById("btnPaginaAntRastreio");
  const btnProx = document.getElementById("btnPaginaProxRastreio");

  if (!tbody) return;

  if (!lista || lista.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" class="empty-state">Nenhum registro retornado.</td></tr>`;
    if (countTotal) countTotal.textContent = "0";
    if (countGestor) countGestor.textContent = "0";
    if (countExternos) countExternos.textContent = "0";
    if (labelPag) labelPag.textContent = "Pág. 1 / 1";
    if (btnAnt) btnAnt.disabled = true;
    if (btnProx) btnProx.disabled = true;
    return;
  }

  let totalG = 0;
  let totalE = 0;
  lista.forEach(r => {
    if (r.origem === "GESTOR") totalG++; else totalE++;
  });

  const total = lista.length;
  const maxPag = Math.max(1, Math.ceil(total / itensPorPaginaRastreio));
  if (paginaAtualRastreio > maxPag) paginaAtualRastreio = maxPag;
  if (paginaAtualRastreio < 1) paginaAtualRastreio = 1;

  const inicio = (paginaAtualRastreio - 1) * itensPorPaginaRastreio;
  const fim = inicio + itensPorPaginaRastreio;
  const paginaItens = lista.slice(inicio, fim);

  const htmlRows = paginaItens.map(r => {
    const isGestor = r.origem === "GESTOR";

    const badgeOrigem = isGestor
      ? `<span class="badge badge-success">GESTOR</span>`
      : (r.origem && r.origem !== "PORTAL POSTAL"
          ? `<span class="badge" style="background: rgba(168,85,247,0.2); color: #d8b4fe; border: 1px solid #a855f7;">${r.origem}</span>`
          : `<span class="badge badge-primary">PORTAL POSTAL</span>`);

    const sroCell = r.sro
      ? `<a href="javascript:void(0)" class="sro-tracker-link" onclick="abrirModalRastreioSro('${r.sro}')" title="Clique para ver rastreamento completo SRO / Fatura">🔍 <strong>${r.sro}</strong></a>`
      : "-";

    return `
      <tr>
        <td>${r.data_postagem || "-"}</td>
        <td>${sroCell}</td>
        <td>${r.nf || "-"}</td>
        <td>${r.servico || "-"}</td>
        <td>${r.destinatario || "-"}</td>
        <td>${r.cep || "-"}</td>
        <td>${r.situacao || "-"}</td>
        <td>${r.data_situacao || "-"}</td>
        <td>${r.data_prazo || "-"}</td>
        <td>${badgeOrigem}</td>
      </tr>
    `;
  }).join("");

  tbody.innerHTML = htmlRows;
  if (countTotal) countTotal.textContent = String(total);
  if (countGestor) countGestor.textContent = String(totalG);
  if (countExternos) countExternos.textContent = String(totalE);
  if (labelPag) labelPag.textContent = `Pág. ${paginaAtualRastreio} / ${maxPag}`;
  if (btnAnt) btnAnt.disabled = paginaAtualRastreio <= 1;
  if (btnProx) btnProx.disabled = paginaAtualRastreio >= maxPag;
}

function _classificarStatusRastreio(situacao) {
  const s = String(situacao || "").toUpperCase();
  if (s.includes("ENTREGUE") || s.includes("ASSINATURA") || s.includes("FINALIZADO") || s.includes("SUCESSO")) return "ENTREGUE";
  if (s.includes("SAIU PARA ENTREGA") || s.includes("SAÍDA PARA ENTREGA") || s.includes("ROTA")) return "SAIU_PARA_ENTREGA";
  if (s.includes("AGUARDANDO RETIRADA")) return "AGUARDANDO_RETIRADA";
  if (s.includes("DEVOLU")) return "DEVOLUCAO";
  if (s.includes("EXPIRAD")) return "EXPIRADA";
  if (s.includes("PROBLEM") || s.includes("OCORR") || s.includes("ANOMALIA") || s.includes("ROUBO") || s.includes("EXTRAVI")) return "OCORRENCIA";
  if (s.includes("TRÂNSITO") || s.includes("TRANSITO") || s.includes("TRANSFER") || s.includes("CENTRO") || s.includes("CARREGADA")) return "EM_TRANSITO";
  if (s.includes("POSTAD") || s.includes("COLETA") || s.includes("RECEBIDA") || s.includes("EMITIDA")) return "POSTADO";
  return "OUTRO";
}

function filtrarTabelaRastreioLocal() {
  const texto = (document.getElementById("filterRastreioTexto")?.value || "").toLowerCase();
  const servico = document.getElementById("filterRastreioServico")?.value || "TODOS";
  const origem = document.getElementById("filterRastreioOrigem")?.value || "TODOS";
  const statusFiltro = document.getElementById("filterRastreioStatus")?.value || "TODOS";

  dadosRastreioPortalFiltrados = dadosRastreioPortalCache.filter(r => {
    const matchTexto = !texto ||
      (r.sro && r.sro.toLowerCase().includes(texto)) ||
      (r.nf && r.nf.toLowerCase().includes(texto)) ||
      (r.destinatario && r.destinatario.toLowerCase().includes(texto));

    const matchServico = servico === "TODOS" || (r.servico && r.servico.toUpperCase().includes(servico));
    const matchOrigem = origem === "TODOS" || r.origem === origem;
    const matchStatus = statusFiltro === "TODOS" || _classificarStatusRastreio(r.situacao) === statusFiltro;

    return matchTexto && matchServico && matchOrigem && matchStatus;
  });

  paginaAtualRastreio = 1;
  renderTabelaRastreioPortal(dadosRastreioPortalFiltrados);
}

async function irParaHistoricoComFiltro(opts = {}) {
  const btnTab = document.querySelector('[data-correios-tab="historico"]') || document.querySelector('button[onclick*="historico"]');
  if (btnTab) btnTab.click();

  const elServ = document.getElementById("filterRastreioServico");
  const elOrig = document.getElementById("filterRastreioOrigem");
  const elStat = document.getElementById("filterRastreioStatus");
  const elTxt = document.getElementById("filterRastreioTexto");

  if (elServ) elServ.value = opts.servico || "TODOS";
  if (elOrig) elOrig.value = opts.origem || "TODOS";
  if (elStat) elStat.value = opts.status || "TODOS";
  if (elTxt) elTxt.value = opts.texto || "";

  if (!dadosRastreioPortalCache || dadosRastreioPortalCache.length === 0) {
    if (typeof consultarPortalPostalIndependente === "function") {
      await consultarPortalPostalIndependente();
    }
  }
  filtrarTabelaRastreioLocal();
}


// ==================================================
// MODAL DE RASTREAMENTO SRO RASTRO (ABA 4)
// ==================================================
async function abrirModalRastreioSro(sroCode) {
  if (!sroCode) return;

  const modal = document.getElementById("modalRastreioSro");
  const codeText = document.getElementById("modalSroCodigoText");
  const timeline = document.getElementById("modalSroTimeline");
  const statusBadge = document.getElementById("modalSroStatusBadge");
  const previsao = document.getElementById("modalSroPrevisao");
  const ultimaAtt = document.getElementById("modalSroUltimaAtualizacao");
  const contratoServico = document.getElementById("modalSroContratoServico");
  const tipoBadge = document.getElementById("modalSroTipoPostalBadge");

  if (!modal) return;

  modal.style.display = "flex";
  if (codeText) codeText.textContent = sroCode;
  if (previsao) previsao.textContent = "Carregando...";
  if (ultimaAtt) ultimaAtt.textContent = "Carregando...";
  if (contratoServico) contratoServico.textContent = "Carregando...";

  const isJT = sroCode.startsWith("888") || sroCode.startsWith("J008") || sroCode.startsWith("JT_") || (sroCode.length >= 14 && /^\d+$/.test(sroCode));
  const isTot = sroCode.startsWith("TXAQ") || sroCode.includes("TOTAL");
  if (tipoBadge) {
    if (isJT) {
      tipoBadge.textContent = "J&T Express";
      tipoBadge.style.background = "rgba(249, 115, 22, 0.2)";
      tipoBadge.style.color = "#fb923c";
    } else if (isTot) {
      tipoBadge.textContent = "Total Express";
      tipoBadge.style.background = "rgba(14, 165, 233, 0.2)";
      tipoBadge.style.color = "#38bdf8";
    } else {
      tipoBadge.textContent = (sroCode.startsWith("AP") || sroCode.startsWith("YP")) ? "PAC" : (sroCode.startsWith("YD") ? "Impresso Módico" : "SEDEX");
      tipoBadge.style.background = "";
      tipoBadge.style.color = "";
    }
  }

  if (statusBadge) {
    statusBadge.textContent = "Consultando...";
    statusBadge.className = "badge badge-primary";
  }

  if (timeline) {
    timeline.innerHTML = `
      <div style="text-align: center; padding: 30px; color: #94a3b8;">
        ⏳ Consultando API SRO Rastro oficial para <strong>${sroCode}</strong>...
      </div>
    `;
  }

  try {
    const res = await fetch(`/.netlify/functions/sro-rastro-consulta?codigoObjeto=${encodeURIComponent(sroCode)}`);
    const data = await safeFetchJson(res);

    if (!data.sucesso) {
      throw new Error(data.erro || "Não foi possível carregar as informações do SRO Rastro.");
    }

    // Preencher Resumo Superior
    if (previsao) {
      if (data.previsaoEntrega) {
        const d = new Date(data.previsaoEntrega);
        previsao.textContent = isNaN(d.getTime()) ? data.previsaoEntrega : d.toLocaleDateString("pt-BR");
      } else {
        previsao.textContent = "Não informada";
      }
    }

    if (contratoServico) {
      const tpDesc = data.tipoPostal?.descricao || data.tipoPostal?.categoria || data.modalidade || "";
      const cont = data.contrato ? ` (Contrato ${data.contrato})` : "";
      contratoServico.textContent = (tpDesc + cont).trim() || "Padrão";
    }

    if (tipoBadge) {
      tipoBadge.textContent = data.tipoPostal?.categoria || data.tipoPostal?.sigla || "SRO";
    }

    const ultEv = data.ultimoEvento;

    if (ultimaAtt && ultEv) {
      if (ultEv.dataHora) {
        const d = new Date(ultEv.dataHora);
        ultimaAtt.textContent = isNaN(d.getTime()) ? ultEv.dataHora : `${d.toLocaleDateString("pt-BR")} às ${d.toLocaleTimeString("pt-BR", { hour: '2-digit', minute: '2-digit' })}`;
      } else {
        ultimaAtt.textContent = "-";
      }
    }

    if (statusBadge && ultEv) {
      statusBadge.textContent = ultEv.descricao || "Status indisponível";
      const codUpper = (ultEv.codigo || "").toUpperCase();
      if (codUpper === "BDE" || ultEv.descricao.toLowerCase().includes("entregue")) {
        statusBadge.className = "badge badge-success";
      } else if (codUpper === "OEC" || ultEv.descricao.toLowerCase().includes("saiu para entrega")) {
        statusBadge.className = "badge badge-info";
      } else if (codUpper === "DO" || codUpper === "RO" || ultEv.descricao.toLowerCase().includes("transferência")) {
        statusBadge.className = "badge badge-primary";
      } else if (codUpper === "PO" || ultEv.descricao.toLowerCase().includes("postado")) {
        statusBadge.className = "badge badge-warning";
      } else {
        statusBadge.className = "badge badge-secondary";
      }
    }

    // Renderizar Timeline dos Eventos
    const eventos = data.eventos || [];
    if (!timeline) return;

    if (eventos.length === 0) {
      timeline.innerHTML = `
        <div style="text-align: center; padding: 30px; color: #94a3b8;">
          Nenhum evento registrado até o momento para este objeto.
        </div>
      `;
      return;
    }

    const timelineHtml = eventos.map(ev => {
      const codUpper = (ev.codigo || "").toUpperCase();
      let nodeClass = "";
      if (codUpper === "BDE" || ev.descricao.toLowerCase().includes("entregue")) nodeClass = "status-entregue";
      else if (codUpper === "OEC" || ev.descricao.toLowerCase().includes("saiu para entrega")) nodeClass = "status-saiu";
      else if (codUpper === "DO" || codUpper === "RO" || ev.descricao.toLowerCase().includes("transferência")) nodeClass = "status-transito";
      else if (codUpper === "PO" || ev.descricao.toLowerCase().includes("postado")) nodeClass = "status-postado";

      let dataFmt = ev.dataHora;
      if (ev.dataHora) {
        const d = new Date(ev.dataHora);
        if (!isNaN(d.getTime())) {
          dataFmt = `${d.toLocaleDateString("pt-BR")} às ${d.toLocaleTimeString("pt-BR", { hour: '2-digit', minute: '2-digit' })}`;
        }
      }

      const localStr = [ev.unidadeNome || ev.unidadeTipo, ev.unidadeCidadeUF].filter(Boolean).join(" - ");

      let destHtml = "";
      if (ev.unidadeDestino) {
        const destLocal = [ev.unidadeDestino.nome || ev.unidadeDestino.tipo, ev.unidadeDestino.cidade && `${ev.unidadeDestino.cidade}/${ev.unidadeDestino.uf}`].filter(Boolean).join(" - ");
        destHtml = `<div class="sro-timeline-dest">➡️ Em transferência para: <strong>${destLocal}</strong></div>`;
      }

      const detalheText = ev.detalhe || ev.comentario || "";

      return `
        <div class="sro-timeline-node ${nodeClass}">
          <div class="sro-timeline-card">
            <div class="sro-timeline-header">
              <span>📅 ${dataFmt || "-"}</span>
              <span>📍 ${localStr || "Brasil"}</span>
            </div>
            <div class="sro-timeline-desc">
              <span class="badge badge-secondary" style="font-size: 0.7rem; margin-right: 6px;">${ev.codigo}</span>
              ${ev.descricao}
            </div>
            ${detalheText ? `<div class="sro-timeline-detail">${detalheText}</div>` : ""}
            ${destHtml}
          </div>
        </div>
      `;
    }).join("");

    timeline.innerHTML = timelineHtml;

  } catch (err) {
    if (timeline) {
      timeline.innerHTML = `
        <div style="text-align: center; padding: 25px; color: #ef4444; background: rgba(239,68,68,0.1); border-radius: 8px;">
          ❌ ${err.message}
        </div>
      `;
    }
  }
}

function fecharModalRastreioSro() {
  const modal = document.getElementById("modalRastreioSro");
  if (modal) modal.style.display = "none";
}

// ==========================================================================
// IMPORTAÇÃO MANUAL DE FATURAS E RASTREIOS (J&T EXPRESS CSV & TOTAL EXPRESS PDF)
// ==========================================================================

function formatarDataHoraBr(isoStr) {
  if (!isoStr) return "Nenhuma";
  try {
    const d = new Date(isoStr.replace(" ", "T"));
    if (isNaN(d.getTime())) return isoStr;
    return d.toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch (e) {
    return isoStr;
  }
}

function atualizarCardsUltimaImportacao(metadados) {
  if (!metadados) return;
  const elJT = document.getElementById("labelUltimaImportacaoJT");
  const elTotal = document.getElementById("labelUltimaImportacaoTotal");
  const elCorreios = document.getElementById("labelUltimaImportacaoCorreios");

  if (elJT && metadados["JT_EXPRESS"]) {
    const m = metadados["JT_EXPRESS"];
    elJT.innerHTML = `<strong>${formatarDataHoraBr(m.ultima_importacao)}</strong> <span style="color: #94a3b8; font-size: 0.78rem;">(${m.total_registros} registros)</span>`;
  } else if (elJT) {
    elJT.textContent = "Nenhuma importação registrada";
  }

  if (elTotal && metadados["TOTAL_EXPRESS"]) {
    const m = metadados["TOTAL_EXPRESS"];
    elTotal.innerHTML = `<strong>${formatarDataHoraBr(m.ultima_importacao)}</strong> <span style="color: #94a3b8; font-size: 0.78rem;">(${m.total_registros} registros)</span>`;
  } else if (elTotal) {
    elTotal.textContent = "Nenhuma importação registrada";
  }

  if (elCorreios && metadados["CORREIOS"]) {
    const m = metadados["CORREIOS"];
    elCorreios.innerHTML = `<strong>${formatarDataHoraBr(m.ultima_importacao)}</strong> <span style="color: #94a3b8; font-size: 0.78rem;">(${m.total_registros} registros)</span>`;
  } else if (elCorreios) {
    elCorreios.textContent = "Sincronizado via Gestor Postal";
  }
}

async function carregarMetadadosImportacoesFaturas() {
  try {
    const res = await fetch('/api/faturas/listar');
    const data = await res.json();
    if (data && data.sucesso && data.metadados) {
      atualizarCardsUltimaImportacao(data.metadados);
    }
  } catch (e) {
    console.warn("Aviso ao carregar metadados de importações:", e);
  }
}

async function executarUploadManualTransportadora(tipo, inputEl) {
  if (!inputEl.files || inputEl.files.length === 0) return;
  const file = inputEl.files[0];
  const nomeArquivo = file.name;

  const btnOriginalText = tipo === 'JT' ? 'Importar CSV J&T Express' : 'Importar PDF Total Express';
  
  const loadingMsg = document.createElement("div");
  loadingMsg.id = "alertImportacaoTransportadora";
  loadingMsg.style.cssText = "position: fixed; top: 20px; right: 20px; z-index: 999999; background: #0f172a; border: 1px solid #38bdf8; color: #fff; padding: 16px 22px; border-radius: 8px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); font-family: sans-serif;";
  loadingMsg.innerHTML = `⏳ Processando <strong>${nomeArquivo}</strong> para ${tipo === 'JT' ? 'J&T Express' : 'Total Express'}...`;
  document.body.appendChild(loadingMsg);

  try {
    const reader = new FileReader();
    reader.onload = async function(e) {
      try {
        let payload = {
          tipo: tipo,
          nome_arquivo: nomeArquivo
        };

        if (tipo === 'JT') {
          // Ler texto CSV ou converter base64
          const base64Data = e.target.result.split(',')[1];
          payload.conteudo_base64 = base64Data;
        } else {
          // PDF Total Express sempre base64
          const base64Data = e.target.result.split(',')[1];
          payload.conteudo_base64 = base64Data;
        }

        const res = await fetch('/api/faturas/importar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const data = await res.json();

        if (loadingMsg && loadingMsg.parentNode) {
          loadingMsg.parentNode.removeChild(loadingMsg);
        }

        if (data.sucesso) {
          let resumo = `✅ Importação concluída com sucesso!\n\n`;
          resumo += `📁 Arquivo: ${nomeArquivo}\n`;
          resumo += `📊 Linhas/Conhecimentos processados: ${data.linhas_processadas || data.conhecimentos_processados || 0}\n`;
          resumo += `💾 Registros inseridos/atualizados no Turso DB: ${data.inseridos_atualizados || 0}\n`;
          if (data.rastreios_atualizados !== undefined) {
            resumo += `🔍 Rastreios atualizados no Histórico: ${data.rastreios_atualizados}\n`;
          }
          if (data.liturgias_atualizadas !== undefined) {
            resumo += `📖 Pedidos com frete vinculado: ${data.liturgias_atualizadas}\n`;
          }
          alert(resumo);

          // Atualizar metadados dos cards na tela
          carregarMetadadosImportacoesFaturas();

          // Se a tabela de rastreio estiver visível, recarregar a consulta
          if (typeof consultarPortalPostalIndependente === "function") {
            consultarPortalPostalIndependente();
          }
        } else {
          alert(`❌ Falha na importação do arquivo:\n${data.erro || "Erro desconhecido"}`);
        }
      } catch (errReq) {
        if (loadingMsg && loadingMsg.parentNode) loadingMsg.parentNode.removeChild(loadingMsg);
        alert(`❌ Erro ao enviar requisição: ${errReq.message}`);
      } finally {
        inputEl.value = "";
      }
    };

    reader.onerror = function() {
      if (loadingMsg && loadingMsg.parentNode) loadingMsg.parentNode.removeChild(loadingMsg);
      alert("❌ Erro ao ler o arquivo selecionado no navegador.");
      inputEl.value = "";
    };

    reader.readAsDataURL(file);
  } catch (err) {
    if (loadingMsg && loadingMsg.parentNode) loadingMsg.parentNode.removeChild(loadingMsg);
    alert(`❌ Erro no upload: ${err.message}`);
    inputEl.value = "";
  }
}

// Inicializar carregamento dos metadados assim que carregar
document.addEventListener("DOMContentLoaded", () => {
  setTimeout(() => {
    carregarMetadadosImportacoesFaturas();
  }, 1500);
});



// ==========================================================================
// ETAPA C1 — DASHBOARD OPERACIONAL (LEITURATURSO DB EXCLUSIVA)
// ==========================================================================
let dashboardState = {
  periodo: "mes_atual",
  dataInicio: "",
  dataFim: ""
};

let chartTranspInstance = null;
let chartServInstance = null;

function initDashboard() {
  const dashPeriodoChips = document.querySelectorAll("#dashPeriodoChips .chip");
  const dashDataInicio = document.getElementById("dashDataInicio");
  const dashDataFim = document.getElementById("dashDataFim");

  if (dashPeriodoChips) {
    dashPeriodoChips.forEach(btn => {
      btn.addEventListener("click", () => {
        dashPeriodoChips.forEach(c => c.classList.remove("active"));
        btn.classList.add("active");
        dashboardState.periodo = btn.dataset.dashperiodo;
        carregarDashboardStats();
      });
    });
  }

  if (dashDataInicio) {
    dashDataInicio.addEventListener("change", () => {
      dashboardState.dataInicio = dashDataInicio.value;
      if (dashboardState.dataInicio && dashboardState.dataFim) {
        dashboardState.periodo = "personalizado";
        dashPeriodoChips.forEach(c => c.classList.remove("active"));
        carregarDashboardStats();
      }
    });
  }

  if (dashDataFim) {
    dashDataFim.addEventListener("change", () => {
      dashboardState.dataFim = dashDataFim.value;
      if (dashboardState.dataInicio && dashboardState.dataFim) {
        dashboardState.periodo = "personalizado";
        dashPeriodoChips.forEach(c => c.classList.remove("active"));
        carregarDashboardStats();
      }
    });
  }

  // Carregar dados na abertura (Zero chamadas Omie / SRO / Portal Postal)
  carregarDashboardStats();
}

async function carregarDashboardStats() {
  try {
    const params = new URLSearchParams({
      action: "dashboard_stats",
      periodo: dashboardState.periodo,
      data_inicio: dashboardState.dataInicio,
      data_fim: dashboardState.dataFim
    });

    const res = await fetch(`/.netlify/functions/turso-db?${params.toString()}`);
    const data = await safeFetchJson(res);

    if (!data || !data.expedicoes) return;

    // 1. CARDS EXPEDIÇÕES FATURADAS
    const exp = data.expedicoes;
    const elFaturadas = document.getElementById("dashCardFaturadas");
    const elPedidos = document.getElementById("dashCardPedidos");
    const elRemessas = document.getElementById("dashCardRemessas");
    const elOrigemNaoId = document.getElementById("dashCardOrigemNaoId");

    if (elFaturadas) elFaturadas.textContent = exp.total_faturadas || 0;
    if (elPedidos) elPedidos.textContent = exp.pedidos || 0;
    if (elRemessas) elRemessas.textContent = exp.remessas || 0;
    if (elOrigemNaoId) elOrigemNaoId.textContent = exp.origem_nao_identificada || 0;

    // 2. CARDS PROCESSO DE ETIQUETAS
    const etq = data.etiquetas || {};
    const elGeradas = document.getElementById("dashCardGeradas");
    const elAguardando = document.getElementById("dashCardAguardandoImp");
    const elImpressas = document.getElementById("dashCardImpressas");
    const elCanceladas = document.getElementById("dashCardCanceladas");

    if (elGeradas) elGeradas.textContent = etq.geradas || 0;
    if (elAguardando) elAguardando.textContent = etq.aguardando_impressao || 0;
    if (elImpressas) elImpressas.textContent = etq.impressas || 0;
    if (elCanceladas) elCanceladas.textContent = etq.canceladas || 0;

    // 2.5 CARDS DE RASTREAMENTO (SRO CACHE)
    const rst = data.rastreamento || {};
    const elPostadas = document.getElementById("dashCardPostadas");
    const elEmTransito = document.getElementById("dashCardEmTransito");
    const elSaiuEntrega = document.getElementById("dashCardSaiuEntrega");
    const elEntregues = document.getElementById("dashCardEntregues");
    const elOcorrencias = document.getElementById("dashCardOcorrencias");
    const elEtqExpiradas = document.getElementById("dashCardEtiquetasExpiradas");
    const elAgRetirada = document.getElementById("dashCardAguardandoRetirada");
    const elDevolucao = document.getElementById("dashCardDevolucao");

    if (elPostadas) elPostadas.textContent = rst.postado || 0;
    if (elEmTransito) elEmTransito.textContent = rst.em_transito || 0;
    if (elSaiuEntrega) elSaiuEntrega.textContent = rst.saiu_para_entrega || 0;
    if (elEntregues) elEntregues.textContent = rst.entregue || 0;
    if (elOcorrencias) elOcorrencias.textContent = rst.ocorrencia || 0;
    if (elEtqExpiradas) elEtqExpiradas.textContent = rst.etiqueta_expirada || 0;
    if (elAgRetirada) elAgRetirada.textContent = rst.aguardando_retirada || 0;
    if (elDevolucao) elDevolucao.textContent = rst.devolucao || 0;

    // 3. TOP INDICADORES OPERACIONAIS
    const ind = data.indicadores || {};
    const elTopTransp = document.getElementById("dashTopTransp");
    const elTopServico = document.getElementById("dashTopServico");
    const elClientes = document.getElementById("dashClientesDistintos");

    if (elTopTransp) elTopTransp.textContent = ind.top_transportadora || "--";
    if (elTopServico) elTopServico.textContent = ind.top_servico || "--";
    if (elClientes) elClientes.textContent = ind.total_clientes_distintos || 0;

    // 4. ÚLTIMA SINCRONIZAÇÃO OMIE
    const sync = data.ultima_sync_omie;
    const elSyncData = document.getElementById("dashUltimaSyncData");
    const elSyncMetricas = document.getElementById("dashUltimaSyncMetricas");

    if (sync) {
      const dtStr = sync.finalizado_em ? sync.finalizado_em.replace('T', ' ').substring(0, 16) : '--/--/----';
      if (elSyncData) elSyncData.textContent = dtStr;
      if (elSyncMetricas) {
        elSyncMetricas.textContent = `Encontradas: ${sync.encontradas || 0} | Novas: ${sync.novas || 0} | Erros: ${sync.erros || 0}`;
      }
    } else {
      if (elSyncData) elSyncData.textContent = "Nenhuma sync registrada";
      if (elSyncMetricas) elSyncMetricas.textContent = "";
    }

    // 5. RENDERIZAR GRÁFICOS
    renderChartsDashboard(data.transportadoras || [], data.servicos || []);

    // 6. CARREGAR INDICADORES DA TORRE DE CONTROLE & SLA
    await carregarDashboardLogisticaSLA();

  } catch (err) {
    console.error("Erro ao carregar métricas do Dashboard Turso DB:", err);
  }
}

async function carregarDashboardLogisticaSLA(forcarSync = false) {
  try {
    const selTransp = document.getElementById("selFiltroLogisticaTransp");
    const transp = selTransp ? selTransp.value : "TODAS";

    if (forcarSync) {
      await Promise.allSettled([
        fetch('/.netlify/functions/portalpostal-rastreio?action=atualizar'),
        fetch('/.netlify/functions/turso-db?action=sincronizar_total_express_pendentes'),
      ]);
    }

    const res = await fetch(`/.netlify/functions/turso-db?action=dashboard_logistica_sla&transportadora=${encodeURIComponent(transp)}`);
    const data = await safeFetchJson(res);
    if (!data || !data.sucesso) return;

    // 1. Cards Principais
    const cons = data.consolidado || {};
    const sla = data.sla || {};
    const souza = data.souza || {};

    const elTotalFrete = document.getElementById("logCardTotalFrete");
    const elSubTotalFrete = document.getElementById("logCardSubTotalFrete");
    const elTicketMedio = document.getElementById("logCardTicketMedio");
    const elLeadTime = document.getElementById("logCardLeadTime");
    const elTaxaSla = document.getElementById("logCardTaxaSla");
    const elAPagarSouza = document.getElementById("logCardAPagarSouza");
    const elQtdSouzaMes = document.getElementById("logCardQtdSouzaMes");
    const elCardSouzaContainer = document.getElementById("logCardSouzaContainer");

    if (elTotalFrete) {
      elTotalFrete.textContent = (cons.total_frete || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }
    if (elSubTotalFrete) {
      if (transp === "TODAS") {
        elSubTotalFrete.textContent = "Consolidado de todas as remessas";
      } else if (transp === "SOUZA") {
        elSubTotalFrete.textContent = "Frete total das entregas do Souza";
      } else if (transp === "JT_EXPRESS") {
        elSubTotalFrete.textContent = "Frete total das remessas J&T Express";
      } else if (transp === "CORREIOS") {
        elSubTotalFrete.textContent = "Frete total PAC, SEDEX e Módico";
      } else if (transp === "TOTAL_EXPRESS") {
        elSubTotalFrete.textContent = "Frete total Total Express";
      }
    }
    if (elTicketMedio) {
      elTicketMedio.textContent = (cons.ticket_medio || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }
    if (elLeadTime) {
      elLeadTime.textContent = (sla.lead_time_medio_dias || 0) + " dias";
    }
    if (elTaxaSla) {
      elTaxaSla.textContent = `${sla.taxa_cumprimento_sla || 0}% no prazo (até 48h) • ${sla.entregas_analisadas || 0} avaliadas`;
    }
    if (elAPagarSouza) {
      elAPagarSouza.textContent = (souza.total_a_pagar_mes_atual || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }
    if (elQtdSouzaMes) {
      elQtdSouzaMes.textContent = `${souza.entregas_mes_atual || 0} entregas no mês atual`;
    }
    // Destaque visual: se o filtro não for SOUZA ou TODAS, atenua o card de pagamento do Souza
    if (elCardSouzaContainer) {
      if (transp !== "TODAS" && transp !== "SOUZA") {
        elCardSouzaContainer.style.opacity = "0.4";
        elCardSouzaContainer.title = "Fatura específica do motorista Souza. Selecione 'Roberto Souza' ou 'Todas' para detalhar.";
      } else {
        elCardSouzaContainer.style.opacity = "1";
        elCardSouzaContainer.title = "";
      }
    }

    // 2. Tabela de Fechamento do Souza
    const tblSouza = document.getElementById("tblFechamentoSouzaBody");
    if (tblSouza && souza.faturas_mensais) {
      if (souza.faturas_mensais.length === 0) {
        tblSouza.innerHTML = `<tr><td colspan="4" style="padding: 12px; text-align: center; color: #64748b;">Nenhum fechamento registrado para o Roberto Souza.</td></tr>`;
      } else {
        tblSouza.innerHTML = souza.faturas_mensais.map(f => `
          <tr style="border-bottom: 1px solid #1e293b; color: #f8fafc;">
            <td style="padding: 8px; font-weight: 700; color: #38bdf8;">${f.mes}</td>
            <td style="padding: 8px; color: #cbd5e1;">${f.qtd_listas} listas</td>
            <td style="padding: 8px; color: #10b981; font-weight: 700;">${f.total_entregas} pacotes</td>
            <td style="padding: 8px; text-align: right; font-weight: 800; color: #34d399;">
              ${(f.total_a_pagar || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
            </td>
          </tr>
        `).join("");
      }
    }

    // 3. Tabela de Alertas de Pendências Antigas (> 48h)
    const tblPend = document.getElementById("tblPendenciasAntigasBody");
    const lblQtdPend = document.getElementById("lblQtdPendenciasAntigas");
    const pendencias = data.pendencias_antigas || [];

    if (lblQtdPend) {
      lblQtdPend.textContent = `${pendencias.length} Alerta(s)`;
      lblQtdPend.style.background = pendencias.length > 0 ? "rgba(239, 68, 68, 0.2)" : "rgba(16, 185, 129, 0.2)";
      lblQtdPend.style.color = pendencias.length > 0 ? "#f87171" : "#34d399";
    }

    if (tblPend) {
      if (pendencias.length === 0) {
        tblPend.innerHTML = `<tr><td colspan="4" style="padding: 12px; text-align: center; color: #10b981;">✅ Nenhuma entrega com atraso superior a 48h! Todas as remessas em dia.</td></tr>`;
      } else {
        tblPend.innerHTML = pendencias.slice(0, 15).map(p => `
          <tr style="border-bottom: 1px solid #1e293b; color: #f8fafc;">
            <td style="padding: 8px;">
              <strong style="color: #f8fafc;">#${p.pedido || '-'}</strong>
              <small style="color: #94a3b8; display: block;">NF: ${p.numero_nf || '-'}</small>
            </td>
            <td style="padding: 8px; max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${p.destinatario}">
              ${p.destinatario || 'Sem destinatário'}
              <small style="color: #64748b; display: block;">${p.cidade || ''}/${p.uf || ''}</small>
            </td>
            <td style="padding: 8px;">
              <span style="background: rgba(14, 165, 233, 0.1); color: #38bdf8; font-size: 0.72rem; padding: 2px 6px; border-radius: 4px; font-weight: 700;">
                ${p.servico || 'SOUZA'}
              </span>
            </td>
            <td style="padding: 8px; text-align: right; color: #f87171; font-weight: 800;">
              ⏳ ${p.dias_aberto} dias
            </td>
          </tr>
        `).join("");
      }
    }

    // 5. Desempenho por Estado (UF) & Resumo SLA Alvo
    const totPedSla = Number(cons.total_envios || 0);
    const entSla = Number(cons.entregues || 0);
    const andSla = Math.max(0, totPedSla - entSla);
    const pctEnt = totPedSla > 0 ? ((entSla / totPedSla) * 100).toFixed(1) : "0.0";
    const pctAnd = totPedSla > 0 ? ((andSla / totPedSla) * 100).toFixed(1) : "0.0";

    const elResTot = document.getElementById("slaResumoTotal");
    const elResEnt = document.getElementById("slaResumoEntregues");
    const elResAnd = document.getElementById("slaResumoAndamento");
    if (elResTot) elResTot.textContent = String(totPedSla);
    if (elResEnt) elResEnt.textContent = `${entSla} (${pctEnt}%)`;
    if (elResAnd) elResAnd.textContent = `${andSla} (${pctAnd}%)`;

    const tblUfBody = document.getElementById("tblDesempenhoEstadosBody");
    if (tblUfBody) {
      const estados = data.desempenho_estados || [];
      if (estados.length === 0) {
        tblUfBody.innerHTML = `<tr><td colspan="7" style="padding: 12px; text-align: center; color: #64748b;">Nenhum dado estadual disponível para este filtro.</td></tr>`;
      } else {
        tblUfBody.innerHTML = estados.map(uf => {
          const corBarra = uf.sla_pct >= 85 ? "#10b981" : (uf.sla_pct >= 60 ? "#f59e0b" : "#ef4444");
          const freteFmt = (uf.frete_total || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
          return `
            <tr style="border-bottom: 1px solid rgba(51,65,85,0.4);">
              <td style="padding: 8px; font-weight: 700; color: #f8fafc;">${uf.uf}</td>
              <td style="padding: 8px; text-align: right; color: #cbd5e1;">${uf.total}</td>
              <td style="padding: 8px; text-align: right; color: #10b981; font-weight: 600;">${uf.entregues}</td>
              <td style="padding: 8px; text-align: right; color: #38bdf8;">${uf.em_andamento}</td>
              <td style="padding: 8px; text-align: right; color: #e2e8f0;">${uf.lead_time_dias > 0 ? uf.lead_time_dias + ' dias' : '-'}</td>
              <td style="padding: 8px; text-align: right; color: #94a3b8;">${freteFmt}</td>
              <td style="padding: 8px;">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <div style="flex: 1; background: #1e293b; height: 8px; border-radius: 4px; overflow: hidden;">
                    <div style="width: ${Math.min(100, uf.sla_pct)}%; background: ${corBarra}; height: 100%;"></div>
                  </div>
                  <span style="font-size: 0.78rem; font-weight: 700; color: ${corBarra}; min-width: 42px; text-align: right;">${uf.sla_pct}%</span>
                </div>
              </td>
            </tr>
          `;
        }).join("");
      }
    }

  } catch (err) {
    console.error("Erro ao carregar Torre de Controle de Logística & SLA:", err);
  }
}
window.carregarDashboardLogisticaSLA = carregarDashboardLogisticaSLA;

function renderChartsDashboard(transportadoras, servicos) {
  if (typeof Chart === "undefined") {
    console.warn("Chart.js não carregado. Gráficos do Dashboard omitidos.");
    return;
  }

  const colorPalette = [
    "#38bdf8", "#818cf8", "#34d399", "#fbbf24", "#f87171",
    "#a78bfa", "#f472b6", "#60a5fa", "#4ade80", "#94a3b8"
  ];

  // 1. GRÁFICO TRANSPORTADORAS (DONUT)
  const ctxTransp = document.getElementById("chartTransportadoras");
  if (ctxTransp) {
    if (chartTranspInstance) chartTranspInstance.destroy();

    const labels = transportadoras.map(t => t.nome);
    const dataVals = transportadoras.map(t => t.qtd);

    chartTranspInstance = new Chart(ctxTransp, {
      type: "doughnut",
      data: {
        labels: labels.length > 0 ? labels : ["Sem Dados"],
        datasets: [{
          data: dataVals.length > 0 ? dataVals : [1],
          backgroundColor: colorPalette.slice(0, Math.max(1, labels.length)),
          borderWidth: 2,
          borderColor: "#0f172a"
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "right",
            labels: { color: "#cbd5e1", font: { family: "Inter", size: 11 } }
          }
        }
      }
    });
  }

  // 2. GRÁFICO SERVIÇOS (BAR / DONUT)
  const ctxServ = document.getElementById("chartServicos");
  if (ctxServ) {
    if (chartServInstance) chartServInstance.destroy();

    const labels = servicos.map(s => s.nome);
    const dataVals = servicos.map(s => s.qtd);

    chartServInstance = new Chart(ctxServ, {
      type: "bar",
      data: {
        labels: labels.length > 0 ? labels : ["Sem Dados"],
        datasets: [{
          label: "Quantidade",
          data: dataVals.length > 0 ? dataVals : [0],
          backgroundColor: "#818cf8",
          borderRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false }
        },
        scales: {
          x: {
            ticks: { color: "#94a3b8", font: { family: "Inter", size: 10 } },
            grid: { color: "#1e293b" }
          },
          y: {
            ticks: { color: "#94a3b8", font: { family: "Inter", size: 10 }, precision: 0 },
            grid: { color: "#1e293b" }
          }
        }
      }
    });
  }
}

// NAVEGAÇÃO DOS CARDS PARA AS ABAS (INTEGRADO COM SIDEBAR DO DRP)
function navegarParaAba1(tipoOrigem = "TODOS") {
  if (typeof window.navegarParaAba === "function") {
    window.navegarParaAba("tab-correios-faturados");
    if (tipoOrigem !== "TODOS") {
      setTimeout(() => {
        const chip = document.querySelector(`#tipoOrigemChips .chip[data-origem="${tipoOrigem}"]`);
        if (chip) chip.click();
      }, 100);
    }
  }
}


async function carregarEtiquetasTotalExpress() {
  try {
    const res = await fetch("/.netlify/functions/total-express?action=listar");
    const data = await safeFetchJson(res);
    if (!res.ok || !data.sucesso) return;
    const body = document.getElementById("tableBodyAguardando");
    if (!body) return;
    const rows = (data.encomendas || []).filter(item => item.awb && item.status !== 'CANCELADO').map(item => `<tr data-total-express="1"><td><input type="checkbox" checked></td><td>${item.pedido || ""}<br><small>${item.awb}</small></td><td>${item.tipo_servico || ""}</td><td>${item.destinatario || "Total Express"}</td><td>${item.rota || ""}</td><td><div class="btn-action-group" style="display: flex; gap: 4px; flex-wrap: wrap;"><button class="btn btn-sm btn-primary" onclick="visualizarEtiquetaTotalExpress('${encodeURIComponent(item.awb)}')">Visualizar / Imprimir</button><button class="btn btn-sm btn-danger" style="padding: 3px 6px; font-size: 0.72rem;" onclick="cancelarEtiquetaTotalExpress('${encodeURIComponent(item.awb)}')">Cancelar</button></div></td></tr>`).join("");
    const emptyRow = body.querySelector("td.empty-state");
    if (emptyRow && rows) emptyRow.closest("tr").remove();
    body.querySelectorAll("tr[data-total-express]").forEach(row => row.remove());
    if (rows) body.insertAdjacentHTML("afterbegin", rows);
  } catch (error) { console.error("Falha ao carregar etiquetas Total Express:", error); }
}

async function visualizarEtiquetaTotalExpress(awbEncoded) {
  const awb = decodeURIComponent(awbEncoded);
  const res = await fetch("/.netlify/functions/total-express?action=etiqueta", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({awb})});
  const data = await safeFetchJson(res);
  if (!res.ok || !data.pdfBase64) { alert(data.erro || "Etiqueta indisponível"); return; }
  const win = window.open("");
  if (!win) { alert("Permita pop-ups para visualizar ou imprimir a etiqueta."); return; }
  win.document.write(`<iframe style="border:0;width:100%;height:100%" src="data:application/pdf;base64,${data.pdfBase64}"></iframe>`);
  win.document.close();
}
window.visualizarEtiquetaTotalExpress = visualizarEtiquetaTotalExpress;

async function recuperarEtiquetaJtManualModal() {
  const ped = prompt("Digite o(s) número(s) de Pedido Omie ou NF-e (separe por vírgula para múltiplos pedidos):\nEx: 18782, 18781, 18780 ou 69424, 69423, 69422");
  if (!ped || !ped.trim()) return;

  const pedTokens = ped.split(/[,;\s]+/).map(t => t.trim()).filter(Boolean);
  if (pedTokens.length === 0) return;

  const alertEl = document.createElement("div");
  alertEl.style.cssText = "position: fixed; top: 20px; right: 20px; z-index: 999999; background: #0f172a; border: 1px solid #ef4444; color: #fff; padding: 16px 22px; border-radius: 8px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); font-family: sans-serif;";
  alertEl.innerHTML = `🔍 Localizando dados fiscais para <strong>${pedTokens.length}</strong> pedido(s)...`;
  document.body.appendChild(alertEl);

  const listaParaRecuperar = [];

  for (const token of pedTokens) {
    let chaveNfeEncontrada = "";
    let numeroNfEncontrado = token;
    let pedidoNum = token;

    try {
      const resBusca = await fetch(`/.netlify/functions/turso-db?action=list_expedicoes_prata&busca=${encodeURIComponent(token)}`);
      const dataBusca = await safeFetchJson(resBusca);
      if (dataBusca && dataBusca.expedicoes && dataBusca.expedicoes.length > 0) {
        const exp = dataBusca.expedicoes[0];
        chaveNfeEncontrada = exp.chave_nfe || "";
        numeroNfEncontrado = exp.numero_nf || token;
        pedidoNum = exp.pedido || token;
      }
    } catch (eBusca) {
      console.warn("Aviso ao buscar dados fiscais da expedição:", eBusca);
    }

    listaParaRecuperar.push({
      numero_pedido: pedidoNum,
      numero_nf: numeroNfEncontrado,
      chave_nfe: chaveNfeEncontrada
    });
  }

  let remessaInformada = "";
  if (listaParaRecuperar.length === 1 && !listaParaRecuperar[0].chave_nfe) {
    remessaInformada = (prompt("Opcional: informe o Número da Remessa J&T (ex: 888031127370795) caso a chave/NF não esteja no Portal VIP, ou deixe em branco:", "") || "").trim();
    if (remessaInformada) listaParaRecuperar[0].numero_remessa = remessaInformada;
  }

  alertEl.innerHTML = `🚀 Acionando robô J&T para recuperar <strong>${listaParaRecuperar.length}</strong> pedido(s)...`;

  try {
    const res = await fetch("http://127.0.0.1:8899/recuperar_etiqueta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pedidos: listaParaRecuperar,
        numero_pedido: listaParaRecuperar[0]?.numero_pedido,
        numero_nf: listaParaRecuperar[0]?.numero_nf,
        chave_nfe: listaParaRecuperar[0]?.chave_nfe,
        numero_remessa: remessaInformada
      })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(`🚀 Robô acionado! Recuperando ${listaParaRecuperar.length} postagens no VIP...`, 'info');
      }
      // Polling de status dinâmico para acompanhar as etapas reais
      let tentativas = 0;
      const interval = setInterval(async () => {
        tentativas++;
        try {
          const rSt = await fetch("http://127.0.0.1:8899/status");
          if (rSt.ok) {
            const st = await rSt.json();
            alertEl.innerHTML = `⏳ [${st.etapa}] ${st.mensagem || 'Processando no Portal VIP...'}`;

            if (st.etapa === "ETIQUETA_BAIXADA" || st.etapa === "JMS_IDENTIFICADO" || st.etapa === "CONCLUIDO") {
              clearInterval(interval);
              setTimeout(() => {
                if (alertEl.parentNode) alertEl.parentNode.removeChild(alertEl);
              }, 4000);

              if (typeof window.carregarEtiquetasDoTurso === 'function') {
                await window.carregarEtiquetasDoTurso();
              }
              if (typeof window.mostrarToast === 'function') {
                window.mostrarToast(`✅ ${st.mensagem || 'Etiquetas J&T recuperadas com sucesso!'}`, 'sucesso');
              }
              return;
            } else if (st.etapa === "ERRO_RECUPERACAO_ETIQUETA" || st.etapa === "ERRO") {
              clearInterval(interval);
              if (alertEl.parentNode) alertEl.parentNode.removeChild(alertEl);
              alert(`❌ Não foi possível recuperar a etiqueta no VIP:\n${st.mensagem || st.erro}`);
              return;
            }
          }
        } catch(e) {}
        if (tentativas > 120) {
          clearInterval(interval);
          if (alertEl.parentNode) alertEl.parentNode.removeChild(alertEl);
        }
      }, 2000);
    } else {
      if (alertEl.parentNode) alertEl.parentNode.removeChild(alertEl);
      alert(`❌ Erro ao acionar agente local (${res.status}): ${data.erro || "Agente ocupado ou indisponível"}`);
    }
  } catch (err) {
    if (alertEl.parentNode) alertEl.parentNode.removeChild(alertEl);
    alert(`❌ Erro de conexão com o Agente J&T na porta 8899: ${err.message}`);
  }
}
window.recuperarEtiquetaJtManualModal = recuperarEtiquetaJtManualModal;

async function cancelarEtiquetaTotalExpress(awbEncoded) {
  const awb = decodeURIComponent(awbEncoded);
  if (!confirm("Deseja realmente cancelar a etiqueta Total Express AWB " + awb + "?")) return;
  try {
    const res = await fetch("/.netlify/functions/total-express?action=cancelar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ awb: awb })
    });
    const data = await safeFetchJson(res);
    if (res.ok && data.sucesso) {
      alert("Etiqueta Total Express cancelada com sucesso!");
      await carregarEtiquetasTotalExpress();
    } else {
      alert("Falha ao cancelar: " + (data.erro || data.mensagem || "Erro desconhecido"));
    }
  } catch (err) {
    alert("Erro de conexao ao cancelar: " + err.message);
  }
}
window.cancelarEtiquetaTotalExpress = cancelarEtiquetaTotalExpress;

async function atualizarRastreamentosSRO() {
  const btn = document.getElementById("btnAtualizarRastreios");
  const prog = document.getElementById("dashRastreioProgress");
  
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = "⏳ Atualizando...";
  }
  if (prog) {
    prog.style.display = "block";
    prog.innerHTML = "⏳ <strong>Consultando API SRO dos Correios...</strong><br>Atualizando cache do Turso DB em lote controlado. Aguarde um instante...";
  }

  try {
    const res = await fetch("/.netlify/functions/turso-db", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "atualizar_rastreamentos", limit: 50 })
    });
    const data = await safeFetchJson(res);
    const m = data?.metricas || {};

    if (prog) {
      prog.innerHTML = "✅ <strong>Rastreamentos Atualizados!</strong><br>" +
        "Objetos elegíveis: <strong>" + (m.elegiveis || 0) + "</strong> | " +
        "Consultados: <strong>" + (m.consultados || 0) + "</strong> | " +
        "Ignorados por cache recente (< 60 min): <strong>" + (m.ignorados_cache_recente || 0) + "</strong> | " +
        "Já finalizados (Entregues): <strong>" + (m.ignorados_finalizados || 0) + "</strong> | " +
        "Erros: <strong>" + (m.erros || 0) + "</strong>";
    }

    // Recarregar métricas do Dashboard
    await carregarDashboardStats();

  } catch (err) {
    console.error("Erro ao atualizar rastreamentos SRO:", err);
    if (prog) prog.innerHTML = "❌ <strong>Erro ao atualizar rastreamentos:</strong> " + err.message;
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = "🔄 Atualizar Rastreamentos";
    }
  }
}


// ==========================================================================
// EMISSÃO DE PRÉ-POSTAGENS (ABA 1 & MODAL DE EDIÇÃO)
// ==========================================================================

async function emitirPedidoObjeto(ped, qtdEtiquetas = 1) {
  if ((ped.transportadora_normalizada || "").toUpperCase() === "TOTAL EXPRESS") {
    const payload = {
      numero_pedido: String(ped.numero_pedido || ped.numero_remessa || ""), numero_remessa: String(ped.numero_remessa || ""),
      numero_nf: String(ped.numero_nf || ""), serie_nf: String(ped.serie_nf || "1"), chave_nfe: String(ped.chave_nfe || ""),
      data_emissao: ped.data_emissao || "", valor_nf: Number(ped.valor_nf || 0), peso_kg: Number(ped.peso_kg || 0),
      cfop_nf: ped.cfop_nf || "", volumes: Number(ped.qtd_etiquetas || 1), natureza: ped.natureza || "",
      cliente_nome: ped.destinatario?.nome || "", cliente_cpf_cnpj: ped.destinatario?.cpfCnpj || "",
      cep: ped.destinatario?.endereco?.cep || "", logradouro: ped.destinatario?.endereco?.logradouro || "",
      numero: ped.destinatario?.endereco?.numero || "", complemento: ped.destinatario?.endereco?.complemento || "",
      bairro: ped.destinatario?.endereco?.bairro || "", cidade: ped.destinatario?.endereco?.cidade || "", uf: ped.destinatario?.endereco?.uf || "",
      destinatario: {...(ped.destinatario || {}), endereco: ped.destinatario?.endereco || {}}
    };
    const response = await fetch("/.netlify/functions/total-express", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({pedido:payload})});
    const result = await safeFetchJson(response);
    if (!response.ok || result.erro) {
      let msg = "";
      if (Array.isArray(result.erros_validacao) && result.erros_validacao.length) {
        msg = result.erros_validacao.join("; ");
      } else if (result.mensagem_erro) {
        msg = result.mensagem_erro;
      } else if (typeof result.erro === "string") {
        msg = result.erro;
      } else if (result.erro && typeof result.erro === "object") {
        const subErros = (result.erro.retorno || {}).erros || [];
        if (Array.isArray(subErros) && subErros.length) {
          msg = subErros.map(e => e.erro || JSON.stringify(e)).join("; ");
        } else {
          msg = JSON.stringify(result.erro);
        }
      } else if (result.message) {
        msg = typeof result.message === "string" ? result.message : JSON.stringify(result.message);
      } else {
        msg = "Falha Smart PUDO / Total Express desconhecida";
      }
      throw new Error(msg);
    }
    const records = result.retorno?.encomendas || [];
    if (records.length) {
      const awb = records[0].volumes?.[0]?.awb;
      const pdfResponse = await fetch("/.netlify/functions/total-express?action=etiqueta", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({awb: awb, pedido: payload})});
      const pdf = await safeFetchJson(pdfResponse);
      if (!pdfResponse.ok || !pdf.pdfBase64) {
        let pdfMsg = pdf?.erro || pdf?.message || "Etiqueta Total Express indisponível";
        if (typeof pdfMsg === "object") pdfMsg = JSON.stringify(pdfMsg);
        throw new Error(pdfMsg);
      }
      const win = window.open("");
      if (!win) throw new Error("Permita pop-ups para visualizar/imprimir a etiqueta.");
      win.document.write(`<iframe style="border:0;width:100%;height:100%" src="data:application/pdf;base64,${pdf.pdfBase64}"></iframe>`);
      win.document.close();
    }
    return records.map(item => ({codigoObjeto:item.volumes?.[0]?.awb, pedido:item.pedido, transportadora:"TOTAL EXPRESS"}));
  }
  const transpNorm = (ped.transportadora_normalizada || "").toUpperCase();
  const servico = (ped.forma_envio || ped.servico || "PAC").toUpperCase();
  if (transpNorm.includes("J&T") || transpNorm.includes("JT EXPRESS") || /J&T|JT[_ ]/.test(servico)) {
    throw new Error("A emissão J&T ainda não está conectada ao fluxo de etiquetas desta tela. O pedido não foi enviado aos Correios. Consulte o rastreamento de uma etiqueta J&T já existente antes de habilitar novas emissões.");
  }
  const isRetiradaGuarita = transpNorm === "RETIRADA GUARITA" || servico === "RETIRADA_GUARITA";
  const isRetiradaEstoque = transpNorm === "RETIRADA ESTOQUE" || servico === "RETIRADA_ESTOQUE";
  if (isRetiradaGuarita || isRetiradaEstoque) {
    const pickupService = isRetiradaGuarita ? "RETIRADA_GUARITA" : "RETIRADA_ESTOQUE";
    const orderId = String(ped.numero_pedido || ped.numero_remessa || ped.numero_nf || "SEM_PEDIDO").trim();
    const safeId = orderId.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 48);
    const totalEmitir = Math.max(1, parseInt(qtdEtiquetas, 10) || 1);
    const resultados = [];
    for (let i = 0; i < totalEmitir; i++) {
      const volSuffix = totalEmitir > 1 ? `_V${i + 1}` : "";
      const obsVol = totalEmitir > 1 ? `${ped.obs_entrega || ped.obs_venda || ""} (Vol. ${i + 1}/${totalEmitir})`.trim() : (ped.obs_entrega || ped.obs_venda || "");
      const payload = {
        pedido: orderId,
        numero_nf: String(ped.numero_nf || ""), serie_nf: String(ped.serie_nf || "1"), chave_nfe: String(ped.chave_nfe || ""),
        id_prepostagem: `${pickupService}_${safeId}${volSuffix}`,
        codigo_objeto: null,
        servico: pickupService,
        destinatario: ped.destinatario?.nome || "CLIENTE",
        cpf_cnpj_destinatario: String(ped.destinatario?.cpfCnpj || "").replace(/\D/g, ""),
        email_destinatario: ped.email_destinatario || "", telefone_destinatario: ped.telefone_destinatario || "",
        logradouro: ped.destinatario?.endereco?.logradouro || "", numero: ped.destinatario?.endereco?.numero || "",
        complemento: ped.destinatario?.endereco?.complemento || "", bairro: ped.destinatario?.endereco?.bairro || "",
        cidade: ped.destinatario?.endereco?.cidade || "", uf: ped.destinatario?.endereco?.uf || "", cep: String(ped.destinatario?.endereco?.cep || "").replace(/\D/g, ""),
        obs_entrega: obsVol,
        valor_frete: 0, origem_postagem: pickupService, status: "PRONTO", status_rotulo: "PRONTO"
      };
      const response = await fetch("/.netlify/functions/turso-db?action=save_prepostagem", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
      });
      const data = await safeFetchJson(response);
      if (!response.ok || data.error) throw new Error(data.error || "Falha ao registrar retirada no Turso.");
      resultados.push({ idPrePostagem: data.id_prepostagem || payload.id_prepostagem, codigoObjeto: "", servico: pickupService });
    }
    return resultados;
  }
  const isTranslatino = transpNorm.includes("TRANSLATINO") || servico.includes("TRANSLATINO") || (ped.observacoes || "").toUpperCase().includes("TRANSLATINO");
  const isSouza = transpNorm === "SOUZA" || servico.includes("SOUZA") || servico.includes("ENTREGA_PROPRIA") || servico.includes("ENTREGA LOCAL") || isTranslatino;
  const isModico = servico.includes("MODICO") || servico.includes("MÓDICO") || servico.includes("20133") || servico.includes("20192");
  const codigoServico = servico.includes("SEDEX") ? "03220" : (servico.includes("MINI") ? "04227" : (isModico ? "20192" : (isSouza ? "SOUZA" : "03298")));

  const dest = ped.destinatario || {};
  const end = dest.endereco || {};

  const payload = {
    pedido: String(ped.numero_pedido || ped.numero_remessa || "AVULSO"),
    numero_nf: String(ped.numero_nf || ""),
    chave_nfe: String(ped.chave_nfe || ""),
    servico: isModico ? "IMPRESSO_MODICO" : servico,
    codigoServico: codigoServico,
    pesoInformado: Math.max(300, Math.round(Number(ped.peso_kg || 0.3) * 1000)),
    destinatario: {
      nome: dest.nome || "CLIENTE",
      cpfCnpj: String(dest.cpfCnpj || "").replace(/\D/g, ""),
      endereco: {
        cep: String(end.cep || "").replace(/\D/g, ""),
        logradouro: end.logradouro || "Rua",
        numero: end.numero || "S/N",
        complemento: end.complemento || "",
        bairro: end.bairro || "Centro",
        cidade: end.cidade || "Fortaleza",
        uf: end.uf || "CE"
      }
    }
  };

  const totalEmitir = Math.max(1, parseInt(qtdEtiquetas, 10) || 1);

  // REGRA SOUZA / TRANSLATINO: Gera APENAS 1 código de rastreio para o pedido, informando a quantidade de volumes/caixas
  if (isSouza) {
    const servicoFinal = isTranslatino ? "SOUZA_TRANSLATINO" : "ENTREGA_PROPRIA";
    const obsBase = (ped.obs_entrega || ped.obs_venda || "").trim();
    const obsVol = totalEmitir > 1 ? `${obsBase} [${totalEmitir} Volumes / Caixas]`.trim() : obsBase;

    const resTurso = await fetch("/.netlify/functions/turso-db?action=save_prepostagem", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pedido: payload.pedido,
        numero_nf: payload.numero_nf,
        chave_nfe: payload.chave_nfe,
        destinatario: payload.destinatario.nome,
        cpf_cnpj_destinatario: payload.destinatario.cpfCnpj,
        cep: payload.destinatario.endereco.cep,
        logradouro: payload.destinatario.endereco.logradouro,
        numero: payload.destinatario.endereco.numero,
        complemento: payload.destinatario.endereco.complemento,
        bairro: payload.destinatario.endereco.bairro,
        cidade: payload.destinatario.endereco.cidade,
        uf: payload.destinatario.endereco.uf,
        servico: servicoFinal,
        obs_entrega: obsVol,
        valor_frete: Number(ped.valor_frete || 11.50) || 11.50,
        origem_postagem: isTranslatino ? "SOUZA_TRANSLATINO" : "SOUZA_LOCAL",
        volumes: totalEmitir,
        tipo_item: totalEmitir > 1 ? `${totalEmitir}_VOLUMES` : "PEDIDO",
        status: "PRONTO"
      })
    });
    const dataTurso = await safeFetchJson(resTurso);
    if (!resTurso.ok || dataTurso.error) {
      throw new Error(dataTurso.error || "Erro ao salvar Entrega Própria no Turso DB");
    }
    return [{
      idPrePostagem: dataTurso.id_prepostagem || `SOUZA_${dataTurso.codigo_objeto}`,
      codigoObjeto: dataTurso.codigo_objeto,
      servico: servicoFinal,
      volumes: totalEmitir
    }];
  }

  const resultados = [];

  for (let i = 0; i < totalEmitir; i++) {
    if (false && isModico) {
      // (Antigo fallback por faixas locais preservado caso desabilitado)
      const resTurso = await fetch("/.netlify/functions/turso-db?action=save_prepostagem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pedido: payload.pedido,
          numero_nf: payload.numero_nf,
          chave_nfe: payload.chave_nfe,
          destinatario: payload.destinatario.nome,
          cpf_cnpj_destinatario: payload.destinatario.cpfCnpj,
          cep: payload.destinatario.endereco.cep,
          logradouro: payload.destinatario.endereco.logradouro,
          numero: payload.destinatario.endereco.numero,
          complemento: payload.destinatario.endereco.complemento,
          bairro: payload.destinatario.endereco.bairro,
          cidade: payload.destinatario.endereco.cidade,
          uf: payload.destinatario.endereco.uf,
          servico: "IMPRESSO_MODICO",
          status: "MODICO_GERADO"
        })
      });
      const dataTurso = await safeFetchJson(resTurso);
      if (!resTurso.ok || dataTurso.error) {
        throw new Error(dataTurso.error || "Erro ao gerar Impresso Módico no Turso DB");
      }
      resultados.push({
        idPrePostagem: `MODICO_${dataTurso.codigo_objeto}`,
        codigoObjeto: dataTurso.codigo_objeto,
        servico: "IMPRESSO_MODICO"
      });
    } else {
      // PAC / SEDEX / MINI ENVIOS via CWS Correios
      const resCws = await fetch("/.netlify/functions/correios-prepostagem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const dataCws = await safeFetchJson(resCws);
      if (!resCws.ok || dataCws.error) {
        throw new Error(dataCws.detalhe ? JSON.stringify(dataCws.detalhe) : (dataCws.error || "Erro ao criar pré-postagem CWS"));
      }
      resultados.push({
        idPrePostagem: dataCws.id || dataCws.idPrePostagem,
        codigoObjeto: dataCws.codigoObjeto,
        servico: servico
      });
    }
  }

  return resultados;
}

async function emitirUnico(idx) {
  const ped = todosPedidos[idx];
  if (!ped) return;

  const inpRow = document.getElementById(`qtdEtqRow_${idx}`);
  const qtd = Math.max(1, parseInt(inpRow ? inpRow.value : (ped.qtd_etiquetas || 1), 10) || 1);
  ped.qtd_etiquetas = qtd;

  const descQtd = qtd > 1 ? `${qtd} etiquetas (volumes)` : `1 etiqueta`;
  if (!confirm(`Deseja emitir ${descQtd} de Pré-Postagem para ${ped.destinatario?.nome || 'este cliente'} (${ped.forma_envio || 'PAC'})?`)) {
    return;
  }

  try {
    const gerados = await emitirPedidoObjeto(ped, qtd);
    const cods = gerados.map(g => g.codigoObjeto).join(", ");
    alert(`✅ Pré-postagem (${descQtd}) gerada com sucesso!
Objeto(s): ${cods}

Disponível na Aba 2 (Etiquetas para Impressão).`);
    await carregarEtiquetasDoTurso();
    if (typeof carregarDashboardStats === "function") carregarDashboardStats();
  } catch (err) {
    alert(`❌ Falha ao emitir pré-postagem: ${typeof err === 'object' && err.message ? err.message : JSON.stringify(err)}`);
  }
}

async function emitirSelecionados() {
  const chks = Array.from(document.querySelectorAll(".chk-pedido:checked"));
  if (chks.length === 0) {
    alert("Selecione pelo menos um pedido na tabela.");
    return;
  }

  let totalEtiquetasPrevistas = 0;
  chks.forEach(chk => {
    const idx = parseInt(chk.dataset.idx, 10);
    const ped = todosPedidos[idx];
    if (!ped) return;
    const inpRow = document.getElementById(`qtdEtqRow_${idx}`);
    const qtd = Math.max(1, parseInt(inpRow ? inpRow.value : (ped.qtd_etiquetas || 1), 10) || 1);
    ped.qtd_etiquetas = qtd;
    totalEtiquetasPrevistas += qtd;
  });

  if (!confirm(`Deseja gerar ${totalEtiquetasPrevistas} etiqueta(s) para os ${chks.length} pedido(s) selecionado(s)?`)) {
    return;
  }

  const btn = document.getElementById("btnEmitirLote");
  const origText = btn ? btn.textContent : "";
  if (btn) {
    btn.disabled = true;
    btn.textContent = "⏳ Emitindo Pré-Postagens...";
  }

  let sucessos = 0;
  let etiquetasGeradasTotal = 0;
  const erros = [];

  try {
    for (const chk of chks) {
      const idx = parseInt(chk.dataset.idx, 10);
      const ped = todosPedidos[idx];
      if (!ped) continue;
      const inpRow = document.getElementById(`qtdEtqRow_${idx}`);
      const qtd = Math.max(1, parseInt(inpRow ? inpRow.value : (ped.qtd_etiquetas || 1), 10) || 1);
      ped.qtd_etiquetas = qtd;

      try {
        const gerados = await emitirPedidoObjeto(ped, qtd);
        sucessos++;
        etiquetasGeradasTotal += gerados.length;
        chk.checked = false;
      } catch (e) {
        const errText = typeof e === "object" && e.message ? e.message : JSON.stringify(e);
        erros.push(`#${ped.numero_pedido || ped.numero_nf}: ${errText}`);
      }
    }

    await carregarEtiquetasDoTurso();
    if (typeof carregarDashboardStats === "function") carregarDashboardStats();

    let msg = `✅ Processo finalizado!
Pedidos processados: ${sucessos}
Total de Etiquetas geradas: ${etiquetasGeradasTotal}
Falhas: ${erros.length}`;
    if (erros.length > 0) {
      msg += `

Detalhes das falhas:
` + erros.join("\n");
    }
    alert(msg);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }
    atualizarBotaoEmissao();
  }
}

function abrirModalEditarPedido(idx) {
  const ped = todosPedidos[idx];
  if (!ped) return;

  const modal = document.getElementById("modalEditPedido");
  if (!modal) return;

  const dest = ped.destinatario || {};
  const end = dest.endereco || {};

  document.getElementById("editPedidoIdx").value = idx;
  const titulo = document.getElementById("modalPedidoTitulo");
  if (titulo) titulo.textContent = `👁️ Detalhes do Pedido #${ped.numero_pedido || ped.numero_nf || 'S/N'}`;

  document.getElementById("editNome").value = dest.nome || "";
  document.getElementById("editCpfCnpj").value = dest.cpfCnpj || "";
  document.getElementById("editLogradouro").value = end.logradouro || "";
  document.getElementById("editNumero").value = end.numero || "";
  document.getElementById("editComplemento").value = end.complemento || "";
  document.getElementById("editBairro").value = end.bairro || "";
  document.getElementById("editCidade").value = end.cidade || "";
  document.getElementById("editUf").value = end.uf || "";
  document.getElementById("editCep").value = end.cep || "";
  const inpObs = document.getElementById("editObsEntrega");
  if (inpObs) inpObs.value = ped.obs_entrega || ped.obs_venda || "";

  const selEnvio = document.getElementById("editFormaEnvio");
  if (selEnvio) {
    const f = (ped.forma_envio || ped.servico || "PAC").toUpperCase();
    const t = (ped.transportadora_normalizada || "").toUpperCase();
    if (t === "RETIRADA GUARITA" || f.includes("RETIRADA_GUARITA")) {
      selEnvio.value = "Retirada na Guarita";
    } else if (t === "RETIRADA ESTOQUE" || f.includes("RETIRADA_ESTOQUE")) {
      selEnvio.value = "Retirada no Estoque";
    } else if (t === "SOUZA" || f.includes("SOUZA") || f.includes("ENTREGA LOCAL") || f.includes("ENTREGA_PROPRIA")) {
      selEnvio.value = "Entrega Local (Souza)";
    } else if (t === "TOTAL EXPRESS" || f.includes("TOTAL")) {
      selEnvio.value = "Total Express";
    } else if (t === "J&T EXPRESS" || f.includes("J&T") || f.includes("JT")) {
      selEnvio.value = "J&T Express";
    } else if (f.includes("SEDEX")) {
      selEnvio.value = "SEDEX";
    } else if (f.includes("MINI")) {
      selEnvio.value = "Mini Envios";
    } else if (f.includes("MODICO") || f.includes("MÓDICO")) {
      selEnvio.value = "Impresso Módico";
    } else {
      selEnvio.value = "PAC";
    }
  }

  const inpQtd = document.getElementById("editQtdEtiquetas");
  if (inpQtd) {
    inpQtd.value = ped.qtd_etiquetas || 1;
    inpQtd.disabled = false;
  }

  modal.style.display = "flex";
}

function fecharModalPedido() {
  const modal = document.getElementById("modalEditPedido");
  if (modal) modal.style.display = "none";
}

async function salvarEEmitirModal() {
  const idx = parseInt(document.getElementById("editPedidoIdx").value, 10);
  const ped = todosPedidos[idx];
  if (!ped) return;

  ped.destinatario = ped.destinatario || {};
  ped.destinatario.endereco = ped.destinatario.endereco || {};

  ped.destinatario.nome = document.getElementById("editNome").value.trim();
  ped.destinatario.cpfCnpj = document.getElementById("editCpfCnpj").value.trim();
  ped.destinatario.endereco.logradouro = document.getElementById("editLogradouro").value.trim();
  ped.destinatario.endereco.numero = document.getElementById("editNumero").value.trim();
  ped.destinatario.endereco.complemento = document.getElementById("editComplemento").value.trim();
  ped.destinatario.endereco.bairro = document.getElementById("editBairro").value.trim();
  ped.destinatario.endereco.cidade = document.getElementById("editCidade").value.trim();
  ped.destinatario.endereco.uf = document.getElementById("editUf").value.trim().toUpperCase();
  ped.destinatario.endereco.cep = document.getElementById("editCep").value.trim();
  const inpObsSave = document.getElementById("editObsEntrega");
  if (inpObsSave) ped.obs_entrega = inpObsSave.value.trim();

  const formaSel = document.getElementById("editFormaEnvio").value;
  ped.forma_envio = formaSel;
  ped.servico = formaSel;
  if (formaSel === "Retirada na Guarita") {
    ped.transportadora_normalizada = "RETIRADA GUARITA";
    ped.servico = "RETIRADA_GUARITA";
  } else if (formaSel === "Retirada no Estoque") {
    ped.transportadora_normalizada = "RETIRADA ESTOQUE";
    ped.servico = "RETIRADA_ESTOQUE";
  } else if (formaSel === "Entrega Local (Souza)") {
    ped.transportadora_normalizada = "SOUZA";
    ped.servico = "ENTREGA_PROPRIA";
  } else if (formaSel === "Translatino (via Roberto Souza)" || formaSel.toUpperCase().includes("TRANSLATINO")) {
    ped.transportadora_normalizada = "SOUZA";
    ped.servico = "SOUZA_TRANSLATINO";
  } else if (formaSel === "Total Express") {
    ped.transportadora_normalizada = "TOTAL EXPRESS";
  } else if (formaSel === "J&T Express") {
    ped.transportadora_normalizada = "J&T EXPRESS";
  } else {
    ped.transportadora_normalizada = "CORREIOS";
  }

  const qtd = Math.max(1, parseInt(document.getElementById("editQtdEtiquetas").value || "1", 10) || 1);
  ped.qtd_etiquetas = qtd;
  const inpRow = document.getElementById(`qtdEtqRow_${idx}`);
  if (inpRow) inpRow.value = qtd;

  try {
    const res = await emitirPedidoObjeto(ped, qtd);
    fecharModalPedido();
    const cods = res.map(r => r.codigoObjeto).join(", ");
    const isPickup = (ped.transportadora_normalizada || "").startsWith("RETIRADA ");
    alert(isPickup
      ? `✅ Etiqueta de ${ped.transportadora_normalizada === "RETIRADA GUARITA" ? "retirada na guarita" : "retirada no estoque"} registrada.\nDisponível na Aba 2 (Etiquetas para Impressão).${ped.transportadora_normalizada === "RETIRADA GUARITA" ? " Também pode entrar na lista de conferência da Aba 5." : ""}`
      : `✅ Pré-postagem emitida com sucesso!\nObjeto(s): ${cods}`);
    await carregarEtiquetasDoTurso();
    if (typeof carregarDashboardStats === "function") carregarDashboardStats();
  } catch (err) {
    alert(`❌ Erro ao emitir pré-postagem: ${err.message}`);
  }
}

// ==========================================================================
// CANCELAMENTO DE PRÉ-POSTAGENS (ABA 2)
// ==========================================================================

async function executarCancelamentoItem(item, forcarLocal = false) {
  if (!item) return { sucesso: false, erro: "Item inválido" };
  try {
    const serv = (item.servico || "").toUpperCase();
    const idPre = item.idPrePostagem || "";
    const obj = item.objeto || "";
    const idReg = item.id || item.idRegistro || "";
    const ped = item.dadosPedido?.numero_pedido || item.pedido || "";
    const nf = item.nf || item.numero_nf || "";
    const isModico = serv.includes("MODICO") || serv.includes("MÓDICO") || idPre.startsWith("MODICO_");
    const isSouza = serv.includes("SOUZA") || serv.includes("ENTREGA_PROPRIA") || serv.includes("ENTREGA LOCAL") || serv.includes("TRANSLATINO") || idPre.startsWith("SOUZA_") || obj.startsWith("SZ");

    const params = new URLSearchParams({
      id: idPre,
      codigoObjeto: obj,
      idRegistro: String(idReg),
      pedido: String(ped),
      numeroNf: String(nf),
      servico: isSouza ? "ENTREGA_PROPRIA" : (isModico ? "IMPRESSO_MODICO" : serv)
    });
    if (forcarLocal) {
      params.append("forcarLocal", "true");
    }

    const res = await fetch(`/.netlify/functions/correios-cancelar?${params.toString()}`, {
      method: "DELETE"
    });
    const data = await safeFetchJson(res);
    if (res.ok && (data.sucesso || data.ok)) {
      return { sucesso: true };
    }
    return { sucesso: false, erro: data.error || data.mensagem || "Erro ao cancelar", detalhes: data };
  } catch (err) {
    return { sucesso: false, erro: err.message };
  }
}

async function cancelarPrePostagem(idx) {
  const item = etiquetasGeradas[idx];
  if (!item) return;

  if (!confirm(`Deseja realmente cancelar a pré-postagem do objeto ${item.objeto || item.nf}?`)) {
    return;
  }

  const res = await executarCancelamentoItem(item);
  if (res.sucesso) {
    etiquetasGeradas.splice(idx, 1);
    renderEtiquetasGeradas();
    if (typeof carregarArquivoTurso === "function") carregarArquivoTurso();
    if (typeof carregarDashboardStats === "function") carregarDashboardStats();
    alert("✅ Pré-postagem cancelada com sucesso!");
  } else {
    if (confirm(`A API dos Correios rejeitou o cancelamento (${res.erro}).\n\nIsso ocorre quando a pré-postagem é antiga, teste ou já expirou no sistema dos Correios.\n\nDeseja FORÇAR o cancelamento no sistema para remover este item e liberar o pedido?`)) {
      const resForce = await executarCancelamentoItem(item, true);
      if (resForce.sucesso) {
        etiquetasGeradas.splice(idx, 1);
        renderEtiquetasGeradas();
        if (typeof carregarArquivoTurso === "function") carregarArquivoTurso();
        if (typeof carregarDashboardStats === "function") carregarDashboardStats();
        alert("✅ Pré-postagem cancelada e removida localmente com sucesso!");
        return;
      }
      alert(`❌ Falha ao forçar cancelamento local: ${resForce.erro}`);
      return;
    }
    alert(`❌ Falha ao cancelar: ${res.erro}`);
  }
}

async function cancelarPrePostagemArquivo(idx) {
  const item = etiquetasArquivoFiltrados[idx];
  if (!item) return;

  if (!confirm(`Deseja realmente cancelar a pré-postagem do objeto impresso ${item.objeto || item.nf}? O código será estornado.`)) {
    return;
  }

  const res = await executarCancelamentoItem(item);
  if (res.sucesso) {
    etiquetasArquivoFiltrados.splice(idx, 1);
    renderEtiquetasArquivo(etiquetasArquivoFiltrados);
    if (typeof carregarEtiquetasDoTurso === "function") carregarEtiquetasDoTurso();
    if (typeof carregarDashboardStats === "function") carregarDashboardStats();
    alert("✅ Etiqueta impressa cancelada e estornada com sucesso!");
  } else {
    if (confirm(`A API dos Correios rejeitou o cancelamento (${res.erro}).\n\nIsso ocorre quando a pré-postagem é antiga, teste ou já expirou no sistema dos Correios.\n\nDeseja FORÇAR o cancelamento no sistema para remover este item do histórico?`)) {
      const resForce = await executarCancelamentoItem(item, true);
      if (resForce.sucesso) {
        etiquetasArquivoFiltrados.splice(idx, 1);
        renderEtiquetasArquivo(etiquetasArquivoFiltrados);
        if (typeof carregarEtiquetasDoTurso === "function") carregarEtiquetasDoTurso();
        if (typeof carregarDashboardStats === "function") carregarDashboardStats();
        alert("✅ Etiqueta cancelada e removida localmente com sucesso!");
        return;
      }
      alert(`❌ Falha ao forçar cancelamento local: ${resForce.erro}`);
      return;
    }
    alert(`❌ Falha ao cancelar etiqueta impressa: ${res.erro}`);
  }
}

// ==========================================================================
// ABA 5: LISTA DE POSTAGEM (PLP)
// ==========================================================================

let objetosPlpElegiveis = [];
let listasPlpFechadas = [];

function initPlpTab() {
  const btnFiltrarObj = document.getElementById("btnFiltrarObjPlp");
  if (btnFiltrarObj) {
    btnFiltrarObj.addEventListener("click", carregarObjetosElegiveisPlp);
  }

  const chkAllObj = document.getElementById("chkSelectAllObjPlp");
  if (chkAllObj) {
    chkAllObj.addEventListener("change", (e) => {
      document.querySelectorAll(".chk-obj-plp").forEach(chk => {
        chk.checked = e.target.checked;
      });
      atualizarBotaoGerarPlp();
    });
  }

  const btnGerarLista = document.getElementById("btnGerarListaPlp");
  if (btnGerarLista) {
    btnGerarLista.addEventListener("click", gerarListaPostagemPlp);
  }

  const btnFiltrarPLP = document.getElementById("btnFiltrarPLP");
  if (btnFiltrarPLP) {
    btnFiltrarPLP.addEventListener("click", carregarListasPlpFechadas);
  }
}

function atualizarBotaoGerarPlp() {
  const btn = document.getElementById("btnGerarListaPlp");
  if (!btn) return;
  const sel = document.querySelectorAll(".chk-obj-plp:checked").length;
  btn.disabled = sel === 0;
  const transpSel = document.getElementById("plpTranspTab")?.value || "CORREIOS";
  if (transpSel === "TOTAL") {
    btn.textContent = sel > 0 ? `⚡ Fechar Manifesto Total Express (${sel} itens)` : `⚡ Fechar Manifesto Total Express`;
  } else if (transpSel === "SOUZA") {
    btn.textContent = sel > 0 ? `🚚 Fechar Romaneio Souza (${sel} itens)` : `🚚 Fechar Romaneio Souza`;
  } else if (transpSel === "GUARITA") {
    btn.textContent = sel > 0 ? `🏁 Fechar Lista Guarita (${sel} itens)` : `🏁 Fechar Lista Guarita`;
  } else {
    btn.textContent = sel > 0 ? `📜 Gerar Lista de Postagem (${sel} objetos)` : `📜 Gerar Lista de Postagem (PLP)`;
  }
}

async function carregarObjetosElegiveisPlp() {
  const tbody = document.getElementById("tableBodyObjPlp");
  const countEl = document.getElementById("totalCountObjPlp");
  const freteHeader = document.getElementById("plpTotalFreteHeader");
  if (tbody) tbody.innerHTML = `<tr><td colspan="9" class="empty-state">⏳ Carregando objetos impressos elegíveis...</td></tr>`;

  try {
    const transpSel = document.getElementById("plpTranspTab")?.value || "TODOS";
    const btnCotar = document.getElementById("btnCotarFrenetLote");
    if (btnCotar) btnCotar.style.display = transpSel === "GUARITA" ? "none" : "";
    const params = new URLSearchParams({
      action: "list_disponiveis",
      data_inicio: document.getElementById("plpObjDataInicio")?.value || "",
      data_fim: document.getElementById("plpObjDataFim")?.value || "",
      servico: document.getElementById("plpObjServico")?.value || "TODOS",
      transportadora: transpSel !== "TODOS" ? transpSel : "",
      busca: document.getElementById("plpObjBusca")?.value || ""
    });

    const res = await fetch(`/.netlify/functions/lista-postagem?${params.toString()}`);
    const data = await safeFetchJson(res);
    objetosPlpElegiveis = data.disponiveis || data.objetos || [];

    if (countEl) countEl.textContent = objetosPlpElegiveis.length;
    const badgePend = document.getElementById("badgeCountPendentesSubaba");
    if (badgePend) badgePend.textContent = objetosPlpElegiveis.length;

    if (objetosPlpElegiveis.length === 0) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="9" class="empty-state">Nenhum objeto impresso pendente de lista encontrado.</td></tr>`;
      if (freteHeader) freteHeader.textContent = "Total Fretes: R$ 0,00";
      atualizarBotaoGerarPlp();
      return;
    }

    if (tbody) {
      tbody.innerHTML = objetosPlpElegiveis.map((obj, i) => {
        const vf = Number(obj.valor_frete || 0);
        const freteColor = vf > 0 ? "#10b981" : "#f59e0b";
        const isGuarita = obj.servico === "RETIRADA_GUARITA";
        const tipoBadge = obj.tipo_item === "AVULSO" 
          ? `<span class="badge" style="background: rgba(236,72,153,0.2); color: #f472b6; border: 1px solid #db2777;">AVULSO</span>` 
          : `<span class="badge badge-primary">${obj.servico || '-'}</span>`;

        return `
        <tr>
          <td><input type="checkbox" class="chk-obj-plp" value="${obj.id}" data-idx="${i}" checked onchange="atualizarBotaoGerarPlp()"></td>
          <td>
            <strong>${isGuarita ? 'LOCAL - SEM RASTREIO' : (obj.codigo_objeto || '-')}</strong>
            ${obj.tipo_item === "AVULSO" && obj.descricao_avulsa ? `<div style="font-size: 0.72rem; color: #94a3b8;">${obj.descricao_avulsa}</div>` : ''}
          </td>
          <td>${tipoBadge}</td>
          <td>${obj.pedido || '-'}${obj.numero_nf ? ' / NF ' + obj.numero_nf : ''}</td>
          <td>${obj.destinatario || '-'}</td>
          <td>${obj.cidade || ''}/${obj.uf || ''}</td>
          <td>
            <div style="display: flex; align-items: center; gap: 4px;">
              <span style="font-size: 0.75rem; color: #94a3b8;">R$</span>
              <input type="number" step="0.50" min="0" value="${vf.toFixed(2)}" 
                onchange="atualizarFretePrepostagemItem(${obj.id}, this.value, ${i})"
                style="width: 70px; background: #0f172a; border: 1px solid ${freteColor}; color: ${freteColor}; font-weight: 700; border-radius: 4px; padding: 2px 5px; text-align: right;">
              <button type="button" class="btn btn-sm" onclick="cotarFrenetLinha(${obj.id}, '${obj.cep || ''}', ${i})" style="padding: 1px 4px; font-size: 0.68rem; background: #0284c7; color: #fff;" title="Cotar Frete Próprio (Souza)">⚡</button>
            </div>
          </td>
          <td><span class="badge ${obj.status_entrega === 'FINALIZADO' ? 'badge-success' : 'badge-secondary'}" style="font-size: 0.72rem;">${isGuarita ? 'AGUARDANDO RETIRADA' : (obj.status_entrega || 'EM_COLETA')}</span></td>
          <td style="font-size: 0.75rem; color: #94a3b8;">${obj.created_at ? formatarDataHoraBR(obj.created_at) : '-'}</td>
        </tr>
      `;
      }).join("");
    }
    const chkAll = document.getElementById("chkSelectAllObjPlp");
    if (chkAll) chkAll.checked = true;
    atualizarBotaoGerarPlp();
  } catch (err) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="9" class="empty-state" style="color:#ef4444;">Erro: ${err.message}</td></tr>`;
  }
}

function atualizarBotaoGerarPlp() {
  const btn = document.getElementById("btnGerarListaPlp");
  const freteHeader = document.getElementById("plpTotalFreteHeader");
  const transpSel = document.getElementById("plpTranspTab")?.value || "CORREIOS";
  const chks = Array.from(document.querySelectorAll(".chk-obj-plp:checked"));
  const count = chks.length;

  let totalFrete = 0.0;
  chks.forEach(chk => {
    const idx = parseInt(chk.dataset.idx, 10);
    const item = objetosPlpElegiveis[idx];
    if (item) totalFrete += Number(item.valor_frete || 0);
  });

  if (freteHeader) {
    freteHeader.textContent = `Total Fretes: R$ ${totalFrete.toFixed(2)} (${count} selecionados)`;
  }

  if (!btn) return;
  btn.disabled = count === 0;

  const nomeDoc = transpSel === "GUARITA" ? "Lista de Retiradas da Guarita" : (transpSel === "SOUZA" ? "Romaneio Souza" : (transpSel === "TOTAL" ? "Manifesto Total" : (transpSel === "JT" ? "Romaneio J&T" : "Lista de Postagem (PLP)")));
  btn.textContent = count > 0 
    ? `📜 Fechar ${nomeDoc} (${count} itens | R$ ${totalFrete.toFixed(2)})` 
    : `📜 Fechar ${nomeDoc}`;
}

async function atualizarFretePrepostagemItem(idPrepostagem, novoValor, idx) {
  const val = parseFloat(novoValor) || 0.0;
  try {
    const res = await fetch("/.netlify/functions/turso-db?action=update_frete_prepostagem", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: idPrepostagem, valor_frete: val })
    });
    const data = await safeFetchJson(res);
    if (!res.ok || data.error) throw new Error(data.error || "Erro ao salvar frete.");
    if (objetosPlpElegiveis[idx]) {
      objetosPlpElegiveis[idx].valor_frete = val;
    }
    atualizarBotaoGerarPlp();
  } catch (err) {
    alert("Falha ao salvar valor do frete: " + err.message);
  }
}

function selecionarCotacaoSouzaFrenet(cotacoes) {
  if (!Array.isArray(cotacoes) || !cotacoes.length) return null;
  return cotacoes.find(c => {
    const s = (c.servico || "").toUpperCase();
    const t = (c.transportadora || "").toUpperCase();
    return s.includes("FORTALEZA") || s.includes("SOUZA") || t.includes("SOUZA") || t.includes("PERSONALIZADA") || s.includes("ENTREGA PR");
  }) || null;
}

async function cotarFrenetLinha(idPrepostagem, cep, idx) {
  if (!cep) { alert("Este item não possui CEP para cotação."); return; }
  const cepLimpo = cep.replace(/\D/g, "");
  const item = objetosPlpElegiveis[idx] || {};
  try {
    const res = await fetch("/.netlify/functions/turso-db?action=cotar_frete_souza_plp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: idPrepostagem,
        cep: cepLimpo,
        pedido: item.pedido || "",
        numero_nf: item.numero_nf || "",
        chave_nfe: item.chave_nfe || ""
      })
    });
    const data = await safeFetchJson(res);
    if (!res.ok || !data.sucesso) {
      throw new Error(data.erro || data.error || "Não foi possível cotar para o Souza.");
    }
    const valFrete = parseFloat(data.valor_frete);
    await atualizarFretePrepostagemItem(idPrepostagem, valFrete, idx);
    await carregarObjetosElegiveisPlp();
  } catch (e) {
    alert(`Erro ao cotar via Cotador Próprio (Souza): ${e.message}`);
  }
}

async function cotarFretesPendentesFrenet() {
  let alvos = objetosPlpElegiveis.filter(obj => !obj.valor_frete || Number(obj.valor_frete) === 0);
  if (alvos.length === 0) {
    if (!objetosPlpElegiveis.length) {
      alert("Nenhum objeto na lista para cotar.");
      return;
    }
    const recalc = confirm("Todos os objetos da lista já possuem frete. Deseja recalcular todos usando o Cotador Próprio (Souza) pelo peso real do pedido/NF?");
    if (!recalc) return;
    alvos = objetosPlpElegiveis;
  }

  const btn = document.getElementById("btnCotarFrenetLote");
  const origText = btn ? btn.textContent : "";
  if (btn) { btn.disabled = true; btn.textContent = `⏳ Cotando ${alvos.length} fretes (Souza)...`; }

  let ok = 0;
  let erros = [];
  for (const item of alvos) {
    const cep = (item.cep || "").replace(/\D/g, "");
    if (!cep) continue;
    try {
      const res = await fetch("/.netlify/functions/turso-db?action=cotar_frete_souza_plp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          cep: cep,
          pedido: item.pedido || "",
          numero_nf: item.numero_nf || "",
          chave_nfe: item.chave_nfe || ""
        })
      });
      const data = await safeFetchJson(res);
      if (res.ok && data.sucesso && data.valor_frete !== undefined) {
        const valFrete = parseFloat(data.valor_frete);
        await fetch("/.netlify/functions/turso-db?action=update_frete_prepostagem", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: item.id, valor_frete: valFrete })
        });
        ok++;
      } else {
        erros.push(`PV ${item.pedido || item.id}: ${data.erro || "sem faixa"}`);
      }
    } catch (e) {
      console.warn("Erro ao cotar frete item", item.id, e);
      erros.push(`PV ${item.pedido || item.id}: ${e.message}`);
    }
  }

  if (btn) { btn.disabled = false; btn.textContent = origText; }
  const msgErro = erros.length ? `\n\nAvisos:\n${erros.slice(0, 5).join("\n")}` : "";
  alert(`⚡ ${ok} frete(s) cotado(s) via Cotador Próprio (Souza) com peso real!${msgErro}`);
  await carregarObjetosElegiveisPlp();
}

function abrirModalNovaEntregaAvulsa() {
  const modal = document.getElementById("modalEntregaAvulsa");
  if (modal) {
    document.getElementById("avulsaDescricao").value = "";
    document.getElementById("avulsaDestinatario").value = "";
    document.getElementById("avulsaEndereco").value = "";
    document.getElementById("avulsaBairro").value = "";
    document.getElementById("avulsaCidade").value = "Fortaleza / CE";
    document.getElementById("avulsaCep").value = "";
    document.getElementById("avulsaValorFrete").value = "11.50";
    document.getElementById("avulsaObs").value = "";
    modal.style.display = "flex";
  }
}

function fecharModalNovaEntregaAvulsa() {
  const modal = document.getElementById("modalEntregaAvulsa");
  if (modal) modal.style.display = "none";
}

async function salvarNovaEntregaAvulsa() {
  const desc = document.getElementById("avulsaDescricao")?.value.trim();
  const dest = document.getElementById("avulsaDestinatario")?.value.trim();
  const end = document.getElementById("avulsaEndereco")?.value.trim();
  const bairro = document.getElementById("avulsaBairro")?.value.trim();
  const cidade = document.getElementById("avulsaCidade")?.value.trim() || "Fortaleza";
  const cep = document.getElementById("avulsaCep")?.value.trim();
  const frete = parseFloat(document.getElementById("avulsaValorFrete")?.value) || 11.50;
  const obs = document.getElementById("avulsaObs")?.value.trim();

  if (!desc || !dest) {
    alert("Preencha a descrição do serviço e o destinatário.");
    return;
  }

  try {
    const res = await fetch("/.netlify/functions/turso-db?action=save_prepostagem", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pedido: "AVULSO",
        numero_nf: "SEM_NF",
        destinatario: dest,
        logradouro: end || "Coleta / Entrega Externa",
        numero: "S/N",
        bairro: bairro || "Fortaleza",
        cidade: cidade,
        uf: "CE",
        cep: cep || "60000000",
        servico: "ENTREGA_PROPRIA",
        obs_entrega: obs,
        valor_frete: frete,
        tipo_item: "AVULSO",
        descricao_avulsa: desc,
        status: "PRONTO",
        status_impressao: "PRONTO",
        status_entrega: "EM_COLETA"
      })
    });
    const data = await safeFetchJson(res);
    if (!res.ok || data.error) throw new Error(data.error || "Erro ao salvar entrega avulsa");

    fecharModalNovaEntregaAvulsa();
    alert(`✅ Entrega Avulsa registrada com código ${data.codigo_objeto}!\nJá disponível na Aba 2 (Etiquetas para Impressão) para imprimir o rótulo e na Aba 5 (Romaneio).`);
    await carregarEtiquetasDoTurso();
    await carregarObjetosElegiveisPlp();
  } catch (err) {
    alert(`Erro ao cadastrar entrega avulsa: ${err.message}`);
  }
}

async function gerarListaPostagemPlp() {
  const chks = Array.from(document.querySelectorAll(".chk-obj-plp:checked"));
  if (chks.length === 0) return;

  const ids = chks.map(c => parseInt(c.value, 10));
  const transpSel = document.getElementById("plpTranspTab")?.value || "CORREIOS";
  const tipoRomaneio = transpSel === "GUARITA" ? "RETIRADA_GUARITA" : (transpSel === "SOUZA" ? "SOUZA" : (transpSel === "TOTAL" ? "TOTAL_EXPRESS" : (transpSel === "JT" ? "JT_EXPRESS" : "CORREIOS")));

  let totalFrete = 0.0;
  chks.forEach(chk => {
    const idx = parseInt(chk.dataset.idx, 10);
    const item = objetosPlpElegiveis[idx];
    if (item) totalFrete += Number(item.valor_frete || 0);
  });

  const msgConfirm = transpSel === "GUARITA"
    ? `Confirmar a lista de conferência da GUARITA com ${ids.length} pedido(s)?`
    : transpSel === "SOUZA"
    ? `Confirmar fechamento do ROMANEIO ROBERTO SOUZA com ${ids.length} entrega(s)?\nTotal a pagar ao motorista: R$ ${totalFrete.toFixed(2)}`
    : `Confirmar o fechamento da Lista de Postagem (${transpSel}) com ${ids.length} objeto(s)?`;

  if (!confirm(msgConfirm)) return;

  try {
    const res = await fetch("/.netlify/functions/lista-postagem?action=create_lista", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ 
        prepostagem_ids: ids,
        tipo_romaneio: tipoRomaneio,
        usuario: "OPERADOR"
      })
    });
    const data = await safeFetchJson(res);
    if (!res.ok || data.error) {
      throw new Error(data.error || "Erro ao criar romaneio/PLP");
    }
    alert(`✅ Romaneio / Lista #${data.numero_lista} gerado com sucesso!`);
    await carregarObjetosElegiveisPlp();
    await carregarListasPlpFechadas();
  } catch (err) {
    alert(`❌ Erro ao fechar lista: ${err.message}`);
  }
}

async function carregarListasPlpFechadas() {
  const tbody = document.getElementById("tableBodyPLP");
  const badgeFechadas = document.getElementById("badgeCountFechadasSubaba");
  if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="empty-state">⏳ Carregando listas fechadas...</td></tr>`;

  try {
    const transpFiltro = document.getElementById("filtroTranspFechadas")?.value || "TODOS";
    const params = new URLSearchParams({
      action: "list_listas",
      data_inicio: document.getElementById("plpDataInicio")?.value || "",
      data_fim: document.getElementById("plpDataFim")?.value || "",
      transportadora: transpFiltro !== "TODOS" ? transpFiltro : "",
      numero_lista: document.getElementById("plpNumBusca")?.value || ""
    });

    const res = await fetch(`/.netlify/functions/lista-postagem?${params.toString()}`);
    const data = await safeFetchJson(res);
    listasPlpFechadas = data.listas || [];
    if (badgeFechadas) badgeFechadas.textContent = listasPlpFechadas.length;

    if (listasPlpFechadas.length === 0) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Nenhuma lista ou romaneio gerado no período.</td></tr>`;
      return;
    }

    if (tbody) {
      tbody.innerHTML = listasPlpFechadas.map(l => {
        const isSouza = (l.tipo_romaneio || "").toUpperCase() === "SOUZA";
        const isGuarita = (l.tipo_romaneio || "").toUpperCase() === "RETIRADA_GUARITA";
        const isTotal = (l.tipo_romaneio || "").toUpperCase().includes("TOTAL");
        const badgeTipo = isGuarita
          ? `<span class="badge" style="background: rgba(16,185,129,0.18); color: #34d399; border: 1px solid #059669;">🏁 GUARITA</span>`
          : isSouza
          ? `<span class="badge" style="background: rgba(14,165,233,0.2); color: #38bdf8; border: 1px solid #0284c7;">🚚 SOUZA</span>`
          : isTotal
          ? `<span class="badge" style="background: rgba(245,158,11,0.2); color: #f59e0b; border: 1px solid #d97706;">⚡ TOTAL EXPRESS</span>`
          : `<span class="badge badge-primary">📦 ${l.tipo_romaneio || 'CORREIOS'}</span>`;

        const freteDisplay = l.valor_total_frete ? `R$ ${Number(l.valor_total_frete).toFixed(2)}` : '-';

        return `
        <tr>
          <td><strong>#${l.numero_lista}</strong></td>
          <td>${badgeTipo}</td>
          <td>${l.data_geracao ? l.data_geracao.substring(0, 16).replace('T', ' ') : '-'}</td>
          <td><strong>${l.quantidade_objetos || 0}</strong></td>
          <td style="color: #10b981; font-weight: 700;">${freteDisplay}</td>
          <td><span class="badge ${l.status === 'CANCELADA' ? 'badge-danger' : 'badge-success'}">${l.status || 'GERADA'}</span></td>
          <td>
            <div style="display: flex; gap: 4px; flex-wrap: wrap;">
              <button class="btn btn-sm btn-primary" onclick="visualizarModalListaPlp(${l.id})">👁️ Detalhes / PDF</button>
              ${isSouza ? `<button class="btn btn-sm" onclick="abrirModalMobileMotorista(${l.id})" style="background: #059669; color: #fff; font-weight: 700;" title="Abrir painel mobile de entrega e assinaturas">📱 App Motorista</button>` : ''}
              ${l.status !== 'CANCELADA' 
                ? `<button class="btn btn-sm btn-danger" onclick="cancelarListaPlpFechada(${l.id}, '${l.numero_lista}')">❌ Cancelar</button>` 
                : `<button class="btn btn-sm" onclick="excluirListaPlpCancelada(${l.id}, '${l.numero_lista}')" style="background:#475569; color:#f8fafc;" title="Excluir lista cancelada do histórico">🗑️ Excluir</button>`}
            </div>
          </td>
        </tr>
      `;
      }).join("");
    }
  } catch (err) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="empty-state" style="color:#ef4444;">Erro: ${err.message}</td></tr>`;
  }
}

function alternarSubabaPlp(tipo) {
  const pend = document.getElementById("subabaContainerPlpPendentes");
  const fech = document.getElementById("subabaContainerPlpFechadas");
  const btnP = document.getElementById("subtabBtnPlpPendentes");
  const btnF = document.getElementById("subtabBtnPlpFechadas");

  if (tipo === "FECHADAS") {
    if (pend) pend.style.display = "none";
    if (fech) fech.style.display = "block";
    if (btnP) {
      btnP.style.background = "rgba(14, 165, 233, 0.15)";
      btnP.style.color = "#38bdf8";
      btnP.style.border = "1px solid #0ea5e9";
    }
    if (btnF) {
      btnF.style.background = "#0284c7";
      btnF.style.color = "#fff";
      btnF.style.border = "none";
    }
    carregarListasPlpFechadas();
  } else {
    if (pend) pend.style.display = "block";
    if (fech) fech.style.display = "none";
    if (btnF) {
      btnF.style.background = "rgba(14, 165, 233, 0.15)";
      btnF.style.color = "#38bdf8";
      btnF.style.border = "1px solid #0ea5e9";
    }
    if (btnP) {
      btnP.style.background = "#0284c7";
      btnP.style.color = "#fff";
      btnP.style.border = "none";
    }
    carregarObjetosElegiveisPlp();
  }
}
window.alternarSubabaPlp = alternarSubabaPlp;

async function cancelarListaPlpFechada(listaId, numLista) {
  if (!confirm(`Deseja realmente cancelar a Lista / Romaneio #${numLista}? Os objetos retornarão como pendentes de lista.`)) {
    return;
  }
  try {
    const res = await fetch("/.netlify/functions/lista-postagem?action=cancel_lista", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lista_id: listaId, numero_lista: numLista, usuario: "OPERADOR" })
    });
    const data = await safeFetchJson(res);
    if (!res.ok || data.error) throw new Error(data.error || "Erro ao cancelar lista");
    alert(`✅ Lista #${numLista} cancelada com sucesso! Os objetos retornaram para a fila de pendentes.`);
    await carregarListasPlpFechadas();
    await carregarObjetosElegiveisPlp();
    if (typeof carregarEntregasAba10Motorista === "function") {
      await carregarEntregasAba10Motorista();
    }
  } catch (err) {
    alert(`Erro ao cancelar lista: ${err.message}`);
  }
}
window.cancelarListaPlpFechada = cancelarListaPlpFechada;

async function excluirListaPlpCancelada(listaId, numLista) {
  if (!confirm(`Deseja excluir permanentemente o registro da Lista / Romaneio #${numLista} do histórico?`)) {
    return;
  }
  try {
    const res = await fetch("/.netlify/functions/lista-postagem?action=delete_lista", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lista_id: listaId, numero_lista: numLista })
    });
    const data = await safeFetchJson(res);
    if (!res.ok || data.error) throw new Error(data.error || "Erro ao excluir lista");
    alert(`🗑️ Registro da Lista #${numLista} removido do histórico.`);
    await carregarListasPlpFechadas();
    await carregarObjetosElegiveisPlp();
  } catch (err) {
    alert(`Erro ao excluir registro: ${err.message}`);
  }
}
window.excluirListaPlpCancelada = excluirListaPlpCancelada;

function fecharModalLista() {
  const modal = document.getElementById("modalVisualizarLista");
  if (modal) modal.style.display = "none";
}
window.fecharModalLista = fecharModalLista;

async function visualizarModalListaPlp(id) {
  const modal = document.getElementById("modalVisualizarLista");
  if (!modal) return;

  try {
    const res = await fetch(`/.netlify/functions/lista-postagem?action=get_lista&lista_id=${id}`);
    const data = await safeFetchJson(res);
    if (!data.lista) throw new Error("Lista não encontrada");

    const l = data.lista;
    const itens = data.itens || [];
    const isSouza = (l.tipo_romaneio || "").toUpperCase() === "SOUZA";
    const isGuarita = (l.tipo_romaneio || "").toUpperCase() === "RETIRADA_GUARITA";
    const isTotal = (l.tipo_romaneio || "").toUpperCase().includes("TOTAL");
    const isJt = (l.tipo_romaneio || "").toUpperCase().includes("JT");

    document.getElementById("modalListaTitulo").textContent = isGuarita ? "Lista de Retiradas - Guarita" : isSouza 
      ? `🚚 Romaneio de Entrega Roberto Souza #${l.numero_lista}` 
      : isTotal
      ? `⚡ Manifesto de Coleta Total Express #${l.numero_lista}`
      : isJt
      ? `🔴 Lista de Postagem J&T Express #${l.numero_lista}`
      : `📋 Detalhes da Lista de Postagem #${l.numero_lista}`;

    const freteTotal = Number(l.valor_total_frete || 0).toFixed(2);
    document.getElementById("modalListaCabecalhoInfo").innerHTML = `
      <div><strong>Tipo:</strong> ${l.tipo_romaneio || 'CORREIOS'}</div>
      <div><strong>Data Geração:</strong> ${l.data_geracao || '-'}</div>
      <div><strong>Qtd. Entregas:</strong> ${l.quantidade_objetos || itens.length}</div>
      <div><strong>Total Fretes:</strong> <span style="color: #10b981; font-weight: 700;">R$ ${freteTotal}</span></div>
      <div><strong>Status:</strong> ${l.status || 'GERADA'}</div>
    `;

    const tbody = document.getElementById("tableBodyModalListaItens");
    if (tbody) {
      tbody.innerHTML = itens.map((it, i) => `
        <tr>
          <td>${i + 1}</td>
          <td>${it.servico || '-'}</td>
          <td><strong>${it.codigo_objeto || '-'}</strong></td>
          <td>${it.cep || '-'}</td>
          <td>${it.numero_nf || it.pedido || '-'}</td>
          <td>
            <div>${it.destinatario || '-'}</div>
            ${it.observacoes_entrega ? `<div style="font-size: 0.72rem; color: #f59e0b;">Obs: ${it.observacoes_entrega}</div>` : ''}
          </td>
        </tr>
      `).join("");
    }

    const btnPdf = document.getElementById("btnBaixarPdfModalLista");
    if (btnPdf) {
      btnPdf.onclick = () => isGuarita ? gerarPdfListaRetiradaGuarita(l, itens) : (isSouza ? gerarPdfRomaneioSouza(l, itens) : (isTotal ? gerarPdfRomaneioTotalExpress(l, itens) : (isJt ? gerarPdfRomaneioJtExpress(l, itens) : gerarPdfPlpOficial(l, itens))));
    }

    modal.style.display = "flex";
  } catch (err) {
    alert(`Erro ao abrir lista: ${err.message}`);
  }
}

async function gerarPdfListaRetiradaGuarita(lista, itens) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89;
  let page = pdf.addPage([W, H]);
  let y = 112;
  const text = (value, x, top, size = 9, f = font, color = rgb(0.12, 0.16, 0.22)) => page.drawText(sanitizeWinAnsi(value), { x, y: H - top - size, size, font: f, color, maxWidth: W - x - 36 });
  const heading = ["#", "Pedido / NF", "Destinatario", "Observacoes", "Ponto", "OK"];
  const cols = [36, 70, 160, 280, 470, 525];
  page.drawRectangle({ x: 30, y: H - 30 - 62, width: W - 60, height: 62, color: rgb(0.08, 0.16, 0.22) });
  text("COMUNIDADE CATOLICA SHALOM", 44, 42, 13, bold, rgb(1, 1, 1));
  text("LISTA DE CONFERENCIA - RETIRADAS NA GUARITA", 44, 63, 10, bold, rgb(0.45, 0.86, 0.98));
  text(`Lista: ${lista.numero_lista || "-"}    Gerada: ${lista.data_geracao || "-"}    Operador: ${lista.usuario_geracao || "-"}`, 36, 92, 8);
  const drawHeader = () => {
    page.drawRectangle({ x: 32, y: H - y - 22, width: W - 64, height: 22, color: rgb(0.88, 0.92, 0.95) });
    heading.forEach((label, i) => text(label, cols[i], y + 6, 7, bold));
    y += 22;
  };
  drawHeader();
  for (let i = 0; i < (itens || []).length; i++) {
    if (y > H - 74) { page = pdf.addPage([W, H]); y = 48; drawHeader(); }
    const item = itens[i];
    page.drawRectangle({ x: 32, y: H - y - 36, width: W - 64, height: 36, borderColor: rgb(0.78, 0.82, 0.86), borderWidth: 0.5 });
    text(String(i + 1), cols[0], y + 7, 8, bold);
    text(`${item.pedido || "-"}${item.numero_nf ? ` / NF ${item.numero_nf}` : ""}`, cols[1], y + 7, 7);
    text(String(item.destinatario || "-").slice(0, 28), cols[2], y + 7, 7);
    text(String(item.observacoes_entrega || "").slice(0, 38) || "-", cols[3], y + 7, 7);
    text("GUARITA", cols[4], y + 7, 7, bold);
    page.drawRectangle({ x: cols[5], y: H - y - 23, width: 12, height: 12, borderColor: rgb(0.25, 0.3, 0.35), borderWidth: 0.8 });
    y += 36;
  }
  y += 18;
  if (y > H - 80) { page = pdf.addPage([W, H]); y = 60; }
  page.drawLine({ start: { x: 36, y: H - y }, end: { x: W - 36, y: H - y }, thickness: 0.8, color: rgb(0.3, 0.35, 0.4) });
  text("Conferente: ____________________________________    Data/Hora: __________________", 36, y + 10, 8, bold);
  imprimirPdfBase64(base64ArrayBuffer(await pdf.save()));
}

async function gerarPdfRomaneioSouza(lista, itens) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const pdfDoc = await PDFDocument.create();

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const ITENS_POR_PAGINA = 24;
  const totalPaginas = Math.max(1, Math.ceil(itens.length / ITENS_POR_PAGINA));

  const hoje = new Date();
  const dataHojeFmt = hoje.toLocaleDateString("pt-BR") + " " + hoje.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  let dataGeracaoFmt = dataHojeFmt;
  if (lista.data_geracao) {
    const raw = String(lista.data_geracao).replace("T", " ").trim();
    const [dPart, tPart] = raw.split(" ");
    if (dPart && dPart.includes("-")) {
      const dp = dPart.split("-");
      dataGeracaoFmt = `${dp[2]}/${dp[1]}/${dp[0]}` + (tPart ? ` ${tPart.substring(0,5)}` : "");
    } else {
      dataGeracaoFmt = raw.substring(0, 16);
    }
  }
  const numLista = lista.numero_lista || "000000";
  const valorTotalGeral = Number(lista.valor_total_frete || 0).toFixed(2);

  for (let pag = 0; pag < totalPaginas; pag++) {
    const page = pdfDoc.addPage([595.28, 841.89]); // A4 Retrato
    const W = 595.28;
    const H = 841.89;

    const drawText = (textStr, options) => {
      const ptX = options.x;
      const ptY = H - options.yTop - (options.size || 8);
      page.drawText(sanitizeWinAnsi(textStr), { ...options, x: ptX, y: ptY });
    };

    const drawRect = (options) => {
      const ptX = options.x;
      const ptW = options.w;
      const ptH = options.h;
      const ptY = H - options.yTop - ptH;
      page.drawRectangle({
        x: ptX,
        y: ptY,
        width: ptW,
        height: ptH,
        color: options.color,
        borderColor: options.borderColor,
        borderWidth: options.borderWidth || 0
      });
    };

    const drawLine = (x1, yTop1, x2, yTop2, thickness = 0.5, color = rgb(0,0,0)) => {
      page.drawLine({
        start: { x: x1, y: H - yTop1 },
        end: { x: x2, y: yTop2 === yTop1 ? H - yTop1 : H - yTop2 },
        thickness: thickness,
        color: color
      });
    };

    // 1. QUADRO SUPERIOR DO CABEÇALHO (PADRÃO LISTA DE POSTAGEM / ROMANEIO)
    drawRect({ x: 30, yTop: 30, w: W - 60, h: 65, borderColor: rgb(0,0,0), borderWidth: 1 });
    drawLine(180, 30, 180, 95, 1);
    drawLine(410, 30, 410, 95, 1);

    // Coluna 1: Nome da Transportadora / Motorista
    drawText("ROBERTO SOUZA", { x: 42, yTop: 50, size: 13, font: fontBold, color: rgb(0.05, 0.25, 0.6) });
    drawText("ENTREGA LOCAL / EXPRESSA", { x: 42, yTop: 66, size: 7.5, font: fontBold, color: rgb(0.3, 0.3, 0.3) });

    // Coluna 2: LISTA DE POSTAGEM / ROMANEIO DE ENTREGAS
    drawText("LISTA DE POSTAGEM", { x: 215, yTop: 52, size: 14, font: fontBold, color: rgb(0,0,0) });
    drawText("ROMANEIO DE ENTREGA LOCAL", { x: 198, yTop: 72, size: 10.5, font: fontBold, color: rgb(0.1, 0.1, 0.1) });

    // Coluna 3: Metadados (Espaçamento e alinhamento ajustados sem sobreposição)
    drawText(`DATA GERAÇÃO: ${dataGeracaoFmt}`, { x: 416, yTop: 43, size: 7.2, font: fontBold });
    drawText(`Nº LISTA: ${numLista}`, { x: 416, yTop: 55, size: 7.2, font: fontBold });
    drawText(`FOLHA: ${pag + 1}/${totalPaginas}`, { x: 518, yTop: 55, size: 7.2, font: fontBold });
    drawText(`DATA IMPRESSÃO: ${dataHojeFmt}`, { x: 416, yTop: 72, size: 7.0, font: fontReg });

    // 2. QUADRO DADOS DO CLIENTE / EMITENTE (Altura expandida de 25 para 30 pt para não cortar o texto)
    drawRect({ x: 30, yTop: 95, w: W - 60, h: 30, borderColor: rgb(0,0,0), borderWidth: 1 });
    drawText("NOME DO CLIENTE", { x: 35, yTop: 101, size: 6.5, font: fontBold });
    drawText("ASSOCIACAO SHALOM", { x: 35, yTop: 114, size: 9.5, font: fontBold });
    drawText("CNPJ 07044456000100", { x: 420, yTop: 112, size: 8.5, font: fontBold });

    // 3. QUADRO RESUMO DO MOTORISTA E VALOR TOTAL DO FRETE
    drawRect({ x: 30, yTop: 125, w: W - 60, h: 32, borderColor: rgb(0,0,0), borderWidth: 1 });
    drawLine(300, 125, 300, 157, 1);

    drawText("MOTORISTA / TRANSPORTADOR", { x: 35, yTop: 132, size: 6.5, font: fontBold });
    drawText("ROBERTO SOUZA (ENTREGA PRÓPRIA)", { x: 35, yTop: 145, size: 9, font: fontBold });

    drawText("VALOR TOTAL DOS FRETES A PAGAR", { x: 310, yTop: 132, size: 6.5, font: fontBold });
    drawText(`R$ ${valorTotalGeral}`, { x: 310, yTop: 145, size: 10, font: fontBold, color: rgb(0.05, 0.5, 0.2) });

    // 4. CABEÇALHO DA TABELA DE OBJETOS
    let yTabela = 163;
    drawRect({ x: 30, yTop: yTabela, w: W - 60, h: 16, color: rgb(0.96, 0.96, 0.96), borderColor: rgb(0,0,0), borderWidth: 1 });
    
    drawText("N.", { x: 33, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Serviço", { x: 50, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Nº do Objeto", { x: 120, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("CEP", { x: 200, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Frete (R$)", { x: 250, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("N.F. / Ped", { x: 300, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Destinatário", { x: 360, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Bairro / Cidade", { x: 480, yTop: yTabela + 4, size: 7.2, font: fontBold });

    // Linhas de itens
    yTabela += 16;
    const inicioIdx = pag * ITENS_POR_PAGINA;
    const fimIdx = Math.min(itens.length, inicioIdx + ITENS_POR_PAGINA);

    for (let i = inicioIdx; i < fimIdx; i++) {
      const it = itens[i];
      const cepRaw = String(it.cep || "").replace(/\D/g, "");
      const cepFmt = cepRaw.length === 8 ? `${cepRaw.substring(0,5)}-${cepRaw.substring(5)}` : (it.cep || "-");
      const nfPedStr = it.numero_nf ? String(it.numero_nf) : (it.pedido ? `#${it.pedido}` : "-");
      const destStr = String(it.destinatario || "").substring(0, 24);
      const freteFmt = Number(it.valor_frete || 11.50).toFixed(2);
      const bairroCid = `${(it.bairro || '').substring(0, 11)} / ${(it.cidade || 'FOR').substring(0, 7)}`;

      drawText(String(i + 1), { x: 33, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText("SOUZA", { x: 50, yTop: yTabela + 3, size: 6.8, font: fontBold });
      drawText(it.codigo_objeto || "-", { x: 120, yTop: yTabela + 3, size: 7.2, font: fontBold });
      drawText(cepFmt, { x: 200, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(`R$ ${freteFmt}`, { x: 250, yTop: yTabela + 3, size: 6.8, font: fontBold, color: rgb(0.05, 0.5, 0.2) });
      drawText(nfPedStr.substring(0, 12), { x: 300, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(destStr, { x: 360, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(bairroCid, { x: 480, yTop: yTabela + 3, size: 6.8, font: fontReg });

      drawLine(30, yTabela + 14, W - 30, yTabela + 14, 0.3, rgb(0.8, 0.8, 0.8));
      yTabela += 14;
    }

    // 5. RODAPÉ DE TERMO E ASSINATURAS (PADRÃO LISTA DE POSTAGEM)
    const yRodape = H - 145;
    drawRect({ x: 30, yTop: yRodape, w: W - 60, h: 22, color: rgb(0.96, 0.96, 0.96), borderColor: rgb(0,0,0), borderWidth: 1 });
    drawText("TOTAL DE OBJETOS", { x: 35, yTop: yRodape + 4, size: 8, font: fontBold });
    drawText(String(itens.length), { x: 140, yTop: yRodape + 4, size: 9, font: fontBold });
    drawText("TOTAL FRETE: R$ " + valorTotalGeral, { x: 200, yTop: yRodape + 4, size: 8.5, font: fontBold, color: rgb(0.05, 0.5, 0.2) });
    drawText("ASSOCIACAO SHALOM", { x: 420, yTop: yRodape + 4, size: 8, font: fontBold });

    // Quadro de assinaturas com 3 colunas
    const yAssin = yRodape + 22;
    drawRect({ x: 30, yTop: yAssin, w: W - 60, h: 90, borderColor: rgb(0,0,0), borderWidth: 1 });
    drawLine(175, yAssin, 175, yAssin + 90, 1);
    drawLine(360, yAssin, 360, yAssin + 90, 1);
    drawLine(175, yAssin + 45, 360, yAssin + 45, 1);

    // Box 1: Visto Expedição
    drawText("EXPEDIÇÃO SHALOM - VISTO / CARIMBO", { x: 35, yTop: yAssin + 6, size: 6.5, font: fontBold });

    // Box 2: Contratante
    drawText("CONTRATANTE - ASSINATURA/NOME LEGÍVEL", { x: 180, yTop: yAssin + 6, size: 6.5, font: fontBold });
    drawText(`Declaro que entreguei ${itens.length} objetos para transporte.`, { x: 180, yTop: yAssin + 22, size: 7.5, font: fontBold });

    // Box 3: Motorista Coletor
    drawText("ROBERTO SOUZA - ASSINATURA MOTORISTA COLETOR", { x: 180, yTop: yAssin + 52, size: 6.5, font: fontBold });

    // Box 4: Conferência
    drawText("NÚMERO DO DOCUMENTO / DATA", { x: 365, yTop: yAssin + 6, size: 6.5, font: fontBold });
    drawText("CONFERÊNCIA FINAL / RECEBIMENTO", { x: 365, yTop: yAssin + 52, size: 6.5, font: fontBold });
  }

  const bytes = await pdfDoc.save();
  imprimirPdfBase64(base64ArrayBuffer(bytes));
}


async function gerarPdfRomaneioJtExpress(lista, itens) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const pdfDoc = await PDFDocument.create();

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

  let jtLogoImg = null;
  try {
    const logoB64 = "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";
    const logoBytes = Uint8Array.from(atob(logoB64), c => c.charCodeAt(0));
    jtLogoImg = await pdfDoc.embedJpg(logoBytes);
  } catch (eLogo) {
    console.warn("Aviso ao embutir logo JT:", eLogo);
  }

  const ITENS_POR_PAGINA = 24;
  const totalPaginas = Math.max(1, Math.ceil(itens.length / ITENS_POR_PAGINA));

  const hoje = new Date();
  const dataHojeFmt = hoje.toLocaleDateString("pt-BR") + " " + hoje.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  let dataGeracaoFmt = dataHojeFmt;
  if (lista.data_geracao) {
    const raw = String(lista.data_geracao).replace("T", " ").trim();
    const [dPart, tPart] = raw.split(" ");
    if (dPart && dPart.includes("-")) {
      const dp = dPart.split("-");
      dataGeracaoFmt = `${dp[2]}/${dp[1]}/${dp[0]}` + (tPart ? ` ${tPart.substring(0,5)}` : "");
    } else {
      dataGeracaoFmt = raw.substring(0, 16);
    }
  }
  const numLista = lista.numero_lista || "000000";

  for (let pag = 0; pag < totalPaginas; pag++) {
    const page = pdfDoc.addPage([595.28, 841.89]); // A4 Retrato
    const W = 595.28;
    const H = 841.89;

    const drawText = (textStr, options) => {
      const ptX = options.x;
      const ptY = H - options.yTop - (options.size || 8);
      page.drawText(sanitizeWinAnsi(textStr), { ...options, x: ptX, y: ptY });
    };

    const drawRect = (options) => {
      const ptX = options.x;
      const ptW = options.w;
      const ptH = options.h;
      const ptY = H - options.yTop - ptH;
      page.drawRectangle({
        x: ptX,
        y: ptY,
        width: ptW,
        height: ptH,
        color: options.color,
        borderColor: options.borderColor,
        borderWidth: options.borderWidth || 0
      });
    };

    const drawLine = (x1, yTop1, x2, yTop2, thickness = 0.5, color = rgb(0,0,0)) => {
      page.drawLine({
        start: { x: x1, y: H - yTop1 },
        end: { x: x2, y: yTop2 === yTop1 ? H - yTop1 : H - yTop2 },
        thickness: thickness,
        color: color
      });
    };

    // 1. CABEÇALHO SUPERIOR J&T EXPRESS
    drawRect({ x: 30, yTop: 30, w: W - 60, h: 65, borderColor: rgb(0,0,0), borderWidth: 1 });
    drawLine(180, 30, 180, 95, 1);
    drawLine(410, 30, 410, 95, 1);

    // Coluna 1: Logo J&T Express
    if (jtLogoImg) {
      page.drawImage(jtLogoImg, { x: 38, y: H - 38 - 32, width: 135, height: 32.3 });
      drawText("LOGÍSTICA & ENCOMENDAS EXPRESSAS", { x: 35, yTop: 78, size: 6.2, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    } else {
      drawText("J&T EXPRESS", { x: 42, yTop: 54, size: 20, font: fontBold, color: rgb(0.85, 0.05, 0.05) });
      drawText("LOGÍSTICA E DISTRIBUIÇÃO", { x: 42, yTop: 72, size: 7.5, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    }

    // Coluna 2: LISTA DE POSTAGEM
    drawText("LISTA DE POSTAGEM", { x: 215, yTop: 52, size: 14, font: fontBold, color: rgb(0,0,0) });
    drawText("J&T EXPRESS - MANIFESTO DE REMESSA", { x: 195, yTop: 72, size: 9.5, font: fontBold, color: rgb(0.85, 0.05, 0.05) });

    // Coluna 3: Metadados
    drawText(`DATA GERAÇÃO: ${dataGeracaoFmt}`, { x: 416, yTop: 43, size: 7.2, font: fontBold });
    drawText(`Nº LISTA: ${numLista}`, { x: 416, yTop: 55, size: 7.2, font: fontBold });
    drawText(`FOLHA: ${pag + 1}/${totalPaginas}`, { x: 518, yTop: 55, size: 7.2, font: fontBold });
    drawText(`DATA IMPRESSÃO: ${dataHojeFmt}`, { x: 416, yTop: 72, size: 7.0, font: fontReg });

    // 2. DADOS DO CLIENTE / REMETENTE
    drawRect({ x: 30, yTop: 95, w: W - 60, h: 30, borderColor: rgb(0,0,0), borderWidth: 1 });
    drawText("NOME DO CLIENTE / REMETENTE", { x: 35, yTop: 101, size: 6.5, font: fontBold });
    drawText("ASSOCIACAO SHALOM", { x: 35, yTop: 114, size: 9.5, font: fontBold });
    drawText("CNPJ 07044456000100", { x: 420, yTop: 104, size: 8.5, font: fontBold });
    drawText("AQUIRAZ - CE (61700-000)", { x: 420, yTop: 115, size: 7.5, font: fontReg });

    // 3. CABEÇALHO DA TABELA DE OBJETOS
    let yTabela = 125;
    drawRect({ x: 30, yTop: yTabela, w: W - 60, h: 16, color: rgb(0.96, 0.96, 0.96), borderColor: rgb(0,0,0), borderWidth: 1 });
    
    drawText("N.", { x: 33, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Serviço", { x: 50, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Nº do Objeto (JMS)", { x: 130, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("CEP", { x: 225, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("N.F.", { x: 285, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Destinatário", { x: 345, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Cidade / UF", { x: 475, yTop: yTabela + 4, size: 7.2, font: fontBold });

    // Linhas de itens
    yTabela += 16;
    const inicioIdx = pag * ITENS_POR_PAGINA;
    const fimIdx = Math.min(itens.length, inicioIdx + ITENS_POR_PAGINA);

    for (let i = inicioIdx; i < fimIdx; i++) {
      const it = itens[i];
      const cepRaw = String(it.cep || "").replace(/\D/g, "");
      const cepFmt = cepRaw.length === 8 ? `${cepRaw.substring(0,5)}-${cepRaw.substring(5)}` : (it.cep || "-");
      const nfStr = it.numero_nf ? String(it.numero_nf) : (it.pedido ? `Ped ${it.pedido}` : "-");
      const destStr = String(it.destinatario || "").substring(0, 24);
      const srvStr = (it.servico || "JT_EXPRESS").replace("JT_EXPRESS", "J&T EXPRESS");
      const cidUf = `${(it.cidade || '').substring(0, 14)} / ${it.uf || ''}`;

      drawText(String(i + 1), { x: 33, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(srvStr, { x: 50, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(it.codigo_objeto || "-", { x: 130, yTop: yTabela + 3, size: 7.2, font: fontBold });
      drawText(cepFmt, { x: 225, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(nfStr, { x: 285, yTop: yTabela + 3, size: 6.8, font: fontBold });
      drawText(destStr, { x: 345, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(cidUf, { x: 475, yTop: yTabela + 3, size: 6.8, font: fontReg });

      drawLine(30, yTabela + 14, W - 30, yTabela + 14, 0.3, rgb(0.8, 0.8, 0.8));
      yTabela += 14;
    }

    // 4. RODAPÉ DE TERMO E ASSINATURAS J&T EXPRESS
    const yRodape = H - 145;
    drawRect({ x: 30, yTop: yRodape, w: W - 60, h: 22, color: rgb(0.96, 0.96, 0.96), borderColor: rgb(0,0,0), borderWidth: 1 });
    drawText("TOTAL DE VOLUMES / ENCOMENDAS:", { x: 35, yTop: yRodape + 4, size: 8, font: fontBold });
    drawText(String(itens.length), { x: 195, yTop: yRodape + 4, size: 9, font: fontBold });
    drawText("J&T EXPRESS - LOGÍSTICA E DISTRIBUIÇÃO", { x: 330, yTop: yRodape + 4, size: 8, font: fontBold });

    // Quadro de assinaturas com 3 colunas
    const yAssin = yRodape + 22;
    drawRect({ x: 30, yTop: yAssin, w: W - 60, h: 90, borderColor: rgb(0,0,0), borderWidth: 1 });
    drawLine(195, yAssin, 195, yAssin + 90, 1);
    drawLine(380, yAssin, 380, yAssin + 90, 1);

    // Box 1: Expedição Shalom
    drawText("EXPEDIÇÃO SHALOM - RESPONSÁVEL", { x: 35, yTop: yAssin + 6, size: 6.5, font: fontBold });
    drawText(`Entregue ${itens.length} volume(s) à J&T Express.`, { x: 35, yTop: yAssin + 24, size: 7.5, font: fontBold });
    drawLine(35, yAssin + 65, 185, yAssin + 65, 0.5, rgb(0.5, 0.5, 0.5));
    drawText("Assinatura do Expedidor", { x: 35, yTop: yAssin + 70, size: 6.5, font: fontReg });

    // Box 2: Motorista / Coletor J&T Express
    drawText("MOTORISTA / COLETOR J&T EXPRESS", { x: 202, yTop: yAssin + 6, size: 6.5, font: fontBold });
    drawText("Nome legível: _______________________________", { x: 202, yTop: yAssin + 24, size: 6.8, font: fontReg });
    drawText("RG / CPF: ___________________________________", { x: 202, yTop: yAssin + 42, size: 6.8, font: fontReg });
    drawText("Placa do Veículo: ___________________________", { x: 202, yTop: yAssin + 60, size: 6.8, font: fontReg });
    drawText("Assinatura: _________________________________", { x: 202, yTop: yAssin + 78, size: 6.8, font: fontReg });

    // Box 3: Data / Hora e Carimbo
    drawText("DATA E HORA DA COLETA", { x: 388, yTop: yAssin + 6, size: 6.5, font: fontBold });
    drawText(`Data: ____/____/________   Hora: ____:____`, { x: 388, yTop: yAssin + 30, size: 7.2, font: fontBold });
    drawText("Visto / Carimbo Base J&T Express:", { x: 388, yTop: yAssin + 55, size: 6.5, font: fontReg });
  }

  const bytes = await pdfDoc.save();
  imprimirPdfBase64(base64ArrayBuffer(bytes));
}


async function gerarPdfRomaneioTotalExpress(lista, itens) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const pdfDoc = await PDFDocument.create();

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const ITENS_POR_PAGINA = 24;
  const totalPaginas = Math.max(1, Math.ceil(itens.length / ITENS_POR_PAGINA));

  const hoje = new Date();
  const dataHojeFmt = hoje.toLocaleDateString("pt-BR") + " " + hoje.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  let dataGeracaoFmt = dataHojeFmt;
  if (lista.data_geracao) {
    const raw = String(lista.data_geracao).replace("T", " ").trim();
    const [dPart, tPart] = raw.split(" ");
    if (dPart && dPart.includes("-")) {
      const dp = dPart.split("-");
      dataGeracaoFmt = `${dp[2]}/${dp[1]}/${dp[0]}` + (tPart ? ` ${tPart.substring(0,5)}` : "");
    } else {
      dataGeracaoFmt = raw.substring(0, 16);
    }
  }
  const numLista = lista.numero_lista || "000000";

  for (let pag = 0; pag < totalPaginas; pag++) {
    const page = pdfDoc.addPage([595.28, 841.89]); // A4 Retrato
    const W = 595.28;
    const H = 841.89;

    const drawText = (textStr, options) => {
      const ptX = options.x;
      const ptY = H - options.yTop - (options.size || 8);
      page.drawText(sanitizeWinAnsi(textStr), { ...options, x: ptX, y: ptY });
    };

    const drawRect = (options) => {
      const ptX = options.x;
      const ptW = options.w;
      const ptH = options.h;
      const ptY = H - options.yTop - ptH;
      page.drawRectangle({
        x: ptX,
        y: ptY,
        width: ptW,
        height: ptH,
        color: options.color,
        borderColor: options.borderColor,
        borderWidth: options.borderWidth || 0
      });
    };

    const drawLine = (x1, yTop1, x2, yTop2, thickness = 0.5, color = rgb(0,0,0)) => {
      page.drawLine({
        start: { x: x1, y: H - yTop1 },
        end: { x: x2, y: yTop2 === yTop1 ? H - yTop1 : H - yTop2 },
        thickness: thickness,
        color: color
      });
    };

    // 1. CABEÇALHO SUPERIOR TOTAL EXPRESS
    drawRect({ x: 30, yTop: 30, w: W - 60, h: 65, borderColor: rgb(0,0,0), borderWidth: 1 });
    drawLine(180, 30, 180, 95, 1);
    drawLine(410, 30, 410, 95, 1);

    // Coluna 1: Total Express
    drawText("TOTAL EXPRESS", { x: 42, yTop: 50, size: 14, font: fontBold, color: rgb(0, 0, 0) });
    drawText("COLETA & ENCOMENDAS", { x: 42, yTop: 66, size: 7.5, font: fontBold, color: rgb(0.3, 0.3, 0.3) });

    // Coluna 2: MANIFESTO DE COLETA
    drawText("MANIFESTO DE COLETA", { x: 200, yTop: 52, size: 14, font: fontBold, color: rgb(0,0,0) });
    drawText("TOTAL EXPRESS - ROMANEIO DE CARGA", { x: 195, yTop: 72, size: 9.5, font: fontBold, color: rgb(0.2, 0.2, 0.2) });

    // Coluna 3: Metadados
    drawText(`DATA GERAÇÃO: ${dataGeracaoFmt}`, { x: 416, yTop: 43, size: 7.2, font: fontBold });
    drawText(`MANIFESTO Nº: ${numLista}`, { x: 416, yTop: 55, size: 7.2, font: fontBold });
    drawText(`FOLHA: ${pag + 1}/${totalPaginas}`, { x: 518, yTop: 55, size: 7.2, font: fontBold });
    drawText(`DATA IMPRESSÃO: ${dataHojeFmt}`, { x: 416, yTop: 72, size: 7.0, font: fontReg });

    // 2. DADOS DO CLIENTE / REMETENTE
    drawRect({ x: 30, yTop: 95, w: W - 60, h: 30, borderColor: rgb(0,0,0), borderWidth: 1 });
    drawText("REMETENTE / CONTRATANTE", { x: 35, yTop: 101, size: 6.5, font: fontBold });
    drawText("EDICOES SHALOM / ASSOCIACAO SHALOM", { x: 35, yTop: 114, size: 9.5, font: fontBold });
    drawText("CNPJ: 07.044.456/0003-64", { x: 410, yTop: 104, size: 7.5, font: fontBold });
    drawText("AQUIRAZ - CE (61700-000)", { x: 410, yTop: 115, size: 7.5, font: fontReg });

    // 3. TABELA DE ENCOMENDAS
    let yTabela = 135;
    drawRect({ x: 30, yTop: yTabela, w: W - 60, h: 16, color: rgb(0.94, 0.94, 0.94), borderColor: rgb(0,0,0), borderWidth: 1 });

    drawText("N.", { x: 33, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("AWB / Rastreio", { x: 52, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Serviço", { x: 145, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("N.F. / Pedido", { x: 190, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Destinatário", { x: 260, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("CEP", { x: 395, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Cidade / UF", { x: 450, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Rota", { x: 535, yTop: yTabela + 4, size: 7.2, font: fontBold });

    // Linhas de itens
    yTabela += 16;
    const inicioIdx = pag * ITENS_POR_PAGINA;
    const fimIdx = Math.min(itens.length, inicioIdx + ITENS_POR_PAGINA);

    for (let i = inicioIdx; i < fimIdx; i++) {
      const it = itens[i];
      const cepRaw = String(it.cep || "").replace(/\D/g, "");
      const cepFmt = cepRaw.length === 8 ? `${cepRaw.substring(0,5)}-${cepRaw.substring(5)}` : (it.cep || "-");
      const nfPedStr = it.numero_nf ? `NF ${it.numero_nf}` : (it.pedido ? `Ped ${it.pedido}` : "-");
      const destStr = String(it.destinatario || "").substring(0, 22);
      const servStr = (it.servico || "EXP").replace("TOTAL_EXPRESS", "EXP");
      const cidUf = `${(it.cidade || '').substring(0, 10)} / ${(it.uf || '')}`;
      const rotaStr = (it.rota || it.observacoes_entrega || "-").substring(0, 10);

      drawText(String(i + 1), { x: 33, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(it.codigo_objeto || "-", { x: 52, yTop: yTabela + 3, size: 7.2, font: fontBold });
      drawText(servStr, { x: 145, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(nfPedStr, { x: 190, yTop: yTabela + 3, size: 6.8, font: fontBold });
      drawText(destStr, { x: 260, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(cepFmt, { x: 395, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(cidUf, { x: 450, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(rotaStr, { x: 535, yTop: yTabela + 3, size: 6.8, font: fontBold });

      drawLine(30, yTabela + 14, W - 30, yTabela + 14, 0.3, rgb(0.8, 0.8, 0.8));
      yTabela += 14;
    }

    // 4. RODAPÉ DE TERMO E ASSINATURAS TOTAL EXPRESS
    const yRodape = H - 145;
    drawRect({ x: 30, yTop: yRodape, w: W - 60, h: 22, color: rgb(0.96, 0.96, 0.96), borderColor: rgb(0,0,0), borderWidth: 1 });
    drawText("TOTAL DE VOLUMES / ENCOMENDAS:", { x: 35, yTop: yRodape + 4, size: 8, font: fontBold });
    drawText(String(itens.length), { x: 195, yTop: yRodape + 4, size: 9, font: fontBold });
    drawText("TOTAL EXPRESS - LOGÍSTICA E DISTRIBUIÇÃO", { x: 330, yTop: yRodape + 4, size: 8, font: fontBold });

    // Quadro de assinaturas com 3 colunas
    const yAssin = yRodape + 22;
    drawRect({ x: 30, yTop: yAssin, w: W - 60, h: 90, borderColor: rgb(0,0,0), borderWidth: 1 });
    drawLine(195, yAssin, 195, yAssin + 90, 1);
    drawLine(380, yAssin, 380, yAssin + 90, 1);

    // Box 1: Expedição Shalom
    drawText("EXPEDIÇÃO SHALOM - RESPONSÁVEL", { x: 35, yTop: yAssin + 6, size: 6.5, font: fontBold });
    drawText(`Entregue ${itens.length} volume(s) à Total Express.`, { x: 35, yTop: yAssin + 24, size: 7.5, font: fontBold });
    drawLine(35, yAssin + 65, 185, yAssin + 65, 0.5, rgb(0.5, 0.5, 0.5));
    drawText("Assinatura do Expedidor", { x: 35, yTop: yAssin + 70, size: 6.5, font: fontReg });

    // Box 2: Motorista Coletor Total Express
    drawText("MOTORISTA / COLETOR TOTAL EXPRESS", { x: 202, yTop: yAssin + 6, size: 6.5, font: fontBold });
    drawText("Nome legível: _______________________________", { x: 202, yTop: yAssin + 24, size: 6.8, font: fontReg });
    drawText("RG / CPF: ___________________________________", { x: 202, yTop: yAssin + 42, size: 6.8, font: fontReg });
    drawText("Placa do Veículo: ___________________________", { x: 202, yTop: yAssin + 60, size: 6.8, font: fontReg });
    drawText("Assinatura: _________________________________", { x: 202, yTop: yAssin + 78, size: 6.8, font: fontReg });

    // Box 3: Data / Hora e Carimbo
    drawText("DATA E HORA DA COLETA", { x: 388, yTop: yAssin + 6, size: 6.5, font: fontBold });
    drawText(`Data: ____/____/________   Hora: ____:____`, { x: 388, yTop: yAssin + 30, size: 7.2, font: fontBold });
    drawText("Visto / Carimbo Base Total Express:", { x: 388, yTop: yAssin + 55, size: 6.5, font: fontReg });
  }

  const bytes = await pdfDoc.save();
  imprimirPdfBase64(base64ArrayBuffer(bytes));
}


// =========================================================================
// LOCAIS RECORRENTES E COTAÇÃO FRENET PARA ENTRADA AVULSA (SOUZA)
// =========================================================================
const STORAGE_KEY_LOCAIS_AVULSOS = "gestao_entregas_locais_avulsos_v1";

function carregarLocaisAvulsosSalvos() {
  const sel = document.getElementById("abaAvulsaLocaisSalvos");
  if (!sel) return;
  try {
    const salvos = JSON.parse(localStorage.getItem(STORAGE_KEY_LOCAIS_AVULSOS) || "[]");
    sel.innerHTML = `<option value="">⭐ Carregar Local Recorrente Salvo (${salvos.length})...</option>` +
      salvos.map((loc, idx) => `<option value="${idx}">${loc.nome} - ${loc.bairro || 'Fortaleza'}</option>`).join("");
  } catch (e) {
    console.error("Erro ao carregar locais salvos:", e);
  }
}

function salvarLocalAvulsoRecorrente(dados) {
  try {
    let salvos = JSON.parse(localStorage.getItem(STORAGE_KEY_LOCAIS_AVULSOS) || "[]");
    const idxExistente = salvos.findIndex(s => (s.nome || "").toLowerCase().trim() === (dados.nome || "").toLowerCase().trim());
    if (idxExistente >= 0) {
      salvos[idxExistente] = dados;
    } else {
      salvos.unshift(dados);
      if (salvos.length > 30) salvos = salvos.slice(0, 30);
    }
    localStorage.setItem(STORAGE_KEY_LOCAIS_AVULSOS, JSON.stringify(salvos));
    carregarLocaisAvulsosSalvos();
  } catch (e) {
    console.error("Erro ao salvar local recorrente:", e);
  }
}

function selecionarLocalAvulsoSalvo(idxVal) {
  if (idxVal === "") return;
  try {
    const salvos = JSON.parse(localStorage.getItem(STORAGE_KEY_LOCAIS_AVULSOS) || "[]");
    const loc = salvos[parseInt(idxVal, 10)];
    if (!loc) return;

    if (document.getElementById("abaAvulsaDescricao")) document.getElementById("abaAvulsaDescricao").value = loc.descricao || "";
    if (document.getElementById("abaAvulsaDestinatario")) document.getElementById("abaAvulsaDestinatario").value = loc.nome || "";
    if (document.getElementById("abaAvulsaEndereco")) document.getElementById("abaAvulsaEndereco").value = loc.endereco || "";
    if (document.getElementById("abaAvulsaBairro")) document.getElementById("abaAvulsaBairro").value = loc.bairro || "";
    if (document.getElementById("abaAvulsaCidade")) document.getElementById("abaAvulsaCidade").value = loc.cidade || "Fortaleza / CE";
    if (document.getElementById("abaAvulsaCep")) document.getElementById("abaAvulsaCep").value = loc.cep || "";
    if (document.getElementById("abaAvulsaValorFrete")) document.getElementById("abaAvulsaValorFrete").value = loc.frete || 11.50;
    if (document.getElementById("abaAvulsaObs")) document.getElementById("abaAvulsaObs").value = loc.obs || "";
    if (loc.peso && document.getElementById("abaAvulsaPeso")) document.getElementById("abaAvulsaPeso").value = loc.peso;
  } catch (e) {
    console.error("Erro ao preencher local salvo:", e);
  }
}
window.selecionarLocalAvulsoSalvo = selecionarLocalAvulsoSalvo;

async function cotarFreteAvulsoFrenet() {
  const cep = (document.getElementById("abaAvulsaCep")?.value || "").replace(/\D/g, "");
  const peso = parseFloat(document.getElementById("abaAvulsaPeso")?.value) || 1.0;
  const btn = document.getElementById("btnCotarAvulsoFrenet");

  if (!cep || cep.length !== 8) {
    alert("Informe um CEP válido com 8 dígitos para cotar na Frenet.");
    return;
  }

  const origText = btn ? btn.textContent : "";
  if (btn) { btn.disabled = true; btn.textContent = "⏳ Cotando..."; }

  try {
    const res = await fetch(`/api/frenet/cotar?cep=${cep}&peso=${peso}&valor=100`);
    const data = await safeFetchJson(res);
    const cotacoes = data.cotacoes || [];
    if (cotacoes.length === 0) {
      alert("Nenhuma cotação retornada pela Frenet para este CEP. Mantendo valor padrão R$ 11,50.");
      return;
    }

    const sel = selecionarCotacaoSouzaFrenet(cotacoes);
    if (!sel) {
      alert("Serviço 'Fortaleza' (Entregador Próprio / Souza) não disponível na Frenet para este CEP. Mantendo valor atual.");
      return;
    }

    const valFrete = parseFloat(sel.valor !== undefined ? sel.valor : (sel.preco || 11.50)) || 11.50;
    if (document.getElementById("abaAvulsaValorFrete")) {
      document.getElementById("abaAvulsaValorFrete").value = valFrete.toFixed(2);
      document.getElementById("abaAvulsaValorFrete").style.background = "rgba(16, 185, 129, 0.15)";
    }
    alert(`⚡ Frete cotado na Frenet com sucesso: R$ ${valFrete.toFixed(2)} (${sel.servico || sel.transportadora || 'Entrega Local'})`);
  } catch (err) {
    alert(`Erro ao cotar frete na Frenet: ${err.message}`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = origText; }
  }
}
window.cotarFreteAvulsoFrenet = cotarFreteAvulsoFrenet;


async function gerarPdfPlpOficial(lista, itens) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const pdfDoc = await PDFDocument.create();

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const ITENS_POR_PAGINA = 24;
  const totalPaginas = Math.max(1, Math.ceil(itens.length / ITENS_POR_PAGINA));

  const hoje = new Date();
  const dataHojeFmt = hoje.toLocaleDateString("pt-BR") + " " + hoje.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  let dataGeracaoFmt = dataHojeFmt;
  if (lista.data_geracao) {
    const raw = String(lista.data_geracao).replace("T", " ").trim();
    const [dPart, tPart] = raw.split(" ");
    if (dPart && dPart.includes("-")) {
      const dp = dPart.split("-");
      dataGeracaoFmt = `${dp[2]}/${dp[1]}/${dp[0]}` + (tPart ? ` ${tPart.substring(0,5)}` : "");
    } else {
      dataGeracaoFmt = raw.substring(0, 16);
    }
  }
  const numLista = lista.numero_lista || "000000";

  for (let pag = 0; pag < totalPaginas; pag++) {
    const page = pdfDoc.addPage([595.28, 841.89]); // A4 Retrato
    const W = 595.28;
    const H = 841.89;

    const drawText = (text, options) => {
      const ptX = options.x;
      const ptY = H - options.yTop - (options.size || 8);
      page.drawText(sanitizeWinAnsi(text), { ...options, x: ptX, y: ptY });
    };

    const drawRect = (options) => {
      const ptX = options.x;
      const ptW = options.w;
      const ptH = options.h;
      const ptY = H - options.yTop - ptH;
      page.drawRectangle({
        x: ptX,
        y: ptY,
        width: ptW,
        height: ptH,
        color: options.color,
        borderColor: options.borderColor,
        borderWidth: options.borderWidth || 0
      });
    };

    const drawLine = (x1, yTop1, x2, yTop2, thickness = 0.5, color = rgb(0,0,0)) => {
      page.drawLine({
        start: { x: x1, y: H - yTop1 },
        end: { x: x2, y: yTop2 === yTop1 ? H - yTop1 : H - yTop2 },
        thickness: thickness,
        color: color
      });
    };

    const drawBarcode = async (options, x, yTop, w, h) => {
      try {
        const canvas = document.createElement("canvas");
        bwipjs.toCanvas(canvas, options);
        const pngUrl = canvas.toDataURL("image/png");
        const pngImageBytes = await fetch(pngUrl).then(res => res.arrayBuffer());
        const pngImage = await pdfDoc.embedPng(pngImageBytes);
        page.drawImage(pngImage, { x: x, y: H - yTop - h, width: w, height: h });
      } catch (eBar) {
        console.error("Erro ao gerar barcode PLP Correios:", eBar);
      }
    };

    // 1. QUADRO SUPERIOR DO CABEÇALHO OFICIAL CORREIOS
    drawRect({ x: 30, yTop: 30, w: W - 60, h: 65, borderColor: rgb(0,0,0), borderWidth: 1 });
    drawLine(180, 30, 180, 95, 1);
    drawLine(410, 30, 410, 95, 1);

    // Coluna 1: Logo Correios / Título
    drawText("Correios", { x: 50, yTop: 54, size: 22, font: fontBold, color: rgb(0.05, 0.25, 0.6) });

    // Coluna 2: LISTA DE POSTAGEM A FATURAR
    drawText("LISTA DE POSTAGEM", { x: 215, yTop: 52, size: 14, font: fontBold, color: rgb(0,0,0) });
    drawText("A FATURAR", { x: 250, yTop: 72, size: 13, font: fontBold, color: rgb(0,0,0) });

    // Coluna 3: Metadados (Ajustado sem sobreposição)
    drawText(`DATA GERAÇÃO: ${dataGeracaoFmt}`, { x: 416, yTop: 43, size: 7.2, font: fontBold });
    drawText(`Nº LISTA: ${numLista}`, { x: 416, yTop: 55, size: 7.2, font: fontBold });
    drawText(`FOLHA: ${pag + 1}/${totalPaginas}`, { x: 518, yTop: 55, size: 7.2, font: fontBold });
    drawText(`DATA IMPRESSÃO: ${dataHojeFmt}`, { x: 416, yTop: 72, size: 7.0, font: fontReg });

    // 2. QUADRO DADOS DO CLIENTE (Altura ajustada para 30 pt para não sobrepor texto e linha)
    drawRect({ x: 30, yTop: 95, w: W - 60, h: 30, borderColor: rgb(0,0,0), borderWidth: 1 });
    drawText("NOME DO CLIENTE", { x: 35, yTop: 101, size: 6.5, font: fontBold });
    drawText("ASSOCIACAO SHALOM", { x: 35, yTop: 114, size: 9.5, font: fontBold });
    drawText("CNPJ 07044456000100", { x: 420, yTop: 112, size: 8.5, font: fontBold });

    // 3. QUADRO CONTRATO & CARTÃO COM CÓDIGOS DE BARRA
    drawRect({ x: 30, yTop: 125, w: W - 60, h: 42, borderColor: rgb(0,0,0), borderWidth: 1 });
    drawLine(190, 120, 190, 162, 1);

    drawText("Nº DO CONTRATO", { x: 35, yTop: 127, size: 6.5, font: fontBold });
    drawText(lista.contrato || "9912293215", { x: 35, yTop: 140, size: 9, font: fontBold });
    await drawBarcode({
      bcid: 'code128',
      text: lista.contrato || "9912293215",
      scale: 2,
      height: 12,
      includetext: false
    }, 95, 126, 85, 28);

    drawText("Nº CARTÃO DE POSTAGEM", { x: 195, yTop: 127, size: 6.5, font: fontBold });
    drawText(lista.cartao_postagem || "66578957", { x: 195, yTop: 140, size: 9, font: fontBold });
    await drawBarcode({
      bcid: 'code128',
      text: lista.cartao_postagem || "66578957",
      scale: 2,
      height: 12,
      includetext: false
    }, 285, 126, 95, 28);

    // 4. CABEÇALHO DA TABELA DE OBJETOS
    let yTabela = 168;
    drawRect({ x: 30, yTop: yTabela, w: W - 60, h: 16, color: rgb(0.96, 0.96, 0.96), borderColor: rgb(0,0,0), borderWidth: 1 });
    
    drawText("N.", { x: 33, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Serviço", { x: 50, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Nº do Objeto", { x: 130, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("CEP", { x: 215, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("VD (R$)", { x: 265, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("ADIC.", { x: 310, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("VC (R$)", { x: 345, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("N.F.", { x: 382, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Destinatário", { x: 425, yTop: yTabela + 4, size: 7.2, font: fontBold });
    drawText("Cartão Post.", { x: 512, yTop: yTabela + 4, size: 7.2, font: fontBold });

    // Linhas de itens
    yTabela += 16;
    const inicioIdx = pag * ITENS_POR_PAGINA;
    const fimIdx = Math.min(itens.length, inicioIdx + ITENS_POR_PAGINA);

    for (let i = inicioIdx; i < fimIdx; i++) {
      const it = itens[i];
      const srvRaw = (it.servico || "PAC").toUpperCase();
      let srvDesc = srvRaw;
      if (srvRaw.includes("MODICO") || srvRaw.includes("MÓDICO") || srvRaw === "20133" || srvRaw === "20192") srvDesc = "20192 IMPRESSO MODICO";
      else if (srvRaw.includes("SEDEX")) srvDesc = "3220 SEDEX";
      else if (srvRaw.includes("PAC")) srvDesc = "3298 PAC";
      else if (srvRaw.includes("MINI")) srvDesc = "4227 MINI ENVIOS";

      const cepRaw = String(it.cep || "").replace(/\D/g, "");
      const cepFmt = cepRaw.length === 8 ? `${cepRaw.substring(0,5)}-${cepRaw.substring(5)}` : (it.cep || "");
      const nfStr = it.numero_nf ? String(it.numero_nf) : "-";
      const destStr = String(it.destinatario || "").substring(0, 18);
      const cartaoStr = `${lista.cartao_postagem || "66578957"}/`;

      drawText(String(i + 1), { x: 33, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(srvDesc.substring(0, 15), { x: 50, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(it.codigo_objeto || "-", { x: 130, yTop: yTabela + 3, size: 7.2, font: fontBold });
      drawText(cepFmt, { x: 215, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText("-", { x: 275, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText("RM", { x: 315, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText("0.0", { x: 350, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(nfStr, { x: 382, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(destStr, { x: 425, yTop: yTabela + 3, size: 6.8, font: fontReg });
      drawText(cartaoStr, { x: 512, yTop: yTabela + 3, size: 6.8, font: fontReg });

      drawLine(30, yTabela + 14, W - 30, yTabela + 14, 0.3, rgb(0.8, 0.8, 0.8));
      yTabela += 14;
    }

    // 5. RODAPÉ DE TERMO E ASSINATURAS DOS CORREIOS (EM TODAS AS FOLHAS OU NA ÚLTIMA)
    const yRodape = H - 145;
    drawRect({ x: 30, yTop: yRodape, w: W - 60, h: 22, color: rgb(0.96, 0.96, 0.96), borderColor: rgb(0,0,0), borderWidth: 1 });
    drawText("TOTAL", { x: 35, yTop: yRodape + 4, size: 8, font: fontBold });
    drawText(String(itens.length), { x: 260, yTop: yRodape + 4, size: 9, font: fontBold });
    drawText("ASSOCIACAO SHALOM", { x: 35, yTop: yRodape + 13, size: 7.5, font: fontBold });

    // Quadro de assinaturas com 3 colunas
    const yAssin = yRodape + 22;
    drawRect({ x: 30, yTop: yAssin, w: W - 60, h: 90, borderColor: rgb(0,0,0), borderWidth: 1 });
    drawLine(125, yAssin, 125, yAssin + 90, 1);
    drawLine(360, yAssin, 360, yAssin + 90, 1);
    drawLine(125, yAssin + 45, 360, yAssin + 45, 1);

    // Box 1: Carimbo
    drawText("CORREIOS - CARIMBO", { x: 35, yTop: yAssin + 6, size: 6.5, font: fontBold });

    // Box 2: Contratante
    drawText("CONTRATANTE - ASSINATURA/NOME LEGÍVEL", { x: 130, yTop: yAssin + 6, size: 6.5, font: fontBold });
    drawText(`Declaro que recebi ${itens.length} objetos.`, { x: 130, yTop: yAssin + 22, size: 8, font: fontBold });

    // Box 3: Coletor
    drawText("CORREIOS - ASSINATURA E MATRÍCULA COLETOR", { x: 130, yTop: yAssin + 52, size: 6.5, font: fontBold });

    // Box 4: Conferente / Documento
    drawText("NÚMERO DO DOCUMENTO", { x: 365, yTop: yAssin + 6, size: 6.5, font: fontBold });
    drawText("CORREIOS - ASSINATURA E MATRÍCULA CONFERENTE", { x: 365, yTop: yAssin + 52, size: 6.5, font: fontBold });
  }

  const bytes = await pdfDoc.save();
  imprimirPdfBase64(base64ArrayBuffer(bytes));
}

// ==========================================================================
// APP MOBILE / MODO ENTREGADOR (ROBERTO SOUZA)
// ==========================================================================
let mobileItensAtuais = [];
let mobileListaIdAtual = null;

async function abrirModalMobileMotorista(listaId) {
  mobileListaIdAtual = listaId;
  const modal = document.getElementById("modalMobileMotorista");
  if (!modal) return;
  modal.style.display = "flex";

  const container = document.getElementById("mobileListaEntregas");
  if (container) container.innerHTML = `<div style="text-align: center; color: #94a3b8; padding: 20px;">Carregando entregas do romaneio #${listaId}...</div>`;

  try {
    const res = await fetch(`/.netlify/functions/lista-postagem?action=get_lista&lista_id=${listaId}`);
    const data = await safeFetchJson(res);
    const l = data.lista || {};
    mobileItensAtuais = data.itens || [];

    if (l.status === 'CANCELADA') {
      if (container) container.innerHTML = `<div style="text-align: center; color: #ef4444; padding: 30px; font-weight: 600;">⚠️ Este romaneio (#${l.numero_lista}) foi CANCELADO e suas entregas foram liberadas de volta para a expedição.</div>`;
      document.getElementById("mobileRomaneioSub").textContent = `Romaneio #${l.numero_lista} • STATUS: CANCELADA`;
      if (document.getElementById("mobileTotalizadorResumo")) {
        document.getElementById("mobileTotalizadorResumo").textContent = `Romaneio Cancelado (0 entregas ativas)`;
      }
      return;
    }

    document.getElementById("mobileRomaneioSub").textContent = `Romaneio #${l.numero_lista} • Criado em ${l.data_geracao || '-'} • Roberto Souza`;
    renderEntregasMobile();
  } catch (err) {
    if (container) container.innerHTML = `<div style="color: #f87171; text-align: center;">Erro: ${err.message}</div>`;
  }
}

function fecharModalMobileMotorista() {
  const modal = document.getElementById("modalMobileMotorista");
  if (modal) modal.style.display = "none";
}

function renderEntregasMobile() {
  const container = document.getElementById("mobileListaEntregas");
  const resumo = document.getElementById("mobileTotalizadorResumo");
  if (!container) return;

  if (mobileItensAtuais.length === 0) {
    container.innerHTML = `<div style="text-align: center; color: #94a3b8; padding: 30px;">Nenhuma entrega encontrada neste romaneio.</div>`;
    if (resumo) resumo.textContent = "0 Entregas";
    return;
  }

  let totalFrete = 0;
  let finalizadas = 0;

  const html = mobileItensAtuais.map((it, idx) => {
    const st = (it.status_entrega || "EM_COLETA").toUpperCase();
    if (st === "FINALIZADO") finalizadas++;
    totalFrete += Number(it.valor_frete || 11.50);

    const stBadge = st === "FINALIZADO" 
      ? `<span class="badge badge-success">✅ ENTREGUE</span>` 
      : (st === "EM_TRANSPORTE" 
        ? `<span class="badge" style="background: rgba(245,158,11,0.2); color: #fbbf24; border: 1px solid #f59e0b;">🚚 EM TRANSPORTE</span>`
        : `<span class="badge badge-secondary">📦 EM COLETA</span>`);

    const endFormatado = `${it.logradouro || ''}, ${it.numero || ''} ${it.bairro ? '- ' + it.bairro : ''} - ${it.cidade || 'Fortaleza'}`;
    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(endFormatado + ' ' + (it.cep || ''))}`;
    const wppUrl = it.telefone_contato ? `https://wa.me/55${it.telefone_contato.replace(/\D/g, '')}` : null;

    return `
      <div style="background: #1e293b; border: 1px solid ${st === 'FINALIZADO' ? '#10b981' : '#334155'}; border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 8px;">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div>
            <strong style="color: #f8fafc; font-size: 0.95rem;">${it.codigo_objeto || '-'}</strong>
            <span style="font-size: 0.75rem; color: #94a3b8; margin-left: 6px;">(${it.numero_nf ? 'NF ' + it.numero_nf : 'Ped #' + (it.pedido || '')})</span>
          </div>
          <div>${stBadge}</div>
        </div>
        
        <div>
          <div style="font-weight: 700; color: #38bdf8; font-size: 0.9rem;">${it.destinatario || '-'}</div>
          <div style="font-size: 0.82rem; color: #cbd5e1; margin-top: 2px;">📍 ${endFormatado}</div>
          ${it.observacoes_entrega ? `<div style="font-size: 0.78rem; background: rgba(245,158,11,0.15); border-left: 3px solid #f59e0b; padding: 4px 8px; margin-top: 4px; color: #fde68a;">⚠️ Obs: ${it.observacoes_entrega}</div>` : ''}
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #334155; padding-top: 8px; flex-wrap: wrap; gap: 6px;">
          <div style="font-size: 0.82rem; color: #10b981; font-weight: 700;">Frete: R$ ${Number(it.valor_frete || 11.50).toFixed(2)}</div>
          <div style="display: flex; gap: 6px;">
            <a href="${mapsUrl}" target="_blank" class="btn btn-sm btn-primary" style="padding: 4px 8px; font-size: 0.75rem; text-decoration: none;">🗺️ Rotas Maps</a>
            ${wppUrl ? `<a href="${wppUrl}" target="_blank" class="btn btn-sm" style="background: #16a34a; color: #fff; padding: 4px 8px; font-size: 0.75rem; text-decoration: none;">💬 WhatsApp</a>` : ''}
            ${st !== 'FINALIZADO' ? `<button type="button" class="btn btn-sm btn-success" onclick="abrirModalBaixaEntregaMobile(${idx})" style="padding: 4px 8px; font-size: 0.75rem;">✍️ Entregar</button>` : ''}
          </div>
        </div>
      </div>
    `;
  }).join("");

  container.innerHTML = html;
  if (resumo) {
    resumo.textContent = `${mobileItensAtuais.length} Entregas (${finalizadas} Finalizadas) | Total: R$ ${totalFrete.toFixed(2)}`;
  }
}

async function marcarTodosEmTransporteMobile() {
  if (!mobileItensAtuais.length) return;
  if (!confirm(`Deseja alterar o status de todas as entregas pendentes para "EM TRANSPORTE"?`)) return;

  let count = 0;
  for (const it of mobileItensAtuais) {
    if (it.status_entrega !== "FINALIZADO") {
      try {
        await fetch("/.netlify/functions/turso-db?action=update_status_entrega", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prepostagem_id: it.prepostagem_id,
            codigo_objeto: it.codigo_objeto,
            status_entrega: "EM_TRANSPORTE"
          })
        });
        it.status_entrega = "EM_TRANSPORTE";
        count++;
      } catch (e) {}
    }
  }
  alert(`🚚 ${count} entregas marcadas como EM TRANSPORTE!`);
  renderEntregasMobile();
}

function biparEntregaMobile() {
  const inp = document.getElementById("mobileInputBipagem");
  if (!inp || !inp.value.trim()) return;
  const termo = inp.value.trim().toUpperCase();

  const idx = mobileItensAtuais.findIndex(it => 
    (it.codigo_objeto && it.codigo_objeto.toUpperCase() === termo) ||
    (it.pedido && String(it.pedido).toUpperCase() === termo) ||
    (it.numero_nf && String(it.numero_nf).toUpperCase() === termo)
  );

  if (idx !== -1) {
    abrirModalBaixaEntregaMobile(idx);
    inp.value = "";
  } else {
    alert(`Objeto ou pedido "${termo}" não encontrado neste romaneio.`);
  }
}

let canvasAssinaturaCtx = null;
let desenhandoAssinatura = false;

function initCanvasAssinatura() {
  const canvas = document.getElementById("canvasAssinatura");
  if (!canvas) return;
  canvasAssinaturaCtx = canvas.getContext("2d");
  canvasAssinaturaCtx.lineWidth = 2.5;
  canvasAssinaturaCtx.lineCap = "round";
  canvasAssinaturaCtx.strokeStyle = "#000";

  const getPos = (e) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height)
    };
  };

  const startDraw = (e) => {
    e.preventDefault();
    desenhandoAssinatura = true;
    const pos = getPos(e);
    canvasAssinaturaCtx.beginPath();
    canvasAssinaturaCtx.moveTo(pos.x, pos.y);
  };

  const draw = (e) => {
    if (!desenhandoAssinatura) return;
    e.preventDefault();
    const pos = getPos(e);
    canvasAssinaturaCtx.lineTo(pos.x, pos.y);
    canvasAssinaturaCtx.stroke();
  };

  const stopDraw = () => {
    desenhandoAssinatura = false;
  };

  canvas.onmousedown = startDraw;
  canvas.onmousemove = draw;
  canvas.onmouseup = stopDraw;
  canvas.ontouchstart = startDraw;
  canvas.ontouchmove = draw;
  canvas.ontouchend = stopDraw;
}

function limparCanvasAssinatura() {
  const canvas = document.getElementById("canvasAssinatura");
  if (canvas && canvasAssinaturaCtx) {
    canvasAssinaturaCtx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

function abrirModalBaixaEntregaMobile(idx) {
  const item = mobileItensAtuais[idx];
  if (!item) return;

  const modal = document.getElementById("modalBaixaEntregaMobile");
  if (!modal) return;

  document.getElementById("baixaItemId").value = idx;
  document.getElementById("baixaListaId").value = mobileListaIdAtual;
  document.getElementById("modalBaixaTitulo").textContent = `✍️ Baixa: ${item.codigo_objeto || item.destinatario}`;
  document.getElementById("baixaRecebedorNome").value = item.destinatario || "";
  document.getElementById("baixaRecebedorDoc").value = "";

  limparCanvasAssinatura();
  initCanvasAssinatura();
  modal.style.display = "flex";
}

function fecharModalBaixaEntregaMobile() {
  const modal = document.getElementById("modalBaixaEntregaMobile");
  if (modal) modal.style.display = "none";
}

async function salvarFinalizacaoEntregaMobile() {
  const idx = parseInt(document.getElementById("baixaItemId")?.value, 10);
  const item = mobileItensAtuais[idx];
  if (!item) return;

  const nome = document.getElementById("baixaRecebedorNome")?.value.trim();
  const doc = document.getElementById("baixaRecebedorDoc")?.value.trim();
  const canvas = document.getElementById("canvasAssinatura");
  const assinaturaB64 = canvas ? canvas.toDataURL("image/png") : "";

  if (!nome) {
    alert("Informe o nome de quem recebeu a entrega.");
    return;
  }

  try {
    const res = await fetch("/.netlify/functions/turso-db?action=update_status_entrega", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prepostagem_id: item.prepostagem_id,
        codigo_objeto: item.codigo_objeto,
        status_entrega: "FINALIZADO",
        recebedor_nome: nome,
        recebedor_doc: doc,
        assinatura_base64: assinaturaB64
      })
    });
    const data = await safeFetchJson(res);
    if (!res.ok || data.error) throw new Error(data.error || "Erro ao salvar baixa.");

    item.status_entrega = "FINALIZADO";
    item.recebedor_nome = nome;

    // Sincronizar com o Painel de Liturgias / Pão da Vida se for objeto de assinaturas
    try {
      const codObj = item.codigo_objeto || "";
      const numPed = item.pedido || "";
      const destNome = item.destinatario || "";
      await fetch("/api/assinaturas/atualizar_status_rastreio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codigo_objeto: codObj,
          numero_pedido: numPed,
          destinatario: destNome,
          status: "Entregue",
          recebedor_nome: nome
        })
      });
    } catch (eAssin) {
      console.warn("Aviso ao sincronizar status de entregador com liturgias:", eAssin);
    }

    fecharModalBaixaEntregaMobile();
    renderEntregasMobile();
    renderEntregasAba10Cards();
    alert(`✅ Entrega de ${item.destinatario} finalizada com sucesso!`);
  } catch (err) {
    alert(`Falha ao finalizar entrega: ${err.message}`);
  }
}


// ==========================================================================
// ABA 6: GERAR ETIQUETA MANUAL
// ==========================================================================

function toggleDocFields() {
  const tipo = document.getElementById("manTipoDoc")?.value || "NF";
  const grpChave = document.getElementById("groupChaveNF");
  const grpNum = document.getElementById("groupNumNF");
  if (grpChave) grpChave.style.display = tipo === "NF" ? "flex" : "none";
  if (grpNum) grpNum.style.display = tipo === "NF" ? "flex" : "none";
}


// CONTROLE DE SUB-ABAS DA ABA 6 (GERAÇÃO MANUAL & ENTRADAS AVULSAS)
function alternarSubabaManual(modo) {
  const btnGeral = document.getElementById("subtabBtnManualGeral");
  const btnAvulsa = document.getElementById("subtabBtnManualAvulsa");
  const btnReversa = document.getElementById("subtabBtnManualReversa");
  const contGeral = document.getElementById("subabaContainerManualGeral");
  const contAvulsa = document.getElementById("subabaContainerManualAvulsa");
  const contReversa = document.getElementById("subabaContainerManualReversa");

  const resetBtn = (b, cor) => {
    if (!b) return;
    b.style.background = cor === "green" ? "rgba(16, 185, 129, 0.15)" : "rgba(14, 165, 233, 0.15)";
    b.style.color = cor === "green" ? "#34d399" : "#38bdf8";
    b.style.border = cor === "green" ? "1px solid #10b981" : "1px solid #0ea5e9";
  };
  resetBtn(btnGeral, "blue");
  resetBtn(btnAvulsa, "blue");
  resetBtn(btnReversa, "green");
  if (contGeral) contGeral.style.display = "none";
  if (contAvulsa) contAvulsa.style.display = "none";
  if (contReversa) contReversa.style.display = "none";

  if (modo === "AVULSA") {
    if (btnAvulsa) { btnAvulsa.style.background = "#0ea5e9"; btnAvulsa.style.color = "#fff"; btnAvulsa.style.border = "none"; }
    if (contAvulsa) contAvulsa.style.display = "block";
    if (typeof carregarLocaisAvulsosSalvos === "function") carregarLocaisAvulsosSalvos();
  } else if (modo === "REVERSA") {
    if (btnReversa) { btnReversa.style.background = "#10b981"; btnReversa.style.color = "#fff"; btnReversa.style.border = "none"; }
    if (contReversa) contReversa.style.display = "block";
    const elVal = document.getElementById("revValidade");
    if (elVal && !elVal.value) {
      const dt = new Date();
      dt.setDate(dt.getDate() + 30);
      elVal.value = dt.toISOString().split("T")[0];
    }
  } else {
    if (btnGeral) { btnGeral.style.background = "#0284c7"; btnGeral.style.color = "#fff"; btnGeral.style.border = "none"; }
    if (contGeral) contGeral.style.display = "block";
  }
}

function preencherEmpresaReversa(alvo) {
  const p = alvo === "REM" ? "revRem" : "revDest";
  const set = (suf, val) => { const el = document.getElementById(p + suf); if (el) el.value = val; };
  set("Nome", "COMUNIDADE CATOLICA SHALOM");
  set("Cpf", "07044456000364");
  set("Cel", "85982168918");
  set("Cep", "61700000");
  set("Log", "RUA BERRA BODE - JAMBREIRO");
  set("Num", "S/N");
  set("Comp", "DIACONIA SHALOM");
  set("Bairro", "BERRA BODE");
  set("Cid", "Aquiraz");
  set("Uf", "CE");
}
window.preencherEmpresaReversa = preencherEmpresaReversa;

async function emitirLogisticaReversaManual() {
  const get = (id) => (document.getElementById(id)?.value || "").trim();
  const servico = get("revServico") || "03301";
  const valIso = get("revValidade");
  const validadeBr = valIso ? valIso.split("-").reverse().join("/") : "";
  const peso = parseFloat(get("revPeso")) || 1.0;

  const remNome = get("revRemNome"), remCep = get("revRemCep").replace(/\D/g, "");
  const destNome = get("revDestNome"), destCep = get("revDestCep").replace(/\D/g, "");
  if (!remNome || remCep.length !== 8 || !destNome || destCep.length !== 8) {
    alert("Preencha Nome e CEP (8 dígitos) de Remetente e Destinatário.");
    return;
  }

  const btn = document.getElementById("btnEmitirReversa");
  const msg = document.getElementById("revStatusMsg");
  if (btn) { btn.disabled = true; btn.textContent = "⏳ Gerando..."; }
  if (msg) msg.textContent = "Enviando pré-postagem reversa para os Correios...";

  try {
    const payload = {
      pedido: {
        numero_pedido: "REV-" + Date.now().toString().slice(-6),
        codigoServico: servico,
        servico: servico,
        logistica_reversa: true,
        data_validade_reversa: validadeBr,
        peso_kg: peso,
        altura: get("revAlt") || "15",
        largura: get("revLarg") || "20",
        comprimento: get("revComp") || "25",
        numero_nf: get("revNumNf"),
        chave_nfe: get("revChaveNfe"),
        itens: [{ conteudo: get("revDesc") || "LIVROS / ARTIGOS RELIGIOSOS", quantidade: "1", valor: get("revValor") || "100.00" }],
        remetente: {
          nome: remNome,
          cpfCnpj: get("revRemCpf").replace(/\D/g, ""),
          celular: get("revRemCel").replace(/\D/g, ""),
          endereco: {
            cep: remCep, logradouro: get("revRemLog"), numero: get("revRemNum") || "S/N",
            complemento: get("revRemComp"), bairro: get("revRemBairro"), cidade: get("revRemCid"), uf: get("revRemUf").toUpperCase()
          }
        },
        destinatario: {
          nome: destNome,
          cpfCnpj: get("revDestCpf").replace(/\D/g, ""),
          celular: get("revDestCel").replace(/\D/g, ""),
          endereco: {
            cep: destCep, logradouro: get("revDestLog"), numero: get("revDestNum") || "S/N",
            complemento: get("revDestComp"), bairro: get("revDestBairro"), cidade: get("revDestCid"), uf: get("revDestUf").toUpperCase()
          }
        }
      }
    };
    const res = await fetch("/.netlify/functions/correios-prepostagem", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await safeFetchJson(res);
    if (data && (data.sucesso || data.codigoObjeto || (data.resultados && data.resultados[0]?.codigoObjeto))) {
      const cod = data.codigoObjeto || data.resultados?.[0]?.codigoObjeto || "";
      if (msg) msg.innerHTML = `<span style="color:#34d399;font-weight:700;">✅ Pré-postagem reversa gerada! Objeto: ${cod}</span>`;
      alert(`✅ Logística Reversa gerada com sucesso!\nCódigo do Objeto: ${cod}`);
    } else {
      const errTxt = data?.erro || JSON.stringify(data);
      if (msg) msg.innerHTML = `<span style="color:#f87171;">❌ ${errTxt}</span>`;
      alert(`❌ Erro ao gerar reversa: ${errTxt}`);
    }
  } catch (err) {
    if (msg) msg.innerHTML = `<span style="color:#f87171;">❌ ${err.message}</span>`;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "🔄 Gerar Pré-Postagem Reversa (Correios)"; }
  }
}
window.emitirLogisticaReversaManual = emitirLogisticaReversaManual;
window.alternarSubabaManual = alternarSubabaManual;

async function salvarNovaEntradaAvulsaSubaba() {
  const desc = document.getElementById("abaAvulsaDescricao")?.value.trim();
  const dest = document.getElementById("abaAvulsaDestinatario")?.value.trim();
  const end = document.getElementById("abaAvulsaEndereco")?.value.trim();
  const bairro = document.getElementById("abaAvulsaBairro")?.value.trim();
  const cidade = document.getElementById("abaAvulsaCidade")?.value.trim() || "Fortaleza";
  const cep = document.getElementById("abaAvulsaCep")?.value.trim();
  const frete = parseFloat(document.getElementById("abaAvulsaValorFrete")?.value) || 11.50;
  const peso = parseFloat(document.getElementById("abaAvulsaPeso")?.value) || 1.0;
  const obs = document.getElementById("abaAvulsaObs")?.value.trim();

  if (!desc || !dest) {
    alert("Preencha a descrição do serviço e o destinatário/local.");
    return;
  }

  try {
    const res = await fetch("/.netlify/functions/turso-db?action=save_prepostagem", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pedido: "AVULSO",
        numero_nf: "SEM_NF",
        destinatario: dest,
        logradouro: end || "Coleta / Entrega Externa",
        numero: "S/N",
        bairro: bairro || "Fortaleza",
        cidade: cidade,
        uf: "CE",
        cep: cep || "60000000",
        servico: "ENTREGA_PROPRIA",
        obs_entrega: obs,
        valor_frete: frete,
        tipo_item: "AVULSO",
        descricao_avulsa: desc,
        origem_postagem: "SOUZA_LOCAL",
        status: "PRONTO",
        status_impressao: "PRONTO",
        status_entrega: "EM_COLETA"
      })
    });
    const data = await safeFetchJson(res);
    if (!res.ok || data.error) throw new Error(data.error || "Erro ao salvar entrada avulsa");

    alert(`✅ Entrada Avulsa gerada com sucesso!\nCódigo de Rastreio: ${data.codigo_objeto}\n\nDisponível na Aba 2 (Etiquetas para Impressão) para imprimir o rótulo e na Aba 5 para o fechamento do romaneio.`);
    
    // Limpar campos
    document.getElementById("abaAvulsaDescricao").value = "";
    document.getElementById("abaAvulsaDestinatario").value = "";
    document.getElementById("abaAvulsaEndereco").value = "";
    document.getElementById("abaAvulsaBairro").value = "";
    document.getElementById("abaAvulsaCep").value = "";
    document.getElementById("abaAvulsaObs").value = "";

    await carregarEtiquetasDoTurso();
    await carregarObjetosElegiveisPlp();
  } catch (err) {
    alert(`Erro ao cadastrar entrada avulsa: ${err.message}`);
  }
}
window.salvarNovaEntradaAvulsaSubaba = salvarNovaEntradaAvulsaSubaba;

function initManualTab() {
  vincularAutoBuscaCep("manCep", {
    logradouro: "manLogradouro",
    bairro: "manBairro",
    cidade: "manCidade",
    uf: "manUf",
    complemento: "manComplemento"
  });
  vincularAutoBuscaCep("abaAvulsaCep", {
    logradouro: "abaAvulsaEndereco",
    bairro: "abaAvulsaBairro",
    cidade: "abaAvulsaCidade"
  });

  const btn = document.getElementById("btnGerarManual");
  if (btn) {
    btn.addEventListener("click", async () => {
      const nome = document.getElementById("manNome")?.value.trim() || "";
      const cpf = document.getElementById("manCpfCnpj")?.value.trim() || "";
      const cep = document.getElementById("manCep")?.value.trim() || "";
      const logradouro = document.getElementById("manLogradouro")?.value.trim() || "";
      const numero = document.getElementById("manNumero")?.value.trim() || "S/N";
      const complemento = document.getElementById("manComplemento")?.value.trim() || "";
      const bairro = document.getElementById("manBairro")?.value.trim() || "";
      const cidade = document.getElementById("manCidade")?.value.trim() || "";
      const uf = document.getElementById("manUf")?.value.trim().toUpperCase() || "";
      const servico = document.getElementById("manServico")?.value || "PAC";
      const chaveNfe = document.getElementById("manChaveNFe")?.value.trim() || "";
      const numNf = document.getElementById("manNumNF")?.value.trim() || "";

      if (!nome || !cep || !logradouro || !cidade || !uf) {
        alert("Preencha todos os campos obrigatórios (*) do destinatário.");
        return;
      }

      btn.disabled = true;
      const orig = btn.textContent;
      btn.textContent = "⏳ Gerando Etiqueta Manual...";

      try {
        const valFrete = parseFloat(document.getElementById("manValorFrete")?.value) || 11.50;
        const obsManual = document.getElementById("manObsEntrega")?.value.trim() || "";
        const isSouzaManual = servico === "ENTREGA_PROPRIA" || servico.includes("SOUZA");

        const pedManual = {
          numero_pedido: "MANUAL",
          numero_nf: numNf,
          chave_nfe: chaveNfe,
          forma_envio: servico,
          servico: servico,
          transportadora_normalizada: isSouzaManual ? "SOUZA" : "CORREIOS",
          valor_frete: valFrete,
          obs_entrega: obsManual,
          destinatario: {
            nome,
            cpfCnpj: cpf,
            endereco: { cep, logradouro, numero, complemento, bairro, cidade, uf }
          }
        };
        const res = await emitirPedidoObjeto(pedManual, 1);
        alert(`✅ Etiqueta manual gerada com sucesso!\nObjeto: ${res[0]?.codigoObjeto || ''}\nDisponível na Aba 2 (Etiquetas para Impressão).`);
        await carregarEtiquetasDoTurso();
      } catch (err) {
        alert(`❌ Erro ao gerar etiqueta manual: ${err.message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = orig;
      }
    });
  }
}

// ==========================================================================
// ABA 7: IMPORTAR XML NF-E EM LOTE
// ==========================================================================

let xmlItemsCarregados = [];

function initXmlImport() {
  const input = document.getElementById("inputXmlFile");
  if (!input) return;

  input.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    xmlItemsCarregados = [];
    for (const file of files) {
      try {
        const text = await file.text();
        const parser = new DOMParser();
        const xml = parser.parseFromString(text, "text/xml");

        const chave = xml.querySelector("chNFe")?.textContent || "";
        const nNF = xml.querySelector("ide > nNF")?.textContent || "";
        const vNF = xml.querySelector("ICMSTot > vNF")?.textContent || "0.00";
        const dest = xml.querySelector("dest");
        const ender = dest?.querySelector("enderDest");

        const nome = dest?.querySelector("xNome")?.textContent || "";
        const cpfCnpj = dest?.querySelector("CPF")?.textContent || dest?.querySelector("CNPJ")?.textContent || "";
        const logradouro = ender?.querySelector("xLgr")?.textContent || "";
        const numero = ender?.querySelector("nro")?.textContent || "S/N";
        const complemento = ender?.querySelector("xCpl")?.textContent || "";
        const bairro = ender?.querySelector("xBairro")?.textContent || "";
        const cidade = ender?.querySelector("xMun")?.textContent || "";
        const uf = ender?.querySelector("UF")?.textContent || "";
        const cep = ender?.querySelector("CEP")?.textContent || "";

        xmlItemsCarregados.push({
          arquivo: file.name,
          nNF,
          chave,
          nome,
          cpfCnpj,
          valor: vNF,
          endereco: { logradouro, numero, complemento, bairro, cidade, uf, cep },
          valido: Boolean(chave && nome && cep)
        });
      } catch (err) {
        xmlItemsCarregados.push({
          arquivo: file.name,
          nNF: "-",
          chave: "",
          nome: "Erro ao ler XML",
          valor: "0.00",
          valido: false
        });
      }
    }

    renderXmlPreview();
  });
}

function renderXmlPreview() {
  const area = document.getElementById("xmlPreviewArea");
  const tbody = document.getElementById("tableBodyXmlItems");
  if (!area || !tbody) return;

  area.style.display = xmlItemsCarregados.length > 0 ? "block" : "none";
  document.getElementById("xmlTotalCount").textContent = xmlItemsCarregados.length;
  document.getElementById("xmlValidCount").textContent = xmlItemsCarregados.filter(x => x.valido).length;
  document.getElementById("xmlErrorCount").textContent = xmlItemsCarregados.filter(x => !x.valido).length;

  tbody.innerHTML = xmlItemsCarregados.map((item, idx) => `
    <tr>
      <td style="text-align:center;">
        <input type="checkbox" class="chk-xml-item" data-idx="${idx}" ${item.valido ? "checked" : "disabled"}>
      </td>
      <td><strong>NF ${item.nNF}</strong><br><small>${item.arquivo}</small></td>
      <td><small>${item.chave || '-'}</small></td>
      <td>${item.nome}</td>
      <td>R$ ${Number(item.valor || 0).toFixed(2)}</td>
      <td><span class="badge ${item.valido ? 'badge-success' : 'badge-danger'}">${item.valido ? 'VÁLIDO' : 'INVÁLIDO'}</span></td>
      <td>${item.endereco ? `${item.endereco.cidade}/${item.endereco.uf} - CEP ${item.endereco.cep}` : '-'}</td>
    </tr>
  `).join("");

  const btnEmitir = document.getElementById("btnEmitirXmlLote");
  if (btnEmitir) btnEmitir.disabled = xmlItemsCarregados.filter(x => x.valido).length === 0;
}

function toggleSelectAllXml(chk) {
  document.querySelectorAll(".chk-xml-item:not(:disabled)").forEach(c => {
    c.checked = chk.checked;
  });
}

function limparXmlsCarregados() {
  xmlItemsCarregados = [];
  const input = document.getElementById("inputXmlFile");
  if (input) input.value = "";
  renderXmlPreview();
}

async function gerarPrepostagensXmlLote() {
  const chks = Array.from(document.querySelectorAll(".chk-xml-item:checked"));
  if (chks.length === 0) return;

  const servicoPadrao = document.getElementById("xmlServicoPadrao")?.value || "PAC";
  let sucessos = 0;

  for (const chk of chks) {
    const item = xmlItemsCarregados[parseInt(chk.dataset.idx, 10)];
    if (!item || !item.valido) continue;
    try {
      await emitirPedidoObjeto({
        numero_pedido: `XML_${item.nNF}`,
        numero_nf: item.nNF,
        chave_nfe: item.chave,
        forma_envio: servicoPadrao,
        servico: servicoPadrao,
        destinatario: {
          nome: item.nome,
          cpfCnpj: item.cpfCnpj,
          endereco: item.endereco
        }
      }, 1);
      sucessos++;
    } catch (e) {
      console.error("Erro XML lote:", e);
    }
  }

  alert(`✅ ${sucessos} pré-postagem(ns) gerada(s) a partir dos XMLs!`);
  limparXmlsCarregados();
  await carregarEtiquetasDoTurso();
}

// ==========================================================================
// ABA 8: GERENCIAR RANGES IMPRESSO MÓDICO
// ==========================================================================

function initRangesModico() {
  carregarRangesModico();
}

async function carregarRangesModico() {
  const tbody = document.getElementById("tableBodyRangesModico");
  if (!tbody) return;

  try {
    const res = await fetch("/.netlify/functions/turso-db?action=list_ranges");
    const data = await safeFetchJson(res);
    const ranges = data.ranges || [];

    if (ranges.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="empty-state">Nenhum range cadastrado.</td></tr>`;
      return;
    }

    tbody.innerHTML = ranges.map(r => `
      <tr>
        <td>#${r.id}</td>
        <td><strong>${r.prefixo || 'YD'}</strong></td>
        <td>${r.numero_inicial} até ${r.numero_final}</td>
        <td><strong style="color:#38bdf8;">${r.numero_atual}</strong></td>
        <td><span class="badge ${r.ativo ? 'badge-success' : 'badge-secondary'}">${r.ativo ? 'ATIVO' : 'ESGOTADO'}</span></td>
      </tr>
    `).join("");
  } catch (err) {
    console.error("Erro ao carregar ranges módico:", err);
  }
}

async function salvarNovoRangeModico(event) {
  if (event) event.preventDefault();
  const sigla = document.getElementById("rangeSigla")?.value.trim().toUpperCase() || "YD";
  const inicio = document.getElementById("rangeInicio")?.value.trim() || "";
  const fim = document.getElementById("rangeFim")?.value.trim() || "";

  if (!sigla || !inicio || !fim) return;

  try {
    const res = await fetch("/.netlify/functions/turso-db?action=save_range_modico", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sigla, inicio, fim })
    });
    const data = await safeFetchJson(res);
    if (res.ok && data.success) {
      alert("✅ Novo Range Impresso Módico salvo com sucesso!");
      document.getElementById("formNovoRangeModico")?.reset();
      await carregarRangesModico();
    } else {
      alert("❌ Erro ao salvar range: " + (data.error || "Falha desconhecida"));
    }
  } catch (err) {
    alert("❌ Erro: " + err.message);
  }
}


// =======================================================================
// ABA 10: APP MOTORISTA DEDICADO — ROBERTO SOUZA
// =======================================================================
let aba10RomaneiosSouza = [];
let aba10ItensAtuais = [];
let aba10ListaIdAtual = null;

async function carregarEntregasAba10Motorista() {
  const sel = document.getElementById("aba10SelectRomaneio");
  const container = document.getElementById("aba10CardsContainer");
  if (container) {
    container.innerHTML = `<div style="text-align: center; color: #94a3b8; padding: 30px;">⏳ Buscando romaneios do Souza...</div>`;
  }

  try {
    const res = await fetch("/.netlify/functions/lista-postagem?action=list_listas&transportadora=SOUZA&status=GERADA");
    const data = await safeFetchJson(res);
    aba10RomaneiosSouza = data.listas || [];

    if (sel) {
      if (aba10RomaneiosSouza.length === 0) {
        sel.innerHTML = `<option value="">Nenhum romaneio Souza gerado</option>`;
        if (container) container.innerHTML = `<div style="text-align: center; color: #94a3b8; padding: 40px; background: #0f172a; border-radius: 10px;">Nenhum romaneio do Roberto Souza gerado até o momento.</div>`;
        atualizarKpisAba10([]);
        return;
      }

      sel.innerHTML = aba10RomaneiosSouza.map((l, i) => `
        <option value="${l.id}" ${i === 0 ? 'selected' : ''}>
          Romaneio #${l.numero_lista} - ${l.data_geracao ? l.data_geracao.substring(0,10) : ''} (${l.quantidade_objetos} entregas - ${l.status})
        </option>
      `).join("");
      
      aba10ListaIdAtual = aba10RomaneiosSouza[0].id;
      await carregarItensRomaneioAba10(aba10ListaIdAtual);
    }
  } catch (err) {
    console.error("Erro ao carregar Aba 10:", err);
    if (container) container.innerHTML = `<div style="color: #ef4444; text-align: center; padding: 20px;">Erro: ${err.message}</div>`;
  }
}
window.carregarEntregasAba10Motorista = carregarEntregasAba10Motorista;

async function selecionarRomaneioAba10() {
  const sel = document.getElementById("aba10SelectRomaneio");
  if (!sel || !sel.value) return;
  aba10ListaIdAtual = parseInt(sel.value, 10);
  await carregarItensRomaneioAba10(aba10ListaIdAtual);
}
window.selecionarRomaneioAba10 = selecionarRomaneioAba10;

async function carregarItensRomaneioAba10(listaId) {
  const container = document.getElementById("aba10CardsContainer");
  if (container) {
    container.innerHTML = `<div style="text-align: center; color: #94a3b8; padding: 30px;">⏳ Carregando entregas do romaneio #${listaId}...</div>`;
  }

  try {
    const res = await fetch(`/.netlify/functions/lista-postagem?action=get_lista&lista_id=${listaId}`);
    const data = await safeFetchJson(res);
    aba10ItensAtuais = data.itens || [];
    mobileItensAtuais = aba10ItensAtuais;
    mobileListaIdAtual = listaId;

    atualizarKpisAba10(aba10ItensAtuais);
    renderEntregasAba10Cards();
  } catch (err) {
    if (container) container.innerHTML = `<div style="color: #ef4444; text-align: center; padding: 20px;">Erro ao carregar itens: ${err.message}</div>`;
  }
}

function atualizarKpisAba10(itens) {
  let total = itens.length;
  let emTransp = 0;
  let fin = 0;
  let totalFrete = 0.0;

  itens.forEach(it => {
    const st = (it.status_entrega || "EM_COLETA").toUpperCase();
    if (st === "FINALIZADO") fin++;
    else if (st === "EM_TRANSPORTE") emTransp++;
    totalFrete += Number(it.valor_frete || 11.50);
  });

  const elTot = document.getElementById("aba10KpiTotal");
  const elTr = document.getElementById("aba10KpiTransporte");
  const elFin = document.getElementById("aba10KpiFinalizadas");
  const elFr = document.getElementById("aba10KpiFrete");

  if (elTot) elTot.textContent = total;
  if (elTr) elTr.textContent = emTransp;
  if (elFin) elFin.textContent = fin;
  if (elFr) elFr.textContent = `R$ ${totalFrete.toFixed(2)}`;
}

function renderEntregasAba10Cards(filtrados = null) {
  const container = document.getElementById("aba10CardsContainer");
  if (!container) return;

  const itens = filtrados || aba10ItensAtuais;
  if (itens.length === 0) {
    container.innerHTML = `<div style="text-align: center; color: #94a3b8; padding: 40px; background: #0f172a; border-radius: 10px;">Nenhuma entrega encontrada para este romaneio ou filtro.</div>`;
    return;
  }

  container.innerHTML = itens.map((it, idx) => {
    const st = (it.status_entrega || "EM_COLETA").toUpperCase();
    const isFin = st === "FINALIZADO";
    const isTransp = st === "EM_TRANSPORTE";

    const badgeStatus = isFin
      ? `<span class="badge badge-success" style="font-size: 0.8rem; padding: 4px 10px;">✅ ENTREGUE</span>`
      : (isTransp 
          ? `<span class="badge" style="background: rgba(245,158,11,0.25); color: #fbbf24; border: 1px solid #f59e0b; font-size: 0.8rem; padding: 4px 10px;">🚚 EM TRANSPORTE</span>`
          : `<span class="badge badge-secondary" style="font-size: 0.8rem; padding: 4px 10px;">📦 EM COLETA</span>`);

    const endFormatado = `${it.logradouro || ''}, ${it.numero || 'S/N'}${it.complemento ? ' ' + it.complemento : ''} ${it.bairro ? '- ' + it.bairro : ''} - ${it.cidade || 'Fortaleza'}/${it.uf || 'CE'}`;
    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(endFormatado + ' ' + (it.cep || ''))}`;
    const fone = it.telefone_contato || it.telefone || "";
    const wppUrl = fone ? `https://wa.me/55${fone.replace(/\D/g, '')}` : null;

    return `
      <div style="background: #1e293b; border: 1.5px solid ${isFin ? '#10b981' : (isTransp ? '#f59e0b' : '#334155')}; border-radius: 12px; padding: 16px; box-shadow: 0 4px 12px rgba(0,0,0,0.3); display: flex; flex-direction: column; gap: 10px;">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
          <div>
            <span style="font-size: 1.05rem; font-weight: 800; color: #38bdf8;">${it.codigo_objeto || '-'}</span>
            <span style="font-size: 0.82rem; color: #94a3b8; margin-left: 8px; font-weight: 600;">(Pedido #${it.pedido || '-'}${it.numero_nf ? ' / NF ' + it.numero_nf : ''})</span>
          </div>
          <div>${badgeStatus}</div>
        </div>

        <div>
          <div style="font-size: 1rem; font-weight: 800; color: #f8fafc;">${it.destinatario || '-'}</div>
          <div style="font-size: 0.86rem; color: #cbd5e1; margin-top: 3px; display: flex; align-items: center; gap: 6px;">
            <span>📍</span> <span>${endFormatado} (CEP: ${it.cep || '-'})</span>
          </div>
          ${it.observacoes_entrega ? `
            <div style="background: rgba(245,158,11,0.15); border-left: 4px solid #f59e0b; padding: 6px 10px; border-radius: 4px; margin-top: 6px; font-size: 0.82rem; color: #fde68a;">
              <strong>⚠️ Instrução / Observação:</strong> ${it.observacoes_entrega}
            </div>
          ` : ''}
          ${it.recebedor_nome ? `
            <div style="background: rgba(16,185,129,0.15); border-left: 4px solid #10b981; padding: 6px 10px; border-radius: 4px; margin-top: 6px; font-size: 0.82rem; color: #6ee7b7;">
              <strong>Assinado por:</strong> ${it.recebedor_nome} ${it.recebedor_doc ? '(' + it.recebedor_doc + ')' : ''} em ${it.data_entrega || 'Hoje'}
            </div>
          ` : ''}
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #334155; padding-top: 10px; flex-wrap: wrap; gap: 8px;">
          <div style="font-size: 0.95rem; color: #10b981; font-weight: 800;">
            Frete a Receber: R$ ${Number(it.valor_frete || 11.50).toFixed(2)}
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <a href="${mapsUrl}" target="_blank" class="btn btn-sm" style="background: #0284c7; color: #fff; text-decoration: none; font-weight: 700; padding: 6px 12px; border-radius: 6px;">
              🗺️ Rotas Maps
            </a>
            ${wppUrl ? `
              <a href="${wppUrl}" target="_blank" class="btn btn-sm" style="background: #16a34a; color: #fff; text-decoration: none; font-weight: 700; padding: 6px 12px; border-radius: 6px;">
                💬 WhatsApp
              </a>
            ` : ''}
            ${!isFin ? `
              <button type="button" class="btn btn-sm btn-success" onclick="abrirModalBaixaEntregaAba10(${idx})" style="background: #10b981; font-weight: 800; padding: 6px 14px; border-radius: 6px;">
                ✍️ Entregar & Baixa
              </button>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }).join("");
}

function abrirModalBaixaEntregaAba10(idx) {
  mobileItensAtuais = aba10ItensAtuais;
  mobileListaIdAtual = aba10ListaIdAtual;
  abrirModalBaixaEntregaMobile(idx);
}
window.abrirModalBaixaEntregaAba10 = abrirModalBaixaEntregaAba10;

function biparEntregaAba10() {
  const inp = document.getElementById("aba10InputBipagem");
  if (!inp || !inp.value.trim()) {
    renderEntregasAba10Cards();
    return;
  }
  const termo = inp.value.trim().toUpperCase();

  // Se achar exato, abre modal de entrega
  const idx = aba10ItensAtuais.findIndex(it => 
    (it.codigo_objeto && it.codigo_objeto.toUpperCase() === termo) ||
    (it.pedido && String(it.pedido).toUpperCase() === termo) ||
    (it.numero_nf && String(it.numero_nf).toUpperCase() === termo)
  );

  if (idx !== -1) {
    abrirModalBaixaEntregaAba10(idx);
    inp.value = "";
  } else {
    // Filtra lista de cards por substring
    const filtrados = aba10ItensAtuais.filter(it => 
      (it.codigo_objeto && it.codigo_objeto.toUpperCase().includes(termo)) ||
      (it.destinatario && it.destinatario.toUpperCase().includes(termo)) ||
      (it.pedido && String(it.pedido).toUpperCase().includes(termo)) ||
      (it.logradouro && it.logradouro.toUpperCase().includes(termo)) ||
      (it.bairro && it.bairro.toUpperCase().includes(termo))
    );
    renderEntregasAba10Cards(filtrados);
  }
}
window.biparEntregaAba10 = biparEntregaAba10;

async function marcarTodosEmTransporteAba10() {
  if (!aba10ItensAtuais.length) return;
  if (!confirm(`Deseja marcar todas as entregas pendentes deste romaneio como "EM TRANSPORTE"?`)) return;

  let count = 0;
  for (const it of aba10ItensAtuais) {
    if (it.status_entrega !== "FINALIZADO") {
      try {
        await fetch("/.netlify/functions/turso-db?action=update_status_entrega", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prepostagem_id: it.prepostagem_id,
            codigo_objeto: it.codigo_objeto,
            status_entrega: "EM_TRANSPORTE"
          })
        });
        it.status_entrega = "EM_TRANSPORTE";
        count++;
      } catch (e) {}
    }
  }
  alert(`🚚 ${count} entregas atualizadas para EM TRANSPORTE!`);
  atualizarKpisAba10(aba10ItensAtuais);
  renderEntregasAba10Cards();
}
window.marcarTodosEmTransporteAba10 = marcarTodosEmTransporteAba10;

// =======================================================================
// PUXAR PEDIDO ESPECÍFICO DO OMIE & SELEÇÃO PERSISTENTE (ABA 1)
// =======================================================================
const selecionadosFaturadosMap = new Map();
window.selecionadosFaturadosMap = selecionadosFaturadosMap;

function atualizarContadorSelecionadosFaturados() {
  const el = document.getElementById("countFaturadosSelecionados");
  if (el) el.textContent = String(selecionadosFaturadosMap.size);
}

function limparSelecionadosFaturados() {
  selecionadosFaturadosMap.clear();
  document.querySelectorAll('#tab-correios-faturados input[type="checkbox"]').forEach(chk => {
    chk.checked = false;
  });
  atualizarContadorSelecionadosFaturados();
}
window.limparSelecionadosFaturados = limparSelecionadosFaturados;

document.addEventListener("change", (ev) => {
  const chk = ev.target;
  if (!chk || chk.type !== "checkbox") return;
  const tabFat = chk.closest("#tab-correios-faturados");
  if (!tabFat) return;
  const rowId = chk.dataset.id || chk.value;
  if (!rowId || rowId === "on") return;
  if (chk.checked) {
    selecionadosFaturadosMap.set(String(rowId), true);
  } else {
    selecionadosFaturadosMap.delete(String(rowId));
  }
  atualizarContadorSelecionadosFaturados();
});

async function puxarPedidoEspecificoOmie() {
  const inp = document.getElementById("inputSyncPedidoOmie");
  const btn = document.getElementById("btnPuxarPedidoOmie");
  const termo = (inp ? inp.value : "").trim();
  if (!termo) {
    alert("Digite o número do pedido (ex: 17704) para puxar do Omie.");
    return;
  }
  if (btn) {
    btn.disabled = true;
    btn.textContent = "⏳ Puxando...";
  }
  try {
    const res = await fetch(`/.netlify/functions/turso-db?action=sync_omie_pedido&termo=${encodeURIComponent(termo)}`);
    const data = await safeFetchJson(res);
    if (data && data.sucesso) {
      alert(`✅ ${data.mensagem}\nDestino: ${data.cidade_uf}`);
      const searchInput = document.getElementById("searchFaturadosInput") || document.querySelector('#tab-correios-faturados input[placeholder*="Buscar"]');
      if (searchInput) searchInput.value = termo;
      if (typeof carregarExpedicoesTurso === "function") {
        await carregarExpedicoesTurso();
      }
    } else {
      alert(`❌ ${data?.erro || "Pedido não encontrado no Omie."}`);
    }
  } catch (err) {
    alert(`❌ Erro ao puxar pedido: ${err.message}`);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "📥 Puxar Pedido do Omie";
    }
  }
}
window.puxarPedidoEspecificoOmie = puxarPedidoEspecificoOmie;

async function salvarApenasAlteracaoModal() {
  if (typeof itemModalAtual !== "undefined" && itemModalAtual) {
    const transpSel = document.getElementById("modalDetTransp")?.value;
    if (transpSel) {
      itemModalAtual.transportadora_normalizada = transpSel;
      itemModalAtual.transportadora = transpSel;
      itemModalAtual.servico_correios = transpSel;
    }
    const nome = document.getElementById("modalDetNome")?.value;
    if (nome) itemModalAtual.cliente_nome = nome;
    const cep = document.getElementById("modalDetCep")?.value;
    if (cep) itemModalAtual.cep = cep;
    const log = document.getElementById("modalDetLogradouro")?.value;
    if (log) itemModalAtual.logradouro = log;
    const num = document.getElementById("modalDetNumero")?.value;
    if (num) itemModalAtual.numero = num;
    const cid = document.getElementById("modalDetCidade")?.value;
    if (cid) itemModalAtual.cidade = cid;
    const uf = document.getElementById("modalDetUf")?.value;
    if (uf) itemModalAtual.uf = uf;

    try {
      await fetch("/.netlify/functions/turso-db?action=update_expedicao_prata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          numero_pedido: itemModalAtual.numero_pedido || itemModalAtual.pedido || "",
          numero_nf: itemModalAtual.numero_nf || "",
          chave_nfe: itemModalAtual.chave_nfe || "",
          transportadora: transpSel || "",
          cliente_nome: nome || "",
          cep: cep || "",
          logradouro: log || "",
          numero: num || "",
          cidade: cid || "",
          uf: uf || ""
        })
      });
    } catch (e) {
      console.warn("Aviso ao persistir alteração no Turso:", e);
    }
  }
  const modal = document.getElementById("modalDetalhesPedido");
  if (modal) modal.style.display = "none";
  if (typeof carregarExpedicoesTurso === "function") {
    await carregarExpedicoesTurso();
  } else if (typeof renderTabelaFaturados === "function") {
    renderTabelaFaturados();
  }
  alert("✅ Alterações salvas com sucesso!");
}
window.salvarApenasAlteracaoModal = salvarApenasAlteracaoModal;

function selecionarUnidadeAba10(unidade) {
  const un = unidade === "CD_SP" ? "CD_SP" : "MATRIZ";
  const elUn = document.getElementById("aba10Unidade");
  const elOrig = document.getElementById("aba10CepOrigem");
  const elSub = document.getElementById("aba10SubtituloUnidade");
  const btnM = document.getElementById("btnUnidadeMatriz");
  const btnS = document.getElementById("btnUnidadeCdSp");
  const container = document.getElementById("aba10ResultadoCotacao");
  if (elUn) elUn.value = un;
  if (elOrig) elOrig.value = un === "CD_SP" ? "07181-160" : "61700-000";
  if (elSub) {
    elSub.textContent = un === "CD_SP"
      ? "Origem: CD_SP — São Paulo (07181-160) | Entregador Próprio + SmartEnvios + Impresso Módico + Correios + Total Express"
      : "Origem: MATRIZ — Ceará (61700-000) | Souza + Impresso Módico + J&T + Correios + Total Express";
  }
  if (btnM && btnS) {
    const ativo = "padding: 8px 16px; border-radius: 8px; border: 2px solid #10b981; background: rgba(16,185,129,0.18); color: #f8fafc; font-weight: 700; cursor: pointer;";
    const inativo = "padding: 8px 16px; border-radius: 8px; border: 1px solid #475569; background: #1e293b; color: #cbd5e1; font-weight: 600; cursor: pointer;";
    btnM.style.cssText = un === "MATRIZ" ? ativo : inativo;
    btnS.style.cssText = un === "CD_SP" ? ativo : inativo;
  }
  if (container) {
    container.innerHTML = `<p style="color: #94a3b8; text-align: center; padding: 24px;">Unidade alterada para <strong>${un}</strong>. Clique em <strong>Cotar Todas Transportadoras</strong> para consultar.</p>`;
  }
}
window.selecionarUnidadeAba10 = selecionarUnidadeAba10;

function selecionarFormatoAba10(formato) {
  const fmt = ["ENVELOPE", "CAIXA", "CILINDRO"].includes(formato) ? formato : "CAIXA";
  const elFmt = document.getElementById("aba10Formato");
  if (elFmt) elFmt.value = fmt;
  const ativo = "padding: 6px 14px; border-radius: 6px; border: 2px solid #38bdf8; background: rgba(56,189,248,0.18); color: #f8fafc; font-size: 0.85rem; font-weight: 700; cursor: pointer;";
  const inativo = "padding: 6px 14px; border-radius: 6px; border: 1px solid #475569; background: #1e293b; color: #cbd5e1; font-size: 0.85rem; cursor: pointer;";
  const bEnv = document.getElementById("btnFormatoEnvelope");
  const bCxa = document.getElementById("btnFormatoCaixa");
  const bCil = document.getElementById("btnFormatoCilindro");
  if (bEnv) bEnv.style.cssText = fmt === "ENVELOPE" ? ativo : inativo;
  if (bCxa) bCxa.style.cssText = fmt === "CAIXA" ? ativo : inativo;
  if (bCil) bCil.style.cssText = fmt === "CILINDRO" ? ativo : inativo;
  const wrapAlt = document.getElementById("wrapAba10Alt");
  const lblLarg = document.getElementById("lblAba10Larg");
  if (wrapAlt) wrapAlt.style.display = fmt === "ENVELOPE" ? "none" : "block";
  if (lblLarg) lblLarg.textContent = fmt === "CILINDRO" ? "Diâmetro (cm)" : "Larg. (cm)";
}
window.selecionarFormatoAba10 = selecionarFormatoAba10;

async function cotarFreteProprioAba10() {
  const unidade = document.getElementById("aba10Unidade")?.value || "MATRIZ";
  const formato = document.getElementById("aba10Formato")?.value || "CAIXA";
  const cep = (document.getElementById("aba10Cep")?.value || "").replace(/\D/g, "");
  const peso = parseFloat(document.getElementById("aba10Peso")?.value) || 1.0;
  const valorNf = parseFloat(document.getElementById("aba10ValorNf")?.value) || 100.0;
  const comp = parseFloat(document.getElementById("aba10Comp")?.value) || 25;
  const larg = parseFloat(document.getElementById("aba10Larg")?.value) || 18;
  const alt = parseFloat(document.getElementById("aba10Alt")?.value) || 8;
  const multiVolumes = !!document.getElementById("aba10MultiVolumes")?.checked;
  const btn = document.getElementById("btnCotarProprioAba10");
  const container = document.getElementById("aba10ResultadoCotacao");

  if (!cep || cep.length !== 8) {
    alert("Informe um CEP válido com 8 dígitos.");
    return;
  }
  if (btn) { btn.disabled = true; btn.textContent = "⏳ Cotando..."; }

  try {
    let cotacoes = [];
    let avisoVolumes = "";

    if (multiVolumes && peso > 16) {
      const maxCaixa = 16.0;
      const caixasCheias = Math.floor(peso / maxCaixa);
      const resto = Number((peso - caixasCheias * maxCaixa).toFixed(3));
      const grupos = [];
      if (caixasCheias > 0) grupos.push({ pesoCaixa: maxCaixa, qtd: caixasCheias });
      if (resto > 0.001) grupos.push({ pesoCaixa: resto, qtd: 1 });

      const descVols = grupos.map(g => `${g.qtd}x ${g.pesoCaixa.toFixed(2).replace('.', ',')}kg`).join(" + ");
      const totalCaixas = grupos.reduce((acc, g) => acc + g.qtd, 0);
      avisoVolumes = `<div style="margin-bottom: 10px; padding: 8px 12px; border-radius: 6px; background: rgba(56,189,248,0.12); border: 1px solid rgba(56,189,248,0.35); color: #bae6fd; font-size: 0.85rem;">📦 <strong>Cotação Múltiplos Volumes (${totalCaixas} caixas):</strong> ${descVols} — Total: ${peso.toFixed(2).replace('.', ',')} kg</div>`;
      if (container) container.innerHTML = `<p style="color:#94a3b8;text-align:center;padding:24px;">Consultando ${unidade} (${formato}) em ${totalCaixas} volumes (${descVols})...</p>`;

      const respostas = await Promise.all(grupos.map(async (g) => {
        const nfProp = Number((valorNf * (g.pesoCaixa / peso)).toFixed(2));
        const res = await fetch(`/.netlify/functions/turso-db?action=cotar_frete_proprio&unidade=${unidade}&formato=${formato}&cep=${cep}&peso=${g.pesoCaixa}&valor_nf=${nfProp}&comprimento=${comp}&largura=${larg}&altura=${alt}`);
        const data = await safeFetchJson(res);
        return { qtd: g.qtd, pesoCaixa: g.pesoCaixa, lista: (data && data.cotacoes) || [] };
      }));

      const mapa = new Map();
      respostas.forEach((resp, idx) => {
        resp.lista.forEach((c) => {
          const chave = `${c.transportadora}||${c.servico}`;
          if (!mapa.has(chave)) {
            mapa.set(chave, {
              unidade: c.unidade || unidade,
              transportadora: c.transportadora,
              servico: c.servico,
              origem: c.origem,
              valorTotal: 0,
              prazoMax: c.prazo_dias,
              detalhes: [],
              okCount: 0
            });
          }
          const item = mapa.get(chave);
          if (item.okCount === idx) {
            item.valorTotal += Number(c.valor || 0) * resp.qtd;
            if (c.prazo_dias !== null && c.prazo_dias !== undefined) {
              item.prazoMax = (item.prazoMax === null || item.prazoMax === undefined) ? c.prazo_dias : Math.max(item.prazoMax, c.prazo_dias);
            }
            item.detalhes.push(`${resp.qtd}x R$ ${Number(c.valor).toFixed(2).replace('.', ',')}`);
            item.okCount += 1;
          }
        });
      });

      cotacoes = Array.from(mapa.values())
        .filter(item => item.okCount === respostas.length)
        .map(item => ({
          unidade: item.unidade,
          transportadora: item.transportadora,
          servico: `${item.servico} <span style="color:#94a3b8;font-size:0.78rem;">(${item.detalhes.join(" + ")})</span>`,
          valor: item.valorTotal,
          prazo_dias: item.prazoMax,
          origem: item.origem
        }))
        .sort((a, b) => a.valor - b.valor);
    } else {
      if (container) container.innerHTML = `<p style="color:#94a3b8;text-align:center;padding:24px;">Consultando ${unidade} (${formato})...</p>`;
      const res = await fetch(`/.netlify/functions/turso-db?action=cotar_frete_proprio&unidade=${unidade}&formato=${formato}&cep=${cep}&peso=${peso}&valor_nf=${valorNf}&comprimento=${comp}&largura=${larg}&altura=${alt}`);
      const data = await safeFetchJson(res);
      cotacoes = (data && data.cotacoes) || [];
    }
    if (!cotacoes.length) {
      if (container) container.innerHTML = `<p style="color:#f59e0b;text-align:center;padding:24px;">Nenhuma transportadora retornou cotação para ${unidade}, CEP ${cep} e peso ${peso} kg.</p>`;
      return;
    }
    const rowsHtml = cotacoes.map((c, idx) => {
      const prazoTxt = (c.prazo_dias !== null && c.prazo_dias !== undefined) ? `${c.prazo_dias} dia(s) úteis` : `<span style="color:#f59e0b;">A confirmar</span>`;
      return `
      <tr style="border-bottom: 1px solid #334155; ${idx === 0 ? 'background: rgba(16, 185, 129, 0.08);' : ''}">
        <td style="padding: 12px; color: #94a3b8; font-size: 0.8rem; font-weight: 700;">${c.unidade || unidade}</td>
        <td style="padding: 12px; color: #f8fafc; font-weight: 600;">${c.transportadora} ${idx === 0 ? '<span style="background:#10b981;color:#022c22;font-size:0.7rem;padding:2px 6px;border-radius:4px;margin-left:6px;">MAIS BARATO</span>' : ''}</td>
        <td style="padding: 12px; color: #cbd5e1;">${c.servico}</td>
        <td style="padding: 12px; color: #38bdf8; font-weight: 700;">R$ ${Number(c.valor).toFixed(2).replace('.', ',')}</td>
        <td style="padding: 12px; color: #cbd5e1;">${prazoTxt}</td>
        <td style="padding: 12px; color: #94a3b8; font-size: 0.82rem;">${c.origem}</td>
      </tr>
    `;}).join("");
    if (container) {
      container.innerHTML = `${avisoVolumes}
        <table style="width: 100%; border-collapse: collapse; background: #1e293b; border-radius: 8px; overflow: hidden;">
          <thead>
            <tr style="background: #0f172a; color: #94a3b8; text-align: left; font-size: 0.8rem; text-transform: uppercase;">
              <th style="padding: 12px;">Unidade</th>
              <th style="padding: 12px;">Transportadora</th>
              <th style="padding: 12px;">Serviço / Faixa</th>
              <th style="padding: 12px;">Valor</th>
              <th style="padding: 12px;">Prazo</th>
              <th style="padding: 12px;">Fonte</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;
    }
  } catch (err) {
    if (container) container.innerHTML = `<p style="color:#ef4444;text-align:center;padding:24px;">Erro ao cotar: ${err.message}</p>`;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "⚡ Cotar Todas Transportadoras"; }
  }
}
window.cotarFreteProprioAba10 = cotarFreteProprioAba10;

async function carregarTarefasAba11() {
  const board = document.getElementById("aba11Kanban");
  const met = document.getElementById("aba11Metricas");
  if (!board) return;
  try {
    const res = await fetch("/.netlify/functions/turso-db?action=list_tarefas");
    const data = await safeFetchJson(res);
    const tarefas = (data && data.tarefas) || [];
    const cols = [
      { key: "A_FAZER", label: "📋 A Fazer", cor: "#ef4444" },
      { key: "EM_ANDAMENTO", label: "⚡ Em Andamento", cor: "#f59e0b" },
      { key: "PENDENCIA", label: "⏳ Pendência", cor: "#f97316" },
      { key: "MELHORIA_DRP", label: "🚀 Melhorias DRP", cor: "#38bdf8" },
      { key: "CONCLUIDO", label: "✅ Concluído", cor: "#10b981" },
    ];
    if (met) {
      const tot = tarefas.length;
      const conc = tarefas.filter(t => t.coluna === "CONCLUIDO").length;
      const melh = tarefas.filter(t => t.coluna === "MELHORIA_DRP").length;
      met.innerHTML = `
        <span style="background:#1e293b;padding:6px 12px;border-radius:8px;color:#f8fafc;font-size:0.8rem;">Total: <b>${tot}</b></span>
        <span style="background:#1e293b;padding:6px 12px;border-radius:8px;color:#10b981;font-size:0.8rem;">Concluídas: <b>${conc}</b></span>
        <span style="background:#1e293b;padding:6px 12px;border-radius:8px;color:#38bdf8;font-size:0.8rem;">Melhorias DRP: <b>${melh}</b></span>
      `;
    }
    board.innerHTML = cols.map(c => {
      const items = tarefas.filter(t => t.coluna === c.key);
      const cards = items.map(t => `
        <div style="background:#0f172a;border:1px solid #334155;border-radius:8px;padding:10px;margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;align-items:start;gap:6px;">
            <strong style="color:#f8fafc;font-size:0.86rem;">${t.titulo}</strong>
            <button onclick="excluirTarefaAba11(${t.id})" title="Excluir" style="background:none;border:none;color:#ef4444;cursor:pointer;font-size:0.85rem;">✕</button>
          </div>
          ${t.descricao ? `<p style="color:#94a3b8;font-size:0.78rem;margin:6px 0;">${t.descricao}</p>` : ""}
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;gap:6px;">
            <span style="font-size:0.7rem;padding:2px 6px;border-radius:4px;background:#1e293b;color:#cbd5e1;">${t.prioridade}${t.prazo ? " · " + t.prazo : ""}</span>
            <select onchange="moverTarefaAba11(${t.id}, this.value)" style="background:#1e293b;color:#cbd5e1;border:1px solid #475569;border-radius:4px;font-size:0.72rem;padding:2px 4px;">
              ${cols.map(o => `<option value="${o.key}" ${o.key === t.coluna ? "selected" : ""}>${o.label}</option>`).join("")}
            </select>
          </div>
        </div>
      `).join("");
      return `
        <div style="background:#1e293b;border-top:3px solid ${c.cor};border-radius:8px;padding:10px;min-height:180px;">
          <div style="display:flex;justify-content:space-between;margin-bottom:10px;color:#f8fafc;font-weight:700;font-size:0.88rem;">
            <span>${c.label}</span><span>${items.length}</span>
          </div>
          ${cards || '<p style="color:#64748b;font-size:0.78rem;text-align:center;">Vazio</p>'}
        </div>
      `;
    }).join("");
  } catch (e) {
    board.innerHTML = `<p style="color:#ef4444;">Erro ao carregar tarefas: ${e.message}</p>`;
  }
}
window.carregarTarefasAba11 = carregarTarefasAba11;

async function criarTarefaAba11() {
  const titulo = document.getElementById("aba11Titulo")?.value.trim();
  const descricao = document.getElementById("aba11Desc")?.value.trim() || "";
  const coluna = document.getElementById("aba11Coluna")?.value || "A_FAZER";
  const prioridade = document.getElementById("aba11Prio")?.value || "MEDIA";
  const prazo = document.getElementById("aba11Prazo")?.value || "";
  if (!titulo) { alert("Informe o título da tarefa."); return; }
  await fetch("/.netlify/functions/turso-db?action=save_tarefa", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ titulo, descricao, coluna, prioridade, prazo })
  });
  document.getElementById("aba11Titulo").value = "";
  document.getElementById("aba11Desc").value = "";
  carregarTarefasAba11();
}
window.criarTarefaAba11 = criarTarefaAba11;

async function moverTarefaAba11(id, coluna) {
  await fetch("/.netlify/functions/turso-db?action=save_tarefa", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, coluna })
  });
  carregarTarefasAba11();
}
window.moverTarefaAba11 = moverTarefaAba11;

async function excluirTarefaAba11(id) {
  if (!confirm("Excluir esta tarefa?")) return;
  await fetch(`/.netlify/functions/turso-db?action=delete_tarefa&id=${id}`);
  carregarTarefasAba11();
}
window.excluirTarefaAba11 = excluirTarefaAba11;

async function enviarMensagemIAAba11() {
  const inp = document.getElementById("aba11ChatInput");
  const hist = document.getElementById("aba11ChatHistorico");
  const btn = document.getElementById("btnEnviarIAAba11");
  const msg = inp?.value.trim();
  if (!msg) return;
  inp.value = "";
  hist.innerHTML += `<div style="margin-bottom:8px;"><strong style="color:#38bdf8;">Você:</strong> ${msg}</div>`;
  if (btn) { btn.disabled = true; btn.textContent = "⏳..."; }
  try {
    const res = await fetch("/.netlify/functions/turso-db?action=ia_assistente", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mensagem: msg })
    });
    const data = await safeFetchJson(res);
    const resp = data?.resposta || data?.erro || "Sem resposta.";
    hist.innerHTML += `<div style="margin-bottom:10px;padding:8px;background:#1e293b;border-radius:6px;"><strong style="color:#c084fc;">Agente IA:</strong> ${resp.replace(/\n/g, "<br>")}</div>`;
    hist.scrollTop = hist.scrollHeight;
    if (data && data.tarefa_criada) {
      carregarTarefasAba11();
    }
  } catch (e) {
    hist.innerHTML += `<div style="color:#ef4444;">Erro: ${e.message}</div>`;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Enviar"; }
  }
}
window.enviarMensagemIAAba11 = enviarMensagemIAAba11;

async function imprimirDaceDireto(cod, idPre, btn) {
  const origTxt = btn ? btn.textContent : "";
  if (btn) { btn.disabled = true; btn.textContent = "⏳..."; }
  try {
    const res = await fetch(`/.netlify/functions/turso-db?action=gerar_dace_correios&codigo_objeto=${encodeURIComponent(cod)}&id_prepostagem=${encodeURIComponent(idPre)}`);
    const data = await safeFetchJson(res);
    if (data && data.sucesso && data.pdf_base64) {
      const bin = atob(data.pdf_base64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const blob = new Blob([arr], { type: "application/pdf" });
      window.open(URL.createObjectURL(blob), "_blank");
    } else {
      alert("Erro ao gerar DACE: " + (data?.erro || "Resposta vazia"));
    }
  } catch (e) {
    alert("Erro ao gerar DACE: " + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = origTxt; }
  }
}
window.imprimirDaceDireto = imprimirDaceDireto;

async function imprimirDaceCorreios(idx, btn) {
  const item = (window._etiquetasImpressaoCache || [])[idx];
  if (!item) { alert("Objeto não encontrado."); return; }
  const cod = item.codigoObjeto || item.codigo_objeto || "";
  const idPre = item.idPrePostagem || item.id_prepostagem || "";
  const origTxt = btn ? btn.textContent : "";
  if (btn) { btn.disabled = true; btn.textContent = "⏳..."; }
  try {
    const res = await fetch(`/.netlify/functions/turso-db?action=gerar_dace_correios&codigo_objeto=${encodeURIComponent(cod)}&id_prepostagem=${encodeURIComponent(idPre)}`);
    const data = await safeFetchJson(res);
    if (data && data.sucesso && data.pdf_base64) {
      const bin = atob(data.pdf_base64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const blob = new Blob([arr], { type: "application/pdf" });
      window.open(URL.createObjectURL(blob), "_blank");
    } else {
      alert("Erro ao gerar DACE: " + (data?.erro || "Resposta vazia"));
    }
  } catch (e) {
    alert("Erro ao gerar DACE: " + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = origTxt; }
  }
}
window.imprimirDaceCorreios = imprimirDaceCorreios;


// =========================================================================
// REGRAS DE FRETE (REGRAS SIMPLES) — COTADOR PRÓPRIO
// =========================================================================
let _regrasFreteCache = [];
let _rfPassoAtual = 1;

const RF_ACOES_PRECO = [
  { v: 'ACRESCIMO_VALOR', l: 'Acréscimo no preço do frete (Valor R$)' },
  { v: 'ACRESCIMO_PCT', l: 'Acréscimo no preço do frete (Percentual %)' },
  { v: 'DESCONTO_VALOR', l: 'Desconto no preço do frete (Valor R$)' },
  { v: 'DESCONTO_PCT', l: 'Desconto no preço do frete (Percentual %)' },
  { v: 'VALOR_FIXO', l: 'Valor fixo no preço do frete' }
];

const RF_ACOES_PRAZO = [
  { v: 'ACRESCIMO_DIAS', l: 'Acréscimo no prazo de entrega (dias úteis)' },
  { v: 'DESCONTO_DIAS', l: 'Redução no prazo de entrega (dias úteis)' },
  { v: 'PRAZO_FIXO', l: 'Prazo fixo de entrega (dias úteis)' }
];

function _rfLabelAcao(acaoTipo) {
  const found = [...RF_ACOES_PRECO, ...RF_ACOES_PRAZO].find(x => x.v === acaoTipo);
  return found ? found.l : acaoTipo;
}

function _rfPopularAcoes(tipoRegra, valorSelecionado) {
  const sel = document.getElementById('rfAcaoTipo');
  if (!sel) return;
  const lista = tipoRegra === 'PRAZO' ? RF_ACOES_PRAZO : RF_ACOES_PRECO;
  sel.innerHTML = lista.map(a => `<option value="${a.v}">${a.l}</option>`).join('');
  sel.value = valorSelecionado || (tipoRegra === 'PRAZO' ? 'ACRESCIMO_DIAS' : 'VALOR_FIXO');
  const lbl = document.getElementById('rfLblAcaoValor');
  const help = document.getElementById('rfHelpAcaoValor');
  if (tipoRegra === 'PRAZO') {
    if (lbl) lbl.textContent = 'Quantidade de dias úteis';
    if (help) help.textContent = 'Ex: Acrescentar 5 dias ao prazo de entrega';
  } else {
    if (lbl) lbl.textContent = 'Informe o valor do frete (R$ ou %)';
    if (help) help.textContent = 'Ex: Frete grátis = 0,00';
  }
}

async function carregarRegrasFrete() {
  const tbody = document.getElementById('tbodyRegrasFrete');
  try {
    const res = await fetch('/.netlify/functions/turso-db?action=list_regras_frete');
    const data = await res.json();
    if (data && data.sucesso) {
      _regrasFreteCache = data.regras || [];
      renderizarTabelaRegrasFrete();
    } else if (tbody) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:#f87171;padding:16px;">Erro ao carregar regras.</td></tr>`;
    }
  } catch (e) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:#f87171;padding:16px;">Falha ao conectar: ${e.message}</td></tr>`;
  }
}

function renderizarTabelaRegrasFrete() {
  const tbody = document.getElementById('tbodyRegrasFrete');
  if (!tbody) return;
  const termo = (document.getElementById('buscaRegrasFrete')?.value || '').trim().toLowerCase();
  const filtradas = _regrasFreteCache.filter(r =>
    !termo || (r.nome || '').toLowerCase().includes(termo) || (r.codigo || '').toLowerCase().includes(termo)
  );
  if (!filtradas.length) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:#64748b;padding:18px;">Nenhuma regra cadastrada. Clique em <b>Regra de Preço</b> ou <b>Regra de Prazo</b> acima para criar.</td></tr>`;
    return;
  }
  tbody.innerHTML = filtradas.map(r => {
    const det = r.tipo_regra === 'PRAZO'
      ? `${_rfLabelAcao(r.acao_tipo)} (${r.acao_valor}d)`
      : `${_rfLabelAcao(r.acao_tipo)} (${String(r.acao_tipo || '').includes('PCT') ? r.acao_valor + '%' : 'R$ ' + Number(r.acao_valor || 0).toFixed(2).replace('.', ',')})`;
    const unidBadge = r.unidade === 'GERAL'
      ? '<span style="background:rgba(56,189,248,0.18);color:#38bdf8;padding:2px 8px;border-radius:4px;font-size:0.75rem;font-weight:700;">GERAL</span>'
      : `<span style="background:rgba(16,185,129,0.18);color:#34d399;padding:2px 8px;border-radius:4px;font-size:0.75rem;font-weight:700;">${r.unidade}</span>`;
    return `
      <tr style="border-bottom:1px solid #1e293b;">
        <td style="padding:9px 8px;color:#94a3b8;">${r.codigo || r.id}</td>
        <td style="padding:9px 8px;font-weight:600;color:#f8fafc;">${r.nome}</td>
        <td style="padding:9px 8px;">${unidBadge}</td>
        <td style="padding:9px 8px;color:#cbd5e1;">${r.inicio_vigencia ? r.inicio_vigencia.replace('T', ' ') : '-'}</td>
        <td style="padding:9px 8px;color:#cbd5e1;">${r.fim_vigencia ? r.fim_vigencia.replace('T', ' ') : '-'}</td>
        <td style="padding:9px 8px;color:${r.tipo_regra === 'PRAZO' ? '#4ade80' : '#60a5fa'};font-weight:700;">${r.tipo_regra === 'PRAZO' ? 'Regra de Prazo' : 'Regra de Preço'}</td>
        <td style="padding:9px 8px;color:#cbd5e1;">${det}</td>
        <td style="padding:9px 8px;text-align:center;">
          <input type="checkbox" ${r.habilitado ? 'checked' : ''} onchange="toggleRegraFrete(${r.id}, this.checked)" style="width:16px;height:16px;cursor:pointer;">
        </td>
        <td style="padding:9px 8px;white-space:nowrap;">
          <button type="button" onclick="editarRegraFrete(${r.id})" style="background:#2563eb;color:#fff;border:none;border-radius:5px;padding:4px 8px;cursor:pointer;margin-right:4px;" title="Editar">✏️</button>
          <button type="button" onclick="excluirRegraFrete(${r.id}, '${(r.nome || '').replace(/'/g, "\\'")}')" style="background:#dc2626;color:#fff;border:none;border-radius:5px;padding:4px 8px;cursor:pointer;" title="Excluir">🗑️</button>
        </td>
      </tr>`;
  }).join('');
}

function irAbaRegraFrete(step) {
  _rfPassoAtual = Math.max(1, Math.min(5, step));
  document.querySelectorAll('.rf-tab-panel').forEach(p => {
    p.style.display = Number(p.dataset.step) === _rfPassoAtual ? 'block' : 'none';
  });
  document.querySelectorAll('.rf-tab-btn').forEach(b => {
    const ativo = Number(b.dataset.step) === _rfPassoAtual;
    b.style.background = ativo ? '#2563eb' : 'transparent';
    b.style.color = ativo ? '#fff' : '#94a3b8';
  });
  const btnAnt = document.getElementById('rfBtnAnterior');
  const btnProx = document.getElementById('rfBtnProximo');
  const btnSalv = document.getElementById('rfBtnSalvar');
  if (btnAnt) btnAnt.style.visibility = _rfPassoAtual === 1 ? 'hidden' : 'visible';
  if (btnProx) btnProx.style.display = _rfPassoAtual < 5 ? 'inline-block' : 'none';
  if (btnSalv) btnSalv.style.display = _rfPassoAtual === 5 ? 'inline-block' : 'none';
}

function navegarAbaRegraFrete(delta) {
  irAbaRegraFrete(_rfPassoAtual + delta);
}

function aplicarFaixaCepRegra(nome, ini, fim) {
  document.getElementById('rfRegiaoNome').value = nome;
  document.getElementById('rfCepInicio').value = ini;
  document.getElementById('rfCepFim').value = fim;
}

function atualizarVisibilidadeFiltroRegra() {
  const modo = document.getElementById('rfFiltroModo')?.value || 'ALL';
  document.getElementById('rfWrapSkus').style.display = modo === 'SKU' ? 'block' : 'none';
  document.getElementById('rfWrapCategorias').style.display = modo === 'CATEGORIA' ? 'block' : 'none';
}

function abrirModalRegraFrete(tipo) {
  document.getElementById('rfId').value = '';
  document.getElementById('rfTipoRegra').value = tipo;
  document.getElementById('rfModalTitulo').textContent = tipo === 'PRAZO' ? 'Nova Regra de Prazo' : 'Nova Regra de Preço';
  document.getElementById('rfNome').value = '';
  document.getElementById('rfDescricao').value = '';
  document.getElementById('rfUnidade').value = 'GERAL';
  document.getElementById('rfInicio').value = '';
  document.getElementById('rfFim').value = '';
  document.getElementById('rfHabilitado').checked = true;
  aplicarFaixaCepRegra('Brasil Todo', '00000-001', '99999-999');
  document.querySelectorAll('.rf-srv-chk').forEach(c => c.checked = false);
  document.getElementById('rfFiltroModo').value = 'ALL';
  document.getElementById('rfSkus').value = '';
  document.getElementById('rfCategorias').value = '';
  atualizarVisibilidadeFiltroRegra();
  document.getElementById('rfValorMin').value = '0.00';
  document.getElementById('rfAcaoValor').value = '0.00';
  _rfPopularAcoes(tipo);
  irAbaRegraFrete(1);
  document.getElementById('modalRegraFrete').style.display = 'flex';
}

function editarRegraFrete(id) {
  const r = _regrasFreteCache.find(x => x.id === id);
  if (!r) return;
  document.getElementById('rfId').value = r.id;
  document.getElementById('rfTipoRegra').value = r.tipo_regra;
  document.getElementById('rfModalTitulo').textContent = `Editar Regra — ${r.nome}`;
  document.getElementById('rfNome').value = r.nome || '';
  document.getElementById('rfDescricao').value = r.descricao || '';
  document.getElementById('rfUnidade').value = r.unidade || 'GERAL';
  document.getElementById('rfInicio').value = (r.inicio_vigencia || '').slice(0, 16);
  document.getElementById('rfFim').value = (r.fim_vigencia || '').slice(0, 16);
  document.getElementById('rfHabilitado').checked = !!r.habilitado;
  document.getElementById('rfRegiaoNome').value = r.regiao_nome || 'Personalizada';
  document.getElementById('rfCepInicio').value = r.cep_inicio || '00000-001';
  document.getElementById('rfCepFim').value = r.cep_fim || '99999-999';
  const srvs = new Set(r.servicos || []);
  document.querySelectorAll('.rf-srv-chk').forEach(c => c.checked = srvs.has(c.value));
  document.getElementById('rfFiltroModo').value = r.filtro_modo || 'ALL';
  document.getElementById('rfSkus').value = r.skus || '';
  document.getElementById('rfCategorias').value = r.categorias || '';
  atualizarVisibilidadeFiltroRegra();
  document.getElementById('rfValorMin').value = Number(r.valor_minimo_carrinho || 0).toFixed(2);
  _rfPopularAcoes(r.tipo_regra, r.acao_tipo);
  document.getElementById('rfAcaoValor').value = Number(r.acao_valor || 0).toFixed(2);
  irAbaRegraFrete(1);
  document.getElementById('modalRegraFrete').style.display = 'flex';
}

function fecharModalRegraFrete() {
  document.getElementById('modalRegraFrete').style.display = 'none';
}

async function salvarRegraFrete() {
  const nome = (document.getElementById('rfNome').value || '').trim();
  if (!nome) {
    alert('Informe o nome da regra na aba DADOS GERAIS.');
    irAbaRegraFrete(1);
    return;
  }
  const payload = {
    id: document.getElementById('rfId').value || null,
    nome,
    descricao: document.getElementById('rfDescricao').value || '',
    tipo_regra: document.getElementById('rfTipoRegra').value || 'PRECO',
    unidade: document.getElementById('rfUnidade').value || 'GERAL',
    inicio_vigencia: document.getElementById('rfInicio').value || '',
    fim_vigencia: document.getElementById('rfFim').value || '',
    habilitado: document.getElementById('rfHabilitado').checked,
    regiao_nome: document.getElementById('rfRegiaoNome').value || 'Brasil Todo',
    cep_inicio: document.getElementById('rfCepInicio').value || '00000001',
    cep_fim: document.getElementById('rfCepFim').value || '99999999',
    servicos: Array.from(document.querySelectorAll('.rf-srv-chk:checked')).map(c => c.value),
    filtro_modo: document.getElementById('rfFiltroModo').value || 'ALL',
    skus: document.getElementById('rfSkus').value || '',
    categorias: document.getElementById('rfCategorias').value || '',
    valor_minimo_carrinho: parseFloat(document.getElementById('rfValorMin').value || '0') || 0,
    acao_tipo: document.getElementById('rfAcaoTipo').value,
    acao_valor: parseFloat(document.getElementById('rfAcaoValor').value || '0') || 0
  };
  try {
    const res = await fetch('/.netlify/functions/turso-db?action=save_regra_frete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (res.ok && data.sucesso) {
      fecharModalRegraFrete();
      await carregarRegrasFrete();
    } else {
      alert('Erro ao salvar regra: ' + (data.erro || 'Falha'));
    }
  } catch (e) {
    alert('Erro de conexão: ' + e.message);
  }
}

async function toggleRegraFrete(id, habilitado) {
  await fetch('/.netlify/functions/turso-db?action=toggle_regra_frete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, habilitado })
  });
  const r = _regrasFreteCache.find(x => x.id === id);
  if (r) r.habilitado = habilitado;
}

async function excluirRegraFrete(id, nome) {
  if (!confirm(`Excluir a regra "${nome}"?`)) return;
  await fetch('/.netlify/functions/turso-db?action=delete_regra_frete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id })
  });
  await carregarRegrasFrete();
}

window.carregarRegrasFrete = carregarRegrasFrete;
window.renderizarTabelaRegrasFrete = renderizarTabelaRegrasFrete;
window.abrirModalRegraFrete = abrirModalRegraFrete;
window.editarRegraFrete = editarRegraFrete;
window.fecharModalRegraFrete = fecharModalRegraFrete;
window.irAbaRegraFrete = irAbaRegraFrete;
window.navegarAbaRegraFrete = navegarAbaRegraFrete;
window.aplicarFaixaCepRegra = aplicarFaixaCepRegra;
window.atualizarVisibilidadeFiltroRegra = atualizarVisibilidadeFiltroRegra;
window.salvarRegraFrete = salvarRegraFrete;
window.toggleRegraFrete = toggleRegraFrete;
window.excluirRegraFrete = excluirRegraFrete;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => carregarRegrasFrete());
} else {
  carregarRegrasFrete();
}
