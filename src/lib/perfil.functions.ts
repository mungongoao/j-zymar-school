import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const guardarMeuPerfil = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({
    nome: z.string().trim().min(3).max(100),
    telefone: z.string().trim().min(9).max(20),
    email: z.string().trim().email().max(255).or(z.literal("")),
    novaPalavraPasse: z.string().min(8).max(72).or(z.literal("")).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const raw = data.telefone.trim();
    const digits = raw.replace(/\D/g, "");
    const telefone = raw.startsWith("+") ? `+${digits}`
      : digits.startsWith("244") ? `+${digits}`
      : digits.length === 9 ? `+244${digits}` : `+${digits}`;
    if (!/^\+[1-9]\d{7,14}$/.test(telefone)) throw new Error("Número de telefone inválido.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const authChanges: { phone: string; phone_confirm: boolean; password?: string } = {
      phone: telefone,
      phone_confirm: true,
    };
    if (data.novaPalavraPasse) authChanges.password = data.novaPalavraPasse;

    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(context.userId, authChanges);
    if (authError) throw new Error(authError.message);

    const profiles = supabaseAdmin.from("profiles") as any;
    const { data: profile, error: profileError } = await profiles
      .update({
        nome: data.nome,
        telefone,
        email: data.email.trim().toLowerCase() || null,
      })
      .eq("id", context.userId)
      .select("account_code")
      .maybeSingle();
    if (profileError || !profile) throw new Error(profileError?.message || "Não foi possível actualizar o perfil.");

    return { ok: true, accountCode: profile.account_code as string };
  });
