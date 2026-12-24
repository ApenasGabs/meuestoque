import type { ReactElement } from "react";
import { ExternalLink } from "../ExternalLink/ExternalLink";

interface FooterProps {
  showSuggestionsShortcut?: boolean;
  onOpenSuggestions?: () => void;
}

/**
 * Componente de rodapé da aplicação
 */
export const Footer = ({
  showSuggestionsShortcut = false,
  onOpenSuggestions,
}: FooterProps): ReactElement => {
  return (
    <footer className="footer bg-base-300 text-base-content py-6 px-4 border-t border-base-300 mb-0">
      <div className="max-w-4xl mx-auto flex flex-col items-center justify-center text-center space-y-2">
        {showSuggestionsShortcut && onOpenSuggestions && (
          <button
            type="button"
            className="btn btn-ghost btn-xs text-xs text-base-content/80 hover:text-primary min-h-9"
            onClick={onOpenSuggestions}
            data-testid="footer-suggestions-shortcut"
          >
            Enviar sugestão, melhoria ou bug
          </button>
        )}
        <p className="text-xs text-base-content/75">
          Feito com muito{" "}
          <span aria-hidden="true">{"\u2764\uFE0F"}</span>{" "}
          por{" "}
          <ExternalLink href="https://github.com/apenasgabs">ApenasGabs</ExternalLink>
        </p>
      </div>
    </footer>
  );
};
