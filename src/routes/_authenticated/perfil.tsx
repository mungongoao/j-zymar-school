import { createFileRoute } from "@tanstack/react-router";
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useMe } from "@/lib/dados";
import { supabase } from "@/integrations/supabase/client";
import { guardarMeuPerfil } from "@/lib/perfil.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageTitle } from "@/components/escola";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/perfil")({
  head: () => ({ meta: [{ title: "Meu Perfil" }, { name: "description", content: "Dados pessoais e acesso à conta." }] }),
  component: Perfil,
});

function Perfil() {
  const { data: me, isLoading } = useMe();
  const qc = useQueryClient();
  const profile = me?.profile as (Record<string, unknown> & { nome?: string; email?: string | null; telefone?: string | null; telefone_status?: string | null; genero?: string | null; account_code?: string }) | undefined;
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [genero, setGenero] = useState("");
  const [novaPalavraPasse, setNovaPalavraPasse] = useState("");
  const [confirmarPasse, setConfirmarPasse] = useState("");
  const [aGuardar, setAGuardar] = useState(false);
  const [mostrarNovaPasse, setMostrarNovaPasse] = useState(false);
  const [mostrarConfirmacao, setMostrarConfirmacao] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setNome(profile.nome ?? "");
    setTelefone(profile.telefone ?? "");
    setEmail(profile.email ?? "");
    setGenero(profile.genero ?? "");
  }, [me?.id, profile]);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (novaPalavraPasse && novaPalavraPasse !== confirmarPasse) {
      toast.error("As palavras-passe não coincidem.");
      return;
    }
    setAGuardar(true);
    try {
      const result = await guardarMeuPerfil({ data: { nome, telefone, email, novaPalavraPasse } });
      if (genero) {
        const { error: genderError } = await supabase.rpc("set_own_gender", { _genero: genero });
        if (genderError) throw genderError;
      }
      await qc.invalidateQueries({ queryKey: ["me"] });
      setNovaPalavraPasse("");
      setConfirmarPasse("");
      toast.success(`Perfil actualizado. O seu identificador é ${result.accountCode}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível actualizar o perfil.");
    } finally {
      setAGuardar(false);
    }
  }

  if (isLoading) return <p className="text-muted-foreground">A carregar perfil…</p>;
  if (!me?.profile) return <p>Não foi possível carregar os dados da conta.</p>;

  return (
    <div className="max-w-2xl space-y-6">
      <PageTitle title="Meu Perfil" />
      <Card>
        <CardHeader><CardTitle>Dados pessoais e identificador</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={guardar} className="space-y-4">
            <div><Label>Nome completo</Label><Input required minLength={3} maxLength={100} value={nome} onChange={(e) => setNome(e.target.value)} /></div>
            <div><Label>Telefone</Label><Input type="tel" required value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="+244 9XX XXX XXX" />
              <div className="mt-2 flex items-center gap-2 text-sm"><span className="text-muted-foreground">Validação:</span><Badge variant={profile.telefone_status === "VALIDADO" ? "default" : "secondary"}>{profile.telefone_status === "VALIDADO" ? "VALIDADO" : "PENDENTE"}</Badge></div>
              <p className="mt-1 text-xs text-muted-foreground">O número só fica activo para iniciar sessão depois de ser validado por um ADM autorizado.</p>
            </div>
            <div><Label>Email (opcional)</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div>
              <Label>Género</Label>
              <Select value={genero} onValueChange={setGenero}>
                <SelectTrigger><SelectValue placeholder="Seleccione o género" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="M">Masculino</SelectItem>
                  <SelectItem value="F">Feminino</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="rounded-md border bg-muted/40 p-3">
              <Label>Identificador único da conta</Label>
              <p className="mt-1 font-mono text-lg font-semibold">{profile?.account_code ?? "Disponível após a migração"}</p>
              <p className="mt-1 text-xs text-muted-foreground">Guarde este código. Pode utilizá-lo para iniciar sessão juntamente com a sua palavra-passe.</p>
            </div>
            <div className="border-t pt-4">
              <h3 className="mb-3 text-sm font-semibold">Alterar palavra-passe (opcional)</h3>
              <div className="space-y-3">
                <div><Label>Nova palavra-passe</Label><div className="relative"><Input type={mostrarNovaPasse ? "text" : "password"} minLength={8} autoComplete="new-password" value={novaPalavraPasse} onChange={(e) => setNovaPalavraPasse(e.target.value)} className="pr-12" /><Button type="button" size="icon" variant="ghost" className="absolute right-0 top-0" aria-label={mostrarNovaPasse ? "Ocultar palavra-passe" : "Mostrar palavra-passe"} onClick={() => setMostrarNovaPasse(!mostrarNovaPasse)}>{mostrarNovaPasse ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button></div></div>
                <div><Label>Confirmar nova palavra-passe</Label><div className="relative"><Input type={mostrarConfirmacao ? "text" : "password"} minLength={8} autoComplete="new-password" value={confirmarPasse} onChange={(e) => setConfirmarPasse(e.target.value)} className="pr-12" /><Button type="button" size="icon" variant="ghost" className="absolute right-0 top-0" aria-label={mostrarConfirmacao ? "Ocultar confirmação" : "Mostrar confirmação"} onClick={() => setMostrarConfirmacao(!mostrarConfirmacao)}>{mostrarConfirmacao ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button></div></div>
              </div>
            </div>
            <Button type="submit" disabled={aGuardar}>{aGuardar ? "A guardar…" : "Guardar alterações"}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
