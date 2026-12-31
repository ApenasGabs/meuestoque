declare global {
  class BarcodeDetector {
    constructor(options?: { formats: string[] });
    detect(image: ImageBitmapSource): Promise<Array<{ rawValue: string }>>;
    static getSupportedFormats(): Promise<string[]>;
  }
  interface Window {
    BarcodeDetector?: typeof BarcodeDetector;
  }
}

export interface ScannerInstance {
  start(containerId: string, onScan: (ean: string) => void): Promise<void>;
  stop(): Promise<void>;
  setZoom(zoom: number): void;
  resume?(): void;
}

type FallbackScannerMode = "barcode" | "qr" | "unified";

const BARCODE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];
const UNIFIED_FORMATS = ["qr_code", ...BARCODE_FORMATS];

const buildPreferredVideoConstraints = (): MediaTrackConstraints => ({
  facingMode: { ideal: "environment" },
  width: { ideal: 1920 },
  height: { ideal: 1080 },
});

const buildHdVideoConstraints = (): MediaTrackConstraints => ({
  facingMode: { ideal: "environment" },
  width: { ideal: 1280 },
  height: { ideal: 720 },
});

const applyTrackConstraintsSafe = (
  track: MediaStreamTrack,
  constraints: MediaTrackConstraints,
): void => {
  try {
    void Promise.resolve(track.applyConstraints(constraints)).catch(() => undefined);
  } catch {
    // Alguns navegadores nao permitem alterar constraints dinamicamente
  }
};

const tryApplyContinuousFocus = (stream: MediaStream): void => {
  const track = stream.getVideoTracks()[0];
  if (!track || typeof track.getCapabilities !== "function") return;
  try {
    const capabilities = track.getCapabilities() as MediaTrackCapabilities & {
      focusMode?: string[];
    };
    if (Array.isArray(capabilities.focusMode) && capabilities.focusMode.includes("continuous")) {
      applyTrackConstraintsSafe(track, {
        // @ts-expect-error - focusMode ainda nao esta presente na definicao padrao de MediaTrackConstraintSet
        advanced: [{ focusMode: "continuous" }],
      });
    }
  } catch {
    // Alguns navegadores nao permitem alterar foco dinamicamente
  }
};

/**
 * Instancia o leitor de código de barras apropriado para o ambiente atual.
 * Prioriza a API nativa do navegador se disponível, caso contrário utiliza o fallback html5-qrcode.
 *
 * @returns Promessa contendo a instância de ScannerInstance resolvida
 */
export const createBarcodeScanner = async (): Promise<ScannerInstance> => {
  if (typeof window !== "undefined" && "BarcodeDetector" in window) {
    try {
      const formats = (await window.BarcodeDetector?.getSupportedFormats()) || [];
      const supported = BARCODE_FORMATS.filter((format) => formats.includes(format));
      if (supported.includes("ean_13") || supported.includes("upc_a")) {
        return new NativeBarcodeScanner(supported);
      }
    } catch {
      // Fallthrough para html5-qrcode
    }
  }

  return new FallbackBarcodeScanner("barcode");
};

/**
 * Instancia o leitor de QR Code para leitura de NFC-e.
 * Prioriza a API nativa do navegador se disponível, caso contrário utiliza o fallback html5-qrcode.
 *
 * @returns Promessa contendo a instância de ScannerInstance configurada para QR Code
 */
export const createQrCodeScanner = async (): Promise<ScannerInstance> => {
  if (typeof window !== "undefined" && "BarcodeDetector" in window) {
    try {
      const formats = (await window.BarcodeDetector?.getSupportedFormats()) || [];
      if (formats.includes("qr_code")) {
        return new NativeBarcodeScanner(["qr_code"]);
      }
    } catch {
      // Fallthrough para html5-qrcode
    }
  }

  return new FallbackBarcodeScanner("qr");
};

/**
 * Instancia um leitor unificado capaz de reconhecer códigos de barras (EAN/UPC)
 * e QR Codes (NFC-e) na mesma sessão de câmera.
 * Prioriza a API nativa BarcodeDetector quando suporta QR Code e ao menos um formato EAN/UPC.
 *
 * @returns Promessa contendo a instância de ScannerInstance configurada em modo unificado
 */
export const createUnifiedScanner = async (): Promise<ScannerInstance> => {
  if (typeof window !== "undefined" && "BarcodeDetector" in window) {
    try {
      const formats = (await window.BarcodeDetector?.getSupportedFormats()) || [];
      const supported = UNIFIED_FORMATS.filter((format) => formats.includes(format));
      const hasQr = supported.includes("qr_code");
      const hasBarcode = BARCODE_FORMATS.some((format) => supported.includes(format));
      if (hasQr && hasBarcode) {
        return new NativeBarcodeScanner(supported);
      }
    } catch {
      // Fallthrough para html5-qrcode
    }
  }

  return new FallbackBarcodeScanner("unified");
};

/**
 * Decodifica um QR Code a partir de um arquivo de imagem selecionado da galeria/câmera.
 * Tenta primeiro a API nativa BarcodeDetector e faz fallback para html5-qrcode.
 *
 * @param file - Arquivo de imagem (JPEG, PNG, WebP) contendo o QR Code
 * @returns Texto/URL lido do QR Code
 * @throws {Error} Quando nenhum QR Code legível for encontrado na imagem
 */
export const decodeQrCodeFromImageFile = async (file: File): Promise<string> => {
  if (typeof window !== "undefined" && "BarcodeDetector" in window) {
    try {
      const formats = (await window.BarcodeDetector?.getSupportedFormats()) || [];
      if (formats.includes("qr_code") && typeof createImageBitmap === "function") {
        const bitmap = await createImageBitmap(file);
        try {
          const detector = new BarcodeDetector({ formats: ["qr_code"] });
          const results = await detector.detect(bitmap);
          const rawValue = results[0]?.rawValue?.trim();
          if (rawValue) return rawValue;
        } finally {
          bitmap.close?.();
        }
      }
    } catch {
      // Fallthrough para html5-qrcode
    }
  }

  const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
  const tempId = `qr-file-reader-${Date.now()}`;
  const tempDiv = document.createElement("div");
  tempDiv.id = tempId;
  tempDiv.style.display = "none";
  document.body.appendChild(tempDiv);

  const reader = new Html5Qrcode(tempId, {
    verbose: false,
    formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
  });

  try {
    const decoded = await reader.scanFile(file, false);
    const trimmed = decoded.trim();
    if (!trimmed) {
      throw new Error("Não foi possível ler o QR Code nesta imagem.");
    }
    return trimmed;
  } catch {
    throw new Error(
      "Não foi possível ler o QR Code nesta imagem. Tente uma foto mais próxima, reta e bem iluminada ou cole o link da nota.",
    );
  } finally {
    try {
      reader.clear();
    } catch {
      // Ignora erro de limpeza do elemento temporario
    }
    tempDiv.remove();
  }
};

class NativeBarcodeScanner implements ScannerInstance {
  private detector: BarcodeDetector;
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private rafId: number | null = null;
  private isScanning = false;
  private hasDetected = false;
  private stopped = false;
  private scanLoopFn: (() => Promise<void>) | null = null;

  constructor(formats: string[] = ["ean_13", "ean_8", "upc_a", "upc_e"]) {
    this.detector = new BarcodeDetector({ formats });
  }

  private releaseMedia(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
      if (this.video.parentNode) {
        this.video.parentNode.removeChild(this.video);
      }
      this.video = null;
    }
  }

  private async requestPreferredStream(): Promise<MediaStream> {
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: buildPreferredVideoConstraints(),
      });
    } catch {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: buildHdVideoConstraints(),
        });
      } catch {
        return await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
      }
    }
  }

  async start(containerId: string, onScan: (ean: string) => void): Promise<void> {
    const container = document.getElementById(containerId);
    if (!container) throw new Error("Container element not found");

    this.stopped = false;
    this.isScanning = false;
    this.hasDetected = false;

    const video = document.createElement("video");
    video.style.width = "100%";
    video.style.height = "100%";
    video.style.objectFit = "cover";
    video.setAttribute("playsinline", "true");
    this.video = video;
    container.appendChild(video);

    let stream: MediaStream;
    try {
      stream = await this.requestPreferredStream();
    } catch {
      this.releaseMedia();
      throw new Error("Camera permission denied or not available");
    }

    if (this.stopped) {
      stream.getTracks().forEach((track) => track.stop());
      this.releaseMedia();
      return;
    }

    this.stream = stream;
    try {
      tryApplyContinuousFocus(stream);
      video.srcObject = stream;
      await video.play();
    } catch {
      this.releaseMedia();
      throw new Error("Camera permission denied or not available");
    }

    if (this.stopped) {
      this.releaseMedia();
      return;
    }

    this.isScanning = true;
    this.hasDetected = false;

    const scanLoop = async (): Promise<void> => {
      if (!this.isScanning || this.stopped || !this.video || this.hasDetected) return;

      if (this.video.readyState === this.video.HAVE_ENOUGH_DATA) {
        try {
          const barcodes = await this.detector.detect(this.video);
          if (barcodes.length > 0 && !this.hasDetected && !this.stopped) {
            const value = barcodes[0].rawValue?.trim();
            if (value) {
              this.hasDetected = true;
              this.isScanning = false;
              onScan(value);
              return;
            }
          }
        } catch {
          // Ignora frames vazios ou sem detecção
        }
      }
      if (!this.stopped && this.isScanning && !this.hasDetected) {
        this.rafId = requestAnimationFrame(scanLoop);
      }
    };

    this.scanLoopFn = scanLoop;
    void scanLoop();
  }

  resume(): void {
    if (this.stopped || !this.video || !this.scanLoopFn || this.isScanning) return;
    this.hasDetected = false;
    this.isScanning = true;
    this.rafId = requestAnimationFrame(() => {
      void this.scanLoopFn?.();
    });
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.isScanning = false;
    this.hasDetected = true;
    this.scanLoopFn = null;
    this.releaseMedia();
  }

  setZoom(zoom: number): void {
    if (!this.stream) return;
    const track = this.stream.getVideoTracks()[0];
    if (track && track.getCapabilities) {
      try {
        const capabilities = track.getCapabilities();
        if ("zoom" in capabilities) {
          applyTrackConstraintsSafe(track, {
            // @ts-expect-error - 'zoom' existe em navegadores modernos mas falta nas defs padrao do TS
            advanced: [{ zoom }],
          });
        }
      } catch {
        // Ignora erro caso zoom nativo nao seja suportado
      }
    }
  }
}

interface Html5QrcodeWithConstraints {
  applyVideoConstraints?: (constraints: MediaTrackConstraints) => Promise<void> | void;
}

class FallbackBarcodeScanner implements ScannerInstance {
  private scanner: import("html5-qrcode").Html5Qrcode | null = null;
  private mode: FallbackScannerMode;
  private hasDetected = false;

  constructor(mode: FallbackScannerMode = "barcode") {
    this.mode = mode;
  }

  private applyScannerVideoConstraints(constraints: MediaTrackConstraints): void {
    if (!this.scanner) return;
    const candidate = this.scanner as unknown as Html5QrcodeWithConstraints;
    if (typeof candidate.applyVideoConstraints !== "function") return;
    try {
      void Promise.resolve(candidate.applyVideoConstraints(constraints)).catch(() => undefined);
    } catch {
      // Ignora caso constraints nao sejam suportadas pelo navegador
    }
  }

  async start(containerId: string, onScan: (ean: string) => void): Promise<void> {
    const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
    this.hasDetected = false;

    const barcodeFormats = [
      Html5QrcodeSupportedFormats.EAN_13,
      Html5QrcodeSupportedFormats.EAN_8,
      Html5QrcodeSupportedFormats.UPC_A,
      Html5QrcodeSupportedFormats.UPC_E,
    ];

    const formatsToSupport =
      this.mode === "qr"
        ? [Html5QrcodeSupportedFormats.QR_CODE]
        : this.mode === "unified"
          ? [Html5QrcodeSupportedFormats.QR_CODE, ...barcodeFormats]
          : barcodeFormats;

    this.scanner = new Html5Qrcode(containerId, {
      verbose: false,
      formatsToSupport,
      useBarCodeDetectorIfSupported: true,
      experimentalFeatures: { useBarCodeDetectorIfSupported: true },
    });

    const handleDecode = (decodedText: string): void => {
      if (this.hasDetected) return;
      const trimmed = decodedText.trim();
      if (!trimmed) return;
      this.hasDetected = true;
      onScan(trimmed);
    };

    const isQrCapable = this.mode === "qr" || this.mode === "unified";

    const baseScanConfig = {
      fps: isQrCapable ? 12 : 10,
      qrbox: isQrCapable
        ? (viewfinderWidth: number, viewfinderHeight: number) => {
            const size = Math.max(
              200,
              Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.78),
            );
            return { width: size, height: size };
          }
        : { width: 250, height: 150 },
      aspectRatio: 1.0,
    };

    try {
      await this.scanner.start(
        { facingMode: "environment" },
        {
          ...baseScanConfig,
          videoConstraints: buildPreferredVideoConstraints(),
        },
        handleDecode,
        () => {
          // Ignora erros de frame sem codigo
        },
      );
    } catch {
      try {
        await this.scanner.start(
          { facingMode: "environment" },
          {
            ...baseScanConfig,
            videoConstraints: buildHdVideoConstraints(),
          },
          handleDecode,
          () => {
            // Ignora erros de frame sem codigo
          },
        );
      } catch {
        await this.scanner.start(
          { facingMode: "environment" },
          baseScanConfig,
          handleDecode,
          () => {
            // Ignora erros de frame sem codigo
          },
        );
      }
    }

    this.applyScannerVideoConstraints({
      // @ts-expect-error - focusMode ainda nao esta presente na definicao padrao de MediaTrackConstraintSet
      advanced: [{ focusMode: "continuous" }],
    });
  }

  resume(): void {
    if (this.scanner) {
      this.hasDetected = false;
    }
  }

  async stop(): Promise<void> {
    this.hasDetected = true;
    if (this.scanner) {
      try {
        await this.scanner.stop();
        this.scanner.clear();
      } catch {
        // Ignora erros durante o stop
      }
      this.scanner = null;
    }
  }

  setZoom(zoom: number): void {
    this.applyScannerVideoConstraints({
      // @ts-expect-error - 'zoom' existe em navegadores modernos mas falta nas defs padrao do TS
      advanced: [{ zoom }],
    });
  }
}
