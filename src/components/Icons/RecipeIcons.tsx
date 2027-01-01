import type { ReactElement } from "react";

interface RecipeIconProps {
  className?: string;
}

/**
 * Ícone vetorial de chapéu de chef para entradas e banner do módulo "O que Cozinhar".
 */
export const ChefHatIcon = ({ className = "w-5 h-5" }: RecipeIconProps): ReactElement => {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M6 17h12v3a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-3Z" />
      <path d="M6 17c-1.8 0-3-1.3-3-3a3 3 0 0 1 2.2-2.9A4.5 4.5 0 0 1 9.5 5a4.5 4.5 0 0 1 5 0 4.5 4.5 0 0 1 4.3 6.1A3 3 0 0 1 21 14c0 1.7-1.2 3-3 3" />
    </svg>
  );
};

/**
 * Ícone vetorial de tigela quente para CTAs e fallback visual de receitas sem foto.
 */
export const RecipeBowlIcon = ({ className = "w-5 h-5" }: RecipeIconProps): ReactElement => {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4 13h16a8 8 0 0 1-16 0Z" />
      <path d="M8 7v2" />
      <path d="M12 5v4" />
      <path d="M16 7v2" />
    </svg>
  );
};

interface HeartIconProps {
  filled?: boolean;
  className?: string;
}

/**
 * Ícone de coração para favoritar receitas (preenchido quando salvo).
 */
export const HeartIcon = ({ filled = false, className = "w-5 h-5" }: HeartIconProps): ReactElement => {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 20.5 4.7 13.4a4.7 4.7 0 0 1 0-6.7 4.6 4.6 0 0 1 6.6 0L12 7.5l.7-.8a4.6 4.6 0 0 1 6.6 0 4.7 4.7 0 0 1 0 6.7L12 20.5Z" />
    </svg>
  );
};
