import { useMemo, useState, type ReactElement } from "react";
import { CheckCircleOutlined, CloseOutlined, MergeCellsOutlined, TagOutlined } from "@ant-design/icons";
import { Badge } from "../../../../components/Badge/Badge";
import { Button } from "../../../../components/Button/Button";
import { Modal } from "../../../../components/Modal/Modal";
import type { DuplicateStockCluster } from "../../../../domain/stockDuplicateDetection";
import type { MergeStockItemsInput, MergeStockItemsResult } from "../../../../lib/webData";

interface MergeByBrandModalProps {
  open: boolean;
  onClose: () => void;
  clusters: DuplicateStockCluster[];
  onMergeCluster: (input: MergeStockItemsInput) => Promise<MergeStockItemsResult>;
}

/**
 * Assistente guiado para consolidar itens legados separados por marca em um único
 * produto base, preservando lotes, marcas, preços e histórico de movimentações.
 */
export const MergeByBrandModal = ({
  open,
  onClose,
  clusters,
  onMergeCluster,
}: MergeByBrandModalProps): ReactElement | null => {
  const [mergingClusterKey, setMergingClusterKey] = useState<string | null>(null);
  const [mergingAll, setMergingAll] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [completedSummary, setCompletedSummary] = useState<string | null>(null);

  const totalItemsToMerge = useMemo(
    () => clusters.reduce((sum, cluster) => sum + cluster.items.length, 0),
    [clusters],
  );

  if (!open) return null;

  const handleClose = (): void => {
    if (mergingAll || mergingClusterKey) return;
    setError(null);
    setCompletedSummary(null);
    onClose();
  };

  const handleMergeSingle = async (cluster: DuplicateStockCluster): Promise<void> => {
    setMergingClusterKey(cluster.clusterKey);
    setError(null);
    try {
      await onMergeCluster({
        targetItemId: cluster.targetItemId,
        sourceItemIds: cluster.sourceItemIds,
        sumQuantities: true,
        targetName: cluster.targetBaseName,
      });
      const brandNames = cluster.items
        .map((entry) => entry.inferredBrand)
        .filter((brand): brand is string => Boolean(brand));
      const brandSuffix =
        brandNames.length > 0 ? ` com lotes ${brandNames.join(" e ")} preservados` : "";
      if (clusters.length <= 1) {
        setCompletedSummary(
          `${cluster.targetBaseName} consolida ${cluster.consolidatedDisplayText}${brandSuffix}.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao unificar itens.");
    } finally {
      setMergingClusterKey(null);
    }
  };

  const handleMergeAll = async (): Promise<void> => {
    if (clusters.length === 0) return;
    setMergingAll(true);
    setError(null);
    try {
      for (const cluster of clusters) {
        await onMergeCluster({
          targetItemId: cluster.targetItemId,
          sourceItemIds: cluster.sourceItemIds,
          sumQuantities: true,
          targetName: cluster.targetBaseName,
        });
      }
      if (clusters.length === 1) {
        const only = clusters[0];
        const brandNames = only.items
          .map((entry) => entry.inferredBrand)
          .filter((brand): brand is string => Boolean(brand));
        const brandSuffix =
          brandNames.length > 0 ? ` com lotes ${brandNames.join(" e ")} preservados` : "";
        setCompletedSummary(
          `${only.targetBaseName} consolida ${only.consolidatedDisplayText}${brandSuffix}.`,
        );
      } else {
        setCompletedSummary(
          `${clusters.length} grupos consolidados preservando integralmente lotes, marcas e histórico.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao unificar itens.");
    } finally {
      setMergingAll(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      testId="merge-by-brand-modal"
      className="max-w-lg"
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-base-content">Unificar itens por marca</h3>
            <p className="text-xs text-base-content/70 mt-0.5">
              Consolida produtos legados preservando lotes.
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClose}
            aria-label="Fechar assistente de unificação"
            className="min-h-11 w-11 sm:min-h-8 sm:w-8 p-0 shrink-0"
            data-testid="merge-modal-close-button"
          >
            <CloseOutlined />
          </Button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-error/40 bg-error/10 px-3 py-2 text-xs text-error font-medium"
            data-testid="merge-modal-error"
          >
            {error}
          </div>
        )}

        {completedSummary ? (
          <div
            className="rounded-xl border border-base-300 bg-base-100 p-5 text-center space-y-3"
            data-testid="merge-modal-success"
          >
            <CheckCircleOutlined className="text-3xl text-success" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-base font-bold text-base-content">Itens unificados com sucesso</p>
              <p className="text-xs text-base-content/75">{completedSummary}</p>
            </div>
            <Button
              type="button"
              variant="primary"
              className="w-full min-h-11"
              onClick={handleClose}
              data-testid="merge-modal-view-stock-button"
            >
              Ver no estoque
            </Button>
          </div>
        ) : clusters.length === 0 ? (
          <div
            className="rounded-xl border border-base-300 bg-base-100 p-5 text-center space-y-3"
            data-testid="merge-modal-empty"
          >
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary mx-auto">
              <MergeCellsOutlined className="text-xl" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-base font-bold text-base-content">Nenhum duplicado por marca</p>
              <p className="text-xs text-base-content/70">
                Seus itens já estão agrupados pelo produto base sem marca.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              className="w-full min-h-11 border border-base-300"
              onClick={handleClose}
              data-testid="merge-modal-empty-close-button"
            >
              Fechar
            </Button>
          </div>
        ) : (
          <>
            <div
              className="rounded-xl border border-success/40 bg-success/10 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-base-content"
              data-testid="merge-modal-preservation-notice"
            >
              <CheckCircleOutlined className="text-success text-base shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Lotes, preços e histórico são preservados. Variantes como Arroz Integral seguem
                separadas.
              </span>
            </div>

            <div className="space-y-3" data-testid="merge-modal-clusters-list">
              {clusters.map((cluster) => {
                const isBusy = mergingAll || mergingClusterKey === cluster.clusterKey;
                return (
                  <div
                    key={cluster.clusterKey}
                    className="rounded-xl border border-base-300 bg-base-100 p-3.5 space-y-2.5"
                    data-testid={`merge-cluster-${cluster.clusterKey}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-medium text-base-content/70">
                          Destino consolidado (sem marca)
                        </p>
                        <p className="text-base font-bold text-base-content">
                          {cluster.targetBaseName}
                        </p>
                      </div>
                      <Badge variant="info" size="sm" className="font-semibold">
                        {cluster.consolidatedDisplayText}
                      </Badge>
                    </div>

                    <div className="space-y-1.5">
                      {cluster.items.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-lg border border-base-300 bg-base-200/40 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <Badge variant="info" size="sm" className="gap-1 shrink-0">
                            <TagOutlined aria-hidden="true" />
                            <span>
                              Lote: {item.inferredBrand ?? "Sem marca"}
                            </span>
                          </Badge>
                          <span className="font-medium text-base-content tabular-nums">
                            {item.nome} &rarr; {item.equivalenceText}
                          </span>
                        </div>
                      ))}
                    </div>

                    {clusters.length > 1 && (
                      <div className="flex justify-end pt-1">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleMergeSingle(cluster)}
                          className="min-h-11 sm:min-h-8 gap-1.5"
                          data-testid={`merge-cluster-submit-${cluster.clusterKey}`}
                        >
                          <MergeCellsOutlined aria-hidden="true" />
                          <span>
                            {mergingClusterKey === cluster.clusterKey
                              ? "Unificando..."
                              : `Unificar ${cluster.items.length} itens`}
                          </span>
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Button
                type="button"
                variant="ghost"
                disabled={mergingAll || Boolean(mergingClusterKey)}
                onClick={handleClose}
                className="min-h-11 border border-base-300"
                data-testid="merge-modal-cancel-button"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={mergingAll || Boolean(mergingClusterKey)}
                onClick={() =>
                  void (clusters.length === 1
                    ? handleMergeSingle(clusters[0])
                    : handleMergeAll())
                }
                className="min-h-11 gap-1.5"
                data-testid="merge-modal-confirm-button"
              >
                <MergeCellsOutlined aria-hidden="true" />
                <span>
                  {mergingAll || mergingClusterKey
                    ? "Unificando..."
                    : `Unificar ${totalItemsToMerge} itens`}
                </span>
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
