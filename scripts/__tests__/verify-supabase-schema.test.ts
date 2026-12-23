import { describe, expect, it, vi } from "vitest";
import { EXIT_CODES, verifySupabaseSchema } from "../verify-supabase-schema.mjs";

describe("verify-supabase-schema", () => {
  it("returns CONFIG_ERROR when Supabase URL or API key is missing", async () => {
    const res = await verifySupabaseSchema({
      supabaseUrl: "",
      anonKey: "",
      serviceRoleKey: "",
    });

    expect(res.ok).toBe(false);
    expect(res.code).toBe(EXIT_CODES.CONFIG_ERROR);
    expect(res.failures[0]?.table).toBe("config");
  });

  it("returns SUCCESS when all schema checks respond 200 OK", async () => {
    const fetchMock = vi.fn(async () => new Response("[]", { status: 200 }));

    const res = await verifySupabaseSchema({
      supabaseUrl: "https://example.supabase.co",
      anonKey: "anon-key",
      serviceRoleKey: "",
      email: "",
      password: "",
      fetchImpl: fetchMock as unknown as typeof fetch,
      checks: [
        { table: "items", select: "id,urgente", migration: "m1.sql" },
        { table: "profiles", select: "id,last_seen_app_version", migration: "m2.sql" },
      ],
    });

    expect(res.ok).toBe(true);
    expect(res.code).toBe(EXIT_CODES.SUCCESS);
    expect(res.failures).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns SCHEMA_DRIFT with missing column/table details when PostgREST rejects schema", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/v1/token")) {
        return new Response(JSON.stringify({ access_token: "jwt-123" }), { status: 200 });
      }
      if (url.includes("/rest/v1/items")) {
        return new Response(
          JSON.stringify({ code: "42703", message: "column items.urgente does not exist" }),
          { status: 400 },
        );
      }
      return new Response("[]", { status: 200 });
    });

    const res = await verifySupabaseSchema({
      supabaseUrl: "https://example.supabase.co",
      anonKey: "anon-key",
      email: "qa@example.com",
      password: "secret",
      fetchImpl: fetchMock as unknown as typeof fetch,
      checks: [
        { table: "items", select: "id,urgente", migration: "20261223_01_add_urgente_to_items.sql" },
        { table: "stock_incidents", select: "id", migration: "20261222_01_stock_incidents_and_loss_rpc.sql" },
      ],
    });

    expect(res.ok).toBe(false);
    expect(res.code).toBe(EXIT_CODES.SCHEMA_DRIFT);
    expect(res.failures).toHaveLength(1);
    expect(res.failures[0]).toMatchObject({
      table: "items",
      migration: "20261223_01_add_urgente_to_items.sql",
      errorCode: "42703",
    });
  });
});
