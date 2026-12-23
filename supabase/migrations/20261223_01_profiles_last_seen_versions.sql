-- Migration: 20261223_01_profiles_last_seen_versions.sql
-- Objetivo: Registrar de forma independente a ultima versao vista do app no frontend e no MCP (GH #122 / APE-2353).
-- Mantem integralmente as politicas RLS existentes em public.profiles.

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS last_seen_app_version text,
  ADD COLUMN IF NOT EXISTS last_seen_mcp_version text;

COMMENT ON COLUMN public.profiles.last_seen_app_version IS
  'Ultima versao do app marcada como vista pelo usuario na interface web/mobile.';

COMMENT ON COLUMN public.profiles.last_seen_mcp_version IS
  'Ultima versao do app marcada como vista pelo usuario via assistente de IA no MCP.';

COMMIT;
