import type { ReactElement } from "react";
import type { SyncStatus } from "../../lib/offlineQueue";

export interface SyncIndicatorChipProps {
  status: SyncStatus;
  pendingCount?: number;
  lastError?: string | null;
  onRetry?: () => void;
}

interface SyncVisualConfig {
  label: string;
  bgVar: string;
  textVar: string;
  description: string;
}

const SYNC_VISUAL_CONFIG: Record<SyncStatus, SyncVisualConfig> = {
  offline: {
    label: "Offline",
    bgVar: "var(--sync-offline-bg)",
    textVar: "var(--sync-offline-text)",
    description: "Sem conexão com a internet",
  },
  syncing: {
    label: "Sincronizando\u2026",
    bgVar: "var(--sync-syncing-bg)",
    textVar: "var(--sync-syncing-text)",
    description: "Sincronizando alterações pendentes",
  },
  synced: {
    label: "Sincronizado",
    bgVar: "var(--sync-synced-bg)",
    textVar: "var(--sync-synced-text)",
    description: "Todos os dados atualizados",
  },
  error: {
    label: "Erro de Sync",
    bgVar: "var(--sync-error-bg)",
    textVar: "var(--sync-error-text)",
    description: "Falha ao sincronizar alterações",
  },
};

const renderStatusIcon = (status: SyncStatus): ReactElement => {
  switch (status) {
    case "offline":
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-3.5 h-3.5 shrink-0"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M5.64 5.64 18.36 18.36" />
        </svg>
      );
    case "syncing":
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-3.5 h-3.5 shrink-0 animate-spin"
          aria-hidden="true"
        >
          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
          <path d="M16 16h5v5" />
        </svg>
      );
    case "synced":
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-3.5 h-3.5 shrink-0"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case "error":
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-3.5 h-3.5 shrink-0"
          aria-hidden="true"
        >
          <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
          <path d="M12 9v4" />
          <path d="M12 17h.01" />
        </svg>
      );
  }
};

/**
 * Indicador visual compacto dos 4 estados de sincronização offline/online na Navbar.
 * Em mobile (< 768px) exibe apenas ícone com área de toque 44x44px; em tablet/desktop (>= 768px) exibe ícone e rótulo.
 * No estado de erro, atua como botão acessível para retentativa manual da fila offline.
 *
 * @param props - Estado atual de sincronização, contagem de pendências e callback de retentativa
 * @returns Elemento do indicador de sincronização
 */
export const SyncIndicatorChip = ({
  status,
  pendingCount = 0,
  lastError = null,
  onRetry,
}: SyncIndicatorChipProps): ReactElement => {
  const config = SYNC_VISUAL_CONFIG[status];
  const pendingSuffix =
    pendingCount > 0
      ? ` (${pendingCount} ${pendingCount === 1 ? "ação pendente" : "ações pendentes"})`
      : "";

  const pill = (
    <span
      className="inline-flex items-center justify-center md:gap-1.5 h-7 w-8 md:w-[136px] md:px-2.5 rounded-[14px] text-xs font-medium leading-none whitespace-nowrap select-none transition-colors"
      style={{
        backgroundColor: config.bgVar,
        color: config.textVar,
      }}
    >
      {renderStatusIcon(status)}
      <span className="hidden md:inline truncate">{config.label}</span>
    </span>
  );

  if (status === "error") {
    const errorTitle = lastError
      ? `${lastError} — Clique para tentar novamente`
      : "Erro de Sync — Clique para tentar novamente";

    return (
      <button
        type="button"
        onClick={onRetry}
        data-testid="sync-indicator-chip"
        data-sync-status={status}
        aria-label={`Erro de Sync${pendingSuffix}. Tentar sincronizar novamente`}
        title={errorTitle}
        className="min-h-11 min-w-11 md:min-w-0 md:min-h-9 inline-flex items-center justify-center rounded-full bg-transparent border-0 p-0 cursor-pointer hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-error"
      >
        {pill}
        <span className="sr-only">Tentar novamente</span>
      </button>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="sync-indicator-chip"
      data-sync-status={status}
      aria-label={`${config.label}: ${config.description}${pendingSuffix}`}
      title={`${config.description}${pendingSuffix}`}
      className="min-h-11 min-w-11 md:min-w-0 md:min-h-9 inline-flex items-center justify-center"
    >
      {pill}
    </div>
  );
};
