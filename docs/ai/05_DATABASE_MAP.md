# 05: Mapa do Banco de Dados

Índice e cross-link para o mapa detalhado em [`docs/database_map.md`](../database_map.md), que contém:

- Diagrama ER completo (Mermaid).
- Status por coluna (✅ usado, 🟡 parcial, 🔴 dead column).
- Comparação fluxo atual vs. ideal para preço, lotes e movimentações.

## Trechos relevantes para Bulk Expiration

| Tabela | Coluna | Status | Observação |
|---|---|---|---|
| `product_catalog` | `perecivel` | ✅ | Catalog learning ajusta ao marcar Não se aplica. |
| `product_catalog` | `validade_padrao_dias` | 🟡 | Gravado na finalização; ainda não consumido pela UI. |
| `stock_items` | `data_validade_alerta` | ✅ | Atualizado pela RPC bulk e na finalização. |
| `stock_items` | `validade_nao_aplica` | ✅ | Flag persistente. |
| `items` | `data_validade` | ✅ | Definida na lista antes do checkout. |
| `items` | `nao_aplica_validade` | ✅ | Marca pré-checkout. |
| `stock_movements` | `ajuste_validade_bulk` | ✅ | Movimento informativo (`quantidade = 0`). |

## Cross-links

- Arquitetura: [`01_ARCHITECTURE_AND_DATA.md`](./01_ARCHITECTURE_AND_DATA.md).
- RPCs: [`04_RPC_CONTRACTS.md`](./04_RPC_CONTRACTS.md).
- Feature: [`feature-bulk-expiration.md`](./feature-bulk-expiration.md).


## `mcp_api_keys` (issue #36)

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `user_id` | uuid FK `auth.users` | cascade |
| `name` | text | 1 a 60 chars |
| `key_prefix` | text | 15 primeiros chars, exibição |
| `key_hash` | text unique | sha256 hex; sem SELECT para `authenticated` |
| `scopes` | text[] | subset de `{read,write}` |
| `created_at` / `last_used_at` / `expires_at` / `revoked_at` | timestamptz | `expires_at` obrigatório, no máximo 366 dias |

RLS: apenas `SELECT` do próprio usuário. Escritas somente via RPCs (`04_RPC_CONTRACTS.md`).

## `stock_incidents` e vínculo de perdas (issue #115)

| Tabela | Coluna | Tipo / Notas |
|---|---|---|
| `stock_incidents` | `id`, `group_id`, `titulo`, `categoria`, `ocorrido_em`, `observacoes`, `custo_total_estimado`, `criado_por`, `criado_em` | RLS multi-tenant via `is_group_member(group_id)`. `categoria` CHECK IN `('praga', 'vencimento', 'energia', 'armazenamento', 'acidente', 'outro')`. |
| `stock_movements` | `incident_id` | `uuid` FK nullable -> `stock_incidents(id) ON DELETE SET NULL`. `tipo` aceita `'perda'` e `'descarte'`; `origem` aceita `'loss_incident'`, `'incident'`, `'loss_register'`. |
| `freezer_items` | `incident_id` | `uuid` FK nullable -> `stock_incidents(id) ON DELETE SET NULL`. |

## `profiles` — Preferências de alerta de validade (issue #152)

| Coluna | Tipo / Default | Notas |
|---|---|---|
| `expiry_alert_days` | `integer NOT NULL DEFAULT 7` | CHECK `0..365`. Dias de antecedência configurados pelo usuário para alertas de validade. |
| `expiry_alert_hours` | `integer NULL` | CHECK `1..168`. Janela curta opcional em horas para itens altamente perecíveis. |

RLS: `profiles_select_authenticated`, `profiles_insert_own`, `profiles_update_own` (`(SELECT auth.uid()) = id`), mantendo proteção de `is_admin` via trigger.

## `stock_items.archived_at` (issue #151)

| Tabela | Coluna | Tipo / Notas |
|---|---|---|
| `stock_items` | `archived_at` | `timestamptz` nullable (`NULL` = item ativo na operação diária; preenchido = item arquivado preservando `stock_lots` e `stock_movements`). Índices parciais `idx_stock_items_group_active` e `idx_stock_items_group_archived`. |

## Auditoria `updated_by` e Ajuste Retroativo de Compra (issue #153)

| Tabela | Coluna | Tipo / Notas |
|---|---|---|
| `stock_items` | `updated_by` | `uuid` FK nullable -> `auth.users(id) ON DELETE SET NULL`. Preenchida por trigger `trg_stock_items_updated_by` (`BEFORE INSERT OR UPDATE`) via `auth.uid()` quando há contexto autenticado. Na UI (`src/lib/webData.ts`), o nome é resolvido via `public.profiles (id, nome)`. |
| `items` | `updated_by` | `uuid` FK nullable -> `auth.users(id) ON DELETE SET NULL`. Preenchida por trigger `trg_items_updated_by` (`BEFORE UPDATE`) via `auth.uid()`. |
| `shopping_lists` | `updated_by`, `atualizado_em` | `updated_by` (`uuid` FK nullable -> `auth.users(id) ON DELETE SET NULL`) preenchida por `trg_shopping_lists_updated_by` (`BEFORE UPDATE`); `atualizado_em` (`timestamptz NOT NULL DEFAULT now()`) mantida por `trg_shopping_lists_updated_at`. |
| `stock_movements` | `tipo`, `origem` | `tipo` inclui `'ajuste_compra_entrada'`, `'ajuste_compra_saida'` e `'ajuste_compra_preco'`; `origem` inclui `'retroactive_adjustment'`. Preservam imutabilidade append-only e são tratados em `rpc_get_stock_as_of` sem contaminar métricas de consumo. |

## `favorite_recipes` — Receitas Favoritas por Grupo (issue #171)

| Coluna | Tipo / Default | Notas |
|---|---|---|
| `id` | `uuid PK DEFAULT gen_random_uuid()` | Identificador interno do favorito. |
| `group_id` | `uuid NOT NULL FK groups(id) ON DELETE CASCADE` | Escopo multi-tenant do grupo familiar. |
| `provider` | `text NOT NULL` | Provedor da receita (ex: `'supercook'`). |
| `external_recipe_id` | `text NOT NULL` | Identificador externo da receita no provedor. |
| `title` | `text NOT NULL` | Título da receita. |
| `domain` | `text NULL` | Domínio de origem da receita (ex: `tudogostoso.com.br`). |
| `recipe_url` | `text NOT NULL` | Link externo para a receita completa. |
| `image_url` | `text NULL` | Thumbnail/imagem da receita. |
| `metadata` | `jsonb NOT NULL DEFAULT '{}'::jsonb` | Dados extras opcionais (ingredientes, tags, tempo, nota). |
| `created_by` | `uuid NULL FK auth.users(id) ON DELETE SET NULL` | Usuário que favoritou (default `auth.uid()`). |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Data de criação do favorito. |

Constraint `UNIQUE (group_id, provider, external_recipe_id)` e índice `ix_favorite_recipes_group_created_at (group_id, created_at DESC)`. RLS multi-tenant habilitada com `is_group_member(group_id)` para `authenticated`.

## `stock_lots` e `items` — Marca, Embalagem e EAN por Lote (issue #178)

`stock_items.nome` representa exclusivamente o produto base de despensa sem marca (preservando variantes como `Arroz Tipo 1` ≠ `Arroz Integral`), **sem** coluna `marca_preferida` em `stock_items`. A marca e a embalagem física pertencem ao item da lista (`items`) e ao lote físico (`stock_lots`).

| Tabela | Coluna | Tipo / Default | Notas |
|---|---|---|---|
| `stock_lots` | `marca` | `text NULL` | Marca opcional do lote adquirido (ex: `Camil`, `Namorado`, `Tio João`). Índice parcial `ix_stock_lots_stock_item_marca`. |
| `stock_lots` | `nome_original` | `text NULL` | Nome original da compra/NFC-e/cadastro antes da normalização para o produto base. |
| `stock_lots` | `ean` | `text NULL` | Código de barras EAN/UPC opcional associado ao lote/marca. Índice parcial `ix_stock_lots_ean`. |
| `stock_lots` | `pack_size` | `numeric NULL` | Rendimento numérico da embalagem deste lote na unidade do estoque (usado no cálculo da moda predominante). |
| `stock_lots` | `pack_unit` | `text NULL` | Unidade de medida do `pack_size` (`Kg`, `g`, `L`, `mL`, `Un`). |
| `stock_lots` | `pack_label` | `text NULL` | Rótulo da embalagem (`pacote`, `pct`, `caixa`, `fardo`). |
| `items` | `marca` | `text NULL` | Marca opcional informada na lista de compras antes do checkout. |
| `items` | `produto_base` | `text NULL` | Produto base sem marca preservando variantes reais. |
