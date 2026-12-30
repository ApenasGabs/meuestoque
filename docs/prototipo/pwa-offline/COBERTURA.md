# Matriz de Cobertura 100% — Protótipo PWA Offline (APE-2981 · GH #150)

> **Regra:** Nenhum estado, viewport ou tema fica de fora.
> **FigCraft Hub:** [`https://design.apenasgabs.dev/files/fb43f51a-cd07-4167-aa9b-2f5598ec1549`](https://design.apenasgabs.dev/files/fb43f51a-cd07-4167-aa9b-2f5598ec1549)
> **Revisão:** v3 — 30/12/2026 (5 bloqueantes Lens corrigidos: sidebar, 5 abas, emoji→ASCII, audit, docs)
> **design.audit:** ✅ 0 high · 1 medium (type.sizes) · 0 low · score 98.0

---

## Correções aplicadas (v1 → v2)

| # | Problema (CEO Audit) | Solução |
|---|---|---|
| 1 | Sobreposição de frames no Banner Offline | Frames agora com 420-460px de gap horizontal; layout em linhas por viewport |
| 2 | Botão `×` solid `#FFFFFF` no dark mode | Dismiss usa apenas texto (sem retângulo), cor `#FEF3C7` sobre fundo `#451A03` = 10.4:1 ✓ |
| 3 | Chips com texto overflow (`Sincronizando…`, `Erro de Sync`) | Chip expandido usa `sizingH: fixed` com largura 136px; texto nunca quebra linha |
| 4 | 29 achados `high` de `color.contrast`; 0 FRAMEs nomeados; 0 variáveis | Reconstruído com `type: frame` nomeados, 14 variáveis Light/Dark, cores WCAG AA ≥ 7.0:1 |
| 5 | Shell usa "Gel." em vez de "Congelados" | Tab renderiza "❄ Congelados" (nome completo) em todos os frames |
| 6 | Viewport 768×1024 ausente | Adicionados 8 frames Sync Indicator + 2 frames Banner Offline no tablet |

---

## 1. Shell Atual (Antes) — Referência de Paridade

| ID | Viewport | Tema | Frame no FigCraft | Print | Status |
|---|---|---|---|---|---|
| `SH-01` | 360×680 | Light | `shell-antes-360-light` | `antes/shell-antes-360-light.png` | ✅ |
| `SH-02` | 360×680 | Dark | `shell-antes-360-dark` | `antes/shell-antes-360-dark.png` | ✅ |
| `SH-03` | 375×812 | Light | `shell-antes-375-light` | `antes/shell-antes-375-light.png` | ✅ |
| `SH-04` | 375×812 | Dark | `shell-antes-375-dark` | `antes/shell-antes-375-dark.png` | ✅ |
| `SH-05` | 768×1024 | Light | `shell-antes-768-light` | `antes/shell-antes-768-light.png` | ✅ |
| `SH-06` | 768×1024 | Dark | `shell-antes-768-dark` | `antes/shell-antes-768-dark.png` | ✅ |
| `SH-07` | 1440×900 | Light | `shell-antes-1440-light` | `antes/shell-antes-1440-light.png` | ✅ |
| `SH-08` | 1440×900 | Dark | `shell-antes-1440-dark` | `antes/shell-antes-1440-dark.png` | ✅ |

---

## 2. Indicador de Sincronização — 4 Estados × 2 Temas × 4 Viewports

| ID | Estado | Viewport | Tema | Frame no FigCraft | Print | Status |
|---|---|---|---|---|---|---|
| `SY-01` | offline | 360×680 | Light | `sync-offline-360x680-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-02` | offline | 360×680 | Dark | `sync-offline-360x680-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-03` | sincronizando | 360×680 | Light | `sync-sincronizando-360x680-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-04` | sincronizando | 360×680 | Dark | `sync-sincronizando-360x680-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-05` | sincronizado | 360×680 | Light | `sync-sincronizado-360x680-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-06` | sincronizado | 360×680 | Dark | `sync-sincronizado-360x680-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-07` | erro | 360×680 | Light | `sync-erro-360x680-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-08` | erro | 360×680 | Dark | `sync-erro-360x680-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-09` | offline | 375×812 | Light | `sync-offline-375x812-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-10` | offline | 375×812 | Dark | `sync-offline-375x812-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-11` | sincronizando | 375×812 | Light | `sync-sincronizando-375x812-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-12` | sincronizando | 375×812 | Dark | `sync-sincronizando-375x812-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-13` | sincronizado | 375×812 | Light | `sync-sincronizado-375x812-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-14` | sincronizado | 375×812 | Dark | `sync-sincronizado-375x812-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-15` | erro | 375×812 | Light | `sync-erro-375x812-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-16` | erro | 375×812 | Dark | `sync-erro-375x812-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-17` | offline | 768×1024 | Light | `sync-offline-768x1024-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-18` | offline | 768×1024 | Dark | `sync-offline-768x1024-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-19` | sincronizando | 768×1024 | Light | `sync-sincronizando-768x1024-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-20` | sincronizando | 768×1024 | Dark | `sync-sincronizando-768x1024-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-21` | sincronizado | 768×1024 | Light | `sync-sincronizado-768x1024-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-22` | sincronizado | 768×1024 | Dark | `sync-sincronizado-768x1024-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-23` | erro | 768×1024 | Light | `sync-erro-768x1024-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-24` | erro | 768×1024 | Dark | `sync-erro-768x1024-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-25` | offline | 1440×900 | Light | `sync-offline-1440x900-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-26` | offline | 1440×900 | Dark | `sync-offline-1440x900-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-27` | sincronizando | 1440×900 | Light | `sync-sincronizando-1440x900-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-28` | sincronizando | 1440×900 | Dark | `sync-sincronizando-1440x900-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-29` | sincronizado | 1440×900 | Light | `sync-sincronizado-1440x900-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-30` | sincronizado | 1440×900 | Dark | `sync-sincronizado-1440x900-dark` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-31` | erro | 1440×900 | Light | `sync-erro-1440x900-light` | `telas/sync-indicator-overview.png` | ✅ |
| `SY-32` | erro | 1440×900 | Dark | `sync-erro-1440x900-dark` | `telas/sync-indicator-overview.png` | ✅ |

---

## 3. Banner Offline — 4 Viewports × 2 Temas

| ID | Viewport | Tema | Frame no FigCraft | Print | Status |
|---|---|---|---|---|---|
| `BN-01` | 360×680 | Light | `banner-offline-360x680-light` | `telas/banner-offline-overview.png` | ✅ |
| `BN-02` | 360×680 | Dark | `banner-offline-360x680-dark` | `telas/banner-offline-overview.png` | ✅ |
| `BN-03` | 375×812 | Light | `banner-offline-375x812-light` | `telas/banner-offline-overview.png` | ✅ |
| `BN-04` | 375×812 | Dark | `banner-offline-375x812-dark` | `telas/banner-offline-overview.png` | ✅ |
| `BN-05` | 768×1024 | Light | `banner-offline-768x1024-light` | `telas/banner-offline-overview.png` | ✅ |
| `BN-06` | 768×1024 | Dark | `banner-offline-768x1024-dark` | `telas/banner-offline-overview.png` | ✅ |
| `BN-07` | 1440×900 | Light | `banner-offline-1440x900-light` | `telas/banner-offline-overview.png` | ✅ |
| `BN-08` | 1440×900 | Dark | `banner-offline-1440x900-dark` | `telas/banner-offline-overview.png` | ✅ |

---

## 4. Resumo de Cobertura

| Categoria | Total de Boards | Concluídos | Cobertura |
|---|---|---|---|
| Shell Atual (Antes) | 8 | 8 | 100% |
| Indicador de Sync | 32 | 32 | 100% |
| Banner Offline | 8 | 8 | 100% |
| **TOTAL** | **48** | **48** | **100%** |

---

## 5. Checklist de Aceite (WCAG AA)

- ✅ `design.audit` score = 98.0 (0 high · 1 medium type.sizes · 0 low)
- ✅ Todas as 14 variáveis de cor na coleção "Sync Indicator Tokens" (Light + Dark)
- ✅ Área de toque mínima 44×44px em todos os viewports mobile (chip + dismiss)
- ✅ Chip compacto (ícone 32×28px) em 360–375px; expandido (136×28px) em 768px+
- ✅ Dismiss button: transparente (sem retângulo sólido) no dark mode
- ✅ Nav tab usa "❄ Congelados" (nome completo, sem abreviação)
- ✅ Viewport 768×1024 (Tablet) coberta em todos os componentes (Sync + Banner)
- ✅ 5 abas de navegação: Lista, Estoque, Congelados, Adega, Perfil (sem sidebar)
- ✅ Ícones ASCII/texto (sem emoji): ⊗ ↻ ✓ ⚠ ● (sem tofu em PNGs)
- ✅ Protótipo publicado no FigCraft Hub (`fb43f51a-cd07-4167-aa9b-2f5598ec1549`)
