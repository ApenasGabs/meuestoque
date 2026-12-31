# Protótipo — Arquivar/Restaurar item no Estoque

**Issue:** [APE-2982](https://github.com/ApenasGabs/meuestoque/issues/151) · GitHub #151
**Trilha:** A — Aplicação Existente (Redesign / Evolução)
**Responsável:** Kraken Drafter
**Data:** 30/12/2026
**FigCraft Hub (v7):** [https://design.apenasgabs.dev/files/cf25967b-d027-4a21-920a-2aaa3733748a](https://design.apenasgabs.dev/files/cf25967b-d027-4a21-920a-2aaa3733748a)
**Time / Projeto:** `Kraken Studio / meuestoque`

---

## Escopo

Feature nova: **Arquivar** item do estoque (ação distinta de **Excluir** e de **Registrar Perda/Descarte**).

| Componente | Mudança |
|---|---|
| `ProductCard` | Novo botão `Arquivar` na área de ações; estado visual do card arquivado (fundo atenuado, badge `Arquivado`, botão `↩ Restaurar`) |
| `StockView (chips/filtros)` | Novo chip `Arquivados (N)` ao lado dos filtros existentes (`Todos`, `Críticos`, `Vencendo`) |
| `Bulk Mode (Action Bar)` | Novo botão `Arquivar (N)` na 2ª linha de ações, entre `Reg. Perda` e `Excluir` |
| `StockItemDetailsPage` | Novo botão `Arquivar item` entre `Registrar perda/descarte` e `Excluir permanentemente` |
| `Modal de Confirmação` | Modal `Arquivar item?` com scrim, ícone, descrição e CTAs `Cancelar` / `Arquivar` |
| `StockView estado Arquivados` | View com filtro ativo mostrando cards arquivados e ação `Restaurar` |

---

## Distinção Semântica das Ações

```
Consumir    → reduz estoque, entra no histórico de consumo
Arquivar    → remove do estoque ATIVO, preserva histórico, restaurável
Reg. Perda  → registra movimentos perda/descarte (tipo específico de saída)
Excluir     → remove permanentemente, sem restauração
```

---

## Design Decisions

### Paleta de Tokens (Cor do chip/badge Arquivado)
- **Light:** `chipBg: #e0e7ff` (indigo-100) · `chipText: #3730a3` (indigo-800) — tom neutro/frio, distinguível de warning (amber) e error (red)
- **Dark:** `chipBg: #1e1b4b` (indigo-950) · `chipText: #a5b4fc` (indigo-300)

Escolha justificada: indigo é semanticamente neutro (não urgente, não destrutivo) e disponível nos tokens daisyUI do projeto (`color-scheme: indigo`).

### Estado Visual do Card Arquivado
- Fundo levemente mais escuro (`bgArchived`)
- Nome e qty com `color: textArchived` (cinza médio)
- Barra de estoque atenuada (opacity 0.4)
- Badge `Arquivado` no canto superior direito
- Botão `↩ Restaurar` como ação primária (chip indigo)
- Botão `Excluir` mantido como ação secundária (vermelho discreto)

### Posicionamento do Botão Arquivar (DetailsPage)
Hierarquia de ações (do menos para o mais destrutivo):
1. `Consumir` (ação principal — primary)
2. `+ Adicionar à lista`
3. `Registrar perda / descarte`
4. **`Arquivar item`** ← novo (reversível)
5. `Excluir permanentemente` (irreversível)

---

## Viewports Cobertos

| Viewport | Boards |
|---|---|
| `360px` mobile real (largura dos cards) | Todos os boards de ProductCard, Bulk Mode, DetailsPage, Modal, ArchivedView |
| `Light / Dark` | Todos os boards vêm em par (`12` telas Depois + `5` capturas reais Antes) |

---

## Arquivos

| Arquivo | Descrição |
|---|---|
| `estoque-arquivar-prototipo.figcraft` | Arquivo de design FigCraft com todos os 12 boards (v7 — gate 0 high, `↩ Restaurar` padronizado, acentos e Dark Mode corrigidos) |
| `antes/antes-estoque-360-light.png` | Captura real populada Estoque 360×680 Light (v1.51.0, antes da feature) |
| `antes/antes-estoque-360-dark.png` | Captura real populada Estoque 360×680 Dark (v1.51.0, antes da feature) |
| `antes/antes-estoque-375-light.png` | Captura real populada Estoque 375×812 Light (v1.51.0, antes da feature) |
| `antes/antes-detalhes-360-light.png` | Captura real populada StockItemDetailsPage 360×680 Light (v1.51.0, antes da feature) |
| `antes/antes-detalhes-360-dark.png` | Captura real populada StockItemDetailsPage 360×680 Dark (v1.51.0, antes da feature) |
| `telas/ProductCard (Light) — Normal vs Arquivado.png` | ProductCard: Normal vs Arquivado (Light) |
| `telas/ProductCard (Dark) — Normal vs Arquivado.png` | ProductCard: Normal vs Arquivado (Dark) |
| `telas/StockView Chips (Light) — +Arquivados.png` | StockView Chips: +Arquivados (Light) |
| `telas/StockView Chips (Dark) — +Arquivados.png` | StockView Chips: +Arquivados (Dark) |
| `telas/Bulk Mode (Light) — Antes vs Depois.png` | Bulk Mode Action Bar: +Arquivar (Light) |
| `telas/Bulk Mode (Dark) — Antes vs Depois.png` | Bulk Mode Action Bar: +Arquivar (Dark) |
| `telas/StockItemDetailsPage (Light) — Botão Arquivar.png` | StockItemDetailsPage: Botão Arquivar (Light) |
| `telas/StockItemDetailsPage (Dark) — Botão Arquivar.png` | StockItemDetailsPage: Botão Arquivar (Dark) |
| `telas/Modal Confirmar Arquivar (Light).png` | Modal Confirmar Arquivar (Light) |
| `telas/Modal Confirmar Arquivar (Dark).png` | Modal Confirmar Arquivar (Dark) |
| `telas/StockView Arquivados (Light) — Filtro ativo.png` | StockView filtro Arquivados ativo (Light) |
| `telas/StockView Arquivados (Dark) — Filtro ativo.png` | StockView filtro Arquivados ativo (Dark) |
