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
  structuredContent?: Record<string, unknown>;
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
 */
export const mcpJsonResult = (data: unknown, summaryText?: string): McpToolResult => ({
  content: [{ type: "text", text: summaryText ?? JSON.stringify(data, null, 2) }],
  structuredContent: toStructuredObject(data),
});

/**
 * Builds a standardized MCP error response with `isError: true`, `structuredContent`, and a stable machine-readable code prefix.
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
