-- Vencimentos enviados pela tarefa diária do computador do escritório (planilha do Nextcloud).
-- Cada envio substitui o anterior na tela; os últimos 30 envios ficam guardados.

create table if not exists public.integracao_tokens (
  nome text primary key,
  token_hash text not null,
  criado_em timestamptz not null default now()
);
alter table public.integracao_tokens enable row level security;
revoke all on public.integracao_tokens from anon, authenticated;

create table if not exists public.planilha_envios (
  id uuid primary key default gen_random_uuid(),
  recebido_em timestamptz not null default now(),
  arquivo text,
  data_referencia date not null,
  qtd_itens int not null default 0
);

create table if not exists public.planilha_vencimentos (
  id uuid primary key default gen_random_uuid(),
  envio_id uuid not null references public.planilha_envios(id) on delete cascade,
  vencimento date not null,
  fornecedor text,
  descricao text,
  placa text,
  nf text,
  forma_pagamento text,
  parcela text,
  valor numeric(14,2),
  observacao text
);
create index if not exists planilha_vencimentos_envio_idx on public.planilha_vencimentos (envio_id, vencimento);

alter table public.planilha_envios enable row level security;
alter table public.planilha_vencimentos enable row level security;

drop policy if exists planilha_envios_leitura on public.planilha_envios;
create policy planilha_envios_leitura on public.planilha_envios
  for select to anon, authenticated using (public.is_aprovado());
drop policy if exists planilha_vencimentos_leitura on public.planilha_vencimentos;
create policy planilha_vencimentos_leitura on public.planilha_vencimentos
  for select to anon, authenticated using (public.is_aprovado());

revoke all on public.planilha_envios, public.planilha_vencimentos from anon, authenticated;
grant select on public.planilha_envios, public.planilha_vencimentos to anon, authenticated;

-- Única porta de entrada para gravar: confere o token (guardado só como hash) e grava o envio.
create or replace function public.receber_vencimentos_planilha(
  p_token text,
  p_arquivo text,
  p_data_referencia date,
  p_itens jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
  v_envio uuid;
  v_qtd int;
begin
  select token_hash into v_hash from integracao_tokens where nome = 'planilha';
  if v_hash is null or p_token is null
     or encode(digest(p_token, 'sha256'), 'hex') <> v_hash then
    raise exception 'token inválido' using errcode = '28000';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then
    raise exception 'itens deve ser uma lista' using errcode = '22023';
  end if;
  v_qtd := jsonb_array_length(p_itens);
  if v_qtd > 2000 then
    raise exception 'no máximo 2000 itens por envio' using errcode = '22023';
  end if;

  insert into planilha_envios (arquivo, data_referencia, qtd_itens)
  values (left(p_arquivo, 200), coalesce(p_data_referencia, current_date), v_qtd)
  returning id into v_envio;

  insert into planilha_vencimentos
    (envio_id, vencimento, fornecedor, descricao, placa, nf, forma_pagamento, parcela, valor, observacao)
  select v_envio, i.vencimento, left(i.fornecedor, 200), left(i.descricao, 500), left(i.placa, 20),
         left(i.nf, 40), left(i.forma_pagamento, 60), left(i.parcela, 20), i.valor, left(i.observacao, 500)
  from jsonb_to_recordset(p_itens) as i(
    vencimento date, fornecedor text, descricao text, placa text, nf text,
    forma_pagamento text, parcela text, valor numeric, observacao text
  );

  delete from planilha_envios
  where id in (select id from planilha_envios order by recebido_em desc offset 30);

  return jsonb_build_object('envio_id', v_envio, 'itens', v_qtd);
end;
$$;

revoke all on function public.receber_vencimentos_planilha(text, text, date, jsonb) from public;
grant execute on function public.receber_vencimentos_planilha(text, text, date, jsonb) to anon, authenticated;
