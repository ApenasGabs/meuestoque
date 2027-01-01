export const config = {
  runtime: "edge",
};

import {
  createMcpHandler,
  InMemoryServerEventBus,
  McpServer,
  type AuthInfo,
  type McpHttpHandler,
} from "@modelcontextprotocol/server";
import { authenticateRequest, McpAuthError, type AuthenticatedContext } from "../src/mcp/auth";
import { logServerError } from "../src/lib/serverLogger";
import { registerListTools } from "../src/mcp/tools/list";
import { registerStockTools } from "../src/mcp/tools/stock";
import { registerInsightTools } from "../src/mcp/tools/insights";
import { registerFreezerTools } from "../src/mcp/tools/freezer";
import { registerBeverageTools } from "../src/mcp/tools/beverages";
import { registerContextTools } from "../src/mcp/tools/contextTools";
import { registerRecipeTools } from "../src/mcp/tools/recipes";
import { registerSuggestionTools } from "../src/mcp/tools/suggestions";
import { getRequestOrigin } from "../src/mcp/origin";
import {
  compileToolDefinitions,
  filterCompiledTools,
  getAllowedToolsForProfiles,
  parseMcpProfiles,
  VALID_MCP_PROFILES,
  type CompiledToolDefinition,
  type McpProfile,
  type RegisterToolCapableServer,
} from "../src/mcp/profiles";

export const MCP_SERVER_INSTRUCTIONS = [
  "Você está conectado ao servidor MCP oficial do MeuEstoque (aplicativo do próprio usuário).",
  "REGRA DE FLUXO DE COMPRA: qualquer compra nova ou recente (seja de Estoque, Congelados/Freezer ou Adega/Bebidas) deve seguir o fluxo add_item_to_list (com destino 'stock', 'freezer' ou 'beverage') -> mark_item_as_bought -> finalize_shopping_list. Para editar descontos/preços/quantidades de uma compra já fechada, use adjust_closed_list_item. Para incluir um item esquecido em uma compra já fechada, use add_item_to_closed_list. Só use add_stock_item, add_freezer_item ou add_beverage_item diretamente para carga inicial, preparo caseiro, sobras ou presentes sem compra.",
  "Quando app_updates.has_unread_updates for true e houver itens em app_updates.destaques_para_usuario, comente em uma linha, de forma descontraída, apenas o que muda o uso do app no dia a dia (sem mencionar correções de bugs ou mudanças internas) e chame mark_app_updates_seen após avisar.",
  "Quando attended_suggestions.has_unread_attended for true, avise brevemente o usuário sobre as sugestões atendidas e chame mark_suggestion_notification_seen com os IDs informados.",
].join(" ");

const SERVER_INFO = {
  name: "meuestoque-mcp",
  version: "1.0.0",
} as const;

const mcpHandlerCache = new Map<string, McpHttpHandler>();
let compiledToolsCache: readonly CompiledToolDefinition[] | null = null;
let sharedEventBus: InMemoryServerEventBus | null = null;

const getCompiledTools = (): readonly CompiledToolDefinition[] => {
  if (!compiledToolsCache) {
    compiledToolsCache = compileToolDefinitions([
      registerContextTools,
      registerListTools,
      registerStockTools,
      registerInsightTools,
      registerFreezerTools,
      registerBeverageTools,
      registerSuggestionTools,
      registerRecipeTools,
    ]);
  }
  return compiledToolsCache;
};

const getSharedEventBus = (): InMemoryServerEventBus => {
  if (!sharedEventBus) {
    sharedEventBus = new InMemoryServerEventBus();
  }
  return sharedEventBus;
};

const getMcpHandlerForProfiles = (
  key: string,
  profiles: readonly McpProfile[],
): McpHttpHandler => {
  const cached = mcpHandlerCache.get(key);
  if (cached) {
    return cached;
  }

  const allowedTools = getAllowedToolsForProfiles(profiles);
  const profileTools = filterCompiledTools(getCompiledTools(), allowedTools);

  const created = createMcpHandler(
    () => {
      const server = new McpServer(SERVER_INFO, {
        instructions: MCP_SERVER_INSTRUCTIONS,
      });
      const target = server as unknown as RegisterToolCapableServer;
      for (const tool of profileTools) {
        target.registerTool(tool.name, tool.config, tool.handler);
      }
      return server;
    },
    {
      legacy: "stateless",
      bus: getSharedEventBus(),
    },
  );

  mcpHandlerCache.set(key, created);
  return created;
};

/**
 * Resets cached MCP HTTP handlers and pre-compiled tool definitions (for tests).
 *
 * @returns Promise resolved once active handlers are closed.
 */
export const resetMcpHandlerCacheForTests = async (): Promise<void> => {
  const closing = Array.from(mcpHandlerCache.values()).map((h) =>
    h.close().catch((err: unknown) => {
      logServerError("mcp.handler.close", err, { path: "/api/mcp" });
    }),
  );
  mcpHandlerCache.clear();
  compiledToolsCache = null;
  sharedEventBus = null;
  await Promise.all(closing);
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

  const mcp = getMcpHandlerForProfiles(parsedProfile.key, parsedProfile.profiles);
  return mcp.fetch(req, { authInfo: context as unknown as AuthInfo });
};

export default handler;
