import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Alert } from "../components/Alert/Alert";
import { Toast } from "../components/Toast/Toast";
import { Badge } from "../components/Badge/Badge";
import { Button } from "../components/Button/Button";
import { Card, CardBody } from "../components/Card/Card";
import { computeMonthlyLossSummary } from "../domain/lossCalculation";
import { AddItemsToIncidentDrawer } from "../features/history/components/AddItemsToIncidentDrawer";
import {
  IncidentCard,
  type IncidentDetailsData,
} from "../features/history/components/IncidentCard";
import { MonthlyLossSummaryCard } from "../features/history/components/MonthlyLossSummaryCard";
import {
  RegisterLossDrawer,
  type LossTargetItem,
} from "../features/inventory/components/loss/RegisterLossDrawer";
import {
  addListItem,
  deleteShoppingHistory,
  duplicateShoppingListToActive,
  ensureActiveListForGroup,
  getStockIncidentDetails,
  getStockIncidents,
  loadShoppingHistory,
  updateShoppingHistoryPurchaseDate,
  type ItemRecord,
  type ShoppingListRecord,
  type StockIncidentRecord,
} from "../lib/webData";
import {
  ArrowLeftOutlined,
  EditOutlined,
  SafetyCertificateOutlined,
  ShoppingCartOutlined,
} from "@ant-design/icons";
import { useAuthStore } from "../stores/authStore";
import { useGroupStore } from "../stores/groupStore";
import { formatBrl, formatDateTimePtBr, formatIsoDatePtBr } from "../utils/formatters";

type HistoryTab = "purchases" | "losses";

export function HistoryPage() {
  const groupId = useGroupStore((state) => state.groupId);
  const setListId = useGroupStore((state) => state.setListId);
  const userId = useAuthStore((state) => state.userId);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab: HistoryTab =
    searchParams.get("tab") === "losses" || searchParams.get("tab") === "perdas"
      ? "losses"
      : "purchases";
  const [activeTab, setActiveTab] = useState<HistoryTab>(initialTab);

  const [history, setHistory] = useState<ShoppingListRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedDateEditorId, setExpandedDateEditorId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deletingListId, setDeletingListId] = useState<string | null>(null);
  const [duplicatingListId, setDuplicatingListId] = useState<string | null>(null);
  const [editingDateListId, setEditingDateListId] = useState<string | null>(null);
  const [addingItemId, setAddingItemId] = useState<string | null>(null);
  const [dateDrafts, setDateDrafts] = useState<Record<string, string>>({});

  // Losses & Incidents state
  const [incidents, setIncidents] = useState<StockIncidentRecord[]>([]);
  const [loadingIncidents, setLoadingIncidents] = useState(true);
  const [incidentsError, setIncidentsError] = useState<string | null>(null);
  const [expandedIncidentIds, setExpandedIncidentIds] = useState<Record<string, boolean>>({});
  const [detailsByIncidentId, setDetailsByIncidentId] = useState<Record<string, IncidentDetailsData>>({});
  const [loadingDetailsIds, setLoadingDetailsIds] = useState<Record<string, boolean>>({});
  const [restockingIncidentId, setRestockingIncidentId] = useState<string | null>(null);

  // Add more items to incident flow
  const [pickerIncident, setPickerIncident] = useState<StockIncidentRecord | null>(null);
  const [lossDrawerIncidentId, setLossDrawerIncidentId] = useState<string | null>(null);
  const [lossDrawerItems, setLossDrawerItems] = useState<LossTargetItem[]>([]);
  const [lossDrawerOpen, setLossDrawerOpen] = useState(false);

  const loadHistory = useCallback(async (): Promise<void> => {
    if (!groupId) return;

    setLoading(true);
    setError(null);

    try {
      const data = await loadShoppingHistory(groupId);
      setHistory(data);
      setDateDrafts(
        Object.fromEntries(
          data.map((list) => [
            list.id,
            list.closed_purchase_date ??
              (list.finalizada_em ? new Date(list.finalizada_em).toISOString().slice(0, 10) : ""),
          ]),
        ),
      );
    } catch (historyError) {
      setError(
        historyError instanceof Error ? historyError.message : "Falha ao carregar histórico",
      );
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  const loadIncidents = useCallback(async (): Promise<void> => {
    if (!groupId) return;

    setLoadingIncidents(true);
    setIncidentsError(null);

    try {
      const data = await getStockIncidents(groupId, { limit: 50 });
      setIncidents(data);
    } catch (err) {
      setIncidentsError(
        err instanceof Error ? err.message : "Falha ao carregar incidentes",
      );
    } finally {
      setLoadingIncidents(false);
    }
  }, [groupId]);

  useEffect(() => {
    void loadHistory();
    void loadIncidents();
  }, [loadHistory, loadIncidents]);

  const handleSelectTab = (tab: HistoryTab): void => {
    setActiveTab(tab);
    setSearchParams(tab === "losses" ? { tab: "losses" } : {}, { replace: true });
  };

  const loadIncidentDetails = useCallback(async (incidentId: string): Promise<void> => {
    setLoadingDetailsIds((prev) => ({ ...prev, [incidentId]: true }));
    try {
      const data = await getStockIncidentDetails(incidentId);
      setDetailsByIncidentId((prev) => ({
        ...prev,
        [incidentId]: {
          movements: data.movements,
          freezerItems: data.freezerItems,
        },
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar itens do incidente");
    } finally {
      setLoadingDetailsIds((prev) => ({ ...prev, [incidentId]: false }));
    }
  }, []);

  const handleToggleIncident = (incidentId: string): void => {
    const willExpand = !expandedIncidentIds[incidentId];
    setExpandedIncidentIds((prev) => ({ ...prev, [incidentId]: willExpand }));
    if (willExpand && !detailsByIncidentId[incidentId] && !loadingDetailsIds[incidentId]) {
      void loadIncidentDetails(incidentId);
    }
  };

  const handleRestockIncident = async (incidentId: string): Promise<void> => {
    if (!groupId || restockingIncidentId) return;
    const details = detailsByIncidentId[incidentId];
    if (!details) return;

    setRestockingIncidentId(incidentId);
    setError(null);

    try {
      const activeList = await ensureActiveListForGroup(groupId);
      setListId(activeList.id);

      const itemsToAdd: Array<{ nome: string; quantidade: string; categoria: string; price: number | null }> = [];
      const seenNames = new Set<string>();

      for (const mv of details.movements) {
        const nome = mv.stock_items?.nome?.trim();
        if (!nome || seenNames.has(nome.toLowerCase())) continue;
        seenNames.add(nome.toLowerCase());
        itemsToAdd.push({
          nome,
          quantidade: `${mv.quantidade}${mv.unidade ? ` ${mv.unidade}` : ""}`,
          categoria: mv.stock_items?.categoria ?? "Outros",
          price: mv.custo_unitario_ref ?? null,
        });
      }

      for (const fi of details.freezerItems) {
        const nome = fi.nome.trim();
        if (!nome || seenNames.has(nome.toLowerCase())) continue;
        seenNames.add(nome.toLowerCase());
        itemsToAdd.push({
          nome,
          quantidade: `${fi.quantidade} ${fi.unidade}`,
          categoria: "Congelados",
          price: null,
        });
      }

      for (const item of itemsToAdd) {
        await addListItem({
          listId: activeList.id,
          nome: item.nome,
          quantidade: item.quantidade,
          categoria: item.categoria,
          price: item.price,
          createdBy: userId,
        });
      }

      setNotice(
        itemsToAdd.length > 0
          ? `${itemsToAdd.length} item(ns) enviado(s) para a Lista de Compras.`
          : "Nenhum item encontrado para repor na lista.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao repor itens na lista");
    } finally {
      setRestockingIncidentId(null);
    }
  };

  const monthlySummary = useMemo(
    () => computeMonthlyLossSummary(history, incidents),
    [history, incidents],
  );

  const handleDuplicateList = async (sourceListId: string): Promise<void> => {
    if (!groupId || duplicatingListId) return;

    setDuplicatingListId(sourceListId);
    setError(null);

    try {
      const result = await duplicateShoppingListToActive(groupId, sourceListId, userId);
      setListId(result.targetListId);

      if (result.duplicatedCount === 0) {
        setNotice("Nenhum item novo para duplicar na lista ativa.");
      } else {
        setNotice(`${result.duplicatedCount} item(ns) duplicado(s) na lista ativa.`);
      }
    } catch (duplicateError) {
      setError(
        duplicateError instanceof Error ? duplicateError.message : "Falha ao duplicar lista",
      );
    } finally {
      setDuplicatingListId(null);
    }
  };

  const handleDeleteHistory = async (listId: string): Promise<void> => {
    if (deletingListId) return;

    const confirmed = window.confirm("Deseja apagar esta lista do histórico?");
    if (!confirmed) return;

    setDeletingListId(listId);
    setError(null);

    try {
      await deleteShoppingHistory(listId);
      await loadHistory();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Falha ao apagar histórico");
    } finally {
      setDeletingListId(null);
    }
  };

  const handleSavePurchaseDate = async (listId: string): Promise<void> => {
    const draftDate = dateDrafts[listId]?.trim() ?? "";
    if (!draftDate) {
      setError("Informe uma data válida");
      return;
    }

    setEditingDateListId(listId);
    setError(null);

    try {
      await updateShoppingHistoryPurchaseDate(listId, draftDate);
      await loadHistory();
      setNotice("Data da compra atualizada.");
    } catch (dateError) {
      setError(
        dateError instanceof Error ? dateError.message : "Falha ao atualizar data da compra",
      );
    } finally {
      setEditingDateListId(null);
    }
  };

  const handleAddSingleItem = async (item: ItemRecord): Promise<void> => {
    if (!groupId || addingItemId) return;

    setAddingItemId(item.id);
    setError(null);

    try {
      const activeList = await ensureActiveListForGroup(groupId);
      setListId(activeList.id);

      await addListItem({
        listId: activeList.id,
        nome: item.nome,
        quantidade: item.quantidade,
        categoria: item.categoria,
        price: item.preco,
        createdBy: userId,
      });

      setNotice(`${item.nome} adicionado à lista atual.`);
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "Falha ao adicionar item");
    } finally {
      setAddingItemId(null);
    }
  };

  return (
    <main className="page">
      <Toast visible={!!notice} onDismiss={() => setNotice(null)}>
        {notice}
      </Toast>

      <header className="page-header mb-4">
        <div>
          <h1 className="text-2xl font-bold">Histórico</h1>
          <p>Compras, perdas e incidentes</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1.5 min-h-11 sm:min-h-9"
          onClick={() => navigate("/list")}
          data-testid="history-back-button"
        >
          <ArrowLeftOutlined aria-hidden="true" />
          <span>Voltar</span>
        </Button>
      </header>

      {/* Segmented Tabs */}
      <div
        role="tablist"
        aria-label="Seções do histórico"
        className="grid grid-cols-2 gap-1 rounded-xl border border-base-300 bg-base-100 p-1 mb-4"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "purchases"}
          onClick={() => handleSelectTab("purchases")}
          data-testid="history-tab-purchases"
          className={`min-h-11 sm:min-h-10 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold transition-colors ${
            activeTab === "purchases"
              ? "bg-primary text-primary-content shadow-sm"
              : "text-base-content/70 hover:text-base-content hover:bg-base-200/60"
          }`}
        >
          Compras ({history.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "losses"}
          onClick={() => handleSelectTab("losses")}
          data-testid="history-tab-losses"
          className={`min-h-11 sm:min-h-10 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold transition-colors ${
            activeTab === "losses"
              ? "bg-primary text-primary-content shadow-sm"
              : "text-base-content/70 hover:text-base-content hover:bg-base-200/60"
          }`}
        >
          Perdas e Incidentes ({incidents.length})
        </button>
      </div>

      {error && <Alert type="error">{error}</Alert>}

      {activeTab === "losses" ? (
        <section className="space-y-4" aria-label="Perdas e Incidentes">
          {loadingIncidents ? (
            <div className="space-y-3" data-testid="history-losses-loading">
              <div className="rounded-xl border border-base-300 bg-base-100 p-4 space-y-3 animate-pulse">
                <div className="h-5 w-48 rounded bg-base-300" />
                <div className="h-3 w-full rounded-full bg-base-300" />
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="h-14 rounded-lg bg-base-200" />
                  <div className="h-14 rounded-lg bg-base-200" />
                </div>
              </div>
              <div className="rounded-xl border border-base-300 bg-base-100 p-4 space-y-2.5 animate-pulse">
                <div className="h-5 w-56 rounded bg-base-300" />
                <div className="h-4 w-36 rounded bg-base-200" />
                <div className="h-10 w-full rounded-lg bg-base-200" />
              </div>
            </div>
          ) : incidentsError ? (
            <div data-testid="history-losses-error">
            <Card className="card">
              <CardBody className="py-6 space-y-3 text-center">
                <Alert type="error">Falha ao carregar incidentes: {incidentsError}</Alert>
                <div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    className="min-h-11 sm:min-h-9"
                    onClick={() => void loadIncidents()}
                    data-testid="history-losses-retry-button"
                  >
                    Tentar novamente
                  </Button>
                </div>
              </CardBody>
            </Card>
            </div>
          ) : incidents.length === 0 ? (
            <div data-testid="history-losses-empty">
            <Card className="card">
              <CardBody className="py-10 flex flex-col items-center text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-success/15 text-success flex items-center justify-center text-2xl">
                  <SafetyCertificateOutlined aria-hidden="true" />
                </div>
                <div className="space-y-1 max-w-xs">
                  <h2 className="text-base font-bold text-base-content">
                    Nenhuma perda registrada
                  </h2>
                  <p className="text-xs text-base-content/70">
                    Ótima notícia! Você não registrou descartes ou incidentes neste período.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  className="min-h-11 sm:min-h-9"
                  onClick={() => navigate("/stock")}
                  data-testid="history-losses-empty-cta"
                >
                  Ir para Estoque
                </Button>
              </CardBody>
            </Card>
            </div>
          ) : (
            <>
              <MonthlyLossSummaryCard summary={monthlySummary} />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {incidents.map((incident) => (
                  <IncidentCard
                    key={incident.id}
                    incident={incident}
                    expanded={Boolean(expandedIncidentIds[incident.id])}
                    loadingDetails={Boolean(loadingDetailsIds[incident.id])}
                    details={detailsByIncidentId[incident.id]}
                    restocking={restockingIncidentId === incident.id}
                    onToggle={() => handleToggleIncident(incident.id)}
                    onAddMoreItems={() => setPickerIncident(incident)}
                    onRestock={() => void handleRestockIncident(incident.id)}
                  />
                ))}
              </div>
            </>
          )}
        </section>
      ) : (
      <Card className="card">
        <CardBody className="py-5">
          {loading ? (
            <p className="empty-state">Carregando histórico...</p>
          ) : history.length === 0 ? (
            <p className="empty-state">Nenhuma compra registrada ainda.</p>
          ) : (
            <div className="stack-list">
              {history.map((list) => {
                const boughtItems = list.items?.filter((i) => i.comprado) ?? [];
                const purchaseDateLabel = list.closed_purchase_date
                  ? formatIsoDatePtBr(list.closed_purchase_date)
                  : null;
                return (
                <article
                  key={list.id}
                  className="history-item min-w-0 w-full overflow-hidden rounded-lg border border-base-300/80 bg-base-100 p-4"
                >
                  <div className="history-head">
                    <div className="min-w-0 flex-1">
                      <strong className="text-base text-base-content">
                        {purchaseDateLabel
                          ? `Compra de ${purchaseDateLabel}`
                          : "Compra finalizada"}
                      </strong>
                      <p className="text-xs text-base-content/70 mt-0.5 tabular-nums">
                        Registrada em {formatDateTimePtBr(list.finalizada_em)}
                      </p>
                    </div>
                    <Badge variant={list.total !== null ? "success" : "warning"}>
                      {list.total !== null ? formatBrl(list.total) : "Sem total"}
                    </Badge>
                  </div>

                  <div className="mt-4 border-t border-base-300 pt-3">
                    <p className="font-semibold text-sm text-base-content/80 mb-2">
                      {boughtItems.length}{" "}
                      {boughtItems.length === 1 ? "item comprado" : "itens comprados"}
                    </p>

                    {boughtItems.length > 0 && (
                      <div className="space-y-2 mb-4">
                        {boughtItems.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between bg-base-200/50 border border-base-300/50 p-2 rounded-lg text-sm gap-2"
                            >
                              <div className="flex flex-col min-w-0 flex-1">
                                <span className="font-medium truncate">{item.nome}</span>
                                <span className="text-xs text-base-content/50 truncate">
                                  {item.quantidade} • {item.categoria}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {(item.preco_total ?? item.preco) !== null && (
                                  <div className="flex flex-col items-end">
                                    <span className="font-bold text-xs text-base-content tabular-nums">
                                      {formatBrl((item.preco_total ?? item.preco) as number)}
                                    </span>
                                    {item.preco_unitario != null && item.unidade && (
                                      <span className="text-xs text-base-content/65 tabular-nums">
                                        {formatBrl(item.preco_unitario)}/{item.unidade}
                                      </span>
                                    )}
                                  </div>
                                )}
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="px-2"
                                  disabled={addingItemId === item.id}
                                  onClick={() => void handleAddSingleItem(item)}
                                  aria-label={`Adicionar ${item.nome} na lista`}
                                >
                                  {addingItemId === item.id ? "..." : <ShoppingCartOutlined />}
                                </Button>
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  {expandedDateEditorId === list.id && (
                    <div className="flex flex-col gap-1.5 border-t border-base-300 pt-3 mt-2">
                      <label
                        htmlFor={`history-date-${list.id}`}
                        className="text-xs font-medium text-base-content/80"
                      >
                        Editar data da compra
                      </label>
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          id={`history-date-${list.id}`}
                          type="date"
                          className="input input-bordered input-sm w-auto min-h-11 sm:min-h-8"
                          value={dateDrafts[list.id] ?? ""}
                          onChange={(event) =>
                            setDateDrafts((current) => ({
                              ...current,
                              [list.id]: event.target.value,
                            }))
                          }
                        />
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          className="min-h-11 sm:min-h-8"
                          disabled={editingDateListId !== null}
                          onClick={async () => {
                            await handleSavePurchaseDate(list.id);
                            setExpandedDateEditorId(null);
                          }}
                        >
                          {editingDateListId === list.id ? "Salvando..." : "Salvar data"}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="min-h-11 sm:min-h-8 border border-base-300"
                          onClick={() => setExpandedDateEditorId(null)}
                        >
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  )}
                  <div className="actions-row mt-4 pt-3 border-t border-base-200 items-center">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="min-h-11 sm:min-h-8"
                      disabled={duplicatingListId !== null}
                      onClick={() => void handleDuplicateList(list.id)}
                      data-testid={`history-duplicate-button-${list.id}`}
                    >
                      {duplicatingListId === list.id ? "Copiando..." : "Refazer lista"}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="border border-base-300 gap-1 min-h-11 sm:min-h-8"
                      onClick={() =>
                        setExpandedDateEditorId((current) =>
                          current === list.id ? null : list.id,
                        )
                      }
                      data-testid={`history-edit-date-button-${list.id}`}
                    >
                      <EditOutlined aria-hidden="true" />
                      <span>Alterar data</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="border border-error/40 text-error hover:bg-error hover:text-error-content min-h-11 sm:min-h-8 sm:ml-auto"
                      disabled={deletingListId !== null}
                      onClick={() => void handleDeleteHistory(list.id)}
                      data-testid={`history-delete-button-${list.id}`}
                    >
                      {deletingListId === list.id ? "Excluindo..." : "Excluir compra"}
                    </Button>
                  </div>
                </article>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>
      )}

      {groupId && (
        <>
          {pickerIncident && (
            <AddItemsToIncidentDrawer
              open
              onClose={() => setPickerIncident(null)}
              groupId={groupId}
              incidentTitle={pickerIncident.titulo}
              onConfirmItems={(items) => {
                const targetId = pickerIncident.id;
                setPickerIncident(null);
                setLossDrawerIncidentId(targetId);
                setLossDrawerItems(items);
                setLossDrawerOpen(true);
              }}
            />
          )}

          <RegisterLossDrawer
            open={lossDrawerOpen}
            onClose={() => {
              setLossDrawerOpen(false);
              setLossDrawerIncidentId(null);
              setLossDrawerItems([]);
            }}
            groupId={groupId}
            items={lossDrawerItems}
            createdBy={userId}
            initialIncidentId={lossDrawerIncidentId}
            onSuccess={(result, addedToListCount) => {
              const targetId = result.incident_id ?? lossDrawerIncidentId;
              void loadIncidents();
              if (targetId) {
                void loadIncidentDetails(targetId);
              }
              setNotice(
                `Perda registrada · ${formatBrl(result.total_cost)}${
                  addedToListCount > 0
                    ? ` · ${addedToListCount} ${addedToListCount === 1 ? "item enviado" : "itens enviados"} para a Lista de Compras`
                    : ""
                }`,
              );
            }}
          />
        </>
      )}
    </main>
  );
}
