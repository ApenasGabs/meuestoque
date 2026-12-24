import type { ReactElement } from "react";
import { useState } from "react";
import { ExclamationCircleOutlined } from "@ant-design/icons";
import { Button } from "../../../components/Button/Button";
import { Modal } from "../../../components/Modal/Modal";
import { isBeverageActive, type BeverageItem } from "../../../domain/beverageRules";

interface BeverageDiscardModalProps {
  open: boolean;
  item: BeverageItem | null;
  onClose: () => void;
  onDiscard: (item: BeverageItem) => Promise<void> | void;
  onDelete: (item: BeverageItem) => Promise<void> | void;
}

/**
 * Modal de confirmação para descartar (mover para histórico) ou excluir permanentemente uma bebida.
 *
 * @param props.open - Visibilidade do modal
 * @param props.item - Bebida selecionada
 * @param props.onClose - Callback ao cancelar
 * @param props.onDiscard - Marca a bebida como descartada
 * @param props.onDelete - Remove o registro permanentemente
 */
export const BeverageDiscardModal = ({
  open,
  item,
  onClose,
  onDiscard,
  onDelete,
}: BeverageDiscardModalProps): ReactElement | null => {
  const [submitting, setSubmitting] = useState<boolean>(false);

  if (!item) return null;

  const active = isBeverageActive(item);

  const handleAction = async (action: "discard" | "delete"): Promise<void> => {
    setSubmitting(true);
    try {
      if (action === "discard") {
        await onDiscard(item);
      } else {
        await onDelete(item);
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      testId="beverage-discard-modal"
    >
      <div className="space-y-4">
        <div className="flex flex-col items-center text-center gap-2 pt-1">
          <ExclamationCircleOutlined className="text-3xl text-error" aria-hidden="true" />
          <h3 className="font-bold text-lg text-base-content">
            Descartar ou Excluir Bebida?
          </h3>
          <p className="text-sm text-base-content/75">
            {active
              ? `Deseja marcar ${item.nome} como descartada ou remover permanentemente?`
              : `Deseja remover permanentemente ${item.nome} do histórico?`}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-base-300">
          <Button
            type="button"
            variant="ghost"
            disabled={submitting}
            onClick={onClose}
            data-testid="beverage-discard-cancel"
            className="border border-base-300 min-h-11 sm:min-h-9"
          >
            Cancelar
          </Button>
          {active && (
            <Button
              type="button"
              variant="ghost"
              disabled={submitting}
              onClick={() => void handleAction("discard")}
              data-testid="beverage-confirm-discard-btn"
              className="border border-warning bg-warning/15 text-warning-content hover:bg-warning min-h-11 sm:min-h-9"
            >
              Descartar
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            disabled={submitting}
            onClick={() => void handleAction("delete")}
            data-testid="beverage-confirm-delete-btn"
            className={`bg-error text-error-content hover:bg-error/90 min-h-11 sm:min-h-9 ${
              active ? "" : "sm:col-span-2"
            }`.trim()}
          >
            Excluir
          </Button>
        </div>
      </div>
    </Modal>
  );
};
