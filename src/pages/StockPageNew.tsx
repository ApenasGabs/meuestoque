import type { ReactElement } from "react";
import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Alert } from "../components/Alert/Alert";
import { StockView } from "../features/inventory/components/stockView/StockView";
import { useInventoryFeatureWeb } from "../features/inventory/useInventoryFeatureWeb";
import type { InventoryProduct, StockFilter } from "../features/inventory/types";
import { useGroupStore } from "../stores/groupStore";
import { usePriceAlarmStore } from "../stores/priceAlarmStore";
import { useStockStore } from "../stores/stockStore";
import { Toast } from "../components/Toast/Toast";
import { formatBrl } from "../domain/lossCalculation";
import { bulkUpdateStockValidity } from "../lib/webData";
import { resolveProductByEan } from "../lib/barcodeService";
import { BarcodeScannerModal } from "../components/Scanner/BarcodeScannerModal";
import { CameraOutlined } from "@ant-design/icons";
import { Button } from "../components/Button/Button";

/**
 * New Stock Page with integrated inventory feature using latest UX
 * Shows stock items with validity pending section, multi-select filters, and product editing
 */
export const StockPageNew = (): ReactElement => {
  const navigate = useNavigate();
  const groupId = useGroupStore((state) => state.groupId);
  const fetchItems = useStockStore((state) => state.fetchItems);
  const priceAlarms = usePriceAlarmStore((state) => state.alarms);
  const priceAlarmNotifications = usePriceAlarmStore((state) => state.notifications);
  const openPriceAlarmsDrawer = usePriceAlarmStore((state) => state.openDrawer);
  const [search, setSearch] = useState<string>("");
  const [filters, setFilters] = useState<StockFilter[]>([]);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "warning" } | null>(null);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannedProductId, setScannedProductId] = useState<string | null>(null);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const canUseCamera = typeof window !== "undefined" && window.isSecureContext;

  const {
    products,
    archivedProducts,
    categories,
    loading,
    addProduct,
    updateProduct,
    removeProduct,
    removeProductsBulk,
    archiveProduct,
    unarchiveProduct,
    archiveProductsBulk,
    updateQuantity,
    consumeLot,
    mergeProducts,
    toggleInShoppingList,
    lastAutoAddedItemName,
  } = useInventoryFeatureWeb();
  
  const clearAutoAddedNotice = useStockStore((state) => state.clearAutoAddedNotice);

  useEffect(() => {
    if (!groupId) {
      navigate("/group");
      return;
    }

    let cancelled = false;
    void fetchItems(groupId, { includeArchived: true }).finally(() => {
      if (!cancelled) {
        setHasLoadedOnce(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [groupId, fetchItems, navigate]);

  const storeItems = useStockStore((state) => state.items);

  const handleBarcodeScan = useCallback(async (ean: string) => {
    if (!groupId) return;
    setScannerOpen(false);

    try {
      const result = await resolveProductByEan(ean, groupId);
      if (result.found && result.productId) {
        // Resolve catalog product_id → stock_item.id para o StockView encontrar
        const stockItem = storeItems.find((item) => item.product_id === result.productId);
        if (stockItem) {
          setScannedProductId(stockItem.id);
        } else {
          setToast({ message: "Produto existe no catálogo mas não está no estoque.", type: "warning" });
        }
      } else {
        setToast({ message: "Produto não encontrado no catálogo.", type: "warning" });
      }
    } catch {
      setToast({ message: "Erro ao consultar código de barras", type: "error" });
    }
  }, [groupId, storeItems]);

  const handleNfceFromStock = useCallback(
    (urlOrChave: string): void => {
      setScannerOpen(false);
      navigate("/list", { state: { pendingNfceUrl: urlOrChave } });
    },
    [navigate],
  );

  useEffect(() => {
    if (lastAutoAddedItemName) {
      const timer = setTimeout(() => {
        setToast({ 
          message: `${lastAutoAddedItemName} atingiu estoque mínimo e foi para a lista!`, 
          type: "success" 
        });
        clearAutoAddedNotice();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [lastAutoAddedItemName, clearAutoAddedNotice]);

  const handleAddToShoppingList = async (product: InventoryProduct): Promise<void> => {
    if (!groupId) return;
    try {
      await toggleInShoppingList(product.id, true);
      setToast({ message: `${product.name} marcado para compra!`, type: "success" });
    } catch (error) {
      setToast({
        message: error instanceof Error ? error.message : "Falha ao adicionar à lista",
        type: "error",
      });
    }
  };

  const handleAddProduct = async (product: Omit<InventoryProduct, "id">): Promise<void> => {
    await addProduct(product);
  };

  const handleUpdateProduct = async (
    id: string,
    product: Omit<InventoryProduct, "id">,
  ): Promise<void> => {
    await updateProduct(id, product);
  };

  const handleRemoveProduct = async (id: string): Promise<void> => {
    const remainingArchived = archivedProducts.filter((item) => item.id !== id).length;
    await removeProduct(id);
    if (remainingArchived === 0) {
      setFilters((prev) => prev.filter((f) => f !== "archived"));
    }
  };

  const handleArchiveProduct = async (id: string): Promise<void> => {
    try {
      await archiveProduct(id);
      setToast({
        message: "Item arquivado! Você pode restaurá-lo em Arquivados.",
        type: "success",
      });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : "Falha ao arquivar item",
        type: "error",
      });
    }
  };

  const handleRestoreProduct = async (id: string): Promise<void> => {
    try {
      const remainingArchived = archivedProducts.filter((item) => item.id !== id).length;
      await unarchiveProduct(id);
      if (remainingArchived === 0) {
        setFilters((prev) => prev.filter((f) => f !== "archived"));
      }
      setToast({ message: "Item restaurado para o estoque!", type: "success" });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : "Falha ao restaurar item",
        type: "error",
      });
    }
  };

  const handleConsumeProduct = async (
    product: InventoryProduct,
    portions: number = 1,
  ): Promise<void> => {
    const portionSize = product.portionSize ?? 1;
    const delta = -1 * Math.max(0, portions) * Math.max(0.0001, portionSize);
    if (delta === 0) {
      return;
    }

    await updateQuantity(product.id, delta);
  };

  const handleAddCategory = (name: string): string => {
    // Categories are extracted from products in web hook
    return name;
  };

  if (!groupId) {
    return <Alert type="warning">Selecione um grupo para continuar</Alert>;
  }

  if (loading && !hasLoadedOnce && products.length === 0 && archivedProducts.length === 0) {
    return (
      <div className="bg-base-200 flex items-center justify-center py-24">
        <div className="loading loading-spinner loading-md text-primary" />
      </div>
    );
  }

  const effectiveFilters =
    !loading && archivedProducts.length === 0
      ? filters.filter((f) => f !== "archived")
      : filters;

  const groupAlarms = priceAlarms.filter((alarm) => alarm.groupId === groupId);
  const unreadAlarmCount = priceAlarmNotifications.filter(
    (notification) => notification.groupId === groupId && !notification.read,
  ).length;

  return (
    <div className="bg-base-200 flex flex-col">
      <div className={`flex-1 overflow-y-auto ${canUseCamera ? "pb-40" : "pb-28"}`}>
        <StockView
          products={products}
          archivedProducts={archivedProducts}
          categories={categories}
          search={search}
          filters={effectiveFilters}
          onSearchChange={setSearch}
          onToggleFilter={(filter) => {
            if (filter === "archived") {
              setFilters((prev) => (prev.includes("archived") ? [] : ["archived"]));
              return;
            }
            setFilters((prev) => {
              const withoutArchived = prev.filter((f) => f !== "archived");
              return withoutArchived.includes(filter)
                ? withoutArchived.filter((f) => f !== filter)
                : [...withoutArchived, filter];
            });
          }}
          onClearFilters={() => setFilters([])}
          onAddProduct={handleAddProduct}
          onUpdateProduct={handleUpdateProduct}
          onRemoveProduct={handleRemoveProduct}
          onArchiveProduct={handleArchiveProduct}
          onRestoreProduct={handleRestoreProduct}
          onConsumeProduct={(product, portions) => void handleConsumeProduct(product, portions)}
          onConsumeLot={(product, lot, amount) => {
            void consumeLot(product.id, lot.id, amount).then(() => {
              const brandLabel = lot.marca?.trim() ? ` (${lot.marca.trim()})` : "";
              setToast({
                message: `Baixado -${amount} ${product.unit ?? "un"} de ${product.name}${brandLabel}.`,
                type: "success",
              });
            }).catch((err) => {
              setToast({
                message: err instanceof Error ? err.message : "Falha ao baixar lote",
                type: "error",
              });
            });
          }}
          onMergeDuplicates={async (input) => {
            const res = await mergeProducts(input);
            setToast({
              message: `${res.target_nome} consolidado com lotes preservados!`,
              type: "success",
            });
            return res;
          }}
          onAddToShoppingList={handleAddToShoppingList}
          onAddCategory={handleAddCategory}
          priceAlarms={groupAlarms}
          triggeredAlarmsCount={unreadAlarmCount}
          onOpenPriceAlarms={() => openPriceAlarmsDrawer()}
          onOpenRecipes={() => navigate("/recipes")}
          onConfigureAlarm={(product) =>
            openPriceAlarmsDrawer({
              sourceType: "stock",
              sourceItemId: product.id,
              itemName: product.name,
            })
          }
          onBulkArchive={async (itemIds: string[]) => {
            try {
              await archiveProductsBulk(itemIds);
              setToast({ message: `${itemIds.length} item(ns) arquivado(s)!`, type: "success" });
              void fetchItems(groupId, { includeArchived: true });
            } catch (err) {
              setToast({
                message: err instanceof Error ? err.message : "Falha ao arquivar itens",
                type: "error",
              });
            }
          }}
          onBulkRemove={async (itemIds: string[]) => {
            try {
              await removeProductsBulk(itemIds);
              setToast({ message: `${itemIds.length} item(ns) removido(s)!`, type: "success" });
              void fetchItems(groupId, { includeArchived: true });
            } catch (err) {
              setToast({
                message: err instanceof Error ? err.message : "Falha ao remover itens",
                type: "error",
              });
            }
          }}
          onBulkUpdateValidity={async (itemIds, validityDate, naoAplica) => {
            try {
              await bulkUpdateStockValidity(itemIds, validityDate, naoAplica);
              setToast({ message: `${itemIds.length} item(ns) atualizado(s)!`, type: "success" });
              void fetchItems(groupId, { includeArchived: true });
            } catch (err) {
              setToast({
                message: err instanceof Error ? err.message : "Falha ao atualizar validade",
                type: "error",
              });
            }
          }}
          groupId={groupId}
          onLossRegistered={(result, addedToListCount) => {
            const listSuffix =
              addedToListCount > 0
                ? ` · ${addedToListCount} ${
                    addedToListCount === 1
                      ? "item enviado para a Lista de Compras"
                      : "itens enviados para a Lista de Compras"
                  }`
                : "";
            setToast({
              message: `Perda registrada · ${formatBrl(result.total_cost)}${listSuffix}`,
              type: "success",
            });
          }}
          scannedProductId={scannedProductId}
          onClearScannedProduct={() => setScannedProductId(null)}
        />
      </div>

      {canUseCamera && (
        <Button
          variant="primary"
          className="md:hidden fixed bottom-[calc(5rem_+_env(safe-area-inset-bottom))] right-4 w-14 h-14 min-h-[3.5rem] p-0 rounded-full shadow-xl flex items-center justify-center text-2xl hover:scale-105 active:scale-95 transition-transform z-30"
          onClick={() => setScannerOpen(true)}
          aria-label="Escanear código de barras ou nota fiscal"
          data-testid="fab-scan-button"
        >
          <CameraOutlined />
        </Button>
      )}

      {scannerOpen && (
        <BarcodeScannerModal
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onScan={handleBarcodeScan}
          onScanNfce={handleNfceFromStock}
        />
      )}

      {toast && (
        <Toast
          visible={Boolean(toast)}
          type={toast.type}
          onDismiss={() => setToast(null)}
        >
          {toast.message}
        </Toast>
      )}
    </div>
  );
};
