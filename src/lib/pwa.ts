import { registerSW } from "virtual:pwa-register";

export interface PwaRegistrationHandle {
  update: (reloadPage?: boolean) => Promise<void>;
}

/**
 * Registra o Service Worker do PWA no navegador com auto-atualização segura.
 * Ignora silenciosamente ambientes sem suporte (Node, testes jsdom ou SSR).
 *
 * @returns Handle de atualização ou null quando não aplicável
 */
export const registerPwaServiceWorker = (): PwaRegistrationHandle | null => {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return null;
  }

  if (!("serviceWorker" in navigator)) {
    return null;
  }

  const updateSW = registerSW({
    immediate: true,
    onRegisterError: (error: unknown) => {
      console.warn("[pwa] Falha ao registrar Service Worker:", error);
    },
  });

  return {
    update: updateSW,
  };
};
