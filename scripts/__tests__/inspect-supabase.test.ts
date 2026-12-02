import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import pg from "pg";
import {
  EXIT_CODES,
  buildClientConfig,
  isSupabaseCloudflareApiHost,
  isUnreachableNetworkError,
  main,
  parseConnectionHostname,
} from "../inspect-supabase.js";

describe("inspect-supabase helpers", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const originalSupabaseDbUrl = process.env.SUPABASE_DB_URL;
  const originalExitCode = process.exitCode;

  beforeEach(() => {
    delete process.env.DATABASE_URL;
    delete process.env.SUPABASE_DB_URL;
    process.exitCode = undefined;
  });

  afterEach(() => {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }

    if (originalSupabaseDbUrl === undefined) {
      delete process.env.SUPABASE_DB_URL;
    } else {
      process.env.SUPABASE_DB_URL = originalSupabaseDbUrl;
    }

    process.exitCode = originalExitCode;
    vi.restoreAllMocks();
  });

  it("extracts hostname from valid Postgres URLs and returns empty string on invalid URLs", () => {
    expect(
      parseConnectionHostname("postgresql://postgres:secret@aws-0-sa-east-1.pooler.supabase.com:5432/postgres"),
    ).toBe("aws-0-sa-east-1.pooler.supabase.com");
    expect(parseConnectionHostname("not-a-url")).toBe("");
  });

  it("identifies Cloudflare REST API Supabase hostnames without misclassifying DB/pooler hosts", () => {
    expect(isSupabaseCloudflareApiHost("sbnurprrijjmxntuxvhs.supabase.co")).toBe(true);
    expect(isSupabaseCloudflareApiHost("db.sbnurprrijjmxntuxvhs.supabase.co")).toBe(false);
    expect(isSupabaseCloudflareApiHost("aws-0-sa-east-1.pooler.supabase.com")).toBe(false);
    expect(isSupabaseCloudflareApiHost("localhost")).toBe(false);
    expect(isSupabaseCloudflareApiHost("")).toBe(false);
  });

  it("detects unreachable network errors including Node AggregateError payloads", () => {
    const timedOut = Object.assign(new Error("connect ETIMEDOUT"), { code: "ETIMEDOUT" });
    const aggregate = Object.assign(new Error("AggregateError"), {
      code: "ETIMEDOUT",
      errors: [timedOut],
    });
    const nestedAggregate = Object.assign(new Error("outer"), {
      errors: [Object.assign(new Error("inner"), { code: "ENETUNREACH" })],
    });
    const authError = Object.assign(new Error("password authentication failed"), { code: "28P01" });

    expect(isUnreachableNetworkError(timedOut)).toBe(true);
    expect(isUnreachableNetworkError(aggregate)).toBe(true);
    expect(isUnreachableNetworkError(nestedAggregate)).toBe(true);
    expect(isUnreachableNetworkError(authError)).toBe(false);
    expect(isUnreachableNetworkError(null)).toBe(false);
  });

  it("configures fast timeout and SSL for remote hosts while keeping localhost non-SSL", () => {
    const remoteConfig = buildClientConfig(
      "postgresql://postgres:secret@aws-0-sa-east-1.pooler.supabase.com:5432/postgres",
    );
    expect(remoteConfig.connectionTimeoutMillis).toBe(10_000);
    expect(remoteConfig.ssl).toEqual({ rejectUnauthorized: false });

    const localConfig = buildClientConfig("postgresql://postgres:postgres@localhost:54322/postgres");
    expect(localConfig.connectionTimeoutMillis).toBe(10_000);
    expect(localConfig.ssl).toBeUndefined();

    const disabledSslConfig = buildClientConfig(
      "postgresql://postgres:secret@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=disable",
    );
    expect(disabledSslConfig.ssl).toBeUndefined();
  });

  it("sets EXIT_CODES.CONFIG_ERROR when DATABASE_URL and SUPABASE_DB_URL are missing", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await main();

    expect(process.exitCode).toBe(EXIT_CODES.CONFIG_ERROR);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it("fails fast with EXIT_CODES.UNREACHABLE_HOST when DATABASE_URL uses the Supabase REST/Cloudflare host", async () => {
    process.env.DATABASE_URL = "postgresql://postgres:secret@sbnurprrijjmxntuxvhs.supabase.co:5432/postgres";
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await main();

    expect(process.exitCode).toBe(EXIT_CODES.UNREACHABLE_HOST);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("sbnurprrijjmxntuxvhs.supabase.co"));
  });

  it("maps AggregateError ETIMEDOUT to EXIT_CODES.UNREACHABLE_HOST and logs disconnect warnings without masking exitCode", async () => {
    process.env.DATABASE_URL =
      "postgresql://postgres:secret@aws-0-sa-east-1.pooler.supabase.com:5432/postgres";
    const aggregateErr = Object.assign(new Error("AggregateError"), {
      code: "ETIMEDOUT",
      errors: [Object.assign(new Error("connect ETIMEDOUT"), { code: "ETIMEDOUT" })],
    });
    vi.spyOn(pg.Client.prototype, "connect").mockRejectedValueOnce(aggregateErr);
    vi.spyOn(pg.Client.prototype, "end").mockRejectedValueOnce(new Error("already closed"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    await main();

    expect(process.exitCode).toBe(EXIT_CODES.UNREACHABLE_HOST);
    expect(errorSpy).toHaveBeenCalledWith("Failed to inspect schema:", "AggregateError");
    expect(warnSpy).toHaveBeenCalledWith(
      "Warning: failed to close Postgres client cleanly:",
      "already closed",
    );
  });
});
