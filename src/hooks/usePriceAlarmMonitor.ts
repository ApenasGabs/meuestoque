import { useEffect, useRef } from "react";
import { loadListItems, type StockItemRecord } from "../lib/webData";
import { usePriceAlarmStore } from "../stores/priceAlarmStore";

export const PRICE_ALARM_CHECK_INTERVAL_MS = 5 * 60 * 1000;

interface UsePriceAlarmMonitorParams {
  enabled: boolean;
  groupId: string | null;
  listId: string | null;
  stockItems: StockItemRecord[];
  intervalMs?: number;
}

/**
 * Executa a verificação periódica de alarmes de preço enquanto houver grupo ativo e alarmes configurados.
 * Consulta itens da lista ativa, estoque, histórico de cotações e cotações de mercado.
 *
 * @param params.enabled - Ativa ou pausa o monitoramento
 * @param params.groupId - UUID do grupo ativo
 * @param params.listId - UUID da lista de compras ativa
 * @param params.stockItems - Itens atualmente em estoque
 * @param params.intervalMs - Intervalo de verificação periódica em ms (padrão: 5 min)
 */
export const usePriceAlarmMonitor = ({
  enabled,
  groupId,
  listId,
  stockItems,
  intervalMs = PRICE_ALARM_CHECK_INTERVAL_MS,
}: UsePriceAlarmMonitorParams): void => {
  const alarms = usePriceAlarmStore((state) => state.alarms);
  const loadAlarms = usePriceAlarmStore((state) => state.loadAlarms);
  const checkAlarms = usePriceAlarmStore((state) => state.checkAlarms);

  const stockItemsRef = useRef<StockItemRecord[]>(stockItems);
  const listIdRef = useRef<string | null>(listId);

  useEffect(() => {
    stockItemsRef.current = stockItems;
    listIdRef.current = listId;
  }, [stockItems, listId]);

  const activeAlarmCount = groupId
    ? alarms.filter((alarm) => alarm.groupId === groupId && alarm.active).length
    : 0;

  useEffect(() => {
    if (!enabled || !groupId) return;
    void loadAlarms(groupId);
  }, [enabled, groupId, loadAlarms]);

  useEffect(() => {
    if (!enabled || !groupId || activeAlarmCount === 0) return;

    let cancelled = false;

    const runCheck = async (): Promise<void> => {
      if (cancelled) return;
      const currentListId = listIdRef.current;
      const listItems = currentListId ? await loadListItems(currentListId).catch(() => []) : [];
      if (cancelled) return;

      await checkAlarms({
        groupId,
        listItems,
        stockItems: stockItemsRef.current,
      });
    };

    void runCheck();

    const timerId = window.setInterval(() => {
      void runCheck();
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(timerId);
    };
  }, [activeAlarmCount, checkAlarms, enabled, groupId, intervalMs]);
};
