import { supabase } from "@/integrations/supabase/client";
import { saveOfflineSnapshot, requestOfflineStoragePersistence } from "@/lib/offline-storage";

type Papel = "admin" | "pedagogico" | "professor" | "coordenador" | "encarregado";

type OfflineIdentity = {
  id: string;
  papeis: Papel[];
  profile: { nome?: string; genero?: string | null; cargo_pretendido?: string; status?: string } | null;
};

/**
 * Descarrega apenas dados que o utilizador consegue ler através da sessão
 * autenticada e das políticas RLS existentes. Não usa service_role nem
 * contorna permissões. Cada conjunto é guardado separado por utilizador.
 *
 * A sincronização é apenas de leitura nesta fase; não envia alterações locais.
 */
export async function bootstrapOfflineData(identity: OfflineIdentity): Promise<{
  students: number;
  subjects: number;
  grades: number;
}> {
  if (!identity.id || !identity.papeis.length) {
    throw new Error("Não foi possível confirmar o perfil para preparar o modo offline.");
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user || auth.user.id !== identity.id) {
    throw new Error("A sessão não corresponde ao utilizador activo.");
  }

  const safeProfile = identity.profile
    ? {
        nome: identity.profile.nome ?? "",
        genero: identity.profile.genero ?? null,
        cargo_pretendido: identity.profile.cargo_pretendido ?? "",
        status: identity.profile.status ?? "",
      }
    : null;

  const isStaff = identity.papeis.includes("admin") || identity.papeis.includes("pedagogico");
  const isCoordinator = identity.papeis.includes("coordenador");
  const isTeacher = identity.papeis.includes("professor");
  const isGuardian = identity.papeis.includes("encarregado");

  let assignments: Array<{ subject_id: string; turmas: string[] }> = [];
  if (isTeacher && !isStaff && !isCoordinator) {
    const { data, error } = await supabase
      .from("teacher_assignments")
      .select("subject_id,turmas")
      .eq("user_id", identity.id);
    if (error) throw error;
    assignments = data ?? [];
  }

  let guardianStudentIds: number[] = [];
  if (isGuardian) {
    const { data, error } = await supabase
      .from("guardian_students")
      .select("student_id")
      .eq("guardian_id", identity.id);
    if (error) throw error;
    guardianStudentIds = (data ?? []).map((row) => row.student_id);
  }

  // Todas as consultas passam pela sessão normal e pelas políticas RLS.
  // Para professores, limitar explicitamente às disciplinas/turmas atribuídas.
  let subjectQuery = supabase.from("subjects").select("id,classe,nome,extra,ordem");
  if (isTeacher && !isStaff && !isCoordinator) {
    const ids = [...new Set(assignments.map((item) => item.subject_id))];
    if (!ids.length) {
      await saveOfflineSnapshot(identity.id, "identity", {
        id: identity.id, papeis: identity.papeis, profile: safeProfile,
      });
      await saveOfflineSnapshot(identity.id, "assignments", assignments);
      await saveOfflineSnapshot(identity.id, "subjects", []);
      await saveOfflineSnapshot(identity.id, "students", []);
      await saveOfflineSnapshot(identity.id, "grades", []);
      await requestOfflineStoragePersistence();
      return { students: 0, subjects: 0, grades: 0 };
    }
    subjectQuery = subjectQuery.in("id", ids);
  }
  const { data: subjects, error: subjectsError } = await subjectQuery;
  if (subjectsError) throw subjectsError;
  const subjectRows = subjects ?? [];
  const subjectIds = subjectRows.map((row) => row.id);

  let studentRows: Array<{
    id: number; nome: string; genero: string; classe: string; turma: string;
    estado: string; idade?: number | null;
  }> = [];

  if (isGuardian) {
    if (guardianStudentIds.length) {
      for (let i = 0; i < guardianStudentIds.length; i += 100) {
        const ids = guardianStudentIds.slice(i, i + 100);
        const { data, error } = await supabase
          .from("students")
          .select("id,nome,genero,classe,turma,estado,idade")
          .in("id", ids)
          .is("deleted_at", null);
        if (error) throw error;
        studentRows.push(...(data ?? []));
      }
    }
  } else {
    if (isTeacher && !isStaff && !isCoordinator) {
      // Aplicar as atribuições na própria consulta, sem descarregar alunos
      // de outras turmas para os filtrar apenas no dispositivo.
      const seen = new Set<number>();
      for (const assignment of assignments) {
        const subject = subjectRows.find((row) => row.id === assignment.subject_id);
        if (!subject) continue;
        let query = supabase
          .from("students")
          .select("id,nome,genero,classe,turma,estado,idade")
          .eq("classe", subject.classe)
          .is("deleted_at", null);
        if (assignment.turmas?.length) query = query.in("turma", assignment.turmas);
        const { data, error } = await query.order("nome");
        if (error) throw error;
        for (const student of data ?? []) {
          if (!seen.has(student.id)) {
            seen.add(student.id);
            studentRows.push(student);
          }
        }
      }
    } else {
      const { data, error } = await supabase
        .from("students")
        .select("id,nome,genero,classe,turma,estado,idade")
        .is("deleted_at", null)
        .order("nome");
      if (error) throw error;
      studentRows = data ?? [];
    }
  }

  const studentIds = studentRows.map((student) => student.id);
  const gradeRows: Array<Record<string, unknown>> = [];
  if (studentIds.length && subjectIds.length && !isGuardian) {
    for (let i = 0; i < studentIds.length; i += 100) {
      const ids = studentIds.slice(i, i + 100);
      const { data, error } = await supabase
        .from("grades")
        .select("*")
        .in("student_id", ids)
        .in("subject_id", subjectIds);
      if (error) throw error;
      gradeRows.push(...(data ?? []));
    }
  } else if (isGuardian && studentIds.length) {
    // RLS limita as notas aos educandos associados ao encarregado.
    for (let i = 0; i < studentIds.length; i += 100) {
      const ids = studentIds.slice(i, i + 100);
      const { data, error } = await supabase
        .from("grades")
        .select("*")
        .in("student_id", ids);
      if (error) throw error;
      gradeRows.push(...(data ?? []));
    }
  }

  const approved = safeProfile?.status === "APROVADO";
  await saveOfflineSnapshot(identity.id, "identity", {
    id: identity.id,
    papeis: identity.papeis,
    profile: safeProfile,
    approved,
    offlineLeaseExpiresAt: approved ? Date.now() + 72 * 60 * 60 * 1000 : 0,
  });
  await saveOfflineSnapshot(identity.id, "assignments", assignments);
  await saveOfflineSnapshot(identity.id, "subjects", subjectRows);
  await saveOfflineSnapshot(identity.id, "students", studentRows);
  await saveOfflineSnapshot(identity.id, "grades", gradeRows);
  await requestOfflineStoragePersistence();

  return {
    students: studentRows.length,
    subjects: subjectRows.length,
    grades: gradeRows.length,
  };
}
