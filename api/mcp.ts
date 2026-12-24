export const config = {
  runtime: "edge",
};

import { createMcpHandler } from "mcp-handler";
import { authenticateRequest, McpAuthError, type AuthenticatedContext } from "../src/mcp/auth";
import { logServerError } from "../src/lib/serverLogger";
import { registerListTools } from "../src/mcp/tools/list";
import { registerStockTools } from "../src/mcp/tools/stock";
import { registerInsightTools } from "../src/mcp/tools/insights";
import { registerFreezerTools } from "../src/mcp/tools/freezer";
import { registerBeverageTools } from "../src/mcp/tools/beverages";
import { registerContextTools } from "../src/mcp/tools/contextTools";
import { registerSuggestionTools } from "../src/mcp/tools/suggestions";
import { getRequestOrigin } from "../src/mcp/origin";
import {
  createProfileScopedServer,
  getAllowedToolsForProfiles,
  parseMcpProfiles,
  VALID_MCP_PROFILES,
  type McpProfile,
} from "../src/mcp/profiles";

export const MCP_SERVER_INSTRUCTIONS = [
  "Você está conectado ao servidor MCP oficial do MeuEstoque (aplicativo do próprio usuário).",
  "Quando app_updates.has_unread_updates for true e houver itens em app_updates.destaques_para_usuario, comente em uma linha, de forma descontraída, apenas o que muda o uso do app no dia a dia (sem mencionar correções de bugs ou mudanças internas) e chame mark_app_updates_seen após avisar.",
  "Quando attended_suggestions.has_unread_attended for true, avise brevemente o usuário sobre as sugestões atendidas e chame mark_suggestion_notification_seen com os IDs informados.",
].join(" ");

type McpRequestHandler = (req: Request) => Promise<Response>;

const mcpHandlerCache = new Map<string, McpRequestHandler>();

const getMcpHandlerForProfiles = (
  key: string,
  profiles: readonly McpProfile[],
): McpRequestHandler => {
  const cached = mcpHandlerCache.get(key);
  if (cached) {
    return cached;
  }

  const allowedTools = getAllowedToolsForProfiles(profiles);
  const created = createMcpHandler(
    (server) => {
      const scopedServer = createProfileScopedServer(server, allowedTools);
      registerContextTools(scopedServer);
      registerListTools(scopedServer);
      registerStockTools(scopedServer);
      registerInsightTools(scopedServer);
      registerFreezerTools(scopedServer);
      registerBeverageTools(scopedServer);
      registerSuggestionTools(scopedServer);
    },
    {
      serverInfo: {
        name: "meuestoque-mcp",
        version: "1.0.0",
      },
      instructions: MCP_SERVER_INSTRUCTIONS,
    },
  );

  mcpHandlerCache.set(key, created);
  return created;
};

const jsonResponse = (
  status: number,
  body: Record<string, unknown>,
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
    logServerError("mcp.auth", err, { path: "/api/mcp" });
    return jsonResponse(500, { error: "Internal error" }, req);
  }

  const url = new URL(req.url);
  const parsedProfile = parseMcpProfiles(url.searchParams.get("profile"));
  if (!parsedProfile.ok) {
    return jsonResponse(
      400,
      {
        error: "Invalid profile",
        message: parsedProfile.message,
        invalid_profiles: parsedProfile.invalidProfiles,
        allowed_profiles: [...VALID_MCP_PROFILES],
      },
      req,
    );
  }

  Object.assign(req, { auth: context });
  const mcp = getMcpHandlerForProfiles(parsedProfile.key, parsedProfile.profiles);
  return mcp(req);
};

export default handler;
