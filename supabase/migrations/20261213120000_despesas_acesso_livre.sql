-- Despesas no modo de acesso livre (app_config.login_obrigatorio = false), igual ao restante do sistema.
-- Com a chave ligada (true), tudo volta a exigir login, perfil e as regras de diretoria/financeiro.

-- Sem login obrigatório, o acesso vale como administrador (mesma regra de is_admin()/is_aprovado()).
create or replace function public.perfil_atual()
returns text language sql stable security definer set search_path = public as $$
  select case
    when not public.login_obrigatorio() then 'admin'
    else (select p.perfil from public.profiles p join auth.users u on u.id = p.id
          where p.id = auth.uid() and p.aprovado and p.ativo and u.email_confirmed_at is not null)
  end;
$$;

-- Sem login não há usuário para registrar em "pago_por". Com login, o gatilho continua preenchendo.
alter table public.parcelas drop constraint if exists parcelas_check1;
alter table public.parcelas add constraint parcelas_check1
  check (status <> 'paga' or (data_pagamento is not null and valor_pago is not null));
alter table public.faturas_cartao drop constraint if exists faturas_cartao_check;
alter table public.faturas_cartao add constraint faturas_cartao_check
  check (status <> 'paga' or data_pagamento is not null);

-- Permissões para o acesso sem login. Sem exclusão: despesa errada é cancelada, não apagada.
grant select, insert, update on public.despesas, public.parcelas, public.cartoes, public.faturas_cartao to anon;
grant select on public.categorias, public.centros_custo, public.v_despesas, public.v_contas_a_pagar to anon;
grant usage, select on all sequences in schema public to anon;
grant execute on function
  public.perfil_atual(), public.tem_perfil(text[]),
  public.pode_ver_lancamento(uuid, uuid), public.pode_editar_lancamento(uuid, uuid),
  public.pode_pagar(uuid), public.pode_ver_cartao(boolean),
  public.pagar_parcela(uuid, date, numeric, text), public.pagar_fatura(uuid, date),
  public.estornar_pagamento(uuid, text), public.ajustar_parcelas(uuid, jsonb)
  to anon;

-- As regras das tabelas financeiras valiam só para "authenticated"; passam a valer também sem login.
-- Exclusão e escrita de categorias e centros de custo continuam só para quem está logado.
alter policy leitura on public.despesas to anon, authenticated;
alter policy inclusao on public.despesas to anon, authenticated;
alter policy alteracao on public.despesas to anon, authenticated;
alter policy leitura on public.parcelas to anon, authenticated;
alter policy baixa on public.parcelas to anon, authenticated;
alter policy leitura on public.faturas_cartao to anon, authenticated;
alter policy leitura on public.cartoes to anon, authenticated;
alter policy inclusao on public.cartoes to anon, authenticated;
alter policy alteracao on public.cartoes to anon, authenticated;
alter policy leitura on public.categorias to anon, authenticated;
alter policy leitura on public.centros_custo to anon, authenticated;
