export const config = {
  runtime: "edge",
};

import { createMcpHandler } from "mcp-handler";
import { authenticateRequest, McpAuthError, type AuthenticatedContext } from "../src/mcp/auth";
import { registerListTools } from "../src/mcp/tools/list";
import { registerStockTools } from "../src/mcp/tools/stock";
import { registerInsightTools } from "../src/mcp/tools/insights";
import { registerFreezerTools } from "../src/mcp/tools/freezer";
import { registerContextTools } from "../src/mcp/tools/contextTools";
import { getRequestOrigin } from "../src/mcp/origin";

const mcp = createMcpHandler(
  (server) => {
    registerContextTools(server);
    registerListTools(server);
    registerStockTools(server);
    registerInsightTools(server);
    registerFreezerTools(server);
  },
  {
    name: "meuestoque-mcp",
    version: "1.0.0",
  }
);

const jsonResponse = (
  status: number,
  body: Record<string, string>,
  req?: Request
): Response => {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  };
  if (status === 401) {
    const origin = req ? getRequestOrigin(req) : "https://meuestoque.apenasgabs.dev";
    headers["WWW-Authenticate"] = `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`;
  }
  return new Response(JSON.stringify(body), {
    status,
    headers,
  });
};

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      },
    });
  }

  let context: AuthenticatedContext;
  try {
    context = await authenticateRequest(req.headers.get("Authorization"));
  } catch (err) {
    if (err instanceof McpAuthError) {
      return jsonResponse(401, { error: "Unauthorized" }, req);
    }
    console.error("[MCP] Falha na autenticacao:", err instanceof Error ? err.message : "unknown");
    return jsonResponse(500, { error: "Internal error" }, req);
  }

  (req as Request & { auth: AuthenticatedContext }).auth = context;
  return mcp(req);
};

export default handler;
