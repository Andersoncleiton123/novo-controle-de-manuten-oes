// Tipos do banco de dados (Supabase). Escritos manualmente cobrindo apenas
// as tabelas/views usadas pela aplicação V1.

export type VehicleStatus =
  | "em_operacao"
  | "disponivel"
  | "em_manutencao"
  | "parado"
  | "desmobilizado";

export type VehicleTipo = "betoneira" | "veiculo";

export type Prioridade = "critica" | "alta" | "media" | "baixa";

export type CorrectiveStatus = "aberto" | "em_ordem" | "resolvido";

export type OrderStatus =
  | "aberta"
  | "aguardando_aprovacao"
  | "aguardando_peca"
  | "em_execucao"
  | "concluida"
  | "cancelada";

export type OrderTipo = "preventiva" | "corretiva";

export type NivelAlerta = "em_dia" | "proxima" | "atencao" | "atrasada" | "sem_baseline";

export type Vehicle = {
  id: string;
  tipo: VehicleTipo;
  identificador: string;
  nome: string | null;
  numero_interno: string | null;
  marca: string | null;
  modelo: string | null;
  ano: number | null;
  chassi: string | null;
  km_atual: number;
  horimetro_atual: number;
  cliente_atual: string | null;
  local_atual: string | null;
  contrato_inicio: string | null;
  contrato_fim: string | null;
  status: VehicleStatus;
  observacoes: string | null;
  // Betoneira: caminhão em que o equipamento está montado.
  caminhao_id: string | null;
  created_at: string;
  updated_at: string;
};

export type PlanilhaEnvio = {
  id: string;
  recebido_em: string;
  arquivo: string | null;
  data_referencia: string;
  qtd_itens: number;
  tipo: "vencimentos" | "completo";
  colunas: Record<string, string> | null;
  condicoes: { nome: string; parcelas: number }[] | null;
};

export type PlanilhaVencimento = {
  id: string;
  envio_id: string;
  vencimento: string;
  fornecedor: string | null;
  descricao: string | null;
  placa: string | null;
  nf: string | null;
  forma_pagamento: string | null;
  parcela: string | null;
  valor: number | null;
  observacao: string | null;
};

export type PlanilhaLinhaView = {
  id: string;
  origem: "planilha" | "sistema";
  linha: number | null;
  alteracao_id: string | null;
  alteracao_status: "pendente" | "gravado" | "conflito" | null;
  tipo: string | null;
  centro: string | null;
  data: string | null;
  nf: string | null;
  fornecedor: string | null;
  servico: string | null;
  valor_compra: number | null;
  cond_pgto: string | null;
  valor_parcela: number | null;
  vencimento: string | null;
  parcela: string | null;
  despesa: string | null;
  pago: boolean;
  banco: string | null;
  data_pagamento: string | null;
  valores: Record<string, string>;
  extras: Record<string, string> | null;
};

export type PlanilhaAlteracao = {
  id: string;
  tipo: "editar" | "novo";
  linha: number | null;
  chave: Record<string, string>;
  campos: Record<string, string>;
  status: "pendente" | "gravado" | "conflito" | "incorporada" | "cancelada";
  mensagem: string | null;
  arquivo_alterado: string | null;
  criado_em: string;
  atualizado_em: string;
  gravado_em: string | null;
  incorporado_em: string | null;
};

export type ItemPlanilha = Omit<PlanilhaVencimento, "id" | "envio_id">;

export type Supplier = {
  id: string;
  nome: string;
  contato: string | null;
  telefone: string | null;
  observacoes: string | null;
  created_at: string;
  updated_at: string;
};

export type Part = {
  id: string;
  nome: string;
  unidade: string;
  preco_padrao: number;
  created_at: string;
  updated_at: string;
};

export type MaintenancePlan = {
  id: string;
  nome: string;
  descricao: string | null;
  intervalo_km: number | null;
  intervalo_horas: number | null;
  intervalo_dias: number | null;
  observacoes: string | null;
  ativo: boolean;
  created_at: string;
  updated_at: string;
};

export type VehicleMaintenancePlan = {
  id: string;
  vehicle_id: string;
  plan_id: string;
  ativo: boolean;
  intervalo_km_override: number | null;
  intervalo_horas_override: number | null;
  intervalo_dias_override: number | null;
  ultima_execucao_data: string | null;
  ultima_execucao_km: number | null;
  ultima_execucao_horas: number | null;
  created_at: string;
  updated_at: string;
};

export type Measurement = {
  id: string;
  vehicle_id: string;
  km: number | null;
  horas: number | null;
  data_leitura: string;
  observacao: string | null;
  correcao: boolean;
  created_at: string;
};

export type CorrectiveIssue = {
  id: string;
  vehicle_id: string;
  data_registro: string;
  km: number | null;
  horas: number | null;
  descricao: string;
  prioridade: Prioridade;
  responsavel: string | null;
  observacoes: string | null;
  status: CorrectiveStatus;
  maintenance_order_id: string | null;
  created_at: string;
  updated_at: string;
};

export type MaintenanceOrder = {
  id: string;
  numero_os: string;
  vehicle_id: string;
  tipo: OrderTipo;
  vehicle_maintenance_plan_id: string | null;
  corrective_issue_id: string | null;
  data_abertura: string;
  km: number | null;
  horas: number | null;
  problema_servico: string;
  prioridade: Prioridade;
  fornecedor_id: string | null;
  responsavel: string | null;
  status: OrderStatus;
  data_prevista: string | null;
  data_conclusao: string | null;
  outros_custos: number;
  observacoes: string | null;
  created_at: string;
  updated_at: string;
};

// Planos preventivos atendidos por uma OS (pode ser mais de um).
export type MaintenanceOrderPlan = {
  order_id: string;
  vehicle_plan_id: string;
  created_at: string;
};

export type MaintenanceOrderItem = {
  id: string;
  order_id: string;
  descricao: string;
  part_id: string | null;
  quantidade: number;
  valor_unitario: number;
  mao_de_obra: number;
  valor_total: number;
  observacao: string | null;
  created_at: string;
};

export type Attachment = {
  id: string;
  entity_type: "problema" | "ordem";
  entity_id: string;
  tipo: "foto" | "documento" | "orcamento";
  storage_path: string;
  nome_arquivo: string | null;
  created_at: string;
};

export type AlertSettings = {
  id: number;
  aviso_km: number;
  aviso_horas: number;
  aviso_dias: number;
  atencao_km: number;
  atencao_horas: number;
  atencao_dias: number;
  created_at: string;
  updated_at: string;
};

export type MaintenanceHistoryEntry = {
  id: string;
  vehicle_id: string;
  data: string;
  categoria: string;
  servico: string;
  km: number | null;
  horas: number | null;
  custo: number;
  responsavel: string | null;
  fornecedor: string | null;
  observacoes: string | null;
  origem: string;
};

export type VehiclePlanStatus = {
  vehicle_plan_id: string;
  vehicle_id: string;
  vehicle_nome: string | null;
  vehicle_placa: string;
  vehicle_numero_interno: string | null;
  plan_id: string;
  plano_nome: string;
  intervalo_km: number | null;
  intervalo_horas: number | null;
  intervalo_dias: number | null;
  ultima_execucao_data: string | null;
  ultima_execucao_km: number | null;
  ultima_execucao_horas: number | null;
  km_atual: number;
  horimetro_atual: number;
  proximo_km: number | null;
  proxima_horas: number | null;
  proxima_data: string | null;
  restante_km: number | null;
  restante_horas: number | null;
  restante_dias: number | null;
  nivel_alerta: NivelAlerta;
};

export type AlertFeedItem = {
  origem: "plano" | "problema" | "ordem_servico" | "veiculo_parado";
  nivel: NivelAlerta;
  vehicle_id: string;
  vehicle_nome: string | null;
  vehicle_placa: string;
  descricao: string;
  data_referencia: string | null;
};

export type FullHistoryEntry = {
  id: string;
  vehicle_id: string;
  data: string;
  categoria: string;
  servico: string;
  km: number | null;
  horas: number | null;
  custo: number;
  fornecedor: string | null;
  responsavel: string | null;
  origem: string;
};

export type DashboardSummary = {
  total_veiculos: number;
  em_operacao: number;
  disponiveis: number;
  em_manutencao: number;
  parados: number;
  manutencoes_atrasadas: number;
  manutencoes_proximas: number;
  os_abertas: number;
  custo_mes: number;
};

export type Profile = {
  id: string;
  email: string;
  nome: string | null;
  perfil: "admin" | "consultor";
  aprovado: boolean;
  created_at: string;
};

export type AuditLogEntry = {
  id: number;
  created_at: string;
  user_id: string | null;
  user_email: string | null;
  tabela: string;
  acao: "INSERT" | "UPDATE" | "DELETE";
  registro_id: string | null;
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
};

// ---- Despesas (gestão financeira) -------------------------------------------------
export type GrupoCategoria =
  | "administrativa"
  | "diretoria"
  | "operacional"
  | "preventiva"
  | "corretiva"
  | "quebra"
  | "desgaste_prematuro";

export type FormaPagamento = "boleto" | "cartao_credito" | "pix" | "transferencia" | "dinheiro" | "outros";

export type CentroCusto = {
  id: string;
  codigo: string;
  nome: string;
  restrito_diretoria: boolean;
  ativo: boolean;
};

export type Categoria = {
  id: string;
  grupo: GrupoCategoria;
  nome: string;
  centro_custo_padrao_id: string | null;
  exige_veiculo: boolean;
  fornecedor_opcional: boolean;
  ordem: number;
  ativo: boolean;
};

export type Cartao = {
  id: string;
  nome: string;
  instituicao: string;
  final: string | null;
  titular: string | null;
  dia_fechamento: number;
  dia_vencimento: number;
  uso_diretoria: boolean;
  ativo: boolean;
};

export type Despesa = {
  id: string;
  numero: string;
  data_compra: string;
  descricao: string;
  categoria_id: string;
  centro_custo_id: string;
  fornecedor_id: string | null;
  tipo_documento: string;
  numero_documento: string | null;
  valor_total: number;
  forma_pagamento: FormaPagamento;
  cartao_id: string | null;
  qtd_parcelas: number;
  primeiro_vencimento: string | null;
  natureza: "fixa" | "variavel";
  veiculo_id: string | null;
  responsavel_compra: string | null;
  status: "ativa" | "cancelada";
  motivo_cancelamento: string | null;
  observacoes: string | null;
};

export type Parcela = {
  id: string;
  despesa_id: string;
  numero: number;
  total: number;
  valor: number;
  data_vencimento: string;
  linha_digitavel: string | null;
  fatura_id: string | null;
  status: "aberta" | "paga" | "cancelada";
};

export type DespesaView = {
  id: string;
  numero: string;
  data_compra: string;
  descricao: string;
  valor_total: number;
  forma_pagamento: FormaPagamento;
  qtd_parcelas: number;
  tipo_documento: string;
  numero_documento: string | null;
  natureza: string;
  origem: string;
  status: "ativa" | "cancelada";
  categoria_id: string;
  categoria: string;
  grupo: GrupoCategoria;
  centro_custo_id: string;
  centro_custo_codigo: string;
  centro_custo: string;
  fornecedor_id: string | null;
  fornecedor: string | null;
  veiculo_id: string | null;
  placa: string | null;
  numero_interno: string | null;
  cartao_id: string | null;
  cartao: string | null;
  responsavel_compra: string | null;
  created_at: string;
};

export type ContaAPagarView = {
  tipo_linha: "parcela" | "fatura";
  id: string;
  despesa_id: string | null;
  despesa_numero: string | null;
  fornecedor: string | null;
  descricao: string;
  categoria: string;
  grupo: string | null;
  centro_custo: string | null;
  placa: string | null;
  parcela: string | null;
  valor: number;
  forma_pagamento: FormaPagamento;
  data_vencimento: string;
  data_pagamento: string | null;
  valor_pago: number | null;
  linha_digitavel: string | null;
  situacao: "aberta" | "vencida" | "paga";
};

// Minimal Database generic so supabase-js typing compiles. Not exhaustive
// (legacy tables/views from before V1 are intentionally omitted).
//
// NOTE: row types above are declared with `type X = {...}`, not
// `interface X {...}`. postgrest-js's insert()/update() overloads resolve
// the payload type through nested conditional types keyed off `Row`/`Insert`;
// with an `interface` in that position they silently collapse to `never`
// (every insert/update call looks like it expects `never[]`), while a plain
// object type alias resolves correctly. Verified empirically against
// @supabase/supabase-js 2.116. Keep these as `type`, not `interface`.
export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      vehicles: { Row: Vehicle; Insert: Partial<Vehicle>; Update: Partial<Vehicle>; Relationships: [] };
      planilha_envios: { Row: PlanilhaEnvio; Insert: never; Update: never; Relationships: [] };
      planilha_vencimentos: { Row: PlanilhaVencimento; Insert: never; Update: never; Relationships: [] };
      planilha_linhas: {
        Row: { id: string; envio_id: string; linha: number; valores: Record<string, string>; extras: Record<string, string> | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      planilha_alteracoes: {
        Row: PlanilhaAlteracao;
        Insert: Pick<PlanilhaAlteracao, "tipo" | "campos"> & Partial<Pick<PlanilhaAlteracao, "linha" | "chave" | "status">>;
        Update: Partial<Pick<PlanilhaAlteracao, "campos" | "status" | "mensagem" | "atualizado_em">>;
        Relationships: [];
      };
      suppliers: { Row: Supplier; Insert: Partial<Supplier>; Update: Partial<Supplier>; Relationships: [] };
      parts: { Row: Part; Insert: Partial<Part>; Update: Partial<Part>; Relationships: [] };
      maintenance_plans: {
        Row: MaintenancePlan;
        Insert: Partial<MaintenancePlan>;
        Update: Partial<MaintenancePlan>;
        Relationships: [];
      };
      vehicle_maintenance_plans: {
        Row: VehicleMaintenancePlan;
        Insert: Partial<VehicleMaintenancePlan>;
        Update: Partial<VehicleMaintenancePlan>;
        Relationships: [];
      };
      measurements: {
        Row: Measurement;
        Insert: Partial<Measurement>;
        Update: Partial<Measurement>;
        Relationships: [];
      };
      corrective_issues: {
        Row: CorrectiveIssue;
        Insert: Partial<CorrectiveIssue>;
        Update: Partial<CorrectiveIssue>;
        Relationships: [];
      };
      maintenance_orders: {
        Row: MaintenanceOrder;
        Insert: Partial<MaintenanceOrder>;
        Update: Partial<MaintenanceOrder>;
        Relationships: [];
      };
      maintenance_order_items: {
        Row: MaintenanceOrderItem;
        Insert: Partial<MaintenanceOrderItem>;
        Update: Partial<MaintenanceOrderItem>;
        Relationships: [];
      };
      maintenance_order_plans: {
        Row: MaintenanceOrderPlan;
        Insert: Partial<MaintenanceOrderPlan>;
        Update: Partial<MaintenanceOrderPlan>;
        Relationships: [];
      };
      attachments: {
        Row: Attachment;
        Insert: Partial<Attachment>;
        Update: Partial<Attachment>;
        Relationships: [];
      };
      alert_settings: {
        Row: AlertSettings;
        Insert: Partial<AlertSettings>;
        Update: Partial<AlertSettings>;
        Relationships: [];
      };
      app_config: {
        Row: { id: number; login_obrigatorio: boolean };
        Insert: { id?: number; login_obrigatorio?: boolean };
        Update: { login_obrigatorio?: boolean };
        Relationships: [];
      };
      profiles: { Row: Profile; Insert: Partial<Profile>; Update: Partial<Profile>; Relationships: [] };
      audit_log: { Row: AuditLogEntry; Insert: Partial<AuditLogEntry>; Update: Partial<AuditLogEntry>; Relationships: [] };
      centros_custo: {
        Row: CentroCusto;
        Insert: Partial<CentroCusto>;
        Update: Partial<CentroCusto>;
        Relationships: [];
      };
      categorias: { Row: Categoria; Insert: Partial<Categoria>; Update: Partial<Categoria>; Relationships: [] };
      cartoes: { Row: Cartao; Insert: Partial<Cartao>; Update: Partial<Cartao>; Relationships: [] };
      despesas: { Row: Despesa; Insert: Partial<Despesa>; Update: Partial<Despesa>; Relationships: [] };
      parcelas: { Row: Parcela; Insert: Partial<Parcela>; Update: Partial<Parcela>; Relationships: [] };
      maintenance_history: {
        Row: MaintenanceHistoryEntry;
        Insert: Partial<MaintenanceHistoryEntry>;
        Update: Partial<MaintenanceHistoryEntry>;
        Relationships: [];
      };
    };
    Views: {
      v_vehicle_plan_status: { Row: VehiclePlanStatus; Relationships: [] };
      v_alerts: { Row: AlertFeedItem; Relationships: [] };
      v_full_history: { Row: FullHistoryEntry; Relationships: [] };
      v_dashboard_summary: { Row: DashboardSummary; Relationships: [] };
      v_despesas: { Row: DespesaView; Relationships: [] };
      v_contas_a_pagar: { Row: ContaAPagarView; Relationships: [] };
      v_planilha: { Row: PlanilhaLinhaView; Relationships: [] };
    };
    Functions: {
      pagar_parcela: {
        Args: { p_parcela: string; p_data: string; p_valor_pago?: number | null; p_identificacao?: string | null };
        Returns: undefined;
      };
      receber_vencimentos_planilha: {
        Args: { p_token: string; p_arquivo: string | null; p_data_referencia: string | null; p_itens: ItemPlanilha[] };
        Returns: { envio_id: string; itens: number };
      };
      receber_planilha_completa: {
        Args: { p_token: string; p_arquivo: string | null; p_colunas: unknown; p_condicoes: unknown; p_linhas: unknown };
        Returns: { envio_id: string; linhas: number; incorporadas: number };
      };
      listar_alteracoes_planilha: {
        Args: { p_token: string };
        Returns: { colunas: Record<string, string> | null; tem_novas: boolean; alteracoes: unknown[] };
      };
      confirmar_alteracoes_planilha: {
        Args: { p_token: string; p_arquivo: string | null; p_resultados: unknown };
        Returns: { atualizadas: number };
      };
      pagar_fatura: { Args: { p_fatura: string; p_data: string }; Returns: undefined };
      ajustar_parcelas: {
        Args: { p_despesa: string; p_parcelas: { numero: number; valor: number; vencimento: string }[] };
        Returns: undefined;
      };
    };
  };
};
