import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  createBarcodeScanner,
  createQrCodeScanner,
  createUnifiedScanner,
} from "./scannerDetector";

const mockHtml5Start = vi.fn().mockResolvedValue(undefined);
const mockHtml5Stop = vi.fn().mockResolvedValue(undefined);
const mockHtml5Clear = vi.fn();
const mockApplyVideoConstraints = vi.fn().mockResolvedValue(undefined);
const mockHtml5Ctor = vi.fn();

vi.mock("html5-qrcode", () => ({
  Html5QrcodeSupportedFormats: {
    QR_CODE: 0,
    EAN_13: 9,
    EAN_8: 10,
    UPC_A: 14,
    UPC_E: 15,
  },
  Html5Qrcode: class MockHtml5Qrcode {
    constructor(elementId: string, config?: unknown) {
      mockHtml5Ctor(elementId, config);
    }
    start = mockHtml5Start;
    stop = mockHtml5Stop;
    clear = mockHtml5Clear;
    applyVideoConstraints = mockApplyVideoConstraints;
  },
}));

const mockNativeCtor = vi.fn();
const mockGetSupportedFormats = vi.fn<() => Promise<string[]>>();

const installBarcodeDetector = (formats: string[]): void => {
  mockGetSupportedFormats.mockResolvedValue(formats);
  class MockBarcodeDetector {
    constructor(options?: { formats: string[] }) {
      mockNativeCtor(options);
    }
    detect = vi.fn().mockResolvedValue([]);
    static getSupportedFormats = mockGetSupportedFormats;
  }
  Object.defineProperty(window, "BarcodeDetector", {
    value: MockBarcodeDetector,
    configurable: true,
    writable: true,
  });
};

const removeBarcodeDetector = (): void => {
  delete (window as { BarcodeDetector?: unknown }).BarcodeDetector;
};

describe("scannerDetector", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    removeBarcodeDetector();
  });

  afterEach(() => {
    removeBarcodeDetector();
  });

  describe("createBarcodeScanner", () => {
    it("deve usar BarcodeDetector nativo filtrando formatos suportados", async () => {
      installBarcodeDetector(["ean_13", "upc_a"]);
      const scanner = await createBarcodeScanner();
      expect(scanner).toBeDefined();
      expect(mockNativeCtor).toHaveBeenCalledWith({ formats: ["ean_13", "upc_a"] });
      expect(mockHtml5Ctor).not.toHaveBeenCalled();
    });

    it("deve usar fallback html5-qrcode com useBarCodeDetectorIfSupported quando nativo não existe", async () => {
      const scanner = await createBarcodeScanner();
      await scanner.start("reader-id", vi.fn());
      expect(mockHtml5Ctor).toHaveBeenCalledWith(
        "reader-id",
        expect.objectContaining({
          verbose: false,
          formatsToSupport: [9, 10, 14, 15],
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        }),
      );
      expect(mockHtml5Start).toHaveBeenCalledWith(
        { facingMode: "environment" },
        expect.objectContaining({
          fps: 10,
          videoConstraints: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        }),
        expect.any(Function),
        expect.any(Function),
      );
    });
  });

  describe("createQrCodeScanner", () => {
    it("deve usar BarcodeDetector nativo para qr_code quando suportado", async () => {
      installBarcodeDetector(["qr_code"]);
      await createQrCodeScanner();
      expect(mockNativeCtor).toHaveBeenCalledWith({ formats: ["qr_code"] });
      expect(mockHtml5Ctor).not.toHaveBeenCalled();
    });

    it("deve usar fallback html5-qrcode em modo qr com fps 12", async () => {
      const scanner = await createQrCodeScanner();
      await scanner.start("qr-id", vi.fn());
      expect(mockHtml5Ctor).toHaveBeenCalledWith(
        "qr-id",
        expect.objectContaining({
          formatsToSupport: [0],
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        }),
      );
      expect(mockHtml5Start).toHaveBeenCalledWith(
        { facingMode: "environment" },
        expect.objectContaining({ fps: 12 }),
        expect.any(Function),
        expect.any(Function),
      );
    });
  });

  describe("createUnifiedScanner", () => {
    it("deve usar BarcodeDetector nativo quando suporta qr_code e ao menos um EAN/UPC", async () => {
      installBarcodeDetector(["qr_code", "ean_13", "ean_8"]);
      await createUnifiedScanner();
      expect(mockNativeCtor).toHaveBeenCalledWith({
        formats: ["qr_code", "ean_13", "ean_8"],
      });
      expect(mockHtml5Ctor).not.toHaveBeenCalled();
    });

    it("deve cair para fallback unificado quando nativo não suporta qr_code", async () => {
      installBarcodeDetector(["ean_13"]);
      const scanner = await createUnifiedScanner();
      await scanner.start("unified-id", vi.fn());
      expect(mockNativeCtor).not.toHaveBeenCalled();
      expect(mockHtml5Ctor).toHaveBeenCalledWith(
        "unified-id",
        expect.objectContaining({
          formatsToSupport: [0, 9, 10, 14, 15],
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        }),
      );
      expect(mockHtml5Start).toHaveBeenCalledWith(
        { facingMode: "environment" },
        expect.objectContaining({ fps: 12 }),
        expect.any(Function),
        expect.any(Function),
      );
    });

    it("deve cair para fallback unificado quando nativo suporta apenas qr_code", async () => {
      installBarcodeDetector(["qr_code"]);
      const scanner = await createUnifiedScanner();
      await scanner.start("unified-id-2", vi.fn());
      expect(mockNativeCtor).not.toHaveBeenCalled();
      expect(mockHtml5Ctor).toHaveBeenCalledWith(
        "unified-id-2",
        expect.objectContaining({
          formatsToSupport: [0, 9, 10, 14, 15],
        }),
      );
    });

    it("não deve gerar rejeição não tratada se applyVideoConstraints falhar", async () => {
      mockApplyVideoConstraints.mockRejectedValueOnce(new Error("unsupported"));
      const scanner = await createUnifiedScanner();
      await expect(scanner.start("unified-id-3", vi.fn())).resolves.toBeUndefined();
      mockApplyVideoConstraints.mockRejectedValueOnce(new Error("zoom unsupported"));
      expect(() => scanner.setZoom(2)).not.toThrow();
    });

    it("deve permitir nova leitura após chamar resume() no fallback", async () => {
      const captured: { handler: ((decoded: string) => void) | null } = { handler: null };
      mockHtml5Start.mockImplementationOnce(
        async (
          _camera: unknown,
          _config: unknown,
          onDecode: (decoded: string) => void,
        ) => {
          captured.handler = onDecode;
        },
      );
      const onScan = vi.fn();
      const scanner = await createUnifiedScanner();
      await scanner.start("unified-resume-id", onScan);

      captured.handler?.("https://example.com/nao-nfce");
      captured.handler?.("7891000100103");
      expect(onScan).toHaveBeenCalledTimes(1);

      scanner.resume?.();
      captured.handler?.("7891000100103");
      expect(onScan).toHaveBeenCalledTimes(2);
      expect(onScan).toHaveBeenLastCalledWith("7891000100103");
    });

    it("deve encerrar tracks se stop() for chamado enquanto getUserMedia estiver pendente", async () => {
      installBarcodeDetector(["qr_code", "ean_13"]);
      const stopTrack = vi.fn();
      let resolveStream: (stream: MediaStream) => void = () => undefined;
      const getUserMedia = vi.fn(
        () =>
          new Promise<MediaStream>((resolve) => {
            resolveStream = resolve;
          }),
      );
      Object.defineProperty(navigator, "mediaDevices", {
        value: { getUserMedia },
        configurable: true,
      });

      const container = document.createElement("div");
      container.id = "native-race-container";
      document.body.appendChild(container);

      const scanner = await createUnifiedScanner();
      const startPromise = scanner.start("native-race-container", vi.fn());
      await scanner.stop();

      const fakeStream = {
        getTracks: () => [{ stop: stopTrack }],
        getVideoTracks: () => [],
      } as unknown as MediaStream;
      resolveStream(fakeStream);
      await startPromise;

      expect(stopTrack).toHaveBeenCalledTimes(1);
      expect(container.querySelector("video")).toBeNull();
      container.remove();
    });
  });
});
