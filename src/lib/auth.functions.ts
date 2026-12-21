import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
    const isCode = /^ID-/i.test(identifier);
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
      accountId = matches.length === 1 ? matches[0].id : null;
      profilePhone = matches.length === 1 ? matches[0].telefone : null;
      profilePhoneStatus = matches.length === 1 ? matches[0].telefone_status : null;
    } else {
      const query = isCode
        ? profiles.select("id, telefone, telefone_status").eq("account_code", identifier.toUpperCase())
        : profiles.select("id, telefone, telefone_status").ilike("email", identifier);
      const { data: matches, error } = await query.limit(2);
      if (error) {
        console.error("[auth-login] Falha ao localizar identificador:", { code: error.code, message: error.message });
        throw new Error("Identificador ou palavra-passe incorrectos.");
      }
      if (!matches || matches.length !== 1) {
        console.warn("[auth-login] Identificador sem correspondência única.");
        throw new Error("Identificador ou palavra-passe incorrectos.");
      }
      accountId = matches[0].id;
      profilePhone = matches[0].telefone ?? null;
      profilePhoneStatus = matches[0].telefone_status ?? null;
    }

    if (!accountId) throw new Error("Identificador ou palavra-passe incorrectos.");
    const { data: userResult, error: userError } =
      await supabaseAdmin.auth.admin.getUserById(accountId);
    const user = userResult?.user;
    if (userError || !user) {
      console.error("[auth-login] Conta Auth não localizada para o perfil:", { code: userError?.code, message: userError?.message });
      throw new Error("Identificador ou palavra-passe incorrectos.");
    }

    // O número é validado pelo ADM no perfil. Sem SMS, não exigimos
    // phone_confirmed_at do Supabase Auth para permitir o acesso por telefone.
    const emailCanAuthenticate = !!user.email && !!user.email_confirmed_at;
    const phoneCanAuthenticate = !!profilePhone
      && profilePhoneStatus === "VALIDADO"
      && !!user.phone
      && !!user.phone_confirmed_at;

    if (isPhone && !phoneCanAuthenticate) {
      throw new Error("Telefone ainda não validado pelo ADM. Utilize o email ou o identificador ID-.");
    }

    // Só usar email quando estiver confirmado. Caso contrário, recorrer
    // ao telefone confirmado no Auth e validado pelo ADM no perfil.
    const credentials = emailCanAuthenticate
      ? { email: user.email!, password: data.password }
      : phoneCanAuthenticate
        ? { phone: user.phone!, password: data.password }
        : null;
    if (!credentials) {
      console.error("[auth-login] Conta sem credencial compatível:", {
        hasEmail: !!user.email,
        emailConfirmed: !!user.email_confirmed_at,
        hasPhone: !!user.phone,
        phoneConfirmed: !!user.phone_confirmed_at,
        profilePhoneValidated: profilePhoneStatus === "VALIDADO",
        isCode,
      });
      throw new Error("Esta conta não tem email confirmado nem telefone validado para autenticação.");
    }

    const url = import.meta.env["VITE_SUPABASE_URL"] || process.env["SUPABASE_URL"];
    const key = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] || process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("Configuração de autenticação indisponível.");
    const authClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data: authResult, error: authError } =
      await authClient.auth.signInWithPassword(credentials);
    if (authError || !authResult.session) {
      // Nunca registar a palavra-passe nem o email interno da conta.
      console.error("[auth-login] Auth rejeitou as credenciais:", {
        code: authError?.code,
        message: authError?.message,
        status: authError?.status,
        hasEmailCredential: "email" in credentials,
        hasPhoneCredential: "phone" in credentials,
        isCode,
      });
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


// Recuperação de palavra-passe: pedido público identificado pelo código único.
export const solicitarRecuperacaoPalavraPasse = createServerFn({ method: "POST" })
  .validator((input) => z.object({ accountCode: z.string().trim().min(5).max(40) }).parse(input))
  .handler(async ({ data }) => {
    const code = data.accountCode.trim().toUpperCase();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await supabaseAdmin.from("profiles")
      .select("id,account_code").eq("account_code", code).is("deleted_at", null).maybeSingle();
    // Resposta genérica para não revelar se o ID existe.
    if (!profile) return { ok: true };
    const { data: pending } = await supabaseAdmin.from("password_recovery_requests")
      .select("id").eq("user_id", profile.id).eq("status", "PENDENTE").limit(1);
    if (!pending?.length) {
      const { error } = await supabaseAdmin.from("password_recovery_requests")
        .insert({ user_id: profile.id });
      if (error) throw new Error("Não foi possível registar o pedido. Tente novamente.");
    }
    return { ok: true };
  });

// Só o ADM autenticado pode consultar e aprovar pedidos.
export const aprovarRecuperacaoPalavraPasse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ requestId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId, _role: "admin",
    });
    if (!isAdmin) throw new Error("Apenas o ADM pode aprovar recuperações.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: request, error: readError } = await supabaseAdmin
      .from("password_recovery_requests").select("id,user_id,status")
      .eq("id", data.requestId).maybeSingle();
    if (readError || !request || request.status !== "PENDENTE")
      throw new Error("Este pedido já foi tratado ou não existe.");
    const temporaryPassword = "Zy!" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
    const { error: passwordError } = await supabaseAdmin.auth.admin.updateUserById(
      request.user_id, { password: temporaryPassword },
    );
    if (passwordError) throw new Error("Não foi possível gerar a palavra-passe temporária.");
    const { error: profileError } = await supabaseAdmin.from("profiles")
      .update({ must_change_password: true }).eq("id", request.user_id);
    if (profileError) throw new Error("A palavra-passe foi alterada, mas não foi possível marcar a troca obrigatória. Contacte o suporte.");
    const { error: updateError } = await supabaseAdmin.from("password_recovery_requests")
      .update({ status: "CONCLUIDO", reviewed_at: new Date().toISOString(), reviewed_by: context.userId })
      .eq("id", request.id).eq("status", "PENDENTE");
    if (updateError) throw new Error("A palavra-passe foi gerada, mas não foi possível fechar o pedido.");
    return { temporaryPassword };
  });

export const rejeitarRecuperacaoPalavraPasse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ requestId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId, _role: "admin",
    });
    if (!isAdmin) throw new Error("Apenas o ADM pode rejeitar recuperações.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("password_recovery_requests")
      .update({ status: "REJEITADO", reviewed_at: new Date().toISOString(), reviewed_by: context.userId })
      .eq("id", data.requestId).eq("status", "PENDENTE");
    if (error) throw new Error(error.message);
    return { ok: true };
  });
