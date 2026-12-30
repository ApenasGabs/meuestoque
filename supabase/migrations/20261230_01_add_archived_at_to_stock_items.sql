-- ====================================================================
-- Migration: 20261230_01_add_archived_at_to_stock_items.sql
-- ====================================================================
-- Issue #151 (APE-2986): Suporte a arquivamento e restauração em public.stock_items
-- preservando integralmente o histórico financeiro e contábil em stock_lots e stock_movements.
-- 1. Adiciona coluna idempotente `archived_at timestamptz` (NULL = ativo).
-- 2. Cria índices parciais para listagem rápida de ativos e arquivados por grupo.
-- 3. Mantém RLS multi-tenant existente (`stock_items_all_v2` via `is_group_member(group_id)`).
-- 4. Cria RPC atômica `public.rpc_archive_stock_items(p_item_ids uuid[], p_archived boolean)`.
-- 5. Atualiza `public.rpc_finalize_shopping_list` para restaurar item arquivado ao recomprar.

begin;

-- 1) Coluna aditiva e idempotente em public.stock_items
alter table public.stock_items
  add column if not exists archived_at timestamptz default null;

comment on column public.stock_items.archived_at is
  'Data/hora em que o item foi arquivado. NULL indica item ativo na operação diária; preenchido preserva stock_lots e stock_movements.';

-- 2) Índices parciais para consultas de itens ativos e arquivados por grupo
create index if not exists idx_stock_items_group_active
  on public.stock_items (group_id, nome)
  where archived_at is null;

create index if not exists idx_stock_items_group_archived
  on public.stock_items (group_id, archived_at desc)
  where archived_at is not null;

-- 3) RPC atômica para arquivar ou restaurar itens em lote preservando lotes e movimentações
create or replace function public.rpc_archive_stock_items(
  p_item_ids uuid[],
  p_archived boolean default true
)
returns table (
  id uuid,
  nome text,
  archived_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_item_id uuid;
  v_group_id uuid;
  v_now timestamptz := now();
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Usuário não autenticado';
  end if;

  if p_item_ids is null or coalesce(array_length(p_item_ids, 1), 0) = 0 then
    raise exception 'Informe ao menos um item de estoque';
  end if;

  foreach v_item_id in array p_item_ids loop
    select si.group_id
      into v_group_id
    from public.stock_items si
    where si.id = v_item_id;

    if v_group_id is null then
      raise exception 'Item de estoque não encontrado: %', v_item_id;
    end if;

    if not public.is_group_member(v_group_id) then
      raise exception 'Sem permissão para item de estoque %', v_item_id;
    end if;
  end loop;

  return query
  update public.stock_items si
  set archived_at = case
    when coalesce(p_archived, true) then coalesce(si.archived_at, v_now)
    else null
  end
  where si.id = any(p_item_ids)
  returning si.id, si.nome, si.archived_at;
end;
$$;

revoke all on function public.rpc_archive_stock_items(uuid[], boolean) from public;
grant execute on function public.rpc_archive_stock_items(uuid[], boolean) to authenticated;

-- 4) Atualizar rpc_finalize_shopping_list para restaurar automaticamente item arquivado ao recomprar
create or replace function public.rpc_finalize_shopping_list(
  p_list_id uuid,
  p_purchase_date date default current_date
)
returns table(next_list_id uuid, bought_items_count integer, pending_items_count integer, finalized_total numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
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
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Usuário não autenticado';
  end if;

  select sl.group_id, sl.status
    into v_group_id, v_status
  from public.shopping_lists sl
  where sl.id = p_list_id
  for update;

  if v_group_id is null then
    raise exception 'Lista não encontrada';
  end if;

  if not public.is_group_member(v_group_id) then
    raise exception 'Sem permissão para finalizar lista deste grupo';
  end if;

  if coalesce(v_status, 'active') <> 'active' then
    raise exception 'Lista já não está ativa';
  end if;

  select
    count(*) filter (where i.comprado = true),
    count(*) filter (where i.comprado = false),
    coalesce(sum(coalesce(i.preco_total, i.preco, 0)), 0)
  into v_bought_count, v_pending_count, v_total
  from public.items i
  where i.list_id = p_list_id;

  for r in
    select
      i.id,
      i.nome,
      coalesce(nullif(i.categoria, ''), 'Outros') as categoria,
      i.product_id,
      i.quantidade_num,
      i.unidade,
      coalesce(i.quantidade_raw, i.quantidade, '1 un') as quantidade_raw,
      coalesce(i.preco_total, i.preco, 0) as preco_total,
      i.criado_por,
      i.data_validade,
      i.nao_aplica_validade
    from public.items i
    where i.list_id = p_list_id
      and i.comprado = true
  loop
    v_product_id := r.product_id;

    v_qty := coalesce(r.quantidade_num, 0);
    if v_qty <= 0 then
      if regexp_match(trim(r.quantidade_raw), '^(\d+(?:[\.,]\d+)?)') is not null then
        v_qty := replace((regexp_match(trim(r.quantidade_raw), '^(\d+(?:[\.,]\d+)?)'))[1], ',', '.')::numeric;
      else
        v_qty := 1;
      end if;
    end if;

    v_unit := coalesce(nullif(r.unidade, ''), '');
    if v_unit = '' then
      if regexp_match(trim(r.quantidade_raw), '^\d+(?:[\.,]\d+)?\s+([[:alpha:]]+)$') is not null then
        v_unit := (regexp_match(trim(r.quantidade_raw), '^\d+(?:[\.,]\d+)?\s+([[:alpha:]]+)$'))[1];
      else
        v_unit := 'un';
      end if;
    end if;

    v_price_total := coalesce(r.preco_total, 0);
    v_price_unit := case when v_price_total > 0 and v_qty > 0 then v_price_total / v_qty else null end;

    if v_qty <= 0 then
      continue;
    end if;

    if v_product_id is null then
      select pc.id, pc.perecivel
        into v_product_id, v_perecivel
      from public.product_catalog pc
      where pc.group_id = v_group_id
        and lower(pc.nome) = lower(r.nome)
        and pc.unidade_estoque = v_unit
      limit 1;
    else
      select pc.perecivel into v_perecivel from public.product_catalog pc where pc.id = v_product_id;
    end if;

    if v_product_id is null then
      insert into public.product_catalog (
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
      values (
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
      returning id, perecivel into v_product_id, v_perecivel;
    end if;

    select si.id
      into v_stock_item_id
    from public.stock_items si
    where si.group_id = v_group_id
      and si.product_id = v_product_id
    limit 1;

    if v_stock_item_id is null then
      insert into public.stock_items (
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
      values (
        v_group_id,
        v_product_id,
        (select pc.nome from public.product_catalog pc where pc.id = v_product_id),
        (select pc.categoria from public.product_catalog pc where pc.id = v_product_id),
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
      returning id into v_stock_item_id;
    else
      update public.stock_items si
      set
        quantidade = coalesce(si.quantidade, 0) + v_qty,
        quantidade_atual = coalesce(si.quantidade_atual, coalesce(si.quantidade, 0)) + v_qty,
        data_compra = p_purchase_date,
        archived_at = null
      where si.id = v_stock_item_id;
    end if;

    if r.nao_aplica_validade then
      update public.stock_items
      set
        validade_nao_aplica = true,
        data_validade_alerta = null,
        data_validade = null
      where id = v_stock_item_id;

      update public.product_catalog
      set perecivel = false
      where id = v_product_id;
    elsif r.data_validade is not null then
      update public.stock_items
      set
        data_validade_alerta = r.data_validade,
        data_validade = r.data_validade,
        validade_nao_aplica = false
      where id = v_stock_item_id;

      update public.product_catalog
      set validade_padrao_dias = greatest(1, (r.data_validade - p_purchase_date)::int)
      where id = v_product_id
        and (r.data_validade - p_purchase_date) > 0;
    else
      if v_perecivel then
        update public.stock_items
        set
          data_validade_alerta = null,
          data_validade = null
        where id = v_stock_item_id
          and validade_nao_aplica = false;
      end if;
    end if;

    insert into public.stock_lots (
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
    values (
      v_stock_item_id,
      r.id,
      v_qty,
      v_qty,
      v_unit,
      nullif(v_price_total, 0),
      v_price_unit,
      null,
      p_purchase_date,
      r.data_validade,
      v_user_id
    )
    returning id into v_lot_id;

    insert into public.stock_movements (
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
    values (
      v_stock_item_id,
      v_stock_item_id,
      v_lot_id,
      'entrada',
      v_qty,
      v_unit,
      v_price_unit,
      'Entrada por finalização de compra',
      'list_finalize',
      p_list_id,
      r.id,
      v_user_id
    );
  end loop;

  update public.shopping_lists
  set
    ativa = false,
    status = 'closed',
    finalizada_em = now(),
    finalized_at = now(),
    closed_purchase_date = p_purchase_date,
    fechado_por = v_user_id,
    total = nullif(v_total, 0)
  where id = p_list_id;

  select sl.id
    into v_existing_active_list_id
  from public.shopping_lists sl
  where sl.group_id = v_group_id
    and sl.ativa = true
    and sl.id <> p_list_id
  order by sl.criada_em desc nulls last, sl.id desc
  limit 1;

  if v_existing_active_list_id is null then
    begin
      insert into public.shopping_lists (group_id, ativa, status)
      values (v_group_id, true, 'active')
      returning id into v_next_list_id;
    exception
      when unique_violation then
        select sl.id
          into v_next_list_id
        from public.shopping_lists sl
        where sl.group_id = v_group_id
          and sl.ativa = true
        order by sl.criada_em desc nulls last, sl.id desc
        limit 1;
    end;
  else
    v_next_list_id := v_existing_active_list_id;
  end if;

  insert into public.items (
    list_id, product_id, nome, quantidade, quantidade_raw, quantidade_num,
    unidade, categoria, comprado, preco, preco_total, preco_unitario,
    criado_por, data_validade, nao_aplica_validade, urgente
  )
  select
    v_next_list_id, i.product_id, i.nome, i.quantidade, coalesce(i.quantidade_raw, i.quantidade),
    i.quantidade_num, i.unidade, i.categoria, false, i.preco, coalesce(i.preco_total, i.preco),
    i.preco_unitario, i.criado_por, null, false, coalesce(i.urgente, false)
  from public.items i
  where i.list_id = p_list_id
    and i.comprado = false;

  delete from public.items where list_id = p_list_id and comprado = false;

  next_list_id := v_next_list_id;
  bought_items_count := v_bought_count;
  pending_items_count := v_pending_count;
  finalized_total := v_total;

  return next;
end;
$$;

revoke all on function public.rpc_finalize_shopping_list(uuid, date) from public;
grant execute on function public.rpc_finalize_shopping_list(uuid, date) to authenticated;

commit;
