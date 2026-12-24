/**
 * Armazenamento local offline do Colégio 5002.
 * A autorização definitiva continua sempre no servidor/RLS.
 */
export type NotaPendente = Record<string, unknown> & {
  student_id: number;
  subject_id: string;
  trimestre: number;
  updated_at: string;
};

type OperacaoPendente = {
  id: string;
  user_id: string;
  classe: string;
  rows: NotaPendente[];
  criado_em: string;
};

type Snapshot<T = unknown> = {
  id: string;
  dados: T;
  guardado_em: string;
};

const DB_NAME = "j-zymar-offline";
const DB_VERSION = 2;
const STORE_FILA = "fila_notas";
const STORE_CACHE = "cache_notas";
const STORE_DADOS = "cache_dados";

function abrirDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("Armazenamento local indisponível neste navegador."));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_FILA)) db.createObjectStore(STORE_FILA, { keyPath: "id" });
      if (!db.objectStoreNames.contains(STORE_CACHE)) db.createObjectStore(STORE_CACHE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(STORE_DADOS)) db.createObjectStore(STORE_DADOS, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Não foi possível abrir o armazenamento local."));
  });
}

async function executar<T>(
  store: string,
  modo: IDBTransactionMode,
  operacao: (objectStore: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await abrirDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, modo);
    let resultado: T;
    let concluido = false;
    const request = operacao(tx.objectStore(store));
    request.onsuccess = () => { resultado = request.result; concluido = true; };
    request.onerror = () => reject(request.error ?? new Error("Falha no armazenamento local."));
    tx.oncomplete = () => {
      db.close();
      if (concluido) resolve(resultado);
      else reject(new Error("A operação local terminou sem resultado."));
    };
    tx.onabort = tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("A operação local foi interrompida."));
    };
  });
}

export async function guardarNotasPendentes(userId: string, classe: string, rows: NotaPendente[]) {
  const item: OperacaoPendente = {
    id: crypto.randomUUID(),
    user_id: userId,
    classe,
    rows,
    criado_em: new Date().toISOString(),
  };
  await executar(STORE_FILA, "readwrite", (store) => store.put(item));
}

export async function listarNotasPendentes(userId: string, classe: string): Promise<NotaPendente[]> {
  const items = await executar<OperacaoPendente[]>(STORE_FILA, "readonly", (store) => store.getAll());
  return items.filter((item) => item.user_id === userId && item.classe === classe).flatMap((item) => item.rows);
}

export async function guardarCacheNotas(userId: string, classe: string, rows: NotaPendente[]) {
  await executar(STORE_CACHE, "readwrite", (store) => store.put({
    id: userId + ":" + classe,
    user_id: userId,
    classe,
    rows,
    guardado_em: new Date().toISOString(),
  }));
}

export async function lerCacheNotas(userId: string, classe: string): Promise<NotaPendente[]> {
  const item = await executar<{ rows: NotaPendente[] } | undefined>(STORE_CACHE, "readonly", (store) => store.get(userId + ":" + classe));
  return item?.rows ?? [];
}

/** Cache de leitura: nunca deve ser usado como prova de autorização. */
export async function guardarDadosOffline<T>(chave: string, dados: T): Promise<void> {
  const snapshot: Snapshot<T> = { id: chave, dados, guardado_em: new Date().toISOString() };
  await executar(STORE_DADOS, "readwrite", (store) => store.put(snapshot));
}

export async function lerDadosOffline<T>(chave: string): Promise<{ dados: T; guardado_em: string } | null> {
  const snapshot = await executar<Snapshot<T> | undefined>(STORE_DADOS, "readonly", (store) => store.get(chave));
  return snapshot ? { dados: snapshot.dados as T, guardado_em: snapshot.guardado_em } : null;
}

/** Envia a fila por ordem de criação. O servidor/RLS valida cada gravação. */
export async function sincronizarFilaNotas(
  userId: string,
  enviar: (rows: NotaPendente[]) => Promise<{ error: { message: string } | null }>,
): Promise<{ sincronizadas: number; pendentes: number; erro?: string }> {
  const items = await executar<OperacaoPendente[]>(STORE_FILA, "readonly", (store) => store.getAll());
  const minhas = items.filter((item) => item.user_id === userId).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  let sincronizadas = 0;
  for (const item of minhas) {
    const resultado = await enviar(item.rows);
    if (resultado.error) return { sincronizadas, pendentes: minhas.length - sincronizadas, erro: resultado.error.message };
    await executar(STORE_FILA, "readwrite", (store) => store.delete(item.id));
    sincronizadas++;
  }
  return { sincronizadas, pendentes: 0 };
}


/** Remove um dado local, por exemplo uma autorização offline já sincronizada. */
export async function eliminarDadosOffline(chave: string): Promise<void> {
  await executar(STORE_DADOS, "readwrite", (store) => store.delete(chave));
}

/** Número de operações pendentes de um utilizador, independentemente da classe. */
export async function contarOperacoesPendentes(userId: string): Promise<number> {
  const items = await executar<OperacaoPendente[]>(STORE_FILA, "readonly", (store) => store.getAll());
  return items.filter((item) => item.user_id === userId).length;
}
