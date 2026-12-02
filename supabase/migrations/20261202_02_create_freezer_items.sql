-- Migration: 20261202_02_create_freezer_items.sql
-- Objetivo: Controle especializado de itens congelados no freezer com rastreamento termico, porcoes, compartimentos e ciclo de descongelamento (GH #62)

BEGIN;

CREATE TABLE IF NOT EXISTS public.freezer_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    created_by uuid,
    nome text NOT NULL,
    origem text NOT NULL DEFAULT 'caseiro' CHECK (origem IN ('caseiro', 'industrializado')),
    categoria_freezer text NOT NULL DEFAULT 'outros' CHECK (
        categoria_freezer IN (
            'pratos_prontos',
            'carnes_aves_peixes',
            'legumes_vegetais',
            'frutas_polpas',
            'paes_massas',
            'molhos_caldos',
            'sobremesas_sorvetes',
            'outros'
        )
    ),
    tags text[] NOT NULL DEFAULT '{}',
    data_congelamento date NOT NULL DEFAULT CURRENT_DATE,
    validade_congelado date NOT NULL,
    dias_validade_descongelado integer NOT NULL DEFAULT 3 CHECK (dias_validade_descongelado >= 0),
    sugestao_automatica_validade boolean NOT NULL DEFAULT true,
    quantidade numeric(10,3) NOT NULL DEFAULT 1 CHECK (quantidade >= 0),
    unidade text NOT NULL DEFAULT 'pote' CHECK (unidade IN ('pote', 'pct', 'un', 'kg', 'g', 'porcao', 'porção')),
    porcoes_por_recipiente integer NOT NULL DEFAULT 1 CHECK (porcoes_por_recipiente >= 1),
    peso_estimado integer CHECK (peso_estimado IS NULL OR peso_estimado >= 0),
    tipo_embalagem text NOT NULL DEFAULT 'pote_plastico' CHECK (
        tipo_embalagem IN (
            'pote_plastico',
            'saco_ziploc',
            'embalagem_vacuo',
            'pote_vidro',
            'marmita_aluminio',
            'filme_plastico'
        )
    ),
    compartimento text NOT NULL DEFAULT 'gaveta_meio_1',
    status text NOT NULL DEFAULT 'congelado' CHECK (
        status IN ('congelado', 'descongelando', 'pronto', 'consumido', 'descartado')
    ),
    data_inicio_descongelamento timestamptz,
    limite_consumo_descongelado timestamptz,
    metodo_descongelamento text NOT NULL DEFAULT 'geladeira_lento' CHECK (
        metodo_descongelamento IN ('geladeira_lento', 'microondas', 'direto_panela', 'banho_maria')
    ),
    observacoes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_freezer_items_group_status
    ON public.freezer_items (group_id, status);

CREATE INDEX IF NOT EXISTS ix_freezer_items_group_validade
    ON public.freezer_items (group_id, validade_congelado);

ALTER TABLE public.freezer_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "freezer_items_group_member_all"
    ON public.freezer_items FOR ALL
    TO authenticated
    USING (public.is_group_member(group_id))
    WITH CHECK (public.is_group_member(group_id));

DROP TRIGGER IF EXISTS trg_freezer_items_updated_at ON public.freezer_items;
CREATE TRIGGER trg_freezer_items_updated_at
    BEFORE UPDATE ON public.freezer_items
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

COMMIT;
