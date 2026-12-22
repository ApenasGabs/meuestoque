import { useMemo, useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import {
  DownOutlined,
  PlusOutlined,
  ReloadOutlined,
  RightOutlined,
  SafetyCertificateOutlined,
  ShoppingCartOutlined,
} from "@ant-design/icons";
import { Alert } from "../../../../components/Alert/Alert";
import { Badge } from "../../../../components/Badge/Badge";
import { Button } from "../../../../components/Button/Button";
import { Card, CardBody } from "../../../../components/Card/Card";
import { Drawer } from "../../../../components/Drawer/Drawer";
import {
  computeMonthlyLossSummary,
  formatBrl,
  getIncidentCategoryLabel,
} from "../../../../domain/lossCalculation";
import {
  addListItem,
  ensureActiveListForGroup,
  getStockIncidentDetails,
  getStockItems,
  type ShoppingListRecord,
  type StockIncidentCategory,
  type StockIncidentRecord,
  type StockItemRecord,
  type StockMovementRecord,
} from "../../../../lib/webData";
import { formatIsoDatePtBr } from "../../../../utils/formatters";
import { RegisterLossDrawer, type LossTargetItem } from "./RegisterLossDrawer";

interface IncidentDetailsState {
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

interface LossesIncidentsTabProps {
  groupId: string;
  userId: string | null;
  purchases: ShoppingListRecord[];
  incidents: StockIncidentRecord[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onIncidentUpdated: () => void;
  onNotice: (message: string) => void;
  onListSelected: (listId: string) => void;
}

const CATEGORY_BADGE_VARIANT: Record<
  StockIncidentCategory,
  "error" | "warning" | "info" | "default"
> = {
  praga: "error",
  acidente: "error",
  energia: "warning",
  vencimento: "warning",
  armazenamento: "warning",
  outro: "default",
};

const formatQty = (value: number): string => {
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
};

/**
 * Tab content for "Perdas e Incidentes" on HistoryPage, featuring the
 * Monthly Summary (Purchases vs. Losses) card and expandable incident cards.
 */
export const LossesIncidentsTab = ({
  groupId,
  userId,
  purchases,
  incidents,
  loading,
  error,
  onRetry,
  onIncidentUpdated,
  onNotice,
  onListSelected,
}: LossesIncidentsTabProps): ReactElement => {
  const navigate = useNavigate();

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [detailsById, setDetailsById] = useState<Record<string, IncidentDetailsState>>({});
  const [loadingDetailsId, setLoadingDetailsId] = useState<string | null>(null);
  const [restockingId, setRestockingId] = useState<string | null>(null);

  // Picker state for "+ Adicionar mais itens"
  const [pickerIncidentId, setPickerIncidentId] = useState<string | null>(null);
  const [stockItems, setStockItems] = useState<StockItemRecord[]>([]);
  const [loadingStockItems, setLoadingStockItems] = useState<boolean>(false);
  const [selectedStockIds, setSelectedStockIds] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState<string>("");

  // RegisterLossDrawer state when linking additional items to an existing incident
  const [lossDrawerOpen, setLossDrawerOpen] = useState<boolean>(false);
  const [lossDrawerItems, setLossDrawerItems] = useState<LossTargetItem[]>([]);
  const [lossDrawerIncidentId, setLossDrawerIncidentId] = useState<string>("");

  const monthlySummary = useMemo(
    () => computeMonthlyLossSummary(purchases, incidents),
    [purchases, incidents],
  );

  const loadIncidentDetails = async (incidentId: string): Promise<IncidentDetailsState> => {
    const existing = detailsById[incidentId];
    if (existing) return existing;

    setLoadingDetailsId(incidentId);
    try {
      const result = await getStockIncidentDetails(incidentId);
      const nextState: IncidentDetailsState = {
        movements: result.movements,
        freezerItems: result.freezerItems,
      };
      setDetailsById((prev) => ({ ...prev, [incidentId]: nextState }));
      return nextState;
    } finally {
      setLoadingDetailsId((current) => (current === incidentId ? null : current));
    }
  };

  const handleToggleExpand = async (incidentId: string): Promise<void> => {
    const isExpanded = Boolean(expandedIds[incidentId]);
    setExpandedIds((prev) => ({ ...prev, [incidentId]: !isExpanded }));
    if (!isExpanded && !detailsById[incidentId]) {
      try {
        await loadIncidentDetails(incidentId);
      } catch (err) {
        onNotice(
          err instanceof Error ? err.message : "Falha ao carregar itens do incidente.",
        );
      }
    }
  };

  const handleOpenAddItemsPicker = async (incidentId: string): Promise<void> => {
    setPickerIncidentId(incidentId);
    setSelectedStockIds({});
    setSearchQuery("");
    setLoadingStockItems(true);
    try {
      const items = await getStockItems(groupId);
      setStockItems(items.filter((item) => Number(item.quantidade) > 0));
    } catch (err) {
      setStockItems([]);
      onNotice(err instanceof Error ? err.message : "Falha ao carregar itens do estoque.");
    } finally {
      setLoadingStockItems(false);
    }
  };

  const handleConfirmPickerSelection = (): void => {
    if (!pickerIncidentId) return;
    const chosen = stockItems
      .filter((item) => selectedStockIds[item.id])
      .map<LossTargetItem>((item) => ({
        id: item.id,
        name: item.nome,
        quantity: item.quantidade,
        unit: item.unidade,
        portionSize: item.tamanho_porcao,
      }));

    if (chosen.length === 0) return;

    setLossDrawerItems(chosen);
    setLossDrawerIncidentId(pickerIncidentId);
    setPickerIncidentId(null);
    setLossDrawerOpen(true);
  };

  const handleRestockIncident = async (incidentId: string): Promise<void> => {
    if (!groupId || restockingId) return;
    setRestockingId(incidentId);
    try {
      const details = await loadIncidentDetails(incidentId);
      const activeList = await ensureActiveListForGroup(groupId);
      onListSelected(activeList.id);

      const seenNames = new Set<string>();
      let addedCount = 0;

      for (const movement of details.movements) {
        const name = (movement.stock_items?.nome ?? movement.observacao ?? "").trim();
        if (!name || seenNames.has(name.toLowerCase())) continue;
        seenNames.add(name.toLowerCase());

        const qty = Math.max(1, Number(movement.quantidade) || 1);
        const unitSuffix = movement.unidade ? ` ${movement.unidade}` : "";
        await addListItem({
          listId: activeList.id,
          nome: name,
          quantidade: `${formatQty(qty)}${unitSuffix}`,
          categoria: "Mercearia",
          createdBy: userId,
        });
        addedCount += 1;
      }

      for (const freezerItem of details.freezerItems) {
        const name = freezerItem.nome.trim();
        if (!name || seenNames.has(name.toLowerCase())) continue;
        seenNames.add(name.toLowerCase());

        const qty = Math.max(1, Number(freezerItem.quantidade) || 1);
        await addListItem({
          listId: activeList.id,
          nome: name,
          quantidade: `${formatQty(qty)} ${freezerItem.unidade}`,
          categoria: "Congelados",
          createdBy: userId,
        });
        addedCount += 1;
      }

      if (addedCount === 0) {
        onNotice("Nenhum item disponível para repor na lista.");
      } else {
        onNotice(
          `${addedCount} ${addedCount === 1 ? "item enviado" : "itens enviados"} para a Lista de Compras.`,
        );
      }
    } catch (err) {
      onNotice(
        err instanceof Error ? err.message : "Falha ao repor itens na Lista de Compras.",
      );
    } finally {
      setRestockingId(null);
    }
  };

  const filteredStockItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return stockItems;
    return stockItems.filter(
      (item) =>
        item.nome.toLowerCase().includes(q) || item.categoria.toLowerCase().includes(q),
    );
  }, [stockItems, searchQuery]);

  const selectedCount = Object.values(selectedStockIds).filter(Boolean).length;

  if (loading) {
    return (
      <div className="space-y-4" data-testid="losses-loading-skeleton">
        <Card className="card">
          <CardBody className="space-y-3">
            <div className="skeleton h-5 w-48" />
            <div className="skeleton h-3 w-full rounded-full" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="skeleton h-16 w-full rounded-lg" />
              <div className="skeleton h-16 w-full rounded-lg" />
            </div>
          </CardBody>
        </Card>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="card">
            <CardBody className="space-y-2">
              <div className="skeleton h-5 w-3/4" />
              <div className="skeleton h-4 w-1/2" />
            </CardBody>
          </Card>
          <Card className="card">
            <CardBody className="space-y-2">
              <div className="skeleton h-5 w-2/3" />
              <div className="skeleton h-4 w-1/2" />
            </CardBody>
          </Card>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div data-testid="losses-error-state">
        <Card className="card">
          <CardBody className="space-y-3">
            <Alert type="error">Falha ao carregar incidentes: {error}</Alert>
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="min-h-11 gap-1.5 self-start"
              onClick={onRetry}
              data-testid="losses-retry-button"
            >
              <ReloadOutlined aria-hidden="true" />
              <span>Tentar novamente</span>
            </Button>
          </CardBody>
        </Card>
      </div>
    );
  }

  if (incidents.length === 0) {
    return (
      <div data-testid="losses-empty-state">
        <Card className="card">
          <CardBody className="items-center text-center py-10 space-y-3">
            <div className="w-14 h-14 rounded-full bg-success/15 text-success flex items-center justify-center text-2xl">
              <SafetyCertificateOutlined aria-hidden="true" />
            </div>
            <h2 className="text-lg font-bold text-base-content">Nenhuma perda registrada</h2>
            <p className="text-sm text-base-content/70 max-w-sm">
              Ótima notícia! Você não registrou descartes ou incidentes neste período.
            </p>
            <Button
              type="button"
              variant="primary"
              className="min-h-11 mt-2"
              onClick={() => navigate("/stock")}
              data-testid="losses-empty-cta"
            >
              Ir para Estoque
            </Button>
          </CardBody>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Resumo Mensal (Compras vs. Perdas) */}
      <div data-testid="monthly-loss-summary-card">
        <Card className="card border border-base-300/80">
        <CardBody className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-base font-bold text-base-content">
              Resumo Mensal · {monthlySummary.monthLabel}
            </h2>
            <Badge
              variant="error"
              className="badge-outline font-semibold tabular-nums"
              data-testid="monthly-summary-loss-badge"
            >
              {monthlySummary.lossPercentage.toFixed(1).replace(".", ",")}% de perda
            </Badge>
          </div>

          <div
            className="h-3 w-full rounded-full overflow-hidden flex bg-base-200"
            role="img"
            aria-label="Proporção mensal de compras, perdas evitáveis e incidentes"
          >
            {monthlySummary.purchasedSharePct > 0 && (
              <div
                className="bg-success h-full transition-all"
                style={{ width: `${monthlySummary.purchasedSharePct}%` }}
              />
            )}
            {monthlySummary.avoidableSharePct > 0 && (
              <div
                className="bg-warning h-full transition-all"
                style={{ width: `${monthlySummary.avoidableSharePct}%` }}
              />
            )}
            {monthlySummary.incidentSharePct > 0 && (
              <div
                className="bg-error h-full transition-all"
                style={{ width: `${monthlySummary.incidentSharePct}%` }}
              />
            )}
          </div>

          <div className="flex items-center justify-between gap-2 text-xs sm:text-sm font-semibold tabular-nums flex-wrap">
            <span className="text-success" data-testid="monthly-summary-purchased">
              Comprado: {formatBrl(monthlySummary.purchasedTotal)}
            </span>
            <span className="text-error" data-testid="monthly-summary-total-loss">
              Perda Total: {formatBrl(monthlySummary.totalLoss)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div
              className="rounded-lg bg-warning/10 border border-warning/30 p-3"
              data-testid="monthly-summary-avoidable"
            >
              <p className="text-xs font-semibold text-amber-800 [[data-theme=dark]_&]:text-warning">
                Perdas evitáveis
              </p>
              <p className="text-sm font-bold text-base-content tabular-nums mt-0.5">
                {formatBrl(monthlySummary.avoidableLossTotal)}{" "}
                <span className="text-xs font-normal text-base-content/70">
                  (venc./armaz.)
                </span>
              </p>
            </div>
            <div
              className="rounded-lg bg-error/10 border border-error/30 p-3"
              data-testid="monthly-summary-incidents"
            >
              <p className="text-xs font-semibold text-error">Incidentes</p>
              <p className="text-sm font-bold text-base-content tabular-nums mt-0.5">
                {formatBrl(monthlySummary.incidentLossTotal)}{" "}
                <span className="text-xs font-normal text-base-content/70">
                  (praga/energia)
                </span>
              </p>
            </div>
          </div>
        </CardBody>
      </Card>
      </div>

      {/* Expandable Incident Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        {incidents.map((incident) => {
          const isExpanded = Boolean(expandedIds[incident.id]);
          const details = detailsById[incident.id];
          const isLoadingDetails = loadingDetailsId === incident.id;
          const totalCost = Number(incident.custo_total_estimado ?? 0);
          const itemCount = details
            ? details.movements.length + details.freezerItems.length
            : null;
          const dateLabel = formatIsoDatePtBr(incident.ocorrido_em.slice(0, 10));
          const categoryLabel = getIncidentCategoryLabel(incident.categoria);
          const badgeVariant = CATEGORY_BADGE_VARIANT[incident.categoria] ?? "default";

          return (
            <article
              key={incident.id}
              data-testid={`incident-card-${incident.id}`}
              className={`rounded-xl border bg-base-100 p-4 transition-colors ${
                isExpanded ? "border-error/40" : "border-base-300/80"
              }`}
            >
              <button
                type="button"
                className="w-full text-left flex items-start justify-between gap-3 min-h-11"
                aria-expanded={isExpanded}
                onClick={() => void handleToggleExpand(incident.id)}
                data-testid={`incident-toggle-${incident.id}`}
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <strong className="block text-base text-base-content leading-snug">
                    {incident.titulo}
                  </strong>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge
                      variant={badgeVariant}
                      size="sm"
                      className="badge-outline"
                      data-testid={`incident-category-${incident.id}`}
                    >
                      {categoryLabel}
                    </Badge>
                    <span className="text-xs text-base-content/70 tabular-nums">
                      {dateLabel}
                      {itemCount !== null
                        ? ` · ${itemCount} ${itemCount === 1 ? "item" : "itens"}`
                        : ""}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                  <span
                    className={`text-sm font-bold tabular-nums ${
                      totalCost > 0 ? "text-error" : "text-base-content/60"
                    }`}
                    data-testid={`incident-cost-${incident.id}`}
                  >
                    {totalCost > 0 ? formatBrl(totalCost) : "Sem custo"}
                  </span>
                  {isExpanded ? (
                    <DownOutlined className="text-xs text-error" aria-hidden="true" />
                  ) : (
                    <RightOutlined
                      className="text-xs text-base-content/60"
                      aria-hidden="true"
                    />
                  )}
                </div>
              </button>

              {isExpanded && (
                <div
                  className="mt-3 pt-3 border-t border-base-300/70 space-y-3"
                  data-testid={`incident-details-${incident.id}`}
                >
                  {incident.observacoes && (
                    <p className="text-xs text-base-content/75">{incident.observacoes}</p>
                  )}

                  {isLoadingDetails ? (
                    <div className="flex justify-center py-4">
                      <span className="loading loading-spinner loading-sm" />
                    </div>
                  ) : !details ||
                    (details.movements.length === 0 && details.freezerItems.length === 0) ? (
                    <p className="text-xs text-base-content/60">
                      Nenhum item vinculado a este incidente.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {details.movements.map((mov) => {
                        const itemName =
                          mov.stock_items?.nome ?? mov.observacao ?? "Item de estoque";
                        const cost =
                          mov.custo_unitario_ref !== null &&
                          mov.custo_unitario_ref !== undefined &&
                          Number(mov.custo_unitario_ref) > 0
                            ? Number(mov.custo_unitario_ref) * Number(mov.quantidade)
                            : null;

                        return (
                          <div
                            key={mov.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-base-200/50 border border-base-300/50 px-3 py-2 text-xs"
                          >
                            <span className="font-medium text-base-content truncate">
                              {itemName} · -{formatQty(Number(mov.quantidade))}
                              {mov.unidade ? ` ${mov.unidade}` : ""}
                            </span>
                            <span className="font-semibold tabular-nums shrink-0 text-base-content/80">
                              {cost !== null ? formatBrl(cost) : "Sem custo"}
                            </span>
                          </div>
                        );
                      })}

                      {details.freezerItems.map((fr) => (
                        <div
                          key={fr.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-base-200/50 border border-base-300/50 px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-base-content truncate">
                            {fr.nome} · -{formatQty(Number(fr.quantidade))} {fr.unidade}
                          </span>
                          <span className="text-base-content/60 shrink-0">Freezer</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2 flex-wrap pt-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="border border-base-300 gap-1 min-h-11 sm:min-h-9 flex-1"
                      onClick={() => void handleOpenAddItemsPicker(incident.id)}
                      data-testid={`incident-add-items-${incident.id}`}
                    >
                      <PlusOutlined aria-hidden="true" />
                      <span>Adicionar mais itens</span>
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      className="gap-1.5 min-h-11 sm:min-h-9 flex-1"
                      disabled={restockingId === incident.id}
                      onClick={() => void handleRestockIncident(incident.id)}
                      data-testid={`incident-restock-${incident.id}`}
                    >
                      <ShoppingCartOutlined aria-hidden="true" />
                      <span>
                        {restockingId === incident.id ? "Enviando..." : "Repor na lista"}
                      </span>
                    </Button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Picker Drawer for "+ Adicionar mais itens" */}
      <Drawer
        open={Boolean(pickerIncidentId)}
        onClose={() => setPickerIncidentId(null)}
        title="Adicionar itens ao incidente"
        subtitle="Selecione os itens do estoque afetados"
      >
        <div className="space-y-4">
          <input
            type="search"
            className="input input-bordered w-full min-h-11"
            placeholder="Buscar item no estoque..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            data-testid="incident-picker-search"
          />

          {loadingStockItems ? (
            <div className="flex justify-center py-8">
              <span className="loading loading-spinner loading-md" />
            </div>
          ) : filteredStockItems.length === 0 ? (
            <p className="text-sm text-base-content/60 text-center py-6">
              Nenhum item com saldo disponível encontrado.
            </p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {filteredStockItems.map((item) => {
                const checked = Boolean(selectedStockIds[item.id]);
                return (
                  <label
                    key={item.id}
                    className={`flex items-center justify-between gap-3 p-3 rounded-lg border cursor-pointer min-h-11 ${
                      checked
                        ? "border-primary bg-primary/10"
                        : "border-base-300 bg-base-100"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        className="checkbox checkbox-primary checkbox-sm"
                        checked={checked}
                        onChange={() =>
                          setSelectedStockIds((prev) => ({
                            ...prev,
                            [item.id]: !checked,
                          }))
                        }
                        data-testid={`incident-picker-checkbox-${item.id}`}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{item.nome}</p>
                        <p className="text-xs text-base-content/60">
                          {formatQty(item.quantidade)} {item.unidade} · {item.categoria}
                        </p>
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-2 pt-2 border-t border-base-300">
            <Button
              type="button"
              variant="ghost"
              className="flex-1 min-h-11 border border-base-300"
              onClick={() => setPickerIncidentId(null)}
              data-testid="incident-picker-cancel"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              className="flex-1 min-h-11"
              disabled={selectedCount === 0}
              onClick={handleConfirmPickerSelection}
              data-testid="incident-picker-confirm"
            >
              Avançar ({selectedCount})
            </Button>
          </div>
        </div>
      </Drawer>

      <RegisterLossDrawer
        open={lossDrawerOpen}
        onClose={() => setLossDrawerOpen(false)}
        groupId={groupId}
        items={lossDrawerItems}
        createdBy={userId}
        initialMode="existing"
        initialIncidentId={lossDrawerIncidentId}
        onSuccess={(result, addedToListCount) => {
          setDetailsById((prev) => {
            const next = { ...prev };
            if (lossDrawerIncidentId) {
              delete next[lossDrawerIncidentId];
            }
            return next;
          });
          onIncidentUpdated();
          const listSuffix =
            addedToListCount > 0
              ? ` · ${addedToListCount} ${addedToListCount === 1 ? "item enviado" : "itens enviados"} para a Lista de Compras`
              : "";
          onNotice(
            `Perda registrada · ${formatBrl(result.total_cost)}${listSuffix}`,
          );
        }}
      />
    </div>
  );
};
