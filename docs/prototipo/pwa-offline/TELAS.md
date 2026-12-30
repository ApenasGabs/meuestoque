# Inventário de Telas — Protótipo PWA Offline (APE-2981)

> FigCraft Hub: [`https://design.apenasgabs.dev/files/559ce9cd-5d72-4e09-8777-6356d89cabd9`](https://design.apenasgabs.dev/files/559ce9cd-5d72-4e09-8777-6356d89cabd9)
> Revisão v4 — 30/12/2026 (paridade 1:1 com ComprasWebShell/useIsDesktop/Navbar, ícones vetoriais SVG, 0 colisões, design.audit 100.0)

---

## Página 1 — Tokens & Design System

| Elemento | Descrição |
|---|---|
| Variáveis (coleção "Sync Indicator Tokens") | 14 tokens de cor × 2 modos (Light / Dark) — WCAG AA ≥ 7.0:1 |
| Swatches Light/Dark | 4 estados × 2 temas = 8 FRAMEs com token, hex e nome |
| `state/offline` | bg `#FFFBEB` / txt `#92400E` (Light) · bg `#451A03` / txt `#FDE68A` (Dark) |
| `state/syncing` | bg `#EFF6FF` / txt `#1E40AF` (Light) · bg `#1E3A8A` / txt `#BFDBFE` (Dark) |
| `state/synced` | bg `#F0FDF4` / txt `#166534` (Light) · bg `#14532D` / txt `#BBF7D0` (Dark) |
| `state/error` | bg `#FEF2F2` / txt `#991B1B` (Light) · bg `#7F1D1D` / txt `#FECACA` (Dark) |

Preview: [`telas/tokens-design-system.png`](./telas/tokens-design-system.png)

---

## Página 2 — Shell Atual (Antes)

Referência 1:1 do `src/ComprasWebShell.tsx` (5 abas: Lista, Estoque, Congelados, Adega, Perfil — sem indicador de sync).

| ID | Frame | Viewport | Tema | Print |
|---|---|---|---|---|
| `SH-01` | `shell-antes-360-light` | 360×680 | Light | `antes/shell-antes-360-light.png` |
| `SH-02` | `shell-antes-360-dark` | 360×680 | Dark | `antes/shell-antes-360-dark.png` |
| `SH-03` | `shell-antes-375-light` | 375×812 | Light | `antes/shell-antes-375-light.png` |
| `SH-04` | `shell-antes-375-dark` | 375×812 | Dark | `antes/shell-antes-375-dark.png` |
| `SH-05` | `shell-antes-768-light` | 768×1024 | Light | `antes/shell-antes-768-light.png` |
| `SH-06` | `shell-antes-768-dark` | 768×1024 | Dark | `antes/shell-antes-768-dark.png` |
| `SH-07` | `shell-antes-1440-light` | 1440×900 | Light | `antes/shell-antes-1440-light.png` |
| `SH-08` | `shell-antes-1440-dark` | 1440×900 | Dark | `antes/shell-antes-1440-dark.png` |

> Visão geral: [`antes/shell-atual-antes.png`](./antes/shell-atual-antes.png)

---

## Página 3 — Indicador de Sincronização (Depois)

Chip de sync no navbar: modo compacto (ícone 32×28px) em mobile, expandido (ícone + rótulo 136×28px) em tablet/desktop. Área de toque ≥ 44px garantida.

### Mobile 360×680 — 4 Estados × 2 Temas

| ID | Frame | Estado | Tema | Print |
|---|---|---|---|---|
| `SY-01` | `sync-offline-360x680-light` | offline | Light | `telas/sync-indicator-overview.png` |
| `SY-02` | `sync-offline-360x680-dark` | offline | Dark | `telas/sync-indicator-overview.png` |
| `SY-03` | `sync-sincronizando-360x680-light` | sincronizando | Light | `telas/sync-indicator-overview.png` |
| `SY-04` | `sync-sincronizando-360x680-dark` | sincronizando | Dark | `telas/sync-indicator-overview.png` |
| `SY-05` | `sync-sincronizado-360x680-light` | sincronizado | Light | `telas/sync-indicator-overview.png` |
| `SY-06` | `sync-sincronizado-360x680-dark` | sincronizado | Dark | `telas/sync-indicator-overview.png` |
| `SY-07` | `sync-erro-360x680-light` | erro | Light | `telas/sync-indicator-overview.png` |
| `SY-08` | `sync-erro-360x680-dark` | erro | Dark | `telas/sync-indicator-overview.png` |

### Mobile 375×812 — 4 Estados × 2 Temas

| ID | Frame | Estado | Tema |
|---|---|---|---|
| `SY-09` | `sync-offline-375x812-light` | offline | Light |
| `SY-10` | `sync-offline-375x812-dark` | offline | Dark |
| `SY-11` | `sync-sincronizando-375x812-light` | sincronizando | Light |
| `SY-12` | `sync-sincronizando-375x812-dark` | sincronizando | Dark |
| `SY-13` | `sync-sincronizado-375x812-light` | sincronizado | Light |
| `SY-14` | `sync-sincronizado-375x812-dark` | sincronizado | Dark |
| `SY-15` | `sync-erro-375x812-light` | erro | Light |
| `SY-16` | `sync-erro-375x812-dark` | erro | Dark |

### Tablet 768×1024 — 4 Estados × 2 Temas (chip expandido)

| ID | Frame | Estado | Tema |
|---|---|---|---|
| `SY-17` | `sync-offline-768x1024-light` | offline | Light |
| `SY-18` | `sync-offline-768x1024-dark` | offline | Dark |
| `SY-19` | `sync-sincronizando-768x1024-light` | sincronizando | Light |
| `SY-20` | `sync-sincronizando-768x1024-dark` | sincronizando | Dark |
| `SY-21` | `sync-sincronizado-768x1024-light` | sincronizado | Light |
| `SY-22` | `sync-sincronizado-768x1024-dark` | sincronizado | Dark |
| `SY-23` | `sync-erro-768x1024-light` | erro | Light |
| `SY-24` | `sync-erro-768x1024-dark` | erro | Dark |

### Desktop 1440×900 — 4 Estados × 2 Temas (chip expandido com rótulo)

| ID | Frame | Estado | Tema |
|---|---|---|---|
| `SY-25` | `sync-offline-1440x900-light` | offline | Light |
| `SY-26` | `sync-offline-1440x900-dark` | offline | Dark |
| `SY-27` | `sync-sincronizando-1440x900-light` | sincronizando | Light |
| `SY-28` | `sync-sincronizando-1440x900-dark` | sincronizando | Dark |
| `SY-29` | `sync-sincronizado-1440x900-light` | sincronizado | Light |
| `SY-30` | `sync-sincronizado-1440x900-dark` | sincronizado | Dark |
| `SY-31` | `sync-erro-1440x900-light` | erro | Light |
| `SY-32` | `sync-erro-1440x900-dark` | erro | Dark |

---

## Página 4 — Banner Offline (Depois)

Banner âmbar 44px fixo abaixo do navbar (não bloqueia o conteúdo). Botão de dismiss transparente (sem retângulo sólido no dark mode). Texto: "Offline · 3 ações pendentes".

| ID | Frame | Viewport | Tema | Print |
|---|---|---|---|---|
| `BN-01` | `banner-offline-360x680-light` | 360×680 | Light | `telas/banner-offline-overview.png` |
| `BN-02` | `banner-offline-360x680-dark` | 360×680 | Dark | `telas/banner-offline-overview.png` |
| `BN-03` | `banner-offline-375x812-light` | 375×812 | Light | `telas/banner-offline-overview.png` |
| `BN-04` | `banner-offline-375x812-dark` | 375×812 | Dark | `telas/banner-offline-overview.png` |
| `BN-05` | `banner-offline-768x1024-light` | 768×1024 | Light | `telas/banner-offline-overview.png` |
| `BN-06` | `banner-offline-768x1024-dark` | 768×1024 | Dark | `telas/banner-offline-overview.png` |
| `BN-07` | `banner-offline-1440x900-light` | 1440×900 | Light | `telas/banner-offline-overview.png` |
| `BN-08` | `banner-offline-1440x900-dark` | 1440×900 | Dark | `telas/banner-offline-overview.png` |
