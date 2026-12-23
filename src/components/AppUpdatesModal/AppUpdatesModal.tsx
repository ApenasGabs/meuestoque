import { useEffect, useRef, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { CloseOutlined } from "@ant-design/icons";
import type { ChangelogEntry } from "../../domain/changelog";
import { acquireBodyScrollLock, releaseBodyScrollLock } from "../../utils/bodyScrollLock";
import { formatReleaseDate, renderChangelogText } from "../../utils/changelogText";
import { Badge } from "../Badge/Badge";
import { Button } from "../Button/Button";

interface AppUpdatesModalProps {
  open: boolean;
  version: string;
  entry: ChangelogEntry | null;
  loading?: boolean;
  saving?: boolean;
  syncError?: string | null;
  onConfirm: () => void;
  onRetrySync?: () => void;
  onClose: () => void;
}

/**
 * Responsive release notes modal: renders as a bottom sheet on mobile (< 768px)
 * and a centered modal on tablet/desktop (>= 768px), with a sticky footer CTA.
 */
export const AppUpdatesModal = ({
  open,
  version,
  entry,
  loading = false,
  saving = false,
  syncError = null,
  onConfirm,
  onRetrySync,
  onClose,
}: AppUpdatesModalProps): ReactElement | null => {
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

  const features = entry?.features ?? [];
  const fixes = entry?.fixes ?? [];
  const hasNotes = features.length > 0 || fixes.length > 0;
  const displayVersion = entry?.version || version;
  const displayDate = entry?.date ? formatReleaseDate(entry.date) : "";

  return createPortal(
    <dialog
      ref={dialogRef}
      className="modal modal-bottom md:modal-middle backdrop-blur-sm"
      data-testid="app-updates-modal"
      aria-labelledby="app-updates-modal-title"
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
            <div className="flex items-center gap-2.5 min-w-0">
              <Badge
                variant="accent"
                className="font-mono text-xs font-semibold shrink-0"
                data-testid="app-updates-version-badge"
              >
                v{displayVersion}
              </Badge>
              {displayDate && (
                <span className="text-xs text-base-content/65 truncate" data-testid="app-updates-date">
                  {displayDate}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="btn btn-ghost btn-sm btn-circle min-h-11 min-w-11 text-base-content/70 hover:text-base-content"
              aria-label="Fechar novidades"
              data-testid="app-updates-close-button"
            >
              <CloseOutlined className="text-sm" aria-hidden="true" />
            </button>
          </div>

          <h3
            id="app-updates-modal-title"
            className="text-lg sm:text-xl font-bold text-base-content mt-1 tracking-tight"
          >
            Novidades da versão
          </h3>
        </header>

        <div
          className="flex-1 overflow-y-auto overscroll-contain px-5 pb-4 space-y-3"
          data-testid="app-updates-body"
        >
          {loading ? (
            <div className="space-y-3 py-2" data-testid="app-updates-loading">
              <div className="skeleton h-4 w-24" />
              <div className="skeleton h-3 w-full" />
              <div className="skeleton h-3 w-4/5" />
              <div className="skeleton h-11 w-full rounded-lg mt-2" />
            </div>
          ) : hasNotes ? (
            <div className="rounded-xl border border-base-300 bg-base-200/40 p-4 space-y-4">
              {features.length > 0 && (
                <section aria-label="Novidades">
                  <span className="text-xs font-bold uppercase tracking-wider text-primary mb-2 block">
                    Novidades
                  </span>
                  <ul className="list-disc pl-4 text-sm text-base-content/85 space-y-2">
                    {features.map((feature, idx) => (
                      <li key={idx} className="leading-snug break-words [overflow-wrap:anywhere]">
                        {renderChangelogText(feature)}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {fixes.length > 0 && (
                <section aria-label="Correções">
                  <span className="text-xs font-bold uppercase tracking-wider text-base-content/70 mb-2 block">
                    Correções
                  </span>
                  <ul className="list-disc pl-4 text-sm text-base-content/85 space-y-2">
                    {fixes.map((fix, idx) => (
                      <li key={idx} className="leading-snug break-words [overflow-wrap:anywhere]">
                        {renderChangelogText(fix)}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          ) : (
            <div
              className="rounded-xl border border-base-300 bg-base-200/40 p-5 text-center space-y-1.5"
              data-testid="app-updates-empty"
            >
              <p className="text-sm font-semibold text-base-content">
                Versão v{displayVersion} instalada.
              </p>
              <p className="text-xs text-base-content/70">
                Confira o histórico completo em Perfil &rarr; Sobre o App.
              </p>
            </div>
          )}

          {syncError && (
            <div
              role="alert"
              className="rounded-xl border border-error/50 bg-error/10 p-3 space-y-2"
              data-testid="app-updates-sync-error"
            >
              <p className="text-xs sm:text-sm text-error font-medium">{syncError}</p>
              {onRetrySync && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="btn-outline w-full min-h-11"
                  onClick={onRetrySync}
                  disabled={saving}
                  data-testid="app-updates-retry-button"
                >
                  Tentar novamente
                </Button>
              )}
            </div>
          )}
        </div>

        <footer className="shrink-0 border-t border-base-300 bg-base-100 px-5 py-3.5">
          <Button
            type="button"
            variant="primary"
            className="w-full min-h-11 font-semibold"
            onClick={onConfirm}
            disabled={saving}
            data-testid="app-updates-confirm-button"
          >
            {saving && <span className="loading loading-spinner loading-xs" aria-hidden="true" />}
            Entendi
          </Button>
        </footer>
      </div>
    </dialog>,
    document.body,
  );
};
