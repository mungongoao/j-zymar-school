/**
 * Armazenamento local durável para o modo offline do J. ZYMAR.
 *
 * Esta camada ainda não envia dados para a nuvem: fornece persistência
 * transaccional para snapshots autorizados e uma fila idempotente de operações.
 * A integração com cada módulo e com as RPCs de sincronização será feita
 * depois de mapear e validar os contratos reais da base de dados.
 *
 * Nunca guardar aqui tokens, palavras-passe ou segredos de autenticação.
 */
export type OfflineSnapshot<T = unknown> = {
  key: string;
  userId: string;
  scope: string;
  data: T;
  updatedAt: number;
  schemaVersion: 1;
};

export type OfflineOperationStatus = "pending" | "syncing" | "failed" | "synced";

export type OfflineOperation<T = unknown> = {
  opId: string;
  userId: string;
  entity: string;
  action: "insert" | "update" | "delete" | "rpc";
  payload: T;
  createdAt: number;
  updatedAt: number;
  attempts: number;
  status: OfflineOperationStatus;
  lastError?: string;
  schemaVersion: 1;
};

type Metadata = { key: string; value: unknown; updatedAt: number };

const DB_NAME = "j-zymar-offline";
const DB_VERSION = 1;
const SNAPSHOTS = "snapshots";
const OPERATIONS = "operations";
const METADATA = "metadata";

let databasePromise: Promise<IDBDatabase> | null = null;

function assertBrowserStorage(): IDBFactory {
  if (typeof window === "undefined" || !window.indexedDB) {
    throw new Error("O armazenamento offline não está disponível neste navegador.");
  }
  return window.indexedDB;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Falha no armazenamento offline."));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("Operação local cancelada."));
    transaction.onerror = () => reject(transaction.error ?? new Error("Falha na operação local."));
  });
}

export function openOfflineDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;
  const factory = assertBrowserStorage();

  databasePromise = new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SNAPSHOTS)) {
        const store = db.createObjectStore(SNAPSHOTS, { keyPath: "key" });
        store.createIndex("by-user", "userId", { unique: false });
        store.createIndex("by-user-scope", ["userId", "scope"], { unique: false });
      }
      if (!db.objectStoreNames.contains(OPERATIONS)) {
        const store = db.createObjectStore(OPERATIONS, { keyPath: "opId" });
        store.createIndex("by-user", "userId", { unique: false });
        store.createIndex("by-user-status", ["userId", "status"], { unique: false });
        store.createIndex("by-created", "createdAt", { unique: false });
      }
      if (!db.objectStoreNames.contains(METADATA)) {
        db.createObjectStore(METADATA, { keyPath: "key" });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        databasePromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      databasePromise = null;
      reject(request.error ?? new Error("Não foi possível abrir o armazenamento offline."));
    };
    request.onblocked = () => {
      reject(new Error("Feche outras abas do J. ZYMAR para actualizar o armazenamento offline."));
    };
  });

  return databasePromise;
}

export async function saveOfflineSnapshot<T>(
  userId: string,
  scope: string,
  data: T,
): Promise<void> {
  if (!userId || !scope) throw new Error("Utilizador e âmbito são obrigatórios.");
  const db = await openOfflineDatabase();
  const tx = db.transaction(SNAPSHOTS, "readwrite");
  tx.objectStore(SNAPSHOTS).put({
    key: `${userId}::${scope}`,
    userId,
    scope,
    data,
    updatedAt: Date.now(),
    schemaVersion: 1,
  } satisfies OfflineSnapshot<T>);
  await transactionDone(tx);
}

export async function readOfflineSnapshot<T>(
  userId: string,
  scope: string,
): Promise<OfflineSnapshot<T> | null> {
  if (!userId || !scope) return null;
  const db = await openOfflineDatabase();
  const tx = db.transaction(SNAPSHOTS, "readonly");
  const result = await requestResult(
    tx.objectStore(SNAPSHOTS).get(`${userId}::${scope}`),
  );
  await transactionDone(tx);
  return (result as OfflineSnapshot<T> | undefined) ?? null;
}

export async function enqueueOfflineOperation<T>(
  input: Pick<OfflineOperation<T>, "userId" | "entity" | "action" | "payload">,
): Promise<OfflineOperation<T>> {
  if (!input.userId || !input.entity) throw new Error("Utilizador e entidade são obrigatórios.");
  if (!globalThis.crypto?.randomUUID) {
    throw new Error("Este navegador não suporta identificadores seguros para a fila offline.");
  }

  const now = Date.now();
  const operation: OfflineOperation<T> = {
    ...input,
    opId: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    attempts: 0,
    status: "pending",
    schemaVersion: 1,
  };

  const db = await openOfflineDatabase();
  const tx = db.transaction(OPERATIONS, "readwrite");
  tx.objectStore(OPERATIONS).add(operation);
  await transactionDone(tx);
  return operation;
}

export async function listOfflineOperations(
  userId: string,
  statuses: OfflineOperationStatus[] = ["pending", "failed", "syncing"],
): Promise<OfflineOperation[]> {
  if (!userId) return [];
  const db = await openOfflineDatabase();
  const tx = db.transaction(OPERATIONS, "readonly");
  const index = tx.objectStore(OPERATIONS).index("by-user");
  const rows = await requestResult(index.getAll(IDBKeyRange.only(userId)));
  await transactionDone(tx);
  return (rows as OfflineOperation[])
    .filter((operation) => statuses.includes(operation.status))
    .sort((a, b) => a.createdAt - b.createdAt);
}

export async function updateOfflineOperation(
  opId: string,
  update: Partial<Pick<OfflineOperation, "status" | "attempts" | "lastError">>,
): Promise<void> {
  const db = await openOfflineDatabase();
  const tx = db.transaction(OPERATIONS, "readwrite");
  const store = tx.objectStore(OPERATIONS);
  const current = (await requestResult(store.get(opId))) as OfflineOperation | undefined;
  if (!current) {
    tx.abort();
    throw new Error("Operação offline não encontrada.");
  }
  store.put({ ...current, ...update, updatedAt: Date.now() });
  await transactionDone(tx);
}

export async function saveOfflineMetadata(key: string, value: unknown): Promise<void> {
  const db = await openOfflineDatabase();
  const tx = db.transaction(METADATA, "readwrite");
  tx.objectStore(METADATA).put({ key, value, updatedAt: Date.now() } satisfies Metadata);
  await transactionDone(tx);
}

export async function readOfflineMetadata<T>(key: string): Promise<T | null> {
  const db = await openOfflineDatabase();
  const tx = db.transaction(METADATA, "readonly");
  const result = await requestResult(tx.objectStore(METADATA).get(key));
  await transactionDone(tx);
  return ((result as Metadata | undefined)?.value as T | undefined) ?? null;
}

/**
 * Remove todos os dados locais associados a uma conta neste dispositivo.
 * Deve ser chamado no fluxo de saída/troca de utilizador, depois de a aplicação
 * decidir explicitamente como tratar operações ainda pendentes.
 */
export async function clearOfflineUserData(userId: string): Promise<void> {
  if (!userId) return;
  const db = await openOfflineDatabase();
  const tx = db.transaction([SNAPSHOTS, OPERATIONS], "readwrite");
  const snapshotIndex = tx.objectStore(SNAPSHOTS).index("by-user");
  const operationIndex = tx.objectStore(OPERATIONS).index("by-user");
  const [snapshots, operations] = await Promise.all([
    requestResult(snapshotIndex.getAllKeys(IDBKeyRange.only(userId))),
    requestResult(operationIndex.getAllKeys(IDBKeyRange.only(userId))),
  ]);
  const snapshotStore = tx.objectStore(SNAPSHOTS);
  const operationStore = tx.objectStore(OPERATIONS);
  snapshots.forEach((key) => snapshotStore.delete(key));
  operations.forEach((key) => operationStore.delete(key));
  await transactionDone(tx);
}

/** Solicita ao navegador que preserve os dados locais, quando suportado. */
export async function requestOfflineStoragePersistence(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
