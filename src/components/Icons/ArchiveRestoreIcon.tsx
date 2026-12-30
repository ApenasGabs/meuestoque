import type { ReactElement } from "react";

interface ArchiveRestoreIconProps {
  className?: string;
}

/**
 * Vector archive restore icon matching the Lucide ArchiveRestore glyph.
 *
 * @param props.className - Optional CSS sizing and color classes
 */
export const ArchiveRestoreIcon = ({
  className = "w-5 h-5",
}: ArchiveRestoreIconProps): ReactElement => {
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
      <path d="M4 8v11a2 2 0 0 0 2 2h2" />
      <path d="M20 8v11a2 2 0 0 1-2 2h-2" />
      <path d="m9 15 3-3 3 3" />
      <path d="M12 12v9" />
    </svg>
  );
};
