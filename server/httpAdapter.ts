import type fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { logServerError } from "../src/lib/serverLogger";

export const MAX_REQUEST_BODY_BYTES = 10 * 1024 * 1024;

/**
 * Error thrown when an incoming HTTP request body exceeds the configured byte limit.
 */
export class PayloadTooLargeError extends Error {
  readonly statusCode = 413;

  constructor(maxBytes: number = MAX_REQUEST_BODY_BYTES) {
    super(`Request body exceeds limit of ${maxBytes} bytes`);
    this.name = "PayloadTooLargeError";
  }
}

export interface WebRequestHandle {
  request: Request;
  cleanup: () => void;
}

const waitForDrain = (res: ServerResponse): Promise<boolean> => {
  if (res.destroyed || res.writableEnded) {
    return Promise.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    const cleanup = (): void => {
      res.off("drain", onDrain);
      res.off("close", onAbort);
      res.off("error", onAbort);
    };
    const onDrain = (): void => {
      cleanup();
      resolve(true);
    };
    const onAbort = (): void => {
      cleanup();
      resolve(false);
    };
    res.once("drain", onDrain);
    res.once("close", onAbort);
    res.once("error", onAbort);
  });
};

/**
 * Converts a Node `IncomingMessage` into a Web Standard `Request` with bounded body
 * buffering and client-disconnect propagation via `AbortSignal`.
 *
 * @param req - Node HTTP incoming message
 * @param res - Node HTTP server response used to detect premature socket closure
 * @param maxBodyBytes - Maximum allowed body size in bytes (defaults to 10 MiB)
 * @returns Web Request and a `cleanup` callback that detaches socket listeners
 * @throws {PayloadTooLargeError} When `Content-Length` or streamed bytes exceed `maxBodyBytes`
 */
export const toWebRequest = async (
  req: IncomingMessage,
  res: ServerResponse,
  maxBodyBytes: number = MAX_REQUEST_BODY_BYTES,
): Promise<WebRequestHandle> => {
  const proto = (req.headers["x-forwarded-proto"] as string) || "http";
  const host = (req.headers["x-forwarded-host"] as string) || req.headers.host || "localhost:3007";
  const url = `${proto}://${host}${req.url || "/"}`;

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) {
      for (const v of value) headers.append(key, v);
    } else if (typeof value === "string") {
      headers.set(key, value);
    }
  }

  const abortController = new AbortController();
  const onClose = (): void => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  };
  res.once("close", onClose);
  const cleanup = (): void => {
    res.off("close", onClose);
  };

  try {
    const method = req.method || "GET";
    if (method === "GET" || method === "HEAD") {
      return {
        request: new Request(url, {
          method,
          headers,
          signal: abortController.signal,
        }),
        cleanup,
      };
    }

    const declaredLengthRaw = req.headers["content-length"];
    if (typeof declaredLengthRaw === "string") {
      const declaredLength = Number(declaredLengthRaw);
      if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) {
        req.pause();
        throw new PayloadTooLargeError(maxBodyBytes);
      }
    }

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    for await (const chunk of req) {
      const buf = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer);
      totalBytes += buf.byteLength;
      if (totalBytes > maxBodyBytes) {
        req.pause();
        throw new PayloadTooLargeError(maxBodyBytes);
      }
      chunks.push(buf);
    }

    const body = totalBytes > 0 ? Buffer.concat(chunks, totalBytes) : undefined;
    return {
      request: new Request(url, {
        method,
        headers,
        body,
        signal: abortController.signal,
      }),
      cleanup,
    };
  } catch (err) {
    cleanup();
    throw err;
  }
};

const cancelReaderSafely = (reader: ReadableStreamDefaultReader<Uint8Array>): void => {
  void reader.cancel().catch((err: unknown) => {
    if (err instanceof Error && err.name === "AbortError") {
      return;
    }
    logServerError("server.httpAdapter.streamCancel", err);
  });
};

/**
 * Sends a bounded HTTP `413 Payload Too Large` response with `Connection: close`
 * and destroys the incoming request stream only after the response has flushed.
 *
 * @param req - Node HTTP incoming message
 * @param res - Node HTTP server response
 * @returns Nothing
 */
export const sendPayloadTooLargeResponse = (req: IncomingMessage, res: ServerResponse): void => {
  if (!res.headersSent && !res.destroyed && !res.writableEnded) {
    res.writeHead(413, {
      "Content-Type": "application/json",
      Connection: "close",
    });
    res.end(JSON.stringify({ error: "Payload too large" }), () => {
      if (!req.destroyed) {
        req.destroy();
      }
    });
  }
};

/**
 * Streams a Web Standard `Response` into a Node `ServerResponse` without buffering the
 * full body in memory, cancelling upstream `ReadableStream`s immediately if the client disconnects.
 *
 * @param res - Node HTTP server response
 * @param webRes - Web Standard response produced by an API handler
 * @returns Promise resolved once streaming finishes or the client disconnects
 */
export const sendWebResponse = async (res: ServerResponse, webRes: Response): Promise<void> => {
  res.statusCode = webRes.status;
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });

  if (!webRes.body) {
    if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
    return;
  }

  const reader = webRes.body.getReader();
  let clientClosed = res.destroyed || res.writableEnded;
  const onClose = (): void => {
    clientClosed = true;
    cancelReaderSafely(reader);
  };
  res.once("close", onClose);

  try {
    while (!clientClosed && !res.destroyed && !res.writableEnded) {
      const { done, value } = await reader.read();
      if (done || clientClosed || res.destroyed || res.writableEnded) {
        break;
      }
      if (value && value.byteLength > 0) {
        const canContinue = res.write(value);
        if (!canContinue) {
          const drained = await waitForDrain(res);
          if (!drained) {
            cancelReaderSafely(reader);
            break;
          }
        }
      }
    }
  } finally {
    res.off("close", onClose);
    reader.releaseLock();
    if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  }
};

/**
 * Pipes a `fs.ReadStream` to a Node `ServerResponse` while ensuring premature client
 * disconnects destroy the underlying file stream and release the file descriptor.
 *
 * @param stream - Open readable file stream
 * @param res - Target Node HTTP server response
 * @returns Nothing
 */
export const pipeFileStreamSafely = (stream: fs.ReadStream, res: ServerResponse): void => {
  const onClose = (): void => {
    if (!res.writableEnded) {
      stream.destroy();
    }
  };
  const detach = (): void => {
    res.off("close", onClose);
  };

  res.once("close", onClose);
  stream.once("end", detach);
  stream.once("error", () => {
    detach();
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Internal server error" }));
    } else if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  });
  stream.pipe(res);
};
