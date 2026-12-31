# Matriz de Cobertura — Protótipo Edição Retroativa de Itens em /history

> **APE-2984** · GitHub Issue [#153](https://github.com/ApenasGabs/meuestoque/issues/153)
> **FigCraft Hub (v2 sanado):** https://design.apenasgabs.dev/files/075d5607-ea99-41ab-9393-c6b09b09790c
> **FigCraft Hub (v1 original):** https://design.apenasgabs.dev/files/d23135bd-1cdf-4366-b87f-6b698a3617ab
> **Status:** Sanado (APE-3052) · 15 prints exportados
> **Correções APE-3052:** `[edit]` → ✏ ícone, drawer-rastro cut corrigido, item1 height fix (sem overflow de botões)

---

## Escopo do Issue

| Requisito | Coberto | Frames |
|---|---|---|
| Mapear `HistoryPage.tsx` em `360×680` Light/Dark | [x] | A-01, A-02, D-01, D-02 |
| Mapear `HistoryPage.tsx` em `375×812` | [x] | A-03, D-03 |
| Mapear `HistoryPage.tsx` em `768×1024` | [x] | A-04, D-04 |
| Mapear `HistoryPage.tsx` em `1440×900` | [x] | A-05, D-05 |
| Drawer/modal de edição retroativa de quantidade e preço | [x] | DR-01, DR-02, DR-04 |
| Aviso de recálculo de saldo | [x] | Todos os drawers/modais |
| Exibição de `atualizado em` / `atualizado por` | [x] | DR-03, DM-01 |
| Rastro inline `updated_by` no item da lista | [x] | D-01, D-02, D-03, D-04, D-05 |
| Variante Desktop (modal dialog) | [x] | DM-01 |
| Light Theme | [x] | A-01, A-03–A-05, D-01, D-03–D-05, DR-01, DR-03, DR-04, DM-01, T-01 |
| Dark Theme | [x] | A-02, D-02, DR-02 |
| Tokens & Guia de Cores | [x] | T-01 |

---

## Inventário Funcional Preservado

| Funcionalidade existente | Status |
|---|---|
| Tab Compras / Perdas e Incidentes | Preservada |
| Badge de total por lista (sucesso) | Preservada |
| Botão "Refazer lista" | Preservada |
| Botão "Alterar data" (inline date editor) | Preservada |
| Botão "Excluir compra" | Preservada |
| Botão "+" por item (adicionar à lista ativa) | Preservada (omitido nos frames por legibilidade; existe no código) |
| Paginação / scroll de múltiplas listas | Coberto pelo estado de lista (HistoryPage mostra múltiplos cards) |

---

## Arquivos Gerados

```
docs/prototipo/historico-retroativo/
├── historico-retroativo-prototipo.figcraft    ← arquivo FigCraft
├── README.md
├── TELAS.md
├── COBERTURA.md
├── antes/
│   ├── hist-antes-360-light.png
│   ├── hist-antes-360-dark.png
│   ├── hist-antes-375-light.png
│   ├── hist-antes-768-light.png
│   ├── hist-antes-1440-light.png
│   ├── history-mobile-light.png               ← original da APE-2307
│   ├── history-mobile-dark.png
│   ├── history-tablet-light.png
│   ├── history-tablet-dark.png
│   ├── history-desktop-light.png
│   └── history-desktop-dark.png
└── telas/
    ├── hist-depois-360-light.png
    ├── hist-depois-360-dark.png
    ├── hist-depois-375-light.png
    ├── hist-depois-768-light.png
    ├── hist-depois-1440-light.png
    ├── drawer-vazio-360-light.png
    ├── drawer-vazio-360-dark.png
    ├── drawer-rastro-360-light.png
    ├── drawer-vazio-375-light.png
    ├── modal-1440-light.png
    └── tokens-guia.png
```
