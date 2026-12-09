import type { FormEvent } from "react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { EyeInvisibleOutlined, EyeOutlined } from "@ant-design/icons";
import { Alert } from "../components/Alert/Alert";
import { Button } from "../components/Button/Button";
import { Card, CardBody } from "../components/Card/Card";
import { Input } from "../components/Input/Input";
import { supabase } from "../lib/supabase";
import { restoreGroupContext } from "../lib/webData";
import { useAuthStore } from "../stores/authStore";
import { getPersistedGroupSnapshotForUser, useGroupStore } from "../stores/groupStore";

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    if (data.user) {
      const userName = data.user.user_metadata?.nome ?? data.user.email ?? "";
      useGroupStore.getState().setSnapshotUserId(data.user.id);
      const persistedSnapshot = getPersistedGroupSnapshotForUser(data.user.id);

      const currentGroupId =
        useGroupStore.getState().groupId ??
        useGroupStore.getState().lastGroupId ??
        persistedSnapshot?.lastGroupId ??
        persistedSnapshot?.groupId ??
        null;
      const context = await restoreGroupContext(data.user.id, currentGroupId);
      useGroupStore.getState().setAllGroups(context.groups);

      let destination = "/group";
      if (context.group) {
        useGroupStore
          .getState()
          .setGroup(context.group.id, context.group.nome, context.group.codigo_convite);
        useGroupStore.getState().setListId(context.listId ?? null);
        destination = "/list";
      } else if (
        persistedSnapshot?.lastGroupId &&
        persistedSnapshot.groupName &&
        persistedSnapshot.groupCode
      ) {
        useGroupStore
          .getState()
          .setGroup(
            persistedSnapshot.lastGroupId,
            persistedSnapshot.groupName,
            persistedSnapshot.groupCode,
          );
        useGroupStore
          .getState()
          .setListId(persistedSnapshot.lastListId ?? persistedSnapshot.listId ?? null);
        destination = "/list";
      } else {
        useGroupStore.getState().clearGroup();
      }

      // Set authenticated user only after group context resolves so PublicOnly never flashes /group.
      useAuthStore.getState().setUser(data.user.id, userName);
      navigate(destination, { replace: true });
    }

    setLoading(false);
  };

  return (
    <main className="page auth min-h-[calc(100vh-10rem)] flex flex-col justify-center">
      <Card>
        <CardBody className="py-6">
          <h1 className="text-2xl font-bold text-base-content">Entrar</h1>
          <p className="text-sm text-base-content/70 mt-1">
            Acesse sua conta para gerenciar lista e estoque
          </p>

          <form onSubmit={onSubmit} className="form mt-6">
            <Input
              label="E-mail"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              autoComplete="email"
              required
              className="min-h-11"
              data-testid="login-email"
            />
            <div className="relative">
              <Input
                label="Senha"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                className="min-h-11 pr-12"
                data-testid="login-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((previous) => !previous)}
                className="btn btn-ghost btn-xs btn-circle min-h-9 min-w-9 h-9 w-9 absolute right-1.5 bottom-1 text-base-content/70 hover:text-base-content"
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                data-testid="login-toggle-password"
              >
                {showPassword ? <EyeInvisibleOutlined /> : <EyeOutlined />}
              </button>
            </div>

            {error && (
              <Alert type="error" data-testid="login-error">
                {error}
              </Alert>
            )}

            <Button
              type="submit"
              disabled={loading}
              className="w-full min-h-11"
              data-testid="login-submit"
            >
              {loading ? "Entrando..." : "Entrar"}
            </Button>
          </form>

          <div className="mt-6 pt-4 border-t border-base-300 text-center text-sm text-base-content/80">
            <span>Não tem conta? </span>
            <button
              type="button"
              onClick={() => navigate("/register")}
              className="font-semibold text-base-content underline underline-offset-2 hover:opacity-80 cursor-pointer min-h-11 inline-flex items-center px-1"
              data-testid="login-register-link"
            >
              Criar conta
            </button>
          </div>
        </CardBody>
      </Card>
    </main>
  );
}
