# COBERTURA — APE-2983: Alertas de Validade em /profile

**FigCraft Hub:** https://design.apenasgabs.dev/files/42777f81-7e99-4caf-960c-60cb768d6e25  
**Arquivo local:** `docs/prototipo/alertas-validade/alertas-validade.figcraft`  
**Data:** 2026-12-31 (saneado — APE-3052 · v6-final)
**Correções APE-3052:** nav bar 5 abas reais (Lista/Estoque/Congelados/Adega/Perfil) alinhada, ✦ NOVO visível no header do card em todos os viewports, Membros/Integração IA (MCP)/Sobre o App preservados no Depois, contraste WCAG >= 4.5:1 (`0 high` em `design.audit`), capturas reais `antes/` (v1.51.0) com modais fechados

---

## Inventário de Telas (Cobertura 100%)

### Telas afetadas pela feature

| Tela | Rota | Coberta | Antes | Depois |
|---|---|---|---|---|
| ProfilePage | `/profile` | ✅ | ✅ | ✅ |
| StockView (badges de validade) | `/` | ✅ | ✅ | ✅ |
| FreezerPage (badges de validade) | `/freezer` | ✅ | ✅ | ✅ |
| AdegaPage (badges de validade) | `/adega` | ✅ | ✅ | ✅ |

### Viewports

| Viewport | Light Antes | Dark Antes | Light Depois | Dark Depois |
|---|---|---|---|---|
| 360×680 (mobile small) | ✅ | ✅ | ✅ | ✅ |
| 375×812 (mobile padrão) | — | — | ✅ | ✅ |
| 768×1024 (tablet) | — | — | ✅ | — |
| 1440×900 (desktop) | — | — | ✅ | — |

> Viewports sem "Antes" para tablet/desktop: ProfilePage já existia mas o escopo do protótipo foca no novo card. O estado "antes" foi documentado apenas no mobile por ser a experiência principal do app.

### Tokens & Design System

| Elemento | Coberto |
|---|---|
| Paleta Light (8 tokens) | ✅ |
| Paleta Dark (8 tokens) | ✅ |
| Escala tipográfica | ✅ |
| Badges de validade (warning/error/success) | ✅ |
| Chip selector — selecionado / não selecionado | ✅ |
| Highlight de elemento novo (primary/8% opacity) | ✅ |

### Estados da feature

| Estado | Coberto |
|---|---|
| Config padrão: 7d / 24h | ✅ |
| Config alternativa: 14d / 48h | ✅ |
| StockView refletindo threshold customizado | ✅ |
| ProfilePage Light + Dark | ✅ |
| Bottom nav (Perfil ativo) | ✅ |
| Header com botão "< Voltar" | ✅ |

---

## Checklist de Aceite do Protótipo

- [x] Tokens Light + Dark documentados na Página 1
- [x] Estado Antes capturado (ProfilePage sem card de alertas, badges hardcoded 7d)
- [x] Estado Depois com novo card "Alertas de Validade"
- [x] Chip selectors para dias (3/5/7/14/30) e horas (12/24/48/72)
- [x] StockView, FreezerPage, AdegaPage mostrando badges com threshold configurável
- [x] 4 viewports cobertos (360×680 / 375×812 / 768×1024 / 1440×900)
- [x] Light + Dark para mobile principal
- [x] Label "✦ NOVO" e highlight sutil na seção nova
- [x] 21 screenshots PNG exportados (8 capturas reais `antes/` + 13 telas/tokens `telas/`)
- [x] Arquivo `.figcraft` publicado no FigCraft Hub
- [x] COBERTURA.md 100%: todas as telas afetadas mapeadas

---

## Notas de Implementação para Kraken Forge

**Arquivo-alvo:** `src/utils/stockStatus.ts:50` — parâmetro `days = 7` vira variável do hook  
**Hook novo sugerido:** `useExpiryAlertPreferences()` em `src/hooks/usePreferences.ts`  
**Persistência:** localStorage (rápido) ou coluna `alert_days_threshold` + `alert_hours_critical` em `user_preferences` no Supabase  
**Componente novo sugerido:** `ExpiryAlertSettings` dentro de `src/components/ExpiryAlertSettings/`  
**Local na ProfilePage:** após card "Preferências do App" (linha ~195 de `ProfilePage.tsx`), antes do card "Grupo ativo"
