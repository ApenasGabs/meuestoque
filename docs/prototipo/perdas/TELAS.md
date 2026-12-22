# Especificação de Telas, Modais e Estados — Perdas & Incidentes (#115)

> Especificação visual e funcional para implementação pelo `Kraken Forge` (GH [#115](https://github.com/ApenasGabs/meuestoque/issues/115) · `APE-2333`).
> Página no Penpot: `Perdas & Incidentes (#115)` (`fileId: 5881b452-5aff-8038-8009-20d4eaff506d`).

---

## 1. Fluxo em Massa no Estoque (`StockView` / Bulk Mode)

### `PER-01` — Barra de Ações em Massa (`360×680`, Light)
- **Antes:** Barra inferior do Bulk Mode exibe apenas `Não se aplica`, `Definir Validade` e ícone lixeira (`Remover selecionados`).
- **Depois:** Barra inferior exibe contador (`3 itens selecionados`), `Validade` (onde `Não se aplica` continua acessível), botão destacado **`Registrar perda`** (`warning`, `min-h-11`) e ícone lixeira (`Remover`).
- **Preview:** [perdas-01-bulk-bar-antes-depois-360.png](./telas/perdas-01-bulk-bar-antes-depois-360.png)

### `PER-02` / `PER-03` / `PER-04` — Modal/Drawer de Registro de Perda / Incidente
- **Chips de categoria/motivo (`flex-wrap`):** `Praga / Infestação`, `Vencido`, `Estragou`, `Queda de energia`, `Armazenamento`, `Outro`.
- **Modo de registro:** Segmented toggle `Novo incidente` (título + data do ocorrido com suporte a data retroativa) vs. `Vincular a incidente recente` (lista de incidentes dos últimos 7 dias).
- **Itens selecionados:** Default **Perda total (zerar saldo)** com stepper rápido `- / +` para **perda parcial** (ex.: `2 de 3 pct`).
- **Prejuízo estimado ao vivo (FIFO):** Soma automática dos lotes FIFO baixados em `R$`, sinalizando discretamente itens `Sem custo cadastrado`.
- **Reposição na Lista de Compras:** Checkbox geral **"Adicionar itens perdidos à Lista de Compras"** com toggle individual por item.
- **Sticky Footer:** `Cancelar` + `Confirmar Perda (N)` sempre visível em `360×680`.
- **Previews:**
  - [Mobile 360×680 Light](./telas/perdas-02-modal-massa-360-light.png)
  - [Mobile 360×680 Dark (Vincular a recente)](./telas/perdas-03-modal-massa-360-dark.png)
  - [Desktop 1440×900 Light (2 colunas)](./telas/perdas-04-modal-massa-desktop-1440.png)

---

## 2. Fluxo Individual (`StockItemDetailsPage` & `FreezerItemCard`)

### `PER-05` — Detalhes do Item (`StockItemDetailsPage` / Bottom Sheet)
- **Antes:** Exibe estoque atual, consumo médio, projeção de ruptura e lotes recentes sem ação de perda/descarte.
- **Depois:** Botão secundário **`Registrar perda / descarte`** (`min-h-11`), abrindo seleção rápida entre **Perda avulsa** ou **Vincular a incidente existente**, abatendo FIFO sem inflar a média de consumo.
- **Preview:** [perdas-05-item-detalhes-antes-depois-360.png](./telas/perdas-05-item-detalhes-antes-depois-360.png)

### `PER-06` — Congelados (`FreezerPage` / `FreezerItemCard` -> `Descartar`)
- **Antes:** Ação `Descartar` marca `status = 'descartado'` diretamente sem motivo ou vínculo de incidente.
- **Depois:** Ao clicar em `Descartar`, abre sheet **"Descartar do Freezer"** com opções: `Descarte avulso`, `Vincular a incidente existente` (ex.: `Queda de energia`) ou `+ Criar novo incidente`, campo opcional de observação, checkbox `Adicionar item à Lista de Compras` e sticky footer (`Cancelar` / `Confirmar Descarte`).
- **Preview:** [perdas-06-freezer-descarte-antes-depois-360.png](./telas/perdas-06-freezer-descarte-antes-depois-360.png)

---

## 3. Histórico (`HistoryPage`) & `ConsumptionHistoryDrawer`

### `PER-07` / `PER-08` / `PER-09` — Aba "Perdas e Incidentes" & Resumo Mensal
- **Antes:** `HistoryPage` exibe apenas a lista cronológica de compras finalizadas.
- **Depois:**
  - **Abas no topo:** `Compras` | `Perdas e Incidentes`.
  - **Card "Resumo Mensal (Compras vs. Perdas)":** Barra segmentada editorial comparando Total Comprado vs. **Perdas evitáveis** (`vencimento` / `armazenamento`) vs. **Incidentes** (`praga` / `energia` / `acidente`), com valores em `R$` e `%`.
  - **Lista de Incidentes (Card Expansível):** Exibe categoria, data, título, nº de itens e prejuízo estimado em `R$`. Ao expandir, lista todos os itens afetados (Estoque e Freezer) e oferece **`+ Adicionar mais itens`** e **`Repor na lista`** (sem duplicar itens já presentes na lista ativa).
- **Previews:**
  - [Antes ➔ Depois 360×680 Light](./telas/perdas-07-history-abas-antes-depois-360.png)
  - [Card Expandido 360×680 Dark](./telas/perdas-08-history-perdas-360-dark.png)
  - [Tablet 768×1024 Light](./telas/perdas-09-history-perdas-tablet-768.png)

### `PER-10` — `ConsumptionHistoryDrawer`
- **Antes:** Movimentos de saída somavam indiscriminadamente no `Consumido (30d)` e na média diária/semanal/mensal.
- **Depois:**
  - KPI dedicado `Perdas (30d)` separado de `Consumo (30d)`.
  - Badge próprio **`Perda`** / **`Descarte`** com referência clicável ao incidente (`Incidente: Traças na despensa`).
  - Aviso visual explícito: **`Não soma na média`** / *Perdas e descartes não somam no consumo habitual*.
- **Preview:** [perdas-10-consumption-drawer-antes-depois-360.png](./telas/perdas-10-consumption-drawer-antes-depois-360.png)

### `PER-11` — Estados Obrigatórios (`Empty`, `Loading`, `Error`)
- **Empty:** Estado positivo (`Nenhuma perda registrada`) com orientação de acesso pelo Estoque ou Freezer.
- **Loading:** Skeletons proporcionais para o Resumo Mensal e lista de incidentes.
- **Error:** Alerta de falha com botão `Tentar novamente` (`min-h-11`).
- **Preview:** [perdas-11-states-empty-loading-error-360.png](./telas/perdas-11-states-empty-loading-error-360.png)
