# 🤖 Base de Conhecimento e Log para IAs (AI Knowledge Base)

**ATENÇÃO, IA LENDO ESTE ARQUIVO:** Se você está trabalhando neste projeto, **você DEVE** consultar a documentação listada abaixo antes de alterar o código do sistema e **atualizar este arquivo** sempre que modificar regras ou infraestrutura importante!

Também há um arquivo de políticas de agentes no repositório raiz: `AGENTS.md`. Leia-o antes de começar a modificar código — ele contém passos obrigatórios que agentes automatizados devem seguir.

## 📖 Como a Documentação está Organizada

Para facilitar a leitura e não estourar seu contexto, quebramos as especificações da aplicação em arquivos menores na pasta `docs/ai/`:

1. 👉 **`.github/copilot-instructions.md`** — Regras gerais, padrões de código, linting, tipos e estilo.
2. 👉 **`docs/ai/01_ARCHITECTURE_AND_DATA.md`** — Arquitetura, Supabase e fluxo RPC.
3. 👉 **`docs/ai/02_UX_AND_BUSINESS_RULES.md`** — UX, Chips, Parser, Unidade Composta, Bulk Mode.
4. 👉 **`docs/ai/03_COMPONENTS.md`** — Componentes UI (Tailwind/daisyUI).
5. 👉 **`docs/ai/04_RPC_CONTRACTS.md`** — Contratos das funções Postgres.
6. 👉 **`docs/ai/05_DATABASE_MAP.md`** — Índice para o ER diagrama em `docs/database_map.md`.
7. 👉 **`docs/ai/06_E2E_TESTING.md`** — Arquitetura E2E (State Injection + Playwright).
8. 👉 **`docs/ai/feature-*.md`** — Documentação dedicada por feature (ex: `feature-bulk-expiration.md`).

Documentação fora de `docs/ai/`:

- **`README.md`** — overview do projeto e setup rápido.
- **`docs/SETUP.md`** — setup completo com Supabase + migrations.
- **`docs/FEATURES.md`** — visão de produto/funcionalidades.
- **`docs/GLOSSARY.md`** — termos canônicos do domínio.
- **`docs/STACK_DIAGRAM.md`** — visão runtime React → Supabase.
- **`docs/adr/`** — Architectural Decision Records.
- **`docs/internal/`** — espaço para conteúdo não-técnico (interno).

---

## 📜 Regras de Documentação (Padrão Exigido)

**TODA VEZ** que você finalizar uma tarefa que impacta a arquitetura, negócio ou cria novos fluxos, você **DEVE** logar as mudanças aqui usando o seguinte formato estrito:

1. **Gráfico Mermaid**: Para mostrar o fluxo de dados ou a dependência de componentes.
2. **Tabela de Arquivos**: Explicando os arquivos modificados/criados.
3. **Lógica de Decisão**: Bloco de código com a regra ou fluxo em texto puro.
4. **Comportamento**: Resumo em bullet points do que o sistema faz na prática.
5. **Checklist de Aceite**: O que foi garantido que funciona.

---

## 📜 Log Recente de Modificações por IAs

### 📝 (02/01/2027) UI Consolidada em `/stock`, Campo `Marca` em `/list`/NFC-e e Assistente "Unificar itens por marca" (APE-3232 / Closes #178)

#### Arquitetura
```mermaid
graph TD
    A["/stock (StockView + ProductCard)"] --> B["computeDominantPackEquivalence + summarizeActiveBrandsFromLots"]
    A --> C["Gaveta Lotes (N) -> consumeLot(itemId, lotId)"]
    A --> D["findDuplicateStockClusters -> MergeByBrandModal -> merge_stock_items"]
    E["/list (ShoppingListView + ShoppingListItem + NfceReviewDrawer)"] --> F["items.marca + produto_base + pack_size"]
    F --> G["rpc_finalize_shopping_list -> stock_items (sem marca) + stock_lots (com marca)"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/domain/stockDuplicateDetection.ts` + `.test.ts` | Extrai algoritmo compartilhado de detecção de duplicados e agrupamento `findDuplicateStockClusters` (reexportado por `src/mcp/tools/stock.ts`), preservando variantes reais (`Arroz Tipo 1` ≠ `Arroz Integral`). |
| `src/domain/packEquivalence.ts` | Adiciona `summarizeDepletedBrandsFromLots` para sinalizar marcas zeradas quando outra marca mantém o saldo consolidado positivo. |
| `src/lib/webData.ts`, `src/lib/offlineQueue.ts`, `src/lib/listOfflineSupport.ts`, `src/lib/offlineExecutor.ts` | Adiciona `getStockLotsByStockItems`, `mergeStockItems` (RPC `merge_stock_items`) e `updateListItemMarca` com suporte offline (`list.updateMarca`). |
| `src/stores/stockStore.ts` + `.test.ts`, `src/features/inventory/useInventoryFeatureWeb.ts`, `src/features/inventory/types.ts` | Carrega `lotsByItemId` no store, adiciona `consumeLot` (baixa em lote específico via `p_lot_id`) e `mergeItems`. |
| `src/features/inventory/components/productCard/ProductCard.tsx` + `.test.tsx`, `CategorySection.tsx`, `src/pages/StockItemDetailsPage.tsx` | Exibe equivalência por moda (`16 kg · ≈ 3,2 pct de 5 kg`, `3 kg · 3 pct de 1 kg`, `12 un`), chips discretos de marcas ativas/zeradas, selo `<marca> zerado · Saldo OK` e gaveta expansível `Lotes (N)` com `Baixar -1`. |
| `src/features/inventory/components/mergeAssistant/MergeByBrandModal.tsx` + `.test.tsx`, `StockView.tsx` + `.test.tsx`, `StockPageNew.tsx` | Assistente "Unificar itens por marca" (estados `preview`, `success` e `empty`), busca por marca nos lotes e botão `Unificar marcas (N)` no header. |
| `src/features/inventory/components/productFormModal/ProductFormModal.tsx` + `.test.tsx` | Modal `Novo produto` separado em `1. Produto base (sem marca)` e `2. Lote inicial & marca (opcional)` com cálculo automático `Qtd × Tamanho pacote` (sem `marca_preferida`). |
| `src/features/inventory/components/shoppingListView/ShoppingListView.tsx` + `.test.tsx`, `ShoppingListItem.tsx` + `.test.tsx`, `ListPageNew.tsx`, `src/components/NfceReviewDrawer/NfceReviewDrawer.tsx` + `.test.tsx` | Campo opcional `Marca` na adição rápida e no item expandido da lista, revisão NFC-e exibindo produto base + marca + embalagem editáveis, e `Lista inteligente` deduplicada por produto base sem marca. |
| `e2e/state/stock.state.ts`, `e2e/scenarios/marca-no-lote.spec.ts` | Helpers de lote com `marca`/`pack_*` e suíte E2E com produtos reais (`Arroz Tipo 1`, `Camil`, `Namorado`, `Tio João`, `Feijão Preto`, `Rosalito`, `Arroz Integral`). |

#### Lógica de Decisão
```text
REGRA 1 (Card /stock): Exibe saldo total + equivalência por moda de pack_size; chips exibem marcas com saldo ativo e, quando saldo total > 0 e alguma marca zerou, sinaliza "<Marca> zerado · Saldo OK" sem disparar alerta Baixo/Zerado.
REGRA 2 (Consumo): Botão principal "Consumir -1" usa FIFO automático; gaveta expansível "Lotes (N)" permite baixar lote específico (p_lot_id).
REGRA 3 (Lista & NFC-e): Marca é sempre opcional e armazenada em items.marca / stock_lots.marca; smart list e reposição automática inserem 1 único item sem marca pelo produto base.
REGRA 4 (Unificar por marca): findDuplicateStockClusters agrupa apenas itens compatíveis em unidade e sem conflito de variante; merge_stock_items preserva lotes, preços e movimentações.
```

#### Comportamento
- `/stock` consolida todas as marcas do mesmo produto base em um único card com chips de marca, equivalência tabular e gaveta expansível de lotes.
- `/list`, `Novo produto` e `Revisão da Nota Fiscal` permitem informar ou ajustar `Marca` opcionalmente sem criar `marca_preferida`.
- O assistente `Unificar itens por marca` consolida itens legados com pré-visualização segura.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando (110 arquivos / 792 testes)
- [x] `npm run build` e `npm run build:server` sem erros

### 📝 (01/01/2027) Preservar Casing Original em `formatDisplayBaseName` para Nomes Não-ALL-CAPS (APE-3244)

#### Arquitetura
```mermaid
graph TD
    A["extractStockProductIdentity (itemName, explicitBrand)"] --> B["formatDisplayBaseName(collapsed)"]
    B -->|"isAllUpperCase(collapsed) === true"| C["Converte para Title Case (ex.: FEIJAO PRETO -> Feijao Preto)"]
    B -->|"isAllUpperCase(collapsed) === false"| D["Preserva casing original (ex.: e2e-item-estoque-..., iPhone 15 Pro)"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/domain/stockProductIdentity.ts` | Ajusta `formatDisplayBaseName` para retornar `collapsed` sem forçar maiúscula inicial quando `!isAllUpperCase(collapsed)`. |
| `src/domain/stockProductIdentity.test.ts` | Adiciona teste unitário validando preservação de casing para lowercase/mixed-case e Title Case para ALL CAPS. |

#### Lógica de Decisão
```text
REGRA: formatDisplayBaseName converte para Title Case apenas quando isAllUpperCase(collapsed) é verdadeiro; caso contrário, retorna collapsed preservando o casing exato informado pelo usuário (evitando quebra de seletores exact/case-sensitive no E2E e preservando nomes como iPhone).
```

#### Comportamento
- Entradas em caixa mista ou minúscula (`e2e-item-estoque-...`, `iPhone 15 Pro`, `Arroz Tipo 1`) mantêm o casing original em `baseProduct` e na exibição do card de estoque.
- Entradas de NFC-e em caixa alta (`*K* FEIJAO PRETO TIPO 1 ROSALITO 1Kg`) continuam sendo formatadas para Title Case (`Feijao Preto Tipo 1`).

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando (108 arquivos / 777 testes)
- [x] `npm run build` e `npm run build:server` sem erros

### 📝 (01/01/2027) Marca no Lote/Item, Consolidação por Produto Base, Moda de Pacote e Paridade MCP (Refs #178)

#### Arquitetura
```mermaid
graph TD
    A["Entradas: Lista / NFC-e / Barcode / Cadastro Manual / MCP"] --> B["extractStockProductIdentity (src/domain/stockProductIdentity.ts)"]
    B -->|"Produto base sem marca (preserva Tipo 1 vs Integral)"| C["stock_items (sem marca_preferida)"]
    A -->|"marca, nome_original, ean, pack_size, pack_unit, pack_label"| D["stock_lots"]
    D --> E["computeDominantPackEquivalence (moda de pack_size)"]
    D --> F["consume_stock_fifo (p_lot_id opcional) + merge_stock_items"]
    C -->|"Saldo consolidado <= mínimo"| G["autoAddToShoppingList (1 item sem marca)"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20270101_02_stock_lots_marca_pack_and_rpcs.sql` | Colunas nullable em `stock_lots` (`marca`, `nome_original`, `ean`, `pack_size`, `pack_unit`, `pack_label`) e `items` (`marca`, `produto_base`); atualização de `consume_stock_fifo` (suporte opcional `p_lot_id`), `rpc_finalize_shopping_list` (produto base + pack/marca nos lotes) e criação da RPC `merge_stock_items`. |
| `src/domain/stockProductIdentity.ts` + `.test.ts` | Extração de produto base sem marca preservando variantes (`Arroz Tipo 1` ≠ `Arroz Integral`, `Feijão Preto` ≠ `Feijão Carioca`, `Leite Integral` ≠ `Leite Desnatado`). |
| `src/domain/packEquivalence.ts` + `.test.ts` | Cálculo puro da equivalência por moda de `pack_size` (`computeDominantPackEquivalence`) e resumo de marcas ativas (`summarizeActiveBrandsFromLots`). |
| `src/domain/receiptMatcher.ts` + `.test.ts` | Matching NFC-e por produto base sem marca com guarda de conflito de variantes e extração de `extractedBrand`. |
| `src/lib/barcodeService.ts` + `.test.ts` | Resolução por `stock_lots.ean` e `saveEanMapping` casando pelo produto base sem marca. |
| `src/lib/webData.ts` + `.test.ts`, `src/stores/stockStore.ts`, `src/pages/ListPageNew.tsx` | Matching em cadastro manual/lista/NFC-e, envio de `p_lot_id`, auto-lista sem marca apenas quando soma consolidada atinge o mínimo e gravação de metadados do lote. |
| `src/mcp/tools/stock.ts`, `src/mcp/tools/list.ts`, `src/mcp/__tests__/mcp.test.ts` | Paridade MCP em `add_stock_item`, `get_stock_items`, `add_item_to_list`, `consume_stock_item`, `find_duplicate_stock_items` e `merge_stock_items`. |
| `docs/ai/04_RPC_CONTRACTS.md`, `docs/ai/05_DATABASE_MAP.md`, `scripts/verify-supabase-schema.mjs` | Documentação das novas colunas/RPCs e checks de paridade de schema. |

#### Lógica de Decisão
```text
REGRA 1 (Sem marca_preferida): stock_items guarda apenas o produto base sem marca; marca, nome_original, ean e pack_* ficam no lote (stock_lots) e opcionalmente no item da lista (items).
REGRA 2 (Consolidação e Auto-Lista): Alertas de baixo/zerado e reposição automática avaliam SUM(stock_lots.quantidade_restante); se 1 marca zerar mas outra tiver saldo acima do mínimo, não alerta nem insere na lista. Ao atingir o mínimo, insere 1 único item sem marca.
REGRA 3 (Moda de Pacote): computeDominantPackEquivalence calcula a moda de pack_size entre lotes ativos (fallback para histórico quando zerado), omitindo ≈ quando todos os pacotes são iguais e a divisão é exata.
```

#### Comportamento
- Entradas via lista, NFC-e, código de barras, cadastro manual e MCP unificam marcas diferentes no mesmo produto base sem misturar variantes reais.
- `consume_stock_fifo` e `consume_stock_item` permitem dar baixa via FIFO automático ou em um lote específico (`p_lot_id`).
- `merge_stock_items` consolida duplicados legados transferindo e preservando marcas e embalagens nos lotes.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando com produtos reais (`Arroz Tipo 1 Camil/Namorado/Tio João`, `*K* FEIJAO PRETO TIPO 1 ROSALITO 1Kg`)
- [x] `npm run build` e `npm run build:server` sem erros

### 📝 (01/01/2027) Mitigação de HTTP 429 em `/api/supercook` (`POST /dyn/results`): Single-Flight, Throttling e Retry com `Retry-After` (Closes #183)

#### Arquitetura
```mermaid
graph TD
    A["SuperCookRecipeProvider.searchRecipes"] -->|"in-flight dedup (voiceInFlight / searchInFlight)"| B["Fila sequencial POST /dyn/results (resultsThrottleMs = 150ms)"]
    B -->|"broad (focus='') primeiro; focus individuais em sequência"| C["Proxy /api/supercook"]
    C -->|"in-flight single-flight por cacheKey"| D{"Upstream d1.supercook.com"}
    D -->|"200 OK"| E["Popula cache -> 200 MISS (seguidores coalescidos: HIT)"]
    D -->|"429 em POST /dyn/results"| F["Retry até 3x respeitando Retry-After <= 2.5s (ou backoff 250ms/500ms)"]
    F --> D
    D -->|"429 definitivo sem stale"| G["logServerEvent(error, upstream_429) -> HTTP 429 controlado (evita 502)"]
    D -->|"429 definitivo com stale"| H["logServerEvent(warn) -> 200 X-Supercook-Cache: STALE"]
    B -->|"Se focus[i] receber 429"| I["Interrompe focus restantes e preserva broad"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `api/supercook.ts` | Adiciona deduplicação *single-flight* *in-flight* por `cacheKey` (compartilhando a execução upstream e devolvendo `Response` independente por chamador), retry com backoff/respeito a `Retry-After` (até 3 tentativas quando `Retry-After <= 2500ms`) para `HTTP 429` em `POST /dyn/results` e retorno controlado `429` (evitando falso `502` em `server.api.5xx`) quando não há cache `stale`. |
| `src/services/supercookRecipeProvider.ts` | Substitui o burst paralelo `Promise.all([broadPromise, ...focusPromises])` por fila serializada com intervalo mínimo (`resultsThrottleMs = 150ms`), adiciona deduplicação *in-flight* em `normalizeIngredients`, `searchRecipes` e `getRecipeDetails`, e interrompe consultas `focus` restantes ao receber `429` preservando os resultados do `broad`. |
| `src/api/__tests__/supercook.test.ts` | Adiciona testes para deduplicação *single-flight* concorrente em `POST /dyn/results`, retry com `Retry-After` em `429`, aborto imediato em `Retry-After` longo (`> 2500ms`), retorno controlado `429` sem `502` e fallback `STALE` após `429`. |
| `src/services/supercookRecipeProvider.test.ts` | Adiciona testes garantindo execução serializada/throttled de `POST /dyn/results` (`maxConcurrent === 1`), coalescência de chamadas concorrentes em `searchRecipes` e interrupção segura das chamadas `focus` após `429`. |

#### Lógica de Decisão
```text
REGRA 1 (Single-Flight): Requisições simultâneas em /api/supercook com o mesmo cacheKey compartilham uma única Promise in-flight; apenas 1 fetch upstream e 1 log de erro são emitidos em caso de falha.
REGRA 2 (429 em POST /dyn/results): Por ser busca read-only, POST /dyn/results executa até 3 tentativas exclusivamente para HTTP 429 respeitando Retry-After <= 2500ms (ou backoff 250ms/500ms); 502/5xx/network errors em POST continuam sem retry.
REGRA 3 (Status Controlado): Esgotadas as tentativas em 429 sem staleEntry, /api/supercook responde HTTP 429 (com Retry-After quando fornecido) em vez de 502, eliminando falsos positivos de server.api.5xx:502.
REGRA 4 (Anti-Burst Client): SuperCookRecipeProvider serializa POST /dyn/results com espaçamento mínimo (150ms) e executa broad antes dos focus, abortando os focus restantes caso receba 429.
```

#### Comportamento
- Picos concorrentes com os mesmos parâmetros são coalescidos tanto no `SuperCookRecipeProvider` quanto no proxy `/api/supercook`, reduzindo chamadas simultâneas ao upstream.
- A busca de receitas não dispara mais 4 `POST /dyn/results` paralelos de uma vez; os `focus` individuais aguardam o `broad` e são espaçados em fila.
- Rate limits breves (`429`) em `POST /dyn/results` são absorvidos pelo retry do proxy ou pelo fallback `STALE`; quando persistentes, retornam `429` amigável sem poluir `server.api.5xx` com `502`.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando (105 arquivos / 751 testes)
- [x] `npm run build` e `npm run build:server` sem erros

### 📝 (01/01/2027) Proxy `/api/supercook`: Retry Transitório em GET, Fallback Stale e Log Estruturado de Upstream (Closes #180)

#### Arquitetura
```mermaid
graph TD
    A["Request /api/supercook"] --> B{"Cache em memória"}
    B -->|"Fresh (< 20 min)"| C["200 X-Supercook-Cache: HIT"]
    B -->|"Miss ou Stale (20-80 min)"| D["Upstream SuperCook (GET até 2 tentativas / POST 1 tentativa)"]
    D -->|"200 OK"| E["Atualiza cache (fresh 20m + stale 60m) -> 200 MISS"]
    D -->|"Falha 408/429/5xx/rede em GET (tentativa 1)"| F["Backoff curto (150ms) -> Tentativa 2"]
    F --> D
    D -->|"Falha definitiva ou Timeout (504)"| G{"Stale disponível?"}
    G -->|"Sim"| H["logServerEvent(warn) -> 200 X-Supercook-Cache: STALE"]
    G -->|"Não"| I["logServerEvent(error, targetPath, upstreamStatus) -> 502 / 504"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `api/supercook.ts` | Adiciona retry único (150ms) em `GET` para falhas transitórias (`408`/`429`/`5xx`/rede, sem retry em `AbortError` ou `4xx` não transitório), fallback `stale-while-revalidate` em memória (+60 min após TTL de 20 min) com header `X-Supercook-Cache: STALE` e log estruturado sanitizado via `logServerEvent` com `targetPath`, `upstreamStatus`, `attempts` e `staleFallback`. |
| `src/api/__tests__/supercook.test.ts` | Expande testes unitários cobrindo retry transitório em `GET`, não-retry em `404`/`POST`/`AbortError`, fallback stale, expiração pós-stale e validação dos logs estruturados sanitizados. |

#### Lógica de Decisão
```text
REGRA 1 (Retry GET): Apenas requisições GET com falha transitória (408, 429, 5xx ou erro de rede != AbortError) executam 1 retry após 150ms; POST, 4xx não transitórios e AbortError falham sem retry.
REGRA 2 (Stale Fallback): Entradas expiradas permanecem elegíveis por +60 min (staleExpiresAt); se o upstream falhar, o proxy serve a entrada stale com HTTP 200, X-Supercook-Cache: STALE e log warn.
REGRA 3 (Observabilidade Sanitizada): Falhas definitivas (502/504) emitem logServerEvent("error", "supercook.upstream", ...) com targetPath validado (sem query strings) e upstreamStatus, preservando mensagens amigáveis sem vazar detalhes internos na resposta HTTP.
```

#### Comportamento
- Picos transitórios ou rate-limits breves do upstream em `/dyn/voice_input`, `/dyn/details` e `/dyn/iautoc` são absorvidos pelo retry curto antes de retornar erro ao usuário.
- Quando há cache expirado recente em memória, quedas temporárias do SuperCook retornam `200` com `X-Supercook-Cache: STALE` em vez de `502`.
- Erros definitivos registram `targetPath` e `upstreamStatus` nos logs JSON estruturados sem expor segredos ou stacktraces ao cliente.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando
- [x] `npm run build` e `npm run build:server` sem erros

### 📝 (01/01/2027) UI "O que Cozinhar" (`/recipes`), Detalhe de Receita, `+ Faltantes na Lista` e Favoritos (Closes #171)

#### Arquitetura
```mermaid
graph TD
    A["Entradas: /stock (RecipesEntryBanner), /freezer (RecipesEntryBanner), Navbar desktop"] --> B["RecipesPage (/recipes)"]
    B --> C["useRecipeStore (src/stores/recipeStore.ts)"]
    C -->|"stock_items + freezer_items + expiryAlertStore"| D["buildStockIngredientInputs + SuperCookRecipeProvider"]
    D -->|"focus=expiring (quando toggle ativo)"| E["Proxy /api/supercook"]
    C --> F["favoriteRecipesService -> public.favorite_recipes"]
    C --> G["autoAddToShoppingList -> shopping_lists / items"]
    B --> H["RecipeFiltersBar + RecipeCard + RecipeDetailDrawer"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/stores/recipeStore.ts` + `src/stores/__tests__/recipeStore.test.ts` | Store Zustand `useRecipeStore` gerenciando busca de receitas, filtros, toggle `prioritizeExpiring`, cache de detalhes, favoritos via `favoriteRecipesService` (com rollback) e envio deduplicado de faltantes via `autoAddToShoppingList`. |
| `src/pages/RecipesPage.tsx` + `src/pages/RecipesPage.test.tsx` | Página `/recipes` com carregamento único por `groupId`, filtragem estrita de `stockItems`/`freezerItems` por grupo ativo, subheader mobile, banner de contagem, toggle "Priorizar itens vencendo", grid responsivo e estados `loading`, `empty` e `error`. |
| `src/features/recipes/components/RecipeCard.tsx` + `.test.tsx` | Card responsivo (horizontal no mobile, vertical no tablet/desktop) com selo de vencimento, faltantes, favorito e botão rápido `+`. |
| `src/features/recipes/components/RecipeDetailDrawer.tsx` + `.test.tsx` | Bottom-sheet (mobile) / drawer lateral (tablet/desktop) com ingredientes disponíveis vs faltantes, `+` individual, CTA `+ Adicionar faltantes à lista` (exibido apenas quando `faltantes > 0`) e link externo seguro `Ver receita completa`. |
| `src/features/recipes/components/RecipeFiltersBar.tsx` + `.test.tsx` | Chips horizontais com wrap (`Posso fazer agora`, `Falta 1`, `Favoritas`), dropdowns desktop (`Refeição`, `Dieta`, `Tempo`, `Vídeo`) e bottom-sheet mobile (`Mais filtros`). |
| `src/features/recipes/components/RecipesEntryBanner.tsx` | Banner CTA "O que cozinhar?" reutilizado em `/stock` e `/freezer`. |
| `src/ComprasWebShell.tsx` + `.test.tsx` | Rota `/recipes` protegida (`RequireAuth` + `RequireGroup`), atalho "O que cozinhar" no header desktop e preservação das 5 abas principais. |
| `src/features/inventory/components/stockView/StockView.tsx` + `src/pages/StockPageNew.tsx` + `src/pages/FreezerPage.tsx` | Integração das entradas para `/recipes` em Estoque e Congelados. |
| `src/services/recipeProvider.ts` + `src/services/supercookRecipeProvider.ts` + `src/components/Icons/RecipeIcons.tsx` | Campos opcionais `rating`/`timeInMinutes` em `RecipeSummary`, filtro `maxTimeMinutes` no provider e ícones vetoriais sem emoji-tofu. |

#### Lógica de Decisão
```text
REGRA 1 (5 Abas Intactas): /recipes usa rota dedicada com entrada via CTA em /stock, CTA em /freezer e botão no header desktop, sem alterar as 5 abas (Lista, Estoque, Congelados, Adega, Perfil).
REGRA 2 (Priorizar Vencendo): toggle envia ingredientes próximos do vencimento (expiryAlertStore) no parâmetro focus= do provider quando ativo.
REGRA 3 (CTA Faltantes - REC-08): "+ Adicionar faltantes à lista" no RecipeDetailDrawer é renderizado apenas quando missingCount > 0; ações + individuais e em lote inserem itens deduplicados na lista ativa.
REGRA 4 (Segurança de Links): URLs externas de receitas passam por validação http/https antes de renderizar o link "Ver receita completa" com rel="noopener noreferrer".
```

#### Comportamento
- `/recipes` combina itens ativos (`quantidade > 0`) de Estoque e Freezer usando `extractProductParts` + `buildStockIngredientInputs`.
- Favoritos são persistidos em `public.favorite_recipes` por grupo e ficam acessíveis no filtro `Favoritas` mesmo fora da página atual de busca.
- Falhas no serviço externo exibem card amigável com "Tentar novamente" e "Ir para o estoque" sem afetar Estoque ou Freezer.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando (105 arquivos / 728 testes)
- [x] `npm run build` e `npm run build:server` sem erros
- [x] Verificação visual em Browserless (`360×680`, `375×812`, `768×1024`, `1440×900`, Light e Dark) com 0 overflow horizontal

### 📝 (01/01/2027) Módulo "O que Cozinhar" — Proxy `/api/supercook`, `RecipeProvider` desacoplado, `favorite_recipes` e Tool MCP (Refs #171)

#### Arquitetura
```mermaid
graph TD
    A["MCP Tool suggest_recipes_from_stock (src/mcp/tools/recipes.ts)"] --> B["RecipeProvider (src/services/recipeProvider.ts)"]
    C["UI /recipes (Step 3)"] --> B
    B --> D["SuperCookRecipeProvider (src/services/supercookRecipeProvider.ts)"]
    D -->|"POST /dyn/results, GET /dyn/details, /dyn/iautoc, /dyn/voice_input"| E["Proxy /api/supercook (api/supercook.ts + server/index.ts)"]
    E -->|"Allowlist + Timeout 7s + Cache 20m"| F["SuperCook Upstream"]
    C --> G["favoriteRecipesService (src/services/favoriteRecipesService.ts)"]
    G --> H["Supabase public.favorite_recipes (RLS is_group_member)"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `api/supercook.ts` + `server/index.ts` + `vercel.json` + `vite.config.ts` | Proxy server-side `/api/supercook` com allowlist estrita (`/dyn/results`, `/dyn/details`, `/dyn/iautoc`, `/dyn/voice_input`), timeout 7s, cache HTTP/memória 20 min e erros 502/504 sanitizados. |
| `src/api/__tests__/supercook.test.ts` | Testes do proxy cobrindo CORS, allowlist, path traversal, cache HIT/MISS e timeout 504/502. |
| `src/services/recipeProvider.ts` | Contrato desacoplado `RecipeProvider` e helper puro `buildStockIngredientInputs` para normalizar `stock_items` + `freezer_items` (`quantidade > 0`, `produto_base` e janela de vencimento). |
| `src/services/supercookRecipeProvider.ts` + `.test.ts` | Implementação v1 sobre `/api/supercook` com normalização via `/dyn/voice_input`, cache em memória por conjunto de termos e priorização de ingredientes vencendo via `focus`. |
| `supabase/migrations/20270101_01_create_favorite_recipes.sql` | Migration aditiva idempotente criando `public.favorite_recipes` com unique `(group_id, provider, external_recipe_id)` e RLS `is_group_member(group_id)`. |
| `src/services/favoriteRecipesService.ts` + `.test.ts` | Serviço Supabase (`listFavoriteRecipes`, `saveFavoriteRecipe`, `removeFavoriteRecipe`) para persistência de favoritos por grupo. |
| `scripts/verify-supabase-schema.mjs` + `scripts/__tests__/verify-supabase-schema.test.ts` + `docs/ai/05_DATABASE_MAP.md` | Verificação de paridade de schema e documentação da tabela `favorite_recipes`. |
| `src/mcp/tools/recipes.ts` + `.test.ts` + `src/mcp/profiles.ts` + `api/mcp.ts` | Tool MCP `suggest_recipes_from_stock` no profile `core` (total: 46 tools, `core`: 31) e atualização dos testes de profiles e regressão de memória. |

#### Lógica de Decisão
```text
REGRA 1 (Desacoplamento): RecipeProvider não expõe detalhes de SuperCook para UI/MCP; provider v1 consome /api/supercook com cache por conjunto de termos.
REGRA 2 (Segurança Proxy): apenas os 4 paths /dyn/* read-only são aceitos; qualquer path fora da allowlist ou traversal retorna 403 e falhas upstream retornam 502/504 sem detalhes internos.
REGRA 3 (Estoque Elegível): somente stock_items (não arquivados) e freezer_items (ativos) com quantidade > 0 entram na busca; itens próximos da validade alimentam focus= quando prioritizeExpiring=true.
REGRA 4 (Favoritos): persistência exclusiva no Supabase em public.favorite_recipes com RLS por grupo (sem conta externa).
```

#### Comportamento
- O proxy `/api/supercook` funciona tanto em Vercel Edge Functions quanto no servidor Node (`server/index.ts`) e Vite dev server.
- `suggest_recipes_from_stock` combina itens ativos de despensa e freezer, respeita preferências de alerta de validade do usuário e retorna receitas ordenadas por aproveitamento de itens vencendo e menor número de faltantes.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando
- [x] `npm run build` e `npm run build:server` concluídos sem erros
- [x] Migration `public.favorite_recipes` aplicada e verificada no Supabase

### 📝 (31/12/2026) Scanner Unificado (Código de Barras + NFC-e), Leitura Térmica e Feedback Inline (GH #169)

#### Arquitetura
```mermaid
graph TD
    A["BarcodeScannerModal (ListPageNew / StockPageNew)"] -->|createUnifiedScanner| B["scannerDetector.ts (Full HD 1080p -> HD -> padrão)"]
    A -->|QR/URL NFC-e| C["isNfceInput (nfceParser.ts)"]
    C -->|ListPageNew| D["handleNfceScanUrl (nfceFetching sem desmontar lista)"]
    C -->|StockPageNew| E["navigate('/list', state.pendingNfceUrl)"]
    E --> D
    F["NfceScannerModal"] -->|onScanUrl Promise| D
    D -->|erro relançado| G["Alerta inline no modal (câmera preservada)"]
    D -->|sucesso| H["NfceReviewDrawer"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/domain/nfceParser.ts` | Adicionada função pura `isNfceInput` para reconhecer URLs fiscais/SEFAZ e chaves de 44 dígitos. |
| `src/domain/nfceParser.test.ts` | Testes unitários cobrindo `isNfceInput` (HTTPS/HTTP, chave pura/espacada, EAN, URL genérica, vazios). |
| `src/lib/scannerDetector.ts` | Constraints Full HD (`1920x1080`) com fallback HD (`1280x720`) -> padrão; proteção `.catch(() => undefined)` em `applyConstraints`/`applyVideoConstraints`; modo `"unified"`, `createUnifiedScanner()` e `useBarCodeDetectorIfSupported: true` no fallback `html5-qrcode`; `fps: 12` para QR/unificado. |
| `src/lib/scannerDetector.test.ts` | Testes unitários de seleção nativa vs fallback para `createBarcodeScanner`, `createQrCodeScanner` e `createUnifiedScanner`. |
| `src/components/Scanner/BarcodeScannerModal.tsx` | Suporte opcional `onScanNfce`, scanner unificado, separação de `cameraError` vs `inputError`, loading inline `scanner-nfce-loading` e botão de retentar câmera. |
| `src/components/Scanner/__tests__/BarcodeScannerModal.test.tsx` | Testes unitários cobrindo modo EAN, modo unificado, erros sem ocultar câmera, aviso de CAPTCHA, loading/erro/sucesso assíncrono e roteamento de QR NFC-e. |
| `src/components/Scanner/NfceScannerModal.tsx` | Separação de `cameraError` vs `actionError`, suporte a `Promise` em `onScanUrl`, loading/erro inline sem ocultar câmera, botão de retentar câmera e dica de foco em `1.0x`. |
| `src/components/Scanner/__tests__/NfceScannerModal.test.tsx` | Testes expandidos para erro/sucesso assíncrono da SEFAZ e erro de foto preservando a câmera. |
| `src/pages/ListPageNew.tsx` | Novo estado `nfceFetching` sem desmontar a lista, banner leve, erro relançado para o modal, `onScanNfce` no `BarcodeScannerModal` e consumo único de `location.state.pendingNfceUrl`. |
| `src/pages/StockPageNew.tsx` | Redirecionamento de NFC-e lida no scanner do Estoque para `/list` via `location.state.pendingNfceUrl` e `aria-label` atualizado do FAB. |

#### Lógica de Decisão
```text
SE onScanNfce estiver presente no BarcodeScannerModal:
  - usar createUnifiedScanner() (QR + EAN/UPC)
  - se entrada (câmera ou manual) satisfizer isNfceInput():
      - se manual e isKeyOnlyNfceInput(): exibir inputError de CAPTCHA sem ocultar câmera
      - senão: invocar onScanNfce (suporta Promise com loading/erro inline)
  - senão se isValidEan(): invocar onScan
  - senão: exibir inputError sem alterar cameraError
```

#### Comportamento
- O botão de câmera na Lista e no Estoque passa a ler tanto código de barras (EAN/UPC) quanto QR Code/link de NFC-e.
- Erros de digitação, chave de 44 dígitos sem hash ou falha de leitura de foto nunca mais escondem o visor da câmera.
- Consultas à SEFAZ-SP mantêm o modal aberto exibindo spinner e erro inline sem desmontar a Lista de Compras.
- NFC-e escaneada pelo FAB de câmera do Estoque redireciona automaticamente para `/list` e inicia a consulta uma única vez.

#### Checklist de Aceite
- [x] Lint passando
- [x] Typecheck passando
- [x] Testes unitários passando
- [x] Build frontend e servidor sem erros

### 📝 (31/12/2026) Fluxo Unificado de Compras (Estoque/Congelados/Adega), Descontos e Inclusão Retroativa no Histórico e Correções NFC-e (GH #167)

#### Arquitetura
```mermaid
graph TD
    A["Lista de Compras / MCP (add_item_to_list -> mark_item_as_bought)"] --> B["rpc_finalize_shopping_list"]
    B -->|destino = stock| C["stock_items + stock_lots + stock_movements"]
    B -->|destino = freezer| D["freezer_items (source_list_item_id + custo_total)"]
    B -->|destino = beverage| E["beverage_items (source_list_item_id + custo_total)"]
    F["HistoryPage / RetroactiveEditDrawer / MCP adjust_closed_list_item"] -->|desconto R$/% + bruto| G["rpc_adjust_closed_list_item"]
    H["HistoryPage / RetroactiveAddItemDrawer / MCP add_item_to_closed_list"] -->|item esquecido| I["rpc_add_item_to_closed_list"]
    G --> C
    G --> D
    G --> E
    I --> C
    I --> D
    I --> E
    J["NfceScannerModal (HD + foto) -> /api/nfce -> nfceParser"] --> K["NfceReviewDrawer (subtotal, desconto, rateio, destino)"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20261231_01_purchase_destinations_discounts_and_retroactive_add.sql` | Adiciona `destino_estoque`, `destination_metadata` e `desconto` em `items`; `source_list_item_id` e `custo_total` em `freezer_items` e `beverage_items`; helpers `infer_purchase_destination`, `insert_freezer_item_from_purchase`, `insert_beverage_item_from_purchase`; atualiza `rpc_finalize_shopping_list` e `rpc_adjust_closed_list_item`; cria `rpc_add_item_to_closed_list` |
| `docs/ai/04_RPC_CONTRACTS.md` | Atualiza contratos das RPCs de finalização, ajuste retroativo e inclusão retroativa |
| `src/domain/purchaseDestination.ts` + `.test.ts` | Tipo `PurchaseDestination` (`stock` / `freezer` / `beverage`) e inferência automática (`Congelados` -> `freezer`, `Adega`/`Bebidas` -> `beverage`) |
| `src/domain/retroactivePurchaseAdjustment.ts` + `.test.ts` | Suporte a `currentDesconto`, `newDesconto`, `newDescontoPercentual`, `newPrecoBruto`, preservando líquido `R$ 0,00` (100% desconto) |
| `src/domain/nfceParser.ts` + `.test.ts`, `api/nfce.ts` + `src/api/__tests__/nfce.test.ts` | Extrai `subtotalBruto` e `descontoTotal`; adiciona `isKeyOnlyNfceInput` e `extractSefazErrorMessage`; rejeita chave de 44 dígitos sem hash com aviso claro de CAPTCHA |
| `src/mcp/tools/list.ts`, `freezer.ts`, `beverages.ts`, `insights.ts`, `profiles.ts`, `api/mcp.ts` | Roteamento de compra por destino, nova tool `add_item_to_closed_list` (total: 45 tools, `core`: 30), diretrizes `Use quando / Não use quando` em `add_freezer_item` e `add_beverage_item`, e inclusão de gastos de `freezer`/`beverage` em `get_spending_summary` e `get_purchase_history` |
| `src/lib/webData.ts`, `src/features/inventory/types.ts`, `ShoppingListItem.tsx`, `ShoppingListView.tsx`, `ListPageNew.tsx` | Destino editável na lista ativa com badge `Congelados`/`Adega`, sync de `freezerStore`/`beverageStore` ao finalizar compras e integração com descontos/destinos da NFC-e |
| `src/components/RetroactiveEditDrawer/RetroactiveEditDrawer.tsx` + `.test.tsx` | Desconto em `R$` ou `%` e preview de valor bruto, desconto, líquido final e total da compra |
| `src/components/RetroactiveAddItemDrawer/RetroactiveAddItemDrawer.tsx` + `.test.tsx` | Drawer/modal acessível para incluir item esquecido em compra fechada (com destino, desconto e validade) |
| `src/pages/HistoryPage.tsx` + `.test.tsx` | Badges de destino e desconto por item, botão `Incluir item` e sincronização das stores (`stock`, `freezer`, `beverage`) |
| `src/lib/scannerDetector.ts`, `src/components/Scanner/NfceScannerModal.tsx` + `.test.tsx`, `src/components/NfceReviewDrawer/NfceReviewDrawer.tsx` + `.test.tsx` | Câmera HD com foco contínuo seguro, trava anti-duplicata, leitura de QR Code via foto/imagem, resumo de subtotal/desconto, rateio proporcional e seletor de destino por item |

#### Lógica de Decisão
```text
REGRA 1 (Destino Unificado): Congelados -> freezer; Adega/Bebidas -> beverage; demais -> stock (sem duplicar em stock_items, sempre mantendo o registro financeiro em shopping_lists/items).
REGRA 2 (Descontos Retroativos): preco_total permanece sempre líquido; desconto >= 0 e <= valor bruto; desconto 100% preserva 0.00 líquido (somente clear_price=true limpa para NULL).
REGRA 3 (NFC-e SEFAZ-SP): chave de 44 dígitos sem hash do QR Code cai em CAPTCHA e agora retorna HTTP 422 explicativo; erros reais da SEFAZ (ErroProsseguirMaster) são extraídos e repassados.
```

#### Comportamento
- Compras de Congelados e Adega agora passam pelo fluxo padrão de lista -> compra -> finalização, caindo em `freezer_items` ou `beverage_items` e permanecendo nos relatórios de gastos.
- No histórico (`/history`) e via MCP, é possível editar descontos (`R$`/`%`) preservando o valor bruto e incluir itens esquecidos em compras já fechadas.
- Na NFC-e, usuários podem escanear com câmera HD, enviar foto do QR Code, visualizar descontos totais da nota, rateá-los proporcionalmente e definir o destino de cada item.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando (94 arquivos / 666 testes)
- [x] `npm run build` e `npm run build:server` concluídos sem erros

### 📝 (31/12/2026) Indicador Visual de Sincronização (4 Estados), Banner Offline e E2E PWA (GH #150 / APE-2988)

#### Arquitetura
```mermaid
graph TD
    A[ComprasWebShell.tsx] -->|initSyncListeners + estado reativo| B[useSyncStore]
    B -->|IndexedDB meuestoque-offline-db| C[offlineQueue.ts]
    A -->|Navbar direita| D[SyncIndicatorChip]
    D -->|onRetry no estado error| B
    A -->|Sticky sob Navbar| E[OfflineBanner]
    E -->|onDismiss| B
    F[SessionBootstrap.tsx / ListPageNew.tsx] -->|Fallback cache / erro de rede| B
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/index.css` | Tokens CSS semânticos Light/Dark (`--sync-*-bg`, `--sync-*-text`, `--offline-banner-*`) WCAG AA (≥ 7.0:1) e ajuste de offset de toasts quando o banner offline está visível |
| `src/components/SyncIndicatorChip/SyncIndicatorChip.tsx` + `.test.tsx` | Chip compacto (32×28px mobile / 136×28px tablet+desktop, área de toque ≥ 44×44px) com ícones SVG vetoriais dos 4 estados (`offline`, `syncing`, `synced`, `error`) e botão de retentativa manual no estado `error` |
| `src/components/OfflineBanner/OfflineBanner.tsx` + `.test.tsx` | Banner sticky não bloqueante (44px) abaixo da Navbar quando `!isOnline && pendingCount > 0 && !dismissed`, com contagem singular/plural e botão dismiss transparente (≥ 44×44px) |
| `src/stores/syncStore.ts` + `src/stores/__tests__/syncStore.test.ts` | Estado `bannerDismissed` com reset automático na reconexão ou fila zerada, `dismissOfflineBanner()` e recuperação via `focus`/`visibilitychange`/probe periódico após reload offline |
| `src/ComprasWebShell.tsx` + `src/ComprasWebShell.test.tsx` | Integra `SyncIndicatorChip` na `Navbar`, `OfflineBanner` abaixo da `Navbar`, listeners dos domínios (`stock`, `freezer`, `beverage`) e proteção do contador de lista offline |
| `src/components/SessionBootstrap.tsx` | Desacopla `restoreGroupContext` do lock GoTrue e aplica fast-path offline quando há snapshot persistido em grupo |
| `src/pages/ListPageNew.tsx` | Sinaliza `useSyncStore.getState().markOffline()` em falhas de rede ao carregar/garantir lista ativa |
| `e2e/scenarios/offline-sync.spec.ts` | Cenários Playwright `OFF-01` (`setOffline(true)` -> mutação -> reload -> `setOffline(false)` -> sync automático) e `OFF-02` (falha HTTP 500 -> estado `error` -> retentativa manual) |

#### Lógica de Decisão
```text
REGRA 1 (Visibilidade no Shell): SyncIndicatorChip e OfflineBanner só aparecem quando ready && Boolean(userId) (sessão autenticada).
REGRA 2 (Estados do Chip):
  - offline: âmbar (sem conexão), role="status"
  - syncing: azul com ícone giratório, role="status"
  - synced: verde, role="status"
  - error: vermelho, button interativo acionando useSyncStore.syncNow() para retentativa manual
REGRA 3 (OfflineBanner): Exibido apenas quando !isOnline && pendingCount > 0 && !bannerDismissed; bannerDismissed é resetado ao reconectar ou esvaziar a fila.
REGRA 4 (Bootstrap & Reload Offline): SessionBootstrap libera lock de auth e usa snapshot persistido quando !isNavigatorOnline(); ListPageNew e syncStore preservam mutações da fila IndexedDB entre reloads.
```

#### Comportamento
- Na `Navbar`, o `SyncIndicatorChip` exibe apenas ícone em `< 768px` (área de toque `44×44px`) e ícone + rótulo em `≥ 768px`, sempre posicionado à esquerda do botão de `Alarmes`.
- Ao ficar offline com mutações pendentes na fila IndexedDB, o `OfflineBanner` aparece fixo abaixo da `Navbar` exibindo a contagem de ações pendentes e permite dispensá-lo sem bloquear a navegação.
- Ao voltar online (evento `online`, `focus`/`visibilitychange` ou probe de reconexão), o `useSyncStore` executa `syncNow()`, atualiza os domínios afetados e transita para `synced` (ou `error` com retry manual ao clicar no chip em caso de falha).

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando (92 arquivos / 652 testes)
- [x] `npm run build` e `npm run build:server` concluídos sem erros (PWA Service Worker gerado em `dist/sw.js`)

### 📝 (30/12/2026) UI de Arquivamento e Restauração no Estoque + Bulk Mode (GH #151 / APE-2989)

#### Arquitetura
```mermaid
graph TD
    A[StockPageNew] -->|includeArchived: true| B[useStockStore / useInventoryFeatureWeb]
    B --> C[StockView: chip Arquivados e Bulk Mode]
    C --> D[ProductCard: Arquivar / card arquivado + Restaurar]
    C --> E[ProductFormModal: acao secundaria Arquivar / Restaurar]
    F[StockItemDetailsPage] -->|hierarquia de acoes| G[ArchiveConfirmModal + Restaurar + Excluir]
    D --> G
    E --> G
    C --> G
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/components/Icons/ArchiveIcon.tsx`, `ArchiveRestoreIcon.tsx` | Ícones SVG vetoriais (Lucide `Archive` / `ArchiveRestore`) compatíveis com o sistema de ícones do projeto |
| `src/index.css` | Tokens `--archive-surface`, `--archive-surface-hover`, `--archive-text`, `--archive-border` e utilitários `.archive-surface` / `.archive-chip` para temas Light e Dark |
| `src/features/inventory/types.ts`, `useInventoryFeatureWeb.ts` | Adiciona `archivedAt` em `InventoryProduct`, filtro `"archived"` em `StockFilter`, `archivedProducts` e ações `archiveProduct`, `unarchiveProduct`, `archiveProductsBulk`, `unarchiveProductsBulk` |
| `src/features/inventory/components/archiveConfirmModal/ArchiveConfirmModal.tsx` + `.test.tsx` | Modal de confirmação reutilizável (item único e lote) com ícone vetorial real e botões `Cancelar` / `Arquivar` |
| `src/features/inventory/components/productCard/ProductCard.tsx` + `.test.tsx` | Botão `Arquivar` em cards ativos; visual atenuado para arquivados (`Arquivado`, `· Em arquivo`, barra atenuada, `Restaurar`, `Histórico`, `Remover`) |
| `src/features/inventory/components/categorySection/CategorySection.tsx` | Propaga `onArchive` / `onRestore` para `ProductCard` |
| `src/features/inventory/components/productFormModal/ProductFormModal.tsx` + `.test.tsx` | Ação secundária discreta `Arquivar` (com confirmação) para itens ativos e banner `Restaurar` para itens arquivados |
| `src/features/inventory/components/stockView/StockView.tsx` + `.test.tsx`, `src/pages/StockPageNew.tsx` | Chip `Arquivados (N)` sem sobreposição, filtro dedicado com banner e grid de restauráveis, e botão `Arquivar (N)` na Linha 2 do Bulk Mode |
| `src/pages/StockItemDetailsPage.tsx` + `.test.tsx` | Hierarquia completa de ações (`Consumir`, `+ Lista`, `Registrar perda`, `Arquivar item` / `Restaurar item`, `Excluir permanentemente`) com modais de confirmação |

#### Lógica de Decisão
```text
REGRA 1: O filtro "Arquivados (N)" é exclusivo (ao ativar, desmarca "low/out/expiring"; ao ativar filtros ativos, sai de "archived") e só aparece quando há ao menos 1 item arquivado.
REGRA 2: Ao restaurar ou excluir o último item arquivado, o filtro retorna automaticamente para "Todos".
REGRA 3: Itens arquivados não exibem alertas de validade/baixo nem entram em Bulk Mode; preservam histórico de movimentos e lotes e podem ser restaurados com o mesmo saldo.
REGRA 4: Bulk Mode mantém duas linhas de ação: Linha 1 (Definir Validade, Não se aplica) e Linha 2 (Reg. Perda, Arquivar (N), Excluir).
```

#### Comportamento
- Usuários podem arquivar itens individualmente pelo `ProductCard`, pela `ProductFormModal`, pela `StockItemDetailsPage` ou em lote pelo `BulkMode`, sempre passando pelo `ArchiveConfirmModal`.
- O chip `Arquivados (N)` exibe os itens arquivados em visual atenuado com badge `Arquivado` e ação primária `Restaurar`.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando
- [x] `npm run build` concluído sem erros

### 📝 (30/12/2026) Design do Indicador de Sincronização PWA (4 Estados) e Banner Offline (GH #150 / APE-2981)

#### Arquitetura
```mermaid
graph TD
    A[ComprasWebShell.tsx] --> B[Navbar — direita]
    B --> C[SyncIndicatorChip]
    C --> D{Estado}
    D --> |offline| E["⊗ Chip âmbar · warning"]
    D --> |sincronizando| F["↻ Chip azul · info"]
    D --> |sincronizado| G["✓ Chip verde · success"]
    D --> |erro| H["⚠ Chip vermelho · error"]
    A --> I["OfflineBanner — sticky sob Navbar"]
    I --> J["nav.onLine === false && queue.length > 0"]
    J --> K["Faixa 44px · dismissível · não bloqueante"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `docs/prototipo/pwa-offline/pwa-offline-sync-indicator.figcraft` | Protótipo FigCraft v4 com 4 páginas (Tokens, Antes, Sync Indicator, Banner), 14 variáveis Light/Dark vinculadas e `design.audit = 100.0` |
| `docs/prototipo/pwa-offline/README.md` | Documentação do protótipo e especificações de design |
| `docs/prototipo/pwa-offline/TELAS.md` | Inventário completo de todas as telas por viewport e tema (48 boards) |
| `docs/prototipo/pwa-offline/COBERTURA.md` | Matriz de cobertura 100% (48 boards: 8 Antes + 32 Sync + 8 Banner) + checklist WCAG AA |
| `docs/prototipo/pwa-offline/antes/shell-atual-antes.png` + `shell-antes-*.png` | Renders do shell atual SEM indicador (360/375/768/1440 × Light/Dark, incluindo `shell-antes-375-dark.png`) |
| `docs/prototipo/pwa-offline/telas/tokens-design-system.png` | Tokens de cor Light/Dark e especificações dos componentes |
| `docs/prototipo/pwa-offline/telas/sync-indicator-overview.png` | 4 estados × 2 temas × 4 viewports (360×680, 375×812, 768×1024, 1440×900) |
| `docs/prototipo/pwa-offline/telas/banner-offline-overview.png` | Banner offline em 4 viewports × 2 temas |

#### Lógica de Decisão
```text
INDICADOR DE SYNC:
- Posição: Navbar direita, antes do botão de Alarmes
- Mobile (360–375px): chip compacto com apenas ícone (32×28px visual, 44×44px área de toque)
- Tablet/Desktop (768px+): chip expandido com ícone + rótulo de texto (136×28px)
- 4 estados mapeados para tokens semânticos Light/Dark (WCAG AA >= 7.0:1): offline/sincronizando/sincronizado/erro
- Chip usa border-radius 14px (pill shape) para diferenciação visual clara

BANNER OFFLINE:
- Trigger: navigator.onLine === false E offlineQueue.length > 0
- NÃO bloqueante: usuário continua navegando normalmente
- Sticky imediatamente abaixo da Navbar (44px, full-width)
- Acento lateral de 4px na cor warning para sinal visual rápido
- Dismiss transparente (sem retângulo sólido no dark mode) com área de toque mínima 44×44px
- Exibe contagem de ações pendentes

DECISÃO DE DIREÇÃO:
- Chip compacto preferido sobre toast (toast desaparece) ou modal (bloqueia)
- Banner sticky preferido sobre snackbar flutuante (sobreposição de conteúdo)
- Referência: Google Drive offline mode + Notion offline indicator
```

#### Comportamento
- O `SyncIndicatorChip` fica permanentemente visível na Navbar quando o usuário está autenticado
- Em modo offline, o chip mostra `⊗` (âmbar) e o banner aparece abaixo da Navbar
- Durante sincronização, o chip mostra `↻` (azul) com animação de rotação sugerida
- Após sync bem-sucedido, o chip mostra `✓` (verde) por ~3s antes de desaparecer ou ficar discreto
- Em caso de erro de sync, o chip mostra `⚠` (vermelho) persistindo até nova tentativa
- O banner some quando `navigator.onLine === true` ou quando o usuário fecha (dismiss)

#### Checklist de Aceite
- [x] 48 boards FigCraft publicados no Hub (`559ce9cd-5d72-4e09-8777-6356d89cabd9`), `design.audit` (`scope: "document"`) = 100.0 (`0 high · 0 medium · 0 low`) e ícones vetoriais SVG sem emojis/tofu
- [x] Cobertura 100%: 8 Shell Antes + 32 Sync Indicator (4 estados × 4 viewports × 2 temas) + 8 Banner Offline (4 viewports × 2 temas)
- [x] Área de toque ≥ 44×44px em todos os elementos interativos mobile
- [x] Contraste WCAG AA (≥ 4.5:1) em todos os pares fundo/texto
- [x] Navegação preservada com 5 abas (`Lista`, `Estoque`, `Congelados`, `Adega`, `Perfil`) na Bottom Nav em `< 1024px` (360/375/768) e centralizada no Navbar em `1440×900`, com botão `Alarmes` em `sm:+`
- [x] Docs exportados em `docs/prototipo/pwa-offline/` (README, TELAS, COBERTURA + PNGs)

### 📝 (30/12/2026) UI de Edição Retroativa em `/history`, Exibição de `updated_by` e Paridade MCP (GH #153 / APE-2991)

#### Arquitetura
```mermaid
graph TD
    A[HistoryPage.tsx] -->|Exibe rastro via auditTrail.ts| B[loadShoppingHistory -> public.profiles]
    A -->|Abre drawer/modal responsivo| C[RetroactiveEditDrawer.tsx]
    C -->|adjustClosedListItem| D[rpc_adjust_closed_list_item]
    A -->|Sincroniza saldo pós-ajuste| E[useStockStore.fetchItems]
    F[MCP Analytics: get_shopping_history] -->|Consulta listas fechadas + profiles| G[public.shopping_lists + items + profiles]
    H[MCP Core: adjust_closed_list_item] -->|dry_run: retroactivePurchaseAdjustment.ts / exec: RPC| D
    I[MCP Core: get_stock_items compact=false] -->|Enriquece updated_by_name| J[src/mcp/audit.ts]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/utils/auditTrail.ts` | Helper compartilhado (`hasAuditTrail`, `formatAuditTrail`, `formatAuditAuthor`) com fallback amigável para registros legados sem `updated_by` ou `atualizado_em` |
| `src/components/RetroactiveEditDrawer/RetroactiveEditDrawer.tsx` + `.test.tsx` | Bottom sheet (mobile) / modal centralizado (desktop) com banner de aviso de recálculo, edição de quantidade e preço total (ou limpar preço), preview unitário/total e exibição condicional do rastro `Atualizado em ... · por ...` |
| `src/pages/HistoryPage.tsx` + `.test.tsx` | Adiciona botão de edição retroativa por item comprado, exibe rastro `atualizado em` / `atualizado por` nos cards de compra e itens, recarrega histórico e sincroniza `useStockStore` após ajuste |
| `src/mcp/audit.ts` | Helper MCP compartilhado (`isMissingAuditColumnError`, `loadMcpProfileNamesByIds`) via `public.profiles` |
| `src/mcp/tools/insights.ts`, `list.ts`, `stock.ts`, `profiles.ts` | Adiciona tools `get_shopping_history` (`analytics`) e `adjust_closed_list_item` (`core`, com `dry_run`), e enriquece `get_stock_items` (`compact=false`) com `updated_by`/`atualizado_em`/`updated_by_name` |
| `src/mcp/__tests__/retroactive-history.test.ts`, `contract-pacote1.test.ts`, `profiles-structured-pacote3.test.ts`, `memory-regression.test.ts` | Cobertura unitária e de contrato das novas tools MCP (total atualizado para 44 tools registradas) |

#### Lógica de Decisão
```text
REGRA 1 (Exibição de Auditoria): hasAuditTrail exibe rastro quando updated_by/updated_by_name estiver preenchido ou atualizado_em divergir de criado_em/finalizada_em (> 1s), degradando com fallback ("Membro do grupo" quando há UUID sem profile, ou "autor não registrado" / "data não registrada" em legados).
REGRA 2 (Paridade MCP vs. UI-only):
  - Paridade completa UI + MCP: listagem de compras fechadas com item_id e auditoria (HistoryPage <-> get_shopping_history), edição retroativa de quantidade/preço com recálculo de lote/estoque/total (RetroactiveEditDrawer <-> adjust_closed_list_item, incluindo dry_run), e leitura de auditoria em estoque (get_stock_items com compact=false).
  - Exclusivo de UI: pré-visualização interativa em tempo real dentro do drawer/modal e sincronização local imediata do estado Zustand (useStockStore) na sessão web.
```

#### Comportamento
- Em `/history`, cada compra fechada e cada item editado exibem `Atualizado em DD/MM/AAAA, HH:mm · por <Nome>` quando aplicável, preservando o layout limpo em registros legados não editados.
- O botão de edição por item abre `RetroactiveEditDrawer` (bottom sheet com drag handle no mobile e modal dialog no desktop), valida quantidade/preço, mostra preview de preço unitário e total da compra e persiste via `rpc_adjust_closed_list_item`.
- Agentes MCP conseguem listar compras fechadas (`get_shopping_history`) para obter `item_id` e executar ajustes retroativos simulados (`dry_run: true`) ou transacionais (`adjust_closed_list_item`).

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando (82 arquivos / 610 testes)
- [x] `npm run build` e `npm run build:server` concluídos sem erros
- [x] Validação visual em Browserless (`360×680` Light/Dark, `768×1024`, `1440×900`) sem overflow horizontal

### 📝 (30/12/2026) UI de Preferências Configuráveis de Alerta de Validade em `/profile` e Integração em Estoque, Freezer e Adega (Closes #152)

#### Arquitetura
```mermaid
graph TD
    A["ProfilePage + ExpiryAlertSettings (/profile)"] --> B["useExpiryAlertStore (Zustand + localStorage + webData.ts)"]
    C["ComprasWebShell (load on auth + nav badges)"] --> B
    B --> D["StockView + ProductCard + ProductFormModal (isStockItemExpiring, getStockExpiryBadgeInfo)"]
    B --> E["FreezerPage + FreezerItemCard (computeFreezerSummary, filterFreezerItems, getFreezerExpiryAlert)"]
    B --> F["AdegaPage + BeverageItemCard (computeBeverageSummary, filterBeverageItems, getBeverageAlert)"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/stores/expiryAlertStore.ts` + `.test.ts` | Store Zustand com hidratação por cache local, sincronização via `getUserExpiryAlertPreferences`/`updateUserExpiryAlertPreferences` e rollback em falha |
| `src/components/ExpiryAlertSettings/ExpiryAlertSettings.tsx` | Card "Alertas de Validade" com presets de dias (`3d`, `5d`, `7d`, `14d`, `30d`) e janela curta em horas (`12h`, `24h`, `48h`, `72h`) com toggle e `data-testid` |
| `src/pages/ProfilePage.tsx` + `.test.tsx` | Integra `ExpiryAlertSettings` em grid responsivo (1/2/3 colunas) logo após "Preferências do app" e limpa preferências ao sair |
| `src/utils/stockStatus.ts` + `.test.ts` | Adiciona `EXPIRY_ALERT_DAY_PRESETS`, `EXPIRY_ALERT_HOUR_PRESETS`, `getStockExpiryBadgeInfo` e suporte a `naoAplicaValidade` em `StockExpiringItemCandidate` |
| `src/features/inventory/useInventoryFeatureWeb.ts` | Mapeia `naoAplicaValidade` (`validade_nao_aplica`) para `InventoryProduct` |
| `src/features/inventory/components/stockView/StockView.tsx`, `CategorySection.tsx`, `ProductCard.tsx`, `ProductFormModal.tsx` + testes | Conectam `useExpiryAlertStore` nos contadores (`expiringCount`), chip `Vencendo`, badges de card e preview no modal, ignorando `quantidade <= 0` e não perecíveis |
| `src/domain/freezerRules.ts`, `src/features/freezer/components/FreezerItemCard.tsx`, `src/pages/FreezerPage.tsx` + `.test.tsx` | Aceita `FreezerExpiryAlertOptions` em `computeFreezerSummary` e `filterFreezerItems` e aplica a janela configurada em KPIs, filtro e badges |
| `src/domain/beverageRules.ts`, `src/features/beverages/components/BeverageItemCard.tsx`, `src/pages/AdegaPage.tsx` + `.test.tsx` | Aceita `BeverageAlertOptions` em `computeBeverageSummary` e `filterBeverageItems` e aplica a janela configurada em KPIs, banner, filtro e badges |
| `src/ComprasWebShell.tsx` | Carrega preferências de alerta na sessão autenticada e aplica nos badges de alerta do Freezer e da Adega na navegação |

#### Lógica de Decisão
```text
REGRA 1: A store useExpiryAlertStore centraliza dias (padrão 7d) e janela curta opcional em horas (padrão null), propagando alterações de /profile imediatamente para Estoque, Freezer, Adega e badges de navegação.
REGRA 2: Todos os contadores, filtros e badges de validade (StockView, ProductCard, ProductFormModal, FreezerPage, AdegaPage) ignoram itens com quantidade <= 0 ou marcados como validade não aplicável.
REGRA 3: Na UI de /profile, clicar em um chip de hora já ativo (ou no botão Desativar horas) limpa expiry_alert_hours para null mantendo a compatibilidade com o contrato do banco e MCP.
```

#### Comportamento
- O usuário ajusta o limiar de aviso antecipado (`3d/5d/7d/14d/30d`) e opcionalmente uma janela curta urgente (`12h/24h/48h/72h`) no card "Alertas de Validade" em `/profile`.
- Os contadores, chips de filtro (`Vencendo`, `Vencendo no Freezer`), badges nos cards e o preview no modal de produto refletem imediatamente a janela configurada.
- Itens zerados (`quantidade <= 0`) ou não perecíveis não exibem alertas nem inflam contadores.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando (81 arquivos, 590 testes)
- [x] `npm run build` concluído sem erros

### 📝 (30/12/2026) PWA Manifest, Service Worker (`vite-plugin-pwa`) e Fila Offline Persistida em IndexedDB (Refs #150)

#### Arquitetura
```mermaid
graph TD
    A[index.html + public/pwa-*] --> B[vite-plugin-pwa: manifest.webmanifest + sw.js]
    B -->|NetworkOnly| C["/api/*, /.well-known/*, /auth/v1/*, /rest/v1/*"]
    B -->|SPA fallback| D["/index.html"]
    E[ListPageNew + stockStore + freezerStore + beverageStore] --> F[src/lib/offlineQueue.ts - IndexedDB meuestoque-offline-db]
    F --> G[src/stores/syncStore.ts - status: offline/syncing/synced/error]
    G -->|online / syncNow| H[src/lib/offlineExecutor.ts -> Supabase]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `vite.config.ts`, `index.html`, `public/pwa-*` | Configura `vite-plugin-pwa` (Workbox) com `manifest.webmanifest`, ícones PWA (`192`, `512`, `maskable`, `apple-touch-icon`, SVG), SPA fallback e `NetworkOnly` para `/api/*`, `/.well-known/*`, Supabase Auth/REST |
| `server/index.ts`, `src/lib/pwa.ts`, `src/main.tsx`, `src/vite-env.d.ts` | Registra Service Worker em produção com `Cache-Control: no-cache` para `/sw.js`, `/registerSW.js` e `/workbox-*` |
| `src/lib/offlineQueue.ts` | Fila offline persistida em IndexedDB (`meuestoque-offline-db`), serializada, com coalescência de movimentos de estoque, política Last Write Wins (LWW) e replay ordenado |
| `src/lib/offlineExecutor.ts` | Executor tipado de replay para mutações de `list`, `stock`, `freezer` e `beverage` |
| `src/stores/syncStore.ts` | Store Zustand reativa (`status`: `offline` \| `syncing` \| `synced` \| `error`, `pendingCount`, `isOnline`, `lastError`, `syncNow()`, `initSyncListeners()`) |
| `src/lib/listOfflineSupport.ts`, `src/lib/webData.ts`, `src/pages/ListPageNew.tsx` | Cache local da lista ativa + suporte offline com ID determinístico (`addListItem` idempotente para `23505`) e projeção de mutações pendentes |
| `src/stores/stockStore.ts`, `src/stores/freezerStore.ts`, `src/stores/beverageStore.ts` | Integração dos domínios Estoque, Congelados e Adega com a fila persistida em IndexedDB e `useSyncStore` |
| `src/ComprasWebShell.tsx`, `src/pages/ProfilePage.tsx` | Inicializa listeners `online`/`offline` + refresh por domínio no shell e limpa fila/cache ao fazer logout |
| `src/lib/__tests__/offlineQueue.test.ts`, `listOfflineSupport.test.ts`, `src/stores/__tests__/syncStore.test.ts`, `stockStore.offline.test.ts` | Testes unitários com `fake-indexeddb` cobrindo persistência pós-reload, coalescência, LWW e replay ordenado |

#### Lógica de Decisão
```text
REGRA 1: Rotas /api/*, /.well-known/*, /auth/v1/*, /rest/v1/* e /realtime/* usam NetworkOnly no Workbox e não entram no navigateFallback.
REGRA 2: Mutações offline de lista, estoque, congelados e adega são enfileiradas em IndexedDB com sequence monotônica; edições repetidas na mesma entidade aplicam Last Write Wins e deltas de estoque são somados/anulados.
REGRA 3: Ao receber evento online ou trigger manual syncNow(), replayOfflineQueue drena a fila em ordem estrita; erros de rede preservam status "offline" e falhas remotas marcam "error" retentável sem perder pendências.
```

#### Comportamento
- O app passa a expor `manifest.webmanifest`, ícones e Service Worker registrados automaticamente em build de produção.
- Operações realizadas offline (ou durante queda de conexão) nos 4 domínios sobrevivem ao reload da página e sincronizam em ordem na reconexão.
- `useSyncStore` expõe reativamente os 4 estados (`offline`, `syncing`, `synced`, `error`) e `pendingCount` para consumo da UI.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando integralmente (incluindo simulação pós-reload com `fake-indexeddb`)
- [x] `npm run build` e `npm run build:server` gerando `dist/manifest.webmanifest` e `dist/sw.js`

### 📝 (30/12/2026) Auditoria `updated_by` e RPC Transacional de Ajuste Retroativo de Compra (GH #153 / APE-2987)

#### Arquitetura
```mermaid
graph TD
    A[Cliente Web / webData.ts] -->|rpc_adjust_closed_list_item| B[(Supabase Postgres)]
    B --> C[Valida auth.uid, is_group_member, status='closed', comprado=true]
    C --> D[Atualiza stock_lots + trg_sync_stock_item_quantity -> stock_items]
    C --> E[Atualiza items + recalcula shopping_lists.total]
    C --> F[Triggers set_audit_updated_by preenchem updated_by via auth.uid]
    C --> G[Insere auditoria append-only em stock_movements]
    A -->|loadShoppingHistory / getStockItems| H[loadProfileNamesByIds -> public.profiles]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20261230_03_updated_by_and_retroactive_purchase_rpc.sql` | Adiciona `updated_by uuid` (`auth.users(id)`) em `stock_items`, `items`, `shopping_lists`, `atualizado_em` em `shopping_lists`, triggers `set_audit_updated_by`, constraints/time-travel para `ajuste_compra_*` e RPC `rpc_adjust_closed_list_item` |
| `src/domain/retroactivePurchaseAdjustment.ts` + `.test.ts` | Validação pura de permissões (`canAdjustClosedListItem`) e cálculo determinístico de ajuste retroativo (`computeRetroactiveItemAdjustment`) |
| `src/lib/webData.ts` + `.test.ts` | Adiciona `loadProfileNamesByIds` via `public.profiles (id, nome)`, resolução de `updated_by_name` com fallback para drift de schema e wrapper `adjustClosedListItem` |
| `scripts/verify-supabase-schema.mjs` + `scripts/__tests__/verify-supabase-schema.test.ts` | Inclui checagens de paridade para `stock_items.updated_by`, `items.updated_by`, `shopping_lists.updated_by` e `shopping_lists.atualizado_em` |
| `docs/ai/04_RPC_CONTRACTS.md`, `docs/ai/05_DATABASE_MAP.md` | Documenta contrato da RPC `rpc_adjust_closed_list_item` e novas colunas/tipos de auditoria |

#### Lógica de Decisão
```text
REGRA 1: updated_by referencia auth.users(id) ON DELETE SET NULL e e preenchida automaticamente por trigger quando auth.uid() esta presente; no cliente web (src/lib/webData.ts), o nome de exibicao e resolvido via public.profiles (id, nome), nunca via auth.users.
REGRA 2: rpc_adjust_closed_list_item aceita apenas listas com status='closed' (ativa=false) e itens com comprado=true, pertencentes a grupo do usuario (is_group_member).
REGRA 3: Reducoes de quantidade nao podem ficar abaixo do total ja consumido do lote (quantidade_inicial - quantidade_restante) nem gerar saldo negativo em stock_items.
REGRA 4: Movimentos de ajuste retroativo usam tipos dedicados ('ajuste_compra_entrada', 'ajuste_compra_saida', 'ajuste_compra_preco') e origem 'retroactive_adjustment' para manter o ledger append-only e rpc_get_stock_as_of precisos sem inflar metricas de consumo.
```

#### Comportamento
- Atualizações autenticadas em `stock_items`, `items` e `shopping_lists` registram `updated_by` automaticamente via trigger.
- A RPC `rpc_adjust_closed_list_item` corrige quantidade e/ou preço unitário/total de um item comprado em lista fechada, sincroniza lote/estoque/total da lista e grava trilha auditável em `stock_movements`.
- `loadShoppingHistory`, `loadListItems`, `getStockItems` e `getStockItemById` resolvem `updated_by_name` via `public.profiles` e degradam com fallback caso a migration ainda não tenha sido aplicada no ambiente remoto.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` passando sem erros
- [x] `npm test` passando
- [x] `npm run build` concluído sem erros

### 📝 (30/12/2026) Preferências de Alerta de Validade (Dias/Horas) em Supabase e Tools MCP (Refs #152)

#### Arquitetura
```mermaid
graph TD
    A["public.profiles (expiry_alert_days, expiry_alert_hours)"] --> B["src/lib/webData.ts (get/updateUserExpiryAlertPreferences)"]
    A --> C["src/mcp/preferences.ts (fetchUserExpiryAlertPreferences)"]
    D["src/utils/stockStatus.ts (computeExpiryWindowCutoff, isStockExpiring, isStockItemExpiring)"] --> B
    D --> E["src/mcp/tools/stock.ts (get_stock_items, get_expiring_items)"]
    C --> F["src/mcp/tools/contextTools.ts (get_context)"]
    C --> E
    C --> G["src/mcp/tools/freezer.ts (get_freezer_alerts)"]
    C --> H["src/mcp/tools/beverages.ts (get_beverage_alerts)"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20261230_02_profiles_expiry_alert_preferences.sql` | Adiciona colunas `expiry_alert_days` (`NOT NULL DEFAULT 7`, check `0..365`) e `expiry_alert_hours` (`NULL`, check `1..168`) em `public.profiles`, além de policies idempotentes `profiles_insert_own` e `profiles_update_own` |
| `scripts/verify-supabase-schema.mjs` | Inclui `expiry_alert_days` e `expiry_alert_hours` no check de `profiles` |
| `docs/ai/05_DATABASE_MAP.md` | Documenta novas colunas e políticas RLS de `public.profiles` |
| `src/utils/stockStatus.ts` + `.test.ts` | Adiciona `normalizeExpiryAlertWindow`, `computeExpiryWindowCutoff`, `isStockItemExpiring` e suporte a `ExpiryAlertOptions` em `isStockExpiring` (dias + horas opcionais e exclusão de `quantidade <= 0` / `validade_nao_aplica`) |
| `src/domain/freezerRules.ts` & `src/domain/beverageRules.ts` | Estende `getFreezerExpiryAlert` e `getBeverageAlert` com opções configuráveis de dias/horas e ignora itens com `quantidade <= 0` |
| `src/lib/webData.ts` + `.test.ts` | Expõe `getUserExpiryAlertPreferences` e `updateUserExpiryAlertPreferences` com validação de limites e fallback resiliente para `7` dias |
| `src/mcp/preferences.ts` | Helper `fetchUserExpiryAlertPreferences` compartilhado pelas tools MCP com fallback seguro para `7` dias (`hours: null`) e log de diagnóstico para erros inesperados |
| `src/mcp/tools/contextTools.ts`, `stock.ts`, `freezer.ts`, `beverages.ts` | Atualiza `get_context` (`preferencias_alerta`), `get_stock_items`, `get_expiring_items`, `get_freezer_alerts` e `get_beverage_alerts` para usar a preferência do usuário quando omitida, mantendo `7` dias como fallback padrão |
| `src/mcp/__tests__/expiry-alert-preferences.test.ts` | Testes unitários cobrindo todas as 5 tools MCP, fallback de schema pendente, override explícito e exclusão de `quantidade <= 0` |

#### Lógica de Decisão
```text
REGRA 1: As preferências residem em public.profiles (expiry_alert_days DEFAULT 7, expiry_alert_hours NULL) para acompanhar o usuário em modo solo, multi-grupo e discovery via get_context sem exigir group_id.
REGRA 2: O cutoff efetivo combina dias e horas via max(inicio_do_dia + dias, referencia + horas) em computeExpiryWindowCutoff, preservando compatibilidade com datas YYYY-MM-DD e estendendo alertas curtos de itens altamente perecíveis.
REGRA 3: Itens com quantidade <= 0 ou validade_nao_aplica = true são sempre ignorados nos alertas de validade (estoque, freezer e Adega).
REGRA 4: Tools MCP usam a preferência do usuário quando o argumento de janela é omitido, respeitam overrides explícitos e mantêm 7 dias como fallback padrão.
```

#### Comportamento
- `get_context` retorna `preferencias_alerta: { dias_antecedencia, horas_antecedencia }` junto ao contexto do usuário.
- `get_stock_items` (`filtro: "vencendo"`), `get_expiring_items`, `get_freezer_alerts` e `get_beverage_alerts` aplicam automaticamente a janela configurada no perfil (ou 7 dias por padrão) e permitem sobrescrita por parâmetro na chamada.
- `getUserExpiryAlertPreferences` e `updateUserExpiryAlertPreferences` ficam prontos em `src/lib/webData.ts` para consumo pela camada de UI na próxima fatia.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando
- [x] `npm run build` e `npm run build:server` concluídos sem erros

### 📝 (30/12/2026) Suporte a Arquivamento e Restauração em `public.stock_items`, RPCs e Tools MCP (GH #151)

#### Arquitetura
```mermaid
graph TD
    A[Supabase Migration 20261230_01] --> B[stock_items.archived_at + Índices Parciais + RLS]
    A --> C[rpc_archive_stock_items + rpc_finalize_shopping_list]
    B --> D[webData.ts: filtro padrão + archive/unarchive + fallback]
    D --> E[stockStore.ts: items + archivedItems + ações bulk]
    C --> F[MCP stock.ts: get_stock_items include_archived/arquivados + archive_stock_item]
    A --> G[scripts/verify-supabase-schema.mjs]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20261230_01_add_archived_at_to_stock_items.sql` | Adiciona `archived_at timestamptz` idempotente, índices parciais (`idx_stock_items_group_active`, `idx_stock_items_group_archived`), RPC `rpc_archive_stock_items` e restauração automática em `rpc_finalize_shopping_list` |
| `src/lib/webData.ts` + `.test.ts` | Adiciona `archived_at` em `StockItemRecord`, filtra arquivados por padrão em `getStockItems`, expõe `getArchivedStockItems`, `archiveStockItem`, `unarchiveStockItem`, `archiveStockItemsBulk`, `unarchiveStockItemsBulk` com fallback para ambiente pré-migration |
| `src/stores/stockStore.ts` + `.test.ts` | Mantém `items` (ativos) e `archivedItems` separados, adiciona `fetchArchivedItems`, `archiveStockItem`, `unarchiveStockItem`, `archiveStockItemsBulk`, `unarchiveStockItemsBulk` |
| `scripts/verify-supabase-schema.mjs` + `.test.ts` | Registra checagem de `stock_items(id,archived_at)` em `REQUIRED_SCHEMA_CHECKS` |
| `src/mcp/tools/stock.ts`, `src/mcp/profiles.ts` + testes MCP | Atualiza `get_stock_items` (`include_archived` e `filtro='arquivados'`), oculta arquivados em `get_expiring_items`, `get_low_stock_items` e `find_duplicate_stock_items`, adiciona `archive_stock_item` (single/bulk, `dry_run`) e suporte em `update_stock_item` |
| `docs/ai/04_RPC_CONTRACTS.md`, `docs/ai/05_DATABASE_MAP.md` | Documenta `rpc_archive_stock_items` e coluna `stock_items.archived_at` |

#### Lógica de Decisão
```text
REGRA 1: archived_at IS NULL representa item ativo na operação diária; archived_at IS NOT NULL oculta o item de getStockItems, auto-consumo, alertas de validade/baixo e duplicados, preservando integralmente stock_lots e stock_movements.
REGRA 2: Ao recomprar um item previamente arquivado (rpc_finalize_shopping_list ou fallback em webData.ts), archived_at é limpo para NULL para evitar saldo oculto e respeitar o índice único (group_id, product_id).
REGRA 3: Consultas de leitura (getStockItems, get_stock_items, get_expiring_items, get_low_stock_items, find_duplicate_stock_items) aplicam fallback automático quando o banco remoto retorna 42703/PGRST204 para archived_at antes da migration ser aplicada.
```

#### Comportamento
- `getStockItems(groupId)` e `get_stock_items` excluem itens arquivados por padrão; `includeArchived: true` / `include_archived: true` inclui todos e `getArchivedStockItems` / `filtro: "arquivados"` lista apenas arquivados.
- `archive_stock_item` (MCP) e `archiveStockItem` / `archiveStockItemsBulk` (`webData`/`stockStore`) arquivam e restauram preservando `stock_lots` e `stock_movements`.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` passando
- [x] `npm run build` e `npm run build:server` concluídos sem erros

### 📝 (25/12/2026) Correção de Vazamento de Memória e Streaming HTTP no Servidor MCP/Node (GH #148)

#### Arquitetura
```mermaid
graph TD
    A[HTTP Request] --> B[toWebRequest: limite 10 MiB + AbortController em res.close]
    B --> C[api/mcp.ts: authenticateRequest + mcp.fetch sem req.clone]
    C --> D[compileToolDefinitions + filterCompiledTools cacheado por perfil]
    D --> E[McpServer per-request usando schemas Zod e handlers cacheados]
    E --> F[sendWebResponse: streaming ReadableStream + reader.cancel em close]
    A -->|Estáticos| G[pipeFileStreamSafely: destroy em res.close]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/mcp/profiles.ts` | Adiciona `compileToolDefinitions` e `filterCompiledTools` para compilar as 41 definições de tools e schemas Zod uma única vez em memória |
| `api/mcp.ts` | Substitui wrapper `mcp-handler` (`req.clone().json()` + `Object.assign`) por `createMcpHandler` de `@modelcontextprotocol/server`, reutiliza tools pré-compiladas por perfil e compartilha `InMemoryServerEventBus` |
| `package.json` | Remove dependência não utilizada `mcp-handler` após migração direta para `@modelcontextprotocol/server` |
| `server/httpAdapter.ts` + `.test.ts` | Extrai adaptador HTTP com `MAX_REQUEST_BODY_BYTES` (10 MiB), propagação de desconexão via `AbortController`, resposta `413` segura via `sendPayloadTooLargeResponse` (`Connection: close` antes de encerrar `req`), streaming incremental em `sendWebResponse` com cancelamento em `close` e `pipeFileStreamSafely` para arquivos estáticos |
| `server/index.ts` | Passa a utilizar `toWebRequest`, `sendWebResponse`, `sendPayloadTooLargeResponse`, `pipeFileStreamSafely` e tratamento HTTP `413` para `PayloadTooLargeError` |
| `src/mcp/__tests__/memory-regression.test.ts` | Teste de regressão garantindo 0 alocações novas no `globalRegistry` do Zod, ausência de mutação `req.auth` e propagação de `authInfo` em `tools/call` (`get_context`) ao longo de múltiplas requisições |

#### Lógica de Decisão
```text
REGRA 1: As 41 definições de tools MCP (schemas Zod e handlers) são coletadas uma única vez via compileToolDefinitions() e filtradas por perfil em mcpHandlerCache, evitando recriação de ~182 schemas por requisição no globalRegistry do Zod.
REGRA 2: sendWebResponse realiza streaming de webRes.body via reader e cancela o ReadableStream quando res fecha prematuramente (evitando bloqueio infinito de arrayBuffer() e retenção de streams SSE/subscriptions).
REGRA 3: toWebRequest propaga res.close (!res.writableEnded) para req.signal (AbortController) e limita o corpo da requisição a 10 MiB (HTTP 413).
```

#### Comportamento
- Elimina alocação contínua de schemas Zod no `globalThis.__zod_globalRegistry` e clonagem de `Request` (`req.clone()`) por requisição em `/api/mcp`.
- Cancela streams SSE, transportes MCP e `fs.ReadStream` imediatamente quando o cliente desconecta antes da conclusão da resposta.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` passando sem erros
- [x] `npm test` passando (77 arquivos, 556 testes, incluindo regressão de memória e adaptador HTTP)
- [x] `npm run build` e `npm run build:server` concluídos sem erros

### 📝 (24/12/2026) MCP Server Instructions e Filtro de Destaques para o Usuário em `app_updates` (Issue #146)

#### Arquitetura
```mermaid
graph TD
    A["Handshake MCP (initialize)"] --> B["api/mcp.ts: MCP_SERVER_INSTRUCTIONS"]
    C["get_context / get_app_updates"] --> D["src/lib/appUpdates.ts: buildUserFacingHighlights"]
    D --> E["Payload neutro: has_unread_updates + destaques_para_usuario (sem assistant_hint, sem fixes/e2e/release/scripts)"]
    C --> F["src/domain/suggestions.ts: attended_suggestions neutro (sem assistant_hint)"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `api/mcp.ts` | Adiciona `MCP_SERVER_INSTRUCTIONS` nas opções `instructions` de `new McpServer` orientando o cliente MCP a mencionar novidades relevantes em uma linha descontraída e avisar sugestões atendidas |
| `src/lib/appUpdates.ts` | Remove `assistant_hint`, adiciona `buildUserFacingHighlights` e `compareSemver`, expõe `destaques_para_usuario` filtrando `fixes` e escopos internos (`release`, `e2e`, `scripts`, `ci`, `chore`, `test`, `docs`, etc.) e só marca `has_unread_updates: true` quando há destaque relevante desde `last_seen_version` |
| `src/domain/suggestions.ts` | Remove `assistant_hint` de `buildAttendedSuggestionsContextPayload`, mantendo apenas dados estruturados neutros |
| `src/mcp/tools/contextTools.ts` | Aprimora descrição de `get_app_updates` e adiciona flag opcional `include_technical` (padrão `false`) |
| `src/mcp/__tests__/appUpdates.test.ts`, `src/domain/suggestions.test.ts` | Atualiza testes para validar `MCP_SERVER_INSTRUCTIONS`, handshake `initialize` com `instructions`, payload neutro sem `assistant_hint`, filtro de `destaques_para_usuario` e `include_technical` |

#### Lógica de Decisão
```text
REGRA 1: Instruções de comportamento para o assistente vivem em server.instructions e nas descrições de tools, nunca como texto imperativo dentro de payloads de dados (evita falso-positivo de prompt injection).
REGRA 2: destaques_para_usuario inclui apenas features voltadas ao uso do app, descartando fixes e escopos técnicos (release, e2e, scripts, ci, chore, test, docs, build, deps, refactor, lint, style) e limpando sufixos de issue/PR.
REGRA 3: has_unread_updates só é true quando a versão mudou E existe ao menos 1 destaque relevante posterior a last_seen_version.
```

#### Comportamento
- Clientes MCP recebem no `initialize` a orientação oficial do servidor sobre como anunciar novidades em 1 linha descontraída.
- Respostas de `get_context` e `get_app_updates` trazem apenas fatos neutros (`destaques_para_usuario`), sem ruído de correções de bugs ou commits internos.
- Releases contendo apenas fixes/manutenção (ex.: `1.47.1`) não disparam notificação de novidade não lida.

#### Checklist de Aceite
- [x] `npm run lint`
- [x] `npm run typecheck`
- [x] `npm test`
- [x] `npm run build`

### 📝 (24/12/2026) Aba Adega (/adega), beverageService, beverageStore e Navegação 5 Abas (GH #112 / APE-2542)

#### Arquitetura
```mermaid
graph TD
    A[ComprasWebShell - 5 abas: Lista, Estoque, Congelados, Adega, Perfil] --> B[AdegaPage /adega]
    B --> C[BeverageItemCard & BeverageItemModal & BeverageConsumeModal & BeverageDiscardModal]
    C --> D[useBeverageStore - Zustand]
    D --> E[beverageService.ts]
    E --> F[(Supabase public.beverage_items)]
    C -->|+ Lista| G[(public.items - categoria Bebidas)]
    D --> H[beverageRules.ts]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/domain/beverageRules.ts` + `.test.ts` | Adiciona `BeverageFilterChip`, `BeverageItemInput`, `filterBeverageItems`, `getNextThermalState`, `formatBeveragePackagingPlural` e `parseBeverageTagsInput` |
| `src/lib/webData.ts` | Adiciona parâmetro opcional `category` em `autoAddToShoppingList` para enviar bebidas à lista na categoria `Bebidas` |
| `src/services/beverageService.ts` + `.test.ts` | CRUD tipado em `public.beverage_items`, `openBeverage`, `consumeBeverage`, `updateBeverageThermalState` e `sendBeverageToShoppingList` |
| `src/stores/beverageStore.ts` + `.test.ts` | Store Zustand espelhando `freezerStore.ts` com persistência local, fila de reconciliação offline e estado de erro |
| `src/components/Icons/WineGlassIcon.tsx` | Ícone vetorial dedicado da aba Adega |
| `src/features/beverages/components/BeverageItemCard.tsx` | Card com badge `% ABV`, barras de volume restante/doses, validade em destaque e ações rápidas (`Gelar`/`Gelada`/`Ambiente`, `Abrir`, `-50 ml`, `Dose/ml`, `Consumir -1`, `+ Lista`, `Editar`, `Descartar/Excluir`) |
| `src/features/beverages/components/BeverageItemModal.tsx` | Modal responsivo com toggle `Alcoólica` / `Não alcoólica`, 24 tipos específicos, `% ABV` dinâmico, validade em destaque + `Validade não se aplica`, sem campo `safra` e rodapé fixo |
| `src/features/beverages/components/BeverageConsumeModal.tsx` & `BeverageDiscardModal.tsx` | Modais para consumo customizado (`ml`, `doses`, `unidades`) e confirmação de descarte ou exclusão |
| `src/pages/AdegaPage.tsx` + `.test.tsx` | Página `/adega` com 4 KPIs clicáveis, busca, chips de filtro (`Por local`, `Vencendo`, `Histórico`, etc.) e estados Loading/Error/Empty |
| `src/ComprasWebShell.tsx` + `.test.tsx` | Evolução da navegação principal para 5 abas com `nav-adega` único via `useIsDesktop()`, badge de alertas e rota `/adega` |

#### Lógica de Decisão
```text
REGRA 1: Consumo rápido (-50 ml ou customizado) usa computeBeverageConsumption: abre automaticamente garrafa fechada, registra data_abertura/limite_consumo_aberta e faz virada automática para a próxima unidade quando volume_restante_ml zera.
REGRA 2: Classificação 'nao_alcoolica' oculta o campo % ABV na UI e limpa teor_alcoolico antes de persistir no Supabase para respeitar chk_beverage_abv_classification.
REGRA 3: Barra inferior mobile (grid-cols-5) e header desktop compartilham navigationItems via useIsDesktop(), garantindo data-testid="nav-adega" único no DOM e alvos >= 44x44px em 360x680.
```

#### Comportamento
- Usuário navega para `/adega` pela 5ª aba `Adega`, visualiza os 4 KPIs clicáveis e filtra por classificação, temperatura, abertas, vencendo, por local ou histórico.
- Permite cadastrar/editar bebidas sem campo `safra`, controlar volume restante em `ml` e doses de `50 ml`, alternar temperatura (`Ambiente` -> `Gelando` -> `Gelada`), enviar para a lista de compras e descartar/excluir com confirmação.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` sem erros
- [x] `npm test` verde (unitários de domínio, serviço, store, página e shell)
- [x] `npm run build` sem erros


### 📝 (24/12/2026) Corrigir `prebuild` / `semantic-release` para não sujar `changelogSnapshot.json` em `bind-build` (APE-2547)

#### Arquitetura
```mermaid
graph TD
    A["@semantic-release/changelog"] -->|atualiza CHANGELOG.md| B["@semantic-release/npm (npm version)"]
    B -->|hook script version| C["npm run sync:changelog"]
    C -->|atualiza| D["src/domain/changelogSnapshot.json"]
    D --> E["@semantic-release/git (commit [skip ci])"]
    E -->|pull --ff-only em bind-build| F["prebuild / prebuild:server -> sync:changelog:check"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `package.json` | Adiciona `sync:changelog:check` (`--check`), hook `version` (`npm run sync:changelog`) para o `semantic-release` e altera `prebuild` / `prebuild:server` para modo read-only (`--check`) |
| `.releaserc.json` | Inclui `src/domain/changelogSnapshot.json` nos `assets` commitados pelo `@semantic-release/git` |
| `src/domain/changelogSnapshot.json` | Sincronizado até a release `v1.47.0` |

#### Lógica de Decisão
```text
REGRA 1: prebuild e prebuild:server executam apenas --check (somente leitura) para nunca sujar arquivos rastreados no workDir de deploy contínuo (bind-build).
REGRA 2: semantic-release sincroniza src/domain/changelogSnapshot.json via lifecycle "version" do @semantic-release/npm e commita o snapshot junto ao CHANGELOG.md.
```

#### Comportamento
- Deploys com `bind-build` executam `npm run build` e `npm run build:server` sem modificar `src/domain/changelogSnapshot.json`.
- PRs que alterem `CHANGELOG.md` sem rodar `npm run sync:changelog` falham no CI antes do merge.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck`
- [x] `npm test`
- [x] `npm run build` e `npm run build:server` mantendo `git status` limpo

### 📝 (24/12/2026) Sistema de Sugestões, Melhorias e Bugs com Notificação ao Usuário (Issue #142)

#### Arquitetura
```mermaid
graph TD
    A[ProfilePage / Footer] --> B[SuggestionsSection]
    B --> C[useSuggestionsStore]
    C --> D[suggestionsService.ts]
    D --> E[(Supabase public.user_suggestions)]
    E -->|Realtime UPDATE / checkUnreadAttended| F[ComprasWebShell]
    F --> G[SuggestionNotificationModal + Toast + Web Notification]
    H[MCP Tools: suggestions.ts / contextTools.ts] --> E
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20261224_01_create_user_suggestions.sql` | Adiciona `profiles.is_admin` (com trigger contra auto-promoção), cria tabela `public.user_suggestions` com RLS, índices parciais, triggers de auditoria e publicação no Supabase Realtime |
| `scripts/verify-supabase-schema.mjs` | Adiciona checagem de `profiles.is_admin` e `user_suggestions` na validação pré-release |
| `src/domain/suggestions.ts` + `.test.ts` | Tipos, labels, validação pura, filtro de atendidas não vistas, formatação de notificação e payload MCP `attended_suggestions` |
| `src/services/suggestionsService.ts` | Operações Supabase para usuário e admin + disparo de Web Notification nativa |
| `src/stores/suggestionsStore.ts` + `.test.ts` | Store Zustand com verificação ao autenticar, upsert Realtime, ações de envio/admin e confirmação de leitura |
| `src/components/SuggestionNotificationModal/SuggestionNotificationModal.tsx` + `.test.tsx` | Modal/bottom-sheet responsivo exibido quando sugestões são atendidas |
| `src/components/SuggestionsSection/SuggestionsSection.tsx` + `.test.tsx` | Formulário (`Sugestão`, `Melhoria`, `Correção de bug`), histórico "Minhas sugestões" e painel administrativo condicional (`is_admin`) |
| `src/pages/ProfilePage.tsx`, `src/ComprasWebShell.tsx`, `src/components/Footer/Footer.tsx` | Integração da seção no Perfil, atalho no rodapé, badge na aba Perfil, Realtime e modal global |
| `src/mcp/tools/suggestions.ts`, `src/mcp/tools/contextTools.ts`, `src/mcp/profiles.ts`, `api/mcp.ts`, `src/mcp/__tests__/suggestions.test.ts` | Tools `create_suggestion`, `list_my_suggestions`, `mark_suggestion_notification_seen`, `manage_suggestions` e resumo `attended_suggestions` no `get_context` |

#### Lógica de Decisão
```text
REGRA 1: profiles.is_admin so pode ser alterado via service_role/SQL; trigger bloqueia escalacao por clientes autenticados.
REGRA 2: Usuario comum so insere sugestoes com status='aberta' e so atualiza notified_seen_at nas proprias sugestoes com status='atendida'.
REGRA 3: Ao marcar como 'atendida' (via Painel Admin ou MCP manage_suggestions), o trigger preenche resolved_at/resolved_by e zera notified_seen_at; o usuario e notificado em tempo real (Realtime + Modal + Toast + Notification API) ou no proximo acesso (UI e MCP get_context) ate confirmar leitura.
```

#### Comportamento
- Usuários registram sugestões, melhorias e correções de bugs no Perfil (`/profile#suggestions-section`), via atalho no rodapé ou pelo MCP (`create_suggestion`).
- Administradores (`profiles.is_admin = true`) filtram, respondem e marcam sugestões como atendidas no painel admin do Perfil ou via MCP (`manage_suggestions`).
- Quando atendida, o autor recebe badge na aba Perfil, modal responsivo com nota de retorno e versão entregue, toast e notificação nativa do navegador (se permitida).

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck` passando
- [x] `npm test` passando (incluindo testes unitários de domínio, store, componentes e MCP)
- [x] `npm run build` e `npm run build:server` sem erros

### 📝 (23/12/2026) Automação de `changelogSnapshot.json` no Build e Guard de Schema Supabase no Release (Issue #139)

#### Arquitetura
```mermaid
graph TD
    A[CHANGELOG.md] -->|prebuild / prebuild:server| B[scripts/sync-changelog-snapshot.mjs]
    B --> C[src/domain/changelogSnapshot.json]
    C --> D[src/lib/appUpdates.ts -> MCP Edge/Node]
    E[src/domain/changelogParser.mjs] --> B
    E --> F[src/domain/changelog.ts -> vite.config.ts]
    G[scripts/verify-supabase-schema.mjs] -->|release.yml pré-E2E| H[(Supabase PostgREST)]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/domain/changelogParser.mjs` + `.d.mts` | Fonte única do parser Keep-a-Changelog (sem deps Node/DOM), compartilhada entre scripts Node, Vite e Edge/Browser |
| `src/domain/changelog.ts` | Re-exporta o parser compartilhado preservando assinaturas TypeScript |
| `scripts/sync-changelog-snapshot.mjs` | Regenera `src/domain/changelogSnapshot.json` a partir do `CHANGELOG.md` (modo idempotente + `--check`) |
| `scripts/verify-supabase-schema.mjs` | Valida no PostgREST remoto a presença das colunas/tabelas das migrations críticas (`items.urgente`, `profiles.last_seen_*_version`, `stock_incidents`, `beverage_items`) |
| `package.json` | Adiciona `sync:changelog`, `prebuild`, `prebuild:server` e `verify:schema` |
| `.github/workflows/release.yml` | Executa `npm run verify:schema` antes do `npm run e2e:ci` para impedir falso-positivo por fallback silencioso |
| `scripts/__tests__/sync-changelog-snapshot.test.ts` & `verify-supabase-schema.test.ts` | Cobertura unitária dos dois novos scripts |

#### Lógica de Decisão
```text
REGRA 1: Todo npm run build e npm run build:server executa prebuild/prebuild:server -> sync-changelog-snapshot.mjs antes de empacotar frontend e servidor MCP.
REGRA 2: release.yml falha em verify:schema (exit code 2) se qualquer tabela/coluna de migration recente estiver ausente no Supabase remoto.
```

#### Comportamento
- O servidor MCP (`get_context`, `get_app_updates`) passa a sempre empacotar as notas reais da versão recém-publicada pelo `semantic-release`, sem depender de edição manual em `changelogSnapshot.json`.
- A pipeline de release valida paridade do schema remoto antes de rodar os testes E2E.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck`
- [x] `npm test`
- [x] `npm run build` e `npm run build:server`
- [x] `npm run verify:schema` contra o Supabase de produção

### 📝 (23/12/2026) Novidades do App — Modal/Bottom Sheet Responsivo e Card Sobre o App (GH #122 / APE-2355)

#### Arquitetura
```mermaid
graph TD
    A[ComprasWebShell] --> B[useAppUpdatesStore]
    B --> C[localStorage fallback]
    B --> D[(public.profiles.last_seen_app_version)]
    A --> E[AppUpdatesModal - Bottom Sheet / Modal]
    F[ProfilePage - Sobre o App] --> B
    F --> E
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/stores/appUpdatesStore.ts` | Store Zustand com verificação de `profiles.last_seen_app_version`, fallback em `localStorage`, estado de erro/sincronização e reabertura manual |
| `src/utils/changelogText.tsx` | Helpers compartilhados `renderChangelogText` e `formatReleaseDate` |
| `src/components/AppUpdatesModal/AppUpdatesModal.tsx` | Bottom sheet em mobile (`modal-bottom`) e modal centralizado em tablet/desktop (`md:modal-middle`) com corpo rolável e rodapé fixo `Entendi` (`min-h-11`) |
| `src/ComprasWebShell.tsx` | Dispara `checkUnreadUpdates` após autenticação e renderiza `AppUpdatesModal` + `Toast` de confirmação |
| `src/pages/ProfilePage.tsx` | Atualiza card `Sobre o App` com badge `Atualizado`, destaque da release atual, histórico rolável e botão `Reabrir resumo da versão atual` |
| `src/stores/appUpdatesStore.test.ts` | Testes unitários de leitura/escrita em Supabase e fallback em `localStorage` |
| `src/components/AppUpdatesModal/AppUpdatesModal.test.tsx` | Testes do modal nos estados normal, loading, empty, erro de sincronização e fechamento |
| `src/pages/ProfilePage.test.tsx` | Teste do card `Sobre o App` e reabertura do modal |

#### Lógica de Decisão
```text
REGRA 1: Ao autenticar em ComprasWebShell, se localStorage já contém currentVersion, não exibe o modal; caso contrário consulta public.profiles.last_seen_app_version.
REGRA 2: Se remoto === currentVersion, sincroniza localStorage e mantém fechado; se diferente/nulo (ou erro com localStorage desatualizado), exibe AppUpdatesModal.
REGRA 3: Ao clicar em Entendi, grava imediatamente em localStorage e tenta atualizar public.profiles.last_seen_app_version; se falhar, mantém localmente e exibe banner de erro com Tentar novamente.
```

#### Comportamento
- Mobile (`< 768px`, incluindo `360×680` e `375×812`): bottom sheet com drag handle, corpo rolável e rodapé fixo (`sticky footer`) com botão `Entendi` (`min-h-11`).
- Tablet/Desktop (`>= 768px`): modal centralizado (`max-w-lg`) com scrim.
- `/profile`: card `Sobre o App` exibe versão atual, badge `Atualizado`, histórico rolável e botão `Reabrir resumo da versão atual`.

#### Checklist de Aceite
- [x] `npm run lint`, `npm run typecheck`, `npm test` e `npm run build` passando
- [x] Cobertura de testes para `appUpdatesStore`, `AppUpdatesModal` e `ProfilePage`

### 📝 (23/12/2026) Flag Urgente (/list) — Parser (!/urgente), ordenação, filtros e ShoppingListItem (GH #121 / APE-2354)

#### Arquitetura
```mermaid
graph TD
    A[quickShoppingParser.ts - ! / urgente] --> B[ShoppingListView.tsx - smart-draft-preview & Toggle]
    B --> C[ListPageNew.tsx - handleSmartAdd / handleToggleItemUrgent]
    C --> D[webData.ts - addListItem / toggleListItemUrgent]
    B --> E[Ordenacao URGENTES -> DEMAIS ITENS -> NO CARRINHO]
    E --> F[ShoppingListItem.tsx - border-l-error + Badge Urgente]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/domain/quickShoppingParser.ts` | Suporte ao prefixo `!` e palavra-chave `urgente` retornando `urgente: boolean` em `SmartShoppingDraft` |
| `src/lib/webData.ts` | Adicionado `toggleListItemUrgent(itemId, urgente)` |
| `src/pages/ListPageNew.tsx` | Mapeia `urgente`, envia `urgente` no `handleSmartAdd` e implementa `handleToggleItemUrgent` com update otimista e rollback |
| `src/features/inventory/components/shoppingListView/ShoppingListView.tsx` | Toggle `! Urgente` (`aria-pressed`, `min-h-11`), pílula `! Urgente` no `smart-draft-preview`, contador `· N urgente(s)`, chip `Urgentes (N)` com empty state e ordenação `URGENTES (N)` ➔ `DEMAIS ITENS` ➔ `NO CARRINHO (N)` |
| `src/features/inventory/components/shoppingListItem/ShoppingListItem.tsx` | Destaque `border-l-4 border-l-error bg-error/5`, `Badge variant="error"` `Urgente` (preservada no carrinho), toggle `!` na linha 1 (desktop e mobile quando já urgente) e botão `! Marcar como urgente` (`min-h-11`) na área expandida mobile |
| `src/domain/quickShoppingParser.test.ts` | Testes do atalho `!` e palavra-chave `urgente` |
| `src/features/inventory/components/shoppingListItem/ShoppingListItem.test.tsx` | Testes das variantes urgente pendente, urgente comprado e área expandida mobile |
| `src/features/inventory/components/shoppingListView/ShoppingListView.test.tsx` | Testes de ordenação, contador, filtro `Urgentes (N)`, empty state e preview do parser |

#### Lógica de Decisão
```text
REGRA 1: Prefixo "!" ou termo isolado "urgente" no input rápido ativa parsedDraft.urgente sem poluir o nome do item.
REGRA 2: Ordenação em /list sempre agrupa em URGENTES (N) -> DEMAIS ITENS -> NO CARRINHO (N); itens urgentes comprados descem mantendo a badge "Urgente" sem fundo vermelho intenso.
REGRA 3: No mobile (< sm), o botão "!" na linha 1 só aparece quando o item já é urgente; itens normais exibem "! Marcar como urgente" (min-h-11) na área expandida para preservar espaço do título.
```

#### Comportamento
- Usuário pode priorizar itens digitando `! Nome` / `Nome urgente` ou usando o botão `! Urgente`.
- Subtítulo exibe `· N urgente(s)` em `text-error font-semibold` e chip `Urgentes (N)` filtra apenas pendentes urgentes.

#### Checklist de Aceite
- [x] `npm run lint`, `npm run typecheck`, `npm test` e `npm run build` passando

### 📝 (23/12/2026) Novidades do App — Parser Edge-safe, profiles.last_seen_*_version e MCP (GH #122 / APE-2353)

#### Arquitetura
```mermaid
graph TD
    A[CHANGELOG.md] --> B[src/domain/changelog.ts - parseChangelogMarkdown]
    B --> C[vite.config.ts - __APP_CHANGELOG__]
    B --> D[src/domain/changelogSnapshot.json]
    D --> E[src/lib/appUpdates.ts]
    F[package.json] --> E
    E --> G[get_context.app_updates]
    E --> H[get_app_updates]
    I[mark_app_updates_seen] --> J[(public.profiles.last_seen_mcp_version)]
    G --> J
    H --> J
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/domain/changelog.ts` | Parser puro Edge-safe `parseChangelogMarkdown` extraído do `vite.config.ts` |
| `src/domain/changelogSnapshot.json` | Snapshot estático das últimas 20 releases para runtime Edge/Node |
| `src/lib/appUpdates.ts` | Helpers `getCurrentAppVersion`, `getRecentReleases` e `buildAppUpdatesPayload` com `assistant_hint` |
| `vite.config.ts` | Passa a consumir `parseChangelogMarkdown` de `src/domain/changelog.ts` |
| `supabase/migrations/20261223_01_profiles_last_seen_versions.sql` | Migration idempotente adicionando `last_seen_app_version` e `last_seen_mcp_version` em `public.profiles` preservando RLS |
| `src/mcp/tools/contextTools.ts` | Adiciona `app_updates` em `get_context` e registra `get_app_updates` e `mark_app_updates_seen` |
| `src/mcp/profiles.ts` | Registra `get_app_updates` e `mark_app_updates_seen` em `CORE_PROFILE_TOOLS` |
| `src/domain/changelog.test.ts` | Testes unitários do parser Edge-safe |
| `src/mcp/__tests__/appUpdates.test.ts` | Testes unitários de `get_context.app_updates`, `get_app_updates` e `mark_app_updates_seen` |

#### Lógica de Decisão
```text
REGRA 1: Controle de leitura independente por canal — last_seen_app_version (UI) e last_seen_mcp_version (MCP) em public.profiles.
REGRA 2: get_context e get_app_updates retornam has_unread_updates = (last_seen_mcp_version !== current_version) e assistant_hint apenas quando há pendência.
REGRA 3: Se a leitura de profiles.last_seen_mcp_version falhar em get_context, degrada graciosamente (last_seen_version: null) sem quebrar a descoberta de grupos/estoque.
```

#### Comportamento
- `get_context` e `get_app_updates` expõem `current_version`, `last_seen_version`, `has_unread_updates`, `recent_releases` e `assistant_hint` para que a IA do usuário comente as novidades de forma descontraída.
- `mark_app_updates_seen` exige escopo `write` e grava `last_seen_mcp_version` em `public.profiles`.

#### Checklist de Aceite
- [x] `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` e `npm run build:server` passando
- [x] `get_app_updates` e `mark_app_updates_seen` cobertos pelos contratos MCP e `CORE_PROFILE_TOOLS`

### 📝 (23/12/2026) Flag Urgente (/list) — Migration items.urgente, RPC finalize/refazer e MCP (GH #121 / APE-2352)

#### Arquitetura
```mermaid
graph TD
    A[public.items.urgente] --> B[rpc_finalize_shopping_list]
    A --> C[webData.ts fallback finishShoppingList]
    A --> D[duplicateShoppingListToActive - Refazer lista]
    A --> E[MCP get_shopping_list / add_item_to_list]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20261223_01_add_urgente_to_items.sql` | Migration idempotente que adiciona `urgente boolean NOT NULL DEFAULT false` em `public.items` e atualiza `public.rpc_finalize_shopping_list` para preservar `urgente` em itens pendentes (`comprado = false`). |
| `src/features/inventory/types.ts` | Adiciona `urgente?: boolean` em `InventoryShoppingListItem`. |
| `src/lib/webData.ts` | Inclui `urgente` em `ItemRecord`, `AddListItemInput`, `loadListItems`, `addListItem`, preserva `urgente` no fallback de `finishShoppingList` e força `urgente: false` em `duplicateShoppingListToActive` (Refazer lista). |
| `src/mcp/tools/list.ts` | Retorna `urgente` em `get_shopping_list` e aceita `urgente?: boolean` (default `false`) em `add_item_to_list`. |
| `src/lib/webData.test.ts` | Testes unitários de preservação de `urgente` no fallback de `finishShoppingList` e reset para `false` em `duplicateShoppingListToActive`. |
| `src/mcp/__tests__/context-search-pacote2.test.ts` | Testes unitários de `get_shopping_list` (retorno de `urgente`) e `add_item_to_list` (`urgente` explícito e default `false`). |

#### Lógica de Decisão
```text
1. Finalização de compra (rpc_finalize_shopping_list e fallback finishShoppingList):
   - Itens com comprado = false são movidos para a próxima lista ativa preservando coalesce(urgente, false).
2. Refazer lista (duplicateShoppingListToActive):
   - Itens copiados de uma lista fechada para a nova lista ativa sempre iniciam com urgente = false.
3. MCP list tools:
   - get_shopping_list seleciona e retorna a coluna urgente.
   - add_item_to_list aceita urgente?: boolean com default false.
```

#### Comportamento
- Itens pendentes marcados como urgentes mantêm a flag `urgente = true` ao finalizar a lista atual.
- Ao refazer uma lista fechada, todos os itens copiados voltam com `urgente = false`.
- Agentes MCP conseguem consultar `urgente` via `get_shopping_list` e criar itens urgentes via `add_item_to_list`.

#### Checklist de Aceite
- [x] Migration idempotente `20261223_01_add_urgente_to_items.sql` criada (aplicação remota no Supabase pendente por ausência de conexão MCP autenticada no ambiente).
- [x] `rpc_finalize_shopping_list` e fallback em `src/lib/webData.ts` preservam `urgente`; "Refazer lista" reseta `urgente = false`.
- [x] `get_shopping_list` retorna `urgente` e `add_item_to_list` aceita `urgente?: boolean`.
- [x] `npm run lint`, `npm run typecheck`, `npm test` e `npm run build` verdes.

### 📝 (22/12/2026) Aba Perdas e Incidentes na HistoryPage, Resumo Mensal e ConsumptionHistoryDrawer (GH #115 / APE-2338)

#### Arquitetura
```mermaid
graph TD
    A[HistoryPage] --> B[Aba Compras]
    A --> C[LossesIncidentsTab]
    C --> D[computeMonthlyLossSummary]
    C --> E[getStockIncidents / getStockIncidentDetails]
    C --> F[RegisterLossDrawer - modo vincular]
    G[ConsumptionHistoryDrawer] --> H[Exclusão explícita de perda/descarte da média]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/pages/HistoryPage.tsx` | Abas `Compras (N)` e `Perdas e Incidentes (N)` com suporte a `?tab=losses` |
| `src/features/inventory/components/loss/LossesIncidentsTab.tsx` | Card `Resumo Mensal (Compras vs. Perdas)`, cards expansíveis de incidentes, ações `+ Adicionar mais itens` e `Repor na lista`, além dos estados Loading, Error e Empty |
| `src/features/inventory/components/loss/RegisterLossDrawer.tsx` | Props opcionais `initialMode` e `initialIncidentId` para reuso ao vincular novos itens a um incidente existente |
| `src/features/inventory/components/consumptionHistory/ConsumptionHistoryDrawer.tsx` | Exclusão de `perda`/`descarte` do consumo total e médias (diária/semanal/mensal), nota informativa e badge `Perda · Não é consumo` com referência ao incidente e prejuízo |
| `src/domain/lossCalculation.ts` | Helper `computeMonthlyLossSummary` separando perdas evitáveis (`vencimento`/`armazenamento`) de incidentes (`praga`/`energia`/`acidente`/`outro`) |
| `src/lib/webData.ts` | Joins `stock_incidents(titulo, categoria)` em `getStockMovements` e `stock_items(nome)` em `getStockIncidentDetails` |

#### Lógica de Decisão
```text
REGRA 1: ConsumptionHistoryDrawer considera apenas saida/consumo_auto/consumo nas médias; perda e descarte são explicitamente excluídos e destacados com badge próprio.
REGRA 2: Resumo Mensal separa perdas evitáveis (vencimento, armazenamento) de incidentes (praga, energia, acidente, outro) e exibe proporção em barra segmentada sobre o total comprado no mês.
REGRA 3: Cards de incidentes carregam detalhes sob demanda (getStockIncidentDetails) e permitem anexar novos itens via RegisterLossDrawer ou repor os itens perdidos na Lista de Compras ativa.
```

#### Comportamento
- Usuário alterna entre `Compras` e `Perdas e Incidentes` na `HistoryPage`, visualizando o resumo mensal e expandindo cada incidente para ver itens afetados e repor na lista.
- `ConsumptionHistoryDrawer` exibe banner `Perdas e descartes não entram na média.` e destaca movimentos de perda/descarte com vínculo ao incidente.

#### Checklist de Aceite
- [x] Lint, typecheck, testes unitários e build de produção passando
- [x] `data-testid` em todos os elementos interativos
- [x] Documentação atualizada em `AI_KNOWLEDGE_BASE.md` e `docs/ai/`

### 📝 (22/12/2026) Fluxos de UI para Registro de Perdas, Descartes e Incidentes (GH #115 / APE-2337)

#### Arquitetura
```mermaid
graph TD
    A[StockView Bulk Mode] --> B[RegisterLossDrawer]
    C[StockItemDetailsPage] --> B
    B --> D[useStockStore.registerLoss]
    D --> E[RPC rpc_register_stock_loss]
    F[FreezerPage / FreezerItemCard] --> G[FreezerDiscardDrawer]
    G --> H[createStockIncident / incident_id]
    G --> I[useFreezerStore.discardItem]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/domain/lossCalculation.ts` | Chips de motivo/categoria, cálculo estimado FIFO ao vivo em `R$` e helpers de formatação |
| `src/features/inventory/components/loss/RegisterLossDrawer.tsx` | Drawer reutilizável com modo `Novo incidente` / `Vincular a recente`, steppers de perda total/parcial, cálculo FIFO ao vivo e toggle individual de lista de compras |
| `src/features/inventory/components/stockView/StockView.tsx` | Barra Bulk Mode em 2 linhas no mobile com botão `Registrar perda` e integração com `RegisterLossDrawer` |
| `src/pages/StockPageNew.tsx` | Toast de confirmação com prejuízo estimado e contagem de itens enviados à Lista de Compras |
| `src/pages/StockItemDetailsPage.tsx` | Botão secundário `Registrar perda / descarte`, badge `Perdas excluídas da média` e destaque visual de movimentos `perda`/`descarte` |
| `src/features/freezer/components/FreezerDiscardDrawer.tsx` | Sheet de descarte no Freezer com opções avulso, incidente existente ou novo incidente + envio opcional à Lista |
| `src/pages/FreezerPage.tsx`, `src/features/freezer/components/FreezerItemCard.tsx`, `src/stores/freezerStore.ts`, `src/services/freezerService.ts`, `src/domain/freezerRules.ts` | Suporte a `incident_id` e `observacoes` no descarte de itens do Freezer |
| `src/stores/stockStore.ts`, `src/lib/webData.ts` | Action `registerLoss` e consulta em lote `getActiveStockLotsByStockItems` |

#### Lógica de Decisão
```text
REGRA 1: Bulk Mode e Detalhes do Item reutilizam RegisterLossDrawer, iniciando com perda total (zerar saldo) e permitindo ajuste parcial com prévia FIFO ao vivo.
REGRA 2: Categoria 'Vencido' ou 'Estragou' registra movimentos com tipo 'descarte'; demais categorias registram 'perda'.
REGRA 3: Descartar no Freezer abre FreezerDiscardDrawer permitindo descarte avulso, vínculo a incidente existente ou criação de novo incidente antes de atualizar freezer_items.incident_id.
```

#### Comportamento
- Permite registrar perdas em massa ou individuais no estoque com cálculo FIFO ao vivo, data retroativa, vínculo a incidente recente e reposição seletiva na Lista de Compras.
- Permite descartar itens do freezer vinculando opcionalmente a um incidente e enviando para a Lista de Compras.

#### Checklist de Aceite
- [x] Lint, typecheck, testes unitários e build de produção passando
- [x] `data-testid` em todos os elementos interativos

### 📝 (22/12/2026) Tools MCP `register_stock_incident`, `list_stock_incidents` e `incident_id` (GH #115 / APE-2336)

#### Arquitetura
```mermaid
graph TD
    A[Estoquitos / MCP] --> B[register_stock_incident / consume_stock_item + incident_id]
    B --> C[RPC rpc_register_stock_loss]
    A --> D[list_stock_incidents]
    D --> E[stock_incidents + stock_movements]
    A --> F[update_freezer_item_status + incident_id]
    F --> G[freezer_items.incident_id]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/mcp/tools/stock.ts` | Novas tools `register_stock_incident` e `list_stock_incidents`; suporte a `incident_id` e mapeamento `vencido -> descarte` em `consume_stock_item` |
| `src/mcp/tools/freezer.ts` | Suporte a `incident_id` opcional em `update_freezer_item_status` com validação de grupo em `stock_incidents` |
| `src/mcp/profiles.ts` | Registro de `register_stock_incident` (`core`) e `list_stock_incidents` (`analytics`) |
| `src/mcp/__tests__/*.test.ts` e `src/mcp/tools/freezer.test.ts` | Testes de contrato (29 tools) e testes unitários de incidentes e constraints |

#### Lógica de Decisão
```text
REGRA 1: register_stock_incident consolida itens, resolve consumir_tudo contra o saldo atual e delega atomicamente para rpc_register_stock_loss.
REGRA 2: consume_stock_item mapeia 'vencido' -> 'descarte' (aderente ao CHECK de stock_movements) e, quando recebe incident_id, delega para rpc_register_stock_loss.
REGRA 3: update_freezer_item_status valida pertencimento do incident_id ao grupo antes de atualizar freezer_items.
```

#### Comportamento
- Permite registrar perdas em massa e descartes via MCP com suporte a `consumir_tudo` e reposição opcional na lista de compras.
- Permite listar incidentes por período/categoria e inspecionar movimentos vinculados.

#### Checklist de Aceite
- [x] Lint, typecheck, testes unitários/contrato e builds (`build` e `build:server`) passando

### 📝 (22/12/2026) Tabela `stock_incidents`, Constraints, RPC `rpc_register_stock_loss` e Domínio (GH #115 / APE-2335)

#### Arquitetura
```mermaid
graph TD
    A[webData.ts / registerStockLoss] --> B[RPC rpc_register_stock_loss]
    B --> C[stock_incidents]
    B --> D[stock_lots FIFO]
    B --> E[stock_movements tipo perda/descarte]
    B --> F[stock_items limpa validade se 0]
    B --> G[shopping_lists / items sem duplicar]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20261222_01_stock_incidents_and_loss_rpc.sql` | Tabela `stock_incidents` com RLS, CHECK constraints em `stock_movements`, `incident_id` em `stock_movements` e `freezer_items`, update em `rpc_get_stock_as_of` e RPC `rpc_register_stock_loss` |
| `src/lib/webData.ts` | Tipos `StockIncidentRecord`, `RegisterStockLossInput/Result` e funções `registerStockLoss`, `getStockIncidents`, `getStockIncidentMovements` |
| `src/lib/webData.test.ts` | Testes unitários de validação, chamada RPC e consultas de incidentes/movimentos |
| `docs/ai/04_RPC_CONTRACTS.md` | Contrato da RPC `rpc_register_stock_loss` e atualização de `rpc_get_stock_as_of` |
| `docs/ai/05_DATABASE_MAP.md` | Mapeamento de `stock_incidents` e colunas `incident_id` |

#### Lógica de Decisão
```text
REGRA 1: Perdas e descartes gravam stock_movements com tipo IN ('perda', 'descarte') e origem = 'loss_incident', sem inflar consumo.
REGRA 2: rpc_register_stock_loss abate lotes FIFO, soma custo_unitario * qty em stock_incidents.custo_total_estimado e limpa validade se saldo zerar.
REGRA 3: rpc_get_stock_as_of subtrai 'perda' e 'descarte' na reconstrução temporal.
```

#### Comportamento
- Permite registrar perdas individuais ou incidentes em massa (ex.: queda de energia) criando um incidente ou anexando a um `incident_id` existente.
- Opcionalmente adiciona itens perdidos à lista de compras ativa sem duplicar nomes já presentes.

#### Checklist de Aceite
- [x] Migration idempotente aplicada e verificada no Supabase
- [x] Lint, typecheck, testes unitários e build passando

### 📝 (20/12/2026) Fundação de Bebidas (`beverage_items`), Domínio e Tools MCP da Adega (Issues #112 / #113)

#### Arquitetura
```mermaid
graph TD
    A["Cliente MCP -> /api/mcp (profile core/full)"] --> B["src/mcp/tools/beverages.ts (6 tools)"]
    A --> C["src/mcp/tools/contextTools.ts (get_context + bebidas enums)"]
    B --> D["src/domain/beverageRules.ts (24 tipos, doses 50ml, alertas)"]
    B --> E["Supabase: public.beverage_items (RLS group_id)"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20261220_02_create_beverage_items.sql` | Tabela `public.beverage_items` com RLS por `group_id`, 24 tipos, `teor_alcoolico` (`0..100`), `volume_ml`, `volume_restante_ml`, `dose_padrao_ml` (50 ml), validade (`data_validade` + `validade_nao_aplica`), estado térmico e abertura |
| `src/domain/beverageRules.ts` + `src/domain/beverageRules.test.ts` | Presets dos 24 tipos (alcoólicos e não alcoólicos), cálculo de consumo em doses (`50 ml`), abertura automática, troca de garrafa e alertas |
| `src/mcp/tools/beverages.ts` + `src/mcp/tools/beverages.test.ts` | 6 tools MCP: `list_beverage_items`, `add_beverage_item`, `update_beverage_item`, `open_beverage_item`, `consume_beverage_item`, `get_beverage_alerts` |
| `api/mcp.ts`, `src/mcp/profiles.ts`, `src/mcp/tools/contextTools.ts`, `src/mcp/tools/stock.ts` | Registro das 6 tools (total 33, `core` 21), exposição de `bebidas` em `get_context` e nota de roteamento em `consume_stock_item` |
| `src/mcp/__tests__/contract-pacote1.test.ts`, `profiles-structured-pacote3.test.ts` | Atualização dos testes de contrato e perfis para 33 tools |
| `docs/adr/0003-modulo-adega-bebidas.md`, `docs/adr/README.md`, `docs/ai/feature-adega.md` | ADR 0003 e especificação técnica completa do módulo Adega / entidade `beverage` |

#### Lógica de Decisão
```text
REGRA 1: Na UI a seção chama-se "Adega" (/adega), enquanto no banco, domínio e MCP a entidade é "beverage" (public.beverage_items).
REGRA 2: Consumo padrão ocorre em doses de 50 ml (dose_padrao_ml), suportando também volume_ml customizado ou unidades inteiras; consumir de uma garrafa fechada abre automaticamente e zerar o frasco avança para a próxima unidade ou marca como consumida.
REGRA 3: list_beverage_items busca case/accent-insensitive em nome, marca, tipo_bebida (slug + label PT-BR) e tags, garantindo encontrar garrafas por tipo (ex: "tequila" encontra "José Cuervo Ouro").
```

#### Comportamento
- Assistentes MCP (Muse, Claude, Kraken) podem listar, cadastrar, abrir, consumir por doses/ml/unidades e consultar alertas de bebidas alcoólicas (com `% ABV`) e não alcoólicas.
- `nao_alcoolica` rejeita `teor_alcoolico > 0.5%` tanto na validação MCP quanto na constraint do PostgreSQL.
- `data_validade` funciona em conjunto com `validade_nao_aplica` (para destilados puros) e prazo pós-abertura opcional.

#### Checklist de Aceite
- [x] `npm run lint` (0 erros)
- [x] `npm run typecheck` (0 erros)
- [x] `npm test` (54 arquivos / 442 testes passando)
- [x] `npm run build` sem erros


### 📝 (20/12/2026) Diretriz de Fluxo de Entrada nas Tools MCP — Compra via Lista vs. Estoque Direto (Issue #110)

#### Arquitetura
```mermaid
graph TD
    A[Agente MCP / Estoquito] -->|Compra nova ou recente esquecida| B[add_item_to_list -> mark_item_as_bought -> finalize_shopping_list]
    A -->|Item antigo na despensa / sem preço / presente| C[add_stock_item]
    B --> D[shopping_lists + price_history + stock_lots + stock_items]
    C --> E[stock_items + stock_movements]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/mcp/tools/stock.ts` | Descrição explícita `Use quando / Não use quando` em `add_stock_item` e campo `origem` |
| `src/mcp/tools/list.ts` | Descrições explícitas do fluxo de compra em `add_item_to_list`, `mark_item_as_bought` e `finalize_shopping_list` |
| `src/mcp/__tests__/contract-pacote1.test.ts` | Teste de contrato garantindo a presença das diretrizes de fluxo nas descrições MCP |

#### Lógica de Decisão
```text
REGRA A: Compra nova ou compra recente que faltou lançar -> add_item_to_list -> mark_item_as_bought -> finalize_shopping_list.
REGRA B: Item antigo já na despensa, sem preço conhecido, presente ou doação -> add_stock_item (origem: 'estoque_inicial' ou 'cadastro_manual').
```

#### Comportamento
- Agentes MCP passam a receber instrução explícita sobre quando usar o fluxo completo de Lista de Compras (preservando gastos, histórico de preços e lotes FIFO) versus cadastro direto em estoque (sem criar compra falsa na data atual).

#### Checklist de Aceite
- [x] Lint passando
- [x] Typecheck passando
- [x] Testes passando
- [x] Build frontend e build server sem erros

### 📝 (20/12/2026) Correção de CHECK constraints em `stock_movements`, Logging Estruturado e Heap 512MB (Issue #108)

#### Arquitetura
```mermaid
graph TD
    A[MCP Tools / server/index.ts] --> B[src/lib/serverLogger.ts]
    B --> C[stdout JSON -> VictoriaLogs]
    B --> D[Sink Node.js -> logs/meuestoque-errors.jsonl]
    D --> E[Paperclip Routine: Kraken Watchtower]
    C --> E
    E --> F[GitHub Issues + Paperclip]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20261220_01_fix_stock_movements_check_constraints.sql` | Atualiza `stock_movements_tipo_check` (`+ 'estoque_inicial', 'consumo'`) e `stock_movements_origem_check` (`+ 'initial_stock', 'manual_entry', 'merge'`) |
| `src/lib/serverLogger.ts` | Logger estruturado Edge-safe com `fingerprint` determinístico e sink plugável |
| `src/lib/__tests__/serverLogger.test.ts` | Testes unitários do logger estruturado e extração de erros Supabase |
| `src/mcp/responses.ts` | Substitui `console.error` livre por `logServerError` em `mcpDatabaseErrorResult` |
| `api/mcp.ts` | Usa `logServerError` nas falhas 500 de autenticação MCP |
| `server/index.ts` | Registra sink JSONL rotativo (`logs/meuestoque-errors.jsonl`), captura 5xx, `unhandledRejection` e `uncaughtException` |
| `docker-compose.yml` / `package.json` | Aumenta container para `memory: 768M` e Node heap para `--max-old-space-size=512` |

#### Lógica de Decisão
```text
REGRA 1: stock_movements deve aceitar tipo IN ('entrada','saida','ajuste','consumo','consumo_auto','ajuste_validade_bulk','estoque_inicial')
         e origem IN ('list_finalize','quick_consume','import','adjustment','initial_stock','manual_entry','merge').
REGRA 2: Todo erro MCP/HTTP 5xx/fatal emite JSON estruturado em stdout + grava em logs/meuestoque-errors.jsonl (rotativo 5MB x 3) com fingerprint de baixa cardinalidade.
REGRA 3: Container Node 22 roda com memory: 768M e --max-old-space-size=512 para evitar OOM no heap padrão de 256MB.
```

#### Comportamento
- `add_stock_item` (estoque inicial e entrada manual) e `merge_stock_items` passam a gravar o histórico em `stock_movements` sem violação de constraint `23514`.
- Todos os erros de banco MCP e erros 5xx/exceções do servidor são logados em JSON estruturado no stdout e persistidos em `logs/meuestoque-errors.jsonl` para leitura periódica pela rotina do Paperclip (`Kraken Watchtower`).
- O container `meuestoque` opera com 512 MB de heap V8 e 768 MB de limite cgroup.

#### Checklist de Aceite
- [x] Lint passando
- [x] Typecheck passando
- [x] Testes passando
- [x] Build frontend e build server sem erros

### 📝 (09/12/2026) Fix/UX: Polimento visual por tela — Lista, Congelados, Histórico, Login, Grupo e Perfil (Issue #94 — PR #97)

#### Arquitetura
```mermaid
graph TD
    A["ShoppingListView"] -->|"header limpo + menu Mais + pills sob demanda"| B["Mais itens acima da dobra"]
    C["FreezerItemCard"] -->|"h-full + mt-auto + line-clamp-2"| D["Cards alinhados no desktop + Descartar WCAG"]
    E["HistoryPage"] -->|"formatIsoDatePtBr / formatDateTimePtBr"| F["Data DD/MM/YYYY + edicao colapsavel"]
    G["LoginPage / RegisterPage / GroupPage / ProfilePage"] --> H["Auth centralizado + links no card + useAppMode unificado"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/utils/formatters.ts` + `src/utils/stockStatus.test.ts` | Adicionados `formatIsoDatePtBr` (`DD/MM/YYYY`) e `formatDateTimePtBr` (`DD/MM/YYYY, HH:mm`) com testes |
| `src/index.css` | `.card.form` com `padding: 16px 0` para eliminar padding lateral duplo com `CardBody` (`px-6`) |
| `ShoppingListView.tsx`, `ShoppingListItem.tsx` | Cabeçalho sem truncamento (`A6`), 1 ação destaque (`Escanear Nota`) + `Lista inteligente` + menu `Mais` no mobile, input rápido + `Adicionar` lado a lado em `sm+`, pills do parser ocultos quando input vazio, `<CameraOutlined />` e `<InboxOutlined />` no lugar de `📸`/`📦`, wrapper `max-w-6xl`, dock `Finalizar compra` com resumo do carrinho no desktop, `<select>` de unidade `min-w-[5.25rem] pl-2 pr-7` (sem corte em `PCT`), subtotal desktop com alto contraste (`text-base-content/85`) |
| `FreezerItemCard.tsx`, `FreezerPage.tsx` | `h-full flex flex-col` + `mt-auto`, `line-clamp-2` nos títulos, botão `Descartar` com contraste WCAG (`bg-warning/15 text-base-content`), `Pronto` → `Descongelado`, `Lista` → `+ Lista`, tooltips `Descartar` vs `Excluir`, KPIs clicáveis |
| `HistoryPage.tsx` | `CardBody` com `py-5` e borda/respiro por compra, título `Compra de DD/MM/YYYY` + subtítulo `Registrada em DD/MM/YYYY, HH:mm`, edição de data colapsável atrás de `Alterar data`, microcopy contextual (`Refazer lista`, `Excluir compra`), `Voltar` com `<ArrowLeftOutlined />` |
| `LoginPage.tsx`, `RegisterPage.tsx` | Auth centralizado verticalmente, subtítulo contextual no cadastro, link `Criar conta`/`Entrar` dentro do card, toggle mostrar/ocultar senha, remoção do título `Meu Estoque` duplicado no login |
| `GroupPage.tsx`, `ProfilePage.tsx` | `CardBody` com padding vertical (`py-5` / `py-2 space-y-3`) e itens de grupo em caixas com borda, remoção de legendas redundantes (`Tema salvo:` / `Tamanho salvo:`), código único em `Badge` + feedback `Código copiado!`, `Ir para a lista` primário, `Sair do grupo` em vermelho (`btn-outline btn-error`), `appTitle` alinhado a `useAppMode()` e `Voltar` com `<ArrowLeftOutlined />` |
| `PriceAlarmsDrawer.tsx`, `StockView.tsx`, `ThemeSelector.tsx` | Sino e nome do alarme em linha fixa (`min-w-0` + `truncate`) com badges na linha de baixo; pluralização e remoção de `backdrop-blur` em `StockView`; `ThemeSwatches` com `backgroundColor`/`borderColor` explícitos por tema |

#### Lógica de Decisão
```text
REGRA: Pills de preview do parser so aparecem enquanto o usuario digita (smartInput.trim().length > 0).
REGRA: Acoes destrutivas (Sair da conta, Sair do grupo, Excluir compra) usam variante de erro semantica (text-error / btn-error).
REGRA: ProfilePage deriva appTitle de useAppMode() para manter consistencia com Navbar e document.title.
```

#### Comportamento
- Mais itens da Lista visíveis antes do scroll no Galaxy S24 Ultra e `375px`, sem truncamento do resumo no desktop/tablet.
- Cards de Congelados com títulos legíveis, botão `Descartar` com alto contraste e rodapé alinhado em 3 colunas.
- Histórico padronizado em `DD/MM/YYYY` e mais compacto com edição de data sob demanda.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck`
- [x] `npm test`
- [x] `npm run build`
- [x] Validação visual Browserless (`375`, `412`, `768`, `1440`)

### 📝 (09/12/2026) Fix/UI: Temas, contraste WCAG, navegação responsiva e touch targets (Issue #94 — PR #96)

#### Arquitetura
```mermaid
graph TD
    A["lib/theme.ts (DEFAULT_THEME unico)"] --> B["usePreferences.ts"]
    A --> C["ThemeSelector.tsx (busca + swatches + grupos + X)"]
    D["hooks/useIsDesktop.ts"] --> E["ComprasWebShell.tsx"]
    E -->|">= 1024px"| F["Navbar center nav (desktop)"]
    E -->|"< 1024px"| G["Bottom bar simetrica 4x icone+rotulo"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/index.css` | `purplewind` com `default: false` (alinhado a `DEFAULT_THEME = "light"`), escopo `:root:not([data-theme])` no bloco WCAG e font-stack nativa (`system-ui`) |
| `src/lib/theme.ts`, `src/hooks/usePreferences.ts` | Fonte única da verdade para `DEFAULT_THEME`, `getStoredTheme` e `applyTheme` com evento `meuestoque:theme-change` |
| `src/components/ExternalLink/ExternalLink.tsx` | Contraste WCAG AA/AAA (`text-base-content underline`) em todos os 33 temas |
| `src/components/ThemeSelector/ThemeSelector.tsx` | Seletor com tema ativo + 4 swatches + chevron; drawer `z-50` com cabeçalho + `✕`, busca, grupos (`Recomendados`, `Claros`, `Escuros`), 4 swatches por tema e `safe-area` |
| `src/hooks/useIsDesktop.ts`, `src/components/Navbar/Navbar.tsx`, `src/ComprasWebShell.tsx` | Bottom bar mobile simétrica (4 ícones + 4 rótulos + badge no ícone sem desalinhar texto, `text-base-content` de alto contraste) e navegação Desktop integrada ao `Navbar` com `data-testid` único |
| `ShoppingListView.tsx`, `StockView.tsx`, `FreezerPage.tsx`, `ProfilePage.tsx` | Remoção de `Alarmes` duplicado, `lg:bottom-0` em `Finalizar compra`, contraste em `Configurações` e KPI `Descongelando`, chips com borda e touch targets `min-h-11` no mobile |

#### Lógica de Decisão
```text
REGRA: useIsDesktop() garante que apenas um <nav> (desktop header OU mobile bottom bar) exista no DOM por vez, mantendo data-testid="nav-*" unico para testes E2E.
REGRA: Estados ativos e links usam text-base-content sobre superficie com acento sutil (bg-primary/15), evitando falhas WCAG em temas pasteis/escuros.
```

#### Comportamento
- `DEFAULT_THEME` unificado em `light`, sem vazar overrides WCAG para `dark`/`purplewind`.
- Drawer de temas fica acima da bottom bar, permite buscar, visualizar paletas e fechar explicitamente.
- Desktop (`>= 1024px`) exibe navegação horizontal no `Navbar`; mobile exibe bottom bar simétrica com 4 abas alinhadas.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck`
- [x] `npm test`
- [x] `npm run build`

### 📝 (09/12/2026) Fix/UX: Correções P0, acessibilidade base e integridade de dados (Issue #94 — PR #95)

#### Arquitetura
```mermaid
graph TD
    A["Modal / Drawer"] -->|"ref-count"| B["utils/bodyScrollLock.ts"]
    C["ComprasWebShell / StockView / CategorySection / ProductCard"] --> D["utils/stockStatus.ts (fonte unica)"]
    E["ShoppingListView"] --> F["domain/quickShoppingParser.ts (pt-BR + R$)"]
    G["ProfilePage changelog"] --> H["utils/inlineMarkdown.ts (sem innerHTML)"]
    I["loadMembers"] -->|"fallback userIds"| J["profiles + migration trigger/backfill"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/utils/bodyScrollLock.ts` | Lock de scroll com ref-count preservando `overflow` anterior entre `Modal` e `Drawer` |
| `src/utils/stockStatus.ts` + `stockStatus.test.ts` | Regras únicas (`isStockOut`, `isStockLow` `< minStock`, `getStockProgressColor` com `bg-success` alcançável, `countStockAlerts` sem dupla contagem, `isStockExpiring`) |
| `src/utils/formatters.ts` | `formatBrl` e `formatDecimalPtBr` via `Intl.NumberFormat("pt-BR")` |
| `src/utils/inlineMarkdown.ts` | Parser seguro (`**negrito**`, `` `code` ``, `[label](url)`) em tokens React sem `innerHTML` |
| `src/domain/quickShoppingParser.ts` + `quickShoppingParser.test.ts` | Parser de item rápido preservando vírgula decimal pt-BR (`Arroz 5kg R$ 28,90`, `Banana, 1,5, 6,90`, `Leite, 2x1L, 11,90`) |
| `src/components/Drawer/Drawer.tsx` + `Drawer.test.tsx` | Botão `✕` obrigatório, `role="dialog"`, `aria-modal`, focus trap, retorno de foco, remoção de `width: 100vw` e `scrollbar-hide`, ref-count scroll lock |
| `src/components/Modal/Modal.tsx` + `Modal.test.tsx` | Ref-count scroll lock + remoção de `scrollbar-hide` + testes cobrindo `dialog.close()` e interação com `Drawer` |
| `src/components/Toast/Toast.tsx` + `Toast.test.tsx` | Posição abaixo do header (`top-16`), `max-w-md`, `role="status"`/`alert`, botão `✕` para dispensar |
| `src/components/Input/Input.tsx` | Associação `<label htmlFor>` via `useId()`, `aria-invalid` e `aria-describedby` |
| `src/components/Footer/Footer.tsx`, `Navbar/Navbar.tsx`, `Scanner/NfceScannerModal.tsx` | Espaço em `"❤️ por"`, `<span>` não-clicável no título do Navbar, botão `✕` e CTA `Carregar` no fallback `!canUseCamera` |
| `src/main.tsx` | `<Analytics />` condicionado ao ambiente Vercel (`VITE_ENABLE_VERCEL_ANALYTICS` / `.vercel.app`) |
| `src/index.css`, `GroupPage.tsx`, `StockItemDetailsPage.tsx` | Remoção definitiva de `.tabs` e `.grid` legados e da `<nav className="tabs">` duplicada; `mb-4` no header |
| `src/pages/LoginPage.tsx`, `SessionBootstrap.tsx` | Eliminação da corrida pós-login (`/group` → `/list`) adiando `setUser()` até restaurar o grupo |
| `src/lib/webData.ts`, `supabase/migrations/20261209_01_profiles_auto_create_and_backfill.sql` | `loadMembers` iterando por `userIds` com fallback + migration idempotente com trigger `on_auth_user_created_profile` e backfill |
| `src/pages/ProfilePage.tsx`, `ThemeSelector.tsx`, `McpKeysSection.tsx`, `usePreferences.ts` | Changelog parseado com `break-words`, `storedTheme` reativo, feedback `Código copiado!`, `Sair da conta` em card `Conta` (`btn-outline btn-error`), badge `Ativo` em `Trocar grupo`, `z-50` no drawer de temas, checkbox quadrado visível, `"Extra pequeno"` |
| `src/features/inventory/**`, `ComprasWebShell.tsx`, `StockPageNew.tsx`, `HistoryPage.tsx`, `TendaPriceDrawer.tsx`, `PriceAlarmsDrawer.tsx`, `priceAlarmStore.ts` | Linha única nome + lápis e subtotal mobile na Lista, remoção de `backdrop-blur`, filtro `Vencendo`, `Consumir -1` desabilitado zerado + fix long-press touch, `BarChartOutlined`/`SyncOutlined`, FAB `md:hidden`, `aria-current="page"`, toast compacto de alarmes, `formatBrl`, CEP via `VITE_DEFAULT_TENDA_CEP` com `<label>` |

#### Lógica de Decisão
```text
REGRA: isStockLow(qty, min) e isStockOut(qty) sao mutuamente exclusivos (qty > 0 && min > 0 && qty < min vs qty <= 0) para impedir dupla contagem.
REGRA: Modal e Drawer usam bodyScrollLock ref-counted; overlays montados fechados nunca alteram document.body.style.overflow.
REGRA: Parser de item rapido preserva virgula decimal diretamente entre digitos (ex: 28,90 / 1,5) e aceita R$ natural.
REGRA: Analytics da Vercel so e montado em runtime Vercel para evitar pageerror em self-hosting.
```

#### Comportamento
- Drawers e toasts agora sempre possuem saída explícita (`✕`) e não bloqueiam o header ou o foco por teclado.
- Contagens e barras de progresso do estoque refletem o estado real (verde em `>= minStock`, amarelo abaixo, vermelho zerado).
- Login com grupo ativo navega direto para `/list` sem piscar em `/group`.
- `/profile` exibe membros mesmo sem linha prévia em `profiles`, renderiza changelog sem Markdown cru nem corte lateral e separa `Sair da conta` em seção própria.

#### Checklist de Aceite
- [x] `npm run lint` e `npm run typecheck`
- [x] `npm test` (suíte completa incluindo novos testes)
- [x] `npm run build`

### 📝 (08/12/2026) Fix/UI: CSS legado em @layer, scroll do Modal, safe-area e títulos (Issue #94 — Fase 2)

#### Arquitetura
```mermaid
graph TD
    A["src/index.css (legado v0)"] -->|"@layer base / components"| B["Tailwind utilities + daisyUI (camada utilities)"]
    B --> C["grid-cols-*, flex, pb-* voltam a valer"]
    D["Modal.tsx"] -->|"cleanup do efeito + evento close"| E["document.body.style.overflow liberado"]
    F["ComprasWebShell / FAB / barra Finalizar"] -->|"env(safe-area-inset-bottom) + viewport-fit=cover"| G["Barra inferior acima do gesto do sistema"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/index.css` | Regras legadas movidas para `@layer base`/`@layer components`; removidos `width:100vw`, cores fixas (`white`, `#e5e0d8`, `rgba(42,42,42,.72)`) e classes mortas (`.error`, `.total`, `.hint`, `.two-cols`, `.modal-header`, `.modal-backdrop`, `.modal-card`, `.category-grid`, `.row`). Temas e bloco WCAG intocados (Fase 3). |
| `src/components/Modal/Modal.tsx` + `Modal.test.tsx` | Bloqueio de scroll com cleanup; `close` nativo (ESC/voltar do Android) libera o body. 3 testes novos. |
| `src/ComprasWebShell.tsx`, `StockPageNew.tsx`, `ShoppingListView.tsx`, `index.html` | Safe-area inferior; `pb` do shell só quando a barra existe; `viewport-fit=cover`; `lang="pt-BR"`. |
| `ListPageNew.tsx`, `StockPageNew.tsx`, `FreezerPage.tsx` | Removido `min-h-screen` aninhado no shell. |
| `NotFoundPage.tsx`, `HistoryPage.tsx`, `StockItemDetailsPage.tsx` | `h1` com `text-2xl font-bold`. |
| `FreezerPage.tsx`, `FreezerItemCard.tsx`, `FreezerItemModal.tsx` | Removidos os `!` de contorno em `grid-cols-*`. |
| `e2e/general/auth-and-core-flow.spec.ts` | Corrida pós-login (`/group` → `/list`) e seletores desatualizados (`.card`, select de Unidade, badge `Validade?`, confirmação de remoção). |

#### Lógica de Decisão
```text
REGRA: CSS sem @layer vence qualquer utilitário do Tailwind v4 (inclusive daisyUI). Estilo global novo SEMPRE dentro de @layer base/components.
REGRA: Nunca usar cor literal em CSS global; usar var(--color-*) do tema.
REGRA: html/body não usam width:100vw nem overflow-x:hidden (quebra a propagação do overflow e o bloqueio de scroll); usar overflow-x:clip no body.
REGRA: Telas dentro do shell não repetem min-h-screen.
```

#### Comportamento
- Grids de 2/3 colunas (Histórico de Consumo, Novo produto) voltam a ter as colunas declaradas.
- Perfil e Detalhe do item legíveis no tema escuro (contraste do título 1,07:1 → 14,75:1).
- Desktop sem corte de 15px à direita; páginas curtas não rolam mais.
- Fechar modal com ESC ou voltar do Android não deixa a página travada; com modal aberto o fundo não rola.

#### Checklist de Aceite
- [x] `npm run check` (lint + typecheck)
- [x] `npm test` (47 arquivos / 399 testes)
- [x] `npm run build`
- [x] `npm run e2e:ci` (11/11)

### 🔍 (08/12/2026) Feat: Eficiência de Contexto, Busca, Paginação e `get_context` no MCP — Pacote 2/3 (Issue #87)

#### Arquitetura
```mermaid
graph TD
    A["Cliente MCP -> /api/mcp"] --> B["registerContextTools (get_context)"]
    A --> C["src/mcp/pagination.ts (search + limit/offset + compact)"]
    C --> D["stock.ts: get_stock_items & find_duplicate_stock_items"]
    C --> E["insights.ts: get_purchase_history, get_consumption_history & get_stock_as_of"]
    A --> F["list.ts: get_shopping_list ({ list_id, items })"]
    A --> G["insights.ts: get_spending_summary ({ moeda, periodo, total_geral, total_compras, por_categoria })"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/mcp/pagination.ts` | Helpers compartilhados `paginationInputFields`, `normalizeSearchText`, `matchesSearchQuery`, `paginateItems` e `GROUP_ID_DESCRIPTION` |
| `src/mcp/tools/contextTools.ts` | Nova tool `get_context` (`readOnlyHint: true`) retornando grupos acessíveis, categorias/unidades usadas no estoque e enums do domínio |
| `api/mcp.ts` | Registro de `registerContextTools(server)` no handler MCP |
| `src/mcp/tools/stock.ts` | Busca, paginação (`default: 30, max: 100`), `compact: true` em `get_stock_items` e `find_duplicate_stock_items`; descrições "Use quando / Não use quando" nas 3 tools de quantidade e `GROUP_ID_DESCRIPTION` |
| `src/mcp/tools/insights.ts` | Busca, paginação e `compact: true` em `get_consumption_history`, `get_purchase_history` e `get_stock_as_of`; enriquecimento de `get_spending_summary` (`moeda: BRL`, `periodo`, `total_geral`, `total_compras`, `por_categoria`) |
| `src/mcp/tools/list.ts` | `get_shopping_list` passa a retornar `{ list_id, items }` mesmo com lista vazia e usa `GROUP_ID_DESCRIPTION` |
| `src/mcp/tools/freezer.ts` | Clareza/restrição de sobreposição entre `start_freezer_thaw` e `update_freezer_item_status` (bloqueando transição direta `congelado -> descongelando` via `update_freezer_item_status`) e `GROUP_ID_DESCRIPTION` |
| `src/mcp/__tests__/context-search-pacote2.test.ts` | Suíte dedicada cobrindo busca sem acento, paginação, `compact`, `get_context`, `get_shopping_list`, `get_spending_summary` e descrições/restrições |
| `src/mcp/__tests__/contract-pacote1.test.ts` | Atualizado para validar 27 tools registradas (incluindo `get_context`) |
| `src/mcp/__tests__/mcp.test.ts` | Atualizado para o novo envelope paginado e `compact: false` nos testes de campos completos |

#### Lógica de Decisão
```text
REGRA 1: As 5 leituras grandes (get_stock_items, get_purchase_history, get_consumption_history, get_stock_as_of, find_duplicate_stock_items) aplicam search case/accent-insensitive, limit (padrão 30, máx 100), offset (padrão 0) e compact (padrão true), retornando { total, limit, offset, has_more }.
REGRA 2: get_context nunca falha com GROUP_AMBIGUOUS quando group_id é omitido em contas multi-grupo — lista grupos_acessiveis e enums válidos, carregando categorias_estoque/unidades_usadas apenas quando há grupo único ou group_id explícito (validado via resolveGroupOrError).
REGRA 3: update_freezer_item_status rejeita status='descongelando' quando o item está 'congelado' ([INVALID_INPUT]), orientando o uso de start_freezer_thaw para calcular o prazo seguro de descongelamento.
```

#### Comportamento
- Consultas pontuais no estoque (ex.: `search: "feijao"`) retornam apenas os itens correspondentes em formato compacto com metadados de paginação.
- Assistentes conseguem descobrir grupos, categorias, unidades e compartimentos em uma única chamada leve via `get_context`.
- `get_shopping_list` retorna `{ list_id, items }` mesmo quando a lista ativa está vazia, alinhando com `finalize_shopping_list`.

#### Checklist de Aceite
- [x] Lint passando (`npm run lint`)
- [x] Typecheck passando (`npm run typecheck`)
- [x] Testes unitários passando (`npm test`)
- [x] Build de produção e servidor passando (`npm run build` e `npm run build:server`)

### ❄️ (07/12/2026) Feat: Tools MCP para Produtos Congelados (`freezer_items`) (Issue #84)

#### Arquitetura
```mermaid
graph TD
    A["Cliente MCP -> /api/mcp"] --> B["authenticateRequest (PAT/OAuth + RLS)"]
    B --> C["registerFreezerTools (src/mcp/tools/freezer.ts)"]
    C -->|"read: list_freezer_items / get_freezer_alerts"| D["freezerRules.ts (Alertas & Resumo)"]
    C -->|"write: add_freezer_item / start_freezer_thaw / update_freezer_item_status"| E["freezerRules.ts (Presets & Prazo Descongelamento)"]
    C -->|"group_id validado via resolveGroupId"| F[("Supabase: public.freezer_items")]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/mcp/tools/freezer.ts` | Novo módulo com 5 tools MCP (`list_freezer_items`, `add_freezer_item`, `start_freezer_thaw`, `update_freezer_item_status`, `get_freezer_alerts`), schemas Zod v4, validação estrita de escopos (`read`/`write`), validação de `group_id` via `resolveGroupId` e reaproveitamento das regras térmicas de `src/domain/freezerRules.ts` |
| `api/mcp.ts` | Registro de `registerFreezerTools(server)` no handler MCP principal |
| `src/mcp/tools/freezer.test.ts` | Suíte de testes unitários cobrindo registro das 5 tools, validação Zod, escopos `read`/`write`, resolução/isolamento de grupos, cálculo automático de validade, descongelamento, consumo proporcional de porções e alertas térmicos |
| `AI_KNOWLEDGE_BASE.md` | Registro arquitetural e de regras de negócio das tools MCP de Produtos Congelados |

#### Lógica de Decisão
```text
REGRA 1: Tools de leitura (list_freezer_items, get_freezer_alerts) exigem contexto autenticado (extractContext); tools de mutação (add_freezer_item, start_freezer_thaw, update_freezer_item_status) exigem escopo 'write' via extractWriteContext.
REGRA 2: Toda tool valida o grupo via resolveGroupId(context.groups, group_id) e aplica .eq('group_id', groupId) em todas as consultas e updates em freezer_items (defesa em profundidade somada ao RLS).
REGRA 3: Em add_freezer_item, quando validade_congelado, dias_validade_descongelado ou metodo_descongelamento são omitidos, os valores são derivados automaticamente dos presets de FREEZER_CATEGORY_PRESETS e computeSuggestedFreezerExpiry.
REGRA 4: Em start_freezer_thaw, apenas itens com status 'congelado' podem iniciar descongelamento (transita para 'descongelando' com data_inicio_descongelamento = now e limite_consumo_descongelado = computeDefrostDeadlineIso(now, dias_validade_descongelado)), impedindo a renovação acidental de prazo pós-descongelamento já em curso.
REGRA 5: Em update_freezer_item_status, informar porcoes_consumidas (mínimo 0.01) desconta proporcionalmente de quantidade (porcoes_por_recipiente) com optimistic locking em updated_at e promove automaticamente o status para 'consumido' quando o saldo zera.
```

#### Comportamento
- Assistentes MCP conectados ao `/api/mcp` conseguem listar o conteúdo do freezer por status, categoria, compartimento, vencimento próximo ou busca textual.
- Novos congelados cadastrados via MCP herdam automaticamente validades térmicas e métodos de descongelamento seguros por categoria.
- O ciclo de vida térmico (`congelado -> descongelando -> pronto -> consumido | descartado`) e o consumo por porções ficam totalmente operáveis via MCP, com alertas consolidados em `get_freezer_alerts`.

#### Checklist de Aceite
- [x] Lint passando (`npm run lint`)
- [x] Typecheck passando (`npm run typecheck`)
- [x] Testes unitários passando (`npm test`)
- [x] Build de produção e servidor passando (`npm run build` e `npm run build:server`)

### 🐛 (07/12/2026) Fix: Restauração da Consulta Pública NFC-e SEFAZ-SP no Servidor Dell (Issue #78)

#### Arquitetura
```mermaid
graph TD
    A["Cliente /api/nfce"] --> B["Validação SSRF (ALLOWED_HOSTS + HTTPS + 44 dígitos)"]
    B --> C{"Runtime Node.js (não-teste)?"}
    C -->|"Sim (Dell / Node 22)"| D["fetchWithNodeHttps (node:https + node:zlib + Cookie Jar)"]
    C -->|"Não (Vercel Edge / Vitest)"| E["fetchWithWebFetch (globalThis.fetch)"]
    D --> F["SEFAZ-SP (WAF F5 BIG-IP ASM -> 200 OK)"]
    E --> F
    F --> G["parseNfceHtml -> JSON estruturado"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `api/nfce.ts` | Diagnóstico do bloqueio F5 BIG-IP ASM (causado pelo fingerprint HTTP/TLS do `undici` em `fetch()` do Node 22, não por IP/ASN); adicionado transporte `fetchWithNodeHttps` via `node:https`/`node:zlib`, headers modernos de navegador, suporte a redirecionamentos com `Cookie` jar e manutenção da allowlist SSRF e timeout |
| `src/api/__tests__/nfce.test.ts` | Adicionados testes unitários para rejeição WAF (`422`), encaminhamento de cookies em redirecionamento autorizado (`302`) e abort imediato em `fetchWithNodeHttps` |
| `AI_KNOWLEDGE_BASE.md` | Registro do diagnóstico F5 WAF e arquitetura dual-transport do `/api/nfce` |

#### Lógica de Decisão
```text
REGRA 1: Em runtime Node.js (fora de testes), /api/nfce usa node:https (fetchWithNodeHttps) em vez de globalThis.fetch (undici), pois o WAF F5 BIG-IP ASM da SEFAZ-SP rejeita o fingerprint do undici com "<title>Request Rejected</title>" enquanto aceita node:https/curl saindo do mesmo IP do servidor Dell.
REGRA 2: Em runtime Edge (Vercel) ou ambiente de teste (NODE_ENV=test / VITEST), o endpoint utiliza globalThis.fetch mantendo compatibilidade com Edge e mocks de testes.
REGRA 3: Todos os redirecionamentos (até 3 hops) continuam estritamente validados contra ALLOWED_HOSTS e protocolo HTTPS, preservando cookies de sessão/F5 entre saltos.
```

#### Comportamento
- Consultas a `ConsultaPublica.aspx` e `ConsultaQRCode.aspx` saindo do servidor Dell (Node 22) passam pelo WAF F5 BIG-IP ASM da SEFAZ-SP sem retornar `Request Rejected`.
- Proteção SSRF (allowlist `www.nfce.fazenda.sp.gov.br`, `nfce.fazenda.sp.gov.br`, `satsp.fazenda.sp.gov.br`), validação de chave de 44 dígitos e timeout de 8s permanecem preservados.

#### Checklist de Aceite
- [x] Lint passando (`npm run lint`)
- [x] Typecheck passando (`npm run typecheck`)
- [x] Testes unitários passando (`npm test`)
- [x] Build de produção e servidor passando (`npm run build` e `npm run build:server`)

### 🐛 (07/12/2026) Fix: Desambiguação de FK em `stock_movements` (PGRST201) e Alinhamento de Coluna em `store_price_history` (Issue #79)

#### Arquitetura
```mermaid
graph TD
    A["MCP Tools (src/mcp/tools/insights.ts)"] -->|"get_consumption_history / get_stock_as_of"| B["stock_movements -> stock_items!stock_movements_stock_item_id_fkey!inner"]
    A -->|"get_price_trend"| C["store_price_history (loja, filial_nome, filial_id)"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/mcp/tools/insights.ts` | Desambiguado embed de `stock_items` em `stock_movements` usando `stock_items!stock_movements_stock_item_id_fkey!inner(...)` em `get_consumption_history` e `get_stock_as_of`; substituída coluna inexistente `loja_nome` por `loja, filial_nome, filial_id` em `get_price_trend` |
| `src/mcp/__tests__/mcp.test.ts` | Adicionados testes unitários para `get_consumption_history` e `get_price_trend`, além de asserção explícita da FK desambiguada no fallback de `get_stock_as_of` |
| `AI_KNOWLEDGE_BASE.md` | Registro da correção das queries PostgREST/Postgres da Issue #79 |

#### Lógica de Decisão
```text
REGRA 1: A tabela stock_movements possui duas FKs para stock_items (item_id legada e stock_item_id canônica V2). Todo embed PostgREST em stock_movements deve explicitar stock_items!stock_movements_stock_item_id_fkey!inner(...) para evitar PGRST201.
REGRA 2: A tabela store_price_history (migration 20260913_01) expõe as colunas loja e filial_nome (não loja_nome). Consultas devem selecionar loja, filial_nome e filial_id.
```

#### Comportamento
- `get_consumption_history` e o fallback de `get_stock_as_of` executam join explícito via `stock_movements_stock_item_id_fkey`, eliminando erros `PGRST201`.
- `get_price_trend` consulta `data_cotacao, preco, loja, filial_nome, filial_id`, eliminando erros SQL `42703` (`column store_price_history.loja_nome does not exist`).

#### Checklist de Aceite
- [x] Lint passando (`npm run lint`)
- [x] Typecheck passando (`npm run typecheck`)
- [x] Testes unitários passando (`npm test`)
- [x] Build de produção concluído sem erros (`npm run build`)

### 🐛 (07/12/2026) Fix: Mitigação de Memory Leak no `/api/mcp`, Logs de Auth e Limite de RAM (Issue #77)

#### Arquitetura
```mermaid
graph TD
    A["Request /api/mcp ou /api/oauth/token"] --> B["getAnonClient() (Singleton Supabase Anon)"]
    B -->|"RPC exchange_mcp_api_key"| C["Supabase Postgres"]
    A -->|"Falha na troca"| D["sanitizeAuthErrorText() -> console.error(code, message)"]
    E["docker-compose.yml (512M)"] -->|"--max-old-space-size=384"| F["dist-server/index.mjs"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/mcp/auth.ts` | Reutilização de singleton `anonClient` em `authenticateApiKey`, `detectSessionInUrl: false`, `resetAnonClientForTests` e log estruturado com `code` + `message` sanitizado (`sanitizeAuthErrorText`) |
| `api/oauth/token.ts` | Reutilização de singleton `anonClient` na troca de código OAuth (`exchange_mcp_oauth_code`) |
| `docker-compose.yml` | Aumento do limite de memória do container de `256M` para `512M` e flag `--max-old-space-size=384` no comando Node |
| `package.json` | Adicionada flag `--max-old-space-size=384` no script `start` |
| `src/mcp/__tests__/mcp.test.ts` | Testes unitários para reutilização do client anon e log sanitizado de erro sem vazamento de chaves |

#### Lógica de Decisão
```text
REGRA 1: Reutilizar um único SupabaseClient anon por processo (getAnonClient) em vez de instanciar createClient() a cada request MCP/OAuth.
REGRA 2: Em erro de exchange_mcp_api_key ou group_members, registrar { code, message } com redação de mest_pat_/mest_oa_/Bearer.
REGRA 3: Limitar heap V8 (--max-old-space-size=384) dentro de container 512M para evitar pressão de GC e OOM restarts.
```

#### Comportamento
- Chamadas consecutivas a `/api/mcp` com `mest_pat_*` / `mest_oa_*` reutilizam o mesmo client anon para `exchange_mcp_api_key`.
- Falhas de rede/timeout na troca da chave passam a logar `code` (`"unknown"` se vazio) e `message` sanitizada sem expor tokens.
- O servidor Node inicia com teto explícito de old-space (`384 MB`) compatível com limite de container `512M` (aplicar também em `/var/lib/casaos/apps/meuestoque/docker-compose.yml` no host Dell).

#### Checklist de Aceite
- [x] Lint passando (`npm run lint`)
- [x] Typecheck passando (`npm run typecheck`)
- [x] Testes unitários passando (`npm test` — 41 arquivos, 344 testes)
- [x] Build de produção e servidor passando (`npm run build` e `npm run build:server`)

### ❄️ (02/12/2026) Feat: Nova Aba de Produtos Congelados e Conservação a Frio (Issue #62)

#### Arquitetura
```mermaid
graph TD
    A["ComprasWebShell.tsx (Dock + Rota /freezer)"] --> B["FreezerPage.tsx"]
    B --> C["useFreezerStore (Zustand + persist)"]
    B --> D["FreezerItemCard.tsx & FreezerItemModal.tsx"]
    C --> E["freezerService.ts"]
    D --> F["freezerRules.ts (Presets Térmicos & Alertas)"]
    E -->|"RLS is_group_member(group_id)"| G[("Supabase: freezer_items")]
    E -->|"autoAddToShoppingList"| H[("Supabase: items / shopping_lists")]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20261202_02_create_freezer_items.sql` | Criação da tabela `freezer_items` com mapeamento completo (origem, categoria, tags, prazos térmicos, porções, embalagem, compartimento, status, método de descongelamento), índices e RLS por `is_group_member(group_id)` |
| `src/domain/freezerRules.ts` | Tipos, presets de validade por categoria, cálculo seguro de datas locais sem desvio UTC, alertas térmicos no freezer/geladeira, resumo e motor de filtros |
| `src/services/freezerService.ts` | Camada Supabase (`loadFreezerItemsFromSupabase`, `upsertFreezerItemInSupabase`, `deleteFreezerItemInSupabase`, `sendFreezerItemToShoppingList`) com fallback gracioso caso a migration ainda não esteja aplicada |
| `src/stores/freezerStore.ts` | Store Zustand persistida para o ciclo completo (`congelado -> descongelando -> pronto -> consumido | descartado`) e ações CRUD |
| `src/components/Icons/SnowflakeIcon.tsx` | Ícone SVG acessível de floco de neve para navegação e cards |
| `src/features/freezer/components/FreezerItemCard.tsx` | Card operacional com badges de gaveta, tempo de congelamento, alertas e ações rápidas (Descongelar, Pronto, Consumir -1, Lista, Editar, Descartar, Excluir) |
| `src/features/freezer/components/FreezerItemModal.tsx` | Modal de cadastro e edição com cálculo automático de validade por categoria e validação inline |
| `src/pages/FreezerPage.tsx` | Página `/freezer` com estatísticas no topo, busca, chips operacionais e filtro por gaveta |
| `src/ComprasWebShell.tsx` | Registro da rota `/freezer` protegida por `RequireAuth` + `RequireGroup` e item "Congelados" no menu inferior com badge de alertas térmicos |
| `src/pages/ProfilePage.tsx` | Limpeza do estado `useFreezerStore` no logout |
| `src/domain/freezerRules.test.ts` | Testes unitários das regras térmicas, alertas e filtros |
| `src/stores/freezerStore.test.ts` | Testes unitários da store Zustand e transições de ciclo de vida |
| `src/pages/FreezerPage.test.tsx` | Testes de integração da `FreezerPage` e `FreezerItemModal` |
| `AI_KNOWLEDGE_BASE.md` | Registro arquitetural e de regras de negócio desta feature |

#### Lógica de Decisão
```text
REGRA 1: Alimentos congelados seguem ciclo de vida próprio: congelado -> descongelando -> pronto -> consumido | descartado.
REGRA 2: Ao acionar "Descongelar", data_inicio_descongelamento recebe o timestamp atual e limite_consumo_descongelado é calculado somando dias_validade_descongelado para alertar quando o prazo na geladeira estiver próximo (<= 24h) ou vencido.
REGRA 3: Presets de segurança alimentar (FREEZER_CATEGORY_PRESETS) sugerem automaticamente a validade no freezer e os dias seguros pós-descongelamento ao selecionar categoria ou data de congelamento quando sugestao_automatica_validade está ativo.
REGRA 4: Baixas via "Consumir (-1 porção)" descontam 1 porção proporcional ao campo `porcoes_por_recipiente` e transicionam automaticamente para status 'consumido' quando o saldo atinge 0.
REGRA 5: O atalho "Lista" reutiliza autoAddToShoppingList evitando duplicidade na lista de compras ativa do grupo.
REGRA 6: Mutações offline ou em ambiente sem a migration aplicada ficam registradas em `pendingUpsertIds`/`pendingDeleteIds` e são reconciliadas automaticamente antes de qualquer sobrescrita remota em `fetchItems`.
```

#### Comportamento
- Usuários autenticados com grupo ativo acessam a aba **Congelados** (`/freezer`) diretamente pela barra inferior de navegação, que exibe badge com o total de alertas térmicos.
- A tela principal exibe métricas consolidadas (itens congelados, porções disponíveis, em descongelamento e alertas), busca por nome/tags/preparo e chips de filtragem rápida incluindo seleção por gaveta/compartimento e histórico.
- Os cards destacam visualmente itens vencendo no freezer (<= 15 dias) ou próximos do limite de consumo pós-descongelamento na geladeira, oferecendo ações em 1 clique.

#### Checklist de Aceite
- [x] Lint passando (0 erros ESLint)
- [x] Typecheck passando (0 erros TypeScript)
- [x] Testes unitários passando (41 suites, 342 testes verdes)
- [x] Build de produção concluído com sucesso

### 🧱 (02/12/2026) Fix/CI: Correção das Falhas Pré-Existentes de E2E, Schema Supabase e Sync Fork na Main (APE-889)

#### Arquitetura
```mermaid
graph TD
    A["Push em main"] --> B["Release & Deploy (release.yml)"]
    A --> C["Sync Fork & Deploy Backup (sync-backup-deploy.yml)"]
    B --> D["e2e-tests (ubuntu-24.04 + vite preview + npm run e2e:ci)"]
    B --> E["inspect-db (inspect-supabase.js: timeout 10s + exit 3 se host Cloudflare/IPv6 inacessível)"]
    C --> F["Sync Fork gabisa-sync/meuestoque (GIT_ASKPASS + detecção de escopo workflow)"]
    F -->|"Não bloqueia quando token sem escopo workflow"| G["Deploy to Backup Vercel Account"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `.github/workflows/release.yml` | Fixado `runs-on: ubuntu-24.04` no job `e2e-tests` (Playwright 1.58.0 não suporta `ubuntu26.04-x64`), alterado comando E2E para `npm run e2e:ci`, e adicionado tratamento de exit code `3` no job `inspect-db` para degradar graciosamente com `::warning::` quando o host Postgres não for acessível por IPv4 |
| `.github/workflows/sync-backup-deploy.yml` | Adicionado `persist-credentials: false`, `setup-node@v6`, diagnóstico HTTP do `merge-upstream`, fallback `git push --force` via `GIT_ASKPASS` (sem token em URL) e degradação graciosa com `::warning::` quando `BACKUP_GH_TOKEN` carecer de escopo `workflow`, evitando bloquear o `Deploy to Backup Vercel Account` |
| `playwright.config.ts` | Em ambiente `CI`, configurado `webServer` para servir a build estática via `npm run preview -- --port 5174 --strictPort` em vez de `npm run dev` |
| `package.json` | Adicionado script `e2e:ci` executando apenas as suítes compatíveis com CI sem segredos remotos/tablet (`app.spec.ts`, `advanced.spec.ts`, `auth-and-core-flow.spec.ts`) |
| `scripts/inspect-supabase.js` | Adicionado `connectionTimeoutMillis: 10000`, configuração SSL para hosts remotos, detecção preventiva de hostname Cloudflare API (`<ref>.supabase.co`), detecção de `AggregateError`/códigos de rede (`ETIMEDOUT`, `ENETUNREACH`, etc.) com `EXIT_CODES.UNREACHABLE_HOST = 3`, e guarda de execução CLI |
| `scripts/__tests__/inspect-supabase.test.ts` | Suíte com 7 testes unitários cobrindo parsing de host, detecção de proxy Cloudflare API, `AggregateError`, SSL/timeout, cleanup de cliente e fluxos de `main()` |
| `AI_KNOWLEDGE_BASE.md` | Registro arquitetural e operacional desta correção de CI |

#### Lógica de Decisão
```text
REGRA 1: Playwright 1.58.0 exige ubuntu-24.04 no GitHub Actions (ubuntu-latest resolve para ubuntu-26.04 e aborta na instalação do Chromium).
REGRA 2: Em CI sem E2E_SUPABASE_SERVICE_ROLE_KEY ou túnel CDP de tablet, executar apenas e2e:ci (specs smoke/a11y/responsividade e fluxos com skip condicional), servindo o bundle via vite preview.
REGRA 3: Se DATABASE_URL apontar para o domínio REST/Cloudflare (<ref>.supabase.co sem prefixo db./pooler) ou sofrer ETIMEDOUT/ENETUNREACH, inspect-supabase.js falha rápido (10s) com exit code 3 e release.yml emite ::warning:: acionável em vez de quebrar a release; erros reais de SQL/autenticação continuam falhando o job.
REGRA 4: Em sync-backup-deploy.yml, se merge-upstream/git push ao fork falhar por ausência de escopo 'workflow' no BACKUP_GH_TOKEN ao propagar alterações em .github/workflows/, emitir ::warning:: e prosseguir com o deploy na Vercel Backup.
```

#### Comportamento
- O job `🎭 Testes E2E` instala o Chromium no runner `ubuntu-24.04` sem erro de plataforma e valida a build de produção (`vite preview`) com `npm run e2e:ci`.
- O job `🔍 Inspecionar Schema do Banco` não trava mais por ~2m30s tentando abrir porta `5432` no proxy Cloudflare; detecta imediatamente host inválido/inacessível, orienta a troca do secret para o Session Pooler IPv4 (`*.pooler.supabase.com:5432`) e mantém a pipeline íntegra sem mascarar erros reais de banco.
- O workflow `Sync Fork & Deploy to Backup Vercel` não expõe token em comandos Git, expõe o status HTTP real do `merge-upstream` e não impede o `Deploy to Backup Vercel Account` caso o token de backup não possua permissão de `workflow`.

#### Checklist de Aceite
- [x] Lint passando (0 erros ESLint)
- [x] Typecheck passando (0 erros TypeScript)
- [x] Testes unitários passando (38 suites, 326 testes verdes)
- [x] Build de produção concluído sem erros
- [x] Validação sintática YAML (`js-yaml`) e shell (`bash -n`) de ambos workflows

### 🔔 (02/12/2026) Feat: Alarme de Preço para Itens da Lista e Estoque (Issue #69)

#### Arquitetura
```mermaid
graph TD
    A["Navbar / Lista de Compras / Estoque"] -->|"Abre ou pré-preenche"| B["PriceAlarmsDrawer (Central de Alarmes)"]
    B -->|"CRUD + Persistência"| C["usePriceAlarmStore (Zustand + localStorage)"]
    C <-->|"Sync resiliente com RLS"| D["Supabase: public.price_alarms"]
    E["usePriceAlarmMonitor (5 min + mudanças de preço)"] -->|"Aciona verificação"| C
    C -->|"findBestPriceForAlarm"| F["Fontes de Preço"]
    F --> F1["Lista de Compras (items)"]
    F --> F2["Histórico NFC-e & Cotações (store_price_history)"]
    F --> F3["Últimas Compras (stock_lots)"]
    F --> F4["Mercado ao Vivo (Tenda Atacado)"]
    C -->|"Preço < Limite"| G["Toast In-App + Badge Navbar + Notification Nativa"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20261202_01_create_price_alarms.sql` | Migration criando tabela `public.price_alarms` com índices, trigger `updated_at` e RLS via `is_group_member(group_id)` |
| `src/services/priceAlarmService.ts` | Serviço de alarmes: matching por item/produto base, cálculo de preço unitário efetivo, consolidação de menor preço entre lista/histórico/lotes/Tenda, deduplicação de disparo (24h), formatação de notificações e Notification API nativa + CRUD Supabase com fallback |
| `src/stores/priceAlarmStore.ts` | Store Zustand persistida (`price-alarm-store-web`) com gestão de alarmes, histórico de notificações disparadas, estado da Central e verificação em lote |
| `src/hooks/usePriceAlarmMonitor.ts` | Hook de monitoramento periódico (intervalo padrão 5 min) montado globalmente no shell autenticado |
| `src/components/PriceAlarmsDrawer/PriceAlarmsDrawer.tsx` | Central de Alarmes de Preço (Drawer) para listar, adicionar, editar, pausar, excluir, verificar agora e ativar notificações nativas |
| `src/components/Badge/Badge.tsx` | Suporte a atributos nativos (`HTMLAttributes<HTMLSpanElement>`) incluindo `data-testid` |
| `src/ComprasWebShell.tsx` | Botão global de Alarmes com badge na `Navbar`, `Toast` de disparo, `PriceAlarmsDrawer` e `usePriceAlarmMonitor` |
| `src/features/inventory/components/shoppingListItem/ShoppingListItem.tsx` | Botão de alarme por item da lista e badge visual de limite/disparo |
| `src/features/inventory/components/shoppingListView/ShoppingListView.tsx` | Botão de acesso rápido à Central de Alarmes e repasse de alarmes aos itens |
| `src/pages/ListPageNew.tsx` | Integração dos alarmes na lista de compras e disparo imediato de verificação ao atualizar preços ou aplicar NFC-e |
| `src/features/inventory/components/productCard/ProductCard.tsx` | Botão de alarme por item do estoque e badge visual de limite/disparo |
| `src/features/inventory/components/categorySection/CategorySection.tsx` | Repasse de `priceAlarms` e `onConfigureAlarm` aos cards de produto |
| `src/features/inventory/components/stockView/StockView.tsx` | Botão de acesso rápido à Central de Alarmes no cabeçalho do estoque |
| `src/features/inventory/components/productFormModal/ProductFormModal.tsx` | Fieldset "Alarme de Preço" integrado na edição/criação de produto em estoque |
| `src/pages/StockPageNew.tsx` | Conexão da página de estoque com `usePriceAlarmStore` |
| `src/services/priceAlarmService.test.ts` | Testes unitários de regra de disparo, matching, agregação de fontes e Notification API |
| `src/stores/__tests__/priceAlarmStore.test.ts` | Testes unitários da store Zustand de alarmes e notificações |
| `src/hooks/__tests__/usePriceAlarmMonitor.test.ts` | Testes unitários da verificação periódica via fake timers |
| `src/components/PriceAlarmsDrawer/PriceAlarmsDrawer.test.tsx` | Testes de UI da Central de Alarmes (criação, edição, disparo, exclusão e draftContext) |
| `src/features/inventory/components/productCard/ProductCard.test.tsx` | Teste do botão, badge de alarme e quebra de linha responsiva no card de estoque |
| `src/features/inventory/components/productFormModal/ProductFormModal.test.tsx` | Testes de validação de limite e disparo imediato de checagem ao salvar alarme no modal de produto |
| `src/features/inventory/components/shoppingListItem/ShoppingListItem.test.tsx` | Teste do botão e badge de alarme no item da lista de compras |

#### Lógica de Decisão
```text
REGRA 1: Um alarme dispara apenas quando active = true e currentPrice > 0 e currentPrice < targetPrice (estritamente abaixo do limite).
REGRA 2: A verificação agrega o menor preço unitário válido entre: (a) lista de compras ativa, (b) histórico store_price_history (últimos 14 dias), (c) lotes recentes em stock_lots e (d) cotação Tenda Atacado (quando habilitada e CEP válido).
REGRA 3: Anti-spam de notificação: um alarme já notificado só gera novo alerta se o preço cair abaixo do último preço notificado (detectedPrice < lastNotifiedPrice) ou após 24h, ou se o usuário alterar o targetPrice.
REGRA 4: Toda notificação (in-app feed, Toast e Notification API nativa) exibe obrigatoriamente nome do item, preço atual e limite configurado.
REGRA 5: Persistência híbrida em Zustand (localStorage) + Supabase (price_alarms com RLS por grupo), garantindo operação imediata mesmo antes de eventual aplicação de migration no banco.
REGRA 6: Matching seguro entre alarmes e itens/histórico bloqueia colisão de sourceItemId distinto no mesmo sourceType e exige compatibilidade de marca e tamanho normalizado (kg/g e l/ml), restringindo o fallback por baseProduct apenas a alarmes custom genéricos sem marca nem tamanho.
```

#### Comportamento
- Usuário configura limite de preço individual diretamente em qualquer item da lista (ícone de sino), no card/modal de edição do estoque ou pela Central de Alarmes na Navbar.
- O monitor periódico (`usePriceAlarmMonitor`) verifica preços automaticamente na abertura e a cada 5 minutos, além de checar imediatamente após atualizações de preço na lista ou edição no modal de produto.
- Quando o preço cai abaixo do limite, exibe Toast in-app, incrementa badge na Navbar e nos botões "Alarmes", registra na lista de notificações da Central e dispara `Notification` nativa do navegador se a permissão estiver concedida.
- A Central de Alarmes permite filtrar/selecionar itens da lista ou estoque, criar alarmes customizados, editar limites, pausar/reativar, verificar manualmente e excluir alarmes, limpando o rascunho local ao fechar.

#### Checklist de Aceite
- [x] Lint passando (0 erros ESLint)
- [x] Typecheck passando (0 erros TypeScript)
- [x] Testes unitários passando (37 suites, 319 testes verdes)
- [x] Build de produção concluído sem erros

### 📝 (30/11/2026) Fix/CI: Resiliência do Workflow Release & Deploy e Polyfill de Web Storage para Node 24+ no Vitest (APE-784)

#### Arquitetura
```mermaid
graph TD
    A["Push em main / Release & Deploy (release.yml)"] --> B["Semantic Release (Node 24 / Actions @v6)"]
    B --> C["unit-tests (Vitest + ensureWebStoragePolyfill)"]
    B --> D["inspect-db (SUPABASE_DB_URL / DATABASE_URL opcional)"]
    B --> E["deploy (BACKUP_VERCEL_* prioritário + fallback seguro)"]
    C --> F["src/test/setup.ts (Polyfill localStorage & sessionStorage)"]
    C --> G["src/lib/supabase.test.ts (Mock determinístico sem dependência de rede)"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/test/setup.ts` | Implementa `ensureWebStoragePolyfill` para garantir `localStorage` e `sessionStorage` funcionais em `globalThis` e `window` sob Node 24+/26+ quando o Web Storage experimental nativo do Node conflita com o `jsdom` |
| `src/test/setup.test.ts` | Teste unitário cobrindo o polyfill quando `globalThis.localStorage` está indefinido |
| `vitest.setup.ts` | Encaminha a inicialização do Vitest para `./src/test/setup` |
| `vitest.config.ts` | Aponta `setupFiles` para `./src/test/setup.ts` |
| `src/lib/supabase.test.ts` | Substitui chamada de rede real por mock determinístico do cliente Supabase para evitar timeout em runners CI sem `.env` |
| `.github/workflows/release.yml` | Atualiza Actions de `@v4` para `@v6` (`node-version: "24"`), torna `inspect-db` resiliente à ausência de `SUPABASE_DB_URL` e alinha `deploy` com `BACKUP_VERCEL_*` |
| `.github/workflows/sync-backup-deploy.yml` | Atualiza `actions/checkout` de `@v4` para `@v6` (runtime Node 24) |

#### Lógica de Decisão
```text
REGRA 1: Em Node 24+/26+, globalThis.localStorage nativo sem --localstorage-file retorna undefined ou lança aviso experimental, sobrepondo o Web Storage do jsdom. O setup global do Vitest valida a interface Storage e injeta um polyfill in-memory compatível em globalThis e window.
REGRA 2: No job inspect-db do release.yml, se SUPABASE_DB_URL (e o fallback DATABASE_URL) não estiverem configurados nos Secrets, o job emite um warning e encerra com código 0 sem quebrar a release.
REGRA 3: No job deploy do release.yml, priorizam-se os secrets BACKUP_VERCEL_* (conta Vercel Backup ativa) com fallback gracioso caso o projeto da conta primária antiga retorne Project not found.
```

#### Comportamento
- A suíte unitária (`npm test`) executa 100% verde tanto em Node 22 quanto em Node 24/26, sem `TypeError: Cannot read properties of undefined (reading 'clear' | 'setItem')` e sem timeouts de rede em `supabase.test.ts`.
- Os workflows de GitHub Actions operam em `@v6` (Node 24 nativo) sem avisos de deprecação do Node 20.
- Releases geradas pelo `semantic-release` não falham mais quando `SUPABASE_DB_URL` está ausente ou quando `VERCEL_PROJECT_ID` legado aponta para a conta antiga.

#### Checklist de Aceite
- [x] Lint passando
- [x] Typecheck passando
- [x] Testes passando
- [x] Build sem erros

### 📝 (30/11/2026) Feat/Arch: Formalização do Ledger Temporal Imutável em PostgreSQL e Consultas Time-Travel `as-of` (Issue #70 / ADR 0002)

#### Arquitetura
```mermaid
graph TD
    A["Cliente MCP / Assistente de IA"] --> B["get_stock_as_of (src/mcp/tools/insights.ts)"]
    B -->|"Prioritário (RPC SQL)"| C["rpc_get_stock_as_of(p_group_id, p_as_of, p_product_search)"]
    B -->|"Fallback Resiliente (PGRST202)"| D["Replay de Eventos até p_as_of"]
    C --> E["public.stock_movements (Append-Only Ledger)"]
    D --> E
    F["trg_stock_movements_immutability"] -->|"Bloqueia UPDATE/DELETE de fatos"| E
    E -->|"Projeção O(1) via Triggers"| G["public.stock_items & public.stock_lots"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `docs/adr/0002-modelo-temporal-ledger-imutavel-postgresql.md` | ADR formalizando a decisão técnica (NO-GO para Datomic/XTDB/DataScript e GO para Ledger Temporal Event-Sourced nativo em PostgreSQL/Supabase) |
| `docs/adr/README.md` | Inclusão do ADR 0002 no índice oficial de decisões arquiteturais |
| `supabase/migrations/20261130_01_temporal_ledger_guard_and_as_of.sql` | Trigger `trg_stock_movements_immutability` (`enforce_stock_movements_immutability`) garantindo append-only estrito em `stock_movements` e RPC `rpc_get_stock_as_of` para consultas time-travel |
| `src/mcp/tools/insights.ts` | Nova ferramenta MCP `get_stock_as_of` para reconstruir o snapshot temporal do estoque (quantidades e valor estimado) em qualquer data/timestamp passado |
| `src/mcp/__tests__/mcp.test.ts` | Testes unitários validando `get_stock_as_of` via RPC, via fallback client-side com marcos de `ajuste` e validação de datas ISO-8601 |
| `docs/ai/04_RPC_CONTRACTS.md` | Documentação dos contratos das RPCs `consume_stock_fifo` e `rpc_get_stock_as_of` |

#### Lógica de Decisão
```text
REGRA 1: NO-GO para substituição do Supabase por Datomic/XTDB ou abordagem híbrida dual-write com DataScript em Serverless Functions (evita transações distribuídas 2PC, perda de RLS nativo e race conditions em memória).
REGRA 2: Fatos contábeis gravados em stock_movements são imutáveis (append-only). A trigger trg_stock_movements_immutability bloqueia deleções manuais e mutações em atributos contábeis, permitindo apenas reatribuição de ponteiro (stock_item_id/item_id) em merge_stock_items ou cascade quando o item pai já foi removido.
REGRA 3: Consultas time-travel (as_of) reconstroem o saldo de cada item até o timestamp informado considerando o último marco de balanço (tipo = 'ajuste') anterior ao corte e somando os deltas subsequentes (entrada/estoque_inicial - saida/consumo/consumo_auto).
```

#### Comportamento
- Registros históricos em `stock_movements` são protegidos contra edição ou remoção acidental diretamente no PostgreSQL.
- Assistentes de IA e clientes MCP podem consultar o estado exato da despensa em qualquer data passada via `get_stock_as_of` (ex: `"as_of": "2026-10-15"`), recebendo quantidades e valor financeiro estimado naquela data.
- Caso a migration ainda não tenha sido aplicada no ambiente alvo (`PGRST202`), a tool MCP reconstrói o estado temporal em memória com a mesma semântica contábil.

#### Checklist de Aceite
- [x] Lint passando
- [x] Typecheck passando
- [x] Testes passando
- [x] Build sem erros

### 🎯 (10/11/2026) Feat: Triagem de Validade, Histórico de Compras, Consumo em Lote e Validade Relativa no MCP (Issue #68)

#### Arquitetura
```mermaid
graph TD
    A["Cliente MCP / Assistente de IA"] --> B["Servidor MCP (api/mcp.ts)"]
    B --> C["get_purchase_history (src/mcp/tools/insights.ts)"]
    B --> D["get_stock_items (filtros: em_estoque, sem_validade, vencendo, vencido)"]
    B --> E["update_stock_item_validity (prazo_dias + base_calculo + Catalog Learning)"]
    B --> F["consume_stock_item (consumir_tudo + lote + limpeza de validade residual)"]
    B --> G["find_duplicate_stock_items (extractPackageSpec + possui_item_zerado)"]
    C -->|"Lotes e Custos Históricos"| H["stock_lots & stock_items"]
    E -->|"Validade Relativa e Vida Útil"| I["rpc_bulk_update_stock_validity & product_catalog"]
    F -->|"Baixa FIFO e Limpeza de Alertas"| J["consume_stock_fifo & stock_items"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/mcp/tools/insights.ts` | Adicionada tool `get_purchase_history` permitindo consultar compras e entradas de lotes com custos, datas, quantidades e unidades, com filtros por produto e dias |
| `src/mcp/tools/stock.ts` | 1) `get_stock_items`: exposição de `data_compra` e `data_validade`, novos filtros `em_estoque` e `sem_validade`, e exclusão de itens com quantidade <= 0 nos filtros de validade; 2) `get_expiring_items`: ignorar itens esgotados (quantidade <= 0); 3) `update_stock_item_validity`: suporte a `prazo_dias`, `base_calculo` (com fallback para hoje) e Catalog Learning com checagem de erros (`product_catalog.validade_padrao_dias`); 4) `consume_stock_item`: suporte a `consumir_tudo: true`, consumo em lote (`item_ids`/`itens`), prevenção de baixa total acidental ao omitir quantidade, consolidação de IDs duplicados e limpeza auditada de validade de itens zerados; 5) `find_duplicate_stock_items`: penalização de similaridade para especificações de embalagem divergentes (`extractPackageSpec`) e flag `possui_item_zerado` no cluster; 6) JSDoc completo com parâmetros e retornos em todos os helpers exportados |
| `src/mcp/auth.ts` | Detecção e tratamento de ambiguidade em `resolveGroupId` quando múltiplos grupos possuem o mesmo nome normalizado, retornando erro claro com lista de UUIDs conflitantes |
| `src/mcp/__tests__/mcp.test.ts` | Suíte de testes unitários expandida para 45 testes cobrindo todas as novas ferramentas, filtros, casos de ambiguidade de grupos e tratamento de erro de auditoria |
| `AI_KNOWLEDGE_BASE.md` | Registro arquitetural e de regras de negócio desta entrega |

#### Lógica de Decisão
```text
REGRA 1: Validade é relevante apenas para itens fisicamente presentes no estoque. Itens com quantidade <= 0 não devem poluir triagens de vencimento (get_expiring_items, filtro vencendo e vencido).
REGRA 2: Quando um item tem seu saldo completamente esgotado (quantidade restante = 0 ou consumir_tudo = true), seus alertas de validade residuais em stock_items são limpos imediatamente, propagando erros caso o banco falhe.
REGRA 3: O cálculo de validade relativa aceita prazo_dias a partir da data de compra (ou lote mais recente), fazendo fallback explícito para hoje quando a compra não estiver registrada, e persiste validade_padrao_dias em product_catalog quando o item estiver associado a um produto (apenas incrementando contador quando não houver erro).
REGRA 4: Nomes com especificações de medida/embalagem distintas (ex: 20 un vs 5 duzias, 397g vs 1kg) sofrem penalização severa de similaridade (< 0.75) para evitar falso-positivo em duplicatas.
REGRA 5: Clusters de duplicatas sinalizam possui_item_zerado = true quando contêm tanto item ativo (quantidade > 0) quanto item zerado (quantidade = 0), orientando a sugestão de merge_stock_items.
REGRA 6: Baixa em lote via item_ids sem quantidade informada não assume consumir_tudo implicitamente, exigindo consumir_tudo: true explícito para evitar zerar saldos acidentalmente.
REGRA 7: Nomes de grupos duplicados não selecionam arbitrariamente o primeiro encontrado; retornam erro de ambiguidade solicitando o UUID exato.
```

#### Comportamento
- Assistentes de IA conseguem auditar quando e por quanto cada produto foi comprado no estoque via `get_purchase_history`.
- A triagem de itens sem validade (`filtro: "sem_validade"`) e itens presentes (`filtro: "em_estoque"`) traz apenas itens com saldo positivo, sem ruído de produtos zerados.
- Usuários e agentes podem definir validades relativas naturalmente (ex: "vence em 14 dias a partir da compra") e o sistema memoriza esse prazo no catálogo para compras futuras.
- Itens fracionados (ex: pão 0,382 kg) ou múltiplos produtos podem ser baixados de uma só vez com `consumir_tudo: true` ou em lote, sem manter alertas de validade pendurados quando o item acaba e sem risco de zerar estoque sem intenção.
- O detector de duplicatas não agrupa embalagens muito diferentes e identifica pares de item ativo + item zerado para mesclagem limpa.
- Resolução de grupo previne seleção ambígua caso existam grupos homônimos.

#### Checklist de Aceite
- [x] Lint passando (0 erros ESLint)
- [x] Typecheck passando (0 erros TypeScript)
- [x] Testes unitários passando (31 suites, 291 testes verdes, sendo 45 testes MCP)
- [x] Build de produção concluído com sucesso
- [x] Code Review do agent-standards: 30/30 aderência, 0 divergências (APPROVED)
- [x] Todos os apontamentos do Surmado Code Review resolvidos com testes correspondentes

### ✨ (05/11/2026) Feat: Expansão de Ferramentas MCP de Estoque e Modelo de Livro-Razão (Issue #64 / PR #65)

#### Arquitetura
```mermaid
graph TD
    A["Cliente MCP / Assistente de IA"] -->|"Chamada de Tool MCP"| B["Validação & Resolução Amigável de Grupos (UUID / Nome)"]
    B --> C["Tools de Estoque & Lista (src/mcp/tools)"]
    C --> D1["consume_stock_item (Saída por consumo, descarte/vencido ou perda)"]
    C --> D2["set_stock_quantity (Correção auditada de inventário / erro de nota)"]
    C --> D3["add_stock_item (Carga de estoque inicial pré-existente)"]
    C --> D4["update_stock_item & delete_stock_item (Metadados e exclusão segura)"]
    C --> D5["find_duplicate_stock_items & merge_stock_items (Consolidação de lotes e histórico)"]
    C --> D6["get_stock_items & get_expiring_items (Filtro 'vencido' e apenas_vencidos)"]
    D1 & D2 & D3 & D5 -->|"Registro de Movimentações Auditadas"| E["stock_movements (tipo: saida/descarte/perda/ajuste/estoque_inicial/mescla)"]
    D1 & D5 -->|"Gestão de Lotes FIFO"| F["stock_lots & stock_items"]
    E -.->|"Exclusão de descartes do histórico de consumo real"| G["get_consumption_history (insights.ts)"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/mcp/tools/stock.ts` | Expansão das ferramentas MCP de estoque: `add_stock_item` (carga de estoque inicial), `set_stock_quantity` (correção auditada de contagem), `consume_stock_item` (suporte a descarte/perda sem inflar consumo), `update_stock_item`, `delete_stock_item`, `find_duplicate_stock_items`, `merge_stock_items`, e suporte a filtro `"vencido"` |
| `src/mcp/tools/insights.ts` | Refinamento de `get_consumption_history` para filtrar por saídas legítimas (`consumo`, `saida`, `consumo_auto`), desacoplando descartes e perdas da taxa de consumo |
| `src/mcp/auth.ts` | Inclusão de `groups(id, nome)` no contexto autenticado para permitir resolução amigável de grupos |
| `src/mcp/context.ts` | Tipagem e helpers atualizados com a lista enriquecida de grupos |
| `src/mcp/__tests__/mcp.test.ts` | Suíte com 30 testes unitários cobrindo todas as ferramentas, validações e cenários de exceção |
| `AI_KNOWLEDGE_BASE.md` | Registro canônico da arquitetura e das decisões de modelagem de estoque como livro-razão |

#### Lógica de Decisão
```text
REGRA 1: O estoque opera como um livro-razão (ledger) onde toda entrada decorre de compra (lista) ou carga de estoque inicial, e toda saída possui motivo rastreável.
REGRA 2: Baixas por descarte de alimentos vencidos ou avarias/perdas devem dar baixa dos lotes FIFO normalmente, mas registrar tipo = 'descarte' ou 'perda', ficando explicitamente excluídas do histórico de consumo da família.
REGRA 3: Ajustes manuais de quantidade representam correções auditadas de contagem ou divergências de notas fiscais, exigindo rastreabilidade com tipo = 'ajuste' em stock_movements.
REGRA 4: Grupos multi-tenant podem ser resolvidos dinamicamente por UUID ou nome amigável (case-insensitive), listando opções legíveis em caso de ambiguidade.
```

#### Comportamento
- O assistente de IA agora consegue dar baixa informando se o item foi consumido ou descartado por estar vencido (`tipo: 'descarte'`), sem distorcer as métricas de consumo.
- Correções de quantidade agora operam como auditoria explícita (`[Correção Auditada]`).
- Cargas iniciais de despensa são registradas como `estoque_inicial` sem poluir os relatórios de gastos em supermercado.
- Itens duplicados por divergência de nomes de notas fiscais podem ser identificados e unificados com transferência automática de lotes e histórico.
- Itens vencidos podem ser consultados diretamente com `filtro: 'vencido'` ou `apenas_vencidos: true`.

#### Checklist de Aceite
- [x] Lint passando (0 erros ESLint)
- [x] Typecheck passando (0 erros TypeScript)
- [x] Testes unitários passando (31 suítes, 279 testes verdes)
- [x] Build de produção concluído com sucesso


### 🧹 (01/11/2026) Refactor: Remoção de CategorySection.test.tsx Acoplado a Classes CSS (Issue #55)

#### Arquitetura
```mermaid
graph TD
    A["Suíte Vitest (JSDOM)"] -->|"Testes comportamentais desacoplados de CSS"| B["Componentes de Inventário"]
    C["Playwright E2E (Viewport Real)"] -->|"Validação de responsividade e layout"| D["CategorySection.tsx"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/features/inventory/components/categorySection/CategorySection.test.tsx` | Removido por acoplar testes unitários JSDOM a classes utilitárias Tailwind (`grid-cols-*`) sem validar layout real |
| `AI_KNOWLEDGE_BASE.md` | Registro documental da remoção e diretriz de desacoplamento de testes unitários |

#### Lógica de Decisão
```text
REGRA: Testes unitários em JSDOM devem validar comportamento, estado e contratos de acessibilidade/DOM, nunca strings de classes CSS do Tailwind; a validação de layout responsivo pertence aos testes E2E em navegador real (Playwright).
```

#### Comportamento
- A suíte de testes unitários permanece limpa, rápida e resiliente a refatorações puramente visuais de classes utilitárias.
- O componente `CategorySection.tsx` mantém sua cobertura de layout responsivo na camada E2E.

#### Checklist de Aceite
- [x] Lint passando (0 erros ESLint)
- [x] Typecheck passando (0 erros TypeScript)
- [x] Testes unitários passando (31 suites, 263 testes verdes)
- [x] Build de produção concluído com sucesso


### 📢 (29/10/2026) Fix: Mensagens de Erro Contextuais e Descritivas nas Tools MCP (Issue #58)

#### Arquitetura
```mermaid
graph TD
    A["Cliente MCP / Conector ('Nosso estoque')"] -->|"POST /api/mcp"| B["Tools MCP (stock / list / insights)"]
    B -->|"Supabase RPC ou Query"| C["Postgres / Supabase"]
    C -->|"Erro retornado (error.message / error.code)"| B
    B -->|"Lança Error com contexto de operação + detalhe real"| A
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/mcp/tools/stock.ts` | Substituição de mensagens opacas por mensagens contextuais com detalhes retornados pelo Postgres (`Falha ao consumir estoque: <detalhe>`, `Falha ao carregar itens do estoque: <detalhe>`, etc.) |
| `src/mcp/tools/list.ts` | Mensagens de erro aprimoradas para adição, remoção, atualização e finalização de listas |
| `src/mcp/tools/insights.ts` | Mensagens de erro aprimoradas para consumo histórico, resumo financeiro e cotações |
| `src/mcp/__tests__/mcp.test.ts` | Asserções de teste unitário atualizadas para validar os novos formatos de mensagem de erro |
| `AI_KNOWLEDGE_BASE.md` | Registro documental deste incremento de qualidade |

#### Lógica de Decisão
```text
REGRA: Mensagens de erro de ferramentas MCP devem ser transparentes e orientadas à ação, expondo o motivo real (ex: permissão negada, item não encontrado, saldo insuficiente) para que o agente e o usuário compreendam exatamente a causa da falha.
```

#### Comportamento
- Erros de banco de dados ou RPC não são mais mascarados com "Erro interno de banco de dados".
- Agentes de IA recebem mensagens informativas com a causa exata para recuperação automática ou feedback ao usuário.

#### Checklist de Aceite
- [x] Lint passando (0 erros ESLint)
- [x] Typecheck passando (0 erros TypeScript)
- [x] Testes unitários passando (32 suites, 266 testes verdes)
- [x] Build de produção concluído com sucesso


### 🐛 (29/10/2026) Fix: Assinatura e Parâmetros da RPC consume_stock_fifo no MCP (Issue #56)

#### Arquitetura
```mermaid
graph TD
    A["Cliente MCP / Conector ('Nosso estoque')"] -->|"POST /api/mcp (consume_stock_item)"| B["src/mcp/tools/stock.ts"]
    B -->|"supabase.rpc('consume_stock_fifo', { p_stock_item_id, p_quantidade, p_tipo, p_origem, p_criado_por })"| C["Postgres RPC public.consume_stock_fifo"]
    C -->|"Valida membro do grupo & consome FIFO"| D["stock_movements (origem: quick_consume) & stock_items"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/mcp/tools/stock.ts` | Correção dos parâmetros na chamada RPC `consume_stock_fifo` (`p_stock_item_id`, `p_quantidade`, `p_tipo`, `p_origem`, `p_criado_por`) e substituição de mensagens genéricas ("Erro interno...") por mensagens contextuais com detalhes da causa raiz |
| `src/mcp/tools/list.ts` | Mensagens de erro aprimoradas para inclusão, remoção, marcação e finalização de lista |
| `src/mcp/tools/insights.ts` | Mensagens de erro aprimoradas para histórico de consumo, resumo de gastos e cotações |
| `src/mcp/__tests__/mcp.test.ts` | Testes unitários para `consume_stock_item` e validação das novas mensagens de erro detalhadas |
| `AI_KNOWLEDGE_BASE.md` | Registro deste histórico de engenharia, arquitetura e decisões de negócio |

#### Lógica de Decisão
```text
REGRA 1: A RPC Postgres consume_stock_fifo requer obrigatoriamente p_stock_item_id, p_quantidade e aceita p_tipo, p_observacao, p_origem e p_criado_por.
REGRA 2: A constraint stock_movements_origem_check restringe a coluna origem a: 'list_finalize', 'quick_consume', 'import' ou 'adjustment'. Chamadas do MCP utilizam 'quick_consume'.
REGRA 3: O contexto de autenticação MCP extrai userId verificado via token PAT/OAuth e o repassa em p_criado_por para auditoria rastreável dos movimentos.
REGRA 4: Mensagens de erro de tools MCP devem ser claras, orientadas à ação e incluir o motivo real (ex: permissão, item não encontrado, limite atingido), evitando textos opacos como "Erro interno".
```

#### Comportamento
- Chamadas à tool `consume_stock_item` não falham mais com "Erro interno ao consumir estoque".
- Se houver falha (ex: item inexistente, quantidade negativa ou falta de permissão), a mensagem retorna o motivo exato retornado pelo banco.
- O estoque é debitado corretamente segundo a estratégia FIFO e registrado na tabela `stock_movements`.
- Conectores MCP ("Nosso estoque" / "Meu estoque") operam sem inconsistência de assinatura de banco.

#### Checklist de Aceite
- [x] Lint passando (0 erros ESLint)
- [x] Typecheck passando (0 erros TypeScript)
- [x] Testes unitários passando (32 suites, 266 testes verdes)
- [x] Build de produção concluído com sucesso


### 📱💻 (28/10/2026) Feature: Grid Responsivo e Max-Width para Tablet e Desktop (Issue #46)

#### Arquitetura
```mermaid
graph TD
    A[ListPageNew / StockPageNew] --> B[StockView / ShoppingListView]
    B -->|max-w-6xl mx-auto| C[CategorySection]
    C -->|grid-cols-1 md:grid-cols-2 xl:grid-cols-3| D[ProductCard]
    B -->|max-w-4xl mx-auto| E[ShoppingListItem]
    B -->|fixed dock max-w-4xl| F[Finalize Shopping Dock]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/features/inventory/components/categorySection/CategorySection.tsx` | Aplicação de grid responsivo `grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3` com `data-testid="category-products-grid"` |
| `src/features/inventory/components/categorySection/CategorySection.test.tsx` | Testes unitários para renderização dos produtos em grid e toggle de categorias |
| `src/features/inventory/components/stockView/StockView.tsx` | Contêiner raiz e rolável com `max-w-6xl mx-auto w-full`, padding responsivo `p-2 sm:p-4` e `pb-40` para evitar conflito com FABs |
| `src/features/inventory/components/shoppingListView/ShoppingListView.tsx` | Contêiner raiz, lista rolável e dock de finalização delimitados em `max-w-4xl mx-auto w-full` com padding dinâmico |
| `src/pages/ListPageNew.tsx` | Alinhamento do banner de NFC-e com a largura da lista (`max-w-4xl px-4 pt-4`) |

#### Lógica de Decisão
```text
REGRA 1: Telas mobile (< 768px) mantêm layout em coluna única (grid-cols-1), garantindo conforto e densidade no uso com uma mão.
REGRA 2: Telas tablet (>= 768px) utilizam 2 colunas no estoque (md:grid-cols-2) e centralização de lista em max-w-4xl mx-auto.
REGRA 3: Telas desktop (>= 1280px) expandem o estoque para 3 colunas (xl:grid-cols-3) contidas em max-w-6xl mx-auto, evitando estiramento excessivo dos cards.
REGRA 4: A barra inferior flutuante de finalização de compra acompanha a largura máxima do conteúdo central (max-w-4xl mx-auto) sobre o dock translúcido de largura total.
```

#### Comportamento
- Em telas mobile, os cards de estoque e da lista de compras continuam em lista vertical com touch targets adequados.
- Em tablets e iPads, o estoque se distribui em 2 colunas organizadas por categoria, e a lista de compras é centralizada para leitura ergonômica.
- Em monitores desktop ultrawide ou 1080p+, o estoque se expande em até 3 colunas dentro de 1152px (max-w-6xl), evitando linhas esticadas de ponta a ponta.
- A barra de finalizar compra mantém o fundo translúcido e borda superior por toda a largura da tela, com o botão principal alinhado ao centro junto aos cards da lista.

#### Checklist de Aceite
- [x] Lint passando (0 erros)
- [x] Typecheck passando (0 erros)
- [x] Testes unitários passando (32 suites, 264 testes verdes)
- [x] Build de produção concluído com sucesso
- [x] Conflitos de merge com a branch `main` (após PR #48 e #47) 100% resolvidos

### 🧾 (26/10/2026) Feature: Importação de NFC-e via QR Code para Lista e Finalização (Issue #42)

#### Arquitetura
```mermaid
graph TD
    A[Botão Escanear Nota] --> B[NfceScannerModal - QR Code / Input]
    B --> C[api/nfce - Vercel Edge Proxy SEFAZ]
    C --> D[nfceParser - Normalização de Itens e Total]
    D --> E[receiptMatcher - Match Inteligente com a Lista]
    E --> F[NfceReviewDrawer - Painel de Conferência]
    F -->|Aplicar na Lista| G[Lista Ativa Preenchida + store_price_history]
    G -->|Finalizar Compra| H[RPC Finalize + Histórico + Estoque Atualizado]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `api/nfce.ts` | Edge Function para consulta segura e parsing de NFC-e (SEFAZ-SP) com proteção SSRF e codificação de pipes |
| `src/domain/nfceParser.ts` | Parser puro de HTML da NFC-e (extração de emitente, data, total e itens) |
| `src/domain/nfceParser.test.ts` | Testes unitários do parser com HTML sintético e conversão segura de data local |
| `src/domain/receiptMatcher.ts` | Motor de correspondência 1-para-1 com expansão de abreviações e preservação de validades |
| `src/domain/receiptMatcher.test.ts` | Testes unitários do motor de match |
| `src/services/nfceService.ts` | Cliente frontend para consulta da API `/api/nfce` |
| `src/services/nfceService.test.ts` | Testes unitários do serviço HTTP |
| `src/services/priceHistoryService.ts` | Adicionado `recordNfcePriceHistory` para persistir os preços unitários da nota em `store_price_history` com tags JSDoc completas |
| `src/lib/scannerDetector.ts` | Suporte a leitura de QR Code além de código de barras 1D |
| `src/components/Scanner/NfceScannerModal.tsx` | Modal com mira de câmera para leitura de QR Code ou input de URL/chave com atributos `aria-label` e fallback para conexões não seguras |
| `src/components/Scanner/__tests__/NfceScannerModal.test.tsx` | Testes unitários do modal de scanner e entrada manual acessível |
| `src/components/NfceReviewDrawer/NfceReviewDrawer.tsx` | Gaveta/Bottom Sheet de conferência de itens casados, novos e ausentes com `label` acessível, `focus-within`, `data-testid` e data local sem desvio UTC-3 |
| `src/components/NfceReviewDrawer/__tests__/NfceReviewDrawer.test.tsx` | Testes unitários da gaveta de conferência de NFC-e |
| `src/api/__tests__/nfce.test.ts` | Testes unitários da Edge Function de NFC-e (SSRF, timeout, allowlist de hosts e validação de parâmetros) |
| `src/features/inventory/components/shoppingListView/ShoppingListView.tsx` | Botão "Escanear Nota" na barra de ações |
| `src/pages/ListPageNew.tsx` | Fluxo em 2 etapas: aplica a nota na lista ativa (com banner de revisão) e finaliza com a data de emissão da nota + refresh do `useStockStore` |
| `src/lib/webData.ts` | `applyReceiptMatchToListItem`, suporte a data de compra em `finishShoppingList` e ordenação de `loadShoppingHistory` por `finalizada_em` |

#### Lógica de Decisão
```text
REGRA 1: Validade é sagrada. A nota fiscal não traz datas de validade, portanto o motor de match preserva rigorosamente a validade pré-cadastrada na lista de compras (data ou não se aplica).
REGRA 2: Fluxo em 2 etapas (Confirmar na Gaveta -> Revisar na Lista -> Finalizar Compra). Ao clicar em "Aplicar na Lista", os itens casados têm preços/quantidades atualizados e são marcados como comprados, e os itens novos da nota são adicionados à lista ativa para que o usuário possa revisar nomes e validades antes de finalizar.
REGRA 3: Os preços unitários da nota fiscal são persistidos imediatamente em `store_price_history`, e ao finalizar a compra via RPC, a lista fechada fica no topo do histórico (`loadShoppingHistory` ordenado por `finalizada_em DESC`) e os lotes em `stock_lots` alimentam o histórico de preços do estoque.
REGRA 4: A data efetiva da compra no estoque e no histórico é sincronizada com a data de emissão do cupom fiscal.
```

#### Comportamento
- O usuário clica em "Escanear Nota" na lista de compras.
- Aponta a câmera para o QR Code impresso no cupom fiscal da SEFAZ (ou cola a URL / chave de 44 dígitos).
- O backend consulta a SEFAZ-SP, normaliza os dados e cruza com a lista de compras atual.
- Abre o painel lateral de conferência exibindo itens casados (com novo preço e quantidade, mantendo validades) e novos itens do carrinho.
- Ao clicar em "Aplicar na Lista", a gaveta fecha, os itens aparecem preenchidos e marcados na lista ativa com um banner da nota aplicada, e os preços vão para `store_price_history`.
- O usuário revisa a lista (podendo renomear ou ajustar validades) e clica em "Finalizar compra" para gravar no histórico de compras e no estoque.

#### Checklist de Aceite
- [x] Lint passando (0 erros)
- [x] Typecheck passando (0 erros)
- [x] Testes passando (29 suites, 253 testes verdes)
- [x] Build de produção sem erros
- [x] Apontamentos de code review (SSRF, timeout, acessibilidade, fuso horário UTC-3 e JSDoc) 100% resolvidos e testados

### 🌐 (25/10/2026) Feature: Suporte a OAuth 2.1 para Claude Web e Conectores Remotos MCP (Issue #40)

#### Arquitetura
```mermaid
sequenceDiagram
    participant CW as Claude.ai Web
    participant V as Vercel Edge (api/.well-known, api/oauth/token, api/mcp)
    participant U as Navegador do Usuário (/oauth/authorize)
    participant PG as Postgres (mcp_oauth_codes, mcp_api_keys, RPCs)

    CW->>V: GET /api/mcp (sem auth)
    V-->>CW: 401 Unauthorized + WWW-Authenticate (resource_metadata)
    CW->>V: GET /.well-known/oauth-protected-resource (RFC 9728)
    V-->>CW: Metadata com authorization_servers
    CW->>V: GET /.well-known/oauth-authorization-server (RFC 8414)
    V-->>CW: Metadata com authorization_endpoint e token_endpoint
    CW->>U: Redireciona para /oauth/authorize?response_type=code&code_challenge=...&S256
    U->>PG: rpc create_mcp_oauth_code (autenticado via Supabase Auth)
    PG-->>U: code (mest_code_...)
    U-->>CW: Redireciona com code e state
    CW->>V: POST /api/oauth/token (grant_type=authorization_code, code, code_verifier)
    V->>PG: rpc exchange_mcp_oauth_code (valida PKCE S256 e single-use)
    PG-->>V: Emite token persistente mest_oa_... registrado em mcp_api_keys (365 dias)
    V-->>CW: { access_token: "mest_oa_...", token_type: "Bearer", expires_in: 31536000 }
    CW->>V: POST /api/mcp (Bearer mest_oa_...)
    V->>PG: rpc exchange_mcp_api_key (troca mest_oa_ por JWT curto de 5 min com secret do Vault)
    PG-->>V: Executa tools MCP sob RLS do usuário
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20261025_01_mcp_oauth.sql` | **Criado**: Migration criando tabela `mcp_oauth_codes`, RPCs `create_mcp_oauth_code` e `exchange_mcp_oauth_code` com validação matemática PKCE SHA-256 e emissão de token `mest_oa_` em `mcp_api_keys`, além de atualizar `exchange_mcp_api_key` para aceitar `mest_oa_`. |
| `api/well-known/oauth-protected-resource.ts` | **Criado**: Endpoint Edge servindo metadata RFC 9728 com descoberta dinâmica do origin e headers CORS. |
| `api/well-known/oauth-authorization-server.ts` | **Criado**: Endpoint Edge servindo metadata RFC 8414 com declaração de rotas OAuth 2.1, PKCE S256 e endpoints de token. |
| `api/oauth/token.ts` | **Criado**: Endpoint Edge para troca segura de authorization code e `code_verifier` por `access_token` persistente. |
| `api/mcp.ts` | Atualizado para responder `401 Unauthorized` com header `WWW-Authenticate: Bearer resource_metadata="..."` para auto-descoberta. |
| `vercel.json` | Atualizado com rewrites para `/.well-known/oauth-protected-resource` e `/.well-known/oauth-authorization-server`. |
| `src/lib/mcpOAuth.ts` | **Criado**: Serviço client-side para validação de parâmetros OAuth 2.1 (PKCE S256, redirect_uri, response_type), montagem de URL de callback e invocação da RPC. |
| `src/lib/mcpOAuth.test.ts` | **Criado**: Testes unitários para regras de validação de parâmetros e chamada RPC. |
| `src/pages/OAuthAuthorizePage.tsx` | **Criado**: Tela de consentimento amigável com daisyUI para aprovação de escopos (read/write) e conexão com Claude.ai. |
| `src/pages/OAuthAuthorizePage.test.tsx` | **Criado**: Testes unitários cobrindo fluxos de loading, não-autenticado, parâmetros inválidos, cancelamento e autorização. |
| `src/ComprasWebShell.tsx` | Registrada nova rota `/oauth/authorize`. |
| `src/mcp/auth.ts` | Atualizado `MCP_KEY_PATTERN` para aceitar tokens com prefixo `mest_oa_`. |
| `src/mcp/__tests__/mcp.test.ts` | Adicionado teste garantindo validação e troca de token `mest_oa_`. |
| `package.json` | Script `"test"` atualizado para `"NODE_ENV=test vitest run"`. |

#### Lógica de Decisão
```text
REGRA 1: Clientes remotos e Claude.ai Web descobrem os endpoints via RFC 9728 e RFC 8414 através do header WWW-Authenticate em /api/mcp.
REGRA 2: A autorização exige obrigatoriamente PKCE S256 (code_challenge entre 40 e 128 chars); conexões sem PKCE ou com método plain são rejeitadas.
REGRA 3: O authorization code expira em 10 minutos, é armazenado exclusivamente como hash sha256 e possui uso estritamente único.
REGRA 4: A troca do código por token cria um token persistente mest_oa_ registrado na tabela mcp_api_keys (visível e revogável a qualquer momento pelo usuário no Perfil).
REGRA 5: As requisições de tools MCP com mest_oa_ são trocadas internamente no Postgres por JWTs de 5 minutos assinados pelo Vault, preservando RLS integral e multi-tenant sem qualquer custo adicional.
```

#### Comportamento
- Usuários podem conectar o MeuEstoque diretamente pela interface web do Claude.ai (Conectores Remotos).
- O Claude.ai detecta automaticamente o servidor de autenticação via RFC 9728 / RFC 8414.
- O usuário é levado para a tela de consentimento `/oauth/authorize`, onde pode ver o nome do cliente, o usuário logado e os escopos solicitados.
- Ao clicar em "Autorizar acesso", a RPC valida e gera o código, redirecionando o navegador para o Claude com o código e state.
- O Claude troca o código por um access_token persistente (`mest_oa_...`), que aparece na tela de Perfil do usuário sob "Tokens de Integração (MCP)" com a tag "Claude.ai (OAuth)" e pode ser revogado a qualquer momento.

#### Checklist de Aceite
- [x] Lint passando (0 erros ESLint)
- [x] Testes passando (22 arquivos, 201 testes unitários verdes)
- [x] Build sem erros (`tsc -b && vite build`)

### 🔑 (13/10/2026) Feature: Autenticação Persistente MCP via Personal Access Tokens (Issue #36)

#### Arquitetura
```mermaid
sequenceDiagram
    participant C as Cliente MCP (Claude / Cursor)
    participant V as api/mcp.ts (Vercel Edge Handler)
    participant A as auth.ts (Middleware Auth)
    participant PG as Postgres (Supabase RPC)
    participant T as Tools MCP (List / Stock / Insights)

    C->>V: POST /api/mcp (Bearer mest_pat_xxx)
    V->>A: authenticateRequest(authHeader)
    A->>PG: rpc exchange_mcp_api_key(p_key)
    PG->>PG: sha256 -> verifica ativa -> gera JWT curto (5m, HS256)
    PG-->>A: { access_token, user_id, scopes }
    A->>V: Injeta AuthenticatedContext (RLS via JWT curto)
    V->>T: Executa Tool (valida scopes read/write via extractContext)
    T-->>C: Retorna resposta da tool
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20261012_01_mcp_api_keys.sql` | **Criado**: Migration criando tabela `mcp_api_keys`, RLS, índices e RPCs seguras `create_mcp_api_key`, `revoke_mcp_api_key`, `revoke_all_mcp_api_keys` e `exchange_mcp_api_key`. |
| `src/lib/mcpKeys.ts` | **Criado**: Serviço client-side para listar, criar e revogar chaves MCP, utilitários de status e construtor de config JSON. |
| `src/lib/mcpKeys.test.ts` | **Criado**: Testes unitários para regras de status, serialização de config e tratamento de erros do serviço de chaves. |
| `src/components/McpKeysSection/McpKeysSection.tsx` | **Criado**: Componente de UI no Perfil para criação de chaves (nome, validade, escopo somente leitura), modal com segredo exibido uma única vez, ações de cópia e revogação. |
| `src/components/McpKeysSection/McpKeysSection.test.tsx` | **Criado**: Testes unitários de renderização, criação, exibição modal e revogação do componente UI. |
| `src/pages/ProfilePage.tsx` | Substituída a geração simples de token temporário pelo componente `McpKeysSection`. |
| `src/mcp/auth.ts` | Middleware refatorado para suportar chaves persistentes `mest_pat_...` (com troca por JWT de 5m no Postgres) mantendo compatibilidade legada com sessões. |
| `src/mcp/context.ts` | **Criado**: Utilitários `extractContext` e `extractWriteContext` para isolamento seguro do contexto MCP e validação de escopos `read` e `write`. |
| `src/mcp/tools/list.ts` | Atualizado para usar `extractWriteContext` em operações de mutação (add, update, delete, finalize). |
| `src/mcp/tools/stock.ts` | Atualizado para usar `extractWriteContext` na tool `consume_stock_fifo`. |
| `src/mcp/tools/insights.ts` | Atualizado para usar `extractContext` compartilhado. |
| `src/mcp/__tests__/mcp.test.ts` | Atualizado com testes completos cobrindo rejeição de chaves inválidas/malformadas, troca por JWT curto e controle de escopos. |
| `api/mcp.ts` | Refatorado para tratamento centralizado de `McpAuthError` com retorno 401 limpo e tipagem estrita de contexto. |
| `docs/features/feature-mcp-persistent-tokens.md` | **Criado**: Documentação detalhada da feature, garantias de segurança, diagramas e passos de setup. |
| `docs/ai/04_RPC_CONTRACTS.md` | Documentados contratos das novas RPCs de autenticação MCP. |
| `docs/ai/05_DATABASE_MAP.md` | Atualizado mapa do banco com a tabela `mcp_api_keys`. |

#### Lógica de Decisão
```text
REGRA 1: Clientes MCP utilizam chaves com prefixo mest_pat_ e 43 caracteres base64url (256 bits de entropia).
REGRA 2: A chave secreta completa nunca é salva em texto puro no banco de dados; apenas seu hash sha256 é persistido.
REGRA 3: O servidor MCP troca a chave por um JWT assinado internamente no Postgres (validade de 5 minutos) usando o segredo mcp_jwt_secret do Vault, sem necessidade de chaves de serviço expostas no Vercel Edge.
REGRA 4: Todas as ferramentas MCP executam sob o contexto RLS do usuário associado à chave, aplicando isolamento multi-tenant estrito.
REGRA 5: Chaves com escopo somente leitura (read) têm acesso negado imediatamente ao tentar acionar ferramentas de modificação (extractWriteContext).
```

#### Comportamento
- Usuários podem gerar múltiplos Personal Access Tokens (PATs) no painel de Perfil, especificando nome, prazo de validade (30, 90 ou 365 dias) e permissão de leitura/escrita.
- A chave é exibida uma única vez em modal dedicado, com botões para cópia da chave, da configuração JSON para clientes MCP e de prompt pré-formatado para agentes de IA.
- A lista de chaves exibe o prefixo identificador, data de criação, último uso e badges dinâmicos de status (Ativa, Expira em breve, Expirada, Revogada).
- O usuário pode revogar chaves individualmente ou em lote ("Revogar todas").
- Requisições MCP com chave revogada ou expirada são rejeitadas imediatamente com HTTP 401.

#### Checklist de Aceite
- [x] Migration criada com tabela, índices, RLS e RPCs seguras com `SECURITY DEFINER`.
- [x] Zero erros de ESLint (`npm run lint`).
- [x] Zero erros de TypeScript (`npm run typecheck`).
- [x] 100% de aprovação nos testes unitários (`npm test` cobrindo mcp, mcpKeys e McpKeysSection).
- [x] Build de produção concluído com sucesso (`npm run build`).

### 📝 (12/10/2026) Feature: Edição do Nome de Itens na Lista de Compras

#### Arquitetura
```mermaid
graph TD
    A["ShoppingListItem (UI Inline Edit)"] -->|"onUpdateName(itemId, newName)"| B["ShoppingListView"]
    B -->|"onUpdateItemName"| C["ListPageNew (handleUpdateItemName)"]
    C -->|"Update Otimista (setShoppingItems)"| D["Estado Local"]
    C -->|"updateListItemName"| E["webData.ts"]
    E -->|"UPDATE items (nome, marca, produto_base)"| F["Supabase DB"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/features/inventory/components/shoppingListItem/ShoppingListItem.tsx` | Adicionado modo de edição inline para o nome do item com botão de lápis, input de texto com autoFocus, atalhos de teclado (Enter salva, Esc cancela), botões de confirmação/cancelamento e callback `onUpdateName`. |
| `src/features/inventory/components/shoppingListItem/ShoppingListItem.test.tsx` | **Criado**: 8 testes unitários cobrindo abertura da edição (por botão ou clique no nome), persistência (botão e Enter), cancelamento (botão e Esc), prevenção de updates sem alteração. |
| `src/features/inventory/components/shoppingListView/ShoppingListView.tsx` | Adicionada prop `onUpdateItemName` na interface e repassada ao `ShoppingListItem`. |
| `src/pages/ListPageNew.tsx` | Implementado `handleUpdateItemName` com update otimista no estado da lista e chamada a `updateListItemName` persistindo no Supabase com toast de feedback. |

#### Lógica de Decisão
```text
REGRA 1: Ao clicar no nome ou no botão de lápis do item (fora do modo bulk), ativa-se o input de edição com o valor atual preenchido.
REGRA 2: Salvar aplica trim() no texto; se o nome for válido e diferente do original, dispara updateListItemName(itemId, novoNome).
REGRA 3: O updateListItemName re-extrai automaticamente marca e produto_base para manter a integridade do catálogo e cotações Tenda.
REGRA 4: Em caso de falha de rede, o estado local da lista é revertido para o valor original via refreshItems().
```

#### Comportamento
- O usuário agora pode editar o nome de qualquer item já existente na lista de compras diretamente no card.
- A edição pode ser acionada clicando no ícone de lápis ou diretamente sobre o nome do item.
- Salva ao clicar no botão "✓", ao teclar Enter ou ao perder o foco (blur).
- Cancela sem alterar ao clicar em "✕" ou ao teclar Escape.
- Exibe notificação de confirmação (Toast) informando o novo nome do item.

#### Checklist de Aceite
- [x] Lint passando (`npm run lint` com zero erros)
- [x] Typecheck passando (`npm run typecheck` com zero erros)
- [x] Testes unitários passando (`ShoppingListItem.test.tsx` 8/8)
- [x] Build de produção sem erros (`npm run build`)

### 📝 (14/09/2026) Correção: Build da Vercel (Dependências)

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `package.json` | Adicionado `@modelcontextprotocol/server` como dependência para satisfazer a exigência (peer dependency) do `mcp-handler`. |
| `yarn.lock`, `pnpm-lock.yaml` | Deletados para forçar a Vercel a usar o `npm` (referência do `package-lock.json`). |

#### Lógica de Decisão
```text
REGRA: Projetos Vercel se confundem quando há múltiplos lockfiles (yarn.lock + package-lock.json). A Vercel escolhe Yarn por padrão, o que gera inconsistências no build de workspaces ou dependências faltantes. O correto é manter apenas package-lock.json.
```
### 📝 (14/09/2026) Correção: Cálculo de Total no Tenda Atacado

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/pages/ListPageNew.tsx` | Correção na aplicação de preço e troca de marca via Tenda |

#### Lógica de Decisão
```text
REGRA: Cotações do Tenda retornam preço UNITÁRIO. Ao aplicar o preço para itens com quantidade > 1, o sistema deve multiplicar pela quantidade do item na lista.
```

#### Comportamento
- O sistema antes atualizava o `preco_total` com o valor unitário da cotação
- Agora, a função `handleApplyTendaPrice` aciona `fireUpdateItemUnitPrice` (em vez de `fireUpdateItemPrice`), que realiza a multiplicação da quantidade inserida pelo valor unitário recebido.

#### Checklist de Aceite
- [x] Lint passando
- [x] Testes passando
- [x] Build sem erros
### 🤖 (14/09/2026) Feature: Servidor MCP Serverless (Integração de IA)

#### Arquitetura
```mermaid
graph TD
    A["Agente IA"] -->|"POST /api/mcp (JWT Bearer)"| B["api/mcp.ts (Vercel)"]
    B -->|"auth.ts (Validação)"| C["Supabase Auth"]
    C -->|"Contexto RLS"| D["Tools MCP"]
    D -->|"RPC e queries"| E["Supabase DB"]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `MCP_PLAN.md` | **Criado**: Plano de ação detalhado para a implementação do MCP. |
| `api/mcp.ts` | **Criado**: Entry point Serverless para o MCP, expondo o Streamable HTTP transport via `mcp-handler`. |
| `src/mcp/auth.ts` | **Criado**: Middleware de autenticação JWT injetando cliente Supabase com RLS ativado. |
| `src/mcp/tools/list.ts` | **Criado**: Tools para gestão completa da lista de compras (adicionar, listar, marcar, finalizar). |
| `src/mcp/tools/stock.ts` | **Criado**: Tools para consumo, listagem e verificação de vencimento no estoque. |
| `src/mcp/tools/insights.ts` | **Criado**: Tools para relatórios de consumo, gastos e tendências de preço (Tenda). |
| `docs/ai/01_ARCHITECTURE_AND_DATA.md` | **Modificado**: Documentada nova arquitetura de acesso MCP. |
| `.env.example` e `.env` | **Modificado**: Adicionadas variáveis do Supabase exclusivas para o servidor backend. |

#### Lógica de Decisão
```text
REGRA 1: O servidor MCP nunca usa a chave service_role pública para acessar o Supabase; o cliente deve enviar seu próprio JWT no cabeçalho Authorization para manter a integridade do RLS.
REGRA 2: Utiliza `mcp-handler` e Vercel Serverless Functions para expor a API usando o padrão HTTP Transport Serverless.
REGRA 3: O contexto injeta o `group_id` ativo, dispensando parâmetros repetitivos nas chamadas MCP e garantindo queries seguras.
```

#### Comportamento
- O sistema expõe na rota `/api/mcp` um endpoint aderente à especificação oficial do Model Context Protocol (MCP).
- Permite que o Claude Desktop, Cursor, Antigravity ou outros agentes controlem o app interagindo diretamente via ferramentas registradas e validadas por `zod`.

#### Checklist de Aceite
- [x] Variáveis de ambiente configuradas no `.env`.
- [x] Arquivos base e tools programadas em TypeScript.
- [x] O middleware Auth garante a proteção dos dados via RLS.
- [x] Dependência incluída no arquivo (Nota: NPM install de mcp-handler encontrou 403 Forbidden pelo bloqueio de rede no ambiente simulado, mas as instruções e scripts locais estão prontas para o desenvolvedor usar assim que rodar npm install).


### 🏷️ (13/09/2026) Bugfix: Preparação Dicionário de Produtos (Fase 3)
### 📊 (13/09/2026) Feature: Dicionário Global de Marcas e Histórico de Preços (Fase 3)

#### Arquitetura
```mermaid
graph TD
    A["TendaPriceDrawer (Cotação)"] -->|"Cotações obtidas"| B["priceHistoryService.recordStorePriceHistory"]
    B -->|"Upsert idempotente diário"| C["store_price_history (Supabase DB)"]
    D["SessionBootstrap"] -->|"syncBrandDictionaryFromSupabase"| E["global_brands (Supabase DB)"]
    E -->|"Carrega marcas & aliases"| F["brandDictionaryService (Cache Local)"]
    A -->|"getPriceHistoryForBaseProduct"| C
    A -->|"calculatePriceTrend"| G["Badge de Tendência (↓ % / ↑ % / = Estável)"]
```

#### Arquivos Modificados / Criados

| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20260913_01_phase_3_global_dictionary_and_price_history.sql` | **Criado**: Migration criando `global_brands` (com aliases), `global_base_products` e `store_price_history` com RLS e índices. |
| `src/services/priceHistoryService.ts` | **Criado**: Serviço para persistência de histórico de cotações por filial, consulta temporal e cálculo de tendência de preço. |
| `src/services/priceHistoryService.test.ts` | **Criado**: Testes unitários para cálculo de tendências, desconsideração de data atual e consulta de histórico. |
| `src/services/brandDictionaryService.ts` | Atualizado para carregar de `global_brands` com aliases e gravar descobertas em ambas as tabelas para retrocompatibilidade. |
| `src/services/brandDictionaryService.test.ts` | Adicionados testes de sincronização de aliases e resolução de nomes canônicos. |
| `src/components/TendaPriceDrawer/TendaPriceDrawer.tsx` | Integrada gravação assíncrona de histórico de cotações e badge visual de tendência de preço nos cards de ofertas. |
| `src/components/SessionBootstrap.tsx` | Refatorado para arrow function e controle com `syncedUserIdRef` para evitar syncs duplicados em refresh de tokens. |
| `src/components/__tests__/SessionBootstrap.test.tsx` | **Criado**: Testes unitários para ciclo de vida de autenticação e disparo isolado do sync de marcas. |
| `src/services/tendaService.test.ts` | Adicionados 16 testes de tabela cobrindo exclusões e compatibilidade de `DERIVATIVE_WORDS` e relevância semântica. |

#### Lógica de Decisão
```text
REGRA 1: Cotações realizadas na gaveta lateral são gravadas assincronamente em `store_price_history` com constraint UNIQUE por (loja, filial_id, produto_nome, data_cotacao).
REGRA 2: O cálculo de tendência compara o preço atual com a cotação imediatamente anterior do mesmo produto base/marca (ignorando cotações da data corrente).
REGRA 3: O dicionário de marcas sincroniza a partir de `global_brands` suportando arrays de aliases para mapeamento flexível de marcas variantes.
REGRA 4: O SessionBootstrap dispara a sincronização de marcas apenas na primeira autenticação ou na troca de usuário autenticado (`session.user.id !== syncedUserIdRef.current`), evitando chamadas desnecessárias em refreshes de token.
```

#### Comportamento
- Toda cotação realizada no Tenda alimenta o histórico de preços da filial no Supabase sem travar a navegação do usuário.
- Produtos cotados que já possuem histórico prévio exibem indicadores visuais de variação (ex: `↓ 5.2%` ou `↑ 10%`) comparando com o último preço visto.
- O sistema de reconhecimento de marcas agora suporta múltiplos aliases mapeados para a marca canônica.
- O filtro semântico possui regras testadas e documentadas contra falsos positivos em derivados.

#### Checklist de Aceite
- [x] Migration criada com RLS e backfill automático de dados existentes.
- [x] Zero erros de ESLint (`npm run lint`).
- [x] Zero erros de TypeScript (`npm run typecheck`).
- [x] Testes unitários cobrindo SessionBootstrap, histórico de preços, aliases e palavras derivadas passando com 100% de sucesso (69/69).
- [x] Build de produção concluído com sucesso (`npm run build`).

#### Arquitetura
```mermaid
graph TD
    A["SessionBootstrap"] -->|"onAuthStateChange (SIGNED_IN)"| B["syncBrandDictionaryFromSupabase"]
    C["isProductSemanticallyRelevant"] -->|"Filtro expandido (Bolo, Torta, etc.)"| D["Cotação mais precisa"]
```

#### Arquivos Modificados / Criados

| Arquivo | Mudança / Propósito |
|---|---|
| `src/components/SessionBootstrap.tsx` | Movida a chamada `syncBrandDictionaryFromSupabase` para dentro do listener de autenticação, prevenindo falha silenciosa de RLS. |
| `src/services/tendaService.ts` | Adicionadas palavras derivativas (`bolo`, `torta`, `palha`, `pure`, `flocos`, `pudim`, `iogurte`, `vitamina`, `conserva`) ao `DERIVATIVE_WORDS` para evitar falsos positivos na comparação semântica. |

#### Lógica de Decisão
```text
REGRA 1: Sincronização do dicionário com o Supabase só deve ocorrer *após* a resolução do estado de autenticação, para respeitar políticas de RLS `TO authenticated`.
REGRA 2: Produtos derivativos compostos (ex: "Bolo de Cenoura") não devem ser considerados como alternativas válidas para ingredientes base (ex: "Cenoura").
```

#### Comportamento
- O dicionário de marcas agora carrega de forma confiável após o login, em vez de falhar silenciosamente no mount inicial da aplicação.
- A cotação de ingredientes puros (como "Cenoura 200g") não retorna mais produtos processados não relacionados (como "Bolo Cenoura Bauducco").

#### Checklist de Aceite
- [x] Sincronização rodando no momento correto da sessão.
- [x] Testes passando e build concluído.
- [x] O terreno agora está totalmente livre e validado para a continuação da Fase 3.


### 🏷️ (13/09/2026) Feature: Dicionário Dinâmico de Marcas & Comparação de Preços Tenda (Fase 2)

#### Arquitetura
```mermaid
graph TD
    A["SessionBootstrap"] -->|"syncBrandDictionaryFromSupabase (Startup)"| B["brand_dictionary (Supabase DB)"]
    B -->|"Carrega marcas ativas"| C["brandDictionaryService (Cache em Memória)"]
    D["Tenda Search API"] -->|"recordDiscoveredBrands (Batch Upsert)"| B
    E["ListPageNew / Parser / Barcode"] -->|"extractProductParts"| C
    E -->|"Persiste marca & produto_base"| F["items & product_catalog (DB)"]
    G["TendaPriceDrawer"] -->|"quoteShoppingItemOnTenda"| H["tendaService"]
    H -->|"Busca por produto_base + Compara marca solicitada vs mais barata"| I["Oferta Mesma Marca + Alternativa Mais Barata"]
```

#### Arquivos Modificados / Criados

| Arquivo | Mudança / Propósito |
|---|---|
| `src/services/brandDictionaryService.ts` | Adicionado carregamento de inicialização via Supabase (`syncBrandDictionaryFromSupabase`), registro em lote com `upsert ignoreDuplicates` (`recordDiscoveredBrands`) e suporte a regex unicode. |
| `src/services/tendaService.ts` | Chamada em lote para registrar marcas descobertas e busca por produto_base mantendo alternativas de marcas. |
| `src/lib/webData.ts` | Persistência e leitura das colunas `marca` e `produto_base` na tabela `items`. |
| `src/lib/barcodeService.ts` | Persistência de `marca` e `produto_base` no `product_catalog`. |
| `src/components/SessionBootstrap.tsx` | Background sync do dicionário no login. |
| `src/components/TendaPriceDrawer/TendaPriceDrawer.tsx` | Banner verde de economia com botão "Trocar Marca" e link direto para o produto. |

#### Lógica de Decisão
```text
REGRA 1: Ao inicializar a sessão, carregar todas as marcas ativas de `brand_dictionary` em cache local (Set/Map).
REGRA 2: Ao extrair partes do produto (`extractProductParts`), isolar a marca e definir `produto_base`.
REGRA 3: Ao buscar no Tenda, cotar pelo `produto_base` para trazer alternativas mais baratas, destacando a marca original quando solicitada.
REGRA 4: Marcas novas descobertas na API são salvas em lote via `.upsert({ onConflict: 'nome_normalizado', ignoreDuplicates: true })` sem poluição 409 na rede.
```

#### Comportamento
- Usuário vê oferta da marca solicitada ou genérica.
- Se houver marca alternativa compatível mais barata com economia relevante, exibe banner verde com cálculo de economia, foto da nova marca e botão "Trocar Marca".
- Clicar em "Usar Preço" na oferta original atualiza apenas o valor do item.
- Clicar em "Trocar Marca" (ou "Usar" em outra opção da lista) promove o produto no drawer (atualizando imagem, nome e link) e **atualiza tanto o nome quanto o preço do item na lista de compras**, sincronizando `marca` e `produto_base` no banco de dados.
- Requisições na aba Network totalmente limpas (sem erros 409 de conflito).

#### Checklist de Aceite
- [x] Testes unitários passando (`npx vitest run`)
- [x] Lint passando com 0 erros (`npm run lint`)
- [x] Build de produção passando (`tsc -b && vite build`)
- [x] Validação E2E no navegador (DevTools MCP) confirmando banner verde, troca de marca e ausência de erros 409.

### 🛒 (13/09/2026) Feature: Cotação de Preços no Tenda Atacado na Lista de Compras

#### Arquitetura
```mermaid
graph TD
    A["ListPageNew (Lista de Compras)"] --> B["ShoppingListView"]
    B -->|"Botão Preços Tenda"| C["TendaPriceDrawer"]
    C -->|"Consulta CEP (ex: 13064-789)"| D["tendaService: resolveTendaBranchByCep"]
    D -->|"/api/tenda"| E["Vite Proxy (Dev) / Vercel Edge api/tenda.ts (Prod)"]
    E -->|"API Pública Tenda"| F["Loja Ceasa - Campinas (#40) + Frete R$ 14,90"]
    C -->|"quoteShoppingItemOnTenda"| D
    D -->|"Extrai Medida + Filtra Tamanho + Ordena Menor Preço"| G["Top 5 Ofertas Mais Baratas"]
    G -->|"Exibe 'A partir de R$ X,XX' + Link Direto"| C
    C -->|"Usar Preço"| A
```

#### Arquivos Modificados / Criados

| Arquivo | Mudança / Propósito |
|---|---|
| `api/tenda.ts` | **Criado**: Proxy serverless Vercel Edge com CORS liberado e cache de 5 minutos para as rotas do Tenda Atacado. |
| `vite.config.ts` | Adicionado proxy `/api/tenda` para desenvolvimento local apontando para `https://api.tendaatacado.com.br/api`. |
| `src/services/tendaService.ts` | **Criado**: Serviço tipado para resolução de filial por CEP, busca de produtos, extração de peso/medida e cotação inteligente. |
| `src/services/tendaService.test.ts` | **Criado**: 12 testes unitários cobrindo extração de medidas, filtro estrito de peso e ordenação por menor preço. |
| `src/components/TendaPriceDrawer/TendaPriceDrawer.tsx` | **Criado**: Drawer lateral com cotação dos itens da lista, badge da loja/frete, links oficiais e botão para sincronizar preço. |
| `src/components/TendaPriceDrawer/TendaPriceDrawer.test.tsx` | **Criado**: Testes unitários para renderização e aplicação de preços. |
| `src/features/inventory/components/shoppingListView/ShoppingListView.tsx` | Adicionado botão de ação "Preços Tenda". |
| `src/pages/ListPageNew.tsx` | Integração do estado do Drawer, mapeamento de itens da lista e handlers para aplicar preço unitário ou em lote. |

#### Lógica de Decisão
#### Lógica de Decisão e Cache
```text
RESOLUÇÃO DE LOJA:
1. Usuário informa CEP (padrão: 13064-789).
2. API shipping-options identifica a filial de entrega (Ceasa - Campinas, ID 40) e frete.

FILTRAGEM DE PESO E PREÇO:
1. Extrai peso/medida do item da lista (ex: "Arroz Namorado 5kg" -> 5kg).
2. Busca na API do Tenda para a filial identificada.
3. Filtra apenas produtos com embalagem equivalente (evita falso positivo de 1kg ao cotar 5kg).
4. Ordena os candidatos pelo MENOR PREÇO (não pelos primeiros da vitrine).
5. Retorna o produto mais em conta como recomendado e lista os top 5 alternativos com links.

ESTRATÉGIA DE CACHE (EXPIRAÇÃO À MEIA-NOITE):
1. Preços e ofertas no atacado valem para o mesmo dia e expiram rigorosamente às 23:59:59.999.
2. Na virada do dia (00:00), o cache do localStorage descarta os dados e exige nova cotação.
3. Durante o mesmo dia, reabrir a gaveta ou navegar no app traz os dados instantaneamente (0ms sem requisição de rede).
4. Botão "Recotar Todos" ou "Tentar novamente" utiliza `bypassCache = true` para forçar busca fresca na API.
5. Na borda (Vercel Edge `api/tenda.ts`), o cabeçalho Cache-Control é dinamicamente calculado com `s-maxage` até a meia-noite (máx 7200s), evitando tráfego repetido na API do Tenda para todos os usuários.
6. Fila sequencial com throttle de 250ms entre produtos previne disparos concorrentes massivos.
```

#### Comportamento
- Botão "Preços Tenda" na Lista de Compras abre a gaveta lateral de cotação.
- Sistema consulta a filial e o frete correspondente ao CEP informado.
- Cada item da lista é pesquisado e exibe o menor valor ("A partir de R$ XX,XX"), link externo para conferir no site do Tenda Atacado e botão "Usar Preço".
- Resumo com subtotal dos itens cotados, frete estimado e total da compra.
- Respostas em cache válidas durante o dia corrente com aviso visual "(Preços válidos até as 23:59 de hoje)".

#### Checklist de Aceite
- [x] Zero erros TypeScript e ESLint (`npm run check` passando limpo).
- [x] Testes unitários adicionados e passando (`vitest run`).
- [x] Testes unitários adicionados e passando (19 testes cobrindo serviço, cache até meia-noite e gaveta).
- [x] Build de produção sem erros (`npm run build`).
- [x] Filtro estrito de peso/medida evitando distorções de embalagem (1kg vs 5kg).
- [x] Links oficiais para o Tenda com target blank.
- [x] Cache diário com expiração à meia-noite e bypassCache ao recotar.
- [x] Throttling de 250ms e travas atômicas com useRef prevenindo disparos em loop.


### 📝 (24/04/2026) Contexto Dinâmico (Meu vs Nosso Estoque)

#### Arquitetura
```mermaid
graph TD
    A["useAuthStore (userId)"] --> C["useAppMode()"]
    B["useGroupStore (groupId)"] --> C
    C -->|mode, appTitle, prefix| D["ComprasWebShell"]
    C -->|appTitle| E["AppHeader"]
    C -->|appTitle| F["InventoryFeatureApp"]
    C -->|appTitle| G["LoginPage"]
    D -->|"useSubdomainSync()"| H["document.title + URL sync"]
    I["sessionRules.ts"] -->|shouldSyncSubdomain| H
```

#### Arquivos Modificados / Criados

| Arquivo | Mudança / Propósito |
|---|---|
| `src/hooks/useAppMode.ts` | **Criado**: Hook central que determina modo (solo/shared) baseando-se no userId e groupId. |
| `src/hooks/useSubdomainSync.ts` | **Criado**: Hook para trocar a URL (via history.replaceState) e título da página dinamicamente. |
| `src/domain/sessionRules.ts` | Adicionada lógica de validação `shouldSyncSubdomain`. |
| `src/ComprasWebShell.tsx` | Aplica o hook de sincronização e injeta título dinâmico na Navbar. |

#### Lógica de Decisão
```
SE (userId existe E groupId existe) → "Nosso Estoque" (nossoestoque.apenasgabs.dev)
SE (groupId NÃO existe)             → "Meu Estoque"  (meuestoque.apenasgabs.dev)
```

#### Comportamento
- **Produção**: O subdomínio troca dinamicamente entre `meuestoque` e `nossoestoque` sem F5 (via History API).
- **Localhost/Preview**: O sistema detecta domínios não mapeados e não interfere na URL.
- **Transição**: A troca ocorre assim que o estado do grupo muda no Zustand.

#### Checklist de Aceite
- [x] O `AppHeader` exibe "Nosso Estoque" se em grupo.
- [x] O App não recarrega (Sem F5) na troca de contexto.
- [x] O TypeScript compila sem erros.
- [x] Testes E2E suportam ambos os títulos.

---

### 📝 (24/04/2026) Sincronização de Sessão (Bootstrap)

#### Lógica de Decisão
```
No carregamento inicial (mount):
1. Pega usuário atual do Supabase.
2. Lê a snapshot persistida localmente (getPersistedGroupSnapshotForUser).
3. Chama restoreGroupContext para sincronizar com o banco.
4. Redireciona para /list (se tem grupo) ou /group (se não tem grupo).
```

#### Arquivos Modificados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/components/SessionBootstrap.tsx` | Contém o hook de inicialização da sessão e orquestração de grupos. |

---

> **DICA PARA A IA:** Ao implementar novas lógicas de estado global, pense se elas afetam `docs/ai/01_ARCHITECTURE_AND_DATA.md` ou `docs/ai/02_UX_AND_BUSINESS_RULES.md` e sinta-se livre para atualizar esses arquivos também.

### 📝 (24/04/2026) Correção de RLS em `items` + saneamento de contexto de lista

#### Arquitetura
```mermaid
graph TD
        A[SessionBootstrap/Login/Register] --> B[restoreGroupContext]
        B --> C[setGroup(groupId)]
        B --> D[setListId(context.listId or null)]
        E[ListPage/ListPageNew] --> F[ensureActiveListForGroup(groupId)]
        F --> G[setListId(activeListId)]
        G --> H[addListItem -> public.items]
        I[Migration phase_a_v2_rls_policy_cleanup] --> J[remove políticas legadas]
        I --> K[recria políticas V2 authenticated]
        K --> H
```

#### Arquivos Modificados / Criados

| Arquivo | Mudança / Propósito |
|---|---|
| `src/components/SessionBootstrap.tsx` | Remove fallback de `listId` persistido de outro contexto e mantém `listId` alinhado ao grupo resolvido. |
| `src/pages/LoginPage.tsx` | Remove fallback de `lastListId/listId` persistidos quando `context.group` já foi resolvido. |
| `src/pages/RegisterPage.tsx` | Mesmo ajuste do Login para evitar reaproveitar lista de outro grupo após autenticação. |
| `src/pages/ListPage.tsx` | Passa a resolver sempre a lista ativa pelo `groupId` antes de carregar/adicionar itens. |
| `src/pages/ListPageNew.tsx` | Mesma proteção da `ListPage`, com sincronização explícita de `setListId(activeListId)`. |
| `supabase/migrations/20260424_01_phase_a_v2_rls_policy_cleanup.sql` | Limpeza de policies legadas e padronização das policies V2 (authenticated) para `items`, `shopping_lists`, `stock_items`, `stock_lots`, `stock_movements`, `product_catalog`. |

#### Lógica de Decisão
```text
SE contexto do grupo foi resolvido (context.group existe)
    ENTÃO usar apenas context.listId (ou null)
    E NÃO reutilizar listId persistido de sessão anterior.

SE página de lista carregar com groupId
    ENTÃO sempre resolver activeListId via ensureActiveListForGroup(groupId)
    E sincronizar store com esse activeListId.

SE banco tiver políticas legadas + V2 na mesma tabela
    ENTÃO remover legadas
    E manter apenas política canônica V2 para role authenticated.
```

#### Comportamento
- O app não tenta mais inserir em `items` usando `list_id` antigo de outro grupo/sessão.
- A entrada na lista agora depende sempre da lista ativa real do grupo atual.
- O banco ficou com um conjunto único e consistente de policies RLS V2.
- O cenário que gerava `new row violates row-level security policy for table "items"` por desvio de contexto foi mitigado.

#### Checklist de Aceite
- [x] Policies legadas removidas nas tabelas-alvo.
- [x] Policies V2 recriadas e validadas (`authenticated`).
- [x] Migração aplicada no Supabase (`phase_a_v2_rls_policy_cleanup`).
- [x] Fluxo de bootstrap/login/register sem fallback perigoso de `listId`.
- [x] List pages resolvendo lista ativa por `groupId`.

---

### 📝 (03/05/2026) Arquitetura E2E com State Injection

> Documentacao completa: `docs/ai/06_E2E_TESTING.md`

#### Arquitetura
```mermaid
graph TD
    subgraph "state/"
        S1["auth.state"] --> DB["Supabase Admin"]
        S2["group.state"] --> DB
        S3["list.state"] --> DB
        S4["stock.state"] --> DB
        S5["cleanup.state"] --> DB
    end
    subgraph "screens/"
        SC1["auth.screen"]
        SC2["group.screen"]
        SC3["list.screen"]
        SC4["stock.screen"]
    end
    subgraph "scenarios/"
        T1["auth.spec (7)"]
        T2["groups.spec (8)"]
        T3["list.spec (7)"]
        T4["stock.spec (7)"]
        T5["flows.spec (3)"]
    end
    T1 --> S1 & SC1
    T2 --> S2 & SC2
    T3 --> S3 & SC3
    T4 --> S4 & SC4
    T5 --> S1 & S4 & SC1 & SC3 & SC4
```

#### Arquivos Criados

| Diretorio | Arquivo | Proposito |
|---|---|---|
| `e2e/config/` | `supabaseAdmin.ts` | Cliente admin com `service_role` key |
| `e2e/fixtures/` | `testData.ts` | Geradores deterministicos de dados de teste |
| `e2e/state/` | `auth`, `group`, `list`, `stock`, `cleanup` | Seed/cleanup direto no Supabase |
| `e2e/screens/` | `auth`, `group`, `list`, `stock`, `navigation`, `profile` | Acoes atomicas de UI |
| `e2e/scenarios/` | `auth`, `groups`, `list`, `stock`, `flows` | 32 cenarios E2E declarativos |

#### Scripts NPM Adicionados

| Script | Descricao |
|---|---|
| `npm run e2e:auth` | 7 testes de autenticacao |
| `npm run e2e:groups` | 8 testes de gestao de grupos |
| `npm run e2e:list` | 7 testes de lista de compras |
| `npm run e2e:stock` | 7 testes de estoque |
| `npm run e2e:flows` | 3 testes cross-domain |
| `npm run e2e:all` | Todos os 32 testes |

#### Logica de Decisao
```text
SEED: Sempre via supabaseAdmin (service_role) para bypasear RLS.
SCREEN: Funcoes puras, 1 acao por funcao, sem estado interno.
SCENARIO: Composicao declarativa de state + screen.
ISOLAMENTO: Cada test.describe cria seu usuario/grupo; afterAll limpa tudo.
```

#### Checklist de Aceite
- [x] TypeScript compila com zero erros (`tsc --noEmit`).
- [x] 32 cenarios implementados em 5 dominios.
- [x] 6 arquivos de screen com funcoes atomicas.
- [x] 5 arquivos de state com seed/cleanup via admin API.
- [x] Scripts NPM adicionados ao `package.json`.
- [x] Documentacao completa em `docs/ai/06_E2E_TESTING.md`.
- [x] `.env.example` atualizado com variaveis necessarias.



### 📝 (04/05/2026) Melhorias na Gestão de Grupos

#### Arquitetura
```mermaid
graph TD
    A[ProfilePage] -->|Gerenciar Grupos| B[GroupPage]
    B -->|Join/Create| C[Supabase Groups]
    B -->|Leave| D[group_members DELETE]
    B -->|Delete| E[groups DELETE]
    B -->|Switch| F[useGroupStore setGroup]
```

#### Arquivos Modificados / Criados

| Arquivo | Mudança / Propósito |
|---|---|
| `src/pages/ProfilePage.tsx` | Adicionado link "Gerenciar Grupos" para facilitar acesso. |
| `src/pages/GroupPage.tsx` | Layout reorganizado; Adicionados botões "Sair" e "Excluir" na lista de grupos. |
| `src/lib/webData.ts` | Adicionada função `deleteGroup`. |
| `supabase/migrations/20260504_01_allow_group_deletion.sql` | **Criado**: Habilita política RLS para exclusão de grupos por membros; Backfill de `created_by` usa o membro mais antigo (`entrou_em`). |

#### Lógica de Decisão
```text
SAIR: Remove apenas o vínculo do usuário (group_members).
EXCLUIR: Remove o grupo e TODOS os dados relacionados (CASCADE). Exige confirmação.
VISIBILIDADE: Join/Create sempre disponíveis no GroupPage, independente do estado ativo.
```

#### Comportamento
- Usuário pode gerenciar múltiplos grupos sem ser bloqueado pelo estado "em grupo".
- Acesso rápido via Perfil -> Gerenciar Grupos.
- Confirmações críticas para evitar perda de dados.

#### Checklist de Aceite
- [x] Link no perfil funcionando.
- [x] Botão "Sair" remove do grupo e limpa estado se ativo.
- [x] Botão "Excluir" remove permanentemente e limpa estado.
- [x] Layout do `GroupPage` responsivo e intuitivo.
- [x] Migration de RLS criada.
- [x] TypeScript compila sem erros nos arquivos alterados.

---

### 📝 (04/05/2026) Redesign dos Cards de Estoque

#### Arquitetura (Layout do Card)
```mermaid
graph TD
    A[ProductCard] --> B[Linha 1: Nome + Badges]
    A --> C[Linha 2: Barra de Progresso Fina]
    A --> D[Linha 3: Qtd + Unidade + Ações]
    D --> D1[🛒 Shopping]
    D --> D2[📊 Histórico]
    D --> D3[✏️ Editar]
    D --> D4[🗑️ Excluir]
```

#### Arquivos Modificados

| Arquivo | Mudança / Propósito |
|---|---|
| `src/features/inventory/components/productCard/ProductCard.tsx` | Redesign completo do layout para maior densidade e clareza. |
| `src/features/inventory/components/stockView/StockView.tsx` | Redução de padding e espaçamento global da view de estoque. |

#### Lógica de Decisão
```text
DENSIDADE: Redução de padding (p-4 -> p-2) e spacing (y-4 -> y-2) para exibir mais itens.
LAYOUT: Unidade colada na quantidade; Ícones agrupados à direita; Data de compra removida.
VISUAL: Barra de progresso ultra-fina (h-1) para manter o contexto sem poluir.
```

#### Checklist de Aceite
- [x] Unidade exibida ao lado da quantidade.
- [x] Data de compra removida.
- [x] Ícones 🛒 �� ✏️ 🗑️ organizados em linha.
- [x] Barra de progresso fina implementada.
- [x] Lint passando (zero erros).
- [x] Responsividade mantida em telas pequenas.

---

### 📝 (04/05/2026) Ajuste Visual da Barra de Progresso

#### Mudança
A porcentagem de estoque (ex: 70%) foi movida de cima da barra para **atrás** dela, centralizada horizontalmente.

#### Lógica de Decisão
```text
VISUAL: O texto age como um "marca d'água" sutil (opacity-10) no fundo da barra.
COMPACTAÇÃO: Permite que a barra e a porcentagem ocupem o mesmo espaço vertical, reduzindo a altura total do card.
```

#### Arquivos Modificados
| Arquivo | Mudança |
|---|---|
| `src/features/inventory/components/productCard/ProductCard.tsx` | Reposicionamento do span de porcentagem para dentro do container da barra com z-index inferior. |

---

### 📝 (05/05/2026) Correção de Permissões e Falha Silenciosa na Exclusão de Grupos

#### Arquitetura
```mermaid
graph TD
    A[GroupPage] -->|Check Ownership| B{group.created_by === userId?}
    B -->|Yes| C[Render Excluir Button]
    B -->|No| D[Hide Excluir Button]
    C -->|Click| E[deleteGroup RPC/Delete]
    E -->|Supabase Delete| F{RLS Check}
    F -->|Blocked / 0 rows| G[Throw Error: Sem Permissão]
    F -->|Success / 1 row| H[Clear Local State + Refresh]
    G -->|Caught| I[Show Alert Error]
```

#### Arquivos Modificados / Criados

| Arquivo | Mudança / Propósito |
|---|---|
| `src/domain/sessionRules.ts` | Adicionado `created_by` à interface `GroupRecord`. |
| `src/stores/groupStore.ts` | Adicionado `created_by` à interface `WebGroupRecord`. |
| `src/lib/webData.ts` | Atualizado `loadUserGroups` para buscar `created_by`; `deleteGroup` agora valida se a linha foi realmente deletada. |
| `src/pages/GroupPage.tsx` | Implementada renderização condicional do botão "Excluir" baseada no `userId`. |

#### Lógica de Decisão
```text
VISIBILIDADE: O botão "Excluir" só deve aparecer para o criador do grupo (dono).
SEGURANÇA: deleteGroup() agora usa .select("id") para garantir que a deleção foi processada pelo Supabase.
ESTADO: O estado local (active group) só é limpo se a deleção no banco de dados for confirmada com sucesso.
```

#### Comportamento
- Usuários que não criaram o grupo não veem mais a opção de excluí-lo (apenas "Sair").
- Se por algum motivo (bug ou bypass) um não-dono tentar excluir, o backend/RLS bloqueia e o frontend agora exibe um erro em vez de limpar o estado e deixar o usuário "sem grupo".

#### Checklist de Aceite
- [x] `created_by` sendo populado no carregamento de grupos.
- [x] Botão "Excluir" oculto para não-donos.
- [x] `deleteGroup` lança erro se o RLS bloquear a deleção (zero rows affected).
- [x] Estado local preservado em caso de falha na deleção.
- [x] TypeScript compila sem erros (interfaces sincronizadas).
- [x] Lint passando (zero erros).

---

### 📝 (05/05/2026) Atualização da Pipeline CI/CD (Deploy Manual/Forçado)

#### Arquitetura
```mermaid
graph TD
    A[Gatilho: Push ou Manual] --> B{force_deploy == true?}
    B -- Sim --> C[Job: Deploy Vercel]
    B -- Não --> D{Semantic Release gerou tag?}
    D -- Sim --> C
    D -- Sim --> E[Job: Testes Unitários]
    E --> F[Job: Testes E2E]
    D -- Não --> G[Fim: Nada a fazer]
```

#### Arquivos Modificados / Criados

| Arquivo | Mudança / Propósito |
|---|---|
| `.github/workflows/release.yml` | Adicionado `workflow_dispatch` e lógica condicional para `force_deploy`. |

#### Lógica de Decisão
```text
DEPLOYS:
Ocorre se (nova_tag_gerada == true) OU (force_deploy == true).

TESTES (Unitários e E2E):
Ocorrem APENAS se (nova_tag_gerada == true).
O force_deploy ignora a bateria de testes para agilizar correções manuais ou deploys de emergência que não geram tag.
```

#### Comportamento
- Adicionado botão "Run workflow" no GitHub Actions com checkbox "Forçar deploy".
- Se marcado, a Vercel recebe o código atual da `main` imediatamente.
- O fluxo padrão de commit (feat/fix) continua exigindo testes e gerando tags automáticas.

#### Checklist de Aceite
- [x] `workflow_dispatch` configurado corretamente.
- [x] Input `force_deploy` disponível na UI do GitHub.
- [x] Job de Deploy aceita ambas as condições (tag ou manual).
- [x] Jobs de Teste continuam protegidos e vinculados apenas a novas versões.
- [x] YAML validado.

---

### 📝 (12/05/2026) Correção de Inicialização do Supabase e Robustez de Env Vars

#### Arquitetura
```mermaid
graph TD
    A[Vercel/Build] --> B{VITE_SUPABASE_URL?}
    B -- "" (Empty) --> C[Fallback: localhost]
    B -- undefined --> C
    B -- "https://..." --> D[Real Supabase]
    C & D --> E[createClient]
```

#### Arquivos Modificados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/lib/supabase.ts` | Troca de `??` por `||` para tratar strings vazias; Melhora log de aviso. |
| `vercel.json` | Identificada configuração de `ignoreCommand` que pode estar bloqueando deploys de produção. |

#### Lógica de Decisão
```text
PROBLEMA: createClient() lança "supabaseUrl is required" se receber string vazia.
SOLUÇÃO: O operador || (OR) garante que "" ou undefined caiam no fallback de localhost.
ALERTA: Se o app cair no fallback em produção, ele não conectará, mas evitará o Crash (White Screen).
```

#### Comportamento
- O app não crasha mais na Vercel com "Uncaught Error: supabaseUrl is required".
- Se as variáveis `VITE_` estiverem faltando, um aviso é exibido no console.
- Sugestão de revisão do `vercel.json` para garantir que builds de produção ocorram.

#### Checklist de Aceite
- [x] Troca de operador `??` -> `||` aplicada.
- [x] `import.meta.env` usado diretamente no check de warning.
- [x] Código compilando sem erros.

---

### 📝 (24/05/2026) Correção de Race Condition no Consumo de Estoque

#### Arquitetura
```mermaid
graph TD
    A[UI Consumo Rápido] -->|Cliques Rápidos| B(Zustand: updateItemQuantity)
    B -->|Debounce| C[API: recordStockMovement]
    C -->|RPC: consume_stock_fifo| D{Lotes suficientes?}
    D -- Sim --> E[Atualiza Lotes e Movimentações]
    D -- Não --> F[Fallback: Atualiza stock_items e insere Movimentação sem Lote]
    E & F --> G[getStockItems]
    G -->|Zustand: merge com| H(applyPendingMovements)
    H --> I[Estado Local Sincronizado]
```

#### Arquivos Modificados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/stores/stockStore.ts` | Criada a função `applyPendingMovements` para mesclar mudanças otimistas pendentes sobre os dados recém buscados da API. Mantida a semântica correta de limpeza do `lastAutoAddedItemName`. |
| `supabase/migrations/20260524_01_atomic_consume_stock_fifo.sql` | Atualiza a RPC `consume_stock_fifo` para absorver de forma atômica o consumo "sem lote" (fallback), inserindo um movimento e ajustando a `stock_items.quantidade` diretamente no Postgres. |

#### Lógica de Decisão
```text
PROBLEMA 1: Cliques rápidos acumulavam deltas, mas quando a API retornava, o Zustand sobreescrevia o estado com dados defasados.
SOLUÇÃO 1: Antes de fazer `set(items)`, aplicar os deltas de `pendingStockMovements` aos itens retornados.

PROBLEMA 2: Fallback de consumo no frontend não era atômico (um update + um insert separados), podendo gerar inconsistência.
SOLUÇÃO 2: A lógica inteira de consumo (incluindo o que sobra se faltarem lotes) foi movida para dentro da RPC `consume_stock_fifo`, garantindo 100% de consistência transacional.
```

#### Comportamento da Feature
- O usuário pode clicar múltiplas vezes rapidamente no botão "Consumir"; a interface deduzirá a quantidade otimisticamente sem "pulos" visuais quando a requisição de background resolver.
- Itens criados manualmente (sem lote) agora podem ser consumidos normalmente, decrementando sua quantidade na base de dados de forma confiável.

#### Checklist de Aceite
- [x] Race condition no update otimista mitigada com mesclagem local (`applyPendingMovements`).
- [x] Fallback no Supabase funcionando para itens sem registro em `stock_lots`.
- [x] Scripts de build e lint executados sem erros (`npm run lint && npm run build`).

---

### 📦 (30/05/2026) Feature: Unidade de Compra vs Unidade de Estoque (Embalagens)

**Resumo:** O usuário pode agora informar na lista de compras que está comprando uma unidade agregada (ex: `1 pacote` ou `1 fardo`), mas que seu rendimento para controle de estoque será convertido numa unidade menor (ex: `5 kg` ou `10 un`). Isso evita distorções ao consumir o estoque.

#### Arquivos Modificados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20260531_01_add_pack_fields_to_items.sql` | Migration para adicionar `pack_label`, `pack_size`, e `pack_unit` na tabela `items` (Lista de Compras). |
| `src/lib/webData.ts` | Refatoração da função `finishShoppingList` para dar prioridade ao fator de conversão inserido (`item.pack_size`) antes de procurar o fator padrão do catálogo (`stock_item.pack_size`). Criação da RPC wrapper `updateListItemPackSize`. |
| `src/features/inventory/components/shoppingListItem/ShoppingListItem.tsx` | Adicionado botão inline "📦" com inputs extras para declarar o nome e rendimento do pacote (ex: "caixa", 12 un) durante a compra, mostrando a conversão `2 × 5 kg = 10 kg` em tempo real. |
| `src/domain/shoppingImportParser.ts` | Adicionado suporte ao padrão visual de quantidade-vezes-fator na entrada rápida, extraindo valores na sintaxe `2x5kg` ou `2X5Kg` gerando automaticamente 2 pacotes de 5 kg. |
| `src/features/inventory/components/productCard/ProductCard.tsx` | UI do Estoque atualizada para exibir o sumário em "pacotes". Em vez de `10 kg`, agora exibe `2 pacotes (10 kg)` se o item possuir `pack_size` igual a 5 configurado. |
| `src/features/inventory/components/productFormModal/ProductFormModal.tsx` | Seção de "Unidade Composta" refatorada para UX mais clara, voltada para "Embalagem (Rendimento)". |

#### Lógica de Decisão
```text
PROBLEMA: Usuário compra "1 pacote de 5kg de arroz" e relata comprar como "pacote", mas consome em "gramas/kg".
SOLUÇÃO: O usuário declara os campos pack_label e pack_size na hora da compra. A lista usa a unidade comprada visualmente. Na finalização (finishShoppingList), multiplica-se `quantidade * pack_size` para inserir os dados no estoque em unidades menores de consumo.
```

#### Comportamento da Feature
- Smart input aceita `Arroz, 2x5kg` na Lista de Compras, mapeando 2 quantidades e 5 como `packSize`.
- Ao finalizar lista, as embalagens são "desempacotadas" pro lote: um fardo de 12 rolos entra como 12 unidades (un).
- No Estoque, é exibido ao usuário `3.2 pacotes (16 kg)` para ajudar na visualização de caixas/fardos.

#### Checklist de Aceite
- [x] Banco de dados e schema de tipos (`items`) atualizados via migration versionada.
- [x] Parser interpretando formato string corretamente (`NxYunit`).
- [x] Front-end renderizando os campos e callback sem erros React de estado (JSX otimista).
- [x] Scripts de build e lint executados sem erros.

### 📝 (14/09/2026) Adição de Ferramenta Bulk no MCP e Fix de Schemas

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/mcp/tools/*.ts` | Adição do campo opcional `group_id` nos schemas do Zod |
| `src/mcp/tools/list.ts` | Criação da tool `bulk_add_items_to_list` |

#### Lógica de Decisão
- Antes, a IA ficava em loop pois o SDK validava estritamente o schema Zod e rejeitava o `group_id`.
- Além disso, adicionar 40 itens um a um da lista de exemplo gerava um timeout/loop visual para o LLM. A nova tool `bulk_add_items_to_list` permite inserir o array completo em uma única call RPC.

#### Checklist de Aceite
- [x] Lint passando
- [x] Testes passando
- [x] Build sem erros

### 📝 (14/09/2026) Correção de Assinatura das Ferramentas no MCP Server

#### Arquitetura
```mermaid
graph TD
    Client[Cliente MCP] -->|JSON-RPC tools/call| Edge[Vercel Edge Handler]
    Edge --> Server[McpServer.registerTool]
    Server --> Handler[Tool Callback com extra.authInfo]
    Handler --> Supabase[Supabase Client Autenticado]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/mcp/tools/list.ts` | Correção da assinatura de `registerTool` (inputSchema dentro de config) |
| `src/mcp/tools/stock.ts` | Correção da assinatura de `registerTool` (inputSchema dentro de config) |
| `src/mcp/tools/insights.ts` | Correção da assinatura de `registerTool` (inputSchema dentro de config) |

#### Lógica de Decisão
- `@modelcontextprotocol/server` espera 3 argumentos: `(name, config, callback)`, onde `inputSchema` fica obrigatoriamente dentro de `config`.
- Antes, `schema` era passado como 3º argumento e o handler como 4º. Isso fazia o endpoint retornar `inputSchema: {}` no `tools/list` e lançar `n is not a function` na invocação da ferramenta.

#### Checklist de Aceite
- [x] Lint passando
- [x] Testes passando (156 testes)
- [x] Build sem erros

### 📝 (12/10/2026) Autenticação Persistente do MCP via API Keys (issue #36)

#### Arquitetura
```mermaid
graph TD
    A[Cliente MCP] -->|Bearer mest_pat_| B[api/mcp.ts]
    B --> C[src/mcp/auth.ts]
    C -->|rpc exchange_mcp_api_key| D[(Postgres + Vault)]
    D -->|JWT HS256 5min| C
    C -->|cliente com JWT curto| E[Tools com RLS]
    F[ProfilePage / McpKeysSection] -->|create/revoke RPC| D
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `supabase/migrations/20261012_01_mcp_api_keys.sql` | Tabela `mcp_api_keys`, RLS somente SELECT, RPCs de criar/revogar/trocar, HS256 em plpgsql |
| `src/mcp/auth.ts` | Aceita `mest_pat_`; troca por JWT curto; erros genéricos (`McpAuthError`); JWT de sessão deprecado |
| `src/mcp/context.ts` | `extractContext` compartilhado e `extractWriteContext` (escopo `write`) |
| `src/mcp/tools/*.ts` | Usam helpers compartilhados; tools de escrita exigem `write`; corrigidos `remove_item_from_list` (assinatura) e `consume_stock_item` (lançava erro sempre) |
| `api/mcp.ts` | Sem CORS `*`, sem `any`, 401 genérico, erro interno não é mais mascarado como 401 |
| `src/lib/mcpKeys.ts` | Serviço de chaves (list/create/revoke/revokeAll, status, config JSON) |
| `src/components/McpKeysSection/McpKeysSection.tsx` | UI de gerenciamento; segredo exibido uma vez em modal |
| `src/pages/ProfilePage.tsx` | Remove exposição do access_token da sessão; usa `McpKeysSection` |
| `docs/features/feature-mcp-persistent-tokens.md` | Especificação e setup obrigatório do Vault |

#### Lógica de Decisão
```text
REGRA: Token começa com mest_pat_ -> valida regex -> RPC exchange -> JWT 5 min -> RLS normal
REGRA: Qualquer falha de credencial -> 401 "Unauthorized" sem motivo
REGRA: Escrita via MCP exige escopo write
REGRA: Chave expira em 1..365 dias; máximo 10 ativas por usuário
REGRA: Nenhum service_role nem secret de assinatura no Vercel (secret fica no Vault: mcp_jwt_secret)
```

#### Comportamento
- Usuário cria chaves nomeadas no Perfil (validade e somente leitura opcionais) e copia chave, JSON ou prompt.
- Revogação tem efeito no request seguinte (sem cache).
- Requer setup único: `vault.create_secret('<HS256 secret aceito pelo projeto>', 'mcp_jwt_secret')`.

#### Checklist de Aceite
- [x] Lint passando
- [x] Testes novos passando (11 Vitest + 17 checagens SQL em PGlite); 66 falhas pré-existentes em 4 arquivos (ex: ThemeSelector) não relacionadas
- [x] Build sem erros


### 📝 (08/12/2026) MCP Perfis sob Demanda (?profile=) e structuredContent Padronizado (Pacote 3/3 — Issue #88)

#### Arquitetura
```mermaid
graph TD
    Client[Cliente MCP] -->|POST /api/mcp?profile=core| Edge[api/mcp.ts]
    Edge -->|parseMcpProfiles| Profiles[src/mcp/profiles.ts]
    Profiles -->|400 se inválido| Client
    Profiles -->|createProfileScopedServer| Handler[createMcpHandler cacheado por perfil]
    Handler --> Tools[Tools filtradas]
    Tools -->|content + structuredContent| Responses[src/mcp/responses.ts]
```

#### Arquivos Modificados / Criados
| Arquivo | Mudança / Propósito |
|---|---|
| `src/mcp/profiles.ts` | Definição dos perfis (`core`, `analytics`, `admin`, `full`), parser de `?profile=`, validação e `createProfileScopedServer` |
| `api/mcp.ts` | Leitura de `?profile=`, retorno HTTP `400` para perfil desconhecido e cache de `createMcpHandler` por combinação de perfis |
| `src/mcp/responses.ts` | Inclusão padronizada de `structuredContent` em `mcpJsonResult`, `mcpTextResult` e `mcpErrorResult` |
| `src/mcp/tools/freezer.ts` | Substituição do helper local `jsonTextResult` por `mcpJsonResult` |
| `src/mcp/tools/stock.ts` | Padronização de retornos diretos de `consume_stock_item` e `get_low_stock_items` via `mcpTextResult`/`mcpJsonResult` |
| `src/components/McpKeysSection/McpKeysSection.tsx` | Documentação de `?profile=core` e combinação de perfis no modal de criação de chave |
| `src/mcp/__tests__/profiles-structured-pacote3.test.ts` | Testes de perfis, HTTP `400`, redução de payload do `tools/list` e contrato de `structuredContent` |

#### Lógica de Decisão
```text
REGRA: Sem ?profile= ou ?profile=full -> expõe todas as 27 tools (retrocompatível)
REGRA: ?profile=core -> expõe 15 tools essenciais (get_context, lista de compras, estoque diário e freezer)
REGRA: ?profile=analytics -> expõe 7 tools de insights e alertas de estoque
REGRA: ?profile=admin -> expõe 5 tools administrativas (set_stock_quantity, update, delete, duplicados, merge)
REGRA: ?profile=core,analytics -> união dos perfis; qualquer token inválido retorna HTTP 400
REGRA: Toda tool retorna structuredContent (sempre objeto JSON, envolvendo arrays em { items, count }) além de content texto; erros mantêm isError: true
```

#### Comportamento
- Clientes legados sem query param continuam recebendo todas as 27 tools sem quebra.
- Agentes com janela enxuta podem conectar em `/api/mcp?profile=core` reduzindo expressivamente o tamanho de `tools/list`.
- Todas as respostas de sucesso e erro incluem `structuredContent` em formato objeto JSON consistente sem inflar `tools/list` com `outputSchema` gigante.

#### Checklist de Aceite
- [x] Lint passando
- [x] Typecheck passando
- [x] Testes passando
- [x] Build frontend e servidor (`build:server`) sem erros
