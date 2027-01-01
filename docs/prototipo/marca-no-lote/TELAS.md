# Especificação de Telas — Marca no Lote & Equivalência por Pacote (GH #178)

**FigCraft Hub:** https://design.apenasgabs.dev/files/c0683462-bf6e-48eb-864a-bc2c0da3783c

---

## 1. `/stock` — Card Consolidado & Gaveta de Lotes
- **Header:** mantém `Estoque`, resumo de alertas e `Novo produto` (primário); adiciona botão secundário discreto `Unificar (2)` / `Unificar marcas (2)` quando `find_duplicate_stock_items` retornar agrupamentos legados.
- **Título do card:** exibe apenas o produto base (`Arroz Tipo 1`, `Feijão Preto`, `Arroz Integral`, `Ovos Brancos`) — sem marca no título.
- **Linha de quantidade & equivalência (3 estados):**
  - Misto (`2× 5 kg + 1× 5 kg + 1× 1 kg`, moda `5 kg`): `16 kg · ≈ 3,2 pct de 5 kg`
  - Iguais (`3× 1 kg`): `3 kg · 3 pct de 1 kg` (sem `≈`)
  - Sem `pack_size`: `12 un`
- **Chips de marcas ativas:** `Camil 10 kg`, `Namorado 5 kg`, `Tio João 1 kg` (wrap automático em `360px`).
- **Ações do card:**
  - `Lotes (N)` (toggle expansível, alvo `>= 44px` no mobile)
  - `Consumir -1` (FIFO automático, alvo `>= 44px` no mobile)
  - Ícones preservados (`Lista`, `Alarme`, `Histórico`, `Editar`, `Arquivar`, `Remover`)
- **Gaveta expandida de lotes:** lista marca, embalagem (`2× 5 kg`), saldo restante (`Restam 10 kg`), validade (`12/08/2027`), custo unitário (`R$ 5,98/kg`) e botão `Baixar -1` por lote específico.
- **Alerta consolidado (US-01):** quando `Camil` zera (`0 kg`) e `Namorado` tem `5 kg`, chip `Camil 0 kg` fica atenuado, saldo total permanece `5 kg · 1 pct de 5 kg` com badge `Camil zerado · Saldo OK` e **zero** alerta `Baixo`/`Zerado`.

**Telas:** `depois-stock-{360x680,375x812,768x1024,1440x900}-{light,dark}.png`, `stock-gaveta-lotes-{360x680,1440x900}-{light,dark}.png`, `stock-3-estados-360x680-{light,dark}.png`, `stock-alerta-consolidado-360x680-{light,dark}.png`.

---

## 2. `/list` — Campo Opcional de Marca & Embalagem
- **Adição rápida:** input rápido de item (`Arroz Tipo 1, 2x5kg, 59,80`) + input opcional `Marca (opcional)` (`Camil`), com preview de chips (`Arroz Tipo 1`, `Marca: Camil`, `2 pct × 5 kg`, `R$ 59,80`).
- **Card do item na lista:** exibe nome base + chip discreto da marca quando informada (`Camil`) + resumo `2 pct · × 5 kg = 10 kg · R$ 59,80`. Itens sem marca (`Banana Prata`) não exibem chip vazio.
- **Área expandida do item:** campo editável `Marca (opcional)` acima dos controles de `Qtd`, `× Embalagem`, `Preço` e `Destino`, todos com `min-h-11` (`44px`) no mobile.

**Telas:** `depois-list-{360x680,1440x900}-{light,dark}.png`, `list-item-marca-expandido-360x680-{light,dark}.png`.

---

## 3. Modais de Entrada (Manual & NFC-e)
- **Modal `Novo produto`:** dividido em dois fieldsets claros:
  1. **Produto base (sem marca):** `Nome base do produto` (`Arroz Tipo 1`), `Mínimo`, `Unidade base`.
  2. **Lote inicial & marca (opcional):** `Marca deste lote` (`Camil`), `Qtd comprada` (`2 pct`), `Tamanho pacote` (`5 kg`) com preview `Total: 10 kg · 2 pct de 5 kg`.
- **Drawer `Revisão da Nota Fiscal` (`NfceReviewDrawer`):** mantém resumo `Valor a Pagar`, `Desconto` e rodapé fixo `Cancelar` / `Aplicar na Lista`. Cada item exibe a linha bruta do cupom (`Cupom: ARROZ CAMIL TP1 5KG (2 UN)`), o produto base casado (`Arroz Tipo 1`) e os chips editáveis `Marca: Camil`, `2 pct × 5 kg` e destino (`Estoque`).

**Telas:** `modal-novo-produto-{360x680,1440x900}-{light,dark}.png`, `modal-nfce-revisao-{360x680,1440x900}-{light,dark}.png`.

---

## 4. Assistente "Unificar itens por marca"
- **Pré-visualização (`preview`):** banner informativo garantindo preservação integral de lotes, preços e movimentações + separação de variantes (`Arroz Integral`). Card do grupo exibe destino consolidado (`Arroz Tipo 1` · `15 kg · 3 pct de 5 kg`) e lista os itens legados que virarão lotes por marca (`Arroz Camil 5kg` → `Lote: Camil`, `Arroz Namorado 5kg` → `Lote: Namorado`). Rodapé `Cancelar` + `Unificar 2 itens`.
- **Estado de sucesso (`success`):** confirmação com resumo dos lotes preservados e CTA `Ver no estoque`.
- **Estado vazio (`empty`):** mensagem clara quando não há duplicados pendentes.

**Telas:** `assistente-unificar-preview-{360x680,1440x900}-{light,dark}.png`, `assistente-unificar-sucesso-360x680-light.png`, `assistente-unificar-vazio-360x680-light.png`.
