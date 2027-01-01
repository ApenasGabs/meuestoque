-- ====================================================================
-- Migration: 20270101_02_stock_lots_marca_pack_and_rpcs.sql
-- ====================================================================
-- GH #178 / APE-3231:
-- 1. Colunas nullable em stock_lots (marca, nome_original, ean, pack_size, pack_unit, pack_label)
--    e em items (marca, produto_base), sem marca_preferida em stock_items.
-- 2. Atualização de consume_stock_fifo com suporte opcional a p_lot_id (sem sobrecarga ambígua).
-- 3. Atualização de rpc_finalize_shopping_list para matching por produto base sem marca,
--    conversão por pack_size e persistência de marca/embalagem/ean nos lotes.
-- 4. RPC transacional merge_stock_items preservando marcas e embalagens nos lotes.

BEGIN;

-- =====================================================
-- 1) Evolução idempotente em stock_lots e items
-- =====================================================
ALTER TABLE public.stock_lots
  ADD COLUMN IF NOT EXISTS marca text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS nome_original text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS ean text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS pack_size numeric DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS pack_unit text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS pack_label text DEFAULT NULL;

COMMENT ON COLUMN public.stock_lots.marca IS 'Marca opcional do lote físico adquirido (ex: Camil, Namorado, Tio João).';
COMMENT ON COLUMN public.stock_lots.nome_original IS 'Nome original do item na compra, NFC-e ou cadastro manual antes da normalização para produto base.';
COMMENT ON COLUMN public.stock_lots.ean IS 'Código de barras EAN/UPC opcional vinculado ao lote e à marca.';
COMMENT ON COLUMN public.stock_lots.pack_size IS 'Rendimento numérico da embalagem deste lote na unidade do estoque (ex: 5 para 5 kg).';
COMMENT ON COLUMN public.stock_lots.pack_unit IS 'Unidade de medida do pack_size (ex: Kg, g, L, mL, Un).';
COMMENT ON COLUMN public.stock_lots.pack_label IS 'Rótulo da embalagem do lote (ex: pacote, pct, caixa, fardo).';

CREATE INDEX IF NOT EXISTS ix_stock_lots_stock_item_marca
  ON public.stock_lots (stock_item_id, marca)
  WHERE marca IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_stock_lots_ean
  ON public.stock_lots (ean)
  WHERE ean IS NOT NULL;

ALTER TABLE public.items
  ADD COLUMN IF NOT EXISTS marca text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS produto_base text DEFAULT NULL;

COMMENT ON COLUMN public.items.marca IS 'Marca opcional informada no item da lista de compras.';
COMMENT ON COLUMN public.items.produto_base IS 'Produto base sem marca preservando variantes (ex: Arroz Tipo 1, Arroz Integral).';

-- =====================================================
-- 2) consume_stock_fifo com suporte opcional a p_lot_id
-- =====================================================
DROP FUNCTION IF EXISTS public.consume_stock_fifo(
  uuid, numeric, text, text, text, uuid
);

CREATE OR REPLACE FUNCTION public.consume_stock_fifo(
  p_stock_item_id uuid,
  p_quantidade numeric,
  p_tipo text DEFAULT 'saida',
  p_observacao text DEFAULT NULL,
  p_origem text DEFAULT 'quick_consume',
  p_criado_por uuid DEFAULT NULL,
  p_lot_id uuid DEFAULT NULL
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_group_id uuid;
  v_unidade text;
  v_remaining numeric;
  v_consumed_total numeric := 0;
  v_take numeric;
  v_new_qty numeric;
  v_specific_lot record;
  r record;
BEGIN
  v_user_id := coalesce(p_criado_por, auth.uid());
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado';
  END IF;

  IF p_quantidade IS NULL OR p_quantidade <= 0 THEN
    RAISE EXCEPTION 'Quantidade deve ser maior que zero';
  END IF;

  SELECT si.group_id, si.unidade
    INTO v_group_id, v_unidade
  FROM public.stock_items si
  WHERE si.id = p_stock_item_id
  FOR UPDATE;

  IF v_group_id IS NULL THEN
    RAISE EXCEPTION 'Item de estoque não encontrado: %', p_stock_item_id;
  END IF;

  IF NOT public.is_group_member(v_group_id) THEN
    RAISE EXCEPTION 'Sem permissão para consumir este item';
  END IF;

  v_remaining := p_quantidade;

  IF p_lot_id IS NOT NULL THEN
    SELECT sl.id, sl.stock_item_id, sl.quantidade_restante, sl.custo_unitario
      INTO v_specific_lot
    FROM public.stock_lots sl
    WHERE sl.id = p_lot_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Lote não encontrado: %', p_lot_id;
    END IF;

    IF v_specific_lot.stock_item_id <> p_stock_item_id THEN
      RAISE EXCEPTION 'Lote % não pertence ao item de estoque %', p_lot_id, p_stock_item_id;
    END IF;

    IF coalesce(v_specific_lot.quantidade_restante, 0) <= 0 THEN
      RAISE EXCEPTION 'Lote % não possui saldo disponível', p_lot_id;
    END IF;

    IF v_remaining > v_specific_lot.quantidade_restante THEN
      RAISE EXCEPTION 'Saldo insuficiente no lote selecionado (disponível: %, solicitado: %)',
        v_specific_lot.quantidade_restante, v_remaining;
    END IF;

    v_take := least(v_specific_lot.quantidade_restante, v_remaining);

    UPDATE public.stock_lots
    SET quantidade_restante = quantidade_restante - v_take
    WHERE id = v_specific_lot.id;

    INSERT INTO public.stock_movements (
      item_id, stock_item_id, lot_id, tipo, quantidade, unidade,
      custo_unitario_ref, observacao, origem, criado_por
    )
    VALUES (
      p_stock_item_id, p_stock_item_id, v_specific_lot.id, p_tipo, v_take, v_unidade,
      v_specific_lot.custo_unitario, p_observacao, p_origem, v_user_id
    );

    v_remaining := 0;
    v_consumed_total := v_take;
  ELSE
    -- Itera lotes ativos em ordem FEFO/FIFO
    FOR r IN
      SELECT sl.id, sl.quantidade_restante, sl.custo_unitario
      FROM public.stock_lots sl
      WHERE sl.stock_item_id = p_stock_item_id
        AND coalesce(sl.quantidade_restante, 0) > 0
      ORDER BY
        sl.data_validade ASC NULLS LAST,
        sl.data_compra ASC NULLS LAST,
        sl.created_at ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining <= 0;

      v_take := least(r.quantidade_restante, v_remaining);

      UPDATE public.stock_lots
      SET quantidade_restante = quantidade_restante - v_take
      WHERE id = r.id;

      INSERT INTO public.stock_movements (
        item_id, stock_item_id, lot_id, tipo, quantidade, unidade,
        custo_unitario_ref, observacao, origem, criado_por
      )
      VALUES (
        p_stock_item_id, p_stock_item_id, r.id, p_tipo, v_take, v_unidade,
        r.custo_unitario, p_observacao, p_origem, v_user_id
      );

      v_remaining := v_remaining - v_take;
      v_consumed_total := v_consumed_total + v_take;
    END LOOP;

    -- Fallback atômico para itens legados sem lotes suficientes
    IF v_remaining > 0 THEN
      INSERT INTO public.stock_movements (
        item_id, stock_item_id, lot_id, tipo, quantidade, unidade,
        custo_unitario_ref, observacao, origem, criado_por
      )
      VALUES (
        p_stock_item_id, p_stock_item_id, NULL, p_tipo, v_remaining, v_unidade,
        NULL, trim(coalesce(p_observacao, '') || ' (consumo sem lote)'), p_origem, v_user_id
      );

      UPDATE public.stock_items
      SET quantidade = greatest(0, quantidade - v_remaining)
      WHERE id = p_stock_item_id;

      v_consumed_total := v_consumed_total + v_remaining;
    END IF;
  END IF;

  SELECT si.quantidade
    INTO v_new_qty
  FROM public.stock_items si
  WHERE si.id = p_stock_item_id;

  UPDATE public.stock_items
  SET
    quantidade_atual = coalesce(v_new_qty, 0),
    data_validade_alerta = CASE WHEN coalesce(v_new_qty, 0) <= 0 THEN NULL ELSE data_validade_alerta END,
    data_validade = CASE WHEN coalesce(v_new_qty, 0) <= 0 THEN NULL ELSE data_validade END
  WHERE id = p_stock_item_id;

  RETURN v_consumed_total;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_stock_fifo(
  uuid, numeric, text, text, text, uuid, uuid
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.consume_stock_fifo(
  uuid, numeric, text, text, text, uuid, uuid
) TO authenticated;

-- =====================================================
-- 3) rpc_finalize_shopping_list (produto base + marca/pack no lote)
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
  v_stock_qty numeric;
  v_stock_unit text;
  v_pack_size numeric;
  v_pack_unit text;
  v_pack_label text;
  v_marca text;
  v_nome_original text;
  v_base_name text;
  v_ean text;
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
      i.marca,
      i.produto_base,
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
      i.nao_aplica_validade,
      i.pack_size,
      i.pack_unit,
      i.pack_label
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

    IF v_qty <= 0 THEN
      CONTINUE;
    END IF;

    IF r.pack_size IS NOT NULL AND r.pack_size > 0 THEN
      v_pack_size := r.pack_size;
      v_pack_unit := coalesce(nullif(btrim(r.pack_unit), ''), v_unit);
      v_pack_label := coalesce(nullif(btrim(r.pack_label), ''), 'pct');
      v_stock_qty := v_qty * r.pack_size;
      v_stock_unit := v_pack_unit;
    ELSE
      v_pack_size := NULL;
      v_pack_unit := NULL;
      v_pack_label := NULL;
      v_stock_qty := v_qty;
      v_stock_unit := v_unit;
    END IF;

    v_price_total := coalesce(r.raw_price_total, 0);
    v_price_unit := CASE
      WHEN r.raw_price_total IS NOT NULL AND v_stock_qty > 0
        THEN round(r.raw_price_total / v_stock_qty, 4)
      ELSE NULL
    END;

    v_destino := public.infer_purchase_destination(r.categoria, r.destino_estoque);

    IF v_destino = 'freezer' THEN
      PERFORM public.insert_freezer_item_from_purchase(
        v_group_id,
        v_user_id,
        r.id,
        r.nome,
        v_stock_qty,
        v_stock_unit,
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

    v_nome_original := nullif(btrim(r.nome), '');
    v_marca := nullif(btrim(r.marca), '');

    -- Deriva nome sem marca e sem medida física preservando variantes (ex: "Arroz Tipo 1", "Arroz Integral")
    v_base_name := v_nome_original;
    IF v_base_name IS NOT NULL THEN
      v_base_name := regexp_replace(v_base_name, '(^|\s)\*[A-Z0-9]+\*\s*', ' ', 'gi');
      v_base_name := regexp_replace(v_base_name, '\m\d+(?:[.,]\d+)?\s*(?:kg|g|l|ml)\M', ' ', 'gi');
      IF v_marca IS NOT NULL THEN
        v_base_name := regexp_replace(
          v_base_name,
          '(^|\s)' || regexp_replace(v_marca, '([.*+?^${}()|[\]\\])', '\\\1', 'g') || '(\s|$)',
          ' ',
          'gi'
        );
      END IF;
      v_base_name := nullif(btrim(regexp_replace(v_base_name, '\s+', ' ', 'g')), '');
    END IF;
    v_base_name := coalesce(nullif(btrim(r.produto_base), ''), v_base_name, v_nome_original);
    v_ean := NULLIF(btrim(coalesce(r.destination_metadata->>'ean', '')), '');

    IF v_product_id IS NULL THEN
      SELECT pc.id, pc.perecivel
        INTO v_product_id, v_perecivel
      FROM public.product_catalog pc
      WHERE pc.group_id = v_group_id
        AND (
          lower(btrim(pc.nome)) = lower(btrim(v_base_name))
          OR (r.produto_base IS NOT NULL AND lower(btrim(pc.nome)) = lower(btrim(r.produto_base)))
          OR (pc.produto_base IS NOT NULL AND lower(btrim(pc.produto_base)) = lower(btrim(v_base_name)))
        )
        AND lower(pc.unidade_estoque) = lower(v_stock_unit)
      ORDER BY
        CASE WHEN lower(btrim(pc.nome)) = lower(btrim(v_base_name)) THEN 0 ELSE 1 END
      LIMIT 1;
    ELSE
      SELECT pc.perecivel INTO v_perecivel FROM public.product_catalog pc WHERE pc.id = v_product_id;
    END IF;

    v_stock_item_id := NULL;
    IF v_product_id IS NOT NULL THEN
      SELECT si.id
        INTO v_stock_item_id
      FROM public.stock_items si
      WHERE si.group_id = v_group_id
        AND si.product_id = v_product_id
      LIMIT 1;
    END IF;

    IF v_stock_item_id IS NULL THEN
      SELECT si.id, si.product_id
        INTO v_stock_item_id, v_product_id
      FROM public.stock_items si
      WHERE si.group_id = v_group_id
        AND lower(btrim(si.nome)) = lower(btrim(v_base_name))
        AND lower(si.unidade) = lower(v_stock_unit)
      LIMIT 1;
    END IF;

    IF v_product_id IS NULL THEN
      INSERT INTO public.product_catalog (
        group_id,
        nome,
        produto_base,
        marca,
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
        v_base_name,
        v_base_name,
        NULL,
        r.categoria,
        '{}',
        v_stock_unit,
        'simple',
        1,
        'un',
        true,
        true
      )
      ON CONFLICT (group_id, lower(nome), unidade_estoque) DO UPDATE
        SET produto_base = coalesce(public.product_catalog.produto_base, EXCLUDED.produto_base)
      RETURNING id, perecivel INTO v_product_id, v_perecivel;
    END IF;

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
        v_base_name,
        (SELECT pc.categoria FROM public.product_catalog pc WHERE pc.id = v_product_id),
        v_stock_unit,
        v_stock_qty,
        v_stock_qty,
        0,
        1,
        false,
        false,
        'weekly',
        0,
        p_purchase_date,
        r.data_validade,
        r.data_validade,
        coalesce(r.nao_aplica_validade, false)
      )
      RETURNING id INTO v_stock_item_id;
    ELSE
      UPDATE public.stock_items si
      SET
        product_id = coalesce(si.product_id, v_product_id),
        quantidade = coalesce(si.quantidade, 0) + v_stock_qty,
        quantidade_atual = coalesce(si.quantidade_atual, coalesce(si.quantidade, 0)) + v_stock_qty,
        data_compra = p_purchase_date,
        archived_at = NULL,
        na_lista = CASE
          WHEN coalesce(si.quantidade, 0) + v_stock_qty > coalesce(si.quantidade_minima, 0)
            THEN false
          ELSE si.na_lista
        END
      WHERE si.id = v_stock_item_id;
    END IF;

    IF coalesce(r.nao_aplica_validade, false) THEN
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
        data_validade_alerta = CASE
          WHEN data_validade_alerta IS NULL OR r.data_validade < data_validade_alerta
            THEN r.data_validade
          ELSE data_validade_alerta
        END,
        data_validade = CASE
          WHEN data_validade IS NULL OR r.data_validade < data_validade
            THEN r.data_validade
          ELSE data_validade
        END,
        validade_nao_aplica = false
      WHERE id = v_stock_item_id;

      UPDATE public.product_catalog
      SET validade_padrao_dias = greatest(1, (r.data_validade - p_purchase_date)::int)
      WHERE id = v_product_id
        AND (r.data_validade - p_purchase_date) > 0;
    ELSE
      IF coalesce(v_perecivel, true) THEN
        UPDATE public.stock_items
        SET
          data_validade_alerta = NULL,
          data_validade = NULL
        WHERE id = v_stock_item_id
          AND validade_nao_aplica = false
          AND data_validade_alerta IS NULL;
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
      created_by,
      marca,
      nome_original,
      ean,
      pack_size,
      pack_unit,
      pack_label
    )
    VALUES (
      v_stock_item_id,
      r.id,
      v_stock_qty,
      v_stock_qty,
      v_stock_unit,
      r.raw_price_total,
      v_price_unit,
      v_pack_size,
      p_purchase_date,
      CASE WHEN coalesce(r.nao_aplica_validade, false) THEN NULL ELSE r.data_validade END,
      v_user_id,
      v_marca,
      v_nome_original,
      v_ean,
      v_pack_size,
      v_pack_unit,
      v_pack_label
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
      v_stock_qty,
      v_stock_unit,
      v_price_unit,
      CASE
        WHEN r.desconto > 0 AND v_marca IS NOT NULL
          THEN format('Entrada por finalização de compra (%s; desconto: R$ %s)', v_marca, to_char(r.desconto, 'FM999999990.00'))
        WHEN r.desconto > 0
          THEN format('Entrada por finalização de compra (desconto: R$ %s)', to_char(r.desconto, 'FM999999990.00'))
        WHEN v_marca IS NOT NULL
          THEN format('Entrada por finalização de compra (%s)', v_marca)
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
    list_id, product_id, nome, marca, produto_base, quantidade, quantidade_raw, quantidade_num,
    unidade, categoria, comprado, preco, preco_total, preco_unitario,
    criado_por, data_validade, nao_aplica_validade, urgente,
    destino_estoque, destination_metadata, desconto, pack_label, pack_size, pack_unit
  )
  SELECT
    v_next_list_id, i.product_id, i.nome, i.marca, i.produto_base, i.quantidade, coalesce(i.quantidade_raw, i.quantidade),
    i.quantidade_num, i.unidade, i.categoria, false, i.preco, coalesce(i.preco_total, i.preco),
    i.preco_unitario, i.criado_por, NULL, false, coalesce(i.urgente, false),
    coalesce(i.destino_estoque, 'stock'), i.destination_metadata, coalesce(i.desconto, 0),
    i.pack_label, i.pack_size, i.pack_unit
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
-- 4) merge_stock_items (preservando marcas e embalagens nos lotes)
-- =====================================================
CREATE OR REPLACE FUNCTION public.merge_stock_items(
  p_target_item_id uuid,
  p_source_item_ids uuid[],
  p_somar_quantidades boolean DEFAULT true,
  p_target_nome text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_target record;
  v_source record;
  v_clean_source_ids uuid[];
  v_added_qty numeric := 0;
  v_lot_count integer := 0;
  v_total_lots_transferred integer := 0;
  v_final_qty numeric := 0;
  v_final_min numeric := 0;
  v_final_auto boolean := false;
  v_earliest_validity date := NULL;
  v_merged_names text := '';
  v_target_name text;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado';
  END IF;

  IF p_target_item_id IS NULL THEN
    RAISE EXCEPTION 'target_item_id é obrigatório';
  END IF;

  SELECT array_agg(DISTINCT src_id)
    INTO v_clean_source_ids
  FROM unnest(coalesce(p_source_item_ids, '{}'::uuid[])) AS src_id
  WHERE src_id IS NOT NULL
    AND src_id <> p_target_item_id;

  IF v_clean_source_ids IS NULL OR coalesce(array_length(v_clean_source_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'Informe ao menos um item duplicado distinto do item alvo';
  END IF;

  SELECT si.*
    INTO v_target
  FROM public.stock_items si
  WHERE si.id = p_target_item_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item alvo não encontrado: %', p_target_item_id;
  END IF;

  IF NOT public.is_group_member(v_target.group_id) THEN
    RAISE EXCEPTION 'Sem permissão para mesclar itens deste grupo';
  END IF;

  v_final_min := coalesce(v_target.quantidade_minima, 0);
  v_final_auto := coalesce(v_target.auto_adicionar_lista, false);
  v_earliest_validity := coalesce(v_target.data_validade_alerta, v_target.data_validade);
  v_target_name := coalesce(nullif(btrim(p_target_nome), ''), v_target.nome);

  -- Backfill de nome_original e criação de lote legado para o item alvo antes de atualizar stock_items.nome
  UPDATE public.stock_lots sl
  SET nome_original = coalesce(sl.nome_original, v_target.nome)
  WHERE sl.stock_item_id = p_target_item_id
    AND sl.nome_original IS NULL;

  SELECT count(*)::int INTO v_lot_count
  FROM public.stock_lots sl
  WHERE sl.stock_item_id = p_target_item_id;

  IF v_lot_count = 0 AND coalesce(v_target.quantidade, 0) > 0 THEN
    INSERT INTO public.stock_lots (
      stock_item_id,
      quantidade_inicial,
      quantidade_restante,
      unidade,
      data_compra,
      data_validade,
      created_by,
      nome_original,
      pack_size,
      pack_unit,
      pack_label
    )
    VALUES (
      p_target_item_id,
      v_target.quantidade,
      v_target.quantidade,
      v_target.unidade,
      coalesce(v_target.data_compra, current_date),
      coalesce(v_target.data_validade_alerta, v_target.data_validade),
      v_user_id,
      v_target.nome,
      v_target.pack_size,
      CASE WHEN v_target.pack_size IS NOT NULL THEN v_target.unidade ELSE NULL END,
      v_target.pack_label
    );
  END IF;

  FOR v_source IN
    SELECT si.*
    FROM public.stock_items si
    WHERE si.id = ANY(v_clean_source_ids)
    ORDER BY si.criado_em ASC
    FOR UPDATE
  LOOP
    IF v_source.group_id <> v_target.group_id THEN
      RAISE EXCEPTION 'Todos os itens da mesclagem devem pertencer ao mesmo grupo';
    END IF;

    v_merged_names := CASE
      WHEN v_merged_names = '' THEN v_source.nome
      ELSE v_merged_names || ', ' || v_source.nome
    END;

    v_final_min := greatest(v_final_min, coalesce(v_source.quantidade_minima, 0));
    v_final_auto := v_final_auto OR coalesce(v_source.auto_adicionar_lista, false);

    IF coalesce(v_source.data_validade_alerta, v_source.data_validade) IS NOT NULL THEN
      IF v_earliest_validity IS NULL
         OR coalesce(v_source.data_validade_alerta, v_source.data_validade) < v_earliest_validity
      THEN
        v_earliest_validity := coalesce(v_source.data_validade_alerta, v_source.data_validade);
      END IF;
    END IF;

    -- Backfill de nome_original nos lotes antes da transferência para nunca perder o histórico da marca
    UPDATE public.stock_lots sl
    SET nome_original = coalesce(sl.nome_original, v_source.nome)
    WHERE sl.stock_item_id = v_source.id
      AND sl.nome_original IS NULL;

    SELECT count(*)::int INTO v_lot_count
    FROM public.stock_lots sl
    WHERE sl.stock_item_id = v_source.id;

    -- Se item legado tinha saldo sem lote, cria lote preservando nome_original e pack_size
    IF v_lot_count = 0 AND coalesce(v_source.quantidade, 0) > 0 AND coalesce(p_somar_quantidades, true) THEN
      INSERT INTO public.stock_lots (
        stock_item_id,
        quantidade_inicial,
        quantidade_restante,
        unidade,
        data_compra,
        data_validade,
        created_by,
        nome_original,
        pack_size,
        pack_unit,
        pack_label
      )
      VALUES (
        v_source.id,
        v_source.quantidade,
        v_source.quantidade,
        v_source.unidade,
        coalesce(v_source.data_compra, current_date),
        coalesce(v_source.data_validade_alerta, v_source.data_validade),
        v_user_id,
        v_source.nome,
        v_source.pack_size,
        CASE WHEN v_source.pack_size IS NOT NULL THEN v_source.unidade ELSE NULL END,
        v_source.pack_label
      );
      v_lot_count := 1;
    END IF;

    IF NOT coalesce(p_somar_quantidades, true) THEN
      UPDATE public.stock_lots
      SET quantidade_restante = 0
      WHERE stock_item_id = v_source.id
        AND coalesce(quantidade_restante, 0) > 0;
    ELSE
      v_added_qty := v_added_qty + coalesce(v_source.quantidade, 0);
    END IF;

    UPDATE public.stock_lots
    SET stock_item_id = p_target_item_id
    WHERE stock_item_id = v_source.id;

    v_total_lots_transferred := v_total_lots_transferred + v_lot_count;

    UPDATE public.stock_movements
    SET
      item_id = p_target_item_id,
      stock_item_id = p_target_item_id
    WHERE stock_item_id = v_source.id
       OR item_id = v_source.id;
  END LOOP;

  DELETE FROM public.stock_items
  WHERE id = ANY(v_clean_source_ids);

  SELECT coalesce(sum(coalesce(sl.quantidade_restante, 0)), 0)
    INTO v_final_qty
  FROM public.stock_lots sl
  WHERE sl.stock_item_id = p_target_item_id;

  IF NOT EXISTS (SELECT 1 FROM public.stock_lots sl WHERE sl.stock_item_id = p_target_item_id) THEN
    v_final_qty := coalesce(v_target.quantidade, 0) + v_added_qty;
  END IF;

  UPDATE public.stock_items
  SET
    nome = v_target_name,
    quantidade = v_final_qty,
    quantidade_atual = v_final_qty,
    quantidade_minima = v_final_min,
    auto_adicionar_lista = v_final_auto,
    data_validade = CASE
      WHEN NOT coalesce(validade_nao_aplica, false) AND v_earliest_validity IS NOT NULL
        THEN v_earliest_validity
      ELSE data_validade
    END,
    data_validade_alerta = CASE
      WHEN NOT coalesce(validade_nao_aplica, false) AND v_earliest_validity IS NOT NULL
        THEN v_earliest_validity
      ELSE data_validade_alerta
    END
  WHERE id = p_target_item_id;

  INSERT INTO public.stock_movements (
    item_id,
    stock_item_id,
    tipo,
    quantidade,
    unidade,
    observacao,
    origem,
    criado_por
  )
  VALUES (
    p_target_item_id,
    p_target_item_id,
    'ajuste',
    v_final_qty,
    v_target.unidade,
    format('Mesclagem de duplicados (%s) no item ''%s''', v_merged_names, v_target_name),
    'merge',
    v_user_id
  );

  RETURN jsonb_build_object(
    'target_item_id', p_target_item_id,
    'target_nome', v_target_name,
    'merged_source_ids', to_jsonb(v_clean_source_ids),
    'transferred_lots_count', v_total_lots_transferred,
    'final_quantity', v_final_qty,
    'final_min_quantity', v_final_min
  );
END;
$$;

REVOKE ALL ON FUNCTION public.merge_stock_items(uuid, uuid[], boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.merge_stock_items(uuid, uuid[], boolean, text) TO authenticated;

COMMIT;
