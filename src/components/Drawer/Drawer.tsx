import { useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { acquireBodyScrollLock, releaseBodyScrollLock } from "../../utils/bodyScrollLock";

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  title?: string;
  subtitle?: string;
  side?: "start" | "end";
  width?: string;
  className?: string;
  bodyClassName?: string;
  testId?: string;
  hideCloseButton?: boolean;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

/**
 * Accessible side panel (Drawer) component compatible with mobile browsers.
 *
 * Uses React Portals with reference-counted body scroll locking, dialog ARIA attributes,
 * an explicit close button, keyboard focus trapping, and focus restoration on close.
 *
 * @param props.open - Whether the drawer is currently visible
 * @param props.onClose - Callback executed when the drawer is requested to close
 * @param props.children - Drawer content
 * @param props.title - Optional title displayed in the header
 * @param props.subtitle - Optional subtitle displayed below the title
 * @param props.side - Which side of the screen the drawer appears on (start/end)
 * @param props.width - CSS width class for the side panel
 * @param props.className - Additional CSS classes for the side panel
 * @param props.testId - Optional test identifier
 * @param props.hideCloseButton - Optionally hides the default header close button
 */
export const Drawer = ({
  open,
  onClose,
  children,
  title,
  subtitle,
  side = "end",
  width = "w-80 sm:w-96",
  className = "",
  bodyClassName = "flex-1 overflow-y-auto p-5 overscroll-contain",
  testId,
  hideCloseButton = false,
}: DrawerProps): ReactElement | null => {
  const [shouldRender, setShouldRender] = useState(open);
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  if (open && !shouldRender) {
    setShouldRender(true);
  }

  // Controls rendering lifecycle to allow for exit animations
  useEffect(() => {
    if (!open) {
      const timer = setTimeout(() => setShouldRender(false), 300);
      return () => clearTimeout(timer);
    }
  }, [open]);

  // Handle Escape key and Tab focus trap
  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const panel = panelRef.current;
    if (panel) {
      const focusable = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusable.length > 0) {
        focusable[0].focus();
      } else {
        panel.focus();
      }
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onClose();
        return;
      }

      if (event.key !== "Tab" || !panelRef.current) return;

      const focusableElements = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );

      if (focusableElements.length === 0) {
        event.preventDefault();
        panelRef.current.focus();
        return;
      }

      const first = focusableElements[0];
      const last = focusableElements[focusableElements.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (previousFocusRef.current && document.contains(previousFocusRef.current)) {
        previousFocusRef.current.focus();
      }
    };
  }, [open, onClose]);

  // Reference-counted body scroll lock (never unlocks when mounted closed)
  useEffect(() => {
    if (!open) return;
    acquireBodyScrollLock();
    return () => {
      releaseBodyScrollLock();
    };
  }, [open]);

  if (!open && !shouldRender) return null;

  const isRight = side === "end";
  const showHeader = Boolean(title || subtitle || !hideCloseButton);

  return createPortal(
    <div
      className={`fixed inset-0 z-[100] flex overflow-hidden ${open ? "" : "pointer-events-none"}`}
      data-testid={testId}
    >
      {/* Overlay */}
      <div
        className={`absolute inset-0 bg-black/50 transition-opacity duration-300 ease-in-out ${
          open ? "opacity-100" : "opacity-0"
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Side Panel */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : "Painel lateral"}
        tabIndex={-1}
        className={`
          fixed top-0 bottom-0 h-dvh ${width} max-w-[100%] sm:max-w-[90vw] bg-base-100 shadow-lg
          ${isRight ? "border-l border-base-300" : "border-r border-base-300"}
          transition-transform duration-300 ease-in-out flex flex-col outline-none
          ${isRight ? "right-0" : "left-0"}
          ${open ? "translate-x-0" : isRight ? "translate-x-full" : "-translate-x-full"}
          ${className}
        `.trim()}
        style={{
          willChange: "transform",
          transform: open
            ? "translate3d(0, 0, 0)"
            : isRight
              ? "translate3d(100%, 0, 0)"
              : "translate3d(-100%, 0, 0)",
        }}
      >
        {showHeader && (
          <div className="px-5 py-4 border-b border-base-300 bg-base-100 sticky top-0 z-20 flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              {title && (
                <h3 id={titleId} className="font-bold text-xl tracking-tight text-base-content">
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="text-xs font-medium text-base-content/70 mt-1">{subtitle}</p>
              )}
            </div>
            {!hideCloseButton && (
              <button
                type="button"
                onClick={onClose}
                className="btn btn-ghost btn-sm btn-circle min-h-11 min-w-11 h-11 w-11 sm:min-h-8 sm:min-w-8 sm:h-8 sm:w-8 shrink-0 -mr-2 -mt-1 text-base-content"
                aria-label={title ? `Fechar ${title}` : "Fechar painel"}
                data-testid={testId ? `${testId}-close` : "drawer-close-button"}
              >
                ✕
              </button>
            )}
          </div>
        )}
        <div className={bodyClassName}>{children}</div>
      </div>
    </div>,
    document.body,
  );
};
