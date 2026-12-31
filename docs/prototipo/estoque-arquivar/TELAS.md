# Inventário de Telas — Arquivar/Restaurar Estoque

**FigCraft Hub (v2 sanado):** https://design.apenasgabs.dev/files/354fdc47-7a49-4d96-928f-8ee2ca801d93

---

## Boards Antes ➔ Depois

| ID | Board | Viewport | Tema | Print |
|---|---|---|---|---|
| `ARQ-01` | ProductCard: Normal vs Arquivado | `360px` card | Light | `telas/ProductCard (Light) — Normal vs Arquivado.png` |
| `ARQ-02` | ProductCard: Normal vs Arquivado | `360px` card | Dark | `telas/ProductCard (Dark) — Normal vs Arquivado.png` |
| `ARQ-03` | StockView Chips: Antes (3) ➔ Depois (+Arquivados) | `580px` | Light | `telas/StockView Chips (Light) — +Arquivados.png` |
| `ARQ-04` | StockView Chips: Antes (3) ➔ Depois (+Arquivados) | `580px` | Dark | `telas/StockView Chips (Dark) — +Arquivados.png` |
| `ARQ-05` | Bulk Mode Action Bar: Antes ➔ Depois (+Arquivar N) | `360px` | Light | `telas/Bulk Mode (Light) — Antes vs Depois.png` |
| `ARQ-06` | Bulk Mode Action Bar: Antes ➔ Depois (+Arquivar N) | `360px` | Dark | `telas/Bulk Mode (Dark) — Antes vs Depois.png` |
| `ARQ-07` | StockItemDetailsPage: Hierarquia de ações com Arquivar | `360×490` | Light | `telas/StockItemDetailsPage (Light) — Botão Arquivar.png` |
| `ARQ-08` | StockItemDetailsPage: Hierarquia de ações com Arquivar | `360×490` | Dark | `telas/StockItemDetailsPage (Dark) — Botão Arquivar.png` |
| `ARQ-09` | Modal Confirmar Arquivar | `360×400` | Light | `telas/Modal Confirmar Arquivar (Light).png` |
| `ARQ-10` | Modal Confirmar Arquivar | `360×400` | Dark | `telas/Modal Confirmar Arquivar (Dark).png` |
| `ARQ-11` | StockView filtro Arquivados ativo (3 cards + Restaurar) | `360×440` | Light | `telas/StockView Arquivados (Light) — Filtro ativo.png` |
| `ARQ-12` | StockView filtro Arquivados ativo (3 cards + Restaurar) | `360×440` | Dark | `telas/StockView Arquivados (Dark) — Filtro ativo.png` |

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
