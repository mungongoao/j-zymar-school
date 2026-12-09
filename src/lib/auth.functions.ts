import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

function normalizarTelefone(valor: string) {
  const digits = valor.trim().replace(/\\D/g, "");
  if (valor.trim().startsWith("+")) return `+${digits}`;
  if (digits.startsWith("244")) return `+${digits}`;
  return digits.length === 9 ? `+244${digits}` : `+${digits}`;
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
    let query = profiles.select("id");

    if (isCode) {
      query = query.eq("account_code", identifier.toUpperCase());
    } else if (isEmail) {
      query = query.eq("email", identifier.toLowerCase());
    } else {
      const phone = normalizarTelefone(identifier);
      const digits = phone.replace(/\\D/g, "");
      const variants = [phone, digits, digits.startsWith("244") ? digits.slice(3) : digits];
      query = query.in("telefone", [...new Set(variants)]);
    }

    const { data: matches, error: profileError } = await query.limit(2);
    if (profileError || !matches || matches.length !== 1) {
      throw new Error(isPhone && matches && matches.length > 1
        ? "Este telefone está associado a mais de uma conta. Inicie sessão com o identificador único (ID-...)."
        : "Identificador ou palavra-passe incorrectos.");
    }

    const { data: userResult, error: userError } =
      await supabaseAdmin.auth.admin.getUserById(matches[0].id);
    const user = userResult?.user;
    if (userError || !user) throw new Error("Identificador ou palavra-passe incorrectos.");

    const credentials = user.phone
      ? { phone: user.phone, password: data.password }
      : user.email
        ? { email: user.email, password: data.password }
        : null;
    if (!credentials) throw new Error("Identificador ou palavra-passe incorrectos.");

    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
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
