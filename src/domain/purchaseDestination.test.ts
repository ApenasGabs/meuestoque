import { describe, expect, it } from "vitest";
import {
  getPurchaseDestinationLabel,
  inferPurchaseDestination,
  isPurchaseDestination,
} from "./purchaseDestination";

describe("purchaseDestination", () => {
  it("validates canonical destinations", () => {
    expect(isPurchaseDestination("stock")).toBe(true);
    expect(isPurchaseDestination("freezer")).toBe(true);
    expect(isPurchaseDestination("beverage")).toBe(true);
    expect(isPurchaseDestination("despensa")).toBe(false);
    expect(isPurchaseDestination(null)).toBe(false);
  });

  it("infers freezer for Congelados and beverage for Adega/Bebidas", () => {
    expect(inferPurchaseDestination("Congelados")).toBe("freezer");
    expect(inferPurchaseDestination("congelado")).toBe("freezer");
    expect(inferPurchaseDestination("Freezer")).toBe("freezer");
    expect(inferPurchaseDestination("Adega")).toBe("beverage");
    expect(inferPurchaseDestination("Bebidas")).toBe("beverage");
    expect(inferPurchaseDestination("Laticínios")).toBe("stock");
    expect(inferPurchaseDestination(null)).toBe("stock");
  });

  it("prioritizes explicit destination over category inference", () => {
    expect(inferPurchaseDestination("Bebidas", "stock")).toBe("stock");
    expect(inferPurchaseDestination("Mercearia", "freezer")).toBe("freezer");
    expect(inferPurchaseDestination("Outros", "beverage")).toBe("beverage");
  });

  it("returns localized full and short labels", () => {
    expect(getPurchaseDestinationLabel("stock")).toBe("Estoque / Despensa");
    expect(getPurchaseDestinationLabel("stock", true)).toBe("Estoque");
    expect(getPurchaseDestinationLabel("freezer", true)).toBe("Congelados");
    expect(getPurchaseDestinationLabel("beverage", true)).toBe("Adega");
  });
});
