import type { UpsertStockItemInput } from "./webData";
import type { BeverageItem } from "../domain/beverageRules";
import type { FreezerItem } from "../domain/freezerRules";

export type OfflineDomain = "list" | "stock" | "freezer" | "beverage";

export type SyncStatus = "offline" | "syncing" | "synced" | "error";

export interface OfflineListAddItemPayload {
  id: string;
  listId: string;
  nome: string;
  quantidade: string;
  categoria: string;
  price?: number | null;
  precoUnitario?: number | null;
  precoTotal?: number | null;
  comprado?: boolean;
  urgente?: boolean;
  createdBy?: string | null;
  marca?: string | null;
  produtoBase?: string | null;
  packLabel?: string | null;
  packSize?: number | null;
  packUnit?: string | null;
}

export interface OfflineMutationPayloadMap {
  "list.addItem": OfflineListAddItemPayload;
  "list.togglePurchased": { itemId: string; purchased: boolean };
  "list.toggleUrgent": { itemId: string; urgente: boolean };
  "list.updateQuantity": { itemId: string; quantity: string };
  "list.updatePrice": { itemId: string; price: number | null };
  "list.updateUnitPrice": { itemId: string; unitPrice: number | null; quantityNum: number };
  "list.updateName": { itemId: string; nome: string };
  "list.updateMarca": { itemId: string; marca: string | null };
  "list.updateValidityDate": {
    itemId: string;
    validityDate: string | null;
    naoAplicaValidade?: boolean;
  };
  "list.updatePackSize": {
    itemId: string;
    packLabel: string | null;
    packSize: number | null;
    packUnit: string | null;
  };
  "list.deleteItem": { itemId: string };
  "list.deleteItemsBulk": { itemIds: string[] };
  "stock.upsertItem": UpsertStockItemInput & { id: string };
  "stock.recordMovement": {
    itemId: string;
    groupId: string;
    itemName: string;
    tipo: "entrada" | "saida";
    quantidade: number;
    observacao?: string;
    createdBy?: string | null;
  };
  "stock.toggleInShoppingList": { itemId: string; include: boolean };
  "stock.removeItem": { itemId: string };
  "stock.removeItemsBulk": { itemIds: string[] };
  "freezer.upsertItem": { item: FreezerItem };
  "freezer.deleteItem": { itemId: string };
  "beverage.upsertItem": { item: BeverageItem };
  "beverage.deleteItem": { itemId: string };
}

export type OfflineMutationType = keyof OfflineMutationPayloadMap;

export interface OfflineMutation<T extends OfflineMutationType = OfflineMutationType> {
  id: string;
  sequence: number;
  domain: OfflineDomain;
  type: T;
  entityKey: string;
  payload: OfflineMutationPayloadMap[T];
  updatedAt: string;
  createdAt: number;
  attempts: number;
  lastError: string | null;
}

export interface EnqueueOfflineMutationInput<T extends OfflineMutationType = OfflineMutationType> {
  domain: OfflineDomain;
  type: T;
  entityKey: string;
  payload: OfflineMutationPayloadMap[T];
  updatedAt?: string;
}

export interface ReplayOfflineQueueResult {
  status: "synced" | "offline" | "error";
  processed: number;
  succeeded: number;
  failed: number;
  remaining: number;
  lastError: string | null;
}

export type OfflineMutationExecutor = (mutation: OfflineMutation) => Promise<void>;

type QueueListener = (count: number) => void;

const DB_NAME = "meuestoque-offline-db";
const DB_VERSION = 1;
const STORE_NAME = "mutations";

const COALESCE_BY_TYPE_AND_ENTITY = new Set<OfflineMutationType>([
  "list.togglePurchased",
  "list.toggleUrgent",
  "list.updateQuantity",
  "list.updatePrice",
  "list.updateUnitPrice",
  "list.updateName",
  "list.updateMarca",
  "list.updateValidityDate",
  "list.updatePackSize",
  "stock.upsertItem",
  "stock.toggleInShoppingList",
  "freezer.upsertItem",
  "beverage.upsertItem",
]);

const DELETE_MUTATION_TYPES = new Set<OfflineMutationType>([
  "list.deleteItem",
  "stock.removeItem",
  "freezer.deleteItem",
  "beverage.deleteItem",
]);

const memoryFallbackMap = new Map<string, OfflineMutation>();
const listeners = new Set<QueueListener>();

let cachedDbPromise: Promise<IDBDatabase> | null = null;
let activeReplayPromise: Promise<ReplayOfflineQueueResult> | null = null;
let queueOperationLock: Promise<void> = Promise.resolve();
let lastMemorySequence = 0;

const withQueueLock = async <T>(fn: () => Promise<T>): Promise<T> => {
  const prev = queueOperationLock;
  let release: () => void = () => {};
  queueOperationLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
};

const createUuid = (): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const segment = (len: number): string =>
    Array.from({ length: len }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return `${segment(8)}-${segment(4)}-4${segment(3)}-a${segment(3)}-${segment(12)}`;
};

export const createOfflineEntityId = (): string => createUuid();

/**
 * Verifica se o navegador reporta conectividade ativa.
 */
export const isNavigatorOnline = (): boolean => {
  if (typeof navigator === "undefined" || typeof navigator.onLine !== "boolean") {
    return true;
  }
  return navigator.onLine;
};

/**
 * Identifica se um erro representa queda de rede ou estado offline (elegível para retry automático).
 *
 * @param error - Erro capturado em chamada remota
 * @returns Verdadeiro se o erro decorre de rede/conectividade
 */
export const isOfflineOrNetworkError = (error: unknown): boolean => {
  if (!isNavigatorOnline()) {
    return true;
  }
  if (!error) return false;

  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof error === "string"
        ? error.toLowerCase()
        : typeof error === "object" && "message" in error && typeof error.message === "string"
          ? error.message.toLowerCase()
          : "";

  return (
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("network request failed") ||
    message.includes("load failed") ||
    message.includes("fetch failed") ||
    message.includes("err_internet_disconnected") ||
    message.includes("err_network_changed") ||
    message.includes("econnrefused") ||
    message.includes("enotfound") ||
    message.includes("timeout") ||
    message.includes("offline")
  );
};

const hasIndexedDb = (): boolean => {
  return typeof globalThis !== "undefined" && typeof globalThis.indexedDB !== "undefined";
};

const openOfflineDb = async (): Promise<IDBDatabase> => {
  if (cachedDbPromise) {
    return cachedDbPromise;
  }

  cachedDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    try {
      const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("sequence", "sequence", { unique: true });
          store.createIndex("entityKey", "entityKey", { unique: false });
          store.createIndex("domain", "domain", { unique: false });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          cachedDbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        cachedDbPromise = null;
        reject(request.error ?? new Error("Falha ao abrir IndexedDB da fila offline."));
      };
    } catch (err) {
      cachedDbPromise = null;
      reject(err instanceof Error ? err : new Error("IndexedDB indisponível."));
    }
  });

  return cachedDbPromise;
};

const sortMutationsBySequence = (items: OfflineMutation[]): OfflineMutation[] => {
  return [...items].sort((a, b) => a.sequence - b.sequence);
};

const notifyListeners = (count: number): void => {
  listeners.forEach((listener) => {
    try {
      listener(count);
    } catch {
      // Listener errors should not break queue operations
    }
  });
};

const computeNextSequence = (existing: OfflineMutation[]): number => {
  const maxExisting = existing.reduce((max, item) => Math.max(max, item.sequence), 0);
  lastMemorySequence = Math.max(lastMemorySequence, maxExisting) + 1;
  return lastMemorySequence;
};

const applyQueueCoalescing = <T extends OfflineMutationType>(
  existing: OfflineMutation[],
  input: EnqueueOfflineMutationInput<T>,
  updatedAt: string,
): {
  nextRecords: OfflineMutation[];
  enqueued: OfflineMutation<T> | null;
} => {
  const sorted = sortMutationsBySequence(existing);

  if (input.type === "stock.recordMovement") {
    const incomingPayload = input.payload as OfflineMutationPayloadMap["stock.recordMovement"];
    const existingMovement = sorted.find(
      (entry) => entry.type === "stock.recordMovement" && entry.entityKey === input.entityKey,
    ) as OfflineMutation<"stock.recordMovement"> | undefined;

    if (existingMovement) {
      const existingSigned =
        existingMovement.payload.tipo === "entrada"
          ? existingMovement.payload.quantidade
          : -existingMovement.payload.quantidade;
      const incomingSigned =
        incomingPayload.tipo === "entrada"
          ? incomingPayload.quantidade
          : -incomingPayload.quantidade;
      const mergedSigned = Math.round((existingSigned + incomingSigned) * 10000) / 10000;

      if (Math.abs(mergedSigned) < 0.0001) {
        return {
          nextRecords: sorted.filter((entry) => entry.id !== existingMovement.id),
          enqueued: null,
        };
      }

      const mergedRecord: OfflineMutation<"stock.recordMovement"> = {
        ...existingMovement,
        payload: {
          ...incomingPayload,
          tipo: mergedSigned > 0 ? "entrada" : "saida",
          quantidade: Math.abs(mergedSigned),
        },
        updatedAt,
        lastError: null,
      };

      return {
        nextRecords: sorted.map((entry) => (entry.id === existingMovement.id ? mergedRecord : entry)),
        enqueued: mergedRecord as unknown as OfflineMutation<T>,
      };
    }
  }

  if (DELETE_MUTATION_TYPES.has(input.type)) {
    const relatedMovementKey =
      input.type === "stock.removeItem"
        ? `stock-movement:${(input.payload as { itemId: string }).itemId}`
        : null;

    const pendingOfflineCreate = sorted.find(
      (entry) => entry.type === "list.addItem" && entry.entityKey === input.entityKey,
    );

    const filtered = sorted.filter((entry) => {
      if (entry.entityKey === input.entityKey) return false;
      if (relatedMovementKey && entry.entityKey === relatedMovementKey) return false;
      return true;
    });

    if (pendingOfflineCreate) {
      return {
        nextRecords: filtered,
        enqueued: null,
      };
    }

    const deleteRecord: OfflineMutation<T> = {
      id: createUuid(),
      sequence: computeNextSequence(filtered),
      domain: input.domain,
      type: input.type,
      entityKey: input.entityKey,
      payload: input.payload,
      updatedAt,
      createdAt: Date.now(),
      attempts: 0,
      lastError: null,
    };

    return {
      nextRecords: [...filtered, deleteRecord],
      enqueued: deleteRecord,
    };
  }

  if (COALESCE_BY_TYPE_AND_ENTITY.has(input.type)) {
    const sameTypeAndEntity = sorted.find(
      (entry) => entry.type === input.type && entry.entityKey === input.entityKey,
    );

    if (sameTypeAndEntity) {
      const updatedRecord: OfflineMutation<T> = {
        ...sameTypeAndEntity,
        type: input.type,
        payload: input.payload,
        updatedAt,
        lastError: null,
      };

      return {
        nextRecords: sorted.map((entry) =>
          entry.id === sameTypeAndEntity.id ? updatedRecord : entry,
        ),
        enqueued: updatedRecord,
      };
    }
  }

  const createdRecord: OfflineMutation<T> = {
    id: createUuid(),
    sequence: computeNextSequence(sorted),
    domain: input.domain,
    type: input.type,
    entityKey: input.entityKey,
    payload: input.payload,
    updatedAt,
    createdAt: Date.now(),
    attempts: 0,
    lastError: null,
  };

  return {
    nextRecords: [...sorted, createdRecord],
    enqueued: createdRecord,
  };
};

const readAllFromStore = async (): Promise<OfflineMutation[]> => {
  if (!hasIndexedDb()) {
    return sortMutationsBySequence(Array.from(memoryFallbackMap.values()));
  }

  try {
    const db = await openOfflineDb();
    return await new Promise<OfflineMutation[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        resolve(sortMutationsBySequence((req.result ?? []) as OfflineMutation[]));
      };
      req.onerror = () => {
        reject(req.error ?? new Error("Falha ao ler fila offline no IndexedDB."));
      };
    });
  } catch {
    return sortMutationsBySequence(Array.from(memoryFallbackMap.values()));
  }
};

const replaceStoreContents = async (nextRecords: OfflineMutation[]): Promise<void> => {
  if (!hasIndexedDb()) {
    memoryFallbackMap.clear();
    nextRecords.forEach((record) => {
      memoryFallbackMap.set(record.id, record);
    });
    return;
  }

  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const clearReq = store.clear();
      clearReq.onerror = () => {
        reject(clearReq.error ?? new Error("Falha ao limpar store offline."));
      };
      clearReq.onsuccess = () => {
        for (const record of nextRecords) {
          store.put(record);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        reject(tx.error ?? new Error("Falha ao gravar fila offline no IndexedDB."));
      };
    });
  } catch {
    memoryFallbackMap.clear();
    nextRecords.forEach((record) => {
      memoryFallbackMap.set(record.id, record);
    });
  }
};

/**
 * Inscreve um listener para atualizações na contagem de mutações pendentes.
 *
 * @param listener - Callback acionado com o total atualizado de pendências
 * @returns Função de descadastro
 */
export const subscribeOfflineQueue = (listener: QueueListener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Lista todas as mutações pendentes ordenadas por sequência de criação.
 */
export const getOfflineMutations = async (): Promise<OfflineMutation[]> => {
  return readAllFromStore();
};

/**
 * Retorna a quantidade atual de mutações pendentes na fila persistida.
 */
export const getOfflineQueueCount = async (): Promise<number> => {
  const items = await readAllFromStore();
  return items.length;
};

/**
 * Enfileira uma mutação offline no IndexedDB aplicando coalescência e política Last Write Wins.
 *
 * @param input - Metadados e payload tipado da mutação
 * @returns Registro persistido ou null caso a operação tenha se anulado (ex: +1/-1 no estoque)
 */
export const enqueueOfflineMutation = async <T extends OfflineMutationType>(
  input: EnqueueOfflineMutationInput<T>,
): Promise<OfflineMutation<T> | null> => {
  return withQueueLock(async () => {
    const updatedAt = input.updatedAt ?? new Date().toISOString();
    const existing = await readAllFromStore();
    const { nextRecords, enqueued } = applyQueueCoalescing(existing, input, updatedAt);
    await replaceStoreContents(nextRecords);
    notifyListeners(nextRecords.length);
    return enqueued;
  });
};

/**
 * Remove uma mutação específica da fila offline após confirmação remota ou descarte.
 *
 * @param mutationId - ID da mutação persistida
 */
export const removeOfflineMutation = async (mutationId: string): Promise<void> => {
  return withQueueLock(async () => {
    const existing = await readAllFromStore();
    const nextRecords = existing.filter((entry) => entry.id !== mutationId);
    if (nextRecords.length === existing.length) return;
    await replaceStoreContents(nextRecords);
    notifyListeners(nextRecords.length);
  });
};

/**
 * Remove mutações pendentes que correspondam a um filtro de tipo e entityKey.
 * Útil quando uma execução online direta sucede e invalida pendência prévia.
 *
 * @param type - Tipo da mutação
 * @param entityKey - Chave da entidade
 */
export const removeOfflineMutationsByKey = async (
  type: OfflineMutationType,
  entityKey: string,
): Promise<void> => {
  return withQueueLock(async () => {
    const existing = await readAllFromStore();
    const nextRecords = existing.filter(
      (entry) => !(entry.type === type && entry.entityKey === entityKey),
    );
    if (nextRecords.length === existing.length) return;
    await replaceStoreContents(nextRecords);
    notifyListeners(nextRecords.length);
  });
};

/**
 * Atualiza metadados de tentativa/erro de uma mutação que falhou durante o replay.
 */
const updateMutationFailure = async (mutationId: string, errorMessage: string): Promise<void> => {
  return withQueueLock(async () => {
    const existing = await readAllFromStore();
    const nextRecords = existing.map((entry) =>
      entry.id === mutationId
        ? {
            ...entry,
            attempts: entry.attempts + 1,
            lastError: errorMessage,
          }
        : entry,
    );
    await replaceStoreContents(nextRecords);
    notifyListeners(nextRecords.length);
  });
};

/**
 * Limpa completamente a fila offline (ex.: no logout de usuário).
 */
export const clearOfflineQueue = async (): Promise<void> => {
  return withQueueLock(async () => {
    await replaceStoreContents([]);
    notifyListeners(0);
  });
};

/**
 * Fecha a conexão IndexedDB em cache (útil para simular reload de página em testes).
 */
export const resetOfflineQueueConnection = async (): Promise<void> => {
  if (cachedDbPromise) {
    try {
      const db = await cachedDbPromise;
      db.close();
    } catch {
      // Ignore close failures
    }
    cachedDbPromise = null;
  }
  activeReplayPromise = null;
};

/**
 * Executa o replay ordenado da fila offline persistida em IndexedDB.
 * Garante execução serializada (sem corrida entre evento `online` e trigger manual).
 *
 * @param executor - Função responsável por aplicar cada mutação no backend remoto
 * @returns Resumo do resultado do replay
 */
export const replayOfflineQueue = async (
  executor: OfflineMutationExecutor,
): Promise<ReplayOfflineQueueResult> => {
  if (activeReplayPromise) {
    return activeReplayPromise;
  }

  activeReplayPromise = (async (): Promise<ReplayOfflineQueueResult> => {
    const queue = await readAllFromStore();
    if (queue.length === 0) {
      return {
        status: isNavigatorOnline() ? "synced" : "offline",
        processed: 0,
        succeeded: 0,
        failed: 0,
        remaining: 0,
        lastError: null,
      };
    }

    if (!isNavigatorOnline()) {
      return {
        status: "offline",
        processed: 0,
        succeeded: 0,
        failed: 0,
        remaining: queue.length,
        lastError: null,
      };
    }

    let processed = 0;
    let succeeded = 0;
    let failed = 0;
    let lastError: string | null = null;
    const failedEntityKeys = new Set<string>();

    for (const mutation of queue) {
      if (!isNavigatorOnline()) {
        const remaining = await getOfflineQueueCount();
        return {
          status: "offline",
          processed,
          succeeded,
          failed,
          remaining,
          lastError: null,
        };
      }

      if (failedEntityKeys.has(mutation.entityKey)) {
        continue;
      }

      processed += 1;
      try {
        await executor(mutation);
        await removeOfflineMutation(mutation.id);
        succeeded += 1;
      } catch (error) {
        if (isOfflineOrNetworkError(error)) {
          const remaining = await getOfflineQueueCount();
          return {
            status: "offline",
            processed,
            succeeded,
            failed,
            remaining,
            lastError: null,
          };
        }

        const errorMessage =
          error instanceof Error ? error.message : "Erro ao sincronizar alteração offline.";
        failed += 1;
        lastError = errorMessage;
        failedEntityKeys.add(mutation.entityKey);
        await updateMutationFailure(mutation.id, errorMessage);
      }
    }

    const remaining = await getOfflineQueueCount();
    return {
      status: failed > 0 ? "error" : remaining > 0 ? "offline" : "synced",
      processed,
      succeeded,
      failed,
      remaining,
      lastError,
    };
  })();

  try {
    return await activeReplayPromise;
  } finally {
    activeReplayPromise = null;
  }
};
