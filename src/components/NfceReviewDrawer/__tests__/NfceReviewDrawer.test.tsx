import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import { NfceReviewDrawer } from "../NfceReviewDrawer";
import type { NfceParsedDocument } from "../../../domain/nfceParser";
import type { MatchReceiptResult } from "../../../domain/receiptMatcher";
import type { InventoryProduct, InventoryShoppingListItem } from "../../../features/inventory/types";

describe("NfceReviewDrawer", () => {
  const mockProduct: InventoryProduct = {
    id: "prod-1",
    name: "Arroz Branco 5kg",
    quantity: 1,
    minStock: 2,
    categoryId: "cat-1",
  };

  const mockListItem: InventoryShoppingListItem = {
    id: "list-item-1",
    productId: "prod-1",
    quantity: 2,
    checked: false,
    validityDate: "2027-01-10",
    naoAplicaValidade: false,
  };

  const mockParsedDoc: NfceParsedDocument = {
    chaveAcesso: "35261000000000000000652080000474581006519038",
    emitente: "MERCADO PAULISTA LTDA",
    cnpj: "12.345.678/0001-90",
    endereco: "Rua A, 100",
    dataEmissao: "2026-10-25T14:30:00",
    total: 35.8,
    itens: [
      {
        id: "nfce-item-1",
        codigo: "101",
        descricao: "ARROZ BRANCO 5KG TIPO 1",
        quantidade: 1,
        unidade: "UN",
        valorUnitario: 35.8,
        valorTotal: 35.8,
      },
    ],
  };

  const mockMatchResult: MatchReceiptResult = {
    matches: [
      {
        notaItem: mockParsedDoc.itens[0],
        listItem: mockListItem,
        product: mockProduct,
        confidence: 0.95,
        selected: true,
        proposedPrice: 35.8,
        proposedUnitPrice: 35.8,
        proposedQuantity: 1,
        proposedUnit: "Un",
        preserveValidityDate: "2027-01-10",
        preserveNaoAplica: false,
      },
    ],
    unmatchedNota: [],
    unmatchedList: [],
  };

  it("não deve renderizar nada quando open for false", () => {
    const { container } = render(
      <NfceReviewDrawer
        open={false}
        onClose={vi.fn()}
        parsedDoc={mockParsedDoc}
        matchResult={mockMatchResult}
        onConfirmFinalize={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("deve renderizar o cabeçalho, dados da nota e produtos casados com acessibilidade", () => {
    render(
      <NfceReviewDrawer
        open={true}
        onClose={vi.fn()}
        parsedDoc={mockParsedDoc}
        matchResult={mockMatchResult}
        onConfirmFinalize={vi.fn()}
      />,
    );

    expect(screen.getByText("Revisão da Nota Fiscal")).toBeInTheDocument();
    expect(screen.getByText(/MERCADO PAULISTA LTDA/)).toBeInTheDocument();
    expect(screen.getByText(/25\/10\/2026/)).toBeInTheDocument();
    expect(screen.getByText("Arroz Branco 5kg")).toBeInTheDocument();
    expect(screen.getByText("Validade: 10/01/2027")).toBeInTheDocument();

    const checkbox = screen.getByTestId("checkbox-match-list-item-1");
    expect(checkbox).toBeInTheDocument();
    expect(checkbox).toHaveAttribute("aria-label", "Selecionar Arroz Branco 5kg");
    expect(checkbox).toBeChecked();
  });

  it("deve alternar a seleção do item ao clicar na checkbox ou no label acessível", () => {
    render(
      <NfceReviewDrawer
        open={true}
        onClose={vi.fn()}
        parsedDoc={mockParsedDoc}
        matchResult={mockMatchResult}
        onConfirmFinalize={vi.fn()}
      />,
    );

    const checkbox = screen.getByTestId("checkbox-match-list-item-1");
    expect(checkbox).toBeChecked();

    fireEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();

    // Quando nenhum item estiver selecionado, botão Aplicar deve estar desabilitado
    const confirmBtn = screen.getByTestId("nfce-confirm-finalize-button");
    expect(confirmBtn).toBeDisabled();
  });

  it("deve chamar onConfirmFinalize com o payload correto ao confirmar", async () => {
    const handleConfirm = vi.fn().mockResolvedValue(undefined);

    render(
      <NfceReviewDrawer
        open={true}
        onClose={vi.fn()}
        parsedDoc={mockParsedDoc}
        matchResult={mockMatchResult}
        onConfirmFinalize={handleConfirm}
      />,
    );

    const confirmBtn = screen.getByTestId("nfce-confirm-finalize-button");
    fireEvent.click(confirmBtn);

    expect(handleConfirm).toHaveBeenCalledTimes(1);
    expect(handleConfirm).toHaveBeenCalledWith({
      purchaseDate: "2026-10-25",
      marketName: "MERCADO PAULISTA LTDA",
      matchedItemsToUpdate: [
        {
          listItemId: "list-item-1",
          listItemName: "Arroz Branco 5kg",
          receiptName: "ARROZ BRANCO 5KG TIPO 1",
          unitPrice: 35.8,
          totalPrice: 35.8,
          discount: 0,
          destination: "stock",
          quantity: 1,
          unit: "Un",
          validityDate: "2027-01-10",
          naoAplicaValidade: false,
        },
      ],
      newItemsToAdd: [],
    });
  });

  it("deve chamar onClose ao clicar no botão Cancelar", () => {
    const handleClose = vi.fn();

    render(
      <NfceReviewDrawer
        open={true}
        onClose={handleClose}
        parsedDoc={mockParsedDoc}
        matchResult={mockMatchResult}
        onConfirmFinalize={vi.fn()}
      />,
    );

    const cancelBtn = screen.getByText("Cancelar");
    fireEvent.click(cancelBtn);

    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it("exibe descontos da nota, rateia proporcionalmente e permite alterar destino para freezer", () => {
    const handleConfirm = vi.fn().mockResolvedValue(undefined);
    const docWithDiscount = {
      ...mockParsedDoc,
      subtotalBruto: 35.8,
      descontoTotal: 5.8,
      total: 30.0,
    };

    render(
      <NfceReviewDrawer
        open={true}
        onClose={vi.fn()}
        parsedDoc={docWithDiscount}
        matchResult={mockMatchResult}
        onConfirmFinalize={handleConfirm}
      />,
    );

    expect(screen.getByTestId("nfce-discount-alert")).toBeInTheDocument();
    expect(screen.getByTestId("nfce-receipt-discount-total")).toHaveTextContent("5,80");

    fireEvent.click(screen.getByTestId("nfce-distribute-discount-button"));
    expect(
      (screen.getByTestId("nfce-item-discount-list-item-1") as HTMLInputElement).value,
    ).toBe("5.80");

    fireEvent.change(screen.getByTestId("nfce-item-destination-list-item-1"), {
      target: { value: "freezer" },
    });

    fireEvent.click(screen.getByTestId("nfce-confirm-finalize-button"));

    expect(handleConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        matchedItemsToUpdate: [
          expect.objectContaining({
            listItemId: "list-item-1",
            totalPrice: 30,
            discount: 5.8,
            destination: "freezer",
          }),
        ],
      }),
    );
  });

  it("reseta seleções, descontos e destinos quando open ou parsedDoc mudam", () => {
    const secondNewItemDoc: NfceParsedDocument = {
      ...mockParsedDoc,
      chaveAcesso: "35261000000000000000652080000999991006519038",
      emitente: "OUTRO MERCADO LTDA",
      total: 50.0,
      itens: [
        {
          id: "nfce-item-1",
          codigo: "202",
          descricao: "QUEIJO PRATO 200G",
          quantidade: 1,
          unidade: "UN",
          valorUnitario: 50.0,
          valorTotal: 50.0,
        },
      ],
    };

    const initialMatchWithNew: MatchReceiptResult = {
      ...mockMatchResult,
      unmatchedNota: [
        {
          notaItem: {
            id: "nfce-item-1",
            codigo: "999",
            descricao: "ITEM EXTRA NOTA 1",
            quantidade: 1,
            unidade: "UN",
            valorUnitario: 12,
            valorTotal: 12,
          },
          proposedPrice: 12,
          proposedUnitPrice: 12,
          proposedQuantity: 1,
          proposedUnit: "Un",
          selected: true,
        },
      ],
    };

    const secondMatchWithNew: MatchReceiptResult = {
      matches: [],
      unmatchedNota: [
        {
          notaItem: secondNewItemDoc.itens[0],
          proposedPrice: 50,
          proposedUnitPrice: 50,
          proposedQuantity: 1,
          proposedUnit: "Un",
          selected: true,
        },
      ],
      unmatchedList: [],
    };

    const { rerender } = render(
      <NfceReviewDrawer
        open={true}
        onClose={vi.fn()}
        parsedDoc={mockParsedDoc}
        matchResult={initialMatchWithNew}
        onConfirmFinalize={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("checkbox-match-list-item-1"));
    expect(screen.getByTestId("checkbox-match-list-item-1")).not.toBeChecked();

    fireEvent.change(screen.getByTestId("nfce-new-item-discount-nfce-item-1"), {
      target: { value: "4.00" },
    });
    fireEvent.change(screen.getByTestId("nfce-new-item-destination-nfce-item-1"), {
      target: { value: "beverage" },
    });
    fireEvent.click(screen.getByTestId("checkbox-new-nfce-item-1"));
    expect(screen.getByTestId("checkbox-new-nfce-item-1")).not.toBeChecked();

    // Troca para uma nova nota com o mesmo id sintetico nfce-item-1
    rerender(
      <NfceReviewDrawer
        open={true}
        onClose={vi.fn()}
        parsedDoc={secondNewItemDoc}
        matchResult={secondMatchWithNew}
        onConfirmFinalize={vi.fn()}
      />,
    );

    expect(screen.getByTestId("checkbox-new-nfce-item-1")).toBeChecked();
    expect(
      (screen.getByTestId("nfce-new-item-discount-nfce-item-1") as HTMLInputElement).value,
    ).toBe("");
    expect(
      (screen.getByTestId("nfce-new-item-destination-nfce-item-1") as HTMLSelectElement).value,
    ).toBe("stock");

    // Também reseta ao fechar e reabrir com a mesma nota
    fireEvent.change(screen.getByTestId("nfce-new-item-discount-nfce-item-1"), {
      target: { value: "7.50" },
    });
    rerender(
      <NfceReviewDrawer
        open={false}
        onClose={vi.fn()}
        parsedDoc={secondNewItemDoc}
        matchResult={secondMatchWithNew}
        onConfirmFinalize={vi.fn()}
      />,
    );
    rerender(
      <NfceReviewDrawer
        open={true}
        onClose={vi.fn()}
        parsedDoc={secondNewItemDoc}
        matchResult={secondMatchWithNew}
        onConfirmFinalize={vi.fn()}
      />,
    );
    expect(
      (screen.getByTestId("nfce-new-item-discount-nfce-item-1") as HTMLInputElement).value,
    ).toBe("");
  });

  it("exibe produto base, marca extraída e embalagem na revisão NFC-e e permite ajustar marca antes de aplicar", () => {
    const handleConfirm = vi.fn().mockResolvedValue(undefined);
    const nfceDocWithBrands: NfceParsedDocument = {
      ...mockParsedDoc,
      itens: [
        {
          id: "nfce-arroz",
          codigo: "101",
          descricao: "ARROZ CAMIL TP1 5KG",
          quantidade: 2,
          unidade: "UN",
          valorUnitario: 29.9,
          valorTotal: 59.8,
        },
        {
          id: "nfce-feijao",
          codigo: "102",
          descricao: "*K* FEIJAO PRETO TIPO 1 ROSALITO 1Kg",
          quantidade: 3,
          unidade: "UN",
          valorUnitario: 7.9,
          valorTotal: 23.7,
        },
      ],
    };

    const matchWithBrands: MatchReceiptResult = {
      matches: [
        {
          notaItem: nfceDocWithBrands.itens[0],
          listItem: mockListItem,
          product: { ...mockProduct, name: "Arroz Tipo 1" },
          confidence: 0.95,
          selected: true,
          proposedPrice: 59.8,
          proposedUnitPrice: 29.9,
          proposedQuantity: 2,
          proposedUnit: "Un",
          preserveValidityDate: "2027-01-10",
          preserveNaoAplica: false,
          extractedBrand: "Camil",
          baseProductName: "Arroz Tipo 1",
        },
      ],
      unmatchedNota: [
        {
          notaItem: nfceDocWithBrands.itens[1],
          selected: true,
          proposedPrice: 23.7,
          proposedUnitPrice: 7.9,
          proposedQuantity: 3,
          proposedUnit: "Un",
          extractedBrand: "Rosalito",
          baseProductName: "Feijao Preto Tipo 1",
        },
      ],
      unmatchedList: [],
    };

    render(
      <NfceReviewDrawer
        open={true}
        onClose={vi.fn()}
        parsedDoc={nfceDocWithBrands}
        matchResult={matchWithBrands}
        onConfirmFinalize={handleConfirm}
      />,
    );

    expect(screen.getByTestId("nfce-match-brand-badge-list-item-1")).toHaveTextContent("Marca: Camil");
    expect(screen.getByTestId("nfce-new-brand-badge-nfce-feijao")).toHaveTextContent("Marca: Rosalito");

    fireEvent.change(screen.getByTestId("nfce-item-brand-list-item-1"), {
      target: { value: "Namorado" },
    });

    fireEvent.click(screen.getByTestId("nfce-confirm-finalize-button"));

    expect(handleConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        matchedItemsToUpdate: [
          expect.objectContaining({
            listItemId: "list-item-1",
            marca: "Namorado",
            baseProductName: "Arroz Tipo 1",
          }),
        ],
        newItemsToAdd: [
          expect.objectContaining({
            name: "*K* FEIJAO PRETO TIPO 1 ROSALITO 1Kg",
            marca: "Rosalito",
            baseProductName: "Feijao Preto Tipo 1",
          }),
        ],
      }),
    );
  });
});
