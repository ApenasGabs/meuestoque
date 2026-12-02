import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as webData from "../lib/webData";
import * as priceHistoryService from "./priceHistoryService";
import * as tendaService from "./tendaService";
import {
  findBestPriceForAlarm,
  findMatchingAlarmForItem,
  formatPriceAlarmNotificationMessage,
  getEffectiveListItemUnitPrice,
  isPriceBelowTarget,
  sendNativePriceNotification,
  shouldDispatchAlarmNotification,
  type PriceAlarm,
} from "./priceAlarmService";

const baseAlarm: PriceAlarm = {
  id: "alarm-1",
  groupId: "group-1",
  createdBy: "user-1",
  sourceType: "list",
  sourceItemId: "item-1",
  itemName: "Arroz Camil 5kg",
  baseProduct: "Arroz",
  targetPrice: 25.0,
  active: true,
  lastCheckedPrice: null,
  lastCheckedSource: null,
  lastCheckedAt: null,
  lastNotifiedPrice: null,
  lastNotifiedAt: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

describe("priceAlarmService", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("isPriceBelowTarget", () => {
    it("retorna true quando preco atual e positivo e menor que o limite", () => {
      expect(isPriceBelowTarget(24.99, 25)).toBe(true);
    });

    it("retorna false quando preco atual e igual ou maior que o limite, ou invalido", () => {
      expect(isPriceBelowTarget(25, 25)).toBe(false);
      expect(isPriceBelowTarget(27.5, 25)).toBe(false);
      expect(isPriceBelowTarget(0, 25)).toBe(false);
      expect(isPriceBelowTarget(-5, 25)).toBe(false);
      expect(isPriceBelowTarget(null, 25)).toBe(false);
    });
  });

  describe("getEffectiveListItemUnitPrice", () => {
    it("prioriza preco_unitario quando informado", () => {
      expect(
        getEffectiveListItemUnitPrice({
          preco: 50,
          preco_unitario: 22.5,
          quantidade_num: 2,
        }),
      ).toBe(22.5);
    });

    it("divide preco total por quantidade_num quando preco_unitario e nulo", () => {
      expect(
        getEffectiveListItemUnitPrice({
          preco: 30,
          preco_unitario: null,
          quantidade_num: 2,
        }),
      ).toBe(15);
    });
  });

  describe("formatPriceAlarmNotificationMessage", () => {
    it("inclui nome do item, preco atual, limite configurado e fonte", () => {
      const msg = formatPriceAlarmNotificationMessage({
        itemName: "Arroz Camil 5kg",
        currentPrice: 21.9,
        targetPrice: 25.0,
        source: "Lista de Compras",
      });

      expect(msg).toContain("Arroz Camil 5kg");
      expect(msg).toContain("R$ 21,90");
      expect(msg).toContain("R$ 25,00");
      expect(msg).toContain("Lista de Compras");
    });
  });

  describe("findMatchingAlarmForItem", () => {
    it("encontra alarme pelo sourceItemId ou nome normalizado", () => {
      expect(
        findMatchingAlarmForItem([baseAlarm], {
          groupId: "group-1",
          sourceType: "list",
          sourceItemId: "item-1",
          itemName: "Outro Nome",
        })?.id,
      ).toBe("alarm-1");

      expect(
        findMatchingAlarmForItem([baseAlarm], {
          groupId: "group-1",
          sourceType: "stock",
          sourceItemId: "stock-99",
          itemName: "arroz camil 5kg",
        })?.id,
      ).toBe("alarm-1");
    });

    it("nao casa itens com sourceItemId distinto do mesmo sourceType nem marca/tamanho divergente", () => {
      expect(
        findMatchingAlarmForItem([baseAlarm], {
          groupId: "group-1",
          sourceType: "list",
          sourceItemId: "item-2",
          itemName: "Arroz Camil 5kg",
        }),
      ).toBeNull();

      expect(
        findMatchingAlarmForItem([baseAlarm], {
          groupId: "group-1",
          sourceType: "stock",
          sourceItemId: "stock-2",
          itemName: "Arroz Tio João 1kg",
        }),
      ).toBeNull();

      expect(
        findMatchingAlarmForItem([baseAlarm], {
          groupId: "group-1",
          sourceType: "stock",
          sourceItemId: "stock-3",
          itemName: "Arroz Camil 1kg",
        }),
      ).toBeNull();

      const leiteAlarm: PriceAlarm = {
        ...baseAlarm,
        id: "alarm-leite",
        itemName: "Leite Integral 1L",
        baseProduct: "Leite Integral",
      };
      expect(
        findMatchingAlarmForItem([leiteAlarm], {
          groupId: "group-1",
          sourceType: "stock",
          sourceItemId: "stock-4",
          itemName: "Leite Condensado 395g",
        }),
      ).toBeNull();
    });

    it("permite fallback por baseProduct apenas para alarme custom sem marca/tamanho e aceita unidades equivalentes", () => {
      const genericCustomAlarm: PriceAlarm = {
        ...baseAlarm,
        id: "alarm-custom",
        sourceType: "custom",
        sourceItemId: null,
        itemName: "Arroz",
        baseProduct: "Arroz",
      };

      expect(
        findMatchingAlarmForItem([genericCustomAlarm], {
          groupId: "group-1",
          sourceType: "stock",
          sourceItemId: "stock-1",
          itemName: "Arroz Camil 5kg",
        })?.id,
      ).toBe("alarm-custom");

      const milkAlarm: PriceAlarm = {
        ...baseAlarm,
        id: "alarm-milk",
        itemName: "Leite Piracanjuba 1L",
        baseProduct: "Leite",
      };

      expect(
        findMatchingAlarmForItem([milkAlarm], {
          groupId: "group-1",
          sourceType: "stock",
          sourceItemId: "stock-5",
          itemName: "Leite Piracanjuba 1000ml",
        })?.id,
      ).toBe("alarm-milk");
    });
  });

  describe("shouldDispatchAlarmNotification", () => {
    it("dispara na primeira vez, quando cai ainda mais ou apos 24h", () => {
      expect(shouldDispatchAlarmNotification(baseAlarm, 23)).toBe(true);

      const notifiedRecently: PriceAlarm = {
        ...baseAlarm,
        lastNotifiedPrice: 23,
        lastNotifiedAt: "2026-12-02T10:00:00.000Z",
      };

      const twoHoursLater = new Date("2026-12-02T12:00:00.000Z").getTime();
      expect(shouldDispatchAlarmNotification(notifiedRecently, 23, twoHoursLater)).toBe(false);
      expect(shouldDispatchAlarmNotification(notifiedRecently, 21.5, twoHoursLater)).toBe(true);

      const twentyFiveHoursLater = new Date("2026-12-03T11:00:00.000Z").getTime();
      expect(shouldDispatchAlarmNotification(notifiedRecently, 23, twentyFiveHoursLater)).toBe(
        true,
      );
    });

    it("nao dispara para alarme pausado", () => {
      expect(shouldDispatchAlarmNotification({ ...baseAlarm, active: false }, 10)).toBe(false);
    });
  });

  describe("findBestPriceForAlarm", () => {
    it("seleciona o menor preco entre lista, historico de cotacoes, lotes e Tenda", async () => {
      vi.spyOn(priceHistoryService, "getPriceHistoryForBaseProduct").mockResolvedValueOnce([
        {
          loja: "nfce",
          filial_id: 0,
          filial_nome: "Pague Menos",
          produto_base: "Arroz",
          produto_nome: "Arroz Camil 5kg",
          preco: 24.5,
          data_cotacao: "2026-12-01",
        },
      ]);

      vi.spyOn(webData, "getStockLotsByStockItem").mockResolvedValueOnce([
        {
          id: "lot-1",
          stock_item_id: "stock-1",
          source_list_item_id: null,
          quantidade_inicial: 1,
          quantidade_restante: 1,
          unidade: "pct",
          custo_total: 26,
          custo_unitario: 26,
          fator_consumo: null,
          data_compra: "2026-11-28",
          data_validade: null,
          created_by: null,
          created_at: "2026-11-28T10:00:00.000Z",
        },
      ]);

      vi.spyOn(tendaService, "quoteShoppingItemOnTenda").mockResolvedValueOnce({
        itemName: "Arroz Camil 5kg",
        baseProduct: "Arroz",
        requestedBrand: "Camil",
        targetSize: { value: 5, unit: "kg" },
        startingFromPrice: 21.8,
        recommended: {
          id: 99,
          name: "Arroz Camil 5kg",
          brand: "Camil",
          price: 21.8,
          wholesalePrices: null,
          url: "https://tenda.com.br/arroz",
          thumbnail: null,
          inStock: true,
        },
        sameBrandOffer: null,
        cheaperAlternativeOffer: null,
        options: [],
        totalFound: 1,
      });
      vi.spyOn(priceHistoryService, "recordStorePriceHistory").mockResolvedValueOnce(undefined);

      const best = await findBestPriceForAlarm(baseAlarm, {
        listItems: [
          {
            id: "item-1",
            nome: "Arroz Camil 5kg",
            quantidade: "1 pct",
            categoria: "Grãos",
            comprado: false,
            preco: 25.9,
            preco_unitario: 25.9,
            preco_total: 25.9,
            quantidade_num: 1,
            criado_por: null,
            list_id: "list-1",
            criado_em: "2026-12-01T08:00:00.000Z",
          },
        ],
        stockItems: [
          {
            id: "stock-1",
            group_id: "group-1",
            nome: "Arroz Camil 5kg",
            categoria: "Grãos",
            unidade: "pct",
            quantidade: 1,
            quantidade_minima: 1,
            tamanho_porcao: 1,
            na_lista: false,
            auto_adicionar_lista: false,
            consumo_frequencia: "weekly",
            consumo_valor: 0,
            data_compra: null,
            data_validade: null,
            data_validade_alerta: null,
            validade_nao_aplica: true,
            ultimo_consumo_auto_em: null,
            criado_em: "2026-12-01T08:00:00.000Z",
            atualizado_em: "2026-12-01T08:00:00.000Z",
            pack_label: null,
            pack_size: null,
            product_id: null,
          },
        ],
        tendaBranch: {
          branchId: 40,
          branchName: "Ceasa Campinas",
          deliveryPrice: 14.9,
          deliveryDays: 1,
          address: "Rua X",
          available: true,
        },
      });

      expect(best).not.toBeNull();
      expect(best?.price).toBe(21.8);
      expect(best?.source).toContain("Tenda");
    });

    it("ignora candidatos da lista e do historico com marca ou tamanho divergente", async () => {
      vi.spyOn(priceHistoryService, "getPriceHistoryForBaseProduct").mockResolvedValueOnce([
        {
          loja: "nfce",
          filial_id: 0,
          filial_nome: "Atacadao",
          produto_base: "Arroz",
          produto_nome: "Arroz Tio João 1kg",
          preco: 6.9,
          data_cotacao: "2026-12-01",
        },
      ]);

      const best = await findBestPriceForAlarm(baseAlarm, {
        listItems: [
          {
            id: "item-other",
            nome: "Arroz Tio João 1kg",
            quantidade: "1 pct",
            categoria: "Grãos",
            comprado: false,
            preco: 7.5,
            preco_unitario: 7.5,
            preco_total: 7.5,
            quantidade_num: 1,
            criado_por: null,
            list_id: "list-1",
            criado_em: "2026-12-01T08:00:00.000Z",
          },
        ],
        stockItems: [],
      });

      expect(best).toBeNull();
    });
  });

  describe("sendNativePriceNotification", () => {
    it("dispara Notification nativa quando permissao e granted", () => {
      const notificationSpy = vi.fn();
      class MockNotification {
        static permission: NotificationPermission = "granted";
        constructor(title: string, options?: NotificationOptions) {
          notificationSpy(title, options);
        }
      }
      vi.stubGlobal("Notification", MockNotification);

      const sent = sendNativePriceNotification({
        alarmId: "alarm-1",
        itemName: "Café Pilão 500g",
        currentPrice: 14.5,
        targetPrice: 18.0,
        source: "Lista de Compras",
      });

      expect(sent).toBe(true);
      expect(notificationSpy).toHaveBeenCalledTimes(1);
      const [title, options] = notificationSpy.mock.calls[0] as [string, NotificationOptions];
      expect(title).toContain("Café Pilão 500g");
      expect(options.body).toContain("R$ 14,50");
      expect(options.body).toContain("R$ 18,00");
    });

    it("nao dispara Notification quando permissao nao esta granted", () => {
      class MockNotificationDenied {
        static permission: NotificationPermission = "denied";
      }
      vi.stubGlobal("Notification", MockNotificationDenied);

      const sent = sendNativePriceNotification({
        alarmId: "alarm-1",
        itemName: "Café Pilão 500g",
        currentPrice: 14.5,
        targetPrice: 18.0,
        source: "Lista de Compras",
      });

      expect(sent).toBe(false);
    });
  });
});
