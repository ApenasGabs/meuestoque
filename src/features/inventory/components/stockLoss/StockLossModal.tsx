import { useEffect, useMemo, useState, type ReactElement } from "react";
import { CloseOutlined } from "@ant-design/icons";
import { Alert } from "../../../../components/Alert/Alert";
import { Button } from "../../../../components/Button/Button";
import { Modal } from "../../../../components/Modal/Modal";
import {
  estimateFifoLossCost,
  formatCurrencyBRL,
  getIncidentCategoryLabel,
  INCIDENT_CATEGORY_OPTIONS,
} from "../../../../domain/stockLoss";
import {
  getStockIncidents,
  getStockLotsByStockItem,
  type RegisterStockLossResult,
  type StockIncidentCategory,
  type StockIncidentRecord,
  type StockLossType,
  type StockLotRecord,
} from "../../../../lib/webData";
import { useStockStore } from "../../../../stores/stockStore";
import { useAuthStore } from "../../../../stores/authStore";

export interface StockLossTargetItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
}

interface StockLossModalProps {
  open: boolean;
  onClose: () => void;
  groupId: string;
  items: StockLossTargetItem[];
  defaultTipo?: StockLossType;
  origem?: "loss_incident" | "incident" | "loss_register";
  onSuccess?: (result: RegisterStockLossResult) => void;
}

interface ItemLossDraft {
  quantity: number;
  addToShoppingList: boolean;
}

const getTodayDateString = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatQty = (value: number): string => {
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
};

const getStepSize = (maxQty: number): number => {
  if (maxQty > 0 && maxQty < 1) return 0.1;
  return Number.isInteger(maxQty) ? 1 : 0.5;
};

const roundQty = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * Modal for registering stock losses or discards (single or bulk) with
 * FIFO lot cost preview, new or existing incident linking, and optional
 * shopping list replenishment.
 */
export const StockLossModal = ({
  open,
  onClose,
  groupId,
  items,
  defaultTipo = "perda",
  origem = "loss_incident",
  onSuccess,
}: StockLossModalProps): ReactElement | null => {
  const registerLoss = useStockStore((state) => state.registerLoss);
  const userId = useAuthStore((state) => state.userId);

  const [mode, setMode] = useState<"new" | "existing">("new");
  const [categoria, setCategoria] = useState<StockIncidentCategory>("praga");
  const [titulo, setTitulo] = useState("");
  const [ocorridoEm, setOcorridoEm] = useState(getTodayDateString);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>("");
  const [recentIncidents, setRecentIncidents] = useState<StockIncidentRecord[]>([]);
  const [loadingIncidents, setLoadingIncidents] = useState(false);
  const [lotsByItem, setLotsByItem] = useState<Record<string, StockLotRecord[]>>({});
  const [drafts, setDrafts] = useState<Record<string, ItemLossDraft>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    setMode("new");
    setCategoria("praga");
    setTitulo("");
    setOcorridoEm(getTodayDateString());
    setSelectedIncidentId("");
    setError(null);

    const initialDrafts: Record<string, ItemLossDraft> = {};
    for (const item of items) {
      initialDrafts[item.id] = {
        quantity: item.quantity > 0 ? item.quantity : 1,
        addToShoppingList: true,
      };
    }
    setDrafts(initialDrafts);

    let cancelled = false;
    const loadLots = async (): Promise<void> => {
      const entries = await Promise.all(
        items.map(async (item) => {
          try {
            const lots = await getStockLotsByStockItem(item.id);
            return [item.id, lots] as const;
          } catch {
            return [item.id, [] as StockLotRecord[]] as const;
          }
        }),
      );
      if (!cancelled) {
        setLotsByItem(Object.fromEntries(entries));
      }
    };

    void loadLots();

    return () => {
      cancelled = true;
    };
  }, [open, items]);

  useEffect(() => {
    if (!open || mode !== "existing" || !groupId) return;

    let cancelled = false;
    setLoadingIncidents(true);
    void getStockIncidents(groupId, { limit: 15 })
      .then((incidents) => {
        if (cancelled) return;
        setRecentIncidents(incidents);
        if (incidents.length > 0 && !selectedIncidentId) {
          setSelectedIncidentId(incidents[0].id);
        }
      })
      .catch(() => {
        if (!cancelled) setRecentIncidents([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingIncidents(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, mode, groupId, selectedIncidentId]);

  const itemCalculations = useMemo(() => {
    return items.map((item) => {
      const draft = drafts[item.id] ?? {
        quantity: item.quantity > 0 ? item.quantity : 1,
        addToShoppingList: true,
      };
      const lots = lotsByItem[item.id] ?? [];
      const estimate = estimateFifoLossCost(lots, draft.quantity);
      const isTotal = item.quantity <= 0 || draft.quantity >= item.quantity;

      return {
        item,
        draft,
        estimate,
        isTotal,
      };
    });
  }, [items, drafts, lotsByItem]);

  const totalEstimatedCost = useMemo(() => {
    const sum = itemCalculations.reduce((acc, entry) => acc + entry.estimate.estimatedCost, 0);
    return Math.round(sum * 100) / 100;
  }, [itemCalculations]);

  const itemsWithoutCostCount = useMemo(
    () => itemCalculations.filter((entry) => !entry.estimate.hasCostData).length,
    [itemCalculations],
  );

  const selectedForListCount = useMemo(
    () => itemCalculations.filter((entry) => entry.draft.addToShoppingList).length,
    [itemCalculations],
  );

  const allSelectedForList = items.length > 0 && selectedForListCount === items.length;

  const updateItemQuantity = (item: StockLossTargetItem, delta: number): void => {
    const step = getStepSize(item.quantity);
    const minQty = item.quantity >= 1 ? 1 : Math.min(step, item.quantity);
    const maxQty = item.quantity > 0 ? item.quantity : 1;

    setDrafts((prev) => {
      const current = prev[item.id] ?? { quantity: maxQty, addToShoppingList: true };
      const nextQty = roundQty(Math.min(maxQty, Math.max(minQty, current.quantity + delta * step)));
      return {
        ...prev,
        [item.id]: { ...current, quantity: nextQty },
      };
    });
  };

  const toggleItemInList = (itemId: string): void => {
    setDrafts((prev) => {
      const current = prev[itemId];
      if (!current) return prev;
      return {
        ...prev,
        [itemId]: { ...current, addToShoppingList: !current.addToShoppingList },
      };
    });
  };

  const toggleAllInList = (checked: boolean): void => {
    setDrafts((prev) => {
      const next: Record<string, ItemLossDraft> = {};
      for (const item of items) {
        const current = prev[item.id] ?? {
          quantity: item.quantity > 0 ? item.quantity : 1,
          addToShoppingList: checked,
        };
        next[item.id] = { ...current, addToShoppingList: checked };
      }
      return next;
    });
  };

  const handleSubmit = async (): Promise<void> => {
    if (!groupId || items.length === 0) return;

    if (mode === "existing" && !selectedIncidentId) {
      setError("Selecione um incidente existente ou crie um novo.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const resolvedTitle =
        titulo.trim() || `${getIncidentCategoryLabel(categoria)} (${items.length} ${items.length === 1 ? "item" : "itens"})`;
      const occurredIso = ocorridoEm
        ? new Date(`${ocorridoEm}T12:00:00`).toISOString()
        : new Date().toISOString();

      const result = await registerLoss({
        groupId,
        items: itemCalculations.map(({ item, draft }) => ({
          stockItemId: item.id,
          quantidade: draft.quantity,
          tipo: categoria === "vencimento" ? "descarte" : defaultTipo,
          addToShoppingList: draft.addToShoppingList,
        })),
        incidentId: mode === "existing" ? selectedIncidentId : null,
        createIncident: mode === "new",
        titulo: mode === "new" ? resolvedTitle : null,
        categoria,
        ocorridoEm: mode === "new" ? occurredIso : null,
        addToShoppingList: false,
        origem,
        createdBy: userId,
      });

      onSuccess?.(result);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao registrar perda.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      className="p-4 sm:p-5"
      testId="stock-loss-modal"
    >
      <div className="flex flex-col gap-3">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-lg font-bold tracking-tight">Registrar Perda / Incidente</h3>
            <p className="text-xs text-base-content/60">
              {items.length} {items.length === 1 ? "item selecionado" : "itens selecionados"} · Baixa FIFO automática
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-square h-11 w-11 min-h-11 min-w-11 shrink-0"
            aria-label="Fechar modal"
            data-testid="loss-modal-close-btn"
          >
            <CloseOutlined />
          </button>
        </div>

        {error && <Alert type="error">{error}</Alert>}

        {/* Segmented Toggle */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-base-200 border border-base-300">
          <button
            type="button"
            onClick={() => setMode("new")}
            data-testid="loss-mode-new-btn"
            className={`min-h-11 rounded-lg text-xs font-semibold transition-colors ${
              mode === "new"
                ? "bg-primary text-primary-content shadow-sm"
                : "text-base-content/70 hover:text-base-content"
            }`}
          >
            Novo incidente
          </button>
          <button
            type="button"
            onClick={() => setMode("existing")}
            data-testid="loss-mode-existing-btn"
            className={`min-h-11 rounded-lg text-xs font-semibold transition-colors ${
              mode === "existing"
                ? "bg-primary text-primary-content shadow-sm"
                : "text-base-content/70 hover:text-base-content"
            }`}
          >
            Vincular a recente
          </button>
        </div>

        {mode === "new" ? (
          <div className="space-y-3">
            <div>
              <p className="text-xs font-medium text-base-content/70 mb-1.5">
                Motivo / Categoria
              </p>
              <div className="flex flex-wrap gap-1.5">
                {INCIDENT_CATEGORY_OPTIONS.map((option) => {
                  const active = categoria === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setCategoria(option.value)}
                      data-testid={`loss-category-chip-${option.value}`}
                      className={`px-3.5 py-2 min-h-11 rounded-full text-xs font-medium border transition-colors ${
                        active
                          ? "border-error text-error bg-error/10 font-semibold"
                          : "border-base-300 bg-base-100 text-base-content/80 hover:border-base-content/30"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)_132px] gap-2">
              <div className="min-w-0">
                <input
                  type="text"
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ex: Infestação de traças na despensa"
                  data-testid="loss-incident-title-input"
                  aria-label="Título do incidente"
                  className="input input-bordered w-full min-h-11 text-sm"
                />
              </div>
              <div className="min-w-0">
                <input
                  type="date"
                  value={ocorridoEm}
                  onChange={(e) => setOcorridoEm(e.target.value)}
                  data-testid="loss-incident-date-input"
                  aria-label="Data do ocorrido"
                  className="input input-bordered w-full min-h-11 px-2 text-xs sm:text-sm"
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {loadingIncidents ? (
              <div className="skeleton h-16 w-full rounded-xl" />
            ) : recentIncidents.length === 0 ? (
              <div className="rounded-xl border border-base-300 p-3 text-xs text-base-content/70 flex items-center justify-between gap-2">
                <span>Nenhum incidente recente encontrado.</span>
                <button
                  type="button"
                  onClick={() => setMode("new")}
                  className="btn btn-primary min-h-11 px-3 text-xs"
                >
                  Criar novo
                </button>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {recentIncidents.map((inc) => {
                  const selected = selectedIncidentId === inc.id;
                  return (
                    <button
                      key={inc.id}
                      type="button"
                      onClick={() => setSelectedIncidentId(inc.id)}
                      data-testid={`loss-existing-incident-card-${inc.id}`}
                      className={`w-full text-left rounded-xl border p-2.5 transition-colors ${
                        selected
                          ? "bg-warning/15 border-warning text-base-content"
                          : "bg-base-100 border-base-300 hover:border-base-content/30"
                      }`}
                    >
                      {selected && (
                        <p className="text-[11px] font-semibold text-warning mb-0.5">
                          Incidente selecionado:
                        </p>
                      )}
                      <p className="text-sm font-semibold truncate">{inc.titulo}</p>
                      <p className="text-xs text-base-content/60">
                        {new Date(inc.ocorrido_em).toLocaleDateString("pt-BR")} ·{" "}
                        {getIncidentCategoryLabel(inc.categoria)} ·{" "}
                        {formatCurrencyBRL(Number(inc.custo_total_estimado ?? 0))}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Affected items */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-base-content/70">
            Itens afetados (default: Perda total)
          </p>

          <div className="space-y-2">
            {itemCalculations.map(({ item, draft, estimate, isTotal }) => {
              const step = getStepSize(item.quantity);
              const minQty = item.quantity >= 1 ? 1 : Math.min(step, item.quantity);
              const maxQty = item.quantity > 0 ? item.quantity : 1;

              return (
                <div
                  key={item.id}
                  data-testid={`loss-item-row-${item.id}`}
                  className="rounded-xl border border-base-300 bg-base-100 p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">{item.name}</p>
                      <p
                        className={`text-xs ${
                          !estimate.hasCostData
                            ? "text-base-content/60"
                            : isTotal
                              ? "text-error"
                              : "text-warning"
                        }`}
                      >
                        {isTotal ? "Perda total (zerar saldo)" : "Perda parcial"}
                        {estimate.hasCostData
                          ? ` · ${formatCurrencyBRL(estimate.estimatedCost)}${isTotal ? "" : " (FIFO)"}`
                          : " · Sem custo cadastrado"}
                      </p>
                    </div>

                    {/* Stepper */}
                    <div className="flex items-center rounded-xl border border-base-300 bg-base-100 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateItemQuantity(item, -1)}
                        disabled={draft.quantity <= minQty}
                        data-testid={`loss-item-qty-dec-${item.id}`}
                        aria-label={`Diminuir quantidade de ${item.name}`}
                        className="btn btn-ghost h-11 w-11 min-h-11 min-w-11 text-base disabled:opacity-30"
                      >
                        -
                      </button>
                      <span
                        data-testid={`loss-item-qty-value-${item.id}`}
                        className="px-2 text-sm font-bold tabular-nums min-w-[2rem] text-center"
                      >
                        {formatQty(draft.quantity)}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateItemQuantity(item, 1)}
                        disabled={draft.quantity >= maxQty}
                        data-testid={`loss-item-qty-inc-${item.id}`}
                        aria-label={`Aumentar quantidade de ${item.name}`}
                        className="btn btn-ghost h-11 w-11 min-h-11 min-w-11 text-base disabled:opacity-30"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                        !estimate.hasCostData
                          ? "bg-base-200 text-base-content/70 border-base-300"
                          : isTotal
                            ? "bg-error/10 text-error border-error/25"
                            : "bg-warning/15 text-warning border-warning/30"
                      }`}
                    >
                      {formatQty(draft.quantity)} de {formatQty(item.quantity)} {item.unit}
                    </span>

                    <button
                      type="button"
                      onClick={() => toggleItemInList(item.id)}
                      data-testid={`loss-item-list-toggle-${item.id}`}
                      className={`inline-flex items-center gap-1 px-3 py-2 min-h-11 rounded-full text-xs font-medium border transition-colors ${
                        draft.addToShoppingList
                          ? "bg-success/15 text-success border-success/30"
                          : "bg-base-200 text-base-content/70 border-base-300"
                      }`}
                    >
                      {draft.addToShoppingList ? "✓ Lista" : "☐ Lista"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Summary & Sticky Footer */}
        <div className="sticky bottom-0 bg-base-100 pt-2 pb-1 border-t border-base-300 space-y-2.5">
          <div className="rounded-xl border border-error/25 bg-error/10 px-3 py-2.5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-error">Prejuízo estimado (FIFO)</p>
              {itemsWithoutCostCount > 0 && (
                <p className="text-[11px] text-base-content/70">
                  {itemsWithoutCostCount}{" "}
                  {itemsWithoutCostCount === 1 ? "item sem custo" : "itens sem custo"}
                </p>
              )}
            </div>
            <span
              data-testid="loss-total-cost"
              className="text-lg font-bold text-error tabular-nums"
            >
              {formatCurrencyBRL(totalEstimatedCost)}
            </span>
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer select-none min-h-11">
            <input
              type="checkbox"
              checked={allSelectedForList}
              onChange={(e) => toggleAllInList(e.target.checked)}
              data-testid="loss-add-to-list-checkbox"
              className="checkbox checkbox-primary checkbox-sm"
            />
            <span className="text-xs font-medium text-base-content">
              Adicionar itens perdidos à Lista de Compras ({selectedForListCount})
            </span>
          </label>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={onClose}
              disabled={submitting}
              data-testid="loss-modal-cancel-btn"
              className="flex-1 min-h-11 border border-base-300"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => void handleSubmit()}
              disabled={submitting || items.length === 0}
              data-testid="loss-modal-confirm-btn"
              className="flex-1 min-h-11 bg-error text-error-content hover:bg-error/90"
            >
              {submitting ? "Registrando..." : `Confirmar Perda (${items.length})`}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
