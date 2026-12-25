// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { globalRegistry } from "zod/v4/core";
import * as authModule from "../auth";
import {
  compileToolDefinitions,
  CORE_PROFILE_TOOLS,
  filterCompiledTools,
  getAllowedToolsForProfiles,
} from "../profiles";
import { registerBeverageTools } from "../tools/beverages";
import { registerContextTools } from "../tools/contextTools";
import { registerFreezerTools } from "../tools/freezer";
import { registerInsightTools } from "../tools/insights";
import { registerListTools } from "../tools/list";
import { registerStockTools } from "../tools/stock";
import { registerSuggestionTools } from "../tools/suggestions";
import mcpHandler, { resetMcpHandlerCacheForTests } from "../../../api/mcp";

vi.mock("../auth", async (importOriginal) => {
  const actual = await importOriginal<typeof authModule>();
  return {
    ...actual,
    authenticateRequest: vi.fn(),
  };
});

describe("MCP per-request memory stability regression (GH #148)", () => {
  beforeEach(async () => {
    await resetMcpHandlerCacheForTests();
    vi.clearAllMocks();
    vi.mocked(authModule.authenticateRequest).mockResolvedValue({
      userId: "user-mem-test",
      scopes: ["read", "write"],
      groups: [{ id: "group-mem-1", nome: "Casa" }],
      authMethod: "api_key",
      supabase: {
        from: () => ({
          select: () => ({
            eq: () => ({
              is: async () => ({ data: [], error: null }),
              order: () => ({ limit: async () => ({ data: [], error: null }) }),
            }),
          }),
        }),
      } as unknown as authModule.AuthenticatedContext["supabase"],
    });
  });

  it("does not allocate new Zod schemas into globalRegistry across repeated requests", async () => {
    const makeListReq = (id: number): Request =>
      new Request("https://meuestoque.test/api/mcp", {
        method: "POST",
        headers: {
          Authorization: "Bearer mest_pat_test",
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id, method: "tools/list", params: {} }),
      });

    // Warm up compiled tool registry and handler cache
    const firstReq = makeListReq(0);
    const warmup = await mcpHandler(firstReq);
    expect(warmup.status).toBe(200);
    await warmup.text();
    expect("auth" in firstReq).toBe(false);

    const addSpy = vi.spyOn(globalRegistry, "add");
    try {
      for (let i = 1; i <= 100; i += 1) {
        const res = await mcpHandler(makeListReq(i));
        expect(res.status).toBe(200);
        await res.text();
      }
      expect(addSpy).not.toHaveBeenCalled();
    } finally {
      addSpy.mockRestore();
    }
  });

  it("compiles all 41 tool definitions once and filters them by profile without re-registering", () => {
    const compiled = compileToolDefinitions([
      registerContextTools,
      registerListTools,
      registerStockTools,
      registerInsightTools,
      registerFreezerTools,
      registerBeverageTools,
      registerSuggestionTools,
    ]);
    expect(compiled).toHaveLength(41);
    expect(filterCompiledTools(compiled, null)).toBe(compiled);

    const coreOnly = filterCompiledTools(compiled, getAllowedToolsForProfiles(["core"]));
    expect(coreOnly).toHaveLength(CORE_PROFILE_TOOLS.length);
    expect(new Set(coreOnly.map((t) => t.name))).toEqual(new Set(CORE_PROFILE_TOOLS));
  });
});
