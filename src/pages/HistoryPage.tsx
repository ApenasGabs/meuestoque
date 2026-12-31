import { useCallback, useEffect, useState, type ReactElement } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Alert } from "../components/Alert/Alert";
import { Toast } from "../components/Toast/Toast";
import { Badge } from "../components/Badge/Badge";
import { Button } from "../components/Button/Button";
import { Card, CardBody } from "../components/Card/Card";
import { RetroactiveAddItemDrawer } from "../components/RetroactiveAddItemDrawer/RetroactiveAddItemDrawer";
import { RetroactiveEditDrawer } from "../components/RetroactiveEditDrawer/RetroactiveEditDrawer";
import {
  getPurchaseDestinationLabel,
  inferPurchaseDestination,
} from "../domain/purchaseDestination";
import { LossesIncidentsTab } from "../features/inventory/components/loss/LossesIncidentsTab";
import {
  addListItem,
  deleteShoppingHistory,
  duplicateShoppingListToActive,
  ensureActiveListForGroup,
  getStockIncidents,
  loadShoppingHistory,
  updateShoppingHistoryPurchaseDate,
  type AddItemToClosedListResult,
  type AdjustClosedListItemResult,
  type ItemRecord,
  type ShoppingListRecord,
  type StockIncidentRecord,
} from "../lib/webData";
import {
  ArrowLeftOutlined,
  EditOutlined,
  PlusOutlined,
  ShoppingCartOutlined,
} from "@ant-design/icons";
import { useAuthStore } from "../stores/authStore";
import { useBeverageStore } from "../stores/beverageStore";
import { useFreezerStore } from "../stores/freezerStore";
import { useGroupStore } from "../stores/groupStore";
import { useStockStore } from "../stores/stockStore";
import { formatAuditTrail, hasAuditTrail } from "../utils/auditTrail";
import { formatBrl, formatDateTimePtBr, formatIsoDatePtBr } from "../utils/formatters";

type HistoryTab = "purchases" | "losses";

export const HistoryPage = (): ReactElement => {
  const groupId = useGroupStore((state) => state.groupId);
  const groupName = useGroupStore((state) => state.groupName);
  const setListId = useGroupStore((state) => state.setListId);
  const userId = useAuthStore((state) => state.userId);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab: HistoryTab =
    searchParams.get("tab") === "losses" ? "losses" : "purchases";
  const [activeTab, setActiveTab] = useState<HistoryTab>(initialTab);

  const [history, setHistory] = useState<ShoppingListRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [incidents, setIncidents] = useState<StockIncidentRecord[]>([]);
  const [incidentsLoading, setIncidentsLoading] = useState(true);
  const [incidentsError, setIncidentsError] = useState<string | null>(null);
  const [expandedDateEditorId, setExpandedDateEditorId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deletingListId, setDeletingListId] = useState<string | null>(null);
  const [duplicatingListId, setDuplicatingListId] = useState<string | null>(null);
  const [editingDateListId, setEditingDateListId] = useState<string | null>(null);
  const [addingItemId, setAddingItemId] = useState<string | null>(null);
  const [dateDrafts, setDateDrafts] = useState<Record<string, string>>({});
  const [editingEntry, setEditingEntry] = useState<{
    list: ShoppingListRecord;
    item: ItemRecord;
  } | null>(null);
  const [addingToList, setAddingToList] = useState<ShoppingListRecord | null>(null);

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

    setIncidentsLoading(true);
    setIncidentsError(null);

    try {
      const data = await getStockIncidents(groupId, { limit: 100 });
      setIncidents(data);
    } catch (incError) {
      setIncidentsError(
        incError instanceof Error ? incError.message : "Falha ao carregar incidentes",
      );
    } finally {
      setIncidentsLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    void loadHistory();
    void loadIncidents();
  }, [loadHistory, loadIncidents]);

  const handleTabChange = (tab: HistoryTab): void => {
    setActiveTab(tab);
    setSearchParams(tab === "losses" ? { tab: "losses" } : {}, { replace: true });
  };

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

  const syncDomainStores = useCallback((): void => {
    if (!groupId) return;
    void useStockStore.getState().fetchItems(groupId).catch(() => undefined);
    void useFreezerStore.getState().fetchItems(groupId).catch(() => undefined);
    void useBeverageStore.getState().fetchItems(groupId).catch(() => undefined);
  }, [groupId]);

  const handleRetroactiveSaved = async (
    result: AdjustClosedListItemResult,
    itemName: string,
  ): Promise<void> => {
    await loadHistory();
    syncDomainStores();
    const totalLabel =
      result.list_total !== null ? formatBrl(result.list_total) : "Sem total";
    setNotice(`${itemName} atualizado · Total da compra: ${totalLabel}`);
  };

  const handleRetroactiveAdded = async (
    result: AddItemToClosedListResult,
  ): Promise<void> => {
    await loadHistory();
    syncDomainStores();
    const destLabel = getPurchaseDestinationLabel(result.destino_estoque, true);
    const totalLabel =
      result.list_total !== null ? formatBrl(result.list_total) : "Sem total";
    setNotice(`${result.nome} incluído (${destLabel}) · Total da compra: ${totalLabel}`);
  };

  return (
    <main className="page">
      <Toast visible={!!notice} onDismiss={() => setNotice(null)}>
        {notice}
      </Toast>

      <header className="page-header mb-4">
        <div>
          <h1 className="text-2xl font-bold">Histórico</h1>
          <p>{groupName ? `${groupName} · Compras, perdas e incidentes` : "Compras, perdas e incidentes"}</p>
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

      <div
        role="tablist"
        aria-label="Seções do histórico"
        className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-base-200 border border-base-300/80 mb-4"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "purchases"}
          className={`btn btn-sm min-h-11 border-0 ${
            activeTab === "purchases"
              ? "btn-primary shadow-sm"
              : "btn-ghost text-base-content/75"
          }`}
          onClick={() => handleTabChange("purchases")}
          data-testid="history-tab-purchases"
        >
          Compras ({history.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "losses"}
          className={`btn btn-sm min-h-11 border-0 ${
            activeTab === "losses"
              ? "btn-primary shadow-sm"
              : "btn-ghost text-base-content/75"
          }`}
          onClick={() => handleTabChange("losses")}
          data-testid="history-tab-losses"
        >
          Perdas e Incidentes ({incidents.length})
        </button>
      </div>

      {activeTab === "losses" ? (
        <LossesIncidentsTab
          groupId={groupId ?? ""}
          userId={userId}
          purchases={history}
          incidents={incidents}
          loading={incidentsLoading}
          error={incidentsError}
          onRetry={() => void loadIncidents()}
          onIncidentUpdated={() => void loadIncidents()}
          onNotice={(msg) => setNotice(msg)}
          onListSelected={(id) => setListId(id)}
        />
      ) : (
        <>
          {error && <Alert type="error">{error}</Alert>}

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
                const listAuditMeta = {
                  atualizado_em: list.atualizado_em,
                  updated_by: list.updated_by,
                  updated_by_name: list.updated_by_name,
                  criado_em: list.finalizada_em,
                };
                const listAudit = hasAuditTrail(listAuditMeta)
                  ? formatAuditTrail(listAuditMeta)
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
                      {listAudit && (
                        <p
                          className="text-xs text-base-content/65 mt-0.5 tabular-nums"
                          data-testid={`history-list-audit-${list.id}`}
                        >
                          {listAudit.dateLabel} ·{" "}
                          <span className="text-primary font-medium">
                            por {listAudit.authorLabel}
                          </span>
                        </p>
                      )}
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
                        {boughtItems.map((item) => {
                          const itemAudit = hasAuditTrail(item)
                            ? formatAuditTrail(item)
                            : null;
                          const itemDest = inferPurchaseDestination(
                            item.categoria,
                            item.destino_estoque,
                          );
                          const itemDiscount = Number(item.desconto ?? 0);
                          return (
                            <div
                              key={item.id}
                              className="flex flex-col sm:flex-row sm:items-center justify-between bg-base-200/50 border border-base-300/50 p-2.5 sm:p-2 rounded-lg text-sm gap-2"
                            >
                              <div className="flex flex-col min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-medium break-words sm:truncate">
                                    {item.nome}
                                  </span>
                                  {itemDest !== "stock" && (
                                    <Badge
                                      variant={itemDest === "freezer" ? "info" : "secondary"}
                                      size="sm"
                                      className="text-[10px] h-5"
                                    >
                                      {getPurchaseDestinationLabel(itemDest, true)}
                                    </Badge>
                                  )}
                                  {itemDiscount > 0 && (
                                    <Badge variant="success" size="sm" className="text-[10px] h-5 tabular-nums">
                                      - {formatBrl(itemDiscount)}
                                    </Badge>
                                  )}
                                </div>
                                <span className="text-xs text-base-content/50 truncate">
                                  {item.quantidade} • {item.categoria}
                                </span>
                                {itemAudit && (
                                  <span
                                    className="text-xs text-base-content/65 mt-0.5 leading-snug"
                                    data-testid={`history-item-audit-${item.id}`}
                                  >
                                    {itemAudit.dateLabel} ·{" "}
                                    <span className="text-primary font-medium">
                                      por {itemAudit.authorLabel}
                                    </span>
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 border-t border-base-300/40 pt-1.5 sm:border-t-0 sm:pt-0">
                                {(item.preco_total ?? item.preco) !== null ? (
                                  <div className="flex flex-col sm:items-end">
                                    <span className="font-bold text-xs text-base-content tabular-nums">
                                      {formatBrl((item.preco_total ?? item.preco) as number)}
                                    </span>
                                    {item.preco_unitario != null && item.unidade && (
                                      <span className="text-xs text-base-content/65 tabular-nums">
                                        {formatBrl(item.preco_unitario)}/{item.unidade}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="sm:hidden" />
                                )}
                                <div className="flex items-center gap-1.5 sm:gap-2">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="px-2 min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 text-primary hover:bg-primary/10"
                                    onClick={() => setEditingEntry({ list, item })}
                                    aria-label={`Editar ${item.nome} retroativamente`}
                                    title="Editar quantidade ou preço"
                                    data-testid={`history-edit-item-button-${item.id}`}
                                  >
                                    <EditOutlined aria-hidden="true" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="px-2 min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
                                    disabled={addingItemId === item.id}
                                    onClick={() => void handleAddSingleItem(item)}
                                    aria-label={`Adicionar ${item.nome} na lista`}
                                  >
                                    {addingItemId === item.id ? "..." : <ShoppingCartOutlined />}
                                  </Button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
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
                      variant="primary"
                      size="sm"
                      className="gap-1 min-h-11 sm:min-h-8"
                      onClick={() => setAddingToList(list)}
                      data-testid={`history-add-item-button-${list.id}`}
                    >
                      <PlusOutlined aria-hidden="true" />
                      <span>Incluir item</span>
                    </Button>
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
        </>
      )}

      <RetroactiveEditDrawer
        open={Boolean(editingEntry)}
        list={editingEntry?.list ?? null}
        item={editingEntry?.item ?? null}
        onClose={() => setEditingEntry(null)}
        onSaved={handleRetroactiveSaved}
      />

      <RetroactiveAddItemDrawer
        open={Boolean(addingToList)}
        list={addingToList}
        onClose={() => setAddingToList(null)}
        onAdded={handleRetroactiveAdded}
      />
    </main>
  );
};
