import { useEffect, type ReactElement, type ReactNode } from "react";

type ToastPosition =
  | "toast-top toast-end"
  | "toast-top toast-start"
  | "toast-top toast-center"
  | "toast-bottom toast-end"
  | "toast-bottom toast-start"
  | "toast-bottom toast-center";

interface ToastProps {
  children: ReactNode;
  type?: "info" | "success" | "warning" | "error";
  position?: ToastPosition;
  visible: boolean;
  onDismiss?: () => void;
  autoDismissMs?: number;
  testId?: string;
}

/**
 * Toast notification component with auto-dismiss and explicit close button.
 *
 * Positions top toasts below the application navbar so header actions remain accessible.
 *
 * @param props.children - Content to be displayed inside the toast
 * @param props.type - Semantic type (info, success, warning, error)
 * @param props.position - Screen placement of the toast
 * @param props.visible - Controls visibility of the component
 * @param props.onDismiss - Callback executed when toast is hidden or dismissed
 * @param props.autoDismissMs - Duration in ms before auto-dismiss (default: 2500, set to 0 to disable)
 * @param props.testId - Testing identifier
 */
export const Toast = ({
  children,
  type = "success",
  position = "toast-top toast-end",
  visible,
  onDismiss,
  autoDismissMs = 2500,
  testId,
}: ToastProps): ReactElement | null => {
  useEffect(() => {
    if (!visible || !onDismiss || autoDismissMs <= 0) return;

    const timeoutId = window.setTimeout(() => {
      onDismiss();
    }, autoDismissMs);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [autoDismissMs, onDismiss, visible]);

  if (!visible) {
    return null;
  }

  const typeClasses: Record<string, string> = {
    info: "alert-info",
    success: "alert-success",
    warning: "alert-warning",
    error: "alert-error",
  };

  const typeClass = typeClasses[type] || typeClasses.success;
  const isTop = position.includes("toast-top");
  const isBottom = position.includes("toast-bottom");
  const offsetClass = isTop
    ? "top-16"
    : isBottom
      ? "bottom-[calc(4.5rem_+_env(safe-area-inset-bottom))]"
      : "";

  return (
    <div
      className={`toast ${position} ${offsetClass} z-40 max-w-md w-[calc(100%-1.5rem)] sm:w-auto pointer-events-none`.trim()}
      data-testid={testId}
      role={type === "error" ? "alert" : "status"}
      aria-live={type === "error" ? "assertive" : "polite"}
    >
      <div className={`alert ${typeClass} shadow-lg flex items-start justify-between gap-2 pointer-events-auto text-sm`}>
        <span className="min-w-0 flex-1 break-words whitespace-normal">{children}</span>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="btn btn-ghost btn-xs btn-circle shrink-0 min-h-8 min-w-8 h-8 w-8 -mr-1 -mt-0.5"
            aria-label="Fechar notificação"
            data-testid={testId ? `${testId}-dismiss` : "toast-dismiss-button"}
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
};
