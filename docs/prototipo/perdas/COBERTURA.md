# Matriz de Cobertura 100% — Perdas, Descartes e Incidentes em Massa (#115)

> **Regra de ouro (`kraken-prototyping-flow`):** Nenhuma tela, aba, modal, drawer ou fluxo fica de fora.  
> **Responsável:** `Kraken Drafter` (`APE-2333`)  
> **GitHub Issue:** [#115](https://github.com/ApenasGabs/meuestoque/issues/115)  
> **Penpot Team:** `Kraken Studio` (`4bf87033-2c0a-801e-8009-1c2f721d61d7`)  
> **Penpot File:** `New File 1` (`https://design.apenasgabs.dev`, `fileId: 5881b452-5aff-8038-8009-20d4eaff506d` · Página `Perdas & Incidentes (#115)`)  
> **Status Penpot:** Concluído · 11 boards exportados (`docs/prototipo/perdas/telas/*.png`) + 24 prints originais (`docs/prototipo/perdas/antes/*.png`)

---

## 1. Matriz de Telas, Modais e Estados (Antes ➔ Depois · 100% Coberto)

| ID | Tela / Modal / Fluxo | Viewport / Tema | Print Antes (`docs/prototipo/perdas/antes/`) | Board Penpot (`Perdas & Incidentes (#115)`) | Print Depois (`docs/prototipo/perdas/telas/`) | Status |
|---|---|---|---|---|---|---|
| `PER-01` | `StockView` Bulk Mode — Barra de ações em massa + botão `Registrar perda` | `360×680` (Light) | `stock-mobile-light.png` | `perdas-01-bulk-bar-antes-depois-360` | `perdas-01-bulk-bar-antes-depois-360.png` | `[x]` |
| `PER-02` | Modal/Drawer de Perda em Massa (chips motivo, título, data retroativa, perda parcial/total, prejuízo FIFO, lista de compras, sticky footer) | `360×680` (Light) | `stock-mobile-light.png` | `perdas-02-modal-massa-360-light` | `perdas-02-modal-massa-360-light.png` | `[x]` |
| `PER-03` | Modal/Drawer de Perda em Massa — Estado **Vincular a incidente recente** | `360×680` (Dark) | `stock-mobile-dark.png` | `perdas-03-modal-massa-360-dark` | `perdas-03-modal-massa-360-dark.png` | `[x]` |
| `PER-04` | Modal de Perda em Massa — Layout 2 colunas Desktop | `1440×900` (Light) | `stock-desktop-light.png` | `perdas-04-modal-massa-desktop-1440` | `perdas-04-modal-massa-desktop-1440.png` | `[x]` |
| `PER-05` | `StockItemDetailsPage` / Bottom Sheet — Ação `Registrar perda / descarte` (avulsa ou incidente) | `360×680` (Light) | `fluxo-filtrar-itens-criticos-no-estoque-passo-1.png` | `perdas-05-item-detalhes-antes-depois-360` | `perdas-05-item-detalhes-antes-depois-360.png` | `[x]` |
| `PER-06` | `FreezerPage` / `FreezerItemCard` — Ação `Descartar` vinculando a incidente existente ou novo | `360×680` (Light) | `freezer-mobile-light.png` | `perdas-06-freezer-descarte-antes-depois-360` | `perdas-06-freezer-descarte-antes-depois-360.png` | `[x]` |
| `PER-07` | `HistoryPage` — Abas `Compras` \| `Perdas e Incidentes` + Card `Resumo Mensal (Compras vs. Perdas)` | `360×680` (Light) | `history-mobile-light.png` | `perdas-07-history-abas-antes-depois-360` | `perdas-07-history-abas-antes-depois-360.png` | `[x]` |
| `PER-08` | `HistoryPage` — Card expansível de incidente + `Adicionar mais itens` + `Repor na lista` | `360×680` (Dark) | `history-mobile-dark.png` | `perdas-08-history-perdas-360-dark` | `perdas-08-history-perdas-360-dark.png` | `[x]` |
| `PER-09` | `HistoryPage` — Aba `Perdas e Incidentes` + Resumo Mensal 2 colunas | `768×1024` (Light) | `history-tablet-light.png` | `perdas-09-history-perdas-tablet-768` | `perdas-09-history-perdas-tablet-768.png` | `[x]` |
| `PER-10` | `ConsumptionHistoryDrawer` — Badge `Perda` / `Descarte` + referência ao incidente + exclusão da média | `360×680` (Light) | `stock-mobile-light.png` | `perdas-10-consumption-drawer-antes-depois-360` | `perdas-10-consumption-drawer-antes-depois-360.png` | `[x]` |
| `PER-11` | Estados obrigatórios: `Empty` (sem perdas), `Loading` (Skeleton) & `Error` (`Tentar novamente`) | `360×680` (Light) | — | `perdas-11-states-empty-loading-error-360` | `perdas-11-states-empty-loading-error-360.png` | `[x]` |

---

## 2. Checklist de Requisitos da Issue #115

- [x] Barra em massa (`StockView`) com botão `Registrar perda`
- [x] Modal/Drawer com 6 chips de categoria, título, data retroativa e opção `Vincular a incidente recente`
- [x] Ajuste rápido perda total (default) vs. perda parcial por item
- [x] Prejuízo estimado ao vivo em `R$` via FIFO + sinalização discreta para itens sem custo cadastrado
- [x] Checkbox `Adicionar itens perdidos à Lista de Compras` com toggle individual
- [x] Fluxo individual em `StockItemDetailsPage` / Bottom Sheet (`Registrar perda / descarte`)
- [x] Fluxo individual no `FreezerItemCard` (`Descartar` -> vincular a incidente ou criar novo)
- [x] `HistoryPage` com aba `Perdas e Incidentes`, card expansível (`Adicionar mais itens`, `Repor na lista`) e `Resumo Mensal (Compras vs. Perdas)` separando perdas evitáveis vs. incidentes
- [x] `ConsumptionHistoryDrawer` com badge próprio `Perda` / `Descarte`, referência ao incidente e indicação visual de exclusão do consumo habitual/média
- [x] Validação em `360×680` (mobile real com sticky footer), `375×812`, `768×1024` e `1440×900`, Light + Dark
