import type { ReactElement } from "react";

export interface OfflineBannerProps {
  isOnline: boolean;
  pendingCount: number;
  dismissed: boolean;
  onDismiss: () => void;
}

/**
 * Faixa não bloqueante sticky exibida abaixo da Navbar quando o usuário está offline
 * e possui mutações aguardando sincronização na fila IndexedDB.
 *
 * @param props - Conectividade atual, contagem de pendências e controle de dismiss
 * @returns Banner offline ou null quando não aplicável
 */
export const OfflineBanner = ({
  isOnline,
  pendingCount,
  dismissed,
  onDismiss,
}: OfflineBannerProps): ReactElement | null => {
  if (isOnline || pendingCount <= 0 || dismissed) {
    return null;
  }

  const pendingLabel =
    pendingCount === 1
      ? "Offline \u00b7 1 a\u00e7\u00e3o pendente"
      : `Offline \u00b7 ${pendingCount} a\u00e7\u00f5es pendentes`;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-banner"
      className="sticky top-0 z-20 w-full min-h-[44px] border-l-4 flex items-center justify-between gap-2 pl-3 pr-1 sm:pl-5 sm:pr-3"
      style={{
        backgroundColor: "var(--offline-banner-bg)",
        color: "var(--offline-banner-text)",
        borderLeftColor: "var(--offline-banner-accent)",
      }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-4 h-4 shrink-0"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M5.64 5.64 18.36 18.36" />
        </svg>
        <span className="text-xs sm:text-sm font-medium leading-tight truncate">
          {pendingLabel}
        </span>
      </div>

      <button
        type="button"
        onClick={onDismiss}
        data-testid="offline-banner-dismiss"
        aria-label="Fechar aviso offline"
        className="min-h-11 min-w-11 inline-flex items-center justify-center bg-transparent border-0 rounded-md hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-current cursor-pointer shrink-0"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-3.5 h-3.5"
          aria-hidden="true"
        >
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </svg>
      </button>
    </div>
  );
};
