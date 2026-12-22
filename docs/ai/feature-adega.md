# 🍷 Feature: Módulo Adega (`/adega`) — Bebidas Alcoólicas e Não Alcoólicas

> **Status:** Especificação pronta (aguardando protótipo Penpot `APE-2307` para iniciar implementação)
> **GitHub Issue:** [#112](https://github.com/ApenasGabs/meuestoque/issues/112)
> **ADR:** [`docs/adr/0003-modulo-adega-bebidas.md`](../adr/0003-modulo-adega-bebidas.md)
> **Módulo de referência:** Freezer (`src/domain/freezerRules.ts`, `src/pages/FreezerPage.tsx`, `src/mcp/tools/freezer.ts`)

---

## 1. Arquitetura

```mermaid
graph TD
    A["ComprasWebShell (5 abas: Lista, Estoque, Congelados, Adega, Perfil)"] --> B["AdegaPage (/adega — seção Adega)"]
    B --> C["BeverageItemCard & BeverageItemModal"]
    C --> D["useBeverageStore (Zustand)"]
    D --> E["beverageService.ts"]
    E --> F["Supabase: public.beverage_items (RLS group_id)"]
    C -->|"+ Lista"| G["Lista de Compras Ativa (public.items)"]
    H["Cliente MCP (Muse / Claude / Kraken)"] --> I["src/mcp/tools/beverages.ts"]
    I --> F
    I --> J["src/domain/beverageRules.ts (regras & alertas compartilhados)"]
    D --> J
```

---

## 2. Modelo de Dados (`public.beverage_items`)

Migration planejada: `supabase/migrations/YYYYMMDD_01_create_beverage_items.sql`

```sql
CREATE TABLE IF NOT EXISTS public.beverage_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    created_by uuid,
    nome text NOT NULL,
    marca text,
    classificacao text NOT NULL DEFAULT 'alcoolica' CHECK (
        classificacao IN ('alcoolica', 'nao_alcoolica')
    ),
    tipo_bebida text NOT NULL DEFAULT 'outro_alcoolico' CHECK (
        tipo_bebida IN (
            -- Alcoolicas
            'cerveja',
            'vinho',
            'espumante',
            'licor',
            'cachaca',
            'vodka',
            'saque',
            'conhaque',
            'tequila',
            'whisky',
            'gin',
            'rum',
            'aperitivo_vermute',
            'drink_pronto',
            'outro_alcoolico',
            -- Nao alcoolicas
            'agua',
            'refrigerante',
            'suco',
            'energetico',
            'cha_cafe',
            'isotonico',
            'agua_tonica',
            'xarope_mixer',
            'outro_nao_alcoolico'
        )
    ),
    teor_alcoolico numeric(5,2) CHECK (
        teor_alcoolico IS NULL OR (teor_alcoolico >= 0 AND teor_alcoolico <= 100)
    ),
    quantidade integer NOT NULL DEFAULT 1 CHECK (quantidade >= 0),
    volume_ml integer NOT NULL DEFAULT 750 CHECK (volume_ml > 0),
    volume_restante_ml integer NOT NULL DEFAULT 750 CHECK (
        volume_restante_ml >= 0 AND volume_restante_ml <= volume_ml
    ),
    dose_padrao_ml integer NOT NULL DEFAULT 50 CHECK (dose_padrao_ml > 0),
    tipo_embalagem text NOT NULL DEFAULT 'garrafa_vidro' CHECK (
        tipo_embalagem IN (
            'garrafa_vidro',
            'lata',
            'long_neck',
            'garrafa_pet',
            'caixa',
            'barril',
            'outro'
        )
    ),
    local_armazenamento text NOT NULL DEFAULT 'adega' CHECK (
        local_armazenamento IN (
            'adega',
            'geladeira',
            'porta_geladeira',
            'bar_armario',
            'cervejeira_freezer',
            'despensa',
            'outro'
        )
    ),
    estado_termico text NOT NULL DEFAULT 'ambiente' CHECK (
        estado_termico IN ('ambiente', 'gelando', 'gelada')
    ),
    status text NOT NULL DEFAULT 'fechada' CHECK (
        status IN ('fechada', 'aberta', 'consumida', 'descartada')
    ),
    data_validade date,
    validade_nao_aplica boolean NOT NULL DEFAULT false,
    data_abertura timestamptz,
    dias_validade_aberta integer CHECK (dias_validade_aberta IS NULL OR dias_validade_aberta >= 0),
    limite_consumo_aberta timestamptz,
    tags text[] NOT NULL DEFAULT '{}',
    observacoes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_beverage_abv_classification CHECK (
        classificacao = 'alcoolica' OR teor_alcoolico IS NULL OR teor_alcoolico <= 0.5
    )
);

CREATE INDEX IF NOT EXISTS ix_beverage_items_group_status
    ON public.beverage_items (group_id, status);

CREATE INDEX IF NOT EXISTS ix_beverage_items_group_classificacao
    ON public.beverage_items (group_id, classificacao, tipo_bebida);

CREATE INDEX IF NOT EXISTS ix_beverage_items_group_validade
    ON public.beverage_items (group_id, data_validade);

ALTER TABLE public.beverage_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "beverage_items_group_member_all"
    ON public.beverage_items FOR ALL
    TO authenticated
    USING (public.is_group_member(group_id))
    WITH CHECK (public.is_group_member(group_id));

DROP TRIGGER IF EXISTS trg_beverage_items_updated_at ON public.beverage_items;
CREATE TRIGGER trg_beverage_items_updated_at
    BEFORE UPDATE ON public.beverage_items
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();
```

---

## 3. Regras de Domínio (`src/domain/beverageRules.ts`)

### 3.1 Catálogo de Tipos & Presets

| Tipo (`tipo_bebida`) | Label | Classificação | ABV típico (placeholder) | Validade pós-abertura padrão | Volume padrão |
|---|---|---|---|---|---|
| `cerveja` | Cerveja | `alcoolica` | `4.7%` | `1 dia` | `350 ml` |
| `vinho` | Vinho | `alcoolica` | `13.5%` | `4 dias` | `750 ml` |
| `espumante` | Espumante | `alcoolica` | `12.0%` | `2 dias` | `750 ml` |
| `licor` | Licor | `alcoolica` | `20.0%` | `180 dias` (ou N/A) | `700 ml` |
| `cachaca` | Cachaça | `alcoolica` | `40.0%` | `null` (indeterminado) | `700 ml` |
| `vodka` | Vodka | `alcoolica` | `40.0%` | `null` (indeterminado) | `1000 ml` |
| `saque` | Saquê | `alcoolica` | `15.0%` | `14 dias` | `750 ml` |
| `conhaque` | Conhaque | `alcoolica` | `40.0%` | `null` (indeterminado) | `700 ml` |
| `tequila` | Tequila | `alcoolica` | `38.0%` | `null` (indeterminado) | `750 ml` |
| `whisky` | Whisky | `alcoolica` | `40.0%` | `null` (indeterminado) | `750 ml` |
| `gin` | Gin | `alcoolica` | `43.0%` | `null` (indeterminado) | `750 ml` |
| `rum` | Rum | `alcoolica` | `38.0%` | `null` (indeterminado) | `750 ml` |
| `aperitivo_vermute` | Aperitivo / Vermute | `alcoolica` | `15.0%` | `30 dias` | `750 ml` |
| `drink_pronto` | Drink Pronto (RTD) | `alcoolica` | `5.5%` | `1 dia` | `269 ml` |
| `outro_alcoolico` | Outro Alcoólico | `alcoolica` | `—` | `null` | `750 ml` |
| `agua` | Água | `nao_alcoolica` | `—` | `3 dias` | `500 ml` |
| `refrigerante` | Refrigerante | `nao_alcoolica` | `—` | `3 dias` | `2000 ml` |
| `suco` | Suco | `nao_alcoolica` | `—` | `3 dias` | `1000 ml` |
| `energetico` | Energético | `nao_alcoolica` | `—` | `1 dia` | `250 ml` |
| `cha_cafe` | Chá / Café Pronto | `nao_alcoolica` | `—` | `3 dias` | `500 ml` |
| `isotonico` | Isotônico | `nao_alcoolica` | `—` | `2 dias` | `500 ml` |
| `agua_tonica` | Água Tônica | `nao_alcoolica` | `—` | `2 dias` | `350 ml` |
| `xarope_mixer` | Xarope / Mixer | `nao_alcoolica` | `—` | `60 dias` | `700 ml` |
| `outro_nao_alcoolico` | Outro Não Alcoólico | `nao_alcoolica` | `—` | `3 dias` | `500 ml` |

### 3.2 Regras de Consumo em Doses (`50 ml`), Abertura, Validade e Alertas
- **Consumo em doses (`-50 ml` por padrão, configurável via `dose_padrao_ml`):**
  - Cada ação rápida consome `dose_padrao_ml` (padrão **`50 ml`**), com suporte a consumo customizado (ex.: `100 ml`, `200 ml`, `350 ml` ou `1 unidade inteira`).
  - Se o item estiver `fechada`, o primeiro consumo em dose transiciona automaticamente para `status = 'aberta'`, registra `data_abertura = now()` e calcula `limite_consumo_aberta` (se `dias_validade_aberta` estiver definido).
  - Subtrai o volume consumido de `volume_restante_ml` da unidade atual.
  - Se `volume_restante_ml` chegar a `0`:
    - Quando `quantidade > 1`: decrementa `quantidade` em `1`, volta a próxima unidade para `status = 'fechada'`, `volume_restante_ml = volume_ml`, `data_abertura = null`, `limite_consumo_aberta = null`.
    - Quando `quantidade === 1`: marca `status = 'consumida'`, `quantidade = 0`, `volume_restante_ml = 0`.
- **Abertura (`Abrir`):**
  - Transiciona `fechada -> aberta`, define `data_abertura = now()`, garante `volume_restante_ml = volume_ml` e calcula `limite_consumo_aberta` automaticamente quando `dias_validade_aberta` estiver preenchido.
- **Data de Validade (`data_validade` + `validade_nao_aplica`):**
  - Campo visível em destaque no cadastro e no card da bebida.
  - Suporta marcar **"Validade não se aplica"** (ex.: destilados puros como vodka, whisky, cachaça, tequila), seguindo exatamente o mesmo padrão do Estoque.
- **Alertas (`getBeverageAlert`):**
  - `error`: `data_validade` vencida (quando `!validade_nao_aplica`) ou `limite_consumo_aberta` expirado.
  - `warning`: `data_validade` vencendo em até `15 dias` ou `limite_consumo_aberta` em até `24 horas`.
  - `ok`: demais casos.
- **Volume total e doses disponíveis:**
  - Volume total disponível = `(quantidade - 1) * volume_ml + volume_restante_ml` (quando `quantidade >= 1`).
  - Doses restantes na unidade aberta = `Math.ceil(volume_restante_ml / dose_padrao_ml)`.

---

## 4. Contrato MCP (`src/mcp/tools/beverages.ts`)

Todas as tools seguem os contratos dos Pacotes 1 e 2 (`isError: true`, `annotations`, `resolveGroupOrError`, `mcpDatabaseErrorResult`, `search`/`limit`/`offset`/`compact` nas listagens):

| Tool | Tipo | Descrição |
|---|---|---|
| `list_beverage_items` | Read-only | Lista bebidas (`beverage_items`) com filtros (`classificacao`, `tipo_bebida`, `estado_termico`, `status`, `local_armazenamento`, `search`, `limit`, `offset`, `compact`) e resumo (total, alcoólicas, não alcoólicas, geladas, alertas). **`search` faz match case/accent-insensitive em `nome`, `marca`, `tipo_bebida` (slug e label PT-BR) e `tags`** — encontrar `"tequila"` retorna inclusive garrafas nomeadas apenas como `"José Cuervo Ouro"`. |
| `add_beverage_item` | Write | Cadastra bebida em `beverage_items` com classificação, tipo, `% ABV`, quantidade, volume (`ml`), dose padrão (`50 ml`), embalagem, local, estado térmico e validade (`data_validade` / `validade_nao_aplica`). |
| `update_beverage_item` | Write | Atualiza campos (quantidade, `teor_alcoolico`, `volume_restante_ml`, `dose_padrao_ml`, `estado_termico`, `local_armazenamento`, `status`, `data_validade`, `validade_nao_aplica`, observações). |
| `open_beverage_item` | Write | Marca uma bebida fechada como `aberta`, registrando `data_abertura` e calculando `limite_consumo_aberta`. |
| `consume_beverage_item` | Write | Consome bebida por **`doses`** (ex.: `doses: 2` → `2 × dose_padrao_ml` = `100 ml`), **`volume_ml`** customizado ou **`unidades`** (ex.: latas). Abre automaticamente se fechada, decrementa `quantidade` ao zerar o frasco e retorna `{ doses_consumidas, volume_consumido_ml, volume_restante_ml, doses_restantes, quantidade, status, abriu_automaticamente }`. |
| `get_beverage_alerts` | Read-only | Retorna bebidas vencidas, vencendo ou abertas próximas do limite de consumo. |

**Diretrizes de descoberta e roteamento para LLMs:**
- `get_context` (`src/mcp/tools/contextTools.ts`) retorna `beverage_enums` (`classificacoes`, `tipos_alcoolicos`, `tipos_nao_alcoolicos`, `embalagens`, `locais`, `estados_termicos`, `status`).
- `consume_stock_item` (`src/mcp/tools/stock.ts`) recebe orientação explícita *"Não use para bebidas da Adega / consumo em doses — use `list_beverage_items` + `consume_beverage_item`"*.
- Fluxo natural para *"consome 2 doses de tequila"*: `list_beverage_items({ search: "tequila" })` (ou `tipo_bebida: "tequila"`) → se único item (ou após desambiguação), `consume_beverage_item({ id, doses: 2 })`.

---

## 5. Plano de Implementação (Pós-Aprovação do Protótipo `APE-2307`)

1. **Banco de Dados:** criar migration `beverage_items`, testar localmente e aplicar via Supabase.
2. **Domínio & Testes:** implementar `src/domain/beverageRules.ts` + `src/domain/beverageRules.test.ts`.
3. **Serviço & Store:** implementar `src/services/beverageService.ts`, `src/stores/beverageStore.ts` + testes unitários.
4. **UI & Navegação:** implementar `src/pages/AdegaPage.tsx` (seção **Adega** em `/adega`), `src/features/beverages/components/BeverageItemCard.tsx`, `BeverageItemModal.tsx`, ícone dedicado e integrar a 5ª aba `Adega` em `ComprasWebShell.tsx` fiel ao protótipo Penpot.
5. **MCP:** implementar `src/mcp/tools/beverages.ts`, registrar em `api/mcp.ts`, atualizar `contextTools.ts` e adicionar suíte de testes MCP.
6. **Validação:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` + UX Gate (`Kraken Lens`) em `360×680`, `375×812`, `768×1024`, `1440×900` + Code Review (`Kraken Sentinel`).
