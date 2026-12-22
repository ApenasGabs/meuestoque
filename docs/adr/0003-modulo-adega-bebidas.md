# 0003 — Módulo Dedicado Adega (`beverage_items`) para Bebidas Alcoólicas e Não Alcoólicas

- **Status:** Proposta
- **Data:** 2026-12-20
- **Autores:** @ApenasGabs, Kraken
- **Referências:** [Issue #112](https://github.com/ApenasGabs/meuestoque/issues/112), `APE-2307`

---

## 1. Contexto

O **Meu Estoque** já separa itens de despensa/uso geral (`stock_items` em `/stock`) de itens com ciclo térmico especializado (`freezer_items` em `/freezer`).

Na [Issue #112](https://github.com/ApenasGabs/meuestoque/issues/112), surgiu a necessidade de controlar **bebidas alcoólicas e não alcoólicas** em uma aba própria chamada **Adega** (`/adega`), registrando atributos que não existem no estoque geral nem no freezer:
- Classificação (`alcoolica` vs. `nao_alcoolica`);
- Tipo específico da bebida (`licor`, `cachaca`, `vodka`, `saque`, `conhaque`, `tequila`, `whisky`, `gin`, `rum`, `vinho`, `espumante`, `cerveja`, `aperitivo_vermute`, `drink_pronto`, além de não alcoólicas como `agua`, `refrigerante`, `suco`, `energetico`, `agua_tonica`, `xarope_mixer`, `cha_cafe`, `isotonico`);
- Teor alcoólico (`% ABV`) para bebidas alcoólicas;
- Quantidade de recipientes + volume unitário (`ml`) + **volume restante real em `ml`** da unidade aberta + **dose padrão de consumo (`50 ml` por padrão, configurável por bebida)**;
- **Data de validade** (com suporte a `validade_nao_aplica` para destilados puros) + estado térmico (`ambiente` | `gelando` | `gelada`) e ciclo de abertura (`fechada` | `aberta` com prazo pós-abertura opcional);
- Local de armazenamento (`adega`, `geladeira`, `porta_geladeira`, `bar_armario`, `cervejeira_freezer`, `despensa`, `outro`).

---

## 2. Decisão

Adotar um **módulo dedicado irmão do Freezer**, com:

1. **Tabela dedicada `public.beverage_items` no PostgreSQL (Supabase):**
   - Isolada multi-tenant via `group_id` + RLS (`public.is_group_member(group_id)`), espelhando o padrão validado de `public.freezer_items`.
   - `CHECK` constraints explícitas garantindo integridade de `classificacao`, `tipo_bebida`, `teor_alcoolico` (`0 <= ABV <= 100`, permitindo `NULL` ou `<= 0.5` em `nao_alcoolica` para cobrir bebidas 0.0%–0.5%), `estado_termico`, `status`, `dose_padrao_ml > 0` (padrão `50`) e `volume_restante_ml` (`0..volume_ml`).
2. **Aba própria `Adega` (`/adega`) na navegação principal:**
   - A navegação evolui de 4 para **5 itens**: `Lista`, `Estoque`, `Congelados`, **Adega**, `Perfil`.
   - A ergonomia em mobile real (`360×680`) é validada previamente via protótipo no Penpot (`APE-2307` — `Kraken Drafter`) antes da implementação.
3. **Integração leve com Lista de Compras (`+ Lista`):**
   - Assim como no Freezer, cada card oferece ação `+ Lista` para enviar a bebida à lista de compras ativa (`items`) sem acoplar o ciclo de vida da Adega ao ledger FIFO de `stock_lots`.
- **Separação limpa de domínio:** a entidade técnica é **`beverage`** (`public.beverage_items`, `src/domain/beverageRules.ts`, `src/services/beverageService.ts`, `src/stores/beverageStore.ts`, `src/mcp/tools/beverages.ts`), enquanto **Adega** é exclusivamente o nome da seção na interface (`/adega`).
- **Paridade completa no Servidor MCP:**
  - Expor tools dedicadas (`list_beverage_items`, `add_beverage_item`, `update_beverage_item`, `open_beverage_item`, `consume_beverage_item`, `get_beverage_alerts`) e incluir `bebidas` (enums completos) no retorno de `get_context`.

---

## 3. Alternativas Consideradas

### Alternativa A: Estender `stock_items` com colunas opcionais de bebida (ou JSONB `metadata`)
- **Prós:** Evita criar nova tabela e reaproveita fluxo de compra/FIFO automaticamente.
- **Contras:** Polui `stock_items` com dezenas de colunas nulas para 85% dos itens da despensa; mistura regras de validade de alimentos secos com regras de abertura de vinho/destilados e estado térmico (`gelando`/`gelada`); dificulta UX limpa na aba `Adega` e aumenta risco de regressão no fluxo crítico de `rpc_finalize_shopping_list`.
- **Decisão:** Rejeitada.

### Alternativa B: Reaproveitar `freezer_items` generalizando para "Armazenamento Especial"
- **Prós:** Reaproveita tabela e store existentes.
- **Contras:** Semântica incompatível (freezer modela descongelamento, congelamento caseiro e porções; adega modela `% ABV`, consumo em doses de `50 ml`, garrafa aberta com volume restante e temperatura de serviço). Um schema híbrido viraria um saco de colunas mutuamente exclusivas.
- **Decisão:** Rejeitada.

---

## 4. Consequências

### Positivas
- **Separação limpa de domínio:** `src/domain/beverageRules.ts`, `src/services/beverageService.ts`, `src/stores/beverageStore.ts` e `src/mcp/tools/beverages.ts` seguem exatamente o padrão já maduro e testado do módulo `freezer`, com a entidade nomeada como `beverage` (bebida) e a seção na UI exibida como **Adega**.
- **Zero risco de regressão em `stock_items` / `stock_lots` / `stock_movements`:** o fluxo transacional de compras e o ledger FIFO permanecem intactos.
- **Consultas rápidas e tipadas:** filtros por alcoólica/não alcoólica, tipo (`licor`, `tequila`, `vinho`, etc.), gelada, aberta e local usam colunas nativas indexadas.

### Trade-offs e Mitigações
- **5 abas na bottom bar mobile:** aumenta densidade horizontal em telas de `360px`.
  - *Mitigação:* validação obrigatória no protótipo Penpot (`APE-2307`) e no UX Gate (`Kraken Lens`) em `360×680`, usando rótulos curtos de 1 palavra (`Lista`, `Estoque`, `Freezer` ou `Congelados`, `Adega`, `Perfil`) e ícones limpos.
- **Duplicação controlada de padrão CRUD vs. Freezer:** compensada pela clareza de domínio e pela facilidade de manutenção independente.
