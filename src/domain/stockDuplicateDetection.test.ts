import { describe, expect, it } from "vitest";
import { findDuplicateStockClusters } from "./stockDuplicateDetection";

describe("findDuplicateStockClusters", () => {
  it("agrupa marcas legadas do mesmo produto base (Arroz Tipo 1 Camil + Namorado) sem misturar Arroz Integral", () => {
    const clusters = findDuplicateStockClusters([
      {
        id: "id-camil",
        nome: "Arroz Tipo 1 Camil 5kg",
        quantidade: 10,
        unidade: "Kg",
        packSize: 5,
        packLabel: "pct",
      },
      {
        id: "id-namorado",
        nome: "Arroz Tipo 1 Namorado 5kg",
        quantidade: 5,
        unidade: "Kg",
        packSize: 5,
        packLabel: "pct",
      },
      {
        id: "id-integral",
        nome: "Arroz Integral Tio João 1kg",
        quantidade: 2,
        unidade: "Kg",
        packSize: 1,
        packLabel: "pct",
      },
    ]);

    expect(clusters).toHaveLength(1);
    expect(clusters[0].targetBaseName).toBe("Arroz Tipo 1");
    expect(clusters[0].targetItemId).toBe("id-camil");
    expect(clusters[0].sourceItemIds).toEqual(["id-namorado"]);
    expect(clusters[0].totalQuantity).toBe(15);
    expect(clusters[0].consolidatedDisplayText).toBe("15 kg · 3 pct de 5 kg");
    expect(clusters[0].items.map((item) => item.inferredBrand)).toEqual(["Camil", "Namorado"]);
  });

  it("não agrupa itens com unidades incompatíveis", () => {
    const clusters = findDuplicateStockClusters([
      { id: "a", nome: "Feijão Preto Camil", quantidade: 2, unidade: "Kg" },
      { id: "b", nome: "Feijão Preto Rosalito", quantidade: 1, unidade: "Un" },
    ]);

    expect(clusters).toHaveLength(0);
  });
});
