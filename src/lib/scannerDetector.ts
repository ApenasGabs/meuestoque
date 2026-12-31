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
}

const buildPreferredVideoConstraints = (): MediaTrackConstraints => ({
  facingMode: { ideal: "environment" },
  width: { ideal: 1280 },
  height: { ideal: 720 },
});

const tryApplyContinuousFocus = (stream: MediaStream): void => {
  const track = stream.getVideoTracks()[0];
  if (!track || typeof track.getCapabilities !== "function") return;
  try {
    const capabilities = track.getCapabilities() as MediaTrackCapabilities & {
      focusMode?: string[];
    };
    if (Array.isArray(capabilities.focusMode) && capabilities.focusMode.includes("continuous")) {
      void track.applyConstraints({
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
      if (formats.includes("ean_13") || formats.includes("upc_a")) {
        return new NativeBarcodeScanner(["ean_13", "ean_8", "upc_a", "upc_e"]);
      }
    } catch {
      // Fallthrough para html5-qrcode
    }
  }

  return new FallbackBarcodeScanner(false);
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

  return new FallbackBarcodeScanner(true);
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

  constructor(formats: string[] = ["ean_13", "ean_8", "upc_a", "upc_e"]) {
    this.detector = new BarcodeDetector({ formats });
  }

  async start(containerId: string, onScan: (ean: string) => void): Promise<void> {
    const container = document.getElementById(containerId);
    if (!container) throw new Error("Container element not found");

    this.video = document.createElement("video");
    this.video.style.width = "100%";
    this.video.style.height = "100%";
    this.video.style.objectFit = "cover";
    this.video.setAttribute("playsinline", "true");
    container.appendChild(this.video);

    try {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: buildPreferredVideoConstraints(),
        });
      } catch {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
      }
      tryApplyContinuousFocus(this.stream);
      this.video.srcObject = this.stream;
      await this.video.play();
    } catch {
      throw new Error("Camera permission denied or not available");
    }

    this.isScanning = true;
    this.hasDetected = false;

    const scanLoop = async (): Promise<void> => {
      if (!this.isScanning || !this.video || this.hasDetected) return;

      if (this.video.readyState === this.video.HAVE_ENOUGH_DATA) {
        try {
          const barcodes = await this.detector.detect(this.video);
          if (barcodes.length > 0 && !this.hasDetected) {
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
      this.rafId = requestAnimationFrame(scanLoop);
    };

    void scanLoop();
  }

  async stop(): Promise<void> {
    this.isScanning = false;
    this.hasDetected = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
    }
    if (this.video && this.video.parentNode) {
      this.video.parentNode.removeChild(this.video);
    }
    this.stream = null;
    this.video = null;
  }

  setZoom(zoom: number): void {
    if (!this.stream) return;
    const track = this.stream.getVideoTracks()[0];
    if (track && track.getCapabilities) {
      try {
        const capabilities = track.getCapabilities();
        if ("zoom" in capabilities) {
          // @ts-expect-error - 'zoom' existe em navegadores modernos mas falta nas defs padrao do TS
          void track.applyConstraints({ advanced: [{ zoom }] });
        }
      } catch {
        // Ignora erro caso zoom nativo nao seja suportado
      }
    }
  }
}

class FallbackBarcodeScanner implements ScannerInstance {
  private scanner: import("html5-qrcode").Html5Qrcode | null = null;
  private isQrCode: boolean;
  private hasDetected = false;

  constructor(isQrCode = false) {
    this.isQrCode = isQrCode;
  }

  async start(containerId: string, onScan: (ean: string) => void): Promise<void> {
    const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
    this.hasDetected = false;

    const formatsToSupport = this.isQrCode
      ? [Html5QrcodeSupportedFormats.QR_CODE]
      : [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
        ];

    this.scanner = new Html5Qrcode(containerId, {
      verbose: false,
      formatsToSupport,
    });

    const handleDecode = (decodedText: string): void => {
      if (this.hasDetected) return;
      const trimmed = decodedText.trim();
      if (!trimmed) return;
      this.hasDetected = true;
      onScan(trimmed);
    };

    const baseScanConfig = {
      fps: 10,
      qrbox: this.isQrCode
        ? (viewfinderWidth: number, viewfinderHeight: number) => {
            const size = Math.max(180, Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.7));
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
      try {
        // @ts-expect-error - applyVideoConstraints existe em runtime na biblioteca
        void this.scanner.applyVideoConstraints({ advanced: [{ focusMode: "continuous" }] });
      } catch {
        // Ignora caso foco continuo nao seja suportado
      }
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
    if (this.scanner) {
      try {
        // @ts-expect-error - applyVideoConstraints existe em runtime na biblioteca
        void this.scanner.applyVideoConstraints({ advanced: [{ zoom }] });
      } catch {
        // Ignora caso zoom nao seja suportado
      }
    }
  }
}
