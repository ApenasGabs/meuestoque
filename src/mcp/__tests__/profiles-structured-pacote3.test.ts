import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  ADMIN_PROFILE_TOOLS,
  ANALYTICS_PROFILE_TOOLS,
  CORE_PROFILE_TOOLS,
  createProfileScopedServer,
  getAllowedToolsForProfiles,
  parseMcpProfiles,
} from "../profiles";
import { mcpErrorResult, mcpJsonResult, mcpTextResult } from "../responses";
import { registerBeverageTools } from "../tools/beverages";
import { registerContextTools } from "../tools/contextTools";
import { registerFreezerTools } from "../tools/freezer";
import { registerInsightTools } from "../tools/insights";
import { registerListTools } from "../tools/list";
import { registerStockTools } from "../tools/stock";
import { registerRecipeTools } from "../tools/recipes";
import { registerSuggestionTools } from "../tools/suggestions";
import * as authModule from "../auth";
import mcpHandler from "../../../api/mcp";

vi.mock("../auth", async (importOriginal) => {
  const actual = await importOriginal<typeof authModule>();
  return {
    ...actual,
    authenticateRequest: vi.fn(),
  };
});

const collectRegisteredToolNames = (allowedTools: Set<string> | null): string[] => {
  const names: string[] = [];
  const mockServer = {
    registerTool: (name: string) => {
      names.push(name);
    },
  };
  const scoped = createProfileScopedServer(mockServer, allowedTools);
  registerContextTools(scoped);
  registerListTools(scoped);
  registerStockTools(scoped);
  registerInsightTools(scoped);
  registerFreezerTools(scoped);
  registerBeverageTools(scoped);
  registerSuggestionTools(scoped);
  registerRecipeTools(scoped);
  return names;
};

const parseSseOrJsonBody = async (res: Response): Promise<Record<string, unknown>> => {
  const text = await res.text();
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream")) {
    const dataLine = text
      .split("\n")
      .find((line) => line.startsWith("data: "));
    if (!dataLine) {
      throw new Error(`No data line found in SSE response: ${text}`);
    }
    return JSON.parse(dataLine.slice("data: ".length)) as Record<string, unknown>;
  }
  return JSON.parse(text) as Record<string, unknown>;
};

describe("MCP Pacote 3/3 — Profiles & structuredContent (Issue #88)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authModule.authenticateRequest).mockResolvedValue({
      userId: "user-1",
      scopes: ["read", "write"],
      groups: [{ id: "group-1", nome: "Casa" }],
      authMethod: "api_key",
      supabase: {} as authModule.AuthenticatedContext["supabase"],
    });
  });

  it("parses valid, combined, empty and invalid profile query values", () => {
    expect(parseMcpProfiles(null)).toEqual({ ok: true, profiles: ["full"], key: "full" });
    expect(parseMcpProfiles("")).toEqual({ ok: true, profiles: ["full"], key: "full" });
    expect(parseMcpProfiles("core")).toEqual({ ok: true, profiles: ["core"], key: "core" });
    expect(parseMcpProfiles(" core , ANALYTICS ")).toEqual({
      ok: true,
      profiles: ["analytics", "core"],
      key: "analytics,core",
    });
    expect(parseMcpProfiles("core,full")).toEqual({
      ok: true,
      profiles: ["full"],
      key: "full",
    });

    const invalid = parseMcpProfiles("core,unknown_profile");
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.invalidProfiles).toEqual(["unknown_profile"]);
    }

    const emptyTokens = parseMcpProfiles(" , ");
    expect(emptyTokens.ok).toBe(false);
  });

  it("covers all 46 tools across core, analytics and admin without orphans", () => {
    const allTools = collectRegisteredToolNames(null);
    expect(allTools).toHaveLength(46);

    expect(CORE_PROFILE_TOOLS).toHaveLength(31);
    expect(ANALYTICS_PROFILE_TOOLS).toHaveLength(9);
    expect(ADMIN_PROFILE_TOOLS).toHaveLength(6);

    const union = new Set([
      ...CORE_PROFILE_TOOLS,
      ...ANALYTICS_PROFILE_TOOLS,
      ...ADMIN_PROFILE_TOOLS,
    ]);
    expect(union).toEqual(new Set(allTools));

    const coreAllowed = getAllowedToolsForProfiles(["core"]);
    expect(new Set(collectRegisteredToolNames(coreAllowed))).toEqual(new Set(CORE_PROFILE_TOOLS));
  });

  it("returns HTTP 400 when ?profile= contains an unknown profile", async () => {
    const req = new Request("https://meuestoque.apenasgabs.dev/api/mcp?profile=bogus", {
      method: "POST",
      headers: {
        Authorization: "Bearer mest_pat_test",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });

    const res = await mcpHandler(req);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; invalid_profiles: string[] };
    expect(body.error).toBe("Invalid profile");
    expect(body.invalid_profiles).toEqual(["bogus"]);
  });

  it("filters tools/list by ?profile=core and reduces payload size while keeping default full", async () => {
    const makeListRequest = (query: string): Request =>
      new Request(`https://meuestoque.apenasgabs.dev/api/mcp${query}`, {
        method: "POST",
        headers: {
          Authorization: "Bearer mest_pat_test",
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });

    const fullRes = await mcpHandler(makeListRequest(""));
    expect(fullRes.status).toBe(200);
    const fullBody = await parseSseOrJsonBody(fullRes);
    const fullTools = (fullBody.result as { tools: Array<{ name: string; outputSchema?: unknown }> })
      .tools;
    expect(fullTools).toHaveLength(46);
    expect(fullTools.every((t) => t.outputSchema === undefined)).toBe(true);

    const coreRes = await mcpHandler(makeListRequest("?profile=core"));
    expect(coreRes.status).toBe(200);
    const coreBody = await parseSseOrJsonBody(coreRes);
    const coreTools = (coreBody.result as { tools: Array<{ name: string }> }).tools;
    expect(coreTools).toHaveLength(31);
    expect(new Set(coreTools.map((t) => t.name))).toEqual(new Set(CORE_PROFILE_TOOLS));

    const encoder = new TextEncoder();
    const fullBytes = encoder.encode(JSON.stringify(fullTools)).length;
    const coreBytes = encoder.encode(JSON.stringify(coreTools)).length;
    expect(coreBytes).toBeLessThan(fullBytes * 0.78);

    const combinedRes = await mcpHandler(makeListRequest("?profile=core,analytics"));
    expect(combinedRes.status).toBe(200);
    const combinedBody = await parseSseOrJsonBody(combinedRes);
    const combinedTools = (combinedBody.result as { tools: Array<{ name: string }> }).tools;
    expect(combinedTools).toHaveLength(40);

    // Sequential profile switching (core -> admin -> core) must not bleed mcpHandlerCache entries
    const seqCore1 = await mcpHandler(makeListRequest("?profile=core"));
    const seqCore1Tools = (
      (await parseSseOrJsonBody(seqCore1)).result as { tools: Array<{ name: string }> }
    ).tools;
    expect(new Set(seqCore1Tools.map((t) => t.name))).toEqual(new Set(CORE_PROFILE_TOOLS));

    const seqAdmin = await mcpHandler(makeListRequest("?profile=admin"));
    const seqAdminTools = (
      (await parseSseOrJsonBody(seqAdmin)).result as { tools: Array<{ name: string }> }
    ).tools;
    expect(new Set(seqAdminTools.map((t) => t.name))).toEqual(new Set(ADMIN_PROFILE_TOOLS));

    const seqCore2 = await mcpHandler(makeListRequest("?profile=core"));
    const seqCore2Tools = (
      (await parseSseOrJsonBody(seqCore2)).result as { tools: Array<{ name: string }> }
    ).tools;
    expect(new Set(seqCore2Tools.map((t) => t.name))).toEqual(new Set(CORE_PROFILE_TOOLS));
  });

  it("attaches object-shaped structuredContent to json, array, text and error tool responses", () => {
    const objRes = mcpJsonResult({ list_id: "l1", items: [] });
    expect(objRes.structuredContent).toEqual({ list_id: "l1", items: [] });
    expect(JSON.parse(objRes.content[0].text)).toEqual({ list_id: "l1", items: [] });

    const arrRes = mcpJsonResult([{ id: "i1" }, { id: "i2" }]);
    expect(arrRes.structuredContent).toEqual({
      items: [{ id: "i1" }, { id: "i2" }],
      count: 2,
    });
    expect(JSON.parse(arrRes.content[0].text)).toEqual([{ id: "i1" }, { id: "i2" }]);

    const textRes = mcpTextResult("Item adicionado com sucesso.");
    expect(textRes.structuredContent).toEqual({
      ok: true,
      message: "Item adicionado com sucesso.",
    });

    const errRes = mcpErrorResult("NOT_FOUND", "Item não encontrado.");
    expect(errRes.isError).toBe(true);
    expect(errRes.content[0].text).toBe("[NOT_FOUND] Item não encontrado.");
    expect(errRes.structuredContent).toEqual({
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: "Item não encontrado.",
      },
    });
  });
});
