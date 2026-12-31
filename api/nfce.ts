export const config = {
  runtime: "edge",
};

import {
  parseNfceHtml,
  normalizeNfceUrl,
  extractChaveAcesso,
  extractSefazErrorMessage,
  isKeyOnlyNfceInput,
} from "../src/domain/nfceParser";

const ALLOWED_HOSTS = new Set([
  "www.nfce.fazenda.sp.gov.br",
  "nfce.fazenda.sp.gov.br",
  "satsp.fazenda.sp.gov.br",
]);

const UPSTREAM_TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
  "Accept-Encoding": "gzip, deflate, br",
  "Sec-Ch-Ua": '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
  "Sec-Ch-Ua-Mobile": "?0",
  "Sec-Ch-Ua-Platform": '"Windows"',
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-User": "?1",
  "Upgrade-Insecure-Requests": "1",
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

interface UpstreamResponse {
  status: number;
  ok: boolean;
  location: string | null;
  setCookies: string[];
  body: string;
}

interface NodeIncomingMessage {
  statusCode?: number;
  headers: Record<string, string | string[] | undefined>;
  on: (event: string, listener: (chunk?: Uint8Array | Error) => void) => void;
}

interface NodeClientRequest {
  on: (event: string, listener: (err: Error) => void) => void;
  destroy: (err?: Error) => void;
  end: () => void;
}

export interface NodeHttpsModule {
  request: (
    url: string,
    options: { method: string; headers: Record<string, string>; signal?: AbortSignal },
    callback: (res: NodeIncomingMessage) => void,
  ) => NodeClientRequest;
}

interface NodeZlibModule {
  gunzipSync: (buf: Uint8Array) => Uint8Array;
  inflateSync: (buf: Uint8Array) => Uint8Array;
  brotliDecompressSync: (buf: Uint8Array) => Uint8Array;
}

const getNodeProcess = (): {
  versions?: { node?: string };
  env?: Record<string, string | undefined>;
} | undefined => {
  return (globalThis as {
    process?: {
      versions?: { node?: string };
      env?: Record<string, string | undefined>;
    };
  }).process;
};

const shouldUseNodeHttps = (): boolean => {
  const proc = getNodeProcess();
  if (!proc?.versions?.node) return false;
  const isTestEnv = proc.env?.NODE_ENV === "test" || Boolean(proc.env?.VITEST);
  return !isTestEnv;
};

const importNodeModule = <T>(specifier: string): Promise<T> => {
  return import(/* @vite-ignore */ specifier) as Promise<T>;
};

const concatUint8Arrays = (chunks: Uint8Array[]): Uint8Array => {
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
};

const decodeResponseBody = async (
  rawBytes: Uint8Array,
  contentEncoding: string | undefined,
  contentType: string | undefined,
): Promise<string> => {
  let payload = rawBytes;
  const encoding = (contentEncoding ?? "").toLowerCase();

  if (encoding.includes("gzip") || encoding.includes("deflate") || encoding.includes("br")) {
    const zlib = await importNodeModule<NodeZlibModule>("node:zlib");
    if (encoding.includes("gzip")) {
      payload = zlib.gunzipSync(rawBytes);
    } else if (encoding.includes("br")) {
      payload = zlib.brotliDecompressSync(rawBytes);
    } else if (encoding.includes("deflate")) {
      payload = zlib.inflateSync(rawBytes);
    }
  }

  const charset = (contentType ?? "").toLowerCase().includes("iso-8859-1")
    ? "iso-8859-1"
    : "utf-8";
  return new TextDecoder(charset).decode(payload);
};

/**
 * Executa requisição HTTPS usando `node:https` nativo do Node.js.
 * Evita o bloqueio do WAF F5 BIG-IP ASM da SEFAZ-SP observado com o cliente
 * `fetch` (undici) do Node 22 ao sair do servidor Dell.
 *
 * @param url - URL HTTPS autorizada da SEFAZ-SP
 * @param headers - Cabeçalhos HTTP de navegador
 * @param signal - AbortSignal para controle de timeout
 * @param httpsModule - Implementação opcional de `node:https` para injeção em testes
 * @returns Resposta normalizada com status, redirecionamento, cookies e HTML
 * @throws {Error} Quando o `signal` é abortado (`AbortError`), ocorre falha de rede/stream,
 * erro ao importar módulos nativos (`node:https`/`node:zlib`) ou falha na descompressão do corpo.
 * @example
 * ```ts
 * const controller = new AbortController();
 * const res = await fetchWithNodeHttps(
 *   "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaPublica.aspx",
 *   { Accept: "text/html" },
 *   controller.signal,
 * );
 * ```
 */
export const fetchWithNodeHttps = async (
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal,
  httpsModule?: NodeHttpsModule,
): Promise<UpstreamResponse> => {
  const https = httpsModule ?? (await importNodeModule<NodeHttpsModule>("node:https"));

  return new Promise<UpstreamResponse>((resolve, reject) => {
    if (signal.aborted) {
      const abortErr = new Error("The operation was aborted");
      abortErr.name = "AbortError";
      reject(abortErr);
      return;
    }

    const req = https.request(
      url,
      {
        method: "GET",
        headers,
        signal,
      },
      (res) => {
        const chunks: Uint8Array[] = [];

        res.on("data", (chunk) => {
          if (chunk instanceof Uint8Array) {
            chunks.push(chunk);
          }
        });

        res.on("end", () => {
          const status = res.statusCode ?? 502;
          const rawLocation = res.headers.location;
          const location = Array.isArray(rawLocation)
            ? (rawLocation[0] ?? null)
            : (rawLocation ?? null);

          const rawSetCookie = res.headers["set-cookie"];
          const setCookies = Array.isArray(rawSetCookie)
            ? rawSetCookie
            : rawSetCookie
              ? [rawSetCookie]
              : [];

          const rawContentEncoding = res.headers["content-encoding"];
          const contentEncoding = Array.isArray(rawContentEncoding)
            ? rawContentEncoding[0]
            : rawContentEncoding;

          const rawContentType = res.headers["content-type"];
          const contentType = Array.isArray(rawContentType)
            ? rawContentType[0]
            : rawContentType;

          const rawBytes = concatUint8Arrays(chunks);

          decodeResponseBody(rawBytes, contentEncoding, contentType)
            .then((body) => {
              resolve({
                status,
                ok: status >= 200 && status < 300,
                location,
                setCookies,
                body,
              });
            })
            .catch(reject);
        });

        res.on("error", (err) => {
          reject(err);
        });
      },
    );

    req.on("error", (err) => {
      reject(err);
    });

    req.end();
  });
};

const fetchWithWebFetch = async (
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<UpstreamResponse> => {
  const res = await fetch(url, {
    method: "GET",
    signal,
    redirect: "manual",
    headers,
  });

  const body = await res.text();
  const setCookieHeader = res.headers.get("set-cookie");

  return {
    status: res.status,
    ok: res.ok,
    location: res.headers.get("location"),
    setCookies: setCookieHeader ? [setCookieHeader] : [],
    body,
  };
};

const mergeCookies = (
  cookieJar: Map<string, string>,
  setCookies: string[],
): void => {
  for (const rawCookie of setCookies) {
    const firstPart = rawCookie.split(";")[0]?.trim();
    if (!firstPart) continue;
    const eqIndex = firstPart.indexOf("=");
    if (eqIndex <= 0) continue;
    const name = firstPart.slice(0, eqIndex).trim();
    const value = firstPart.slice(eqIndex + 1).trim();
    if (name) {
      cookieJar.set(name, value);
    }
  }
};

const formatCookieHeader = (cookieJar: Map<string, string>): string | undefined => {
  if (cookieJar.size === 0) return undefined;
  return Array.from(cookieJar.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
};

const jsonError = (error: string, status: number): Response => {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
};

/**
 * Proxy HTTP para consulta pública de NFC-e na SEFAZ-SP.
 * Valida a URL de entrada contra uma allowlist estrita de hosts, aplica timeout,
 * usa `node:https` em runtime Node.js para contornar bloqueio de fingerprint do WAF F5
 * e retorna os dados estruturados da nota fiscal.
 *
 * @param req - Requisição HTTP recebida pelo endpoint `/api/nfce`
 * @returns Resposta JSON contendo os dados extraídos da NFC-e ou mensagem de erro
 */
export default async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders,
    });
  }

  if (req.method !== "GET" && req.method !== "POST") {
    return jsonError("Método não permitido (use GET ou POST).", 405);
  }

  let rawUrl = "";

  if (req.method === "GET") {
    const requestUrl = new URL(req.url);
    rawUrl = requestUrl.searchParams.get("url") ?? "";
  } else if (req.method === "POST") {
    try {
      const body = (await req.json()) as { url?: string; chave?: string };
      rawUrl = body.url || body.chave || "";
    } catch {
      return jsonError("Corpo da requisição inválido (JSON esperado)", 400);
    }
  }

  if (!rawUrl || typeof rawUrl !== "string" || !rawUrl.trim()) {
    return jsonError("Parâmetro 'url' ou 'chave' da nota fiscal é obrigatório.", 400);
  }

  if (isKeyOnlyNfceInput(rawUrl)) {
    return jsonError(
      "A SEFAZ-SP exige o link completo do QR Code (com o código de validação) porque a consulta apenas pela chave de 44 dígitos possui CAPTCHA. Escaneie o QR Code pela câmera ou cole o link completo lido pelo celular.",
      422,
    );
  }

  const targetUrl = normalizeNfceUrl(rawUrl);

  let parsedTarget: URL;
  try {
    parsedTarget = new URL(targetUrl);
  } catch {
    return jsonError("URL ou chave de acesso da nota fiscal em formato inválido.", 400);
  }

  if (parsedTarget.protocol !== "https:" || !ALLOWED_HOSTS.has(parsedTarget.hostname)) {
    return jsonError(
      "Domínio não autorizado. Apenas consultas oficiais da SEFAZ-SP são permitidas.",
      403,
    );
  }

  if (!extractChaveAcesso(targetUrl)) {
    return jsonError(
      "A URL ou chave informada não contém uma chave de acesso NFC-e válida de 44 dígitos.",
      422,
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  const performRequest = shouldUseNodeHttps() ? fetchWithNodeHttps : fetchWithWebFetch;

  try {
    let currentUrl = targetUrl;
    const cookieJar = new Map<string, string>();
    let upstreamRes = await performRequest(currentUrl, { ...BROWSER_HEADERS }, controller.signal);

    let redirectCount = 0;
    while (
      [301, 302, 303, 307, 308].includes(upstreamRes.status) &&
      upstreamRes.location &&
      redirectCount < MAX_REDIRECTS
    ) {
      redirectCount += 1;
      const redirected = new URL(upstreamRes.location, currentUrl);
      if (redirected.protocol !== "https:" || !ALLOWED_HOSTS.has(redirected.hostname)) {
        return jsonError("Redirecionamento para domínio não autorizado rejeitado.", 403);
      }

      mergeCookies(cookieJar, upstreamRes.setCookies);
      const cookieHeader = formatCookieHeader(cookieJar);
      const nextHeaders: Record<string, string> = {
        ...BROWSER_HEADERS,
        Referer: currentUrl,
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      };

      currentUrl = redirected.toString();
      upstreamRes = await performRequest(currentUrl, nextHeaders, controller.signal);
    }

    if (!upstreamRes.ok) {
      return jsonError(
        `SEFAZ respondeu com status ${upstreamRes.status}. Tente novamente mais tarde.`,
        502,
      );
    }

    const html = upstreamRes.body;

    if (html.includes("Request Rejected") || html.length < 500) {
      return jsonError(
        "A consulta foi rejeitada pela SEFAZ ou a nota ainda não foi autorizada.",
        422,
      );
    }

    const parsedData = parseNfceHtml(html, targetUrl);

    if (parsedData.itens.length === 0) {
      const sefazMessage = extractSefazErrorMessage(html);
      if (sefazMessage) {
        return jsonError(
          `SEFAZ-SP: ${sefazMessage}. Use o link completo do QR Code impresso no cupom fiscal.`,
          422,
        );
      }

      if (/recaptcha|hcaptcha|captcha/i.test(html)) {
        return jsonError(
          "A SEFAZ-SP exigiu verificação anti-robô (CAPTCHA) para esta consulta. Escaneie ou cole o link completo do QR Code impresso no cupom fiscal.",
          422,
        );
      }

      return jsonError("Nenhum item foi encontrado no comprovante retornado pela SEFAZ.", 422);
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: parsedData,
      }),
      {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        },
      },
    );
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      return jsonError(
        "Tempo limite excedido ao consultar a SEFAZ-SP. Tente novamente em instantes.",
        504,
      );
    }

    return jsonError("Falha inesperada ao comunicar com a SEFAZ-SP.", 502);
  } finally {
    clearTimeout(timeoutId);
  }
};
