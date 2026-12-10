import { createFileRoute } from "@tanstack/react-router";
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { SiteFooter } from "@/components/site-footer";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [{ title: "Nova Palavra-passe — J. ZYMAR" }, { name: "description", content: "Recuperação segura da conta J. ZYMAR." }, { property: "og:title", content: "Nova Palavra-passe — J. ZYMAR" }, { property: "og:description", content: "Recuperação segura da conta J. ZYMAR." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: ResetPassword,
});

function ResetPassword() {
  const [valid, setValid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mostrarNovaPasse, setMostrarNovaPasse] = useState(false);
  const [mostrarConfirmacao, setMostrarConfirmacao] = useState(false);

  useEffect(() => {
    let active = true;

    // Só permite alterar a palavra-passe com uma sessão real de recuperação.
    const validateRecoverySession = async () => {
      const [sessionResult, userResult] = await Promise.all([
        supabase.auth.getSession(),
        supabase.auth.getUser(),
      ]);
      if (
        active &&
        !sessionResult.error &&
        !userResult.error &&
        sessionResult.data.session &&
        userResult.data.user
      ) {
        setValid(true);
      }
    };

    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        void validateRecoverySession();
      }
    });

    const hash = new URLSearchParams(window.location.hash.slice(1));
    if (
      hash.get("type") === "recovery" ||
      hash.has("access_token") ||
      new URLSearchParams(window.location.search).has("code")
    ) {
      void validateRecoverySession();
    }

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valid || busy) return;

    // Lê os valores directamente do formulário, sem depender do estado React
    // nem alterar espaços ou caracteres da palavra-passe.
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
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const { data: userData, error: userError } = await supabase.auth.getUser();

      if (sessionError || userError || !sessionData.session || !userData.user) {
        setValid(false);
        throw new Error("A sessão de recuperação expirou. Solicite um novo link.");
      }

      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw new Error("Não foi possível actualizar a palavra-passe. Verifique se o link ainda é válido e tente novamente.");

      await supabase.auth.signOut();
      toast.success("Palavra-passe actualizada. Inicie sessão com a nova palavra-passe.");
      window.location.assign("/auth");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível recuperar a conta.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page flex min-h-screen flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md rounded-md bg-card p-6">
        <h1 className="mb-5 text-2xl text-primary">Nova Palavra-passe</h1>
        {valid ? (
          <form onSubmit={save} className="space-y-4">
            <div>
              <Label htmlFor="new-password">Nova palavra-passe</Label>
              <div className="relative"><Input id="new-password" name="new-password" type={mostrarNovaPasse ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={72} className="pr-12" /><Button type="button" size="icon" variant="ghost" className="absolute right-0 top-0" aria-label={mostrarNovaPasse ? "Ocultar palavra-passe" : "Mostrar palavra-passe"} onClick={() => setMostrarNovaPasse(!mostrarNovaPasse)}>{mostrarNovaPasse ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button></div>
            </div>
            <div>
              <Label htmlFor="confirm-password">Confirmar palavra-passe</Label>
              <div className="relative"><Input id="confirm-password" name="confirm-password" type={mostrarConfirmacao ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={72} className="pr-12" /><Button type="button" size="icon" variant="ghost" className="absolute right-0 top-0" aria-label={mostrarConfirmacao ? "Ocultar confirmação" : "Mostrar confirmação"} onClick={() => setMostrarConfirmacao(!mostrarConfirmacao)}>{mostrarConfirmacao ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button></div>
            </div>
            <Button type="submit" disabled={busy}>{busy ? "A actualizar..." : "Definir palavra-passe"}</Button>
          </form>
        ) : (
          <p className="text-muted-foreground">Abra o link de recuperação recebido no seu email. Se o link expirou, solicite uma nova recuperação.</p>
        )}
      </div>
      <SiteFooter />
    </main>
  );
}
