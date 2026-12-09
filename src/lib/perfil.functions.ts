import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

function normalizarTelefone(valor: string) {
  const digits = valor.trim().replace(/\\D/g, "");
  return digits.startsWith("244") ? digits.slice(3) : digits;
}

export const guardarMeuPerfil = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => z.object({
    nome: z.string().trim().min(3).max(100),
    telefone: z.string().trim().min(9).max(20),
    email: z.string().trim().email().max(255).or(z.literal("")),
    novaPalavraPasse: z.string().min(8).max(72).or(z.literal("")).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const raw = data.telefone.trim();
    const digits = raw.replace(/\\D/g, "");
    const telefone = raw.startsWith("+") ? `+${digits}`
      : digits.startsWith("244") ? `+${digits}`
      : digits.length === 9 ? `+244${digits}` : `+${digits}`;
    if (!/^\\+[1-9]\\d{7,14}$/.test(telefone)) throw new Error("Número de telefone inválido.");

    // A identidade vem exclusivamente do JWT validado pelo middleware.
    // O service role é usado apenas no servidor e a linha é sempre limitada ao próprio userId.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const profiles = supabaseAdmin.from("profiles") as any;
    const { data: before, error: readError } = await profiles
      .select("nome, telefone, email, account_code")
      .eq("id", context.userId).maybeSingle();
    if (readError || !before) throw new Error("Não foi possível carregar o perfil.");

    const { data: rows, error: phoneError } = await profiles
      .select("id, telefone").not("telefone", "is", null);
    if (phoneError) throw new Error("Não foi possível validar o telefone.");
    const wanted = normalizarTelefone(telefone);
    const duplicate = (rows ?? []).some((row: { id: string; telefone: string | null }) =>
      row.id !== context.userId && row.telefone && normalizarTelefone(row.telefone) === wanted
    );
    if (duplicate) throw new Error("Este número já está associado a outra conta. Confirme a titularidade ou utilize o identificador único.");

    const { error: profileError } = await profiles
      .update({
        nome: data.nome,
        telefone,
        email: data.email.trim().toLowerCase() || null,
      })
      .eq("id", context.userId);
    if (profileError) throw new Error(profileError.message);

    const authChanges: { phone: string; phone_confirm: boolean; password?: string } = {
      phone: telefone,
      phone_confirm: true,
    };
    if (data.novaPalavraPasse) authChanges.password = data.novaPalavraPasse;
    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(context.userId, authChanges);
    if (authError) {
      const { error: rollbackError } = await profiles
        .update({ nome: before.nome, telefone: before.telefone, email: before.email })
        .eq("id", context.userId);
      if (rollbackError) throw new Error("A autenticação recusou a alteração e não foi possível reverter os dados do perfil. Contacte o ADM.");
      throw new Error(authError.message);
    }

    return { ok: true, accountCode: before.account_code as string };
  });
