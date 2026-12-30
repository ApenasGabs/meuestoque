import { describe, expect, it } from "vitest";
import {
  formatBrl,
  formatDateTimePtBr,
  formatDecimalPtBr,
  formatIsoDatePtBr,
} from "./formatters";
import { parseInlineMarkdown } from "./inlineMarkdown";
import {
  computeExpiryWindowCutoff,
  countStockAlerts,
  getStockExpiryBadgeInfo,
  getStockPercent,
  getStockProgressColor,
  isStockExpiring,
  isStockItemExpiring,
  isStockLow,
  isStockOut,
  normalizeExpiryAlertWindow,
} from "./stockStatus";

describe("stockStatus", () => {
  it("trata quantidade igual ao minimo como OK (nao baixo) e barra verde", () => {
    expect(isStockOut(2)).toBe(false);
    expect(isStockLow(2, 2)).toBe(false);
    expect(getStockPercent(2, 2)).toBe(100);
    expect(getStockProgressColor(2, 2)).toBe("bg-success");
  });

  it("trata quantidade entre 0 e minStock como baixo com barra amarela", () => {
    expect(isStockLow(0.5, 1)).toBe(true);
    expect(getStockProgressColor(0.5, 1)).toBe("bg-warning");
  });

  it("nao conta itens zerados duas vezes em countStockAlerts", () => {
    const counts = countStockAlerts([
      { quantity: 0, minStock: 1 },
      { quantity: 0.3, minStock: 1 },
      { quantity: 0.5, minStock: 1 },
      { quantity: 2, minStock: 2 },
      { quantity: 3, minStock: 1 },
    ]);

    expect(counts).toEqual({
      lowCount: 2,
      outCount: 1,
      warningCount: 3,
    });
  });

  it("detecta itens vencidos ou vencendo em ate 7 dias", () => {
    const ref = new Date("2026-12-08T12:00:00");
    expect(isStockExpiring("2026-12-07", 7, ref)).toBe(true);
    expect(isStockExpiring("2026-12-15", 7, ref)).toBe(true);
    expect(isStockExpiring("2026-12-16", 7, ref)).toBe(false);
    expect(isStockExpiring(null, 7, ref)).toBe(false);
  });

  it("normaliza janela de alerta e combina dias e horas para altamente pereciveis", () => {
    expect(normalizeExpiryAlertWindow()).toEqual({ days: 7, hours: null });
    expect(normalizeExpiryAlertWindow({ days: 500, hours: 0 })).toEqual({
      days: 365,
      hours: null,
    });
    expect(normalizeExpiryAlertWindow({ days: 0, hours: 12 })).toEqual({
      days: 0,
      hours: 12,
    });

    const ref = new Date(2026, 11, 8, 18, 0, 0);
    const shortCutoff = computeExpiryWindowCutoff({ days: 0, hours: 12 }, ref);
    expect(shortCutoff.cutoffIsoDate).toBe("2026-12-09");
    expect(
      isStockExpiring("2026-12-09T04:00:00", { days: 0, hours: 12, referenceDate: ref }),
    ).toBe(true);
    expect(
      isStockExpiring("2026-12-09T08:00:00", { days: 0, hours: 12, referenceDate: ref }),
    ).toBe(false);
  });

  it("ignora itens com quantidade <= 0 ou validade_nao_aplica em isStockExpiring e isStockItemExpiring", () => {
    const ref = new Date("2026-12-08T12:00:00");
    expect(
      isStockExpiring("2026-12-09", { days: 7, quantity: 0, referenceDate: ref }),
    ).toBe(false);
    expect(
      isStockExpiring("2026-12-09", { days: 7, quantity: -1, referenceDate: ref }),
    ).toBe(false);
    expect(
      isStockExpiring("2026-12-09", { days: 7, validadeNaoAplica: true, referenceDate: ref }),
    ).toBe(false);

    expect(
      isStockItemExpiring(
        { quantidade: 0, data_validade_alerta: "2026-12-09", validade_nao_aplica: false },
        { days: 7, hours: null },
        ref,
      ),
    ).toBe(false);
    expect(
      isStockItemExpiring(
        { quantidade: 2, data_validade_alerta: "2026-12-20", validade_nao_aplica: false },
        { days: 15, hours: null },
        ref,
      ),
    ).toBe(true);
    expect(
      isStockItemExpiring(
        { quantidade: 2, data_validade_alerta: "2026-12-09", validade_nao_aplica: true },
        { days: 15, hours: null },
        ref,
      ),
    ).toBe(false);
  });

  it("getStockExpiryBadgeInfo calcula badge conforme janela e ignora quantidade <= 0 ou nao aplicavel", () => {
    const ref = new Date("2026-12-08T12:00:00");

    expect(
      getStockExpiryBadgeInfo(
        { quantity: 0, validityDate: "2026-12-07" },
        { days: 7, hours: null },
        ref,
      ),
    ).toBeNull();
    expect(
      getStockExpiryBadgeInfo(
        { quantity: 2, validityDate: "2026-12-07", validadeNaoAplica: true },
        { days: 7, hours: null },
        ref,
      ),
    ).toBeNull();
    expect(
      getStockExpiryBadgeInfo(
        { quantity: 2, validityDate: "2026-12-07" },
        { days: 7, hours: null },
        ref,
      ),
    ).toEqual({ label: "Vencido!", variant: "error", daysRemaining: -1 });
    expect(
      getStockExpiryBadgeInfo(
        { quantity: 2, validityDate: "2026-12-08" },
        { days: 7, hours: null },
        ref,
      ),
    ).toEqual({ label: "Vence hoje!", variant: "error", daysRemaining: 0 });
    expect(
      getStockExpiryBadgeInfo(
        { quantity: 2, validityDate: "2026-12-20" },
        { days: 7, hours: null },
        ref,
      ),
    ).toBeNull();
    expect(
      getStockExpiryBadgeInfo(
        { quantity: 2, validityDate: "2026-12-20" },
        { days: 14, hours: null },
        ref,
      ),
    ).toEqual({ label: "Vence em 12d", variant: "warning", daysRemaining: 12 });
    expect(
      getStockExpiryBadgeInfo(
        { quantity: 2, validityDate: "2026-12-09T06:00:00" },
        { days: 0, hours: 24 },
        ref,
      ),
    ).toEqual({ label: "Vence em 18h", variant: "warning", daysRemaining: 1 });
  });
});

describe("formatters e inlineMarkdown", () => {
  it("formata BRL e decimais no padrao pt-BR", () => {
    expect(formatBrl(26.9)).toBe("R$ 26,90");
    expect(formatBrl(1250.5)).toBe("R$ 1.250,50");
    expect(formatDecimalPtBr(1.5)).toBe("1,5");
    expect(formatDecimalPtBr(0.3)).toBe("0,3");
  });

  it("formata datas ISO e timestamps no padrao pt-BR DD/MM/YYYY", () => {
    expect(formatIsoDatePtBr("2026-12-03")).toBe("03/12/2026");
    expect(formatIsoDatePtBr(null)).toBe("não informada");
    expect(formatDateTimePtBr(null)).toBe("Sem data");
    expect(formatDateTimePtBr("2026-12-03T13:30:00Z")).toMatch(/^\d{2}\/\d{2}\/2026,\s*\d{2}:\d{2}$/);
  });

  it("converte negrito, codigo e links markdown em tokens seguros", () => {
    const tokens = parseInlineMarkdown("**mcp:** suportar `structuredContent` em [docs](https://example.com)");
    expect(tokens).toEqual([
      { type: "bold", value: "mcp:" },
      { type: "text", value: " suportar " },
      { type: "code", value: "structuredContent" },
      { type: "text", value: " em docs" },
    ]);
  });
});
