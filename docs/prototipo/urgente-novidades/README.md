# Protótipo MeuEstoque — Flag Urgente (`/list`) & Modal de Novidades (GH #121, #122)

> **GitHub Issues:** [#121](https://github.com/ApenasGabs/meuestoque/issues/121) · [#122](https://github.com/ApenasGabs/meuestoque/issues/122)  
> **Paperclip Issue:** `APE-2345`  
> **Responsável:** `Kraken Drafter` (`kraken-prototyping-flow`)  
> **Penpot Team:** `Kraken Studio` (`https://design.apenasgabs.dev`)  
> **Penpot File:** `New File 1` (`fileId: 5881b452-5aff-8038-8009-20d4eaff506d`) · Página: `Urgente (/list) & Novidades (#121, #122)`

---

## 1. Objetivo & Escopo

Projetar com **zero perda de funcionalidades** (Trilha A de `kraken-prototyping-flow`) o protótipo **Antes ➔ Depois no Penpot** para duas evoluções do **MeuEstoque**:

1. **GH #121 — Flag Urgente na Lista de Compras (`/list`):**
   - Ordenação automática: `Pendentes Urgentes` (`URGENTES (N)`) ➔ `Pendentes Normais` (`DEMAIS ITENS`) ➔ `Comprados (No carrinho)`.
   - Itens urgentes marcados como comprados descem para o bloco `No carrinho` preservando a badge `Urgente`.
   - Subtítulo com contador `· N urgentes` em `text-error font-semibold`.
   - Entrada rápida com toggle `Urgente` (`aria-pressed`, `min-h-11` no mobile) + atalho `!` / `urgente` no `quickShoppingParser.ts` refletido em `smart-draft-preview`.
   - Chip de filtro `Urgentes (N)` logo após `Todos`.
   - Card `ShoppingListItem`: `border-l-4 border-l-error bg-error/5` + `Badge variant="error"` `Urgente`; no desktop botão toggle na linha 1 ao lado do sino; no mobile (`360×680`) toggle na área expandida (e na linha 1 apenas quando já urgente para evitar truncamento do nome).

2. **GH #122 — Novidades do App (Modal/Bottom Sheet + Card `Sobre o App` em `/profile`):**
   - Modal/Bottom Sheet discreto **Novidades da versão** exibido ao abrir o app autenticado quando `currentVersion !== last_seen_app_version`.
   - Exibe versão, data, `Novidades`, `Correções` e botão `Entendi` **fixo no rodapé** (`sticky footer`), com corpo rolável e nunca cortado em `360×680`.
   - Atualização do card **Sobre o App** em `/profile` com versão atual, badge `Atualizado`, histórico rolável e ação para reabrir o resumo.

### Referências Visuais Consultadas
- **Dribbble:** padrões de badges de prioridade em listas de compras/tarefas, barras laterais semânticas de 4px e hierarquia de chips de filtro.
- **Mobbin:** bottom sheets para *What's New* com drag handle, corpo rolável e CTA fixo no rodapé alcançável pelo polegar; toggles `min-h-11` em inputs mobile.
- **Awwwards:** uso contido de cor semântica de alerta (`error`) apenas para sinalizar prioridade real sem poluir superfícies neutras.

---

## 2. Design System & Tokens Semânticos (Light + Dark)

Tokens alinhados ao **Tailwind CSS v4 + DaisyUI v5**, compatíveis com os 33 temas do `ThemeSelector`:

| Token Semântico | Uso | Light | Dark |
|---|---|---|---|
| `base-100` | Fundo de cards, modais e barras | `#FFFFFF` | `#1E293B` |
| `base-200` | Fundo de página e blocos internos | `#F1F5F9` | `#0B1120` |
| `base-300` | Bordas e divisores | `#E2E8F0` | `#334155` |
| `base-content` | Texto principal | `#0F172A` | `#F8FAFC` |
| `primary` | Ação principal (`Adicionar`, `Entendi`), aba ativa | `#4F46E5` | `#818CF8` |
| `error` | Flag `Urgente`, contador `· N urgentes`, borda `border-l-4` | `#DC2626` | `#F87171` |
| `error/5` | Fundo sutil de card urgente pendente | `#FEF2F2` | `#3B1219` |
| `success` | Badge `No carrinho`, badge `Atualizado`, toast | `#16A34A` | `#4ADE80` |
| `accent` | Badge de versão (`v1.41.0`) | `#0D9488` | `#2DD4BF` |

![Tokens e Design System](./telas/tokens-urgente-novidades.png)

---

## 3. Ergonomia & Viewports Obrigatórias

- **Mobile Real (`360×680`):**
  - Toggle `Urgente` e botões de ação com `min-h-11` (`44px`).
  - No mobile colapsado, o toggle de urgência só aparece na linha 1 quando o item já é urgente, preservando a legibilidade do nome.
  - Bottom sheet `Novidades da versão` com `max-h` respeitando `680px`, corpo rolável e rodapé `Entendi` sempre visível.
- **Mobile Padrão (`375×812`):** validação de filtro `Urgentes (N)` ativo e empty state.
- **Tablet (`768×1024`):** entrada rápida inline com toggle `Urgente` e modal centralizado.
- **Desktop (`1440×900`):** botões de urgência visíveis na linha 1 de todos os cards e modal centralizado sobre `ComprasWebShell`.

---

## 4. Arquivos do Pacote de Protótipo

- [`README.md`](./README.md) — Visão geral, tokens, ergonomia e referências.
- [`TELAS.md`](./TELAS.md) — Especificação detalhada tela por tela, variantes, modal e estados.
- [`COBERTURA.md`](./COBERTURA.md) — Matriz de cobertura 100% (`URG-01..07`, `NOV-01..06`, `EX-01..02`).
- [`antes/`](./antes/) — Screenshots originais do app atual (`/list` e `/profile` em Light/Dark e viewports).
- [`telas/`](./telas/) — Exportações PNG de todos os boards do Penpot (14 boards).
