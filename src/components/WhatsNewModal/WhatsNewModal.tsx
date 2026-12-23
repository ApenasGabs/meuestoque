import { useEffect, useRef, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { CloseOutlined } from "@ant-design/icons";
import { Badge } from "../Badge/Badge";
import { Button } from "../Button/Button";
import { Skeleton } from "../Skeleton/Skeleton";
import type { ChangelogEntry } from "../../domain/changelog";
import { acquireBodyScrollLock, releaseBodyScrollLock } from "../../utils/bodyScrollLock";
import {
  formatChangelogDate,
  renderChangelogText,
  resolveAppChangelog,
  resolveAppVersion,
} from "../../utils/changelogFormat";

export interface WhatsNewModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  loading?: boolean;
  saving?: boolean;
  syncError?: string | null;
  version?: string;
  entry?: ChangelogEntry | null;
}

/**
 * Responsive "Novidades da versão" modal (bottom sheet on mobile, centered modal on tablet/desktop).
 * Displays release notes for the current version with a scrollable body and sticky footer CTA.
 */
export const WhatsNewModal = ({
  open,
  onClose,
  onConfirm,
  loading = false,
  saving = false,
  syncError = null,
  version,
  entry,
}: WhatsNewModalProps): ReactElement | null => {
  const lockedRef = useRef<boolean>(false);

  const currentVersion = version ?? resolveAppVersion();
  const changelog = resolveAppChangelog();
  const resolvedEntry =
    entry !== undefined
      ? entry
      : (changelog.find((item) => item.version === currentVersion) ?? null);

  const hasNotes = Boolean(
    resolvedEntry &&
      ((resolvedEntry.features && resolvedEntry.features.length > 0) ||
        (resolvedEntry.fixes && resolvedEntry.fixes.length > 0)),
  );

  useEffect(() => {
    if (!open) {
      if (lockedRef.current) {
        releaseBodyScrollLock();
        lockedRef.current = false;
      }
      return;
    }

    if (!lockedRef.current) {
      acquireBodyScrollLock();
      lockedRef.current = true;
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (lockedRef.current) {
        releaseBodyScrollLock();
        lockedRef.current = false;
      }
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="whats-new-modal-title"
      data-testid="whats-new-modal"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-base-100 border border-base-300 shadow-2xl flex flex-col max-h-[85dvh] sm:max-h-[80vh] overflow-hidden">
        <div
          className="w-10 h-1 rounded-full bg-base-300 mx-auto mt-2.5 mb-1 shrink-0 sm:hidden"
          aria-hidden="true"
        />

        <header className="px-5 pt-2 sm:pt-5 pb-3 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Badge
                variant="accent"
                className="font-mono text-xs shrink-0"
                data-testid="whats-new-version-badge"
              >
                v{currentVersion}
              </Badge>
              {resolvedEntry?.date && (
                <span
                  className="text-xs text-base-content/70 tabular-nums truncate"
                  data-testid="whats-new-date"
                >
                  {formatChangelogDate(resolvedEntry.date)}
                </span>
              )}
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 p-0 text-base-content/70 hover:text-base-content shrink-0"
              onClick={onClose}
              aria-label="Fechar novidades"
              data-testid="whats-new-close-button"
            >
              <CloseOutlined className="text-base" />
            </Button>
          </div>

          <h2
            id="whats-new-modal-title"
            className="text-xl font-bold tracking-tight text-base-content mt-1"
          >
            Novidades da versão
          </h2>
        </header>

        <div className="px-5 py-2 overflow-y-auto overscroll-contain flex-1 min-h-0">
          {loading ? (
            <div className="space-y-3 py-2" data-testid="whats-new-loading">
              <Skeleton width="40%" />
              <Skeleton lines={3} />
              <Skeleton variant="rect" height="4rem" />
            </div>
          ) : hasNotes && resolvedEntry ? (
            <div className="rounded-xl border border-base-300 bg-base-200/50 p-4 space-y-4">
              {resolvedEntry.features.length > 0 && (
                <section aria-label="Novidades">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-primary mb-2">
                    NOVIDADES
                  </h3>
                  <ul className="list-disc pl-4 space-y-2 text-sm text-base-content/90">
                    {resolvedEntry.features.map((feature, index) => (
                      <li key={index} className="leading-snug break-words [overflow-wrap:anywhere]">
                        {renderChangelogText(feature)}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {resolvedEntry.fixes.length > 0 && (
                <section aria-label="Correções">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-base-content/75 mb-2">
                    CORREÇÕES
                  </h3>
                  <ul className="list-disc pl-4 space-y-2 text-sm text-base-content/90">
                    {resolvedEntry.fixes.map((fix, index) => (
                      <li key={index} className="leading-snug break-words [overflow-wrap:anywhere]">
                        {renderChangelogText(fix)}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          ) : (
            <div
              className="rounded-xl border border-base-300 bg-base-200/50 p-5 text-center space-y-1.5"
              data-testid="whats-new-empty"
            >
              <p className="text-sm font-semibold text-base-content">
                Versão v{currentVersion} instalada.
              </p>
              <p className="text-xs text-base-content/70">
                Confira o histórico completo em Perfil → Sobre o App.
              </p>
            </div>
          )}

          {syncError && (
            <div
              className="mt-3 rounded-xl border border-error/40 bg-error/10 p-3 space-y-2"
              role="alert"
              data-testid="whats-new-sync-error"
            >
              <p className="text-xs text-error font-medium">{syncError}</p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full min-h-11 border border-base-300 bg-base-100 text-base-content"
                onClick={() => void onConfirm()}
                disabled={saving}
                data-testid="whats-new-retry-button"
              >
                Tentar novamente
              </Button>
            </div>
          )}
        </div>

        <footer className="px-5 py-4 border-t border-base-300 bg-base-100 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button
            type="button"
            variant="primary"
            className="w-full min-h-11 font-semibold"
            onClick={() => void onConfirm()}
            disabled={saving}
            data-testid="whats-new-confirm-button"
          >
            {saving ? "Salvando..." : "Entendi"}
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
};
