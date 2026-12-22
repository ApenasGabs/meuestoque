# Architectural Decision Records (ADR)

Registros de decisões arquiteturais. Cada ADR é um arquivo numerado (`NNNN-titulo-curto.md`) imutável após aceito.

## Por quê

- Capturar contexto que se perderia em commits/issues.
- Permitir revisões futuras informadas.
- Evitar redebate de decisões maduras.

## Template

```markdown
# NNNN — Título curto

- **Status:** Proposta | Aceita | Substituída por NNNN | Descontinuada
- **Data:** AAAA-MM-DD
- **Autores:** @user

## Contexto
## Decisão
## Consequências
## Alternativas consideradas
```

## Índice

| ID | Título | Status |
|---|---|---|
| [0001](./0001-validade-nao-aplica.md) | Persistir flag `validade_nao_aplica` | Aceita |
| [0002](./0002-modelo-temporal-ledger-imutavel-postgresql.md) | Modelo Temporal e Ledger Imutável Nativo em PostgreSQL vs. Datomic/DataScript | Aceita |
| [0003](./0003-modulo-adega-bebidas.md) | Módulo Dedicado Adega (`beverage_items`) para Bebidas Alcoólicas e Não Alcoólicas | Proposta |
