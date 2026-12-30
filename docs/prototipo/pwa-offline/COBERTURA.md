# Matriz de Cobertura 100% — Protótipo PWA Offline (APE-2981 · GH #150)

> **Regra:** Nenhum estado, viewport ou tema fica de fora.
> **FigCraft Hub:** [`https://design.apenasgabs.dev/files/559ce9cd-5d72-4e09-8777-6356d89cabd9`](https://design.apenasgabs.dev/files/559ce9cd-5d72-4e09-8777-6356d89cabd9)
> **Revisão:** v4 — 30/12/2026 (paridade 1:1 com ComprasWebShell/useIsDesktop/Navbar, ícones vetoriais SVG, 0 colisões, variáveis 100% vinculadas)
> **design.audit (`scope: "document"`):** ✅ 0 high · 0 medium · 0 low · score 100.0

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

- ✅ `design.audit` (`scope: "document"`) score = 100.0 (0 high · 0 medium · 0 low)
- ✅ Todas as 14 variáveis de cor na coleção "Sync Indicator Tokens" (Light + Dark) vinculadas nos nós (`token.hardcoded-color: 0`)
- ✅ Área de toque mínima 44×44px em todos os viewports mobile (chip + dismiss)
- ✅ Chip compacto (ícone 32×28px) em 360–375px; expandido (136×28px) em 768px+
- ✅ Dismiss button: transparente (sem retângulo sólido) no dark mode, usando ícone vetorial SVG
- ✅ Navegação 1:1 com `ComprasWebShell.tsx` + `useIsDesktop.ts`: 5 abas (`Lista`, `Estoque`, `Congelados`, `Adega`, `Perfil`) na Bottom Nav em `360×680`, `375×812` e `768×1024` (`< 1024px`) e centralizadas no Navbar em `1440×900` (`≥ 1024px`)
- ✅ Botão de Alarmes com ícone vetorial de sino (`BellOutlined`) e rótulo `"Alarmes"` em `768×1024` e `1440×900` (`sm:` ≥ 640px)
- ✅ 100% ícones vetoriais SVG (zero emojis, zero glifos tofu em PNGs)
- ✅ `shell-antes-375-dark` alinhado sem sobreposição (`#111827`) e zero colisões de rótulos/cabeçalhos nas páginas 2, 3 e 4
- ✅ Protótipo publicado no FigCraft Hub (`559ce9cd-5d72-4e09-8777-6356d89cabd9`)
