import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import handleNfce from "../../../api/nfce";

const SAMPLE_QR_URL =
  "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=35261000000000000000652080000474581006519038|2|1|1|abc123hash";

describe("api/nfce Edge Function", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("deve responder OPTIONS com status 204 e headers CORS", async () => {
    const req = new Request("http://localhost/api/nfce", { method: "OPTIONS" });
    const res = await handleNfce(req);

    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("deve rejeitar métodos HTTP não permitidos com status 405", async () => {
    const req = new Request("http://localhost/api/nfce", { method: "DELETE" });
    const res = await handleNfce(req);

    expect(res.status).toBe(405);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("Método não permitido");
  });

  it("deve rejeitar requisição sem parâmetro url ou chave com status 400", async () => {
    const req = new Request("http://localhost/api/nfce", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await handleNfce(req);

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("obrigatório");
  });

  it("deve rejeitar entrada com URL malformada com status 400 (não 500)", async () => {
    const req = new Request("http://localhost/api/nfce", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "não-é-uma-url" }),
    });
    const res = await handleNfce(req);

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("formato inválido");
  });

  it("deve bloquear domínios não autorizados contra SSRF com status 403", async () => {
    const req = new Request("http://localhost/api/nfce", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: "https://evil-server.com/?p=35261000000000000000652080000474581006519038",
      }),
    });
    const res = await handleNfce(req);

    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("Domínio não autorizado");
  });

  it("deve rejeitar URL sem chave de acesso de 44 dígitos com status 422", async () => {
    const req = new Request("http://localhost/api/nfce", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=invalido",
      }),
    });
    const res = await handleNfce(req);

    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("44 dígitos");
  });

  it("deve rejeitar chave de 44 dígitos sem hash de QR Code com orientação clara (422)", async () => {
    const req = new Request("http://localhost/api/nfce", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chave: "3526 1260 4944 1600 4475 6520 7000 0409 9610 0074 2837" }),
    });
    const res = await handleNfce(req);

    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("QR Code");
    expect(body.error).toContain("CAPTCHA");
  });

  it("deve retornar mensagem explícita quando a SEFAZ-SP devolver erro de QR Code", async () => {
    const sefazErrHtml = `<html><body>${" ".repeat(600)}<script>$('#divErroProsseguirMaster').html('<ul><li>QR Code inválido.</li></ul>');</script></body></html>`;
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(sefazErrHtml, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }),
    );

    const req = new Request("http://localhost/api/nfce", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: SAMPLE_QR_URL }),
    });
    const res = await handleNfce(req);
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("SEFAZ-SP:");
    expect(body.error).toContain("QR Code inválido");
  });

  it("deve retornar 504 Gateway Timeout quando upstream estoura o tempo limite", async () => {
    globalThis.fetch = vi.fn().mockImplementation(() => {
      const error = new Error("The operation was aborted");
      error.name = "AbortError";
      return Promise.reject(error);
    });

    const req = new Request("http://localhost/api/nfce", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: SAMPLE_QR_URL }),
    });

    const res = await handleNfce(req);

    expect(res.status).toBe(504);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("Tempo limite excedido");
  });

  it("deve bloquear redirecionamentos upstream para domínios não autorizados com 403", async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data" },
      }),
    );

    const req = new Request("http://localhost/api/nfce", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: SAMPLE_QR_URL }),
    });

    const res = await handleNfce(req);

    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("Redirecionamento para domínio não autorizado");
  });

  it("deve processar com sucesso a resposta válida da SEFAZ com status 200", async () => {
    const validHtml = `
      <html>
        <body>
          <div class="txtTopo">SUPERMERCADO TESTE</div>
          <table id="tabResult">
            <tr id="Item + 1">
              <td>
                <span class="txtTit">CAFE EM PO 500G</span>
                <span class="RCod">123</span>
                <span class="Rqtd">Qtde.: 1</span>
                <span class="RUN">UN: UN</span>
                <span class="RvlUnit">Vl. Unit.: 18,90</span>
              </td>
              <td><span class="valor">18,90</span></td>
            </tr>
          </table>
          <span class="totalNumb">18,90</span>
        </body>
      </html>
    `;

    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(validHtml, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }),
    );

    const req = new Request("http://localhost/api/nfce", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: SAMPLE_QR_URL }),
    });

    const res = await handleNfce(req);

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { emitente: string; itens: unknown[] } };
    expect(body.success).toBe(true);
    expect(body.data.emitente).toBe("SUPERMERCADO TESTE");
    expect(body.data.itens).toHaveLength(1);
  });

  it("deve retornar 422 quando a SEFAZ retornar Request Rejected do WAF", async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response("<html><head><title>Request Rejected</title></head><body>The requested URL was rejected.</body></html>", {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }),
    );

    const req = new Request("http://localhost/api/nfce", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: SAMPLE_QR_URL }),
    });

    const res = await handleNfce(req);

    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("rejeitada pela SEFAZ");
  });

  it("deve seguir redirecionamento autorizado na SEFAZ-SP preservando cookies de sessão", async () => {
    const validHtml = `
      <html>
        <body>
          <div class="txtTopo">SUPERMERCADO REDIRECT</div>
          <table id="tabResult">
            <tr id="Item + 1">
              <td>
                <span class="txtTit">ARROZ BRANCO 5KG</span>
                <span class="RCod">456</span>
                <span class="Rqtd">Qtde.: 1</span>
                <span class="RUN">UN: PC</span>
                <span class="RvlUnit">Vl. Unit.: 24,50</span>
              </td>
              <td><span class="valor">24,50</span></td>
            </tr>
          </table>
          <span class="totalNumb">24,50</span>
        </body>
      </html>
    `;

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: {
            location: "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaPublica.aspx",
            "set-cookie": "ASP.NET_SessionId=abc123; path=/; HttpOnly",
          },
        }),
      )
      .mockResolvedValueOnce(
        new Response(validHtml, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }),
      );
    globalThis.fetch = fetchMock;

    const req = new Request("http://localhost/api/nfce", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: SAMPLE_QR_URL }),
    });

    const res = await handleNfce(req);

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondCallInit = fetchMock.mock.calls[1]?.[1] as { headers?: Record<string, string> };
    expect(secondCallInit?.headers?.Cookie).toContain("ASP.NET_SessionId=abc123");
  });

  it("deve rejeitar imediatamente fetchWithNodeHttps quando o AbortSignal já estiver abortado", async () => {
    const { fetchWithNodeHttps } = await import("../../../api/nfce");
    const controller = new AbortController();
    controller.abort();

    await expect(
      fetchWithNodeHttps(
        "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaPublica.aspx",
        {},
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("deve decodificar resposta gzip e extrair cookies/location via fetchWithNodeHttps", async () => {
    const { fetchWithNodeHttps } = await import("../../../api/nfce");
    const gzipBytes = new Uint8Array([
      31, 139, 8, 0, 0, 0, 0, 0, 0, 3, 179, 201, 40, 201, 205, 177, 179, 73, 202,
      79, 169, 180, 243, 203, 47, 73, 84, 240, 247, 182, 209, 7, 243, 108, 244,
      193, 82, 0, 95, 26, 198, 160, 33, 0, 0, 0,
    ]);

    const mockHttps = {
      request: (
        _url: string,
        _options: { method: string; headers: Record<string, string>; signal?: AbortSignal },
        callback: (res: {
          statusCode?: number;
          headers: Record<string, string | string[] | undefined>;
          on: (event: string, listener: (chunk?: Uint8Array | Error) => void) => void;
        }) => void,
      ) => {
        const reqListeners: Record<string, (err: Error) => void> = {};
        return {
          on: (event: string, listener: (err: Error) => void) => {
            reqListeners[event] = listener;
          },
          destroy: (err?: Error) => {
            if (err && reqListeners.error) reqListeners.error(err);
          },
          end: () => {
            const resListeners: Record<string, (chunk?: Uint8Array | Error) => void> = {};
            callback({
              statusCode: 302,
              headers: {
                location: "/NFCeConsultaPublica/Paginas/ConsultaPublica.aspx",
                "set-cookie": ["ASP.NET_SessionId=xyz789; path=/; HttpOnly"],
                "content-encoding": "gzip",
                "content-type": "text/html; charset=utf-8",
              },
              on: (event, listener) => {
                resListeners[event] = listener;
              },
            });
            resListeners.data?.(gzipBytes);
            resListeners.end?.();
          },
        };
      },
    };

    const controller = new AbortController();
    const result = await fetchWithNodeHttps(
      "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaPublica.aspx",
      { Accept: "text/html" },
      controller.signal,
      mockHttps,
    );

    expect(result.status).toBe(302);
    expect(result.location).toBe("/NFCeConsultaPublica/Paginas/ConsultaPublica.aspx");
    expect(result.setCookies).toEqual(["ASP.NET_SessionId=xyz789; path=/; HttpOnly"]);
    expect(result.body).toBe("<html><body>Nota OK</body></html>");
  });

  it("deve rejeitar fetchWithNodeHttps quando abortado após o início da requisição", async () => {
    const { fetchWithNodeHttps } = await import("../../../api/nfce");
    const mockHttps = {
      request: (
        _url: string,
        options: { method: string; headers: Record<string, string>; signal?: AbortSignal },
      ) => {
        const reqListeners: Record<string, (err: Error) => void> = {};
        options.signal?.addEventListener("abort", () => {
          const abortErr = new Error("The operation was aborted");
          abortErr.name = "AbortError";
          reqListeners.error?.(abortErr);
        });
        return {
          on: (event: string, listener: (err: Error) => void) => {
            reqListeners[event] = listener;
          },
          destroy: () => {},
          end: () => {},
        };
      },
    };

    const controller = new AbortController();
    const pending = fetchWithNodeHttps(
      "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaPublica.aspx",
      {},
      controller.signal,
      mockHttps,
    );

    setTimeout(() => controller.abort(), 5);
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });

  it("deve encerrar após atingir o limite máximo de redirecionamentos (4º redirect)", async () => {
    const redirectResponse = () =>
      new Response(null, {
        status: 302,
        headers: {
          location: "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaPublica.aspx",
        },
      });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(redirectResponse())
      .mockResolvedValueOnce(redirectResponse())
      .mockResolvedValueOnce(redirectResponse())
      .mockResolvedValueOnce(redirectResponse());
    globalThis.fetch = fetchMock;

    const req = new Request("http://localhost/api/nfce", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: SAMPLE_QR_URL }),
    });

    const res = await handleNfce(req);
    expect(res.status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
