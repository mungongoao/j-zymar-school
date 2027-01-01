import { useEffect, useRef, useState } from "react";
import { CloudDownload, CheckCircle2, AlertTriangle } from "lucide-react";
import { bootstrapOfflineData } from "@/lib/offline-bootstrap";

type Papel = "admin" | "pedagogico" | "professor" | "coordenador" | "encarregado";

export function OfflineDataBootstrap({
  userId,
  papeis,
  profile,
}: {
  userId: string;
  papeis: Papel[];
  profile: { nome?: string; genero?: string | null; cargo_pretendido?: string; status?: string } | null;
}) {
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [counts, setCounts] = useState({ students: 0, subjects: 0, grades: 0 });
  const [message, setMessage] = useState("");
  const running = useRef(false);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      if (!navigator.onLine || running.current) return;
      running.current = true;
      if (alive) setState("loading");
      try {
        const result = await bootstrapOfflineData({ id: userId, papeis, profile });
        if (alive) {
          setCounts(result);
          setState("ready");
          setMessage("");
        }
      } catch (error) {
        console.warn("[offline] Preparação dos dados locais falhou:", error);
        if (alive) {
          setState("error");
          setMessage(error instanceof Error ? error.message : "Falha ao preparar dados locais.");
        }
      } finally {
        running.current = false;
      }
    };

    void run();
    window.addEventListener("online", run);
    return () => {
      alive = false;
      window.removeEventListener("online", run);
    };
  }, [userId, papeis.join(","), profile?.nome, profile?.status]);

  if (state === "idle") return null;
  if (state === "loading") {
    return <span role="status" title="A preparar os dados autorizados para utilização offline." className="inline-flex items-center gap-1 text-xs text-white/80"><CloudDownload className="h-3.5 w-3.5 animate-pulse" /> Preparar offline…</span>;
  }
  if (state === "error") {
    return <span role="status" title={message} className="inline-flex items-center gap-1 text-xs text-amber-100"><AlertTriangle className="h-3.5 w-3.5" /> Dados offline incompletos</span>;
  }
  return <span role="status" title={`Dados locais preparados: ${counts.students} alunos, ${counts.subjects} disciplinas e ${counts.grades} notas.`} className="inline-flex items-center gap-1 text-xs text-white/80"><CheckCircle2 className="h-3.5 w-3.5" /> Dados offline preparados</span>;
}
