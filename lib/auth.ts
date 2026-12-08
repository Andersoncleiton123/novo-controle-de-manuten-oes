// Usuário logado e perfis de acesso. Roda no navegador; as regras valem de fato no banco
// (RLS e triggers), aqui servem para mostrar ou esconder telas e botões.
import { createClient } from "@/lib/supabase/client";

export type Perfil = "admin" | "financeiro" | "operacional" | "diretoria";

export const PERFIS: { valor: Perfil; nome: string; descricao: string }[] = [
  { valor: "admin", nome: "Administrador", descricao: "Acesso completo, usuários, exclusões e auditoria." },
  { valor: "financeiro", nome: "Financeiro", descricao: "Lançamentos, pagamentos, fornecedores e relatórios financeiros. Sem diretoria." },
  { valor: "operacional", nome: "Operacional", descricao: "Frota, manutenções e ocorrências. Sem contas a pagar." },
  { valor: "diretoria", nome: "Diretoria", descricao: "Indicadores, relatórios e despesas da diretoria." },
];

export function nomePerfil(p: string | null | undefined) {
  return PERFIS.find((x) => x.valor === p)?.nome ?? "Sem perfil";
}

export type UsuarioAtual = {
  id: string;
  email: string;
  nome: string | null;
  perfil: Perfil;
  aprovado: boolean;
  ativo: boolean;
  emailConfirmado: boolean;
};

let emAndamento: Promise<UsuarioAtual | null> | null = null;
let ultimo: { quando: number; valor: UsuarioAtual | null } | null = null;

async function buscarUsuario(): Promise<UsuarioAtual | null> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("email, nome, perfil, aprovado, ativo")
    .eq("id", user.id)
    .maybeSingle();
  return {
    id: user.id,
    email: profile?.email ?? user.email ?? "",
    nome: profile?.nome ?? null,
    perfil: ((profile?.perfil as Perfil | undefined) ?? "operacional"),
    aprovado: profile?.aprovado ?? false,
    ativo: profile?.ativo ?? true,
    emailConfirmado: Boolean(user.email_confirmed_at),
  };
}

// Guarda o resultado por alguns segundos para não consultar o perfil a cada tela.
export async function getUsuarioAtual(): Promise<UsuarioAtual | null> {
  if (ultimo && Date.now() - ultimo.quando < 10_000) return ultimo.valor;
  if (!emAndamento) {
    emAndamento = buscarUsuario().finally(() => {
      emAndamento = null;
    });
  }
  const valor = await emAndamento;
  ultimo = { quando: Date.now(), valor };
  return valor;
}

export function limparUsuarioAtual() {
  ultimo = null;
}

function liberado(u: UsuarioAtual | null): u is UsuarioAtual {
  return Boolean(u && u.aprovado && u.ativo && u.emailConfirmado);
}

export async function temPerfil(...perfis: Perfil[]): Promise<boolean> {
  const u = await getUsuarioAtual();
  return liberado(u) && perfis.includes(u.perfil);
}

export async function isAdmin(): Promise<boolean> {
  return temPerfil("admin");
}

// Frota, manutenção e ocorrências (escrita).
export async function isOperacional(): Promise<boolean> {
  return temPerfil("admin", "operacional");
}

// Retorna a mensagem de erro para a gravação, ou null quando o acesso é permitido.
export async function exigirAprovado(): Promise<string | null> {
  const u = await getUsuarioAtual();
  if (!u) return "Sessão expirada. Entre novamente.";
  if (!liberado(u)) return "Seu acesso ainda não foi aprovado pelo administrador.";
  return null;
}

export async function exigirPerfil(...perfis: Perfil[]): Promise<string | null> {
  const erro = await exigirAprovado();
  if (erro) return erro;
  return (await temPerfil(...perfis)) ? null : "Seu perfil não tem permissão para esta operação.";
}

export async function exigirAdmin(): Promise<string | null> {
  const erro = await exigirAprovado();
  if (erro) return erro;
  return (await isAdmin()) ? null : "Somente o administrador pode fazer esta operação.";
}

export async function sair() {
  await createClient().auth.signOut();
  limparUsuarioAtual();
  window.location.replace("/login");
}
