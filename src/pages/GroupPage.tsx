/** @jsxImportSource react */
import { type ChangeEvent, type FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert } from "../components/Alert/Alert";
import { Badge } from "../components/Badge/Badge";
import { Button } from "../components/Button/Button";
import { Card, CardBody } from "../components/Card/Card";
import { Input } from "../components/Input/Input";
import { normalizeInviteCode } from "../domain/listRules";
import {
  createGroupForCurrentUser,
  deleteGroup,
  ensureActiveListForGroup,
  joinGroupByCode,
  leaveGroup,
  loadUserGroups,
} from "../lib/webData";
import { useAuthStore } from "../stores/authStore";
import { useGroupStore } from "../stores/groupStore";

export function GroupPage() {
  const [groupName, setGroupName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successCode, setSuccessCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const navigate = useNavigate();
  const userId = useAuthStore((state) => state.userId);
  const userName = useAuthStore((state) => state.userName);
  const groupId = useGroupStore((state) => state.groupId);
  const groupNameActive = useGroupStore((state) => state.groupName);
  const groupCode = useGroupStore((state) => state.groupCode);
  const allGroups = useGroupStore((state) => state.allGroups);
  const setGroup = useGroupStore((state) => state.setGroup);
  const setListId = useGroupStore((state) => state.setListId);
  const setAllGroups = useGroupStore((state) => state.setAllGroups);
  const clearGroup = useGroupStore((state) => state.clearGroup);

  useEffect(() => {
    async function syncGroups() {
      if (!userId) return;
      const groups = await loadUserGroups(userId);
      setAllGroups(groups);
    }

    syncGroups().catch((syncError) => setError(syncError.message));
  }, [setAllGroups, userId]);

  async function refreshGroups() {
    if (!userId) return;
    const groups = await loadUserGroups(userId);
    setAllGroups(groups);
  }

  async function handleCreateGroup(e: FormEvent) {
    e.preventDefault();
    if (!groupName.trim() || !userId) return;

    setLoading(true);
    setError(null);

    try {
      const created = await createGroupForCurrentUser(groupName.trim());
      setGroup(created.groupId, created.groupName, created.inviteCode);
      setListId(created.listId);
      setSuccessCode(created.inviteCode);
      await refreshGroups();
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Falha ao criar grupo",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleJoinGroup(e: FormEvent) {
    e.preventDefault();
    if (!inviteCode.trim() || !userId) return;

    setLoading(true);
    setError(null);

    try {
      const joined = await joinGroupByCode(
        normalizeInviteCode(inviteCode),
        userId,
      );
      setGroup(joined.groupId, joined.groupName, joined.inviteCode);
      setListId(joined.listId);
      setSuccessCode(null);
      await refreshGroups();
      navigate("/list");
    } catch (joinError) {
      setError(
        joinError instanceof Error
          ? joinError.message
          : "Falha ao entrar no grupo",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleUseGroup(targetGroupId: string) {
    if (!userId) return;

    const targetGroup = allGroups.find((group) => group.id === targetGroupId);
    if (!targetGroup) return;

    setLoading(true);
    setError(null);

    try {
      setGroup(targetGroup.id, targetGroup.nome, targetGroup.codigo_convite);
      const activeList = await ensureActiveListForGroup(targetGroup.id);
      setListId(activeList.id);
      navigate("/list");
    } catch (switchError) {
      setError(
        switchError instanceof Error
          ? switchError.message
          : "Falha ao trocar de grupo",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleLeaveGroup() {
    if (!groupId || !userId) return;

    setLoading(true);
    setError(null);

    try {
      await leaveGroup(groupId, userId);
      clearGroup();
      await refreshGroups();
      navigate("/group");
    } catch (leaveError) {
      setError(
        leaveError instanceof Error
          ? leaveError.message
          : "Falha ao sair do grupo",
      );
    } finally {
      setLoading(false);
    }
  }

  const copyInviteCode = async (): Promise<void> => {
    if (!groupCode || !navigator.clipboard) return;
    await navigator.clipboard.writeText(groupCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 2000);
  };

  return (
    <main className="page">
      <Card className="mb-6">
        <CardBody className="py-5">
          <h1 className="text-2xl font-bold mb-2">Grupo</h1>
          <p>
            {userName
              ? `Olá, ${userName}`
              : "Crie ou entre em um grupo para continuar."}
          </p>

          {error && (
            <div className="mt-4">
              <Alert type="error">{error}</Alert>
            </div>
          )}

          <section className="mt-6 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="text-xl font-semibold" data-testid="group-heading">
                {groupNameActive ?? "Nenhum grupo ativo"}
              </h2>
              {groupCode ? (
                <Badge variant="info" className="font-mono">
                  {groupCode}
                </Badge>
              ) : (
                <p className="muted text-sm">Nenhum código disponível no momento.</p>
              )}
            </div>
            {groupId && (
              <div className="actions-row pt-1">
                <Button
                  type="button"
                  variant="primary"
                  className="min-h-11 sm:min-h-9"
                  onClick={() => navigate("/list")}
                >
                  Ir para a lista
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="border border-base-300 min-h-11 sm:min-h-9"
                  onClick={copyInviteCode}
                >
                  {copiedCode ? "Código copiado!" : "Copiar código"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="btn-outline btn-error min-h-11 sm:min-h-9"
                  onClick={handleLeaveGroup}
                  disabled={loading}
                  data-testid="leave-group-button"
                >
                  Sair do grupo
                </Button>
              </div>
            )}
          </section>
        </CardBody>
      </Card>

      {successCode && (
        <Card className="mb-6">
          <CardBody className="py-5">
            <h2 className="text-2xl font-bold mb-4">Convite criado</h2>
            <Badge variant="success">{successCode}</Badge>
            <p className="muted mt-3">
              Compartilhe este código com quem vai participar do grupo.
            </p>
            <div className="actions-row mt-4">
              <Button type="button" onClick={copyInviteCode}>
                Copiar código
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => navigate("/list")}
              >
                Continuar
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <Card>
          <CardBody className="py-5">
            <h2 className="text-xl font-bold mb-4">Entrar com código</h2>
            <form className="form" onSubmit={handleJoinGroup}>
                <Input
                  label="Código do Convite"
                  placeholder="EX: ABC123XY"
                  value={inviteCode}
                  onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    setInviteCode(e.target.value)
                  }
                  data-testid="join-group-code"
                />
                <Button type="submit" disabled={loading} className="w-full" data-testid="join-group-button">
                  {loading ? "Entrando..." : "Participar do Grupo"}
                </Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="py-5">
            <h2 className="text-xl font-bold mb-4">Novo grupo</h2>
            <form className="form" onSubmit={handleCreateGroup}>
                <Input
                  label="Nome do grupo"
                  placeholder="Ex: Minha Casa"
                  value={groupName}
                  onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    setGroupName(e.target.value)
                  }
                  data-testid="create-group-name"
                />
                <Button type="submit" disabled={loading} className="w-full" variant="secondary" data-testid="create-group-button">
                  {loading ? "Salvando..." : "Criar Grupo"}
                </Button>
            </form>
          </CardBody>
        </Card>
      </div>

      <Card className="mt-6">
        <CardBody className="py-5">
          <h2 className="text-2xl font-bold mb-4">Meus grupos</h2>
          {allGroups.length === 0 ? (
            <p className="muted">Nenhum grupo encontrado.</p>
          ) : (
            <div className="stack-list">
              {allGroups.map((group) => (
                <article
                  key={group.id}
                  className={`group-item flex-wrap rounded-lg border p-3 ${
                    group.id === groupId
                      ? "active border-primary/60 bg-primary/5"
                      : "border-base-300 bg-base-200/30"
                  }`.trim()}
                >
                  <div className="flex-1">
                    <strong>{group.nome}</strong>
                    <p className="text-xs font-mono">{group.codigo_convite}</p>
                  </div>
                  <div className="actions-row">
                    {group.id !== groupId ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleUseGroup(group.id)}
                        disabled={loading}
                      >
                        Usar
                      </Button>
                    ) : (
                      <Badge variant="primary">Ativo</Badge>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-error hover:bg-error/10"
                      onClick={async () => {
                        if (!userId) return;
                        if (!confirm(`Tem certeza que deseja SAIR do grupo "${group.nome}"?`)) return;
                        setLoading(true);
                        try {
                          await leaveGroup(group.id, userId);
                          if (group.id === groupId) {
                            clearGroup();
                          }
                          await refreshGroups();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : "Erro ao sair");
                        } finally {
                          setLoading(false);
                        }
                      }}
                      disabled={loading}
                    >
                      Sair
                    </Button>
                    {group.created_by === userId && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-error hover:bg-error/20 font-bold"
                        onClick={async () => {
                          if (!confirm(`⚠️ AVISO: Isso excluirá o grupo "${group.nome}" e TODOS os seus dados (estoque, listas, etc) para TODOS os membros. Tem certeza?`)) return;
                          setLoading(true);
                          try {
                            await deleteGroup(group.id);
                            if (group.id === groupId) {
                              clearGroup();
                            }
                            await refreshGroups();
                          } catch (err) {
                            setError(err instanceof Error ? err.message : "Erro ao excluir");
                          } finally {
                            setLoading(false);
                          }
                        }}
                        disabled={loading}
                      >
                        Excluir
                      </Button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </main>
  );
}
