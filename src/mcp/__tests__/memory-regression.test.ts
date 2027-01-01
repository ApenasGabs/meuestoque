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
import { registerRecipeTools } from "../tools/recipes";
import { registerSuggestionTools } from "../tools/suggestions";
import mcpHandler, {
  MCP_SERVER_INSTRUCTIONS,
  resetMcpHandlerCacheForTests,
} from "../../../api/mcp";

interface JsonRpcTestPayload {
  result?: {
    isError?: boolean;
    instructions?: string;
    serverInfo?: { name?: string; version?: string };
    content?: Array<{ text?: string }>;
  };
}

const parseJsonRpcPayload = (rawBody: string): JsonRpcTestPayload => {
  const trimmed = rawBody.trim();
  if (trimmed.startsWith("data:") || trimmed.includes("\ndata:")) {
    const dataLine = trimmed
      .split("\n")
      .find((line) => line.startsWith("data:"))
      ?.slice("data:".length)
      .trim();
    return JSON.parse(dataLine || "{}") as JsonRpcTestPayload;
  }
  return JSON.parse(trimmed) as JsonRpcTestPayload;
};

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
        from: () => {
          const emptyResult = Promise.resolve({ data: [], error: null });
          const builder = {
            select: () => builder,
            eq: () => builder,
            is: () => emptyResult,
            order: () => ({ limit: () => emptyResult }),
            then: emptyResult.then.bind(emptyResult),
          };
          return builder;
        },
      } as unknown as authModule.AuthenticatedContext["supabase"],
    });
  });

  it(
    "does not allocate new Zod schemas into globalRegistry across repeated requests",
    async () => {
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
    },
    15_000,
  );

  it("returns MCP_SERVER_INSTRUCTIONS in initialize handshake response", async () => {
    const req = new Request("https://meuestoque.test/api/mcp", {
      method: "POST",
      headers: {
        Authorization: "Bearer mest_pat_test",
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "vitest-client", version: "1.0.0" },
        },
      }),
    });

    const res = await mcpHandler(req);
    expect(res.status).toBe(200);
    const payload = parseJsonRpcPayload(await res.text());
    expect(payload.result?.serverInfo).toEqual({
      name: "meuestoque-mcp",
      version: "1.0.0",
    });
    expect(payload.result?.instructions).toBe(MCP_SERVER_INSTRUCTIONS);
  });

  it("propagates authInfo on tools/call (get_context) without leaking Zod schemas", async () => {
    const makeCallReq = (id: number): Request =>
      new Request("https://meuestoque.test/api/mcp", {
        method: "POST",
        headers: {
          Authorization: "Bearer mest_pat_test",
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id,
          method: "tools/call",
          params: {
            name: "get_context",
            arguments: {},
          },
        }),
      });

    // Warm up handler cache
    const warmup = await mcpHandler(makeCallReq(0));
    expect(warmup.status).toBe(200);
    const warmupPayload = parseJsonRpcPayload(await warmup.text());
    expect(warmupPayload.result?.isError).not.toBe(true);
    const warmupContext = JSON.parse(warmupPayload.result?.content?.[0]?.text || "{}") as {
      grupo_ativo_id?: string;
      grupo_ativo_nome?: string;
    };
    expect(warmupContext.grupo_ativo_id).toBe("group-mem-1");
    expect(warmupContext.grupo_ativo_nome).toBe("Casa");

    const addSpy = vi.spyOn(globalRegistry, "add");
    try {
      for (let i = 1; i <= 25; i += 1) {
        const res = await mcpHandler(makeCallReq(i));
        expect(res.status).toBe(200);
        const payload = parseJsonRpcPayload(await res.text());
        expect(payload.result?.isError).not.toBe(true);
      }
      expect(addSpy).not.toHaveBeenCalled();
    } finally {
      addSpy.mockRestore();
    }
  });

  it("compiles all 46 tool definitions once and filters them by profile without re-registering", () => {
    const compiled = compileToolDefinitions([
      registerContextTools,
      registerListTools,
      registerStockTools,
      registerInsightTools,
      registerFreezerTools,
      registerBeverageTools,
      registerSuggestionTools,
      registerRecipeTools,
    ]);
    expect(compiled).toHaveLength(46);
    expect(filterCompiledTools(compiled, null)).toBe(compiled);

    const coreOnly = filterCompiledTools(compiled, getAllowedToolsForProfiles(["core"]));
    expect(coreOnly).toHaveLength(CORE_PROFILE_TOOLS.length);
    expect(new Set(coreOnly.map((t) => t.name))).toEqual(new Set(CORE_PROFILE_TOOLS));
  });
});
