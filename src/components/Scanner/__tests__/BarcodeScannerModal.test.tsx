import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import { BarcodeScannerModal } from "../BarcodeScannerModal";
import { createBarcodeScanner, createUnifiedScanner } from "../../../lib/scannerDetector";

const mockStart = vi.fn().mockResolvedValue(undefined);
const mockStop = vi.fn().mockResolvedValue(undefined);
const mockSetZoom = vi.fn();
const mockResume = vi.fn();

vi.mock("../../../lib/scannerDetector", () => ({
  createBarcodeScanner: vi.fn(),
  createUnifiedScanner: vi.fn(),
}));

describe("BarcodeScannerModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStart.mockResolvedValue(undefined);
    mockStop.mockResolvedValue(undefined);
    vi.mocked(createBarcodeScanner).mockResolvedValue({
      start: mockStart,
      stop: mockStop,
      setZoom: mockSetZoom,
      resume: mockResume,
    });
    vi.mocked(createUnifiedScanner).mockResolvedValue({
      start: mockStart,
      stop: mockStop,
      setZoom: mockSetZoom,
      resume: mockResume,
    });
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
    HTMLDialogElement.prototype.showModal = vi.fn(() => undefined);
    HTMLDialogElement.prototype.close = vi.fn(() => undefined);
  });

  it("usa createBarcodeScanner e título padrão quando onScanNfce não é informado", async () => {
    render(<BarcodeScannerModal open={true} onClose={vi.fn()} onScan={vi.fn()} />);

    expect(screen.getByText("Ler Código de Barras")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Ou digite o código de barras...")).toBeInTheDocument();

    await waitFor(() => {
      expect(createBarcodeScanner).toHaveBeenCalledTimes(1);
    });
    expect(createUnifiedScanner).not.toHaveBeenCalled();
  });

  it("usa createUnifiedScanner e exibe título/dica unificados quando onScanNfce é informado", async () => {
    render(
      <BarcodeScannerModal
        open={true}
        onClose={vi.fn()}
        onScan={vi.fn()}
        onScanNfce={vi.fn()}
      />,
    );

    expect(screen.getByText("Escanear Código ou Nota Fiscal")).toBeInTheDocument();
    expect(
      screen.getByText("Aponte para o código de barras do produto ou QR Code da nota fiscal."),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(createUnifiedScanner).toHaveBeenCalledTimes(1);
    });
    expect(createBarcodeScanner).not.toHaveBeenCalled();
  });

  it("não oculta a câmera quando entrada manual for inválida", () => {
    render(
      <BarcodeScannerModal
        open={true}
        onClose={vi.fn()}
        onScan={vi.fn()}
        onScanNfce={vi.fn()}
      />,
    );

    const input = screen.getByTestId("scanner-manual-input");
    fireEvent.change(input, { target: { value: "abc-invalido" } });
    fireEvent.click(screen.getByTestId("scanner-manual-submit"));

    expect(screen.getByTestId("scanner-input-error")).toHaveTextContent(
      /link completo do QR Code da NFC-e/,
    );
    expect(screen.queryByTestId("scanner-camera-error")).not.toBeInTheDocument();
    expect(document.getElementById("barcode-scanner-container")).toBeInTheDocument();
  });

  it("exibe aviso de CAPTCHA sem ocultar câmera ao colar apenas chave de 44 dígitos", () => {
    const handleScanNfce = vi.fn();
    render(
      <BarcodeScannerModal
        open={true}
        onClose={vi.fn()}
        onScan={vi.fn()}
        onScanNfce={handleScanNfce}
      />,
    );

    const input = screen.getByTestId("scanner-manual-input");
    fireEvent.change(input, {
      target: { value: "35261260494416004475652070000409961000742837" },
    });
    fireEvent.click(screen.getByTestId("scanner-manual-submit"));

    expect(handleScanNfce).not.toHaveBeenCalled();
    expect(screen.getByTestId("scanner-input-error")).toHaveTextContent(/CAPTCHA/);
    expect(screen.queryByTestId("scanner-camera-error")).not.toBeInTheDocument();
  });

  it("mantém modal aberto durante consulta NFC-e assíncrona e exibe erro inline se falhar", async () => {
    let rejectPromise: (err: Error) => void = () => undefined;
    const handleScanNfce = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectPromise = reject;
        }),
    );
    const handleClose = vi.fn();

    render(
      <BarcodeScannerModal
        open={true}
        onClose={handleClose}
        onScan={vi.fn()}
        onScanNfce={handleScanNfce}
      />,
    );

    const url =
      "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=35261260494416004475652070000409961000742837|2|1|1|HASH";
    fireEvent.change(screen.getByTestId("scanner-manual-input"), { target: { value: url } });
    fireEvent.click(screen.getByTestId("scanner-manual-submit"));

    expect(handleScanNfce).toHaveBeenCalledWith(url);
    expect(screen.getByTestId("scanner-nfce-loading")).toBeInTheDocument();
    expect(handleClose).not.toHaveBeenCalled();

    await act(async () => {
      rejectPromise(new Error("SEFAZ indisponível"));
    });

    await waitFor(() => {
      expect(screen.getByTestId("scanner-input-error")).toHaveTextContent("SEFAZ indisponível");
    });
    expect(handleClose).not.toHaveBeenCalled();
    expect(screen.queryByTestId("scanner-nfce-loading")).not.toBeInTheDocument();
    expect(screen.queryByTestId("scanner-camera-error")).not.toBeInTheDocument();
  });

  it("fecha o modal quando consulta NFC-e assíncrona resolve", async () => {
    const handleScanNfce = vi.fn().mockResolvedValue(undefined);
    const handleClose = vi.fn();

    render(
      <BarcodeScannerModal
        open={true}
        onClose={handleClose}
        onScan={vi.fn()}
        onScanNfce={handleScanNfce}
      />,
    );

    const url =
      "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=35261260494416004475652070000409961000742837|2|1|1|HASH";
    fireEvent.change(screen.getByTestId("scanner-manual-input"), { target: { value: url } });
    fireEvent.keyDown(screen.getByTestId("scanner-manual-input"), { key: "Enter" });

    await waitFor(() => {
      expect(handleClose).toHaveBeenCalledTimes(1);
    });
  });

  it("permite tentar câmera novamente após erro de permissão", async () => {
    mockStart.mockRejectedValueOnce(new Error("Permission denied"));
    render(<BarcodeScannerModal open={true} onClose={vi.fn()} onScan={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTestId("scanner-camera-error")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("scanner-retry-camera"));

    await waitFor(() => {
      expect(screen.queryByTestId("scanner-camera-error")).not.toBeInTheDocument();
    });
    expect(mockStart).toHaveBeenCalledTimes(2);
  });

  it("direciona QR Code de NFC-e lido pela câmera para onScanNfce e EAN para onScan", async () => {
    let scanCallback: ((code: string) => void) | null = null;
    mockStart.mockImplementation(async (_id: string, onScan: (code: string) => void) => {
      scanCallback = onScan;
    });

    const handleScan = vi.fn();
    const handleScanNfce = vi.fn().mockResolvedValue(undefined);
    const handleClose = vi.fn();

    render(
      <BarcodeScannerModal
        open={true}
        onClose={handleClose}
        onScan={handleScan}
        onScanNfce={handleScanNfce}
      />,
    );

    await waitFor(() => {
      expect(scanCallback).not.toBeNull();
    });

    const url =
      "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=35261260494416004475652070000409961000742837|2|1|1|HASH";
    await act(async () => {
      scanCallback?.(url);
    });

    await waitFor(() => {
      expect(handleScanNfce).toHaveBeenCalledWith(url);
      expect(handleClose).toHaveBeenCalledTimes(1);
    });
    expect(handleScan).not.toHaveBeenCalled();
  });

  it("não trata QR Code não-NFC-e lido pela câmera como EAN", async () => {
    let scanCallback: ((code: string) => void) | null = null;
    mockStart.mockImplementation(async (_id: string, onScan: (code: string) => void) => {
      scanCallback = onScan;
    });

    const handleScan = vi.fn();
    const handleScanNfce = vi.fn();
    const handleClose = vi.fn();

    render(
      <BarcodeScannerModal
        open={true}
        onClose={handleClose}
        onScan={handleScan}
        onScanNfce={handleScanNfce}
      />,
    );

    await waitFor(() => {
      expect(scanCallback).not.toBeNull();
    });

    act(() => {
      scanCallback?.("https://example.com/promocao");
    });

    expect(handleScan).not.toHaveBeenCalled();
    expect(handleScanNfce).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
    expect(screen.getByTestId("scanner-input-error")).toHaveTextContent(
      /QR Code ou código não reconhecido/,
    );
    await waitFor(
      () => {
        expect(mockResume).toHaveBeenCalledTimes(1);
      },
      { timeout: 2000 },
    );
  });

  it("exibe aviso de CAPTCHA ao ler chave de 44 dígitos pura pela câmera", async () => {
    let scanCallback: ((code: string) => void) | null = null;
    mockStart.mockImplementation(async (_id: string, onScan: (code: string) => void) => {
      scanCallback = onScan;
    });

    const handleScan = vi.fn();
    const handleScanNfce = vi.fn();

    render(
      <BarcodeScannerModal
        open={true}
        onClose={vi.fn()}
        onScan={handleScan}
        onScanNfce={handleScanNfce}
      />,
    );

    await waitFor(() => {
      expect(scanCallback).not.toBeNull();
    });

    act(() => {
      scanCallback?.("35261260494416004475652070000409961000742837");
    });

    expect(handleScanNfce).not.toHaveBeenCalled();
    expect(handleScan).not.toHaveBeenCalled();
    expect(mockStop).not.toHaveBeenCalled();
    expect(screen.getByTestId("scanner-input-error")).toHaveTextContent(/CAPTCHA/);
  });

  it("aguarda stop() pendente antes de reiniciar câmera após erro de NFC-e", async () => {
    let scanCallback: ((code: string) => void) | null = null;
    let resolveStop: () => void = () => undefined;
    mockStart.mockImplementation(async (_id: string, onScan: (code: string) => void) => {
      scanCallback = onScan;
    });
    mockStop.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveStop = resolve;
        }),
    );

    const handleScanNfce = vi.fn().mockRejectedValueOnce(new Error("Erro SEFAZ"));

    render(
      <BarcodeScannerModal
        open={true}
        onClose={vi.fn()}
        onScan={vi.fn()}
        onScanNfce={handleScanNfce}
      />,
    );

    await waitFor(() => {
      expect(mockStart).toHaveBeenCalledTimes(1);
      expect(scanCallback).not.toBeNull();
    });

    const url =
      "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=35261260494416004475652070000409961000742837|2|1|1|HASH";
    await act(async () => {
      scanCallback?.(url);
    });

    await waitFor(() => {
      expect(screen.getByTestId("scanner-input-error")).toHaveTextContent("Erro SEFAZ");
    });
    // Enquanto stop() ainda não resolveu, não deve iniciar a segunda instância
    expect(mockStart).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveStop();
    });

    await waitFor(() => {
      expect(mockStart).toHaveBeenCalledTimes(2);
    });
  });
});
