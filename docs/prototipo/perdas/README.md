# Protótipo MeuEstoque — Perdas, Descartes e Incidentes em Massa

> **GitHub Issue:** [#115](https://github.com/ApenasGabs/meuestoque/issues/115)  
> **Paperclip Issue:** `APE-2333`  
> **Responsável:** `Kraken Drafter` (`kraken-prototyping-flow`)  
> **Penpot Team:** `Kraken Studio` (`https://design.apenasgabs.dev`)  
> **Penpot File:** `New File 1` (`fileId: 5881b452-5aff-8038-8009-20d4eaff506d` · Página `Perdas & Incidentes (#115)`)  
> **Preservação Adega (#112):** Pacote isolado em `docs/prototipo/perdas/` sem sobrescrever `docs/prototipo/{README,TELAS,COBERTURA}.md`.

---

## 1. Objetivo & Escopo (Opção B — Completa)

Projetar com **zero perda de funcionalidades** o fluxo completo de **Registro de Perdas, Descartes e Incidentes em Massa** do **MeuEstoque**, cobrindo:
1. **Estoque (`StockView` / Bulk Mode):** ação **"Registrar perda"** na barra em massa + Modal/Drawer com motivos, título, data retroativa, vínculo a incidente recente, ajuste parcial/total, prejuízo FIFO ao vivo e reposição na Lista de Compras.
2. **Fluxo Individual (`StockItemDetailsPage` & `FreezerPage` / `FreezerItemCard`):** ação secundária **"Registrar perda / descarte"** nos detalhes do item e opção no **"Descartar"** do Freezer para vincular a incidente existente ou criar novo incidente.
3. **Histórico (`HistoryPage`) & Produto (`ConsumptionHistoryDrawer`):** aba **"Perdas e Incidentes"** com cards expansíveis (`Adicionar mais itens` / `Repor na lista`), card **"Resumo Mensal (Compras vs. Perdas)"** separando perdas evitáveis de incidentes, e exclusão explícita de perdas/descartes do cálculo de consumo habitual e média no `ConsumptionHistoryDrawer`.

### Referências Visuais Consultadas
- **Dribbble:** dashboards e barras de ação em massa contextuais para gestão de estoque/desperdício em mobile, com destaque de KPIs de prejuízo e badges de motivo.
- **Mobbin:** padrões de multi-seleção mobile (*long-press* + barra inferior fixa na zona do polegar) e sheets/modais com rodapé fixo (`sticky footer`) preservando botões em telas compactas (`360×680`).
- **Awwwards:** composição editorial limpa para comparativos numéricos (card *Resumo Mensal Compras vs. Perdas*), barra segmentada de alto contraste e hierarquia tipográfica objetiva.

---

## 2. Design System & Tokens Semânticos (Light + Dark)

Tokens alinhados ao **Tailwind CSS v4 + DaisyUI v5** já adotados no MeuEstoque (compatíveis com os 33 temas do `ThemeSelector`):

| Token Semântico | Uso no Fluxo de Perdas | Light | Dark |
|---|---|---|---|
| `base-100` | Fundo de cards, modais e barras | `#FFFFFF` | `#1E293B` |
| `base-200` | Fundo de página (`bg-base-200`) | `#F1F5F9` | `#0B1120` |
| `base-300` | Bordas e divisores | `#E2E8F0` | `#334155` |
| `base-content` | Texto principal | `#0F172A` | `#F8FAFC` |
| `primary` | Aba ativa, toggle de reposição, links de incidente | `#4F46E5` | `#818CF8` |
| `warning` | Perdas evitáveis, chips de motivo, badge `Perda`, alerta sem custo | `#D97706` | `#FBBF24` |
| `error` | Incidentes, prejuízo estimado (`R$`), confirmar perda/descarte | `#DC2626` | `#F87171` |
| `info` | Vínculo a incidente recente, Freeze/Congelados | `#0284C7` | `#38BDF8` |
| `success` | Total comprado, empty state positivo | `#16A34A` | `#4ADE80` |

---

## 3. Ergonomia & Viewports Obrigatórias

- **Mobile Real (`360×680`):** altura útil do Chrome/Android considerada em todos os modais/drawers.
  - Alvos de toque mínimos de **`44×44px`** em botões de ação, steppers e rodapés.
  - Rodapé fixo (`Cancelar` / `Confirmar Perda`) nunca cortado em `680px` de altura.
  - Chips de categoria com `flex-wrap` sem estourar horizontalmente.
- **Mobile Padrão (`375×812`):** mesma ergonomia validada com respiro vertical adicional.
- **Tablet (`768×1024`):** grid responsivo de 2 colunas no Resumo Mensal e cards de incidentes.
- **Desktop (`1440×900`):** modal em 2 colunas (`max-w-3xl`) separando metadados do incidente à esquerda e lista de itens + prejuízo FIFO à direita.

---

## 4. Arquivos do Pacote

- [`README.md`](./README.md) — Visão geral, referências, tokens e ergonomia.
- [`TELAS.md`](./TELAS.md) — Especificação detalhada Antes ➔ Depois de cada tela, modal e estado.
- [`COBERTURA.md`](./COBERTURA.md) — Matriz de cobertura 100% (`PER-01` a `PER-11`).
- [`antes/`](./antes/) — Capturas originais das telas impactadas (`Stock`, `Freezer`, `History`).
- [`telas/`](./telas/) — Exportações PNG de todos os boards do Penpot.
