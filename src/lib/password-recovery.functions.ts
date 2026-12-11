import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

function normalizarTelefone(valor: string) {
  const digits = valor.trim().replace(/\\D/g, "");
  return digits.startsWith("244") ? digits.slice(3) : digits;
}

async function localizarConta(identifier: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const profiles = supabaseAdmin.from("profiles") as any;
  if (/^ID-[A-F0-9]{12,16}$/i.test(identifier)) {
    const { data, error } = await profiles
      .select("id,account_code,telefone,nome,status,deleted_at")
      .eq("account_code", identifier.toUpperCase())
      .limit(2);
    if (error || !data || data.length !== 1) return null;
    return data[0];
  }

  const wanted = normalizarTelefone(identifier);
  if (wanted.length < 9) return null;
  const matches: any[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await profiles
      .select("id,account_code,telefone,nome,status,deleted_at")
      .not("telefone", "is", null)
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error("Não foi possível registar o pedido.");
    for (const row of data ?? []) {
      if (row.telefone && normalizarTelefone(row.telefone) === wanted) {
        matches.push(row);
        if (matches.length > 1) break;
      }
    }
    if (matches.length > 1 || !data || data.length < pageSize) break;
  }
  return matches.length === 1 ? matches[0] : null;
}

async function exigirAdm(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error || data !== true) throw new Error("Apenas o ADM pode gerir pedidos de recuperação.");
}

export const solicitarRecuperacaoAssistida = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({
    identifier: z.string().trim().min(3).max(255),
  }).parse(input))
  .handler(async ({ data }) => {
    const conta = await localizarConta(data.identifier);
    // Resposta genérica: não revela se o ID/telefone existe.
    if (!conta || conta.deleted_at) return { ok: true };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pendente, error: lookupError } = await supabaseAdmin
      .from("password_recovery_requests")
      .select("id")
      .eq("user_id", conta.id)
      .eq("status", "PENDENTE")
      .maybeSingle();
    if (lookupError) throw new Error("Não foi possível registar o pedido.");
    if (!pendente) {
      const { error } = await supabaseAdmin
        .from("password_recovery_requests")
        .insert({ user_id: conta.id });
      if (error && error.code !== "23505") throw new Error("Não foi possível registar o pedido.");
    }
    return { ok: true };
  });

export const listarPedidosRecuperacao = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirAdm(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pedidos, error } = await supabaseAdmin
      .from("password_recovery_requests")
      .select("id,user_id,status,created_at")
      .eq("status", "PENDENTE")
      .order("created_at", { ascending: true });
    if (error) throw new Error("Não foi possível carregar os pedidos.");
    const ids = (pedidos ?? []).map((p) => p.user_id);
    if (!ids.length) return [];
    const { data: perfis, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("id,nome,telefone,account_code,status")
      .in("id", ids);
    if (profileError) throw new Error("Não foi possível carregar os dados dos pedidos.");
    const porId = new Map((perfis ?? []).map((p) => [p.id, p]));
    return (pedidos ?? []).map((p) => ({ ...p, profile: porId.get(p.user_id) ?? null }));
  });

export const aprovarRecuperacaoAssistida = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ requestId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await exigirAdm(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pedido, error: requestError } = await supabaseAdmin
      .from("password_recovery_requests")
      .select("id,user_id,status")
      .eq("id", data.requestId)
      .eq("status", "PENDENTE")
      .maybeSingle();
    if (requestError || !pedido) throw new Error("Este pedido já foi tratado ou não existe.");

    const temporaryPassword = `Tmp-${crypto.randomUUID().replace(/-/g, "")}-A9!`;
    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({ must_change_password: true })
      .eq("id", pedido.user_id);
    if (profileError) throw new Error("Não foi possível preparar a conta para recuperação.");

    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(
      pedido.user_id,
      { password: temporaryPassword },
    );
    if (authError) {
      await supabaseAdmin.from("profiles").update({ must_change_password: false }).eq("id", pedido.user_id);
      throw new Error("Não foi possível gerar a palavra-passe temporária.");
    }

    const { error: finishError } = await supabaseAdmin
      .from("password_recovery_requests")
      .update({ status: "CONCLUIDO", handled_at: new Date().toISOString(), handled_by: context.userId })
      .eq("id", pedido.id)
      .eq("status", "PENDENTE");
    if (finishError) {
      throw new Error("A palavra-passe foi redefinida, mas não foi possível concluir o registo. Contacte o suporte técnico.");
    }
    // A palavra-passe temporária só é devolvida nesta resposta e não é armazenada.
    return { temporaryPassword };
  });

export const rejeitarRecuperacaoAssistida = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ requestId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await exigirAdm(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pedido, error } = await supabaseAdmin
      .from("password_recovery_requests")
      .update({ status: "REJEITADO", handled_at: new Date().toISOString(), handled_by: context.userId })
      .eq("id", data.requestId)
      .eq("status", "PENDENTE")
      .select("id")
      .maybeSingle();
    if (error || !pedido) throw new Error("Este pedido já foi tratado ou não existe.");
    return { ok: true };
  });

export const concluirAlteracaoObrigatoria = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ must_change_password: false })
      .eq("id", context.userId);
    if (error) throw new Error("A palavra-passe foi alterada, mas não foi possível concluir a activação da conta.");
    return { ok: true };
  });
