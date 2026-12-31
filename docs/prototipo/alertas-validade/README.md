# APE-2983 — Protótipo: Preferências de Alertas de Validade em /profile

**FigCraft Hub (v6):** https://design.apenasgabs.dev/files/42777f81-7e99-4caf-960c-60cb768d6e25

**Trilha:** A — Evolução de aplicação existente  
**Data:** 2026-12-30  
**Responsável:** Kraken Drafter (Kraken Studio / meuestoque)

---

## Escopo

Protótipo Antes ➔ Depois da feature de **configuração de limiar de alerta de validade** na página `/profile` do MeuEstoque.

### Problema (Antes)
O hook `isStockExpiring()` em `stockStatus.ts` usa `days = 7` como padrão hardcoded. Não existe card de configuração de alertas na `ProfilePage.tsx`, deixando o usuário sem controle sobre quando itens aparecem em destaque de validade.

### Solução (Depois)
Novo card **"Alertas de Validade"** na `/profile` com dois controles independentes:
1. **Aviso antecipado (dias):** 3d / 5d / **7d** (padrão) / 14d / 30d — chip selector
2. **Alerta urgente (horas):** 12h / **24h** (padrão) / 48h / 72h — chip selector para alertas críticos nas últimas horas

---

## Direção Visual

Baseada em padrões do Mobbin (apps de gestão de alimentos) e daisyUI chip buttons. O card novo usa:
- Destaque sutil com `primary/8%` opacity como highlight de novidade
- Label "✦ NOVO" em primary acima do card
- Chips selecionados em `primary` com `primaryContent`; não selecionados em `base200` com borda `border`
- Contraste WCAG ≥ 4.5:1 em todos os estados (Light + Dark)

---

## Viewports Cobertos

| Viewport | Light | Dark |
|---|---|---|
| 360×680 (mobile small) | ✅ | ✅ |
| 375×812 (mobile padrão) | ✅ | ✅ |
| 768×1024 (tablet) | ✅ | — |
| 1440×900 (desktop) | ✅ | — |

---

## Páginas do Protótipo

| # | Página | Descrição |
|---|---|---|
| 1 | Tokens & Guia de Cores/Tipografia | Paleta Light + Dark, escala tipográfica, preview de badges |
| 2 | Antes — ProfilePage + Badges | Estado atual: sem card de alertas; badges hardcoded 7d |
| 3 | Depois — ProfilePage + Alertas (mobile) | Estado proposto: com card de alertas (7d/24h e 14d/48h) |
| 4 | Depois — Tablet + Desktop | Layout 2-col (768×1024) e 3-col (1440×900) |
| 5 | Depois — 375×812 mobile | Viewport padrão Light + Dark |

---

## Implementação Sugerida

```typescript
// Novo hook: useExpiryAlertPreferences
const DEFAULT_DAYS = 7
const DEFAULT_HOURS = 24

// Persistência: localStorage ou coluna user_preferences no Supabase
// Integração: isStockExpiring(validityDate, days) ← usa o valor configurado
```

Ver [TELAS.md](./TELAS.md) para descrição frame a frame e [COBERTURA.md](./COBERTURA.md) para checklist de aceite.
