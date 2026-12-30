# 04: Contratos de RPC (Postgres Functions)

Lista canônica das funções armazenadas usadas pela aplicação.

## `is_group_member(group_id uuid) -> boolean`

Helper de RLS. Retorna `true` se o `auth.uid()` é membro do grupo.

- Uso: policies RLS de tabelas multi-tenant.
- Idempotente.
- `SECURITY DEFINER`.

## `rpc_finalize_shopping_list(p_list_id uuid, p_purchase_date date) -> table`

Finaliza uma lista de compras transacionalmente.

### Parâmetros

| Nome | Tipo | Descrição |
|---|---|---|
| `p_list_id` | `uuid` | Lista alvo (`status = 'active'`). |
| `p_purchase_date` | `date` | Data efetiva. Default: hoje. |

### Retorno

| Coluna | Tipo |
|---|---|
| `next_list_id` | `uuid` |
| `bought_items_count` | `integer` |
| `pending_items_count` | `integer` |
| `finalized_total` | `numeric` |

### Efeitos

1. Trava a lista (`FOR UPDATE`) e marca como `closed`.
2. Para cada item comprado:
   - Resolve/insere em `product_catalog`.
   - Upsert em `stock_items`.
   - Aplica regra de validade (não se aplica / data informada / pendente perecível).
   - Cria `stock_lots`.
   - Cria `stock_movements` (`tipo='entrada'`, `origem='list_finalize'`).
3. Cria nova lista `active` (ou reaproveita).
4. Migra itens não comprados.

### Erros

- `Usuário não autenticado`.
- `Lista não encontrada`.
- `Sem permissão para finalizar lista deste grupo`.
- `Lista já não está ativa`.

## `rpc_bulk_update_stock_validity(p_item_ids uuid[], p_data_validade date, p_nao_aplica boolean) -> void`

Atualização em massa de validade.

### Parâmetros

| Nome | Tipo | Descrição |
|---|---|---|
| `p_item_ids` | `uuid[]` | UUIDs em `stock_items`. |
| `p_data_validade` | `date` | Nova data (ignorado se `p_nao_aplica`). |
| `p_nao_aplica` | `boolean` | Marca como não perecível. |

### Validações de segurança

- Exige `auth.uid()` não-nulo.
- Verifica `is_group_member()` para cada UUID. Falha encerra a transação.

### Efeitos

- `p_nao_aplica = true`: zera `data_validade*`, seta `validade_nao_aplica = true`, atualiza `product_catalog.perecivel = false`.
- `p_nao_aplica = false`: grava `data_validade_alerta` e `data_validade` em sincronia.
- Sempre insere `stock_movements` com `tipo = 'ajuste_validade_bulk'`, `quantidade = 0`.

### Erros

- `Usuário não autenticado`.
- `Item de estoque não encontrado: <uuid>`.
- `Sem permissão para item de estoque <uuid>`.

## `consume_stock_fifo(p_stock_item_id uuid, p_quantidade numeric, p_tipo text, p_observacao text, p_origem text, p_criado_por uuid) -> numeric`

Consome quantidade de um item de estoque abatendo progressivamente dos lotes ativos mais antigos/próximos do vencimento (FEFO/FIFO) com lock pessimista (`FOR UPDATE`) e registra cada fatia consumida no ledger imutável `stock_movements`.

## `rpc_get_stock_as_of(p_group_id uuid, p_as_of timestamptz, p_product_search text) -> table`

Reconstrói o snapshot temporal (*time-travel query*) do estoque de um grupo em qualquer instante no passado (`p_as_of`) a partir do livro-razão imutável (`stock_movements`), respeitando o último marco de balanço (`tipo = 'ajuste'`) anterior a `p_as_of` e somando os deltas subsequentes até `p_as_of`.

### Parâmetros

| Nome | Tipo | Descrição |
|---|---|---|
| `p_group_id` | `uuid` | Grupo alvo (validado via `is_group_member`). |
| `p_as_of` | `timestamptz` | Instante de corte temporal (`criado_em <= p_as_of`). Default: `now()`. |
| `p_product_search` | `text` | Filtro opcional `ILIKE` por nome do produto. |

### Retorno

| Coluna | Tipo |
|---|---|
| `stock_item_id` | `uuid` |
| `nome` | `text` |
| `categoria` | `text` |
| `unidade` | `text` |
| `quantidade_as_of` | `numeric` |
| `custo_unitario_medio_ref` | `numeric` |
| `valor_estimado_as_of` | `numeric` |
| `ultimo_movimento_em` | `timestamptz` |
| `total_movimentos` | `bigint` |

## Convenções

Toda RPC nova deve:

1. Ser registrada aqui.
2. Usar `SECURITY DEFINER` apenas quando necessário.
3. Validar `is_group_member()` para dado multi-tenant recebido.
4. Definir `SET search_path = public`.
5. Vir em uma migration versionada.


## MCP API Keys (`20261012_01_mcp_api_keys.sql`)

Todas `SECURITY DEFINER` com `SET search_path = ''` (mais restrito que a convenção geral; nomes totalmente qualificados). Ver `docs/features/feature-mcp-persistent-tokens.md`.

### `create_mcp_api_key(p_name text, p_days int = 90, p_scopes text[] = '{read,write}')`

- **Grant:** `authenticated`.
- **Retorno:** `table(id uuid, api_key text, key_prefix text, expires_at timestamptz)`. `api_key` só é retornada aqui.
- **Validações:** `auth.uid()` não-nulo; `p_days` entre 1 e 365; nome de 1 a 60 caracteres; no máximo 10 chaves ativas.
- **Erros:** `not authenticated`, `p_days must be between 1 and 365`, `invalid name`, `active key limit reached`.

### `revoke_mcp_api_key(p_id uuid) -> boolean` / `revoke_all_mcp_api_keys() -> integer`

- **Grant:** `authenticated`. Só afeta linhas com `user_id = auth.uid()`. Efeito imediato no MCP.

### `exchange_mcp_api_key(p_key text)`

- **Grant:** `anon`, `authenticated` (chamada por `src/mcp/auth.ts` com a anon key).
- **Retorno:** `table(access_token text, user_id uuid, scopes text[])` com JWT HS256 de 5 min (`role=authenticated`, `aud=authenticated`, `sub`, `mcp_key_id`, `mcp_scopes`), ou **nenhuma linha** em qualquer falha (formato, inexistente, revogada, expirada, secret ausente).
- **Efeitos:** atualiza `last_used_at` no máximo a cada 5 min.
- **Dependência:** segredo `mcp_jwt_secret` no Supabase Vault.

## `rpc_register_stock_loss(...) -> jsonb` (`20261222_01_stock_incidents_and_loss_rpc.sql`)

Registra perdas, descartes e incidentes em massa atomicamente (GH #115).

### Parâmetros

| Nome | Tipo | Default | Descrição |
|---|---|---|---|
| `p_group_id` | `uuid` | — | Grupo alvo (validado via `is_group_member`). |
| `p_items` | `jsonb` | — | Array de objetos `{ stock_item_id, quantidade, tipo ('perda'\|'descarte'), observacao?, add_to_shopping_list? }`. |
| `p_incident_id` | `uuid` | `null` | Se informado, anexa as perdas ao incidente existente no mesmo grupo. |
| `p_create_incident` | `boolean` | `true` | Cria novo registro em `stock_incidents` quando `p_incident_id` é `null`. |
| `p_titulo` | `text` | `null` | Título do incidente (fallback: `'Registro de perda'`). |
| `p_categoria` | `text` | `'outro'` | `'praga'`, `'vencimento'`, `'energia'`, `'armazenamento'`, `'acidente'` ou `'outro'`. |
| `p_ocorrido_em` | `timestamptz` | `now()` | Data/hora do ocorrido (aceita data retroativa). |
| `p_observacoes` | `text` | `null` | Observações gerais do incidente. |
| `p_add_to_shopping_list` | `boolean` | `false` | Se `true`, envia os itens perdidos para a lista ativa sem duplicar. |
| `p_origem` | `text` | `'loss_incident'` | `'loss_incident'`, `'incident'` ou `'loss_register'`. |
| `p_criado_por` | `uuid` | `null` | Fallback de `auth.uid()`. |

### Retorno (`jsonb`)

```json
{
  "incident_id": "uuid | null",
  "total_cost": 42.5,
  "processed_items": 2,
  "shopping_list_added": 1
}
```

### Efeitos

1. Valida autenticação (`auth.uid()` / `p_criado_por`) e pertencimento ao grupo (`is_group_member`).
2. Cria novo incidente em `stock_incidents` ou bloqueia (`FOR UPDATE`) o `p_incident_id` existente.
3. Para cada item em `p_items`:
   - Abate FIFO nos `stock_lots` ativos (`FOR UPDATE`), calcula custo unitário e acumula em `total_cost`.
   - Grava `stock_movements` com `tipo IN ('perda', 'descarte')` e `incident_id`.
   - Aplica fallback atômico em `stock_items` caso não haja lotes suficientes.
   - Limpa `data_validade` e `data_validade_alerta` em `stock_items` se o saldo zerar.
   - Opcionalmente adiciona o item na `shopping_lists` ativa sem duplicar (case-insensitive) e marca `stock_items.na_lista = true`.
4. Atualiza `stock_incidents.custo_total_estimado` com o custo acumulado.

## `rpc_archive_stock_items(p_item_ids uuid[], p_archived boolean DEFAULT true) -> table` (`20261230_01_add_archived_at_to_stock_items.sql`)

Arquiva ou restaura um ou mais itens de `public.stock_items` de forma atômica e idempotente (GH #151), preservando `stock_lots` e `stock_movements`.

### Parâmetros

| Nome | Tipo | Default | Descrição |
|---|---|---|---|
| `p_item_ids` | `uuid[]` | — | UUIDs em `stock_items` a arquivar ou restaurar. |
| `p_archived` | `boolean` | `true` | `true` arquiva (`coalesce(archived_at, now())`); `false` restaura (`null`). |

### Validações de segurança

- Exige `auth.uid()` não-nulo.
- Verifica `is_group_member()` para cada UUID em `p_item_ids` antes de atualizar.

### Retorno

| Coluna | Tipo |
|---|---|
| `id` | `uuid` |
| `nome` | `text` |
| `archived_at` | `timestamptz` |

## `rpc_adjust_closed_list_item(...) -> jsonb` (`20261230_03_updated_by_and_retroactive_purchase_rpc.sql`)

Edita retroativamente a quantidade e/ou o preço unitário/total de um item comprado em uma lista já fechada (`shopping_lists.status = 'closed'`), mantendo consistência transacional com `stock_lots`, `stock_items`, `shopping_lists.total` e `stock_movements` (GH #153).

### Parâmetros

| Nome | Tipo | Default | Descrição |
|---|---|---|---|
| `p_item_id` | `uuid` | — | UUID do item em `public.items` (deve pertencer a lista `closed` e estar com `comprado = true`). |
| `p_quantidade_num` | `numeric` | `null` | Nova quantidade numérica (`> 0`). Se omitida, preserva a quantidade atual. |
| `p_preco_unitario` | `numeric` | `null` | Novo preço unitário (`>= 0`). Recalcula `preco_total` se `p_preco_total` for omitido. |
| `p_preco_total` | `numeric` | `null` | Novo preço total (`>= 0`). Recalcula `preco_unitario` se `p_preco_unitario` for omitido. |
| `p_clear_price` | `boolean` | `false` | Quando `true`, limpa `preco`, `preco_total`, `preco_unitario` e custos do lote (`NULL`). |
| `p_observacao` | `text` | `null` | Observação opcional gravada no movimento de auditoria em `stock_movements`. |

### Retorno (`jsonb`)

```json
{
  "item_id": "uuid",
  "list_id": "uuid",
  "stock_item_id": "uuid | null",
  "lot_id": "uuid | null",
  "movement_id": "uuid | null",
  "previous_quantidade_num": 2,
  "new_quantidade_num": 3,
  "unidade": "Un",
  "previous_preco_total": 20.0,
  "new_preco_total": 30.0,
  "new_preco_unitario": 10.0,
  "stock_quantity_delta": 1,
  "new_stock_quantity": 5,
  "list_total": 130.0,
  "updated_by": "uuid"
}
```

### Validações e Efeitos

1. Exige `auth.uid()` não-nulo e bloqueia (`FOR UPDATE OF i, sl`) o item e a lista pai.
2. Valida `is_group_member(group_id)`, `shopping_lists.status = 'closed'` (`ativa = false`) e `items.comprado = true`.
3. Localiza e bloqueia o lote `stock_lots` (`source_list_item_id = p_item_id`), respeitando `pack_size` quando aplicável e impedindo redução abaixo do volume já consumido (`quantidade_inicial - quantidade_restante`).
4. Atualiza `stock_lots` (`quantidade_inicial`, `quantidade_restante`, `custo_total`, `custo_unitario`), deixando `trg_sync_stock_item_quantity` recalcular `stock_items.quantidade` e sincronizando `stock_items.quantidade_atual` e `updated_by`. Para listas legadas sem lote, aplica o delta diretamente em `stock_items` sem permitir saldo negativo.
5. Atualiza `items` (`quantidade`, `quantidade_raw`, `quantidade_num`, `preco`, `preco_total`, `preco_unitario`, `updated_by`, `atualizado_em`) e recalcula `shopping_lists.total`, `updated_by` e `atualizado_em`.
6. Grava registro append-only em `stock_movements` com `origem = 'retroactive_adjustment'` e `tipo` em `'ajuste_compra_entrada'`, `'ajuste_compra_saida'` ou `'ajuste_compra_preco'` (também suportados por `rpc_get_stock_as_of` sem contaminar métricas de consumo).

### Erros

- `Usuário não autenticado`
- `Item da lista inválido` / `Item da lista não encontrado`
- `Sem permissão para editar item deste grupo`
- `Ajuste retroativo permitido apenas para listas já fechadas`
- `Apenas itens comprados podem ser ajustados retroativamente`
- `Quantidade deve ser maior que zero` / `Preço unitário não pode ser negativo` / `Preço total não pode ser negativo`
- `Informe ao menos quantidade ou preço para ajustar o item`
- `Não é possível reduzir a quantidade para <X> pois <Y> já foi consumido deste lote`
