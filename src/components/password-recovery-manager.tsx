import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { aprovarRecuperacaoPalavraPasse, rejeitarRecuperacaoPalavraPasse } from "@/lib/auth.functions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export function PasswordRecoveryManager() {
  const qc = useQueryClient();
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const { data: requests = [], isLoading } = useQuery({
    queryKey: ["password-recovery-requests"],
    queryFn: async () => {
      const { data, error } = await supabase.from("password_recovery_requests")
        .select("id,user_id,status,requested_at").eq("status", "PENDENTE")
        .order("requested_at", { ascending: true });
      if (error) throw error;
      const ids = [...new Set((data ?? []).map((r) => r.user_id))];
      if (!ids.length) return [];
      const { data: profiles, error: profileError } = await supabase.from("profiles")
        .select("id,nome,account_code").in("id", ids);
      if (profileError) throw profileError;
      return (data ?? []).map((r) => ({ ...r, profile: profiles?.find((p) => p.id === r.user_id) }));
    },
    refetchInterval: 15000,
  });
  async function approve(id: string) {
    try {
      const result = await aprovarRecuperacaoPalavraPasse({ data: { requestId: id } });
      setTemporaryPassword(result.temporaryPassword);
      await qc.invalidateQueries({ queryKey: ["password-recovery-requests"] });
      toast.success("Recuperação aprovada. Entregue a palavra-passe temporária ao titular após confirmar a identidade.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível aprovar."); }
  }
  async function reject(id: string) {
    try {
      await rejeitarRecuperacaoPalavraPasse({ data: { requestId: id } });
      await qc.invalidateQueries({ queryKey: ["password-recovery-requests"] });
      toast.success("Pedido rejeitado.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível rejeitar."); }
  }
  return <Card className="mb-6">
    <CardHeader><CardTitle>Pedidos de recuperação de palavra-passe</CardTitle></CardHeader>
    <CardContent className="space-y-3">
      {temporaryPassword && <div className="rounded-md border bg-muted p-3">
        <p className="text-sm font-semibold">Palavra-passe temporária — mostrar apenas ao titular</p>
        <p className="my-2 select-all font-mono text-lg">{temporaryPassword}</p>
        <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(temporaryPassword); toast.success("Copiada."); }}>Copiar</Button>
        <Button size="sm" variant="ghost" onClick={() => setTemporaryPassword(null)}>Fechar</Button>
        <p className="mt-2 text-xs text-muted-foreground">Esta palavra-passe só é apresentada agora. O utilizador deverá alterá-la no perfil após iniciar sessão.</p>
      </div>}
      {isLoading && <p className="text-sm text-muted-foreground">A carregar pedidos…</p>}
      {!isLoading && requests.length === 0 && <p className="text-sm text-muted-foreground">Não existem pedidos pendentes.</p>}
      {requests.map((r) => <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
        <div><p className="font-medium">{r.profile?.nome ?? "Utilizador"}</p>
          <p className="font-mono text-sm">{r.profile?.account_code ?? "ID indisponível"}</p>
          <p className="text-xs text-muted-foreground">{new Date(r.requested_at).toLocaleString("pt-PT")}</p>
          <Badge variant="secondary">Pendente de comprovação</Badge>
        </div>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => void approve(r.id)}>Confirmar e gerar palavra-passe</Button>
          <Button size="sm" variant="outline" onClick={() => void reject(r.id)}>Rejeitar</Button>
        </div>
      </div>)}
    </CardContent>
  </Card>;
}
