import { describe, expect, it } from "vitest";
import { ensureWebStoragePolyfill } from "./setup";

describe("ensureWebStoragePolyfill", () => {
  it("garante localStorage e sessionStorage funcionais mesmo quando globalThis.localStorage e undefined", () => {
    const previousDescriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

    Object.defineProperty(globalThis, "localStorage", {
      value: undefined,
      configurable: true,
      writable: true,
    });

    ensureWebStoragePolyfill();

    expect(globalThis.localStorage).toBeDefined();
    expect(window.localStorage).toBe(globalThis.localStorage);

    localStorage.clear();
    localStorage.setItem("node24_key", "node24_val");
    expect(localStorage.getItem("node24_key")).toBe("node24_val");
    expect(localStorage.length).toBe(1);
    expect(localStorage.key(0)).toBe("node24_key");

    localStorage.removeItem("node24_key");
    expect(localStorage.getItem("node24_key")).toBeNull();
    expect(localStorage.length).toBe(0);

    if (previousDescriptor) {
      Object.defineProperty(globalThis, "localStorage", previousDescriptor);
      Object.defineProperty(window, "localStorage", previousDescriptor);
    }
  });
});
