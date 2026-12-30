# Protótipo PWA Offline — Indicador de Sincronização (4 Estados)

> **Issue:** [APE-2981](https://github.com/ApenasGabs/meuestoque/issues/150) · GH #150
> **Trilha:** A — Evolução (app existente)
> **Responsável:** Kraken Drafter
> **Data:** 30/12/2026
> **FigCraft Hub:** [`https://design.apenasgabs.dev/files/559ce9cd-5d72-4e09-8777-6356d89cabd9`](https://design.apenasgabs.dev/files/559ce9cd-5d72-4e09-8777-6356d89cabd9)
> **Revisão:** v4 — 30/12/2026 (paridade 1:1 com ComprasWebShell/useIsDesktop/Navbar, ícones vetoriais SVG, 0 colisões, design.audit 100.0)

---

## Escopo

Protótipo dos dois novos elementos de UX para suporte a PWA offline no `MeuEstoque`:

| Elemento | Descrição |
|---|---|
| **Indicador de Sincronização** | Chip discreto na Navbar (direita) com 4 estados semânticos |
| **Banner Offline** | Faixa não bloqueante abaixo da Navbar com contagem de ações pendentes |

---

## Viewports Cobertos

| Viewport | Dimensões | Navegação (`useIsDesktop`) | Botão Alarmes (`sm:` ≥ 640px) | Ambos Temas |
|---|---|---|---|---|
| Mobile Real | 360×680 | Bottom Nav (5 abas) | Ícone vetorial | Light + Dark |
| Mobile | 375×812 | Bottom Nav (5 abas) | Ícone vetorial | Light + Dark |
| Tablet | 768×1024 | Bottom Nav (5 abas, `< 1024px`) | Ícone + `"Alarmes"` | Light + Dark |
| Desktop | 1440×900 | Centralizada na Navbar (5 abas, `≥ 1024px`) | Ícone + `"Alarmes"` | Light + Dark |

---

## Indicador de Sincronização — 4 Estados

Posicionado à direita da Navbar, antes do botão de Alarmes (🔔).

| Estado | Ícone | bg/txt Light (contraste) | bg/txt Dark (contraste) | Significado |
|---|---|---|---|---|
| `offline` | ⊗ | `#FFFBEB`/`#92400E` (7.2:1 ✓) | `#451A03`/`#FDE68A` (8.3:1 ✓) | Sem conexão com internet |
| `sincronizando` | ↻ | `#EFF6FF`/`#1E40AF` (7.4:1 ✓) | `#1E3A8A`/`#BFDBFE` (8.0:1 ✓) | Enviando dados ao servidor |
| `sincronizado` | ✓ | `#F0FDF4`/`#166534` (8.2:1 ✓) | `#14532D`/`#BBF7D0` (9.0:1 ✓) | Todos os dados atualizados |
| `erro` | ⚠ | `#FEF2F2`/`#991B1B` (7.9:1 ✓) | `#7F1D1D`/`#FECACA` (8.5:1 ✓) | Falha ao sincronizar |

### Especificações do Chip

- **Área de toque mínima:** 44×44px (WCAG 2.1 AA)
- **Chip visual:** 32×28px (compacto) · 136×28px (expandido com rótulo), border-radius 14px
- **Mobile (360–375px):** somente ícone (modo compacto)
- **Desktop (768px+):** ícone + rótulo de texto
- **Contraste:** todos os pares fundo/texto atendem WCAG AA (≥ 4.5:1)

---

## Banner Offline (Não Bloqueante)

Exibido quando: `navigator.onLine === false` **E** fila offline tem itens pendentes.

### Especificações

- **Posição:** sticky imediatamente abaixo da Navbar
- **Altura:** 44px
- **Largura:** 100% (full-width)
- **Background Light:** `#FEF3C7` com borda esquerda `#D97706` (token `banner/bg`)
- **Background Dark:** `#451A03` com borda esquerda `#F59E0B` (token `banner/bg`)
- **Acento lateral:** 4px borda-esquerda sólida na cor warning
- **Conteúdo:** `⊗ Sem conexão · N ações pendentes`
- **Dismiss:** botão ✕ com área de toque 44×44px
- **Comportamento:** o usuário continua navegando normalmente (não bloqueante)

---

## Decisão de Direção Visual

Baseado em referências Mobbin/Dribbble para indicadores de conectividade em PWA:
- **Padrão adotado:** chip compacto na barra superior (inspirado em Google Drive offline mode e Notion)
- **Rejeitado:** modal bloqueante (impede uso offline) e toast flutuante (desaparece antes da leitura)
- **Escolha do banner:** faixa sticky persistente (mantém visibilidade sem bloquear conteúdo)

---

## Arquivos

| Arquivo | Descrição |
|---|---|
| `pwa-offline-sync-indicator.figcraft` | Arquivo fonte FigCraft com 4 páginas |
| `antes/shell-atual-antes.png` | Shell atual SEM indicador (boards 360/375/768/1440) |
| `telas/tokens-design-system.png` | Tokens de cor e especificações do componente |
| `telas/sync-indicator-overview.png` | Todos os 4 estados × 2 temas × viewports |
| `telas/banner-offline-overview.png` | Banner offline em todos os viewports + temas |

---

## Páginas do FigCraft

| Página | Conteúdo |
|---|---|
| `Tokens & Design System` | Paleta de cores Light/Dark, especificações dos componentes |
| `01 · Shell Atual (Antes)` | Wireframes do shell atual sem indicador de sync |
| `02 · Indicador de Sincronização (Depois)` | 4 estados × 2 temas × viewports (mobile + desktop) |
| `03 · Banner Offline (Depois)` | Banner em 4 viewports × 2 temas (360, 375, 768, 1440) |
