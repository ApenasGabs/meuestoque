# Especificação de Telas, Modais e Estados — Perdas, Descartes & Incidentes (GH #115)

> Especificação visual e funcional para implementação pelo `Kraken Forge` (GH [#115](https://github.com/ApenasGabs/meuestoque/issues/115) · `APE-2333`).

---

## 1. Fluxo em Massa no Estoque (`StockView` / Bulk Mode)

### Antes ➔ Depois na Barra de Ações em Massa (`PER-01`)
- **Antes:** barra inferior fixa em `StockView` com `Não se aplica`, `Definir Validade` e ícone `Excluir`.
- **Depois:** inclusão do botão **`Registrar perda`** (estilo `error/outline`, `min-h-11`) com layout em 2 linhas no mobile `360px` para manter alvos `>= 44px` sem truncar rótulos (`Registrar perda` + `Definir Validade` na linha superior; `Não se aplica` + `Excluir` na linha inferior).

![Bulk Mode Antes vs Depois](./telas/perdas-01-bulk-antes-depois-360.png)

### Modal/Drawer de Registro de Perda / Incidente (`PER-02`, `PER-03`, `PER-12`)
- **Cabeçalho:** Título `Registrar Perda / Incidente` + subtítulo dinâmico (`3 itens selecionados · Baixa FIFO automática`) + botão fechar (`44×44px`).
- **Segmented Toggle:** `Novo incidente` vs. **`Vincular a recente`** (permite anexar itens descobertos posteriormente a um incidente já aberto, ex.: `Infestação de traças na despensa`).
- **Motivo / Categoria (Chips):** `Praga / Infestação`, `Vencido`, `Estragou`, `Queda de energia`, `Armazenamento`, `Outro`.
- **Metadados:** `Título do incidente` + `Data do ocorrido` (aceita data retroativa).
- **Lista de Itens Afetados:**
  - Default: **Perda total (zerar saldo)** — ex.: `2 de 2 pct · R$ 26,90`.
  - Stepper rápido `- / +` para **perda parcial** — ex.: `2 de 3 pct · R$ 15,90 (FIFO)`.
  - Sinalização discreta para itens **sem custo cadastrado** (ex.: `Aveia em Flocos 500g · 1 de 1 un · Sem custo cadastrado`).
  - Toggle individual **`✓ Lista` / `☐ Lista`** por item.
- **Resumo & Rodapé Fixo (`360×680` e `375×812`):**
  - Card de **Prejuízo estimado ao vivo (FIFO)** em `R$` + contagem de itens sem custo.
  - Checkbox master `Adicionar itens perdidos à Lista de Compras (N)`.
  - Rodapé fixo: `Cancelar` + `Confirmar Perda (N)`.

| Variante | Preview |
|---|---|
| `360×680` Light (`Novo incidente`) | [perdas-02-modal-massa-360-light.png](./telas/perdas-02-modal-massa-360-light.png) |
| `360×680` Dark (`Vincular a recente`) | [perdas-03-modal-massa-360-dark.png](./telas/perdas-03-modal-massa-360-dark.png) |
| `375×812` Light (Mobile padrão) | [perdas-12-mobile-375-light.png](./telas/perdas-12-mobile-375-light.png) |

---

## 2. Fluxos Individuais (`StockItemDetailsPage` & `FreezerPage`)

### `StockItemDetailsPage` — Ação Secundária + Movimentações (`PER-04`)
- Botão secundário **`Registrar perda / descarte`** logo abaixo do cabeçalho do item (abre o mesmo fluxo modal/drawer pré-preenchido com o item, avulso ou vinculado a incidente).
- Bloco `Consumo médio (sem perdas)` com badge informativo **`Perdas excluídas da média`**.
- Lista `Movimentações recentes` destacando registros `Perda · Incidente` com nome do incidente, data e prejuízo estimado.

![Detalhes do Item](./telas/perdas-04-item-detalhes-360-light.png)

### `FreezerPage` / `FreezerItemCard` — Antes ➔ Depois do Botão `Descartar` (`PER-05`)
- **Antes:** `Descartar` alterava apenas `status = 'descartado'`, sem vínculo a incidente.
- **Depois:** `Descartar` abre **Sheet de Descarte + Incidente** com 3 opções:
  1. `Descarte avulso (sem incidente)`
  2. `Vincular a incidente existente` (ex.: `Queda de energia · 21/12 (3 itens)`)
  3. `Criar novo incidente`
- Campo `Observações (opcional)` + checkbox `Enviar para Lista de Compras após descartar` + rodapé fixo (`Cancelar` / `Confirmar Descarte`).

![Freezer Descarte Antes vs Depois](./telas/perdas-05-freezer-descarte-360-light.png)

---

## 3. Histórico (`HistoryPage`) & Histórico do Produto (`ConsumptionHistoryDrawer`)

### `HistoryPage` — Aba `Perdas e Incidentes` & Card `Resumo Mensal` (`PER-06`, `PER-07`, `PER-09`, `PER-11`)
- **Abas no topo:** `Compras (N)` | **`Perdas e Incidentes (N)`**.
- **Card `Resumo Mensal (Compras vs. Perdas)`:**
  - Barra segmentada proporcional (`Comprado` vs. `Perdas evitáveis` vs. `Incidentes`) + badge `% de perda`.
  - Quebra explícita: **Perdas evitáveis** (`vencimento` / `armazenamento`) vs. **Incidentes** (`praga` / `energia` / `acidente`).
- **Cards Expansíveis de Incidentes:**
  - Título, categoria, data, contagem de itens afetados e prejuízo total em `R$`.
  - Lista interna de itens afetados (`-2 pct`, valor FIFO ou `Sem custo`).
  - Ações no rodapé do card: **`+ Adicionar mais itens`** e **`Repor na lista`**.

| Viewport / Tema | Preview |
|---|---|
| `360×680` Light | [perdas-06-history-aba-perdas-360-light.png](./telas/perdas-06-history-aba-perdas-360-light.png) |
| `360×680` Dark | [perdas-07-history-aba-perdas-360-dark.png](./telas/perdas-07-history-aba-perdas-360-dark.png) |
| `768×1024` Tablet Light (2 colunas) | [perdas-11-tablet-768-light.png](./telas/perdas-11-tablet-768-light.png) |
| `1440×900` Desktop Light | [perdas-09-desktop-1440-light.png](./telas/perdas-09-desktop-1440-light.png) |

### `ConsumptionHistoryDrawer` (`PER-08`)
- Banner informativo: `Perdas e descartes não entram na média.`
- Badge próprio **`Perda · Não é consumo`** com referência ao incidente (`Incidente: Infestação de traças`), prejuízo estimado em `R$` e indicação explícita `Excluído da média`.

![ConsumptionHistoryDrawer](./telas/perdas-08-consumption-drawer-360-light.png)

---

## 4. Estados Obrigatórios (`PER-10`)

- **Empty State:** ícone ilustrativo, título `Nenhuma perda registrada`, mensagem positiva e CTA `Ir para Estoque`.
- **Loading State:** skeletons proporcionais ao Resumo Mensal e cards de incidentes.
- **Error & Success Feedback:** alerta `Falha ao carregar incidentes` com botão `Tentar novamente` + toast de sucesso `Perda registrada · R$ 42,80 · 2 itens enviados para a Lista de Compras`.

![Estados Empty, Loading, Error e Success](./telas/perdas-10-estados-empty-loading-error.png)
