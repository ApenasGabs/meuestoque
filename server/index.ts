import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import mcpHandler from "../api/mcp";
import nfceHandler from "../api/nfce";
import oauthTokenHandler from "../api/oauth/token";
import supercookHandler from "../api/supercook";
import tendaHandler from "../api/tenda";
import oauthAuthServerHandler from "../api/well-known/oauth-authorization-server";
import oauthProtectedResourceHandler from "../api/well-known/oauth-protected-resource";
import {
  logServerError,
  logServerEvent,
  registerServerLogSink,
  safeJsonStringify,
  type ServerLogEntry,
} from "../src/lib/serverLogger";
import {
  PayloadTooLargeError,
  pipeFileStreamSafely,
  sendPayloadTooLargeResponse,
  sendWebResponse,
  toWebRequest,
} from "./httpAdapter";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, "../dist");
const indexHtmlPath = path.join(distDir, "index.html");
const logsDir = path.resolve(__dirname, "../logs");
const errorLogFile = path.join(logsDir, "meuestoque-errors.jsonl");
const MAX_LOG_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROTATED_FILES = 3;

const rotateLogFileIfNeeded = (): void => {
  if (!fs.existsSync(errorLogFile)) {
    return;
  }
  const stats = fs.statSync(errorLogFile);
  if (stats.size < MAX_LOG_FILE_BYTES) {
    return;
  }
  for (let i = MAX_ROTATED_FILES; i >= 1; i -= 1) {
    const src = i === 1 ? errorLogFile : `${errorLogFile}.${i - 1}`;
    const dst = `${errorLogFile}.${i}`;
    if (fs.existsSync(src)) {
      fs.renameSync(src, dst);
    }
  }
};

const writeErrorLogSink = (entry: ServerLogEntry): void => {
  if (entry.level === "info") {
    return;
  }
  try {
    fs.mkdirSync(logsDir, { recursive: true });
    rotateLogFileIfNeeded();
    fs.appendFileSync(errorLogFile, `${safeJsonStringify(entry)}\n`, "utf8");
  } catch {
    // Ignore filesystem errors to avoid cascading failures in request handlers
  }
};

registerServerLogSink(writeErrorLogSink);

process.on("unhandledRejection", (reason: unknown) => {
  logServerError("server.unhandledRejection", reason, { pid: process.pid });
});

process.on("uncaughtException", (err: Error) => {
  logServerError("server.uncaughtException", err, { pid: process.pid }, "fatal");
  process.exit(1);
});

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

type FetchHandler = (req: Request) => Promise<Response> | Response;

const matchHandler = (pathname: string): FetchHandler | null => {
  if (
    pathname === "/.well-known/oauth-protected-resource" ||
    pathname === "/api/well-known/oauth-protected-resource"
  ) {
    return oauthProtectedResourceHandler;
  }
  if (
    pathname === "/.well-known/oauth-authorization-server" ||
    pathname === "/api/well-known/oauth-authorization-server"
  ) {
    return oauthAuthServerHandler;
  }
  if (pathname === "/api/oauth/token") {
    return oauthTokenHandler;
  }
  if (pathname === "/api/mcp" || pathname.startsWith("/api/mcp/")) {
    return mcpHandler;
  }
  if (pathname === "/api/nfce") {
    return nfceHandler;
  }
  if (pathname === "/api/supercook" || pathname.startsWith("/api/supercook/")) {
    return supercookHandler;
  }
  if (pathname === "/api/tenda" || pathname.startsWith("/api/tenda/")) {
    return tendaHandler;
  }
  return null;
}

const server = http.createServer(async (req, res) => {
  try {
    const rawUrl = req.url || "/";
    const qIdx = rawUrl.indexOf("?");
    let pathname = "/";
    try {
      pathname = decodeURIComponent(qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl);
    } catch {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Bad request: malformed URI" }));
      return;
    }

    if (pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", service: "meuestoque" }));
      return;
    }

    const handler = matchHandler(pathname);
    if (handler) {
      let webHandle: Awaited<ReturnType<typeof toWebRequest>> | null = null;
      try {
        webHandle = await toWebRequest(req, res);
        const webRes = await handler(webHandle.request);
        if (webRes.status >= 500) {
          logServerEvent("error", "server.api.5xx", `HTTP ${webRes.status} on ${req.method || "GET"} ${pathname}`, {
            errorCode: String(webRes.status),
            metadata: { method: req.method || "GET", pathname, status: webRes.status },
          });
        }
        await sendWebResponse(res, webRes);
      } catch (err) {
        if (err instanceof PayloadTooLargeError) {
          sendPayloadTooLargeResponse(req, res);
          return;
        }
        throw err;
      } finally {
        webHandle?.cleanup();
      }
      return;
    }

    if (pathname.startsWith("/api/")) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
      return;
    }

    const safeRelPath = pathname.replace(/^\/+/, "");
    const candidatePath = path.resolve(distDir, safeRelPath);
    if (
      safeRelPath &&
      candidatePath.startsWith(`${distDir}${path.sep}`) &&
      fs.existsSync(candidatePath) &&
      fs.statSync(candidatePath).isFile()
    ) {
      const ext = path.extname(candidatePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || "application/octet-stream";
      const isServiceWorkerAsset =
        pathname === "/sw.js" ||
        pathname === "/registerSW.js" ||
        pathname.startsWith("/workbox-");
      const cacheControl = isServiceWorkerAsset
        ? "no-cache, no-store, must-revalidate"
        : pathname.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : "public, max-age=3600";
      res.writeHead(200, {
        "Content-Type": contentType,
        "Cache-Control": cacheControl,
      });
      pipeFileStreamSafely(fs.createReadStream(candidatePath), res);
      return;
    }

    if (fs.existsSync(indexHtmlPath)) {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-cache",
      });
      pipeFileStreamSafely(fs.createReadStream(indexHtmlPath), res);
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Frontend bundle not found");
  } catch (err) {
    const safePath = (req.url || "/").split("?")[0] || "/";
    logServerError("server.http", err, {
      method: req.method || "GET",
      pathname: safePath,
    });
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Internal server error" }));
    }
  }
});

const port = Number(process.env.PORT) || 3007;
server.listen(port, "0.0.0.0", () => {
  logServerEvent("info", "server.startup", `MeuEstoque server listening on http://0.0.0.0:${port}`, {
    metadata: { port, errorLogFile },
  });
});
