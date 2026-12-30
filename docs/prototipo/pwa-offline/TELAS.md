# Inventário de Telas — Protótipo PWA Offline (APE-2981)

> FigCraft Hub: [`https://design.apenasgabs.dev/files/f6fa1075-c09a-47e2-b3a5-f05179af340f`](https://design.apenasgabs.dev/files/f6fa1075-c09a-47e2-b3a5-f05179af340f)

---

## Página 1 — Tokens & Design System

| Elemento | Descrição |
|---|---|
| Paleta Light | 9 tokens: base-100, 200, 300, content, primary, success, warning, error, info |
| Paleta Dark | 9 tokens equivalentes para tema escuro |
| Chips de Sync | 4 variantes × 2 temas (Light + Dark) com área de toque 44×44px anotada |
| Banner Offline | Preview do banner em Light e Dark com medidas anotadas |

---

## Página 2 — Shell Atual (Antes)

| ID | Frame | Viewport | Tema | Print |
|---|---|---|---|---|
| `SH-01` | `shell-antes-360-light` | 360×680 | Light | `antes/shell-atual-antes.png` |
| `SH-02` | `shell-antes-360-dark` | 360×680 | Dark | `antes/shell-atual-antes.png` |
| `SH-03` | `shell-antes-375-light` | 375×812 | Light | `antes/shell-atual-antes.png` |
| `SH-04` | `shell-antes-768-light` | 768×1024 | Light | `antes/shell-atual-antes.png` |
| `SH-05` | `shell-antes-1440-light` | 1440×900 | Light | `antes/shell-atual-antes.png` |
| `SH-06` | `shell-antes-1440-dark` | 1440×900 | Dark | `antes/shell-atual-antes.png` |

> Todos marcados com anotação "← Sem indicador" na área onde o chip de sync deve aparecer.

---

## Página 3 — Indicador de Sincronização (Depois)

### Mobile 360×680 — Todos os Estados

| ID | Frame | Estado | Tema | Print |
|---|---|---|---|---|
| `SY-01` | `sync-offline-360×680-light` | offline | Light | `telas/sync-indicator-overview.png` |
| `SY-02` | `sync-offline-360×680-dark` | offline | Dark | `telas/sync-indicator-overview.png` |
| `SY-03` | `sync-syncing-360×680-light` | sincronizando | Light | `telas/sync-indicator-overview.png` |
| `SY-04` | `sync-syncing-360×680-dark` | sincronizando | Dark | `telas/sync-indicator-overview.png` |
| `SY-05` | `sync-synced-360×680-light` | sincronizado | Light | `telas/sync-indicator-overview.png` |
| `SY-06` | `sync-synced-360×680-dark` | sincronizado | Dark | `telas/sync-indicator-overview.png` |
| `SY-07` | `sync-error-360×680-light` | erro | Light | `telas/sync-indicator-overview.png` |
| `SY-08` | `sync-error-360×680-dark` | erro | Dark | `telas/sync-indicator-overview.png` |

### Mobile 375×812 — Todos os Estados

| ID | Frame | Estado | Tema |
|---|---|---|---|
| `SY-09` | `sync-offline-375×812-light` | offline | Light |
| `SY-10` | `sync-offline-375×812-dark` | offline | Dark |
| `SY-11` | `sync-syncing-375×812-light` | sincronizando | Light |
| `SY-12` | `sync-syncing-375×812-dark` | sincronizando | Dark |
| `SY-13` | `sync-synced-375×812-light` | sincronizado | Light |
| `SY-14` | `sync-synced-375×812-dark` | sincronizado | Dark |
| `SY-15` | `sync-error-375×812-light` | erro | Light |
| `SY-16` | `sync-error-375×812-dark` | erro | Dark |

### Desktop 1440×900 — Todos os Estados (Chip com rótulo)

| ID | Frame | Estado | Tema |
|---|---|---|---|
| `SY-17` | `sync-offline-desktop-light` | offline | Light |
| `SY-18` | `sync-offline-desktop-dark` | offline | Dark |
| `SY-19` | `sync-syncing-desktop-light` | sincronizando | Light |
| `SY-20` | `sync-syncing-desktop-dark` | sincronizando | Dark |
| `SY-21` | `sync-synced-desktop-light` | sincronizado | Light |
| `SY-22` | `sync-synced-desktop-dark` | sincronizado | Dark |
| `SY-23` | `sync-error-desktop-light` | erro | Light |
| `SY-24` | `sync-error-desktop-dark` | erro | Dark |

---

## Página 4 — Banner Offline (Depois)

| ID | Frame | Viewport | Tema | Pendentes |
|---|---|---|---|---|
| `BN-01` | `banner-offline-360×680-light` | 360×680 | Light | 3 |
| `BN-02` | `banner-offline-360×680-dark` | 360×680 | Dark | 3 |
| `BN-03` | `banner-offline-375×812-light` | 375×812 | Light | 3 |
| `BN-04` | `banner-offline-375×812-dark` | 375×812 | Dark | 3 |
| `BN-05` | `banner-offline-1440×900-light` | 1440×900 | Light | 3 |
| `BN-06` | `banner-offline-1440×900-dark` | 1440×900 | Dark | 3 |
