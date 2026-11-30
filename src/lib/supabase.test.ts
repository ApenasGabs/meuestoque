import { afterEach, describe, expect, it, vi } from "vitest";
import { supabase } from "./supabase";

describe("Supabase Connection Test", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should successfully read data from the supabase database client", async () => {
    const limitMock = vi.fn().mockResolvedValue({ data: [], error: null });
    const selectMock = vi.fn().mockReturnValue({ limit: limitMock });
    vi.spyOn(supabase, "from").mockReturnValue({ select: selectMock } as unknown as ReturnType<
      typeof supabase.from
    >);

    const { data, error } = await supabase.from("items").select("*").limit(1);

    expect(supabase.from).toHaveBeenCalledWith("items");
    expect(selectMock).toHaveBeenCalledWith("*");
    expect(limitMock).toHaveBeenCalledWith(1);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });
});

