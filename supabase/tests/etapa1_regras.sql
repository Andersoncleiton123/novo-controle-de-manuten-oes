\set ON_ERROR_STOP 1
-- Usuários de teste (um por perfil) ------------------------------------------------
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a','vendas@uniccar.com.br'),
 ('00000000-0000-0000-0000-00000000000f','fin@teste.local'),
 ('00000000-0000-0000-0000-00000000000b','oper@teste.local'),
 ('00000000-0000-0000-0000-00000000000d','dir@teste.local'),
 ('00000000-0000-0000-0000-00000000000e','pendente@teste.local');
-- trigger de novo usuário não existe no banco local (fica em auth.users no Supabase): cria perfis
insert into public.profiles (id,email,perfil,aprovado) values
 ('00000000-0000-0000-0000-00000000000a','vendas@uniccar.com.br','admin',true),
 ('00000000-0000-0000-0000-00000000000f','fin@teste.local','financeiro',true),
 ('00000000-0000-0000-0000-00000000000b','oper@teste.local','operacional',true),
 ('00000000-0000-0000-0000-00000000000d','dir@teste.local','diretoria',true),
 ('00000000-0000-0000-0000-00000000000e','pendente@teste.local','operacional',false);
insert into public.vehicles (id, tipo, identificador, status) values ('10000000-0000-0000-0000-000000000001','veiculo','DEM0A01','em_operacao');
insert into public.suppliers (id, nome, cnpj_cpf, tipo_chave_pix, chave_pix) values
 ('20000000-0000-0000-0000-000000000001','DEMO Oficina','11.222.333/0001-81','cnpj','11222333000181');

create or replace function pg_temp.como(u text) returns void language plpgsql as $$
begin
  perform set_config('role', case when u is null then 'anon' else 'authenticated' end, true);
  perform set_config('request.jwt.claim.sub', coalesce(u,''), true);
end $$;
create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if not cond then raise exception 'FALHOU: %', msg; end if; raise notice 'ok: %', msg; end $$;
create or replace function pg_temp.erro(sql text, msg text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then raise notice 'ok (bloqueado): % -> %', msg, sqlerrm; return; end;
  raise exception 'FALHOU (deveria bloquear): %', msg;
end $$;
\echo '== CNPJ/CPF'
select pg_temp.ok(public.valida_cnpj_cpf('11.222.333/0001-81') and public.valida_cnpj_cpf('529.982.247-25') and not public.valida_cnpj_cpf('11.222.333/0001-82') and not public.valida_cnpj_cpf('111.111.111-11'), 'validação CNPJ/CPF');
select pg_temp.erro($$insert into public.suppliers (nome, cnpj_cpf) values ('X','12.345.678/0001-00')$$, 'CNPJ inválido recusado');
select pg_temp.erro($$insert into public.suppliers (nome, cnpj_cpf) values ('Dup','11222333000181')$$, 'CNPJ duplicado recusado');

begin;
\echo '== Despesa à vista PIX (financeiro)'
select pg_temp.como('00000000-0000-0000-0000-00000000000f');
insert into public.despesas (id, data_compra, descricao, categoria_id, centro_custo_id, fornecedor_id, valor_total, forma_pagamento, veiculo_id)
select '30000000-0000-0000-0000-000000000001', '2026-12-01', 'DEMO troca de óleo', c.id, c.centro_custo_padrao_id, '20000000-0000-0000-0000-000000000001', 850.00, 'pix', '10000000-0000-0000-0000-000000000001'
from public.categorias c where c.nome='Troca de óleo';
select pg_temp.ok((select count(*)=1 and sum(valor)=850 and max(chave_pix)='11222333000181' from public.parcelas where despesa_id='30000000-0000-0000-0000-000000000001'), '1 parcela gerada com chave PIX do fornecedor');
select pg_temp.ok((select documento_fornecedor from public.despesas where id='30000000-0000-0000-0000-000000000001')='11.222.333/0001-81', 'CNPJ copiado para a despesa');
select pg_temp.ok((select criado_por from public.despesas where id='30000000-0000-0000-0000-000000000001')='00000000-0000-0000-0000-00000000000f', 'criado_por registrado');
commit;

begin;
\echo '== Despesa parcelada em boleto: 3x de 1000,00 => 333,33 + 333,33 + 333,34'
select pg_temp.como('00000000-0000-0000-0000-00000000000f');
insert into public.despesas (id, data_compra, descricao, categoria_id, centro_custo_id, fornecedor_id, valor_total, forma_pagamento, qtd_parcelas, primeiro_vencimento)
select '30000000-0000-0000-0000-000000000002', '2026-11-20', 'DEMO aluguel equipamento', c.id, c.centro_custo_padrao_id, '20000000-0000-0000-0000-000000000001', 1000.00, 'boleto', 3, '2027-01-31'
from public.categorias c where c.nome='Outras despesas';
commit;
select pg_temp.ok((select string_agg(valor::text||'@'||data_vencimento, ',' order by numero) from public.parcelas where despesa_id='30000000-0000-0000-0000-000000000002')
   = '333.33@2027-01-31,333.33@2027-02-28,333.34@2027-03-31', 'parcelas com centavos na última e dia 31 ajustado em fevereiro');

\echo '== Validações'
begin; select pg_temp.como('00000000-0000-0000-0000-00000000000f');
select pg_temp.erro($$insert into public.despesas (data_compra, descricao, categoria_id, centro_custo_id, fornecedor_id, valor_total, forma_pagamento) select '2026-12-01','x',c.id,c.centro_custo_padrao_id,'20000000-0000-0000-0000-000000000001',10,'pix' from public.categorias c where c.nome='Filtros'$$, 'manutenção sem placa');
select pg_temp.erro($$insert into public.despesas (data_compra, descricao, categoria_id, centro_custo_id, valor_total, forma_pagamento) select '2026-12-01','x',c.id,c.centro_custo_padrao_id,10,'pix' from public.categorias c where c.nome='Aluguel'$$, 'sem fornecedor');
select pg_temp.erro($$insert into public.despesas (data_compra, descricao, categoria_id, centro_custo_id, fornecedor_id, valor_total, forma_pagamento) select '2026-12-01','x',c.id,c.centro_custo_padrao_id,'20000000-0000-0000-0000-000000000001',0,'pix' from public.categorias c where c.nome='Aluguel'$$, 'valor zero');
select pg_temp.erro($$insert into public.despesas (data_compra, descricao, categoria_id, centro_custo_id, fornecedor_id, valor_total, forma_pagamento) select '2026-12-01','x',c.id,c.centro_custo_padrao_id,'20000000-0000-0000-0000-000000000001',10,'cartao_credito' from public.categorias c where c.nome='Aluguel'$$, 'cartão sem cartão informado');
select pg_temp.erro($$insert into public.parcelas (despesa_id, numero, total, valor, data_vencimento) values ('30000000-0000-0000-0000-000000000002', 9, 9, 1, '2027-01-01')$$, 'inserir parcela manualmente');
select pg_temp.erro($$update public.parcelas set valor = 500 where despesa_id='30000000-0000-0000-0000-000000000002' and numero=1$$, 'alterar valor de parcela isolada');
rollback;

\echo '== Ajuste de parcelas (soma precisa fechar)'
begin; select pg_temp.como('00000000-0000-0000-0000-00000000000f');
select pg_temp.erro($$select public.ajustar_parcelas('30000000-0000-0000-0000-000000000002','[{"numero":1,"valor":500},{"numero":2,"valor":300},{"numero":3,"valor":100}]')$$, 'ajuste com soma errada');
select public.ajustar_parcelas('30000000-0000-0000-0000-000000000002','[{"numero":1,"valor":500,"vencimento":"2027-01-15"},{"numero":2,"valor":300},{"numero":3,"valor":200}]');
commit;
select pg_temp.ok((select string_agg(valor::text, ',' order by numero) from public.parcelas where despesa_id='30000000-0000-0000-0000-000000000002')='500.00,300.00,200.00', 'ajuste aplicado');

\echo '== Baixa e não-duplicação'
begin; select pg_temp.como('00000000-0000-0000-0000-00000000000f');
select public.pagar_parcela((select id from public.parcelas where despesa_id='30000000-0000-0000-0000-000000000001'), '2026-12-05', null, 'E2E123');
commit;
select pg_temp.ok((select status='paga' and pago_por='00000000-0000-0000-0000-00000000000f' and valor_pago=850 from public.parcelas where despesa_id='30000000-0000-0000-0000-000000000001'), 'baixa registra responsável e valor');
begin; select pg_temp.como('00000000-0000-0000-0000-00000000000f');
select pg_temp.erro($$select public.pagar_parcela((select id from public.parcelas where despesa_id='30000000-0000-0000-0000-000000000001'), '2026-12-06')$$, 'pagar de novo conta já paga');
select pg_temp.erro($$update public.parcelas set status='aberta', estorno_motivo='x' where despesa_id='30000000-0000-0000-0000-000000000001'$$, 'financeiro estornar');
select pg_temp.erro($$update public.despesas set valor_total=900 where id='30000000-0000-0000-0000-000000000001'$$, 'alterar valor com parcela paga');
delete from public.despesas where id='30000000-0000-0000-0000-000000000001';
select pg_temp.ok((select count(*) from public.despesas where id='30000000-0000-0000-0000-000000000001')=1, 'financeiro não exclui despesa (RLS ignora)');
rollback;
begin; select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.erro($$delete from public.despesas where id='30000000-0000-0000-0000-000000000001'$$, 'admin excluir despesa com parcela paga');
select pg_temp.erro($$select public.estornar_pagamento((select id from public.parcelas where despesa_id='30000000-0000-0000-0000-000000000001'), '')$$, 'estorno sem motivo');
select public.estornar_pagamento((select id from public.parcelas where despesa_id='30000000-0000-0000-0000-000000000001'), 'Pagamento lançado na conta errada');
commit;
select pg_temp.ok((select status='aberta' and data_pagamento is null from public.parcelas where despesa_id='30000000-0000-0000-0000-000000000001'), 'estorno pelo admin');
select pg_temp.ok((select count(*)>0 from public.audit_log where tabela='parcelas' and acao='UPDATE' and depois->>'estorno_motivo' is not null), 'estorno na auditoria');

\echo '== Cartão: fechamento dia 5, vencimento dia 12. Compra 04/12 4x de 1200'
begin; select pg_temp.como('00000000-0000-0000-0000-00000000000f');
insert into public.cartoes (id, nome, instituicao, final, dia_fechamento, dia_vencimento) values ('40000000-0000-0000-0000-000000000001','DEMO Cartão','DEMO Banco','1234',5,12);
insert into public.despesas (id, data_compra, descricao, categoria_id, centro_custo_id, fornecedor_id, valor_total, forma_pagamento, cartao_id, qtd_parcelas)
select '30000000-0000-0000-0000-000000000003','2026-12-04','DEMO pneus',c.id,c.centro_custo_padrao_id,'20000000-0000-0000-0000-000000000001',1200,'cartao_credito','40000000-0000-0000-0000-000000000001',4 from public.categorias c where c.nome='Material de escritório';
insert into public.despesas (id, data_compra, descricao, categoria_id, centro_custo_id, fornecedor_id, valor_total, forma_pagamento, cartao_id)
select '30000000-0000-0000-0000-000000000004','2026-12-05','DEMO compra no fechamento',c.id,c.centro_custo_padrao_id,'20000000-0000-0000-0000-000000000001',100,'cartao_credito','40000000-0000-0000-0000-000000000001' from public.categorias c where c.nome='Material de escritório';
commit;
select pg_temp.ok((select string_agg(data_vencimento::text, ',' order by numero) from public.parcelas where despesa_id='30000000-0000-0000-0000-000000000003')='2026-12-12,2027-01-12,2027-02-12,2027-03-12', 'compra antes do fechamento vence na fatura de dezembro');
select pg_temp.ok((select data_vencimento from public.parcelas where despesa_id='30000000-0000-0000-0000-000000000004')='2027-01-12', 'compra no dia do fechamento vai para a fatura seguinte');
select pg_temp.ok((select count(*) from public.faturas_cartao)=4, '4 faturas criadas (dez, jan, fev, mar)');
begin; select pg_temp.como('00000000-0000-0000-0000-00000000000f');
select pg_temp.ok((select valor from public.v_contas_a_pagar where tipo_linha='fatura' and data_vencimento='2027-01-12')=400, 'fatura de janeiro = 300 + 100');
select pg_temp.ok((select count(*) from public.v_contas_a_pagar where tipo_linha='parcela' and despesa_id='30000000-0000-0000-0000-000000000003')=0, 'parcelas de cartão não aparecem soltas em contas a pagar');
select pg_temp.erro($$select public.pagar_parcela((select id from public.parcelas where despesa_id='30000000-0000-0000-0000-000000000004'), '2026-12-06')$$, 'pagar parcela de cartão fora da fatura');
select public.pagar_fatura((select id from public.faturas_cartao where data_vencimento='2027-01-12'), '2026-12-07');
commit;
select pg_temp.ok((select status='paga' from public.faturas_cartao where data_vencimento='2027-01-12'), 'fatura paga');
select pg_temp.ok((select count(*) from public.despesas)=4, 'pagar fatura não criou despesa nova');
select pg_temp.ok((select sum(valor_total) from public.despesas where cartao_id is not null)=1300, 'custo do cartão contado uma vez (1300)');

\echo '== OS ligada a uma única despesa'
insert into public.maintenance_orders (id, vehicle_id, tipo, problema_servico) values ('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','quebra','DEMO quebra');
update public.despesas set ordem_servico_id='50000000-0000-0000-0000-000000000001' where id='30000000-0000-0000-0000-000000000001';
select pg_temp.erro($$update public.despesas set ordem_servico_id='50000000-0000-0000-0000-000000000001' where id='30000000-0000-0000-0000-000000000002'$$, 'segunda despesa na mesma OS');

\echo '== Permissões por perfil'
begin;
insert into public.cartoes (id, nome, instituicao, dia_fechamento, dia_vencimento, uso_diretoria) values ('40000000-0000-0000-0000-000000000002','DEMO Cartão Diretoria','DEMO Banco',10,20,true);
select pg_temp.como('00000000-0000-0000-0000-00000000000d');
insert into public.despesas (id, data_compra, descricao, categoria_id, centro_custo_id, fornecedor_id, valor_total, forma_pagamento, cartao_id, responsavel_compra)
select '30000000-0000-0000-0000-000000000005','2026-12-02','DEMO viagem diretoria',c.id,c.centro_custo_padrao_id,'20000000-0000-0000-0000-000000000001',2000,'cartao_credito','40000000-0000-0000-0000-000000000002','Diretor' from public.categorias c where c.grupo='diretoria';
select pg_temp.ok((select count(*) from public.despesas)=5, 'diretoria vê todas as despesas');
select pg_temp.erro($$insert into public.despesas (data_compra, descricao, categoria_id, centro_custo_id, fornecedor_id, valor_total, forma_pagamento) select '2026-12-01','x',c.id,c.centro_custo_padrao_id,'20000000-0000-0000-0000-000000000001',10,'pix' from public.categorias c where c.nome='Aluguel'$$, 'diretoria lançar despesa administrativa');
commit;
begin; select pg_temp.como('00000000-0000-0000-0000-00000000000f');
select pg_temp.ok((select count(*) from public.despesas where id='30000000-0000-0000-0000-000000000005')=0, 'financeiro não vê despesa da diretoria');
select pg_temp.ok((select count(*) from public.cartoes where uso_diretoria)=0, 'financeiro não vê cartão da diretoria');
select pg_temp.ok((select count(*) from public.v_contas_a_pagar where centro_custo='Diretoria')=0, 'financeiro não vê fatura da diretoria');
select pg_temp.erro($$insert into public.despesas (data_compra, descricao, categoria_id, centro_custo_id, fornecedor_id, valor_total, forma_pagamento) select '2026-12-01','x',c.id,c.centro_custo_padrao_id,'20000000-0000-0000-0000-000000000001',10,'pix' from public.categorias c where c.grupo='diretoria'$$, 'financeiro lançar despesa da diretoria');
rollback;
begin; select pg_temp.como('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok((select count(*) from public.despesas)=1, 'operacional vê só despesa de manutenção');
select pg_temp.erro($$select public.pagar_parcela((select id from public.parcelas where despesa_id='30000000-0000-0000-0000-000000000001'), '2026-12-05')$$, 'operacional pagar conta');
insert into public.maintenance_orders (vehicle_id, tipo, problema_servico) values ('10000000-0000-0000-0000-000000000001','corretiva','DEMO OS operacional');
rollback;
begin; select pg_temp.como('00000000-0000-0000-0000-00000000000f');
select pg_temp.erro($$insert into public.maintenance_orders (vehicle_id, tipo, problema_servico) values ('10000000-0000-0000-0000-000000000001','corretiva','x')$$, 'financeiro abrir OS');
rollback;
begin; select pg_temp.como('00000000-0000-0000-0000-00000000000e');
select pg_temp.ok((select count(*) from public.vehicles)=0 and (select count(*) from public.despesas)=0, 'usuário não aprovado não vê nada');
rollback;
begin; select pg_temp.como(null);
select pg_temp.erro($$select count(*) from public.vehicles$$, 'sem login não acessa veículos');
select pg_temp.ok((select login_obrigatorio from public.app_config where id=1), 'login obrigatório ligado');
rollback;

\echo '== Ocorrência: protocolo, histórico e envio repetido do celular'
begin; select pg_temp.como('00000000-0000-0000-0000-00000000000b');
insert into public.corrective_issues (vehicle_id, descricao, tipo, prioridade, pode_operar, atendimento_imediato, id_dispositivo)
values ('10000000-0000-0000-0000-000000000001','DEMO vazamento','problema_hidraulico','alta',false,true,'60000000-0000-0000-0000-000000000001')
on conflict (id_dispositivo) do nothing;
insert into public.corrective_issues (vehicle_id, descricao, tipo, prioridade, pode_operar, atendimento_imediato, id_dispositivo)
values ('10000000-0000-0000-0000-000000000001','DEMO vazamento','problema_hidraulico','alta',false,true,'60000000-0000-0000-0000-000000000001')
on conflict (id_dispositivo) do nothing;
commit;
select pg_temp.ok((select count(*) from public.corrective_issues)=1, 'reenvio pelo celular não duplica');
select pg_temp.ok((select protocolo ~ '^OC-\d{4}-\d{5}$' from public.corrective_issues), 'protocolo gerado');
select pg_temp.ok((select count(*) from public.ocorrencia_status_historico)=1, 'histórico de status iniciado');
\echo '== Cancelamento'
begin; select pg_temp.como('00000000-0000-0000-0000-00000000000f');
select pg_temp.erro($$update public.despesas set status='cancelada' where id='30000000-0000-0000-0000-000000000002'$$, 'cancelar sem motivo');
update public.despesas set status='cancelada', motivo_cancelamento='Lançada em duplicidade' where id='30000000-0000-0000-0000-000000000002';
commit;
select pg_temp.ok((select bool_and(status='cancelada') from public.parcelas where despesa_id='30000000-0000-0000-0000-000000000002'), 'cancelar despesa cancela parcelas abertas');
\echo 'TODOS OS TESTES PASSARAM'
