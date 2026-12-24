-- Migration: 20261224_01_create_user_suggestions.sql
-- Objetivo: Sistema de sugestoes, melhorias e correcoes de bugs com notificacao ao usuario quando atendida (GH #142).
-- Adiciona profiles.is_admin (com protecao contra auto-promocao) e tabela public.user_suggestions com RLS e Realtime.

BEGIN;

-- 1. Flag de administrador em public.profiles (preservando RLS existente)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.profiles.is_admin IS
  'Indica se o usuario possui permissao administrativa para gerenciar sugestoes e marca-las como atendidas.';

-- Impede que usuarios comuns promovam a si mesmos a admin via API autenticada
CREATE OR REPLACE FUNCTION public.prevent_profile_is_admin_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.is_admin IS TRUE)
     OR (TG_OP = 'UPDATE' AND NEW.is_admin IS DISTINCT FROM OLD.is_admin)
  THEN
    IF auth.uid() IS NOT NULL AND current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
      RAISE EXCEPTION 'Only service_role can change profiles.is_admin'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_is_admin_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_is_admin_escalation
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_is_admin_escalation();

-- 2. Helper SECURITY DEFINER para checagem de admin em RLS sem recursao
CREATE OR REPLACE FUNCTION public.is_current_user_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND is_admin = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_current_user_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_current_user_admin() TO authenticated;

-- 3. Tabela public.user_suggestions
CREATE TABLE IF NOT EXISTS public.user_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('sugestao', 'melhoria', 'bug')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 120),
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 5 AND 2000),
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'em_analise', 'atendida', 'arquivada')),
  resolution_note text CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 1000),
  resolved_in_version text CHECK (resolved_in_version IS NULL OR char_length(resolved_in_version) <= 40),
  app_version text CHECK (app_version IS NULL OR char_length(app_version) <= 40),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  notified_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.user_suggestions IS
  'Registro de sugestoes, melhorias e correcoes de bugs enviadas por usuarios, com ciclo de atendimento e notificacao.';

-- Indices otimizados para listagem do usuario, painel admin e busca de notificacoes nao vistas
CREATE INDEX IF NOT EXISTS idx_user_suggestions_user_created
  ON public.user_suggestions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_suggestions_status_created
  ON public.user_suggestions (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_suggestions_unread_attended
  ON public.user_suggestions (user_id, resolved_at DESC)
  WHERE status = 'atendida' AND notified_seen_at IS NULL;

-- 4. Trigger de integridade de colunas e auditoria no UPDATE
CREATE OR REPLACE FUNCTION public.handle_user_suggestions_before_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_is_admin boolean;
BEGIN
  NEW.updated_at := now();

  -- Service role (migrations / backend privilegiado) tem passe livre
  IF current_setting('role', true) = 'service_role' OR auth.uid() IS NULL THEN
    IF NEW.status = 'atendida' AND OLD.status IS DISTINCT FROM 'atendida' THEN
      NEW.resolved_at := COALESCE(NEW.resolved_at, now());
      NEW.notified_seen_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  caller_is_admin := public.is_current_user_admin();

  IF NOT caller_is_admin THEN
    -- Usuario comum so pode marcar notified_seen_at na propria sugestao atendida
    IF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.type IS DISTINCT FROM OLD.type
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.description IS DISTINCT FROM OLD.description
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.resolution_note IS DISTINCT FROM OLD.resolution_note
       OR NEW.resolved_in_version IS DISTINCT FROM OLD.resolved_in_version
       OR NEW.app_version IS DISTINCT FROM OLD.app_version
       OR NEW.resolved_at IS DISTINCT FROM OLD.resolved_at
       OR NEW.resolved_by IS DISTINCT FROM OLD.resolved_by
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'Only administrators can modify suggestion fields other than notified_seen_at'
        USING ERRCODE = '42501';
    END IF;

    IF OLD.status IS DISTINCT FROM 'atendida' THEN
      RAISE EXCEPTION 'Only attended suggestions can be marked as seen'
        USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  -- Regras de auditoria para administrador
  IF NEW.status = 'atendida' AND OLD.status IS DISTINCT FROM 'atendida' THEN
    NEW.resolved_at := COALESCE(NEW.resolved_at, now());
    NEW.resolved_by := COALESCE(NEW.resolved_by, auth.uid());
    NEW.notified_seen_at := NULL;
  ELSIF NEW.status IS DISTINCT FROM 'atendida' AND OLD.status = 'atendida' THEN
    NEW.resolved_at := NULL;
    NEW.resolved_by := NULL;
    NEW.notified_seen_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_suggestions_before_update ON public.user_suggestions;
CREATE TRIGGER trg_user_suggestions_before_update
  BEFORE UPDATE ON public.user_suggestions
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_user_suggestions_before_update();

-- 5. Row Level Security (RLS)
ALTER TABLE public.user_suggestions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_suggestions_select_own_or_admin ON public.user_suggestions;
CREATE POLICY user_suggestions_select_own_or_admin
  ON public.user_suggestions
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT public.is_current_user_admin())
  );

DROP POLICY IF EXISTS user_suggestions_insert_own ON public.user_suggestions;
CREATE POLICY user_suggestions_insert_own
  ON public.user_suggestions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND status = 'aberta'
    AND resolution_note IS NULL
    AND resolved_in_version IS NULL
    AND resolved_at IS NULL
    AND resolved_by IS NULL
    AND notified_seen_at IS NULL
  );

DROP POLICY IF EXISTS user_suggestions_update_own_or_admin ON public.user_suggestions;
CREATE POLICY user_suggestions_update_own_or_admin
  ON public.user_suggestions
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT public.is_current_user_admin())
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    OR (SELECT public.is_current_user_admin())
  );

-- 6. Habilitar Realtime para entrega imediata da notificacao quando status virar 'atendida'
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'user_suggestions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.user_suggestions;
  END IF;
END;
$$;

COMMIT;
