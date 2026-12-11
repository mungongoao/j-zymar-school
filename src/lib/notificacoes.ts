import { toast as sonnerToast } from "sonner";

const traducoes: Array<[RegExp, string]> = [
  [/invalid login credentials|invalid email or password/i, "Identificador ou palavra-passe incorrectos."],
  [/duplicate key value|unique constraint/i, "Já existe um registo com estes dados."],
  [/row-level security|permission denied|not authorized|unauthorized|insufficient privilege/i, "Não tem permissão para realizar esta operação."],
  [/failed to fetch|network request failed|networkerror|load failed|fetch failed/i, "Não foi possível estabelecer ligação. Verifique a internet e tente novamente."],
  [/jwt expired|token has expired|session.*expired/i, "A sessão expirou. Inicie sessão novamente."],
  [/email not confirmed/i, "O email ainda não foi confirmado. Contacte o ADM."],
  [/phone not confirmed/i, "O telefone ainda não foi validado pelo ADM."],
  [/weak password|password.*(too short|at least|minimum)/i, "A palavra-passe não cumpre os requisitos mínimos."],
  [/foreign key constraint/i, "Não é possível concluir a operação porque existem registos relacionados."],
  [/not-null constraint|cannot be null|null value/i, "Preencha todos os campos obrigatórios."],
  [/invalid input syntax|invalid uuid|malformed.*input/i, "Os dados introduzidos não são válidos. Verifique e tente novamente."],
  [/too many requests|rate limit|request rate/i, "Foram feitas demasiadas tentativas. Aguarde um pouco e tente novamente."],
  [/internal server error|unexpected error|something went wrong/i, "Ocorreu um erro inesperado. Tente novamente."],
];

const termosPortugueses = /\b(não|nao|foi|palavra|passe|senha|conta|telefone|utilizador|utilize|inválid|invalido|permissão|permissao|acesso|dados|registo|guardar|seleccionar|selecionar|tente|solicitar|perfil|disciplina|classe|turma|aluno|professor|ficheiro|pedido|credenciado|validar|iniciar|sessão|sessao|alterar|actualiz|atualiz|guardad|eliminad|restaurad|carregar|limite|máximo|maximo|mínimo|minimo|existe|sem alterações|com estes dados|obrigatório|obrigatorio|confirmar|confirma|processar|operação|operacao|já|ja)\b/i;

export function mensagemNotificacaoEmPortugues(valor: unknown): string {
  const mensagem = typeof valor === "string"
    ? valor.trim()
    : valor instanceof Error
      ? valor.message.trim()
      : "";

  if (!mensagem) return "Ocorreu um erro ao processar o pedido. Tente novamente.";

  for (const [padrao, traducao] of traducoes) {
    if (padrao.test(mensagem)) return traducao;
  }

  // Mantém mensagens já escritas em português; não apresenta erros técnicos em inglês.
  if (termosPortugueses.test(mensagem) || /[ãõçáéíóúàêô]/i.test(mensagem)) {
    return mensagem;
  }

  return "Ocorreu um erro ao processar o pedido. Tente novamente.";
}

const erroEmPortugues: typeof sonnerToast.error = (mensagem, opcoes) =>
  sonnerToast.error(mensagemNotificacaoEmPortugues(mensagem), opcoes);

// Proxy preserva a API original do Sonner sem modificar o objecto global.
// Assim, success/info/loading/promise continuam a funcionar normalmente.
export const toast: typeof sonnerToast = new Proxy(sonnerToast, {
  get(target, property) {
    if (property === "error") return erroEmPortugues;
    const value = Reflect.get(target, property, target);
    return typeof value === "function" ? value.bind(target) : value;
  },
});
