# Cobertura — O que Cozinhar (#171)

**FigCraft Hub:** https://design.apenasgabs.dev/files/ab94b63f-9478-4e50-b75c-4842b3a49a30

| ID | Requisito | Tela | Status |
|---|---|---|---|
| REC-01 | Antes real /stock e /freezer (modal fechado) | `antes/*` (16 PNGs) | [x] |
| REC-02 | 5 abas preservadas + badges numéricos (6,3,2) sem dot no Adega | todas mobile | [x] |
| REC-03 | Entrada em /stock: "Novo produto", sync (`Sincronizado`/dot), Pendentes de Validade (3), cards reais, FAB câmera | `depois-stock-*` (360/375/768/1440, L/D) | [x] |
| REC-04 | Entrada em /freezer: snowflake no título, "+ Congelar item", KPIs (4,22,1,2), 7 chips completos, cards reais + CTA | `depois-freezer-*` (360/1440, L/D) | [x] |
| REC-05 | Atalho header desktop | `*-1440x900-*` | [x] |
| REC-06 | /recipes: contador, toggle vencendo, chips, ≥3 cards (tem-tudo, vencendo, falta-N) | `recipes-*` | [x] |
| REC-07 | Filtro ativo (Falta 1) + painel de filtros mobile (Refeição, Dieta, Tempo, Vídeo) | `recipes-filtro-*`, `recipes-filtro-painel-*` | [x] |
| REC-08 | Detalhe: 3/4 disponíveis (check) + Alho faltante (+), CTA habilitado; regra: CTA só aparece quando faltantes>0 | `detalhe-*` | [x] |
| REC-09 | Estados loading / empty / error; chip "Favoritas" sem corte em 360px (wrap habilitado) | `estado-*` | [x] |
| REC-10 | Light + Dark; 360×680, 375×812, 768×1024, 1440×900 | todas | [x] |
| REC-11 | design.audit document: 0 high | — | [x] |
| REC-12 | Tokens: nomes 00-tokens-light/dark; sem TEST-* / duplicados no Hub (ab94b63f substitui cf068545) | 1 arquivo publicado | [x] |

**Regra documentada (REC-08):** CTA "+ Adicionar faltantes à lista" é exibido/habilitado apenas quando `faltantes > 0`. Quando todos os ingredientes estão disponíveis (faltantes = 0), o CTA deve ser ocultado ou desabilitado.

Nota: 375×812 e 768×1024 cobrem entrada /stock, lista e detalhe; estados e /freezer em 360×680 e 1440×900. Follow-up APE-3191 aplicado em 2027-01-01 (pós-PR #172): paridade 1:1 `depois-freezer-*` em todos os viewports/temas, `detalhe-360x680-light` com 3/4 disponíveis + Alho faltante, `Pendentes de Validade (3)` em todos os `depois-stock-*`, remoção de emojis-tofu em `/recipes`, badges numéricos (6/3/2) com alto contraste em todas as telas mobile e `design.audit` com 0 high.
