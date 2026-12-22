# Especificação de Telas, Cards, Modais e Estados — Aba Adega (`/adega`)

> Especificação visual e funcional para implementação pelo `Kraken Forge` (GH [#112](https://github.com/ApenasGabs/meuestoque/issues/112) · `APE-2307`).
> Módulo irmão de referência: [`FreezerPage.tsx`](../../src/pages/FreezerPage.tsx) e [`src/features/freezer/`](../../src/features/freezer/).

---

## 1. Evolução da Navegação Principal (`NAV-01` a `NAV-04`)

### Antes (4 Abas)
Barra inferior (`Dock`) e `Navbar` desktop com 4 rotas principais: `Lista`, `Estoque`, `Congelados`, `Perfil`.

![Navegação Antes 4 Abas](./telas/nav-antes-4-abas-360.png)

### Depois (5 Abas)
Inclusão da aba **Adega** (`/adega`, `testId="nav-adega"`) entre `Congelados` e `Perfil`:
1. `Lista` (`/list`) — badge numérico de itens pendentes
2. `Estoque` (`/stock`) — badge numérico de alertas críticos/mínimo
3. `Congelados` (`/freezer`) — badge numérico de alertas de validade/descongelamento
4. **Adega** (`/adega`) — badge numérico de alertas (bebidas abertas vencendo / validade próxima)
5. `Perfil` (`/profile`)

| Viewport | Comportamento | Preview |
|---|---|---|
| Mobile Real `360×680` (Light & Dark) | `Dock` fixo inferior com 5 itens distribuídos uniformemente (`min-h-11`, alvos `>= 44×44px`), rótulos completos sem truncamento e badges posicionados sobre o ícone sem deslocar o texto | [Light](./telas/nav-mobile-360-light.png) · [Dark](./telas/nav-mobile-360-dark.png) |
| Mobile `375×812` | Mesma estrutura do `Dock` com respiro horizontal adicional | [375×812](./telas/nav-mobile-375-light.png) |
| Tablet `768×1024` | `Dock` inferior centralizado ou `Navbar` adaptada mantendo 5 abas visíveis | [768×1024](./telas/nav-tablet-768-light.png) |
| Desktop `1440×900` | `Navbar` superior com os 5 botões centralizados (`center` slot), estado ativo `bg-primary/20 border-primary/40` e botão `Alarmes` à direita | [1440×900](./telas/nav-desktop-1440-light.png) |

---

## 2. Tela Principal: `AdegaPage` (`/adega`)

### `ADG-01` / `ADG-02` / `ADG-03` — Visão Padrão (Mobile `360×680` Light/Dark & Desktop `1440×900`)
- **Cabeçalho:** Título `Adega` + botão primário `+ Nova Bebida` (`min-h-11`).
- **4 KPIs Clicáveis (Grid 2×2 no mobile, 4 colunas no desktop):**
  1. `Total Bebidas` — unidades + volume total (ex.: `14 un · 9,8 L`)
  2. `Alcoólicas / Não` — divisão rápida (ex.: `9 alc · 5 não`)
  3. `Geladas Agora` — prontas para servir (ex.: `6 prontas`)
  4. `Abertas / Alertas` — atenção de validade ou pós-abertura (ex.: `2 atenção`)
- **Busca & Chips de Filtro:**
  - Campo de busca: `Buscar bebida, marca ou tipo...`
  - Chips horizontais roláveis: `Todas`, `Alcoólicas`, `Não alcoólicas`, `Geladas`, `Abertas`, `Vencendo`, `Por local`, `Histórico`.
- **Previews:**
  - [Mobile 360×680 Light](./telas/adega-mobile-360-light.png)
  - [Mobile 360×680 Dark](./telas/adega-mobile-360-dark.png)
  - [Desktop 1440×900 Light](./telas/adega-desktop-light.png)

---

## 3. Card de Bebida: `BeverageItemCard` (`ADG-04`)

Exibe cada registro de `beverage_items` com leitura imediata e ações operacionais no rodapé:
- **Cabeçalho:** Nome da bebida + Marca + Badge destacado de **`% ABV`** quando alcoólica (ex.: `13,5% ABV`, `40% ABV`).
- **Linha de Badges:** Classificação (`Alcoólica` / `Não alcoólica`), Tipo (`Vinho`, `Whisky`, `Cerveja`, `Água tônica`, etc.) e Estado Térmico (`Ambiente` / `Gelando` / `Gelada`).
- **Volume, Doses e Validade (Sem `safra`):**
  - Fechada: `2 garrafas · 750 ml (1,5 L)` + `Local: Adega · Val: 18/04/2027`
  - Aberta: `1 garrafa · 750 / 1000 ml (Dose 50 ml)` + `Bar/Armário · Aberta · Val: 10/01/2027`
- **Ações Rápidas no Rodapé:**
  - Alternar temperatura (`Gelar` / `Gelada` / `Ambiente`)
  - `Abrir` (quando fechada) ou **`-50 ml`** (consumir 1 dose configurável quando aberta)
  - `Consumir -1` (baixa 1 unidade inteira)
  - `+ Lista` (envia para a Lista de Compras)
  - Menu secundário / edição / `Descartar` / `Excluir`

![Variações de Cards](./telas/adega-cards-variants.png)

---

## 4. Modais & Fluxos Operacionais (`ADG-05`, `ADG-06`, Modais `01`/`04`/`05`)

- **`ADG-05` / `ADG-06` — `BeverageItemModal` (Cadastro e Edição):**
  - Segmented toggle `Alcoólica` vs. `Não alcoólica` no topo.
  - Quando `Alcoólica`: exibe `% ABV` (`numeric(5,2)`) + `Dose (ml)` (padrão `50 ml`) + os 15 tipos alcoólicos. **Sem campo `safra`.**
  - Quando `Não alcoólica`: oculta `% ABV`, exibe os 9 tipos não alcoólicos e destaca `Validade` (`data_validade` + checkbox `Sem validade`).
  - Corpo com scroll interno e **rodapé fixo (`Cancelar` / `Salvar Bebida`)** validado para `360×680`.
  - Previews: [Modal Alcoólica](./telas/adega-modal-alcoolica-360.png) · [Modal Não Alcoólica](./telas/adega-modal-nao-alcoolica-360.png) · [Fluxo Cadastro](./telas/modal-01-cadastro-alcoolica-360-light.png)
- **Confirmação de Descarte & Ação `+ Lista`:**
  - [Confirmar Descarte](./telas/modal-04-confirmar-descarte-360-light.png)
  - [Enviar para Lista de Compras](./telas/modal-05-acao-mais-lista-360-light.png)

---

## 5. Estados Obrigatórios (`ADG-07` a `ADG-09`)

- **`ADG-07` — Agrupado por Local:** Seções colapsáveis/agrupadas por `Adega`, `Geladeira`, `Porta`, `Bar/Armário`, `Cervejeira/Freezer`, `Despensa`. ([Preview](./telas/adega-state-por-local.png))
- **`ADG-08` — Alertas (Aberta / Vencendo):** Destaque visual `warning` / `error` com prazo pós-abertura e validade em destaque. ([Preview](./telas/adega-state-alertas.png))
- **`ADG-09` — Empty, Loading (Skeleton) & Error:** Estado vazio com CTA `+ Nova Bebida`, skeletons proporcionais aos cards e banner de erro com botão `Tentar novamente`. ([Preview](./telas/adega-states-empty-loading-error.png))
