import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handleSupercook, { clearSupercookCacheForTests } from "../../../api/supercook";

describe("api/supercook Edge/Node proxy", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    clearSupercookCacheForTests();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    clearSupercookCacheForTests();
  });

  it("responds OPTIONS with 204 and CORS headers", async () => {
    const req = new Request("http://localhost/api/supercook/dyn/results", { method: "OPTIONS" });
    const res = await handleSupercook(req);
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("rejects unsupported HTTP methods with 405", async () => {
    const req = new Request("http://localhost/api/supercook/dyn/results", { method: "DELETE" });
    const res = await handleSupercook(req);
    expect(res.status).toBe(405);
  });

  it("returns 400 when target path is missing", async () => {
    const req = new Request("http://localhost/api/supercook", { method: "GET" });
    const res = await handleSupercook(req);
    expect(res.status).toBe(400);
  });

  it("blocks non-allowlisted endpoints and path traversal with 403", async () => {
    const blockedUrls = [
      "http://localhost/api/supercook/dyn/login",
      "http://localhost/api/supercook?path=/dyn/user_profile",
      "http://localhost/api/supercook?path=/dyn/results/../admin",
      "http://localhost/api/supercook?path=//evil.com/dyn/results",
    ];

    for (const url of blockedUrls) {
      const res = await handleSupercook(new Request(url, { method: "GET" }));
      expect(res.status, `expected 403 for ${url}`).toBe(403);
    }
  });

  it("proxies all 4 allowlisted paths and caches responses in memory + HTTP headers", async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const urlStr = String(input);
      return new Response(JSON.stringify({ ok: true, target: urlStr }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const first = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/voice_input?q=arroz%20ovo&lang=pt", {
        method: "GET",
      }),
    );
    expect(first.status).toBe(200);
    expect(first.headers.get("X-Supercook-Cache")).toBe("MISS");
    expect(first.headers.get("Cache-Control")).toContain("s-maxage=1200");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://d1.supercook.com/dyn/voice_input?lang=pt&q=arroz+ovo",
    );

    // Same query params in reverse order via ?path= hits the same cache entry
    const cached = await handleSupercook(
      new Request("http://localhost/api/supercook?path=/dyn/voice_input&lang=pt&q=arroz%20ovo", {
        method: "GET",
      }),
    );
    expect(cached.status).toBe(200);
    expect(cached.headers.get("X-Supercook-Cache")).toBe("HIT");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // POST /dyn/results also works and forwards form body
    const postRes = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/results", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "kitchen=arroz,ovo&lang=pt",
      }),
    );
    expect(postRes.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toBe("https://d1.supercook.com/dyn/results");

    // /dyn/details and /dyn/iautoc are allowlisted
    const detailsRes = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/details?rid=abc&lang=pt"),
    );
    expect(detailsRes.status).toBe(200);
    const autocRes = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/iautoc?term=arr&lang=pt"),
    );
    expect(autocRes.status).toBe(200);
  });

  it("returns 504 on upstream timeout without leaking internal details", async () => {
    globalThis.fetch = vi.fn().mockImplementation(async () => {
      const err = new Error("Aborted connecting to 10.0.0.1");
      err.name = "AbortError";
      throw err;
    }) as unknown as typeof fetch;

    const res = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/details?rid=123&lang=pt"),
    );
    expect(res.status).toBe(504);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("Tempo limite excedido");
    expect(body.error).not.toContain("10.0.0.1");
  });

  it("returns 502 on upstream HTTP error or network error without leaking internal details", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("Internal upstream stacktrace", { status: 500 }))
      .mockRejectedValueOnce(new Error("ECONNREFUSED d1.supercook.com")) as unknown as typeof fetch;

    const res1 = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/iautoc?term=ovo&lang=pt"),
    );
    expect(res1.status).toBe(502);
    const body1 = (await res1.json()) as { error: string };
    expect(body1.error).toContain("temporariamente indisponível");
    expect(body1.error).not.toContain("stacktrace");

    const res2 = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/iautoc?term=leite&lang=pt"),
    );
    expect(res2.status).toBe(502);
    const body2 = (await res2.json()) as { error: string };
    expect(body2.error).not.toContain("ECONNREFUSED");
    expect(body2.error).not.toContain("d1.supercook.com");
  });
});
