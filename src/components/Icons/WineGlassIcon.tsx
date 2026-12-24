import type { ReactElement } from "react";

interface WineGlassIconProps {
  className?: string;
}

/**
 * Ícone vetorial de taça para identificação visual da aba e seção Adega.
 *
 * @param props.className - Classes CSS opcionais de dimensionamento e cor
 */
export const WineGlassIcon = ({ className = "w-5 h-5" }: WineGlassIconProps): ReactElement => {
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
      <path d="M8 22h8" />
      <path d="M12 15v7" />
      <path d="M7 2h10l-1 7a4 4 0 0 1-8 0L7 2Z" />
      <path d="M7.5 6h9" />
    </svg>
  );
};
