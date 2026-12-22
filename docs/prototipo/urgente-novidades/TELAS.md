# Especificação de Telas, Cards, Modais e Estados — GH #121 & GH #122

> Especificação visual e funcional para implementação pelo `Kraken Forge`.  
> Issues de referência: [GH #121](https://github.com/ApenasGabs/meuestoque/issues/121) · [GH #122](https://github.com/ApenasGabs/meuestoque/issues/122).

---

## 1. GH #121 — Flag Urgente na Lista de Compras (`/list`)

### `URG-01` / `URG-02` — Lista de Compras: Antes ➔ Depois (`360×680` Light & Dark)
- **Cabeçalho:** Subtítulo passa a incluir `· N urgente(s)` em `text-error font-semibold` quando `urgentPendingCount > 0`.
- **Filtros:** Novo chip `Urgentes (N)` posicionado imediatamente após `Todos`.
- **Ordenação & Seções:**
  1. `URGENTES (N)` — itens pendentes com `urgente === true`.
  2. `DEMAIS ITENS` — itens pendentes com `urgente === false`.
  3. `NO CARRINHO (N)` — itens comprados (`checked === true`); se um item urgente for marcado como comprado, ele desce para esta seção preservando a badge `Urgente` (sem fundo vermelho intenso de pendente).
- **Previews:**
  - [Antes ➔ Depois 360×680 Light](./telas/urg-01-antes-depois-360-light.png)
  - [Mobile 360×680 Dark](./telas/urg-02-list-mobile-360-dark.png)

### `URG-03` — Entrada Rápida, Atalho `!` & `smart-draft-preview`
- **Toggle `Urgente`:** Botão ao lado do input rápido (`aria-pressed`, `min-h-11` no mobile).
- **Parser (`quickShoppingParser.ts`):** Prefixo `!` (ex.: `! Leite, 2, 11,90`) ou termo `urgente` ativa automaticamente a flag e exibe a pílula `! Urgente` (`variant="error"`) dentro de `smart-draft-preview`.
- **Preview:** [Parser & Preview 360×680 Light](./telas/urg-03-parser-preview-360-light.png)

### `URG-04` — Variantes do `ShoppingListItem` (Light + Dark)
1. **Pendente Normal (Colapsado Mobile):** Sem botão de urgência na linha 1 para evitar truncamento adicional do nome do produto.
2. **Pendente Normal (Expandido Mobile):** Exibe botão `! Marcar como urgente` (`min-h-11`) na área expandida ao lado da lixeira.
3. **Pendente Urgente:** `border-l-4 border-l-error bg-error/5` + badge `Urgente` + botão toggle ativo na linha 1 (ao lado do sino).
4. **Comprado Urgente:** Badge `No carrinho` + badge `Urgente`, sem destaque vermelho de fundo.
- **Preview:** [Variantes de Card 360px](./telas/urg-04-card-variants-360.png)

### `URG-05` / `URG-06` / `URG-07` — Filtro Ativo, Tablet & Desktop
- **`URG-05` (`375×812`):** Chip `Urgentes (2)` ativo e estado vazio (`Nenhum item urgente no momento`). ([Preview](./telas/urg-05-filtro-urgentes-375-light.png))
- **`URG-06` (`768×1024`):** Input rápido com toggle `Urgente` inline e cards com botão de urgência na linha 1. ([Preview](./telas/urg-06-tablet-768-light.png))
- **`URG-07` (`1440×900`):** Visão desktop completa com as 3 seções (`URGENTES`, `DEMAIS ITENS`, `NO CARRINHO`). ([Preview](./telas/urg-07-desktop-1440-light.png))

---

## 2. GH #122 — Modal de Novidades + Perfil (`/profile`)

### `NOV-01` / `NOV-02` — Bottom Sheet "Novidades da versão" (`360×680` Light & Dark)
- Exibido automaticamente após login quando `currentVersion !== last_seen_app_version`.
- **Anatomia ergonômica (`360×680`):**
  - Handle superior + badge da versão (`v1.41.0`) + data (`22/12/2026`) + botão fechar (`✕`).
  - Título `Novidades da versão`.
  - Corpo **rolável** (`overflow-y-auto`) com seções `NOVIDADES` e `CORREÇÕES`.
  - **Rodapé fixo (`sticky footer`)** com botão primário `Entendi` (`min-h-11`, full-width) que persiste `last_seen_app_version` no Supabase (`public.profiles`) + `localStorage`.
- **Previews:**
  - [Bottom Sheet 360×680 Light](./telas/nov-01-modal-360-light.png)
  - [Bottom Sheet 360×680 Dark](./telas/nov-02-modal-360-dark.png)

### `NOV-03` / `NOV-04` — Responsividade (`375×812`, `768×1024`, `1440×900`)
- **`375×812`:** Bottom sheet ancorado na base com respiro lateral.
- **`768×1024` & `1440×900`:** Modal centralizado (`max-w-lg`) com scrim e corpo rolável.
- **Previews:**
  - [Mobile 375×812 & Tablet 768×1024](./telas/nov-03-modal-375-768.png)
  - [Desktop 1440×900 Light](./telas/nov-04-modal-desktop-1440-light.png)

### `NOV-05` — Perfil (`/profile`): Card "Sobre o App" Antes ➔ Depois
- **Antes:** Card estático com versão `v1.37.3` e lista simples.
- **Depois:** Card atualizado com versão atual (`v1.41.0`), badge `Atualizado`, destaque da release mais recente (`Novidades` + `Correções`) e botão `Reabrir resumo da versão atual` (`min-h-11`).
- **Preview:** [Perfil Sobre o App Antes ➔ Depois](./telas/nov-05-profile-sobre-antes-depois-360.png)

### `NOV-06` — Estados Obrigatórios (`Loading`, `Empty`, `Error`, `Success`)
- **Loading:** Skeleton proporcional no modal/card.
- **Empty:** Fallback limpo quando uma release não possui bullets detalhados, mantendo botão `Entendi`.
- **Error:** Banner discreto caso falhe a sincronização com Supabase, preservando estado local e oferecendo `Tentar novamente`.
- **Success:** Feedback discreto confirmando leitura registrada.
- **Preview:** [Estados Obrigatórios](./telas/nov-06-estados-empty-loading-error.png)
