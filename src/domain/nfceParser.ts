export interface NfceItem {
  id: string;
  codigo: string;
  descricao: string;
  quantidade: number;
  unidade: string;
  valorUnitario: number;
  valorTotal: number;
}

export interface NfceParsedDocument {
  chaveAcesso: string | null;
  emitente: string;
  cnpj: string | null;
  endereco: string | null;
  dataEmissao: string | null;
  subtotalBruto?: number;
  descontoTotal?: number;
  total: number;
  itens: NfceItem[];
}

/**
 * Converte valor numérico em formato brasileiro ("1.234,56" ou "0,558") para number.
 *
 * @param raw - String contendo o valor numérico no padrão brasileiro
 * @returns Número de ponto flutuante correspondente ou 0 quando inválido
 */
export const parseBrazilianNumber = (raw: string | null | undefined): number => {
  if (!raw) return 0;
  const clean = raw
    .trim()
    .replace(/[^\d,.-]/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  const num = parseFloat(clean);
  return Number.isFinite(num) ? num : 0;
};

/**
 * Converte data de emissão em formato brasileiro ("25/10/2026 16:40:23" ou "25/10/2026") para ISO "YYYY-MM-DD".
 *
 * @param raw - String com data/hora em formato DD/MM/AAAA
 * @returns Data no formato ISO ("YYYY-MM-DD" ou "YYYY-MM-DDTHH:mm:ss") ou null quando inválida
 */
export const parseBrazilianDate = (raw: string | null | undefined): string | null => {
  if (!raw) return null;
  const match = raw.match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (!match) return null;

  const [, day, month, year, hours, minutes, seconds] = match;
  if (hours && minutes) {
    const sec = seconds ?? "00";
    return `${year}-${month}-${day}T${hours}:${minutes}:${sec}`;
  }
  return `${year}-${month}-${day}`;
};

/**
 * Formata uma string ISO ("YYYY-MM-DD" ou "YYYY-MM-DDTHH:mm:ss") para "DD/MM/AAAA"
 * sem instanciar Date em UTC (evitando regressão de 1 dia em fusos como UTC-3).
 *
 * @param isoDate - String de data no padrão ISO
 * @returns Data formatada como "DD/MM/AAAA" ou string vazia se inválida
 */
export const formatIsoDateToPtBr = (isoDate: string | null | undefined): string => {
  if (!isoDate) return "";
  const match = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  const [, year, month, day] = match;
  return `${day}/${month}/${year}`;
};

/**
 * Retorna a data no fuso horário local no formato ISO "YYYY-MM-DD".
 * Evita o bug de fuso horário onde .toISOString() no fuso UTC-3 à noite
 * avança para a data do dia seguinte.
 *
 * @param date - Instância de Date opcional (padrão: data atual)
 * @returns Data no padrão "YYYY-MM-DD" com base no fuso horário local
 */
export const getLocalDateString = (date: Date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * Identifica se a entrada informada é apenas a chave de acesso numérica de 44 dígitos
 * (com ou sem espaços), sem a URL completa e o hash de validação do QR Code.
 *
 * @param raw - Texto ou URL digitado/colado pelo usuário
 * @returns True quando corresponde apenas a uma chave de 44 dígitos isolada
 */
export const isKeyOnlyNfceInput = (raw: string | null | undefined): boolean => {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^https?:\/\//i.test(trimmed)) return false;
  const digitsOnly = trimmed.replace(/[\s.-]/g, "");
  return /^\d{44}$/.test(digitsOnly);
};

/**
 * Identifica se o texto informado corresponde a uma entrada de NFC-e
 * (chave de acesso de 44 dígitos ou URL de consulta fiscal/QR Code).
 *
 * @param raw - Texto ou URL lido pela câmera ou digitado manualmente
 * @returns True quando a entrada representa uma NFC-e
 */
export const isNfceInput = (raw: string | null | undefined): boolean => {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (isKeyOnlyNfceInput(trimmed)) return true;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      const isOfficialFiscalHost =
        host.endsWith(".gov.br") &&
        (host.includes("nfce") || host.includes("fazenda") || host.includes("satsp"));
      if (isOfficialFiscalHost || extractChaveAcesso(trimmed) !== null) {
        return true;
      }
    } catch {
      return extractChaveAcesso(trimmed) !== null;
    }
  }
  return false;
};

/**
 * Normaliza e codifica a URL da SEFAZ para evitar bloqueios de firewall WAF (ex: pipes '|').
 * Remove espaços internos em chaves numéricas de 44 dígitos e promove HTTP para HTTPS.
 *
 * @param rawUrl - URL do QR Code ou chave de acesso de 44 dígitos
 * @returns URL normalizada com pipes codificados como %7C e protocolo HTTPS
 */
export const normalizeNfceUrl = (rawUrl: string): string => {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  if (isKeyOnlyNfceInput(trimmed)) {
    const cleanKey = trimmed.replace(/[\s.-]/g, "");
    return `https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=${cleanKey}%7C2%7C1%7C1%7C`;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:") {
      parsed.protocol = "https:";
    }
    const pParam = parsed.searchParams.get("p");
    if (pParam && pParam.includes("|")) {
      const encodedP = pParam.split("|").join("%7C");
      parsed.searchParams.set("p", encodedP);
      return parsed.toString().replace(/%257C/gi, "%7C");
    }
    return parsed.toString();
  } catch {
    return trimmed.replace(/^http:\/\//i, "https://").replace(/\|/g, "%7C");
  }
};

/**
 * Extrai a chave de acesso de 44 dígitos a partir de uma URL ou string.
 *
 * @param raw - Texto ou URL contendo a chave de 44 dígitos
 * @returns Chave de 44 dígitos encontrada ou null
 */
export const extractChaveAcesso = (raw: string): string | null => {
  const match = raw.match(/\b(\d{44})\b/);
  return match ? match[1] : null;
};

const stripHtml = (html: string): string => {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
};

/**
 * Extrai mensagens de erro ou alerta embutidas nos scripts/diálogos da SEFAZ-SP
 * (`ErroProsseguirMaster`, `ErroMaster` ou `AlertaMaster`).
 *
 * @param html - HTML retornado pela consulta pública da SEFAZ-SP
 * @returns Mensagem limpa em texto puro ou null quando ausente
 */
export const extractSefazErrorMessage = (html: string): string | null => {
  if (!html) return null;

  const patterns = [
    /ErroProsseguirMaster['"]\)\.html\(\s*['"]([\s\S]*?)['"]\s*\)/i,
    /ErroMaster['"]\)\.html\(\s*['"]([\s\S]*?)['"]\s*\)/i,
    /id=["']div(?:Erro|Alerta)(?:Prosseguir)?Master["'][^>]*>([\s\S]*?)<\/div>/i,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (!match?.[1]) continue;
    const cleaned = stripHtml(match[1].replace(/<br\s*\/?>/gi, " ").replace(/\\n/g, " "));
    if (cleaned.length >= 4 && !/^(erro|alerta)$/i.test(cleaned)) {
      return cleaned;
    }
  }

  return null;
};

/**
 * Parser resiliente do HTML da NFC-e de São Paulo (SEFAZ-SP / padrão nacional).
 * Extrai cabeçalho, subtotal bruto, descontos totais, valor a pagar e lista de itens.
 * Funciona tanto no Vercel Edge Runtime quanto no Node.js e browser.
 *
 * @param html - Conteúdo HTML retornado pela página de consulta pública da SEFAZ
 * @param fallbackUrl - URL opcional de onde extrair a chave de acesso caso ausente no HTML
 * @returns Documento estruturado contendo cabeçalho, totais e lista de itens da nota
 */
export const parseNfceHtml = (html: string, fallbackUrl?: string): NfceParsedDocument => {
  let chaveAcesso: string | null = null;
  const chaveMatch = html.match(/(?:Chave de Acesso|chaveAcesso)[^0-9]*([0-9\s]{44,60})/i);
  if (chaveMatch) {
    const digits = chaveMatch[1].replace(/\s+/g, "");
    if (digits.length === 44) {
      chaveAcesso = digits;
    }
  }
  if (!chaveAcesso && fallbackUrl) {
    chaveAcesso = extractChaveAcesso(fallbackUrl);
  }

  let emitente = "";
  const topoMatch = html.match(/class=["']txtTopo["'][^>]*>([^<]+)<\/div>/i);
  if (topoMatch) {
    emitente = stripHtml(topoMatch[1]);
  } else {
    const nomeFantasiaMatch = html.match(/id=["']lblNomeFantasia["'][^>]*>([^<]+)<\//i);
    if (nomeFantasiaMatch) emitente = stripHtml(nomeFantasiaMatch[1]);
  }

  let cnpj: string | null = null;
  const cnpjMatch = html.match(/CNPJ:\s*([\d./-]+)/i);
  if (cnpjMatch) {
    cnpj = cnpjMatch[1].trim();
  }

  let endereco: string | null = null;
  const enderecoMatch = html.match(/class=["']text["'][^>]*>([^<]+,\s*[^<]+,\s*[A-Z]{2})<\/div>/i);
  if (enderecoMatch) {
    endereco = stripHtml(enderecoMatch[1]);
  }

  let dataEmissao: string | null = null;
  const emissaoMatch = html.match(/Emiss[aã]o:\s*<\/strong>\s*([^<]+)/i);
  if (emissaoMatch) {
    dataEmissao = parseBrazilianDate(emissaoMatch[1]);
  }

  let subtotalBruto = 0;
  const subtotalMatch = html.match(
    /Valor\s+total\s*(?:R\$)?:?\s*<\/label>\s*<span[^>]*class=["'][^"']*totalNumb[^"']*["'][^>]*>([^<]+)<\/span>/i,
  );
  if (subtotalMatch) {
    subtotalBruto = parseBrazilianNumber(subtotalMatch[1]);
  }

  let descontoTotal = 0;
  const descontoMatch = html.match(
    /Descontos?\s*(?:itens?)?\s*(?:R\$)?:?\s*<\/label>\s*<span[^>]*class=["'][^"']*totalNumb[^"']*["'][^>]*>([^<]+)<\/span>/i,
  );
  if (descontoMatch) {
    descontoTotal = Math.abs(parseBrazilianNumber(descontoMatch[1]));
  }

  let total = 0;
  const totalPagarMatch = html.match(
    /Valor a pagar R\$:\s*<\/label>\s*<span class=["'][^"']*totalNumb[^"']*["']>([^<]+)<\/span>/i,
  );
  if (totalPagarMatch) {
    total = parseBrazilianNumber(totalPagarMatch[1]);
  } else {
    const totalFallbackMatch = html.match(/<span class=["']valor["']>([^<]+)<\/span>/i);
    if (totalFallbackMatch) {
      total = parseBrazilianNumber(totalFallbackMatch[1]);
    }
  }

  const itens: NfceItem[] = [];

  const rowRegex = /<tr\s+id=["']Item\s*\+\s*(\d+)["'][^>]*>([\s\S]*?)<\/tr>/gi;
  let match: RegExpExecArray | null;

  while ((match = rowRegex.exec(html)) !== null) {
    const itemIndex = match[1];
    const rowHtml = match[2];

    const descMatch = rowHtml.match(/class=["']txtTit["'][^>]*>([\s\S]*?)<\/span>/i);
    const descricao = descMatch ? stripHtml(descMatch[1]) : `Item ${itemIndex}`;

    const codMatch = rowHtml.match(/class=["']RCod["'][^>]*>([\s\S]*?)<\/span>/i);
    let codigo = itemIndex;
    if (codMatch) {
      const codText = stripHtml(codMatch[1]);
      const numMatch = codText.match(/(\d+)/);
      if (numMatch) codigo = numMatch[1];
    }

    const qtdMatch = rowHtml.match(/class=["']Rqtd["'][^>]*>([\s\S]*?)<\/span>/i);
    let quantidade = 1;
    if (qtdMatch) {
      const qtdText = stripHtml(qtdMatch[1]);
      const numMatch = qtdText.match(/([0-9]+(?:[.,][0-9]+)?)/);
      if (numMatch) {
        quantidade = parseBrazilianNumber(numMatch[1]);
      }
    }

    const unMatch = rowHtml.match(/class=["']RUN["'][^>]*>([\s\S]*?)<\/span>/i);
    let unidade = "UN";
    if (unMatch) {
      const unText = stripHtml(unMatch[1]);
      const cleanUn = unText.replace(/UN:\s*/i, "").trim().toUpperCase();
      if (cleanUn) unidade = cleanUn;
    }

    const vlUnitMatch = rowHtml.match(/class=["']RvlUnit["'][^>]*>([\s\S]*?)<\/span>/i);
    let valorUnitario = 0;
    if (vlUnitMatch) {
      const vlText = stripHtml(vlUnitMatch[1]);
      const numMatch = vlText.match(/([0-9]+(?:[.,][0-9]+)?)/);
      if (numMatch) {
        valorUnitario = parseBrazilianNumber(numMatch[1]);
      }
    }

    const vlTotMatch = rowHtml.match(/class=["']valor["'][^>]*>([\s\S]*?)<\/span>/i);
    let valorTotal = 0;
    if (vlTotMatch) {
      const vlText = stripHtml(vlTotMatch[1]);
      valorTotal = parseBrazilianNumber(vlText);
    }
    if (valorTotal === 0 && valorUnitario > 0) {
      valorTotal = valorUnitario * quantidade;
    }

    itens.push({
      id: `nfce-item-${itemIndex}`,
      codigo,
      descricao,
      quantidade,
      unidade,
      valorUnitario,
      valorTotal,
    });
  }

  if (itens.length === 0) {
    const genericRowRegex = /<tr[^>]*class=["'][^"']*detalhe[^"']*["'][^>]*>([\s\S]*?)<\/tr>/gi;
    let genMatch: RegExpExecArray | null;
    let idx = 1;
    while ((genMatch = genericRowRegex.exec(html)) !== null) {
      const rowHtml = genMatch[1];
      const descMatch = rowHtml.match(/class=["']txtTit["'][^>]*>([^<]+)<\/span>/i);
      if (descMatch) {
        const descricao = stripHtml(descMatch[1]);
        const qtdMatch = rowHtml.match(/class=["']Rqtd["'][^>]*>[^0-9,.]*([0-9,.]+)/i);
        const unMatch = rowHtml.match(/class=["']RUN["'][^>]*>[^A-Za-z0-9]*([A-Za-z0-9]+)/i);
        const vlUnitMatch = rowHtml.match(/class=["']RvlUnit["'][^>]*>[^0-9,.]*([0-9,.]+)/i);
        const vlTotMatch = rowHtml.match(/class=["']valor["'][^>]*>([^<]+)<\/span>/i);

        const quantidade = qtdMatch ? parseBrazilianNumber(qtdMatch[1]) : 1;
        const valorUnitario = vlUnitMatch ? parseBrazilianNumber(vlUnitMatch[1]) : 0;
        const valorTotal = vlTotMatch ? parseBrazilianNumber(vlTotMatch[1]) : valorUnitario * quantidade;

        itens.push({
          id: `nfce-item-${idx}`,
          codigo: String(idx),
          descricao,
          quantidade,
          unidade: unMatch ? unMatch[1].trim().toUpperCase() : "UN",
          valorUnitario,
          valorTotal,
        });
        idx++;
      }
    }
  }

  const itemsSum = Math.round(itens.reduce((sum, item) => sum + item.valorTotal, 0) * 100) / 100;
  const resolvedTotal = total || itemsSum;
  const resolvedSubtotal =
    subtotalBruto > 0
      ? Math.round(subtotalBruto * 100) / 100
      : itemsSum > 0
        ? itemsSum
        : resolvedTotal;
  const resolvedDiscount =
    descontoTotal > 0
      ? Math.round(descontoTotal * 100) / 100
      : resolvedSubtotal > resolvedTotal && resolvedTotal > 0
        ? Math.round((resolvedSubtotal - resolvedTotal) * 100) / 100
        : 0;

  return {
    chaveAcesso,
    emitente: emitente || "Mercado / Estabelecimento",
    cnpj,
    endereco,
    dataEmissao,
    subtotalBruto: resolvedSubtotal,
    descontoTotal: resolvedDiscount,
    total: resolvedTotal,
    itens,
  };
};
