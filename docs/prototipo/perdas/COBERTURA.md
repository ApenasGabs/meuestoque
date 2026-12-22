# Matriz de Cobertura 100% — Protótipo MeuEstoque (Perdas, Descartes & Incidentes · Issue #115)

> **Regra de ouro (`kraken-prototyping-flow`):** Nenhuma tela, modal, sheet, drawer ou fluxo do escopo fica de fora.
> **Responsável:** `Kraken Drafter` (`APE-2333` / Epic `APE-2332`)
> **GitHub Issue:** [#115](https://github.com/ApenasGabs/meuestoque/issues/115)
> **Penpot Team:** `Kraken Studio` (`4bf87033-2c0a-801e-8009-1c2f721d61d7`)
> **Penpot File:** `New File 1` (`https://design.apenasgabs.dev`, `fileId: 5881b452-5aff-8038-8009-20d4eaff506d`) · Página: `Perdas & Incidentes (#115)`
> **Versão Salva no Penpot:** `Protótipo Perdas & Incidentes (#115) — Completo (Antes -> Depois)`
> **Status:** Concluído · 12 boards exportados (`docs/prototipo/perdas/telas/*.png`) + 24 prints originais (`docs/prototipo/perdas/antes/*.png`)

---

## 1. Cobertura Antes ➔ Depois dos Fluxos da Issue #115

| ID | Tela / Modal / Fluxo | Viewport / Tema | Print Antes (`docs/prototipo/perdas/antes/`) | Board Penpot | Print Depois (`docs/prototipo/perdas/telas/`) | Status |
|---|---|---|---|---|---|---|
| `PER-01` | `StockView` — Barra de Ações em Massa (Antes ➔ Depois com `Registrar perda`) | `360×680` (Light) | `stock-mobile-light.png` / `fluxo-filtrar-itens-criticos-no-estoque-passo-*.png` | `perdas-01-bulk-antes-depois-360` | `perdas-01-bulk-antes-depois-360.png` | `[x]` |
| `PER-02` | Modal/Drawer `Registrar Perda / Incidente` (Novo incidente, chips, perda total vs. parcial, sem custo, FIFO, checkbox Lista, rodapé fixo) | `360×680` (Light) | — (novo fluxo) | `perdas-02-modal-massa-360-light` | `perdas-02-modal-massa-360-light.png` | `[x]` |
| `PER-03` | Modal/Drawer `Registrar Perda / Incidente` (Modo `Vincular a recente`) | `360×680` (Dark) | — (novo fluxo) | `perdas-03-modal-massa-360-dark` | `perdas-03-modal-massa-360-dark.png` | `[x]` |
| `PER-04` | `StockItemDetailsPage` — Ação secundária `Registrar perda / descarte` + `Consumo médio (sem perdas)` + movimentação `Perda · Incidente` | `360×680` (Light) | `stock-mobile-light.png` | `perdas-04-item-detalhes-360-light` | `perdas-04-item-detalhes-360-light.png` | `[x]` |
| `PER-05` | `FreezerPage` / `FreezerItemCard` — Antes (`Descartar` simples) ➔ Depois (`Sheet de Descarte + Incidente` existente/novo/avulso) | `360×680` (Light) | `freezer-mobile-light.png` / `fluxo-explorar-e-filtrar-itens-no-freezer-passo-*.png` | `perdas-05-freezer-descarte-360-light` | `perdas-05-freezer-descarte-360-light.png` | `[x]` |
| `PER-06` | `HistoryPage` — Aba `Perdas e Incidentes`, `Resumo Mensal (Compras vs. Perdas)` (evitáveis vs. incidentes) e card expansível (`+ Adicionar mais itens`, `Repor na lista`) | `360×680` (Light) | `history-mobile-light.png` | `perdas-06-history-aba-perdas-360-light` | `perdas-06-history-aba-perdas-360-light.png` | `[x]` |
| `PER-07` | `HistoryPage` — Aba `Perdas e Incidentes` & `Resumo Mensal` | `360×680` (Dark) | `history-mobile-dark.png` | `perdas-07-history-aba-perdas-360-dark` | `perdas-07-history-aba-perdas-360-dark.png` | `[x]` |
| `PER-08` | `ConsumptionHistoryDrawer` — Badge `Perda · Não é consumo`, vínculo com incidente e indicação `Excluído da média` | `360×680` (Light) | `stock-mobile-light.png` | `perdas-08-consumption-drawer-360-light` | `perdas-08-consumption-drawer-360-light.png` | `[x]` |
| `PER-09` | `HistoryPage` — Aba `Perdas e Incidentes` & `Resumo Mensal` (Desktop) | `1440×900` (Light) | `history-desktop-light.png` | `perdas-09-desktop-1440-light` | `perdas-09-desktop-1440-light.png` | `[x]` |
| `PER-10` | Estados Obrigatórios: `Empty State`, `Loading (Skeleton)`, `Error` (`Tentar novamente`) & `Success Toast` | `360×680` (Light) | — | `perdas-10-estados-empty-loading-error` | `perdas-10-estados-empty-loading-error.png` | `[x]` |
| `PER-11` | `HistoryPage` — Aba `Perdas e Incidentes` & `Resumo Mensal` (Tablet 2 colunas) | `768×1024` (Light) | `history-tablet-light.png` | `perdas-11-tablet-768-light` | `perdas-11-tablet-768-light.png` | `[x]` |
| `PER-12` | Modal/Drawer `Registrar Perda / Incidente` (Mobile padrão com respiro) | `375×812` (Light) | `stock-mobile-light.png` | `perdas-12-mobile-375-light` | `perdas-12-mobile-375-light.png` | `[x]` |

---

## 2. Inventário de Prints Originais (`docs/prototipo/perdas/antes/`)

| Arquivo | Tela / Fluxo Original | Viewports & Temas |
|---|---|---|
| `stock-{mobile,tablet,desktop}-{light,dark}.png` | `StockView` (`/stock`) | `375×812`, `768×1024`, `1440×900` · Light + Dark (6 prints) |
| `freezer-{mobile,tablet,desktop}-{light,dark}.png` | `FreezerPage` (`/freezer`) | `375×812`, `768×1024`, `1440×900` · Light + Dark (6 prints) |
| `history-{mobile,tablet,desktop}-{light,dark}.png` | `HistoryPage` (`/history`) | `375×812`, `768×1024`, `1440×900` · Light + Dark (6 prints) |
| `fluxo-filtrar-itens-criticos-no-estoque-passo-{1,2,3}.png` | Fluxo guiado no Estoque | `1440×900` Light (3 prints) |
| `fluxo-explorar-e-filtrar-itens-no-freezer-passo-{1,2,3}.png` | Fluxo guiado no Freezer | `1440×900` Light (3 prints) |

---

## 3. Preservação da Adega (#112)

- Os arquivos originais do protótipo da Adega em `docs/prototipo/{README,TELAS,COBERTURA}.md`, `docs/prototipo/antes/` e `docs/prototipo/telas/` permanecem **100% preservados** sem sobrescrita.
