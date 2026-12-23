import { describe, expect, it, vi } from "vitest";
import { getCurrentAppVersion } from "../../lib/appUpdates";
import { CORE_PROFILE_TOOLS } from "../profiles";
import { registerContextTools } from "../tools/contextTools";

interface RegisteredTool {
  name: string;
  config: {
    annotations?: {
      readOnlyHint?: boolean;
      destructiveHint?: boolean;
      idempotentHint?: boolean;
    };
  };
  handler: (
    args: Record<string, unknown>,
    extra: unknown,
  ) => Promise<{ isError?: boolean; content: Array<{ type: string; text: string }> }>;
}

const collectContextTools = (): Map<string, RegisteredTool> => {
  const map = new Map<string, RegisteredTool>();
  const mockServer = {
    registerTool: (
      name: string,
      config: RegisteredTool["config"],
      handler: RegisteredTool["handler"],
    ) => {
      map.set(name, { name, config, handler });
    },
  };
  registerContextTools(mockServer);
  return map;
};

describe("MCP App Updates (GH #122 / APE-2353)", () => {
  it("registers get_app_updates and mark_app_updates_seen in CORE_PROFILE_TOOLS", () => {
    expect(CORE_PROFILE_TOOLS).toContain("get_app_updates");
    expect(CORE_PROFILE_TOOLS).toContain("mark_app_updates_seen");
  });

  it("get_context includes app_updates with unread status and assistant_hint when version differs", async () => {
    const tools = collectContextTools();
    const getContext = tools.get("get_context")!;
    const currentVersion = getCurrentAppVersion();

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockResolvedValue({
              data: [{ last_seen_mcp_version: "1.0.0" }],
              error: null,
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      }),
    };

    const res = await getContext.handler(
      {},
      {
        authInfo: {
          userId: "user-1",
          groups: [{ id: "g1", nome: "Casa" }],
          scopes: ["read"],
          supabase: fakeSupabase,
        },
      },
    );

    expect(res.isError).toBeUndefined();
    const parsed = JSON.parse(res.content[0].text);
    expect(parsed.app_updates.current_version).toBe(currentVersion);
    expect(parsed.app_updates.last_seen_version).toBe("1.0.0");
    expect(parsed.app_updates.has_unread_updates).toBe(true);
    expect(parsed.app_updates.recent_releases.length).toBeGreaterThan(0);
    expect(parsed.app_updates.assistant_hint).toContain(`v${currentVersion}`);
  });

  it("get_app_updates returns has_unread_updates=false and null assistant_hint when already seen", async () => {
    const tools = collectContextTools();
    const getAppUpdates = tools.get("get_app_updates")!;
    const currentVersion = getCurrentAppVersion();

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({
          data: [{ last_seen_mcp_version: currentVersion }],
          error: null,
        }),
      })),
    };

    const res = await getAppUpdates.handler(
      { limit: 2 },
      {
        authInfo: {
          userId: "user-1",
          groups: [],
          scopes: ["read"],
          supabase: fakeSupabase,
        },
      },
    );

    expect(res.isError).toBeUndefined();
    const parsed = JSON.parse(res.content[0].text);
    expect(parsed.current_version).toBe(currentVersion);
    expect(parsed.last_seen_version).toBe(currentVersion);
    expect(parsed.has_unread_updates).toBe(false);
    expect(parsed.assistant_hint).toBeNull();
    expect(parsed.recent_releases).toHaveLength(2);
  });

  it("mark_app_updates_seen updates profiles.last_seen_mcp_version and enforces write scope", async () => {
    const tools = collectContextTools();
    const markSeen = tools.get("mark_app_updates_seen")!;
    const currentVersion = getCurrentAppVersion();

    const eqMock = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn(() => ({ eq: eqMock }));
    const fakeSupabase = {
      from: vi.fn(() => ({ update: updateMock })),
    };

    await expect(
      markSeen.handler(
        {},
        {
          authInfo: {
            userId: "user-1",
            groups: [],
            scopes: ["read"],
            supabase: fakeSupabase,
          },
        },
      ),
    ).rejects.toThrow("somente leitura");

    const res = await markSeen.handler(
      {},
      {
        authInfo: {
          userId: "user-1",
          groups: [],
          scopes: ["read", "write"],
          supabase: fakeSupabase,
        },
      },
    );

    expect(res.isError).toBeUndefined();
    expect(fakeSupabase.from).toHaveBeenCalledWith("profiles");
    expect(updateMock).toHaveBeenCalledWith({ last_seen_mcp_version: currentVersion });
    expect(eqMock).toHaveBeenCalledWith("id", "user-1");

    const parsed = JSON.parse(res.content[0].text);
    expect(parsed).toEqual({
      success: true,
      last_seen_mcp_version: currentVersion,
      current_version: currentVersion,
    });
  });

  it("mark_app_updates_seen returns generic DATABASE_ERROR without leaking raw database error", async () => {
    const tools = collectContextTools();
    const markSeen = tools.get("mark_app_updates_seen")!;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const fakeSupabase = {
      from: vi.fn(() => ({
        update: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({
            error: { code: "42703", message: "column last_seen_mcp_version does not exist" },
          }),
        })),
      })),
    };

    const res = await markSeen.handler(
      { version: "1.43.1" },
      {
        authInfo: {
          userId: "user-1",
          groups: [],
          scopes: ["write"],
          supabase: fakeSupabase,
        },
      },
    );

    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[DATABASE_ERROR]");
    expect(res.content[0].text).not.toContain("42703");
    errorSpy.mockRestore();
  });
});
