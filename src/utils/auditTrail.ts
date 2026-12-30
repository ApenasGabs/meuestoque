import { formatDateTimePtBr } from "./formatters";

export interface AuditMetadata {
  atualizado_em?: string | null;
  updated_by?: string | null;
  updated_by_name?: string | null;
  criado_em?: string | null;
}

export interface FormattedAuditTrail {
  dateLabel: string;
  authorLabel: string;
  fullText: string;
}

/**
 * Resolves a human-readable author label from profile name or UUID fallback.
 */
export const formatAuditAuthor = (
  updatedByName?: string | null,
  updatedBy?: string | null,
): string => {
  const trimmedName = updatedByName?.trim();
  if (trimmedName) {
    return trimmedName;
  }
  if (updatedBy?.trim()) {
    return "Membro do grupo";
  }
  return "autor não registrado";
};

/**
 * Determines whether an item or list has a meaningful audit trail worth displaying
 * (either an explicit `updated_by` author or an `atualizado_em` timestamp distinct from `criado_em`).
 */
export const hasAuditTrail = (audit: AuditMetadata): boolean => {
  if (audit.updated_by?.trim() || audit.updated_by_name?.trim()) {
    return true;
  }
  if (!audit.atualizado_em) {
    return false;
  }
  if (!audit.criado_em) {
    return true;
  }
  const updatedMs = new Date(audit.atualizado_em).getTime();
  const createdMs = new Date(audit.criado_em).getTime();
  if (Number.isNaN(updatedMs) || Number.isNaN(createdMs)) {
    return true;
  }
  return Math.abs(updatedMs - createdMs) > 1000;
};

/**
 * Formats `atualizado_em` and `updated_by` metadata with friendly fallbacks for legacy rows.
 */
export const formatAuditTrail = (audit: AuditMetadata): FormattedAuditTrail => {
  const dateLabel = audit.atualizado_em
    ? `Atualizado em ${formatDateTimePtBr(audit.atualizado_em)}`
    : "Atualizado em data não registrada";
  const authorLabel = formatAuditAuthor(audit.updated_by_name, audit.updated_by);

  return {
    dateLabel,
    authorLabel,
    fullText: `${dateLabel} · por ${authorLabel}`,
  };
};
