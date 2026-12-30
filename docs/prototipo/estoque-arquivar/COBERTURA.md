# Matriz de Cobertura — Arquivar/Restaurar item no Estoque

> **Issue:** APE-2982 / GitHub #151
> **FigCraft Hub:** https://design.apenasgabs.dev/files/d533b16d-f824-45cd-85a2-432c9cb517d3
> **Arquivo local:** `docs/prototipo/estoque-arquivar/estoque-arquivar-prototipo.figcraft`
> **Status:** Concluído · 12 boards exportados

---

## Cobertura por Componente

| Componente | Antes coberto? | Boards Depois | Print(s) | Status |
|---|---|---|---|---|
| `ProductCard` — estado normal | Existia em `docs/prototipo/antes/` | `ARQ-01` (Light) · `ARQ-02` (Dark) | `01-product-card-light.png` · `02-product-card-dark.png` | ✅ |
| `ProductCard` — estado arquivado (novo) | — | `ARQ-01` / `ARQ-02` (coluna Depois) | idem | ✅ |
| `StockView` — chips de filtro | Existia em `docs/prototipo/antes/` | `ARQ-03` (Light) · `ARQ-04` (Dark) | `03-stock-chips-light.png` · `04-stock-chips-dark.png` | ✅ |
| `StockView` — chip `Arquivados (N)` (novo) | — | `ARQ-03` / `ARQ-04` (coluna Depois) | idem | ✅ |
| `Bulk Mode Action Bar` — antes | Existia em `docs/prototipo/perdas/` | `ARQ-05` (Light) · `ARQ-06` (Dark) | `05-bulk-mode-light.png` · `06-bulk-mode-dark.png` | ✅ |
| `Bulk Mode Action Bar` — botão Arquivar (novo) | — | `ARQ-05` / `ARQ-06` (coluna Depois) | idem | ✅ |
| `StockItemDetailsPage` — hierarquia de ações | Existia em `docs/prototipo/perdas/` | `ARQ-07` (Light) · `ARQ-08` (Dark) | `07-details-page-light.png` · `08-details-page-dark.png` | ✅ |
| `StockItemDetailsPage` — botão Arquivar (novo) | — | `ARQ-07` / `ARQ-08` | idem | ✅ |
| `Modal Confirmar Arquivar` (novo) | — | `ARQ-09` (Light) · `ARQ-10` (Dark) | `09-modal-confirmar-light.png` · `10-modal-confirmar-dark.png` | ✅ |
| `StockView` — estado filtro Arquivados (novo) | — | `ARQ-11` (Light) · `ARQ-12` (Dark) | `11-stock-arquivados-light.png` · `12-stock-arquivados-dark.png` | ✅ |

---

## Zero Perda de Funcionalidades

Funcionalidades existentes preservadas (sem alteração visual nos boards Antes):

| Funcionalidade | Preservada? |
|---|---|
| `ProductCard` — Consumir -1, + Lista, Editar, Excluir, Histórico | ✅ |
| `StockView` chips — Todos, Críticos, Vencendo | ✅ |
| `Bulk Mode` — Def. Validade, Não se aplica | ✅ |
| `Bulk Mode` — Reg. Perda, Excluir | ✅ |
| `StockItemDetailsPage` — Consumir, + Lista, Registrar Perda, Excluir | ✅ |

---

## Resumo Numérico

| Métrica | Valor |
|---|---|
| Total de boards | 12 |
| Temas cobertos | Light + Dark |
| Viewports | `360px` mobile real |
| Componentes novos desenhados | 6 (card arquivado, chip Arquivados, btn Bulk, btn Details, modal confirmar, view Arquivados) |
| Componentes existentes revisados | 4 (ProductCard, StockView chips, Bulk Mode, DetailsPage) |
| Prints exportados | 13 (12 boards + 1 overview) |
| Arquivo .figcraft | 46 KB |
