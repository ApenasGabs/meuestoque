import { describe, expect, it } from "vitest";
import {
  canAdjustClosedListItem,
  computeRetroactiveItemAdjustment,
} from "./retroactivePurchaseAdjustment";

describe("retroactivePurchaseAdjustment", () => {
  describe("canAdjustClosedListItem", () => {
    it("rejeita usuário não autenticado", () => {
      expect(
        canAdjustClosedListItem({
          userId: null,
          isGroupMember: true,
          listStatus: "closed",
          listAtiva: false,
          itemComprado: true,
        }),
      ).toEqual({ allowed: false, reason: "Usuário não autenticado" });
    });

    it("rejeita usuário sem permissão de membro do grupo", () => {
      expect(
        canAdjustClosedListItem({
          userId: "user-1",
          isGroupMember: false,
          listStatus: "closed",
          listAtiva: false,
          itemComprado: true,
        }),
      ).toEqual({ allowed: false, reason: "Sem permissão para editar item deste grupo" });
    });

    it("rejeita ajuste em lista ainda ativa", () => {
      expect(
        canAdjustClosedListItem({
          userId: "user-1",
          isGroupMember: true,
          listStatus: "active",
          listAtiva: true,
          itemComprado: true,
        }),
      ).toEqual({
        allowed: false,
        reason: "Ajuste retroativo permitido apenas para listas já fechadas",
      });
    });

    it("rejeita ajuste de item marcado como não comprado", () => {
      expect(
        canAdjustClosedListItem({
          userId: "user-1",
          isGroupMember: true,
          listStatus: "closed",
          listAtiva: false,
          itemComprado: false,
        }),
      ).toEqual({
        allowed: false,
        reason: "Apenas itens comprados podem ser ajustados retroativamente",
      });
    });

    it("permite ajuste para membro do grupo em item comprado de lista fechada", () => {
      expect(
        canAdjustClosedListItem({
          userId: "user-1",
          isGroupMember: true,
          listStatus: "closed",
          listAtiva: false,
          itemComprado: true,
        }),
      ).toEqual({ allowed: true });
    });
  });

  describe("computeRetroactiveItemAdjustment", () => {
    it("aumenta quantidade preservando preço unitário e recalcula total, lote, estoque e movimento de entrada", () => {
      const result = computeRetroactiveItemAdjustment({
        itemNome: "Leite Integral",
        currentQuantityNum: 2,
        unidade: "L",
        currentPrecoUnitario: 6.5,
        currentPrecoTotal: 13,
        newQuantidadeNum: 5,
        lotInitialQuantity: 2,
        lotRemainingQuantity: 1,
        currentStockQuantity: 4,
        otherBoughtItemsTotal: 87,
      });

      expect(result).toEqual({
        previousQuantityNum: 2,
        newQuantityNum: 5,
        unidade: "L",
        formattedQuantityLabel: "5 L",
        previousTotalPrice: 13,
        previousDesconto: 0,
        grossTotalPrice: 32.5,
        newDesconto: 0,
        newTotalPrice: 32.5,
        newUnitPrice: 6.5,
        conversionFactor: 1,
        lotConsumedQuantity: 1,
        newLotInitialQuantity: 5,
        newLotRemainingQuantity: 4,
        lotUnitCost: 6.5,
        stockQuantityDelta: 3,
        projectedStockQuantity: 7,
        projectedListTotal: 119.5,
        movementType: "ajuste_compra_entrada",
        movementQuantity: 3,
      });
    });

    it("reduz quantidade dentro do saldo não consumido do lote e gera movimento de saída de ajuste", () => {
      const result = computeRetroactiveItemAdjustment({
        itemNome: "Café Torrado",
        currentQuantityNum: 4,
        unidade: "Un",
        currentPrecoUnitario: 15,
        currentPrecoTotal: 60,
        newQuantidadeNum: 2,
        lotInitialQuantity: 4,
        lotRemainingQuantity: 3,
        currentStockQuantity: 5,
        otherBoughtItemsTotal: 40,
      });

      expect(result.newLotInitialQuantity).toBe(2);
      expect(result.newLotRemainingQuantity).toBe(1);
      expect(result.stockQuantityDelta).toBe(-2);
      expect(result.projectedStockQuantity).toBe(3);
      expect(result.newTotalPrice).toBe(30);
      expect(result.projectedListTotal).toBe(70);
      expect(result.movementType).toBe("ajuste_compra_saida");
      expect(result.movementQuantity).toBe(2);
    });

    it("bloqueia redução abaixo da quantidade já consumida do lote", () => {
      expect(() =>
        computeRetroactiveItemAdjustment({
          itemNome: "Arroz 5kg",
          currentQuantityNum: 5,
          unidade: "Un",
          currentPrecoUnitario: 25,
          currentPrecoTotal: 125,
          newQuantidadeNum: 2,
          lotInitialQuantity: 5,
          lotRemainingQuantity: 1,
          currentStockQuantity: 1,
        }),
      ).toThrow("Não é possível reduzir a quantidade para 2 pois 4 já foi consumido deste lote");
    });

    it("bloqueia redução em item legado sem lote quando saldo em estoque ficaria negativo", () => {
      expect(() =>
        computeRetroactiveItemAdjustment({
          itemNome: "Açúcar",
          currentQuantityNum: 5,
          unidade: "Kg",
          currentPrecoUnitario: 4,
          currentPrecoTotal: 20,
          newQuantidadeNum: 1,
          currentStockQuantity: 2,
        }),
      ).toThrow("Não é possível reduzir a quantidade pois o saldo atual em estoque (2) ficaria negativo");
    });

    it("ajusta apenas preço total e recalcula preço unitário sem alterar saldo de estoque", () => {
      const result = computeRetroactiveItemAdjustment({
        itemNome: "Azeite Extra Virgem",
        currentQuantityNum: 2,
        unidade: "Un",
        currentPrecoUnitario: 30,
        currentPrecoTotal: 60,
        newPrecoTotal: 75,
        lotInitialQuantity: 2,
        lotRemainingQuantity: 2,
        currentStockQuantity: 2,
        otherBoughtItemsTotal: 25,
      });

      expect(result.newQuantityNum).toBe(2);
      expect(result.newTotalPrice).toBe(75);
      expect(result.newUnitPrice).toBe(37.5);
      expect(result.lotUnitCost).toBe(37.5);
      expect(result.stockQuantityDelta).toBe(0);
      expect(result.projectedListTotal).toBe(100);
      expect(result.movementType).toBe("ajuste_compra_preco");
      expect(result.movementQuantity).toBe(0);
    });

    it("ajusta apenas preço unitário e recalcula preço total", () => {
      const result = computeRetroactiveItemAdjustment({
        itemNome: "Queijo Mussarela",
        currentQuantityNum: 0.5,
        unidade: "Kg",
        currentPrecoUnitario: 40,
        currentPrecoTotal: 20,
        newPrecoUnitario: 48,
        lotInitialQuantity: 0.5,
        lotRemainingQuantity: 0.5,
        currentStockQuantity: 0.5,
      });

      expect(result.newUnitPrice).toBe(48);
      expect(result.newTotalPrice).toBe(24);
      expect(result.movementType).toBe("ajuste_compra_preco");
    });

    it("limpa preço quando clearPrice é true", () => {
      const result = computeRetroactiveItemAdjustment({
        itemNome: "Sal Refinado",
        currentQuantityNum: 1,
        unidade: "Kg",
        currentPrecoUnitario: 4,
        currentPrecoTotal: 4,
        clearPrice: true,
        lotInitialQuantity: 1,
        lotRemainingQuantity: 1,
        currentStockQuantity: 1,
        otherBoughtItemsTotal: 50,
      });

      expect(result.newTotalPrice).toBeNull();
      expect(result.newUnitPrice).toBeNull();
      expect(result.lotUnitCost).toBeNull();
      expect(result.projectedListTotal).toBe(50);
      expect(result.movementType).toBe("ajuste_compra_preco");
    });

    it("aplica fator de conversão pack_size quando o lote foi criado convertido", () => {
      const result = computeRetroactiveItemAdjustment({
        itemNome: "Arroz Camil",
        currentQuantityNum: 2,
        unidade: "pct",
        currentPrecoUnitario: 25,
        currentPrecoTotal: 50,
        newQuantidadeNum: 3,
        packSize: 5,
        lotInitialQuantity: 10,
        lotRemainingQuantity: 7,
        currentStockQuantity: 7,
      });

      expect(result.conversionFactor).toBe(5);
      expect(result.newLotInitialQuantity).toBe(15);
      expect(result.newLotRemainingQuantity).toBe(12);
      expect(result.stockQuantityDelta).toBe(5);
      expect(result.projectedStockQuantity).toBe(12);
      expect(result.lotUnitCost).toBe(5);
      expect(result.movementType).toBe("ajuste_compra_entrada");
      expect(result.movementQuantity).toBe(5);
    });

    it("aplica desconto em R$ e % preservando valor bruto e R$ 0,00 líquido em desconto de 100%", () => {
      const brlResult = computeRetroactiveItemAdjustment({
        itemNome: "Queijo Prato",
        currentQuantityNum: 2,
        unidade: "Un",
        currentPrecoUnitario: 25,
        currentPrecoTotal: 50,
        newDesconto: 12.5,
        otherBoughtItemsTotal: 100,
      });
      expect(brlResult.grossTotalPrice).toBe(50);
      expect(brlResult.newDesconto).toBe(12.5);
      expect(brlResult.newTotalPrice).toBe(37.5);
      expect(brlResult.newUnitPrice).toBe(18.75);
      expect(brlResult.projectedListTotal).toBe(137.5);

      const fullDiscount = computeRetroactiveItemAdjustment({
        itemNome: "Brinde",
        currentQuantityNum: 1,
        unidade: "Un",
        currentPrecoUnitario: 20,
        currentPrecoTotal: 20,
        newDescontoPercentual: 100,
        otherBoughtItemsTotal: 50,
      });
      expect(fullDiscount.grossTotalPrice).toBe(20);
      expect(fullDiscount.newDesconto).toBe(20);
      expect(fullDiscount.newTotalPrice).toBe(0);
      expect(fullDiscount.newUnitPrice).toBe(0);
      expect(fullDiscount.projectedListTotal).toBe(50);

      expect(() =>
        computeRetroactiveItemAdjustment({
          itemNome: "Item",
          currentQuantityNum: 1,
          unidade: "Un",
          currentPrecoUnitario: 10,
          currentPrecoTotal: 10,
          newDesconto: 15,
        }),
      ).toThrow("Desconto");
    });

    it("valida entradas inválidas", () => {
      expect(() =>
        computeRetroactiveItemAdjustment({
          itemNome: "Item",
          currentQuantityNum: 1,
          unidade: "Un",
          currentPrecoUnitario: null,
          currentPrecoTotal: null,
        }),
      ).toThrow("Informe ao menos quantidade, preço ou desconto para ajustar o item");

      expect(() =>
        computeRetroactiveItemAdjustment({
          itemNome: "Item",
          currentQuantityNum: 1,
          unidade: "Un",
          currentPrecoUnitario: null,
          currentPrecoTotal: null,
          newQuantidadeNum: 0,
        }),
      ).toThrow("Quantidade deve ser maior que zero");

      expect(() =>
        computeRetroactiveItemAdjustment({
          itemNome: "Item",
          currentQuantityNum: 1,
          unidade: "Un",
          currentPrecoUnitario: null,
          currentPrecoTotal: null,
          newPrecoUnitario: -1,
        }),
      ).toThrow("Preço unitário não pode ser negativo");

      expect(() =>
        computeRetroactiveItemAdjustment({
          itemNome: "Item",
          currentQuantityNum: 1,
          unidade: "Un",
          currentPrecoUnitario: null,
          currentPrecoTotal: null,
          newPrecoTotal: -5,
        }),
      ).toThrow("Preço total não pode ser negativo");
    });
  });
});
