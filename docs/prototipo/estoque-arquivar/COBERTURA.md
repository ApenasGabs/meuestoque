# Matriz de Cobertura — Arquivar/Restaurar item no Estoque

> **Issue:** APE-2982 / GitHub #151
> **FigCraft Hub (v2 sanado):** https://design.apenasgabs.dev/files/354fdc47-7a49-4d96-928f-8ee2ca801d93
> **FigCraft Hub (v1 original):** https://design.apenasgabs.dev/files/d533b16d-f824-45cd-85a2-432c9cb517d3
> **Arquivo local:** `docs/prototipo/estoque-arquivar/estoque-arquivar-prototipo.figcraft`
> **Status:** Sanado (APE-3052) · 12 boards exportados

---

## Cobertura por Componente

| Componente | Antes coberto? | Boards Depois | Print(s) | Status |
|---|---|---|---|---|
| `ProductCard` — estado normal | `antes/antes-estoque-360-light.png` | `ARQ-01` (Light) · `ARQ-02` (Dark) | `ProductCard (Light) — Normal vs Arquivado.png` · `(Dark)` | ✅ |
| `ProductCard` — estado arquivado (novo) | — | `ARQ-01` / `ARQ-02` (coluna Depois) | idem | ✅ |
| `StockView` — chips de filtro | `antes/antes-estoque-360-light.png` | `ARQ-03` (Light) · `ARQ-04` (Dark) | `StockView Chips (Light) — +Arquivados.png` · `(Dark)` | ✅ |
| `StockView` — chip `Arquivados (N)` (novo) | — | `ARQ-03` / `ARQ-04` (coluna Depois) | idem | ✅ |
| `Bulk Mode Action Bar` — antes | `antes/antes-estoque-375-light.png` | `ARQ-05` (Light) · `ARQ-06` (Dark) | `Bulk Mode (Light) — Antes vs Depois.png` · `(Dark)` | ✅ |
| `Bulk Mode Action Bar` — botão Arquivar (novo) | — | `ARQ-05` / `ARQ-06` (coluna Depois) | idem | ✅ |
| `StockItemDetailsPage` — hierarquia de ações | `antes/antes-estoque-360-dark.png` | `ARQ-07` (Light) · `ARQ-08` (Dark) | `StockItemDetailsPage (Light) — Botão Arquivar.png` · `(Dark)` | ✅ |
| `StockItemDetailsPage` — botão Arquivar (novo) | — | `ARQ-07` / `ARQ-08` | idem | ✅ |
| `Modal Confirmar Arquivar` (novo) | — | `ARQ-09` (Light) · `ARQ-10` (Dark) | `Modal Confirmar Arquivar (Light).png` · `(Dark)` | ✅ |
| `StockView` — estado filtro Arquivados (novo) | — | `ARQ-11` (Light) · `ARQ-12` (Dark) | `StockView Arquivados (Light) — Filtro ativo.png` · `(Dark)` | ✅ |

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
| Prints exportados | 12 boards (nomes semânticos, sem overview separado) |
| Capturas Antes | 3 (360-light, 360-dark, 375-light) |
| Arquivo .figcraft | docs/prototipo/estoque-arquivar/estoque-arquivar-prototipo.figcraft |
