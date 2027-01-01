-- ====================================================================
-- Migration: 20270101_01_create_favorite_recipes.sql
-- ====================================================================
-- Refs #171 (APE-3161):
-- Cria tabela public.favorite_recipes com isolamento multi-tenant por grupo
-- via RLS (is_group_member(group_id)) para o módulo "O que Cozinhar" (/recipes).

BEGIN;

CREATE TABLE IF NOT EXISTS public.favorite_recipes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    provider text NOT NULL CHECK (char_length(btrim(provider)) > 0),
    external_recipe_id text NOT NULL CHECK (char_length(btrim(external_recipe_id)) > 0),
    title text NOT NULL CHECK (char_length(btrim(title)) > 0),
    domain text,
    recipe_url text NOT NULL CHECK (char_length(btrim(recipe_url)) > 0),
    image_url text,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_favorite_recipes_group_provider_external UNIQUE (
        group_id,
        provider,
        external_recipe_id
    )
);

CREATE INDEX IF NOT EXISTS ix_favorite_recipes_group_created_at
    ON public.favorite_recipes (group_id, created_at DESC);

ALTER TABLE public.favorite_recipes ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.favorite_recipes TO authenticated;

DROP POLICY IF EXISTS "favorite_recipes_group_member_all" ON public.favorite_recipes;
CREATE POLICY "favorite_recipes_group_member_all"
    ON public.favorite_recipes FOR ALL
    TO authenticated
    USING (public.is_group_member(group_id))
    WITH CHECK (public.is_group_member(group_id));

COMMIT;
