import { useEffect, useMemo, useState, type ReactElement } from "react";
import { Alert } from "../../../components/Alert/Alert";
import { Button } from "../../../components/Button/Button";
import { Drawer } from "../../../components/Drawer/Drawer";
import type { FreezerItem } from "../../../domain/freezerRules";
import {
  getLocalDateInputValue,
  LOSS_REASON_CHIPS,
  type LossReasonChipId,
} from "../../../domain/lossCalculation";
import {
  createStockIncident,
  getStockIncidents,
  type StockIncidentRecord,
} from "../../../lib/webData";

export type FreezerDiscardMode = "standalone" | "existing" | "new";

export interface FreezerDiscardSubmitPayload {
  item: FreezerItem;
  incidentId: string | null;
  observacoes: string | null;
  sendToShoppingList: boolean;
}

interface FreezerDiscardDrawerProps {
  open: boolean;
  item: FreezerItem | null;
  groupId: string;
  createdBy?: string | null;
  onClose: () => void;
  onConfirm: (payload: FreezerDiscardSubmitPayload) => Promise<void>;
}

/**
 * Sheet/Drawer for discarding a freezer item with optional incident linking and shopping list replenishment.
 */
export const FreezerDiscardDrawer = ({
  open,
  item,
  groupId,
  createdBy = null,
  onClose,
  onConfirm,
}: FreezerDiscardDrawerProps): ReactElement | null => {
  const [mode, setMode] = useState<FreezerDiscardMode>("standalone");
  const [recentIncidents, setRecentIncidents] = useState<StockIncidentRecord[]>([]);
  const [loadingIncidents, setLoadingIncidents] = useState<boolean>(false);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>("");

  const [selectedChipId, setSelectedChipId] = useState<LossReasonChipId>("energia");
  const [incidentTitle, setIncidentTitle] = useState<string>("Queda de energia");
  const [titleManuallyEdited, setTitleManuallyEdited] = useState<boolean>(false);
  const [incidentDate, setIncidentDate] = useState<string>(getLocalDateInputValue());

  const [notes, setNotes] = useState<string>("");
  const [sendToShoppingList, setSendToShoppingList] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !item) return;
    setMode("standalone");
    setSelectedIncidentId("");
    setSelectedChipId("energia");
    setIncidentTitle("Queda de energia");
    setTitleManuallyEdited(false);
    setIncidentDate(getLocalDateInputValue());
    setNotes("");
    setSendToShoppingList(false);
    setSubmitting(false);
    setError(null);
  }, [open, item]);

  useEffect(() => {
    if (!open || !groupId) return;
    let cancelled = false;
    setLoadingIncidents(true);
    void getStockIncidents(groupId, { limit: 15 })
      .then((rows) => {
        if (cancelled) return;
        setRecentIncidents(rows);
        if (rows.length > 0) {
          setSelectedIncidentId((prev) => prev || rows[0].id);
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
  }, [open, groupId]);

  const selectedChip = useMemo(() => {
    return LOSS_REASON_CHIPS.find((chip) => chip.id === selectedChipId) ?? LOSS_REASON_CHIPS[3];
  }, [selectedChipId]);

  const handleSelectChip = (chipId: LossReasonChipId): void => {
    const chip = LOSS_REASON_CHIPS.find((entry) => entry.id === chipId);
    if (!chip) return;
    setSelectedChipId(chipId);
    if (!titleManuallyEdited) {
      setIncidentTitle(chip.defaultTitle);
    }
  };

  const handleSubmit = async (): Promise<void> => {
    if (!item) return;

    if (mode === "existing" && !selectedIncidentId) {
      setError("Selecione um incidente existente para vincular.");
      return;
    }

    if (mode === "new" && !incidentTitle.trim()) {
      setError("Informe o título do novo incidente.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      let resolvedIncidentId: string | null = null;

      if (mode === "existing") {
        resolvedIncidentId = selectedIncidentId;
      } else if (mode === "new") {
        const ocorridoEmIso = incidentDate
          ? new Date(`${incidentDate}T12:00:00`).toISOString()
          : new Date().toISOString();
        const created = await createStockIncident({
          groupId,
          titulo: incidentTitle.trim(),
          categoria: selectedChip.category,
          ocorridoEm: ocorridoEmIso,
          observacoes: notes.trim() || null,
          createdBy,
        });
        resolvedIncidentId = created.id;
      }

      await onConfirm({
        item,
        incidentId: resolvedIncidentId,
        observacoes: notes.trim() || null,
        sendToShoppingList,
      });
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Falha ao confirmar descarte do item.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer
      open={open && Boolean(item)}
      onClose={onClose}
      title="Descartar item do Freezer"
      subtitle={item ? `${item.nome} (${item.quantidade} ${item.unidade})` : undefined}
      width="w-full sm:w-[440px]"
      testId="freezer-discard-drawer"
    >
      <div className="flex flex-col min-h-full">
        <div className="space-y-4 flex-1 pb-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-base-content/80">
              Como deseja registrar?
            </p>

            {/* Option 1: Standalone */}
            <label
              className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                mode === "standalone"
                  ? "border-primary bg-primary/10"
                  : "border-base-300 bg-base-100"
              }`}
            >
              <input
                type="radio"
                name="freezer-discard-mode"
                className="radio radio-primary radio-sm"
                checked={mode === "standalone"}
                onChange={() => setMode("standalone")}
                data-testid="freezer-discard-mode-standalone"
              />
              <span className="text-sm font-medium text-base-content">
                Descarte avulso (sem incidente)
              </span>
            </label>

            {/* Option 2: Existing incident */}
            <div
              className={`rounded-xl border p-3 space-y-2 transition-colors ${
                mode === "existing"
                  ? "border-primary bg-primary/10"
                  : "border-base-300 bg-base-100"
              }`}
            >
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="radio"
                  name="freezer-discard-mode"
                  className="radio radio-primary radio-sm"
                  checked={mode === "existing"}
                  onChange={() => setMode("existing")}
                  data-testid="freezer-discard-mode-existing"
                />
                <span className="text-sm font-medium text-base-content">
                  Vincular a incidente existente
                </span>
              </label>

              {mode === "existing" && (
                <div className="pl-7">
                  {loadingIncidents ? (
                    <p className="text-xs text-base-content/60">Carregando incidentes...</p>
                  ) : recentIncidents.length === 0 ? (
                    <p className="text-xs text-base-content/60">
                      Nenhum incidente recente encontrado.
                    </p>
                  ) : (
                    <select
                      value={selectedIncidentId}
                      onChange={(e) => setSelectedIncidentId(e.target.value)}
                      className="select select-bordered select-sm w-full min-h-11 sm:min-h-9"
                      data-testid="freezer-discard-incident-select"
                    >
                      {recentIncidents.map((inc) => (
                        <option key={inc.id} value={inc.id}>
                          {inc.titulo} ·{" "}
                          {new Date(inc.ocorrido_em).toLocaleDateString("pt-BR", {
                            day: "2-digit",
                            month: "2-digit",
                          })}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </div>

            {/* Option 3: New incident */}
            <div
              className={`rounded-xl border p-3 space-y-3 transition-colors ${
                mode === "new"
                  ? "border-primary bg-primary/10"
                  : "border-base-300 bg-base-100"
              }`}
            >
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="radio"
                  name="freezer-discard-mode"
                  className="radio radio-primary radio-sm"
                  checked={mode === "new"}
                  onChange={() => setMode("new")}
                  data-testid="freezer-discard-mode-new"
                />
                <span className="text-sm font-medium text-base-content">
                  Criar novo incidente
                </span>
              </label>

              {mode === "new" && (
                <div className="pl-7 space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {LOSS_REASON_CHIPS.map((chip) => {
                      const active = chip.id === selectedChipId;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => handleSelectChip(chip.id)}
                          data-testid={`freezer-discard-chip-${chip.id}`}
                          className={`min-h-8 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                            active
                              ? "border-warning bg-warning/15 text-base-content font-semibold"
                              : "border-base-300 bg-base-100 text-base-content/75"
                          }`}
                        >
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="text"
                    value={incidentTitle}
                    onChange={(e) => {
                      setIncidentTitle(e.target.value);
                      setTitleManuallyEdited(true);
                    }}
                    placeholder="Título do incidente"
                    className="input input-bordered input-sm w-full min-h-11 sm:min-h-9"
                    data-testid="freezer-discard-incident-title"
                  />

                  <input
                    type="date"
                    value={incidentDate}
                    onChange={(e) => setIncidentDate(e.target.value)}
                    className="input input-bordered input-sm w-full min-h-11 sm:min-h-9"
                    data-testid="freezer-discard-incident-date"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Notes */}
          <label className="form-control w-full">
            <span className="label-text text-xs font-semibold text-base-content/80 mb-1">
              Observações (opcional)
            </span>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Descongelou durante queda de energia de 6h."
              className="textarea textarea-bordered text-sm w-full"
              data-testid="freezer-discard-notes"
            />
          </label>

          {/* Send to shopping list */}
          <label className="flex items-center gap-2.5 cursor-pointer select-none py-1">
            <input
              type="checkbox"
              className="checkbox checkbox-primary checkbox-sm"
              checked={sendToShoppingList}
              onChange={(e) => setSendToShoppingList(e.target.checked)}
              data-testid="freezer-discard-send-to-list"
            />
            <span className="text-xs font-medium text-base-content">
              Enviar para Lista de Compras após descartar
            </span>
          </label>

          {error && (
            <div data-testid="freezer-discard-error">
              <Alert type="error">{error}</Alert>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="sticky -bottom-5 -mx-5 px-5 py-3 bg-base-100 border-t border-base-300 z-20 flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            disabled={submitting}
            className="flex-1 min-h-11 border border-base-300"
            data-testid="freezer-discard-cancel-btn"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => void handleSubmit()}
            disabled={submitting}
            className="flex-1 min-h-11 bg-warning text-warning-content hover:bg-warning/90 font-semibold"
            data-testid="freezer-discard-confirm-btn"
          >
            {submitting ? "Confirmando..." : "Confirmar Descarte"}
          </Button>
        </div>
      </div>
    </Drawer>
  );
};
