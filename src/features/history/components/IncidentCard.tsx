import type { ReactElement } from "react";
import { DownOutlined, PlusOutlined, ShoppingCartOutlined, UpOutlined } from "@ant-design/icons";
import { Badge } from "../../../components/Badge/Badge";
import { Button } from "../../../components/Button/Button";
import {
  formatBrl,
  getIncidentCategoryLabel,
  isAvoidableLossCategory,
} from "../../../domain/lossCalculation";
import type { StockIncidentRecord, StockMovementRecord } from "../../../lib/webData";

export interface IncidentDetailsData {
  movements: StockMovementRecord[];
  freezerItems: Array<{
    id: string;
    nome: string;
    quantidade: number;
    unidade: string;
    status: string;
    observacoes: string | null;
    updated_at: string;
  }>;
}

interface IncidentCardProps {
  incident: StockIncidentRecord;
  expanded: boolean;
  loadingDetails: boolean;
  details?: IncidentDetailsData;
  restocking: boolean;
  onToggle: () => void;
  onAddMoreItems: () => void;
  onRestock: () => void;
}

const formatShortDate = (iso: string): string => {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString("pt-BR");
};

const formatQty = (value: number): string => {
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
};

/**
 * Expandable card displaying a stock loss/discard incident and its affected items.
 */
export const IncidentCard = ({
  incident,
  expanded,
  loadingDetails,
  details,
  restocking,
  onToggle,
  onAddMoreItems,
  onRestock,
}: IncidentCardProps): ReactElement => {
  const categoryLabel = getIncidentCategoryLabel(incident.categoria);
  const badgeVariant = isAvoidableLossCategory(incident.categoria) ? "warning" : "error";
  const itemCount = details
    ? details.movements.length + details.freezerItems.length
    : null;

  return (
    <article
      data-testid={`incident-card-${incident.id}`}
      className={`min-w-0 w-full rounded-xl border p-4 transition-colors ${
        expanded
          ? "border-error/40 bg-error/[0.03] dark:bg-error/[0.06]"
          : "border-base-300/80 bg-base-100"
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        data-testid={`incident-toggle-${incident.id}`}
        aria-expanded={expanded}
        className="w-full text-left flex items-start justify-between gap-3 min-h-11"
      >
        <div className="min-w-0 flex-1 space-y-1.5">
          <h3 className="text-base font-bold text-base-content leading-snug break-words">
            {incident.titulo}
          </h3>
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant={badgeVariant} size="sm">
              {categoryLabel}
            </Badge>
            <span className="text-xs text-base-content/65 tabular-nums">
              {formatShortDate(incident.ocorrido_em)}
              {itemCount !== null ? ` · ${itemCount} ${itemCount === 1 ? "item" : "itens"}` : ""}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
          <span className="text-sm font-bold text-error tabular-nums">
            {formatBrl(Number(incident.custo_total_estimado) || 0)}
          </span>
          {expanded ? (
            <UpOutlined className="text-xs text-base-content/60" aria-hidden="true" />
          ) : (
            <DownOutlined className="text-xs text-base-content/60" aria-hidden="true" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="mt-3 pt-3 border-t border-base-300/70 space-y-3">
          {loadingDetails ? (
            <div className="flex items-center justify-center py-4">
              <span className="loading loading-spinner loading-sm" />
            </div>
          ) : !details || (details.movements.length === 0 && details.freezerItems.length === 0) ? (
            <p className="text-xs text-base-content/60 py-2">
              Nenhum item vinculado a este incidente.
            </p>
          ) : (
            <div className="space-y-2">
              {details.movements.map((mv) => {
                const itemName = mv.stock_items?.nome ?? "Item de estoque";
                const totalCost =
                  mv.custo_unitario_ref != null && Number(mv.custo_unitario_ref) > 0
                    ? Number(mv.custo_unitario_ref) * Number(mv.quantidade)
                    : null;

                return (
                  <div
                    key={mv.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-base-200/60 border border-base-300/60 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-base-content truncate">
                      {itemName} · -{formatQty(mv.quantidade)}
                      {mv.unidade ? ` ${mv.unidade}` : ""}
                    </span>
                    <span
                      className={`shrink-0 tabular-nums font-semibold ${
                        totalCost !== null ? "text-base-content" : "text-base-content/50 font-normal"
                      }`}
                    >
                      {totalCost !== null ? formatBrl(totalCost) : "Sem custo"}
                    </span>
                  </div>
                );
              })}

              {details.freezerItems.map((fi) => (
                <div
                  key={fi.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-base-200/60 border border-base-300/60 px-3 py-2 text-xs"
                >
                  <span className="font-medium text-base-content truncate">
                    {fi.nome} (Congelado) · -{formatQty(fi.quantidade)} {fi.unidade}
                  </span>
                  <span className="shrink-0 text-base-content/50">Sem custo</span>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="border border-base-300 gap-1.5 min-h-11 sm:min-h-9 w-full"
              onClick={onAddMoreItems}
              data-testid={`incident-add-items-${incident.id}`}
            >
              <PlusOutlined aria-hidden="true" />
              <span>Adicionar mais itens</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="gap-1.5 min-h-11 sm:min-h-9 w-full"
              disabled={
                restocking ||
                loadingDetails ||
                !details ||
                (details.movements.length === 0 && details.freezerItems.length === 0)
              }
              onClick={onRestock}
              data-testid={`incident-restock-${incident.id}`}
            >
              <ShoppingCartOutlined aria-hidden="true" />
              <span>{restocking ? "Repondo..." : "Repor na lista"}</span>
            </Button>
          </div>
        </div>
      )}
    </article>
  );
};
