-- ====================================================================
-- Migration: 20261130_01_temporal_ledger_guard_and_as_of.sql
-- ====================================================================
-- Formaliza o modelo temporal / event-sourced nativo em PostgreSQL (ADR 0002 / Issue #70):
-- 1. Imutabilidade estrita (Append-Only Ledger Guard) em public.stock_movements:
--    Bloqueia delecoes manuais (permitindo apenas cascade quando o stock_items e removido
--    em operacao de mesclagem/exclusao de grupo) e bloqueia mutacoes em campos contabeis
--    de fatos ja gravados (permitindo apenas reatribuicao de stock_item_id/item_id no merge).
-- 2. RPC de Time-Travel (`rpc_get_stock_as_of`):
--    Reconstroi o saldo quantitativo e o valor financeiro de referencia do estoque
--    em qualquer instante no tempo (`as_of`) a partir do livro-razao imutavel.

begin;

-- =====================================================
-- 1) Append-Only Ledger Guard em public.stock_movements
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
    -- Permite delecao em cascata quando o item de estoque pai ja foi/esta sendo removido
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
    -- Permite apenas reatribuicao de item_id / stock_item_id durante merge_stock_items,
    -- bloqueando qualquer alteracao nos fatos contabeis imutaveis
    if new.id is distinct from old.id
       or new.lot_id is distinct from old.lot_id
       or new.tipo is distinct from old.tipo
       or new.quantidade is distinct from old.quantidade
       or new.unidade is distinct from old.unidade
       or new.custo_unitario_ref is distinct from old.custo_unitario_ref
       or new.origem is distinct from old.origem
       or new.source_list_id is distinct from old.source_list_id
       or new.source_list_item_id is distinct from old.source_list_item_id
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

drop trigger if exists trg_stock_movements_immutability on public.stock_movements;
create trigger trg_stock_movements_immutability
before update or delete on public.stock_movements
for each row
execute function public.enforce_stock_movements_immutability();

-- =====================================================
-- 2) Time-Travel Query RPC: public.rpc_get_stock_as_of
-- =====================================================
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
            when fm.tipo in ('saida', 'consumo', 'consumo_auto') then -fm.quantidade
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

revoke all on function public.rpc_get_stock_as_of(uuid, timestamptz, text) from public;
grant execute on function public.rpc_get_stock_as_of(uuid, timestamptz, text) to authenticated;

commit;
