import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAlunos, useDisciplinas, useMe, useNotasClasse } from "@/lib/dados";
import {
  QUALITATIVOS, escalaMax, fmt, isClasseExame, isQualitativa, mediaTrimestral, nomeClasse, notaMinima, temExameOral,
} from "@/lib/avaliacao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TurmaSelect } from "@/components/turma-select";
import { ClasseSelect, PageTitle } from "@/components/escola";
import { guardarNotasPendentes, guardarCacheNotas, lerCacheNotas, listarNotasPendentes, sincronizarFilaNotas, guardarDadosOffline, lerDadosOffline, eliminarDadosOffline, contarOperacoesPendentes, type NotaPendente } from "@/lib/offline-notas";

export const Route = createFileRoute("/_authenticated/notas")({
  head: () => ({ meta: [{ title: "Lançar Notas — J. ZYMAR" }, { name: "description", content: "Lançamento de notas por disciplina." }] }),
  component: Notas,
});

type Linha = { mac: string; npt: string; qualitativo: string; exame_escrito: string; exame_oral: string; faltas: string };
const vazia: Linha = { mac: "", npt: "", qualitativo: "", exame_escrito: "", exame_oral: "", faltas: "0" };

function Notas() {
  const { data: me } = useMe();
  const [classe, setClasse] = useState("1");
  const [turma, setTurma] = useState("todas");
  const [disc, setDisc] = useState("");
  const [tri, setTri] = useState("1");
  const [pesquisa, setPesquisa] = useState("");
  const { data: disciplinas } = useDisciplinas(classe);
  const { data: alunos } = useAlunos(classe);
  const { data: notas, isLoading: notasLoading, isError: notasError, error: erroNotas } = useNotasClasse(classe);
  const { data: atrib } = useQuery({
    queryKey: ["atribuicoes", me?.id],
    enabled: !!me && !me.isStaff && !me.isCoordenador,
    queryFn: async () => (await supabase.from("teacher_assignments").select("subject_id,turmas").eq("user_id", me?.id ?? "")).data ?? [],
  });
  const qc = useQueryClient();
  const [linhas, setLinhas] = useState<Record<number, Linha>>({});
  const [notasOffline, setNotasOffline] = useState<NotaPendente[]>([]);
  const sincronizacaoEmCurso = useRef(false);
  const [estadoOffline, setEstadoOffline] = useState<"online" | "offline" | "pendente" | "erro">(
    typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "online",
  );
  type ReservaOffline = { lease_id: string; reserved_seconds: number; issued_at: string; expires_at: string; local_deadline_at: number };
  const chaveReservaOffline = me?.id ? "reserva-offline-professor:" + me.id : "";
  const [reservaOffline, setReservaOffline] = useState<ReservaOffline | null>(null);
  const [segundosReserva, setSegundosReserva] = useState(0);
  const notasDisponiveis = useMemo(() => {
    const mapa = new Map<string, any>();
    for (const n of notas ?? []) mapa.set(`${n.student_id}:${n.subject_id}:${n.trimestre}`, n);
    for (const n of notasOffline) mapa.set(`${n.student_id}:${n.subject_id}:${n.trimestre}`, n);
    return [...mapa.values()];
  }, [notas, notasOffline]);

  const permitidas = useMemo(
    () => (disciplinas ?? []).filter((d) => me?.isStaff || me?.isCoordenador || atrib?.some((a) => a.subject_id === d.id)),
    [disciplinas, atrib, me],
  );
  const visiveis = useMemo(() => (alunos ?? []).filter((a) => {
    if (turma !== "todas" && a.turma !== turma) return false;
    if (me?.isStaff || me?.isCoordenador) return true;
    const atribuicoesDaClasse = (atrib ?? []).filter((at) => disc ? at.subject_id === disc : permitidas.some((d) => d.id === at.subject_id));
    return atribuicoesDaClasse.some((at) => !at.turmas?.length || at.turmas.includes(a.turma));
  }), [alunos, turma, me, atrib, permitidas]);
  const disciplina = permitidas.find((d) => d.id === disc);
  const alunosFiltrados = visiveis.filter((a) => !pesquisa.trim() || a.nome.toLocaleLowerCase("pt").includes(pesquisa.trim().toLocaleLowerCase("pt")));
  const max = escalaMax(classe);
  const qual = isQualitativa(classe);
  const comExame = isClasseExame(classe) && tri === "3";
  const oral = comExame && disciplina ? temExameOral(disciplina.nome) : false;
  const podeLancarNotas = !!me && (me.isStaff || me.isProfessor);

  useEffect(() => { setDisc(""); }, [classe]);

  useEffect(() => {
    if (!me?.id) return;
    let activo = true;
    void (async () => {
      try {
        const [cache, pendentes] = await Promise.all([
          lerCacheNotas(me.id, classe),
          listarNotasPendentes(me.id, classe),
        ]);
        if (activo) setNotasOffline([...cache, ...pendentes]);
      } catch (error) {
        console.warn("Não foi possível ler notas offline:", error);
      }
    })();
    return () => { activo = false; };
  }, [me?.id, classe]);

  useEffect(() => {
    if (!me?.id || !notas?.length) return;
    void guardarCacheNotas(me.id, classe, notas as NotaPendente[]).catch((error) =>
      console.warn("Não foi possível actualizar a cópia local das notas:", error),
    );
  }, [me?.id, classe, notas]);

  useEffect(() => {
    if (!chaveReservaOffline) return;
    let activo = true;
    void lerDadosOffline<ReservaOffline>(chaveReservaOffline).then((item) => {
      if (activo && item?.dados) setReservaOffline(item.dados);
    }).catch((error) => console.warn("Não foi possível recuperar a reserva offline:", error));
    return () => { activo = false; };
  }, [chaveReservaOffline]);

  useEffect(() => {
    if (!reservaOffline) { setSegundosReserva(0); return; }
    const actualizar = () => setSegundosReserva(Math.max(0, Math.floor((reservaOffline.local_deadline_at - Date.now()) / 1000)));
    actualizar();
    const id = window.setInterval(actualizar, 1000);
    return () => window.clearInterval(id);
  }, [reservaOffline]);

  useEffect(() => {
    if (!me?.id) return;
    const sincronizar = async () => {
      if (sincronizacaoEmCurso.current) return;
      sincronizacaoEmCurso.current = true;
      try {
        if (!navigator.onLine) { setEstadoOffline("offline"); return; }
        if (document.visibilityState !== "visible") { setEstadoOffline("pendente"); return; }
        const quantidadePendente = await contarOperacoesPendentes(me.id);
        if (quantidadePendente === 0) {
          // Ao regressar online sem notas pendentes, fecha a reserva anterior.
          // O bloco continua descontado integralmente, mesmo que tenha sido usado parcialmente.
          if (me.isProfessor && !me.isStaff && !me.isCoordenador && chaveReservaOffline) {
            const reservaLocal = await lerDadosOffline<ReservaOffline>(chaveReservaOffline);
            const reserva = reservaLocal?.dados;
            if (reserva && new Date(reserva.expires_at).getTime() > Date.now()) {
              const { error: abrirErro } = await (supabase as any).rpc("teacher_offline_lease_begin_sync", { _lease_id: reserva.lease_id });
              if (abrirErro) {
                setEstadoOffline("erro");
                toast.error("Não foi possível fechar a reserva offline: " + abrirErro.message);
                return;
              }
              const { error: fecharErro } = await (supabase as any).rpc("teacher_offline_lease_finish_sync", { _lease_id: reserva.lease_id });
              if (fecharErro) {
                setEstadoOffline("erro");
                toast.error("Não foi possível concluir a reserva offline: " + fecharErro.message);
                return;
              }
              await eliminarDadosOffline(chaveReservaOffline);
              setReservaOffline(null);
            }
          }
          setEstadoOffline("online");
          return;
        }

        let leaseId: string | null = null;
        let sincronizacaoComReserva = false;
        if (me.isProfessor && !me.isStaff && !me.isCoordenador) {
          const reservaLocal = chaveReservaOffline ? await lerDadosOffline<ReservaOffline>(chaveReservaOffline) : null;
          const reserva = reservaLocal?.dados;
          if (reserva && new Date(reserva.expires_at).getTime() > Date.now()) {
            const { error: reservaError } = await (supabase as any).rpc("teacher_offline_lease_begin_sync", { _lease_id: reserva.lease_id });
            if (reservaError) {
              setEstadoOffline("erro");
              toast.error("A reserva offline não foi validada. As notas permanecem neste dispositivo: " + reservaError.message);
              return;
            }
            leaseId = reserva.lease_id;
            sincronizacaoComReserva = true;
          } else {
            const { error: acessoError } = await (supabase as any).rpc("teacher_usage_start");
            if (acessoError) {
              setEstadoOffline("erro");
              toast.error("Não foi possível validar o tempo de acesso: " + acessoError.message);
              return;
            }
          }
        }

        const resultado = await sincronizarFilaNotas(me.id, async (rows) => {
          const { error } = await supabase.from("grades").upsert(rows as any, { onConflict: "student_id,subject_id,trimestre" });
          return { error };
        });
        if (resultado.erro) {
          setEstadoOffline("erro");
          toast.error("A sincronização não terminou. As notas restantes continuam guardadas: " + resultado.erro);
          return;
        }
        if (sincronizacaoComReserva && leaseId) {
          const { error: concluirErro } = await (supabase as any).rpc("teacher_offline_lease_finish_sync", { _lease_id: leaseId });
          if (concluirErro) {
            setEstadoOffline("erro");
            toast.error("As notas foram enviadas, mas não foi possível concluir a reserva offline. Contacte o ADM.");
            return;
          }
          if (chaveReservaOffline) await eliminarDadosOffline(chaveReservaOffline);
          setReservaOffline(null);
        }
        if (resultado.sincronizadas > 0) {
          setEstadoOffline("online");
          toast.success(`${resultado.sincronizadas} conjunto(s) de notas sincronizado(s).`);
          qc.invalidateQueries({ queryKey: ["notas", classe] });
          const [cache, pendentes] = await Promise.all([
            lerCacheNotas(me.id, classe),
            listarNotasPendentes(me.id, classe),
          ]);
          setNotasOffline([...cache, ...pendentes]);
        } else {
          setEstadoOffline("online");
        }
      } catch (error) {
        setEstadoOffline("erro");
        toast.error(error instanceof Error ? error.message : "Falha inesperada ao sincronizar notas.");
      } finally {
        sincronizacaoEmCurso.current = false;
      }
    };
    const aoVoltar = () => { void sincronizar(); };
    const ficouOffline = () => setEstadoOffline("offline");
    const aoFicarVisivel = () => {
      if (document.visibilityState === "visible" && navigator.onLine) void sincronizar();
    };
    window.addEventListener("online", aoVoltar);
    window.addEventListener("offline", ficouOffline);
    document.addEventListener("visibilitychange", aoFicarVisivel);
    if (navigator.onLine) void sincronizar();
    else setEstadoOffline("offline");
    return () => {
      window.removeEventListener("online", aoVoltar);
      window.removeEventListener("offline", ficouOffline);
      document.removeEventListener("visibilitychange", aoFicarVisivel);
    };
  }, [me?.id, me?.isProfessor, me?.isStaff, classe, qc, chaveReservaOffline]);

  useEffect(() => {
    const m: Record<number, Linha> = {};
    for (const a of visiveis) {
      const n = notasDisponiveis.find((x) => x.student_id === a.id && x.subject_id === disc && x.trimestre === Number(tri));
      m[a.id] = n
        ? { mac: n.mac?.toString() ?? "", npt: n.npt?.toString() ?? "", qualitativo: n.qualitativo ?? "", exame_escrito: n.exame_escrito?.toString() ?? "", exame_oral: n.exame_oral?.toString() ?? "", faltas: String(n.faltas ?? 0) }
        : { ...vazia };
    }
    setLinhas(m);
  }, [visiveis, notasDisponiveis, disc, tri]);

  async function prepararTrabalhoOffline() {
    if (!me?.id || !me.isProfessor || me.isStaff || me.isCoordenador) return;
    if (!navigator.onLine) return void toast.error("É necessário estar online para reservar o tempo offline.");
    if (reservaOffline && new Date(reservaOffline.expires_at).getTime() > Date.now()) {
      const pendentes = await contarOperacoesPendentes(me.id);
      if (pendentes > 0) return void toast.info("Sincronize primeiro as notas pendentes para fechar a reserva anterior.");
      const { error: abrirErro } = await (supabase as any).rpc("teacher_offline_lease_begin_sync", { _lease_id: reservaOffline.lease_id });
      if (abrirErro) return void toast.error("Não foi possível fechar a reserva anterior: " + abrirErro.message);
      const { error: fecharErro } = await (supabase as any).rpc("teacher_offline_lease_finish_sync", { _lease_id: reservaOffline.lease_id });
      if (fecharErro) return void toast.error("Não foi possível concluir a reserva anterior: " + fecharErro.message);
      if (chaveReservaOffline) await eliminarDadosOffline(chaveReservaOffline);
      setReservaOffline(null);
    }
    const { data, error } = await (supabase as any).rpc("teacher_usage_reserve_offline");
    if (error) return void toast.error("Não foi possível reservar o tempo offline: " + error.message);
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.lease_id || !row?.reserved_seconds || !row?.issued_at || !row?.expires_at) {
      return void toast.error("O servidor não devolveu uma autorização offline válida.");
    }
    const reserva: ReservaOffline = {
      lease_id: row.lease_id,
      reserved_seconds: Number(row.reserved_seconds),
      issued_at: row.issued_at,
      expires_at: row.expires_at,
      local_deadline_at: new Date(row.issued_at).getTime() + Number(row.reserved_seconds) * 1000,
    };
    if (!chaveReservaOffline) return;
    await guardarDadosOffline(chaveReservaOffline, reserva);
    setReservaOffline(reserva);
    window.dispatchEvent(new Event("teacher-offline-lease-reserved"));
    toast.success(`Reserva emitida: ${Math.floor(reserva.reserved_seconds / 3600)}h ${Math.floor((reserva.reserved_seconds % 3600) / 60)}min. O bloco foi descontado integralmente.`);
  }

  const formatarTempo = (total: number) => {
    const h = Math.floor(total / 3600).toString().padStart(2, "0");
    const m = Math.floor((total % 3600) / 60).toString().padStart(2, "0");
    const s = (total % 60).toString().padStart(2, "0");
    return `${h}:${m}:${s}`;
  };

  const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

  async function guardar() {
    if (!disciplina) return;
    const rows = [];
    for (const a of alunosFiltrados) {
      const l = linhas[a.id] ?? vazia;
      const vals: (number | null)[] = [num(l.mac), num(l.npt), num(l.exame_escrito), num(l.exame_oral)];
      if (vals.some((v) => v != null && (isNaN(v) || v < 0 || v > max)))
        return void toast.error(`Nota inválida para ${a.nome}. Escala: 0 a ${max}.`);
      rows.push({
        student_id: a.id, subject_id: disciplina.id, trimestre: Number(tri),
        mac: qual ? null : vals[0] ?? null, npt: qual ? null : isClasseExame(classe) && tri === "3" ? (notas?.find((n) => n.student_id === a.id && n.subject_id === disciplina.id && n.trimestre === Number(tri))?.npt ?? null) : vals[1] ?? null,
        qualitativo: qual ? l.qualitativo || null : null,
        exame_escrito: comExame ? vals[2] ?? null : null, exame_oral: oral ? vals[3] ?? null : null,
        faltas: me?.podeLancarFaltas ? Math.max(0, parseInt(l.faltas) || 0) : Number(notasDisponiveis.find((n) => n.student_id === a.id && n.subject_id === disciplina.id && n.trimestre === Number(tri))?.faltas ?? 0),
        updated_at: new Date().toISOString(),
      });
    }
    if (!rows.length) return;
    if (!navigator.onLine) {
      try {
        if (me?.isProfessor && !me.isStaff && !me.isCoordenador) {
          const reservaLocal = chaveReservaOffline ? await lerDadosOffline<ReservaOffline>(chaveReservaOffline) : null;
          const reserva = reservaLocal?.dados;
          if (!reserva || Date.now() >= reserva.local_deadline_at || Date.now() >= new Date(reserva.expires_at).getTime()) {
            return void toast.error("O tempo reservado para trabalho offline terminou ou não foi preparado. Ligue-se à internet e solicite uma nova reserva antes de continuar.");
          }
        }
        await guardarNotasPendentes(me!.id, classe, rows as NotaPendente[]);
        await guardarCacheNotas(me!.id, classe, [...notasDisponiveis, ...rows] as NotaPendente[]);
        setNotasOffline((actual) => [...actual, ...rows] as NotaPendente[]);
        setEstadoOffline("pendente");
        toast.success("Notas guardadas neste dispositivo. Aguardam sincronização com a escola.");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Não foi possível guardar as notas neste dispositivo.");
      }
      return;
    }
    const { error } = await supabase.from("grades").upsert(rows, { onConflict: "student_id,subject_id,trimestre" });
    if (error) return void toast.error("Não foi possível guardar: " + error.message);
    toast.success("Notas guardadas. Mini-pauta e pautas actualizadas.");
    qc.invalidateQueries({ queryKey: ["notas", classe] });
  }

  const upd = (id: number, k: keyof Linha, v: string) => setLinhas({ ...linhas, [id]: { ...(linhas[id] ?? vazia), [k]: v } });

  if (me?.isEncarregado) return <p>Sem permissão.</p>;

  return (
    <div>
      <PageTitle title="Lançamento de Notas">
        <ClasseSelect value={classe} onChange={v => {setClasse(v);setTurma("todas");}} /><TurmaSelect alunos={visiveis.length ? visiveis : alunos ?? []} value={turma} onChange={setTurma} />
        <Select value={disc} onValueChange={setDisc}>
          <SelectTrigger className="w-56"><SelectValue placeholder="Disciplina" /></SelectTrigger>
          <SelectContent>{permitidas.map((d) => <SelectItem key={d.id} value={d.id}>{d.nome}{d.extra ? " (extra)" : ""}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={tri} onValueChange={setTri}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>{["1", "2", "3"].map((t) => <SelectItem key={t} value={t}>{t}º Trimestre</SelectItem>)}</SelectContent>
        </Select>
        {me?.isProfessor && !me.isStaff && !me.isCoordenador && (
          <Button variant="outline" onClick={prepararTrabalhoOffline} disabled={estadoOffline === "offline"}>
            Reservar até 1 hora offline
          </Button>
        )}
        <Button onClick={guardar} disabled={!disciplina}>Salvar notas na pauta trimestral</Button>
      </PageTitle>
      <p className="mb-3 text-sm text-muted-foreground" role="status">
        {reservaOffline && <span className="mr-2">Reserva offline disponível: {formatarTempo(segundosReserva)}.</span>}
        {estadoOffline === "offline" ? "Sem ligação — pode preparar notas enquanto durar a reserva offline emitida pelo servidor." :
          estadoOffline === "pendente" ? "Notas guardadas neste dispositivo; aguardam sincronização." :
          estadoOffline === "erro" ? "A sincronização encontrou um erro. As notas continuam guardadas neste dispositivo." :
          "Ligação disponível."}
      </p>
      {notasLoading && <p className="mb-3 text-sm text-muted-foreground">A carregar todas as notas da classe…</p>}
      {notasError && <p role="alert" className="mb-3 rounded-md border border-destructive p-3 text-sm text-destructive">Não foi possível carregar todas as notas: {erroNotas instanceof Error ? erroNotas.message : "erro desconhecido"}. Actualize a página ou contacte o ADM.</p>}
      {!disciplina ? (
        <p className="text-muted-foreground">
          {permitidas.length === 0 ? "Não há disciplinas disponíveis para si nesta classe." : "Escolha a disciplina."}
        </p>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            {nomeClasse(classe)} · {disciplina.nome} · {qual ? "Avaliação qualitativa" : isClasseExame(classe) && tri === "3" ? `Escala 0–${max} · MT3 = MACT3` : `Escala 0–${max} · MT${tri} = (MAC + NPT) / 2`}
            {comExame && " · Inclui Exame escrito" + (oral ? " e oral" : "")}
          </p>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <Input value={pesquisa} onChange={(e) => setPesquisa(e.target.value)} placeholder="Pesquisar aluno pelo nome..." className="w-full sm:max-w-sm" />
            <span className="text-sm text-muted-foreground">{alunosFiltrados.length} aluno(s) na lista</span>
          </div>
          <div className="overflow-auto rounded-md border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-secondary">
                <tr className="text-left">
                  <th className="p-2">Nº</th><th className="p-2">Nome do Aluno</th>
                  {qual ? <th className="p-2">Avaliação</th> : isClasseExame(classe) && tri === "3" ? <th className="p-2">MACT3</th> : <><th className="p-2">MAC</th><th className="p-2">NPT</th><th className="p-2">MT{tri}</th></>}
                  {comExame && <th className="p-2">Exame Escrito</th>}
                  {oral && <th className="p-2">Exame Oral</th>}
                  <th className="p-2">Faltas</th>
                </tr>
              </thead>
              <tbody>
                {alunosFiltrados.map((a, i) => {
                  const l = linhas[a.id] ?? vazia;
                  const mt = mediaTrimestral({ mac: num(l.mac), npt: num(l.npt), trimestre: Number(tri) }, classe);
                  return (
                    <tr key={a.id} className="border-t">
                      <td className="p-2">{i + 1}</td><td className="p-2">{a.nome}</td>
                      {qual ? (
                        <td className="p-2">
                          <Select disabled={!podeLancarNotas} value={l.qualitativo} onValueChange={(v) => upd(a.id, "qualitativo", v)}>
                            <SelectTrigger className="w-36"><SelectValue placeholder="—" /></SelectTrigger>
                            <SelectContent>{QUALITATIVOS.map((q) => <SelectItem key={q} value={q}>{q}</SelectItem>)}</SelectContent>
                          </Select>
                        </td>
                      ) : (
                        <>
                          {isClasseExame(classe) && tri === "3" ? (
                            <td className="p-2"><Input disabled={!podeLancarNotas} className="w-20" value={l.mac} onChange={(e) => upd(a.id, "mac", e.target.value)} /></td>
                          ) : <>
                            <td className="p-2"><Input disabled={!podeLancarNotas} className="w-20" value={l.mac} onChange={(e) => upd(a.id, "mac", e.target.value)} /></td>
                            <td className="p-2"><Input disabled={!podeLancarNotas} className="w-20" value={l.npt} onChange={(e) => upd(a.id, "npt", e.target.value)} /></td>
                          </>}
                          <td className={`p-2 font-semibold ${mt == null ? "" : mt < notaMinima(classe) ? "neg" : "pos"}`}>{fmt(mt)}</td>
                        </>
                      )}
                      {comExame && <td className="p-2"><Input disabled={!podeLancarNotas} className="w-20" value={l.exame_escrito} onChange={(e) => upd(a.id, "exame_escrito", e.target.value)} /></td>}
                      {oral && <td className="p-2"><Input disabled={!podeLancarNotas} className="w-20" value={l.exame_oral} onChange={(e) => upd(a.id, "exame_oral", e.target.value)} /></td>}
                      <td className="p-2"><Input className="w-16" type="number" min={0} disabled={!me?.podeLancarFaltas} value={l.faltas} onChange={(e) => upd(a.id, "faltas", e.target.value)} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
