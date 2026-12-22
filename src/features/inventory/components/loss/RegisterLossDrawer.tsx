import { useEffect, useMemo, useState, type ReactElement } from "react";
import { Alert } from "../../../../components/Alert/Alert";
import { Button } from "../../../../components/Button/Button";
import { Drawer } from "../../../../components/Drawer/Drawer";
import {
  estimateFifoLossCost,
  formatBrl,
  getIncidentCategoryLabel,
  getLocalDateInputValue,
  LOSS_REASON_CHIPS,
  type LossReasonChipId,
} from "../../../../domain/lossCalculation";
import {
  getActiveStockLotsByStockItems,
  getStockIncidents,
  type RegisterStockLossResult,
  type StockIncidentRecord,
  type StockLotRecord,
} from "../../../../lib/webData";
import { useStockStore } from "../../../../stores/stockStore";

export interface LossTargetItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  portionSize?: number;
}

interface ItemLossDraft {
  item: LossTargetItem;
  lossQuantity: number;
  addToShoppingList: boolean;
}

interface RegisterLossDrawerProps {
  open: boolean;
  onClose: () => void;
  groupId: string;
  items: LossTargetItem[];
  createdBy?: string | null;
  initialMode?: "new" | "existing";
  initialIncidentId?: string;
  onSuccess?: (result: RegisterStockLossResult, addedToListCount: number) => void;
}

const formatQty = (value: number): string => {
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
};

const roundQty = (value: number): number => {
  return Math.round(Math.max(0, value) * 1000) / 1000;
};

/**
 * Reusable drawer/sheet for registering single or bulk stock losses and incidents.
 */
export const RegisterLossDrawer = ({
  open,
  onClose,
  groupId,
  items,
  createdBy = null,
  initialMode = "new",
  initialIncidentId = "",
  onSuccess,
}: RegisterLossDrawerProps): ReactElement | null => {
  const registerLoss = useStockStore((state) => state.registerLoss);

  const [mode, setMode] = useState<"new" | "existing">("new");
  const [selectedChipId, setSelectedChipId] = useState<LossReasonChipId>("praga");
  const [title, setTitle] = useState<string>(LOSS_REASON_CHIPS[0].defaultTitle);
  const [titleManuallyEdited, setTitleManuallyEdited] = useState<boolean>(false);
  const [occurrenceDate, setOccurrenceDate] = useState<string>(getLocalDateInputValue());

  const [recentIncidents, setRecentIncidents] = useState<StockIncidentRecord[]>([]);
  const [loadingIncidents, setLoadingIncidents] = useState<boolean>(false);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>("");

  const [lotsByItem, setLotsByItem] = useState<Record<string, StockLotRecord[]>>({});
  const [loadingLots, setLoadingLots] = useState<boolean>(false);

  const [drafts, setDrafts] = useState<ItemLossDraft[]>([]);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const itemIdsKey = useMemo(() => items.map((item) => item.id).join(","), [items]);

  // Reset form state when drawer opens with new items
  useEffect(() => {
    if (!open) return;

    const initialChip = LOSS_REASON_CHIPS[0];
    setMode(initialMode);
    setSelectedChipId(initialChip.id);
    setTitle(initialChip.defaultTitle);
    setTitleManuallyEdited(false);
    setOccurrenceDate(getLocalDateInputValue());
    setSelectedIncidentId(initialIncidentId);
    setError(null);
    setSubmitting(false);

    setDrafts(
      items.map((item) => ({
        item,
        lossQuantity: roundQty(item.quantity),
        addToShoppingList: true,
      })),
    );
  }, [open, itemIdsKey, items, initialMode, initialIncidentId]);

  // Load active FIFO lots and recent incidents when drawer opens
  useEffect(() => {
    if (!open || !groupId) return;

    let cancelled = false;
    const targetIds = items.map((item) => item.id);

    setLoadingLots(true);
    void getActiveStockLotsByStockItems(targetIds)
      .then((lots) => {
        if (cancelled) return;
        const grouped: Record<string, StockLotRecord[]> = {};
        for (const lot of lots) {
          if (!grouped[lot.stock_item_id]) {
            grouped[lot.stock_item_id] = [];
          }
          grouped[lot.stock_item_id].push(lot);
        }
        setLotsByItem(grouped);
      })
      .finally(() => {
        if (!cancelled) setLoadingLots(false);
      });

    setLoadingIncidents(true);
    void getStockIncidents(groupId, { limit: 15 })
      .then((incidents) => {
        if (cancelled) return;
        setRecentIncidents(incidents);
        if (incidents.length > 0) {
          setSelectedIncidentId((prev) => prev || initialIncidentId || incidents[0].id);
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
  }, [open, groupId, itemIdsKey, items, initialIncidentId]);

  const selectedChip = useMemo(() => {
    return LOSS_REASON_CHIPS.find((chip) => chip.id === selectedChipId) ?? LOSS_REASON_CHIPS[0];
  }, [selectedChipId]);

  const selectedIncident = useMemo(() => {
    return recentIncidents.find((inc) => inc.id === selectedIncidentId) ?? null;
  }, [recentIncidents, selectedIncidentId]);

  const handleSelectChip = (chipId: LossReasonChipId): void => {
    const chip = LOSS_REASON_CHIPS.find((entry) => entry.id === chipId);
    if (!chip) return;
    setSelectedChipId(chipId);
    if (!titleManuallyEdited) {
      setTitle(chip.defaultTitle);
    }
  };

  const handleStepQuantity = (itemId: string, delta: number): void => {
    setDrafts((prev) =>
      prev.map((draft) => {
        if (draft.item.id !== itemId) return draft;
        const step = draft.item.quantity < 1 ? 0.1 : 1;
        const nextQty = roundQty(
          Math.min(draft.item.quantity, Math.max(0, draft.lossQuantity + delta * step)),
        );
        return { ...draft, lossQuantity: nextQty };
      }),
    );
  };

  const handleToggleItemShoppingList = (itemId: string): void => {
    setDrafts((prev) =>
      prev.map((draft) =>
        draft.item.id === itemId
          ? { ...draft, addToShoppingList: !draft.addToShoppingList }
          : draft,
      ),
    );
  };

  const activeDrafts = useMemo(
    () => drafts.filter((draft) => draft.lossQuantity > 0),
    [drafts],
  );

  const shoppingListCount = useMemo(
    () => activeDrafts.filter((draft) => draft.addToShoppingList).length,
    [activeDrafts],
  );

  const allSelectedForList =
    activeDrafts.length > 0 && shoppingListCount === activeDrafts.length;

  const handleToggleMasterList = (checked: boolean): void => {
    setDrafts((prev) =>
      prev.map((draft) => ({
        ...draft,
        addToShoppingList: checked,
      })),
    );
  };

  const costBreakdown = useMemo(() => {
    let totalCost = 0;
    let itemsWithoutCost = 0;
    const perItem: Record<string, { estimatedCost: number; hasCostData: boolean }> = {};

    for (const draft of drafts) {
      const lots = lotsByItem[draft.item.id] ?? [];
      const estimate = estimateFifoLossCost(lots, draft.lossQuantity);
      perItem[draft.item.id] = estimate;
      if (draft.lossQuantity > 0) {
        if (estimate.hasCostData) {
          totalCost += estimate.estimatedCost;
        } else {
          itemsWithoutCost += 1;
        }
      }
    }

    return {
      totalCost: Math.round(totalCost * 100) / 100,
      itemsWithoutCost,
      perItem,
    };
  }, [drafts, lotsByItem]);

  const handleConfirm = async (): Promise<void> => {
    if (activeDrafts.length === 0) {
      setError("Informe quantidade maior que zero em pelo menos um item.");
      return;
    }

    if (mode === "new" && !title.trim()) {
      setError("Informe um título para o incidente.");
      return;
    }

    if (mode === "existing" && !selectedIncidentId) {
      setError("Selecione um incidente recente para vincular.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const lossType =
        mode === "existing" && selectedIncident?.categoria === "vencimento"
          ? "descarte"
          : selectedChip.defaultLossType;

      const ocorridoEmIso = occurrenceDate
        ? new Date(`${occurrenceDate}T12:00:00`).toISOString()
        : new Date().toISOString();

      const result = await registerLoss({
        groupId,
        incidentId: mode === "existing" ? selectedIncidentId : null,
        createIncident: mode === "new",
        titulo: mode === "new" ? title.trim() : null,
        categoria: mode === "new" ? selectedChip.category : selectedIncident?.categoria,
        ocorridoEm: mode === "new" ? ocorridoEmIso : null,
        addToShoppingList: false,
        origem: "loss_incident",
        createdBy,
        items: activeDrafts.map((draft) => ({
          stockItemId: draft.item.id,
          quantidade: draft.lossQuantity,
          tipo: lossType,
          addToShoppingList: draft.addToShoppingList,
        })),
      });

      onSuccess?.(result, shoppingListCount);
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Falha ao registrar perda no estoque.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Registrar Perda / Incidente"
      subtitle={`${items.length} ${items.length === 1 ? "item selecionado" : "itens selecionados"} · Baixa FIFO automática`}
      width="w-full sm:w-[440px]"
      testId="register-loss-drawer"
    >
      <div className="flex flex-col min-h-full">
        <div className="space-y-4 flex-1 pb-4">
          {/* Segmented mode toggle */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-base-200 border border-base-300">
            <button
              type="button"
              onClick={() => setMode("new")}
              data-testid="loss-mode-new"
              className={`min-h-11 sm:min-h-9 px-3 rounded-lg text-xs font-semibold transition-colors ${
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
              data-testid="loss-mode-existing"
              className={`min-h-11 sm:min-h-9 px-3 rounded-lg text-xs font-semibold transition-colors ${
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
                <p className="text-xs font-semibold text-base-content/80 mb-2">
                  Motivo / Categoria
                </p>
                <div className="flex flex-wrap gap-2">
                  {LOSS_REASON_CHIPS.map((chip) => {
                    const active = chip.id === selectedChipId;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => handleSelectChip(chip.id)}
                        data-testid={`loss-category-chip-${chip.id}`}
                        className={`min-h-9 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                          active
                            ? "border-error bg-error/10 text-error font-semibold"
                            : "border-base-300 bg-base-100 text-base-content/80 hover:border-base-content/30"
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-2">
                <label className="form-control w-full">
                  <span className="label-text text-xs font-medium text-base-content/70 mb-1">
                    Título do incidente
                  </span>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setTitleManuallyEdited(true);
                    }}
                    placeholder="Ex: Infestação de traças na despensa"
                    className="input input-bordered input-sm w-full min-h-11 sm:min-h-9"
                    data-testid="loss-incident-title"
                  />
                </label>

                <label className="form-control w-full">
                  <span className="label-text text-xs font-medium text-base-content/70 mb-1">
                    Data do ocorrido
                  </span>
                  <input
                    type="date"
                    value={occurrenceDate}
                    onChange={(e) => setOccurrenceDate(e.target.value)}
                    className="input input-bordered input-sm w-full min-h-11 sm:min-h-9"
                    data-testid="loss-incident-date"
                  />
                </label>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {loadingIncidents ? (
                <div className="flex items-center gap-2 p-3 rounded-xl border border-base-300 bg-base-200/50 text-xs">
                  <span className="loading loading-spinner loading-xs text-primary" />
                  <span>Carregando incidentes recentes...</span>
                </div>
              ) : recentIncidents.length === 0 ? (
                <Alert type="info">
                  Nenhum incidente recente encontrado. Use &quot;Novo incidente&quot; para criar um.
                </Alert>
              ) : (
                <>
                  <label className="form-control w-full">
                    <span className="label-text text-xs font-medium text-base-content/70 mb-1">
                      Selecionar incidente recente
                    </span>
                    <select
                      value={selectedIncidentId}
                      onChange={(e) => setSelectedIncidentId(e.target.value)}
                      className="select select-bordered select-sm w-full min-h-11 sm:min-h-9"
                      data-testid="loss-existing-incident-select"
                    >
                      {recentIncidents.map((inc) => (
                        <option key={inc.id} value={inc.id}>
                          {inc.titulo} · {new Date(inc.ocorrido_em).toLocaleDateString("pt-BR")}
                        </option>
                      ))}
                    </select>
                  </label>

                  {selectedIncident && (
                    <div
                      className="rounded-xl border border-warning/40 bg-warning/10 p-3 space-y-0.5"
                      data-testid="loss-selected-incident-card"
                    >
                      <p className="text-[11px] font-semibold text-warning">
                        Incidente selecionado:
                      </p>
                      <p className="text-sm font-bold text-base-content">
                        {selectedIncident.titulo}
                      </p>
                      <p className="text-xs text-base-content/70">
                        {new Date(selectedIncident.ocorrido_em).toLocaleDateString("pt-BR")} ·{" "}
                        {getIncidentCategoryLabel(selectedIncident.categoria)}
                        {selectedIncident.custo_total_estimado > 0
                          ? ` · ${formatBrl(selectedIncident.custo_total_estimado)} acumulados`
                          : ""}
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Affected Items */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-base-content/80">
              Itens afetados (default: Perda total)
            </p>

            <div className="space-y-2">
              {drafts.map((draft) => {
                const { item, lossQuantity, addToShoppingList } = draft;
                const isZero = lossQuantity <= 0;
                const isFullLoss = lossQuantity >= item.quantity && item.quantity > 0;
                const itemEstimate = costBreakdown.perItem[item.id] ?? {
                  estimatedCost: 0,
                  hasCostData: false,
                };

                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-base-300 bg-base-100 p-3 space-y-2"
                    data-testid={`loss-item-row-${item.id}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-base-content truncate">
                          {item.name}
                        </p>
                        <p
                          className={`text-xs ${
                            isZero
                              ? "text-base-content/50"
                              : isFullLoss
                                ? "text-error"
                                : "text-warning"
                          }`}
                        >
                          {isZero
                            ? "Ignorado (quantidade 0)"
                            : isFullLoss
                              ? "Perda total (zerar saldo)"
                              : "Perda parcial"}
                          {!isZero && (
                            <>
                              {" · "}
                              {loadingLots
                                ? "Calculando..."
                                : itemEstimate.hasCostData
                                  ? `${formatBrl(itemEstimate.estimatedCost)}${!isFullLoss ? " (FIFO)" : ""}`
                                  : "Sem custo cadastrado"}
                            </>
                          )}
                        </p>
                      </div>

                      {/* Stepper */}
                      <div className="flex items-center rounded-xl border border-base-300 bg-base-200/50 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStepQuantity(item.id, -1)}
                          disabled={lossQuantity <= 0}
                          aria-label={`Diminuir perda de ${item.name}`}
                          data-testid={`loss-item-dec-${item.id}`}
                          className="min-h-11 min-w-10 sm:min-h-8 sm:min-w-8 flex items-center justify-center text-sm font-bold text-base-content disabled:opacity-40"
                        >
                          -
                        </button>
                        <span
                          className="px-2 text-sm font-bold tabular-nums min-w-[2.25rem] text-center"
                          data-testid={`loss-item-qty-${item.id}`}
                        >
                          {formatQty(lossQuantity)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleStepQuantity(item.id, 1)}
                          disabled={lossQuantity >= item.quantity}
                          aria-label={`Aumentar perda de ${item.name}`}
                          data-testid={`loss-item-inc-${item.id}`}
                          className="min-h-11 min-w-10 sm:min-h-8 sm:min-w-8 flex items-center justify-center text-sm font-bold text-base-content disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border tabular-nums ${
                          isFullLoss
                            ? "border-error/40 bg-error/10 text-error"
                            : "border-warning/40 bg-warning/10 text-warning"
                        }`}
                      >
                        {formatQty(lossQuantity)} de {formatQty(item.quantity)} {item.unit}
                      </span>

                      <button
                        type="button"
                        onClick={() => handleToggleItemShoppingList(item.id)}
                        disabled={isZero}
                        data-testid={`loss-item-list-toggle-${item.id}`}
                        className={`min-h-8 px-2.5 rounded-full text-xs font-medium border transition-colors disabled:opacity-40 ${
                          addToShoppingList && !isZero
                            ? "border-success/40 bg-success/10 text-success"
                            : "border-base-300 bg-base-200/50 text-base-content/70"
                        }`}
                      >
                        {addToShoppingList && !isZero ? "✓ Lista" : "☐ Lista"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Financial Summary */}
          <div className="rounded-xl border border-error/30 bg-error/10 p-3 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-error">Prejuízo estimado (FIFO)</p>
              <p className="text-[11px] text-base-content/70">
                {costBreakdown.itemsWithoutCost > 0
                  ? `${costBreakdown.itemsWithoutCost} ${
                      costBreakdown.itemsWithoutCost === 1
                        ? "item sem custo cadastrado"
                        : "itens sem custo cadastrado"
                    }`
                  : "Calculado sobre os lotes ativos"}
              </p>
            </div>
            <p
              className="text-lg font-bold text-error tabular-nums"
              data-testid="loss-estimated-total"
            >
              {formatBrl(costBreakdown.totalCost)}
            </p>
          </div>

          {/* Master Shopping List Checkbox */}
          <label className="flex items-center gap-2.5 cursor-pointer select-none py-1">
            <input
              type="checkbox"
              className="checkbox checkbox-primary checkbox-sm"
              checked={allSelectedForList}
              onChange={(e) => handleToggleMasterList(e.target.checked)}
              data-testid="loss-master-add-to-list"
            />
            <span className="text-xs font-medium text-base-content">
              Adicionar itens perdidos à Lista de Compras ({shoppingListCount})
            </span>
          </label>

          {error && (
            <div data-testid="loss-submit-error">
              <Alert type="error">{error}</Alert>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="sticky -bottom-5 -mx-5 px-5 py-3 bg-base-100 border-t border-base-300 z-20 flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            disabled={submitting}
            className="flex-1 min-h-11 border border-base-300"
            data-testid="loss-cancel-btn"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => void handleConfirm()}
            disabled={submitting || activeDrafts.length === 0}
            className="flex-1 min-h-11 bg-error text-error-content hover:bg-error/90 font-semibold"
            data-testid="loss-confirm-btn"
          >
            {submitting ? "Registrando..." : `Confirmar Perda (${activeDrafts.length})`}
          </Button>
        </div>
      </div>
    </Drawer>
  );
};
