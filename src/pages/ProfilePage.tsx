import type { ReactElement } from "react";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeftOutlined } from "@ant-design/icons";
import { Alert } from "../components/Alert/Alert";
import { Badge } from "../components/Badge/Badge";
import { Button } from "../components/Button/Button";
import { Card, CardBody } from "../components/Card/Card";
import { ExpiryAlertSettings } from "../components/ExpiryAlertSettings/ExpiryAlertSettings";
import { Fieldset } from "../components/Fieldset/Fieldset";
import { McpKeysSection } from "../components/McpKeysSection/McpKeysSection";
import { SuggestionsSection } from "../components/SuggestionsSection/SuggestionsSection";
import ThemeSelector from "../components/ThemeSelector/ThemeSelector";
import { useAppMode } from "../hooks/useAppMode";
import {
  FONT_SIZE_LABELS,
  FONT_SIZE_OPTIONS,
  useFontSizePreference,
} from "../hooks/usePreferences";
import { supabase } from "../lib/supabase";
import {
  ensureActiveListForGroup,
  loadMembers,
  loadUserGroups,
  type MemberRecord,
} from "../lib/webData";
import { useAuthStore } from "../stores/authStore";
import { useExpiryAlertStore } from "../stores/expiryAlertStore";
import { useGroupStore } from "../stores/groupStore";
import { useFreezerStore } from "../stores/freezerStore";
import { useStockStore } from "../stores/stockStore";
import { useBeverageStore } from "../stores/beverageStore";
import { useSyncStore } from "../stores/syncStore";
import { clearCachedListItems } from "../lib/listOfflineSupport";
import { clearOfflineQueue } from "../lib/offlineQueue";
import {
  resolveAppChangelogEntries,
  resolveCurrentAppVersion,
  useAppUpdatesStore,
} from "../stores/appUpdatesStore";
import { renderChangelogText } from "../utils/changelogText";

export const ProfilePage = (): ReactElement => {
  const navigate = useNavigate();
  const location = useLocation();
  const userName = useAuthStore((state) => state.userName);
  const userId = useAuthStore((state) => state.userId);
  const groupId = useGroupStore((state) => state.groupId);
  const groupName = useGroupStore((state) => state.groupName);
  const groupCode = useGroupStore((state) => state.groupCode);
  const allGroups = useGroupStore((state) => state.allGroups);
  const setGroup = useGroupStore((state) => state.setGroup);
  const setListId = useGroupStore((state) => state.setListId);
  const setAllGroups = useGroupStore((state) => state.setAllGroups);
  const clearAllGroupState = useGroupStore((state) => state.clearAllGroupState);
  const clearStock = useStockStore((state) => state.clearStock);
  const clearFreezer = useFreezerStore((state) => state.clearFreezer);
  const clearBeverages = useBeverageStore((state) => state.clearBeverages);
  const { fontSize, setFontSize } = useFontSizePreference();
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { isShared } = useAppMode();
  const openUpdatesModal = useAppUpdatesStore((state) => state.openModal);
  const currentAppVersion = resolveCurrentAppVersion();
  const changelogEntries = resolveAppChangelogEntries();
  const appTitle = isShared ? "NossoEstoque" : "MeuEstoque";
  const appName = appTitle.toLowerCase();

  useEffect(() => {
    const loadProfileData = async (): Promise<void> => {
      if (!userId) return;

      try {
        const groups = await loadUserGroups(userId);
        setAllGroups(groups);

        if (groupId) {
          const groupMembers = await loadMembers(groupId, { id: userId, name: userName });
          setMembers(groupMembers);
        } else {
          setMembers([]);
        }
      } catch (profileError) {
        setError(profileError instanceof Error ? profileError.message : "Falha ao carregar perfil");
      }
    };

    void loadProfileData();
  }, [groupId, setAllGroups, userId, userName]);

  useEffect(() => {
    if (location.hash !== "#suggestions-section") return;
    const section = document.getElementById("suggestions-section");
    if (section && typeof section.scrollIntoView === "function") {
      section.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [location.hash]);

  const handleSwitchGroup = async (targetGroupId: string): Promise<void> => {
    const targetGroup = allGroups.find((group) => group.id === targetGroupId);
    if (!targetGroup) return;

    setLoading(true);
    setError(null);

    try {
      setGroup(targetGroup.id, targetGroup.nome, targetGroup.codigo_convite);
      const list = await ensureActiveListForGroup(targetGroup.id);
      setListId(list.id);
      navigate("/list");
    } catch (switchError) {
      setError(switchError instanceof Error ? switchError.message : "Falha ao trocar de grupo");
    } finally {
      setLoading(false);
    }
  };

  const handleCopyCode = async (): Promise<void> => {
    if (!groupCode || !navigator.clipboard) return;

    await navigator.clipboard.writeText(groupCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleLogout = async (): Promise<void> => {
    setLoading(true);
    setError(null);

    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        throw new Error(signOutError.message);
      }

      useAuthStore.getState().clearUser();
      useExpiryAlertStore.getState().clearPreferences();
      clearAllGroupState();
      clearStock();
      clearFreezer();
      clearBeverages();
      clearCachedListItems();
      void clearOfflineQueue();
      useSyncStore.getState().resetSyncState();
      navigate("/login");
    } catch (logoutError) {
      setError(logoutError instanceof Error ? logoutError.message : "Falha ao sair");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="page pb-28 sm:pb-24">
      <header className="space-y-4 mb-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <p className="text-xs uppercase tracking-[0.12em] text-base-content/75 font-semibold">
              Configurações
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">Perfil</h1>
            <p className="text-sm text-base-content/70">{userName ?? "Usuário autenticado"}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1.5 min-h-11 sm:min-h-9"
            onClick={() => navigate("/list")}
          >
            <ArrowLeftOutlined aria-hidden="true" />
            <span>Voltar</span>
          </Button>
        </div>
      </header>

      {error && <Alert type="error">{error}</Alert>}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start mb-4">
        <Card className="card form !my-0">
          <CardBody className="py-2 space-y-3">
            <p className="section-title text-xs font-semibold uppercase tracking-wider">
              Preferências do app
            </p>
            <Fieldset legend="Tema">
              <ThemeSelector />
            </Fieldset>

            <Fieldset legend="Tamanho da fonte">
              <div className="flex flex-wrap gap-2">
                {FONT_SIZE_OPTIONS.map((size) => (
                  <Button
                    key={size}
                    variant={fontSize === size ? "primary" : "ghost"}
                    size="sm"
                    className={`min-h-11 sm:min-h-9 ${fontSize === size ? "" : "border border-base-300"}`}
                    onClick={() => setFontSize(size)}
                    data-testid={`font-size-option-${size}`}
                  >
                    {FONT_SIZE_LABELS[size]}
                  </Button>
                ))}
              </div>
            </Fieldset>
          </CardBody>
        </Card>

        <ExpiryAlertSettings userId={userId} className="!my-0" />

        <div className="md:col-span-2 xl:col-span-1 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4 items-start">
          <Card className="card form !my-0">
            <CardBody className="py-2 space-y-3">
              <p className="section-title text-xs font-semibold uppercase tracking-wider">
                Grupo ativo
              </p>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-lg font-semibold text-base-content">{groupName ?? "Sem grupo"}</h2>
                {groupCode ? (
                  <Badge variant="info" className="font-mono text-xs">
                    {groupCode}
                  </Badge>
                ) : (
                  <span className="text-xs muted">Sem código</span>
                )}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  className="min-h-11 sm:min-h-9"
                  onClick={() => void handleCopyCode()}
                  disabled={!groupCode}
                  data-testid="profile-copy-code-button"
                >
                  {copiedCode ? "Código copiado!" : "Copiar código"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="border border-base-300 min-h-11 sm:min-h-9"
                  onClick={() => navigate("/group")}
                  data-testid="manage-groups-button"
                >
                  Gerenciar grupos
                </Button>
              </div>
            </CardBody>
          </Card>

          <Card className="card form !my-0">
            <CardBody className="py-2 space-y-3">
              <p className="section-title text-xs font-semibold uppercase tracking-wider">Conta</p>
              <p className="text-sm text-base-content/80">{userName ?? "Usuário autenticado"}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="btn-outline btn-error min-h-11 sm:min-h-9"
                  onClick={() => void handleLogout()}
                  disabled={loading}
                  data-testid="logout-button"
                >
                  Sair da conta
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>

      <Card className="card form mb-4">
        <CardBody className="py-2 space-y-3">
          <h2 className="text-lg font-semibold text-base-content">Membros</h2>
          {members.length === 0 ? (
            <p className="muted">Nenhum membro encontrado.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {members.map((member) => (
                <Badge key={member.id} variant="info">
                  {member.nome}
                </Badge>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Card className="card form mb-4">
        <CardBody className="py-2 space-y-3">
          <h2 className="text-lg font-semibold text-base-content">Trocar grupo</h2>
          {allGroups.length === 0 ? (
            <p className="muted">Nenhum grupo disponível.</p>
          ) : (
            <div className="stack-list">
              {allGroups.map((group) => {
                const isCurrent = group.id === groupId;
                return (
                  <article
                    key={group.id}
                    className="group-item min-w-0 rounded-lg border border-base-300 bg-base-200/30 p-3"
                  >
                    <div className="min-w-0">
                      <strong className="block truncate">{group.nome}</strong>
                      <p className="text-xs muted">{group.codigo_convite}</p>
                    </div>
                    {isCurrent ? (
                      <Badge variant="primary" size="sm">
                        Ativo
                      </Badge>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        className="border border-base-300 shrink-0"
                        onClick={() => void handleSwitchGroup(group.id)}
                        disabled={loading}
                      >
                        Usar
                      </Button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>

      <Card className="card form mb-4">
        <CardBody className="py-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-semibold text-base-content !mb-0">
              Integração IA (MCP Server)
            </h2>
            <Badge variant="primary" className="text-xs">
              BETA
            </Badge>
          </div>
          <p className="text-sm text-base-content/80 mb-4">
            Conecte seu assistente de IA (Claude Desktop, Cursor, etc) ao seu estoque usando o Model Context Protocol (MCP).
          </p>
          <McpKeysSection appName={appName} appTitle={appTitle} />
        </CardBody>
      </Card>

      <SuggestionsSection userId={userId} />

      <Card className="card form overflow-hidden" testId="profile-about-app-card">
        <CardBody className="min-w-0 py-2">
          <div className="flex items-center justify-between mb-3 gap-2">
            <h2 className="text-lg font-semibold text-base-content !mb-0">Sobre o App</h2>
            <div className="flex items-center gap-2 shrink-0">
              <Badge
                variant="success"
                className="text-xs font-semibold shrink-0"
                data-testid="profile-app-updated-badge"
              >
                Atualizado
              </Badge>
              <Badge
                variant="accent"
                className="font-mono text-xs shrink-0"
                data-testid="profile-app-version-badge"
              >
                v{currentAppVersion}
              </Badge>
            </div>
          </div>

          <div className="space-y-3 min-w-0">
            <h3 className="text-sm font-semibold text-base-content/80">Últimas Atualizações</h3>
            <div
              className="stack-list max-h-64 overflow-y-auto overflow-x-hidden pr-1 min-w-0 space-y-3"
              data-testid="profile-changelog-list"
            >
              {changelogEntries.length === 0 ? (
                <p className="text-sm text-base-content/70 py-2">
                  Versão v{currentAppVersion} instalada.
                </p>
              ) : (
                changelogEntries.map((entry, entryIndex) => (
                  <article
                    key={entry.version}
                    className={`border p-3 rounded-lg bg-base-200/40 min-w-0 overflow-hidden ${
                      entryIndex === 0 ? "border-primary/40" : "border-base-300"
                    }`.trim()}
                  >
                    <div className="flex justify-between items-center gap-2 mb-2 min-w-0">
                      <strong className="text-base-content font-mono text-sm">
                        v{entry.version}
                      </strong>
                      <span className="text-xs text-base-content/70 shrink-0">{entry.date}</span>
                    </div>

                    {entry.features && entry.features.length > 0 && (
                      <div className="mb-2 min-w-0">
                        <span className="text-xs font-semibold uppercase tracking-wider text-base-content/80 mb-1 block">
                          Novidades
                        </span>
                        <ul className="list-disc pl-5 text-sm text-base-content/85 space-y-1 min-w-0">
                          {entry.features.map((feature: string, idx: number) => (
                            <li
                              key={idx}
                              className="leading-snug break-words [overflow-wrap:anywhere]"
                            >
                              {renderChangelogText(feature)}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {entry.fixes && entry.fixes.length > 0 && (
                      <div className="min-w-0">
                        <span className="text-xs font-semibold uppercase tracking-wider text-base-content/80 mb-1 block">
                          Correções
                        </span>
                        <ul className="list-disc pl-5 text-sm text-base-content/85 space-y-1 min-w-0">
                          {entry.fixes.map((fix: string, idx: number) => (
                            <li
                              key={idx}
                              className="leading-snug break-words [overflow-wrap:anywhere]"
                            >
                              {renderChangelogText(fix)}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </article>
                ))
              )}
            </div>

            <Button
              type="button"
              variant="ghost"
              className="btn-outline border-base-300 w-full min-h-11"
              onClick={openUpdatesModal}
              data-testid="profile-reopen-updates-button"
            >
              Reabrir resumo da versão atual
            </Button>
          </div>
        </CardBody>
      </Card>
    </main>
  );
};
