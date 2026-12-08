import { resolveGroupId, type McpUserGroup } from "./auth";

export type McpErrorCode =
  | "GROUP_ACCESS_DENIED"
  | "GROUP_AMBIGUOUS"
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
  isError?: boolean;
}

export interface McpToolErrorResult extends McpToolResult {
  isError: true;
}

/**
 * Builds a successful MCP text response.
 */
export const mcpTextResult = (text: string): McpToolResult => ({
  content: [{ type: "text", text }],
});

/**
 * Builds a successful MCP JSON-formatted text response.
 */
export const mcpJsonResult = (data: unknown): McpToolResult => ({
  content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
});

/**
 * Builds a standardized MCP error response with `isError: true` and a stable machine-readable code prefix.
 */
export const mcpErrorResult = (code: McpErrorCode, message: string): McpToolErrorResult => ({
  isError: true,
  content: [{ type: "text", text: `[${code}] ${message}` }],
});

/**
 * Resolves the target group ID for an MCP tool call or returns a standardized `isError: true` response.
 */
export const resolveGroupOrError = (
  groups: McpUserGroup[] | undefined,
  requestedGroup?: string,
): { groupId: string } | { errorResult: McpToolErrorResult } => {
  const resolved = resolveGroupId(groups, requestedGroup);
  if (resolved.error || !resolved.groupId) {
    return {
      errorResult: mcpErrorResult(
        resolved.errorCode ?? "GROUP_ACCESS_DENIED",
        resolved.error ?? "Acesso negado ao grupo especificado.",
      ),
    };
  }
  return { groupId: resolved.groupId };
};
