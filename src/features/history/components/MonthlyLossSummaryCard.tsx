import type { ReactElement } from "react";
import { Card, CardBody } from "../../../components/Card/Card";
import { type MonthlyLossSummary, formatBrl } from "../../../domain/lossCalculation";

interface MonthlyLossSummaryCardProps {
  summary: MonthlyLossSummary;
}

/**
 * Displays the monthly comparison between total purchases and losses (avoidable vs. incidents).
 */
export const MonthlyLossSummaryCard = ({
  summary,
}: MonthlyLossSummaryCardProps): ReactElement => {
  const pctLabel = summary.lossPercentage.toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  return (
    <div data-testid="history-monthly-summary">
    <Card className="card">
      <CardBody className="py-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-base font-bold text-base-content">
            Resumo Mensal · {summary.monthLabel}
          </h2>
          <span
            className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border border-error/40 bg-error/10 text-error tabular-nums"
            data-testid="history-monthly-loss-pct"
          >
            {pctLabel}% de perda
          </span>
        </div>

        {/* Proportional segmented bar */}
        <div
          className="h-3 w-full rounded-full overflow-hidden flex bg-base-200 gap-0.5"
          role="img"
          aria-label={`Comprado ${formatBrl(summary.purchasedTotal)}, Perdas evitáveis ${formatBrl(summary.avoidableLossTotal)}, Incidentes ${formatBrl(summary.incidentLossTotal)}`}
        >
          {summary.purchasedPct > 0 && (
            <div
              className="h-full bg-success transition-all"
              style={{ width: `${summary.purchasedPct}%` }}
            />
          )}
          {summary.avoidablePct > 0 && (
            <div
              className="h-full bg-warning transition-all"
              style={{ width: `${summary.avoidablePct}%` }}
            />
          )}
          {summary.incidentPct > 0 && (
            <div
              className="h-full bg-error transition-all"
              style={{ width: `${summary.incidentPct}%` }}
            />
          )}
        </div>

        <div className="flex items-center justify-between gap-2 text-xs sm:text-sm flex-wrap">
          <span className="font-semibold text-success tabular-nums" data-testid="history-monthly-purchased">
            Comprado: {formatBrl(summary.purchasedTotal)}
          </span>
          <span className="font-semibold text-error tabular-nums" data-testid="history-monthly-total-loss">
            Perda Total: {formatBrl(summary.totalLoss)}
          </span>
        </div>

        {/* Breakdown: avoidable vs incidents */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <div
            className="rounded-lg border border-warning/40 bg-warning/10 p-3 space-y-0.5"
            data-testid="history-monthly-avoidable"
          >
            <p className="text-xs font-semibold text-warning">Perdas evitáveis</p>
            <p className="text-xs font-bold text-base-content tabular-nums">
              {formatBrl(summary.avoidableLossTotal)}{" "}
              <span className="font-normal text-base-content/70">(venc./armaz.)</span>
            </p>
          </div>
          <div
            className="rounded-lg border border-error/40 bg-error/10 p-3 space-y-0.5"
            data-testid="history-monthly-incidents"
          >
            <p className="text-xs font-semibold text-error">Incidentes</p>
            <p className="text-xs font-bold text-base-content tabular-nums">
              {formatBrl(summary.incidentLossTotal)}{" "}
              <span className="font-normal text-base-content/70">(praga/energia)</span>
            </p>
          </div>
        </div>
      </CardBody>
    </Card>
    </div>
  );
};
