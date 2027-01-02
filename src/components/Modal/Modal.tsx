import { useEffect, useRef, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { acquireBodyScrollLock, releaseBodyScrollLock } from "../../utils/bodyScrollLock";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  title?: string;
  subtitle?: string;
  headerAction?: ReactNode;
  footer?: ReactNode;
  className?: string;
  bodyClassName?: string;
  testId?: string;
}

/**
 * Reusable modal component based on daisyUI dialog.
 * 
 * Uses React Portals to prevent overflow issues on mobile devices and ensures
 * proper accessibility by using the native <dialog> element.
 * 
 * @param props.open - Whether the modal is visible
 * @param props.onClose - Callback when the modal is requested to close
 * @param props.children - Modal content
 * @param props.title - Optional title displayed in the header
 * @param props.subtitle - Optional subtitle displayed below the title
 * @param props.headerAction - Optional action element rendered on the right of the header
 * @param props.footer - Optional sticky footer rendered outside the scrollable body
 * @param props.className - Additional CSS classes for the modal box
 * @param props.bodyClassName - Additional CSS classes for the scrollable body wrapper
 */
export const Modal = ({
  open,
  onClose,
  children,
  title,
  subtitle,
  headerAction,
  footer,
  className = "",
  bodyClassName = "",
  testId,
}: ModalProps): ReactElement | null => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const lockedRef = useRef<boolean>(false);

  const lockScroll = (): void => {
    if (lockedRef.current) return;
    acquireBodyScrollLock();
    lockedRef.current = true;
  };

  const unlockScroll = (): void => {
    if (!lockedRef.current) return;
    releaseBodyScrollLock();
    lockedRef.current = false;
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (!open) {
      if (dialog.open) dialog.close();
      unlockScroll();
      return;
    }

    if (!dialog.open) dialog.showModal();
    lockScroll();

    // Runs when `open` turns false and on unmount, so the body never stays locked.
    return () => {
      unlockScroll();
    };
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    // Native close (ESC, Android back) bypasses `open`; release the scroll lock here too.
    const handleClose = (): void => {
      unlockScroll();
      onClose();
    };

    dialog.addEventListener("close", handleClose);

    return () => {
      dialog.removeEventListener("close", handleClose);
    };
  }, [onClose]);


  return createPortal(
    <dialog
      ref={dialogRef}
      className="modal backdrop-blur-sm"
      data-testid={testId}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div
        className={`modal-box max-w-lg max-h-[90dvh] flex flex-col overflow-hidden p-4 sm:p-6 shadow-2xl border border-base-300 ${className}`.trim()}
      >
        {(title || headerAction) && (
          <div className="shrink-0 mb-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              {title && <h3 className="font-bold text-xl tracking-tight">{title}</h3>}
              {subtitle && <p className="text-xs text-base-content/70 mt-1">{subtitle}</p>}
            </div>
            {headerAction}
          </div>
        )}
        <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${bodyClassName}`.trim()}>
          {children}
        </div>
        {footer && <div className="shrink-0 pt-3 mt-1">{footer}</div>}
      </div>
    </dialog>,
    document.body,
  );
};

interface ModalActionsProps {
  children: ReactNode;
  className?: string;
}

/**
 * Container for modal actions (typically confirm/cancel buttons).
 * 
 * @param props.children - Action elements (buttons)
 * @param props.className - Additional CSS classes
 */
export const ModalActions = ({ children, className = "" }: ModalActionsProps): ReactElement => {
  return <div className={`modal-action ${className}`.trim()}>{children}</div>;
};
