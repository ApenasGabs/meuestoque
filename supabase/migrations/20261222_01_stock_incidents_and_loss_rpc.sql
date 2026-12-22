-- ====================================================================
-- Migration: 20261222_01_stock_incidents_and_loss_rpc.sql
-- ====================================================================
-- Implementa suporte a registro de perdas, descartes e incidentes em massa (GH #115):
-- 1. Tabela public.stock_incidents com RLS multi-tenant (is_group_member).
-- 2. Atualizacao das CHECK constraints de public.stock_movements (tipo e origem)
--    e adicao de incident_id em stock_movements e freezer_items.
-- 3. Atualizacao do trigger de imutabilidade (incident_id) e rpc_get_stock_as_of
--    (abatimento de 'perda' e 'descarte').
-- 4. RPC atomica public.rpc_register_stock_loss (cria/anexa incidente,
--    abate FIFO em stock_lots, calcula custo estimado, grava stock_movements,
--    limpa data_validade/data_validade_alerta ao zerar e adiciona na lista ativa).

begin;

-- =====================================================
-- 1) Tabela public.stock_incidents
-- =====================================================
create table if not exists public.stock_incidents (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  titulo text not null check (char_length(btrim(titulo)) > 0),
  categoria text not null default 'outro' check (
    categoria in (
      'praga',
      'vencimento',
      'energia',
      'armazenamento',
      'acidente',
      'outro'
    )
  ),
  ocorrido_em timestamptz not null default now(),
  observacoes text,
  custo_total_estimado numeric not null default 0 check (custo_total_estimado >= 0),
  criado_por uuid,
  criado_em timestamptz not null default now()
);

create index if not exists ix_stock_incidents_group_ocorrido
  on public.stock_incidents (group_id, ocorrido_em desc);

alter table public.stock_incidents enable row level security;

drop policy if exists "stock_incidents_group_member_all" on public.stock_incidents;
create policy "stock_incidents_group_member_all"
  on public.stock_incidents for all
  to authenticated
  using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

-- =====================================================
-- 2) Evolucao de public.stock_movements e public.freezer_items
-- =====================================================
alter table public.stock_movements
  add column if not exists incident_id uuid references public.stock_incidents(id) on delete set null;

create index if not exists ix_stock_movements_incident_id
  on public.stock_movements (incident_id)
  where incident_id is not null;

alter table public.stock_movements
  drop constraint if exists stock_movements_tipo_check;

alter table public.stock_movements
  add constraint stock_movements_tipo_check
  check (
    tipo = any (
      array[
        'entrada'::text,
        'saida'::text,
        'ajuste'::text,
        'consumo'::text,
        'consumo_auto'::text,
        'ajuste_validade_bulk'::text,
        'estoque_inicial'::text,
        'perda'::text,
        'descarte'::text
      ]
    )
  );

alter table public.stock_movements
  drop constraint if exists stock_movements_origem_check;

alter table public.stock_movements
  add constraint stock_movements_origem_check
  check (
    origem = any (
      array[
        'list_finalize'::text,
        'quick_consume'::text,
        'import'::text,
        'adjustment'::text,
        'initial_stock'::text,
        'manual_entry'::text,
        'merge'::text,
        'loss_incident'::text,
        'incident'::text,
        'loss_register'::text
      ]
    )
  );

alter table public.freezer_items
  add column if not exists incident_id uuid references public.stock_incidents(id) on delete set null;

create index if not exists ix_freezer_items_incident_id
  on public.freezer_items (incident_id)
  where incident_id is not null;

-- =====================================================
-- 3) Atualizacao do Ledger Guard e rpc_get_stock_as_of
-- =====================================================
create or replace function public.enforce_stock_movements_immutability()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_item_still_exists boolean;
begin
  if tg_op = 'DELETE' then
    if old.stock_item_id is not null then
      select exists (
        select 1 from public.stock_items si where si.id = old.stock_item_id
      ) into v_item_still_exists;

      if not v_item_still_exists then
        return old;
      end if;
    end if;

    raise exception 'Violacao de imutabilidade do ledger: registros em stock_movements sao append-only e nao podem ser removidos manualmente (id=%).', old.id
      using errcode = '55000';
  end if;

  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id
       or new.lot_id is distinct from old.lot_id
       or new.tipo is distinct from old.tipo
       or new.quantidade is distinct from old.quantidade
       or new.unidade is distinct from old.unidade
       or new.custo_unitario_ref is distinct from old.custo_unitario_ref
       or new.origem is distinct from old.origem
       or new.source_list_id is distinct from old.source_list_id
       or new.source_list_item_id is distinct from old.source_list_item_id
       or new.incident_id is distinct from old.incident_id
       or new.criado_por is distinct from old.criado_por
       or new.criado_em is distinct from old.criado_em
       or new.observacao is distinct from old.observacao
    then
      raise exception 'Violacao de imutabilidade do ledger: fatos contabeis em stock_movements nao podem ser alterados apos gravacao (id=%).', old.id
        using errcode = '55000';
    end if;

    return new;
  end if;

  return new;
end;
$$;

create or replace function public.rpc_get_stock_as_of(
  p_group_id uuid,
  p_as_of timestamptz default now(),
  p_product_search text default null
)
returns table (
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
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Usuário não autenticado';
  end if;

  if p_group_id is null then
    raise exception 'Grupo inválido';
  end if;

  if not public.is_group_member(p_group_id) then
    raise exception 'Sem permissão para consultar o histórico deste grupo';
  end if;

  return query
  with filtered_movements as (
    select
      coalesce(sm.stock_item_id, sm.item_id) as target_item_id,
      sm.id,
      sm.tipo,
      sm.quantidade,
      sm.custo_unitario_ref,
      sm.criado_em,
      row_number() over (
        partition by coalesce(sm.stock_item_id, sm.item_id)
        order by sm.criado_em desc, sm.id desc
      ) as rn_desc
    from public.stock_movements sm
    join public.stock_items si
      on si.id = coalesce(sm.stock_item_id, sm.item_id)
    where si.group_id = p_group_id
      and sm.criado_em <= coalesce(p_as_of, now())
      and (
        p_product_search is null
        or btrim(p_product_search) = ''
        or si.nome ilike '%' || btrim(p_product_search) || '%'
      )
  ),
  latest_adjustment as (
    select
      fm.target_item_id,
      fm.criado_em as adj_criado_em,
      fm.id as adj_id,
      fm.quantidade as adj_quantidade
    from filtered_movements fm
    where fm.tipo = 'ajuste'
      and not exists (
        select 1
        from filtered_movements fm2
        where fm2.target_item_id = fm.target_item_id
          and fm2.tipo = 'ajuste'
          and (
            fm2.criado_em > fm.criado_em
            or (fm2.criado_em = fm.criado_em and fm2.id > fm.id)
          )
      )
  ),
  aggregated as (
    select
      fm.target_item_id,
      coalesce(la.adj_quantidade, 0) + coalesce(
        sum(
          case
            when la.adj_id is not null and (
              fm.criado_em < la.adj_criado_em
              or (fm.criado_em = la.adj_criado_em and fm.id <= la.adj_id)
            ) then 0
            when fm.tipo in ('entrada', 'estoque_inicial') then fm.quantidade
            when fm.tipo in ('saida', 'consumo', 'consumo_auto', 'perda', 'descarte') then -fm.quantidade
            else 0
          end
        ),
        0
      ) as raw_qty_as_of,
      avg(fm.custo_unitario_ref) filter (
        where fm.custo_unitario_ref is not null and fm.custo_unitario_ref > 0
      ) as avg_unit_cost,
      max(fm.criado_em) as last_movement_at,
      count(*) as movements_count
    from filtered_movements fm
    left join latest_adjustment la
      on la.target_item_id = fm.target_item_id
    group by fm.target_item_id, la.adj_quantidade, la.adj_id, la.adj_criado_em
  )
  select
    si.id as stock_item_id,
    si.nome,
    coalesce(si.categoria, 'Outros') as categoria,
    coalesce(si.unidade, 'Un') as unidade,
    greatest(0::numeric, round(a.raw_qty_as_of, 4)) as quantidade_as_of,
    round(coalesce(a.avg_unit_cost, 0), 2) as custo_unitario_medio_ref,
    round(greatest(0::numeric, a.raw_qty_as_of) * coalesce(a.avg_unit_cost, 0), 2) as valor_estimado_as_of,
    a.last_movement_at as ultimo_movimento_em,
    a.movements_count as total_movimentos
  from aggregated a
  join public.stock_items si
    on si.id = a.target_item_id
  order by si.nome asc;
end;
$$;

-- =====================================================
-- 4) RPC Atomica: public.rpc_register_stock_loss
-- =====================================================
create or replace function public.rpc_register_stock_loss(
  p_group_id uuid,
  p_items jsonb,
  p_incident_id uuid default null,
  p_create_incident boolean default true,
  p_titulo text default null,
  p_categoria text default 'outro',
  p_ocorrido_em timestamptz default now(),
  p_observacoes text default null,
  p_add_to_shopping_list boolean default false,
  p_origem text default 'loss_incident',
  p_criado_por uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_incident_id uuid;
  v_incident_group_id uuid;
  v_categoria text;
  v_origem text;
  v_total_cost numeric := 0;
  v_processed_count integer := 0;
  v_added_list_count integer := 0;
  v_active_list_id uuid;
  v_el jsonb;
  v_item_id uuid;
  v_item_qty numeric;
  v_item_tipo text;
  v_item_obs text;
  v_should_add boolean;
  v_si_group_id uuid;
  v_si_nome text;
  v_si_categoria text;
  v_si_unidade text;
  v_remaining numeric;
  v_take numeric;
  v_new_qty numeric;
  v_list_item_exists boolean;
  r record;
begin
  v_user_id := coalesce(p_criado_por, auth.uid());
  if v_user_id is null then
    raise exception 'Usuário não autenticado';
  end if;

  if p_group_id is null then
    raise exception 'Grupo inválido';
  end if;

  if not public.is_group_member(p_group_id) then
    raise exception 'Sem permissão para registrar perdas neste grupo';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Lista de itens para registro de perda não pode ser vazia';
  end if;

  v_categoria := coalesce(nullif(btrim(p_categoria), ''), 'outro');
  if v_categoria not in ('praga', 'vencimento', 'energia', 'armazenamento', 'acidente', 'outro') then
    raise exception 'Categoria de incidente inválida: %', v_categoria;
  end if;

  v_origem := coalesce(nullif(btrim(p_origem), ''), 'loss_incident');
  if v_origem not in ('loss_incident', 'incident', 'loss_register') then
    raise exception 'Origem de perda inválida: %', v_origem;
  end if;

  -- Resolver ou criar incidente
  if p_incident_id is not null then
    select si.group_id
      into v_incident_group_id
    from public.stock_incidents si
    where si.id = p_incident_id
    for update;

    if v_incident_group_id is null then
      raise exception 'Incidente não encontrado: %', p_incident_id;
    end if;

    if v_incident_group_id <> p_group_id then
      raise exception 'Incidente não pertence ao grupo informado';
    end if;

    v_incident_id := p_incident_id;
  elsif coalesce(p_create_incident, true) then
    insert into public.stock_incidents (
      group_id,
      titulo,
      categoria,
      ocorrido_em,
      observacoes,
      custo_total_estimado,
      criado_por
    )
    values (
      p_group_id,
      coalesce(nullif(btrim(p_titulo), ''), 'Registro de perda'),
      v_categoria,
      coalesce(p_ocorrido_em, now()),
      nullif(btrim(p_observacoes), ''),
      0,
      v_user_id
    )
    returning id into v_incident_id;
  else
    v_incident_id := null;
  end if;

  -- Processar cada item
  for v_el in select * from jsonb_array_elements(p_items)
  loop
    v_item_id := (v_el->>'stock_item_id')::uuid;
    v_item_qty := (v_el->>'quantidade')::numeric;
    v_item_tipo := coalesce(nullif(btrim(v_el->>'tipo'), ''), 'perda');
    v_item_obs := coalesce(nullif(btrim(v_el->>'observacao'), ''), nullif(btrim(p_observacoes), ''));
    v_should_add := coalesce((v_el->>'add_to_shopping_list')::boolean, p_add_to_shopping_list, false);

    if v_item_id is null then
      raise exception 'stock_item_id obrigatório em cada item';
    end if;

    if v_item_qty is null or v_item_qty <= 0 then
      raise exception 'Quantidade deve ser maior que zero para o item %', v_item_id;
    end if;

    if v_item_tipo not in ('perda', 'descarte') then
      raise exception 'Tipo inválido para perda/descarte: %', v_item_tipo;
    end if;

    select si.group_id, si.nome, si.categoria, si.unidade
      into v_si_group_id, v_si_nome, v_si_categoria, v_si_unidade
    from public.stock_items si
    where si.id = v_item_id
    for update;

    if v_si_group_id is null then
      raise exception 'Item de estoque não encontrado: %', v_item_id;
    end if;

    if v_si_group_id <> p_group_id then
      raise exception 'Item de estoque não pertence ao grupo: %', v_item_id;
    end if;

    v_remaining := v_item_qty;

    -- Abate FIFO nos lotes ativos
    for r in
      select sl.id, sl.quantidade_restante, sl.custo_unitario
      from public.stock_lots sl
      where sl.stock_item_id = v_item_id
        and coalesce(sl.quantidade_restante, 0) > 0
      order by
        sl.data_validade asc nulls last,
        sl.data_compra asc nulls last,
        sl.created_at asc
      for update
    loop
      exit when v_remaining <= 0;

      v_take := least(r.quantidade_restante, v_remaining);

      update public.stock_lots
      set quantidade_restante = quantidade_restante - v_take
      where id = r.id;

      insert into public.stock_movements (
        item_id,
        stock_item_id,
        lot_id,
        incident_id,
        tipo,
        quantidade,
        unidade,
        custo_unitario_ref,
        observacao,
        origem,
        criado_por
      )
      values (
        v_item_id,
        v_item_id,
        r.id,
        v_incident_id,
        v_item_tipo,
        v_take,
        v_si_unidade,
        r.custo_unitario,
        v_item_obs,
        v_origem,
        v_user_id
      );

      v_total_cost := v_total_cost + (coalesce(r.custo_unitario, 0) * v_take);
      v_remaining := v_remaining - v_take;
    end loop;

    -- Fallback atomico se nao houver lotes suficientes
    if v_remaining > 0 then
      insert into public.stock_movements (
        item_id,
        stock_item_id,
        lot_id,
        incident_id,
        tipo,
        quantidade,
        unidade,
        custo_unitario_ref,
        observacao,
        origem,
        criado_por
      )
      values (
        v_item_id,
        v_item_id,
        null,
        v_incident_id,
        v_item_tipo,
        v_remaining,
        v_si_unidade,
        null,
        trim(coalesce(v_item_obs, '') || ' (perda sem lote)'),
        v_origem,
        v_user_id
      );

      update public.stock_items
      set quantidade = greatest(0, quantidade - v_remaining)
      where id = v_item_id;
    end if;

    -- Limpa data_validade e data_validade_alerta se quantidade zerou
    select quantidade
      into v_new_qty
    from public.stock_items
    where id = v_item_id;

    if coalesce(v_new_qty, 0) <= 0 then
      update public.stock_items
      set data_validade = null,
          data_validade_alerta = null
      where id = v_item_id;
    end if;

    -- Reposicao opcional na lista de compras ativa sem duplicar
    if v_should_add then
      if v_active_list_id is null then
        select sl.id
          into v_active_list_id
        from public.shopping_lists sl
        where sl.group_id = p_group_id
          and (sl.ativa = true or sl.status = 'active')
        limit 1;

        if v_active_list_id is null then
          insert into public.shopping_lists (group_id, ativa, status)
          values (p_group_id, true, 'active')
          returning id into v_active_list_id;
        end if;
      end if;

      select exists (
        select 1
        from public.items it
        where it.list_id = v_active_list_id
          and lower(btrim(it.nome)) = lower(btrim(v_si_nome))
      ) into v_list_item_exists;

      if not v_list_item_exists then
        insert into public.items (
          list_id,
          nome,
          quantidade,
          categoria,
          comprado,
          criado_por
        )
        values (
          v_active_list_id,
          v_si_nome,
          '1 un',
          coalesce(nullif(btrim(v_si_categoria), ''), 'Outros'),
          false,
          v_user_id
        );

        v_added_list_count := v_added_list_count + 1;
      end if;

      update public.stock_items
      set na_lista = true
      where id = v_item_id;
    end if;

    v_processed_count := v_processed_count + 1;
  end loop;

  if v_incident_id is not null and v_total_cost > 0 then
    update public.stock_incidents
    set custo_total_estimado = coalesce(custo_total_estimado, 0) + round(v_total_cost, 2)
    where id = v_incident_id;
  end if;

  return jsonb_build_object(
    'incident_id', v_incident_id,
    'total_cost', round(v_total_cost, 2),
    'processed_items', v_processed_count,
    'shopping_list_added', v_added_list_count
  );
end;
$$;

revoke all on function public.rpc_register_stock_loss(
  uuid, jsonb, uuid, boolean, text, text, timestamptz, text, boolean, text, uuid
) from public;

grant execute on function public.rpc_register_stock_loss(
  uuid, jsonb, uuid, boolean, text, text, timestamptz, text, boolean, text, uuid
) to authenticated;

commit;
