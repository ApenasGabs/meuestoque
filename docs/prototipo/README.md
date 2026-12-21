# Protótipo MeuEstoque — Aba Adega (`/adega`) & Navegação 5 Abas

> **GitHub Issue:** [#112](https://github.com/ApenasGabs/meuestoque/issues/112)  
> **Paperclip Issue:** `APE-2307`  
> **Responsável:** `Kraken Drafter` (`kraken-prototyping-flow`)  
> **Penpot Team:** `Kraken Studio` (`https://design.apenasgabs.dev`)  
> **Penpot File:** `New File 1` (`fileId: 5881b452-5aff-8038-8009-20d4eaff506d`)

---

## 1. Objetivo & Escopo

Projetar com **zero perda de funcionalidades** a evolução da navegação principal do **MeuEstoque** de 4 para **5 abas** (`Lista`, `Estoque`, `Congelados`, **Adega**, `Perfil`) e especificar a nova tela **Adega** (`/adega`), dedicada ao controle de bebidas alcoólicas e não alcoólicas.

### Referências Visuais Consultadas
- **Dribbble:** cards de adega/cellar com leitura rápida de `% ABV`, badges de categoria, contraste editorial e ações compactas.
- **Mobbin:** padrões de navegação mobile com 5 abas (`Bottom Dock`), filtros em chips horizontais, KPIs clicáveis e sheets/modais com rodapé fixo (`sticky footer`) para telas compactas.
- **Awwwards:** hierarquia tipográfica limpa, uso contido de cor de destaque (vinho/borgonha `#7F1D38` / `#FB7185`) sobre superfícies neutras.

---

## 2. Design System & Tokens Semânticos (Light + Dark)

O protótipo utiliza tokens semânticos alinhados ao **Tailwind CSS v4 + DaisyUI v5** já adotados no MeuEstoque (preservando compatibilidade com os 33 temas do `ThemeSelector`).

| Token Semântico | Uso | Light | Dark |
|---|---|---|---|
| `base-100` | Fundo de cards, modais e barras | `#FFFFFF` | `#1E293B` |
| `base-200` | Fundo de página (`bg-base-200`) | `#F1F5F9` | `#0B1120` |
| `base-300` | Bordas e divisores | `#E2E8F0` | `#334155` |
| `base-content` | Texto principal | `#0F172A` | `#F8FAFC` |
| `primary` | Ação principal, aba ativa, badge alcoólica | `#7F1D38` | `#FB7185` |
| `info` | Estado térmico `Gelada` / `Gelando` | `#0284C7` | `#38BDF8` |
| `warning` | Alertas, `Ambiente`, badge de atenção | `#D97706` | `#FBBF24` |
| `error` | Vencida / descartar / erro de carga | `#DC2626` | `#F87171` |
| `success` | Pronta para consumo / salvo | `#16A34A` | `#4ADE80` |

![Tokens e Design System](./telas/tokens-design-system.png)

---

## 3. Ergonomia & Viewports Obrigatórias

- **Mobile Real (`360×680`):** altura útil do Chrome/Android considerada em todos os fluxos.
  - Barra inferior com **5 abas** sem truncar rótulos (`Lista`, `Estoque`, `Congelados`, `Adega`, `Perfil`).
  - Alvos de toque mínimos de `44×44px` em botões, chips e itens de navegação.
  - Modais (`AdegaItemModal`) com corpo rolável e **rodapé fixo (`Cancelar` / `Salvar Bebida`)** nunca cortado em `680px` de altura.
- **Mobile Padrão (`375×812`):** validação de respiro e alinhamento de badges nos ícones.
- **Tablet (`768×1024`):** grid responsivo de 2 colunas para KPIs e cards.
- **Desktop (`1440×900`):** navegação centralizada no `Navbar` superior e grid de 3 colunas.

---

## 4. Regras de Domínio da Aba Adega (`beverage_items`)

- **Nomenclatura:** `Adega` (`/adega`) na UI/navegação; `beverage_items` / `beverage*` no banco, serviços, store e MCP.
- **Classificação:** `Alcoólica` (`alcoolica`) | `Não alcoólica` (`nao_alcoolica`).
- **Tipos:** 15 tipos alcoólicos (`Cerveja`, `Vinho`, `Espumante`, `Licor`, `Cachaça`, `Vodka`, `Saquê`, `Conhaque`, `Tequila`, `Whisky`, `Gin`, `Rum`, `Aperitivo/Vermute`, `Drink pronto`, `Outro alcoólico`) e 9 não alcoólicos (`Água`, `Refrigerante`, `Suco`, `Energético`, `Chá/Café`, `Isotônico`, `Água tônica`, `Xarope/Mixer`, `Outro não alcoólico`).
- **Teor Alcoólico (`% ABV`):** exibido em destaque quando `alcoolica` (`numeric(5,2)`, `0..100`). **Sem campo `safra`.**
- **Consumo em Doses de `50 ml`:** `dose_padrao_ml` (padrão `50`, configurável por bebida) com controle real de **`volume_restante_ml`** na unidade aberta (ex.: `750 / 1000 ml`) e ação rápida `-50 ml` / `Consumir -1`.
- **Validade em Destaque:** `data_validade` (ou `validade_nao_aplica`) + validade pós-abertura opcional em dias.
- **Estado Térmico & Local:** `Ambiente` | `Gelando` | `Gelada`; locais `Adega`, `Geladeira`, `Porta`, `Bar/Armário`, `Cervejeira/Freezer`, `Despensa`.

---

## 5. Arquivos do Pacote de Protótipo

- [`README.md`](./README.md) — Visão geral, tokens, ergonomia e regras de domínio.
- [`TELAS.md`](./TELAS.md) — Especificação detalhada tela por tela, cards, modais e estados.
- [`COBERTURA.md`](./COBERTURA.md) — Matriz de cobertura 100% (`NAV-01..04`, `ADG-01..09`, `EX-01..12`).
- [`antes/`](./antes/) — Screenshots originais do app atual (4 abas e fluxos existentes).
- [`telas/`](./telas/) — Exportações PNG de todos os boards do Penpot.
