import { describe, expect, it } from "vitest";
import {
  ALL_BEVERAGE_TYPES,
  BEVERAGE_TYPE_PRESETS,
  computeBeverageConsumption,
  computeBeverageSummary,
  computeOpenDeadlineIso,
  DEFAULT_BEVERAGE_DOSE_ML,
  filterBeverageItems,
  formatBeveragePackagingPlural,
  formatVolumeMl,
  getBeverageAlert,
  getNextThermalState,
  getRemainingDosesInCurrentUnit,
  getTotalAvailableVolumeMl,
  getTotalRemainingDoses,
  parseBeverageTagsInput,
  type BeverageItem,
} from "./beverageRules";

const makeBeverage = (overrides: Partial<BeverageItem> = {}): BeverageItem => ({
  id: "bev-1",
  group_id: "g1",
  created_by: "u1",
  nome: "José Cuervo Ouro",
  marca: "José Cuervo",
  classificacao: "alcoolica",
  tipo_bebida: "tequila",
  teor_alcoolico: 38,
  quantidade: 1,
  volume_ml: 750,
  volume_restante_ml: 750,
  dose_padrao_ml: DEFAULT_BEVERAGE_DOSE_ML,
  tipo_embalagem: "garrafa_vidro",
  local_armazenamento: "bar_armario",
  estado_termico: "ambiente",
  status: "fechada",
  data_validade: null,
  validade_nao_aplica: true,
  data_abertura: null,
  dias_validade_aberta: null,
  limite_consumo_aberta: null,
  tags: [],
  observacoes: null,
  created_at: "2026-12-20T00:00:00.000Z",
  updated_at: "2026-12-20T00:00:00.000Z",
  ...overrides,
});

describe("beverageRules", () => {
  it("defines presets for all 24 alcoholic and non-alcoholic types", () => {
    expect(ALL_BEVERAGE_TYPES).toHaveLength(24);
    for (const type of ALL_BEVERAGE_TYPES) {
      expect(BEVERAGE_TYPE_PRESETS[type]).toBeDefined();
      expect(BEVERAGE_TYPE_PRESETS[type].defaultDoseMl).toBe(50);
    }
    expect(BEVERAGE_TYPE_PRESETS.tequila.classificacao).toBe("alcoolica");
    expect(BEVERAGE_TYPE_PRESETS.licor.classificacao).toBe("alcoolica");
    expect(BEVERAGE_TYPE_PRESETS.saque.classificacao).toBe("alcoolica");
    expect(BEVERAGE_TYPE_PRESETS.refrigerante.classificacao).toBe("nao_alcoolica");
  });

  it("consumes 2 doses (100 ml) of a sealed tequila bottle and opens it automatically", () => {
    const tequila = makeBeverage();
    const now = new Date("2026-12-20T22:00:00.000Z");

    const plan = computeBeverageConsumption(tequila, 2 * tequila.dose_padrao_ml, now);

    expect(plan.volumeConsumedMl).toBe(100);
    expect(plan.dosesConsumed).toBe(2);
    expect(plan.nextStatus).toBe("aberta");
    expect(plan.openedAutomatically).toBe(true);
    expect(plan.nextQuantity).toBe(1);
    expect(plan.nextVolumeRemainingMl).toBe(650);
    expect(plan.nextDataAbertura).toBe(now.toISOString());
    expect(plan.unitsFinished).toBe(0);
  });

  it("rolls over to the next sealed bottle when the open bottle is finished exactly", () => {
    const wine = makeBeverage({
      nome: "Malbec Reserva",
      tipo_bebida: "vinho",
      quantidade: 2,
      volume_ml: 750,
      volume_restante_ml: 150,
      status: "aberta",
      data_abertura: "2026-12-19T20:00:00.000Z",
      dias_validade_aberta: 4,
      limite_consumo_aberta: "2026-12-23T20:00:00.000Z",
    });

    const plan = computeBeverageConsumption(wine, 150, new Date("2026-12-20T22:00:00.000Z"));

    expect(plan.volumeConsumedMl).toBe(150);
    expect(plan.nextQuantity).toBe(1);
    expect(plan.nextVolumeRemainingMl).toBe(750);
    expect(plan.nextStatus).toBe("fechada");
    expect(plan.unitsFinished).toBe(1);
    expect(plan.nextDataAbertura).toBeNull();
    expect(plan.nextLimiteConsumoAberta).toBeNull();
  });

  it("marks the last bottle as consumida when volume reaches zero", () => {
    const tequila = makeBeverage({
      quantidade: 1,
      volume_ml: 750,
      volume_restante_ml: 100,
      status: "aberta",
      data_abertura: "2026-12-10T20:00:00.000Z",
    });

    const plan = computeBeverageConsumption(tequila, 100);

    expect(plan.nextStatus).toBe("consumida");
    expect(plan.nextQuantity).toBe(0);
    expect(plan.nextVolumeRemainingMl).toBe(0);
    expect(plan.unitsFinished).toBe(1);
  });

  it("computes total available volume and remaining doses accurately", () => {
    const item = makeBeverage({
      quantidade: 2,
      volume_ml: 750,
      volume_restante_ml: 650,
      dose_padrao_ml: 50,
      status: "aberta",
    });

    expect(getTotalAvailableVolumeMl(item)).toBe(1400);
    expect(getRemainingDosesInCurrentUnit(item)).toBe(13);
    expect(getTotalRemainingDoses(item)).toBe(28);
    expect(formatVolumeMl(1400)).toBe("1,4 L");
    expect(formatVolumeMl(650)).toBe("650 ml");
  });

  it("evaluates expiration and post-opening alerts", () => {
    const now = new Date("2026-12-20T12:00:00.000Z");

    const expired = makeBeverage({
      validade_nao_aplica: false,
      data_validade: "2026-12-18",
    });
    expect(getBeverageAlert(expired, now).level).toBe("error");
    expect(getBeverageAlert(expired, now).reason).toBe("expired");

    const expiring = makeBeverage({
      validade_nao_aplica: false,
      data_validade: "2026-12-25",
    });
    expect(getBeverageAlert(expiring, now).level).toBe("warning");
    expect(getBeverageAlert(expiring, now).reason).toBe("expiring");

    const openUrgent = makeBeverage({
      status: "aberta",
      limite_consumo_aberta: "2026-12-20T20:00:00.000Z",
    });
    expect(getBeverageAlert(openUrgent, now).level).toBe("warning");
    expect(getBeverageAlert(openUrgent, now).reason).toBe("open_urgent");

    const openExpired = makeBeverage({
      status: "aberta",
      limite_consumo_aberta: "2026-12-20T10:00:00.000Z",
    });
    expect(getBeverageAlert(openExpired, now).level).toBe("error");
    expect(getBeverageAlert(openExpired, now).reason).toBe("open_expired");
  });

  it("computes open deadline and summary metrics", () => {
    const deadline = computeOpenDeadlineIso("2026-12-20T12:00:00.000Z", 4);
    expect(deadline).toBe("2026-12-24T12:00:00.000Z");
    expect(computeOpenDeadlineIso("2026-12-20T12:00:00.000Z", null)).toBeNull();

    const summary = computeBeverageSummary(
      [
        makeBeverage({ id: "1", classificacao: "alcoolica", estado_termico: "ambiente" }),
        makeBeverage({
          id: "2",
          nome: "Coca-Cola",
          classificacao: "nao_alcoolica",
          tipo_bebida: "refrigerante",
          teor_alcoolico: null,
          volume_ml: 2000,
          volume_restante_ml: 1500,
          estado_termico: "gelada",
          status: "aberta",
          validade_nao_aplica: false,
          data_validade: "2026-12-22",
        }),
        makeBeverage({ id: "3", status: "consumida", quantidade: 0, volume_restante_ml: 0 }),
      ],
      new Date("2026-12-20T12:00:00.000Z"),
    );

    expect(summary.totalItems).toBe(2);
    expect(summary.totalUnits).toBe(2);
    expect(summary.totalVolumeMl).toBe(2250);
    expect(summary.alcoholicCount).toBe(1);
    expect(summary.nonAlcoholicCount).toBe(1);
    expect(summary.chilledCount).toBe(1);
    expect(summary.openCount).toBe(1);
    expect(summary.alertCount).toBe(1);
  });

  it("handles non-finite requestedVolumeMl and invalid volume_ml safely without NaN", () => {
    const tequila = makeBeverage();
    const nanPlan = computeBeverageConsumption(tequila, Number.NaN);
    expect(nanPlan.volumeConsumedMl).toBe(0);
    expect(nanPlan.nextQuantity).toBe(1);
    expect(nanPlan.nextVolumeRemainingMl).toBe(750);

    const zeroVolPlan = computeBeverageConsumption(makeBeverage({ volume_ml: 0 }), 50);
    expect(zeroVolPlan.volumeConsumedMl).toBe(0);
    expect(zeroVolPlan.nextQuantity).toBe(1);
  });

  it("filters beverages by chip, accent-insensitive search, and storage location", () => {
    const now = new Date("2026-12-20T12:00:00.000Z");
    const items: BeverageItem[] = [
      makeBeverage({ id: "1", nome: "José Cuervo Ouro", tipo_bebida: "tequila", estado_termico: "ambiente" }),
      makeBeverage({
        id: "2",
        nome: "Água Tônica Zero",
        marca: "Schweppes",
        classificacao: "nao_alcoolica",
        tipo_bebida: "agua_tonica",
        teor_alcoolico: null,
        estado_termico: "gelada",
        local_armazenamento: "geladeira",
        validade_nao_aplica: false,
        data_validade: "2026-12-25",
      }),
      makeBeverage({ id: "3", nome: "Vinho Antigo", status: "descartada", quantidade: 0 }),
    ];

    expect(filterBeverageItems(items, { search: "tequila", chip: "todas" }, now)).toHaveLength(1);
    expect(filterBeverageItems(items, { search: "agua tonica", chip: "geladas" }, now)).toHaveLength(1);
    expect(filterBeverageItems(items, { search: "", chip: "vencendo" }, now).map((i) => i.id)).toEqual(["2"]);
    expect(filterBeverageItems(items, { search: "", chip: "historico" }, now).map((i) => i.id)).toEqual(["3"]);
    expect(getNextThermalState("ambiente")).toBe("gelando");
    expect(getNextThermalState("gelando")).toBe("gelada");
    expect(getNextThermalState("gelada")).toBe("ambiente");
    expect(formatBeveragePackagingPlural("lata", 6)).toBe("latas");
    expect(formatBeveragePackagingPlural("garrafa_vidro", 1)).toBe("garrafa");
    expect(parseBeverageTagsInput("tinto, Tinto, reserva")).toEqual(["tinto", "reserva"]);
  });
});
