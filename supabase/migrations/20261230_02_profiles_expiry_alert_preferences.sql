-- Migration: 20261230_02_profiles_expiry_alert_preferences.sql
-- Objetivo: Persistir preferencias de alerta de validade (dias e janela curta opcional em horas) em public.profiles (Refs #152).
-- Mantem RLS existente e garante politica de INSERT/UPDATE proprio sem escalacao de privilegios.

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS expiry_alert_days integer NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS expiry_alert_hours integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_expiry_alert_days_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_expiry_alert_days_check
      CHECK (expiry_alert_days >= 0 AND expiry_alert_days <= 365);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_expiry_alert_hours_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_expiry_alert_hours_check
      CHECK (expiry_alert_hours IS NULL OR (expiry_alert_hours >= 1 AND expiry_alert_hours <= 168));
  END IF;
END $$;

COMMENT ON COLUMN public.profiles.expiry_alert_days IS
  'Dias de antecedencia configurados pelo usuario para alertas de validade (padrao: 7).';

COMMENT ON COLUMN public.profiles.expiry_alert_hours IS
  'Janela curta opcional em horas para alertas de itens altamente pereciveis (1 a 168 horas).';

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profiles'
      AND policyname = 'profiles_insert_own'
  ) THEN
    CREATE POLICY profiles_insert_own
      ON public.profiles
      FOR INSERT
      TO authenticated
      WITH CHECK ((SELECT auth.uid()) = id);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profiles'
      AND policyname = 'profiles_update_own'
  ) THEN
    CREATE POLICY profiles_update_own
      ON public.profiles
      FOR UPDATE
      TO authenticated
      USING ((SELECT auth.uid()) = id)
      WITH CHECK ((SELECT auth.uid()) = id);
  END IF;
END $$;

COMMIT;
