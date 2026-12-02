import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as priceAlarmService from "../../services/priceAlarmService";
import { usePriceAlarmStore } from "../priceAlarmStore";

describe("priceAlarmStore", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    usePriceAlarmStore.getState().resetStore();
    vi.spyOn(priceAlarmService, "upsertPriceAlarmInSupabase").mockResolvedValue(undefined);
    vi.spyOn(priceAlarmService, "deletePriceAlarmInSupabase").mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("cria, edita, pausa e exclui alarmes de preco", async () => {
    const store = usePriceAlarmStore.getState();

    const created = await store.upsertAlarm({
      groupId: "group-1",
      sourceType: "stock",
      sourceItemId: "stock-1",
      itemName: "Azeite Gallo 500ml",
      targetPrice: 32.5,
    });

    expect(created.itemName).toBe("Azeite Gallo 500ml");
    expect(created.targetPrice).toBe(32.5);
    expect(usePriceAlarmStore.getState().alarms).toHaveLength(1);

    const updated = await store.upsertAlarm({
      id: created.id,
      groupId: "group-1",
      sourceType: "stock",
      sourceItemId: "stock-1",
      itemName: "Azeite Gallo 500ml",
      targetPrice: 29.9,
    });

    expect(updated.targetPrice).toBe(29.9);
    expect(usePriceAlarmStore.getState().alarms).toHaveLength(1);

    await store.toggleAlarmActive(created.id);
    expect(usePriceAlarmStore.getState().alarms[0].active).toBe(false);

    await store.deleteAlarm(created.id);
    expect(usePriceAlarmStore.getState().alarms).toHaveLength(0);
  });

  it("valida nome vazio e preco limite nao positivo", async () => {
    const store = usePriceAlarmStore.getState();

    await expect(
      store.upsertAlarm({
        groupId: "group-1",
        sourceType: "custom",
        itemName: "   ",
        targetPrice: 10,
      }),
    ).rejects.toThrow();

    await expect(
      store.upsertAlarm({
        groupId: "group-1",
        sourceType: "custom",
        itemName: "Leite Integral",
        targetPrice: 0,
      }),
    ).rejects.toThrow();
  });

  it("verifica precos, gera notificacao in-app, toast e notificacao nativa quando cai abaixo do limite", async () => {
    usePriceAlarmStore.getState().setIncludeTendaCheck(false);

    const alarm = await usePriceAlarmStore.getState().upsertAlarm({
      groupId: "group-1",
      sourceType: "list",
      sourceItemId: "item-1",
      itemName: "Leite Shefa 1L",
      targetPrice: 5.5,
    });

    vi.spyOn(priceAlarmService, "findBestPriceForAlarm").mockResolvedValueOnce({
      price: 4.89,
      source: "Lista de Compras",
      observedAt: "2026-12-02T12:00:00.000Z",
    });

    const nativeSpy = vi
      .spyOn(priceAlarmService, "sendNativePriceNotification")
      .mockReturnValueOnce(true);

    const triggered = await usePriceAlarmStore.getState().checkAlarms({
      groupId: "group-1",
      listItems: [],
      stockItems: [],
    });

    expect(triggered).toHaveLength(1);
    expect(triggered[0]).toMatchObject({
      alarmId: alarm.id,
      itemName: "Leite Shefa 1L",
      currentPrice: 4.89,
      targetPrice: 5.5,
      source: "Lista de Compras",
      read: false,
    });

    const state = usePriceAlarmStore.getState();
    expect(state.activeToastMessage).toContain("Leite Shefa 1L");
    expect(state.activeToastMessage).toContain("R$ 4,89");
    expect(state.activeToastMessage).toContain("R$ 5,50");
    expect(nativeSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        itemName: "Leite Shefa 1L",
        currentPrice: 4.89,
        targetPrice: 5.5,
      }),
    );

    state.markNotificationRead(triggered[0].id);
    expect(usePriceAlarmStore.getState().notifications[0].read).toBe(true);
  });
});
