let lockCount = 0;
let previousOverflow: string | null = null;

/**
 * Acquires a reference-counted scroll lock on document.body.
 * Preserves any pre-existing inline overflow value and prevents nested modals/drawers
 * from prematurely unlocking scrolling while another overlay remains open.
 */
export const acquireBodyScrollLock = (): void => {
  if (typeof document === "undefined") return;

  if (lockCount === 0) {
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }

  lockCount += 1;
};

/**
 * Releases one reference of the scroll lock on document.body.
 * Only restores the original inline overflow when the last lock is released.
 */
export const releaseBodyScrollLock = (): void => {
  if (typeof document === "undefined" || lockCount === 0) return;

  lockCount -= 1;

  if (lockCount === 0) {
    document.body.style.overflow = previousOverflow ?? "";
    previousOverflow = null;
  }
};

/**
 * Resets internal scroll lock counters. Intended for unit tests.
 */
export const resetBodyScrollLockForTests = (): void => {
  lockCount = 0;
  previousOverflow = null;
  if (typeof document !== "undefined") {
    document.body.style.overflow = "";
  }
};
