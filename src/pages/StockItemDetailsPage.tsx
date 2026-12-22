import { WarningOutlined } from "@ant-design/icons";
import { useCallback, useEffect, useState, type ReactElement } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Alert } from "../components/Alert/Alert";
import { Button } from "../components/Button/Button";
import { Card, CardBody } from "../components/Card/Card";
import { Toast } from "../components/Toast/Toast";
import { formatBrl } from "../domain/lossCalculation";
import { RegisterLossDrawer } from "../features/inventory/components/loss/RegisterLossDrawer";
import {
  getStockLotsByStockItem,
  getStockMovements,
  getStockConsumptionSummary,
  getStockItemById,
  type StockLotRecord,
  type StockMovementRecord,
  type StockConsumptionSummary,
  type StockItemRecord,
} from "../lib/webData";
import { useAuthStore } from "../stores/authStore";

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

  return (
    <main className="page pb-36 sm:pb-28">
      <header className="page-header mb-4">
        <div>
          <h1 className="text-2xl font-bold">Detalhes e consumo</h1>
          <p>{item.nome}</p>
        </div>
        <Button type="button" variant="ghost" onClick={() => navigate("/stock")} data-testid="item-details-back-btn">
          Voltar
        </Button>
      </header>

      <div className="mb-4">
        <Button
          type="button"
          variant="ghost"
          onClick={() => setLossDrawerOpen(true)}
          disabled={item.quantidade <= 0}
          className="w-full sm:w-auto min-h-11 border border-error/40 bg-error/10 text-error hover:bg-error hover:text-error-content font-semibold gap-2"
          data-testid="item-details-register-loss-btn"
        >
          <WarningOutlined />
          <span>Registrar perda / descarte</span>
        </Button>
      </div>

      {error && <Alert type="error">{error}</Alert>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Card className="card form">
          <CardBody>
            <h2>Estoque atual</h2>
            <p>
              <strong>{formatNumber(item.quantidade)}</strong> {item.unidade}
              {item.pack_label && item.pack_size && (
                <span className="ml-2 text-sm text-base-content/60">
                  (equivale a <strong>{formatNumber(item.quantidade / item.pack_size)}</strong> {item.pack_label})
                </span>
              )}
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
                <div key={lot.id} className="rounded-md border border-base-300 p-3">
                  <p>
                    Restante: <strong>{formatNumber(lot.quantidade_restante)}</strong> {lot.unidade}
                    <span className="text-xs text-base-content/70 ml-1">
                      (inicial: {formatNumber(lot.quantidade_inicial)})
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
                          (R$ {formatNumber(lot.custo_unitario)}/{lot.unidade})
                        </span>
                      )}
                    </p>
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
