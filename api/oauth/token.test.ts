import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpcMock, createClientMock } = vi.hoisted(() => {
  const rpc = vi.fn();
  const createClient = vi.fn(() => ({
    rpc,
  }));
  return { rpcMock: rpc, createClientMock: createClient };
});

vi.mock("@supabase/supabase-js", () => ({
  createClient: createClientMock,
}));

import handler from "./token";

describe("api/oauth/token", () => {
  beforeEach(() => {
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({
      data: [
        {
          access_token: "mest_oa_test_token",
          token_type: "Bearer",
          expires_in: 3600,
          scope: "read write",
        },
      ],
      error: null,
    });
  });

  it("reuses a single anon Supabase client across multiple OAuth token exchanges", async () => {
    const makeRequest = () =>
      new Request("https://meuestoque.test/api/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: "auth-code-123",
          client_id: "client-123",
          redirect_uri: "https://example.com/callback",
          code_verifier: "verifier-123",
        }).toString(),
      });

    const res1 = await handler(makeRequest());
    const res2 = await handler(makeRequest());

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(createClientMock).toHaveBeenCalledTimes(1);
    expect(createClientMock).toHaveBeenCalledWith(expect.any(String), expect.any(String), {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    expect(rpcMock).toHaveBeenCalledTimes(2);
  });
});
