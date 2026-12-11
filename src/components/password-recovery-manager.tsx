import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "@/lib/notificacoes";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  listarPedidosRecuperacao,
  aprovarRecuperacaoAssistida,
  rejeitarRecuperacaoAssistida,
} from "@/lib/password-recovery.functions";

export function PasswordRecoveryManager() {
  const qc = useQueryClient();
  const listar = useServerFn(listarPedidosRecuperacao);
  const aprovar = useServerFn(aprovarRecuperacaoAssistida);
  const rejeitar = useServerFn(rejeitarRecuperacaoAssistida);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data: pedidos = [], isLoading } = useQuery({
    queryKey: ["password-recovery-requests"],
    queryFn: () => listar(),
    refetchInterval: 30000,
  });

  async function aprovarPedido(requestId: string) {
    if (!confirm("Confirma a identidade do utilizador e pretende gerar uma palavra-passe temporária?")) return;
    setBusyId(requestId);
    try {
      const result = await aprovar({ data: { requestId } });
      setTemporaryPassword(result.temporaryPassword);
      await qc.invalidateQueries({ queryKey: ["password-recovery-requests"] });
      toast.success("Recuperação aprovada. Entregue a palavra-passe temporária directamente ao utilizador.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível aprovar o pedido.");
    } finally {
      setBusyId(null);
    }
  }

  async function rejeitarPedido(requestId: string) {
    if (!confirm("Confirma que pretende rejeitar este pedido de recuperação?")) return;
    setBusyId(requestId);
    try {
      await rejeitar({ data: { requestId } });
      await qc.invalidateQueries({ queryKey: ["password-recovery-requests"] });
      toast.success("Pedido rejeitado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível rejeitar o pedido.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="mb-6 space-y-3 rounded-md border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Pedidos de recuperação de palavra-passe</h2>
        <Badge variant="secondary">{pedidos.length} pendente(s)</Badge>
      </div>
      {temporaryPassword && (
        <div className="space-y-2 rounded-md border border-primary/40 bg-muted/40 p-3">
          <p className="text-sm font-semibold">Palavra-passe temporária — apresentar ao utilizador apenas uma vez</p>
          <p className="break-all font-mono text-lg">{temporaryPassword}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => { void navigator.clipboard.writeText(temporaryPassword); toast.success("Palavra-passe copiada."); }}>Copiar</Button>
            <Button size="sm" variant="outline" onClick={() => setTemporaryPassword(null)}>Ocultar</Button>
          </div>
          <p className="text-xs text-muted-foreground">O utilizador terá de definir uma nova palavra-passe no primeiro início de sessão. Não guarde nem partilhe esta palavra-passe por canais inseguros.</p>
        </div>
      )}
      {isLoading ? <p className="text-sm text-muted-foreground">A carregar pedidos…</p> :
        pedidos.length === 0 ? <p className="text-sm text-muted-foreground">Não existem pedidos pendentes.</p> :
        <div className="space-y-3">
          {pedidos.map((pedido: any) => (
            <div key={pedido.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-muted/30 p-3">
              <div className="min-w-0 text-sm">
                <p className="font-medium">{pedido.profile?.nome ?? "Conta não identificada"}</p>
                <p className="text-muted-foreground">ID: {pedido.profile?.account_code ?? "—"} · Telefone: {pedido.profile?.telefone ?? "—"}</p>
                <p className="text-xs text-muted-foreground">Pedido: {new Date(pedido.created_at).toLocaleString("pt-PT")}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={!!busyId} onClick={() => aprovarPedido(pedido.id)}>{busyId === pedido.id ? "A processar…" : "Aprovar e gerar acesso"}</Button>
                <Button size="sm" variant="outline" disabled={!!busyId} onClick={() => rejeitarPedido(pedido.id)}>Rejeitar</Button>
              </div>
            </div>
          ))}
        </div>
      }
    </section>
  );
}
