import { describe, expect, it, vi } from "vitest";
import { ADMIN_PROFILE_TOOLS, CORE_PROFILE_TOOLS } from "../profiles";
import { registerSuggestionTools } from "../tools/suggestions";
import type { AuthenticatedContext } from "../auth";

type ToolHandler = (
  args: Record<string, unknown>,
  extra: { authInfo?: AuthenticatedContext },
) => Promise<{
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  content: Array<{ type: string; text: string }>;
}>;

const buildToolRegistry = (): Map<string, ToolHandler> => {
  const handlers = new Map<string, ToolHandler>();
  const mockServer = {
    registerTool: (name: string, _config: unknown, handler: ToolHandler) => {
      handlers.set(name, handler);
    },
  };
  registerSuggestionTools(mockServer);
  return handlers;
};

describe("MCP suggestion tools", () => {
  it("registra as tools nos perfis core e admin corretamente", () => {
    expect(CORE_PROFILE_TOOLS).toContain("create_suggestion");
    expect(CORE_PROFILE_TOOLS).toContain("list_my_suggestions");
    expect(CORE_PROFILE_TOOLS).toContain("mark_suggestion_notification_seen");
    expect(ADMIN_PROFILE_TOOLS).toContain("manage_suggestions");
  });

  it("create_suggestion insere registro para o usuario autenticado", async () => {
    const handlers = buildToolRegistry();
    const createHandler = handlers.get("create_suggestion");
    expect(createHandler).toBeDefined();

    const createdRow = {
      id: "11111111-1111-4111-8111-111111111111",
      user_id: "user-1",
      type: "melhoria",
      title: "Atalho de validade",
      description: "Mostrar alerta rapido no topo",
      status: "aberta",
      resolution_note: null,
      resolved_in_version: null,
      app_version: "1.46.6",
      resolved_at: null,
      resolved_by: null,
      notified_seen_at: null,
      created_at: "2026-12-24T00:00:00.000Z",
      updated_at: "2026-12-24T00:00:00.000Z",
    };

    const single = vi.fn().mockResolvedValue({ data: createdRow, error: null });
    const select = vi.fn().mockReturnValue({ single });
    const insert = vi.fn().mockReturnValue({ select });
    const from = vi.fn().mockReturnValue({ insert });

    const authInfo = {
      userId: "user-1",
      scopes: ["read", "write"],
      groups: [],
      supabase: { from },
    } as unknown as AuthenticatedContext;

    const result = await createHandler!(
      {
        type: "melhoria",
        title: "Atalho de validade",
        description: "Mostrar alerta rapido no topo",
      },
      { authInfo },
    );

    expect(result.isError).toBeUndefined();
    expect(from).toHaveBeenCalledWith("user_suggestions");
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: "user-1",
        type: "melhoria",
        status: "aberta",
      }),
    );
  });

  it("manage_suggestions bloqueia usuarios sem is_admin = true", async () => {
    const handlers = buildToolRegistry();
    const manageHandler = handlers.get("manage_suggestions");
    expect(manageHandler).toBeDefined();

    const eq = vi.fn().mockResolvedValue({ data: [{ is_admin: false }], error: null });
    const select = vi.fn().mockReturnValue({ eq });
    const from = vi.fn().mockReturnValue({ select });

    const authInfo = {
      userId: "user-common",
      scopes: ["read", "write"],
      groups: [],
      supabase: { from },
    } as unknown as AuthenticatedContext;

    const result = await manageHandler!({ action: "list" }, { authInfo });

    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toContain("administradores");
  });

  it("manage_suggestions permite ao admin marcar sugestao como atendida", async () => {
    const handlers = buildToolRegistry();
    const manageHandler = handlers.get("manage_suggestions");
    expect(manageHandler).toBeDefined();

    const updatedRow = {
      id: "11111111-1111-4111-8111-111111111111",
      user_id: "user-2",
      type: "bug",
      title: "Erro no modal",
      description: "Corrigir scroll",
      status: "atendida",
      resolution_note: "Corrigido na v1.47.0",
      resolved_in_version: "1.47.0",
      app_version: "1.46.6",
      resolved_at: "2026-12-24T01:00:00.000Z",
      resolved_by: "admin-1",
      notified_seen_at: null,
      created_at: "2026-12-24T00:00:00.000Z",
      updated_at: "2026-12-24T01:00:00.000Z",
    };

    const from = vi.fn((table: string) => {
      if (table === "profiles") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: [{ is_admin: true }], error: null }),
          }),
        };
      }
      return {
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({ data: updatedRow, error: null }),
            }),
          }),
        }),
      };
    });

    const authInfo = {
      userId: "admin-1",
      scopes: ["read", "write"],
      groups: [],
      supabase: { from },
    } as unknown as AuthenticatedContext;

    const result = await manageHandler!(
      {
        action: "update",
        suggestion_id: "11111111-1111-4111-8111-111111111111",
        status: "atendida",
        resolution_note: "Corrigido na v1.47.0",
        resolved_in_version: "1.47.0",
      },
      { authInfo },
    );

    expect(result.isError).toBeUndefined();
    expect(result.content[0]?.text).toContain("marcada como atendida");
  });
});
