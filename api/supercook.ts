import { logServerEvent } from "../src/lib/serverLogger";

export const config = {
  runtime: "edge",
};

const SUPERCOOK_UPSTREAM_ORIGIN = "https://d1.supercook.com";
const ALLOWED_SUPERCOOK_PATHS = new Set<string>([
  "/dyn/results",
  "/dyn/details",
  "/dyn/iautoc",
  "/dyn/voice_input",
]);

const UPSTREAM_TIMEOUT_MS = 7000;
const RETRY_DELAY_MS = 150;
const CACHE_TTL_MS = 20 * 60 * 1000;
const CACHE_STALE_TTL_MS = 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;
const MAX_REQUEST_BODY_BYTES = 64 * 1024;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const CACHE_CONTROL_HEADER = "public, s-maxage=1200, stale-while-revalidate=600";
const STALE_CACHE_CONTROL_HEADER = "public, s-maxage=60, stale-while-revalidate=300";

interface CachedProxyEntry {
  body: string;
  contentType: string;
  expiresAt: number;
  staleExpiresAt: number;
}

interface CacheLookupResult {
  entry: CachedProxyEntry;
  isStale: boolean;
}

interface UpstreamFailure {
  responseStatus: 502 | 504;
  upstreamStatus?: number;
  error?: unknown;
  isTimeout: boolean;
  attempts: number;
}

const responseCache = new Map<string, CachedProxyEntry>();

/**
 * Clears the in-memory SuperCook proxy cache (intended for unit tests).
 */
export const clearSupercookCacheForTests = (): void => {
  responseCache.clear();
};

const jsonError = (error: string, status: number): Response => {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
    },
  });
};

const resolveTargetPath = (url: URL): string | null => {
  const pathParam = url.searchParams.get("path");
  let rawPath = "";

  if (pathParam !== null) {
    rawPath = pathParam.trim();
  } else {
    rawPath = url.pathname.replace(/^\/api\/supercook/, "");
  }

  if (!rawPath) {
    return null;
  }

  return rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
};

const buildSortedQueryString = (url: URL): string => {
  const params = new URLSearchParams(url.searchParams);
  params.delete("path");
  const entries = Array.from(params.entries()).sort(([keyA, valA], [keyB, valB]) => {
    if (keyA !== keyB) return keyA.localeCompare(keyB);
    return valA.localeCompare(valB);
  });
  if (entries.length === 0) {
    return "";
  }
  const sorted = new URLSearchParams(entries);
  return `?${sorted.toString()}`;
};

const lookupCachedEntry = (cacheKey: string, now: number): CacheLookupResult | null => {
  const cached = responseCache.get(cacheKey);
  if (!cached) {
    return null;
  }
  if (now < cached.expiresAt) {
    return { entry: cached, isStale: false };
  }
  if (now < cached.staleExpiresAt) {
    return { entry: cached, isStale: true };
  }
  responseCache.delete(cacheKey);
  return null;
};

const setCachedEntry = (cacheKey: string, entry: CachedProxyEntry, now: number): void => {
  responseCache.delete(cacheKey);
  if (responseCache.size >= CACHE_MAX_ENTRIES) {
    for (const [key, existing] of responseCache.entries()) {
      if (now >= existing.staleExpiresAt) {
        responseCache.delete(key);
      }
    }
  }
  if (responseCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (typeof oldestKey === "string") {
      responseCache.delete(oldestKey);
    }
  }
  responseCache.set(cacheKey, entry);
};

const isTransientUpstreamStatus = (status: number): boolean => {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
};

const isTimeoutError = (err: unknown): boolean => {
  return err instanceof Error && err.name === "AbortError";
};

const sleep = (ms: number): Promise<void> => {
  return new Promise((resolve) => setTimeout(resolve, ms));
};

const cancelResponseBodySafely = async (res: Response): Promise<void> => {
  try {
    if (res.body && typeof res.body.cancel === "function") {
      await res.body.cancel();
    }
  } catch {
    // Ignore stream cancellation errors when discarding upstream error bodies
  }
};

/**
 * Proxy HTTP server-side para endpoints read-only do SuperCook.
 * Aplica allowlist estrita de paths (`/dyn/results`, `/dyn/details`, `/dyn/iautoc`, `/dyn/voice_input`),
 * timeout curto de 7s, retry único em falhas transitórias para GET, cache em memória com
 * stale-while-revalidate fallback, log estruturado sanitizado de falhas upstream e erros 502/504.
 *
 * @param req - Requisição HTTP recebida em `/api/supercook`
 * @returns Resposta JSON do serviço de receitas ou erro padronizado
 */
export default async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: CORS_HEADERS,
    });
  }

  if (req.method !== "GET" && req.method !== "POST") {
    return jsonError("Método não permitido (use GET ou POST).", 405);
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(req.url);
  } catch {
    return jsonError("URL da requisição inválida.", 400);
  }

  const targetPath = resolveTargetPath(parsedUrl);
  if (!targetPath) {
    return jsonError("Parâmetro 'path' do endpoint de receitas é obrigatório.", 400);
  }

  if (
    targetPath.includes("..") ||
    targetPath.includes("//") ||
    targetPath.includes("\\") ||
    !ALLOWED_SUPERCOOK_PATHS.has(targetPath)
  ) {
    return jsonError("Endpoint de receitas não permitido.", 403);
  }

  const queryString = buildSortedQueryString(parsedUrl);
  const targetUrl = new URL(`${targetPath}${queryString}`, SUPERCOOK_UPSTREAM_ORIGIN);
  if (targetUrl.origin !== SUPERCOOK_UPSTREAM_ORIGIN || !ALLOWED_SUPERCOOK_PATHS.has(targetUrl.pathname)) {
    return jsonError("Endpoint de receitas não permitido.", 403);
  }

  let bodyText = "";
  if (req.method === "POST") {
    try {
      bodyText = await req.text();
    } catch {
      return jsonError("Corpo da requisição inválido.", 400);
    }
    if (new TextEncoder().encode(bodyText).byteLength > MAX_REQUEST_BODY_BYTES) {
      return jsonError("Corpo da requisição excede o limite permitido.", 413);
    }
  }

  const cacheKey = `${req.method}:${targetPath}${queryString}::${bodyText}`;
  const now = Date.now();
  const cacheLookup = lookupCachedEntry(cacheKey, now);
  if (cacheLookup && !cacheLookup.isStale) {
    return new Response(cacheLookup.entry.body, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": cacheLookup.entry.contentType,
        "Cache-Control": CACHE_CONTROL_HEADER,
        "X-Supercook-Cache": "HIT",
      },
    });
  }

  const staleEntry = cacheLookup?.isStale ? cacheLookup.entry : null;
  const requestContentType = req.headers.get("Content-Type") || "application/x-www-form-urlencoded";
  const upstreamHeaders: Record<string, string> = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
    Origin: "https://www.supercook.com",
    Referer: "https://www.supercook.com/",
    ...(req.method === "POST" ? { "Content-Type": requestContentType } : {}),
  };

  const maxAttempts = req.method === "GET" ? 2 : 1;
  let lastFailure: UpstreamFailure | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    try {
      const upstreamRes = await fetch(targetUrl.toString(), {
        method: req.method,
        headers: upstreamHeaders,
        ...(req.method === "POST" ? { body: bodyText } : {}),
        signal: controller.signal,
      });

      if (upstreamRes.ok) {
        const responseText = await upstreamRes.text();
        const contentType = upstreamRes.headers.get("Content-Type") ?? "application/json; charset=utf-8";
        const completedAt = Date.now();

        setCachedEntry(
          cacheKey,
          {
            body: responseText,
            contentType,
            expiresAt: completedAt + CACHE_TTL_MS,
            staleExpiresAt: completedAt + CACHE_TTL_MS + CACHE_STALE_TTL_MS,
          },
          completedAt,
        );

        return new Response(responseText, {
          status: 200,
          headers: {
            ...CORS_HEADERS,
            "Content-Type": contentType,
            "Cache-Control": CACHE_CONTROL_HEADER,
            "X-Supercook-Cache": "MISS",
          },
        });
      }

      await cancelResponseBodySafely(upstreamRes);
      lastFailure = {
        responseStatus: 502,
        upstreamStatus: upstreamRes.status,
        isTimeout: false,
        attempts: attempt,
      };

      if (attempt < maxAttempts && isTransientUpstreamStatus(upstreamRes.status)) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      break;
    } catch (err: unknown) {
      const timedOut = isTimeoutError(err);
      lastFailure = {
        responseStatus: timedOut ? 504 : 502,
        error: err,
        isTimeout: timedOut,
        attempts: attempt,
      };

      if (!timedOut && attempt < maxAttempts) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      break;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  const failure: UpstreamFailure = lastFailure ?? {
    responseStatus: 502,
    isTimeout: false,
    attempts: maxAttempts,
  };
  const errorCode =
    failure.upstreamStatus !== undefined
      ? `upstream_${failure.upstreamStatus}`
      : failure.isTimeout
        ? "timeout"
        : "network_error";

  if (staleEntry) {
    logServerEvent(
      "warn",
      "supercook.upstream",
      `SuperCook upstream failed on ${req.method} ${targetPath}; serving stale cache`,
      {
        errorCode,
        ...(failure.error !== undefined ? { error: failure.error } : {}),
        metadata: {
          method: req.method,
          targetPath,
          upstreamStatus: failure.upstreamStatus ?? null,
          status: 200,
          attempts: failure.attempts,
          staleFallback: true,
        },
      },
    );

    return new Response(staleEntry.body, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": staleEntry.contentType,
        "Cache-Control": STALE_CACHE_CONTROL_HEADER,
        "X-Supercook-Cache": "STALE",
      },
    });
  }

  logServerEvent(
    "error",
    "supercook.upstream",
    `SuperCook upstream failed on ${req.method} ${targetPath} with HTTP ${failure.responseStatus}`,
    {
      errorCode,
      ...(failure.error !== undefined ? { error: failure.error } : {}),
      metadata: {
        method: req.method,
        targetPath,
        upstreamStatus: failure.upstreamStatus ?? null,
        status: failure.responseStatus,
        attempts: failure.attempts,
        staleFallback: false,
      },
    },
  );

  if (failure.responseStatus === 504) {
    return jsonError(
      "Tempo limite excedido ao consultar o serviço de receitas. Tente novamente em instantes.",
      504,
    );
  }

  return jsonError(
    "Serviço de receitas temporariamente indisponível. Tente novamente em instantes.",
    502,
  );
};
