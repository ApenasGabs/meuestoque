export type McpProfile = "core" | "analytics" | "admin" | "full";

export const VALID_MCP_PROFILES: readonly McpProfile[] = [
  "core",
  "analytics",
  "admin",
  "full",
];

export const CORE_PROFILE_TOOLS: readonly string[] = [
  "get_context",
  "get_app_updates",
  "mark_app_updates_seen",
  "create_suggestion",
  "list_my_suggestions",
  "mark_suggestion_notification_seen",
  "get_shopping_list",
  "add_item_to_list",
  "remove_item_from_list",
  "mark_item_as_bought",
  "finalize_shopping_list",
  "adjust_closed_list_item",
  "add_item_to_closed_list",
  "get_stock_items",
  "consume_stock_item",
  "add_stock_item",
  "update_stock_item_validity",
  "archive_stock_item",
  "register_stock_incident",
  "list_freezer_items",
  "add_freezer_item",
  "start_freezer_thaw",
  "update_freezer_item_status",
  "get_freezer_alerts",
  "list_beverage_items",
  "add_beverage_item",
  "update_beverage_item",
  "open_beverage_item",
  "consume_beverage_item",
  "get_beverage_alerts",
  "suggest_recipes_from_stock",
];

export const ANALYTICS_PROFILE_TOOLS: readonly string[] = [
  "get_consumption_history",
  "get_spending_summary",
  "get_price_trend",
  "get_purchase_history",
  "get_shopping_history",
  "get_stock_as_of",
  "get_expiring_items",
  "get_low_stock_items",
  "list_stock_incidents",
];

export const ADMIN_PROFILE_TOOLS: readonly string[] = [
  "set_stock_quantity",
  "update_stock_item",
  "delete_stock_item",
  "find_duplicate_stock_items",
  "merge_stock_items",
  "manage_suggestions",
];

const PROFILE_TOOL_MAP: Record<Exclude<McpProfile, "full">, readonly string[]> = {
  core: CORE_PROFILE_TOOLS,
  analytics: ANALYTICS_PROFILE_TOOLS,
  admin: ADMIN_PROFILE_TOOLS,
};

export type ParsedMcpProfiles =
  | { ok: true; profiles: McpProfile[]; key: string }
  | { ok: false; invalidProfiles: string[]; message: string };

const isMcpProfile = (value: string): value is McpProfile =>
  (VALID_MCP_PROFILES as readonly string[]).includes(value);

/**
 * Parses the `?profile=` query parameter into validated MCP profiles.
 * Empty or missing values default to `["full"]` for backwards compatibility.
 *
 * @param rawProfile - Raw query parameter value from `?profile=`.
 * @returns Parsed profile list and canonical cache key, or validation error details.
 * @example
 * const parsed = parseMcpProfiles("core,analytics");
 */
export const parseMcpProfiles = (rawProfile: string | null | undefined): ParsedMcpProfiles => {
  const trimmed: string = rawProfile?.trim() ?? "";
  if (!trimmed) {
    return { ok: true, profiles: ["full"], key: "full" };
  }

  const tokens: string[] = trimmed
    .split(",")
    .map((part: string): string => part.trim().toLowerCase())
    .filter((part: string): boolean => part.length > 0);

  if (tokens.length === 0) {
    return {
      ok: false,
      invalidProfiles: [trimmed],
      message: `Perfil MCP inválido: "${trimmed}". Valores aceitos: ${VALID_MCP_PROFILES.join(", ")}.`,
    };
  }

  const invalidProfiles: string[] = tokens.filter((token: string): boolean => !isMcpProfile(token));
  if (invalidProfiles.length > 0) {
    return {
      ok: false,
      invalidProfiles,
      message: `Perfil MCP desconhecido: ${invalidProfiles.join(", ")}. Valores aceitos: ${VALID_MCP_PROFILES.join(", ")}.`,
    };
  }

  const unique: McpProfile[] = Array.from(new Set(tokens)) as McpProfile[];
  if (unique.includes("full")) {
    return { ok: true, profiles: ["full"], key: "full" };
  }

  const sorted: McpProfile[] = [...unique].sort();
  return { ok: true, profiles: sorted, key: sorted.join(",") };
};

/**
 * Returns the set of allowed tool names for the given profiles, or `null` when all tools are enabled (`full`).
 *
 * @param profiles - Validated MCP profiles active for the request.
 * @returns Set of allowed tool names, or `null` when all tools are enabled.
 * @example
 * const allowed = getAllowedToolsForProfiles(["core"]);
 */
export const getAllowedToolsForProfiles = (profiles: readonly McpProfile[]): Set<string> | null => {
  if (profiles.includes("full")) {
    return null;
  }

  const allowed: Set<string> = new Set<string>();
  for (const profile of profiles) {
    if (profile === "full") continue;
    for (const toolName of PROFILE_TOOL_MAP[profile]) {
      allowed.add(toolName);
    }
  }
  return allowed;
};

export interface RegisterToolCapableServer {
  registerTool(name: string, config: unknown, handler: unknown): unknown;
}

export interface CompiledToolDefinition {
  name: string;
  config: unknown;
  handler: unknown;
}

export type ToolRegistrar = (server: RegisterToolCapableServer) => void;

/**
 * Collects tool definitions once from the given registrars so Zod input schemas,
 * metadata configs, and handler closures are allocated at startup instead of on
 * every stateless MCP HTTP request.
 *
 * @param registrars - Module registration functions (`registerContextTools`, etc.).
 * @returns Immutable list of compiled tool definitions ready to bind to an `McpServer`.
 * @example
 * const allTools = compileToolDefinitions([registerContextTools, registerListTools]);
 */
export const compileToolDefinitions = (
  registrars: readonly ToolRegistrar[],
): readonly CompiledToolDefinition[] => {
  const compiled: CompiledToolDefinition[] = [];
  const collector: RegisterToolCapableServer = {
    registerTool: (name: string, config: unknown, handler: unknown): undefined => {
      compiled.push({ name, config, handler });
      return undefined;
    },
  };

  for (const register of registrars) {
    register(collector);
  }

  return compiled;
};

/**
 * Filters pre-compiled tool definitions according to the active profile whitelist.
 * When `allowedTools` is `null`, returns all compiled tools unchanged.
 *
 * @param compiledTools - Tool definitions collected via {@link compileToolDefinitions}.
 * @param allowedTools - Allowed tool names for the requested profile, or `null` for `full`.
 * @returns Filtered list of tool definitions to register on each per-request `McpServer`.
 * @example
 * const coreTools = filterCompiledTools(allTools, getAllowedToolsForProfiles(["core"]));
 */
export const filterCompiledTools = (
  compiledTools: readonly CompiledToolDefinition[],
  allowedTools: Set<string> | null,
): readonly CompiledToolDefinition[] => {
  if (allowedTools === null) {
    return compiledTools;
  }
  return compiledTools.filter((tool: CompiledToolDefinition): boolean =>
    allowedTools.has(tool.name),
  );
};

/**
 * Wraps an MCP server instance so only tools present in `allowedTools` are registered.
 * When `allowedTools` is `null`, returns the original server unchanged.
 *
 * @param server - Target MCP server exposing `registerTool`.
 * @param allowedTools - Whitelist of tool names to register, or `null` for unrestricted registration.
 * @returns Profile-scoped server wrapper or the original server when unrestricted.
 * @example
 * const scoped = createProfileScopedServer(server, getAllowedToolsForProfiles(["core"]));
 */
export const createProfileScopedServer = (
  server: RegisterToolCapableServer,
  allowedTools: Set<string> | null,
): RegisterToolCapableServer => {
  if (allowedTools === null) {
    return server;
  }

  return {
    registerTool: (name: string, config: unknown, handler: unknown): unknown => {
      if (allowedTools.has(name)) {
        return server.registerTool(name, config, handler);
      }
      return undefined;
    },
  };
};
