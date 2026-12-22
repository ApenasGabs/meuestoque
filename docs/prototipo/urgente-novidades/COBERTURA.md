# Matriz de Cobertura 100% — Flag Urgente (`/list`) & Modal de Novidades (GH #121, #122)

> **Regra de ouro (`kraken-prototyping-flow`):** Nenhuma tela, modal, sheet, estado ou funcionalidade do escopo fica de fora.  
> **Responsável:** `Kraken Drafter` (`APE-2345`)  
> **GitHub Issues:** [#121](https://github.com/ApenasGabs/meuestoque/issues/121) · [#122](https://github.com/ApenasGabs/meuestoque/issues/122)  
> **Penpot Team:** `Kraken Studio` (`4bf87033-2c0a-801e-8009-1c2f721d61d7`)  
> **Penpot File:** `New File 1` (`https://design.apenasgabs.dev`, `fileId: 5881b452-5aff-8038-8009-20d4eaff506d`) · Página: `Urgente (/list) & Novidades (#121, #122)`  
> **Versão Salva no Penpot:** `Protótipo Flag Urgente (#121) & Modal de Novidades (#122) — Completo (Antes -> Depois)`  
> **Status:** Concluído · 14 boards exportados (`docs/prototipo/urgente-novidades/telas/*.png`) + 15 prints originais (`docs/prototipo/urgente-novidades/antes/*.png`)

---

## 1. Cobertura GH #121 — Flag Urgente na Lista de Compras (`/list`)

| ID | Tela / Fluxo / Estado | Viewport / Tema | Print Antes (`docs/prototipo/urgente-novidades/antes/`) | Board Penpot | Print Depois (`docs/prototipo/urgente-novidades/telas/`) | Status |
|---|---|---|---|---|---|---|
| `URG-00` | Design System & Tokens Semânticos (Light + Dark) | Tokens | — | `00 · Tokens & Design System (GH #121 / #122)` | `tokens-urgente-novidades.png` | `[x]` |
| `URG-01` | `ShoppingListView` — Antes ➔ Depois (contador `· N urgentes`, chip `Urgentes (N)`, seções `URGENTES` / `DEMAIS ITENS`) | `360×680` (Light) | `list-mobile-light.png` | `URG-01 · Antes -> Depois /list (360x680 Light)` | `urg-01-antes-depois-360-light.png` | `[x]` |
| `URG-02` | `ShoppingListView` — Lista com urgentes + comprado urgente (`No carrinho`) | `360×680` (Dark) | `list-mobile-dark.png` | `URG-02 · /list Urgentes (360x680 Dark)` | `urg-02-list-mobile-360-dark.png` | `[x]` |
| `URG-03` | Entrada Rápida + Parser `!` + toggle `Urgente` + pílula em `smart-draft-preview` | `360×680` (Light) | `list-mobile-light.png` | `URG-03 · Parser '!' & smart-draft-preview (360x680)` | `urg-03-parser-preview-360-light.png` | `[x]` |
| `URG-04` | `ShoppingListItem` — 4 variantes (Normal colapsado, Normal expandido mobile, Urgente pendente, Urgente comprado) | `360px` (Light & Dark) | `list-mobile-light.png` / `list-mobile-dark.png` | `URG-04 · ShoppingListItem Variantes (360px)` | `urg-04-card-variants-360.png` | `[x]` |
| `URG-05` | Filtro `Urgentes (N)` ativo + Estado Vazio do filtro | `375×812` (Light) | `list-mobile-light.png` | `URG-05 · Filtro Urgentes Ativo & Empty (375x812)` | `urg-05-filtro-urgentes-375-light.png` | `[x]` |
| `URG-06` | `ShoppingListView` — Layout Tablet | `768×1024` (Light) | `list-tablet-light.png` / `list-tablet-dark.png` | `URG-06 · Tablet /list Urgentes (768x1024)` | `urg-06-tablet-768-light.png` | `[x]` |
| `URG-07` | `ShoppingListView` — Layout Desktop (botão toggle na linha 1) | `1440×900` (Light) | `list-desktop-light.png` / `list-desktop-dark.png` | `URG-07 · Desktop /list Urgentes (1440x900)` | `urg-07-desktop-1440-light.png` | `[x]` |

---

## 2. Cobertura GH #122 — Modal de Novidades + Perfil (`/profile`)

| ID | Tela / Modal / Estado | Viewport / Tema | Print Antes (`docs/prototipo/urgente-novidades/antes/`) | Board Penpot | Print Depois (`docs/prototipo/urgente-novidades/telas/`) | Status |
|---|---|---|---|---|---|---|
| `NOV-01` | Bottom Sheet `Novidades da versão` (corpo rolável + rodapé fixo `Entendi` nunca cortado) | `360×680` (Light) | `list-mobile-light.png` | `NOV-01 · Modal Novidades (360x680 Light)` | `nov-01-modal-360-light.png` | `[x]` |
| `NOV-02` | Bottom Sheet `Novidades da versão` | `360×680` (Dark) | `list-mobile-dark.png` | `NOV-02 · Modal Novidades (360x680 Dark)` | `nov-02-modal-360-dark.png` | `[x]` |
| `NOV-03` | Modal `Novidades da versão` (Mobile `375×812` & Tablet `768×1024`) | `375×812` & `768×1024` (Light) | `list-tablet-light.png` | `NOV-03 · Modal Novidades (375x812 & 768x1024)` | `nov-03-modal-375-768.png` | `[x]` |
| `NOV-04` | Modal `Novidades da versão` (Desktop centralizado) | `1440×900` (Light) | `list-desktop-light.png` | `NOV-04 · Modal Novidades Desktop (1440x900)` | `nov-04-modal-desktop-1440-light.png` | `[x]` |
| `NOV-05` | `ProfilePage` (`/profile`) — Card `Sobre o App` Antes ➔ Depois (`v1.37.3` ➔ `v1.41.0` + reabrir resumo) | `360×680` (Light & Dark) | `profile-mobile-light.png` / `profile-mobile-dark.png` | `NOV-05 · Perfil Sobre o App Antes -> Depois (360x680)` | `nov-05-profile-sobre-antes-depois-360.png` | `[x]` |
| `NOV-06` | Estados Obrigatórios (`Loading` skeleton, `Empty`, `Error` fallback + `Tentar novamente`, `Success` feedback) | `360×680` (Light) | — | `NOV-06 · Estados (Loading, Empty, Error, Success)` | `nov-06-estados-empty-loading-error.png` | `[x]` |

---

## 3. Preservação de Protótipos Anteriores

- Os arquivos de `docs/prototipo/` (Adega · GH #112) e `docs/prototipo/perdas/` (Perdas & Incidentes · GH #115) permanecem **100% preservados** sem sobrescrita.
