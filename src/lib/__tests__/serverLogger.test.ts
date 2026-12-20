import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildErrorFingerprint,
  extractErrorDetails,
  logServerError,
  logServerEvent,
  registerServerLogSink,
  type ServerLogEntry,
} from "../serverLogger";

describe("serverLogger", () => {
  afterEach(() => {
    registerServerLogSink(null);
    vi.restoreAllMocks();
  });

  it("extracts structured fields from Supabase/Postgres error objects", () => {
    const details = extractErrorDetails({
      code: "23514",
      message: 'new row for relation "stock_movements" violates check constraint "stock_movements_origem_check"',
      details: null,
      hint: "Check allowed values",
    });

    expect(details.code).toBe("23514");
    expect(details.message).toContain("stock_movements_origem_check");
    expect(details.hint).toBe("Check allowed values");
  });

  it("builds deterministic low-cardinality fingerprints", () => {
    const fpWithCode = buildErrorFingerprint("mcp.add_stock_item.movement", "23514");
    expect(fpWithCode).toBe("meuestoque:mcp.add_stock_item.movement:23514");

    const fpWithUuid = buildErrorFingerprint(
      "server.http",
      undefined,
      "Failed item 550e8400-e29b-41d4-a716-446655440000 count 42",
    );
    expect(fpWithUuid).toBe("meuestoque:server.http:failed_item_uuid_count_n");
  });

  it("emits JSON to console.error and forwards entry to registered sink", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const received: ServerLogEntry[] = [];
    registerServerLogSink((entry) => {
      received.push(entry);
    });

    const entry = logServerError(
      "mcp.add_stock_item.movement",
      { code: "23514", message: "violates check constraint" },
      { safeMessage: "Falha ao registrar movimentação no histórico de estoque." },
    );

    expect(entry.level).toBe("error");
    expect(entry.service).toBe("meuestoque");
    expect(entry.errorCode).toBe("23514");
    expect(entry.fingerprint).toBe("meuestoque:mcp.add_stock_item.movement:23514");
    expect(received).toHaveLength(1);
    expect(received[0]).toEqual(entry);

    expect(consoleSpy).toHaveBeenCalledTimes(1);
    const parsed = JSON.parse(String(consoleSpy.mock.calls[0]?.[0])) as ServerLogEntry;
    expect(parsed.fingerprint).toBe("meuestoque:mcp.add_stock_item.movement:23514");
  });

  it("does not throw when the registered sink throws", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    registerServerLogSink(() => {
      throw new Error("disk full");
    });

    expect(() =>
      logServerEvent("warn", "server.disk", "Disk usage warning"),
    ).not.toThrow();
  });
});
