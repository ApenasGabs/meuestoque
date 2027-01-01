import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handleSupercook, { clearSupercookCacheForTests } from "../../../api/supercook";
import { registerServerLogSink, type ServerLogEntry } from "../../lib/serverLogger";

describe("api/supercook Edge/Node proxy", () => {
  const originalFetch = globalThis.fetch;
  let capturedLogs: ServerLogEntry[] = [];

  beforeEach(() => {
    clearSupercookCacheForTests();
    vi.restoreAllMocks();
    capturedLogs = [];
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    registerServerLogSink((entry) => {
      capturedLogs.push(entry);
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    clearSupercookCacheForTests();
    registerServerLogSink(null);
    vi.restoreAllMocks();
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

    const cached = await handleSupercook(
      new Request("http://localhost/api/supercook?path=/dyn/voice_input&lang=pt&q=arroz%20ovo", {
        method: "GET",
      }),
    );
    expect(cached.status).toBe(200);
    expect(cached.headers.get("X-Supercook-Cache")).toBe("HIT");
    expect(fetchMock).toHaveBeenCalledTimes(1);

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

    const detailsRes = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/details?rid=abc&lang=pt"),
    );
    expect(detailsRes.status).toBe(200);
    const autocRes = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/iautoc?term=arr&lang=pt"),
    );
    expect(autocRes.status).toBe(200);
  });

  it("returns 504 on upstream timeout without retrying or leaking internal details and logs structured error", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => {
      const err = new Error("Aborted connecting to 10.0.0.1");
      err.name = "AbortError";
      throw err;
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/details?rid=123&lang=pt"),
    );
    expect(res.status).toBe(504);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("Tempo limite excedido");
    expect(body.error).not.toContain("10.0.0.1");

    expect(capturedLogs).toHaveLength(1);
    expect(capturedLogs[0]).toMatchObject({
      level: "error",
      context: "supercook.upstream",
      errorCode: "timeout",
      metadata: {
        method: "GET",
        targetPath: "/dyn/details",
        upstreamStatus: null,
        status: 504,
        attempts: 1,
        staleFallback: false,
      },
    });
  });

  it("retries transient GET failures once and succeeds when the retry returns 200", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ingredients: ["ovo"] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await handleSupercook(
      new Request("http://localhost/api/supercook?path=/dyn/voice_input&q=ovo&lang=pt"),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Supercook-Cache")).toBe("MISS");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(capturedLogs).toHaveLength(0);
    const payload = (await res.json()) as { ingredients: string[] };
    expect(payload.ingredients).toEqual(["ovo"]);
  });

  it("retries transient GET network error once and succeeds when the retry returns 200", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("ECONNRESET"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ name: "arroz" }]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/iautoc?term=arr&lang=pt"),
    );
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(capturedLogs).toHaveLength(0);
  });

  it("returns 502 after exhausting GET retry on upstream HTTP error or network error and logs sanitized metadata", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("Internal upstream stacktrace", { status: 500 }))
      .mockResolvedValueOnce(new Response("Upstream still failing", { status: 503 }))
      .mockRejectedValueOnce(new Error("ECONNREFUSED d1.supercook.com Bearer secret-tok"))
      .mockRejectedValueOnce(new Error("ECONNREFUSED d1.supercook.com"));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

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

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(capturedLogs).toHaveLength(2);
    expect(capturedLogs[0]).toMatchObject({
      level: "error",
      context: "supercook.upstream",
      errorCode: "upstream_503",
      metadata: {
        method: "GET",
        targetPath: "/dyn/iautoc",
        upstreamStatus: 503,
        status: 502,
        attempts: 2,
        staleFallback: false,
      },
    });
    expect(capturedLogs[1]).toMatchObject({
      level: "error",
      context: "supercook.upstream",
      errorCode: "network_error",
      metadata: {
        method: "GET",
        targetPath: "/dyn/iautoc",
        upstreamStatus: null,
        status: 502,
        attempts: 2,
        staleFallback: false,
      },
    });
  });

  it("does not retry non-transient 4xx on GET or errors on POST", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("Not Found", { status: 404 }))
      .mockResolvedValueOnce(new Response("Upstream 502", { status: 502 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const get404 = await handleSupercook(
      new Request("http://localhost/api/supercook?path=/dyn/details&rid=missing&lang=pt"),
    );
    expect(get404.status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(capturedLogs[0]).toMatchObject({
      level: "error",
      errorCode: "upstream_404",
      metadata: {
        method: "GET",
        targetPath: "/dyn/details",
        upstreamStatus: 404,
        status: 502,
        attempts: 1,
      },
    });

    const post502 = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/results", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "kitchen=arroz&lang=pt",
      }),
    );
    expect(post502.status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(capturedLogs[1]).toMatchObject({
      level: "error",
      errorCode: "upstream_502",
      metadata: {
        method: "POST",
        targetPath: "/dyn/results",
        upstreamStatus: 502,
        status: 502,
        attempts: 1,
      },
    });
  });

  it("serves stale cached response as fallback when upstream fails within stale window and evicts after stale TTL", async () => {
    let fakeNow = 1_700_000_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => fakeNow);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ingredients: ["arroz", "feijao"] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(new Response("Rate Limited", { status: 429 }))
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ingredients: ["arroz", "feijao", "alho"] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockRejectedValueOnce(new Error("ECONNREFUSED"))
      .mockRejectedValueOnce(new Error("ECONNREFUSED"));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const reqUrl = "http://localhost/api/supercook?path=/dyn/voice_input&q=arroz,feijao&lang=pt";

    // t=0: populates cache
    const initial = await handleSupercook(new Request(reqUrl));
    expect(initial.status).toBe(200);
    expect(initial.headers.get("X-Supercook-Cache")).toBe("MISS");

    // t=+25m: fresh TTL (20m) expired, inside stale window (60m) -> upstream fails after retry -> serves STALE
    fakeNow += 25 * 60 * 1000;
    const staleRes = await handleSupercook(new Request(reqUrl));
    expect(staleRes.status).toBe(200);
    expect(staleRes.headers.get("X-Supercook-Cache")).toBe("STALE");
    expect((await staleRes.json()) as { ingredients: string[] }).toEqual({
      ingredients: ["arroz", "feijao"],
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(capturedLogs).toHaveLength(1);
    expect(capturedLogs[0]).toMatchObject({
      level: "warn",
      context: "supercook.upstream",
      errorCode: "upstream_502",
      metadata: {
        method: "GET",
        targetPath: "/dyn/voice_input",
        upstreamStatus: 502,
        status: 200,
        attempts: 2,
        staleFallback: true,
      },
    });

    // t=+26m: upstream recovers -> refreshes cache with MISS
    fakeNow += 60 * 1000;
    const revalidated = await handleSupercook(new Request(reqUrl));
    expect(revalidated.status).toBe(200);
    expect(revalidated.headers.get("X-Supercook-Cache")).toBe("MISS");
    expect((await revalidated.json()) as { ingredients: string[] }).toEqual({
      ingredients: ["arroz", "feijao", "alho"],
    });

    // t=+120m beyond revalidated timestamp: stale TTL (20m + 60m = 80m) expired -> returns 502
    fakeNow += 90 * 60 * 1000;
    const expiredRes = await handleSupercook(new Request(reqUrl));
    expect(expiredRes.status).toBe(502);
    expect(capturedLogs).toHaveLength(2);
    expect(capturedLogs[1]).toMatchObject({
      level: "error",
      errorCode: "network_error",
      metadata: {
        targetPath: "/dyn/voice_input",
        status: 502,
        attempts: 2,
        staleFallback: false,
      },
    });
  });

  it("coalesces concurrent identical POST /dyn/results requests via single-flight deduplication", async () => {
    let releaseUpstream: () => void = () => {};
    const upstreamGate = new Promise<void>((resolve) => {
      releaseUpstream = resolve;
    });

    const fetchMock = vi.fn().mockImplementation(async () => {
      await upstreamGate;
      return new Response(JSON.stringify({ possibilities: 10, results: [{ id: "r1", title: "Arroz" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const makeReq = () =>
      new Request("http://localhost/api/supercook/dyn/results", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "kitchen=arroz,ovo&lang=pt&focus=",
      });

    const pending = Promise.all([
      handleSupercook(makeReq()),
      handleSupercook(makeReq()),
      handleSupercook(makeReq()),
      handleSupercook(makeReq()),
    ]);

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    releaseUpstream();

    const responses = await pending;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(responses[0].headers.get("X-Supercook-Cache")).toBe("MISS");
    expect(responses.slice(1).map((r) => r.headers.get("X-Supercook-Cache"))).toEqual([
      "HIT",
      "HIT",
      "HIT",
    ]);

    const bodies = await Promise.all(
      responses.map((r) => r.json() as Promise<{ possibilities: number }>),
    );
    expect(bodies.every((b) => b.possibilities === 10)).toBe(true);
  });

  it("retries POST /dyn/results on HTTP 429 respecting Retry-After and succeeds", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("Too Many Requests", {
          status: 429,
          headers: { "Retry-After": "0.02" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ possibilities: 42, results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/results", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "kitchen=arroz,feijao&lang=pt&focus=feijao",
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("X-Supercook-Cache")).toBe("MISS");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(capturedLogs).toHaveLength(0);
    const body = (await res.json()) as { possibilities: number };
    expect(body.possibilities).toBe(42);
  });

  it("returns controlled 429 (not 502) after exhausting retries on POST /dyn/results and respects large Retry-After", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("Rate limit", { status: 429, headers: { "Retry-After": "0.01" } }))
      .mockResolvedValueOnce(new Response("Rate limit", { status: 429, headers: { "Retry-After": "0.01" } }))
      .mockResolvedValueOnce(new Response("Rate limit", { status: 429, headers: { "Retry-After": "0.01" } }))
      .mockResolvedValueOnce(new Response("Long cooldown", { status: 429, headers: { "Retry-After": "60" } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const resExhausted = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/results", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "kitchen=ovo&lang=pt",
      }),
    );
    expect(resExhausted.status).toBe(429);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const exhaustedBody = (await resExhausted.json()) as { error: string };
    expect(exhaustedBody.error).toContain("Aguarde alguns instantes");

    // Retry-After > MAX_RETRY_AFTER_MS (60s) should abort retry immediately without blocking
    const resLongCooldown = await handleSupercook(
      new Request("http://localhost/api/supercook/dyn/results", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "kitchen=leite&lang=pt",
      }),
    );
    expect(resLongCooldown.status).toBe(429);
    expect(resLongCooldown.headers.get("Retry-After")).toBe("60");
    expect(fetchMock).toHaveBeenCalledTimes(4);

    expect(capturedLogs).toHaveLength(2);
    expect(capturedLogs[0]).toMatchObject({
      level: "error",
      context: "supercook.upstream",
      errorCode: "upstream_429",
      metadata: {
        method: "POST",
        targetPath: "/dyn/results",
        upstreamStatus: 429,
        status: 429,
        attempts: 3,
        staleFallback: false,
      },
    });
    expect(capturedLogs[1]).toMatchObject({
      level: "error",
      context: "supercook.upstream",
      errorCode: "upstream_429",
      metadata: {
        method: "POST",
        targetPath: "/dyn/results",
        upstreamStatus: 429,
        status: 429,
        attempts: 1,
        staleFallback: false,
      },
    });
  });

  it("serves stale cache on POST /dyn/results when upstream returns 429 after stale TTL transition", async () => {
    let fakeNow = 1_700_000_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => fakeNow);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ possibilities: 5, results: [{ id: "cached-r1", title: "Omelete" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response("Rate limit", { status: 429, headers: { "Retry-After": "30" } }),
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const makeReq = () =>
      new Request("http://localhost/api/supercook/dyn/results", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "kitchen=ovos&lang=pt",
      });

    const initial = await handleSupercook(makeReq());
    expect(initial.status).toBe(200);
    expect(initial.headers.get("X-Supercook-Cache")).toBe("MISS");

    fakeNow += 25 * 60 * 1000;
    const stale = await handleSupercook(makeReq());
    expect(stale.status).toBe(200);
    expect(stale.headers.get("X-Supercook-Cache")).toBe("STALE");
    expect(capturedLogs).toHaveLength(1);
    expect(capturedLogs[0]).toMatchObject({
      level: "warn",
      errorCode: "upstream_429",
      metadata: {
        method: "POST",
        targetPath: "/dyn/results",
        upstreamStatus: 429,
        status: 200,
        attempts: 1,
        staleFallback: true,
      },
    });
  });
});
