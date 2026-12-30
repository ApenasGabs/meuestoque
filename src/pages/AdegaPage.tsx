import type { ReactElement } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PlusOutlined } from "@ant-design/icons";
import { Alert } from "../components/Alert/Alert";
import { Button } from "../components/Button/Button";
import { WineGlassIcon } from "../components/Icons/WineGlassIcon";
import { Input } from "../components/Input/Input";
import { Toast } from "../components/Toast/Toast";
import {
  BEVERAGE_STORAGE_LABELS,
  BEVERAGE_THERMAL_LABELS,
  computeBeverageSummary,
  filterBeverageItems,
  formatVolumeMl,
  getRemainingDosesInCurrentUnit,
  getTotalAvailableVolumeMl,
  type BeverageAlertOptions,
  type BeverageFilterChip,
  type BeverageItem,
  type BeverageItemInput,
  type BeverageStorageLocation,
  type BeverageThermalState,
} from "../domain/beverageRules";
import { BeverageConsumeModal } from "../features/beverages/components/BeverageConsumeModal";
import { BeverageDiscardModal } from "../features/beverages/components/BeverageDiscardModal";
import { BeverageItemCard } from "../features/beverages/components/BeverageItemCard";
import { BeverageItemModal } from "../features/beverages/components/BeverageItemModal";
import { sendBeverageToShoppingList } from "../services/beverageService";
import { useAuthStore } from "../stores/authStore";
import { useBeverageStore } from "../stores/beverageStore";
import { useExpiryAlertStore } from "../stores/expiryAlertStore";
import { useGroupStore } from "../stores/groupStore";

const SEARCH_DEBOUNCE_MS = 200;

const FILTER_CHIPS: Array<{ id: BeverageFilterChip; label: string }> = [
  { id: "todas", label: "Todas" },
  { id: "alcoolicas", label: "Alcoólicas" },
  { id: "nao_alcoolicas", label: "Não alc." },
  { id: "geladas", label: "Geladas" },
  { id: "abertas", label: "Abertas" },
  { id: "vencendo", label: "Vencendo" },
  { id: "por_local", label: "Por local" },
  { id: "historico", label: "Histórico" },
];

const STORAGE_LOCATION_ORDER: BeverageStorageLocation[] = [
  "adega",
  "geladeira",
  "porta_geladeira",
  "bar_armario",
  "cervejeira_freezer",
  "despensa",
  "outro",
];

/**
 * Página principal da aba "Adega" (/adega) para controle de bebidas alcoólicas e não alcoólicas.
 */
export const AdegaPage = (): ReactElement => {
  const navigate = useNavigate();
  const groupId = useGroupStore((state) => state.groupId);
  const userId = useAuthStore((state) => state.userId);
  const expiryAlertDays = useExpiryAlertStore((state) => state.expiryAlertDays);
  const expiryAlertHours = useExpiryAlertStore((state) => state.expiryAlertHours);

  const alertOptions = useMemo<BeverageAlertOptions>(
    () => ({
      expiringSoonDays: expiryAlertDays,
      openUrgentHours: expiryAlertHours,
    }),
    [expiryAlertDays, expiryAlertHours],
  );

  const allItems = useBeverageStore((state) => state.items);
  const loading = useBeverageStore((state) => state.loading);
  const error = useBeverageStore((state) => state.error);
  const fetchItems = useBeverageStore((state) => state.fetchItems);
  const saveItem = useBeverageStore((state) => state.saveItem);
  const openBeverage = useBeverageStore((state) => state.openBeverage);
  const consumeBeverage = useBeverageStore((state) => state.consumeBeverage);
  const consumeUnit = useBeverageStore((state) => state.consumeUnit);
  const setThermalState = useBeverageStore((state) => state.setThermalState);
  const discardItem = useBeverageStore((state) => state.discardItem);
  const deleteItem = useBeverageStore((state) => state.deleteItem);

  const [search, setSearch] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [activeChip, setActiveChip] = useState<BeverageFilterChip>("todas");
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingItem, setEditingItem] = useState<BeverageItem | null>(null);
  const [customConsumeItem, setCustomConsumeItem] = useState<BeverageItem | null>(null);
  const [discardTarget, setDiscardTarget] = useState<BeverageItem | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error" | "info" | "warning";
  } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!groupId) {
      navigate("/group");
      return;
    }
    void fetchItems(groupId);
  }, [groupId, fetchItems, navigate]);

  const groupItems = useMemo(
    () => allItems.filter((item) => item.group_id === groupId),
    [allItems, groupId],
  );

  const summary = useMemo(
    () => computeBeverageSummary(groupItems, undefined, alertOptions),
    [groupItems, alertOptions],
  );

  const visibleItems = useMemo(
    () =>
      filterBeverageItems(groupItems, {
        search: debouncedSearch,
        chip: activeChip,
        alertOptions,
      }),
    [groupItems, debouncedSearch, activeChip, alertOptions],
  );

  const groupedByLocation = useMemo(() => {
    if (activeChip !== "por_local") return [];
    const groups = new Map<BeverageStorageLocation, BeverageItem[]>();
    for (const item of visibleItems) {
      const current = groups.get(item.local_armazenamento) ?? [];
      current.push(item);
      groups.set(item.local_armazenamento, current);
    }
    return STORAGE_LOCATION_ORDER.filter((loc) => groups.has(loc)).map((loc) => {
      const items = groups.get(loc) ?? [];
      const totalMl = items.reduce((acc, entry) => acc + getTotalAvailableVolumeMl(entry), 0);
      return {
        location: loc,
        label: BEVERAGE_STORAGE_LABELS[loc],
        items,
        totalMl,
      };
    });
  }, [activeChip, visibleItems]);

  const handleSaveItem = useCallback(
    async (payload: BeverageItemInput): Promise<void> => {
      if (!groupId) return;
      await saveItem(payload, groupId, userId);
      const synced = useBeverageStore.getState().lastSaveSynced;
      setToast({
        message: synced
          ? payload.id
            ? `${payload.nome} atualizado na Adega.`
            : `${payload.nome} adicionado à Adega.`
          : `${payload.nome} salvo localmente (aguardando sincronização).`,
        type: synced ? "success" : "info",
      });
    },
    [groupId, saveItem, userId],
  );

  const handleToggleThermal = useCallback(
    (item: BeverageItem, nextState: BeverageThermalState): void => {
      void setThermalState(item.id, nextState).then(() => {
        setToast({
          message: `${item.nome}: estado térmico alterado para ${BEVERAGE_THERMAL_LABELS[nextState]}.`,
          type: "info",
        });
      });
    },
    [setThermalState],
  );

  const handleOpenBeverage = useCallback(
    (item: BeverageItem): void => {
      void openBeverage(item.id).then((updated) => {
        if (!updated) return;
        setToast({
          message: `${item.nome} marcada como aberta (${updated.volume_restante_ml} ml).`,
          type: "info",
        });
      });
    },
    [openBeverage],
  );

  const handleConsumeDose = useCallback(
    (item: BeverageItem): void => {
      void consumeBeverage(item.id, item.dose_padrao_ml).then((result) => {
        if (!result) return;
        const { item: updated, plan } = result;
        const remainingDoses = getRemainingDosesInCurrentUnit(updated);
        setToast({
          message:
            updated.status === "consumida"
              ? `${item.nome} totalmente consumida.`
              : plan.unitsFinished > 0
                ? `${item.nome}: unidade finalizada (-${plan.volumeConsumedMl} ml). Próxima unidade fechada pronta.`
                : `Baixa de ${plan.volumeConsumedMl} ml em ${item.nome} (${updated.volume_restante_ml} ml · ${remainingDoses} ${remainingDoses === 1 ? "dose" : "doses"}).`,
          type: "success",
        });
      });
    },
    [consumeBeverage],
  );

  const handleCustomConsumeConfirm = useCallback(
    async (item: BeverageItem, volumeMl: number): Promise<void> => {
      const result = await consumeBeverage(item.id, volumeMl);
      if (!result) return;
      const { item: updated, plan } = result;
      setToast({
        message:
          updated.status === "consumida"
            ? `${item.nome} totalmente consumida.`
            : `Baixa de ${plan.volumeConsumedMl} ml em ${item.nome} (${updated.volume_restante_ml} ml restantes).`,
        type: "success",
      });
    },
    [consumeBeverage],
  );

  const handleConsumeUnit = useCallback(
    (item: BeverageItem): void => {
      void consumeUnit(item.id, 1).then((result) => {
        if (!result) return;
        const { item: updated } = result;
        setToast({
          message:
            updated.status === "consumida"
              ? `${item.nome} totalmente consumida.`
              : `Baixa de 1 unidade em ${item.nome} (${updated.quantidade} restante(s)).`,
          type: "success",
        });
      });
    },
    [consumeUnit],
  );

  const handleSendToList = useCallback(
    (item: BeverageItem): void => {
      if (!groupId) return;
      void sendBeverageToShoppingList(groupId, item.nome)
        .then((inserted) => {
          setToast({
            message: inserted
              ? `${item.nome} enviada para a Lista!`
              : `${item.nome} já está na lista de compras.`,
            type: inserted ? "success" : "info",
          });
        })
        .catch((err) => {
          setToast({
            message: err instanceof Error ? err.message : "Erro ao enviar para lista de compras.",
            type: "error",
          });
        });
    },
    [groupId],
  );

  const handleEditItem = useCallback((item: BeverageItem): void => {
    setEditingItem(item);
    setModalOpen(true);
  }, []);

  const handleDiscard = useCallback(
    async (item: BeverageItem): Promise<void> => {
      await discardItem(item.id);
      setToast({
        message: `${item.nome} marcada como descartada.`,
        type: "warning",
      });
    },
    [discardItem],
  );

  const handleDelete = useCallback(
    async (item: BeverageItem): Promise<void> => {
      await deleteItem(item.id);
      setToast({
        message: `${item.nome} removida da Adega.`,
        type: "info",
      });
    },
    [deleteItem],
  );

  if (!groupId) {
    return <Alert type="warning">Selecione um grupo para acessar a Adega.</Alert>;
  }

  return (
    <div className="bg-base-200 flex flex-col">
      <div className="flex-1 flex flex-col max-w-6xl mx-auto w-full">
        <div className="px-4 py-3 border-b border-base-300 bg-base-100 space-y-3 md:sticky md:top-0 z-10">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <WineGlassIcon className="w-5 h-5 text-primary shrink-0" />
              <div className="min-w-0">
                <h1 className="text-base font-semibold truncate" data-testid="adega-heading">
                  Adega
                </h1>
                <p className="text-xs text-base-content/60 truncate">
                  Bebidas alcoólicas (% ABV, doses de 50 ml) e não alcoólicas
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                setEditingItem(null);
                setModalOpen(true);
              }}
              data-testid="add-beverage-button"
              className="gap-1 shrink-0 min-h-11 sm:min-h-9"
            >
              <PlusOutlined />
              <span>Nova Bebida</span>
            </Button>
          </div>

          <div
            className="grid grid-cols-2 lg:grid-cols-4 gap-2"
            data-testid="adega-summary-stats"
          >
            <button
              type="button"
              data-testid="adega-stat-total"
              onClick={() => setActiveChip("todas")}
              className="rounded-lg border border-base-300 border-l-4 border-l-primary bg-base-200/60 hover:bg-base-200 px-3 py-2 text-left transition-colors cursor-pointer"
            >
              <span className="text-[11px] uppercase tracking-wide text-base-content/65 block">
                Total Bebidas
              </span>
              <span className="text-sm sm:text-base font-bold tabular-nums text-base-content">
                {summary.totalUnits} un · {formatVolumeMl(summary.totalVolumeMl)}
              </span>
            </button>

            <button
              type="button"
              data-testid="adega-stat-classification"
              onClick={() =>
                setActiveChip((prev) => (prev === "alcoolicas" ? "nao_alcoolicas" : "alcoolicas"))
              }
              className="rounded-lg border border-base-300 border-l-4 border-l-warning bg-base-200/60 hover:bg-base-200 px-3 py-2 text-left transition-colors cursor-pointer"
            >
              <span className="text-[11px] uppercase tracking-wide text-base-content/65 block">
                Alcoólicas / Não
              </span>
              <span className="text-sm sm:text-base font-bold tabular-nums text-base-content">
                {summary.alcoholicCount} alc · {summary.nonAlcoholicCount} não
              </span>
            </button>

            <button
              type="button"
              data-testid="adega-stat-chilled"
              onClick={() => setActiveChip("geladas")}
              className="rounded-lg border border-base-300 border-l-4 border-l-info bg-base-200/60 hover:bg-base-200 px-3 py-2 text-left transition-colors cursor-pointer"
            >
              <span className="text-[11px] uppercase tracking-wide text-base-content/65 block">
                Geladas Agora
              </span>
              <span className="text-sm sm:text-base font-bold tabular-nums text-base-content">
                {summary.chilledCount} {summary.chilledCount === 1 ? "pronta" : "prontas"}
              </span>
            </button>

            <button
              type="button"
              data-testid="adega-stat-alerts"
              onClick={() => setActiveChip("vencendo")}
              className="rounded-lg border border-base-300 border-l-4 border-l-error bg-base-200/60 hover:bg-base-200 px-3 py-2 text-left transition-colors cursor-pointer"
            >
              <span className="text-[11px] uppercase tracking-wide text-base-content/65 block">
                Abertas / Alertas
              </span>
              <span
                className={`text-sm sm:text-base font-bold tabular-nums ${
                  summary.alertCount > 0
                    ? "text-red-800 [[data-theme=dark]_&]:text-error"
                    : "text-base-content"
                }`}
              >
                {summary.alertCount > 0
                  ? `${summary.alertCount} atenção`
                  : `${summary.openCount} ${summary.openCount === 1 ? "aberta" : "abertas"}`}
              </span>
            </button>
          </div>

          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar bebida, marca ou tipo..."
            data-testid="adega-search"
          />

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {FILTER_CHIPS.map((chip) => (
              <Button
                key={chip.id}
                type="button"
                variant={activeChip === chip.id ? "primary" : "ghost"}
                size="sm"
                className={`rounded-full shrink-0 min-h-11 sm:min-h-8 px-3 ${
                  activeChip === chip.id ? "" : "border border-base-300"
                }`}
                onClick={() => setActiveChip(chip.id)}
                data-testid={`adega-filter-${chip.id}`}
              >
                {chip.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex-1 p-3 sm:p-4 pb-28 space-y-3" data-testid="adega-items-container">
          {error && groupItems.length > 0 && (
            <div
              className="alert alert-error text-xs flex items-center justify-between gap-2"
              role="alert"
            >
              <span>{error}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void fetchItems(groupId)}
                data-testid="adega-inline-retry-button"
              >
                Tentar Novamente
              </Button>
            </div>
          )}

          {summary.alertCount > 0 && activeChip === "vencendo" && (
            <div
              className="rounded-xl border border-error/50 bg-error/10 p-3"
              data-testid="adega-alerts-banner"
            >
              <p className="text-sm font-semibold text-red-800 [[data-theme=dark]_&]:text-error">
                {summary.alertCount}{" "}
                {summary.alertCount === 1
                  ? "bebida precisa de atenção"
                  : "bebidas precisam de atenção"}
              </p>
              <p className="text-xs text-base-content/75 mt-0.5">
                Verifique validades próximas ou prazos pós-abertura expirados.
              </p>
            </div>
          )}

          {loading && groupItems.length === 0 ? (
            <div className="space-y-3" data-testid="adega-loading-state">
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {[1, 2, 3].map((slot) => (
                  <div
                    key={slot}
                    className="rounded-lg border border-base-300 bg-base-100 p-4 space-y-3"
                  >
                    <div className="skeleton h-5 w-2/3" />
                    <div className="skeleton h-4 w-1/2" />
                    <div className="skeleton h-14 w-full" />
                    <div className="flex gap-2">
                      <div className="skeleton h-8 w-20" />
                      <div className="skeleton h-8 w-20" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : error && groupItems.length === 0 ? (
            <div
              className="rounded-xl border border-error/40 bg-base-100 p-8 text-center space-y-3"
              data-testid="adega-error-state"
            >
              <div className="flex justify-center">
                <WineGlassIcon className="w-8 h-8 text-error" />
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-sm">Não foi possível carregar a Adega</p>
                <p className="text-xs text-base-content/65">
                  Verifique sua conexão com o servidor e tente novamente.
                </p>
              </div>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void fetchItems(groupId)}
                data-testid="adega-retry-button"
                className="bg-error border-error text-error-content hover:bg-error/90 min-h-11 sm:min-h-9"
              >
                Tentar Novamente
              </Button>
            </div>
          ) : visibleItems.length === 0 ? (
            <div
              className="rounded-xl border border-dashed border-base-300 bg-base-100/70 p-8 text-center space-y-3"
              data-testid="adega-empty-state"
            >
              <div className="flex justify-center">
                <WineGlassIcon className="w-8 h-8 text-primary/70" />
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-sm">
                  {groupItems.length === 0
                    ? "Sua Adega está vazia"
                    : "Nenhuma bebida encontrada para este filtro"}
                </p>
                <p className="text-xs text-base-content/60">
                  Cadastre vinhos, cervejas, destilados, águas ou mixers para controlar estoque, % ABV e temperatura.
                </p>
              </div>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => {
                  setEditingItem(null);
                  setModalOpen(true);
                }}
                data-testid="adega-empty-add-btn"
                className="min-h-11 sm:min-h-9"
              >
                + Adicionar Primeira Bebida
              </Button>
            </div>
          ) : activeChip === "por_local" ? (
            <div className="space-y-5" data-testid="adega-grouped-by-location">
              {groupedByLocation.map((group) => (
                <section
                  key={group.location}
                  className="space-y-2.5"
                  data-testid={`adega-location-group-${group.location}`}
                >
                  <h2 className="text-sm font-bold text-base-content">
                    {group.label} ({group.items.length}{" "}
                    {group.items.length === 1 ? "item" : "itens"} · {formatVolumeMl(group.totalMl)})
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {group.items.map((item) => (
                      <BeverageItemCard
                        key={item.id}
                        item={item}
                        onToggleThermal={handleToggleThermal}
                        onOpenBeverage={handleOpenBeverage}
                        onConsumeDose={handleConsumeDose}
                        onOpenCustomConsume={setCustomConsumeItem}
                        onConsumeUnit={handleConsumeUnit}
                        onSendToList={handleSendToList}
                        onEdit={handleEditItem}
                        onRequestDiscardOrDelete={setDiscardTarget}
                        alertOptions={alertOptions}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {visibleItems.map((item) => (
                <BeverageItemCard
                  key={item.id}
                  item={item}
                  onToggleThermal={handleToggleThermal}
                  onOpenBeverage={handleOpenBeverage}
                  onConsumeDose={handleConsumeDose}
                  onOpenCustomConsume={setCustomConsumeItem}
                  onConsumeUnit={handleConsumeUnit}
                  onSendToList={handleSendToList}
                  onEdit={handleEditItem}
                  onRequestDiscardOrDelete={setDiscardTarget}
                  alertOptions={alertOptions}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {modalOpen && (
        <BeverageItemModal
          key={editingItem?.id ?? "new"}
          open={modalOpen}
          item={editingItem}
          onClose={() => {
            setModalOpen(false);
            setEditingItem(null);
          }}
          onSave={handleSaveItem}
        />
      )}

      {customConsumeItem && (
        <BeverageConsumeModal
          key={customConsumeItem.id}
          open={Boolean(customConsumeItem)}
          item={customConsumeItem}
          onClose={() => setCustomConsumeItem(null)}
          onConfirm={handleCustomConsumeConfirm}
        />
      )}

      {discardTarget && (
        <BeverageDiscardModal
          key={discardTarget.id}
          open={Boolean(discardTarget)}
          item={discardTarget}
          onClose={() => setDiscardTarget(null)}
          onDiscard={handleDiscard}
          onDelete={handleDelete}
        />
      )}

      {toast && (
        <Toast
          visible={Boolean(toast)}
          type={toast.type}
          onDismiss={() => setToast(null)}
          testId="adega-toast"
        >
          {toast.message}
        </Toast>
      )}
    </div>
  );
};
