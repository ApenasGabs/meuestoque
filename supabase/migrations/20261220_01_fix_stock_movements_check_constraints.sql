-- ====================================================================
-- Migration: 20261220_01_fix_stock_movements_check_constraints.sql
-- ====================================================================
-- Corrige as constraints CHECK de public.stock_movements para alinhar o banco
-- com os valores ja utilizados pelas ferramentas MCP (add_stock_item,
-- merge_stock_items) e pela RPC rpc_get_stock_as_of (Issue #108):
-- - tipo: adiciona 'estoque_inicial' e 'consumo'
-- - origem: adiciona 'initial_stock', 'manual_entry' e 'merge'

begin;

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
        'estoque_inicial'::text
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
        'merge'::text
      ]
    )
  );

commit;
