import { describe, expect, it } from "vitest";
import { parseQuickShoppingInput } from "./quickShoppingParser";

describe("parseQuickShoppingInput", () => {
  it("nao separa preco com virgula em formato natural com R$", () => {
    const draft = parseQuickShoppingInput("Arroz Integral 5kg R$ 28,90");
    expect(draft.name).toBe("Arroz Integral 5kg");
    expect(draft.quantity).toBe(1);
    expect(draft.hasQuantity).toBe(false);
    expect(draft.price).toBe(28.9);
  });

  it("interpreta quantidade e preco com virgula decimal pt-BR", () => {
    const draft = parseQuickShoppingInput("Banana Prata, 1,5, 6,90");
    expect(draft.name).toBe("Banana Prata");
    expect(draft.quantity).toBe(1.5);
    expect(draft.hasQuantity).toBe(true);
    expect(draft.price).toBe(6.9);
  });

  it("mantem compatibilidade com formato legado usando ponto", () => {
    const draft = parseQuickShoppingInput("Pao, 2, 8.50");
    expect(draft.name).toBe("Pao");
    expect(draft.quantity).toBe(2);
    expect(draft.hasQuantity).toBe(true);
    expect(draft.price).toBe(8.5);
  });

  it("interpreta formato sem espacos com ponto decimal", () => {
    const draft = parseQuickShoppingInput("Pao,2,8.50");
    expect(draft.name).toBe("Pao");
    expect(draft.quantity).toBe(2);
    expect(draft.price).toBe(8.5);
  });

  it("interpreta formato embalagem (2x1L) com preco pt-BR", () => {
    const draft = parseQuickShoppingInput("Leite, 2x1L, 11,90");
    expect(draft.name).toBe("Leite");
    expect(draft.quantity).toBe(2);
    expect(draft.packSize).toBe(1);
    expect(draft.packUnit).toBe("L");
    expect(draft.price).toBe(11.9);
  });

  it("interpreta segundo campo com R$ como preco e nao quantidade", () => {
    const draft = parseQuickShoppingInput("Cafe 500g, R$ 18,90");
    expect(draft.name).toBe("Cafe 500g");
    expect(draft.quantity).toBe(1);
    expect(draft.hasQuantity).toBe(false);
    expect(draft.price).toBe(18.9);
  });

  it("suporta separador ponto-e-virgula e milhar BRL", () => {
    const draft = parseQuickShoppingInput("Carne; 2; R$ 1.250,90");
    expect(draft.name).toBe("Carne");
    expect(draft.quantity).toBe(2);
    expect(draft.price).toBe(1250.9);
    expect(draft.urgente).toBe(false);
  });

  it("ativa flag urgente com prefixo ! e limpa o nome", () => {
    const draft = parseQuickShoppingInput("! Leite, 2, 11,90");
    expect(draft.name).toBe("Leite");
    expect(draft.quantity).toBe(2);
    expect(draft.price).toBe(11.9);
    expect(draft.urgente).toBe(true);
  });

  it("ativa flag urgente com palavra-chave urgente sem afetar palavras parecidas", () => {
    const urgentDraft = parseQuickShoppingInput("Cafe urgente, 2, 18,90");
    expect(urgentDraft.name).toBe("Cafe");
    expect(urgentDraft.quantity).toBe(2);
    expect(urgentDraft.price).toBe(18.9);
    expect(urgentDraft.urgente).toBe(true);

    const normalDraft = parseQuickShoppingInput("Detergente Neutro");
    expect(normalDraft.name).toBe("Detergente Neutro");
    expect(normalDraft.urgente).toBe(false);
  });
});
