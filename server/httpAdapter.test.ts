// @vitest-environment node
import { EventEmitter } from "node:events";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  PayloadTooLargeError,
  pipeFileStreamSafely,
  sendPayloadTooLargeResponse,
  sendWebResponse,
  toWebRequest,
} from "./httpAdapter";

const listenServer = async (
  handler: http.RequestListener,
): Promise<{ server: http.Server; port: number }> => {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  return { server, port: address.port };
};

describe("server/httpAdapter", () => {
  it("streams SSE chunks incrementally and cancels upstream ReadableStream on client disconnect", async () => {
    let streamCancelled = false;
    let intervalId: ReturnType<typeof setInterval> | undefined;

    const { server, port } = await listenServer(async (req, res) => {
      const handle = await toWebRequest(req, res);
      const stream = new ReadableStream<Uint8Array>({
        start: (controller) => {
          const encoder = new TextEncoder();
          controller.enqueue(encoder.encode("event: message\ndata: {\"ok\":1}\n\n"));
          intervalId = setInterval(() => {
            try {
              controller.enqueue(encoder.encode(": keepalive\n\n"));
            } catch {
              // ignore after close
            }
          }, 25);
        },
        cancel: () => {
          streamCancelled = true;
          if (intervalId !== undefined) {
            clearInterval(intervalId);
          }
        },
      });

      const webRes = new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
      try {
        await sendWebResponse(res, webRes);
      } finally {
        handle.cleanup();
      }
    });

    try {
      const ac = new AbortController();
      const response = await fetch(`http://127.0.0.1:${port}/api/mcp`, {
        signal: ac.signal,
      });
      expect(response.status).toBe(200);
      const reader = response.body?.getReader();
      expect(reader).toBeDefined();

      const firstChunk = await reader!.read();
      const decoded = new TextDecoder().decode(firstChunk.value);
      expect(decoded).toContain('"ok":1');

      ac.abort();
      try {
        await reader?.cancel();
      } catch (err: unknown) {
        expect(err).toBeInstanceOf(Error);
      }

      await new Promise((r) => setTimeout(r, 80));
      expect(streamCancelled).toBe(true);
    } finally {
      if (intervalId !== undefined) {
        clearInterval(intervalId);
      }
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("propagates premature client disconnect to webReq.signal", async () => {
    let signalAborted = false;
    let resolveDone: (() => void) | undefined;
    const done = new Promise<void>((resolve) => {
      resolveDone = resolve;
    });

    const { server, port } = await listenServer(async (req, res) => {
      const handle = await toWebRequest(req, res);
      handle.request.signal.addEventListener(
        "abort",
        () => {
          signalAborted = true;
          resolveDone?.();
        },
        { once: true },
      );

      // Keep response open until abort fires
      await Promise.race([done, new Promise((r) => setTimeout(r, 1000))]);
      handle.cleanup();
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    });

    try {
      const ac = new AbortController();
      let fetchError: unknown = null;
      const fetchPromise = fetch(`http://127.0.0.1:${port}/api/mcp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
        signal: ac.signal,
      }).catch((err: unknown) => {
        fetchError = err;
      });

      await new Promise((r) => setTimeout(r, 30));
      ac.abort();
      await fetchPromise;
      await Promise.race([done, new Promise((r) => setTimeout(r, 500))]);

      expect(signalAborted).toBe(true);
      expect(fetchError).toBeInstanceOf(Error);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("rejects request bodies exceeding maxBodyBytes with PayloadTooLargeError", async () => {
    let caughtError: unknown = null;

    const { server, port } = await listenServer(async (req, res) => {
      try {
        await toWebRequest(req, res, 64);
        res.statusCode = 200;
        res.end("ok");
      } catch (err) {
        caughtError = err;
        if (err instanceof PayloadTooLargeError) {
          sendPayloadTooLargeResponse(req, res);
        } else {
          res.statusCode = 500;
          res.end("unexpected error");
        }
      }
    });

    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/mcp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "x".repeat(256),
      });
      expect(res.status).toBe(413);
      expect(await res.json()).toEqual({ error: "Payload too large" });
      expect(caughtError).toBeInstanceOf(PayloadTooLargeError);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("delivers HTTP 413 for chunked streaming bodies without Content-Length exceeding maxBodyBytes", async () => {
    let caughtError: unknown = null;

    const { server, port } = await listenServer(async (req, res) => {
      try {
        await toWebRequest(req, res, 64);
        res.statusCode = 200;
        res.end("ok");
      } catch (err) {
        caughtError = err;
        if (err instanceof PayloadTooLargeError) {
          sendPayloadTooLargeResponse(req, res);
        } else {
          res.statusCode = 500;
          res.end("unexpected error");
        }
      }
    });

    try {
      const bodyStream = new ReadableStream<Uint8Array>({
        start: async (controller) => {
          const encoder = new TextEncoder();
          for (let i = 0; i < 8; i += 1) {
            controller.enqueue(encoder.encode("y".repeat(32)));
            await new Promise((r) => setTimeout(r, 2));
          }
          controller.close();
        },
      });

      const res = await fetch(`http://127.0.0.1:${port}/api/mcp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: bodyStream,
        duplex: "half",
      } as RequestInit & { duplex: "half" });

      expect(res.status).toBe(413);
      expect(await res.json()).toEqual({ error: "Payload too large" });
      expect(caughtError).toBeInstanceOf(PayloadTooLargeError);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("destroys static ReadStream when response closes prematurely", () => {
    const tmpFile = path.join(os.tmpdir(), `meuestoque-stream-test-${Date.now()}.txt`);
    fs.writeFileSync(tmpFile, "hello world", "utf8");

    try {
      const stream = fs.createReadStream(tmpFile);
      const fakeRes = new EventEmitter() as unknown as http.ServerResponse & {
        writableEnded: boolean;
        destroyed: boolean;
        headersSent: boolean;
        write: () => boolean;
        end: () => void;
      };
      fakeRes.writableEnded = false;
      fakeRes.destroyed = false;
      fakeRes.headersSent = true;
      fakeRes.write = () => true;
      fakeRes.end = () => {
        fakeRes.writableEnded = true;
      };

      pipeFileStreamSafely(stream, fakeRes);
      fakeRes.emit("close");
      expect(stream.destroyed).toBe(true);
    } finally {
      fs.unlinkSync(tmpFile);
    }
  });
});
