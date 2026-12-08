-- =====================================================================================
-- ETAPA 1 – Base do sistema UNIC CAR – GESTÃO EMPRESARIAL
-- Perfis de acesso, login obrigatório, cadastros financeiros, despesas, parcelas,
-- faturas de cartão, despesas recorrentes, ampliação de veículos, fornecedores,
-- ordens de serviço, ocorrências e anexos, notificações e auditoria.
--
-- Regras gerais:
--  * Tudo é aditivo: nenhuma coluna ou linha existente é apagada.
--  * A despesa é o registro único de custo; a parcela é o registro de pagamento.
--  * As regras críticas ficam no banco (RLS + triggers), valendo para qualquer acesso.
-- =====================================================================================

-- -------------------------------------------------------------------------------------
-- 1. PERFIS E LOGIN OBRIGATÓRIO
-- -------------------------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_perfil_check;
update public.profiles set perfil = 'operacional' where perfil = 'consultor';
alter table public.profiles
  add constraint profiles_perfil_check check (perfil in ('admin', 'financeiro', 'operacional', 'diretoria'));
alter table public.profiles alter column perfil set default 'operacional';
alter table public.profiles add column if not exists ativo boolean not null default true;

-- O login passa a ser obrigatório: o sistema guarda dados financeiros.
insert into public.app_config (id, login_obrigatorio) values (1, true)
  on conflict (id) do update set login_obrigatorio = true;

create or replace function public.fn_novo_usuario()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  eh_admin boolean := lower(new.email) = 'vendas@uniccar.com.br';
begin
  insert into public.profiles (id, email, nome, perfil, aprovado)
  values (new.id, lower(new.email), nullif(new.raw_user_meta_data ->> 'nome', ''),
          case when eh_admin then 'admin' else 'operacional' end, eh_admin)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Perfil do usuário logado, somente se aprovado, ativo e com e-mail confirmado.
create or replace function public.perfil_atual()
returns text language sql stable security definer set search_path = public as $$
  select p.perfil from public.profiles p join auth.users u on u.id = p.id
  where p.id = auth.uid() and p.aprovado and p.ativo and u.email_confirmed_at is not null;
$$;

create or replace function public.tem_perfil(variadic perfis text[])
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.perfil_atual() = any (perfis), false);
$$;

-- Sem o desvio "login opcional": só usuário aprovado acessa.
create or replace function public.is_aprovado()
returns boolean language sql stable security definer set search_path = public as $$
  select public.perfil_atual() is not null;
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.perfil_atual() = 'admin', false);
$$;

-- Quem pode escrever em frota, manutenção e ocorrências.
create or replace function public.is_operacional()
returns boolean language sql stable security definer set search_path = public as $$
  select public.tem_perfil('admin', 'operacional');
$$;

-- Políticas de escrita existentes (frota, OS, planos, problemas, medições) passam de
-- "qualquer aprovado" para "administrador ou operacional". Leitura continua para todos.
do $$
declare
  r record;
  v_qual text;
  v_check text;
begin
  for r in
    select * from pg_policies
    where schemaname = 'public' and cmd <> 'SELECT'
      and (coalesce(qual, '') like '%is_aprovado()%' or coalesce(with_check, '') like '%is_aprovado()%')
      and tablename not in ('profiles', 'app_config', 'audit_log')
  loop
    v_qual := replace(r.qual, 'is_aprovado()', 'is_operacional()');
    v_check := replace(r.with_check, 'is_aprovado()', 'is_operacional()');
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
    execute format('create policy %I on public.%I as %s for %s to %s%s%s',
      r.policyname, r.tablename, r.permissive, r.cmd, array_to_string(r.roles, ','),
      case when v_qual is not null then ' using (' || v_qual || ')' else '' end,
      case when v_check is not null then ' with check (' || v_check || ')' else '' end);
  end loop;
end $$;

-- -------------------------------------------------------------------------------------
-- 2. FUNÇÕES DE APOIO
-- -------------------------------------------------------------------------------------
create or replace function public.somente_digitos(t text)
returns text language sql immutable as $$ select nullif(regexp_replace(coalesce(t, ''), '\D', '', 'g'), '') $$;

-- Valida CPF (11 dígitos) ou CNPJ (14 dígitos) pelos dígitos verificadores.
create or replace function public.valida_cnpj_cpf(doc text)
returns boolean language plpgsql immutable as $$
declare
  d text := public.somente_digitos(doc);
  s int; r int; i int;
  pesos1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  pesos2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
begin
  if d is null then return true; end if;
  if d ~ '^(\d)\1+$' then return false; end if;
  if length(d) = 11 then
    s := 0; for i in 1..9 loop s := s + substr(d, i, 1)::int * (11 - i); end loop;
    r := (s * 10) % 11; if r = 10 then r := 0; end if;
    if r <> substr(d, 10, 1)::int then return false; end if;
    s := 0; for i in 1..10 loop s := s + substr(d, i, 1)::int * (12 - i); end loop;
    r := (s * 10) % 11; if r = 10 then r := 0; end if;
    return r = substr(d, 11, 1)::int;
  elsif length(d) = 14 then
    s := 0; for i in 1..12 loop s := s + substr(d, i, 1)::int * pesos1[i]; end loop;
    r := s % 11; r := case when r < 2 then 0 else 11 - r end;
    if r <> substr(d, 13, 1)::int then return false; end if;
    s := 0; for i in 1..13 loop s := s + substr(d, i, 1)::int * pesos2[i]; end loop;
    r := s % 11; r := case when r < 2 then 0 else 11 - r end;
    return r = substr(d, 14, 1)::int;
  end if;
  return false;
end;
$$;

-- Data em um mês, limitando o dia ao último dia do mês (ex.: dia 31 em fevereiro).
create or replace function public.data_no_mes(mes date, dia int)
returns date language sql immutable as $$
  select (date_trunc('month', mes)::date
          + (least(dia, extract(day from (date_trunc('month', mes) + interval '1 month - 1 day'))::int) - 1));
$$;

-- Preenche criado_por / alterado_por.
create or replace function public.fn_autoria()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.criado_por := coalesce(new.criado_por, auth.uid());
  end if;
  new.alterado_por := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;

-- -------------------------------------------------------------------------------------
-- 3. VEÍCULOS E FORNECEDORES (ampliação)
-- -------------------------------------------------------------------------------------
alter table public.vehicles add column if not exists ano_fabricacao integer;
alter table public.vehicles add column if not exists data_aquisicao date;
comment on column public.vehicles.ano is 'Ano do modelo.';
alter table public.vehicles add constraint vehicles_ano_fabricacao_check
  check (ano_fabricacao is null or ano_fabricacao between 1980 and 2100);
alter table public.vehicles add constraint vehicles_ano_modelo_check
  check (ano is null or ano_fabricacao is null or ano >= ano_fabricacao);

alter table public.suppliers add column if not exists tipo_pessoa text;
alter table public.suppliers add column if not exists cnpj_cpf text;
alter table public.suppliers add column if not exists email text;
alter table public.suppliers add column if not exists endereco text;
alter table public.suppliers add column if not exists cidade text;
alter table public.suppliers add column if not exists uf text;
alter table public.suppliers add column if not exists tipo_fornecimento text;
alter table public.suppliers add column if not exists ativo boolean not null default true;
alter table public.suppliers add column if not exists tipo_chave_pix text;
alter table public.suppliers add column if not exists chave_pix text;
alter table public.suppliers add constraint suppliers_tipo_chave_pix_check check (tipo_chave_pix is null or tipo_chave_pix in
  ('cnpj', 'cpf', 'email', 'telefone', 'aleatoria'));
alter table public.suppliers add constraint suppliers_chave_pix_check check ((chave_pix is null) = (tipo_chave_pix is null));
comment on column public.suppliers.chave_pix is 'Chave PIX do fornecedor, sugerida ao pagar contas por PIX.';
comment on column public.suppliers.nome is 'Razão social ou nome.';
alter table public.suppliers add constraint suppliers_tipo_pessoa_check check (tipo_pessoa is null or tipo_pessoa in ('PJ', 'PF'));
alter table public.suppliers add constraint suppliers_cnpj_cpf_check check (public.valida_cnpj_cpf(cnpj_cpf));
alter table public.suppliers add constraint suppliers_uf_check check (uf is null or uf ~ '^[A-Z]{2}$');
alter table public.suppliers add constraint suppliers_tipo_fornecimento_check check (tipo_fornecimento is null or tipo_fornecimento in
  ('pecas', 'servicos_mecanicos', 'pneus', 'combustivel', 'administrativo', 'outros'));
create unique index if not exists suppliers_cnpj_cpf_unico on public.suppliers (public.somente_digitos(cnpj_cpf))
  where public.somente_digitos(cnpj_cpf) is not null;

-- Fornecedores: administrador, financeiro e operacional cadastram (OS cria fornecedor).
drop policy if exists inclusao_aprovado on public.suppliers;
drop policy if exists alteracao_aprovado on public.suppliers;
drop policy if exists inclusao_admin on public.suppliers;
drop policy if exists alteracao_admin on public.suppliers;
create policy fornecedor_inclusao on public.suppliers for insert to authenticated
  with check (public.tem_perfil('admin', 'financeiro', 'operacional'));
create policy fornecedor_alteracao on public.suppliers for update to authenticated
  using (public.tem_perfil('admin', 'financeiro', 'operacional'))
  with check (public.tem_perfil('admin', 'financeiro', 'operacional'));

-- -------------------------------------------------------------------------------------
-- 4. CENTROS DE CUSTO, CATEGORIAS E CARTÕES
-- -------------------------------------------------------------------------------------
create table public.centros_custo (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nome text not null,
  restrito_diretoria boolean not null default false,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categorias (
  id uuid primary key default gen_random_uuid(),
  grupo text not null check (grupo in ('preventiva', 'corretiva', 'quebra', 'desgaste_prematuro',
                                       'administrativa', 'diretoria', 'operacional')),
  nome text not null,
  centro_custo_padrao_id uuid references public.centros_custo(id),
  exige_veiculo boolean not null default false,
  fornecedor_opcional boolean not null default false,
  ordem integer not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (grupo, nome)
);

create table public.cartoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  instituicao text not null,
  final text check (final is null or final ~ '^\d{4}$'),
  titular text,
  dia_fechamento integer not null check (dia_fechamento between 1 and 31),
  dia_vencimento integer not null check (dia_vencimento between 1 and 31),
  uso_diretoria boolean not null default false,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on column public.cartoes.final is 'Somente os 4 últimos dígitos. O número completo nunca é gravado.';

insert into public.centros_custo (codigo, nome, restrito_diretoria) values
  ('MANUT', 'Manutenção da frota', false),
  ('ADM', 'Administrativo', false),
  ('DIR', 'Diretoria', true),
  ('OPER', 'Operacional', false);

insert into public.categorias (grupo, nome, centro_custo_padrao_id, exige_veiculo, fornecedor_opcional, ordem)
select g.grupo, g.nome, (select id from public.centros_custo where codigo = g.centro), g.exige_veiculo, g.fornecedor_opcional, g.ordem
from (values
  ('preventiva', 'Troca de óleo', 'MANUT', true, false, 1),
  ('preventiva', 'Filtros', 'MANUT', true, false, 2),
  ('preventiva', 'Lubrificação', 'MANUT', true, false, 3),
  ('preventiva', 'Revisões periódicas', 'MANUT', true, false, 4),
  ('preventiva', 'Inspeções', 'MANUT', true, false, 5),
  ('preventiva', 'Outros serviços preventivos', 'MANUT', true, false, 6),
  ('corretiva', 'Reparos mecânicos', 'MANUT', true, false, 1),
  ('corretiva', 'Serviços elétricos', 'MANUT', true, false, 2),
  ('corretiva', 'Serviços hidráulicos', 'MANUT', true, false, 3),
  ('corretiva', 'Serviços no motor', 'MANUT', true, false, 4),
  ('corretiva', 'Serviços na transmissão', 'MANUT', true, false, 5),
  ('corretiva', 'Sistema de freios', 'MANUT', true, false, 6),
  ('corretiva', 'Outros reparos', 'MANUT', true, false, 7),
  ('quebra', 'Quebra mecânica', 'MANUT', true, false, 1),
  ('quebra', 'Quebra elétrica', 'MANUT', true, false, 2),
  ('quebra', 'Quebra hidráulica', 'MANUT', true, false, 3),
  ('quebra', 'Danos em componentes', 'MANUT', true, false, 4),
  ('quebra', 'Danos durante a operação', 'MANUT', true, false, 5),
  ('quebra', 'Outros tipos de quebra', 'MANUT', true, false, 6),
  ('desgaste_prematuro', 'Pneus', 'MANUT', true, false, 1),
  ('desgaste_prematuro', 'Embreagem', 'MANUT', true, false, 2),
  ('desgaste_prematuro', 'Freios', 'MANUT', true, false, 3),
  ('desgaste_prematuro', 'Suspensão', 'MANUT', true, false, 4),
  ('desgaste_prematuro', 'Componentes da betoneira', 'MANUT', true, false, 5),
  ('desgaste_prematuro', 'Peças com vida útil abaixo do esperado', 'MANUT', true, false, 6),
  ('administrativa', 'Aluguel', 'ADM', false, false, 1),
  ('administrativa', 'Energia', 'ADM', false, false, 2),
  ('administrativa', 'Água', 'ADM', false, false, 3),
  ('administrativa', 'Internet', 'ADM', false, false, 4),
  ('administrativa', 'Telefonia', 'ADM', false, false, 5),
  ('administrativa', 'Material de escritório', 'ADM', false, false, 6),
  ('administrativa', 'Sistemas e softwares', 'ADM', false, false, 7),
  ('administrativa', 'Contabilidade', 'ADM', false, false, 8),
  ('administrativa', 'Serviços jurídicos', 'ADM', false, false, 9),
  ('administrativa', 'Salários e encargos', 'ADM', false, true, 10),
  ('administrativa', 'Despesas bancárias', 'ADM', false, true, 11),
  ('administrativa', 'Outras despesas', 'ADM', false, false, 12),
  ('diretoria', 'Despesas da diretoria', 'DIR', false, false, 1),
  ('operacional', 'Combustível', 'OPER', true, false, 1),
  ('operacional', 'Outras despesas operacionais', 'OPER', false, false, 2)
) as g(grupo, nome, centro, exige_veiculo, fornecedor_opcional, ordem);

-- Pode ver despesas deste centro de custo / categoria?
create or replace function public.pode_ver_lancamento(p_centro uuid, p_categoria uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case public.perfil_atual()
    when 'admin' then true
    when 'diretoria' then true
    when 'financeiro' then not coalesce((select restrito_diretoria from public.centros_custo where id = p_centro), true)
    when 'operacional' then coalesce((select grupo in ('preventiva', 'corretiva', 'quebra', 'desgaste_prematuro')
                                      from public.categorias where id = p_categoria), false)
                        and not coalesce((select restrito_diretoria from public.centros_custo where id = p_centro), true)
    else false end;
$$;

-- Pode lançar ou alterar despesas deste centro de custo / categoria?
create or replace function public.pode_editar_lancamento(p_centro uuid, p_categoria uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case public.perfil_atual()
    when 'admin' then true
    when 'diretoria' then coalesce((select restrito_diretoria from public.centros_custo where id = p_centro), false)
    when 'financeiro' then not coalesce((select restrito_diretoria from public.centros_custo where id = p_centro), true)
    when 'operacional' then coalesce((select grupo in ('preventiva', 'corretiva', 'quebra', 'desgaste_prematuro')
                                      from public.categorias where id = p_categoria), false)
                        and not coalesce((select restrito_diretoria from public.centros_custo where id = p_centro), true)
    else false end;
$$;

-- Pode dar baixa (pagar) contas deste centro de custo?
create or replace function public.pode_pagar(p_centro uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case public.perfil_atual()
    when 'admin' then true
    when 'financeiro' then not coalesce((select restrito_diretoria from public.centros_custo where id = p_centro), true)
    when 'diretoria' then coalesce((select restrito_diretoria from public.centros_custo where id = p_centro), false)
    else false end;
$$;

create or replace function public.pode_ver_cartao(p_uso_diretoria boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select public.tem_perfil('admin', 'diretoria') or (public.tem_perfil('financeiro') and not p_uso_diretoria);
$$;

-- -------------------------------------------------------------------------------------
-- 5. DESPESAS, PARCELAS, FATURAS E RECORRÊNCIAS
-- -------------------------------------------------------------------------------------
create table public.despesas_recorrentes (
  id uuid primary key default gen_random_uuid(),
  descricao text not null,
  categoria_id uuid not null references public.categorias(id),
  centro_custo_id uuid not null references public.centros_custo(id),
  fornecedor_id uuid references public.suppliers(id),
  valor_previsto numeric(12,2) not null check (valor_previsto > 0),
  forma_pagamento text not null check (forma_pagamento in ('boleto', 'cartao_credito', 'pix', 'transferencia', 'dinheiro', 'outros')),
  cartao_id uuid references public.cartoes(id),
  dia_vencimento integer not null check (dia_vencimento between 1 and 31),
  inicio date not null,
  fim date,
  antecedencia_dias integer not null default 10 check (antecedencia_dias between 0 and 60),
  ultima_competencia date,
  ativo boolean not null default true,
  observacoes text,
  criado_por uuid references auth.users(id),
  alterado_por uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fim is null or fim >= inicio),
  check ((forma_pagamento = 'cartao_credito') = (cartao_id is not null))
);

create sequence public.despesas_numero_seq;

create table public.despesas (
  id uuid primary key default gen_random_uuid(),
  numero text not null unique
    default ('DESP-' || to_char(now() at time zone 'America/Fortaleza', 'YYYY') || '-' || lpad(nextval('public.despesas_numero_seq')::text, 5, '0')),
  data_compra date not null,
  descricao text not null check (length(trim(descricao)) > 0),
  categoria_id uuid not null references public.categorias(id),
  centro_custo_id uuid not null references public.centros_custo(id),
  fornecedor_id uuid references public.suppliers(id),
  documento_fornecedor text,
  tipo_documento text not null default 'nota_fiscal'
    check (tipo_documento in ('nota_fiscal', 'recibo', 'boleto', 'cupom_fiscal', 'fatura', 'contrato', 'outro')),
  numero_documento text,
  valor_total numeric(12,2) not null check (valor_total > 0),
  forma_pagamento text not null check (forma_pagamento in ('boleto', 'cartao_credito', 'pix', 'transferencia', 'dinheiro', 'outros')),
  cartao_id uuid references public.cartoes(id),
  qtd_parcelas integer not null default 1 check (qtd_parcelas between 1 and 48),
  primeiro_vencimento date,
  natureza text not null default 'variavel' check (natureza in ('fixa', 'variavel')),
  recorrencia_id uuid references public.despesas_recorrentes(id) on delete set null,
  competencia_recorrencia date,
  veiculo_id uuid references public.vehicles(id) on delete restrict,
  ordem_servico_id uuid unique references public.maintenance_orders(id) on delete restrict,
  responsavel_compra text,
  origem text not null default 'manual' check (origem in ('manual', 'ordem_servico', 'recorrencia')),
  status text not null default 'ativa' check (status in ('ativa', 'cancelada')),
  motivo_cancelamento text,
  observacoes text,
  criado_por uuid references auth.users(id),
  alterado_por uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((forma_pagamento = 'cartao_credito') = (cartao_id is not null)),
  check (status <> 'cancelada' or coalesce(length(trim(motivo_cancelamento)), 0) > 0),
  unique (recorrencia_id, competencia_recorrencia)
);
comment on table public.despesas is 'Registro único de cada gasto. Relatórios de custo somam esta tabela pela data_compra.';
comment on column public.despesas.ordem_servico_id is 'Uma OS gera ou se liga a no máximo uma despesa (regra de não duplicação).';
create index despesas_data_idx on public.despesas (data_compra);
create index despesas_veiculo_idx on public.despesas (veiculo_id);
create index despesas_fornecedor_idx on public.despesas (fornecedor_id);
create index despesas_categoria_idx on public.despesas (categoria_id);

create table public.faturas_cartao (
  id uuid primary key default gen_random_uuid(),
  cartao_id uuid not null references public.cartoes(id),
  competencia date not null check (competencia = date_trunc('month', competencia)::date),
  data_fechamento date not null,
  data_vencimento date not null,
  status text not null default 'aberta' check (status in ('aberta', 'paga')),
  data_pagamento date,
  pago_por uuid references auth.users(id),
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cartao_id, competencia),
  check (status <> 'paga' or (data_pagamento is not null and pago_por is not null))
);
comment on table public.faturas_cartao is 'Agrupa parcelas de cartão. Não é despesa: o valor é a soma das parcelas.';

create table public.parcelas (
  id uuid primary key default gen_random_uuid(),
  despesa_id uuid not null references public.despesas(id) on delete cascade,
  numero integer not null check (numero >= 1),
  total integer not null check (total >= 1),
  valor numeric(12,2) not null check (valor > 0),
  data_vencimento date not null,
  data_emissao date,
  linha_digitavel text,
  pix_copia_cola text,
  chave_pix text,
  identificacao_transacao text,
  fatura_id uuid references public.faturas_cartao(id),
  status text not null default 'aberta' check (status in ('aberta', 'paga', 'cancelada')),
  data_pagamento date,
  valor_pago numeric(12,2) check (valor_pago is null or valor_pago >= 0),
  pago_por uuid references auth.users(id),
  pago_em timestamptz,
  estorno_motivo text,
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (despesa_id, numero),
  check (numero <= total),
  check (status <> 'paga' or (data_pagamento is not null and valor_pago is not null and pago_por is not null))
);
comment on column public.parcelas.pix_copia_cola is 'Código PIX copia e cola da cobrança (quando o fornecedor envia QR Code).';
comment on column public.parcelas.chave_pix is 'Chave PIX usada no pagamento; preenchida com a chave do fornecedor quando a forma é PIX.';
comment on column public.parcelas.identificacao_transacao is 'Número do boleto, ID (E2E) do PIX ou da transferência.';
comment on table public.parcelas is 'Base de contas a pagar. Relatórios de pagamento somam esta tabela; nunca somar com despesas.';
create index parcelas_vencimento_idx on public.parcelas (data_vencimento) where status = 'aberta';
create index parcelas_fatura_idx on public.parcelas (fatura_id);

-- 5.1 Validação da despesa ------------------------------------------------------------
create or replace function public.fn_despesas_valida()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_cat public.categorias;
  v_forn public.suppliers;
  v_cartao public.cartoes;
  v_centro public.centros_custo;
begin
  select * into v_cat from public.categorias where id = new.categoria_id;
  select * into v_centro from public.centros_custo where id = new.centro_custo_id;
  if tg_op = 'INSERT' or new.categoria_id is distinct from old.categoria_id then
    if not v_cat.ativo then raise exception 'Categoria inativa.'; end if;
  end if;
  if tg_op = 'INSERT' or new.centro_custo_id is distinct from old.centro_custo_id then
    if not v_centro.ativo then raise exception 'Centro de custo inativo.'; end if;
  end if;
  if v_cat.exige_veiculo and new.veiculo_id is null then
    raise exception 'Informe a placa do caminhão para a categoria "%".', v_cat.nome;
  end if;
  if new.fornecedor_id is null and not v_cat.fornecedor_opcional then
    raise exception 'Informe o fornecedor.';
  end if;
  if new.fornecedor_id is not null and (tg_op = 'INSERT' or new.fornecedor_id is distinct from old.fornecedor_id) then
    select * into v_forn from public.suppliers where id = new.fornecedor_id;
    new.documento_fornecedor := v_forn.cnpj_cpf;
  end if;
  if new.cartao_id is not null then
    select * into v_cartao from public.cartoes where id = new.cartao_id;
    if (tg_op = 'INSERT' or new.cartao_id is distinct from old.cartao_id) and not v_cartao.ativo then
      raise exception 'Cartão inativo.';
    end if;
    if v_cartao.uso_diretoria and not v_centro.restrito_diretoria then
      raise exception 'Cartão da diretoria só pode ser usado em despesas da diretoria.';
    end if;
  end if;
  if new.forma_pagamento <> 'cartao_credito' and new.primeiro_vencimento is null then
    new.primeiro_vencimento := new.data_compra;
  end if;
  if new.primeiro_vencimento is not null and new.primeiro_vencimento < new.data_compra - 366 then
    raise exception 'Vencimento inconsistente com a data da compra.';
  end if;
  if new.data_compra > (now() at time zone 'America/Fortaleza')::date + 31 then
    raise exception 'Data da compra no futuro.';
  end if;
  return new;
end;
$$;

-- 5.2 Geração de parcelas -------------------------------------------------------------
-- Fatura (cria se não existir) do cartão para a competência informada.
create or replace function public.obter_fatura(p_cartao uuid, p_competencia date)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_cartao public.cartoes;
  v_id uuid;
  v_venc date;
  v_fech date;
begin
  select id into v_id from public.faturas_cartao where cartao_id = p_cartao and competencia = p_competencia;
  if v_id is not null then return v_id; end if;
  select * into v_cartao from public.cartoes where id = p_cartao;
  v_venc := public.data_no_mes(p_competencia, v_cartao.dia_vencimento);
  v_fech := case when v_cartao.dia_fechamento < v_cartao.dia_vencimento
                 then public.data_no_mes(p_competencia, v_cartao.dia_fechamento)
                 else public.data_no_mes((p_competencia - interval '1 month')::date, v_cartao.dia_fechamento) end;
  insert into public.faturas_cartao (cartao_id, competencia, data_fechamento, data_vencimento)
  values (p_cartao, p_competencia, v_fech, v_venc)
  on conflict (cartao_id, competencia) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.faturas_cartao where cartao_id = p_cartao and competencia = p_competencia;
  end if;
  return v_id;
end;
$$;

-- Competência (mês de vencimento) da primeira fatura de uma compra no cartão.
-- Compra no dia do fechamento ou depois entra na fatura seguinte.
create or replace function public.competencia_primeira_fatura(p_cartao uuid, p_data_compra date)
returns date language plpgsql stable security definer set search_path = public as $$
declare
  v_cartao public.cartoes;
  v_mes_fech date;
begin
  select * into v_cartao from public.cartoes where id = p_cartao;
  v_mes_fech := date_trunc('month', p_data_compra)::date;
  if p_data_compra >= public.data_no_mes(v_mes_fech, v_cartao.dia_fechamento) then
    v_mes_fech := (v_mes_fech + interval '1 month')::date;
  end if;
  -- vencimento no mesmo mês do fechamento quando o dia de vencimento é maior; senão no mês seguinte
  if v_cartao.dia_vencimento > v_cartao.dia_fechamento then
    return v_mes_fech;
  end if;
  return (v_mes_fech + interval '1 month')::date;
end;
$$;

create or replace function public.gerar_parcelas(p_despesa uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  d public.despesas;
  v_base numeric(12,2);
  v_resto numeric(12,2);
  v_comp date;
  v_fatura uuid;
  v_venc date;
  i int;
begin
  select * into d from public.despesas where id = p_despesa;
  if exists (select 1 from public.parcelas where despesa_id = p_despesa and status = 'paga') then
    raise exception 'Despesa com parcela paga: as parcelas não podem ser recriadas.';
  end if;
  perform set_config('unic.gerando_parcelas', 'on', true);
  delete from public.parcelas where despesa_id = p_despesa;
  if d.status = 'cancelada' then
    perform set_config('unic.gerando_parcelas', 'off', true);
    return;
  end if;
  v_base := trunc(d.valor_total / d.qtd_parcelas, 2);
  v_resto := d.valor_total - v_base * d.qtd_parcelas;
  if d.cartao_id is not null then
    v_comp := public.competencia_primeira_fatura(d.cartao_id, d.data_compra);
  end if;
  for i in 1..d.qtd_parcelas loop
    v_fatura := null;
    if d.cartao_id is not null then
      v_fatura := public.obter_fatura(d.cartao_id, (v_comp + make_interval(months => i - 1))::date);
      select data_vencimento into v_venc from public.faturas_cartao where id = v_fatura;
    else
      v_venc := public.data_no_mes((d.primeiro_vencimento + make_interval(months => i - 1))::date,
                                   extract(day from d.primeiro_vencimento)::int);
    end if;
    insert into public.parcelas (despesa_id, numero, total, valor, data_vencimento, fatura_id, chave_pix)
    values (p_despesa, i, d.qtd_parcelas,
            v_base + case when i = d.qtd_parcelas then v_resto else 0 end, v_venc, v_fatura,
            case when d.forma_pagamento = 'pix' then (select chave_pix from public.suppliers where id = d.fornecedor_id) end);
  end loop;
  perform set_config('unic.gerando_parcelas', 'off', true);
end;
$$;

create or replace function public.fn_despesas_apos()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.gerar_parcelas(new.id);
  elsif new.status = 'cancelada' and old.status <> 'cancelada' then
    if exists (select 1 from public.parcelas where despesa_id = new.id and status = 'paga') and not public.is_admin() then
      raise exception 'Despesa com parcela paga: somente o administrador pode cancelar.';
    end if;
    perform set_config('unic.gerando_parcelas', 'on', true);
    update public.parcelas set status = 'cancelada' where despesa_id = new.id and status = 'aberta';
    perform set_config('unic.gerando_parcelas', 'off', true);
  elsif new.status = 'ativa' and old.status = 'cancelada' then
    raise exception 'Despesa cancelada não pode ser reativada. Lance uma nova despesa.';
  elsif (new.valor_total, new.qtd_parcelas, new.forma_pagamento, new.cartao_id, new.primeiro_vencimento, new.data_compra)
        is distinct from (old.valor_total, old.qtd_parcelas, old.forma_pagamento, old.cartao_id, old.primeiro_vencimento, old.data_compra) then
    if exists (select 1 from public.parcelas where despesa_id = new.id and status = 'paga') then
      raise exception 'Despesa com parcela paga: valor, parcelas, forma de pagamento e datas não podem ser alterados.';
    end if;
    perform public.gerar_parcelas(new.id);
  end if;
  return null;
end;
$$;

create or replace function public.fn_despesas_exclusao()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Somente o administrador pode excluir despesas.';
  end if;
  if exists (select 1 from public.parcelas where despesa_id = old.id and status = 'paga') then
    raise exception 'Despesa com parcela paga não pode ser excluída. Use o cancelamento.';
  end if;
  perform set_config('unic.gerando_parcelas', 'on', true);
  return old;
end;
$$;

-- 5.3 Guarda das parcelas -------------------------------------------------------------
create or replace function public.fn_parcelas_guarda()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_sistema boolean := coalesce(current_setting('unic.gerando_parcelas', true), 'off') = 'on';
begin
  if v_sistema then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    raise exception 'Parcelas são geradas automaticamente a partir da despesa.';
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Parcelas não podem ser excluídas diretamente. Altere ou cancele a despesa.';
  end if;
  -- UPDATE
  if (new.despesa_id, new.numero, new.total, new.fatura_id) is distinct from (old.despesa_id, old.numero, old.total, old.fatura_id) then
    raise exception 'Campos de controle da parcela não podem ser alterados.';
  end if;
  if old.status = 'cancelada' then
    raise exception 'Parcela cancelada não pode ser alterada.';
  end if;
  if old.status = 'paga' and new.status = 'paga' then
    if (new.valor, new.data_vencimento, new.data_pagamento, new.valor_pago) is distinct from
       (old.valor, old.data_vencimento, old.data_pagamento, old.valor_pago) then
      raise exception 'Parcela paga não pode ser alterada. Estorne a baixa primeiro.';
    end if;
  end if;
  if old.status = 'paga' and new.status <> 'paga' then
    -- estorno: só administrador, com motivo; não volta a contar como pendente sem registro
    if not public.is_admin() then
      raise exception 'Somente o administrador pode estornar um pagamento.';
    end if;
    if coalesce(length(trim(new.estorno_motivo)), 0) = 0 then
      raise exception 'Informe o motivo do estorno.';
    end if;
    if new.status <> 'aberta' then
      raise exception 'Estorno volta a parcela para aberta.';
    end if;
    new.data_pagamento := null; new.valor_pago := null; new.pago_por := null; new.pago_em := null;
  end if;
  if new.status = 'cancelada' and old.status <> 'cancelada' then
    raise exception 'Para cancelar, cancele a despesa.';
  end if;
  if old.status = 'aberta' and new.status = 'paga' then
    if old.fatura_id is not null and coalesce(current_setting('unic.pagando_fatura', true), 'off') <> 'on' then
      raise exception 'Parcelas de cartão são pagas pela fatura.';
    end if;
    new.pago_por := auth.uid();
    new.pago_em := now();
    new.valor_pago := coalesce(new.valor_pago, new.valor);
    if new.data_pagamento is null then
      raise exception 'Informe a data do pagamento.';
    end if;
    if new.data_pagamento > (now() at time zone 'America/Fortaleza')::date then
      raise exception 'Data do pagamento no futuro.';
    end if;
  end if;
  if new.status = 'aberta' and (new.valor is distinct from old.valor) then
    raise exception 'O valor das parcelas é ajustado pela função ajustar_parcelas, que mantém a soma igual ao total da despesa.';
  end if;
  if new.fatura_id is not null and new.data_vencimento is distinct from old.data_vencimento then
    raise exception 'O vencimento de parcela de cartão segue a fatura.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Atualiza o status da fatura quando suas parcelas mudam.
create or replace function public.fn_parcelas_fatura_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_fatura uuid := coalesce(new.fatura_id, old.fatura_id);
begin
  if v_fatura is null then return null; end if;
  update public.faturas_cartao f
     set status = case when exists (select 1 from public.parcelas p where p.fatura_id = f.id and p.status = 'aberta')
                       then 'aberta' else 'paga' end,
         data_pagamento = case when exists (select 1 from public.parcelas p where p.fatura_id = f.id and p.status = 'aberta')
                               then null else coalesce(f.data_pagamento, (select max(data_pagamento) from public.parcelas p where p.fatura_id = f.id)) end,
         pago_por = case when exists (select 1 from public.parcelas p where p.fatura_id = f.id and p.status = 'aberta')
                         then null else coalesce(f.pago_por, auth.uid()) end,
         updated_at = now()
   where f.id = v_fatura
     and exists (select 1 from public.parcelas p where p.fatura_id = f.id and p.status <> 'cancelada');
  return null;
end;
$$;

-- Soma das parcelas não canceladas = valor total da despesa (checada no fim da transação).
create or replace function public.fn_parcelas_soma()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_despesa uuid := coalesce(new.despesa_id, old.despesa_id);
  d public.despesas;
  v_soma numeric(12,2);
begin
  select * into d from public.despesas where id = v_despesa;
  if not found or d.status = 'cancelada' then return null; end if;
  select coalesce(sum(valor), 0) into v_soma from public.parcelas where despesa_id = v_despesa and status <> 'cancelada';
  if v_soma <> d.valor_total then
    raise exception 'A soma das parcelas (%) difere do valor da despesa (%).', v_soma, d.valor_total;
  end if;
  return null;
end;
$$;

create trigger trg_despesas_autoria before insert or update on public.despesas
  for each row execute function public.fn_autoria();
create trigger trg_despesas_valida before insert or update on public.despesas
  for each row execute function public.fn_despesas_valida();
create trigger trg_despesas_apos after insert or update on public.despesas
  for each row execute function public.fn_despesas_apos();
create trigger trg_despesas_exclusao before delete on public.despesas
  for each row execute function public.fn_despesas_exclusao();
create trigger trg_parcelas_guarda before insert or update or delete on public.parcelas
  for each row execute function public.fn_parcelas_guarda();
create trigger trg_parcelas_fatura after insert or update or delete on public.parcelas
  for each row execute function public.fn_parcelas_fatura_status();
create constraint trigger trg_parcelas_soma after insert or update or delete on public.parcelas
  deferrable initially deferred for each row execute function public.fn_parcelas_soma();
create trigger trg_recorrentes_autoria before insert or update on public.despesas_recorrentes
  for each row execute function public.fn_autoria();

-- 5.4 Operações financeiras (chamadas pelo aplicativo) --------------------------------
-- Baixa de uma parcela (fora de cartão).
create or replace function public.pagar_parcela(p_parcela uuid, p_data date, p_valor_pago numeric default null,
                                                p_identificacao text default null)
returns void language plpgsql security invoker set search_path = public as $$
begin
  update public.parcelas
     set status = 'paga', data_pagamento = p_data, valor_pago = coalesce(p_valor_pago, valor),
         identificacao_transacao = coalesce(p_identificacao, identificacao_transacao)
   where id = p_parcela and status = 'aberta';
  if not found then
    raise exception 'Parcela não encontrada, sem permissão ou já paga.';
  end if;
end;
$$;

-- Pagamento da fatura do cartão: baixa todas as parcelas dela. Não cria despesa nova.
create or replace function public.pagar_fatura(p_fatura uuid, p_data date)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uso_dir boolean;
begin
  select c.uso_diretoria into v_uso_dir from public.faturas_cartao f join public.cartoes c on c.id = f.cartao_id where f.id = p_fatura;
  if not found then raise exception 'Fatura não encontrada.'; end if;
  if not (public.is_admin() or (v_uso_dir and public.tem_perfil('diretoria')) or (not v_uso_dir and public.tem_perfil('financeiro'))) then
    raise exception 'Sem permissão para pagar esta fatura.';
  end if;
  perform set_config('unic.pagando_fatura', 'on', true);
  update public.parcelas set status = 'paga', data_pagamento = p_data, valor_pago = valor
   where fatura_id = p_fatura and status = 'aberta';
  perform set_config('unic.pagando_fatura', 'off', true);
end;
$$;

-- Estorno de baixa (somente administrador).
create or replace function public.estornar_pagamento(p_parcela uuid, p_motivo text)
returns void language plpgsql security invoker set search_path = public as $$
begin
  update public.parcelas set status = 'aberta', estorno_motivo = p_motivo where id = p_parcela and status = 'paga';
  if not found then raise exception 'Parcela não encontrada ou não está paga.'; end if;
end;
$$;

-- Ajuste de valores/vencimentos de todas as parcelas de uma vez (soma deve fechar).
-- p_parcelas: [{"numero":1,"valor":100.00,"vencimento":"2026-12-10"}, ...]
create or replace function public.ajustar_parcelas(p_despesa uuid, p_parcelas jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  d public.despesas;
  item jsonb;
  v_soma numeric(12,2) := 0;
begin
  select * into d from public.despesas where id = p_despesa;
  if not found or not public.pode_editar_lancamento(d.centro_custo_id, d.categoria_id) then
    raise exception 'Despesa não encontrada ou sem permissão.';
  end if;
  if d.cartao_id is not null then raise exception 'Parcelas de cartão seguem as faturas e não podem ser ajustadas.'; end if;
  if exists (select 1 from public.parcelas where despesa_id = p_despesa and status = 'paga') then
    raise exception 'Despesa com parcela paga não pode ter parcelas ajustadas.';
  end if;
  if jsonb_array_length(p_parcelas) <> d.qtd_parcelas then
    raise exception 'Informe as % parcelas.', d.qtd_parcelas;
  end if;
  for item in select * from jsonb_array_elements(p_parcelas) loop
    if (item ->> 'valor')::numeric <= 0 then raise exception 'Valor de parcela deve ser maior que zero.'; end if;
    v_soma := v_soma + (item ->> 'valor')::numeric;
  end loop;
  if v_soma <> d.valor_total then
    raise exception 'A soma das parcelas (%) precisa ser igual ao valor total (%).', v_soma, d.valor_total;
  end if;
  perform set_config('unic.gerando_parcelas', 'on', true);
  for item in select * from jsonb_array_elements(p_parcelas) loop
    update public.parcelas set valor = (item ->> 'valor')::numeric,
                               data_vencimento = coalesce((item ->> 'vencimento')::date, data_vencimento),
                               updated_at = now()
     where despesa_id = p_despesa and numero = (item ->> 'numero')::int;
  end loop;
  perform set_config('unic.gerando_parcelas', 'off', true);
end;
$$;

-- -------------------------------------------------------------------------------------
-- 6. ORDENS DE SERVIÇO E OCORRÊNCIAS (ampliação)
-- -------------------------------------------------------------------------------------
alter table public.maintenance_orders drop constraint if exists maintenance_orders_tipo_check;
alter table public.maintenance_orders add constraint maintenance_orders_tipo_check
  check (tipo in ('preventiva', 'corretiva', 'quebra', 'desgaste_prematuro'));
alter table public.maintenance_orders add column if not exists categoria_id uuid references public.categorias(id);
alter table public.maintenance_orders add column if not exists data_ocorrencia date;
alter table public.maintenance_orders add column if not exists data_servico date;

create sequence public.ocorrencias_protocolo_seq;
alter table public.corrective_issues add column if not exists protocolo text unique
  default ('OC-' || to_char(now() at time zone 'America/Fortaleza', 'YYYY') || '-' || lpad(nextval('public.ocorrencias_protocolo_seq')::text, 5, '0'));
update public.corrective_issues set protocolo = default where protocolo is null;
alter table public.corrective_issues alter column protocolo set not null;
alter table public.corrective_issues add column if not exists id_dispositivo uuid unique;
alter table public.corrective_issues add column if not exists tipo text check (tipo is null or tipo in
  ('quebra_mecanica', 'falha_eletrica', 'problema_hidraulico', 'problema_motor', 'problema_transmissao',
   'problema_betoneira', 'avaria_estrutural', 'problema_pneus', 'desgaste_prematuro', 'outros'));
alter table public.corrective_issues add column if not exists local_operacao text;
alter table public.corrective_issues add column if not exists motorista text;
alter table public.corrective_issues add column if not exists pode_operar boolean;
alter table public.corrective_issues add column if not exists atendimento_imediato boolean;
alter table public.corrective_issues add column if not exists registrado_em timestamptz not null default now();
alter table public.corrective_issues add column if not exists sincronizado_em timestamptz not null default now();
alter table public.corrective_issues add column if not exists latitude numeric(9,6) check (latitude is null or latitude between -90 and 90);
alter table public.corrective_issues add column if not exists longitude numeric(9,6) check (longitude is null or longitude between -180 and 180);
alter table public.corrective_issues add column if not exists precisao_m numeric;
alter table public.corrective_issues add column if not exists cidade text;
alter table public.corrective_issues add column if not exists uf text check (uf is null or uf ~ '^[A-Z]{2}$');
alter table public.corrective_issues add column if not exists local_manual text;
alter table public.corrective_issues add column if not exists criado_por uuid references auth.users(id) default auth.uid();
-- Status da especificação (seção 12.6). Os valores antigos (aberto, em_ordem, resolvido)
-- continuam aceitos até a etapa 6, quando as telas de ocorrência forem refeitas.
alter table public.corrective_issues drop constraint if exists corrective_issues_status_check;
alter table public.corrective_issues add constraint corrective_issues_status_check check (status in
  ('aberto', 'em_ordem', 'resolvido',
   'nova', 'em_analise', 'aguardando_orcamento', 'aguardando_aprovacao', 'aguardando_pecas', 'em_manutencao', 'concluida', 'cancelada'));

create table public.ocorrencia_status_historico (
  id uuid primary key default gen_random_uuid(),
  ocorrencia_id uuid not null references public.corrective_issues(id) on delete cascade,
  status_anterior text,
  status_novo text not null,
  usuario_id uuid references auth.users(id) default auth.uid(),
  observacao text,
  created_at timestamptz not null default now()
);

create or replace function public.fn_ocorrencia_historico()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.ocorrencia_status_historico (ocorrencia_id, status_anterior, status_novo)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status);
  end if;
  return null;
end;
$$;
create trigger trg_ocorrencia_historico after insert or update on public.corrective_issues
  for each row execute function public.fn_ocorrencia_historico();

-- -------------------------------------------------------------------------------------
-- 7. ANEXOS, NOTIFICAÇÕES
-- -------------------------------------------------------------------------------------
alter table public.attachments drop constraint if exists attachments_entity_type_check;
alter table public.attachments add constraint attachments_entity_type_check check (entity_type in
  ('problema', 'ordem', 'veiculo', 'despesa', 'parcela', 'fatura', 'fornecedor'));
alter table public.attachments drop constraint if exists attachments_tipo_check;
alter table public.attachments add constraint attachments_tipo_check check (tipo in
  ('foto', 'video', 'documento', 'orcamento', 'nota_fiscal', 'boleto', 'comprovante'));
alter table public.attachments add column if not exists momento text check (momento is null or momento in ('antes', 'depois'));
alter table public.attachments add column if not exists tamanho_bytes bigint;
alter table public.attachments add column if not exists formato text;
alter table public.attachments add column if not exists id_dispositivo uuid unique;
alter table public.attachments add column if not exists criado_por uuid references auth.users(id) default auth.uid();

create table public.notificacoes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null,
  titulo text not null,
  mensagem text,
  link text,
  lida_em timestamptz,
  created_at timestamptz not null default now()
);
create index notificacoes_usuario_idx on public.notificacoes (usuario_id, lida_em);

create table public.assinaturas_push (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  endpoint text not null unique,
  chave_p256dh text not null,
  chave_auth text not null,
  created_at timestamptz not null default now()
);

-- -------------------------------------------------------------------------------------
-- 8. PERMISSÕES (RLS) DAS TABELAS NOVAS
-- -------------------------------------------------------------------------------------
alter table public.centros_custo enable row level security;
alter table public.categorias enable row level security;
alter table public.cartoes enable row level security;
alter table public.despesas enable row level security;
alter table public.parcelas enable row level security;
alter table public.faturas_cartao enable row level security;
alter table public.despesas_recorrentes enable row level security;
alter table public.ocorrencia_status_historico enable row level security;
alter table public.notificacoes enable row level security;
alter table public.assinaturas_push enable row level security;

create policy leitura on public.centros_custo for select to authenticated using (public.is_aprovado());
create policy escrita_admin on public.centros_custo for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy leitura on public.categorias for select to authenticated using (public.is_aprovado());
create policy escrita_admin on public.categorias for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy leitura on public.cartoes for select to authenticated using (public.pode_ver_cartao(uso_diretoria));
create policy inclusao on public.cartoes for insert to authenticated
  with check (public.is_admin() or (uso_diretoria and public.tem_perfil('diretoria')) or (not uso_diretoria and public.tem_perfil('financeiro')));
create policy alteracao on public.cartoes for update to authenticated
  using (public.is_admin() or (uso_diretoria and public.tem_perfil('diretoria')) or (not uso_diretoria and public.tem_perfil('financeiro')))
  with check (public.is_admin() or (uso_diretoria and public.tem_perfil('diretoria')) or (not uso_diretoria and public.tem_perfil('financeiro')));
create policy exclusao_admin on public.cartoes for delete to authenticated using (public.is_admin());

create policy leitura on public.despesas for select to authenticated
  using (public.pode_ver_lancamento(centro_custo_id, categoria_id));
create policy inclusao on public.despesas for insert to authenticated
  with check (public.pode_editar_lancamento(centro_custo_id, categoria_id));
create policy alteracao on public.despesas for update to authenticated
  using (public.pode_editar_lancamento(centro_custo_id, categoria_id))
  with check (public.pode_editar_lancamento(centro_custo_id, categoria_id));
create policy exclusao_admin on public.despesas for delete to authenticated using (public.is_admin());

create policy leitura on public.parcelas for select to authenticated
  using (exists (select 1 from public.despesas d where d.id = despesa_id
                 and public.pode_ver_lancamento(d.centro_custo_id, d.categoria_id)));
create policy baixa on public.parcelas for update to authenticated
  using (exists (select 1 from public.despesas d where d.id = despesa_id and public.pode_pagar(d.centro_custo_id)))
  with check (exists (select 1 from public.despesas d where d.id = despesa_id and public.pode_pagar(d.centro_custo_id)));

create policy leitura on public.faturas_cartao for select to authenticated
  using (exists (select 1 from public.cartoes c where c.id = cartao_id and public.pode_ver_cartao(c.uso_diretoria)));

create policy leitura on public.despesas_recorrentes for select to authenticated
  using (public.pode_ver_lancamento(centro_custo_id, categoria_id));
create policy escrita on public.despesas_recorrentes for all to authenticated
  using (public.pode_editar_lancamento(centro_custo_id, categoria_id) and not public.tem_perfil('operacional'))
  with check (public.pode_editar_lancamento(centro_custo_id, categoria_id) and not public.tem_perfil('operacional'));

create policy leitura on public.ocorrencia_status_historico for select to authenticated using (public.is_aprovado());

create policy proprias on public.notificacoes for select to authenticated using (usuario_id = auth.uid());
create policy marcar_lida on public.notificacoes for update to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());

create policy proprias on public.assinaturas_push for all to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());

-- O papel anon (sem login) deixa de ter qualquer acesso aos dados.
revoke all on all tables in schema public from anon;
grant select on public.app_config to anon;

-- Funções internas não são chamáveis pelo aplicativo.
revoke execute on function public.gerar_parcelas(uuid) from public, anon, authenticated;
revoke execute on function public.obter_fatura(uuid, date) from public, anon, authenticated;
revoke execute on function public.fn_despesas_valida() from public, anon, authenticated;
revoke execute on function public.fn_despesas_apos() from public, anon, authenticated;
revoke execute on function public.fn_despesas_exclusao() from public, anon, authenticated;
revoke execute on function public.fn_parcelas_guarda() from public, anon, authenticated;
revoke execute on function public.fn_parcelas_fatura_status() from public, anon, authenticated;
revoke execute on function public.fn_parcelas_soma() from public, anon, authenticated;
revoke execute on function public.fn_ocorrencia_historico() from public, anon, authenticated;
revoke execute on function public.pagar_parcela(uuid, date, numeric, text) from public, anon;
revoke execute on function public.pagar_fatura(uuid, date) from public, anon;
revoke execute on function public.estornar_pagamento(uuid, text) from public, anon;
revoke execute on function public.ajustar_parcelas(uuid, jsonb) from public, anon;

-- -------------------------------------------------------------------------------------
-- 9. AUDITORIA E updated_at
-- -------------------------------------------------------------------------------------
create trigger trg_auditoria after insert or update or delete on public.centros_custo for each row execute function public.fn_auditoria();
create trigger trg_auditoria after insert or update or delete on public.categorias for each row execute function public.fn_auditoria();
create trigger trg_auditoria after insert or update or delete on public.cartoes for each row execute function public.fn_auditoria();
create trigger trg_auditoria after insert or update or delete on public.despesas for each row execute function public.fn_auditoria();
create trigger trg_auditoria after insert or update or delete on public.parcelas for each row execute function public.fn_auditoria();
create trigger trg_auditoria after insert or update or delete on public.faturas_cartao for each row execute function public.fn_auditoria();
create trigger trg_auditoria after insert or update or delete on public.despesas_recorrentes for each row execute function public.fn_auditoria();
create trigger trg_auditoria after insert or update or delete on public.attachments for each row execute function public.fn_auditoria();
create trigger trg_auditoria after insert or update or delete on public.app_config for each row execute function public.fn_auditoria();

create trigger trg_centros_custo_updated_at before update on public.centros_custo for each row execute function public.set_updated_at();
create trigger trg_categorias_updated_at before update on public.categorias for each row execute function public.set_updated_at();
create trigger trg_cartoes_updated_at before update on public.cartoes for each row execute function public.set_updated_at();
create trigger trg_faturas_updated_at before update on public.faturas_cartao for each row execute function public.set_updated_at();

-- -------------------------------------------------------------------------------------
-- 10. CONSULTAS BASE (respeitam as permissões de quem consulta)
-- -------------------------------------------------------------------------------------
create view public.v_despesas with (security_invoker = true) as
select d.id, d.numero, d.data_compra, d.descricao, d.valor_total, d.forma_pagamento, d.qtd_parcelas,
       d.tipo_documento, d.numero_documento, d.natureza, d.origem, d.status,
       c.id as categoria_id, c.nome as categoria, c.grupo,
       cc.id as centro_custo_id, cc.codigo as centro_custo_codigo, cc.nome as centro_custo,
       f.id as fornecedor_id, f.nome as fornecedor, d.documento_fornecedor,
       v.id as veiculo_id, v.identificador as placa, v.numero_interno,
       d.cartao_id, ca.nome as cartao, d.ordem_servico_id, d.responsavel_compra,
       d.criado_por, d.created_at
from public.despesas d
join public.categorias c on c.id = d.categoria_id
join public.centros_custo cc on cc.id = d.centro_custo_id
left join public.suppliers f on f.id = d.fornecedor_id
left join public.vehicles v on v.id = d.veiculo_id
left join public.cartoes ca on ca.id = d.cartao_id;

-- Contas a pagar: parcelas fora de cartão + faturas de cartão (uma linha por fatura).
create view public.v_contas_a_pagar with (security_invoker = true) as
select 'parcela'::text as tipo_linha, p.id, d.id as despesa_id, d.numero as despesa_numero,
       f.nome as fornecedor, d.descricao, c.nome as categoria, c.grupo, cc.nome as centro_custo,
       v.identificador as placa, p.numero || '/' || p.total as parcela, p.valor, d.forma_pagamento,
       p.data_vencimento, p.data_pagamento, p.valor_pago, p.linha_digitavel, p.pix_copia_cola, p.chave_pix,
       case when p.status = 'aberta' and p.data_vencimento < (now() at time zone 'America/Fortaleza')::date
            then 'vencida' else p.status end as situacao
from public.parcelas p
join public.despesas d on d.id = p.despesa_id
join public.categorias c on c.id = d.categoria_id
join public.centros_custo cc on cc.id = d.centro_custo_id
left join public.suppliers f on f.id = d.fornecedor_id
left join public.vehicles v on v.id = d.veiculo_id
where p.fatura_id is null and p.status <> 'cancelada'
union all
select 'fatura', fc.id, null, null,
       ca.nome || ' – ' || ca.instituicao, 'Fatura ' || to_char(fc.competencia, 'MM/YYYY'), 'Fatura de cartão', null,
       case when ca.uso_diretoria then 'Diretoria' else null end, null, null,
       sum(p.valor), 'cartao_credito', fc.data_vencimento, fc.data_pagamento,
       case when fc.status = 'paga' then sum(p.valor_pago) end, null, null, null,
       case when fc.status = 'aberta' and fc.data_vencimento < (now() at time zone 'America/Fortaleza')::date
            then 'vencida' else fc.status end
from public.faturas_cartao fc
join public.cartoes ca on ca.id = fc.cartao_id
join public.parcelas p on p.fatura_id = fc.id and p.status <> 'cancelada'
group by fc.id, ca.nome, ca.instituicao, ca.uso_diretoria, fc.competencia, fc.data_vencimento, fc.data_pagamento, fc.status;

-- -------------------------------------------------------------------------------------
-- 11. ARQUIVOS (Storage): área privada, acesso só para usuários aprovados
-- -------------------------------------------------------------------------------------
-- Antes o bucket era público (qualquer pessoa com o link abria o arquivo).
update storage.buckets set public = false, file_size_limit = 20971520 where id = 'attachments';

create policy "anexos_leitura_aprovado" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and public.is_aprovado());
create policy "anexos_envio_aprovado" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and public.is_aprovado());
create policy "anexos_exclusao_admin" on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and public.is_admin());

-- A tabela de anexos não tinha permissão de inclusão: fotos enviadas subiam para o
-- Storage mas o registro do anexo era recusado (por isso nenhum anexo aparecia).
create policy inclusao_aprovado on public.attachments for insert to authenticated
  with check (public.is_aprovado() and criado_por = auth.uid());
