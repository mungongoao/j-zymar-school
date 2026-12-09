import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

function normalizarTelefone(valor: string) {
  const digits = valor.trim().replace(/\\D/g, "");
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

    if (isPhone) {
      const wanted = normalizarTelefone(identifier);
      const { data: rows, error } = await profiles.select("id, telefone").not("telefone", "is", null);
      if (error) throw new Error("Não foi possível validar o telefone.");
      const matches = (rows ?? []).filter((row: { id: string; telefone: string | null }) =>
        row.telefone && normalizarTelefone(row.telefone) === wanted
      );
      if (matches.length > 1) {
        throw new Error("Este telefone está associado a mais de uma conta. Inicie sessão com o identificador único (ID-...).");
      }
      accountId = matches.length === 1 ? matches[0].id : null;
    } else {
      const query = isCode
        ? profiles.select("id").eq("account_code", identifier.toUpperCase())
        : profiles.select("id").eq("email", identifier.toLowerCase());
      const { data: matches, error } = await query.limit(2);
      if (error || !matches || matches.length !== 1) {
        throw new Error("Identificador ou palavra-passe incorrectos.");
      }
      accountId = matches[0].id;
    }

    if (!accountId) throw new Error("Identificador ou palavra-passe incorrectos.");
    const { data: userResult, error: userError } =
      await supabaseAdmin.auth.admin.getUserById(accountId);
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
