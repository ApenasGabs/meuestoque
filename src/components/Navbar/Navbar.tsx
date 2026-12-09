import type { ReactElement, ReactNode } from "react";

interface NavbarProps {
  title: string;
  center?: ReactNode;
  children?: ReactNode;
}

/**
 * Top navigation bar component.
 *
 * Displays the application title, optional desktop navigation in the center slot,
 * and action controls on the right side.
 *
 * @param props.title - The title displayed in the navbar
 * @param props.center - Optional central navigation items (rendered on desktop)
 * @param props.children - Additional elements to display on the right side
 */
export const Navbar = ({ title, center, children }: NavbarProps): ReactElement => {
  return (
    <header className="navbar flex items-center justify-between gap-4 bg-base-100 border-b border-base-300 px-4 sm:px-6 min-h-14 py-2">
      <div className="flex items-center shrink-0">
        <span
          className="text-lg sm:text-xl font-bold text-base-content select-none"
          data-testid="navbar-title"
        >
          {title}
        </span>
      </div>
      {center ? <div className="flex-1 flex justify-center min-w-0">{center}</div> : <div className="flex-1" />}
      <div className="flex items-center gap-2 shrink-0">{children}</div>
    </header>
  );
};
