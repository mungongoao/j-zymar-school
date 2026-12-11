import { createFileRoute } from "@tanstack/react-router";
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { concluirAlteracaoObrigatoria } from "@/lib/password-recovery.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { SiteFooter } from "@/components/site-footer";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [{ title: "Definir Nova Palavra-passe" }, { name: "description", content: "Alteração obrigatória da palavra-passe temporária." }] }),
  component: ResetPassword,
});

function ResetPassword() {
  const [valid, setValid] = useState(false);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mostrarNovaPasse, setMostrarNovaPasse] = useState(false);
  const [mostrarConfirmacao, setMostrarConfirmacao] = useState(false);

  useEffect(() => {
    let active = true;
    const check = async () => {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        if (active) setChecking(false);
        return;
      }
      const { data: profile, error } = await (supabase.from("profiles") as any)
        .select("must_change_password")
        .eq("id", userData.user.id)
        .maybeSingle();
      if (active) {
        setValid(!error && profile?.must_change_password === true);
        setChecking(false);
      }
    };
    void check();
    return () => { active = false; };
  }, []);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valid || busy) return;
    const formData = new FormData(e.currentTarget);
    const password = String(formData.get("new-password") ?? "");
    const confirmation = String(formData.get("confirm-password") ?? "");
    if (password.length < 8 || password.length > 72) {
      toast.error("A palavra-passe deve ter entre 8 e 72 caracteres.");
      return;
    }
    if (password !== confirmation) {
      toast.error("As palavras-passe não coincidem.");
      return;
    }
    setBusy(true);
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw new Error("A sessão expirou. Inicie sessão novamente com a palavra-passe temporária.");
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw new Error("Não foi possível actualizar a palavra-passe. Tente novamente.");
      await concluirAlteracaoObrigatoria({});
      await supabase.auth.signOut();
      toast.success("Palavra-passe definida com sucesso. Inicie sessão novamente.");
      window.location.assign("/auth");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível alterar a palavra-passe.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page flex min-h-screen flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md rounded-md bg-card p-6">
        <h1 className="mb-3 text-2xl text-primary">Definir Nova Palavra-passe</h1>
        {checking ? <p className="text-muted-foreground">A verificar a conta…</p> : valid ? (
          <>
            <p className="mb-5 text-sm text-muted-foreground">Por segurança, substitua agora a palavra-passe temporária fornecida pelo ADM. Esta etapa é obrigatória antes de utilizar o sistema.</p>
            <form onSubmit={save} className="space-y-4">
              <div>
                <Label htmlFor="new-password">Nova palavra-passe</Label>
                <div className="relative"><Input id="new-password" name="new-password" type={mostrarNovaPasse ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={72} className="pr-12" /><Button type="button" size="icon" variant="ghost" className="absolute right-0 top-0" aria-label={mostrarNovaPasse ? "Ocultar palavra-passe" : "Mostrar palavra-passe"} onClick={() => setMostrarNovaPasse(!mostrarNovaPasse)}>{mostrarNovaPasse ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button></div>
              </div>
              <div>
                <Label htmlFor="confirm-password">Confirmar nova palavra-passe</Label>
                <div className="relative"><Input id="confirm-password" name="confirm-password" type={mostrarConfirmacao ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={72} className="pr-12" /><Button type="button" size="icon" variant="ghost" className="absolute right-0 top-0" aria-label={mostrarConfirmacao ? "Ocultar confirmação" : "Mostrar confirmação"} onClick={() => setMostrarConfirmacao(!mostrarConfirmacao)}>{mostrarConfirmacao ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button></div>
              </div>
              <Button type="submit" className="w-full" disabled={busy}>{busy ? "A actualizar…" : "Definir nova palavra-passe"}</Button>
            </form>
          </>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">Esta página só pode ser utilizada depois de o ADM aprovar um pedido de recuperação e fornecer uma palavra-passe temporária.</p>
            <Button variant="outline" className="w-full" onClick={() => window.location.assign("/auth")}>Voltar ao início de sessão</Button>
          </div>
        )}
      </div>
      <SiteFooter />
    </main>
  );
}
