import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const entrarComCodigo = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({
    identifier: z.string().trim().regex(/^ID-[A-F0-9]{16}$/i),
    password: z.string().min(8).max(72),
  }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const profiles = supabaseAdmin.from("profiles") as any;
    const { data: profile, error: profileError } = await profiles.select("id")
      .eq("account_code", data.identifier.toUpperCase()).maybeSingle();
    if (profileError || !profile?.id) throw new Error("Identificador ou palavra-passe incorrectos.");
    const { data: userResult, error: userError } = await supabaseAdmin.auth.admin.getUserById(profile.id);
    const user = userResult?.user;
    if (userError || !user) throw new Error("Identificador ou palavra-passe incorrectos.");
    const credentials = user.phone
      ? { phone: user.phone, password: data.password }
      : user.email ? { email: user.email, password: data.password } : null;
    if (!credentials) throw new Error("Identificador ou palavra-passe incorrectos.");
    const { data: authResult, error: authError } = await supabaseAdmin.auth.signInWithPassword(credentials);
    if (authError || !authResult.session) throw new Error("Identificador ou palavra-passe incorrectos.");
    return { access_token: authResult.session.access_token, refresh_token: authResult.session.refresh_token };
  });
