-- Migration: 20261220_02_create_beverage_items.sql
-- Objetivo: Controle dedicado de bebidas alcoolicas e nao alcoolicas (secao Adega na UI, entidade beverage no banco/dominio/MCP - GH #112 / #113)

BEGIN;

CREATE TABLE IF NOT EXISTS public.beverage_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    created_by uuid,
    nome text NOT NULL,
    marca text,
    classificacao text NOT NULL DEFAULT 'alcoolica' CHECK (
        classificacao IN ('alcoolica', 'nao_alcoolica')
    ),
    tipo_bebida text NOT NULL DEFAULT 'outro_alcoolico' CHECK (
        tipo_bebida IN (
            'cerveja',
            'vinho',
            'espumante',
            'licor',
            'cachaca',
            'vodka',
            'saque',
            'conhaque',
            'tequila',
            'whisky',
            'gin',
            'rum',
            'aperitivo_vermute',
            'drink_pronto',
            'outro_alcoolico',
            'agua',
            'refrigerante',
            'suco',
            'energetico',
            'cha_cafe',
            'isotonico',
            'agua_tonica',
            'xarope_mixer',
            'outro_nao_alcoolico'
        )
    ),
    teor_alcoolico numeric(5,2) CHECK (
        teor_alcoolico IS NULL OR (teor_alcoolico >= 0 AND teor_alcoolico <= 100)
    ),
    quantidade integer NOT NULL DEFAULT 1 CHECK (quantidade >= 0),
    volume_ml integer NOT NULL DEFAULT 750 CHECK (volume_ml > 0),
    volume_restante_ml integer NOT NULL DEFAULT 750 CHECK (
        volume_restante_ml >= 0 AND volume_restante_ml <= volume_ml
    ),
    dose_padrao_ml integer NOT NULL DEFAULT 50 CHECK (dose_padrao_ml > 0),
    tipo_embalagem text NOT NULL DEFAULT 'garrafa_vidro' CHECK (
        tipo_embalagem IN (
            'garrafa_vidro',
            'lata',
            'long_neck',
            'garrafa_pet',
            'caixa',
            'barril',
            'outro'
        )
    ),
    local_armazenamento text NOT NULL DEFAULT 'adega' CHECK (
        local_armazenamento IN (
            'adega',
            'geladeira',
            'porta_geladeira',
            'bar_armario',
            'cervejeira_freezer',
            'despensa',
            'outro'
        )
    ),
    estado_termico text NOT NULL DEFAULT 'ambiente' CHECK (
        estado_termico IN ('ambiente', 'gelando', 'gelada')
    ),
    status text NOT NULL DEFAULT 'fechada' CHECK (
        status IN ('fechada', 'aberta', 'consumida', 'descartada')
    ),
    data_validade date,
    validade_nao_aplica boolean NOT NULL DEFAULT false,
    data_abertura timestamptz,
    dias_validade_aberta integer CHECK (
        dias_validade_aberta IS NULL OR dias_validade_aberta >= 0
    ),
    limite_consumo_aberta timestamptz,
    tags text[] NOT NULL DEFAULT '{}',
    observacoes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_beverage_abv_classification CHECK (
        classificacao = 'alcoolica' OR teor_alcoolico IS NULL OR teor_alcoolico <= 0.5
    ),
    CONSTRAINT chk_beverage_type_classification CHECK (
        (
            classificacao = 'alcoolica' AND tipo_bebida IN (
                'cerveja',
                'vinho',
                'espumante',
                'licor',
                'cachaca',
                'vodka',
                'saque',
                'conhaque',
                'tequila',
                'whisky',
                'gin',
                'rum',
                'aperitivo_vermute',
                'drink_pronto',
                'outro_alcoolico'
            )
        ) OR (
            classificacao = 'nao_alcoolica' AND tipo_bebida IN (
                'agua',
                'refrigerante',
                'suco',
                'energetico',
                'cha_cafe',
                'isotonico',
                'agua_tonica',
                'xarope_mixer',
                'outro_nao_alcoolico'
            )
        )
    )
);

CREATE INDEX IF NOT EXISTS ix_beverage_items_group_status
    ON public.beverage_items (group_id, status);

CREATE INDEX IF NOT EXISTS ix_beverage_items_group_classificacao
    ON public.beverage_items (group_id, classificacao, tipo_bebida);

CREATE INDEX IF NOT EXISTS ix_beverage_items_group_validade
    ON public.beverage_items (group_id, data_validade);

ALTER TABLE public.beverage_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "beverage_items_group_member_all"
    ON public.beverage_items FOR ALL
    TO authenticated
    USING (public.is_group_member(group_id))
    WITH CHECK (public.is_group_member(group_id));

DROP TRIGGER IF EXISTS trg_beverage_items_updated_at ON public.beverage_items;
CREATE TRIGGER trg_beverage_items_updated_at
    BEFORE UPDATE ON public.beverage_items
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

COMMIT;
