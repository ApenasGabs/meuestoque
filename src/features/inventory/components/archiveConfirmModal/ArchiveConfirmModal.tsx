import { useState, type ReactElement } from "react";
import { Button } from "../../../../components/Button/Button";
import { ArchiveIcon } from "../../../../components/Icons/ArchiveIcon";
import { Modal } from "../../../../components/Modal/Modal";

interface ArchiveConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  itemName?: string;
  count?: number;
}

/**
 * Confirmation modal for archiving one or multiple inventory stock items.
 *
 * @param props.open - Whether the modal is visible
 * @param props.onClose - Callback invoked when the modal is dismissed
 * @param props.onConfirm - Async or sync callback executed upon confirmation
 * @param props.itemName - Optional product name when archiving a single item
 * @param props.count - Item count when archiving multiple items in bulk mode
 */
export const ArchiveConfirmModal = ({
  open,
  onClose,
  onConfirm,
  itemName,
  count = 1,
}: ArchiveConfirmModalProps): ReactElement | null => {
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const isBulk = count > 1;
  const title = isBulk ? `Arquivar ${count} itens?` : "Arquivar item?";
  const description = isBulk
    ? `Os ${count} itens selecionados serão removidos do estoque ativo, preservando histórico e lotes. Você pode restaurá-los em Arquivados.`
    : `${itemName ? `"${itemName}"` : "O item"} será removido do estoque ativo, preservando todo o histórico. Você pode restaurá-lo em Arquivados.`;

  const handleConfirm = async (): Promise<void> => {
    setSubmitting(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} testId="archive-confirm-modal">
      <div className="space-y-4">
        <div className="flex flex-col items-center text-center gap-3 pt-1">
          <div className="w-12 h-12 rounded-full flex items-center justify-center border archive-surface">
            <ArchiveIcon className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-bold text-lg text-base-content">{title}</h3>
            <p className="text-sm text-base-content/75 leading-relaxed">{description}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-2">
          <Button
            type="button"
            variant="ghost"
            disabled={submitting}
            onClick={onClose}
            className="border border-base-300 min-h-11 sm:min-h-10"
            data-testid="archive-confirm-cancel-btn"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={submitting}
            onClick={() => void handleConfirm()}
            className="border archive-chip font-semibold min-h-11 sm:min-h-10"
            data-testid="archive-confirm-submit-btn"
          >
            {submitting ? "Arquivando..." : "Arquivar"}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
