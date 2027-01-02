import { DeleteOutlined, ShoppingCartOutlined, TagOutlined, WarningOutlined } from "@ant-design/icons";
import { useCallback, useEffect, useState, type ReactElement } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Alert } from "../components/Alert/Alert";
import { Badge } from "../components/Badge/Badge";
import { Button } from "../components/Button/Button";
import { Card, CardBody } from "../components/Card/Card";
import { ArchiveIcon } from "../components/Icons/ArchiveIcon";
import { ArchiveRestoreIcon } from "../components/Icons/ArchiveRestoreIcon";
import { Modal } from "../components/Modal/Modal";
import { Toast } from "../components/Toast/Toast";
import { formatBrl } from "../domain/lossCalculation";
import { computeDominantPackEquivalence, formatCompactUnit } from "../domain/packEquivalence";
import { ArchiveConfirmModal } from "../features/inventory/components/archiveConfirmModal/ArchiveConfirmModal";
import { RegisterLossDrawer } from "../features/inventory/components/loss/RegisterLossDrawer";
import {
  getStockLotsByStockItem,
  getStockMovements,
  getStockConsumptionSummary,
  getStockItemById,
  recordStockMovement,
  setStockItemInShoppingList,
  type StockLotRecord,
  type StockMovementRecord,
  type StockConsumptionSummary,
  type StockItemRecord,
} from "../lib/webData";
import { useAuthStore } from "../stores/authStore";
import { useStockStore } from "../stores/stockStore";

const formatNumber = (value: number): string => {
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
};

/**
 * Detailed view for a single inventory item.
 * 
 * Features:
 * - Current stock status and unit conversion display
 * - Consumption statistics (Daily, Weekly, Monthly averages)
 * - Runout prediction based on historical consumption
 * - Recent batch/lot tracking with cost analysis (Total vs Unit cost)
 * - Recent movement history (Inventory ins/outs)
 * - Real-time data fetching from Supabase
 */
export const StockItemDetailsPage = (): ReactElement => {
  const { itemId } = useParams<{ itemId: string }>();
  const navigate = useNavigate();
  const userId = useAuthStore((state) => state.userId);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [item, setItem] = useState<StockItemRecord | null>(null);
  const [summary, setSummary] = useState<StockConsumptionSummary | null>(null);
  const [lots, setLots] = useState<StockLotRecord[]>([]);
  const [movements, setMovements] = useState<StockMovementRecord[]>([]);
  const [lossDrawerOpen, setLossDrawerOpen] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const loadDetails = useCallback(async (): Promise<void> => {
    if (!itemId) return;
    setLoading(true);
    setError(null);

    try {
      const [loadedItem, loadedSummary, loadedLots, loadedMovements] = await Promise.all([
        getStockItemById(itemId),
        getStockConsumptionSummary(itemId),
        getStockLotsByStockItem(itemId),
        getStockMovements(itemId),
      ]);

      setItem(loadedItem);
      setSummary(loadedSummary);
      setLots(loadedLots);
      setMovements(loadedMovements);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Falha ao carregar detalhes do item",
      );
    } finally {
      setLoading(false);
    }
  }, [itemId]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  if (loading) {
    return (
      <main className="page auth pb-28 sm:pb-24">
        <h1 className="text-2xl font-bold">Carregando consumo</h1>
      </main>
    );
  }

  if (!item || !summary) {
    return (
      <main className="page auth pb-28 sm:pb-24">
        {error ? <Alert type="error">{error}</Alert> : <p>Item nao encontrado.</p>}
        <Button type="button" variant="ghost" onClick={() => navigate("/stock")}>
          Voltar para estoque
        </Button>
      </main>
    );
  }

  const isArchived = Boolean(item.archived_at);
  const portionAmount = Math.max(0.0001, item.tamanho_porcao || 1);
  const equivalence = computeDominantPackEquivalence(item.quantidade, item.unidade, lots, {
    packSize: item.pack_size,
    packUnit: item.unidade,
    packLabel: item.pack_label,
  });

  const handleConsume = async (targetLotId?: string): Promise<void> => {
    if (isArchived || item.quantidade <= 0) return;
    setActionBusy(true);
    try {
      await recordStockMovement({
        itemId: item.id,
        lotId: targetLotId ?? null,
        tipo: "saida",
        quantidade: portionAmount,
        origem: "quick_consume",
        createdBy: userId,
      });
      setToastMessage(`Consumido -${formatNumber(portionAmount)} ${item.unidade}.`);
      await loadDetails();
    } catch (consumeError) {
      setError(
        consumeError instanceof Error ? consumeError.message : "Falha ao consumir item",
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleAddToShoppingList = async (): Promise<void> => {
    if (isArchived || item.na_lista) return;
    setActionBusy(true);
    try {
      const updated = await setStockItemInShoppingList(item.id, true);
      setItem(updated);
      setToastMessage(`${item.nome} adicionado à lista de compras!`);
    } catch (listError) {
      setError(
        listError instanceof Error ? listError.message : "Falha ao adicionar à lista",
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleArchiveItem = async (): Promise<void> => {
    setActionBusy(true);
    try {
      const archived = await useStockStore.getState().archiveStockItem(item.id);
      setItem(archived);
      setToastMessage("Item arquivado! Você pode restaurá-lo em Arquivados.");
    } catch (archiveError) {
      setError(
        archiveError instanceof Error ? archiveError.message : "Falha ao arquivar item",
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleRestoreItem = async (): Promise<void> => {
    setActionBusy(true);
    try {
      const restored = await useStockStore.getState().unarchiveStockItem(item.id);
      setItem(restored);
      setToastMessage("Item restaurado para o estoque!");
    } catch (restoreError) {
      setError(
        restoreError instanceof Error ? restoreError.message : "Falha ao restaurar item",
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteItem = async (): Promise<void> => {
    setActionBusy(true);
    try {
      await useStockStore.getState().removeItem(item.id);
      setDeleteConfirmOpen(false);
      navigate("/stock");
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : "Falha ao excluir item",
      );
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <main className="page pb-36 sm:pb-28">
      <header className="page-header mb-4">
        <div>
          <h1 className="text-2xl font-bold">Detalhes e consumo</h1>
          <div className="flex flex-wrap items-center gap-2 mt-0.5">
            <p>{item.nome}</p>
            {isArchived && (
              <Badge
                variant="default"
                size="sm"
                className="archive-surface border font-medium"
                data-testid="item-details-archived-badge"
              >
                Arquivado
              </Badge>
            )}
          </div>
        </div>
        <Button type="button" variant="ghost" onClick={() => navigate("/stock")} data-testid="item-details-back-btn">
          Voltar
        </Button>
      </header>

      <section className="mb-4 space-y-2.5" aria-label="Ações do item">
        <h2 className="text-sm font-semibold text-base-content/75">Ações do item</h2>
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant="primary"
            onClick={() => void handleConsume()}
            disabled={isArchived || item.quantidade <= 0 || actionBusy}
            className="w-full min-h-11 font-semibold"
            data-testid="item-details-consume-btn"
          >
            Consumir -{formatNumber(portionAmount)} {item.unidade}
          </Button>

          <Button
            type="button"
            variant="ghost"
            onClick={() => void handleAddToShoppingList()}
            disabled={isArchived || item.na_lista || actionBusy}
            className="w-full min-h-11 border border-base-300 bg-base-100 hover:bg-base-200 font-medium gap-2"
            data-testid="item-details-add-list-btn"
          >
            <ShoppingCartOutlined />
            <span>
              {item.na_lista ? "Na lista de compras" : "+ Adicionar à lista de compras"}
            </span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            onClick={() => setLossDrawerOpen(true)}
            disabled={isArchived || item.quantidade <= 0 || actionBusy}
            className="w-full min-h-11 border border-base-300 bg-base-100 hover:bg-base-200 text-base-content font-medium gap-2"
            data-testid="item-details-register-loss-btn"
          >
            <WarningOutlined />
            <span>Registrar perda / descarte</span>
          </Button>

          {isArchived ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => void handleRestoreItem()}
              disabled={actionBusy}
              className="w-full min-h-11 border archive-chip font-semibold gap-2"
              data-testid="item-details-restore-btn"
            >
              <ArchiveRestoreIcon className="w-4 h-4 shrink-0" />
              <span>Restaurar item</span>
            </Button>
          ) : (
            <div className="space-y-1">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setArchiveConfirmOpen(true)}
                disabled={actionBusy}
                className="w-full min-h-11 border archive-chip font-semibold gap-2"
                data-testid="item-details-archive-btn"
              >
                <ArchiveIcon className="w-4 h-4 shrink-0" />
                <span>Arquivar item</span>
              </Button>
              <p className="text-xs text-base-content/65 px-1">
                Remove do estoque ativo, preserva histórico. Diferente de Excluir.
              </p>
            </div>
          )}

          <Button
            type="button"
            variant="ghost"
            onClick={() => setDeleteConfirmOpen(true)}
            disabled={actionBusy}
            className="w-full min-h-11 border border-error/40 bg-error/10 text-error hover:bg-error hover:text-error-content font-semibold gap-2"
            data-testid="item-details-delete-btn"
          >
            <DeleteOutlined />
            <span>Excluir permanentemente</span>
          </Button>
        </div>
      </section>

      {error && <Alert type="error">{error}</Alert>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Card className="card form">
          <CardBody>
            <h2>Estoque atual</h2>
            <p data-testid="item-details-equivalence">
              <strong>{equivalence.displayText}</strong>
            </p>
            <p className="muted">Minimo: {formatNumber(item.quantidade_minima)}</p>
            <p className="muted">
              Ultima compra:{" "}
              {item.data_compra
                ? new Date(item.data_compra).toLocaleDateString("pt-BR")
                : "Nao informada"}
            </p>
            <p className="muted">
              Consumo configurado: {formatNumber(item.consumo_valor)} / {item.consumo_frequencia}
            </p>
          </CardBody>
        </Card>

        <Card className="card form">
          <CardBody>
            <h2>Consumo médio (sem perdas)</h2>
            <p>
              Diario: <strong>{formatNumber(summary.averageDaily)}</strong> {item.unidade}
            </p>
            <p>
              Semanal: <strong>{formatNumber(summary.averageWeekly)}</strong> {item.unidade}
            </p>
            <p>
              Mensal: <strong>{formatNumber(summary.averageMonthly)}</strong> {item.unidade}
            </p>
            <p>
              Ultimos 30 dias: <strong>{formatNumber(summary.consumedLast30Days)}</strong>{" "}
              {item.unidade}
            </p>
            <div className="pt-1">
              <span
                className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border border-info/40 bg-info/10 text-info"
                data-testid="item-details-loss-excluded-badge"
              >
                Perdas excluídas da média
              </span>
            </div>
          </CardBody>
        </Card>
      </div>

      <Card className="card form">
        <CardBody>
          <h2>Projecao de ruptura</h2>
          {summary.runoutDays === null ? (
            <p className="muted">Sem dados suficientes para calcular dias restantes.</p>
          ) : (
            <p>
              Dias restantes estimados: <strong>{formatNumber(summary.runoutDays)}</strong>
            </p>
          )}
        </CardBody>
      </Card>

      <Card className="card form">
        <CardBody>
          <h2>Lotes recentes</h2>
          {lots.length === 0 ? (
            <p className="muted">Nenhum lote registrado para este item.</p>
          ) : (
            <div className="space-y-2">
              {lots.slice(0, 10).map((lot) => (
                <div
                  key={lot.id}
                  className="rounded-md border border-base-300 p-3 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    {lot.marca && (
                      <div className="mb-1">
                        <Badge variant="default" size="sm" className="gap-1 primary-soft-surface border">
                          <TagOutlined aria-hidden="true" />
                          <span>{lot.marca}</span>
                        </Badge>
                      </div>
                    )}
                    <p>
                      Restante: <strong>{formatNumber(lot.quantidade_restante)}</strong>{" "}
                      {formatCompactUnit(lot.unidade)}
                      <span className="text-xs text-base-content/70 ml-1">
                        (inicial: {formatNumber(lot.quantidade_inicial)}
                        {lot.pack_size
                          ? ` · pct de ${formatNumber(lot.pack_size)} ${formatCompactUnit(lot.pack_unit ?? lot.unidade)}`
                          : ""}
                        )
                      </span>
                    </p>
                    <p className="muted">
                      Compra: {new Date(lot.data_compra).toLocaleDateString("pt-BR")}
                    </p>
                    <p className="muted">
                      Validade:{" "}
                      {lot.data_validade
                        ? new Date(lot.data_validade).toLocaleDateString("pt-BR")
                        : "Nao informada"}
                    </p>
                    {(lot.custo_total != null || lot.custo_unitario != null) && (
                      <p className="muted">
                        Custo:{" "}
                        {lot.custo_total != null && (
                          <span className="font-medium">R$ {formatNumber(lot.custo_total)}</span>
                        )}
                        {lot.custo_unitario != null && (
                          <span className="text-xs ml-1">
                            (R$ {formatNumber(lot.custo_unitario)}/{formatCompactUnit(lot.unidade)})
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                  {!isArchived && lot.quantidade_restante > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={actionBusy}
                      onClick={() => void handleConsume(lot.id)}
                      className="min-h-11 sm:min-h-8 border border-base-300 shrink-0"
                      data-testid={`item-details-lot-consume-${lot.id}`}
                    >
                      {`Baixar -${formatNumber(Math.min(portionAmount, lot.quantidade_restante))}`}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Card className="card form">
        <CardBody>
          <h2>Movimentações recentes</h2>
          {movements.length === 0 ? (
            <p className="muted">Sem movimentacoes registradas.</p>
          ) : (
            <div className="space-y-2">
              {movements.slice(0, 15).map((movement) => {
                const isLoss = movement.tipo === "perda" || movement.tipo === "descarte";
                const estimatedLoss =
                  isLoss &&
                  movement.custo_unitario_ref !== null &&
                  movement.custo_unitario_ref !== undefined &&
                  Number(movement.custo_unitario_ref) > 0
                    ? Number(movement.custo_unitario_ref) * Number(movement.quantidade)
                    : null;

                return (
                  <div
                    key={movement.id}
                    className={`rounded-md border p-3 ${
                      isLoss
                        ? "border-error/40 bg-error/5"
                        : "border-base-300"
                    }`}
                    data-testid={`item-movement-${movement.id}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      {isLoss ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border border-error/40 bg-error/10 text-error">
                          {movement.tipo === "descarte" ? "Descarte" : "Perda"}
                          {movement.incident_id ? " · Incidente" : ""}
                        </span>
                      ) : (
                        <strong>{movement.tipo}</strong>
                      )}
                      <span
                        className={`text-sm font-semibold tabular-nums ${
                          isLoss ? "text-error" : ""
                        }`}
                      >
                        {isLoss ? "-" : ""}
                        {formatNumber(movement.quantidade)} {movement.unidade ?? item.unidade}
                      </span>
                    </div>
                    <p className="muted mt-1">
                      Origem: {movement.origem ?? "manual"} |{" "}
                      {new Date(movement.criado_em).toLocaleString("pt-BR")}
                      {estimatedLoss !== null ? ` · Prejuízo est.: ${formatBrl(estimatedLoss)}` : ""}
                    </p>
                    {movement.observacao ? <p className="muted">Obs: {movement.observacao}</p> : null}
                  </div>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>

      <RegisterLossDrawer
        open={lossDrawerOpen}
        onClose={() => setLossDrawerOpen(false)}
        groupId={item.group_id}
        createdBy={userId}
        items={[
          {
            id: item.id,
            name: item.nome,
            quantity: item.quantidade,
            unit: item.unidade,
            portionSize: item.tamanho_porcao,
          },
        ]}
        onSuccess={(result, addedToListCount) => {
          const listSuffix =
            addedToListCount > 0
              ? ` · ${addedToListCount} item enviado para a Lista de Compras`
              : "";
          setToastMessage(`Perda registrada · ${formatBrl(result.total_cost)}${listSuffix}`);
          void loadDetails();
        }}
      />

      <ArchiveConfirmModal
        open={archiveConfirmOpen}
        onClose={() => setArchiveConfirmOpen(false)}
        itemName={item.nome}
        onConfirm={handleArchiveItem}
      />

      <Modal
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        title="Excluir permanentemente?"
        subtitle={item.nome}
        testId="item-details-delete-modal"
      >
        <div className="space-y-4">
          <p className="text-sm text-base-content/80">
            Tem certeza que deseja excluir <strong>{item.nome}</strong> permanentemente? Esta ação
            não pode ser desfeita.
          </p>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <Button
              type="button"
              variant="ghost"
              disabled={actionBusy}
              onClick={() => setDeleteConfirmOpen(false)}
              className="border border-base-300 min-h-11 sm:min-h-10"
              data-testid="item-details-delete-cancel-btn"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={actionBusy}
              onClick={() => void handleDeleteItem()}
              className="bg-error text-error-content hover:bg-error/90 font-semibold min-h-11 sm:min-h-10"
              data-testid="item-details-delete-confirm-btn"
            >
              Excluir
            </Button>
          </div>
        </div>
      </Modal>

      {toastMessage && (
        <Toast
          visible={Boolean(toastMessage)}
          type="success"
          onDismiss={() => setToastMessage(null)}
        >
          {toastMessage}
        </Toast>
      )}
    </main>
  );
};
