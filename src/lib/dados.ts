import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Nota } from "./avaliacao";
import { readOfflineSnapshot } from "@/lib/offline-storage";

export type Papel = "admin" | "pedagogico" | "coordenador" | "professor" | "encarregado";

export const NOMES_PAPEL: Record<Papel, string> = {
  admin: "Administrador (ADM)",
  pedagogico: "Pedagógico",
  coordenador: "Coordenador",
  professor: "Professor",
  encarregado: "Encarregado de Educação",
};

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      // getSession lê a sessão persistida localmente; getUser valida-a no servidor.
      const { data: sessionData } = await supabase.auth.getSession();
      const sessionUser = sessionData.session?.user;
      if (!sessionUser) return null;

      try {
        const { data: u, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!u.user) return null;
        const [{ data: profile, error: profileError }, { data: roles, error: rolesError }] = await Promise.all([
          supabase.from("profiles").select("*").eq("id", u.user.id).maybeSingle(),
          supabase.from("user_roles").select("role").eq("user_id", u.user.id),
        ]);
        if (profileError) throw profileError;
        if (rolesError) throw rolesError;
        const papeis = (roles ?? []).map((r) => r.role as Papel);
        const aprovado = profile?.status === "APROVADO" && !profile?.deleted_at;
        const tem = (p: Papel) => aprovado && papeis.includes(p);
        return {
          id: u.user.id,
          profile,
          papeis,
          aprovado,
          isAdmin: tem("admin"),
          isPedagogico: tem("pedagogico"),
          isStaff: tem("admin") || tem("pedagogico"),
          podeImprimirBoletim: tem("admin") || tem("pedagogico"),
          podeLancarFaltas: tem("admin") || tem("coordenador"),
          isProfessor: tem("professor"),
          isCoordenador: tem("coordenador"),
          podeExportarDocumentos: tem("admin") || tem("pedagogico"),
          isEncarregado: tem("encarregado"),
        };
      } catch (error) {
        if (typeof navigator === "undefined" || navigator.onLine) throw error;
        const cached = await readOfflineSnapshot<{
          id: string;
          papeis: Papel[];
          profile: { nome?: string; genero?: string | null; cargo_pretendido?: string; status?: string } | null;
          approved: boolean;
          offlineLeaseExpiresAt: number;
        }>(sessionUser.id, "identity");
        if (
          !cached ||
          cached.data.id !== sessionUser.id ||
          !cached.data.approved ||
          cached.data.profile?.status !== "APROVADO" ||
          cached.data.offlineLeaseExpiresAt < Date.now()
        ) {
          throw new Error("A sessão offline não está autorizada ou expirou. Ligue à Internet para validar o acesso.");
        }
        const papeis = cached.data.papeis;
        const aprovado = true;
        const tem = (p: Papel) => papeis.includes(p);
        return {
          id: sessionUser.id,
          profile: cached.data.profile,
          papeis,
          aprovado,
          isAdmin: tem("admin"),
          isPedagogico: tem("pedagogico"),
          isStaff: tem("admin") || tem("pedagogico"),
          podeImprimirBoletim: tem("admin") || tem("pedagogico"),
          podeLancarFaltas: tem("admin") || tem("coordenador"),
          isProfessor: tem("professor"),
          isCoordenador: tem("coordenador"),
          podeExportarDocumentos: tem("admin") || tem("pedagogico"),
          isEncarregado: tem("encarregado"),
        };
      }
    },
    retry: false,
  });
}

export function useInstituicao() {
  return useQuery({
    queryKey: ["instituicao"],
    queryFn: async () => {
      const { data, error } = await supabase.from("institution_settings").select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      if (typeof document !== "undefined" && data) {
        const root = document.documentElement;
        if (data.cor_fundo) root.style.setProperty("--background", data.cor_fundo);
        if (data.cor_texto) root.style.setProperty("--foreground", data.cor_texto);
        if (data.cor_paginas) {
          root.style.setProperty("--card", data.cor_paginas);
          root.style.setProperty("--popover", data.cor_paginas);
        }
        if (data.cor_texto) {
          root.style.setProperty("--card-foreground", data.cor_texto);
          root.style.setProperty("--popover-foreground", data.cor_texto);
        }
      }
      return data;
    },
  });
}

export type Disciplina = { id: string; classe: string; nome: string; extra: boolean; ordem: number };

export function useDisciplinas(classe?: string) {
  return useQuery({
    queryKey: ["disciplinas", classe ?? "all"],
    queryFn: async () => {
      let q = supabase.from("subjects").select("*").order("extra").order("ordem").order("nome");
      if (classe) q = q.eq("classe", classe);
      const { data, error } = await q;
      if (error) throw error;
      return data as Disciplina[];
    },
  });
}

export type Aluno = {
  id: number;
  nome: string;
  genero: string;
  classe: string;
  turma: string;
  estado: "Activo" | "Desistente";
};

export function useAlunos(classe?: string) {
  return useQuery({
    queryKey: ["alunos", classe ?? "all"],
    queryFn: async () => {
      let q = supabase.from("students").select("id,nome,genero,classe,turma,estado").is("deleted_at", null).order("nome");
      if (classe) q = q.eq("classe", classe);
      let { data, error } = await q;
      // Compatibilidade com bases onde a migração do Lixo ainda não foi aplicada.
      if (error) {
        let fallback = supabase.from("students").select("id,nome,genero,classe,turma,estado").order("nome");
        if (classe) fallback = fallback.eq("classe", classe);
        const result = await fallback;
        data = result.data;
        error = result.error;
      }
      if (error) throw error;
      const lista = (data ?? []) as Aluno[];
      return lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt"));
    },
  });
}

export type NotaRow = Nota & { id: string; student_id: number; subject_id: string };

export function useNotasClasse(classe: string) {
  return useQuery({
    // Versão nova da chave para descartar qualquer cache anterior que possa
    // conter apenas a primeira página de notas.
    queryKey: ["notas", classe, "completo-v2"],
    enabled: !!classe,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      // Também paginar os alunos: a API pode limitar qualquer SELECT,
      // não apenas a tabela grades.
      const alunosIds: number[] = [];
      const tamanhoPaginaAlunos = 500;
      for (let inicio = 0; ; inicio += tamanhoPaginaAlunos) {
        const { data: pagina, error } = await supabase
          .from("students")
          .select("id")
          .eq("classe", classe)
          .order("id", { ascending: true })
          .range(inicio, inicio + tamanhoPaginaAlunos - 1);
        if (error) throw error;
        const idsPagina = (pagina ?? []).map((a) => a.id);
        alunosIds.push(...idsPagina);
        if (idsPagina.length < tamanhoPaginaAlunos) break;
      }
      if (alunosIds.length === 0) return [] as NotaRow[];

      // Dividir os IDs em grupos pequenos para evitar URLs demasiado grandes
      // e paginar cada grupo até receber todos os registos.
      const todasNotas: NotaRow[] = [];
      const tamanhoGrupoAlunos = 100;
      const tamanhoPaginaNotas = 500;
      for (let grupoInicio = 0; grupoInicio < alunosIds.length; grupoInicio += tamanhoGrupoAlunos) {
        const grupoIds = alunosIds.slice(grupoInicio, grupoInicio + tamanhoGrupoAlunos);
        for (let inicio = 0; ; inicio += tamanhoPaginaNotas) {
          const { data: pagina, error } = await supabase
            .from("grades")
            .select("*")
            .in("student_id", grupoIds)
            .order("id", { ascending: true })
            .range(inicio, inicio + tamanhoPaginaNotas - 1);
          if (error) throw error;
          const notasPagina = (pagina ?? []) as NotaRow[];
          todasNotas.push(...notasPagina);
          if (notasPagina.length < tamanhoPaginaNotas) break;
        }
      }
      return todasNotas;
    },
  });
}

export type FaltaRow = { id: string; student_id: number; trimestre: number; faltas: number };

export function useFaltasClasse(classe: string) {
  return useQuery({
    queryKey: ["faltas", classe],
    enabled: !!classe,
    queryFn: async () => {
      const { data: alunos, error: e1 } = await supabase.from("students").select("id").eq("classe", classe);
      if (e1) throw e1;
      const ids = (alunos ?? []).map((a) => a.id);
      if (!ids.length) return [] as FaltaRow[];
      const { data, error } = await supabase.from("faltas_alunos").select("*").in("student_id", ids);
      if (error) throw error;
      return (data ?? []) as FaltaRow[];
    },
  });
}
