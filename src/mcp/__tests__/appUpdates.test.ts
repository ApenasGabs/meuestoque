import { describe, expect, it, vi } from "vitest";
import { MCP_SERVER_INSTRUCTIONS } from "../../../api/mcp";
import {
  buildAppUpdatesPayload,
  buildUserFacingHighlights,
  compareSemver,
  getCurrentAppVersion,
} from "../../lib/appUpdates";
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

  it("exposes user-facing updates guidance in MCP server instructions instead of data payload", () => {
    expect(MCP_SERVER_INSTRUCTIONS).toContain("app_updates.has_unread_updates");
    expect(MCP_SERVER_INSTRUCTIONS).toContain("destaques_para_usuario");
    expect(MCP_SERVER_INSTRUCTIONS).toContain("de forma descontraída");
    expect(MCP_SERVER_INSTRUCTIONS).toContain("attended_suggestions.has_unread_attended");
  });

  it("filters out fixes and internal/technical scopes in buildUserFacingHighlights", () => {
    const releases = [
      {
        version: "1.48.0",
        date: "2026-12-24",
        features: [
          "implementa UI da aba Adega (/adega) (Closes [#112](https://github.com/ApenasGabs/meuestoque/issues/112))",
          "mcp: nova tool de bebidas ([#147](https://github.com/ApenasGabs/meuestoque/pull/147))",
          "**db:** add stock_incidents table and loss RPC (#130)",
          "test: cobrir fluxo de bebidas (#131)",
          "**release:** automatizar sync de changelog",
          "**e2e:** adicionar spec de smoke",
          "**scripts:** ajustar helper de build",
        ],
        fixes: ["corrige contraste dark mode", "**e2e:** aguardar transicao"],
      },
      {
        version: "1.47.1",
        date: "2026-12-24",
        features: [],
        fixes: ["**release:** sync changelogSnapshot"],
      },
    ];

    const highlights = buildUserFacingHighlights(releases);
    expect(highlights).toEqual([
      {
        version: "1.48.0",
        date: "2026-12-24",
        resumo: "Implementa UI da aba Adega (/adega)",
      },
      {
        version: "1.48.0",
        date: "2026-12-24",
        resumo: "Nova tool de bebidas",
      },
    ]);

    const fixOnlyPayload = buildAppUpdatesPayload("1.47.0", 5, {
      releases: [releases[1]],
      currentVersion: "1.47.1",
    });
    expect(fixOnlyPayload.has_unread_updates).toBe(false);
    expect(fixOnlyPayload.destaques_para_usuario).toEqual([]);
  });

  it("handles semver pre-releases, v-prefix, newer lastSeenVersion, null lastSeenVersion, and invalid limits", () => {
    expect(compareSemver("1.48.0", "1.48.0-beta.1")).toBe(1);
    expect(compareSemver("1.48.0-beta.1", "1.48.0")).toBe(-1);
    expect(compareSemver("1.48.0-beta.2", "1.48.0-beta.1")).toBe(1);
    expect(compareSemver("v1.48.0", "1.48.0")).toBe(0);

    const sampleReleases = [
      {
        version: "1.48.0",
        date: "2026-12-24",
        features: ["Nova aba Adega (#112)"],
        fixes: [],
      },
    ];

    const fromPrerelease = buildAppUpdatesPayload("1.48.0-beta.1", 5, {
      releases: sampleReleases,
      currentVersion: "1.48.0",
    });
    expect(fromPrerelease.has_unread_updates).toBe(true);

    const rollbackOrStaging = buildAppUpdatesPayload("1.49.0", 5, {
      releases: sampleReleases,
      currentVersion: "1.48.0",
    });
    expect(rollbackOrStaging.has_unread_updates).toBe(false);

    const vPrefixedSame = buildAppUpdatesPayload("v1.48.0", 5, {
      releases: sampleReleases,
      currentVersion: "1.48.0",
    });
    expect(vPrefixedSame.has_unread_updates).toBe(false);

    const firstTimeUser = buildAppUpdatesPayload(null, 0, {
      releases: sampleReleases,
      currentVersion: "1.48.0",
    });
    expect(firstTimeUser.has_unread_updates).toBe(true);
    expect(firstTimeUser.destaques_para_usuario).toHaveLength(1);
  });

  it("get_context includes neutral app_updates with destaques_para_usuario and no assistant_hint", async () => {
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
    expect(parsed.app_updates.destaques_para_usuario.length).toBeGreaterThan(0);
    expect(parsed.app_updates.assistant_hint).toBeUndefined();
    expect(parsed.app_updates.recent_releases).toBeUndefined();
    expect(parsed.attended_suggestions.assistant_hint).toBeUndefined();
  });

  it("get_app_updates returns neutral payload and optionally includes technical releases", async () => {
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
    expect(parsed.assistant_hint).toBeUndefined();
    expect(parsed.recent_releases).toBeUndefined();
    expect(parsed.destaques_para_usuario.length).toBeLessThanOrEqual(2);

    const techRes = await getAppUpdates.handler(
      { limit: 2, include_technical: true },
      {
        authInfo: {
          userId: "user-1",
          groups: [],
          scopes: ["read"],
          supabase: fakeSupabase,
        },
      },
    );
    const parsedTech = JSON.parse(techRes.content[0].text);
    expect(parsedTech.recent_releases).toHaveLength(2);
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
