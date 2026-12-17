declare const process: { env: Record<string, string | undefined> };
import { PostgrestClient } from "@supabase/postgrest-js";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "";
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? "";

export const MCP_KEY_PATTERN = /^mest_(pat|oa)_[A-Za-z0-9_-]{43}$/;

export type McpScope = "read" | "write";

export interface McpUserGroup {
  id: string;
  nome?: string;
}

export interface AuthenticatedContext {
  supabase: SupabaseClient;
  userId: string;
  groups: McpUserGroup[];
  scopes: McpScope[];
  authMethod: "api_key" | "session";
}

const normalizeGroupComparison = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const formatGroupSummary = (groups: McpUserGroup[]): string =>
  groups.map((g) => (g.nome ? `${g.nome} (${g.id})` : g.id)).join(", ");

export type McpGroupResolutionErrorCode = "GROUP_ACCESS_DENIED" | "GROUP_AMBIGUOUS";

/**
 * Resolve o identificador de grupo a partir de um UUID ou nome amigavel (case-insensitive).
 *
 * @param groups - Lista de grupos aos quais o usuario autenticado pertence
 * @param requestedGroup - UUID ou nome do grupo informado na chamada da tool
 * @returns Objeto contendo `groupId` resolvido ou mensagem clara de `error`
 */
export const resolveGroupId = (
  groups: McpUserGroup[] | undefined,
  requestedGroup?: string,
): { groupId?: string; groupName?: string; error?: string; errorCode?: McpGroupResolutionErrorCode } => {
  const list = Array.isArray(groups) ? groups : [];
  const trimmed = requestedGroup?.trim();

  if (!trimmed) {
    if (list.length === 1) {
      return { groupId: list[0].id, groupName: list[0].nome };
    }
    if (list.length === 0) {
      return {
        error: "Usuário não possui grupo ativo.",
        errorCode: "GROUP_ACCESS_DENIED",
      };
    }
    return {
      error: `Múltiplos grupos encontrados. Especifique 'group_id' nos argumentos (UUID ou nome do grupo). Grupos disponíveis: ${formatGroupSummary(list)}`,
      errorCode: "GROUP_AMBIGUOUS",
    };
  }

  const lower = trimmed.toLowerCase();
  const normalized = normalizeGroupComparison(trimmed);

  // 1. Tentar correspondência exata por ID / UUID
  const idMatch = list.find((g) => g.id.toLowerCase() === lower);
  if (idMatch) {
    return { groupId: idMatch.id, groupName: idMatch.nome };
  }

  // 2. Correspondência por nome (case-insensitive ou normalizado)
  const nameMatches = list.filter(
    (g) =>
      g.nome &&
      (g.nome.trim().toLowerCase() === lower || normalizeGroupComparison(g.nome) === normalized),
  );

  if (nameMatches.length > 1) {
    return {
      error: `Nome de grupo ambíguo ('${trimmed}'). Múltiplos grupos correspondem ao mesmo nome: ${formatGroupSummary(nameMatches)}. Especifique o 'group_id' usando o UUID do grupo desejado.`,
      errorCode: "GROUP_AMBIGUOUS",
    };
  }

  if (nameMatches.length === 1) {
    return { groupId: nameMatches[0].id, groupName: nameMatches[0].nome };
  }

  const suffix = list.length > 0 ? ` Grupos disponíveis: ${formatGroupSummary(list)}` : "";
  return {
    error: `Acesso negado ao grupo especificado.${suffix}`,
    errorCode: "GROUP_ACCESS_DENIED",
  };
};

/** Erro de autenticacao cuja mensagem e segura para o cliente. */
export class McpAuthError extends Error {}

interface ExchangeRow {
  access_token: string;
  user_id: string;
  scopes: McpScope[];
}

const buildClient = (accessToken: string): SupabaseClient =>
  new PostgrestClient(`${SUPABASE_URL.replace(/\/+$/, "")}/rest/v1`, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${accessToken}`,
    },
  }) as unknown as SupabaseClient;

let anonClient: SupabaseClient | null = null;

const getAnonClient = (): SupabaseClient => {
  if (!anonClient) {
    anonClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return anonClient;
};

/**
 * Reseta o client anon reutilizado em memoria (uso exclusivo em testes unitarios).
 *
 * @returns Nao retorna valor.
 * @example
 * beforeEach(() => {
 *   resetAnonClientForTests();
 * });
 */
export const resetAnonClientForTests = (): void => {
  anonClient = null;
};

const sanitizeAuthErrorText = (value: string | undefined): string =>
  (value ?? "")
    .replace(/mest_(?:pat|oa)_[A-Za-z0-9_-]+/g, "mest_***")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer ***")
    .trim();

const authenticateApiKey = async (
  apiKey: string,
): Promise<{ supabase: SupabaseClient; userId: string; scopes: McpScope[] }> => {
  if (!MCP_KEY_PATTERN.test(apiKey)) {
    throw new McpAuthError("Unauthorized");
  }

  const anon = getAnonClient();
  const { data, error } = await anon.rpc("exchange_mcp_api_key", { p_key: apiKey });
  const row = (Array.isArray(data) ? data[0] : null) as ExchangeRow | null;

  if (error || !row?.access_token) {
    if (error) {
      console.error("[MCP Auth] Falha na troca da chave:", {
        code: error.code || "unknown",
        message: sanitizeAuthErrorText(error.message) || "unknown",
      });
    }
    throw new McpAuthError("Unauthorized");
  }

  return { supabase: buildClient(row.access_token), userId: row.user_id, scopes: row.scopes };
};

/** @deprecated Fluxo legado com JWT de sessao (expira em 1h). Use chaves `mest_pat_`. */
const authenticateSession = async (
  token: string,
): Promise<{ supabase: SupabaseClient; userId: string; scopes: McpScope[] }> => {
  const {
    data: { user },
    error,
  } = await getAnonClient().auth.getUser(token);

  if (error || !user) {
    throw new McpAuthError("Unauthorized");
  }
  return { supabase: buildClient(token), userId: user.id, scopes: ["read", "write"] };
};

/**
 * Autentica uma requisicao MCP. Aceita chave persistente (`mest_pat_...`),
 * trocada por um JWT de 5 minutos no Postgres, ou JWT de sessao (legado).
 * Em ambos os casos as queries rodam como `authenticated`, com RLS ativo.
 *
 * @param authHeader - Valor do header Authorization
 * @returns Contexto autenticado
 * @throws {McpAuthError} Se a credencial for ausente, invalida, expirada ou revogada
 */
export const authenticateRequest = async (
  authHeader: string | null,
): Promise<AuthenticatedContext> => {
  if (!authHeader?.startsWith("Bearer ")) {
    throw new McpAuthError("Unauthorized");
  }

  const token = authHeader.slice(7).trim();
  const isApiKey = token.startsWith("mest_pat_") || token.startsWith("mest_oa_");
  const { supabase, userId, scopes } = isApiKey
    ? await authenticateApiKey(token)
    : await authenticateSession(token);

  const { data: memberData, error: memberError } = await supabase
    .from("group_members")
    .select("group_id, groups(id, nome)")
    .eq("user_id", userId);

  if (memberError) {
    console.error("[MCP Auth] Erro ao buscar grupos:", {
      code: memberError.code || "unknown",
      message: sanitizeAuthErrorText(memberError.message) || "unknown",
    });
    throw new Error("Erro interno ao validar grupos do usuario");
  }

  return {
    supabase,
    userId,
    groups: memberData
      ? memberData.map((m) => {
          const rawGroup = (
            m as {
              group_id: string;
              groups?: { id?: string; nome?: string } | { id?: string; nome?: string }[] | null;
            }
          ).groups;
          const groupObj = Array.isArray(rawGroup) ? rawGroup[0] : rawGroup;
          const nome =
            typeof groupObj?.nome === "string" && groupObj.nome.trim()
              ? groupObj.nome.trim()
              : undefined;
          return nome ? { id: m.group_id as string, nome } : { id: m.group_id as string };
        })
      : [],
    scopes,
    authMethod: isApiKey ? "api_key" : "session",
  };
};
