import type { ReactElement } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PlusOutlined } from "@ant-design/icons";
import { Alert } from "../components/Alert/Alert";
import { Button } from "../components/Button/Button";
import { SnowflakeIcon } from "../components/Icons/SnowflakeIcon";
import { Input } from "../components/Input/Input";
import { Select } from "../components/Select/Select";
import { Toast } from "../components/Toast/Toast";
import {
  computeFreezerSummary,
  filterFreezerItems,
  FREEZER_COMPARTMENT_LABELS,
  getTotalAvailablePortions,
  type FreezerCompartment,
  type FreezerExpiryAlertOptions,
  type FreezerFilterChip,
  type FreezerItem,
  type FreezerItemInput,
} from "../domain/freezerRules";
import {
  FreezerDiscardDrawer,
  type FreezerDiscardSubmitPayload,
} from "../features/freezer/components/FreezerDiscardDrawer";
import { FreezerItemCard } from "../features/freezer/components/FreezerItemCard";
import { FreezerItemModal } from "../features/freezer/components/FreezerItemModal";
import { RecipesEntryBanner } from "../features/recipes/components/RecipesEntryBanner";
import { sendFreezerItemToShoppingList } from "../services/freezerService";
import { useAuthStore } from "../stores/authStore";
import { useExpiryAlertStore } from "../stores/expiryAlertStore";
import { useFreezerStore } from "../stores/freezerStore";
import { useGroupStore } from "../stores/groupStore";
import { useRecipeStore } from "../stores/recipeStore";

const SEARCH_DEBOUNCE_MS = 200;

const FILTER_CHIPS: Array<{ id: FreezerFilterChip; label: string }> = [
  { id: "todos", label: "Todos" },
  { id: "descongelando", label: "Descongelando Agora" },
  { id: "vencendo", label: "Vencendo no Freezer" },
  { id: "pratos_prontos", label: "Pratos Prontos" },
  { id: "carnes", label: "Carnes" },
  { id: "por_gaveta", label: "Por Gaveta" },
  { id: "historico", label: "Histórico" },
];

/**
 * Página principal da aba "Congelados" (/freezer) para gestão especializada de conservação a frio.
 */
export const FreezerPage = (): ReactElement => {
  const navigate = useNavigate();
  const groupId = useGroupStore((state) => state.groupId);
  const userId = useAuthStore((state) => state.userId);
  const expiryAlertDays = useExpiryAlertStore((state) => state.expiryAlertDays);
  const expiryAlertHours = useExpiryAlertStore((state) => state.expiryAlertHours);

  const alertOptions = useMemo<FreezerExpiryAlertOptions>(
    () => ({
      expiringSoonDays: expiryAlertDays,
      urgentHours: expiryAlertHours,
    }),
    [expiryAlertDays, expiryAlertHours],
  );

  const allItems = useFreezerStore((state) => state.items);
  const loading = useFreezerStore((state) => state.loading);
  const fetchItems = useFreezerStore((state) => state.fetchItems);
  const saveItem = useFreezerStore((state) => state.saveItem);
  const startDefrost = useFreezerStore((state) => state.startDefrost);
  const markReady = useFreezerStore((state) => state.markReady);
  const consumePortion = useFreezerStore((state) => state.consumePortion);
  const discardItem = useFreezerStore((state) => state.discardItem);
  const deleteItem = useFreezerStore((state) => state.deleteItem);

  const [search, setSearch] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [activeChip, setActiveChip] = useState<FreezerFilterChip>("todos");
  const [selectedCompartment, setSelectedCompartment] =
    useState<FreezerCompartment>("gaveta_superior_rapido");
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingItem, setEditingItem] = useState<FreezerItem | null>(null);
  const [discardingItem, setDiscardingItem] = useState<FreezerItem | null>(null);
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
    () => computeFreezerSummary(groupItems, undefined, alertOptions),
    [groupItems, alertOptions],
  );
  const cachedRecipesCount = useRecipeStore((state) => state.recipes.length);
  const freezerRecipesSubtitle = useMemo(() => {
    if (cachedRecipesCount > 0) {
      return `${cachedRecipesCount} ${
        cachedRecipesCount === 1 ? "receita" : "receitas"
      } considerando seus itens do freezer.`;
    }
    if (summary.totalItems > 0) {
      return `Veja receitas que aproveitam os ${summary.totalItems} ${
        summary.totalItems === 1 ? "item" : "itens"
      } no freezer.`;
    }
    return "Descubra receitas para aproveitar o que está no freezer.";
  }, [cachedRecipesCount, summary.totalItems]);

  const visibleItems = useMemo(
    () =>
      filterFreezerItems(groupItems, {
        search: debouncedSearch,
        chip: activeChip,
        compartment: activeChip === "por_gaveta" ? selectedCompartment : null,
        alertOptions,
      }),
    [groupItems, debouncedSearch, activeChip, selectedCompartment, alertOptions],
  );

  const handleSaveItem = useCallback(
    async (payload: FreezerItemInput): Promise<void> => {
      if (!groupId) return;
      await saveItem(payload, groupId, userId);
      const synced = useFreezerStore.getState().lastSaveSynced;
      setToast({
        message: synced
          ? payload.id
            ? `${payload.nome} atualizado no freezer.`
            : `${payload.nome} adicionado ao freezer.`
          : `${payload.nome} salvo localmente (aguardando sincronização).`,
        type: synced ? "success" : "info",
      });
    },
    [groupId, saveItem, userId],
  );

  const handleStartDefrost = useCallback(
    (item: FreezerItem): void => {
      void startDefrost(item.id).then(() => {
        setToast({
          message: `${item.nome} movido para descongelamento (prazo: ${item.dias_validade_descongelado} dia(s) na geladeira).`,
          type: "info",
        });
      });
    },
    [startDefrost],
  );

  const handleMarkReady = useCallback(
    (item: FreezerItem): void => {
      void markReady(item.id).then(() => {
        setToast({
          message: `${item.nome} marcado como pronto para consumo.`,
          type: "success",
        });
      });
    },
    [markReady],
  );

  const handleConsumePortion = useCallback(
    (item: FreezerItem): void => {
      void consumePortion(item.id, 1).then((updated) => {
        if (!updated) return;
        const remainingPortions = getTotalAvailablePortions(updated);
        setToast({
          message:
            updated.status === "consumido"
              ? `${item.nome} totalmente consumido.`
              : `Baixa de 1 porção em ${item.nome} (${remainingPortions} ${remainingPortions === 1 ? "porção restante" : "porções restantes"}).`,
          type: "success",
        });
      });
    },
    [consumePortion],
  );

  const handleSendToList = useCallback(
    (item: FreezerItem): void => {
      if (!groupId) return;
      void sendFreezerItemToShoppingList(groupId, item.nome)
        .then((inserted) => {
          setToast({
            message: inserted
              ? `${item.nome} adicionado à lista de compras!`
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

  const handleEditItem = useCallback((item: FreezerItem): void => {
    setEditingItem(item);
    setModalOpen(true);
  }, []);

  const handleDiscard = useCallback((item: FreezerItem): void => {
    setDiscardingItem(item);
  }, []);

  const handleConfirmDiscard = useCallback(
    async (payload: FreezerDiscardSubmitPayload): Promise<void> => {
      await discardItem(payload.item.id, {
        incidentId: payload.incidentId,
        observacoes: payload.observacoes,
      });

      let addedToList = false;
      if (payload.sendToShoppingList && groupId) {
        try {
          addedToList = await sendFreezerItemToShoppingList(groupId, payload.item.nome);
        } catch {
          addedToList = false;
        }
      }

      const incidentSuffix = payload.incidentId ? " e vinculado ao incidente" : "";
      const listSuffix = addedToList ? " · enviado para a Lista de Compras" : "";
      setToast({
        message: `${payload.item.nome} marcado como descartado${incidentSuffix}${listSuffix}.`,
        type: "warning",
      });
    },
    [discardItem, groupId],
  );

  const handleDelete = useCallback(
    (item: FreezerItem): void => {
      void deleteItem(item.id).then(() => {
        setToast({
          message: `${item.nome} removido do freezer.`,
          type: "info",
        });
      });
    },
    [deleteItem],
  );

  if (!groupId) {
    return <Alert type="warning">Selecione um grupo para acessar o freezer.</Alert>;
  }

  return (
    <div className="bg-base-200 flex flex-col">
      <div className="flex-1 flex flex-col max-w-6xl mx-auto w-full">
        <div className="px-4 py-3 border-b border-base-300 bg-base-100 space-y-3 md:sticky md:top-0 z-10">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <SnowflakeIcon className="w-5 h-5 text-info shrink-0" />
              <div className="min-w-0">
                <h1 className="text-base font-semibold truncate" data-testid="freezer-heading">
                  Congelados
                </h1>
                <p className="text-xs text-base-content/60 truncate">
                  Controle térmico e porções do freezer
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
              data-testid="add-freezer-item-button"
              className="gap-1 shrink-0 min-h-11 sm:min-h-9"
            >
              <PlusOutlined />
              <span>Congelar item</span>
            </Button>
          </div>

          <div
            className="grid grid-cols-2 lg:grid-cols-4 gap-2"
            data-testid="freezer-summary-stats"
          >
            <div className="rounded-lg border border-base-300 bg-base-200/60 px-3 py-2">
              <span className="text-[11px] uppercase tracking-wide text-base-content/60 block">
                Itens no freezer
              </span>
              <span className="text-lg font-bold" data-testid="freezer-stat-total-items">
                {summary.totalItems}
              </span>
            </div>
            <div className="rounded-lg border border-base-300 bg-base-200/60 px-3 py-2">
              <span className="text-[11px] uppercase tracking-wide text-base-content/60 block">
                Porções disponíveis
              </span>
              <span className="text-lg font-bold" data-testid="freezer-stat-total-portions">
                {summary.totalPortions}
              </span>
            </div>
            <button
              type="button"
              data-testid="freezer-kpi-defrosting-button"
              onClick={() => setActiveChip("descongelando")}
              className="rounded-lg border border-base-300 bg-base-200/60 hover:bg-base-200 px-3 py-2 text-left transition-colors cursor-pointer"
            >
              <span className="text-[11px] uppercase tracking-wide text-base-content/70 block">
                Descongelando
              </span>
              <span
                className="text-lg font-bold text-base-content tabular-nums"
                data-testid="freezer-stat-defrosting"
              >
                {summary.defrostingCount + summary.readyCount}
              </span>
            </button>
            <button
              type="button"
              data-testid="freezer-kpi-alerts-button"
              onClick={() => setActiveChip("vencendo")}
              className="rounded-lg border border-base-300 bg-base-200/60 hover:bg-base-200 px-3 py-2 text-left transition-colors cursor-pointer"
            >
              <span className="text-[11px] uppercase tracking-wide text-base-content/70 block">
                Alertas térmicos
              </span>
              <span
                className={`text-lg font-bold tabular-nums ${summary.alertCount > 0 ? "text-error" : "text-base-content"}`}
                data-testid="freezer-stat-alerts"
              >
                {summary.alertCount}
              </span>
            </button>
          </div>

          <RecipesEntryBanner
            source="freezer"
            title="O que cozinhar com os congelados?"
            mobileTitle="O que cozinhar?"
            subtitle={freezerRecipesSubtitle}
            onOpenRecipes={() => navigate("/recipes")}
            testId="freezer-recipes-cta"
            buttonTestId="freezer-recipes-cta-button"
          />

          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar no freezer por nome, tag ou preparo"
              data-testid="freezer-search"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {FILTER_CHIPS.map((chip) => (
              <Button
                key={chip.id}
                type="button"
                variant={activeChip === chip.id ? "primary" : "ghost"}
                size="sm"
                className={`rounded-full min-h-11 sm:min-h-8 px-3 ${activeChip === chip.id ? "" : "border border-base-300"}`}
                onClick={() => setActiveChip(chip.id)}
                data-testid={`freezer-filter-${chip.id}`}
              >
                {chip.label}
              </Button>
            ))}
          </div>

          {activeChip === "por_gaveta" && (
            <div className="max-w-xs">
              <Select
                size="sm"
                aria-label="Selecionar gaveta do freezer"
                value={selectedCompartment}
                onChange={(e) => setSelectedCompartment(e.target.value as FreezerCompartment)}
                options={Object.entries(FREEZER_COMPARTMENT_LABELS).map(([value, label]) => ({
                  value,
                  label,
                }))}
                data-testid="freezer-compartment-select"
              />
            </div>
          )}
        </div>

        <div
          className="flex-1 p-3 sm:p-4 pb-28"
          data-testid="freezer-items-container"
        >
          {loading && groupItems.length === 0 ? (
            <div className="flex justify-center items-center py-16">
              <span className="loading loading-spinner loading-md text-primary" />
            </div>
          ) : visibleItems.length === 0 ? (
            <div
              className="rounded-xl border border-dashed border-base-300 bg-base-100/70 p-8 text-center space-y-3"
              data-testid="freezer-empty-state"
            >
              <div className="flex justify-center">
                <SnowflakeIcon className="w-8 h-8 text-info/70" />
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-sm">
                  {groupItems.length === 0
                    ? "Seu freezer ainda está vazio"
                    : "Nenhum item encontrado para este filtro"}
                </p>
                <p className="text-xs text-base-content/60">
                  Cadastre marmitas, carnes, polpas ou pratos prontos para acompanhar validades e descongelamento.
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
                data-testid="freezer-empty-add-btn"
              >
                Adicionar primeiro item
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {visibleItems.map((item) => (
                <FreezerItemCard
                  key={item.id}
                  item={item}
                  onStartDefrost={handleStartDefrost}
                  onMarkReady={handleMarkReady}
                  onConsumePortion={handleConsumePortion}
                  onSendToList={handleSendToList}
                  onEdit={handleEditItem}
                  onDiscard={handleDiscard}
                  onDelete={handleDelete}
                  alertOptions={alertOptions}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {modalOpen && (
        <FreezerItemModal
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

      <FreezerDiscardDrawer
        open={Boolean(discardingItem)}
        item={discardingItem}
        groupId={groupId}
        createdBy={userId}
        onClose={() => setDiscardingItem(null)}
        onConfirm={handleConfirmDiscard}
      />

      {toast && (
        <Toast
          visible={Boolean(toast)}
          type={toast.type}
          onDismiss={() => setToast(null)}
          testId="freezer-toast"
        >
          {toast.message}
        </Toast>
      )}
    </div>
  );
};
