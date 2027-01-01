# Protótipo MeuEstoque — Marca no Lote & Equivalência por Pacote Predominante

> **GitHub Issue:** [#178](https://github.com/ApenasGabs/meuestoque/issues/178) (Refs #178)  
> **Paperclip:** APE-3230 (Épico APE-3229) · **Responsável:** Kraken Drafter (Trilha A — Zero Perda)  
> **FigCraft Hub:** https://design.apenasgabs.dev/files/c0683462-bf6e-48eb-864a-bc2c0da3783c (`Kraken Studio / meuestoque`)  
> **Arquivo local:** `marca-no-lote-equivalencia.figcraft`

## Objetivo
Mover `marca` para propriedade opcional do item da lista (`items.marca`) e do lote físico (`stock_lots.marca` + embalagem `pack_size` / `pack_unit` / `pack_label`), mantendo `stock_items.nome` sem marca (preservando variantes como `Arroz Tipo 1` vs `Arroz Integral` e `Feijão Preto` vs `Feijão Carioca`), **sem** campo `marca_preferida`, exibindo peso/quantidade real junto da equivalência pelo pacote predominante (moda), chips discretos de marcas ativas, gaveta expansível de lotes e assistente **"Unificar itens por marca"**.

## Preservação 100% do App Atual (Zero Perda)
- Header (`Nosso Estoque` + sync verde `Sincronizado` + sininho/Alarmes + `O que cozinhar` no desktop).
- Bottom bar mobile com as **5 abas exatas** (`Lista` badge `6`, `Estoque` badge `3`, `Congelados` badge `2`, `Adega`, `Perfil`) e FAB de câmera.
- Em `/stock`: banner `O que cozinhar hoje?`, busca, filtros `Todos`, `Baixos`, `Zerados`, `Vencendo`, seção `Pendentes de Validade (3)`, `Consumir -1` (FIFO) e ações de card preservadas.
- Em `/list`: `Escanear Nota`, `Lista inteligente`, `Mais` (`Preços Tenda`, `Importar`, `Histórico`), chips de categoria, dock `Finalizar compra`.

## Direção Visual (Dribbble / Mobbin / Awwwards)
- **Dribbble:** cards de despensa com badges sutis de marca por lote e indicadores claros de saldo sem ruído visual.
- **Mobbin:** gavetas expansíveis dentro do card (progressive disclosure), campos opcionais colapsáveis e bottom sheets com alvos `>= 44px`.
- **Awwwards:** hierarquia tipográfica tabular contrastando a quantidade real (`16 kg`) com a equivalência (`≈ 3,2 pct de 5 kg`) em tom primário suave.
- **Temas & Tokens:** Light e Dark oficiais do MeuEstoque (DaisyUI + `Tema` Variables Light/Dark, 23 variáveis WCAG AA `>= 4.5:1`).

## Regras de Domínio para o Kraken Forge
1. **Zero `marca_preferida`:** nunca criar ou exibir `marca_preferida`.
2. **Equivalência por moda de `pack_size`:**
   - Pacotes iguais (`3× 5 kg`): `15 kg · 3 pct de 5 kg` (sem `≈`).
   - Pacotes mistos (`2× 5 kg + 1× 5 kg + 1× 1 kg`, moda `5 kg`): `16 kg · ≈ 3,2 pct de 5 kg`.
   - Sem `pack_size`: `12 un`.
3. **Alertas consolidados:** se lote `Camil` zera (`0 kg`) mas `Namorado` tem `5 kg`, o item `Arroz Tipo 1` permanece ativo com `5 kg · 1 pct de 5 kg`, sem alerta `Baixo`/`Zerado` e sem entrar duplicado na lista.
4. **Baixa FIFO + Baixa por lote:** `Consumir -1` principal usa FIFO automático; dentro da gaveta `Lotes (N)`, cada lote tem `Baixar -1` específico (`p_lot_id`).

## Páginas no FigCraft Hub
| Página | Conteúdo |
|---|---|
| `00 · Tokens & Guia` | Variables Light/Dark (23 tokens), componentes reutilizáveis (`ChipMarca`, `AppBarMobile`, `BottomBar5Abas`) e regras |
| `01 · Antes (app real)` | 12 capturas reais do app em produção (`AppUpdatesModal` fechado) em `/stock`, `/list`, `Novo produto`, `Escanear Nota` e `/stock/item/:id` |
| `02 · /stock Consolidado & Lotes` | `/stock` (`360×680`, `375×812`, `768×1024`, `1440×900`, Light/Dark), gaveta expansível `Lotes (3)`, 3 estados de equivalência e estado de alerta consolidado |
| `03 · /list + Marca & Embalagem` | `/list` (`360×680`, `1440×900`, Light/Dark) com campo opcional `Marca`, preview de adição rápida e controles expandidos por item |
| `04 · Modais Entrada (Manual & NFC-e)` | Modal `Novo produto` (Produto base sem marca + Lote inicial & Marca) e Drawer `Revisão da Nota Fiscal` com extração de Marca + Embalagem |
| `05 · Assistente Unificar por Marca` | Pré-visualização (`Arroz Camil` + `Arroz Namorado` → `Arroz Tipo 1`), estado de sucesso e estado vazio |

## Auditoria
- `design.audit` (`scope: "document"`): **0 high** (19 medium, 623 low).
- 38 PNGs exportados em `telas/` e 16 capturas reais em `antes/`, todos inspecionados visualmente (zero sobreposição, cortes, placeholders ou emojis-tofu).
