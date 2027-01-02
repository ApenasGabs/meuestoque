# 📝 Changelog

Todas as mudanças notáveis deste projeto serão documentadas neste arquivo.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/),
e este projeto adere ao [Semantic Versioning](https://semver.org/lang/pt-BR/).

## [1.61.1](https://github.com/ApenasGabs/meuestoque/compare/v1.61.0...v1.61.1) (2027-01-02)

### 🐛 Bug Fixes

* **e2e:** 🐛 atualizar labels em auth-and-core-flow.spec.ts após ProductFormModal ([2860677](https://github.com/ApenasGabs/meuestoque/commit/2860677c76a0c4fa4e777abbe9de1d1cf10b898a))

## [1.61.0](https://github.com/ApenasGabs/meuestoque/compare/v1.60.1...v1.61.0) (2027-01-02)

### ✨ Features

* **ui:** cards consolidados com equivalencia e marcas, campo Marca em /list e assistente Unificar por marca ([3a37111](https://github.com/ApenasGabs/meuestoque/commit/3a371110dd3c839045b82cd76d12ea3c832f0191))

### 🐛 Bug Fixes

* **ui:** resolve Kraken Lens UX blockers, contrast tokens, lot consume origem and CI timeout ([b40859f](https://github.com/ApenasGabs/meuestoque/commit/b40859f4663e27c3b7eb817e9a8ba6a44fa362fe))

## [1.60.1](https://github.com/ApenasGabs/meuestoque/compare/v1.60.0...v1.60.1) (2027-01-01)

### 🐛 Bug Fixes

* **stock:** 🐛 preservar casing original em formatDisplayBaseName para nomes não-ALL-CAPS ([abb0d3a](https://github.com/ApenasGabs/meuestoque/commit/abb0d3aac5520e8d3591629d98e77d28c75948ec))

## [1.60.0](https://github.com/ApenasGabs/meuestoque/compare/v1.59.3...v1.60.0) (2027-01-01)

### ✨ Features

* **stock:** ✨ migration stock_lots/items marca, RPCs, equivalência por moda de pacote e MCP (Refs [#178](https://github.com/ApenasGabs/meuestoque/issues/178)) ([d20cb2a](https://github.com/ApenasGabs/meuestoque/commit/d20cb2a2d1d9a9baa65564d93f2e845796370948))

### 🐛 Bug Fixes

* **stock:** 🐛 remove silent 42703/PGRST204 fallbacks and preserve target brand in merge_stock_items ([5c2c007](https://github.com/ApenasGabs/meuestoque/commit/5c2c007408fdf275e38f285a4904af7297e16b17))
* **stock:** 🐛 resolve merge conflict with main and prioritize produto_base in rpc_finalize_shopping_list ([660bf0a](https://github.com/ApenasGabs/meuestoque/commit/660bf0afb4901c43ec2dd5f41add8dda5a92ec8d))

### 🔧 Chores

* 🔧 merge origin/main e resolve conflito em AI_KNOWLEDGE_BASE.md (Refs [#178](https://github.com/ApenasGabs/meuestoque/issues/178)) ([5b6ba85](https://github.com/ApenasGabs/meuestoque/commit/5b6ba855d44f749122beebd69fbf60c57b2d4f4c))

## [1.59.3](https://github.com/ApenasGabs/meuestoque/compare/v1.59.2...v1.59.3) (2027-01-01)

### 🐛 Bug Fixes

* **recipes:** mitiga HTTP 429 com single-flight, throttling e retry em /api/supercook (Closes [#183](https://github.com/ApenasGabs/meuestoque/issues/183)) ([c85f49c](https://github.com/ApenasGabs/meuestoque/commit/c85f49c0bd272c91056fccb3fc57f879c8cf9f71))

## [1.59.2](https://github.com/ApenasGabs/meuestoque/compare/v1.59.1...v1.59.2) (2027-01-01)

### 🐛 Bug Fixes

* **recipes:** adiciona retry transitorio, stale fallback e log sanitizado de upstream em /api/supercook ([c4c6033](https://github.com/ApenasGabs/meuestoque/commit/c4c603308f720aa0bad34db01d8b4e1811a0e60f))

### 📚 Documentation

* **prototipo:** marca no lote e equivalencia por pacote predominante (Refs [#178](https://github.com/ApenasGabs/meuestoque/issues/178)) ([a746083](https://github.com/ApenasGabs/meuestoque/commit/a746083e2c7bc0bf9fceefef6c8a04268ac906ce))

### 🔧 Chores

* **prototipo:** remover rascunho duplicado 7e416aca e restaurar pacote canonico c0683462 (Refs [#178](https://github.com/ApenasGabs/meuestoque/issues/178)) ([2fc0307](https://github.com/ApenasGabs/meuestoque/commit/2fc0307ef816d7658ac7a3a62681eed26eae8d83))

## [1.59.1](https://github.com/ApenasGabs/meuestoque/compare/v1.59.0...v1.59.1) (2027-01-01)

### 🐛 Bug Fixes

* **recipes:** corrige busca zerada com 2+ itens vencendo e exclui itens nao culinarios ([fcde20d](https://github.com/ApenasGabs/meuestoque/commit/fcde20d5372c752b21a5da7815ec473d080d4170)), closes [#176](https://github.com/ApenasGabs/meuestoque/issues/176)
* **recipes:** ordena por vencimento/contagem, unifica sanitizacao NFC-e no MCP e adiciona E2E real ([9b48864](https://github.com/ApenasGabs/meuestoque/commit/9b48864aedabfa9f6f76149d6c69b92d03f73ea8))
* **recipes:** restaura layout lado a lado do banner e toggle no cabecalho ([67a1ba6](https://github.com/ApenasGabs/meuestoque/commit/67a1ba6c53f87a5c7a5b02ba373db81c0d7ca3a6))

## [1.59.0](https://github.com/ApenasGabs/meuestoque/compare/v1.58.0...v1.59.0) (2027-01-01)

### ✨ Features

* ✨ adiciona UI O que Cozinhar (/recipes), detalhe de receita, faltantes e favoritos (Closes [#171](https://github.com/ApenasGabs/meuestoque/issues/171)) ([efb5da6](https://github.com/ApenasGabs/meuestoque/commit/efb5da67955f45b6e10000017bfc2f68ebab44ca))

### 🐛 Bug Fixes

* 🐛 ajusta alvo de toque do RecipeCard, contraste dark e banner mobile ([6761701](https://github.com/ApenasGabs/meuestoque/commit/67617013050d5a52022ac9416eddbc19fa1fa9df))
* 🐛 corrige loop no carregamento, isolamento por grupo e standards de receitas ([3291802](https://github.com/ApenasGabs/meuestoque/commit/329180202c3c3d27070a346ba123649f3d0608dd))
* **recipes:** ajusta contraste WCAG AA de text-success e outline primary em light e dark ([1a286a8](https://github.com/ApenasGabs/meuestoque/commit/1a286a8a43ad850d2d78f1b7bcb0bf1f9995f0f2))

## [1.58.0](https://github.com/ApenasGabs/meuestoque/compare/v1.57.1...v1.58.0) (2027-01-01)

### ✨ Features

* **recipes:** adiciona proxy /api/supercook, RecipeProvider, favorite_recipes e tool MCP (Refs [#171](https://github.com/ApenasGabs/meuestoque/issues/171)) ([8bf88bc](https://github.com/ApenasGabs/meuestoque/commit/8bf88bc77c71da084dda05524b0f77e884ab8a66))

### 📚 Documentation

* 📚 correções de follow-up no protótipo O que Cozinhar (Refs [#171](https://github.com/ApenasGabs/meuestoque/issues/171)) ([ca33d52](https://github.com/ApenasGabs/meuestoque/commit/ca33d52e71fc05e42e15c13610658a83816c4ace))
* 📚 correções pós-auditoria Kraken Lens no protótipo O que Cozinhar (Refs [#171](https://github.com/ApenasGabs/meuestoque/issues/171)) ([6ddd313](https://github.com/ApenasGabs/meuestoque/commit/6ddd313034d31ae6fe34f3a34827c579b4599df7))
* 📚 protótipo do módulo O que Cozinhar (Refs [#171](https://github.com/ApenasGabs/meuestoque/issues/171)) ([fdd9eaf](https://github.com/ApenasGabs/meuestoque/commit/fdd9eafd674e5f32c09fd87416f7bbc97e637e8e))

## [1.57.1](https://github.com/ApenasGabs/meuestoque/compare/v1.57.0...v1.57.1) (2026-12-31)

### 🐛 Bug Fixes

* **scanner:** adicionar resume() para evitar congelamento apos leitura rejeitada (Refs [#169](https://github.com/ApenasGabs/meuestoque/issues/169)) ([e78a7f3](https://github.com/ApenasGabs/meuestoque/commit/e78a7f3a77800bdd04929d3fcba4f70a4d36b1b2))
* **scanner:** corrigir apontamentos de revisao (race, leak, validacao EAN/QR) (Refs [#169](https://github.com/ApenasGabs/meuestoque/issues/169)) ([1aa6eff](https://github.com/ApenasGabs/meuestoque/commit/1aa6eff7cb1e03a079ce72d8e97587b056177731))
* **scanner:** unificar leitura de codigo de barras e NFC-e com feedback inline (Refs [#169](https://github.com/ApenasGabs/meuestoque/issues/169)) ([a7800ec](https://github.com/ApenasGabs/meuestoque/commit/a7800ec98cf3a7c90d654fa9df48d53c16d9ffef))

## [1.57.0](https://github.com/ApenasGabs/meuestoque/compare/v1.56.0...v1.57.0) (2026-12-31)

### ✨ Features

* **compras:** unifica destino estoque/congelados/adega, descontos e inclusao retroativa e melhorias na NFC-e (Refs [#167](https://github.com/ApenasGabs/meuestoque/issues/167)) ([97ef29f](https://github.com/ApenasGabs/meuestoque/commit/97ef29fd06b4a068dab258e4eb364ba1e4b50748))

### 🐛 Bug Fixes

* **review:** corrige desconto em mark_item_as_bought, reset do NfceReviewDrawer e primitivas UI (Refs [#167](https://github.com/ApenasGabs/meuestoque/issues/167)) ([8f5417f](https://github.com/ApenasGabs/meuestoque/commit/8f5417fa703768b144b81c9a92f33f383e5bcd8f))
* **review:** endereca achados de seguranca SQL, scanner NFC-e fallback, desconto sem preco e delta freezer/adega (Refs [#167](https://github.com/ApenasGabs/meuestoque/issues/167)) ([2c916e4](https://github.com/ApenasGabs/meuestoque/commit/2c916e426a78109985b91f486416d45b030d8c58))
* **ux:** ajusta responsividade mobile, alvos de toque e testId nos drawers (Refs [#167](https://github.com/ApenasGabs/meuestoque/issues/167)) ([42fd10e](https://github.com/ApenasGabs/meuestoque/commit/42fd10e8120a7910a9be29f85fdebec2489f0229))

### 📚 Documentation

* **design:** corrigir badge Novo, acentos tokens-guia e Hub links (APE-3052) ([c8c788b](https://github.com/ApenasGabs/meuestoque/commit/c8c788b00dccc45e56d18dae17df85c75e24e6c6)), closes [#15803D](https://github.com/ApenasGabs/meuestoque/issues/15803D)
* **design:** corrigir protótipos APE-2982/83/84 após revisão Kraken Lens (APE-3052) ([920cba2](https://github.com/ApenasGabs/meuestoque/commit/920cba20faf73c00981a3224526120a4d9ae5945)), closes [#FEF2F2](https://github.com/ApenasGabs/meuestoque/issues/FEF2F2) [#7F1D1D](https://github.com/ApenasGabs/meuestoque/issues/7F1D1D) [#FCA5A5](https://github.com/ApenasGabs/meuestoque/issues/FCA5A5)
* **design:** re-exportar screenshots e atualizar Hub v6 (APE-3052) ([ceec6fd](https://github.com/ApenasGabs/meuestoque/commit/ceec6fde3f36ae24c24484e05155d5e48682bdf9))
* **design:** sanear protótipos estoque-arquivar, alertas-validade e historico-retroativo (APE-3052) ([3fe7586](https://github.com/ApenasGabs/meuestoque/commit/3fe7586494d2d70bc2b32a06623d63d205c738a9))
* **design:** sanear todos os apontamentos Kraken Lens nos 3 protótipos e Hub (APE-3052) ([ba254aa](https://github.com/ApenasGabs/meuestoque/commit/ba254aa34a0bfc03736c2161f975ab40fb2a9de9))

## [1.56.0](https://github.com/ApenasGabs/meuestoque/compare/v1.55.0...v1.56.0) (2026-12-31)

### ✨ Features

* **ui:** ✨ implementa indicador de sincronização (4 estados), banner offline e E2E PWA (Closes [#150](https://github.com/ApenasGabs/meuestoque/issues/150)) ([6e967ed](https://github.com/ApenasGabs/meuestoque/commit/6e967ed71602ab69bbed859eac37b5036c547ab7))

## [1.55.0](https://github.com/ApenasGabs/meuestoque/compare/v1.54.1...v1.55.0) (2026-12-30)

### ✨ Features

* **stock:** implementa UI de arquivamento e restauracao no Estoque e Bulk Mode (Refs [#151](https://github.com/ApenasGabs/meuestoque/issues/151)) ([6037e32](https://github.com/ApenasGabs/meuestoque/commit/6037e3293ad38c3e21a6cb4f17dbcf48a62a0727))

### 🧪 Tests

* 🧪 substitui mocks de dialog por arrow functions (Refs [#151](https://github.com/ApenasGabs/meuestoque/issues/151)) ([651ef15](https://github.com/ApenasGabs/meuestoque/commit/651ef15e780f524e78b4b8f149be2e829a9f7376))

## [1.54.1](https://github.com/ApenasGabs/meuestoque/compare/v1.54.0...v1.54.1) (2026-12-30)

### 🐛 Bug Fixes

* **design:** corrige 5 bloqueantes Lens — sidebar, 5 abas, emoji→ASCII, audit 98/100 (APE-2981) ([984c78b](https://github.com/ApenasGabs/meuestoque/commit/984c78b8d630f637b04ac22289ac62709cafd727)), closes [#94A3B8](https://github.com/ApenasGabs/meuestoque/issues/94A3B8) [#A78BFA](https://github.com/ApenasGabs/meuestoque/issues/A78BFA)
* **design:** corrige 5 itens de audit na PR [#154](https://github.com/ApenasGabs/meuestoque/issues/154) — sync indicator / banner offline (APE-2981) ([9042c6f](https://github.com/ApenasGabs/meuestoque/commit/9042c6f2d8ab853d43cca2c3e00cda85ab5fe11f)), closes [#FFFFFF](https://github.com/ApenasGabs/meuestoque/issues/FFFFFF)
* **design:** corrigir paridade do shell, ícones SVG, colisões e design.audit 100.0 (APE-2981) ([5a4a47f](https://github.com/ApenasGabs/meuestoque/commit/5a4a47f3fb9a0e9607100f6ae37e2c9edce3ad9c))

### 📚 Documentation

* ✨ protótipo indicador de sincronização (4 estados) e banner offline no FigCraft Hub ([282cb0b](https://github.com/ApenasGabs/meuestoque/commit/282cb0b49c3a5a1b70ba2da2f65cf879b9b69235)), closes [#150](https://github.com/ApenasGabs/meuestoque/issues/150)

### 🔧 Chores

* 🔀 resolver conflito com origin/main em AI_KNOWLEDGE_BASE.md (Refs [#150](https://github.com/ApenasGabs/meuestoque/issues/150)) ([73460e4](https://github.com/ApenasGabs/meuestoque/commit/73460e4598e395280bd50c00431966852d71a648))

## [1.54.0](https://github.com/ApenasGabs/meuestoque/compare/v1.53.0...v1.54.0) (2026-12-30)

### ✨ Features

* **history:** ✨ UI de edição retroativa de itens, rastro updated_by e paridade MCP (Closes [#153](https://github.com/ApenasGabs/meuestoque/issues/153)) ([310a46c](https://github.com/ApenasGabs/meuestoque/commit/310a46c9d4d3799f5fe8734735ddb64dfe686a59))

### 📚 Documentation

* ✨ protótipo Antes ➔ Depois de preferências de alertas de validade em /profile (APE-2983) ([95c0954](https://github.com/ApenasGabs/meuestoque/commit/95c095445ea82de097e78bbd072962bfebaf196b)), closes [#152](https://github.com/ApenasGabs/meuestoque/issues/152)
* ✨ protótipo Arquivar/Restaurar item no Estoque (APE-2982 / GH [#151](https://github.com/ApenasGabs/meuestoque/issues/151)) ([f00ad68](https://github.com/ApenasGabs/meuestoque/commit/f00ad68d268dc4825811a2a2aad1ea8b7a2375ec))
* prototipo de edicao retroativa de itens em /history (APE-2984) ([a111476](https://github.com/ApenasGabs/meuestoque/commit/a111476516682f6b1c3e6bd3995202198c1bead8)), closes [#153](https://github.com/ApenasGabs/meuestoque/issues/153)

### 🔧 Chores

* 🔀 resolve conflito em .gitignore com main (Refs [#151](https://github.com/ApenasGabs/meuestoque/issues/151)) ([e8127ee](https://github.com/ApenasGabs/meuestoque/commit/e8127eeaf8a1e366cc1a019c295103c3528a187d))
* 🔀 resolve conflito em .gitignore com main (Refs [#152](https://github.com/ApenasGabs/meuestoque/issues/152)) ([142b5f4](https://github.com/ApenasGabs/meuestoque/commit/142b5f466799ffe10925ba2781a054dac61898f2))
* 🔀 resolver conflito com main e ajustar max-h-[85dvh] em RetroactiveEditDrawer (Refs [#153](https://github.com/ApenasGabs/meuestoque/issues/153)) ([b112b8a](https://github.com/ApenasGabs/meuestoque/commit/b112b8a4f048968f2fb603223f1df2405223df89))

## [1.53.0](https://github.com/ApenasGabs/meuestoque/compare/v1.52.0...v1.53.0) (2026-12-30)

### ✨ Features

* ✨ configurar alertas de validade em /profile e integrar UI (Closes [#152](https://github.com/ApenasGabs/meuestoque/issues/152)) ([cd1ebe9](https://github.com/ApenasGabs/meuestoque/commit/cd1ebe907f119af305e65a38cadd8b4c2c2dc52f))

### 🔧 Chores

* resolve merge conflict with main in AI_KNOWLEDGE_BASE.md ([ad51c7a](https://github.com/ApenasGabs/meuestoque/commit/ad51c7a73f71e9d93df385c69f13e47b978223fb))
* resolve merge conflict with main v1.52.0 (Refs [#152](https://github.com/ApenasGabs/meuestoque/issues/152)) ([88ea915](https://github.com/ApenasGabs/meuestoque/commit/88ea915c6d8e596a1ab9e714fcf893d71bd26004))

## [1.52.0](https://github.com/ApenasGabs/meuestoque/compare/v1.51.0...v1.52.0) (2026-12-30)

### ✨ Features

* **pwa:** ✨ configura manifest, Service Worker e fila offline em IndexedDB (Refs [#150](https://github.com/ApenasGabs/meuestoque/issues/150)) ([92ffe79](https://github.com/ApenasGabs/meuestoque/commit/92ffe795f89f50fd888f987bfdb1606a84c111f7))

### 🐛 Bug Fixes

* **sync:** 🔧 resolve merge com main e corrige computeIdleStatus em syncStore (Refs [#150](https://github.com/ApenasGabs/meuestoque/issues/150)) ([be728db](https://github.com/ApenasGabs/meuestoque/commit/be728db069b0dba11abe9b6147603216a23914e3))

### 🔧 Chores

* 🔀 resolve merge com main v1.50.0 (Refs [#150](https://github.com/ApenasGabs/meuestoque/issues/150)) ([b231108](https://github.com/ApenasGabs/meuestoque/commit/b231108cd93073dca8573e219daf21999af15980))
* 🔀 resolve merge com main v1.51.0 (Refs [#150](https://github.com/ApenasGabs/meuestoque/issues/150)) ([859fe80](https://github.com/ApenasGabs/meuestoque/commit/859fe8095dbbc9aee2383d43a4262de17f44e472))

## [1.51.0](https://github.com/ApenasGabs/meuestoque/compare/v1.50.0...v1.51.0) (2026-12-30)

### ✨ Features

* **db,rpc:** adiciona updated_by e RPC de ajuste retroativo de compra (Refs [#153](https://github.com/ApenasGabs/meuestoque/issues/153)) ([1b3003a](https://github.com/ApenasGabs/meuestoque/commit/1b3003a33187fce206eb3cce3c203bfa27667ca9))

### 🔧 Chores

* **db:** resolver conflitos com main e renomear migration para 20261230_03 (Refs [#153](https://github.com/ApenasGabs/meuestoque/issues/153)) ([15c203a](https://github.com/ApenasGabs/meuestoque/commit/15c203afd1358c1894f87a8bce5b66468be527e0))

## [1.50.0](https://github.com/ApenasGabs/meuestoque/compare/v1.49.0...v1.50.0) (2026-12-30)

### ✨ Features

* ✨ adicionar preferências de alerta de validade no Supabase, domínio e tools MCP (Refs [#152](https://github.com/ApenasGabs/meuestoque/issues/152)) ([acb7e0b](https://github.com/ApenasGabs/meuestoque/commit/acb7e0bb5537b102103217caee008201078b2308))

### 🔧 Chores

* 🔀 resolver conflitos com main, renomear migration para 20261230_02 e logar erro em preferences ([8447357](https://github.com/ApenasGabs/meuestoque/commit/8447357acd445ed20fed615fb385aff0f4df0128))

## [1.49.0](https://github.com/ApenasGabs/meuestoque/compare/v1.48.2...v1.49.0) (2026-12-30)

### ✨ Features

* ✨ adiciona arquivamento em stock_items, RPCs e tools MCP (Refs [#151](https://github.com/ApenasGabs/meuestoque/issues/151)) ([cfec926](https://github.com/ApenasGabs/meuestoque/commit/cfec926ec1f1864716651d2fab1c17f0ac6f2341))

## [1.48.2](https://github.com/ApenasGabs/meuestoque/compare/v1.48.1...v1.48.2) (2026-12-26)

### 🐛 Bug Fixes

* 🐛 refinar filtro de escopos internos, sufixos de PR e semver com pré-release (Refs [#146](https://github.com/ApenasGabs/meuestoque/issues/146)) ([b13959c](https://github.com/ApenasGabs/meuestoque/commit/b13959c2688b29e933e3f4f3e7b0014c085901d6))

### ♻️ Refactoring

* ♻️ mover orientação de novidades para MCP instructions e filtrar destaques para o usuário (Closes [#146](https://github.com/ApenasGabs/meuestoque/issues/146)) ([c375689](https://github.com/ApenasGabs/meuestoque/commit/c3756894d4819a1d293544b2691893a46e5e65b5))

## [1.48.1](https://github.com/ApenasGabs/meuestoque/compare/v1.48.0...v1.48.1) (2026-12-25)

### 🐛 Bug Fixes

* **server:** 🐛 corrigir empty catches, resposta 413 em chunked streaming e apontamentos do review (Refs [#148](https://github.com/ApenasGabs/meuestoque/issues/148)) ([d7949c0](https://github.com/ApenasGabs/meuestoque/commit/d7949c0194f66b056015ce0dbfdc922c2b2aa9d4))
* **server:** 🐛 eliminar retenção de memória e streaming bloqueante no servidor MCP (Refs [#148](https://github.com/ApenasGabs/meuestoque/issues/148)) ([1c4516d](https://github.com/ApenasGabs/meuestoque/commit/1c4516d99197a19b8b3e0677a022ea6fae42dae8))

## [1.48.0](https://github.com/ApenasGabs/meuestoque/compare/v1.47.1...v1.48.0) (2026-12-24)

### ✨ Features

* ✨ implementa UI da aba Adega (/adega), beverageService, beverageStore e navegação 5 abas (Closes [#112](https://github.com/ApenasGabs/meuestoque/issues/112)) ([d5ec2a4](https://github.com/ApenasGabs/meuestoque/commit/d5ec2a4f85a3ae206c75a13ec05a9c18e3e752e8))

### 🐛 Bug Fixes

* 🐛 corrige contraste dark mode, grid mobile do modal e header sticky da Adega ([897c20b](https://github.com/ApenasGabs/meuestoque/commit/897c20bb5102c36961357f4bdcc117e821877961))
* 🐛 corrige contraste WCAG no tema Light da Adega ([cb0eea6](https://github.com/ApenasGabs/meuestoque/commit/cb0eea616b22b3c4660bb7b9acf09268ed413c0b))

## [1.47.1](https://github.com/ApenasGabs/meuestoque/compare/v1.47.0...v1.47.1) (2026-12-24)

### 🐛 Bug Fixes

* **release:** sync changelogSnapshot in semantic-release and avoid mutating tracked files in prebuild ([ea53bc1](https://github.com/ApenasGabs/meuestoque/commit/ea53bc1c50700ae61cf4aaefef27d5be61a9ecdd))

## [1.47.0](https://github.com/ApenasGabs/meuestoque/compare/v1.46.6...v1.47.0) (2026-12-24)

### ✨ Features

* ✨ sistema de sugestões, melhorias e bugs com notificação (Refs [#142](https://github.com/ApenasGabs/meuestoque/issues/142)) ([4208340](https://github.com/ApenasGabs/meuestoque/commit/42083409c2c6b2c039b49381720dbf023f186471))

### 🐛 Bug Fixes

* 🐛 aplica ajustes da revisão pré-portão (Refs [#142](https://github.com/ApenasGabs/meuestoque/issues/142)) ([b870405](https://github.com/ApenasGabs/meuestoque/commit/b870405db6909d39a0f5ac492fb5921844570dca))

## [1.46.6](https://github.com/ApenasGabs/meuestoque/compare/v1.46.5...v1.46.6) (2026-12-23)

### 🐛 Bug Fixes

* **e2e:** aguardar transição de validade antes de remover produto ([be10f56](https://github.com/ApenasGabs/meuestoque/commit/be10f562ec02a3995232618e9e3da204a27b95d4))

## [1.46.5](https://github.com/ApenasGabs/meuestoque/compare/v1.46.4...v1.46.5) (2026-12-23)

### 🐛 Bug Fixes

* **release:** automatizar sync de changelogSnapshot.json e guard de schema (Refs [#139](https://github.com/ApenasGabs/meuestoque/issues/139)) ([06dbb2e](https://github.com/ApenasGabs/meuestoque/commit/06dbb2e0f101c9b26e59e00ec6f9d66f44f9ec40))
* **scripts:** enderecar apontamentos de code review (Refs [#139](https://github.com/ApenasGabs/meuestoque/issues/139)) ([089aceb](https://github.com/ApenasGabs/meuestoque/commit/089acebb6fd32b71deb4f696b2312b5c07a6ed98))

### 🧪 Tests

* **e2e:** dismiss app-updates-modal when shown during E2E flows ([a5f9e13](https://github.com/ApenasGabs/meuestoque/commit/a5f9e13ecb47ad6517329c48e85cc06e3e9fd228))

## [1.46.4](https://github.com/ApenasGabs/meuestoque/compare/v1.46.3...v1.46.4) (2026-12-23)

### 🐛 Bug Fixes

* **list:** 🐛 fallback resiliente quando coluna urgente nao existe no schema ([4afbe8f](https://github.com/ApenasGabs/meuestoque/commit/4afbe8f4968a0fa27712a4b72d5f3fce82de3fcb))

## [1.46.3](https://github.com/ApenasGabs/meuestoque/compare/v1.46.2...v1.46.3) (2026-12-23)

### 🐛 Bug Fixes

* **e2e:** use app-updates-close-button to dismiss modal ([f96951f](https://github.com/ApenasGabs/meuestoque/commit/f96951f6e77225c2e61c177582bb754ea8378b28))

## [1.46.2](https://github.com/ApenasGabs/meuestoque/compare/v1.46.1...v1.46.2) (2026-12-23)

### 🐛 Bug Fixes

* **e2e:** increase timeout when dismissing app-updates-modal ([189d8f9](https://github.com/ApenasGabs/meuestoque/commit/189d8f9c841eaab55fc0c65b693a922ba3a713e8))

## [1.46.1](https://github.com/ApenasGabs/meuestoque/compare/v1.46.0...v1.46.1) (2026-12-23)

### 🐛 Bug Fixes

* **e2e:** dismiss app-updates-modal if visible in auth-and-core-flow ([b295cc9](https://github.com/ApenasGabs/meuestoque/commit/b295cc9622ab76a636a03c4460e994d00e49c5bd))

## [1.46.0](https://github.com/ApenasGabs/meuestoque/compare/v1.45.0...v1.46.0) (2026-12-23)

### ✨ Features

* ✨ flag urgente na lista de compras e parser rapido (GH [#121](https://github.com/ApenasGabs/meuestoque/issues/121)) ([32459e7](https://github.com/ApenasGabs/meuestoque/commit/32459e7ed327bbb62ba30664378693db97a27177))
* ✨ modal de novidades responsivo e card Sobre o App em /profile (GH [#122](https://github.com/ApenasGabs/meuestoque/issues/122)) ([0f01bee](https://github.com/ApenasGabs/meuestoque/commit/0f01beed563d56e1223169fad2566590736e922a))

### 🐛 Bug Fixes

* **list:** evitar truncamento do nome em itens urgentes no mobile ([62d618c](https://github.com/ApenasGabs/meuestoque/commit/62d618c1b5b033235fd2bcddb74fecdcddc4c7a1))

## [1.45.0](https://github.com/ApenasGabs/meuestoque/compare/v1.44.0...v1.45.0) (2026-12-23)

### ✨ Features

* **mcp:** ✨ parser Edge-safe de CHANGELOG, profiles.last_seen_*_version e tools de novidades (Refs [#122](https://github.com/ApenasGabs/meuestoque/issues/122)) ([0b7ddf7](https://github.com/ApenasGabs/meuestoque/commit/0b7ddf727512d7de21f24b65157fde7bd51cc571))

### 🧱 CI/CD

* 🧱 adicionar workflow de CI para PRs (lint, typecheck, test, build, gitleaks) ([857cd88](https://github.com/ApenasGabs/meuestoque/commit/857cd88e252e80f14bf70fd65961b8aa39591e84))

### 🔧 Chores

* merge origin/main into PR [#130](https://github.com/ApenasGabs/meuestoque/issues/130) branch ([e5de02a](https://github.com/ApenasGabs/meuestoque/commit/e5de02a4b32624d80e3d5e9e280ea00197ded219))

## [1.44.0](https://github.com/ApenasGabs/meuestoque/compare/v1.43.1...v1.44.0) (2026-12-23)

### ✨ Features

* ✨ suporte backend e MCP para flag urgente em items (GH [#121](https://github.com/ApenasGabs/meuestoque/issues/121)) ([322a9b9](https://github.com/ApenasGabs/meuestoque/commit/322a9b924324783941ba9d530b8f178265510554))

### 📚 Documentation

* 📝 registrar suporte backend e MCP para flag urgente (GH [#121](https://github.com/ApenasGabs/meuestoque/issues/121)) ([9c3d0e6](https://github.com/ApenasGabs/meuestoque/commit/9c3d0e60a32bb8c1594d886e2b7c2e47064718b4))

## [1.43.1](https://github.com/ApenasGabs/meuestoque/compare/v1.43.0...v1.43.1) (2026-12-22)

### 🐛 Bug Fixes

* **mcp:** tratar PGRST205 (tabela beverage_items ausente) nas tools da Adega (Closes [#128](https://github.com/ApenasGabs/meuestoque/issues/128)) ([417839c](https://github.com/ApenasGabs/meuestoque/commit/417839cc81ee5946c9e61986c795c56dd9fdcde1))

## [1.43.0](https://github.com/ApenasGabs/meuestoque/compare/v1.42.0...v1.43.0) (2026-12-22)

### ✨ Features

* ✨ aba Perdas e Incidentes na HistoryPage, Resumo Mensal e exclusão de perdas no ConsumptionHistoryDrawer (Closes [#115](https://github.com/ApenasGabs/meuestoque/issues/115)) ([f54f65e](https://github.com/ApenasGabs/meuestoque/commit/f54f65e20b622b4bf6fb536a28e3fefd2184a74e))

### 🐛 Bug Fixes

* **ux:** 🎨 corrigir contraste do rótulo Perdas evitáveis no tema Dark (Refs [#115](https://github.com/ApenasGabs/meuestoque/issues/115)) ([3e63da7](https://github.com/ApenasGabs/meuestoque/commit/3e63da7b0bcee9d3529f0b260f5592f48acd62c0))

## [1.42.0](https://github.com/ApenasGabs/meuestoque/compare/v1.41.0...v1.42.0) (2026-12-22)

### ✨ Features

* ✨ adicionar migration beverage_items, domínio e tools MCP de bebidas (Closes [#113](https://github.com/ApenasGabs/meuestoque/issues/113), Refs [#112](https://github.com/ApenasGabs/meuestoque/issues/112)) ([a393274](https://github.com/ApenasGabs/meuestoque/commit/a39327420d85c4501a8963b9347afc88fd374c19))

### 🐛 Bug Fixes

* 🐛 reforçar invariantes de bebidas e validações MCP do code review (Refs [#113](https://github.com/ApenasGabs/meuestoque/issues/113)) ([09b4f8d](https://github.com/ApenasGabs/meuestoque/commit/09b4f8d2dae24b20d535f39f2f4f823255e5a112))

### 📚 Documentation

* 📚 protótipo Penpot Antes -> Depois Flag Urgente (/list) e Modal de Novidades (Refs [#121](https://github.com/ApenasGabs/meuestoque/issues/121), [#122](https://github.com/ApenasGabs/meuestoque/issues/122)) ([2b45050](https://github.com/ApenasGabs/meuestoque/commit/2b45050b42b60f00318f4858885d072f8b96024c))
* 📸 incluir prints Antes e exports Penpot Flag Urgente e Novidades (Refs [#121](https://github.com/ApenasGabs/meuestoque/issues/121), [#122](https://github.com/ApenasGabs/meuestoque/issues/122)) ([625dc5e](https://github.com/ApenasGabs/meuestoque/commit/625dc5ea43528fe7ca15325138f228bbe8253e81))

## [1.41.0](https://github.com/ApenasGabs/meuestoque/compare/v1.40.1...v1.41.0) (2026-12-22)

### ✨ Features

* ✨ fluxos de UI para registro de perda em massa, item individual e freezer (Refs [#115](https://github.com/ApenasGabs/meuestoque/issues/115)) ([66675d4](https://github.com/ApenasGabs/meuestoque/commit/66675d49f2420d87443a5c5f82c268a03f1bcabb))

## [1.40.1](https://github.com/ApenasGabs/meuestoque/compare/v1.40.0...v1.40.1) (2026-12-22)

### 🐛 Bug Fixes

* **docs:** reconciliar PR [#119](https://github.com/ApenasGabs/meuestoque/issues/119) com origin/main preservando código e ajustando links dos PNGs (Refs [#115](https://github.com/ApenasGabs/meuestoque/issues/115)) ([d99cb0b](https://github.com/ApenasGabs/meuestoque/commit/d99cb0baf939f8b425c3be755e7cfa68cc5f46b4))

### 📚 Documentation

* 📚 protótipo Penpot Antes -> Depois de Perdas, Descartes e Incidentes em Massa (Refs [#115](https://github.com/ApenasGabs/meuestoque/issues/115)) ([c0f7fc1](https://github.com/ApenasGabs/meuestoque/commit/c0f7fc13a9c769591ae03921c39438ce300770a3))
* **prototipo:** incluir prints Antes e exports Penpot de Perdas e Incidentes (Refs [#115](https://github.com/ApenasGabs/meuestoque/issues/115)) ([f31308f](https://github.com/ApenasGabs/meuestoque/commit/f31308ff82e73c58f56ed46233ed206a441cd5de))
* **prototipo:** protótipo Penpot Antes -> Depois de Perdas e Incidentes em Massa (Refs [#115](https://github.com/ApenasGabs/meuestoque/issues/115)) ([9b8ac26](https://github.com/ApenasGabs/meuestoque/commit/9b8ac2681669d55d09891db170af8c402fac1e32))

## [1.40.0](https://github.com/ApenasGabs/meuestoque/compare/v1.39.0...v1.40.0) (2026-12-22)

### ✨ Features

* ✨ adiciona tabela stock_incidents, RPC rpc_register_stock_loss e domínio (Refs [#115](https://github.com/ApenasGabs/meuestoque/issues/115)) ([2c94540](https://github.com/ApenasGabs/meuestoque/commit/2c94540fea92448c046863dc7a7d3afd65ddac97))
* ✨ expõe tools MCP register_stock_incident, list_stock_incidents e incident_id (Refs [#115](https://github.com/ApenasGabs/meuestoque/issues/115)) ([8cdbd89](https://github.com/ApenasGabs/meuestoque/commit/8cdbd89817ca6c1360856c9ca4eacbd5e92c174a))

### 🐛 Bug Fixes

* 🐛 alinha contrato rpc_register_stock_loss das tools MCP com a main (Refs [#115](https://github.com/ApenasGabs/meuestoque/issues/115)) ([960f4a7](https://github.com/ApenasGabs/meuestoque/commit/960f4a7693bf08dbdee92a5b3b2517da28a20bec))

## [1.39.0](https://github.com/ApenasGabs/meuestoque/compare/v1.38.0...v1.39.0) (2026-12-22)

### ✨ Features

* **db:** add stock_incidents table, loss RPC and domain helpers ([ea91b8f](https://github.com/ApenasGabs/meuestoque/commit/ea91b8fb70c4a2c679160e306bd7fa957b9c24e4))

### 📚 Documentation

* 📚 protótipo Penpot e matriz de cobertura 100% da aba Adega (GH [#112](https://github.com/ApenasGabs/meuestoque/issues/112)) ([88acd21](https://github.com/ApenasGabs/meuestoque/commit/88acd21d12aa91c03ea443aa00ab6b416aa1ea8a))
* 📸 incluir prints Antes e exports Penpot do protótipo Adega (GH [#112](https://github.com/ApenasGabs/meuestoque/issues/112)) ([27959f1](https://github.com/ApenasGabs/meuestoque/commit/27959f19c9aaf08d5f766576c987f73a4a576574))

## [1.38.0](https://github.com/ApenasGabs/meuestoque/compare/v1.37.4...v1.38.0) (2026-12-21)

### ✨ Features

* ✨ clarificar fluxo de entrada (Lista vs. Estoque Direto) nas tools MCP (Refs [#110](https://github.com/ApenasGabs/meuestoque/issues/110)) ([6f8289e](https://github.com/ApenasGabs/meuestoque/commit/6f8289ef0f8ab9da23fd588b6443ca9b0de44568))

## [1.37.4](https://github.com/ApenasGabs/meuestoque/compare/v1.37.3...v1.37.4) (2026-12-21)

### 🐛 Bug Fixes

* 🐛 corrigir constraints de stock_movements, adicionar logging estruturado e aumentar heap (Refs [#108](https://github.com/ApenasGabs/meuestoque/issues/108)) ([a31acdb](https://github.com/ApenasGabs/meuestoque/commit/a31acdbb19cd128cc7afd3b6b7644da296f689b2))
* 🐛 endereçar apontamentos de code review no logger e servidor (Refs [#108](https://github.com/ApenasGabs/meuestoque/issues/108)) ([50cb920](https://github.com/ApenasGabs/meuestoque/commit/50cb920228eec100f8ae7a2cb8553d0742ae651c))

### 📚 Documentation

* **guide:** 📚 configura agent.config.json e gera guia visual do produto em docs/guide/ (Refs [#106](https://github.com/ApenasGabs/meuestoque/issues/106)) ([16f5ecd](https://github.com/ApenasGabs/meuestoque/commit/16f5ecd7bdbcbec6be4b99e46c4856b2b71458b3))

## [1.37.3](https://github.com/ApenasGabs/meuestoque/compare/v1.37.2...v1.37.3) (2026-12-17)

### 🐛 Bug Fixes

* **e2e:** disambiguate Data de validade textbox locator in auth-and-core-flow spec ([1144061](https://github.com/ApenasGabs/meuestoque/commit/1144061aa765ae466cddb2e0c6bddf2595701186))

## [1.37.2](https://github.com/ApenasGabs/meuestoque/compare/v1.37.1...v1.37.2) (2026-12-17)

### 🐛 Bug Fixes

* **e2e:** use smart-shopping-input testid in auth-and-core-flow spec ([dc46664](https://github.com/ApenasGabs/meuestoque/commit/dc46664b437278f4a39d4f6777206bfd0feb3748))

## [1.37.1](https://github.com/ApenasGabs/meuestoque/compare/v1.37.0...v1.37.1) (2026-12-17)

### 🐛 Bug Fixes

* **mcp:** replace per-request createClient with PostgrestClient to eliminate heap leak ([d4f54fd](https://github.com/ApenasGabs/meuestoque/commit/d4f54fdcd13e7a66d34e76f859ed89831518c24e))
* **test:** replace function expression with class in PostgrestClient mock ([95f45ee](https://github.com/ApenasGabs/meuestoque/commit/95f45eea9797d8a7a2f0664c65c09a946fb5a37b))

### 🧪 Tests

* **e2e:** 🧪 atualiza seletores legados de login e navbar pós-auditoria UX (Refs [#98](https://github.com/ApenasGabs/meuestoque/issues/98)) ([#99](https://github.com/ApenasGabs/meuestoque/issues/99)) ([77edd4d](https://github.com/ApenasGabs/meuestoque/commit/77edd4dfa87d48c7e843dbd3c7da16f855c5ac5c))

### 🧱 CI/CD

* remover workflow de sync no espelho e repassar envs de E2E no release.yml (Refs [#100](https://github.com/ApenasGabs/meuestoque/issues/100)) ([ecb0d8a](https://github.com/ApenasGabs/meuestoque/commit/ecb0d8a57f32746f7d18f1213814c9c6b87b7cc4))

## [1.37.0](https://github.com/ApenasGabs/meuestoque/compare/v1.36.0...v1.37.0) (2026-12-09)

### ✨ Features

* **auth,group,profile:** ✨ auth centralizado com toggle senha, Sair destrutivo e useAppMode (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([ffb62d4](https://github.com/ApenasGabs/meuestoque/commit/ffb62d46abf730362caeaa2e6cd6900ffb728ade))
* **list:** ✨ enxuga acoes do topo, oculta pills vazios e usa icones lineares (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([5982f44](https://github.com/ApenasGabs/meuestoque/commit/5982f4412b43da9fd8605f7a389e524d47985415))

### 🐛 Bug Fixes

* **freezer,history:** 🐛 contraste de Descartar, mt-auto, datas DD/MM/YYYY e edicao colapsavel (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([548fce6](https://github.com/ApenasGabs/meuestoque/commit/548fce6bd15517ad47ba16904568d44b1eb81d68))
* **ux:** 🐛 ajusta respiro de cards, microcopy contextual e alinhamentos finais (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([ecf0b8a](https://github.com/ApenasGabs/meuestoque/commit/ecf0b8aec8d314bed8b833674f26f705b2c01f15))
* **ux:** 🐛 polimento visual, respiro de cards e microcopy contextual (Closes [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([#97](https://github.com/ApenasGabs/meuestoque/issues/97)) ([b77deaa](https://github.com/ApenasGabs/meuestoque/commit/b77deaa2c17a7eafeea0b832b4fb103ea7ad7c3b))

### 🧪 Tests

* **ui:** 🧪 adiciona data-testid nos novos botoes interativos (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([1873f11](https://github.com/ApenasGabs/meuestoque/commit/1873f1153077e91a7139d8e9888a7b870a42b5d5))

## [1.36.0](https://github.com/ApenasGabs/meuestoque/compare/v1.35.2...v1.36.0) (2026-12-09)

### ✨ Features

* **nav:** ✨ bottom bar simetrica, nav desktop no Navbar e touch targets 44px (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([c46ca05](https://github.com/ApenasGabs/meuestoque/commit/c46ca05290afe784f87339aca375b8e413696645))

### 🐛 Bug Fixes

* **theme:** 🐛 unifica DEFAULT_THEME, isola override WCAG e melhora ThemeSelector (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([f7fde73](https://github.com/ApenasGabs/meuestoque/commit/f7fde7340bdbfda492903b3fc6173a312c9ba4bf))
* **ui:** 🐛 temas, contraste WCAG, navegação responsiva e touch targets (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([#96](https://github.com/ApenasGabs/meuestoque/issues/96)) ([6be37ea](https://github.com/ApenasGabs/meuestoque/commit/6be37ea9e89248676eb0a9979f9c6a75c2105100))

### 🧪 Tests

* **theme:** 🧪 cobre busca, agrupamento e fechamento do ThemeSelector (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([1fa1187](https://github.com/ApenasGabs/meuestoque/commit/1fa1187cf9d9721308008e4cea666d8dd058cad7))

## [1.35.2](https://github.com/ApenasGabs/meuestoque/compare/v1.35.1...v1.35.2) (2026-12-09)

### 🐛 Bug Fixes

* 🐛 libera scroll do body ao fechar Modal por ESC ou voltar do Android (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([a820e2d](https://github.com/ApenasGabs/meuestoque/commit/a820e2da3832df6c2e1829c1c8207ffe8a3be21e))
* 🐛 move CSS legado do index.css para [@layer](https://github.com/layer) e remove width 100vw (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([f5ef422](https://github.com/ApenasGabs/meuestoque/commit/f5ef4223858cea85f408f4c5e853810f02566432)), closes [html/body/#root](https://github.com/html/body//issues/root) [#e5e0d8](https://github.com/ApenasGabs/meuestoque/issues/e5e0d8)
* 🐛 safe-area da barra inferior, min-h-screen duplicado e h1 sem estilo (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([14c1d62](https://github.com/ApenasGabs/meuestoque/commit/14c1d625e0485e496a4d039c1a9ebd1d86d47ac8))
* **auth,profile:** 🐛 corrida pos-login, fallback/migration de profiles e changelog seguro (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([7ea4148](https://github.com/ApenasGabs/meuestoque/commit/7ea4148370749ca941120e3cdd1e13d037ef6727))
* **list:** 🐛 parser pt-BR com virgula, quebra do lapis, formatacao BRL e toast compacto (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([36e0ff4](https://github.com/ApenasGabs/meuestoque/commit/36e0ff452758cb5767a62d9f109acbe4697c7998))
* **stock:** 🐛 elimina dupla contagem, corrige barra verde e adiciona filtro Vencendo (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([a46e3b7](https://github.com/ApenasGabs/meuestoque/commit/a46e3b7b8dfce42bb2597697a70bdb08dedda58c))
* **ui:** 🐛 acessibilidade em Drawer/Input/Toast, ref-count scroll lock e Analytics condicional (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([a3df78b](https://github.com/ApenasGabs/meuestoque/commit/a3df78b2691ad574f99f3cd1cf337af7e46ddcd9))
* **ux:** 🐛 fase 2 CSS legado, a11y base e correções P0 (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([#95](https://github.com/ApenasGabs/meuestoque/issues/95)) ([028bca1](https://github.com/ApenasGabs/meuestoque/commit/028bca12b6ec074be2c681678f6891ad7aa03a87))

### 📚 Documentation

* 📚 registra correcoes da Fase 2 da auditoria visual no AI_KNOWLEDGE_BASE (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([b7e9f46](https://github.com/ApenasGabs/meuestoque/commit/b7e9f4609043ff077088443e1f009146b9d30161))

### ♻️ Refactoring

* **ui:** ♻️ atende apontamentos do agent-standards em Modal.test e Drawer (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([09c5683](https://github.com/ApenasGabs/meuestoque/commit/09c568387ec1c4a1fe4dd24473e1fe35abc8f0ab))

### 🧪 Tests

* 🧪 corrige corrida pos-login e seletores desatualizados no e2e autenticado (Refs [#94](https://github.com/ApenasGabs/meuestoque/issues/94)) ([b276945](https://github.com/ApenasGabs/meuestoque/commit/b276945c037d71ee4afc8b14e572d144811f97b0))

## [1.35.1](https://github.com/ApenasGabs/meuestoque/compare/v1.35.0...v1.35.1) (2026-12-08)

### 🐛 Bug Fixes

* **mcp:** hardening consolidado pós-auditoria retroativa (APE-1074) ([#93](https://github.com/ApenasGabs/meuestoque/issues/93)) ([65bc573](https://github.com/ApenasGabs/meuestoque/commit/65bc573184be31aa518d1093749a0f2057571c67))

## [1.35.0](https://github.com/ApenasGabs/meuestoque/compare/v1.34.0...v1.35.0) (2026-12-08)

### ✨ Features

* **mcp:** ✨ suportar perfis sob demanda e structuredContent padronizado (Pacote 3/3) ([#92](https://github.com/ApenasGabs/meuestoque/issues/92)) ([92b5505](https://github.com/ApenasGabs/meuestoque/commit/92b5505f17b7a66a435b66d64aa73e6d10da71d4))

## [1.34.0](https://github.com/ApenasGabs/meuestoque/compare/v1.33.1...v1.34.0) (2026-12-08)

### ✨ Features

* **mcp:** busca, paginação, modo compacto, get_context e list_id na lista vazia (Pacote 2/3) ([#91](https://github.com/ApenasGabs/meuestoque/issues/91)) ([7bc619b](https://github.com/ApenasGabs/meuestoque/commit/7bc619bff54f8f1a246bf00b608c12331008a213))

## [1.33.1](https://github.com/ApenasGabs/meuestoque/compare/v1.33.0...v1.33.1) (2026-12-08)

### 🐛 Bug Fixes

* **mcp:** standardize isError responses, annotations, Zod limits, and dry_run (Pacote 1/3) ([#90](https://github.com/ApenasGabs/meuestoque/issues/90)) ([87c65eb](https://github.com/ApenasGabs/meuestoque/commit/87c65ebebb1f52bb05ff178a714f644e9a1f9031))

## [1.33.0](https://github.com/ApenasGabs/meuestoque/compare/v1.32.3...v1.33.0) (2026-12-08)

### ✨ Features

* **mcp:** adicionar tools MCP para Produtos Congelados (freezer_items) ([#85](https://github.com/ApenasGabs/meuestoque/issues/85)) ([f8cef1a](https://github.com/ApenasGabs/meuestoque/commit/f8cef1a6f8932f79c747c402e13004b2030d729e)), closes [#84](https://github.com/ApenasGabs/meuestoque/issues/84) [#84](https://github.com/ApenasGabs/meuestoque/issues/84) [#84](https://github.com/ApenasGabs/meuestoque/issues/84)

## [1.32.3](https://github.com/ApenasGabs/meuestoque/compare/v1.32.2...v1.32.3) (2026-12-07)

### 🐛 Bug Fixes

* **nfce:** restaurar consulta pública de NFC-e da SEFAZ-SP no servidor Dell ([#80](https://github.com/ApenasGabs/meuestoque/issues/80)) ([42a24b3](https://github.com/ApenasGabs/meuestoque/commit/42a24b3e3c9529b7c42576a3e94aee6652f1b516))

### 🧪 Tests

* **mcp:** 🧪 atender apontamentos do review no PR [#81](https://github.com/ApenasGabs/meuestoque/issues/81) ([#83](https://github.com/ApenasGabs/meuestoque/issues/83)) ([9d26b36](https://github.com/ApenasGabs/meuestoque/commit/9d26b3626be3db0ad299d955853ded704dbbd82c))

## [1.32.2](https://github.com/ApenasGabs/meuestoque/compare/v1.32.1...v1.32.2) (2026-12-07)

### 🐛 Bug Fixes

* 🐛 corrigir queries Supabase (PGRST201 e loja_nome) ([#82](https://github.com/ApenasGabs/meuestoque/issues/82)) ([387416f](https://github.com/ApenasGabs/meuestoque/commit/387416fc79088e4a713090c51e7237d0b561179d))

## [1.32.1](https://github.com/ApenasGabs/meuestoque/compare/v1.32.0...v1.32.1) (2026-12-07)

### 🐛 Bug Fixes

* **mcp:** 🐛 reutilizar client anon Supabase, melhorar log de auth e ajustar limite de RAM ([#81](https://github.com/ApenasGabs/meuestoque/issues/81)) ([9a5c5ae](https://github.com/ApenasGabs/meuestoque/commit/9a5c5ae60719c0708ceef89e5f8e91a1b636cca7))

## [1.32.0](https://github.com/ApenasGabs/meuestoque/compare/v1.31.1...v1.32.0) (2026-12-02)

### ✨ Features

* **freezer:** nova aba de Produtos Congelados e mapeamento completo de conservação a frio ([#76](https://github.com/ApenasGabs/meuestoque/issues/76)) ([6997077](https://github.com/ApenasGabs/meuestoque/commit/6997077acb8ab38971426d298f7efea5f3a75321)), closes [#62](https://github.com/ApenasGabs/meuestoque/issues/62) [#62](https://github.com/ApenasGabs/meuestoque/issues/62) [#62](https://github.com/ApenasGabs/meuestoque/issues/62)

## [1.31.1](https://github.com/ApenasGabs/meuestoque/compare/v1.31.0...v1.31.1) (2026-12-02)

### 🐛 Bug Fixes

* **ci:** corrige falhas pré-existentes de E2E, inspeção de schema e sync do fork na main ([#75](https://github.com/ApenasGabs/meuestoque/issues/75)) ([cd8dd20](https://github.com/ApenasGabs/meuestoque/commit/cd8dd200f533a3117b67fd0087e89a3dafca4e5a))

## [1.31.0](https://github.com/ApenasGabs/meuestoque/compare/v1.30.1...v1.31.0) (2026-12-02)

### ✨ Features

* **price-alarm:** adiciona alarme de preço para itens da lista e estoque ([#74](https://github.com/ApenasGabs/meuestoque/issues/74)) ([bf09d5e](https://github.com/ApenasGabs/meuestoque/commit/bf09d5e2b96b183945de0cf19b126ce032487b59)), closes [#69](https://github.com/ApenasGabs/meuestoque/issues/69) [#69](https://github.com/ApenasGabs/meuestoque/issues/69)

## [1.30.1](https://github.com/ApenasGabs/meuestoque/compare/v1.30.0...v1.30.1) (2026-11-30)

### 🐛 Bug Fixes

* **ci:** corrigir quebras do Release & Deploy no Node 24, SUPABASE_DB_URL e VERCEL_PROJECT_ID ([#73](https://github.com/ApenasGabs/meuestoque/issues/73)) ([6d2de21](https://github.com/ApenasGabs/meuestoque/commit/6d2de217e74eb45bcf8c9815c02ddee34d070ab9))

## [1.30.0](https://github.com/ApenasGabs/meuestoque/compare/v1.29.0...v1.30.0) (2026-11-30)

### ✨ Features

* **arch:** formaliza ADR 0002 de ledger temporal imutável e consulta time-travel get_stock_as_of (Closes [#70](https://github.com/ApenasGabs/meuestoque/issues/70)) ([#72](https://github.com/ApenasGabs/meuestoque/issues/72)) ([3527eb4](https://github.com/ApenasGabs/meuestoque/commit/3527eb4cc567ef89767d6dc0c645f1dcb21c6a59))

### 🧱 CI/CD

* **deploy:** configure automated fork sync and backup Vercel deploy ([5f68fc5](https://github.com/ApenasGabs/meuestoque/commit/5f68fc5d05fa8cc80984df463d1fa74e7e5acb9a))

## [1.29.0](https://github.com/ApenasGabs/meuestoque/compare/v1.28.0...v1.29.0) (2026-11-13)

### ✨ Features

* **infra:** servidor HTTP unificado e containerização para Homelab (ZimaOS) ([#67](https://github.com/ApenasGabs/meuestoque/issues/67)) ([4508032](https://github.com/ApenasGabs/meuestoque/commit/4508032a2442f2ef7d84ff1ef9806cc4c4009860)), closes [#66](https://github.com/ApenasGabs/meuestoque/issues/66) [#66](https://github.com/ApenasGabs/meuestoque/issues/66)

## [1.28.0](https://github.com/ApenasGabs/meuestoque/compare/v1.27.0...v1.28.0) (2026-11-10)

### ✨ Features

* ✨ refinar livro-razão MCP com descarte sem inflar consumo e correções auditadas (Refs [#64](https://github.com/ApenasGabs/meuestoque/issues/64)) ([649c41f](https://github.com/ApenasGabs/meuestoque/commit/649c41ffa7075c2bf436176b12740412e36fc0f2))
* **mcp:** ✨ aprimorar triagem de validade, histórico de compras, consumo em lote e validade relativa (Refs [#68](https://github.com/ApenasGabs/meuestoque/issues/68)) ([5a5f0af](https://github.com/ApenasGabs/meuestoque/commit/5a5f0af830addaf9fcd5aba33ec08d9495aab2a1))
* **mcp:** expand stock tools and add friendly group resolution ([#64](https://github.com/ApenasGabs/meuestoque/issues/64)) ([49560cc](https://github.com/ApenasGabs/meuestoque/commit/49560cc6d7eb7b884f88c58d65a05ae3f35fea54))

### 🐛 Bug Fixes

* **mcp:** 🐛 resolver apontamentos do Surmado Code Review no PR [#71](https://github.com/ApenasGabs/meuestoque/issues/71) (Refs [#68](https://github.com/ApenasGabs/meuestoque/issues/68)) ([59d8f75](https://github.com/ApenasGabs/meuestoque/commit/59d8f75db4b8d492d92234c5ea0591ac1d5ac6a6))

## [1.27.0](https://github.com/ApenasGabs/meuestoque/compare/v1.26.6...v1.27.0) (2026-11-05)

### ✨ Features

* **mcp:** adicionar tool update_stock_item_validity no estoque (Fixes [#61](https://github.com/ApenasGabs/meuestoque/issues/61)) ([c70e73f](https://github.com/ApenasGabs/meuestoque/commit/c70e73f7f1b57ea3edf31128582dd62c44af6bf6))

## [1.26.6](https://github.com/ApenasGabs/meuestoque/compare/v1.26.5...v1.26.6) (2026-11-01)

### ♻️ Refactoring

* **tests:** remover CategorySection.test.tsx acoplado a classes de layout (Refs [#55](https://github.com/ApenasGabs/meuestoque/issues/55)) ([0eed7c7](https://github.com/ApenasGabs/meuestoque/commit/0eed7c7cd14043a2d4f05ea73ee0646cc6394303))

## [1.26.5](https://github.com/ApenasGabs/meuestoque/compare/v1.26.4...v1.26.5) (2026-10-31)

### 🐛 Bug Fixes

* **mcp:** 🐛 melhorar mensagens de erro e detalhamento nas tools MCP (Refs [#58](https://github.com/ApenasGabs/meuestoque/issues/58)) ([1839a34](https://github.com/ApenasGabs/meuestoque/commit/1839a349963a4cd563d4f911e76dd7ea25201cdb))

## [1.26.4](https://github.com/ApenasGabs/meuestoque/compare/v1.26.3...v1.26.4) (2026-10-30)

### 🐛 Bug Fixes

* **mcp:** 🐛 alinhar parâmetros de consume_stock_fifo na tool consume_stock_item (Refs [#56](https://github.com/ApenasGabs/meuestoque/issues/56)) ([c0628dc](https://github.com/ApenasGabs/meuestoque/commit/c0628dce1b37c064d976ea8d6d42077e457eefa8))

## [1.26.3](https://github.com/ApenasGabs/meuestoque/compare/v1.26.2...v1.26.3) (2026-10-29)

### 🐛 Bug Fixes

* **ux:** 🐛 resolver conflitos com main e manter layout responsivo (Refs [#46](https://github.com/ApenasGabs/meuestoque/issues/46)) ([77e39c6](https://github.com/ApenasGabs/meuestoque/commit/77e39c6e4eb32d37ba903b0afa5bf01117c2f9dd))
* **ux:** implementar grid responsivo e max-width para Tablet e Desktop (Closes [#46](https://github.com/ApenasGabs/meuestoque/issues/46)) ([8a76e5d](https://github.com/ApenasGabs/meuestoque/commit/8a76e5de7e86e308be38e2250ab382c8d6db9129))

### 🧪 Tests

* **inventory:** validar comportamento de CategorySection, StockView e ShoppingListView sem acoplamento a classes CSS ([6f2cf62](https://github.com/ApenasGabs/meuestoque/commit/6f2cf62d8ff598f4fa158d6ceab8065bbfe6fcb2))

## [1.26.2](https://github.com/ApenasGabs/meuestoque/compare/v1.26.1...v1.26.2) (2026-10-28)

### 🐛 Bug Fixes

* **ux:** corrigir contraste WCAG AA em badges, itens riscados e metadados de validade/FIFO (Refs [#47](https://github.com/ApenasGabs/meuestoque/issues/47)) ([#53](https://github.com/ApenasGabs/meuestoque/issues/53)) ([850b6b4](https://github.com/ApenasGabs/meuestoque/commit/850b6b44d187460d6f9d5cfae8b729a27ee881ad))
* **ux:** evitar sobreposição de botões flutuantes sobre os cards finais (Refs [#48](https://github.com/ApenasGabs/meuestoque/issues/48)) ([9a959dd](https://github.com/ApenasGabs/meuestoque/commit/9a959dd3074cfe8539e820fb0f86d923c8dc0a74))

### 🧪 Tests

* **ux:** refatorar testes da lista e estoque para validar comportamento observável (Refs [#48](https://github.com/ApenasGabs/meuestoque/issues/48)) ([28650c6](https://github.com/ApenasGabs/meuestoque/commit/28650c641c3fd0c71bb370d99f2fc049f82121dc))

## [1.26.1](https://github.com/ApenasGabs/meuestoque/compare/v1.26.0...v1.26.1) (2026-10-28)

### 🐛 Bug Fixes

* 🐛 atender apontamentos de code review do scanner e importação de NFC-e (Refs [#42](https://github.com/ApenasGabs/meuestoque/issues/42)) ([#51](https://github.com/ApenasGabs/meuestoque/issues/51)) ([e73c579](https://github.com/ApenasGabs/meuestoque/commit/e73c579d261339d9992a415ce248467b2dc8385a))
* **ux:** adequa touch targets >=44px e visibilidade de controles mobile (refs [#45](https://github.com/ApenasGabs/meuestoque/issues/45)) ([#50](https://github.com/ApenasGabs/meuestoque/issues/50)) ([0fce23f](https://github.com/ApenasGabs/meuestoque/commit/0fce23f920019cdcff1b73dd73f6e500a7c06eb2))
* **ux:** corrigir sobreposição do percentual sobre o botão Consumir no ProductCard ([#49](https://github.com/ApenasGabs/meuestoque/issues/49)) ([b52ce3f](https://github.com/ApenasGabs/meuestoque/commit/b52ce3fb6c96e907bc95526784d57450ba5aedbe)), closes [#44](https://github.com/ApenasGabs/meuestoque/issues/44) [#44](https://github.com/ApenasGabs/meuestoque/issues/44)

## [1.26.0](https://github.com/ApenasGabs/meuestoque/compare/v1.25.0...v1.26.0) (2026-10-28)

### ✨ Features

* ✨ importar NFC-e via QR Code para preencher e finalizar lista (Refs [#42](https://github.com/ApenasGabs/meuestoque/issues/42)) ([cf071d5](https://github.com/ApenasGabs/meuestoque/commit/cf071d575ddcdeae94ec1fbf7b83cb2e8772ba1f))

### 🐛 Bug Fixes

* 🐛 aplica itens da NFC-e na lista ativa antes de finalizar e registra histórico de preços ([cea6471](https://github.com/ApenasGabs/meuestoque/commit/cea64710706cd62a00c2fef979e10fef4df243a1))

## [1.25.0](https://github.com/ApenasGabs/meuestoque/compare/v1.24.0...v1.25.0) (2026-10-26)

### ✨ Features

* ✨ implementar suporte a OAuth 2.1 para Claude Web e conectores remotos MCP (Refs [#40](https://github.com/ApenasGabs/meuestoque/issues/40)) ([5ebf52d](https://github.com/ApenasGabs/meuestoque/commit/5ebf52d30d4f5fd3d0a424620aba967e3b106edc))

### ♻️ Refactoring

* ♻️ atender apontamentos de segurança, arrow functions e lazy loading do code review (Refs [#40](https://github.com/ApenasGabs/meuestoque/issues/40)) ([b9a339b](https://github.com/ApenasGabs/meuestoque/commit/b9a339b7cf3f7692d0b97bd321d8caf3e4f8efdd))

## [1.24.0](https://github.com/ApenasGabs/meuestoque/compare/v1.23.0...v1.24.0) (2026-10-18)

### ✨ Features

* ✨ implementa autenticação persistente para o servidor MCP via Personal Access Tokens ([#38](https://github.com/ApenasGabs/meuestoque/issues/38)) ([7fd646a](https://github.com/ApenasGabs/meuestoque/commit/7fd646ab2cd0207ba4d848b4f9f20e41cf17d54c)), closes [#36](https://github.com/ApenasGabs/meuestoque/issues/36) [#39](https://github.com/ApenasGabs/meuestoque/issues/39) [#36](https://github.com/ApenasGabs/meuestoque/issues/36)

## [1.23.0](https://github.com/ApenasGabs/meuestoque/compare/v1.22.3...v1.23.0) (2026-10-15)

### ✨ Features

* ✨ permite editar nome do item na lista de compras ([#37](https://github.com/ApenasGabs/meuestoque/issues/37)) ([07b8384](https://github.com/ApenasGabs/meuestoque/commit/07b838432b5d9d265ca96037a5e6c52a15c6d80a))

## [1.22.3](https://github.com/ApenasGabs/meuestoque/compare/v1.22.2...v1.22.3) (2026-09-14)

### 🐛 Bug Fixes

* 🐛 resolve extra.http.authInfo context no handler das tools do MCP ([f2479dd](https://github.com/ApenasGabs/meuestoque/commit/f2479ddfe5ee41063f22aac700dfa8bc735e70e2))

## [1.22.2](https://github.com/ApenasGabs/meuestoque/compare/v1.22.1...v1.22.2) (2026-09-14)

### 🐛 Bug Fixes

* 🐛 corrige assinatura do registerTool embutindo inputSchema no config ([e469fa1](https://github.com/ApenasGabs/meuestoque/commit/e469fa1f00fa4a5a0ff0bf8c41beea0a4bb4f22b))

## [1.22.1](https://github.com/ApenasGabs/meuestoque/compare/v1.22.0...v1.22.1) (2026-09-14)

### 🐛 Bug Fixes

* 🐛 define runtime edge no endpoint MCP para compatibilidade Web Request ([a33d447](https://github.com/ApenasGabs/meuestoque/commit/a33d4478d08ed50ee9df7618257e4063a90fceab))
* 🐛 resolve bug crítico de injeção de autenticação via req.auth no endpoint MCP ([cd32f1b](https://github.com/ApenasGabs/meuestoque/commit/cd32f1be64665d75828de8b2e67efbf7cb442bd3))

## [1.22.0](https://github.com/ApenasGabs/meuestoque/compare/v1.21.0...v1.22.0) (2026-09-14)

### ✨ Features

* 🚀 adiciona bulk_add_items_to_list e corrige schemas Zod do MCP ([a1ab130](https://github.com/ApenasGabs/meuestoque/commit/a1ab1308f78290b9a16233527ccb91a72e148a86))

### 🐛 Bug Fixes

* 🐛 usa export default handler para Vercel Serverless Function ([5861fae](https://github.com/ApenasGabs/meuestoque/commit/5861fae237cbd11990c4d2d6a8292952047e1563))

## [1.21.0](https://github.com/ApenasGabs/meuestoque/compare/v1.20.0...v1.21.0) (2026-09-14)

### ✨ Features

* ✨ adiciona servidor MCP serverless e token de integração IA no perfil ([38811ca](https://github.com/ApenasGabs/meuestoque/commit/38811cad82ed431e69d0f4422b8d61b4cb24a291))
* ✨ adiciona url dinâmica (meuestoque vs nossoestoque) para config MCP ([4ee73cd](https://github.com/ApenasGabs/meuestoque/commit/4ee73cd65a265013f8504103106a05b8ee3391f6))

### 🐛 Bug Fixes

* 🐛 corrige cálculo do total da lista ao aplicar cotação do Tenda ([2dea2b3](https://github.com/ApenasGabs/meuestoque/commit/2dea2b3baee183b16efd922cf3d9c389344b0484))
* 🐛 remove lockfiles conflituosos e adiciona peer dependency do MCP ([4f0225b](https://github.com/ApenasGabs/meuestoque/commit/4f0225b8fcfde40d4659807a80d06babbf0703fe))

### 🔧 Chores

* 🔧  correcoes baseado no code review ([f0a0dd1](https://github.com/ApenasGabs/meuestoque/commit/f0a0dd1b2fa528e5a7f6eb1279bbc3cab2f199b6))
* 🔧 adiciona .npmrc com legacy-peer-deps para ignorar conflito do tailwind v4 ([5d4d5bb](https://github.com/ApenasGabs/meuestoque/commit/5d4d5bb072892b405d23d65ae520da12195d7f09))

## [1.20.0](https://github.com/ApenasGabs/meuestoque/compare/v1.19.0...v1.20.0) (2026-09-14)

### ✨ Features

* ✨ implementa dicionário global de marcas e histórico de preços ([247efe9](https://github.com/ApenasGabs/meuestoque/commit/247efe91bb04db683afd656e35c4b862fbb8922b))
* enhance product dictionary synchronization and expand derivative words for improved semantic matching ([371a56a](https://github.com/ApenasGabs/meuestoque/commit/371a56a7ea827a48d316d550f0622cd463f57723))

### 🐛 Bug Fixes

* 🐛 remove arrays de dependencias duplicados no useCallback do TendaPriceDrawer ([466b74d](https://github.com/ApenasGabs/meuestoque/commit/466b74d20676d84df5fbf646a7e81c0c7c80c68c))

### 🧪 Tests

* 🧪 adiciona testes de bootstrap de sessao e palavras derivadas do tenda ([e0848bd](https://github.com/ApenasGabs/meuestoque/commit/e0848bd7fd20d6ac2712aa80e27bf64d88818bd9))

## [1.19.0](https://github.com/ApenasGabs/meuestoque/compare/v1.18.0...v1.19.0) (2026-09-13)

### ✨ Features

* **brands:** persist brand and base product and sync brand dictionary with supabase ([3217ad0](https://github.com/ApenasGabs/meuestoque/commit/3217ad0072b2871465abd0a2bad4b80185d50214))
* **tenda-drawer:** add product thumbnails and dynamic card update on brand swap ([d3fc7e1](https://github.com/ApenasGabs/meuestoque/commit/d3fc7e1f3287743d168304479ba64ad1f3e8aa3f))
* **tenda-drawer:** update item name and brand in shopping list when swapping brand ([373c105](https://github.com/ApenasGabs/meuestoque/commit/373c1052bddb4e1ca947c8a2c4e644c41a19d43d))

### 🐛 Bug Fixes

* **brands:** batch brand discovery with upsert ignoreDuplicates to eliminate 409 spam ([d298993](https://github.com/ApenasGabs/meuestoque/commit/d2989939f1778d490ab4d22374eb000a7ef2fccb))
* **brands:** resolve duplicate statements, add JSDoc, error logging and duplication tests ([17a874c](https://github.com/ApenasGabs/meuestoque/commit/17a874cfccd7fb1dd60884d84bc22c42730d0bf6))
* **build:** resolve duplicate statements in webData, barcodeService and brandDictionaryService ([2083c21](https://github.com/ApenasGabs/meuestoque/commit/2083c215a659202a0996a08aaff46471dc1fd2a7))

## [1.18.0](https://github.com/ApenasGabs/meuestoque/compare/v1.17.1...v1.18.0) (2026-09-13)

### ✨ Features

* ✨ adiciona cotação de preços e ofertas do Tenda Atacado na lista de compras ([ca25b3d](https://github.com/ApenasGabs/meuestoque/commit/ca25b3df1babe9cdb96db283c6ee73dc5ab0d7fb))
* **tenda:** adiciona cache local e edge com expiracao a meia-noite e opcao de recotar ([ed08f96](https://github.com/ApenasGabs/meuestoque/commit/ed08f968933e9d17af2d993b3ca661604fffd0cd))
* **tenda:** implement brand dictionary and cheaper alternatives comparison ([ad98152](https://github.com/ApenasGabs/meuestoque/commit/ad98152bf0d63ad7d7d6df619021fedb54f8a796))

### 🐛 Bug Fixes

* **tenda:** previne loop de requisicoes, adiciona throttling e corrige proxy vite ([a4286e4](https://github.com/ApenasGabs/meuestoque/commit/a4286e40a72466fe65e5bec885a90bf55d563d1a))
* **tenda:** valida relevancia semantica de produtos e ajusta cache ate meia-noite ([614c6de](https://github.com/ApenasGabs/meuestoque/commit/614c6de23c30d52be9104e7d5b3b0e1553039f21))
* **vercel:** configura rewrite para edge function api/tenda e exclui api do fallback spa ([223d54f](https://github.com/ApenasGabs/meuestoque/commit/223d54fb85c3f9da14772210f7a7cbff487c1c8a))

## [1.17.1](https://github.com/ApenasGabs/meuestoque/compare/v1.17.0...v1.17.1) (2026-06-03)

### 🐛 Bug Fixes

* :wrench: ajusta comportamentos da UI na lista de compras para melhor responsividade e usabilidade ([3c05087](https://github.com/ApenasGabs/meuestoque/commit/3c05087b20376a3c4d65792dadd17aeecdb7eae9))

## [1.17.0](https://github.com/ApenasGabs/meuestoque/compare/v1.16.0...v1.17.0) (2026-05-31)

### ✨ Features

* ✨ adiciona suporte a unidades de compra e rendimento por embalagem na lista de compras ([286724c](https://github.com/ApenasGabs/meuestoque/commit/286724c7b65396c9095b2f676cfac013eb6d0862))

## [1.16.0](https://github.com/ApenasGabs/meuestoque/compare/v1.15.6...v1.16.0) (2026-05-30)

### ✨ Features

* ✨ adiciona coluna ean ao product_catalog (barcode-scanner v2) ([b02481d](https://github.com/ApenasGabs/meuestoque/commit/b02481d060fbc156f4e155adb6940c9b071fb692))
* ✨ aprimora UX do scanner com zoom digital, fallback manual e melhorias de UI ([44703ff](https://github.com/ApenasGabs/meuestoque/commit/44703ffcbe91ff1a323923c1e11ed170892c8e8f))
* ✨ aprimora UX do scanner com zoom digital, fallback manual e melhorias de UI ([35f8741](https://github.com/ApenasGabs/meuestoque/commit/35f874118833a378b1a50af80541b977f1697e38))
* ✨ implementa leitor de código de barras v2 com fallback progressivo ([581a717](https://github.com/ApenasGabs/meuestoque/commit/581a717a1508d165b1ff36b12ac319027bee0317))
* add Supabase Postgres best practices documentation and project standards guide ([fa96722](https://github.com/ApenasGabs/meuestoque/commit/fa96722def94e77c73cd463fc7ba4872ad1976a7))

### ♻️ Refactoring

* ♻️ eleva estado do smartInput e remove bypasses do linter ([93723df](https://github.com/ApenasGabs/meuestoque/commit/93723dfa73bebd507ee72e99d4cc52b91306498e))

## [1.15.6](https://github.com/ApenasGabs/meuestoque/compare/v1.15.5...v1.15.6) (2026-05-24)

### 🐛 Bug Fixes

* 🐛 injeta secrets diretamente no .env.production.local da vercel ([d7d46e2](https://github.com/ApenasGabs/meuestoque/commit/d7d46e2172b71513833fcb9c37345a1d403d12ec))

## [1.15.5](https://github.com/ApenasGabs/meuestoque/compare/v1.15.4...v1.15.5) (2026-05-24)

### 🐛 Bug Fixes

* 🐛 aprimora injeção de variáveis via eof no vercel e e2e ([141bc67](https://github.com/ApenasGabs/meuestoque/commit/141bc67b87106aa6029ec5e2369a79cd06092637))
* 🐛 atualiza deploy da vercel para gerar env com github secrets ([354d553](https://github.com/ApenasGabs/meuestoque/commit/354d553a1f2d4627b2df89fbd03d817cccfd9c5c))

## [1.15.4](https://github.com/ApenasGabs/meuestoque/compare/v1.15.3...v1.15.4) (2026-05-24)

### 🐛 Bug Fixes

* 🐛 copia variáveis da Vercel para .env.production no deploy ([0a69e77](https://github.com/ApenasGabs/meuestoque/commit/0a69e7758cb4cc907d737f6fd801b5d422c1e819))

## [1.15.3](https://github.com/ApenasGabs/meuestoque/compare/v1.15.2...v1.15.3) (2026-05-24)

### 🐛 Bug Fixes

* 🐛 resolve race condition na atualização do estoque e corrige consumo de itens sem lote ([587bc21](https://github.com/ApenasGabs/meuestoque/commit/587bc2198751cfa1c165539c62f89f37901f5a2b))

### 🔧 Chores

* :wrench: refatorado baseado no code review ([9f9c170](https://github.com/ApenasGabs/meuestoque/commit/9f9c1703e35d9309102003599ec4d42f48df2506))

## [1.15.2](https://github.com/ApenasGabs/meuestoque/compare/v1.15.1...v1.15.2) (2026-05-13)

### 🐛 Bug Fixes

* 🐛 garante inicialização robusta do Supabase e trata env vars vazias ([f9e9264](https://github.com/ApenasGabs/meuestoque/commit/f9e92641ce33ed22d71494e4a96d0f9b1ad7b9b5))

### 🔧 Chores

* 🔧 ignora pasta scratch e arruma parâmetro não utilizado no e2e ([5290e01](https://github.com/ApenasGabs/meuestoque/commit/5290e01eb9a78824baa151988ce17bad51702f90))

## [1.15.1](https://github.com/ApenasGabs/meuestoque/compare/v1.15.0...v1.15.1) (2026-05-11)

### 📚 Documentation

* ✨ adiciona documento de normas de engenharia do projeto ([81c144e](https://github.com/ApenasGabs/meuestoque/commit/81c144e9a6e033a0008fbea014b4155e8d1aa75f))

### ♻️ Refactoring

* ♻️ melhora o hook useAppTitleSync e isola estado em testes do useAppMode ([f3d83d4](https://github.com/ApenasGabs/meuestoque/commit/f3d83d4839be2f10c51108d30171f9e8f5cdec7d))
* ♻️ remove domain redirection logic and keep dynamic application titles ([e4126e7](https://github.com/ApenasGabs/meuestoque/commit/e4126e7b57ad7e6ce42784bca05b8a7ba75a9995))
* ♻️ remove domain sync logic, rename hook to useAppTitleSync and add unit tests ([7ffa129](https://github.com/ApenasGabs/meuestoque/commit/7ffa1299449c8bcf700c3200c40fc6fae679aaeb))

## [1.15.0](https://github.com/ApenasGabs/meuestoque/compare/v1.14.0...v1.15.0) (2026-05-05)

### ✨ Features

* :test_tube: implement E2E testing framework with page object models and core user flows ([c414735](https://github.com/ApenasGabs/meuestoque/commit/c414735561f683a4fa0ec0d720e3cd60b6baa2eb))
* **e2e:** :sparkles: :test_tube: implement new functional architecture for E2E tests ([02cab2c](https://github.com/ApenasGabs/meuestoque/commit/02cab2c18c8cc8758c5552e9470e9148336b140d))
* implement E2E authentication and group management test suites with Playwright setup ([0ed0d7c](https://github.com/ApenasGabs/meuestoque/commit/0ed0d7c4c309e919b35d790ac138295dbe77a543))

### 🐛 Bug Fixes

* 🐛 corrige error handling e cleanup nos testes E2E ([5c2007e](https://github.com/ApenasGabs/meuestoque/commit/5c2007e2ef6763b4d538247709596ff34c0c3b6b))

### ♻️ Refactoring

* ♻️ arruma validações, delegamentos e lazy load sugeridos no E2E ([1242654](https://github.com/ApenasGabs/meuestoque/commit/1242654dc85dc4976fc8cf09420f3afd656da8f0))
* update seedListWithItems to reuse existing shopping lists and improve group member insertion error handling ([d2a520a](https://github.com/ApenasGabs/meuestoque/commit/d2a520aabb73630bf6928f4db98822cf65a10c3a))

### 🧪 Tests

* :wrench: standardize E2E selectors using data-testid attributes and update test helpers ([b24c388](https://github.com/ApenasGabs/meuestoque/commit/b24c388b2961785611858bfb5c5419c4aaeb6c2e))

## [1.14.0](https://github.com/ApenasGabs/meuestoque/compare/v1.13.1...v1.14.0) (2026-05-05)

### ✨ Features

* add manual workflow trigger with force deploy option to CI/CD pipeline ([e6362e3](https://github.com/ApenasGabs/meuestoque/commit/e6362e397e307ece33f59a9c50c853c40ecef482))

## [1.13.1](https://github.com/ApenasGabs/meuestoque/compare/v1.13.0...v1.13.1) (2026-05-05)

### 🐛 Bug Fixes

* 🐛 standardize log step names in release workflow ([d361160](https://github.com/ApenasGabs/meuestoque/commit/d361160f5cef65f9c71ad434188e45129ac32143))

### ♻️ Refactoring

* :wrench: restructure CI/CD pipeline to use semantic-release with parallelized deployment and testing jobs ([5a5c6b4](https://github.com/ApenasGabs/meuestoque/commit/5a5c6b4f223abdc59ad7a0ba24069922dbaccc8d))

## [1.13.0](https://github.com/ApenasGabs/meuestoque/compare/v1.12.0...v1.13.0) (2026-05-05)

### ✨ Features

* ✨ adiciona exclusão em massa na barra de operações do estoque ([7547783](https://github.com/ApenasGabs/meuestoque/commit/7547783db143e2411e502c0c01933ab97fa606d8))
* ✨ adiciona exclusão em massa na lista de compras ([28277fc](https://github.com/ApenasGabs/meuestoque/commit/28277fca3458fee37cc34a96f8f2330d0bc455bd))
* add ability to update units directly in shopping list items ([4297d34](https://github.com/ApenasGabs/meuestoque/commit/4297d34aa435b9df2b51a2342d79554d35cf221d))

### 🐛 Bug Fixes

* :wrench: refactor based on code review ([5a7bac8](https://github.com/ApenasGabs/meuestoque/commit/5a7bac8b36cc9bd9c12c248194ac20122f12e6a2))
* 🐛 melhora lógica de backfill do dono do grupo ([c13fe7f](https://github.com/ApenasGabs/meuestoque/commit/c13fe7f8572ea85d3d4fc85e71b41d4787cc5c00))
* 🐛 oculta excluir grupo para não-donos e valida deleção no banco ([be637f9](https://github.com/ApenasGabs/meuestoque/commit/be637f9b49f11725540a2150f1bf808b34acb073))

### 👌 Styles

* 💄 move porcentagem de estoque para frente da barra de progresso ([be8cf18](https://github.com/ApenasGabs/meuestoque/commit/be8cf18645f50b70f565fef3f5f84e52cd3f2231))

## [1.12.0](https://github.com/ApenasGabs/meuestoque/compare/v1.11.0...v1.12.0) (2026-05-03)

### ✨ Features

* :wrench: Implement expiration date bulk actions and related API updates ([857d776](https://github.com/ApenasGabs/meuestoque/commit/857d7761cc7963158c51efaa403cd41ef5d5e487))

### 🐛 Bug Fixes

* 🐛 Add null guard for validity date in bulk update function ([eec39bd](https://github.com/ApenasGabs/meuestoque/commit/eec39bd8a0481aeb72c93a2a350ab0458d176f17))
* 🐛 Remove unnecessary null guard for validity date in bulk expiration migration ([4ebffe2](https://github.com/ApenasGabs/meuestoque/commit/4ebffe2e95e9e1e32662e6567d61c4c8edb24175))

### ♻️ Refactoring

* :broom: consolidate multiple historical migrations into a single initial schema definition ([de04dc7](https://github.com/ApenasGabs/meuestoque/commit/de04dc7b2eedcbf9ecee17a0887e302afb21b1a7))

## [1.11.0](https://github.com/ApenasGabs/meuestoque/compare/v1.10.0...v1.11.0) (2026-05-03)

### ✨ Features

* **migrations:** add baseline migrations for core tables, rate limits, group RPCs, stock sync triggers, FIFO consumption, and cleanup tasks ([fd51fd6](https://github.com/ApenasGabs/meuestoque/commit/fd51fd6255bae9425bc8c249fa122055a78a7672))

### 🐛 Bug Fixes

* 🐛 arruma erros de JSX e limpa lints de tipagem e hooks ([7fef6d8](https://github.com/ApenasGabs/meuestoque/commit/7fef6d8b07e1336be4869e7615e16f4daba9e1a6))
* 🐛 update Card component props and enhance type definitions for better flexibility ([2072353](https://github.com/ApenasGabs/meuestoque/commit/2072353d27d9bf6d8f4923ba21e93ac26ad81efc))

### 📚 Documentation

* :books: adiciona auditoria de código e pre-checks para migrations de 20260502 ([6e2d5b8](https://github.com/ApenasGabs/meuestoque/commit/6e2d5b87b6901f3c8a322cd12d291cc717a18c1d))
* :books: atualiza mapa do banco com detalhes de reconciliação e limpeza de campos legados ([b30509b](https://github.com/ApenasGabs/meuestoque/commit/b30509b060dd9213d3a2d89ac8167e169113a407))
* atualiza mapa do banco com inspeção real e drift de migrations ([82fa2f4](https://github.com/ApenasGabs/meuestoque/commit/82fa2f44108769069c712001b43696cc9139bb3f))
* reestrutura documentação e adiciona ADRs, glossário e contratos de RPC ([85be7d8](https://github.com/ApenasGabs/meuestoque/commit/85be7d891b06b027d747c04d57c65f684b4e731d))

### 🔧 Chores

* **release:** 1.10.0 [skip ci] ([3f47899](https://github.com/ApenasGabs/meuestoque/commit/3f478991f758783c368b1f30c66c0e540369e035))

## [1.10.0](https://github.com/ApenasGabs/meuestoque/compare/v1.9.0...v1.10.0) (2026-05-02)

### ✨ Features

* :sparkles: implement bulk expiration management, non-perishable item support, and database schema updates for inventory tracking. ([bf0ccf7](https://github.com/ApenasGabs/meuestoque/commit/bf0ccf7b5c1e84b56df218331f24fa6656211ff0))
* add shopping list bulk action bar and non-perishable undo ([9d0575e](https://github.com/ApenasGabs/meuestoque/commit/9d0575e34e38a6956d270d1b4d964cb814e4c97f))
* address remaining spec gaps for bulk expiration ([e6279b5](https://github.com/ApenasGabs/meuestoque/commit/e6279b5e681446921ae8330a53e0ee8fe79c5608))

### 🐛 Bug Fixes

* corrige bugs bloqueadores e melhorias no bulk expiration ([d070189](https://github.com/ApenasGabs/meuestoque/commit/d070189956a1518e66c5481f6a2b6189f14ece86))

## [1.9.0](https://github.com/ApenasGabs/meuestoque/compare/v1.8.0...v1.9.0) (2026-05-01)

### ✨ Features

* :sparkles: add .codelinterrules file with initial rules and guidelines ([e6b3600](https://github.com/ApenasGabs/meuestoque/commit/e6b3600a6d3a2008373f27213d04e9fe13a7248f))

### 🐛 Bug Fixes

* :bug: correct file name in .clinerules for codelinter reference ([462633c](https://github.com/ApenasGabs/meuestoque/commit/462633c2b852263c110b23979a6691a3a8669115))

### 🔧 Chores

* :books: add .clinerules configuration for standardized agent behavior ([260cc88](https://github.com/ApenasGabs/meuestoque/commit/260cc8828c4cedcf0368d88a972492e254fdfd43))
* :books: format .codelinterrules for consistency and clarity ([68bc9d1](https://github.com/ApenasGabs/meuestoque/commit/68bc9d160ecec47db7f60d8fe7a36d52c027a2aa))

## [1.8.0](https://github.com/ApenasGabs/meuestoque/compare/v1.7.0...v1.8.0) (2026-04-26)

### ✨ Features

* :sparkles: enhance Vercel deployment step with logging and environment variable usage ([f62ebc5](https://github.com/ApenasGabs/meuestoque/commit/f62ebc5a70177ca95fcb2e30154970526f763cc1))

## [1.7.0](https://github.com/ApenasGabs/meuestoque/compare/v1.6.1...v1.7.0) (2026-04-26)

### ✨ Features

* :boom:  enhance stock item details with batch cost analysis, pack size conversions, and inventory auto-consumption configuration. ([83bf2eb](https://github.com/ApenasGabs/meuestoque/commit/83bf2eb42f3cde1f5130bb9dda723e3651687182))

### 📚 Documentation

* :books: standardize component JSDoc comments, update project documentation, and add comprehensive QA test assets. ([184dd5c](https://github.com/ApenasGabs/meuestoque/commit/184dd5cec86cdb94218915ea89c3dbee73a87aae))

## [1.6.1](https://github.com/ApenasGabs/meuestoque/compare/v1.6.0...v1.6.1) (2026-04-24)

### ♻️ Refactoring

* :broom: migrate and consolidate stock inventory components, update domain logic, and clean up project documentation ([2ba6967](https://github.com/ApenasGabs/meuestoque/commit/2ba69672d516697c71b8662e86020f6fd10e2ad5))

## [1.6.0](https://github.com/ApenasGabs/meuestoque/compare/v1.5.0...v1.6.0) (2026-04-24)

### ✨ Features

* :wrench: refactor product cards for improved UI, add unit select input, include shopping list totals ([c971774](https://github.com/ApenasGabs/meuestoque/commit/c971774e1a4f579f72353c781207ff5a91dc8c57))

### 🧱 CI/CD

* :wrench: trigger vercel deploy via webhook after semantic-release ([3a0d2bd](https://github.com/ApenasGabs/meuestoque/commit/3a0d2bd062fc73958f5bffc15d7be647821c744e))

## [1.5.0](https://github.com/ApenasGabs/meuestoque/compare/v1.4.0...v1.5.0) (2026-04-24)

### ✨ Features

* :sparkles: rebrand application as Meu Estoque, implement login redirect, and integrate Vercel Analytics ([ba5f115](https://github.com/ApenasGabs/meuestoque/commit/ba5f115491838a32ca93099f7d331f7222a9f049))

### 🐛 Bug Fixes

* :wrench:  Vercel deployment configuration, add analytics, and update app branding and routing logic ([4373eef](https://github.com/ApenasGabs/meuestoque/commit/4373eef6e2d84358c45039cdd2dfdfe03f4a7980))

### ♻️ Refactoring

* :broom: replace legacy documentation with organized AI knowledge base and add database migration scripts for shopping list finalization. ([471d3b7](https://github.com/ApenasGabs/meuestoque/commit/471d3b75622d894193ad6abe4a54ab9b8801abad))

## [1.4.0](https://github.com/ApenasGabs/meuestoque/compare/v1.3.0...v1.4.0) (2026-04-24)

### ✨ Features

* :boom: :sparkles: add end-to-end tests for authentication and core flow ([2d0b49f](https://github.com/ApenasGabs/meuestoque/commit/2d0b49fd104ff9a6c4546c0de74cd9e025f764cd))
* **inventory:** :wrench: enhance inventory management with new features and UI improvements ([acc6e79](https://github.com/ApenasGabs/meuestoque/commit/acc6e794510f9b4ecc8b04c9f2e71a8ef896c842))

## [1.3.0](https://github.com/ApenasGabs/meuestoque/compare/v1.2.0...v1.3.0) (2026-04-23)

### ✨ Features

* :boom: Implement UI/UX restructuring for inventory management ([a3574a9](https://github.com/ApenasGabs/meuestoque/commit/a3574a9bbd5daa82c2c6e0fbb4b09ba391cee33b))
* :sparkles: add forced failure test for remote E2E flows and update scripts for execution ([63608d5](https://github.com/ApenasGabs/meuestoque/commit/63608d55d286d956ea3453c50947a71705cd7e5d))
* :sparkles: add Inventory management components including StockView, ShoppingListView, CategorySection, ProductCard, and ProductFormModal ([aa1e188](https://github.com/ApenasGabs/meuestoque/commit/aa1e1887aedd20d9193f4a49b1c13ecf429ed9e5))
* :sparkles: enhance application structure with routing, add new E2E scripts, and update dependencies ([f38b438](https://github.com/ApenasGabs/meuestoque/commit/f38b438386a9e91924d6133d9513d9a412700232))
* :sparkles: implement remote E2E testing for tablet with Playwright, including login, logout, and theme management flows ([a55cee7](https://github.com/ApenasGabs/meuestoque/commit/a55cee7a16058c0ddf197b41956b957848f8b55f))
* :sparkles: implement remote E2E testing setup with Playwright and enhance theme management ([d5be620](https://github.com/ApenasGabs/meuestoque/commit/d5be620804fe1215e0f2bd01ca5d9779bd74c451))
* :sparkles: refactor theme management and update ShoppingList components for consistency ([84acabc](https://github.com/ApenasGabs/meuestoque/commit/84acabc00acc282e23be3d3a196f3eeb925969a4))
* :wrench: :sparkles: add registration and stock management pages with state management ([d80aac5](https://github.com/ApenasGabs/meuestoque/commit/d80aac5c74155241828f3bb46e98d3d35dfb5012))

## [1.2.0](https://github.com/ApenasGabs/meuestoque/compare/v1.1.0...v1.2.0) (2026-04-22)

### ✨ Features

* :sparkles: add AppHeader and AppBottomNav components for navigation and synchronization status ([79eacfc](https://github.com/ApenasGabs/meuestoque/commit/79eacfca982ed19d3686224224059825429579a3))
* :sparkles: enhance InventoryFeatureApp with settings view and refactor App component ([7f8697e](https://github.com/ApenasGabs/meuestoque/commit/7f8697e5584b01cf652fb233eaaa3959c2ab2732))
* :sparkles: implement InventoryApp component and refactor App to use it ([703a64f](https://github.com/ApenasGabs/meuestoque/commit/703a64f6020cde70e788d5b31b458d1abd552771))
* :sparkles: update ProductCard layout and enhance accessibility with aria-labels ([5184139](https://github.com/ApenasGabs/meuestoque/commit/5184139ce253162f36b2656d4304f8b35c1fe8bd))

### 🔧 Chores

* :sparkles: implemented new structure and features ([42bcbe5](https://github.com/ApenasGabs/meuestoque/commit/42bcbe51a90828b81aa05710e26c2c7e7dde012b))

## [1.1.0](https://github.com/ApenasGabs/meuestoque/compare/v1.0.0...v1.1.0) (2026-04-17)

### ✨ Features

* refactor App component and implement shopping list functionality ([6603920](https://github.com/ApenasGabs/meuestoque/commit/66039200f702972e3b6ef00141a8b30dc2894128))

## 1.0.0 (2026-04-17)

### ✨ Features

* ✨ adiciona sistema de release automática com Semantic Release ([210df0d](https://github.com/ApenasGabs/meuestoque/commit/210df0df678597c026300275c7f7159054566898))
* ✨ adicionar novos componentes e melhorias ([9acec7e](https://github.com/ApenasGabs/meuestoque/commit/9acec7e2c4e0d959f341d83ac3a10308121d48a8))
* ✨ adicionar testes, lint do Tailwind e diretrizes de qualidade ([0ed0e81](https://github.com/ApenasGabs/meuestoque/commit/0ed0e815796d72b0c0a9112fae77fa6a69e3bb17))
* ✨ melhora destaque do repositório GitHub e adiciona regra de validação de commits ([9925038](https://github.com/ApenasGabs/meuestoque/commit/9925038e7d7d6286f19f7bd659f153ec5644fe53))
* 🐙 adicionar link para repositório GitHub na página inicial ([d8a2c4b](https://github.com/ApenasGabs/meuestoque/commit/d8a2c4bedb92a7d79249546024181369d7179322))
* adiciona documentacao e instalador de extensoes do vs code ([0be58ad](https://github.com/ApenasGabs/meuestoque/commit/0be58ad4bdc3ee3fd04fb47a93726dc10310a6d1))

### 🐛 Bug Fixes

* 🐛 adiciona --legacy-peer-deps ao workflow de release ([54147f8](https://github.com/ApenasGabs/meuestoque/commit/54147f8771377b7066806763c04dd47188f2d068))
* converte script para ES modules ([e9ff6a7](https://github.com/ApenasGabs/meuestoque/commit/e9ff6a7a596824d6e3dc51a7b9fb5a39c4af9445))

### 📚 Documentation

* 📚 adiciona guia de arquiteturas para web scraping ([d520b71](https://github.com/ApenasGabs/meuestoque/commit/d520b713a01945f01574bf1afbc5f624c84bcb40))
* 📚 adicionar priorização de componentes daisyUI nas diretrizes ([6ff3903](https://github.com/ApenasGabs/meuestoque/commit/6ff39034c087b17cb03316b97dda913f6eabee03))
* 📚 atualiza padrão de commits para usar imperativo/presente ([6ac3d97](https://github.com/ApenasGabs/meuestoque/commit/6ac3d9702f378626c96eb1b207ef3a1089e2b34a))
* 📚 atualiza workflow de git para trabalhar com branches ([829d6e0](https://github.com/ApenasGabs/meuestoque/commit/829d6e0173a8136f1ca72757da922611b9952134))
* 📚 reforçar ordem de uso de componentes ([451c908](https://github.com/ApenasGabs/meuestoque/commit/451c908580f1bf6aeef417d2c423577dd4618c64))

### ♻️ Refactoring

* ♻️ padronizar uso de ReactElement em todos os componentes ([a1da4d5](https://github.com/ApenasGabs/meuestoque/commit/a1da4d53f5c511f28c3c4a6367c7db6b9515a7ad))

### 🧪 Tests

* 🧪 cobrir componentes base e ajustar tipagem do Card ([fe24cae](https://github.com/ApenasGabs/meuestoque/commit/fe24cae0bc9084758a9503d5ae4ce97056de4b66))

### 🔧 Chores

* 🔧 adiciona EditorConfig e configurações do VS Code ([095eeb6](https://github.com/ApenasGabs/meuestoque/commit/095eeb6993467824e7e8f5c04aba2a00ac3ac57c))
* 🔧 reexecuta pipeline de release\n\n- Força nova execução com workflow atualizado\n- Evita re-run de job antigo ([0a33ac3](https://github.com/ApenasGabs/meuestoque/commit/0a33ac3ea3c4308e0faf7bdfad94f04d09d1fc44))
* **release:** 0.1.1 [skip ci] ([0558851](https://github.com/ApenasGabs/meuestoque/commit/0558851a9b4f915be7e4322f028d6000c9614b22))
* **release:** 0.2.0 [skip ci] ([8aa534c](https://github.com/ApenasGabs/meuestoque/commit/8aa534c8ccfb7865d67513dc93fea1f084efb9a4))

## [0.2.0](https://github.com/ApenasGabs/meuestoque/compare/v0.1.1...v0.2.0) (2026-01-25)

### ✨ Features

* adiciona documentacao e instalador de extensoes do vs code ([0be58ad](https://github.com/ApenasGabs/meuestoque/commit/0be58ad4bdc3ee3fd04fb47a93726dc10310a6d1))

### 🐛 Bug Fixes

* converte script para ES modules ([e9ff6a7](https://github.com/ApenasGabs/meuestoque/commit/e9ff6a7a596824d6e3dc51a7b9fb5a39c4af9445))

### 🔧 Chores

* 🔧 adiciona EditorConfig e configurações do VS Code ([095eeb6](https://github.com/ApenasGabs/meuestoque/commit/095eeb6993467824e7e8f5c04aba2a00ac3ac57c))

## [0.1.1](https://github.com/ApenasGabs/meuestoque/compare/v0.1.0...v0.1.1) (2026-01-24)

### 🐛 Bug Fixes

* 🐛 adiciona --legacy-peer-deps ao workflow de release ([54147f8](https://github.com/ApenasGabs/meuestoque/commit/54147f8771377b7066806763c04dd47188f2d068))

### 🔧 Chores

* 🔧 reexecuta pipeline de release\n\n- Força nova execução com workflow atualizado\n- Evita re-run de job antigo ([0a33ac3](https://github.com/ApenasGabs/meuestoque/commit/0a33ac3ea3c4308e0faf7bdfad94f04d09d1fc44))
