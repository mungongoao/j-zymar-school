import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, Wifi, WifiOff } from "lucide-react";
import {
  listOfflineOperations,
  requestOfflineStoragePersistence,
  type OfflineOperation,
} from "@/lib/offline-storage";

/**
 * Indicador de conectividade e operações locais pendentes.
 * Não tenta sincronizar: a sincronização só será ligada depois de existir
 * um endpoint/RPC idempotente e validado no servidor.
 */
export function OfflineStatus({ userId }: { userId?: string }) {
  const [online, setOnline] = useState(
    () => typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [operations, setOperations] = useState<OfflineOperation[]>([]);
  const [storageReady, setStorageReady] = useState(false);

  const refresh = useCallback(async () => {
    if (!userId) {
      setOperations([]);
      return;
    }
    try {
      const pending = await listOfflineOperations(userId);
      setOperations(pending);
    } catch (error) {
      console.warn("[offline] Não foi possível consultar a fila local:", error);
    }
  }, [userId]);

  useEffect(() => {
    const onlineNow = () => setOnline(true);
    const offlineNow = () => setOnline(false);
    window.addEventListener("online", onlineNow);
    window.addEventListener("offline", offlineNow);
    void refresh();
    void requestOfflineStoragePersistence().then(setStorageReady);
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("online", onlineNow);
      window.removeEventListener("offline", offlineNow);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  const failed = operations.filter((operation) => operation.status === "failed").length;
  const active = operations.length - failed;

  if (!online) {
    return (
      <span
        role="status"
        title={storageReady ? "Sem Internet. As operações offline preparadas ficam guardadas neste dispositivo." : "Sem Internet. O navegador pode não garantir a preservação dos dados locais."}
        className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900"
      >
        <WifiOff className="h-3.5 w-3.5" /> Offline
        {operations.length > 0 && <span>· {operations.length} pendente(s)</span>}
      </span>
    );
  }

  if (failed > 0) {
    return (
      <span role="status" title={`${failed} operação(ões) com erro. A sincronização automática ainda não está activada.`} className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-900">
        <AlertTriangle className="h-3.5 w-3.5" /> {failed} com erro
      </span>
    );
  }

  if (active > 0) {
    return (
      <span role="status" title="Existem operações na fila local. A ligação à sincronização será activada numa etapa posterior." className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-900">
        <RefreshCw className="h-3.5 w-3.5" /> {active} pendente(s)
      </span>
    );
  }

  return (
    <span role="status" title="Ligação à Internet disponível. Isto não significa que a sincronização offline esteja concluída." className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-900">
      <Wifi className="h-3.5 w-3.5" /> Online
    </span>
  );
}
