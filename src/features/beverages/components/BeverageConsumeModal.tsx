import type { FormEvent, ReactElement } from "react";
import { useState } from "react";
import { Button } from "../../../components/Button/Button";
import { Input } from "../../../components/Input/Input";
import { Modal } from "../../../components/Modal/Modal";
import {
  getTotalAvailableVolumeMl,
  type BeverageItem,
} from "../../../domain/beverageRules";

export type BeverageConsumeMode = "ml" | "doses" | "unidades";

interface BeverageConsumeModalProps {
  open: boolean;
  item: BeverageItem | null;
  onClose: () => void;
  onConfirm: (item: BeverageItem, volumeMl: number) => Promise<void> | void;
}

/**
 * Modal de consumo customizado de bebida em mililitros (ml), doses ou unidades.
 *
 * @param props.open - Visibilidade do modal
 * @param props.item - Bebida selecionada para consumo
 * @param props.onClose - Callback ao fechar
 * @param props.onConfirm - Callback disparado com o volume calculado em ml
 */
export const BeverageConsumeModal = ({
  open,
  item,
  onClose,
  onConfirm,
}: BeverageConsumeModalProps): ReactElement | null => {
  const [mode, setMode] = useState<BeverageConsumeMode>("doses");
  const [amount, setAmount] = useState<string>("2");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  if (!item) return null;

  const totalAvailableMl = getTotalAvailableVolumeMl(item);
  const parsedAmount = Number.parseFloat(amount.replace(",", "."));
  const computedMl =
    Number.isFinite(parsedAmount) && parsedAmount > 0
      ? Math.round(
          mode === "ml"
            ? parsedAmount
            : mode === "doses"
              ? parsedAmount * item.dose_padrao_ml
              : parsedAmount * item.volume_ml,
        )
      : 0;

  const handleModeChange = (nextMode: BeverageConsumeMode): void => {
    setMode(nextMode);
    setError(null);
    if (nextMode === "ml") {
      setAmount(String(item.dose_padrao_ml));
    } else if (nextMode === "doses") {
      setAmount("1");
    } else {
      setAmount("1");
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError(null);

    if (computedMl <= 0) {
      setError("Informe uma quantidade maior que zero.");
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm(item, computedMl);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível registrar o consumo.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Consumo customizado"
      subtitle={`${item.nome} · Disponível: ${totalAvailableMl} ml`}
      testId="beverage-consume-modal"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <div className="alert alert-error text-xs py-2" role="alert">
            <span>{error}</span>
          </div>
        )}

        <div
          className="grid grid-cols-3 gap-1.5 rounded-lg bg-base-200 p-1 border border-base-300"
          role="group"
          aria-label="Modo de consumo"
        >
          <button
            type="button"
            onClick={() => handleModeChange("doses")}
            data-testid="beverage-consume-mode-doses"
            className={`btn btn-sm min-h-11 sm:min-h-9 ${
              mode === "doses" ? "btn-primary" : "btn-ghost"
            }`}
          >
            Doses ({item.dose_padrao_ml} ml)
          </button>
          <button
            type="button"
            onClick={() => handleModeChange("ml")}
            data-testid="beverage-consume-mode-ml"
            className={`btn btn-sm min-h-11 sm:min-h-9 ${
              mode === "ml" ? "btn-primary" : "btn-ghost"
            }`}
          >
            Volume (ml)
          </button>
          <button
            type="button"
            onClick={() => handleModeChange("unidades")}
            data-testid="beverage-consume-mode-unidades"
            className={`btn btn-sm min-h-11 sm:min-h-9 ${
              mode === "unidades" ? "btn-primary" : "btn-ghost"
            }`}
          >
            Unidades
          </button>
        </div>

        <Input
          type="number"
          min="1"
          step="1"
          label={
            mode === "doses"
              ? `Quantidade de doses (${item.dose_padrao_ml} ml cada)`
              : mode === "ml"
                ? "Volume em ml"
                : `Unidades (${item.volume_ml} ml cada)`
          }
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          data-testid="beverage-consume-custom-input"
        />

        <div className="rounded-lg bg-base-200 px-3 py-2 text-xs text-base-content/80">
          Total a baixar: <strong className="tabular-nums">{Math.min(computedMl, totalAvailableMl)} ml</strong>
        </div>

        <div className="sticky bottom-0 bg-base-100 border-t border-base-300 pt-3 pb-1 flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            data-testid="beverage-consume-cancel"
            className="min-h-11 sm:min-h-9"
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={submitting || computedMl <= 0}
            data-testid="beverage-consume-confirm"
            className="min-h-11 sm:min-h-9"
          >
            {submitting ? "Registrando..." : "Confirmar consumo"}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
