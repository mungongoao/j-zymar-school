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
    // O telefone é guardado como contacto NÃO VERIFICADO. Nunca é associado
    // nem confirmado no Supabase Auth por esta operação de auto-serviço.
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
    if (duplicate) throw new Error("Este número já está associado a outra conta. Utilize outro número ou contacte o ADM.");

    const { error: profileError } = await profiles
      .update({
        nome: data.nome,
        telefone,
        email: data.email.trim().toLowerCase() || null,
      })
      .eq("id", context.userId);
    if (profileError) throw new Error(profileError.message);

    if (data.novaPalavraPasse) {
      const { error: passwordError } = await supabaseAdmin.auth.admin.updateUserById(
        context.userId,
        { password: data.novaPalavraPasse },
      );
      if (passwordError) {
        const { error: rollbackError } = await profiles
          .update({ nome: before.nome, telefone: before.telefone, email: before.email })
          .eq("id", context.userId);
        if (rollbackError) {
          throw new Error("Não foi possível actualizar a palavra-passe nem reverter o perfil. Contacte o ADM.");
        }
        throw new Error(passwordError.message);
      }
    }

    return {
      ok: true,
      accountCode: before.account_code as string,
      telefonePendenteValidacao: true,
    };
  });
