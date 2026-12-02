import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as webData from "../../lib/webData";
import * as priceAlarmService from "../../services/priceAlarmService";
import { usePriceAlarmStore } from "../../stores/priceAlarmStore";
import { usePriceAlarmMonitor } from "../usePriceAlarmMonitor";

describe("usePriceAlarmMonitor", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    usePriceAlarmStore.getState().resetStore();
    usePriceAlarmStore.getState().setIncludeTendaCheck(false);
    vi.spyOn(priceAlarmService, "loadPriceAlarmsFromSupabase").mockResolvedValue(null);
    vi.spyOn(priceAlarmService, "upsertPriceAlarmInSupabase").mockResolvedValue(undefined);
    vi.spyOn(webData, "loadListItems").mockResolvedValue([
      {
        id: "list-item-1",
        nome: "Feijão Carioca 1kg",
        quantidade: "1 pct",
        categoria: "Grãos",
        comprado: false,
        preco: 6.49,
        preco_unitario: 6.49,
        preco_total: 6.49,
        quantidade_num: 1,
        criado_por: "user-1",
        list_id: "list-1",
        criado_em: "2026-12-01T10:00:00.000Z",
      },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("executa verificacao inicial e periodica quando ha alarmes ativos", async () => {
    await usePriceAlarmStore.getState().upsertAlarm({
      groupId: "group-1",
      sourceType: "list",
      sourceItemId: "list-item-1",
      itemName: "Feijão Carioca 1kg",
      targetPrice: 8.0,
    });

    const checkSpy = vi.spyOn(usePriceAlarmStore.getState(), "checkAlarms");

    vi.useFakeTimers({ shouldAdvanceTime: true });

    renderHook(() =>
      usePriceAlarmMonitor({
        enabled: true,
        groupId: "group-1",
        listId: "list-1",
        stockItems: [],
        intervalMs: 60000,
      }),
    );

    await waitFor(() => {
      expect(checkSpy).toHaveBeenCalledTimes(1);
    });

    await vi.advanceTimersByTimeAsync(60000);

    await waitFor(() => {
      expect(checkSpy).toHaveBeenCalledTimes(2);
    });
  });
});
