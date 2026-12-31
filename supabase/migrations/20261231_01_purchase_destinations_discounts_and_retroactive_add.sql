-- ====================================================================
-- Migration: 20261231_01_purchase_destinations_discounts_and_retroactive_add.sql
-- ====================================================================
-- Refs #167:
-- 1. Adiciona `destino_estoque` ('stock' | 'freezer' | 'beverage'),
--    `destination_metadata` (jsonb) e `desconto` (numeric >= 0) em `public.items`.
-- 2. Adiciona `source_list_item_id` e `custo_total` em `public.freezer_items`
--    e `public.beverage_items` (com indices unicos parciais).
-- 3. Atualiza `public.rpc_finalize_shopping_list` para rotear itens comprados
--    para `stock_items`, `freezer_items` ou `beverage_items` sem duplicacao em
--    `stock_items`, mantendo o registro financeiro em `shopping_lists`/`items`.
-- 4. Atualiza `public.rpc_adjust_closed_list_item` para suportar `p_desconto` e
--    `p_preco_bruto`, preservar valor liquido R$ 0,00 (sem converter em NULL) e
--    sincronizar `freezer_items` / `beverage_items` vinculados.
-- 5. Cria `public.rpc_add_item_to_closed_list` para incluir itens esquecidos
--    em compras ja fechadas (com suporte a stock, freezer, beverage e desconto).

BEGIN;

-- =====================================================
-- 1) Evolucao aditiva de schema
-- =====================================================
ALTER TABLE public.items
  ADD COLUMN IF NOT EXISTS destino_estoque text NOT NULL DEFAULT 'stock',
  ADD COLUMN IF NOT EXISTS destination_metadata jsonb,
  ADD COLUMN IF NOT EXISTS desconto numeric(12,2) NOT NULL DEFAULT 0;

ALTER TABLE public.items
  DROP CONSTRAINT IF EXISTS items_destino_estoque_check;

ALTER TABLE public.items
  ADD CONSTRAINT items_destino_estoque_check
  CHECK (destino_estoque IN ('stock', 'freezer', 'beverage'));

ALTER TABLE public.items
  DROP CONSTRAINT IF EXISTS items_desconto_check;

ALTER TABLE public.items
  ADD CONSTRAINT items_desconto_check
  CHECK (desconto >= 0);

ALTER TABLE public.freezer_items
  ADD COLUMN IF NOT EXISTS source_list_item_id uuid REFERENCES public.items(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS custo_total numeric(12,2);

ALTER TABLE public.freezer_items
  DROP CONSTRAINT IF EXISTS freezer_items_custo_total_check;

ALTER TABLE public.freezer_items
  ADD CONSTRAINT freezer_items_custo_total_check
  CHECK (custo_total IS NULL OR custo_total >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS ux_freezer_items_source_list_item_id
  ON public.freezer_items (source_list_item_id)
  WHERE source_list_item_id IS NOT NULL;

ALTER TABLE public.beverage_items
  ADD COLUMN IF NOT EXISTS source_list_item_id uuid REFERENCES public.items(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS custo_total numeric(12,2);

ALTER TABLE public.beverage_items
  DROP CONSTRAINT IF EXISTS beverage_items_custo_total_check;

ALTER TABLE public.beverage_items
  ADD CONSTRAINT beverage_items_custo_total_check
  CHECK (custo_total IS NULL OR custo_total >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS ux_beverage_items_source_list_item_id
  ON public.beverage_items (source_list_item_id)
  WHERE source_list_item_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_items_destino_estoque_comprado
  ON public.items (list_id, destino_estoque)
  WHERE comprado = true;

-- =====================================================
-- 2) Helper interno para normalizar unidade/enums de destino
-- =====================================================
CREATE OR REPLACE FUNCTION public.infer_purchase_destination(
  p_categoria text,
  p_explicit_destination text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_explicit text := lower(btrim(coalesce(p_explicit_destination, '')));
  v_cat text := lower(btrim(coalesce(p_categoria, '')));
BEGIN
  IF v_explicit IN ('stock', 'freezer', 'beverage') THEN
    RETURN v_explicit;
  END IF;

  IF v_cat IN ('congelados', 'congelado', 'freezer') THEN
    RETURN 'freezer';
  END IF;

  IF v_cat IN ('adega', 'bebidas', 'bebida') THEN
    RETURN 'beverage';
  END IF;

  RETURN 'stock';
END;
$$;

CREATE OR REPLACE FUNCTION public.insert_freezer_item_from_purchase(
  p_group_id uuid,
  p_user_id uuid,
  p_source_list_item_id uuid,
  p_nome text,
  p_quantidade numeric,
  p_unidade text,
  p_purchase_date date,
  p_data_validade date,
  p_custo_total numeric,
  p_metadata jsonb DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cat text;
  v_unit text;
  v_packaging text;
  v_method text;
  v_compartimento text;
  v_portions integer;
  v_defrosted_days integer;
  v_peso integer;
  v_obs text;
  v_preset_frozen_days integer := 90;
  v_preset_defrosted_days integer := 3;
  v_preset_method text := 'geladeira_lento';
  v_expiry date;
  v_auto_expiry boolean := false;
  v_freezer_id uuid;
  v_raw_unit text := lower(btrim(coalesce(p_unidade, '')));
  v_meta jsonb := coalesce(p_metadata, '{}'::jsonb);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado';
  END IF;
  IF NOT public.is_group_member(p_group_id) THEN
    RAISE EXCEPTION 'Sem permissão para inserir item neste grupo';
  END IF;

  v_cat := lower(btrim(coalesce(v_meta->>'categoria_freezer', 'outros')));
  IF v_cat NOT IN (
    'pratos_prontos',
    'carnes_aves_peixes',
    'legumes_vegetais',
    'frutas_polpas',
    'paes_massas',
    'molhos_caldos',
    'sobremesas_sorvetes',
    'outros'
  ) THEN
    v_cat := 'outros';
  END IF;

  CASE v_cat
    WHEN 'pratos_prontos' THEN
      v_preset_frozen_days := 90;
      v_preset_defrosted_days := 3;
      v_preset_method := 'microondas';
    WHEN 'carnes_aves_peixes' THEN
      v_preset_frozen_days := 120;
      v_preset_defrosted_days := 2;
      v_preset_method := 'geladeira_lento';
    WHEN 'legumes_vegetais' THEN
      v_preset_frozen_days := 180;
      v_preset_defrosted_days := 3;
      v_preset_method := 'direto_panela';
    WHEN 'frutas_polpas' THEN
      v_preset_frozen_days := 180;
      v_preset_defrosted_days := 3;
      v_preset_method := 'geladeira_lento';
    WHEN 'paes_massas' THEN
      v_preset_frozen_days := 90;
      v_preset_defrosted_days := 4;
      v_preset_method := 'geladeira_lento';
    WHEN 'molhos_caldos' THEN
      v_preset_frozen_days := 90;
      v_preset_defrosted_days := 3;
      v_preset_method := 'direto_panela';
    WHEN 'sobremesas_sorvetes' THEN
      v_preset_frozen_days := 60;
      v_preset_defrosted_days := 2;
      v_preset_method := 'geladeira_lento';
    ELSE
      v_preset_frozen_days := 90;
      v_preset_defrosted_days := 3;
      v_preset_method := 'geladeira_lento';
  END CASE;

  IF v_raw_unit IN ('pote', 'potes') THEN
    v_unit := 'pote';
  ELSIF v_raw_unit IN ('pct', 'pacote', 'pacotes', 'cx', 'caixa', 'saco') THEN
    v_unit := 'pct';
  ELSIF v_raw_unit IN ('kg', 'quilo', 'quilos') THEN
    v_unit := 'kg';
  ELSIF v_raw_unit IN ('g', 'gr', 'grama', 'gramas') THEN
    v_unit := 'g';
  ELSIF v_raw_unit IN ('porcao', 'porção', 'porcoes', 'porções') THEN
    v_unit := 'porcao';
  ELSE
    v_unit := 'un';
  END IF;

  v_packaging := lower(btrim(coalesce(v_meta->>'tipo_embalagem', 'saco_ziploc')));
  IF v_packaging NOT IN (
    'pote_plastico',
    'saco_ziploc',
    'embalagem_vacuo',
    'pote_vidro',
    'marmita_aluminio',
    'filme_plastico'
  ) THEN
    v_packaging := 'saco_ziploc';
  END IF;

  v_method := lower(btrim(coalesce(v_meta->>'metodo_descongelamento', v_preset_method)));
  IF v_method NOT IN ('geladeira_lento', 'microondas', 'direto_panela', 'banho_maria') THEN
    v_method := v_preset_method;
  END IF;

  v_compartimento := coalesce(nullif(btrim(v_meta->>'compartimento'), ''), 'gaveta_meio_1');

  BEGIN
    v_portions := greatest(1, coalesce((v_meta->>'porcoes_por_recipiente')::integer, 1));
  EXCEPTION WHEN OTHERS THEN
    v_portions := 1;
  END;

  BEGIN
    v_defrosted_days := greatest(0, coalesce((v_meta->>'dias_validade_descongelado')::integer, v_preset_defrosted_days));
  EXCEPTION WHEN OTHERS THEN
    v_defrosted_days := v_preset_defrosted_days;
  END;

  BEGIN
    v_peso := CASE
      WHEN v_meta ? 'peso_estimado' AND nullif(btrim(v_meta->>'peso_estimado'), '') IS NOT NULL
        THEN greatest(0, (v_meta->>'peso_estimado')::integer)
      ELSE NULL
    END;
  EXCEPTION WHEN OTHERS THEN
    v_peso := NULL;
  END;

  v_obs := nullif(btrim(coalesce(v_meta->>'observacoes', '')), '');

  IF p_data_validade IS NOT NULL THEN
    v_expiry := p_data_validade;
    v_auto_expiry := false;
  ELSE
    v_expiry := coalesce(p_purchase_date, current_date) + v_preset_frozen_days;
    v_auto_expiry := true;
  END IF;

  INSERT INTO public.freezer_items (
    group_id,
    created_by,
    source_list_item_id,
    nome,
    origem,
    categoria_freezer,
    tags,
    data_congelamento,
    validade_congelado,
    dias_validade_descongelado,
    sugestao_automatica_validade,
    quantidade,
    unidade,
    porcoes_por_recipiente,
    peso_estimado,
    tipo_embalagem,
    compartimento,
    status,
    metodo_descongelamento,
    observacoes,
    custo_total
  )
  VALUES (
    p_group_id,
    p_user_id,
    p_source_list_item_id,
    p_nome,
    'industrializado',
    v_cat,
    '{}',
    coalesce(p_purchase_date, current_date),
    v_expiry,
    v_defrosted_days,
    v_auto_expiry,
    round(greatest(0.001, coalesce(p_quantidade, 1)), 3),
    v_unit,
    v_portions,
    v_peso,
    v_packaging,
    v_compartimento,
    'congelado',
    v_method,
    v_obs,
    p_custo_total
  )
  ON CONFLICT (source_list_item_id) WHERE source_list_item_id IS NOT NULL
  DO UPDATE SET
    quantidade = EXCLUDED.quantidade,
    custo_total = EXCLUDED.custo_total
  RETURNING id INTO v_freezer_id;

  RETURN v_freezer_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.insert_beverage_item_from_purchase(
  p_group_id uuid,
  p_user_id uuid,
  p_source_list_item_id uuid,
  p_nome text,
  p_quantidade numeric,
  p_data_validade date,
  p_nao_aplica_validade boolean,
  p_custo_total numeric,
  p_metadata jsonb DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_meta jsonb := coalesce(p_metadata, '{}'::jsonb);
  v_tipo text;
  v_classificacao text;
  v_teor numeric(5,2);
  v_volume integer;
  v_dose integer;
  v_packaging text;
  v_local text;
  v_termico text;
  v_dias_aberta integer;
  v_marca text;
  v_obs text;
  v_qty integer;
  v_beverage_id uuid;
  v_alcoholic_types text[] := ARRAY[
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
  ];
  v_non_alcoholic_types text[] := ARRAY[
    'agua',
    'refrigerante',
    'suco',
    'energetico',
    'cha_cafe',
    'isotonico',
    'agua_tonica',
    'xarope_mixer',
    'outro_nao_alcoolico'
  ];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado';
  END IF;
  IF NOT public.is_group_member(p_group_id) THEN
    RAISE EXCEPTION 'Sem permissão para inserir bebida neste grupo';
  END IF;

  v_tipo := lower(btrim(coalesce(v_meta->>'tipo_bebida', '')));
  v_classificacao := lower(btrim(coalesce(v_meta->>'classificacao', '')));

  IF v_tipo = ANY (v_alcoholic_types) THEN
    v_classificacao := 'alcoolica';
  ELSIF v_tipo = ANY (v_non_alcoholic_types) THEN
    v_classificacao := 'nao_alcoolica';
  ELSIF v_classificacao = 'alcoolica' THEN
    v_tipo := 'outro_alcoolico';
  ELSE
    v_classificacao := 'nao_alcoolica';
    v_tipo := 'outro_nao_alcoolico';
  END IF;

  BEGIN
    IF v_meta ? 'teor_alcoolico' AND nullif(btrim(v_meta->>'teor_alcoolico'), '') IS NOT NULL THEN
      v_teor := round(least(100, greatest(0, (v_meta->>'teor_alcoolico')::numeric)), 2);
      IF v_classificacao = 'nao_alcoolica' AND v_teor > 0.5 THEN
        v_teor := 0;
      END IF;
    ELSE
      v_teor := NULL;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_teor := NULL;
  END;

  BEGIN
    v_volume := greatest(1, least(100000, coalesce((v_meta->>'volume_ml')::integer, 750)));
  EXCEPTION WHEN OTHERS THEN
    v_volume := 750;
  END;

  BEGIN
    v_dose := greatest(1, least(10000, coalesce((v_meta->>'dose_padrao_ml')::integer, 50)));
  EXCEPTION WHEN OTHERS THEN
    v_dose := 50;
  END;

  v_packaging := lower(btrim(coalesce(v_meta->>'tipo_embalagem', 'garrafa_vidro')));
  IF v_packaging NOT IN (
    'garrafa_vidro',
    'lata',
    'long_neck',
    'garrafa_pet',
    'caixa',
    'barril',
    'outro'
  ) THEN
    v_packaging := 'garrafa_vidro';
  END IF;

  v_local := lower(btrim(coalesce(v_meta->>'local_armazenamento', 'adega')));
  IF v_local NOT IN (
    'adega',
    'geladeira',
    'porta_geladeira',
    'bar_armario',
    'cervejeira_freezer',
    'despensa',
    'outro'
  ) THEN
    v_local := 'adega';
  END IF;

  v_termico := lower(btrim(coalesce(v_meta->>'estado_termico', 'ambiente')));
  IF v_termico NOT IN ('ambiente', 'gelando', 'gelada') THEN
    v_termico := 'ambiente';
  END IF;

  BEGIN
    v_dias_aberta := CASE
      WHEN v_meta ? 'dias_validade_aberta' AND nullif(btrim(v_meta->>'dias_validade_aberta'), '') IS NOT NULL
        THEN greatest(0, (v_meta->>'dias_validade_aberta')::integer)
      ELSE NULL
    END;
  EXCEPTION WHEN OTHERS THEN
    v_dias_aberta := NULL;
  END;

  v_marca := nullif(btrim(coalesce(v_meta->>'marca', '')), '');
  v_obs := nullif(btrim(coalesce(v_meta->>'observacoes', '')), '');
  v_qty := greatest(1, round(coalesce(p_quantidade, 1))::integer);

  INSERT INTO public.beverage_items (
    group_id,
    created_by,
    source_list_item_id,
    nome,
    marca,
    classificacao,
    tipo_bebida,
    teor_alcoolico,
    quantidade,
    volume_ml,
    volume_restante_ml,
    dose_padrao_ml,
    tipo_embalagem,
    local_armazenamento,
    estado_termico,
    status,
    data_validade,
    validade_nao_aplica,
    dias_validade_aberta,
    tags,
    observacoes,
    custo_total
  )
  VALUES (
    p_group_id,
    p_user_id,
    p_source_list_item_id,
    p_nome,
    v_marca,
    v_classificacao,
    v_tipo,
    v_teor,
    v_qty,
    v_volume,
    v_volume,
    v_dose,
    v_packaging,
    v_local,
    v_termico,
    'fechada',
    CASE WHEN coalesce(p_nao_aplica_validade, false) THEN NULL ELSE p_data_validade END,
    coalesce(p_nao_aplica_validade, false),
    v_dias_aberta,
    '{}',
    v_obs,
    p_custo_total
  )
  ON CONFLICT (source_list_item_id) WHERE source_list_item_id IS NOT NULL
  DO UPDATE SET
    quantidade = EXCLUDED.quantidade,
    custo_total = EXCLUDED.custo_total
  RETURNING id INTO v_beverage_id;

  RETURN v_beverage_id;
END;
$$;

REVOKE ALL ON FUNCTION public.insert_freezer_item_from_purchase(
  uuid, uuid, uuid, text, numeric, text, date, date, numeric, jsonb
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.insert_beverage_item_from_purchase(
  uuid, uuid, uuid, text, numeric, date, boolean, numeric, jsonb
) FROM PUBLIC, anon, authenticated;

-- =====================================================
-- 3) Atualizar rpc_finalize_shopping_list
-- =====================================================
CREATE OR REPLACE FUNCTION public.rpc_finalize_shopping_list(
  p_list_id uuid,
  p_purchase_date date DEFAULT current_date
)
RETURNS TABLE(next_list_id uuid, bought_items_count integer, pending_items_count integer, finalized_total numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_group_id uuid;
  v_status text;
  v_total numeric := 0;
  v_bought_count integer := 0;
  v_pending_count integer := 0;
  v_next_list_id uuid;
  v_existing_active_list_id uuid;

  r record;
  v_qty numeric;
  v_unit text;
  v_lot_id uuid;
  v_product_id uuid;
  v_stock_item_id uuid;
  v_price_total numeric;
  v_price_unit numeric;
  v_perecivel boolean;
  v_destino text;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado';
  END IF;

  SELECT sl.group_id, sl.status
    INTO v_group_id, v_status
  FROM public.shopping_lists sl
  WHERE sl.id = p_list_id
  FOR UPDATE;

  IF v_group_id IS NULL THEN
    RAISE EXCEPTION 'Lista não encontrada';
  END IF;

  IF NOT public.is_group_member(v_group_id) THEN
    RAISE EXCEPTION 'Sem permissão para finalizar lista deste grupo';
  END IF;

  IF coalesce(v_status, 'active') <> 'active' THEN
    RAISE EXCEPTION 'Lista já não está ativa';
  END IF;

  SELECT
    count(*) FILTER (WHERE i.comprado = true),
    count(*) FILTER (WHERE i.comprado = false),
    coalesce(sum(coalesce(i.preco_total, i.preco, 0)) FILTER (WHERE i.comprado = true), 0)
  INTO v_bought_count, v_pending_count, v_total
  FROM public.items i
  WHERE i.list_id = p_list_id;

  FOR r IN
    SELECT
      i.id,
      i.nome,
      coalesce(nullif(i.categoria, ''), 'Outros') AS categoria,
      i.product_id,
      i.quantidade_num,
      i.unidade,
      coalesce(i.quantidade_raw, i.quantidade, '1 un') AS quantidade_raw,
      coalesce(i.preco_total, i.preco) AS raw_price_total,
      coalesce(i.desconto, 0) AS desconto,
      i.destino_estoque,
      i.destination_metadata,
      i.criado_por,
      i.data_validade,
      i.nao_aplica_validade
    FROM public.items i
    WHERE i.list_id = p_list_id
      AND i.comprado = true
  LOOP
    v_product_id := r.product_id;

    v_qty := coalesce(r.quantidade_num, 0);
    IF v_qty <= 0 THEN
      IF regexp_match(trim(r.quantidade_raw), '^(\d+(?:[\.,]\d+)?)') IS NOT NULL THEN
        v_qty := replace((regexp_match(trim(r.quantidade_raw), '^(\d+(?:[\.,]\d+)?)'))[1], ',', '.')::numeric;
      ELSE
        v_qty := 1;
      END IF;
    END IF;

    v_unit := coalesce(nullif(r.unidade, ''), '');
    IF v_unit = '' THEN
      IF regexp_match(trim(r.quantidade_raw), '^\d+(?:[\.,]\d+)?\s+([[:alpha:]]+)$') IS NOT NULL THEN
        v_unit := (regexp_match(trim(r.quantidade_raw), '^\d+(?:[\.,]\d+)?\s+([[:alpha:]]+)$'))[1];
      ELSE
        v_unit := 'un';
      END IF;
    END IF;

    v_price_total := coalesce(r.raw_price_total, 0);
    v_price_unit := CASE WHEN r.raw_price_total IS NOT NULL AND v_qty > 0 THEN round(r.raw_price_total / v_qty, 4) ELSE NULL END;

    IF v_qty <= 0 THEN
      CONTINUE;
    END IF;

    v_destino := public.infer_purchase_destination(r.categoria, r.destino_estoque);

    IF v_destino = 'freezer' THEN
      PERFORM public.insert_freezer_item_from_purchase(
        v_group_id,
        v_user_id,
        r.id,
        r.nome,
        v_qty,
        v_unit,
        p_purchase_date,
        r.data_validade,
        r.raw_price_total,
        r.destination_metadata
      );
      CONTINUE;
    END IF;

    IF v_destino = 'beverage' THEN
      PERFORM public.insert_beverage_item_from_purchase(
        v_group_id,
        v_user_id,
        r.id,
        r.nome,
        v_qty,
        r.data_validade,
        coalesce(r.nao_aplica_validade, false),
        r.raw_price_total,
        r.destination_metadata
      );
      CONTINUE;
    END IF;

    IF v_product_id IS NULL THEN
      SELECT pc.id, pc.perecivel
        INTO v_product_id, v_perecivel
      FROM public.product_catalog pc
      WHERE pc.group_id = v_group_id
        AND lower(pc.nome) = lower(r.nome)
        AND pc.unidade_estoque = v_unit
      LIMIT 1;
    ELSE
      SELECT pc.perecivel INTO v_perecivel FROM public.product_catalog pc WHERE pc.id = v_product_id;
    END IF;

    IF v_product_id IS NULL THEN
      INSERT INTO public.product_catalog (
        group_id,
        nome,
        categoria,
        consumo_tags,
        unidade_estoque,
        unidade_tipo,
        porcao_padrao,
        unidade_porcao,
        perecivel,
        ativo
      )
      VALUES (
        v_group_id,
        r.nome,
        r.categoria,
        '{}',
        v_unit,
        'simple',
        1,
        'un',
        true,
        true
      )
      RETURNING id, perecivel INTO v_product_id, v_perecivel;
    END IF;

    SELECT si.id
      INTO v_stock_item_id
    FROM public.stock_items si
    WHERE si.group_id = v_group_id
      AND si.product_id = v_product_id
    LIMIT 1;

    IF v_stock_item_id IS NULL THEN
      INSERT INTO public.stock_items (
        group_id,
        product_id,
        nome,
        categoria,
        unidade,
        quantidade,
        quantidade_atual,
        quantidade_minima,
        tamanho_porcao,
        na_lista,
        auto_adicionar_lista,
        consumo_frequencia,
        consumo_valor,
        data_compra,
        data_validade,
        data_validade_alerta,
        validade_nao_aplica
      )
      VALUES (
        v_group_id,
        v_product_id,
        (SELECT pc.nome FROM public.product_catalog pc WHERE pc.id = v_product_id),
        (SELECT pc.categoria FROM public.product_catalog pc WHERE pc.id = v_product_id),
        v_unit,
        v_qty,
        v_qty,
        0,
        1,
        false,
        false,
        'weekly',
        0,
        p_purchase_date,
        r.data_validade,
        r.data_validade,
        r.nao_aplica_validade
      )
      RETURNING id INTO v_stock_item_id;
    ELSE
      UPDATE public.stock_items si
      SET
        quantidade = coalesce(si.quantidade, 0) + v_qty,
        quantidade_atual = coalesce(si.quantidade_atual, coalesce(si.quantidade, 0)) + v_qty,
        data_compra = p_purchase_date,
        archived_at = NULL
      WHERE si.id = v_stock_item_id;
    END IF;

    IF r.nao_aplica_validade THEN
      UPDATE public.stock_items
      SET
        validade_nao_aplica = true,
        data_validade_alerta = NULL,
        data_validade = NULL
      WHERE id = v_stock_item_id;

      UPDATE public.product_catalog
      SET perecivel = false
      WHERE id = v_product_id;
    ELSIF r.data_validade IS NOT NULL THEN
      UPDATE public.stock_items
      SET
        data_validade_alerta = r.data_validade,
        data_validade = r.data_validade,
        validade_nao_aplica = false
      WHERE id = v_stock_item_id;

      UPDATE public.product_catalog
      SET validade_padrao_dias = greatest(1, (r.data_validade - p_purchase_date)::int)
      WHERE id = v_product_id
        AND (r.data_validade - p_purchase_date) > 0;
    ELSE
      IF v_perecivel THEN
        UPDATE public.stock_items
        SET
          data_validade_alerta = NULL,
          data_validade = NULL
        WHERE id = v_stock_item_id
          AND validade_nao_aplica = false;
      END IF;
    END IF;

    INSERT INTO public.stock_lots (
      stock_item_id,
      source_list_item_id,
      quantidade_inicial,
      quantidade_restante,
      unidade,
      custo_total,
      custo_unitario,
      fator_consumo,
      data_compra,
      data_validade,
      created_by
    )
    VALUES (
      v_stock_item_id,
      r.id,
      v_qty,
      v_qty,
      v_unit,
      r.raw_price_total,
      v_price_unit,
      NULL,
      p_purchase_date,
      r.data_validade,
      v_user_id
    )
    RETURNING id INTO v_lot_id;

    INSERT INTO public.stock_movements (
      item_id,
      stock_item_id,
      lot_id,
      tipo,
      quantidade,
      unidade,
      custo_unitario_ref,
      observacao,
      origem,
      source_list_id,
      source_list_item_id,
      criado_por
    )
    VALUES (
      v_stock_item_id,
      v_stock_item_id,
      v_lot_id,
      'entrada',
      v_qty,
      v_unit,
      v_price_unit,
      CASE
        WHEN r.desconto > 0
          THEN format('Entrada por finalização de compra (desconto: R$ %s)', to_char(r.desconto, 'FM999999990.00'))
        ELSE 'Entrada por finalização de compra'
      END,
      'list_finalize',
      p_list_id,
      r.id,
      v_user_id
    );
  END LOOP;

  UPDATE public.shopping_lists
  SET
    ativa = false,
    status = 'closed',
    finalizada_em = now(),
    finalized_at = now(),
    closed_purchase_date = p_purchase_date,
    fechado_por = v_user_id,
    total = CASE WHEN v_bought_count > 0 THEN round(v_total, 2) ELSE NULL END
  WHERE id = p_list_id;

  SELECT sl.id
    INTO v_existing_active_list_id
  FROM public.shopping_lists sl
  WHERE sl.group_id = v_group_id
    AND sl.ativa = true
    AND sl.id <> p_list_id
  ORDER BY sl.criada_em DESC NULLS LAST, sl.id DESC
  LIMIT 1;

  IF v_existing_active_list_id IS NULL THEN
    BEGIN
      INSERT INTO public.shopping_lists (group_id, ativa, status)
      VALUES (v_group_id, true, 'active')
      RETURNING id INTO v_next_list_id;
    EXCEPTION
      WHEN unique_violation THEN
        SELECT sl.id
          INTO v_next_list_id
        FROM public.shopping_lists sl
        WHERE sl.group_id = v_group_id
          AND sl.ativa = true
        ORDER BY sl.criada_em DESC NULLS LAST, sl.id DESC
        LIMIT 1;
    END;
  ELSE
    v_next_list_id := v_existing_active_list_id;
  END IF;

  INSERT INTO public.items (
    list_id, product_id, nome, quantidade, quantidade_raw, quantidade_num,
    unidade, categoria, comprado, preco, preco_total, preco_unitario,
    criado_por, data_validade, nao_aplica_validade, urgente,
    destino_estoque, destination_metadata, desconto
  )
  SELECT
    v_next_list_id, i.product_id, i.nome, i.quantidade, coalesce(i.quantidade_raw, i.quantidade),
    i.quantidade_num, i.unidade, i.categoria, false, i.preco, coalesce(i.preco_total, i.preco),
    i.preco_unitario, i.criado_por, NULL, false, coalesce(i.urgente, false),
    coalesce(i.destino_estoque, 'stock'), i.destination_metadata, coalesce(i.desconto, 0)
  FROM public.items i
  WHERE i.list_id = p_list_id
    AND i.comprado = false;

  DELETE FROM public.items WHERE list_id = p_list_id AND comprado = false;

  next_list_id := v_next_list_id;
  bought_items_count := v_bought_count;
  pending_items_count := v_pending_count;
  finalized_total := v_total;

  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_finalize_shopping_list(uuid, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_finalize_shopping_list(uuid, date) TO authenticated;

-- =====================================================
-- 4) Atualizar rpc_adjust_closed_list_item (sem sobrecarga ambigua)
-- =====================================================
DROP FUNCTION IF EXISTS public.rpc_adjust_closed_list_item(
  uuid, numeric, numeric, numeric, boolean, text
);

CREATE OR REPLACE FUNCTION public.rpc_adjust_closed_list_item(
  p_item_id uuid,
  p_quantidade_num numeric DEFAULT NULL,
  p_preco_unitario numeric DEFAULT NULL,
  p_preco_total numeric DEFAULT NULL,
  p_clear_price boolean DEFAULT false,
  p_observacao text DEFAULT NULL,
  p_desconto numeric DEFAULT NULL,
  p_preco_bruto numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_item record;
  v_lot record;
  v_stock_item record;
  v_freezer_item record;
  v_beverage_item record;
  v_stock_item_id uuid;
  v_freezer_item_id uuid;
  v_beverage_item_id uuid;
  v_lot_id uuid;
  v_movement_id uuid;

  v_old_qty numeric;
  v_new_qty numeric;
  v_unit text;
  v_qty_text text;
  v_new_qty_label text;

  v_old_price_total numeric;
  v_old_price_unit numeric;
  v_old_desconto numeric := 0;
  v_gross numeric;
  v_new_desconto numeric := 0;
  v_new_price_total numeric;
  v_new_price_unit numeric;

  v_conversion_factor numeric := 1;
  v_old_lot_qty numeric;
  v_new_lot_qty numeric;
  v_lot_qty_delta numeric := 0;
  v_lot_consumed numeric := 0;
  v_new_lot_remaining numeric;
  v_new_lot_unit_cost numeric;

  v_new_stock_qty numeric := NULL;
  v_list_total numeric;
  v_movement_tipo text;
  v_movement_qty numeric := 0;
  v_movement_unit text;
  v_obs text;
  v_has_lot boolean := false;
  v_has_stock_item boolean := false;
  v_qty_changed boolean;
  v_price_changed boolean;
  v_destino text;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado';
  END IF;

  IF p_item_id IS NULL THEN
    RAISE EXCEPTION 'Item da lista inválido';
  END IF;

  IF p_quantidade_num IS NOT NULL AND p_quantidade_num <= 0 THEN
    RAISE EXCEPTION 'Quantidade deve ser maior que zero';
  END IF;

  IF p_preco_unitario IS NOT NULL AND p_preco_unitario < 0 THEN
    RAISE EXCEPTION 'Preço unitário não pode ser negativo';
  END IF;

  IF p_preco_total IS NOT NULL AND p_preco_total < 0 THEN
    RAISE EXCEPTION 'Preço total não pode ser negativo';
  END IF;

  IF p_desconto IS NOT NULL AND p_desconto < 0 THEN
    RAISE EXCEPTION 'Desconto não pode ser negativo';
  END IF;

  IF p_preco_bruto IS NOT NULL AND p_preco_bruto < 0 THEN
    RAISE EXCEPTION 'Preço bruto não pode ser negativo';
  END IF;

  IF p_quantidade_num IS NULL
     AND p_preco_unitario IS NULL
     AND p_preco_total IS NULL
     AND p_desconto IS NULL
     AND p_preco_bruto IS NULL
     AND NOT coalesce(p_clear_price, false)
  THEN
    RAISE EXCEPTION 'Informe ao menos quantidade, preço ou desconto para ajustar o item';
  END IF;

  SELECT
    i.*,
    sl.group_id,
    sl.status AS list_status,
    sl.ativa AS list_ativa
  INTO v_item
  FROM public.items i
  JOIN public.shopping_lists sl
    ON sl.id = i.list_id
  WHERE i.id = p_item_id
  FOR UPDATE OF i, sl;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item da lista não encontrado';
  END IF;

  IF NOT public.is_group_member(v_item.group_id) THEN
    RAISE EXCEPTION 'Sem permissão para editar item deste grupo';
  END IF;

  IF coalesce(
       v_item.list_status,
       CASE WHEN v_item.list_ativa THEN 'active' ELSE 'closed' END
     ) <> 'closed'
     OR coalesce(v_item.list_ativa, false) = true
  THEN
    RAISE EXCEPTION 'Ajuste retroativo permitido apenas para listas já fechadas';
  END IF;

  IF coalesce(v_item.comprado, false) = false THEN
    RAISE EXCEPTION 'Apenas itens comprados podem ser ajustados retroativamente';
  END IF;

  v_old_qty := coalesce(v_item.quantidade_num, 0);
  IF v_old_qty <= 0 THEN
    IF regexp_match(trim(coalesce(v_item.quantidade_raw, v_item.quantidade, '1 un')), '^(\d+(?:[\.,]\d+)?)') IS NOT NULL THEN
      v_old_qty := replace((regexp_match(trim(coalesce(v_item.quantidade_raw, v_item.quantidade, '1 un')), '^(\d+(?:[\.,]\d+)?)'))[1], ',', '.')::numeric;
    ELSE
      v_old_qty := 1;
    END IF;
  END IF;
  IF v_old_qty <= 0 THEN
    v_old_qty := 1;
  END IF;

  v_unit := coalesce(nullif(btrim(v_item.unidade), ''), '');
  IF v_unit = '' THEN
    IF regexp_match(trim(coalesce(v_item.quantidade_raw, v_item.quantidade, '')), '^\d+(?:[\.,]\d+)?\s+([[:alpha:]]+)$') IS NOT NULL THEN
      v_unit := (regexp_match(trim(coalesce(v_item.quantidade_raw, v_item.quantidade, '')), '^\d+(?:[\.,]\d+)?\s+([[:alpha:]]+)$'))[1];
    ELSE
      v_unit := 'Un';
    END IF;
  END IF;

  v_new_qty := round(coalesce(p_quantidade_num, v_old_qty), 4);
  IF v_new_qty <= 0 THEN
    RAISE EXCEPTION 'Quantidade deve ser maior que zero';
  END IF;

  v_qty_text := regexp_replace(v_new_qty::numeric::text, '(\.\d*?[1-9])0+$|\.0+$', '\1');
  v_new_qty_label := v_qty_text || ' ' || v_unit;

  v_old_price_total := coalesce(v_item.preco_total, v_item.preco);
  v_old_price_unit := v_item.preco_unitario;
  v_old_desconto := coalesce(v_item.desconto, 0);

  IF coalesce(p_clear_price, false) THEN
    v_new_price_total := NULL;
    v_new_price_unit := NULL;
    v_new_desconto := 0;
  ELSIF p_desconto IS NOT NULL OR p_preco_bruto IS NOT NULL THEN
    IF p_preco_bruto IS NOT NULL THEN
      v_gross := round(p_preco_bruto, 2);
    ELSIF p_preco_total IS NOT NULL THEN
      v_gross := round(p_preco_total + coalesce(p_desconto, v_old_desconto), 2);
    ELSIF v_old_price_total IS NOT NULL THEN
      v_gross := round(v_old_price_total + v_old_desconto, 2);
    ELSE
      IF coalesce(p_desconto, 0) > 0 THEN
        RAISE EXCEPTION 'Informe o preço do item para aplicar desconto';
      END IF;
      v_gross := NULL;
    END IF;

    IF v_gross IS NULL THEN
      v_new_desconto := 0;
      v_new_price_total := NULL;
      v_new_price_unit := NULL;
    ELSE
      v_new_desconto := round(coalesce(p_desconto, v_old_desconto), 2);
      IF v_new_desconto > v_gross THEN
        RAISE EXCEPTION 'Desconto (%) não pode ser maior que o valor bruto do item (%)',
          to_char(v_new_desconto, 'FM999999990.00'),
          to_char(v_gross, 'FM999999990.00');
      END IF;

      v_new_price_total := round(greatest(0, v_gross - v_new_desconto), 2);
      v_new_price_unit := CASE
        WHEN v_new_qty > 0 THEN round(v_new_price_total / v_new_qty, 4)
        ELSE NULL
      END;
    END IF;
  ELSIF p_preco_total IS NOT NULL AND p_preco_unitario IS NOT NULL THEN
    v_new_price_total := round(p_preco_total, 2);
    v_new_price_unit := round(p_preco_unitario, 4);
    v_new_desconto := v_old_desconto;
  ELSIF p_preco_total IS NOT NULL THEN
    v_new_price_total := round(p_preco_total, 2);
    v_new_price_unit := CASE
      WHEN v_new_qty > 0 THEN round(v_new_price_total / v_new_qty, 4)
      ELSE NULL
    END;
    v_new_desconto := v_old_desconto;
  ELSIF p_preco_unitario IS NOT NULL THEN
    v_new_price_unit := round(p_preco_unitario, 4);
    v_new_price_total := CASE
      WHEN v_new_qty > 0 THEN round(v_new_price_unit * v_new_qty, 2)
      ELSE NULL
    END;
    v_new_desconto := v_old_desconto;
  ELSE
    v_new_desconto := v_old_desconto;
    IF v_old_price_unit IS NOT NULL AND v_old_price_unit > 0 THEN
      v_new_price_unit := round(v_old_price_unit, 4);
      v_new_price_total := round(v_new_price_unit * v_new_qty, 2);
    ELSIF v_old_price_total IS NOT NULL THEN
      v_new_price_total := round(v_old_price_total, 2);
      v_new_price_unit := CASE
        WHEN v_new_qty > 0 THEN round(v_new_price_total / v_new_qty, 4)
        ELSE NULL
      END;
    ELSE
      v_new_price_total := NULL;
      v_new_price_unit := NULL;
    END IF;
  END IF;

  v_destino := public.infer_purchase_destination(v_item.categoria, v_item.destino_estoque);

  -- Sincroniza freezer_items vinculado (quando aplicavel)
  SELECT fi.*
  INTO v_freezer_item
  FROM public.freezer_items fi
  WHERE fi.source_list_item_id = p_item_id
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    v_freezer_item_id := v_freezer_item.id;
    v_lot_qty_delta := v_new_qty - v_old_qty;
    IF v_freezer_item.status IN ('congelado', 'descongelando', 'pronto')
       AND v_lot_qty_delta < 0
       AND (v_freezer_item.quantidade + v_lot_qty_delta) < 0
    THEN
      RAISE EXCEPTION 'Não é possível reduzir a quantidade pois o saldo atual no freezer (%) ficaria negativo',
        v_freezer_item.quantidade;
    END IF;
    UPDATE public.freezer_items
    SET
      quantidade = CASE
        WHEN status IN ('congelado', 'descongelando', 'pronto')
          THEN round(greatest(0, quantidade + v_lot_qty_delta), 3)
        ELSE quantidade
      END,
      custo_total = v_new_price_total
    WHERE id = v_freezer_item_id
    RETURNING quantidade INTO v_new_stock_qty;
    v_destino := 'freezer';
  ELSE
    -- Sincroniza beverage_items vinculado (quando aplicavel)
    SELECT bi.*
    INTO v_beverage_item
    FROM public.beverage_items bi
    WHERE bi.source_list_item_id = p_item_id
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
      v_beverage_item_id := v_beverage_item.id;
      v_lot_qty_delta := v_new_qty - v_old_qty;
      IF v_beverage_item.status IN ('fechada', 'aberta')
         AND v_lot_qty_delta < 0
         AND (v_beverage_item.quantidade + round(v_lot_qty_delta)::integer) < 0
      THEN
        RAISE EXCEPTION 'Não é possível reduzir a quantidade pois o saldo atual na adega (%) ficaria negativo',
          v_beverage_item.quantidade;
      END IF;
      UPDATE public.beverage_items
      SET
        quantidade = CASE
          WHEN status IN ('fechada', 'aberta')
            THEN greatest(0, quantidade + round(v_lot_qty_delta)::integer)
          ELSE quantidade
        END,
        custo_total = v_new_price_total
      WHERE id = v_beverage_item_id
      RETURNING quantidade::numeric INTO v_new_stock_qty;
      v_destino := 'beverage';
    END IF;
  END IF;

  IF v_freezer_item_id IS NULL AND v_beverage_item_id IS NULL THEN
    -- Localiza e bloqueia lote vinculado ao item da compra
    SELECT sl.*
    INTO v_lot
    FROM public.stock_lots sl
    WHERE sl.source_list_item_id = p_item_id
    ORDER BY sl.created_at ASC
    LIMIT 1
    FOR UPDATE;

    v_has_lot := FOUND;

    IF v_has_lot THEN
      v_lot_id := v_lot.id;
      v_stock_item_id := v_lot.stock_item_id;
      v_movement_unit := coalesce(nullif(btrim(v_lot.unidade), ''), v_unit);

      IF v_item.pack_size IS NOT NULL
         AND v_item.pack_size > 0
         AND v_old_qty > 0
         AND abs(v_lot.quantidade_inicial - (v_old_qty * v_item.pack_size)) < 0.001
      THEN
        v_conversion_factor := v_item.pack_size;
      ELSE
        v_conversion_factor := 1;
      END IF;

      v_old_lot_qty := v_lot.quantidade_inicial;
      v_new_lot_qty := round(v_new_qty * v_conversion_factor, 4);
      v_lot_qty_delta := v_new_lot_qty - v_old_lot_qty;
      v_lot_consumed := greatest(0, v_lot.quantidade_inicial - v_lot.quantidade_restante);

      IF v_new_lot_qty < v_lot_consumed THEN
        RAISE EXCEPTION 'Não é possível reduzir a quantidade para % pois % já foi consumido deste lote',
          v_new_lot_qty, v_lot_consumed;
      END IF;

      v_new_lot_remaining := greatest(0, v_lot.quantidade_restante + v_lot_qty_delta);
      v_new_lot_unit_cost := CASE
        WHEN v_new_price_total IS NOT NULL AND v_new_lot_qty > 0
          THEN round(v_new_price_total / v_new_lot_qty, 6)
        ELSE NULL
      END;

      SELECT si.*
      INTO v_stock_item
      FROM public.stock_items si
      WHERE si.id = v_stock_item_id
      FOR UPDATE;

      v_has_stock_item := FOUND;
      IF NOT v_has_stock_item THEN
        RAISE EXCEPTION 'Item de estoque vinculado ao lote não encontrado';
      END IF;

      UPDATE public.stock_lots
      SET
        quantidade_inicial = v_new_lot_qty,
        quantidade_restante = v_new_lot_remaining,
        custo_total = v_new_price_total,
        custo_unitario = v_new_lot_unit_cost
      WHERE id = v_lot_id;

      UPDATE public.stock_items si
      SET
        quantidade_atual = si.quantidade,
        data_validade_alerta = CASE WHEN si.quantidade <= 0 THEN NULL ELSE si.data_validade_alerta END,
        updated_by = v_user_id
      WHERE si.id = v_stock_item_id
      RETURNING si.quantidade INTO v_new_stock_qty;
    ELSE
      SELECT coalesce(sm.stock_item_id, sm.item_id)
      INTO v_stock_item_id
      FROM public.stock_movements sm
      WHERE sm.source_list_item_id = p_item_id
      ORDER BY sm.criado_em DESC
      LIMIT 1;

      IF v_stock_item_id IS NULL AND v_item.product_id IS NOT NULL THEN
        SELECT si.id
        INTO v_stock_item_id
        FROM public.stock_items si
        WHERE si.group_id = v_item.group_id
          AND si.product_id = v_item.product_id
        LIMIT 1;
      END IF;

      IF v_stock_item_id IS NULL AND v_destino = 'stock' THEN
        SELECT si.id
        INTO v_stock_item_id
        FROM public.stock_items si
        WHERE si.group_id = v_item.group_id
          AND lower(btrim(si.nome)) = lower(btrim(v_item.nome))
          AND lower(btrim(si.unidade)) = lower(btrim(v_unit))
        LIMIT 1;
      END IF;

      v_lot_qty_delta := v_new_qty - v_old_qty;
      v_new_lot_unit_cost := CASE
        WHEN v_new_price_total IS NOT NULL AND v_new_qty > 0
          THEN round(v_new_price_total / v_new_qty, 6)
        ELSE NULL
      END;
      v_movement_unit := v_unit;

      IF v_stock_item_id IS NOT NULL THEN
        SELECT si.*
        INTO v_stock_item
        FROM public.stock_items si
        WHERE si.id = v_stock_item_id
        FOR UPDATE;

        v_has_stock_item := FOUND;
        IF NOT v_has_stock_item THEN
          v_stock_item_id := NULL;
        END IF;
      END IF;

      IF v_stock_item_id IS NOT NULL THEN
        v_movement_unit := coalesce(nullif(btrim(v_stock_item.unidade), ''), v_unit);

        IF coalesce(v_stock_item.quantidade, 0) + v_lot_qty_delta < 0 THEN
          RAISE EXCEPTION 'Não é possível reduzir a quantidade pois o saldo atual em estoque (%) ficaria negativo',
            coalesce(v_stock_item.quantidade, 0);
        END IF;

        UPDATE public.stock_items si
        SET
          quantidade = greatest(0, coalesce(si.quantidade, 0) + v_lot_qty_delta),
          quantidade_atual = greatest(0, coalesce(si.quantidade_atual, coalesce(si.quantidade, 0)) + v_lot_qty_delta),
          data_validade_alerta = CASE
            WHEN greatest(0, coalesce(si.quantidade, 0) + v_lot_qty_delta) <= 0 THEN NULL
            ELSE si.data_validade_alerta
          END,
          updated_by = v_user_id
        WHERE si.id = v_stock_item_id
        RETURNING si.quantidade INTO v_new_stock_qty;
      END IF;
    END IF;
  END IF;

  -- Atualiza item na lista fechada (atualizado_em e updated_by via triggers)
  UPDATE public.items
  SET
    quantidade = v_new_qty_label,
    quantidade_raw = v_new_qty_label,
    quantidade_num = v_new_qty,
    unidade = v_unit,
    preco = v_new_price_total,
    preco_total = v_new_price_total,
    preco_unitario = v_new_price_unit,
    desconto = v_new_desconto,
    updated_by = v_user_id
  WHERE id = p_item_id;

  -- Recalcula total da lista fechada
  SELECT coalesce(sum(coalesce(i.preco_total, i.preco, 0)), 0)
  INTO v_list_total
  FROM public.items i
  WHERE i.list_id = v_item.list_id
    AND i.comprado = true;

  UPDATE public.shopping_lists
  SET
    total = CASE WHEN exists (
      SELECT 1 FROM public.items i
      WHERE i.list_id = v_item.list_id AND i.comprado = true AND coalesce(i.preco_total, i.preco) IS NOT NULL
    ) THEN round(v_list_total, 2) ELSE NULL END,
    updated_by = v_user_id
  WHERE id = v_item.list_id
  RETURNING total INTO v_list_total;

  -- Registra movimento auditavel no ledger append-only (quando vinculado a stock_items)
  v_qty_changed := v_lot_qty_delta <> 0;
  v_price_changed := (v_new_price_total IS DISTINCT FROM v_old_price_total)
                     OR (v_new_price_unit IS DISTINCT FROM v_old_price_unit)
                     OR (v_new_desconto IS DISTINCT FROM v_old_desconto);

  IF v_stock_item_id IS NOT NULL AND (v_qty_changed OR v_price_changed) THEN
    IF v_lot_qty_delta > 0 THEN
      v_movement_tipo := 'ajuste_compra_entrada';
      v_movement_qty := v_lot_qty_delta;
    ELSIF v_lot_qty_delta < 0 THEN
      v_movement_tipo := 'ajuste_compra_saida';
      v_movement_qty := abs(v_lot_qty_delta);
    ELSE
      v_movement_tipo := 'ajuste_compra_preco';
      v_movement_qty := 0;
    END IF;

    v_obs := coalesce(
      nullif(btrim(p_observacao), ''),
      format(
        'Ajuste retroativo na compra (%s): qtd %s -> %s %s; total %s -> %s; desconto %s -> %s',
        v_item.nome,
        regexp_replace(v_old_qty::numeric::text, '(\.\d*?[1-9])0+$|\.0+$', '\1'),
        v_qty_text,
        v_unit,
        coalesce('R$ ' || to_char(v_old_price_total, 'FM999999990.00'), 'sem preço'),
        coalesce('R$ ' || to_char(v_new_price_total, 'FM999999990.00'), 'sem preço'),
        'R$ ' || to_char(v_old_desconto, 'FM999999990.00'),
        'R$ ' || to_char(v_new_desconto, 'FM999999990.00')
      )
    );

    INSERT INTO public.stock_movements (
      item_id,
      stock_item_id,
      lot_id,
      tipo,
      quantidade,
      unidade,
      custo_unitario_ref,
      observacao,
      origem,
      source_list_id,
      source_list_item_id,
      criado_por
    )
    VALUES (
      v_stock_item_id,
      v_stock_item_id,
      v_lot_id,
      v_movement_tipo,
      v_movement_qty,
      v_movement_unit,
      v_new_lot_unit_cost,
      v_obs,
      'retroactive_adjustment',
      v_item.list_id,
      p_item_id,
      v_user_id
    )
    RETURNING id INTO v_movement_id;
  END IF;

  RETURN jsonb_build_object(
    'item_id', p_item_id,
    'list_id', v_item.list_id,
    'stock_item_id', v_stock_item_id,
    'freezer_item_id', v_freezer_item_id,
    'beverage_item_id', v_beverage_item_id,
    'destino_estoque', v_destino,
    'lot_id', v_lot_id,
    'movement_id', v_movement_id,
    'previous_quantidade_num', v_old_qty,
    'new_quantidade_num', v_new_qty,
    'unidade', v_unit,
    'previous_preco_total', v_old_price_total,
    'new_preco_total', v_new_price_total,
    'new_preco_unitario', v_new_price_unit,
    'previous_desconto', v_old_desconto,
    'new_desconto', v_new_desconto,
    'stock_quantity_delta', v_lot_qty_delta,
    'new_stock_quantity', v_new_stock_qty,
    'list_total', v_list_total,
    'updated_by', v_user_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_adjust_closed_list_item(
  uuid, numeric, numeric, numeric, boolean, text, numeric, numeric
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.rpc_adjust_closed_list_item(
  uuid, numeric, numeric, numeric, boolean, text, numeric, numeric
) TO authenticated;

-- =====================================================
-- 5) Nova RPC rpc_add_item_to_closed_list
-- =====================================================
CREATE OR REPLACE FUNCTION public.rpc_add_item_to_closed_list(
  p_list_id uuid,
  p_nome text,
  p_quantidade_num numeric DEFAULT 1,
  p_unidade text DEFAULT 'Un',
  p_categoria text DEFAULT 'Outros',
  p_preco_total numeric DEFAULT NULL,
  p_preco_unitario numeric DEFAULT NULL,
  p_desconto numeric DEFAULT 0,
  p_destino_estoque text DEFAULT NULL,
  p_destination_metadata jsonb DEFAULT NULL,
  p_data_validade date DEFAULT NULL,
  p_nao_aplica_validade boolean DEFAULT false,
  p_observacao text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_list record;
  v_nome text;
  v_qty numeric;
  v_unit text;
  v_qty_text text;
  v_qty_label text;
  v_cat text;
  v_destino text;
  v_purchase_date date;
  v_gross_total numeric;
  v_desconto numeric := 0;
  v_net_total numeric;
  v_net_unit numeric;
  v_item_id uuid;
  v_product_id uuid;
  v_perecivel boolean := true;
  v_stock_item_id uuid;
  v_freezer_item_id uuid;
  v_beverage_item_id uuid;
  v_lot_id uuid;
  v_movement_id uuid;
  v_list_total numeric;
  v_obs text;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado';
  END IF;

  IF p_list_id IS NULL THEN
    RAISE EXCEPTION 'Lista inválida';
  END IF;

  v_nome := btrim(coalesce(p_nome, ''));
  IF v_nome = '' THEN
    RAISE EXCEPTION 'Nome do item é obrigatório';
  END IF;

  v_qty := round(coalesce(p_quantidade_num, 1), 4);
  IF v_qty <= 0 THEN
    RAISE EXCEPTION 'Quantidade deve ser maior que zero';
  END IF;

  IF p_preco_total IS NOT NULL AND p_preco_total < 0 THEN
    RAISE EXCEPTION 'Preço total não pode ser negativo';
  END IF;

  IF p_preco_unitario IS NOT NULL AND p_preco_unitario < 0 THEN
    RAISE EXCEPTION 'Preço unitário não pode ser negativo';
  END IF;

  v_desconto := round(coalesce(p_desconto, 0), 2);
  IF v_desconto < 0 THEN
    RAISE EXCEPTION 'Desconto não pode ser negativo';
  END IF;

  SELECT sl.*
  INTO v_list
  FROM public.shopping_lists sl
  WHERE sl.id = p_list_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lista não encontrada';
  END IF;

  IF NOT public.is_group_member(v_list.group_id) THEN
    RAISE EXCEPTION 'Sem permissão para incluir item nesta lista';
  END IF;

  IF coalesce(
       v_list.status,
       CASE WHEN v_list.ativa THEN 'active' ELSE 'closed' END
     ) <> 'closed'
     OR coalesce(v_list.ativa, false) = true
  THEN
    RAISE EXCEPTION 'Inclusão retroativa permitida apenas para listas já fechadas';
  END IF;

  v_unit := coalesce(nullif(btrim(p_unidade), ''), 'Un');
  v_qty_text := regexp_replace(v_qty::numeric::text, '(\.\d*?[1-9])0+$|\.0+$', '\1');
  v_qty_label := v_qty_text || ' ' || v_unit;
  v_cat := coalesce(nullif(btrim(p_categoria), ''), 'Outros');
  v_destino := public.infer_purchase_destination(v_cat, p_destino_estoque);
  v_purchase_date := coalesce(v_list.closed_purchase_date, v_list.finalizada_em::date, current_date);

  IF p_preco_total IS NOT NULL THEN
    v_gross_total := round(p_preco_total, 2);
  ELSIF p_preco_unitario IS NOT NULL THEN
    v_gross_total := round(p_preco_unitario * v_qty, 2);
  ELSE
    v_gross_total := NULL;
  END IF;

  IF v_gross_total IS NOT NULL THEN
    IF v_desconto > v_gross_total THEN
      RAISE EXCEPTION 'Desconto (%) não pode ser maior que o valor bruto do item (%)',
        to_char(v_desconto, 'FM999999990.00'),
        to_char(v_gross_total, 'FM999999990.00');
    END IF;
    v_net_total := round(greatest(0, v_gross_total - v_desconto), 2);
    v_net_unit := round(v_net_total / v_qty, 4);
  ELSE
    IF v_desconto > 0 THEN
      RAISE EXCEPTION 'Informe o preço do item para aplicar desconto';
    END IF;
    v_net_total := NULL;
    v_net_unit := NULL;
  END IF;

  INSERT INTO public.items (
    list_id,
    nome,
    quantidade,
    quantidade_raw,
    quantidade_num,
    unidade,
    categoria,
    comprado,
    preco,
    preco_total,
    preco_unitario,
    desconto,
    destino_estoque,
    destination_metadata,
    data_validade,
    nao_aplica_validade,
    criado_por,
    updated_by
  )
  VALUES (
    p_list_id,
    v_nome,
    v_qty_label,
    v_qty_label,
    v_qty,
    v_unit,
    v_cat,
    true,
    v_net_total,
    v_net_total,
    v_net_unit,
    v_desconto,
    v_destino,
    p_destination_metadata,
    CASE WHEN coalesce(p_nao_aplica_validade, false) THEN NULL ELSE p_data_validade END,
    coalesce(p_nao_aplica_validade, false),
    v_user_id,
    v_user_id
  )
  RETURNING id INTO v_item_id;

  IF v_destino = 'freezer' THEN
    v_freezer_item_id := public.insert_freezer_item_from_purchase(
      v_list.group_id,
      v_user_id,
      v_item_id,
      v_nome,
      v_qty,
      v_unit,
      v_purchase_date,
      CASE WHEN coalesce(p_nao_aplica_validade, false) THEN NULL ELSE p_data_validade END,
      v_net_total,
      p_destination_metadata
    );
  ELSIF v_destino = 'beverage' THEN
    v_beverage_item_id := public.insert_beverage_item_from_purchase(
      v_list.group_id,
      v_user_id,
      v_item_id,
      v_nome,
      v_qty,
      CASE WHEN coalesce(p_nao_aplica_validade, false) THEN NULL ELSE p_data_validade END,
      coalesce(p_nao_aplica_validade, false),
      v_net_total,
      p_destination_metadata
    );
  ELSE
    SELECT pc.id, pc.perecivel
      INTO v_product_id, v_perecivel
    FROM public.product_catalog pc
    WHERE pc.group_id = v_list.group_id
      AND lower(pc.nome) = lower(v_nome)
      AND lower(pc.unidade_estoque) = lower(v_unit)
    LIMIT 1;

    IF v_product_id IS NULL THEN
      INSERT INTO public.product_catalog (
        group_id,
        nome,
        categoria,
        consumo_tags,
        unidade_estoque,
        unidade_tipo,
        porcao_padrao,
        unidade_porcao,
        perecivel,
        ativo
      )
      VALUES (
        v_list.group_id,
        v_nome,
        v_cat,
        '{}',
        v_unit,
        'simple',
        1,
        'un',
        NOT coalesce(p_nao_aplica_validade, false),
        true
      )
      RETURNING id, perecivel INTO v_product_id, v_perecivel;
    END IF;

    UPDATE public.items
    SET product_id = v_product_id
    WHERE id = v_item_id;

    SELECT si.id
      INTO v_stock_item_id
    FROM public.stock_items si
    WHERE si.group_id = v_list.group_id
      AND si.product_id = v_product_id
    LIMIT 1
    FOR UPDATE;

    IF v_stock_item_id IS NULL THEN
      INSERT INTO public.stock_items (
        group_id,
        product_id,
        nome,
        categoria,
        unidade,
        quantidade,
        quantidade_atual,
        quantidade_minima,
        tamanho_porcao,
        na_lista,
        auto_adicionar_lista,
        consumo_frequencia,
        consumo_valor,
        data_compra,
        data_validade,
        data_validade_alerta,
        validade_nao_aplica,
        updated_by
      )
      VALUES (
        v_list.group_id,
        v_product_id,
        v_nome,
        v_cat,
        v_unit,
        v_qty,
        v_qty,
        0,
        1,
        false,
        false,
        'weekly',
        0,
        v_purchase_date,
        CASE WHEN coalesce(p_nao_aplica_validade, false) THEN NULL ELSE p_data_validade END,
        CASE WHEN coalesce(p_nao_aplica_validade, false) THEN NULL ELSE p_data_validade END,
        coalesce(p_nao_aplica_validade, false),
        v_user_id
      )
      RETURNING id INTO v_stock_item_id;
    ELSE
      UPDATE public.stock_items si
      SET
        quantidade = coalesce(si.quantidade, 0) + v_qty,
        quantidade_atual = coalesce(si.quantidade_atual, coalesce(si.quantidade, 0)) + v_qty,
        data_compra = greatest(coalesce(si.data_compra, v_purchase_date), v_purchase_date),
        archived_at = NULL,
        data_validade = CASE
          WHEN coalesce(p_nao_aplica_validade, false) THEN NULL
          WHEN p_data_validade IS NOT NULL THEN p_data_validade
          ELSE si.data_validade
        END,
        data_validade_alerta = CASE
          WHEN coalesce(p_nao_aplica_validade, false) THEN NULL
          WHEN p_data_validade IS NOT NULL THEN p_data_validade
          ELSE si.data_validade_alerta
        END,
        validade_nao_aplica = CASE
          WHEN coalesce(p_nao_aplica_validade, false) THEN true
          WHEN p_data_validade IS NOT NULL THEN false
          ELSE si.validade_nao_aplica
        END,
        updated_by = v_user_id
      WHERE si.id = v_stock_item_id;
    END IF;

    INSERT INTO public.stock_lots (
      stock_item_id,
      source_list_item_id,
      quantidade_inicial,
      quantidade_restante,
      unidade,
      custo_total,
      custo_unitario,
      fator_consumo,
      data_compra,
      data_validade,
      created_by
    )
    VALUES (
      v_stock_item_id,
      v_item_id,
      v_qty,
      v_qty,
      v_unit,
      v_net_total,
      v_net_unit,
      NULL,
      v_purchase_date,
      CASE WHEN coalesce(p_nao_aplica_validade, false) THEN NULL ELSE p_data_validade END,
      v_user_id
    )
    RETURNING id INTO v_lot_id;

    v_obs := coalesce(
      nullif(btrim(p_observacao), ''),
      format(
        'Inclusão retroativa na compra (%s): %s %s; total %s; desconto R$ %s',
        v_nome,
        v_qty_text,
        v_unit,
        coalesce('R$ ' || to_char(v_net_total, 'FM999999990.00'), 'sem preço'),
        to_char(v_desconto, 'FM999999990.00')
      )
    );

    INSERT INTO public.stock_movements (
      item_id,
      stock_item_id,
      lot_id,
      tipo,
      quantidade,
      unidade,
      custo_unitario_ref,
      observacao,
      origem,
      source_list_id,
      source_list_item_id,
      criado_por
    )
    VALUES (
      v_stock_item_id,
      v_stock_item_id,
      v_lot_id,
      'ajuste_compra_entrada',
      v_qty,
      v_unit,
      v_net_unit,
      v_obs,
      'retroactive_adjustment',
      p_list_id,
      v_item_id,
      v_user_id
    )
    RETURNING id INTO v_movement_id;
  END IF;

  SELECT coalesce(sum(coalesce(i.preco_total, i.preco, 0)), 0)
  INTO v_list_total
  FROM public.items i
  WHERE i.list_id = p_list_id
    AND i.comprado = true;

  UPDATE public.shopping_lists
  SET
    total = CASE WHEN exists (
      SELECT 1 FROM public.items i
      WHERE i.list_id = p_list_id AND i.comprado = true AND coalesce(i.preco_total, i.preco) IS NOT NULL
    ) THEN round(v_list_total, 2) ELSE NULL END,
    updated_by = v_user_id
  WHERE id = p_list_id
  RETURNING total INTO v_list_total;

  RETURN jsonb_build_object(
    'item_id', v_item_id,
    'list_id', p_list_id,
    'destino_estoque', v_destino,
    'stock_item_id', v_stock_item_id,
    'freezer_item_id', v_freezer_item_id,
    'beverage_item_id', v_beverage_item_id,
    'lot_id', v_lot_id,
    'movement_id', v_movement_id,
    'nome', v_nome,
    'quantidade_num', v_qty,
    'unidade', v_unit,
    'categoria', v_cat,
    'preco_total', v_net_total,
    'preco_unitario', v_net_unit,
    'desconto', v_desconto,
    'list_total', v_list_total,
    'purchase_date', v_purchase_date,
    'updated_by', v_user_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_add_item_to_closed_list(
  uuid, text, numeric, text, text, numeric, numeric, numeric, text, jsonb, date, boolean, text
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.rpc_add_item_to_closed_list(
  uuid, text, numeric, text, text, numeric, numeric, numeric, text, jsonb, date, boolean, text
) TO authenticated;

COMMIT;
