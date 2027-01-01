# Cobertura — Marca no Lote & Equivalência por Pacote Predominante (GH #178)

**FigCraft Hub:** https://design.apenasgabs.dev/files/c0683462-bf6e-48eb-864a-bc2c0da3783c  
**Paperclip:** APE-3230 · **GitHub:** [#178](https://github.com/ApenasGabs/meuestoque/issues/178)

| ID | Requisito / Fluxo | Captura Antes (`antes/`) | Frame FigCraft / PNG Depois (`telas/`) | Status |
|---|---|---|---|---|
| ML-01 | Antes real de `/stock`, `/list`, modais e `/stock/item/:id` (com `AppUpdatesModal` fechado) | `stock-*.png`, `list-*.png`, `list-item-expandido-360x680-light.png`, `modal-novo-produto-360x680-light.png`, `modal-escanear-nota-360x680-light.png`, `detalhes-360x680-light.png` (16 PNGs) | Página `01 · Antes (app real)` | [x] |
| ML-02 | Preservação 100% do app (5 abas com badges `6`/`3`/`2`, header sync, banner `O que cozinhar`, FAB câmera, `Pendentes de Validade`, `Mais` / `Preços Tenda` / `Importar` / `Histórico`) | `stock-*.png`, `list-*.png` | `depois-stock-*`, `depois-list-*` | [x] |
| ML-03 | Card `/stock` consolidado `Arroz Tipo 1` sem marca no título e sem `marca_preferida` | `stock-360x680-*.png`, `stock-1440x900-*.png` | `depois-stock-{360x680,375x812,768x1024,1440x900}-{light,dark}.png` | [x] |
| ML-04 | 3 estados de equivalência por moda (`15 kg · 3 pct de 5 kg` / `3 kg · 3 pct de 1 kg`, `16 kg · ≈ 3,2 pct de 5 kg`, `12 un`) + variantes preservadas (`Arroz Integral`) | `stock-1440x900-light.png` | `stock-3-estados-360x680-{light,dark}.png`, `depois-stock-768x1024-*.png`, `depois-stock-1440x900-*.png` | [x] |
| ML-05 | Chips discretos das marcas ativas (`Camil 10 kg`, `Namorado 5 kg`, `Tio João 1 kg`) | `stock-360x680-light.png` | `depois-stock-*`, `stock-3-estados-*` | [x] |
| ML-06 | Gaveta expansível de lotes com marca/embalagem/validade/custo + `Consumir -1` (FIFO) e `Baixar -1` por lote | `detalhes-360x680-light.png` | `stock-gaveta-lotes-{360x680,1440x900}-{light,dark}.png` | [x] |
| ML-07 | Consolidação de alertas (`Camil = 0` + `Namorado = 5 kg` → sem alerta `Baixo`/`Zerado`) | `stock-360x680-light.png` | `stock-alerta-consolidado-360x680-{light,dark}.png` | [x] |
| ML-08 | Antes × Depois de `/list`: campo opcional `Marca` + embalagem na adição rápida e no item expandido | `list-360x680-*.png`, `list-item-expandido-360x680-light.png`, `list-1440x900-*.png` | `depois-list-{360x680,1440x900}-{light,dark}.png`, `list-item-marca-expandido-360x680-{light,dark}.png` | [x] |
| ML-09 | Modal entrada manual (`Novo produto`): separação Produto base + Marca do lote + Embalagem | `modal-novo-produto-360x680-light.png` | `modal-novo-produto-{360x680,1440x900}-{light,dark}.png` | [x] |
| ML-10 | Modal/Drawer NFC-e (`Revisão da Nota Fiscal`): extração Produto base + Marca + Embalagem | `modal-escanear-nota-360x680-light.png` | `modal-nfce-revisao-{360x680,1440x900}-{light,dark}.png` | [x] |
| ML-11 | Assistente "Unificar itens por marca": pré-visualização, sucesso e estado vazio | `stock-360x680-light.png` | `assistente-unificar-preview-{360x680,1440x900}-{light,dark}.png`, `assistente-unificar-sucesso-360x680-light.png`, `assistente-unificar-vazio-360x680-light.png` | [x] |
| ML-12 | Tokens Light/Dark WCAG AA `>= 4.5:1`, alvos mobile `>= 44px`, zero emojis-tofu/placeholders e `design.audit` `0 high` | — | `tokens-light.png`, `tokens-dark.png` (audit `0 high`) | [x] |
