import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ShoppingListItem } from "./ShoppingListItem";
import type { InventoryProduct, InventoryShoppingListItem } from "../../types";

const mockItem: InventoryShoppingListItem = {
  id: "item-123",
  productId: "prod-123",
  quantity: 2,
  checked: false,
  price: 15.5,
};

const mockProduct: InventoryProduct = {
  id: "prod-123",
  name: "Arroz Branco 5kg",
  quantity: 2,
  minStock: 1,
  categoryId: "Outros",
  unit: "Un",
};

describe("ShoppingListItem - Edicao de Nome", () => {
  it("nao exibe botao de editar quando onUpdateName nao e fornecido", () => {
    render(
      <ShoppingListItem
        item={mockItem}
        product={mockProduct}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    expect(screen.getByText("Arroz Branco 5kg")).toBeInTheDocument();
    expect(screen.queryByTestId(`edit-item-name-${mockItem.id}`)).not.toBeInTheDocument();
  });

  it("exibe o nome do produto e o botao de edicao estavel quando onUpdateName e fornecido", () => {
    render(
      <ShoppingListItem
        item={mockItem}
        product={mockProduct}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onUpdateName={vi.fn()}
      />,
    );

    expect(screen.getByTestId(`shopping-item-name-${mockItem.id}`)).toBeInTheDocument();
    expect(screen.getByTestId(`edit-item-name-${mockItem.id}`)).toBeInTheDocument();
  });

  it("abre o input de edicao ao clicar no botao de editar", () => {
    render(
      <ShoppingListItem
        item={mockItem}
        product={mockProduct}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onUpdateName={vi.fn()}
      />,
    );

    const editBtn = screen.getByTestId(`edit-item-name-${mockItem.id}`);
    fireEvent.click(editBtn);

    const input = screen.getByTestId("shopping-item-name-input") as HTMLInputElement;
    expect(input).toBeInTheDocument();
    expect(input.value).toBe("Arroz Branco 5kg");
    expect(screen.getByTestId("save-item-name-button")).toBeInTheDocument();
    expect(screen.getByTestId("cancel-item-name-button")).toBeInTheDocument();
  });

  it("salva o novo nome ao clicar no botao de confirmar", () => {
    const handleUpdateName = vi.fn();
    render(
      <ShoppingListItem
        item={mockItem}
        product={mockProduct}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onUpdateName={handleUpdateName}
      />,
    );

    fireEvent.click(screen.getByTestId(`edit-item-name-${mockItem.id}`));

    const input = screen.getByTestId("shopping-item-name-input");
    fireEvent.change(input, { target: { value: "Arroz Integral Camil 5kg" } });
    fireEvent.mouseDown(screen.getByTestId("save-item-name-button"));

    expect(handleUpdateName).toHaveBeenCalledWith("item-123", "Arroz Integral Camil 5kg");
    expect(screen.queryByTestId("shopping-item-name-input")).not.toBeInTheDocument();
  });

  it("salva o novo nome ao pressionar Enter", () => {
    const handleUpdateName = vi.fn();
    render(
      <ShoppingListItem
        item={mockItem}
        product={mockProduct}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onUpdateName={handleUpdateName}
      />,
    );

    fireEvent.click(screen.getByTestId(`edit-item-name-${mockItem.id}`));

    const input = screen.getByTestId("shopping-item-name-input");
    fireEvent.change(input, { target: { value: "Arroz Parboilizado" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(handleUpdateName).toHaveBeenCalledWith("item-123", "Arroz Parboilizado");
    expect(screen.queryByTestId("shopping-item-name-input")).not.toBeInTheDocument();
  });

  it("cancela a edicao ao pressionar Escape sem chamar onUpdateName", () => {
    const handleUpdateName = vi.fn();
    render(
      <ShoppingListItem
        item={mockItem}
        product={mockProduct}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onUpdateName={handleUpdateName}
      />,
    );

    fireEvent.click(screen.getByTestId(`edit-item-name-${mockItem.id}`));

    const input = screen.getByTestId("shopping-item-name-input");
    fireEvent.change(input, { target: { value: "Nome Cancelado" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(handleUpdateName).not.toHaveBeenCalled();
    expect(screen.queryByTestId("shopping-item-name-input")).not.toBeInTheDocument();
    expect(screen.getByText("Arroz Branco 5kg")).toBeInTheDocument();
  });

  it("cancela a edicao ao clicar no botao de cancelar", () => {
    const handleUpdateName = vi.fn();
    render(
      <ShoppingListItem
        item={mockItem}
        product={mockProduct}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onUpdateName={handleUpdateName}
      />,
    );

    fireEvent.click(screen.getByTestId(`edit-item-name-${mockItem.id}`));

    const input = screen.getByTestId("shopping-item-name-input");
    fireEvent.change(input, { target: { value: "Outro Nome" } });
    fireEvent.mouseDown(screen.getByTestId("cancel-item-name-button"));

    expect(handleUpdateName).not.toHaveBeenCalled();
    expect(screen.queryByTestId("shopping-item-name-input")).not.toBeInTheDocument();
  });

  it("nao chama onUpdateName se o nome nao foi modificado", () => {
    const handleUpdateName = vi.fn();
    render(
      <ShoppingListItem
        item={mockItem}
        product={mockProduct}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onUpdateName={handleUpdateName}
      />,
    );

    fireEvent.click(screen.getByTestId(`edit-item-name-${mockItem.id}`));
    fireEvent.mouseDown(screen.getByTestId("save-item-name-button"));

    expect(handleUpdateName).not.toHaveBeenCalled();
  });
});

describe("ShoppingListItem - Contraste WCAG AA em itens comprados", () => {
  it("nao aplica opacity-70 no Card pai quando item.checked e true e usa text-base-content/70 nos metadados", () => {
    const checkedItem: InventoryShoppingListItem = {
      ...mockItem,
      checked: true,
      naoAplicaValidade: true,
    };

    const { container } = render(
      <ShoppingListItem
        item={checkedItem}
        product={mockProduct}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    const card = container.firstElementChild as HTMLElement;
    expect(card.className).not.toMatch(/\bopacity-70\b/);

    const itemName = screen.getByTestId(`shopping-item-name-${checkedItem.id}`);
    expect(itemName.className).toContain("line-through");
    expect(itemName.className).toContain("text-base-content/70");
    expect(itemName.className).not.toContain("text-base-content/50");

    const valLabel = screen.getByText("Val:");
    expect(valLabel.className).toContain("text-base-content/70");

    const naLabel = screen.getByText("N/A");
    expect(naLabel.className).toContain("text-base-content/70");
  });

  it("exibe badge e botao de alarme de preco e dispara onConfigureAlarm", () => {
    const onConfigureAlarm = vi.fn();

    render(
      <ShoppingListItem
        item={mockItem}
        product={mockProduct}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onConfigureAlarm={onConfigureAlarm}
        priceAlarm={{
          id: "alarm-list-1",
          groupId: "group-1",
          createdBy: null,
          sourceType: "list",
          sourceItemId: mockItem.id,
          itemName: mockProduct.name,
          baseProduct: "Arroz Branco",
          targetPrice: 18.0,
          active: true,
          lastCheckedPrice: 15.5,
          lastCheckedSource: "Lista de Compras",
          lastCheckedAt: "2026-12-02T10:00:00.000Z",
          lastNotifiedPrice: 15.5,
          lastNotifiedAt: "2026-12-02T10:00:00.000Z",
          createdAt: "2026-12-01T10:00:00.000Z",
          updatedAt: "2026-12-02T10:00:00.000Z",
        }}
      />,
    );

    expect(screen.getByText("Alarme < R$ 18,00")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId(`shopping-item-alarm-${mockItem.id}`));
    expect(onConfigureAlarm).toHaveBeenCalledWith(mockItem, mockProduct);
  });
});

describe("ShoppingListItem - Flag Urgente (GH #121)", () => {
  it("exibe badge Urgente e botao toggle na linha 1 quando urgente e pendente", () => {
    const onToggleUrgent = vi.fn();

    render(
      <ShoppingListItem
        item={{ ...mockItem, urgente: true }}
        product={mockProduct}
        onToggle={vi.fn()}
        onToggleUrgent={onToggleUrgent}
        onRemove={vi.fn()}
      />,
    );

    expect(screen.getByTestId(`shopping-item-urgent-badge-${mockItem.id}`)).toHaveTextContent(
      "Urgente",
    );
    const urgentButton = screen.getByTestId(`shopping-item-urgent-${mockItem.id}`);
    expect(urgentButton).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(urgentButton);
    expect(onToggleUrgent).toHaveBeenCalledWith(mockItem.id);
  });

  it("mantem badge Urgente quando item urgente e marcado como comprado", () => {
    render(
      <ShoppingListItem
        item={{ ...mockItem, urgente: true, checked: true }}
        product={mockProduct}
        onToggle={vi.fn()}
        onToggleUrgent={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    expect(screen.getByText("No carrinho")).toBeInTheDocument();
    expect(screen.getByTestId(`shopping-item-urgent-badge-${mockItem.id}`)).toHaveTextContent(
      "Urgente",
    );
  });

  it("exibe botao de urgencia na area expandida mobile com min-h-11", () => {
    const onToggleUrgent = vi.fn();

    render(
      <ShoppingListItem
        item={{ ...mockItem, urgente: false }}
        product={mockProduct}
        onToggle={vi.fn()}
        onToggleUrgent={onToggleUrgent}
        onRemove={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Expandir/i }));

    const mobileUrgentBtn = screen.getByTestId(`shopping-item-urgent-mobile-${mockItem.id}`);
    expect(mobileUrgentBtn).toHaveClass("min-h-11");
    expect(mobileUrgentBtn).toHaveTextContent("! Marcar como urgente");
    fireEvent.click(mobileUrgentBtn);
    expect(onToggleUrgent).toHaveBeenCalledWith(mockItem.id);
  });
});

describe("ShoppingListItem - Campo Opcional de Marca & Embalagem (GH #178)", () => {
  it("exibe chip discreto da marca quando presente, omite quando ausente e permite editar Marca", () => {
    const onUpdateBrand = vi.fn();
    const baseItem: InventoryShoppingListItem = {
      id: "item-arroz",
      productId: "prod-arroz",
      quantity: 2,
      checked: false,
      marca: "Camil",
      packLabel: "pacote",
      packSize: 5,
      packUnit: "Kg",
      price: 59.8,
    };
    const baseProduct: InventoryProduct = {
      id: "prod-arroz",
      name: "Arroz Tipo 1",
      quantity: 2,
      minStock: 1,
      categoryId: "Grãos",
      unit: "pct",
    };

    const { rerender } = render(
      <ShoppingListItem
        item={baseItem}
        product={baseProduct}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onUpdateBrand={onUpdateBrand}
      />,
    );

    expect(screen.getByTestId("shopping-item-brand-badge-item-arroz")).toHaveTextContent("Camil");

    const brandInput = screen.getByTestId("shopping-item-brand-input-item-arroz") as HTMLInputElement;
    expect(brandInput.value).toBe("Camil");
    expect(brandInput.className).toContain("min-h-11");

    fireEvent.change(brandInput, { target: { value: "Namorado" } });
    fireEvent.blur(brandInput);
    expect(onUpdateBrand).toHaveBeenCalledWith("item-arroz", "Namorado");

    rerender(
      <ShoppingListItem
        item={{ ...baseItem, marca: null }}
        product={baseProduct}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onUpdateBrand={onUpdateBrand}
      />,
    );

    expect(screen.queryByTestId("shopping-item-brand-badge-item-arroz")).not.toBeInTheDocument();
  });
});
