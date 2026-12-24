import { resolveGroupId, type McpUserGroup } from "./auth";
import { logServerError } from "../lib/serverLogger";

export type McpErrorCode =
  | "GROUP_ACCESS_DENIED"
  | "GROUP_AMBIGUOUS"
  | "FORBIDDEN"
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "CONFLICT"
  | "DATABASE_ERROR"
  | "INTERNAL_ERROR";

export interface McpToolTextContent {
  type: "text";
  text: string;
}

export interface McpToolResult {
  content: McpToolTextContent[];
  structuredContent: Record<string, unknown>;
  isError?: boolean;
}

export interface McpToolErrorResult extends McpToolResult {
  isError: true;
  structuredContent: {
    ok: false;
    error: {
      code: McpErrorCode;
      message: string;
    };
  };
}

const toStructuredObject = (data: unknown): Record<string, unknown> => {
  if (Array.isArray(data)) {
    return { items: data, count: data.length };
  }
  if (typeof data === "object" && data !== null) {
    return data as Record<string, unknown>;
  }
  return { value: data ?? null };
};

/**
 * Builds a successful MCP text response with standardized `structuredContent`.
 *
 * @param text - Human-readable message returned to the MCP client.
 * @param structuredContent - Optional structured payload; defaults to `{ ok: true, message: text }`.
 * @returns Standardized MCP tool result containing text content and `structuredContent`.
 * @example
 * return mcpTextResult("Item removido com sucesso.");
 */
export const mcpTextResult = (
  text: string,
  structuredContent?: Record<string, unknown>,
): McpToolResult => ({
  content: [{ type: "text", text }],
  structuredContent: structuredContent ?? { ok: true, message: text },
});

/**
 * Builds a successful MCP JSON-formatted text response with standardized `structuredContent`.
 *
 * @param data - Domain payload to serialize as JSON text and normalize into `structuredContent`.
 * @param summaryText - Optional custom text representation; defaults to pretty-printed JSON of `data`.
 * @returns Standardized MCP tool result containing serialized text and object-shaped `structuredContent`.
 * @example
 * return mcpJsonResult({ group_id: "g1", group_name: "Casa", items: [] });
 */
export const mcpJsonResult = (data: unknown, summaryText?: string): McpToolResult => ({
  content: [{ type: "text", text: summaryText ?? JSON.stringify(data, null, 2) }],
  structuredContent: toStructuredObject(data),
});

/**
 * Builds a standardized MCP error response with `isError: true`, `structuredContent`, and a stable machine-readable code prefix.
 *
 * @param code - Machine-readable error code (`NOT_FOUND`, `INVALID_INPUT`, `DATABASE_ERROR`, etc.).
 * @param message - Safe, user-facing error message without raw internal stack or driver details.
 * @returns Standardized MCP error result with `isError: true`.
 * @example
 * return mcpErrorResult("NOT_FOUND", "Item de estoque não encontrado.");
 */
export const mcpErrorResult = (code: McpErrorCode, message: string): McpToolErrorResult => ({
  isError: true,
  content: [{ type: "text", text: `[${code}] ${message}` }],
  structuredContent: {
    ok: false,
    error: {
      code,
      message,
    },
  },
});

/**
 * Logs a raw database/RPC error internally and returns a safe generic `DATABASE_ERROR` MCP response.
 *
 * @param logContext - Short label identifying the failing operation for server logs.
 * @param safeMessage - Generic client-safe error message without raw Supabase/Postgres details.
 * @param error - Raw error object logged via `logServerError` for structured observability.
 * @returns Standardized MCP `DATABASE_ERROR` result.
 * @example
 * if (error) {
 *   return mcpDatabaseErrorResult("list_freezer_items", "Falha ao listar itens do freezer.", error);
 * }
 */
export const mcpDatabaseErrorResult = (
  logContext: string,
  safeMessage: string,
  error: unknown,
): McpToolErrorResult => {
  logServerError(`mcp.${logContext}`, error, { safeMessage });
  return mcpErrorResult("DATABASE_ERROR", safeMessage);
};

/**
 * Resolves the target group ID (and optional display name) for an MCP tool call,
 * or returns a standardized `isError: true` response.
 *
 * @param groups - Authenticated user's accessible groups.
 * @param requestedGroup - Optional UUID or friendly name supplied by the caller.
 * @returns Resolved `{ groupId, groupName }` or `{ errorResult }` on denial/ambiguity.
 * @example
 * const resolution = resolveGroupOrError(context.groups, typedArgs.group_id);
 * if ("errorResult" in resolution) return resolution.errorResult;
 */
export const resolveGroupOrError = (
  groups: McpUserGroup[] | undefined,
  requestedGroup?: string,
): { groupId: string; groupName?: string } | { errorResult: McpToolErrorResult } => {
  const resolved = resolveGroupId(groups, requestedGroup);
  if (resolved.error || !resolved.groupId) {
    return {
      errorResult: mcpErrorResult(
        resolved.errorCode ?? "GROUP_ACCESS_DENIED",
        resolved.error ?? "Acesso negado ao grupo especificado.",
      ),
    };
  }
  return {
    groupId: resolved.groupId,
    ...(resolved.groupName ? { groupName: resolved.groupName } : {}),
  };
};
