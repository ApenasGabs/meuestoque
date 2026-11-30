import "@testing-library/jest-dom";

const createMemoryStorage = (): Storage => {
  const store = new Map<string, string>();
  return {
    get length(): number {
      return store.size;
    },
    clear: (): void => {
      store.clear();
    },
    getItem: (key: string): string | null => {
      const normalizedKey = String(key);
      return store.has(normalizedKey) ? (store.get(normalizedKey) ?? null) : null;
    },
    key: (index: number): string | null => {
      const keys = Array.from(store.keys());
      return keys[index] ?? null;
    },
    removeItem: (key: string): void => {
      store.delete(String(key));
    },
    setItem: (key: string, value: string): void => {
      store.set(String(key), String(value));
    },
  };
};

const isFunctionalStorage = (candidate: unknown): candidate is Storage => {
  if (typeof candidate !== "object" || candidate === null) return false;
  const storage = candidate as Partial<Storage>;
  return (
    typeof storage.getItem === "function" &&
    typeof storage.setItem === "function" &&
    typeof storage.removeItem === "function" &&
    typeof storage.clear === "function" &&
    typeof storage.key === "function"
  );
};

export const ensureWebStoragePolyfill = (): void => {
  const resolveStorage = (prop: "localStorage" | "sessionStorage"): Storage => {
    try {
      const existing = globalThis[prop];
      if (isFunctionalStorage(existing)) {
        return existing;
      }
    } catch {
      // Node 24+/26+ pode emitir erro ou retornar undefined sem --localstorage-file
    }
    return createMemoryStorage();
  };

  const localStore = resolveStorage("localStorage");
  const sessionStore = resolveStorage("sessionStorage");

  Object.defineProperty(globalThis, "localStorage", {
    value: localStore,
    configurable: true,
    writable: true,
  });

  Object.defineProperty(globalThis, "sessionStorage", {
    value: sessionStore,
    configurable: true,
    writable: true,
  });

  if (typeof window !== "undefined") {
    Object.defineProperty(window, "localStorage", {
      value: localStore,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, "sessionStorage", {
      value: sessionStore,
      configurable: true,
      writable: true,
    });
  }
};

ensureWebStoragePolyfill();

