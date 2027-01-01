# Matriz de Cobertura — Protótipo Marca no Lote + Equivalência (APE-3230)

> **GitHub Issue:** [#178](https://github.com/ApenasGabs/meuestoque/issues/178)
> **FigCraft Hub:** `https://design.apenasgabs.dev/files/7e416aca-ab54-4381-8b34-eb4ad68e655f`
> **Design Audit:** `0 high` ✅ | `149 medium` (chips 9px — decisão) | `165 low`
> **Viewports:** `360×680`, `375×812`, `768×1024`, `1440×900` · Light + Dark

---

## 1. `/stock` — Card Consolidado + Equivalência

| ID | Tela / Estado | Viewport / Tema | Print Antes | Board | Status |
|---|---|---|---|---|---|
| `STK-01` | ANTES: 3 cards separados (Camil, Namorado, Tio João) | `360×680` Light | `antes/stock-360x680-light.png` | `01 · Stock / stock-ANTES-360x680-light` | `[x]` |
| `STK-02` | DEPOIS: Card consolidado · `15 kg · 3 pct de 5 kg` (iguais) | `360×680` Light | — | `01 · Stock / stock-DEPOIS-equiv-iguais-360x680-light` | `[x]` |
| `STK-03` | DEPOIS: Card consolidado · `16 kg · ≈ 3,2 pct de 5 kg` (mistos) | `360×680` Light | — | `01 · Stock / stock-DEPOIS-equiv-mistos-360x680-light` | `[x]` |
| `STK-04` | DEPOIS: Sem `pack_size` · `12 un` | `360×680` Light | — | `01 · Stock / stock-DEPOIS-sem-pack-size-360x680-light` | `[x]` |
| `STK-05` | DEPOIS: Gaveta expandida (lotes por marca/validade/preço + Consumir lote) | `360×680` Light | — | `01 · Stock / stock-DEPOIS-gaveta-360x680-light` | `[x]` |
| `STK-06` | DEPOIS: Dark theme | `360×680` Dark | `antes/stock-360x680-dark.png` | `01 · Stock / stock-DEPOIS-360x680-dark` | `[x]` |
| `STK-07` | DEPOIS: Desktop grid 3 colunas | `1440×900` Light | `antes/stock-1440x900-light.png` | `01 · Stock / stock-DEPOIS-desktop-1440-light` | `[x]` |

### Chips de Marca (BrandChip)
| ID | Componente | Estado | Status |
|---|---|---|---|
| `CHIP-01` | `[Camil 10 kg]` — marca com quantidade | default | `[x]` |
| `CHIP-02` | `[Namorado 5 kg]` — segunda marca | default | `[x]` |
| `CHIP-03` | `[Tio João 1 kg]` — terceira marca | default | `[x]` |

---

## 2. `/list` — Campo Marca Opcional + Embalagem

| ID | Tela / Estado | Viewport / Tema | Print Antes | Board | Status |
|---|---|---|---|---|---|
| `LST-01` | ANTES: Lista sem campo de marca | `360×680` Light | `antes/list-360x680-light.png` | `02 · List / list-ANTES-360x680-light` | `[x]` |
| `LST-02` | DEPOIS: Item com `Marca` + `Embalagem` como chips | `360×680` Light | — | `02 · List / list-DEPOIS-360x680-light` | `[x]` |
| `LST-03` | DEPOIS: Dark theme | `360×680` Dark | `antes/list-360x680-dark.png` | `02 · List / list-DEPOIS-360x680-dark` | `[x]` |

---

## 3. Modal de Entrada — Separação Produto/Marca/Embalagem

| ID | Fluxo / Estado | Viewport / Tema | Print Antes | Board | Status |
|---|---|---|---|---|---|
| `MOD-01` | ANTES: Modal sem separação de marca | `360×680` Light | `antes/modal-novo-produto-360x680-light.png` | `03 · Modal / modal-ANTES-manual-360x680-light` | `[x]` |
| `MOD-02` | DEPOIS: **1 · Produto** + **2 · Marca** + **3 · Embalagem** | `360×680` Light | — | `03 · Modal / modal-DEPOIS-manual-360x680-light` | `[x]` |
| `MOD-03` | DEPOIS: Dark theme | `360×680` Dark | — | `03 · Modal / modal-DEPOIS-manual-360x680-dark` | `[x]` |

---

## 4. Assistente "Unificar itens por marca"

| ID | Passo / Estado | Viewport / Tema | Board | Status |
|---|---|---|---|---|
| `WIZ-01` | Passo 1: Detecção de duplicatas (Camil + Namorado → Arroz Tipo 1) | `360×680` Light | `04 · Wizard / wizard-passo-1-360x680-light` | `[x]` |
| `WIZ-02` | Passo 2: Revisão — lotes mantidos + nome unificado | `360×680` Light | `04 · Wizard / wizard-passo-2-360x680-light` | `[x]` |
| `WIZ-03` | Passo 1: Dark | `360×680` Dark | `04 · Wizard / wizard-passo-1-360x680-dark` | `[x]` |
| `WIZ-04` | Passo 2: Dark | `360×680` Dark | `04 · Wizard / wizard-passo-2-360x680-dark` | `[x]` |

---

## 5. Preservação do App Atual (Zero Perda)

| ID | Funcionalidade | Preservado | Nota |
|---|---|---|---|
| `PRES-01` | Header Sync Indicator | `[x]` | Mantido em todos os boards |
| `PRES-02` | Pendentes de Validade banner | `[x]` | Preservado em `/stock` |
| `PRES-03` | Banner "O que Cozinhar" | `[x]` | Preservado em `/stock` |
| `PRES-04` | FAB câmera | `[x]` | Preservado em `/list` |
| `PRES-05` | Badges numéricos na bottom bar | `[x]` | Bottom nav preservada |
| `PRES-06` | `Consumir -1 (FIFO)` | `[x]` | Mantido no card consolidated |
| `PRES-07` | Filtros multi-select | `[x]` | Preservados em `/stock` |
| `PRES-08` | Busca de produto | `[x]` | Preservada em `/stock` + `/list` |
| `PRES-09` | Modal NFC-e / Escanear Nota | `[x]` | Antes screenshot + novo fluxo modal |
| `PRES-10` | Light + Dark themes | `[x]` | Todos os boards cobertos |

---

## 6. Resumo Final

| Métrica | Valor |
|---|---|
| **Boards Antes** | 4 (stock light/dark, list light/dark) |
| **Boards Depois** | 16 (stock × 5 estados, list × 3, modal × 3, wizard × 4, desktop × 1) |
| **Design audit high** | 0 ✅ |
| **Design audit medium** | 149 (chips 9px — decisão de design intencional) |
| **FigCraft Hub** | `https://design.apenasgabs.dev/files/7e416aca-ab54-4381-8b34-eb4ad68e655f` |
