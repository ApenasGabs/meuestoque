import type { ReactElement } from "react";

interface ArchiveIconProps {
  className?: string;
}

/**
 * Vector archive box icon matching the Lucide Archive glyph.
 *
 * @param props.className - Optional CSS sizing and color classes
 */
export const ArchiveIcon = ({ className = "w-5 h-5" }: ArchiveIconProps): ReactElement => {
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
      <rect width="20" height="5" x="2" y="3" rx="1" />
      <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" />
      <path d="M10 12h4" />
    </svg>
  );
};
