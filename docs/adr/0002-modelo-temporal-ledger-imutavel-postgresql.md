# 0002 — Modelo Temporal e Ledger Imutável Nativo em PostgreSQL vs. Datomic/DataScript para Estoque e Lotes FIFO

- **Status:** Aceita
- **Data:** 2026-11-30
- **Autores:** @ApenasGabs, Pai do Kraken (Paperclip AI)
- **Referências:** [Issue #70](https://github.com/ApenasGabs/meuestoque/issues/70), `APE-80`, `APE-767`

---

## 1. Contexto e Problema

O **Meu Estoque** gerencia o ciclo completo de despensa doméstica e compras com três entidades centrais:
1. `stock_items` — Visão consolidada (projeção) do item na despensa (`quantidade`, `data_validade`, `data_validade_alerta`, `validade_nao_aplica`).
2. `stock_lots` — Lotes físicos criados a cada compra ou entrada (`quantidade_inicial`, `quantidade_restante`, `custo_unitario`, `data_compra`, `data_validade`).
3. `stock_movements` — Livro-razão (*ledger*) de fatos contábeis (`entrada`, `estoque_inicial`, `saida`, `consumo_auto`, `ajuste`, `ajuste_validade_bulk`).

A [Issue #70](https://github.com/ApenasGabs/meuestoque/issues/70) solicitou uma avaliação de viabilidade técnica sobre a adoção de um banco de dados temporal/imutável (estilo **Datomic** ou **DataScript**) para unificar `stock_items`, `stock_lots` e `stock_movements` em um modelo único de fatos imutáveis, analisando quatro eixos:
1. **Unificação Contábil vs. Complexidade de Migração**
2. **Impacto no Ecossistema Supabase (Auth, RLS, RPCs) e Viabilidade de Abordagem Híbrida**
3. **Impacto no Servidor MCP (`api/mcp.ts`) e Clientes (Web React 19 + Zustand)**
4. **Viabilidade Operacional, Consumo de Recursos e ROI**

---

## 2. Opções Consideradas

| Critério | Opção A: Substituir Supabase por Datomic Pro / XTDB | Opção B: Abordagem Híbrida (Supabase Auth/RLS + DataScript / Motor Temporal p/ Lotes FIFO) | Opção C (Escolhida): Ledger Temporal / Event-Sourced Nativo em PostgreSQL (Supabase) |
|---|---|---|---|
| **Leitura de Saldo Atual (`get_stock_items`)** | Derivação em leitura via Datalog sobre todos os datoms históricos ou manutenção de projeção manual | Exige hidratar todos os datoms na memória da Serverless Function (`api/mcp.ts`) a cada chamada | **O(1)** via leitura indexada na projeção `stock_items` (sincronizada na escrita por triggers ACID) |
| **Consumo FIFO Concorrente (`consume_stock_fifo`)** | Serialização global no Transactor único (fila única de escrita) | **Inviável em Vercel Serverless**: instâncias concorrentes não compartilham heap V8, gerando *race conditions* e *lost updates* | **ACID nativo com Row-Level Locking** (`SELECT ... FOR UPDATE` apenas nos lotes ativos do item consumido) |
| **Segurança Multi-Tenant (Auth + RLS)** | Sem suporte nativo aos JWTs do Supabase e `is_group_member(group_id)`; exige reescrever camada BaaS | Quebra integridade referencial (FKs) com `product_catalog` e `shopping_lists`; introduz *dual-write* (2PC) | **100% nativo** via `auth.uid()`, `is_group_member(group_id)` e JWT curto emitido por `exchange_mcp_api_key` |
| **Consultas Time-Travel (`as-of`)** | Nativo via `d/as-of` e `d/history` | Exige replay completo de snapshots JSON em memória | **Nativo em SQL** via `rpc_get_stock_as_of(p_group_id, p_as_of)` + tool MCP `get_stock_as_of` |
| **Custo Operacional e Infraestrutura** | Alto (JVM Transactor dedicado 2–4 GB RAM + Storage + Backup separado) | Médio/Alto (complexidade de sincronização distribuída e latência de cold-start) | **Zero overhead adicional** (100% contido no Supabase Postgres + Vercel Serverless existentes) |

---

## 3. Decisão Arquitetural

Decidimos pelo **NO-GO** para a adoção de Datomic Pro, XTDB ou DataScript (tanto em substituição ao Supabase quanto em topologia híbrida *dual-write*) e pelo **GO** para a **consolidação do Ledger Temporal / Event-Sourced nativo em PostgreSQL (Supabase)**:

1. **Arquitetura CQRS / Event-Sourced Nativa no Postgres:**
   - `public.stock_movements` é formalizado como o **livro-razão imutável (append-only ledger)** de todos os fatos contábeis do estoque.
   - `public.stock_lots` mantém o estado físico de cada lote para execução atômica do algoritmo FIFO/FEFO (`consume_stock_fifo` com `FOR UPDATE`).
   - `public.stock_items` atua estritamente como **projeção materializada de leitura O(1)** (*read model*), sincronizada transacionalmente via triggers (`trg_sync_stock_item_quantity` e `trg_sync_stock_item_validade`) e RPCs (`rpc_finalize_shopping_list`, `consume_stock_fifo`, `rpc_bulk_update_stock_validity`).
2. **Garantia de Imutabilidade Estrita no SGBD (`trg_stock_movements_immutability`):**
   - A trigger `BEFORE UPDATE OR DELETE ON public.stock_movements` (`enforce_stock_movements_immutability()`) impede a exclusão manual ou adulteração retroativa de fatos contábeis (`quantidade`, `tipo`, `custo_unitario_ref`, `lot_id`, `criado_em`, `origem`), permitindo exclusivamente:
     - Reatribuição de ponteiro (`stock_item_id` / `item_id`) durante a fusão auditada de itens duplicados (`merge_stock_items`);
     - Deleção em cascata quando o próprio `stock_items` pai já foi removido (ex: dedup ou exclusão de grupo).
3. **Consultas Time-Travel (`as-of`) em SQL e no MCP Server:**
   - A função `public.rpc_get_stock_as_of(p_group_id uuid, p_as_of timestamptz, p_product_search text)` reconstrói o saldo quantitativo e o valor financeiro estimado de qualquer item da despensa em um instante arbitrário no passado (`criado_em <= p_as_of`), respeitando marcos de balanço (`tipo = 'ajuste'`) e somando deltas subsequentes (`entrada`, `estoque_inicial`, `saida`, `consumo`, `consumo_auto`).
   - O servidor MCP expõe a ferramenta `get_stock_as_of` em `src/mcp/tools/insights.ts`, permitindo a agentes de IA responderem perguntas temporais (*"Qual era o saldo e o valor do meu estoque em tal data?"*) com fallback resiliente.

---

## 4. Consequências e Trade-Offs

### Ganhos e Impactos Positivos
- **Imutabilidade e Time-Travel sem Custo de Infraestrutura:** Conquistamos as duas maiores virtudes do Datomic (fatos imutáveis e consultas `as-of` no tempo) mantendo 100% da stack atual (Supabase Postgres + RLS + PostgREST + Vercel Serverless).
- **Prevenção de Dual-Write:** Eliminamos o risco de inconsistência silenciosa entre listas fechadas e lotes de estoque que ocorreria em uma arquitetura híbrida Postgres + banco temporal externo.
- **Performance de Leitura O(1) Preservada:** As telas de estoque e a tool `get_stock_items` continuam lendo a projeção indexada `stock_items` em tempo constante, enquanto consultas históricas usam `rpc_get_stock_as_of` sob demanda.

### Riscos, Limitações e Mitigações
- **Risco:** Operações de mesclagem de itens duplicados (`merge_stock_items`) precisam reatribuir o histórico de `stock_movements` do item duplicado para o item canônico antes de apagar o duplicado.
  - *Mitigação:* A trigger `enforce_stock_movements_immutability()` autoriza explicitamente a atualização de `stock_item_id`/`item_id` desde que nenhum atributo contábil do fato (`quantidade`, `tipo`, `custo_unitario_ref`, `criado_em`, `lot_id`) seja modificado.

---

## 5. Referências Técnicas

- `supabase/migrations/20261130_01_temporal_ledger_guard_and_as_of.sql`
- `supabase/migrations/20260524_01_atomic_consume_stock_fifo.sql`
- `src/mcp/tools/insights.ts` (`get_stock_as_of`, `get_purchase_history`, `get_consumption_history`)
- `docs/ai/04_RPC_CONTRACTS.md`
