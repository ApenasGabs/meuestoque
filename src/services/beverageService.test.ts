import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_BEVERAGE_DOSE_ML, type BeverageItem } from "../domain/beverageRules";
import { supabase } from "../lib/supabase";
import * as webData from "../lib/webData";
import {
  consumeBeverage,
  deleteBeverageItemInSupabase,
  loadBeverageItemsFromSupabase,
  openBeverage,
  sendBeverageToShoppingList,
  updateBeverageThermalState,
  upsertBeverageItemInSupabase,
} from "./beverageService";

vi.mock("../lib/supabase", () => ({
  supabase: {
    from: vi.fn(),
  },
}));

vi.mock("../lib/webData", () => ({
  autoAddToShoppingList: vi.fn(),
}));

const makeBeverage = (overrides: Partial<BeverageItem> = {}): BeverageItem => ({
  id: "bev-1",
  group_id: "group-1",
  created_by: "user-1",
  nome: "Malbec Reserva",
  marca: "Catena Zapata",
  classificacao: "alcoolica",
  tipo_bebida: "vinho",
  teor_alcoolico: 13.5,
  quantidade: 2,
  volume_ml: 750,
  volume_restante_ml: 750,
  dose_padrao_ml: DEFAULT_BEVERAGE_DOSE_ML,
  tipo_embalagem: "garrafa_vidro",
  local_armazenamento: "adega",
  estado_termico: "ambiente",
  status: "fechada",
  data_validade: "2027-04-18",
  validade_nao_aplica: false,
  data_abertura: null,
  dias_validade_aberta: 4,
  limite_consumo_aberta: null,
  tags: ["tinto"],
  observacoes: null,
  created_at: "2026-12-20T00:00:00.000Z",
  updated_at: "2026-12-20T00:00:00.000Z",
  ...overrides,
});

describe("beverageService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("carrega bebidas do Supabase filtrando por group_id", async () => {
    const order = vi.fn().mockResolvedValue({
      data: [
        {
          ...makeBeverage(),
          teor_alcoolico: "13.5",
          quantidade: "2",
          volume_ml: "750",
          volume_restante_ml: "750",
          dose_padrao_ml: "50",
        },
      ],
      error: null,
    });
    const eq = vi.fn().mockReturnValue({ order });
    const select = vi.fn().mockReturnValue({ eq });
    vi.mocked(supabase.from).mockReturnValue({ select } as never);

    const items = await loadBeverageItemsFromSupabase("group-1");

    expect(supabase.from).toHaveBeenCalledWith("beverage_items");
    expect(eq).toHaveBeenCalledWith("group_id", "group-1");
    expect(items).toHaveLength(1);
    expect(items?.[0].teor_alcoolico).toBe(13.5);
  });

  it("retorna null se tabela beverage_items ainda não existir e lança erro em falha real", async () => {
    const orderMissing = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "PGRST205", message: "Could not find the table 'public.beverage_items'" },
    });
    const eqMissing = vi.fn().mockReturnValue({ order: orderMissing });
    const selectMissing = vi.fn().mockReturnValue({ eq: eqMissing });
    vi.mocked(supabase.from).mockReturnValueOnce({ select: selectMissing } as never);

    await expect(loadBeverageItemsFromSupabase("group-1")).resolves.toBeNull();

    const orderErr = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "500", message: "Network timeout" },
    });
    const eqErr = vi.fn().mockReturnValue({ order: orderErr });
    const selectErr = vi.fn().mockReturnValue({ eq: eqErr });
    vi.mocked(supabase.from).mockReturnValueOnce({ select: selectErr } as never);

    await expect(loadBeverageItemsFromSupabase("group-1")).rejects.toThrow("Network timeout");
  });

  it("executa openBeverage, consumeBeverage e updateBeverageThermalState persistindo no Supabase", async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    vi.mocked(supabase.from).mockReturnValue({ upsert } as never);

    const now = new Date("2026-12-24T15:00:00.000Z");
    const closed = makeBeverage();

    const openedResult = await openBeverage(closed, now);
    expect(openedResult.synced).toBe(true);
    expect(openedResult.item.status).toBe("aberta");
    expect(openedResult.item.data_abertura).toBe(now.toISOString());
    expect(openedResult.item.limite_consumo_aberta).toBe("2026-12-28T15:00:00.000Z");

    const consumedResult = await consumeBeverage(openedResult.item, 50, now);
    expect(consumedResult.synced).toBe(true);
    expect(consumedResult.plan.volumeConsumedMl).toBe(50);
    expect(consumedResult.item.volume_restante_ml).toBe(700);

    const thermalResult = await updateBeverageThermalState(consumedResult.item, "gelada", now);
    expect(thermalResult.synced).toBe(true);
    expect(thermalResult.item.estado_termico).toBe("gelada");
  });

  it("remove bebida e envia para a lista de compras na categoria Bebidas", async () => {
    const eq = vi.fn().mockResolvedValue({ error: null });
    const del = vi.fn().mockReturnValue({ eq });
    const upsert = vi.fn().mockResolvedValue({ error: null });
    vi.mocked(supabase.from).mockReturnValue({ delete: del, upsert } as never);
    vi.mocked(webData.autoAddToShoppingList).mockResolvedValue(true);

    await expect(upsertBeverageItemInSupabase(makeBeverage())).resolves.toBe(true);
    await expect(deleteBeverageItemInSupabase("bev-1")).resolves.toBe(true);
    expect(eq).toHaveBeenCalledWith("id", "bev-1");

    await expect(sendBeverageToShoppingList("group-1", "Malbec Reserva")).resolves.toBe(true);
    expect(webData.autoAddToShoppingList).toHaveBeenCalledWith(
      "group-1",
      "Malbec Reserva",
      "Bebidas",
    );
  });
});
