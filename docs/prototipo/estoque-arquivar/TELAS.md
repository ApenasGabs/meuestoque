# Inventário de Telas — Arquivar/Restaurar Estoque

**FigCraft Hub:** https://design.apenasgabs.dev/files/d533b16d-f824-45cd-85a2-432c9cb517d3

---

## Boards Antes ➔ Depois

| ID | Board | Viewport | Tema | Print |
|---|---|---|---|---|
| `ARQ-01` | ProductCard: Normal vs Arquivado | `360px` card | Light | `telas/01-product-card-light.png` |
| `ARQ-02` | ProductCard: Normal vs Arquivado | `360px` card | Dark | `telas/02-product-card-dark.png` |
| `ARQ-03` | StockView Chips: Antes (3) ➔ Depois (+Arquivados) | `580px` | Light | `telas/03-stock-chips-light.png` |
| `ARQ-04` | StockView Chips: Antes (3) ➔ Depois (+Arquivados) | `580px` | Dark | `telas/04-stock-chips-dark.png` |
| `ARQ-05` | Bulk Mode Action Bar: Antes ➔ Depois (+Arquivar N) | `360px` | Light | `telas/05-bulk-mode-light.png` |
| `ARQ-06` | Bulk Mode Action Bar: Antes ➔ Depois (+Arquivar N) | `360px` | Dark | `telas/06-bulk-mode-dark.png` |
| `ARQ-07` | StockItemDetailsPage: Hierarquia de ações com Arquivar | `360×490` | Light | `telas/07-details-page-light.png` |
| `ARQ-08` | StockItemDetailsPage: Hierarquia de ações com Arquivar | `360×490` | Dark | `telas/08-details-page-dark.png` |
| `ARQ-09` | Modal Confirmar Arquivar | `360×400` | Light | `telas/09-modal-confirmar-light.png` |
| `ARQ-10` | Modal Confirmar Arquivar | `360×400` | Dark | `telas/10-modal-confirmar-dark.png` |
| `ARQ-11` | StockView filtro Arquivados ativo (3 cards + Restaurar) | `360×440` | Light | `telas/11-stock-arquivados-light.png` |
| `ARQ-12` | StockView filtro Arquivados ativo (3 cards + Restaurar) | `360×440` | Dark | `telas/12-stock-arquivados-dark.png` |

---

## Especificação do Fluxo Principal

```
[StockView] Usuário long-press no card → Entra em Bulk Mode
  → Seleciona N itens
  → Clica "Arquivar (N)" na Action Bar
    → Modal de confirmação
      → "Arquivar" → itens removidos do estoque ativo (aparecem em filtro Arquivados)
      → "Cancelar" → volta ao Bulk Mode

[StockView] Chip "Arquivados (N)" ativo
  → Lista de cards arquivados com badge "Arquivado"
  → Cada card tem botão "↩ Restaurar"
    → Item volta ao estoque ativo (chip some quando N=0)

[ProductCard] Botão "Arquivar" na área de ações
  → Modal de confirmação
    → "Arquivar" → card some do estoque ativo

[StockItemDetailsPage] Botão "Arquivar item" (hierarquia: após Reg. Perda, antes de Excluir)
  → Modal de confirmação
    → "Arquivar" → item arquivado
```

---

## Regras de Negócio Captadas no Protótipo

1. **Arquivar ≠ Excluir:** botões visualmente distintos (indigo vs. vermelho)
2. **Arquivar ≠ Registrar Perda:** Perda gera `stock_movement` tipo `perda/descarte`; Arquivar simplesmente move o item para estado `archived` sem movimento de estoque
3. **Restaurar:** item volta ao estoque com o mesmo saldo que tinha quando foi arquivado
4. **Chip Arquivados:** só aparece quando há itens arquivados (badge com count)
5. **Bulk Mode Linha 2:** layout em 2 linhas (Linha 1: Validade/Não aplica | Linha 2: Reg. Perda, Arquivar, Excluir)
6. **Visibilidade no filtro padrão:** itens arquivados NÃO aparecem no filtro "Todos" (somente no filtro "Arquivados")
