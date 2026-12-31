import { useEffect, useRef, useState, type ChangeEvent, type ReactElement } from "react";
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
  onScanUrl: (urlOrChave: string) => void;
}

/**
 * Modal para leitura do QR Code da Nota Fiscal de Consumidor Eletrônica (NFC-e).
 * Permite leitura pela câmera com controle de zoom, envio de foto/imagem da galeria
 * e campo alternativo para colar o link completo do QR Code.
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
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [manualInput, setManualInput] = useState("");
  const [readingFile, setReadingFile] = useState(false);
  const scannerRef = useRef<ScannerInstance | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const containerId = "nfce-qr-scanner-container";

  const canUseCamera = typeof window !== "undefined" && window.isSecureContext;
  const showsKeyOnlyHint = isKeyOnlyNfceInput(manualInput);

  useEffect(() => {
    if (!open || !canUseCamera) return;

    let mounted = true;

    const startScanner = async (): Promise<void> => {
      try {
        setError(null);
        const scanner = await createQrCodeScanner();
        scannerRef.current = scanner;

        await scanner.start(containerId, (scannedText: string) => {
          if (!mounted) return;
          void scanner.stop();

          if (navigator.vibrate) {
            navigator.vibrate(100);
          }

          onScanUrl(scannedText);
          onClose();
        });
      } catch (err) {
        if (mounted) {
          setError(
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
        void scannerRef.current.stop();
        scannerRef.current = null;
      }
    };
  }, [open, onClose, onScanUrl, canUseCamera]);

  useEffect(() => {
    if (scannerRef.current) {
      scannerRef.current.setZoom(zoom);
    }
  }, [zoom]);

  const handleManualSubmit = (): void => {
    const trimmed = manualInput.trim();
    if (!trimmed) return;

    onScanUrl(trimmed);
    onClose();
    setManualInput("");
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setReadingFile(true);
    setError(null);
    try {
      const decodedUrl = await decodeQrCodeFromImageFile(file);
      onScanUrl(decodedUrl);
      onClose();
    } catch (fileError) {
      setError(
        fileError instanceof Error
          ? fileError.message
          : "Não foi possível ler o QR Code da imagem selecionada.",
      );
    } finally {
      setReadingFile(false);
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
        disabled={readingFile}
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
          disabled={!manualInput.trim()}
          data-testid="nfce-scanner-manual-submit"
        >
          Carregar
        </Button>
      </div>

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

      {error ? (
        <Alert type="warning" testId="nfce-scanner-error">
          <div>
            Não foi possível ler pela câmera.
            <div className="text-xs mt-1 opacity-80">{error}</div>
          </div>
        </Alert>
      ) : (
        <div className="relative w-full aspect-square bg-base-300 rounded-xl overflow-hidden mt-2">
          <div id={containerId} className="w-full h-full origin-center" />

          <div className="absolute inset-0 pointer-events-none z-10 flex items-center justify-center">
            <div className="w-56 h-56 border-2 border-primary/80 rounded-2xl relative animate-pulse">
              <div className="absolute -top-1 -left-1 w-6 h-6 border-t-4 border-l-4 border-primary" />
              <div className="absolute -top-1 -right-1 w-6 h-6 border-t-4 border-r-4 border-primary" />
              <div className="absolute -bottom-1 -left-1 w-6 h-6 border-b-4 border-l-4 border-primary" />
              <div className="absolute -bottom-1 -right-1 w-6 h-6 border-b-4 border-r-4 border-primary" />
            </div>
          </div>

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
      )}

      {manualControls}
    </Modal>
  );
};
