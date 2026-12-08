export type McpErrorCode =
  | "GROUP_ACCESS_DENIED"
  | "GROUP_AMBIGUOUS"
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "CONFLICT"
  | "FORBIDDEN"
  | "INTERNAL_ERROR";

export interface McpToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
}

export interface McpToolResult {
  [x: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

/**
 * Constroi uma resposta textual de sucesso para uma tool MCP.
 *
 * @param {string} text - Texto de retorno para o cliente MCP
 * @returns {McpToolResult} Resultado MCP formatado
 */
export const textResult = (text: string): McpToolResult => ({
  content: [{ type: "text", text }],
});

/**
 * Constroi uma resposta JSON serializada de sucesso para uma tool MCP.
 *
 * @param {unknown} data - Objeto ou array a serializar em JSON
 * @returns {McpToolResult} Resultado MCP formatado
 */
export const jsonTextResult = (data: unknown): McpToolResult => ({
  content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
});

/**
 * Constroi uma resposta de erro padronizada MCP com `isError: true` e codigo estavel.
 *
 * @param {McpErrorCode} code - Codigo estavel de erro de dominio ou permissao
 * @param {string} message - Mensagem clara e acionavel para o agente/usuario
 * @param {Record<string, unknown>} [details] - Metadados adicionais opcionais
 * @returns {McpToolResult} Resultado MCP com `isError: true`
 */
export const errorResult = (
  code: McpErrorCode,
  message: string,
  details?: Record<string, unknown>,
): McpToolResult => ({
  isError: true,
  content: [
    {
      type: "text",
      text: JSON.stringify(
        {
          error: {
            code,
            message,
            ...(details ? { details } : {}),
          },
        },
        null,
        2,
      ),
    },
  ],
});

/**
 * Converte falhas de `resolveGroupId` em resposta MCP padronizada (`GROUP_AMBIGUOUS` ou `GROUP_ACCESS_DENIED`).
 *
 * @param {{ error?: string; errorCode?: McpErrorCode }} resolved - Resultado de `resolveGroupId`
 * @returns {McpToolResult} Resultado MCP com `isError: true`
 */
export const resolveGroupErrorResult = (resolved: {
  error?: string;
  errorCode?: McpErrorCode;
}): McpToolResult => {
  const message = resolved.error ?? "Acesso negado ao grupo especificado.";
  const inferredCode: McpErrorCode =
    resolved.errorCode ??
    (message.includes("Múltiplos grupos") || message.includes("ambíguo")
      ? "GROUP_AMBIGUOUS"
      : "GROUP_ACCESS_DENIED");

  return errorResult(inferredCode, message);
};
