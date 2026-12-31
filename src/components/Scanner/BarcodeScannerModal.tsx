import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { Modal } from "../Modal/Modal";
import { Alert } from "../Alert/Alert";
import { Badge } from "../Badge/Badge";
import { Input } from "../Input/Input";
import { Button } from "../Button/Button";
import {
  createBarcodeScanner,
  createUnifiedScanner,
  type ScannerInstance,
} from "../../lib/scannerDetector";
import { isValidEan, isEanInCooldown, markEanProcessed } from "../../lib/barcodeService";
import { isKeyOnlyNfceInput, isNfceInput } from "../../domain/nfceParser";

export interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onScan: (ean: string) => void;
  onScanNfce?: (urlOrChave: string) => void | Promise<void>;
  continuous?: boolean;
}

const isPromiseLike = (value: unknown): value is Promise<void> => {
  return (
    typeof value === "object" &&
    value !== null &&
    "then" in value &&
    typeof (value as { then?: unknown }).then === "function"
  );
};

/**
 * Modal que exibe o leitor de código de barras e, quando configurado com `onScanNfce`,
 * também reconhece QR Codes e links de NFC-e na mesma sessão de câmera ou entrada manual.
 *
 * @param props.open - Estado de exibição do modal
 * @param props.onClose - Callback disparado para fechar o modal
 * @param props.onScan - Callback disparado quando um código de barras é lido com sucesso
 * @param props.onScanNfce - Callback opcional para tratar QR Code ou URL de NFC-e
 * @param props.continuous - Se verdadeiro, o modal não fecha após a primeira leitura de EAN
 */
export const BarcodeScannerModal = ({
  open,
  onClose,
  onScan,
  onScanNfce,
  continuous = false,
}: BarcodeScannerModalProps): ReactElement | null => {
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [submittingNfce, setSubmittingNfce] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [manualEan, setManualEan] = useState("");

  const scannerRef = useRef<ScannerInstance | null>(null);
  const stoppingRef = useRef<Promise<void> | null>(null);
  const isMountedRef = useRef(true);
  const onScanRef = useRef(onScan);
  const onScanNfceRef = useRef(onScanNfce);
  const onCloseRef = useRef(onClose);
  const continuousRef = useRef(continuous);
  const hasNfceSupport = Boolean(onScanNfce);
  const containerId = "barcode-scanner-container";

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    onScanNfceRef.current = onScanNfce;
  }, [onScanNfce]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    continuousRef.current = continuous;
  }, [continuous]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const canUseCamera = typeof window !== "undefined" && window.isSecureContext;

  const stopActiveScanner = useCallback((scanner?: ScannerInstance | null): Promise<void> => {
    const target = scanner ?? scannerRef.current;
    if (!target) {
      return stoppingRef.current ?? Promise.resolve();
    }
    if (target === scannerRef.current) {
      scannerRef.current = null;
    }
    const stopPromise = Promise.resolve(target.stop())
      .catch(() => undefined)
      .finally(() => {
        if (stoppingRef.current === stopPromise) {
          stoppingRef.current = null;
        }
      });
    stoppingRef.current = stopPromise;
    return stopPromise;
  }, []);

  const submitNfce = useCallback(async (rawValue: string, stoppedCamera: boolean): Promise<void> => {
    const handler = onScanNfceRef.current;
    if (!handler) return;

    setInputError(null);
    let result: void | Promise<void>;
    try {
      result = handler(rawValue);
    } catch (err) {
      if (isMountedRef.current) {
        setInputError(err instanceof Error ? err.message : "Falha ao consultar nota fiscal.");
        if (stoppedCamera) {
          setRetryCount((count) => count + 1);
        }
      }
      return;
    }

    if (isPromiseLike(result)) {
      setSubmittingNfce(true);
      try {
        await result;
        if (isMountedRef.current) {
          setManualEan("");
          onCloseRef.current();
        }
      } catch (err) {
        if (isMountedRef.current) {
          setInputError(err instanceof Error ? err.message : "Falha ao consultar nota fiscal.");
          if (stoppedCamera) {
            setRetryCount((count) => count + 1);
          }
        }
      } finally {
        if (isMountedRef.current) {
          setSubmittingNfce(false);
        }
      }
      return;
    }

    if (isMountedRef.current) {
      setManualEan("");
      onCloseRef.current();
    }
  }, []);

  useEffect(() => {
    if (!open || !canUseCamera) return;

    let mounted = true;
    let lastScanTimer: ReturnType<typeof setTimeout> | null = null;
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleResume = (scanner: ScannerInstance): void => {
      if (resumeTimer) clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => {
        if (mounted && scannerRef.current === scanner) {
          scanner.resume?.();
        }
      }, 1200);
    };

    const startScanner = async (): Promise<void> => {
      try {
        setCameraError(null);
        if (stoppingRef.current) {
          await stoppingRef.current;
        }
        if (!mounted) return;

        const scanner = hasNfceSupport
          ? await createUnifiedScanner()
          : await createBarcodeScanner();
        if (!mounted) {
          void stopActiveScanner(scanner);
          return;
        }
        scannerRef.current = scanner;

        await scanner.start(containerId, (code: string) => {
          if (!mounted) return;

          if (onScanNfceRef.current && isNfceInput(code)) {
            if (isKeyOnlyNfceInput(code)) {
              setInputError(
                "A SEFAZ-SP exige o link completo do QR Code (com o código de validação). A consulta apenas pela chave de 44 dígitos possui CAPTCHA.",
              );
              scheduleResume(scanner);
              return;
            }
            void stopActiveScanner(scanner);
            if (navigator.vibrate) {
              navigator.vibrate(100);
            }
            void submitNfce(code, true);
            return;
          }

          if (!isValidEan(code)) {
            setInputError(
              hasNfceSupport
                ? "QR Code ou código não reconhecido. Aponte para um código de barras (EAN/UPC) ou QR Code da NFC-e."
                : "Código de barras inválido. Tente aproximar ou ajustar o foco.",
            );
            scheduleResume(scanner);
            return;
          }

          if (continuousRef.current && isEanInCooldown(code)) {
            scheduleResume(scanner);
            return;
          }
          markEanProcessed(code);

          setInputError(null);
          setLastScanned(code);

          if (navigator.vibrate) {
            navigator.vibrate(100);
          }

          onScanRef.current(code);

          if (!continuousRef.current) {
            onCloseRef.current();
          } else {
            scheduleResume(scanner);
            lastScanTimer = setTimeout(() => {
              if (mounted) setLastScanned(null);
            }, 2000);
          }
        });
      } catch (err) {
        if (mounted) {
          setCameraError(err instanceof Error ? err.message : "Erro ao iniciar a câmera");
        }
      }
    };

    const startTimer = setTimeout(() => {
      if (mounted) {
        void startScanner();
      }
    }, 100);

    return () => {
      mounted = false;
      clearTimeout(startTimer);
      if (lastScanTimer) clearTimeout(lastScanTimer);
      if (resumeTimer) clearTimeout(resumeTimer);
      if (scannerRef.current) {
        void stopActiveScanner(scannerRef.current);
      }
    };
  }, [open, canUseCamera, hasNfceSupport, retryCount, stopActiveScanner, submitNfce]);

  useEffect(() => {
    if (scannerRef.current) {
      scannerRef.current.setZoom(zoom);
    }
  }, [zoom]);

  const handleManualSubmit = (): void => {
    const value = manualEan.trim();
    if (!value || submittingNfce) return;

    setInputError(null);

    if (onScanNfceRef.current && isNfceInput(value)) {
      if (isKeyOnlyNfceInput(value)) {
        setInputError(
          "A SEFAZ-SP exige o link completo do QR Code (com o código de validação). A consulta apenas pela chave de 44 dígitos possui CAPTCHA.",
        );
        return;
      }
      void submitNfce(value, false);
      return;
    }

    if (isValidEan(value)) {
      onScanRef.current(value);
      setManualEan("");
      if (!continuousRef.current) onCloseRef.current();
      return;
    }

    setInputError(
      hasNfceSupport
        ? "Código inválido. Digite um código de barras (8 a 14 números) ou cole o link completo do QR Code da NFC-e."
        : "O código digitado é inválido. Digite apenas de 8 a 14 números.",
    );
  };

  const manualControls = (
    <div className="mt-4 space-y-2.5">
      <div className="flex gap-2 items-center">
        <Input
          value={manualEan}
          onChange={(e) => setManualEan(e.target.value)}
          placeholder={
            hasNfceSupport
              ? "Código de barras ou link do QR Code da NFC-e..."
              : "Ou digite o código de barras..."
          }
          aria-label={
            hasNfceSupport ? "Código de barras ou link da nota fiscal" : "Código de barras"
          }
          className="flex-1"
          data-testid="scanner-manual-input"
          onKeyDown={(e) => {
            if (e.key === "Enter") handleManualSubmit();
          }}
        />
        <Button
          onClick={handleManualSubmit}
          disabled={!manualEan.trim() || submittingNfce}
          data-testid="scanner-manual-submit"
        >
          {submittingNfce ? "..." : "OK"}
        </Button>
      </div>

      {submittingNfce && (
        <Alert type="info" testId="scanner-nfce-loading">
          <span className="text-xs flex items-center gap-2">
            <span className="loading loading-spinner loading-xs" aria-hidden="true" />
            Consultando nota fiscal na SEFAZ-SP...
          </span>
        </Alert>
      )}

      {inputError && (
        <Alert type="warning" testId="scanner-input-error">
          <span className="text-xs">{inputError}</span>
        </Alert>
      )}
    </div>
  );

  if (!canUseCamera && open) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title={hasNfceSupport ? "Escanear Código ou Nota Fiscal" : "Scanner indisponível"}
      >
        <Button
          variant="ghost"
          size="sm"
          onClick={onClose}
          className="btn-circle absolute right-2 top-2 z-50"
          aria-label="Fechar scanner"
          data-testid="scanner-close-button"
        >
          ✕
        </Button>
        <Alert type="warning">
          A câmera só pode ser acessada em conexões seguras (HTTPS).
        </Alert>
        {hasNfceSupport && manualControls}
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={hasNfceSupport ? "Escanear Código ou Nota Fiscal" : "Ler Código de Barras"}
      className="p-4"
    >
      <Button
        variant="ghost"
        size="sm"
        onClick={onClose}
        className="btn-circle absolute right-2 top-2 z-50"
        aria-label="Fechar scanner"
        data-testid="scanner-close-button"
      >
        ✕
      </Button>

      {cameraError ? (
        <Alert type="warning" testId="scanner-camera-error">
          <div className="space-y-2">
            <div>
              Precisamos de acesso à câmera para ler os códigos. Verifique as configurações do seu
              navegador.
              <div className="text-xs mt-1 opacity-70">{cameraError}</div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setRetryCount((count) => count + 1)}
              data-testid="scanner-retry-camera"
            >
              Tentar câmera novamente
            </Button>
          </div>
        </Alert>
      ) : (
        <div className="relative w-full aspect-square bg-base-300 rounded-xl overflow-hidden mt-2">
          <div id={containerId} className="w-full h-full origin-center" />

          {!submittingNfce && (
            <div className="absolute inset-0 pointer-events-none z-10">
              <div className="w-full h-0.5 bg-red-500/80 shadow-[0_0_8px_rgba(239,68,68,0.8)] animate-[scan_2s_ease-in-out_infinite]" />
            </div>
          )}

          <div className="absolute bottom-4 left-0 right-0 flex justify-center px-4 z-20">
            <div className="bg-base-100/80 backdrop-blur rounded-full px-2 py-1 flex items-center gap-2 shadow-lg">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setZoom((z) => Math.max(1, z - 0.5))}
                className="btn-circle"
                aria-label="Diminuir zoom"
                data-testid="scanner-zoom-out"
              >
                -
              </Button>
              <span
                className="font-mono text-sm w-10 text-center"
                data-testid="scanner-zoom-level"
              >
                {zoom.toFixed(1)}x
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setZoom((z) => Math.min(3, z + 0.5))}
                className="btn-circle"
                aria-label="Aumentar zoom"
                data-testid="scanner-zoom-in"
              >
                +
              </Button>
            </div>
          </div>

          {lastScanned && (
            <Badge
              variant="success"
              className="absolute top-4 left-1/2 -translate-x-1/2 shadow-lg animate-in fade-in slide-in-from-top-4 flex items-center gap-2 p-3 font-bold z-20"
            >
              ✓ {lastScanned}
            </Badge>
          )}
        </div>
      )}

      {hasNfceSupport && !cameraError && (
        <p className="mt-2 text-center text-xs text-base-content/70">
          Aponte para o código de barras do produto ou QR Code da nota fiscal.
        </p>
      )}

      {continuous && !cameraError && (
        <div className="mt-3 text-center text-sm text-base-content/60 animate-pulse">
          Escaneando em modo contínuo...
        </div>
      )}

      {manualControls}
    </Modal>
  );
};
