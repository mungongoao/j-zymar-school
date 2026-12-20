import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { SiteFooter } from "@/components/site-footer";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [{ title: "Recuperação de conta" }, { name: "description", content: "Recuperação de palavra-passe por identificação e validação do ADM." }] }),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  useEffect(() => { navigate({ to: "/auth", replace: true }); }, [navigate]);
  return <main className="auth-page flex min-h-screen flex-col items-center justify-center px-4 py-8">
    <div className="w-full max-w-md rounded-md bg-card p-6 text-center">
      <h1 className="mb-3 text-xl font-semibold">Recuperação por ID</h1>
      <p className="text-sm text-muted-foreground">A recuperação por link de email foi desactivada. Solicite a recuperação com o seu ID e aguarde a confirmação do ADM.</p>
      <Button className="mt-4" onClick={() => navigate({ to: "/auth" })}>Voltar ao início de sessão</Button>
    </div>
    <SiteFooter />
  </main>;
}
