# Matriz de Cobertura 100% — Protótipo MeuEstoque (Aba Adega · Issue #112)

> **Regra de ouro (`kraken-prototyping-flow`):** Nenhuma tela, aba, modal, drawer ou fluxo do MeuEstoque fica de fora.
> **Responsável:** `Kraken Drafter` (`APE-2307`)
> **GitHub Issue:** [#112](https://github.com/ApenasGabs/meuestoque/issues/112)
> **Penpot Team:** `Kraken Studio` (`4bf87033-2c0a-801e-8009-1c2f721d61d7`)
> **Penpot File:** `New File 1` (`https://design.apenasgabs.dev`, `fileId: 5881b452-5aff-8038-8009-20d4eaff506d`)
> **Status Penpot:** Concluído · 19 boards exportados (`docs/prototipo/telas/*.png`) + 42 prints originais (`docs/prototipo/antes/*.png`)

---

## 1. Evolução da Navegação Principal (Antes ➔ Depois · 4 ➔ 5 Abas)

| ID | Tela / Fluxo | Viewport / Tema | Print Antes (`docs/prototipo/antes/`) | Board Penpot (Antes ➔ Depois) | Print Depois (`docs/prototipo/telas/`) | Status |
|---|---|---|---|---|---|---|
| `NAV-01` | Bottom Bar 4 ➔ 5 Abas (`Lista`, `Estoque`, `Congelados`, `Adega`, `Perfil`) | `360×680` (Light & Dark) | `list-mobile-light.png` / `list-mobile-dark.png` | `01 · Navegação / nav-antes-4-abas-360` ➔ `nav-mobile-360-light` / `nav-mobile-360-dark` | `nav-antes-4-abas-360.png` / `nav-mobile-360-light.png` / `nav-mobile-360-dark.png` | `[x]` |
| `NAV-02` | Bottom Bar 5 Abas (Ergonomia & Badges) | `375×812` (Light) | `list-mobile-light.png` | `01 · Navegação / nav-mobile-375-light` | `nav-mobile-375-light.png` | `[x]` |
| `NAV-03` | Barra Tablet 5 Abas | `768×1024` (Light) | `list-tablet-light.png` | `01 · Navegação / nav-tablet-768-light` | `nav-tablet-768-light.png` | `[x]` |
| `NAV-04` | Header Desktop 5 Abas | `1440×900` (Light & Dark) | `list-desktop-light.png` / `list-desktop-dark.png` | `01 · Navegação / nav-desktop-1440-light` | `nav-desktop-1440-light.png` | `[x]` |

---

## 2. Nova Aba Adega (`/adega`) — Telas, Cards, Modais e Estados

| ID | Tela / Modal / Estado | Viewport / Tema | Referência Irmã (`Freezer`) | Board Penpot | Print Depois (`docs/prototipo/telas/`) | Status |
|---|---|---|---|---|---|---|
| `ADG-01` | AdegaPage — Estado Padrão (Cheio, KPIs, Chips, Cards) | `360×680` (Light) | `freezer-mobile-light.png` | `02 · Adega / adega-mobile-360-light` | `adega-mobile-360-light.png` | `[x]` |
| `ADG-02` | AdegaPage — Estado Padrão (Dark) | `360×680` (Dark) | `freezer-mobile-dark.png` | `02 · Adega / adega-mobile-360-dark` | `adega-mobile-360-dark.png` | `[x]` |
| `ADG-03` | AdegaPage — Desktop & Tablet | `1440×900` & `768×1024` (Light) | `freezer-desktop-light.png` | `02 · Adega / adega-desktop-light` | `adega-desktop-light.png` | `[x]` |
| `ADG-04` | `BeverageItemCard` — Alcoólica (`% ABV`, `Dose 50 ml`, `Validade`) vs. Não Alcoólica vs. Aberta (`volume_restante_ml`) | `360px` (Light & Dark) | `FreezerItemCard.tsx` | `02 · Adega / adega-cards-variants` | `adega-cards-variants.png` | `[x]` |
| `ADG-05` | `BeverageItemModal` — Alcoólica (campos `% ABV`, `Dose (ml)`, Embalagem, Local, `Validade`, Sticky Footer, sem `safra`) | `360×680` (Light) | `FreezerItemModal.tsx` | `02 · Adega / adega-modal-alcoolica-360` + `03 · Modais / modal-01-cadastro-alcoolica-360-light` | `adega-modal-alcoolica-360.png` / `modal-01-cadastro-alcoolica-360-light.png` | `[x]` |
| `ADG-06` | `BeverageItemModal` — Não Alcoólica (sem `% ABV`, tipos não alcoólicos, `Validade`, Sticky Footer) | `360×680` (Dark) | `FreezerItemModal.tsx` | `02 · Adega / adega-modal-nao-alcoolica-360` | `adega-modal-nao-alcoolica-360.png` | `[x]` |
| `ADG-07` | Estado: Agrupado por Local (`Adega`, `Geladeira`, `Cervejeira`, `Bar/Armário`) | `360×680` (Light) | `fluxo-explorar-e-filtrar-itens-no-freezer-passo-2.png` | `02 · Adega / adega-state-por-local` | `adega-state-por-local.png` | `[x]` |
| `ADG-08` | Estado: Alerta Aberta / Vencendo (`error` / `warning` + prazo pós-abertura) | `360×680` (Light) | `fluxo-explorar-e-filtrar-itens-no-freezer-passo-1.png` | `02 · Adega / adega-state-alertas` | `adega-state-alertas.png` | `[x]` |
| `ADG-09` | Estados: Empty, Loading (Skeleton) & Error + Fluxos Descarte / `+ Lista` | `360×680` (Light) | — | `02 · Adega / adega-states-empty-loading-error` + `03 · Modais / modal-04-*` / `modal-05-*` | `adega-states-empty-loading-error.png` / `modal-04-confirmar-descarte-360-light.png` / `modal-05-acao-mais-lista-360-light.png` | `[x]` |

---

## 3. Inventário Completo do App Existente (Zero Perda de Funcionalidades)

> Consolidado a partir de `docs/guide/README.md` (18/12) e auditoria completa de rotas, modais e drawers em `src/ComprasWebShell.tsx`.

| ID | Módulo / Tela / Modal | Tipo | Print Antes (`docs/prototipo/antes/`) | Cobertura no Protótipo (Paridade 5 Abas / Preservação) | Status |
|---|---|---|---|---|---|
| `EX-01` | Lista de Compras (`/list`) | Tela Principal | `list-desktop-light.png`, `list-tablet-light.png`, `list-mobile-light.png` | Preservada integralmente; bottom bar atualizada para 5 abas (`NAV-01..04`) | `[x]` |
| `EX-02` | Escanear Nota (`NfceScannerModal` + `NfceReviewDrawer`) | Modal / Drawer | Coberto em Lista (`/list`) | Fluxo preservado sem alterações | `[x]` |
| `EX-03` | Escanear Código de Barras (`BarcodeScannerModal`) | Modal | Coberto em Lista (`/list`) | Fluxo preservado sem alterações | `[x]` |
| `EX-04` | Preços Tenda (`TendaPriceDrawer`) | Drawer | Coberto em Lista (`/list`) | Fluxo preservado sem alterações | `[x]` |
| `EX-05` | Estoque (`/stock`) & Detalhes (`/stock/item/:itemId`) | Tela Principal + Subrota | `stock-desktop-light.png`, `stock-mobile-light.png`, `fluxo-filtrar-itens-criticos-no-estoque-passo-*.png` | Preservada integralmente; bottom bar atualizada para 5 abas | `[x]` |
| `EX-06` | Central de Alarmes de Preço (`PriceAlarmsDrawer`) | Drawer | `fluxo-configurar-um-alarme-de-preco-passo-*.png` | Preservada no header superior em todas as 5 abas | `[x]` |
| `EX-07` | Congelados (`/freezer`) & `FreezerItemModal` | Tela Principal + Modal | `freezer-desktop-light.png`, `freezer-mobile-light.png`, `fluxo-explorar-e-filtrar-itens-no-freezer-passo-*.png` | Preservada integralmente; modelo de referência para `Adega` | `[x]` |
| `EX-08` | Histórico de Compras (`/history`) | Tela Principal | `history-desktop-light.png`, `history-mobile-light.png` | Preservada integralmente | `[x]` |
| `EX-09` | Grupos e Compartilhamento (`/group`) | Tela Principal | `group-desktop-light.png`, `group-mobile-light.png` | Preservada integralmente | `[x]` |
| `EX-10` | Perfil e Preferências (`/profile`) | Tela Principal | `profile-desktop-light.png`, `profile-mobile-light.png` | Preservada integralmente; inclui `McpKeysSection` | `[x]` |
| `EX-11` | Seletor de Temas (`ThemeSelector` — 33 temas) | Modal / Seletor | `fluxo-personalizar-o-tema-visual-no-perfil-passo-*.png` | Preservado integralmente (Adega usa tokens semânticos DaisyUI) | `[x]` |
| `EX-12` | Autenticação (`LoginPage`, `RegisterPage`, `OAuthAuthorizePage`) | Rotas Públicas | — (público) | Preservadas sem alteração de navegação privada | `[x]` |
