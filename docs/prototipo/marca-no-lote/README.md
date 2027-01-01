# Protótipo — Marca no Lote + Equivalência por Pacote Predominante

> **GitHub Issue:** [#178](https://github.com/ApenasGabs/meuestoque/issues/178)
> **Paperclip Issue:** `APE-3230`
> **Responsável:** `Kraken Drafter Claude` (`kraken-prototyping-flow · Trilha A`)
> **FigCraft Hub:** [`Kraken Studio / meuestoque`](https://design.apenasgabs.dev/files/7e416aca-ab54-4381-8b34-eb4ad68e655f)
> **Design Audit:** `0 high` · `149 medium` (type.too-small em labels de chip 9px — decisão de design) · `165 low`

---

## 1. Objetivo & Escopo

Separar a identidade do **produto de despensa** (`stock_items.nome`, sem marca) da **marca e embalagem física** de cada compra/lote (`stock_lots.marca`, `items.marca`). Sem campo `marca_preferida`.

### Regra de Equivalência
- **Todos iguais:** `15 kg · 3 pct de 5 kg` (sem `≈`)
- **Mistos:** `16 kg · ≈ 3,2 pct de 5 kg` (com `≈`)
- **Sem `pack_size`:** `12 un`

---

## 2. Design System & Tokens (DaisyUI/Tailwind)

| Token | Uso | Light | Dark |
|---|---|---|---|
| `base-100` | Cards, modais, barras | `#FFFFFF` | `#1D232A` |
| `base-200` | Fundo de página | `#F2F2F2` | `#191E24` |
| `base-300` | Bordas, divisores | `#E5E6E6` | `#15191E` |
| `base-content` | Texto principal | `#1F2937` | `#A6ADBB` |
| `primary` | Ação, aba ativa, chips | `#570DF8` | `#641AE6` |
| `success` | Consumido, salvo, OK | `#36D399` | `#36D399` |
| `warning` | Alertas de validade | `#FBBD23` | `#FBBD23` |
| `error` | Vencido, erro | `#F87272` | `#F87272` |
| `info` | Banner "O que Cozinhar" | `#3ABFF8` | `#3ABFF8` |

---

## 3. Viewports & Temas

| Viewport | Tema | Páginas cobertas |
|---|---|---|
| `360×680` (Android mobile real) | Light + Dark | Stock, List, Modal, Wizard |
| `375×812` (iOS standard) | Light | Stock |
| `768×1024` (Tablet) | Light | Stock |
| `1440×900` (Desktop) | Light | Stock |

---

## 4. Boards Criados (Antes × Depois)

### Page 1: Tokens & Design System
- Swatches Light + Dark para todos os tokens semânticos
- Escala tipográfica

### Page 2: `/stock` — Antes × Depois
| Board | Descrição |
|---|---|
| `stock-ANTES-360x680-light` | Estado atual: 3 cards separados (Arroz Camil, Arroz Namorado, Tio João) |
| `stock-DEPOIS-equiv-iguais-360x680-light` | Card consolidado: `15 kg · 3 pct de 5 kg` |
| `stock-DEPOIS-equiv-mistos-360x680-light` | Card consolidado: `16 kg · ≈ 3,2 pct de 5 kg` |
| `stock-DEPOIS-sem-pack-size-360x680-light` | Card sem `pack_size`: `12 un` |
| `stock-DEPOIS-gaveta-expandida-360x680-light` | Gaveta aberta com lotes por marca/validade/preço + botão Consumir lote |
| `stock-DEPOIS-360x680-dark` | Dark theme — card consolidado |
| `stock-DEPOIS-1440x900-light` | Grid desktop 3 colunas — cards consolidados |

### Page 3: `/list` — Antes × Depois
| Board | Descrição |
|---|---|
| `list-ANTES-360x680-light` | Estado atual: sem campo de marca |
| `list-DEPOIS-360x680-light` | Campo `Marca (opcional)` + `Embalagem` como chips nos itens |
| `list-DEPOIS-360x680-dark` | Dark theme |

### Page 4: Modal de Entrada (Manual + NFC-e)
| Board | Descrição |
|---|---|
| `modal-ANTES-360x680-light` | Modal antigo: sem separação de marca/embalagem |
| `modal-DEPOIS-360x680-light` | Novo: **1 · Produto Base** + **2 · Marca (opcional)** + **3 · Embalagem** |
| `modal-DEPOIS-360x680-dark` | Dark theme |

### Page 5: Assistente "Unificar itens por marca"
| Board | Descrição |
|---|---|
| `wizard-passo-1-360x680-light` | Detecção de duplicatas: Arroz Camil + Arroz Namorado |
| `wizard-passo-2-360x680-light` | Revisão: lotes mantidos + campo nome unificado |
| `wizard-passo-1-360x680-dark` | Dark theme — detecção |
| `wizard-passo-2-360x680-dark` | Dark theme — revisão |

---

## 5. Componentes Novos Especificados

### `BrandChip` (inline nos cards de estoque)
```
┌───────────────────────────────┐
│ [Camil 10 kg] [Namorado 5 kg] │  chips discretos, border primary, bg primary/10
└───────────────────────────────┘
```
- Dimensões: `auto-width × 22px`, `border-radius: 11px`
- Tipografia: `9px / weight 500` (label chip)
- Cor: texto `primary`, borda `primary`, fundo `primary/10`

### `LotDrawer` (gaveta expansível em `/stock`)
- Expandir via chevron ▼/▲ no card
- Colunas: Marca + Embalagem | Quantidade | Validade | Preço/kg
- Ação por lote: `[Consumir lote]` (button sm)
- Ação global FIFO: `▶ Consumir -1 (FIFO)` no footer do card

### Campos novos em `ListItemForm`
- `marca?: string` — campo de texto opcional
- `pack_size?: number` + `pack_unit?: string` — embalagem

### Wizard de unificação
- Gatilho: detector automático ao entrar em `/stock` se `stock_items` com nomes similares
- Passo 1: cards lado a lado + resultado proposto
- Passo 2: input de nome + lista de lotes mantidos + botão confirmar

---

## 6. Links de Entrega

- **FigCraft Hub:** `https://design.apenasgabs.dev/files/7e416aca-ab54-4381-8b34-eb4ad68e655f`
- **Antes (screenshots):** `docs/prototipo/marca-no-lote/antes/`
- **Renders de página:** `docs/prototipo/marca-no-lote/telas/`
- **Arquivo `.figcraft`:** `docs/prototipo/marca-no-lote/meuestoque-marca-no-lote-APE-3230.figcraft`
