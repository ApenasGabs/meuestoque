import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import { NfceScannerModal } from "../NfceScannerModal";
import { decodeQrCodeFromImageFile } from "../../../lib/scannerDetector";

const mockStart = vi.fn().mockResolvedValue(undefined);
const mockStop = vi.fn().mockResolvedValue(undefined);
const mockSetZoom = vi.fn();

vi.mock("../../../lib/scannerDetector", () => ({
  createQrCodeScanner: vi.fn().mockImplementation(async () => ({
    start: mockStart,
    stop: mockStop,
    setZoom: mockSetZoom,
  })),
  decodeQrCodeFromImageFile: vi.fn(),
}));

describe("NfceScannerModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStart.mockResolvedValue(undefined);
    mockStop.mockResolvedValue(undefined);
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.open = false;
    });
  });

  it("não deve renderizar nada quando open for false", () => {
    const { container } = render(
      <NfceScannerModal open={false} onClose={vi.fn()} onScanUrl={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("deve renderizar o modal com título, botões com aria-label e dica de foco", () => {
    render(<NfceScannerModal open={true} onClose={vi.fn()} onScanUrl={vi.fn()} />);

    expect(screen.getByTestId("nfce-scanner-modal")).toBeInTheDocument();
    expect(screen.getByText("Escanear QR Code da Nota Fiscal")).toBeInTheDocument();
    expect(
      screen.getByText(/Mantenha em 1.0x a ~15 cm com boa luz/),
    ).toBeInTheDocument();

    const manualInput = screen.getByTestId("nfce-scanner-manual-input");
    expect(manualInput).toBeInTheDocument();
    expect(manualInput).toHaveAttribute(
      "aria-label",
      "Link completo do QR Code da nota fiscal",
    );

    const closeBtn = screen.getByTestId("nfce-scanner-close-button");
    expect(closeBtn).toHaveAttribute("aria-label", "Fechar scanner de nota fiscal");

    const zoomInBtn = screen.getByTestId("nfce-scanner-zoom-in");
    expect(zoomInBtn).toHaveAttribute("aria-label", "Aumentar zoom");

    const zoomOutBtn = screen.getByTestId("nfce-scanner-zoom-out");
    expect(zoomOutBtn).toHaveAttribute("aria-label", "Diminuir zoom");
  });

  it("deve permitir envio manual de URL ou chave ao clicar no botão Carregar", () => {
    const handleScanUrl = vi.fn();
    const handleClose = vi.fn();

    render(
      <NfceScannerModal open={true} onClose={handleClose} onScanUrl={handleScanUrl} />,
    );

    const manualInput = screen.getByTestId("nfce-scanner-manual-input");
    const submitBtn = screen.getByTestId("nfce-scanner-manual-submit");

    expect(submitBtn).toBeDisabled();

    fireEvent.change(manualInput, {
      target: { value: "35261000000000000000652080000474581006519038" },
    });

    expect(submitBtn).not.toBeDisabled();
    fireEvent.click(submitBtn);

    expect(handleScanUrl).toHaveBeenCalledWith(
      "35261000000000000000652080000474581006519038",
    );
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it("deve disparar envio manual ao pressionar Enter no input", () => {
    const handleScanUrl = vi.fn();
    const handleClose = vi.fn();

    render(
      <NfceScannerModal open={true} onClose={handleClose} onScanUrl={handleScanUrl} />,
    );

    const manualInput = screen.getByTestId("nfce-scanner-manual-input");

    fireEvent.change(manualInput, {
      target: { value: "https://www.nfce.fazenda.sp.gov.br/test" },
    });
    fireEvent.keyDown(manualInput, { key: "Enter", code: "Enter" });

    expect(handleScanUrl).toHaveBeenCalledWith("https://www.nfce.fazenda.sp.gov.br/test");
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it("deve manter modal aberto e exibir erro inline sem ocultar câmera quando SEFAZ rejeitar", async () => {
    let rejectPromise: (err: Error) => void = () => undefined;
    const handleScanUrl = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectPromise = reject;
        }),
    );
    const handleClose = vi.fn();

    render(
      <NfceScannerModal open={true} onClose={handleClose} onScanUrl={handleScanUrl} />,
    );

    fireEvent.change(screen.getByTestId("nfce-scanner-manual-input"), {
      target: { value: "https://www.nfce.fazenda.sp.gov.br/test" },
    });
    fireEvent.click(screen.getByTestId("nfce-scanner-manual-submit"));

    expect(screen.getByTestId("nfce-scanner-loading")).toBeInTheDocument();
    expect(handleClose).not.toHaveBeenCalled();

    await act(async () => {
      rejectPromise(new Error("SEFAZ-SP: QR Code inválido"));
    });

    await waitFor(() => {
      expect(screen.getByTestId("nfce-scanner-action-error")).toHaveTextContent(
        "SEFAZ-SP: QR Code inválido",
      );
    });
    expect(handleClose).not.toHaveBeenCalled();
    expect(screen.queryByTestId("nfce-scanner-error")).not.toBeInTheDocument();
    expect(document.getElementById("nfce-qr-scanner-container")).toBeInTheDocument();
  });

  it("deve fechar modal quando consulta assíncrona resolver com sucesso", async () => {
    const handleScanUrl = vi.fn().mockResolvedValue(undefined);
    const handleClose = vi.fn();

    render(
      <NfceScannerModal open={true} onClose={handleClose} onScanUrl={handleScanUrl} />,
    );

    fireEvent.change(screen.getByTestId("nfce-scanner-manual-input"), {
      target: { value: "https://www.nfce.fazenda.sp.gov.br/ok" },
    });
    fireEvent.click(screen.getByTestId("nfce-scanner-manual-submit"));

    await waitFor(() => {
      expect(handleClose).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId("nfce-scanner-action-error")).not.toBeInTheDocument();
  });

  it("deve exibir erro de foto inline sem ocultar a câmera", async () => {
    vi.mocked(decodeQrCodeFromImageFile).mockRejectedValueOnce(
      new Error("Não foi possível ler o QR Code nesta imagem."),
    );

    render(
      <NfceScannerModal open={true} onClose={vi.fn()} onScanUrl={vi.fn()} />,
    );

    const fileInput = screen.getByTestId("nfce-scanner-file-input");
    const file = new File(["fake"], "cupom.jpg", { type: "image/jpeg" });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByTestId("nfce-scanner-action-error")).toHaveTextContent(
        "Não foi possível ler o QR Code nesta imagem.",
      );
    });
    expect(screen.queryByTestId("nfce-scanner-error")).not.toBeInTheDocument();
    expect(document.getElementById("nfce-qr-scanner-container")).toBeInTheDocument();
  });

  it("deve atualizar os controles de zoom ao clicar nos botões", () => {
    render(<NfceScannerModal open={true} onClose={vi.fn()} onScanUrl={vi.fn()} />);

    const zoomLevel = screen.getByTestId("nfce-scanner-zoom-level");
    expect(zoomLevel).toHaveTextContent("1.0x");

    const zoomInBtn = screen.getByTestId("nfce-scanner-zoom-in");
    fireEvent.click(zoomInBtn);
    expect(zoomLevel).toHaveTextContent("1.5x");

    const zoomOutBtn = screen.getByTestId("nfce-scanner-zoom-out");
    fireEvent.click(zoomOutBtn);
    expect(zoomLevel).toHaveTextContent("1.0x");
  });

  it("deve exibir aviso e permitir digitação manual quando contexto for inseguro (HTTP)", () => {
    Object.defineProperty(window, "isSecureContext", { value: false, configurable: true });

    render(<NfceScannerModal open={true} onClose={vi.fn()} onScanUrl={vi.fn()} />);

    expect(screen.getByTestId("nfce-scanner-modal")).toBeInTheDocument();
    expect(screen.getByText(/conexões seguras \(HTTPS\)/)).toBeInTheDocument();
    expect(screen.getByTestId("nfce-scanner-manual-input")).toBeInTheDocument();
  });
});
