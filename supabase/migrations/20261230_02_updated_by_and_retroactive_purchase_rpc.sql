-- ====================================================================
-- Migration: 20261230_01_updated_by_and_retroactive_purchase_rpc.sql
-- ====================================================================
-- Refs #153 (APE-2987):
-- 1. Adiciona coluna `updated_by uuid` (FK auth.users(id) ON DELETE SET NULL)
--    em `public.stock_items`, `public.items` e `public.shopping_lists`,
--    alem de `atualizado_em` em `public.shopping_lists`.
-- 2. Triggers seguros para preenchimento automatico de `updated_by` via
--    `auth.uid()` quando houver contexto autenticado (sem sobrescrever
--    auditoria explicita em contextos privilegiados sem auth.uid()).
-- 3. Atualiza CHECK constraints de `public.stock_movements` e a RPC
--    `public.rpc_get_stock_as_of` para suportar ajustes retroativos de compra
--    sem contaminar metricas de consumo.
-- 4. Cria RPC transacional `public.rpc_adjust_closed_list_item` para editar
--    quantidade e/ou preco unitario/total de um item em lista fechada
--    (`status = 'closed'`), validando `is_group_member(group_id)`,
--    recalculando `stock_lots`/`stock_items`/`shopping_lists.total` e
--    registrando `stock_movements` auditavel.

BEGIN;

-- =====================================================
-- 1) Colunas de auditoria (aditivas e idempotentes)
-- =====================================================
ALTER TABLE public.stock_items
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.items
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.shopping_lists
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS atualizado_em timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS ix_stock_items_updated_by
  ON public.stock_items (updated_by)
  WHERE updated_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_items_updated_by
  ON public.items (updated_by)
  WHERE updated_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_shopping_lists_updated_by
  ON public.shopping_lists (updated_by)
  WHERE updated_by IS NOT NULL;

-- =====================================================
-- 2) Triggers de auditoria (updated_by e atualizado_em)
-- =====================================================
CREATE OR REPLACE FUNCTION public.set_audit_updated_by()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth_uid uuid;
BEGIN
  v_auth_uid := auth.uid();

  IF v_auth_uid IS NOT NULL THEN
    NEW.updated_by := v_auth_uid;
  ELSIF TG_OP = 'UPDATE' AND NEW.updated_by IS NOT DISTINCT FROM OLD.updated_by THEN
    NEW.updated_by := OLD.updated_by;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_stock_items_updated_by ON public.stock_items;
CREATE TRIGGER trg_stock_items_updated_by
  BEFORE INSERT OR UPDATE ON public.stock_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_audit_updated_by();

DROP TRIGGER IF EXISTS trg_items_updated_by ON public.items;
CREATE TRIGGER trg_items_updated_by
  BEFORE UPDATE ON public.items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_audit_updated_by();

DROP TRIGGER IF EXISTS trg_shopping_lists_updated_by ON public.shopping_lists;
CREATE TRIGGER trg_shopping_lists_updated_by
  BEFORE UPDATE ON public.shopping_lists
  FOR EACH ROW
  EXECUTE FUNCTION public.set_audit_updated_by();

DROP TRIGGER IF EXISTS trg_shopping_lists_updated_at ON public.shopping_lists;
CREATE TRIGGER trg_shopping_lists_updated_at
  BEFORE UPDATE ON public.shopping_lists
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at_items();

-- =====================================================
-- 3) Constraints de stock_movements e rpc_get_stock_as_of
-- =====================================================
ALTER TABLE public.stock_movements
  DROP CONSTRAINT IF EXISTS stock_movements_tipo_check;

ALTER TABLE public.stock_movements
  ADD CONSTRAINT stock_movements_tipo_check
  CHECK (
    tipo = ANY (
      ARRAY[
        'entrada'::text,
        'saida'::text,
        'ajuste'::text,
        'consumo'::text,
        'consumo_auto'::text,
        'ajuste_validade_bulk'::text,
        'estoque_inicial'::text,
        'perda'::text,
        'descarte'::text,
        'ajuste_compra_entrada'::text,
        'ajuste_compra_saida'::text,
        'ajuste_compra_preco'::text
      ]
    )
  );

ALTER TABLE public.stock_movements
  DROP CONSTRAINT IF EXISTS stock_movements_origem_check;

ALTER TABLE public.stock_movements
  ADD CONSTRAINT stock_movements_origem_check
  CHECK (
    origem = ANY (
      ARRAY[
        'list_finalize'::text,
        'quick_consume'::text,
        'import'::text,
        'adjustment'::text,
        'initial_stock'::text,
        'manual_entry'::text,
        'merge'::text,
        'loss_incident'::text,
        'incident'::text,
        'loss_register'::text,
        'retroactive_adjustment'::text
      ]
    )
  );

CREATE OR REPLACE FUNCTION public.rpc_get_stock_as_of(
  p_group_id uuid,
  p_as_of timestamptz DEFAULT now(),
  p_product_search text DEFAULT NULL
)
RETURNS TABLE (
  stock_item_id uuid,
  nome text,
  categoria text,
  unidade text,
  quantidade_as_of numeric,
  custo_unitario_medio_ref numeric,
  valor_estimado_as_of numeric,
  ultimo_movimento_em timestamptz,
  total_movimentos bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado';
  END IF;

  IF p_group_id IS NULL THEN
    RAISE EXCEPTION 'Grupo inválido';
  END IF;

  IF NOT public.is_group_member(p_group_id) THEN
    RAISE EXCEPTION 'Sem permissão para consultar o histórico deste grupo';
  END IF;

  RETURN QUERY
  WITH filtered_movements AS (
    SELECT
      coalesce(sm.stock_item_id, sm.item_id) AS target_item_id,
      sm.id,
      sm.tipo,
      sm.quantidade,
      sm.custo_unitario_ref,
      sm.criado_em,
      row_number() OVER (
        PARTITION BY coalesce(sm.stock_item_id, sm.item_id)
        ORDER BY sm.criado_em DESC, sm.id DESC
      ) AS rn_desc
    FROM public.stock_movements sm
    JOIN public.stock_items si
      ON si.id = coalesce(sm.stock_item_id, sm.item_id)
    WHERE si.group_id = p_group_id
      AND sm.criado_em <= coalesce(p_as_of, now())
      AND (
        p_product_search IS NULL
        OR btrim(p_product_search) = ''
        OR si.nome ILIKE '%' || btrim(p_product_search) || '%'
      )
  ),
  latest_adjustment AS (
    SELECT
      fm.target_item_id,
      fm.criado_em AS adj_criado_em,
      fm.id AS adj_id,
      fm.quantidade AS adj_quantidade
    FROM filtered_movements fm
    WHERE fm.tipo = 'ajuste'
      AND NOT EXISTS (
        SELECT 1
        FROM filtered_movements fm2
        WHERE fm2.target_item_id = fm.target_item_id
          AND fm2.tipo = 'ajuste'
          AND (
            fm2.criado_em > fm.criado_em
            OR (fm2.criado_em = fm.criado_em AND fm2.id > fm.id)
          )
      )
  ),
  aggregated AS (
    SELECT
      fm.target_item_id,
      coalesce(la.adj_quantidade, 0) + coalesce(
        sum(
          CASE
            WHEN la.adj_id IS NOT NULL AND (
              fm.criado_em < la.adj_criado_em
              OR (fm.criado_em = la.adj_criado_em AND fm.id <= la.adj_id)
            ) THEN 0
            WHEN fm.tipo IN ('entrada', 'estoque_inicial', 'ajuste_compra_entrada') THEN fm.quantidade
            WHEN fm.tipo IN ('saida', 'consumo', 'consumo_auto', 'perda', 'descarte', 'ajuste_compra_saida') THEN -fm.quantidade
            ELSE 0
          END
        ),
        0
      ) AS raw_qty_as_of,
      avg(fm.custo_unitario_ref) FILTER (
        WHERE fm.custo_unitario_ref IS NOT NULL AND fm.custo_unitario_ref > 0
      ) AS avg_unit_cost,
      max(fm.criado_em) AS last_movement_at,
      count(*) AS movements_count
    FROM filtered_movements fm
    LEFT JOIN latest_adjustment la
      ON la.target_item_id = fm.target_item_id
    GROUP BY fm.target_item_id, la.adj_quantidade, la.adj_id, la.adj_criado_em
  )
  SELECT
    si.id AS stock_item_id,
    si.nome,
    coalesce(si.categoria, 'Outros') AS categoria,
    coalesce(si.unidade, 'Un') AS unidade,
    greatest(0::numeric, round(a.raw_qty_as_of, 4)) AS quantidade_as_of,
    round(coalesce(a.avg_unit_cost, 0), 2) AS custo_unitario_medio_ref,
    round(greatest(0::numeric, a.raw_qty_as_of) * coalesce(a.avg_unit_cost, 0), 2) AS valor_estimado_as_of,
    a.last_movement_at AS ultimo_movimento_em,
    a.movements_count AS total_movimentos
  FROM aggregated a
  JOIN public.stock_items si
    ON si.id = a.target_item_id
  ORDER BY si.nome ASC;
END;
$$;

-- =====================================================
-- 4) RPC transacional de ajuste retroativo de compra
-- =====================================================
CREATE OR REPLACE FUNCTION public.rpc_adjust_closed_list_item(
  p_item_id uuid,
  p_quantidade_num numeric DEFAULT NULL,
  p_preco_unitario numeric DEFAULT NULL,
  p_preco_total numeric DEFAULT NULL,
  p_clear_price boolean DEFAULT false,
  p_observacao text DEFAULT NULL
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
  v_stock_item_id uuid;
  v_lot_id uuid;
  v_movement_id uuid;

  v_old_qty numeric;
  v_new_qty numeric;
  v_unit text;
  v_qty_text text;
  v_new_qty_label text;

  v_old_price_total numeric;
  v_old_price_unit numeric;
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

  IF p_quantidade_num IS NULL
     AND p_preco_unitario IS NULL
     AND p_preco_total IS NULL
     AND NOT coalesce(p_clear_price, false)
  THEN
    RAISE EXCEPTION 'Informe ao menos quantidade ou preço para ajustar o item';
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

  IF coalesce(p_clear_price, false) THEN
    v_new_price_total := NULL;
    v_new_price_unit := NULL;
  ELSIF p_preco_total IS NOT NULL AND p_preco_unitario IS NOT NULL THEN
    v_new_price_total := nullif(round(p_preco_total, 2), 0);
    v_new_price_unit := nullif(round(p_preco_unitario, 4), 0);
  ELSIF p_preco_total IS NOT NULL THEN
    v_new_price_total := nullif(round(p_preco_total, 2), 0);
    v_new_price_unit := CASE
      WHEN v_new_price_total IS NOT NULL AND v_new_qty > 0
        THEN round(v_new_price_total / v_new_qty, 4)
      ELSE NULL
    END;
  ELSIF p_preco_unitario IS NOT NULL THEN
    v_new_price_unit := nullif(round(p_preco_unitario, 4), 0);
    v_new_price_total := CASE
      WHEN v_new_price_unit IS NOT NULL AND v_new_qty > 0
        THEN round(v_new_price_unit * v_new_qty, 2)
      ELSE NULL
    END;
  ELSE
    IF v_old_price_unit IS NOT NULL AND v_old_price_unit > 0 THEN
      v_new_price_unit := round(v_old_price_unit, 4);
      v_new_price_total := round(v_new_price_unit * v_new_qty, 2);
    ELSIF v_old_price_total IS NOT NULL AND v_old_price_total > 0 THEN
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
      WHEN v_new_price_total IS NOT NULL AND v_new_price_total > 0 AND v_new_lot_qty > 0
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

    -- trg_sync_stock_item_quantity ja recalculou stock_items.quantidade a partir dos lotes;
    -- sincronizamos quantidade_atual, data_validade_alerta (quando zera) e updated_by.
    UPDATE public.stock_items si
    SET
      quantidade_atual = si.quantidade,
      data_validade_alerta = CASE WHEN si.quantidade <= 0 THEN NULL ELSE si.data_validade_alerta END,
      updated_by = v_user_id
    WHERE si.id = v_stock_item_id
    RETURNING si.quantidade INTO v_new_stock_qty;
  ELSE
    -- Fallback para listas legadas sem registro em stock_lots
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

    IF v_stock_item_id IS NULL THEN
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
      WHEN v_new_price_total IS NOT NULL AND v_new_price_total > 0 AND v_new_qty > 0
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
    updated_by = v_user_id
  WHERE id = p_item_id;

  -- Recalcula total da lista fechada
  SELECT nullif(coalesce(sum(coalesce(i.preco_total, i.preco, 0)), 0), 0)
  INTO v_list_total
  FROM public.items i
  WHERE i.list_id = v_item.list_id
    AND i.comprado = true;

  UPDATE public.shopping_lists
  SET
    total = v_list_total,
    updated_by = v_user_id
  WHERE id = v_item.list_id;

  -- Registra movimento auditavel no ledger append-only
  v_qty_changed := v_lot_qty_delta <> 0;
  v_price_changed := (v_new_price_total IS DISTINCT FROM v_old_price_total)
                     OR (v_new_price_unit IS DISTINCT FROM v_old_price_unit);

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
        'Ajuste retroativo na compra (%s): qtd %s -> %s %s; total %s -> %s',
        v_item.nome,
        regexp_replace(v_old_qty::numeric::text, '(\.\d*?[1-9])0+$|\.0+$', '\1'),
        v_qty_text,
        v_unit,
        coalesce('R$ ' || to_char(v_old_price_total, 'FM999999990.00'), 'sem preço'),
        coalesce('R$ ' || to_char(v_new_price_total, 'FM999999990.00'), 'sem preço')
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
    'lot_id', v_lot_id,
    'movement_id', v_movement_id,
    'previous_quantidade_num', v_old_qty,
    'new_quantidade_num', v_new_qty,
    'unidade', v_unit,
    'previous_preco_total', v_old_price_total,
    'new_preco_total', v_new_price_total,
    'new_preco_unitario', v_new_price_unit,
    'stock_quantity_delta', v_lot_qty_delta,
    'new_stock_quantity', v_new_stock_qty,
    'list_total', v_list_total,
    'updated_by', v_user_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_adjust_closed_list_item(
  uuid, numeric, numeric, numeric, boolean, text
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.rpc_adjust_closed_list_item(
  uuid, numeric, numeric, numeric, boolean, text
) TO authenticated;

COMMIT;
