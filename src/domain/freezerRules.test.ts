import { describe, expect, it } from "vitest";
import {
  computeDefrostDeadlineIso,
  computeFreezerSummary,
  computeSuggestedFreezerExpiry,
  filterFreezerItems,
  formatDaysFrozenLabel,
  getFreezerExpiryAlert,
  getTotalAvailablePortions,
  normalizeFreezerUnit,
  parseFreezerTagsInput,
  type FreezerItem,
} from "./freezerRules";

const makeItem = (overrides: Partial<FreezerItem> = {}): FreezerItem => ({
  id: "item-1",
  group_id: "group-1",
  created_by: "user-1",
  nome: "Feijão Preto Cozido",
  origem: "caseiro",
  categoria_freezer: "pratos_prontos",
  tags: ["almoço", "caseiro"],
  data_congelamento: "2026-11-01",
  validade_congelado: "2027-01-30",
  dias_validade_descongelado: 3,
  sugestao_automatica_validade: true,
  quantidade: 3,
  unidade: "pote",
  porcoes_por_recipiente: 2,
  peso_estimado: 450,
  tipo_embalagem: "pote_plastico",
  compartimento: "gaveta_meio_1",
  status: "congelado",
  data_inicio_descongelamento: null,
  limite_consumo_descongelado: null,
  metodo_descongelamento: "microondas",
  observacoes: "Reaquecer com 50ml de água",
  created_at: "2026-11-01T12:00:00.000Z",
  updated_at: "2026-11-01T12:00:00.000Z",
  ...overrides,
});

describe("freezerRules", () => {
  it("calcula validade sugerida sem desvio de fuso horário", () => {
    expect(computeSuggestedFreezerExpiry("2026-11-01", "pratos_prontos")).toBe("2027-01-30");
    expect(computeSuggestedFreezerExpiry("2026-11-01", "carnes_aves_peixes")).toBe("2027-04-30");
    expect(computeSuggestedFreezerExpiry("2026-11-01", "legumes_vegetais")).toBe("2027-06-29");
  });

  it("calcula prazo de consumo após descongelamento", () => {
    const start = "2026-12-01T10:00:00.000Z";
    const deadline = computeDefrostDeadlineIso(start, 2);
    expect(deadline).toBe("2026-12-03T10:00:00.000Z");
  });

  it("formata tempo congelado em dias", () => {
    const now = new Date(2026, 10, 11, 15, 0, 0);
    expect(formatDaysFrozenLabel("2026-11-11", now)).toBe("Congelado hoje");
    expect(formatDaysFrozenLabel("2026-11-10", now)).toBe("Congelado há 1 dia");
    expect(formatDaysFrozenLabel("2026-11-01", now)).toBe("Congelado há 10 dias");
  });

  it("identifica alertas no freezer e na geladeira pós-descongelamento", () => {
    const now = new Date(2026, 11, 2, 12, 0, 0);

    const okItem = makeItem({ validade_congelado: "2027-02-01" });
    expect(getFreezerExpiryAlert(okItem, now).level).toBe("ok");

    const expiringItem = makeItem({ validade_congelado: "2026-12-10" });
    const expiringAlert = getFreezerExpiryAlert(expiringItem, now);
    expect(expiringAlert.level).toBe("warning");
    expect(expiringAlert.reason).toBe("freezer_expiring");

    const expiredItem = makeItem({ validade_congelado: "2026-12-01" });
    const expiredAlert = getFreezerExpiryAlert(expiredItem, now);
    expect(expiredAlert.level).toBe("error");
    expect(expiredAlert.reason).toBe("freezer_expired");

    const defrostUrgent = makeItem({
      status: "descongelando",
      limite_consumo_descongelado: new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString(),
    });
    const urgentAlert = getFreezerExpiryAlert(defrostUrgent, now);
    expect(urgentAlert.level).toBe("warning");
    expect(urgentAlert.reason).toBe("defrost_urgent");

    const defrostExpired = makeItem({
      status: "pronto",
      limite_consumo_descongelado: new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
    });
    expect(getFreezerExpiryAlert(defrostExpired, now).reason).toBe("defrost_expired");
  });

  it("calcula porções disponíveis e resumo consolidado ignorando itens finalizados", () => {
    const now = new Date(2026, 11, 2, 12, 0, 0);
    const items = [
      makeItem({ id: "1", quantidade: 3, porcoes_por_recipiente: 2, validade_congelado: "2027-03-01" }),
      makeItem({
        id: "2",
        quantidade: 2,
        porcoes_por_recipiente: 1,
        status: "descongelando",
        limite_consumo_descongelado: new Date(now.getTime() + 10 * 60 * 60 * 1000).toISOString(),
      }),
      makeItem({ id: "3", quantidade: 0, status: "consumido" }),
    ];

    expect(getTotalAvailablePortions(items[0])).toBe(6);
    const summary = computeFreezerSummary(items, now);
    expect(summary).toEqual({
      totalItems: 2,
      totalPortions: 8,
      defrostingCount: 1,
      readyCount: 0,
      alertCount: 1,
    });
  });

  it("filtra itens por busca, chip operacional, compartimento e histórico", () => {
    const now = new Date(2026, 11, 2, 12, 0, 0);
    const items = [
      makeItem({
        id: "prato",
        nome: "Lasanha Bolonhesa",
        categoria_freezer: "pratos_prontos",
        compartimento: "gaveta_meio_1",
        validade_congelado: "2027-03-01",
      }),
      makeItem({
        id: "carne",
        nome: "Filé de Frango",
        categoria_freezer: "carnes_aves_peixes",
        compartimento: "gaveta_superior_rapido",
        status: "descongelando",
        tags: ["proteina"],
        limite_consumo_descongelado: new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString(),
      }),
      makeItem({
        id: "hist",
        nome: "Caldo Verde",
        status: "consumido",
        quantidade: 0,
      }),
    ];

    expect(filterFreezerItems(items, { search: "", chip: "todos" }, now).map((i) => i.id)).toEqual([
      "carne",
      "prato",
    ]);
    expect(
      filterFreezerItems(items, { search: "proteina", chip: "todos" }, now).map((i) => i.id),
    ).toEqual(["carne"]);
    expect(
      filterFreezerItems(items, { search: "", chip: "pratos_prontos" }, now).map((i) => i.id),
    ).toEqual(["prato"]);
    expect(
      filterFreezerItems(items, { search: "", chip: "carnes" }, now).map((i) => i.id),
    ).toEqual(["carne"]);
    expect(
      filterFreezerItems(
        items,
        { search: "", chip: "por_gaveta", compartment: "gaveta_superior_rapido" },
        now,
      ).map((i) => i.id),
    ).toEqual(["carne"]);
    expect(
      filterFreezerItems(items, { search: "", chip: "historico" }, now).map((i) => i.id),
    ).toEqual(["hist"]);
  });

  it("normaliza tags e unidades de freezer", () => {
    expect(parseFreezerTagsInput(" low-carb, Almoço , low-carb , sem glúten ")).toEqual([
      "low-carb",
      "Almoço",
      "sem glúten",
    ]);
    expect(normalizeFreezerUnit("porcao")).toBe("porção");
    expect(normalizeFreezerUnit("pct")).toBe("pct");
    expect(normalizeFreezerUnit("desconhecida")).toBe("pote");
  });
});
