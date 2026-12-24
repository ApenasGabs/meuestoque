import { useEffect, useMemo, useState, type FormEvent, type ReactElement } from "react";
import {
  SUGGESTION_DESCRIPTION_MAX_LENGTH,
  SUGGESTION_STATUS_LABELS,
  SUGGESTION_STATUSES,
  SUGGESTION_TITLE_MAX_LENGTH,
  SUGGESTION_TYPE_LABELS,
  SUGGESTION_TYPES,
  validateSuggestionInput,
  type SuggestionStatus,
  type SuggestionType,
  type UserSuggestion,
} from "../../domain/suggestions";
import { resolveCurrentAppVersion } from "../../stores/appUpdatesStore";
import { useSuggestionsStore } from "../../stores/suggestionsStore";
import { Alert } from "../Alert/Alert";
import { Badge } from "../Badge/Badge";
import { Button } from "../Button/Button";
import { Card, CardBody } from "../Card/Card";
import { Fieldset } from "../Fieldset/Fieldset";

interface SuggestionsSectionProps {
  userId: string | null;
}

interface AdminDraft {
  status: SuggestionStatus;
  resolutionNote: string;
  resolvedInVersion: string;
}

const getTypeBadgeVariant = (type: SuggestionType): "info" | "accent" | "error" => {
  if (type === "bug") return "error";
  if (type === "melhoria") return "accent";
  return "info";
};

const getStatusBadgeVariant = (
  status: SuggestionStatus,
): "info" | "warning" | "success" | "default" => {
  if (status === "atendida") return "success";
  if (status === "em_analise") return "warning";
  if (status === "arquivada") return "default";
  return "info";
};

const formatSuggestionDate = (isoDate: string): string => {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
};

/**
 * Profile section allowing users to submit suggestions, improvements, and bug reports,
 * track their status, and (for admins) manage and mark suggestions as attended.
 */
export const SuggestionsSection = ({ userId }: SuggestionsSectionProps): ReactElement => {
  const mySuggestions = useSuggestionsStore((state) => state.mySuggestions);
  const unreadAttended = useSuggestionsStore((state) => state.unreadAttended);
  const adminSuggestions = useSuggestionsStore((state) => state.adminSuggestions);
  const isAdmin = useSuggestionsStore((state) => state.isAdmin);
  const loading = useSuggestionsStore((state) => state.loading);
  const adminLoading = useSuggestionsStore((state) => state.adminLoading);
  const submitting = useSuggestionsStore((state) => state.submitting);
  const storeError = useSuggestionsStore((state) => state.error);
  const loadMySuggestions = useSuggestionsStore((state) => state.loadMySuggestions);
  const loadAdminContext = useSuggestionsStore((state) => state.loadAdminContext);
  const submitSuggestion = useSuggestionsStore((state) => state.submitSuggestion);
  const updateAdminSuggestion = useSuggestionsStore((state) => state.updateAdminSuggestion);
  const openModal = useSuggestionsStore((state) => state.openModal);
  const clearError = useSuggestionsStore((state) => state.clearError);

  const [type, setType] = useState<SuggestionType>("sugestao");
  const [title, setTitle] = useState<string>("");
  const [description, setDescription] = useState<string>("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [adminStatusFilter, setAdminStatusFilter] = useState<SuggestionStatus | "todas">("todas");
  const [adminTypeFilter, setAdminTypeFilter] = useState<SuggestionType | "todos">("todos");
  const [adminDrafts, setAdminDrafts] = useState<Record<string, AdminDraft>>({});

  const currentAppVersion = resolveCurrentAppVersion();

  useEffect(() => {
    if (!userId) return;
    void loadMySuggestions(userId);
    void loadAdminContext(userId);
  }, [userId, loadMySuggestions, loadAdminContext]);

  const filteredAdminSuggestions = useMemo(() => {
    return adminSuggestions.filter((item) => {
      const matchesStatus = adminStatusFilter === "todas" || item.status === adminStatusFilter;
      const matchesType = adminTypeFilter === "todos" || item.type === adminTypeFilter;
      return matchesStatus && matchesType;
    });
  }, [adminSuggestions, adminStatusFilter, adminTypeFilter]);

  const getAdminDraft = (item: UserSuggestion): AdminDraft =>
    adminDrafts[item.id] ?? {
      status: item.status,
      resolutionNote: item.resolution_note ?? "",
      resolvedInVersion: item.resolved_in_version ?? "",
    };

  const updateDraftField = (
    item: UserSuggestion,
    patch: Partial<AdminDraft>,
  ): void => {
    const current = getAdminDraft(item);
    setAdminDrafts((prev) => ({
      ...prev,
      [item.id]: { ...current, ...patch },
    }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!userId) return;

    setLocalError(null);
    clearError();

    const validation = validateSuggestionInput({ type, title, description });
    if (!validation.ok) {
      setLocalError(validation.error);
      return;
    }

    const created = await submitSuggestion(userId, {
      type: validation.data.type,
      title: validation.data.title,
      description: validation.data.description,
      appVersion: currentAppVersion,
    });

    if (created) {
      setTitle("");
      setDescription("");
      setType("sugestao");
    }
  };

  const handleAdminSave = async (
    item: UserSuggestion,
    forcedStatus?: SuggestionStatus,
  ): Promise<void> => {
    const draft = getAdminDraft(item);
    const targetStatus = forcedStatus ?? draft.status;
    const updated = await updateAdminSuggestion(item.id, {
      status: targetStatus,
      resolution_note: draft.resolutionNote.trim() || null,
      resolved_in_version:
        targetStatus === "atendida"
          ? draft.resolvedInVersion.trim() || currentAppVersion
          : null,
    });

    if (updated) {
      setAdminDrafts((prev) => ({
        ...prev,
        [item.id]: {
          status: updated.status,
          resolutionNote: updated.resolution_note ?? "",
          resolvedInVersion: updated.resolved_in_version ?? "",
        },
      }));
    }
  };

  const activeError = localError ?? storeError;

  return (
    <section id="suggestions-section" aria-label="Sugestões, melhorias e correções de bugs">
      <Card className="card form mb-4" testId="profile-suggestions-card">
        <CardBody className="py-2 space-y-4">
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div>
              <p className="section-title text-xs font-semibold uppercase tracking-wider">
                Feedback do usuário
              </p>
              <h2 className="text-lg font-semibold text-base-content">
                Sugestões, melhorias e bugs
              </h2>
              <p className="text-sm text-base-content/75 mt-0.5">
                Envie uma ideia, melhoria ou reporte um problema. Você será notificado assim que
                sua solicitação for atendida.
              </p>
            </div>
            {unreadAttended.length > 0 && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="min-h-11 sm:min-h-9 shrink-0"
                onClick={openModal}
                data-testid="open-attended-suggestions-modal-button"
              >
                {unreadAttended.length === 1
                  ? "1 atendida"
                  : `${unreadAttended.length} atendidas`}
              </Button>
            )}
          </div>

          {activeError && <Alert type="error">{activeError}</Alert>}

          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3">
            <Fieldset legend="Tipo">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de registro">
                {SUGGESTION_TYPES.map((option) => {
                  const selected = type === option;
                  return (
                    <Button
                      key={option}
                      type="button"
                      variant={selected ? "primary" : "ghost"}
                      size="sm"
                      className={`min-h-11 sm:min-h-9 ${
                        selected ? "" : "border border-base-300"
                      }`}
                      aria-pressed={selected}
                      onClick={() => setType(option)}
                      data-testid={`suggestion-type-${option}`}
                    >
                      {SUGGESTION_TYPE_LABELS[option]}
                    </Button>
                  );
                })}
              </div>
            </Fieldset>

            <div className="form-control">
              <label htmlFor="suggestion-title" className="label py-1">
                <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/80">
                  Título
                </span>
              </label>
              <input
                id="suggestion-title"
                type="text"
                className="input input-bordered w-full min-h-11"
                placeholder="Ex.: Filtrar itens vencendo em 7 dias"
                maxLength={SUGGESTION_TITLE_MAX_LENGTH}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                disabled={submitting}
                data-testid="suggestion-title-input"
              />
            </div>

            <div className="form-control">
              <label htmlFor="suggestion-description" className="label py-1">
                <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/80">
                  Detalhes
                </span>
              </label>
              <textarea
                id="suggestion-description"
                className="textarea textarea-bordered w-full min-h-24"
                placeholder="Conte como isso ajudaria no dia a dia ou como reproduzir o bug..."
                maxLength={SUGGESTION_DESCRIPTION_MAX_LENGTH}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                disabled={submitting}
                data-testid="suggestion-description-input"
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              className="w-full sm:w-auto min-h-11"
              disabled={submitting || !userId}
              data-testid="suggestion-submit-button"
            >
              {submitting ? "Enviando..." : "Enviar registro"}
            </Button>
          </form>

          <div className="pt-2 border-t border-base-300 space-y-2.5">
            <h3 className="text-sm font-semibold text-base-content/85">Minhas sugestões</h3>

            {loading ? (
              <div className="space-y-2" data-testid="my-suggestions-loading">
                <div className="skeleton h-14 w-full rounded-lg" />
                <div className="skeleton h-14 w-full rounded-lg" />
              </div>
            ) : mySuggestions.length === 0 ? (
              <p className="text-sm text-base-content/70" data-testid="my-suggestions-empty">
                Você ainda não enviou nenhuma sugestão, melhoria ou relato de bug.
              </p>
            ) : (
              <div className="space-y-2.5" data-testid="my-suggestions-list">
                {mySuggestions.map((item) => {
                  const isUnreadAttended =
                    item.status === "atendida" && item.notified_seen_at === null;
                  return (
                    <article
                      key={item.id}
                      className={`rounded-lg border p-3 space-y-1.5 bg-base-200/40 ${
                        isUnreadAttended ? "border-success/50" : "border-base-300"
                      }`}
                      data-testid={`my-suggestion-card-${item.id}`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Badge variant={getTypeBadgeVariant(item.type)} size="sm">
                            {SUGGESTION_TYPE_LABELS[item.type]}
                          </Badge>
                          <Badge variant={getStatusBadgeVariant(item.status)} size="sm">
                            {SUGGESTION_STATUS_LABELS[item.status]}
                          </Badge>
                          {isUnreadAttended && (
                            <Badge variant="success" size="sm">
                              Nova resposta
                            </Badge>
                          )}
                        </div>
                        <span className="text-xs text-base-content/65">
                          {formatSuggestionDate(item.created_at)}
                        </span>
                      </div>

                      <strong className="block text-sm text-base-content break-words">
                        {item.title}
                      </strong>
                      <p className="text-xs text-base-content/80 whitespace-pre-wrap break-words">
                        {item.description}
                      </p>

                      {item.resolution_note && (
                        <div className="mt-2 rounded-md border border-success/30 bg-success/10 px-3 py-2 text-xs text-base-content/90">
                          <span className="font-semibold block mb-0.5">
                            Retorno do atendimento
                            {item.resolved_in_version ? ` (v${item.resolved_in_version})` : ""}:
                          </span>
                          <span>{item.resolution_note}</span>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </CardBody>
      </Card>

      {isAdmin && (
        <Card className="card form mb-4" testId="admin-suggestions-panel">
          <CardBody className="py-2 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="section-title text-xs font-semibold uppercase tracking-wider">
                  Administração
                </p>
                <h2 className="text-lg font-semibold text-base-content">
                  Gerenciar sugestões dos usuários
                </h2>
              </div>
              <Badge variant="primary" size="sm">
                {adminSuggestions.length} no total
              </Badge>
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por status">
              {(["todas", ...SUGGESTION_STATUSES] as const).map((statusOption) => {
                const active = adminStatusFilter === statusOption;
                return (
                  <Button
                    key={statusOption}
                    type="button"
                    variant={active ? "primary" : "ghost"}
                    size="sm"
                    className={`min-h-10 ${active ? "" : "border border-base-300"}`}
                    onClick={() => setAdminStatusFilter(statusOption)}
                    data-testid={`admin-filter-${statusOption}`}
                  >
                    {statusOption === "todas" ? "Todas" : SUGGESTION_STATUS_LABELS[statusOption]}
                  </Button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por tipo">
              {(["todos", ...SUGGESTION_TYPES] as const).map((typeOption) => {
                const active = adminTypeFilter === typeOption;
                return (
                  <Button
                    key={typeOption}
                    type="button"
                    variant={active ? "secondary" : "ghost"}
                    size="sm"
                    className={`min-h-10 ${active ? "" : "border border-base-300"}`}
                    onClick={() => setAdminTypeFilter(typeOption)}
                    data-testid={`admin-type-filter-${typeOption}`}
                  >
                    {typeOption === "todos" ? "Todos os tipos" : SUGGESTION_TYPE_LABELS[typeOption]}
                  </Button>
                );
              })}
            </div>

            {adminLoading ? (
              <div className="skeleton h-20 w-full rounded-lg" />
            ) : filteredAdminSuggestions.length === 0 ? (
              <p className="text-sm text-base-content/70">
                Nenhuma sugestão encontrada neste filtro.
              </p>
            ) : (
              <div className="space-y-3" data-testid="admin-suggestions-list">
                {filteredAdminSuggestions.map((item) => {
                  const draft = getAdminDraft(item);
                  return (
                    <article
                      key={item.id}
                      className="rounded-lg border border-base-300 bg-base-200/30 p-3 space-y-2.5"
                      data-testid={`admin-suggestion-item-${item.id}`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Badge variant={getTypeBadgeVariant(item.type)} size="sm">
                            {SUGGESTION_TYPE_LABELS[item.type]}
                          </Badge>
                          <Badge variant={getStatusBadgeVariant(item.status)} size="sm">
                            {SUGGESTION_STATUS_LABELS[item.status]}
                          </Badge>
                        </div>
                        <span className="text-xs text-base-content/70">
                          {item.author_name ?? "Usuário"} · {formatSuggestionDate(item.created_at)}
                        </span>
                      </div>

                      <strong className="block text-sm text-base-content break-words">
                        {item.title}
                      </strong>
                      <p className="text-xs text-base-content/80 whitespace-pre-wrap break-words">
                        {item.description}
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <select
                          aria-label={`Status de ${item.title}`}
                          className="select select-bordered select-sm min-h-10 w-full"
                          value={draft.status}
                          onChange={(event) =>
                            updateDraftField(item, {
                              status: event.target.value as SuggestionStatus,
                            })
                          }
                          data-testid={`admin-status-select-${item.id}`}
                        >
                          {SUGGESTION_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {SUGGESTION_STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>

                        <input
                          type="text"
                          aria-label={`Versão entregue de ${item.title}`}
                          className="input input-bordered input-sm min-h-10 w-full"
                          placeholder="Versão (ex: 1.47.0)"
                          value={draft.resolvedInVersion}
                          onChange={(event) =>
                            updateDraftField(item, {
                              resolvedInVersion: event.target.value,
                            })
                          }
                          data-testid={`admin-version-input-${item.id}`}
                        />
                      </div>

                      <textarea
                        aria-label={`Nota de retorno de ${item.title}`}
                        className="textarea textarea-bordered textarea-sm w-full min-h-16"
                        placeholder="Mensagem opcional enviada ao usuário quando atendida..."
                        value={draft.resolutionNote}
                        onChange={(event) =>
                          updateDraftField(item, { resolutionNote: event.target.value })
                        }
                        data-testid={`admin-note-input-${item.id}`}
                      />

                      <div className="flex flex-wrap gap-2">
                        {item.status !== "atendida" && (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            className="min-h-11 sm:min-h-9"
                            disabled={submitting}
                            onClick={() => void handleAdminSave(item, "atendida")}
                            data-testid={`admin-attend-button-${item.id}`}
                          >
                            Marcar como atendida
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="border border-base-300 min-h-11 sm:min-h-9"
                          disabled={submitting}
                          onClick={() => void handleAdminSave(item)}
                          data-testid={`admin-save-button-${item.id}`}
                        >
                          Salvar status
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </CardBody>
        </Card>
      )}
    </section>
  );
};
