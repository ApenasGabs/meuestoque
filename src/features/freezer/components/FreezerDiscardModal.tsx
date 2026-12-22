import { useEffect, useState, type ReactElement } from "react";
import { CloseOutlined } from "@ant-design/icons";
import { Alert } from "../../../components/Alert/Alert";
import { Button } from "../../../components/Button/Button";
import { Modal } from "../../../components/Modal/Modal";
import type { FreezerItem } from "../../../domain/freezerRules";
import {
  getIncidentCategoryLabel,
  INCIDENT_CATEGORY_OPTIONS,
} from "../../../domain/stockLoss";
import {
  autoAddToShoppingList,
  createStockIncident,
  getStockIncidents,
  type StockIncidentCategory,
  type StockIncidentRecord,
} from "../../../lib/webData";
import { useAuthStore } from "../../../stores/authStore";
import { useFreezerStore } from "../../../stores/freezerStore";

export type FreezerDiscardMode = "standalone" | "existing" | "new";

interface FreezerDiscardModalProps {
  open: boolean;
  onClose: () => void;
  item: FreezerItem | null;
  groupId: string;
  onSuccess?: (info: {
    itemName: string;
    incidentTitle?: string;
    addedToShoppingList: boolean;
  }) => void;
}

const getTodayDateString = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * Sheet/Modal for discarding a freezer item with optional incident linking
 * (standalone discard, link to existing incident, or create new incident)
 * and optional shopping list replenishment.
 */
export const FreezerDiscardModal = ({
  open,
  onClose,
  item,
  groupId,
  onSuccess,
}: FreezerDiscardModalProps): ReactElement | null => {
  const discardItem = useFreezerStore((state) => state.discardItem);
  const userId = useAuthStore((state) => state.userId);

  const [mode, setMode] = useState<FreezerDiscardMode>("standalone");
  const [recentIncidents, setRecentIncidents] = useState<StockIncidentRecord[]>([]);
  const [loadingIncidents, setLoadingIncidents] = useState(false);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>("");
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState<StockIncidentCategory>("energia");
  const [newDate, setNewDate] = useState(getTodayDateString);
  const [observacoes, setObservacoes] = useState("");
  const [addToShoppingList, setAddToShoppingList] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !item) return;

    setMode("standalone");
    setSelectedIncidentId("");
    setNewTitle("");
    setNewCategory("energia");
    setNewDate(getTodayDateString());
    setObservacoes(item.observacoes ?? "");
    setAddToShoppingList(false);
    setError(null);

    if (!groupId) return;
    let cancelled = false;
    setLoadingIncidents(true);
    void getStockIncidents(groupId, { limit: 15 })
      .then((incidents) => {
        if (cancelled) return;
        setRecentIncidents(incidents);
        if (incidents.length > 0) {
          setSelectedIncidentId(incidents[0].id);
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
  }, [open, item, groupId]);

  if (!item) return null;

  const handleConfirm = async (): Promise<void> => {
    if (!groupId) return;

    if (mode === "existing" && !selectedIncidentId) {
      setError("Selecione um incidente existente.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      let resolvedIncidentId: string | null = null;
      let resolvedIncidentTitle: string | undefined;

      if (mode === "existing") {
        resolvedIncidentId = selectedIncidentId;
        resolvedIncidentTitle = recentIncidents.find((i) => i.id === selectedIncidentId)?.titulo;
      } else if (mode === "new") {
        const title =
          newTitle.trim() || `${getIncidentCategoryLabel(newCategory)} (${item.nome})`;
        const created = await createStockIncident({
          groupId,
          titulo: title,
          categoria: newCategory,
          ocorridoEm: newDate ? new Date(`${newDate}T12:00:00`).toISOString() : undefined,
          observacoes: observacoes.trim() || null,
          createdBy: userId,
        });
        resolvedIncidentId = created.id;
        resolvedIncidentTitle = created.titulo;
      }

      const trimmedNotes = observacoes.trim() || null;
      await discardItem(item.id, {
        incidentId: resolvedIncidentId,
        observacoes: trimmedNotes,
      });

      let addedToList = false;
      if (addToShoppingList) {
        addedToList = await autoAddToShoppingList(groupId, item.nome);
      }

      onSuccess?.({
        itemName: item.nome,
        incidentTitle: resolvedIncidentTitle,
        addedToShoppingList: addedToList,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao descartar item do freezer.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      className="p-4 sm:p-5"
      testId="freezer-discard-modal"
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-lg font-bold tracking-tight">Descartar item do Freezer</h3>
            <p className="text-xs text-base-content/60 truncate">
              {item.nome} ({item.quantidade} {item.unidade})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm btn-square min-h-11 min-w-11 shrink-0"
            aria-label="Fechar modal"
            data-testid="freezer-discard-close-btn"
          >
            <CloseOutlined />
          </button>
        </div>

        {error && <Alert type="error">{error}</Alert>}

        <div className="space-y-2">
          <p className="text-xs font-medium text-base-content/70">Como deseja registrar?</p>

          {/* Option 1: Standalone */}
          <label
            data-testid="freezer-discard-mode-standalone"
            className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer min-h-11 transition-colors ${
              mode === "standalone"
                ? "border-primary bg-primary/5"
                : "border-base-300 bg-base-100"
            }`}
          >
            <input
              type="radio"
              name="freezer-discard-mode"
              checked={mode === "standalone"}
              onChange={() => setMode("standalone")}
              className="radio radio-primary radio-sm"
            />
            <span className="text-sm font-medium">Descarte avulso (sem incidente)</span>
          </label>

          {/* Option 2: Existing Incident */}
          <div
            className={`rounded-xl border p-3 space-y-2 transition-colors ${
              mode === "existing"
                ? "border-primary bg-primary/5"
                : "border-base-300 bg-base-100"
            }`}
          >
            <label
              data-testid="freezer-discard-mode-existing"
              className="flex items-center gap-3 cursor-pointer min-h-7"
            >
              <input
                type="radio"
                name="freezer-discard-mode"
                checked={mode === "existing"}
                onChange={() => setMode("existing")}
                className="radio radio-primary radio-sm"
              />
              <span className="text-sm font-medium">Vincular a incidente existente</span>
            </label>

            {mode === "existing" && (
              <div>
                {loadingIncidents ? (
                  <div className="skeleton h-10 w-full rounded-lg" />
                ) : recentIncidents.length === 0 ? (
                  <p className="text-xs text-base-content/60">
                    Nenhum incidente recente encontrado.
                  </p>
                ) : (
                  <select
                    value={selectedIncidentId}
                    onChange={(e) => setSelectedIncidentId(e.target.value)}
                    data-testid="freezer-discard-incident-select"
                    aria-label="Incidente existente"
                    className="select select-bordered select-sm w-full min-h-11 text-sm"
                  >
                    {recentIncidents.map((inc) => (
                      <option key={inc.id} value={inc.id}>
                        {inc.titulo} · {new Date(inc.ocorrido_em).toLocaleDateString("pt-BR")}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>

          {/* Option 3: New Incident */}
          <div
            className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
              mode === "new"
                ? "border-primary bg-primary/5"
                : "border-base-300 bg-base-100"
            }`}
          >
            <label
              data-testid="freezer-discard-mode-new"
              className="flex items-center gap-3 cursor-pointer min-h-7"
            >
              <input
                type="radio"
                name="freezer-discard-mode"
                checked={mode === "new"}
                onChange={() => setMode("new")}
                className="radio radio-primary radio-sm"
              />
              <span className="text-sm font-medium">Criar novo incidente</span>
            </label>

            {mode === "new" && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap gap-1.5">
                  {INCIDENT_CATEGORY_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setNewCategory(option.value)}
                      data-testid={`freezer-discard-category-${option.value}`}
                      className={`px-2.5 py-1 min-h-8 rounded-full text-xs font-medium border transition-colors ${
                        newCategory === option.value
                          ? "border-warning text-warning bg-warning/15 font-semibold"
                          : "border-base-300 bg-base-100 text-base-content/80"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Ex: Queda de energia"
                    data-testid="freezer-discard-title-input"
                    aria-label="Título do novo incidente"
                    className="input input-bordered input-sm sm:col-span-2 min-h-11 text-sm"
                  />
                  <input
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    data-testid="freezer-discard-date-input"
                    aria-label="Data do incidente"
                    className="input input-bordered input-sm min-h-11 text-sm"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Notes */}
        <div>
          <label className="text-xs font-medium text-base-content/70 block mb-1">
            Observações (opcional)
          </label>
          <textarea
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            placeholder="Descongelou durante queda de energia de 6h."
            rows={2}
            data-testid="freezer-discard-notes-input"
            className="textarea textarea-bordered w-full text-sm"
          />
        </div>

        {/* Shopping List checkbox */}
        <label className="flex items-center gap-2.5 cursor-pointer select-none min-h-9">
          <input
            type="checkbox"
            checked={addToShoppingList}
            onChange={(e) => setAddToShoppingList(e.target.checked)}
            data-testid="freezer-discard-shopping-list-checkbox"
            className="checkbox checkbox-primary checkbox-sm"
          />
          <span className="text-xs font-medium text-base-content">
            Enviar para Lista de Compras após descartar
          </span>
        </label>

        {/* Sticky Footer */}
        <div className="sticky bottom-0 bg-base-100 pt-2 pb-1 border-t border-base-300 flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            disabled={submitting}
            data-testid="freezer-discard-cancel-btn"
            className="flex-1 min-h-11 border border-base-300"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => void handleConfirm()}
            disabled={submitting}
            data-testid="freezer-discard-confirm-btn"
            className="flex-1 min-h-11 bg-warning text-warning-content hover:bg-warning/90"
          >
            {submitting ? "Descartando..." : "Confirmar Descarte"}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
