import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactElement } from "react";
import { Modal } from "../Modal/Modal";
import { Alert } from "../Alert/Alert";
import { Input } from "../Input/Input";
import { Button } from "../Button/Button";
import {
  createQrCodeScanner,
  decodeQrCodeFromImageFile,
  type ScannerInstance,
} from "../../lib/scannerDetector";
import { isKeyOnlyNfceInput } from "../../domain/nfceParser";

export interface NfceScannerModalProps {
  open: boolean;
  onClose: () => void;
  onScanUrl: (urlOrChave: string) => void | Promise<void>;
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
 * Modal para leitura do QR Code da Nota Fiscal de Consumidor Eletrônica (NFC-e).
 * Permite leitura pela câmera com controle de zoom, envio de foto/imagem da galeria
 * e campo alternativo para colar o link completo do QR Code, exibindo loading e
 * erros inline sem ocultar a câmera.
 *
 * @param props.open - Indica se o modal está aberto
 * @param props.onClose - Callback disparado ao fechar o modal
 * @param props.onScanUrl - Callback disparado ao capturar a URL do QR Code
 * @returns Elemento React do modal de leitura de QR Code ou null
 */
export const NfceScannerModal = ({
  open,
  onClose,
  onScanUrl,
}: NfceScannerModalProps): ReactElement | null => {
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [manualInput, setManualInput] = useState("");
  const [readingFile, setReadingFile] = useState(false);

  const scannerRef = useRef<ScannerInstance | null>(null);
  const stoppingRef = useRef<Promise<void> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isMountedRef = useRef(true);
  const onScanUrlRef = useRef(onScanUrl);
  const onCloseRef = useRef(onClose);
  const containerId = "nfce-qr-scanner-container";

  useEffect(() => {
    onScanUrlRef.current = onScanUrl;
  }, [onScanUrl]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const canUseCamera = typeof window !== "undefined" && window.isSecureContext;
  const showsKeyOnlyHint = isKeyOnlyNfceInput(manualInput);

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

  const submitScannedOrManual = useCallback(
    async (rawValue: string, stoppedCamera: boolean): Promise<void> => {
      setActionError(null);
      let result: void | Promise<void>;
      try {
        result = onScanUrlRef.current(rawValue);
      } catch (err) {
        if (isMountedRef.current) {
          setActionError(
            err instanceof Error ? err.message : "Falha ao consultar nota fiscal.",
          );
          if (stoppedCamera) {
            setRetryCount((count) => count + 1);
          }
        }
        return;
      }

      if (isPromiseLike(result)) {
        setSubmitting(true);
        try {
          await result;
          if (isMountedRef.current) {
            setManualInput("");
            onCloseRef.current();
          }
        } catch (err) {
          if (isMountedRef.current) {
            setActionError(
              err instanceof Error ? err.message : "Falha ao consultar nota fiscal.",
            );
            if (stoppedCamera) {
              setRetryCount((count) => count + 1);
            }
          }
        } finally {
          if (isMountedRef.current) {
            setSubmitting(false);
          }
        }
        return;
      }

      if (isMountedRef.current) {
        setManualInput("");
        onCloseRef.current();
      }
    },
    [],
  );

  useEffect(() => {
    if (!open || !canUseCamera) return;

    let mounted = true;

    const startScanner = async (): Promise<void> => {
      try {
        setCameraError(null);
        if (stoppingRef.current) {
          await stoppingRef.current;
        }
        if (!mounted) return;

        const scanner = await createQrCodeScanner();
        if (!mounted) {
          void stopActiveScanner(scanner);
          return;
        }
        scannerRef.current = scanner;

        await scanner.start(containerId, (scannedText: string) => {
          if (!mounted) return;
          void stopActiveScanner(scanner);

          if (navigator.vibrate) {
            navigator.vibrate(100);
          }

          void submitScannedOrManual(scannedText, true);
        });
      } catch (err) {
        if (mounted) {
          setCameraError(
            err instanceof Error
              ? err.message
              : "Erro ao acessar a câmera. Você também pode enviar uma foto ou colar o link completo do QR Code.",
          );
        }
      }
    };

    const timer = setTimeout(() => {
      if (mounted) {
        void startScanner();
      }
    }, 100);

    return () => {
      mounted = false;
      clearTimeout(timer);
      if (scannerRef.current) {
        void stopActiveScanner(scannerRef.current);
      }
    };
  }, [open, canUseCamera, retryCount, stopActiveScanner, submitScannedOrManual]);

  useEffect(() => {
    if (scannerRef.current) {
      scannerRef.current.setZoom(zoom);
    }
  }, [zoom]);

  const handleManualSubmit = (): void => {
    const trimmed = manualInput.trim();
    if (!trimmed || submitting) return;

    void submitScannedOrManual(trimmed, false);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setReadingFile(true);
    setActionError(null);
    try {
      const decodedUrl = await decodeQrCodeFromImageFile(file);
      await submitScannedOrManual(decodedUrl, false);
    } catch (fileError) {
      if (isMountedRef.current) {
        setActionError(
          fileError instanceof Error
            ? fileError.message
            : "Não foi possível ler o QR Code da imagem selecionada.",
        );
      }
    } finally {
      if (isMountedRef.current) {
        setReadingFile(false);
      }
    }
  };

  const manualControls = (
    <div className="mt-4 space-y-2.5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => void handleFileChange(event)}
        data-testid="nfce-scanner-file-input"
      />
      <Button
        type="button"
        variant="secondary"
        className="w-full min-h-11 sm:min-h-9"
        disabled={readingFile || submitting}
        onClick={() => fileInputRef.current?.click()}
        data-testid="nfce-scanner-upload-button"
      >
        {readingFile ? "Lendo QR Code da foto..." : "Ler QR Code de uma foto/imagem"}
      </Button>

      <div className="flex gap-2 items-center">
        <Input
          value={manualInput}
          onChange={(e) => setManualInput(e.target.value)}
          placeholder="Cole o link completo do QR Code da nota (SEFAZ-SP)..."
          aria-label="Link completo do QR Code da nota fiscal"
          className="flex-1"
          data-testid="nfce-scanner-manual-input"
          onKeyDown={(e) => {
            if (e.key === "Enter") handleManualSubmit();
          }}
        />
        <Button
          onClick={handleManualSubmit}
          disabled={!manualInput.trim() || submitting}
          data-testid="nfce-scanner-manual-submit"
        >
          {submitting ? "..." : "Carregar"}
        </Button>
      </div>

      {submitting && (
        <Alert type="info" testId="nfce-scanner-loading">
          <span className="text-xs flex items-center gap-2">
            <span className="loading loading-spinner loading-xs" aria-hidden="true" />
            Consultando nota fiscal na SEFAZ-SP...
          </span>
        </Alert>
      )}

      {actionError && (
        <Alert type="error" testId="nfce-scanner-action-error">
          <span className="text-xs">{actionError}</span>
        </Alert>
      )}

      {showsKeyOnlyHint && (
        <Alert type="warning" testId="nfce-key-only-warning">
          <span className="text-xs">
            A SEFAZ-SP exige o link completo do QR Code (com o código de validação). A consulta
            apenas pela chave de 44 dígitos possui CAPTCHA.
          </span>
        </Alert>
      )}
    </div>
  );

  if (!canUseCamera && open) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Escanear Nota Fiscal"
        testId="nfce-scanner-modal"
      >
        <Button
          variant="ghost"
          size="sm"
          onClick={onClose}
          className="btn-circle min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 absolute right-2 top-2 z-50"
          aria-label="Fechar scanner de nota fiscal"
          data-testid="nfce-scanner-close-button"
        >
          ✕
        </Button>
        <Alert type="warning">
          A câmera só pode ser acessada em conexões seguras (HTTPS). Envie uma foto do QR Code ou
          cole o link completo abaixo.
        </Alert>
        {manualControls}
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Escanear QR Code da Nota Fiscal"
      className="p-4"
      testId="nfce-scanner-modal"
    >
      <Button
        variant="ghost"
        size="sm"
        onClick={onClose}
        className="btn-circle min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 absolute right-2 top-2 z-50"
        aria-label="Fechar scanner de nota fiscal"
        data-testid="nfce-scanner-close-button"
      >
        ✕
      </Button>

      {cameraError ? (
        <Alert type="warning" testId="nfce-scanner-error">
          <div className="space-y-2">
            <div>
              Não foi possível ler pela câmera.
              <div className="text-xs mt-1 opacity-80">{cameraError}</div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setRetryCount((count) => count + 1)}
              data-testid="nfce-scanner-retry-camera"
            >
              Tentar câmera novamente
            </Button>
          </div>
        </Alert>
      ) : (
        <>
          <div className="relative w-full aspect-square bg-base-300 rounded-xl overflow-hidden mt-2">
            <div id={containerId} className="w-full h-full origin-center" />

            {!submitting && (
              <div className="absolute inset-0 pointer-events-none z-10 flex items-center justify-center">
                <div className="w-56 h-56 border-2 border-primary/80 rounded-2xl relative animate-pulse">
                  <div className="absolute -top-1 -left-1 w-6 h-6 border-t-4 border-l-4 border-primary" />
                  <div className="absolute -top-1 -right-1 w-6 h-6 border-t-4 border-r-4 border-primary" />
                  <div className="absolute -bottom-1 -left-1 w-6 h-6 border-b-4 border-l-4 border-primary" />
                  <div className="absolute -bottom-1 -right-1 w-6 h-6 border-b-4 border-r-4 border-primary" />
                </div>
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
                  data-testid="nfce-scanner-zoom-out"
                >
                  -
                </Button>
                <span
                  className="font-mono text-sm w-10 text-center"
                  data-testid="nfce-scanner-zoom-level"
                >
                  {zoom.toFixed(1)}x
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setZoom((z) => Math.min(3, z + 0.5))}
                  className="btn-circle"
                  aria-label="Aumentar zoom"
                  data-testid="nfce-scanner-zoom-in"
                >
                  +
                </Button>
              </div>
            </div>
          </div>
          <p className="mt-2 text-center text-xs text-base-content/70">
            Mantenha em 1.0x a ~15 cm com boa luz para focar QR Codes densos.
          </p>
        </>
      )}

      {manualControls}
    </Modal>
  );
};
