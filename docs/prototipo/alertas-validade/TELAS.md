# TELAS — APE-2983: Alertas de Validade em /profile

## Página 1 — Tokens & Guia de Cores/Tipografia

| Frame | Arquivo |
|---|---|
| Paleta Light (daisyUI default) | `telas/01-tokens-paleta-light.png` |
| Paleta Dark (daisyUI default) | `telas/02-tokens-paleta-dark.png` |

**Tokens documentados:**
- `base-100`, `base-200`, `base-300` (backgrounds)
- `primary` / `primaryContent` (chips selecionados, badges primary)
- `success` / `warning` / `error` (badges de validade)
- Tipografia: H1 20px SemiBold, label 9px SemiBold Muted, body 11px Regular, chip 10px SemiBold

---

## Página 2 — Antes: ProfilePage + Badges de Validade

| Frame | Viewport | Tema | Arquivo |
|---|---|---|---|
| /profile sem card de alertas | 360×680 | Light | `antes/Antes — _profile Light (360×680).png` |
| /profile sem card de alertas | 360×680 | Dark | `antes/Antes — _profile Dark (360×680).png` |
| StockView badge hardcoded 7d | 360×480 | Light | `antes/StockView — Badges Validade (7d) Light (padrão hardcoded).png` |
| StockView badge hardcoded 7d | 360×480 | Dark | `antes/StockView — Badges Validade (7d) Dark (padrão hardcoded).png` |
| FreezerPage badges validade | 360×680 | Light | `antes/FreezerPage — Badges Validade Light.png` |
| FreezerPage badges validade | 360×680 | Dark | `antes/FreezerPage — Badges Validade Dark.png` |
| AdegaPage badges validade | 360×680 | Light | `antes/AdegaPage — Badges Validade Light.png` |
| AdegaPage badges validade | 360×680 | Dark | `antes/AdegaPage — Badges Validade Dark.png` |

**Destaques do estado Antes:**
- ⚠ Sem seção "Alertas de Validade" na ProfilePage
- Badge de validade usa limiar fixo de 7 dias (hardcoded em `stockStatus.ts:50`)
- Usuário não tem controle sobre a sensibilidade dos alertas

---

## Página 3 — Depois: ProfilePage + Alertas de Validade (mobile 360×680)

| Frame | Viewport | Tema | Config | Arquivo |
|---|---|---|---|---|
| /profile com card alertas | 360×680 | Light | 7d / 24h | `telas/Depois — _profile Light (360×680).png` |
| /profile com card alertas | 360×680 | Dark | 7d / 24h | `telas/Depois — _profile Dark (360×680).png` |
| /profile config alternativa | 360×680 | Light | 14d / 48h | `telas/Depois — _profile Light (14d_48h) (360×680).png` |
| StockView limiar 14d | 360×480 | Light | 14d | `telas/StockView — Badges Validade (14d) Light (após config 14d).png` |
| StockView limiar 14d | 360×480 | Dark | 14d | `telas/StockView — Badges Validade (14d) Dark (após config 14d).png` |
| FreezerPage atualizado | 360×320 | Light | — | `telas/FreezerPage — Badges Validade Light.png` |
| AdegaPage atualizado | 360×300 | Light | — | `telas/AdegaPage — Badges Validade Light.png` |

**Novo card "ALERTAS DE VALIDADE":**
```
┌─────────────────────────────────────────────────┐
│ ALERTAS DE VALIDADE                              │
├─────────────────────────────────────────────────┤
│ Aviso antecipado (dias)                          │
│ Quantos dias antes o item aparece em destaque    │
│  3d   5d  [7d]  14d   30d                        │
├─────────────────────────────────────────────────┤
│ Alerta urgente (horas)                           │
│ Alerta crítico nas últimas horas de validade     │
│  12h  [24h]  48h   72h                           │
└─────────────────────────────────────────────────┘
  ([ ] = chip selecionado — primary fill)
```

---

## Página 4 — Depois: Tablet + Desktop

| Frame | Viewport | Layout | Arquivo |
|---|---|---|---|
| /profile Light tablet | 768×1024 | 2 colunas | `telas/Depois — _profile Light (768×1024) — scroll superior.png` |
| /profile Light desktop | 1440×900 | 3 colunas | `telas/Depois — _profile Light (1440×900) — scroll superior.png` |

**Layout responsivo:**
- 768×1024: col-esq = Preferências App / col-dir = Alertas de Validade (**NOVO**)
- 1440×900: col-1 = Preferências / col-2 = Alertas (**NOVO**) / col-3 = Grupo + Conta + MCP

---

## Página 5 — Depois: 375×812 mobile padrão

| Frame | Viewport | Tema | Arquivo |
|---|---|---|---|
| /profile com card alertas | 375×812 | Light | `telas/Depois — _profile Light (375×812).png` |
| /profile com card alertas | 375×812 | Dark | `telas/Depois — _profile Dark (375×812).png` |
