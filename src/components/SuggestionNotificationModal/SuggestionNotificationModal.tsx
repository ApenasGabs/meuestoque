import { useEffect, useRef, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { CloseOutlined } from "@ant-design/icons";
import {
  SUGGESTION_TYPE_LABELS,
  type SuggestionType,
  type UserSuggestion,
} from "../../domain/suggestions";
import { acquireBodyScrollLock, releaseBodyScrollLock } from "../../utils/bodyScrollLock";
import { Badge } from "../Badge/Badge";
import { Button } from "../Button/Button";

interface SuggestionNotificationModalProps {
  open: boolean;
  suggestions: readonly UserSuggestion[];
  saving?: boolean;
  syncError?: string | null;
  onConfirm: () => void;
  onRetrySync?: () => void;
  onClose: () => void;
}

const getTypeBadgeVariant = (
  type: SuggestionType,
): "info" | "accent" | "error" => {
  if (type === "bug") return "error";
  if (type === "melhoria") return "accent";
  return "info";
};

/**
 * Responsive modal / bottom sheet notifying the user that one or more of their
 * suggestions, improvements, or bug reports have been attended.
 */
export const SuggestionNotificationModal = ({
  open,
  suggestions,
  saving = false,
  syncError = null,
  onConfirm,
  onRetrySync,
  onClose,
}: SuggestionNotificationModalProps): ReactElement | null => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const lockedRef = useRef<boolean>(false);

  const lockScroll = (): void => {
    if (lockedRef.current) return;
    acquireBodyScrollLock();
    lockedRef.current = true;
  };

  const unlockScroll = (): void => {
    if (!lockedRef.current) return;
    releaseBodyScrollLock();
    lockedRef.current = false;
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (!open) {
      if (dialog.open) dialog.close();
      unlockScroll();
      return;
    }

    if (!dialog.open) dialog.showModal();
    lockScroll();

    return () => {
      unlockScroll();
    };
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = (): void => {
      unlockScroll();
      onClose();
    };

    dialog.addEventListener("close", handleClose);
    return () => {
      dialog.removeEventListener("close", handleClose);
    };
  }, [onClose]);

  const titleText =
    suggestions.length > 1
      ? `${suggestions.length} sugestões suas foram atendidas!`
      : "Sua sugestão foi atendida!";

  return createPortal(
    <dialog
      ref={dialogRef}
      className="modal modal-bottom md:modal-middle backdrop-blur-sm"
      data-testid="suggestion-notification-modal"
      aria-labelledby="suggestion-notification-modal-title"
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="modal-box w-full max-w-full md:max-w-lg p-0 flex flex-col max-h-[85dvh] md:max-h-[80vh] rounded-t-2xl rounded-b-none md:rounded-2xl bg-base-100 border border-base-300 shadow-2xl overflow-hidden">
        <div className="flex justify-center pt-2.5 pb-1 md:hidden shrink-0" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-base-300" />
        </div>

        <header className="px-5 pt-3 pb-3 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="success" className="text-xs font-semibold">
              Atendida
            </Badge>

            <button
              type="button"
              onClick={onClose}
              className="btn btn-ghost btn-sm btn-circle min-h-11 min-w-11 text-base-content/70 hover:text-base-content"
              aria-label="Fechar notificação de sugestão atendida"
              data-testid="suggestion-notification-close-button"
            >
              <CloseOutlined className="text-sm" aria-hidden="true" />
            </button>
          </div>

          <h3
            id="suggestion-notification-modal-title"
            className="text-lg sm:text-xl font-bold text-base-content mt-1 tracking-tight"
          >
            {titleText}
          </h3>
          <p className="text-xs text-base-content/70 mt-0.5">
            Obrigado por ajudar a evoluir o aplicativo.
          </p>
        </header>

        <div
          className="flex-1 overflow-y-auto overscroll-contain px-5 pb-4 space-y-3"
          data-testid="suggestion-notification-body"
        >
          {suggestions.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-success/30 bg-base-200/50 p-4 space-y-2"
              data-testid={`attended-suggestion-item-${item.id}`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <Badge variant={getTypeBadgeVariant(item.type)} size="sm">
                  {SUGGESTION_TYPE_LABELS[item.type]}
                </Badge>
                {item.resolved_in_version && (
                  <Badge variant="accent" size="sm" className="font-mono text-xs">
                    v{item.resolved_in_version}
                  </Badge>
                )}
              </div>

              <h4 className="text-sm font-semibold text-base-content break-words">
                {item.title}
              </h4>

              {item.resolution_note ? (
                <p className="text-sm text-base-content/85 leading-relaxed break-words">
                  {item.resolution_note}
                </p>
              ) : (
                <p className="text-sm text-base-content/75">
                  Esta solicitação já foi concluída e está disponível no app.
                </p>
              )}
            </article>
          ))}

          {syncError && (
            <div
              className="alert alert-warning text-xs py-2.5 flex items-center justify-between gap-2"
              role="alert"
              data-testid="suggestion-notification-sync-error"
            >
              <span>{syncError}</span>
              {onRetrySync && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-9 shrink-0"
                  onClick={onRetrySync}
                  disabled={saving}
                  data-testid="suggestion-notification-retry-button"
                >
                  Tentar novamente
                </Button>
              )}
            </div>
          )}
        </div>

        <footer className="px-5 py-3 border-t border-base-300 bg-base-100 shrink-0 pb-[calc(0.75rem_+_env(safe-area-inset-bottom))]">
          <Button
            type="button"
            variant="primary"
            className="w-full min-h-11"
            onClick={onConfirm}
            disabled={saving}
            data-testid="suggestion-notification-confirm-button"
          >
            {saving ? "Confirmando..." : "Entendi"}
          </Button>
        </footer>
      </div>
    </dialog>,
    document.body,
  );
};
