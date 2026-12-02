-- Migration: 20261202_01_create_price_alarms.sql
-- Objetivo: Persistência de alarmes de preço individuais para itens da lista de compras e do estoque (GH #69)

BEGIN;

CREATE TABLE IF NOT EXISTS public.price_alarms (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    created_by uuid,
    source_type text NOT NULL CHECK (source_type IN ('list', 'stock', 'custom')),
    source_item_id text,
    item_name text NOT NULL,
    produto_base text,
    target_price numeric(10,2) NOT NULL CHECK (target_price > 0),
    active boolean NOT NULL DEFAULT true,
    last_checked_price numeric(10,2),
    last_checked_source text,
    last_checked_at timestamptz,
    last_notified_price numeric(10,2),
    last_notified_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_price_alarms_group_active
    ON public.price_alarms (group_id, active);

CREATE INDEX IF NOT EXISTS ix_price_alarms_source_item
    ON public.price_alarms (group_id, source_type, source_item_id);

ALTER TABLE public.price_alarms ENABLE ROW LEVEL SECURITY;

CREATE POLICY "price_alarms_group_member_all"
    ON public.price_alarms FOR ALL
    TO authenticated
    USING (public.is_group_member(group_id))
    WITH CHECK (public.is_group_member(group_id));

DROP TRIGGER IF EXISTS trg_price_alarms_updated_at ON public.price_alarms;
CREATE TRIGGER trg_price_alarms_updated_at
    BEFORE UPDATE ON public.price_alarms
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

COMMIT;
