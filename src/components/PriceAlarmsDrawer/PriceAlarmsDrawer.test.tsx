import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as webData from "../../lib/webData";
import * as priceAlarmService from "../../services/priceAlarmService";
import { useAuthStore } from "../../stores/authStore";
import { useGroupStore } from "../../stores/groupStore";
import { usePriceAlarmStore } from "../../stores/priceAlarmStore";
import { useStockStore } from "../../stores/stockStore";
import { PriceAlarmsDrawer } from "./PriceAlarmsDrawer";

describe("PriceAlarmsDrawer", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    usePriceAlarmStore.getState().resetStore();
    useAuthStore.setState({ userId: "user-1", userName: "Gabriel" });
    useGroupStore.setState({ groupId: "group-1", listId: "list-1", groupName: "Casa" });
    useStockStore.setState({
      items: [
        {
          id: "stock-1",
          group_id: "group-1",
          nome: "Café Pilão 500g",
          categoria: "Mercearia",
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
          criado_em: "2026-12-01T10:00:00.000Z",
          atualizado_em: "2026-12-01T10:00:00.000Z",
          pack_label: null,
          pack_size: null,
          product_id: null,
        },
      ],
    });

    vi.spyOn(webData, "loadListItems").mockResolvedValue([
      {
        id: "list-item-1",
        nome: "Arroz Camil 5kg",
        quantidade: "1 pct",
        categoria: "Grãos",
        comprado: false,
        preco: 21.5,
        preco_unitario: 21.5,
        preco_total: 21.5,
        quantidade_num: 1,
        criado_por: "user-1",
        list_id: "list-1",
        criado_em: "2026-12-01T10:00:00.000Z",
      },
    ]);
    vi.spyOn(priceAlarmService, "upsertPriceAlarmInSupabase").mockResolvedValue(undefined);
    vi.spyOn(priceAlarmService, "deletePriceAlarmInSupabase").mockResolvedValue(undefined);
  });

  it("permite adicionar, editar, verificar e excluir alarmes na central", async () => {
    usePriceAlarmStore.getState().setIncludeTendaCheck(false);
    usePriceAlarmStore.getState().openDrawer();

    render(<PriceAlarmsDrawer />);

    await waitFor(() => {
      expect(screen.getByTestId("price-alarms-drawer")).toBeInTheDocument();
    });

    // Adiciona alarme selecionando item da lista
    const select = screen.getByTestId("price-alarm-item-select");
    fireEvent.change(select, { target: { value: "list::list-item-1" } });

    const targetInput = screen.getByTestId("price-alarm-target-input") as HTMLInputElement;
    fireEvent.change(targetInput, { target: { value: "25,00" } });

    vi.spyOn(priceAlarmService, "findBestPriceForAlarm").mockResolvedValue({
      price: 21.5,
      source: "Lista de Compras",
      observedAt: "2026-12-02T10:00:00.000Z",
    });

    fireEvent.click(screen.getByTestId("price-alarm-save-button"));

    await waitFor(() => {
      expect(usePriceAlarmStore.getState().alarms).toHaveLength(1);
    });

    const alarm = usePriceAlarmStore.getState().alarms[0];
    const alarmCard = screen.getByTestId(`price-alarm-card-${alarm.id}`);
    expect(alarmCard).toBeInTheDocument();
    expect(within(alarmCard).getByText("Abaixo do limite")).toBeInTheDocument();
    expect(screen.getByTestId("price-alarms-unread-count")).toHaveTextContent("1 disparo");

    const notification = usePriceAlarmStore.getState().notifications[0];
    const notificationCard = screen.getByTestId(`price-alarm-notification-${notification.id}`);
    expect(within(notificationCard).getByText("Arroz Camil 5kg")).toBeInTheDocument();
    expect(within(notificationCard).getByText("R$ 21,50")).toBeInTheDocument();
    expect(within(notificationCard).getByText("R$ 25,00")).toBeInTheDocument();
    const markReadBtn = screen.getByTestId(`mark-notification-read-${notification.id}`);
    expect(markReadBtn.parentElement?.className).toContain("flex");
    expect(markReadBtn.parentElement?.className).toContain("flex-row");

    // Edita o limite do alarme
    fireEvent.click(screen.getByTestId(`price-alarm-edit-${alarm.id}`));
    fireEvent.change(screen.getByTestId("price-alarm-target-input"), {
      target: { value: "19,90" },
    });
    fireEvent.click(screen.getByTestId("price-alarm-save-button"));

    await waitFor(() => {
      expect(usePriceAlarmStore.getState().alarms[0].targetPrice).toBe(19.9);
    });

    // Exclui o alarme
    fireEvent.click(screen.getByTestId(`price-alarm-delete-${alarm.id}`));

    await waitFor(() => {
      expect(usePriceAlarmStore.getState().alarms).toHaveLength(0);
      expect(screen.getByTestId("price-alarms-empty")).toBeInTheDocument();
    });
  });

  it("preenche o formulario automaticamente quando aberto com draftContext e limpa rascunho ao fechar", async () => {
    usePriceAlarmStore.getState().openDrawer({
      sourceType: "stock",
      sourceItemId: "stock-1",
      itemName: "Café Pilão 500g",
      currentPrice: 16.5,
    });

    render(<PriceAlarmsDrawer />);

    await waitFor(() => {
      const nameInput = screen.getByTestId("price-alarm-name-input") as HTMLInputElement;
      const targetInput = screen.getByTestId("price-alarm-target-input") as HTMLInputElement;
      expect(nameInput.value).toBe("Café Pilão 500g");
      expect(targetInput.value).toBe("16,50");
    });

    // Fecha o drawer via ESC (simulando overlay/ESC) e reabre pela Navbar sem draftContext
    fireEvent.keyDown(window, { key: "Escape" });
    usePriceAlarmStore.getState().openDrawer();

    await waitFor(() => {
      const nameInput = screen.getByTestId("price-alarm-name-input") as HTMLInputElement;
      const targetInput = screen.getByTestId("price-alarm-target-input") as HTMLInputElement;
      expect(nameInput.value).toBe("");
      expect(targetInput.value).toBe("");
    });
  });
});
