import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

function normalizarTelefone(valor: string) {
  const digits = valor.trim().replace(/\D/g, "");
  return digits.startsWith("244") ? digits.slice(3) : digits;
}

export const entrarComIdentificador = createServerFn({ method: "POST" })
  .validator((input) => z.object({
    identifier: z.string().trim().min(3).max(255),
    password: z.string().min(8).max(72),
  }).parse(input))
  .handler(async ({ data }) => {
    const identifier = data.identifier.trim();
    const isCode = /^ID-[A-F0-9]{12,16}$/i.test(identifier);
    const isEmail = identifier.includes("@");
    const isPhone = !isCode && !isEmail;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const profiles = supabaseAdmin.from("profiles") as any;
    let accountId: string | null = null;
    let profilePhone: string | null = null;
    let profilePhoneStatus: string | null = null;

    if (isPhone) {
      const wanted = normalizarTelefone(identifier);
      if (wanted.length < 9) {
        throw new Error("Identificador ou palavra-passe incorrectos.");
      }

      // Paginar para não ignorar contas além do limite padrão do PostgREST.
      const pageSize = 1000;
      let offset = 0;
      const matches: Array<{ id: string; telefone: string | null; telefone_status: string | null }> = [];
      while (true) {
        const { data: rows, error } = await profiles
          .select("id, telefone, telefone_status")
          .not("telefone", "is", null)
          .range(offset, offset + pageSize - 1);
        if (error) throw new Error("Não foi possível validar o telefone.");

        for (const row of rows ?? []) {
          if (row.telefone && normalizarTelefone(row.telefone) === wanted) {
            matches.push(row);
            if (matches.length > 1) break;
          }
        }
        if (matches.length > 1 || !rows || rows.length < pageSize) break;
        offset += pageSize;
      }

      if (matches.length > 1) {
        throw new Error("Este telefone está associado a mais de uma conta. Inicie sessão com o identificador único (ID-...).");
      }
      const match = matches[0];
      accountId = match?.id ?? null;
      profilePhone = match?.telefone ?? null;
      profilePhoneStatus = match?.telefone_status ?? null;
    } else {
      const query = isCode
        ? profiles.select("id, telefone, telefone_status").eq("account_code", identifier.toUpperCase())
        : profiles.select("id, telefone, telefone_status").ilike("email", identifier);
      const { data: matches, error } = await query.limit(2);
      if (error || !matches || matches.length !== 1) {
        throw new Error("Identificador ou palavra-passe incorrectos.");
      }
      const match = matches[0];
      if (!match) throw new Error("Identificador ou palavra-passe incorrectos.");
      accountId = match.id;
      profilePhone = match.telefone ?? null;
      profilePhoneStatus = match.telefone_status ?? null;
    }

    if (!accountId) throw new Error("Identificador ou palavra-passe incorrectos.");
    const { data: userResult, error: userError } =
      await supabaseAdmin.auth.admin.getUserById(accountId);
    const user = userResult?.user;
    if (userError || !user) throw new Error("Identificador ou palavra-passe incorrectos.");

    // O número é validado pelo ADM no perfil. Sem SMS, não exigimos
    // phone_confirmed_at do Supabase Auth para permitir o acesso por telefone.
    const phoneCanAuthenticate = !!profilePhone
      && profilePhoneStatus === "VALIDADO"
      && (!!user.email || (!!user.phone && !!user.phone_confirmed_at));

    if (isPhone && !phoneCanAuthenticate) {
      throw new Error("Telefone ainda não validado pelo ADM. Utilize o email ou o identificador ID-.");
    }

    // O identificador localiza a conta; a palavra-passe continua a ser verificada pelo Auth.
    // O email de contacto pode ser opcional e não existir em auth.users.
    // Nesses casos, o identificador (ID ou email de contacto) resolve a conta
    // e o Auth valida a palavra-passe pelo telefone já confirmado pelo ADM.
    const credentials = user.email
      ? { email: user.email, password: data.password }
      : user.phone && user.phone_confirmed_at
        ? { phone: user.phone, password: data.password }
        : null;
    if (!credentials) throw new Error("Esta conta não tem uma credencial de autenticação compatível.");

    const url = process.env["SUPABASE_URL"];
    const key = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] || process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("Configuração de autenticação indisponível.");
    const authClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data: authResult, error: authError } =
      await authClient.auth.signInWithPassword(credentials);
    if (authError || !authResult.session) {
      throw new Error("Identificador ou palavra-passe incorrectos.");
    }
    return {
      access_token: authResult.session.access_token,
      refresh_token: authResult.session.refresh_token,
    };
  });


// Cria contas por telefone sem activar o fornecedor de SMS do Supabase.
// O email técnico existe apenas em auth.users e nunca é devolvido nem mostrado
// ao utilizador. O email pessoal permanece opcional no perfil.
export const registarContaComTelefone = createServerFn({ method: "POST" })
  .validator((input) => z.object({
    nome: z.string().trim().min(3).max(100),
    email: z.string().trim().email().max(255).or(z.literal("")),
    telefone: z.string().trim().min(9).max(20),
    password: z.string().min(8).max(72),
    cargo: z.string().trim().min(1).max(40),
    genero: z.enum(["M", "F"]),
  }).parse(input))
  .handler(async ({ data }) => {
    const digits = data.telefone.replace(/\D/g, "");
    const telefone = digits.startsWith("244") ? "+" + digits
      : digits.length === 9 ? "+244" + digits : "+" + digits;
    if (!/^\+2449\d{8}$/.test(telefone)) {
      throw new Error("Introduza um número de telefone angolano válido.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const profiles = supabaseAdmin.from("profiles") as any;
    const wantedPhone = digits.startsWith("244") ? digits.slice(3) : digits;

    // Verifica duplicados em todos os perfis, sem depender do limite padrão de linhas.
    const pageSize = 500;
    let offset = 0;
    while (true) {
      const { data: rows, error } = await profiles
        .select("id,telefone")
        .not("telefone", "is", null)
        .range(offset, offset + pageSize - 1);
      if (error) throw new Error("Não foi possível verificar o número de telefone.");
      const duplicate = (rows ?? []).some((row: { telefone: string | null }) => {
        if (!row.telefone) return false;
        const existingDigits = row.telefone.replace(/\D/g, "");
        return (existingDigits.startsWith("244") ? existingDigits.slice(3) : existingDigits) === wantedPhone;
      });
      if (duplicate) throw new Error("Este número já está associado a uma conta. Utilize outro número ou contacte o ADM.");
      if (!rows || rows.length < pageSize) break;
      offset += pageSize;
    }

    const emailContacto = data.email.trim().toLowerCase();
    if (emailContacto) {
      const { data: existingEmails, error: emailError } = await profiles
        .select("id")
        .ilike("email", emailContacto)
        .limit(1);
      if (emailError) throw new Error("Não foi possível verificar o email.");
      if (existingEmails?.length) throw new Error("Este email já está associado a uma conta.");
    }

    const emailInterno = "conta-" + crypto.randomUUID() + "@accounts.internal.invalid";
    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: emailInterno,
      password: data.password,
      email_confirm: true,
      user_metadata: {
        nome: data.nome.trim(),
        cargo: data.cargo,
        cargo_pretendido: data.cargo,
        genero: data.genero,
        telefone,
        email_contacto: emailContacto || null,
      },
    });

    if (createError || !created.user) {
      const detail = createError?.message ?? "";
      if (/duplicate|unique|already.*(registered|exists)/i.test(detail)) {
        throw new Error("Este número ou email já está associado a uma conta.");
      }
      console.error("[registo] Falha ao criar conta:", { code: createError?.code, message: detail });
      throw new Error("Não foi possível criar a conta. Verifique os dados e tente novamente.");
    }

    const userId = created.user.id;
    const { data: profile, error: profileError } = await profiles
      .select("id,account_code")
      .eq("id", userId)
      .maybeSingle();

    if (profileError || !profile) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      console.error("[registo] Perfil não criado pelo trigger:", profileError?.message);
      throw new Error("Não foi possível concluir o registo. Tente novamente ou contacte o ADM.");
    }

    const { error: genderError } = await profiles
      .update({ genero: data.genero })
      .eq("id", userId);
    if (genderError) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      console.error("[registo] Falha ao guardar género:", genderError.message);
      throw new Error("Não foi possível concluir o registo. Tente novamente.");
    }

    return { accountCode: profile.account_code as string };
  });
