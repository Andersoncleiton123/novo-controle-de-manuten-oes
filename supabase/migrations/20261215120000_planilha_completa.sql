-- Planilha "Pagamentos e Recebimentos - lançamentos" (aba DESPESAS, Tabela1) espelhada no sistema.
-- O PC envia todas as linhas; o sistema guarda as alterações feitas na web; o PC grava uma cópia
-- da planilha com essas alterações na pasta "alterado" e confirma.
-- Valores ficam em jsonb com chaves canônicas e texto normalizado (datas AAAA-MM-DD, números com 2 casas).

alter table public.planilha_envios add column if not exists tipo text not null default 'vencimentos';
alter table public.planilha_envios add column if not exists colunas jsonb;    -- chave canônica -> título na planilha
alter table public.planilha_envios add column if not exists condicoes jsonb;  -- [{nome, parcelas}] (DADOS VARIAVEIS)

create table if not exists public.planilha_linhas (
  id uuid primary key default gen_random_uuid(),
  envio_id uuid not null references public.planilha_envios(id) on delete cascade,
  linha int not null,
  valores jsonb not null,
  extras jsonb
);
create index if not exists planilha_linhas_envio_idx on public.planilha_linhas (envio_id, linha);
create index if not exists planilha_linhas_valores_idx on public.planilha_linhas using gin (valores jsonb_path_ops);

create table if not exists public.planilha_alteracoes (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('editar', 'novo')),
  linha int,                         -- linha da planilha quando a alteração foi feita (editar)
  chave jsonb not null default '{}', -- campos que identificam a linha original (editar)
  campos jsonb not null,             -- valores novos (chaves canônicas)
  status text not null default 'pendente'
    check (status in ('pendente', 'gravado', 'conflito', 'incorporada', 'cancelada')),
  mensagem text,
  arquivo_alterado text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  gravado_em timestamptz,
  incorporado_em timestamptz
);
create index if not exists planilha_alteracoes_status_idx on public.planilha_alteracoes (status);

alter table public.planilha_linhas enable row level security;
alter table public.planilha_alteracoes enable row level security;

drop policy if exists planilha_linhas_leitura on public.planilha_linhas;
create policy planilha_linhas_leitura on public.planilha_linhas
  for select to anon, authenticated using (public.is_aprovado());

drop policy if exists planilha_alteracoes_leitura on public.planilha_alteracoes;
create policy planilha_alteracoes_leitura on public.planilha_alteracoes
  for select to anon, authenticated using (public.is_aprovado());
drop policy if exists planilha_alteracoes_inclusao on public.planilha_alteracoes;
create policy planilha_alteracoes_inclusao on public.planilha_alteracoes
  for insert to anon, authenticated with check (public.is_aprovado() and status = 'pendente');
drop policy if exists planilha_alteracoes_alteracao on public.planilha_alteracoes;
create policy planilha_alteracoes_alteracao on public.planilha_alteracoes
  for update to anon, authenticated
  using (public.is_aprovado() and status in ('pendente', 'gravado', 'conflito'))
  with check (public.is_aprovado() and status in ('pendente', 'cancelada'));

revoke all on public.planilha_linhas, public.planilha_alteracoes from anon, authenticated;
grant select on public.planilha_linhas to anon, authenticated;
grant select, insert on public.planilha_alteracoes to anon, authenticated;
grant update (campos, status, mensagem, atualizado_em) on public.planilha_alteracoes to anon, authenticated;

-- Último envio completo (todas as linhas).
create or replace function public.planilha_envio_atual() returns uuid
language sql stable security invoker set search_path = public as $$
  select id from planilha_envios where tipo = 'completo' order by recebido_em desc limit 1
$$;

-- Linhas da planilha com as alterações do sistema ainda não incorporadas, mais os lançamentos novos.
-- Uma alteração vale para a linha com a mesma "chave"; havendo mais de uma, prefere a de mesmo número de linha.
create or replace view public.v_planilha with (security_invoker = true) as
with atual as (select public.planilha_envio_atual() as envio_id),
abertas as (
  select * from public.planilha_alteracoes where status in ('pendente', 'gravado', 'conflito')
),
base as (
  select 'l-' || l.id::text as id, 'planilha'::text as origem, l.linha, a.id as alteracao_id, a.status as alteracao_status,
         l.valores || coalesce(a.campos, '{}'::jsonb) as v, l.extras
  from public.planilha_linhas l
  join atual on atual.envio_id = l.envio_id
  left join lateral (
    select x.* from abertas x
    where x.tipo = 'editar' and l.valores @> x.chave
      and (x.linha = l.linha or not exists (
        select 1 from public.planilha_linhas l2
        where l2.envio_id = l.envio_id and l2.linha = x.linha and l2.valores @> x.chave))
    order by x.criado_em desc limit 1
  ) a on true
  union all
  select 'a-' || x.id::text, 'sistema', null, x.id, x.status, x.campos, null
  from abertas x where x.tipo = 'novo'
)
select id, origem, linha, alteracao_id, alteracao_status,
  v->>'tipo' as tipo,
  v->>'centro' as centro,
  nullif(v->>'data', '')::date as data,
  v->>'nf' as nf,
  v->>'fornecedor' as fornecedor,
  v->>'servico' as servico,
  nullif(v->>'valor_compra', '')::numeric as valor_compra,
  v->>'cond_pgto' as cond_pgto,
  nullif(v->>'valor_parcela', '')::numeric as valor_parcela,
  nullif(v->>'vencimento', '')::date as vencimento,
  v->>'parcela' as parcela,
  v->>'despesa' as despesa,
  coalesce(upper(v->>'pago') = 'SIM', false) as pago,
  v->>'banco' as banco,
  nullif(v->>'data_pagamento', '')::date as data_pagamento,
  v as valores,
  extras
from base;

grant select on public.v_planilha to anon, authenticated;

create or replace function public.planilha_token_ok(p_token text) returns boolean
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_hash text;
begin
  select token_hash into v_hash from integracao_tokens where nome = 'planilha';
  return v_hash is not null and p_token is not null and encode(digest(p_token, 'sha256'), 'hex') = v_hash;
end;
$$;
revoke all on function public.planilha_token_ok(text) from public, anon, authenticated;

-- Envio completo da planilha. p_linhas: [{linha, valores:{...}, extras:{...}}]
create or replace function public.receber_planilha_completa(
  p_token text, p_arquivo text, p_colunas jsonb, p_condicoes jsonb, p_linhas jsonb
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_envio uuid; v_qtd int; v_incorp int;
begin
  if not planilha_token_ok(p_token) then
    raise exception 'token inválido' using errcode = '28000';
  end if;
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' then
    raise exception 'linhas deve ser uma lista' using errcode = '22023';
  end if;
  v_qtd := jsonb_array_length(p_linhas);
  if v_qtd > 20000 then
    raise exception 'no máximo 20000 linhas por envio' using errcode = '22023';
  end if;

  insert into planilha_envios (arquivo, data_referencia, qtd_itens, tipo, colunas, condicoes)
  values (left(p_arquivo, 200), current_date, v_qtd, 'completo', p_colunas, p_condicoes)
  returning id into v_envio;

  insert into planilha_linhas (envio_id, linha, valores, extras)
  select v_envio, (e->>'linha')::int, coalesce(e->'valores', '{}'::jsonb), e->'extras'
  from jsonb_array_elements(p_linhas) e;

  -- Alterações que a planilha já reflete passam a "incorporada".
  with bruto as (
    select a.id,
      (case when a.tipo = 'editar' then a.chave else '{}'::jsonb end || a.campos)
        - 'valor_parcela'
        -- Sem a coluna DATA PAGAMENTO na planilha, a data não entra na conferência.
        - (case when coalesce(p_colunas ? 'data_pagamento', false) then '' else 'data_pagamento' end) as e
    from planilha_alteracoes a where a.status in ('pendente', 'gravado', 'conflito')
  ),
  esperado as (
    -- Célula esvaziada não entra na conferência (a planilha não guarda célula vazia).
    select b.id, coalesce((select jsonb_object_agg(k, v) from jsonb_each(b.e) t(k, v) where v <> '""'::jsonb), '{}'::jsonb) as e
    from bruto b
  )
  update planilha_alteracoes a set status = 'incorporada', incorporado_em = now(), atualizado_em = now()
  from esperado
  where esperado.id = a.id
    and exists (select 1 from planilha_linhas l where l.envio_id = v_envio and l.valores @> esperado.e);
  get diagnostics v_incorp = row_count;

  -- Guarda só os 3 últimos envios completos.
  delete from planilha_envios where id in (
    select id from planilha_envios where tipo = 'completo' order by recebido_em desc offset 3);

  return jsonb_build_object('envio_id', v_envio, 'linhas', v_qtd, 'incorporadas', v_incorp);
end;
$$;
revoke all on function public.receber_planilha_completa(text, text, jsonb, jsonb, jsonb) from public;
grant execute on function public.receber_planilha_completa(text, text, jsonb, jsonb, jsonb) to anon, authenticated;

-- Alterações que o PC deve aplicar na cópia "alterado" (todas as ainda não incorporadas na planilha).
create or replace function public.listar_alteracoes_planilha(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not planilha_token_ok(p_token) then
    raise exception 'token inválido' using errcode = '28000';
  end if;
  return jsonb_build_object(
    'colunas', (select colunas from planilha_envios where tipo = 'completo' order by recebido_em desc limit 1),
    'tem_novas', exists (select 1 from planilha_alteracoes where status = 'pendente'),
    'alteracoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'tipo', tipo, 'linha', linha, 'chave', chave, 'campos', campos, 'status', status
      ) order by criado_em)
      from planilha_alteracoes where status in ('pendente', 'gravado', 'conflito')), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.listar_alteracoes_planilha(text) from public;
grant execute on function public.listar_alteracoes_planilha(text) to anon, authenticated;

-- Resultado da gravação no PC. p_resultados: [{id, status: 'gravado'|'conflito', linha, mensagem}]
create or replace function public.confirmar_alteracoes_planilha(p_token text, p_arquivo text, p_resultados jsonb)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_qtd int;
begin
  if not planilha_token_ok(p_token) then
    raise exception 'token inválido' using errcode = '28000';
  end if;
  update planilha_alteracoes a set
    status = r.status,
    mensagem = left(r.mensagem, 500),
    linha = coalesce(r.linha, a.linha),
    arquivo_alterado = left(p_arquivo, 300),
    gravado_em = case when r.status = 'gravado' then now() else a.gravado_em end,
    atualizado_em = now()
  from jsonb_to_recordset(coalesce(p_resultados, '[]'::jsonb)) as r(id uuid, status text, linha int, mensagem text)
  where a.id = r.id and r.status in ('gravado', 'conflito') and a.status in ('pendente', 'gravado', 'conflito');
  get diagnostics v_qtd = row_count;
  return jsonb_build_object('atualizadas', v_qtd);
end;
$$;
revoke all on function public.confirmar_alteracoes_planilha(text, text, jsonb) from public;
grant execute on function public.confirmar_alteracoes_planilha(text, text, jsonb) to anon, authenticated;
