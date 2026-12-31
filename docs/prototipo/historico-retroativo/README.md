# Protótipo — Edição Retroativa de Itens em /history

> **APE-2984** · GitHub Issue [#153](https://github.com/ApenasGabs/meuestoque/issues/153)
> **FigCraft Hub (v3):** https://design.apenasgabs.dev/files/f138e7b9-4d25-4b3e-b341-df46ea891acd
> **Responsável:** Kraken Drafter
> **Data:** 30/12/2026

---

## Escopo

Protótipo Antes ➔ Depois da feature de **edição retroativa de quantidade e preço** de itens em listas fechadas no `/history`, com exibição de rastro `atualizado em` / `atualizado por`.

---

## Decisões de Design

### Direção Visual
Baseada em padrões de Dribbble/Mobbin para apps de gestão mobile. Bottom sheet para mobile, dialog centralizado para desktop. Priorizando acessibilidade com alvos `>= 44px`.

### Cor da Ação de Editar
- **`primary` (violeta `#570df8` Light / `#7c3aed` Dark):** Edição retroativa é uma ação neutra/positiva (correção de dados), não urgente nem destrutiva. Consistente com outros CTAs primários do app.

### Aviso de Recálculo
- **`warning` (âmbar):** Banner de alerta no topo do drawer/modal informando que a edição recalculará o total da compra.

### Rastro `updated_by`
- Exibido inline no item (texto pequeno `primary`) quando o item foi editado retroativamente.
- Drawer/modal mostra `Atualizado em DD/MM/AAAA às HH:MM · por Nome` em box `base-200`.

---

## Estrutura do FigCraft

| Página | Conteúdo |
|---|---|
| `01 · Histórico / Antes` | Estado atual de `HistoryPage.tsx` sem edição retroativa |
| `02 · Histórico / Depois — Edição Retroativa` | Estado com botão editar por item + rastro `updated_by` |
| `03 · Drawers & Modais` | Drawer (mobile) e Modal (desktop) de edição retroativa |
| `04 · Tokens & Guia` | Paleta de cores Light/Dark com tokens semânticos |

---

## Viewports Cobertos

| Viewport | Descrição | Temas |
|---|---|---|
| `360×680` | Mobile real (altura útil dvh) | Light + Dark |
| `375×812` | Mobile padrão | Light |
| `768×1024` | Tablet | Light |
| `1440×900` | Desktop | Light |

---

## Handoff para Implementação

### Componente novo: `RetroactiveEditDrawer`
- Trigger: botão `[edit]` (ícone lápis, `28×28px`, `primary`) em cada item de lista fechada
- Mobile: bottom sheet com drag handle
- Desktop: modal dialog centralizado (`480×420px`)
- Campos: `Quantidade` (string, com unidade), `Preço Total (R$)` (number)
- Warning fixo: banner âmbar ao topo do drawer/modal
- Rastro: exibição condicional de `updated_at` + `updated_by` em box cinza
- Footer sticky: [Cancelar] [Salvar alterações]

### Alteração em `HistoryPage.tsx`
- Cada `ItemRecord` em lista fechada ganha botão de edição retroativa
- Item editado exibe badge `por <nome>` em texto `primary` abaixo da linha de quantidade
