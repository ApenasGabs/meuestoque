# Protótipo — Arquivar/Restaurar item no Estoque

**Issue:** [APE-2982](https://github.com/ApenasGabs/meuestoque/issues/151) · GitHub #151
**Trilha:** A — Aplicação Existente (Redesign / Evolução)
**Responsável:** Kraken Drafter
**Data:** 30/12/2026
**FigCraft Hub:** [https://design.apenasgabs.dev/files/d533b16d-f824-45cd-85a2-432c9cb517d3](https://design.apenasgabs.dev/files/d533b16d-f824-45cd-85a2-432c9cb517d3)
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
| `Light / Dark` | Todos os boards vêm em par (12 prints + 1 overview) |

---

## Arquivos

| Arquivo | Descrição |
|---|---|
| `estoque-arquivar-prototipo.figcraft` | Arquivo de design FigCraft com todos os 12 boards |
| `telas/00-overview.png` | Overview completo da página de design |
| `telas/01-product-card-light.png` | ProductCard: Normal vs Arquivado (Light) |
| `telas/02-product-card-dark.png` | ProductCard: Normal vs Arquivado (Dark) |
| `telas/03-stock-chips-light.png` | StockView Chips: +Arquivados (Light) |
| `telas/04-stock-chips-dark.png` | StockView Chips: +Arquivados (Dark) |
| `telas/05-bulk-mode-light.png` | Bulk Mode Action Bar: +Arquivar (Light) |
| `telas/06-bulk-mode-dark.png` | Bulk Mode Action Bar: +Arquivar (Dark) |
| `telas/07-details-page-light.png` | StockItemDetailsPage: Botão Arquivar (Light) |
| `telas/08-details-page-dark.png` | StockItemDetailsPage: Botão Arquivar (Dark) |
| `telas/09-modal-confirmar-light.png` | Modal Confirmar Arquivar (Light) |
| `telas/10-modal-confirmar-dark.png` | Modal Confirmar Arquivar (Dark) |
| `telas/11-stock-arquivados-light.png` | StockView filtro Arquivados ativo (Light) |
| `telas/12-stock-arquivados-dark.png` | StockView filtro Arquivados ativo (Dark) |
