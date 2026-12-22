# Protótipo MeuEstoque — Perdas, Descartes & Incidentes em Massa (Opção B)

> **GitHub Issue:** [#115](https://github.com/ApenasGabs/meuestoque/issues/115)  
> **Paperclip Issue:** `APE-2333` (Epic `APE-2332`)  
> **Responsável:** `Kraken Drafter` (`kraken-prototyping-flow`)  
> **Penpot Team:** `Kraken Studio` (`https://design.apenasgabs.dev`)  
> **Penpot File:** `New File 1` (`fileId: 5881b452-5aff-8038-8009-20d4eaff506d`) · Página: `Perdas & Incidentes (#115)`

---

## 1. Objetivo & Escopo (Zero Perda de Funcionalidades)

Projetar o fluxo completo de **Registro de Perdas, Descartes e Incidentes em Massa (Opção B)** no **MeuEstoque**, garantindo que perdas por praga/infestação, queda de energia, vencimento ou mau armazenamento:
- Não distorçam a média real de consumo (`ConsumptionHistoryDrawer` / `StockItemDetailsPage`);
- Sejam registradas com **baixa FIFO automática** em `stock_lots`, cálculo de **prejuízo estimado em `R$`** e vínculo opcional a um `stock_incidents` (`incident_id`);
- Permitam **reposição rápida na Lista de Compras** com controle individual por item;
- Preservem integralmente os fluxos existentes de `StockView` (Bulk Mode), `FreezerPage` / `FreezerItemCard`, `HistoryPage` e `Adega` (#112).

### Referências Visuais Consultadas
- **Dribbble:** barras flutuantes de ação em massa (`Bulk Action Bar`), modais de registro de perda/descarte com steppers de quantidade e prévia financeira de prejuízo em tempo real.
- **Mobbin:** sheets mobile com rodapé fixo (`sticky footer`), seleção multi-item com feedback imediato e diálogos de confirmação com hierarquia clara entre ações destrutivas (`error`) e secundárias.
- **Awwwards:** uso de `tabular-nums` para valores em `R$` e percentuais, separação tonal limpa em cards comparativos (`Resumo Mensal: Compras vs. Perdas`) e contraste disciplinado Light/Dark.

---

## 2. Design System & Tokens Semânticos (Light + Dark)

Alinhado ao **Tailwind CSS v4 + DaisyUI v5** do MeuEstoque:

| Token Semântico | Uso no Módulo de Perdas | Light | Dark |
|---|---|---|---|
| `base-100` | Fundo de cards, sheets e drawers | `#FFFFFF` | `#1E293B` |
| `base-200` | Fundo de página (`bg-base-200`) | `#F1F5F9` | `#0F172A` |
| `base-300` | Bordas e divisores | `#E2E8F0` | `#334155` |
| `base-content` | Texto principal | `#0F172A` | `#F8FAFC` |
| `primary` | Ação de reposição (`Repor na lista`), toggle ativo, seleção | `#4F46E5` | `#6366F1` |
| `error` | Ação `Registrar perda`, badge `Praga`/`Perda`, prejuízo em `R$` | `#DC2626` | `#F87171` |
| `warning` | Perda parcial, `Perdas evitáveis`, `Descartar` no Freezer | `#D97706` | `#FBBF24` |
| `info` | Aviso de exclusão da média de consumo | `#0284C7` | `#38BDF8` |
| `success` | Total comprado, confirmação de envio à Lista (`✓ Lista`) | `#16A34A` | `#4ADE80` |

---

## 3. Ergonomia & Viewports Obrigatórias

- **Mobile Real (`360×680`):** modais/drawers de perda e descarte com corpo rolável e **rodapé fixo (`Cancelar` / `Confirmar Perda`)** nunca cortado em `680px` de altura; alvos de toque `>= 44×44px`.
- **Mobile Padrão (`375×812`):** validação de respiro no modal em massa e nos steppers `- / +` por item.
- **Tablet (`768×1024`):** layout em 2 colunas no `HistoryPage` (Resumo Mensal à esquerda, cards de incidentes expansíveis à direita).
- **Desktop (`1440×900`):** `Navbar` superior preservada com 5 abas e grid amplo para comparativo mensal e histórico de incidentes.

---

## 4. Arquivos do Pacote de Protótipo

- [`README.md`](./README.md) — Visão geral, referências, tokens e ergonomia.
- [`TELAS.md`](./TELAS.md) — Especificação detalhada Antes ➔ Depois por fluxo, tela, modal e estado.
- [`COBERTURA.md`](./COBERTURA.md) — Matriz de cobertura 100% (`PER-01..12` + `ANT-01..24`).
- [`antes/`](./antes/) — 24 prints originais do app atual (`StockView`, `FreezerPage`, `HistoryPage` e fluxos guiados).
- [`telas/`](./telas/) — 12 exports PNG dos boards do Penpot.
