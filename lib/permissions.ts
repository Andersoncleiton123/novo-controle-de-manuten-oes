// Tabela de permissões por perfil exibida em /permissoes. A aplicação real das regras fica
// no banco (RLS e triggers); esta tabela é a referência para os usuários.
export type Acesso = "editar" | "consultar" | "não" | string;

export const PERMISSOES: {
  grupo: string;
  funcionalidade: string;
  admin: Acesso;
  financeiro: Acesso;
  operacional: Acesso;
  diretoria: Acesso;
}[] = [
  { grupo: "Painel", funcionalidade: "Dashboard", admin: "completo", financeiro: "financeiro", operacional: "frota e ocorrências", diretoria: "completo" },
  { grupo: "Frota", funcionalidade: "Cadastro e histórico dos caminhões", admin: "editar", financeiro: "consultar", operacional: "medições e status", diretoria: "consultar" },
  { grupo: "Frota", funcionalidade: "Cadastrar, alterar ou excluir caminhão", admin: "editar", financeiro: "não", operacional: "não", diretoria: "não" },
  { grupo: "Fornecedores", funcionalidade: "Cadastro de fornecedores", admin: "editar", financeiro: "editar", operacional: "editar", diretoria: "consultar" },
  { grupo: "Manutenção", funcionalidade: "Ordens de serviço, planos preventivos e problemas", admin: "editar", financeiro: "consultar", operacional: "editar", diretoria: "consultar" },
  { grupo: "Manutenção", funcionalidade: "Cancelar ou reabrir OS, excluir item lançado", admin: "editar", financeiro: "não", operacional: "não", diretoria: "não" },
  { grupo: "Financeiro", funcionalidade: "Lançamento de despesas", admin: "editar", financeiro: "editar", operacional: "só manutenção", diretoria: "consultar" },
  { grupo: "Financeiro", funcionalidade: "Despesas administrativas", admin: "editar", financeiro: "editar", operacional: "não", diretoria: "consultar" },
  { grupo: "Financeiro", funcionalidade: "Despesas da diretoria e cartões da diretoria", admin: "editar", financeiro: "não", operacional: "não", diretoria: "editar" },
  { grupo: "Financeiro", funcionalidade: "Contas a pagar e baixa de pagamento", admin: "editar", financeiro: "editar", operacional: "não", diretoria: "só diretoria" },
  { grupo: "Financeiro", funcionalidade: "Estornar pagamento ou excluir despesa", admin: "sim", financeiro: "não", operacional: "não", diretoria: "não" },
  { grupo: "Administração", funcionalidade: "Usuários, configurações e auditoria", admin: "editar", financeiro: "não", operacional: "não", diretoria: "não" },
];
