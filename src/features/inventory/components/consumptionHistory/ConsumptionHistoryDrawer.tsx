import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { Badge } from "../../../../components/Badge/Badge";
import { Drawer } from "../../../../components/Drawer/Drawer";
import {
  computeConsumptionStats,
  formatBrl,
  isLossMovementType,
} from "../../../../domain/lossCalculation";
import { getStockMovements, type StockMovementRecord } from "../../../../lib/webData";

interface ConsumptionHistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  stockItemId: string;
  productName: string;
}

const TIPO_LABELS: Record<string, { label: string; variant: "success" | "error" | "warning" | "info" }> = {
  entrada: { label: "Entrada", variant: "success" },
  saida: { label: "Saída", variant: "error" },
  consumo: { label: "Consumo", variant: "error" },
  ajuste: { label: "Ajuste", variant: "warning" },
  consumo_auto: { label: "Auto-consumo", variant: "info" },
  perda: { label: "Perda · Não é consumo", variant: "warning" },
  descarte: { label: "Descarte · Não é consumo", variant: "warning" },
};

const ORIGEM_LABELS: Record<string, string> = {
  list_finalize: "Finalização de lista",
  quick_consume: "Consumo rápido",
  import: "Importação",
  adjustment: "Ajuste manual",
  loss_incident: "Registro de perda",
  incident: "Incidente",
  loss_register: "Registro de perda",
};

/**
 * Drawer component that visualizes the movement and consumption history of a product.
 * 
 * Features:
 * - Summary statistics cards (Consumption vs Additions in last 30 days)
 * - Average consumption calculations (Daily, Weekly, Monthly)
 * - Detailed list of movements grouped by date
 * - Visual badges for different movement types (Entry, Exit, Auto-consume, Adjustment)
 * - Real-time fetching from `stock_movements` table
 * 
 * @param props.open - Visibility state
 * @param props.onClose - Close handler
 * @param props.stockItemId - UUID of the stock item to query
 * @param props.productName - Label to display in the header
 */
export const ConsumptionHistoryDrawer = ({
  open,
  onClose,
  stockItemId,
  productName,
}: ConsumptionHistoryDrawerProps): ReactElement | null => {
  const [movements, setMovements] = useState<StockMovementRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadMovements = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getStockMovements(stockItemId, 50);
      setMovements(data);
    } catch (error) {
      console.error("Failed to load movements:", error);
    } finally {
      setLoading(false);
    }
  }, [stockItemId]);

  useEffect(() => {
    if (open) {
      loadMovements();
    }
  }, [open, loadMovements]);

  // Summary stats (losses/discards explicitly excluded from consumption totals & averages)
  const {
    totalConsumed,
    totalAdded,
    autoConsumedCount,
    avgDaily,
    avgWeekly,
    avgMonthly,
  } = useMemo(() => computeConsumptionStats(movements), [movements]);

  // Group movements by date
  const groupedByDate = movements.reduce<Record<string, StockMovementRecord[]>>(
    (acc, movement) => {
      const dateKey = new Date(movement.criado_em).toLocaleDateString("pt-BR");
      if (!acc[dateKey]) acc[dateKey] = [];
      acc[dateKey].push(movement);
      return acc;
    },
    {},
  );

  if (!open) return null;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Histórico de Consumo"
      subtitle={productName}
    >
      <div className="space-y-4">
        {/* Summary Cards */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg bg-error/10 border border-error/20 p-2.5 text-center">
            <p className="text-lg font-bold text-error" data-testid="consumption-total-consumed">
              {totalConsumed}
            </p>
            <p className="text-[10px] text-base-content/60">Consumido (30d)</p>
          </div>
          <div className="rounded-lg bg-success/10 border border-success/20 p-2.5 text-center">
            <p className="text-lg font-bold text-success" data-testid="consumption-total-added">
              {totalAdded}
            </p>
            <p className="text-[10px] text-base-content/60">Adicionado (30d)</p>
          </div>
          <div className="rounded-lg bg-info/10 border border-info/20 p-2.5 text-center">
            <p className="text-lg font-bold text-info" data-testid="consumption-total-auto">
              {autoConsumedCount}
            </p>
            <p className="text-[10px] text-base-content/60">Auto-consumos</p>
          </div>
        </div>

        {/* Average consumption + explicit loss exclusion notice */}
        <div
          className="rounded-lg bg-info/10 border border-info/30 p-3 space-y-1"
          data-testid="consumption-loss-excluded-banner"
        >
          {totalConsumed > 0 && (
            <p className="text-xs text-base-content/85">
              📊 Média:{" "}
              <strong>{avgDaily.toFixed(1)}/dia</strong>
              {" · "}
              <strong>{avgWeekly.toFixed(1)}/sem</strong>
              {" · "}
              <strong>{avgMonthly.toFixed(1)}/mês</strong>
            </p>
          )}
          <p className="text-xs font-medium text-info">
            Perdas e descartes não entram na média.
          </p>
        </div>

        {/* Movement list */}
        {loading ? (
          <div className="flex justify-center py-8">
            <span className="loading loading-spinner loading-md" />
          </div>
        ) : movements.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-sm text-base-content/50">Nenhum movimento registrado.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {Object.entries(groupedByDate).map(([dateLabel, dayMovements]) => (
              <div key={dateLabel}>
                <p className="text-xs font-semibold text-base-content/60 mb-1.5 sticky top-0 bg-base-100 py-1">
                  📅 {dateLabel}
                </p>
                <div className="space-y-1.5">
                  {dayMovements.map((movement) => {
                    const isLoss = isLossMovementType(movement.tipo);
                    const info = TIPO_LABELS[movement.tipo] ?? {
                      label: movement.tipo,
                      variant: "info" as const,
                    };
                    const time = new Date(movement.criado_em).toLocaleTimeString("pt-BR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    });
                    const incidentTitle = movement.stock_incidents?.titulo?.trim();
                    const estimatedLoss =
                      isLoss &&
                      movement.custo_unitario_ref != null &&
                      Number(movement.custo_unitario_ref) > 0
                        ? Number(movement.custo_unitario_ref) * Number(movement.quantidade)
                        : null;

                    return (
                      <div
                        key={movement.id}
                        data-testid={`consumption-movement-${movement.id}`}
                        className={`flex items-start gap-2 p-2.5 rounded-lg border ${
                          isLoss
                            ? "bg-warning/10 border-warning/40"
                            : "bg-base-200/30 border-base-300/50"
                        }`}
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <Badge
                              variant={info.variant}
                              size="sm"
                              data-testid={
                                isLoss ? `movement-loss-badge-${movement.id}` : undefined
                              }
                            >
                              {info.label}
                            </Badge>
                            <span
                              className={`text-xs font-semibold tabular-nums ${
                                isLoss
                                  ? "text-error"
                                  : movement.tipo === "entrada"
                                    ? "text-success"
                                    : "text-base-content"
                              }`}
                            >
                              {movement.tipo === "entrada" ? "+" : "-"}
                              {movement.quantidade}
                              {movement.unidade ? ` ${movement.unidade}` : ""}
                            </span>
                          </div>
                          {isLoss ? (
                            <div className="mt-1 space-y-0.5">
                              {incidentTitle ? (
                                <p className="text-xs font-medium text-base-content truncate">
                                  Incidente: {incidentTitle}
                                </p>
                              ) : movement.observacao ? (
                                <p className="text-xs font-medium text-base-content truncate">
                                  {movement.observacao}
                                </p>
                              ) : null}
                              <p className="text-[11px] text-base-content/65">
                                {estimatedLoss !== null
                                  ? `Prejuízo est.: ${formatBrl(estimatedLoss)} · Excluído da média`
                                  : "Excluído da média"}
                              </p>
                            </div>
                          ) : (
                            (movement.observacao || movement.origem) && (
                              <p className="text-[10px] text-base-content/50 mt-0.5 truncate">
                                {movement.observacao ??
                                  (movement.origem
                                    ? ORIGEM_LABELS[movement.origem] ?? movement.origem
                                    : "")}
                              </p>
                            )
                          )}
                        </div>
                        <span className="text-[10px] text-base-content/40 tabular-nums flex-shrink-0 pt-0.5">
                          {time}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Drawer>
  );
};
