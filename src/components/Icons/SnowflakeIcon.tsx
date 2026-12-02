import type { ReactElement } from "react";

interface SnowflakeIconProps {
  className?: string;
}

/**
 * Ícone vetorial de floco de neve para identificação visual da aba e status de congelados.
 *
 * @param props.className - Classes CSS opcionais de dimensionamento e cor
 */
export const SnowflakeIcon = ({ className = "w-5 h-5" }: SnowflakeIconProps): ReactElement => {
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
      <path d="M12 2v20" />
      <path d="m17 5-5 3-5-3" />
      <path d="m17 19-5-3-5 3" />
      <path d="M2 12h20" />
      <path d="m5 7 3 5-3 5" />
      <path d="m19 7-3 5 3 5" />
    </svg>
  );
};
