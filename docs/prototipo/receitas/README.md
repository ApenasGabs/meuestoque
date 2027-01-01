# Protótipo MeuEstoque — Módulo "O que Cozinhar" (`/recipes`)

> **GitHub Issue:** [#171](https://github.com/ApenasGabs/meuestoque/issues/171) (Refs)  
> **Paperclip:** APE-3160 / APE-3191 · **Responsável:** Kraken Drafter (Trilha A — evolução)  
> **FigCraft Hub:** https://design.apenasgabs.dev/files/ab94b63f-9478-4e50-b75c-4842b3a49a30 (Kraken Studio / meuestoque)  
> **Arquivo local:** `o-que-cozinhar.figcraft`

## Objetivo
Adicionar a descoberta de receitas (referência funcional: Supercook) sem alterar as **5 abas** existentes (`Lista`, `Estoque`, `Congelados`, `Adega`, `Perfil`). Entradas: CTA em `/stock`, CTA em `/freezer` e atalho "O que cozinhar" no header desktop. Rota: `/recipes`.

## Direção visual (justificativa)
- **Mobbin:** fluxo de receitas com chips de filtro horizontais, contador de resultados no topo e bottom-sheet de detalhe com rodapé fixo.
- **Dribbble:** cards de receita com selo de status (tem tudo / falta N), favorito e metadados compactos.
- **Awwwards:** hierarquia tipográfica forte, cor primária usada com parcimônia.
- Identidade do MeuEstoque (DaisyUI, primário índigo), Light e Dark, contraste >= 4.5:1.

## Páginas do arquivo
| Página | Conteúdo |
|---|---|
| 00 Tokens & Guia | Variables Light/Dark (22), componentes e tipografia |
| 01 Antes (app real) | 16 capturas reais de `/stock` e `/freezer` (modal de novidades fechado) |
| 02 Entrada | Depois de `/stock` (360/375/768/1440, L/D) e `/freezer` (360/1440, L/D) |
| 03 /recipes | Lista: contador, toggle "Priorizar itens vencendo", chips, cards; filtro "Falta 1" |
| 04 Detalhe | Bottom-sheet/modal: ingredientes com check vs faltantes (+), "+ Adicionar faltantes à lista", favoritar, "Ver receita completa" |
| 05 Estados | loading, empty, error/indisponível (360×680 e 1440×900, L/D) |

## Auditoria
`design.audit` scope `document`: **0 high** (1297 medium / 1172 low). PNGs exportados inspecionados visualmente (sem placeholders, emojis-tofu, cortes ou colisões).

## Notas para o Forge
- Provider de receitas desacoplado (proxy SuperCook); estado de erro mantém estoque funcional.
- Alvos de toque >= 44px; altura útil mobile real 360×680.
