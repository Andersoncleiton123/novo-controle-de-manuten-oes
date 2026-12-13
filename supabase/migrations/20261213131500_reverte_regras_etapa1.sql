-- Reversão da etapa 1: devolve as regras de acesso de antes (login opcional). Dados e tabelas novas permanecem.
update public.app_config set login_obrigatorio = false where id = 1;
alter table public.profiles drop constraint if exists profiles_perfil_check;
alter table public.profiles add constraint profiles_perfil_check check (perfil in ('admin', 'consultor', 'operacional', 'financeiro', 'diretoria'));
alter table public.profiles alter column perfil set default 'consultor';
CREATE OR REPLACE FUNCTION public.fn_novo_usuario()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  eh_admin boolean := lower(new.email) = 'vendas@uniccar.com.br';
begin
  insert into public.profiles (id, email, nome, perfil, aprovado)
  values (
    new.id,
    lower(new.email),
    nullif(new.raw_user_meta_data ->> 'nome', ''),
    case when eh_admin then 'admin' else 'consultor' end,
    eh_admin
  )
  on conflict (id) do nothing;
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.is_aprovado()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select not public.login_obrigatorio() or exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = auth.uid() and p.aprovado and u.email_confirmed_at is not null
  );
$function$
;
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select not public.login_obrigatorio() or exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = auth.uid() and p.aprovado and p.perfil = 'admin' and u.email_confirmed_at is not null
  );
$function$
;
do $$ declare r record; begin for r in select policyname, tablename from pg_policies where schemaname='public' and tablename in ('lubricant_changes','tire_changes','oil_changes','app_config','attachments','maintenance_history','maintenance_order_items','maintenance_order_plans','suppliers','vehicle_maintenance_plans','parts','measurements','maintenance_records','maintenance_plans','alert_settings','corrective_issues','vehicles','audit_log','maintenance_orders','maintenance_plan_parts','profiles') loop execute format('drop policy %I on public.%I', r.policyname, r.tablename); end loop; end $$;
create policy alteracao_admin on public.alert_settings as PERMISSIVE for UPDATE to anon, authenticated using (is_admin()) with check (is_admin());
create policy exclusao_admin on public.alert_settings as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_admin on public.alert_settings as PERMISSIVE for INSERT to anon, authenticated with check (is_admin());
create policy leitura_aprovado on public.alert_settings as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy alteracao_admin on public.app_config as PERMISSIVE for UPDATE to authenticated using (is_admin()) with check (is_admin());
create policy leitura_livre on public.app_config as PERMISSIVE for SELECT to anon, authenticated using (true);
create policy alteracao_admin on public.attachments as PERMISSIVE for UPDATE to anon, authenticated using (is_admin()) with check (is_admin());
create policy exclusao_admin on public.attachments as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_admin on public.attachments as PERMISSIVE for INSERT to anon, authenticated with check (is_admin());
create policy leitura_aprovado on public.attachments as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy auditoria_admin_le on public.audit_log as PERMISSIVE for SELECT to anon, authenticated using (is_admin());
create policy alteracao_aprovado on public.corrective_issues as PERMISSIVE for UPDATE to anon, authenticated using (is_aprovado()) with check (is_aprovado());
create policy exclusao_admin on public.corrective_issues as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_aprovado on public.corrective_issues as PERMISSIVE for INSERT to anon, authenticated with check (is_aprovado());
create policy leitura_aprovado on public.corrective_issues as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy alteracao_admin on public.lubricant_changes as PERMISSIVE for UPDATE to anon, authenticated using (is_admin()) with check (is_admin());
create policy exclusao_admin on public.lubricant_changes as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_admin on public.lubricant_changes as PERMISSIVE for INSERT to anon, authenticated with check (is_admin());
create policy leitura_aprovado on public.lubricant_changes as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy alteracao_admin on public.maintenance_history as PERMISSIVE for UPDATE to anon, authenticated using (is_admin()) with check (is_admin());
create policy exclusao_admin on public.maintenance_history as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_admin on public.maintenance_history as PERMISSIVE for INSERT to anon, authenticated with check (is_admin());
create policy leitura_aprovado on public.maintenance_history as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy alteracao_aprovado on public.maintenance_order_items as PERMISSIVE for UPDATE to anon, authenticated using (is_aprovado()) with check (is_aprovado());
create policy exclusao_admin on public.maintenance_order_items as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_aprovado on public.maintenance_order_items as PERMISSIVE for INSERT to anon, authenticated with check (is_aprovado());
create policy leitura_aprovado on public.maintenance_order_items as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy exclusao_aprovado on public.maintenance_order_plans as PERMISSIVE for DELETE to anon, authenticated using ((is_aprovado() AND (is_admin() OR (EXISTS ( SELECT 1
   FROM maintenance_orders o
  WHERE ((o.id = maintenance_order_plans.order_id) AND (o.status <> ALL (ARRAY['concluida'::text, 'cancelada'::text]))))))));
create policy inclusao_aprovado on public.maintenance_order_plans as PERMISSIVE for INSERT to anon, authenticated with check ((is_aprovado() AND (is_admin() OR (EXISTS ( SELECT 1
   FROM maintenance_orders o
  WHERE ((o.id = maintenance_order_plans.order_id) AND (o.status <> ALL (ARRAY['concluida'::text, 'cancelada'::text]))))))));
create policy leitura_aprovado on public.maintenance_order_plans as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy alteracao_aprovado on public.maintenance_orders as PERMISSIVE for UPDATE to anon, authenticated using (is_aprovado()) with check (is_aprovado());
create policy exclusao_admin on public.maintenance_orders as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_aprovado on public.maintenance_orders as PERMISSIVE for INSERT to anon, authenticated with check (is_aprovado());
create policy leitura_aprovado on public.maintenance_orders as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy alteracao_admin on public.maintenance_plan_parts as PERMISSIVE for UPDATE to anon, authenticated using (is_admin()) with check (is_admin());
create policy exclusao_admin on public.maintenance_plan_parts as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_admin on public.maintenance_plan_parts as PERMISSIVE for INSERT to anon, authenticated with check (is_admin());
create policy leitura_aprovado on public.maintenance_plan_parts as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy alteracao_admin on public.maintenance_plans as PERMISSIVE for UPDATE to anon, authenticated using (is_admin()) with check (is_admin());
create policy exclusao_admin on public.maintenance_plans as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_admin on public.maintenance_plans as PERMISSIVE for INSERT to anon, authenticated with check (is_admin());
create policy leitura_aprovado on public.maintenance_plans as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy alteracao_admin on public.maintenance_records as PERMISSIVE for UPDATE to anon, authenticated using (is_admin()) with check (is_admin());
create policy exclusao_admin on public.maintenance_records as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_admin on public.maintenance_records as PERMISSIVE for INSERT to anon, authenticated with check (is_admin());
create policy leitura_aprovado on public.maintenance_records as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy alteracao_admin on public.measurements as PERMISSIVE for UPDATE to anon, authenticated using (is_admin()) with check (is_admin());
create policy exclusao_admin on public.measurements as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_aprovado on public.measurements as PERMISSIVE for INSERT to anon, authenticated with check ((is_aprovado() AND ((NOT correcao) OR is_admin())));
create policy leitura_aprovado on public.measurements as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy alteracao_admin on public.oil_changes as PERMISSIVE for UPDATE to anon, authenticated using (is_admin()) with check (is_admin());
create policy exclusao_admin on public.oil_changes as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_admin on public.oil_changes as PERMISSIVE for INSERT to anon, authenticated with check (is_admin());
create policy leitura_aprovado on public.oil_changes as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy alteracao_admin on public.parts as PERMISSIVE for UPDATE to anon, authenticated using (is_admin()) with check (is_admin());
create policy exclusao_admin on public.parts as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_admin on public.parts as PERMISSIVE for INSERT to anon, authenticated with check (is_admin());
create policy leitura_aprovado on public.parts as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy perfil_admin_altera on public.profiles as PERMISSIVE for UPDATE to anon, authenticated using (is_admin()) with check (is_admin());
create policy perfil_proprio_ou_admin on public.profiles as PERMISSIVE for SELECT to anon, authenticated using (((id = auth.uid()) OR is_admin()));
create policy alteracao_admin on public.suppliers as PERMISSIVE for UPDATE to anon, authenticated using (is_admin()) with check (is_admin());
create policy exclusao_admin on public.suppliers as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_aprovado on public.suppliers as PERMISSIVE for INSERT to anon, authenticated with check (is_aprovado());
create policy leitura_aprovado on public.suppliers as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy alteracao_admin on public.tire_changes as PERMISSIVE for UPDATE to anon, authenticated using (is_admin()) with check (is_admin());
create policy exclusao_admin on public.tire_changes as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_admin on public.tire_changes as PERMISSIVE for INSERT to anon, authenticated with check (is_admin());
create policy leitura_aprovado on public.tire_changes as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy alteracao_aprovado on public.vehicle_maintenance_plans as PERMISSIVE for UPDATE to anon, authenticated using (is_aprovado()) with check (is_aprovado());
create policy exclusao_admin on public.vehicle_maintenance_plans as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_admin on public.vehicle_maintenance_plans as PERMISSIVE for INSERT to anon, authenticated with check (is_admin());
create policy leitura_aprovado on public.vehicle_maintenance_plans as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
create policy alteracao_aprovado on public.vehicles as PERMISSIVE for UPDATE to anon, authenticated using (is_aprovado()) with check (is_aprovado());
create policy exclusao_admin on public.vehicles as PERMISSIVE for DELETE to anon, authenticated using (is_admin());
create policy inclusao_admin on public.vehicles as PERMISSIVE for INSERT to anon, authenticated with check (is_admin());
create policy leitura_aprovado on public.vehicles as PERMISSIVE for SELECT to anon, authenticated using (is_aprovado());
grant all on public.vehicle_current_readings to anon;
grant all on public.lubricant_changes to anon;
grant all on public.oil_changes_status to anon;
grant all on public.tire_changes to anon;
grant all on public.lubricant_changes_latest to anon;
grant all on public.tire_changes_latest to anon;
grant all on public.oil_changes_latest to anon;
grant all on public.oil_changes to anon;
grant all on public.app_config to anon;
grant all on public.alerts_view to anon;
grant all on public.attachments to anon;
grant all on public.maintenance_history to anon;
grant all on public.vehicle_status_lubrificante to anon;
grant all on public.vehicle_status_pneu to anon;
grant all on public.maintenance_order_items to anon;
grant all on public.maintenance_order_plans to anon;
grant all on public.v_alerts to anon;
grant all on public.suppliers to anon;
grant all on public.vehicle_maintenance_plans to anon;
grant all on public.parts to anon;
grant all on public.v_full_history to anon;
grant all on public.vehicle_last_dates to anon;
grant all on public.measurements to anon;
grant all on public.maintenance_records to anon;
grant all on public.maintenance_plans to anon;
grant all on public.alert_settings to anon;
grant all on public.corrective_issues to anon;
grant all on public.vehicles to anon;
grant all on public.lubricant_changes_status to anon;
grant all on public.v_vehicle_plan_status to anon;
grant all on public.maintenance_records_status to anon;
grant all on public.tire_changes_status to anon;
grant all on public.audit_log to anon;
grant all on public.v_dashboard_summary to anon;
grant all on public.vehicle_status_geral to anon;
grant all on public.vehicle_status_oleo to anon;
grant all on public.dashboard_counts to anon;
grant all on public.maintenance_orders to anon;
grant all on public.maintenance_plan_parts to anon;
grant all on public.profiles to anon;
grant usage, select on sequence public.audit_log_id_seq to anon;
grant usage, select on sequence public.ocorrencias_protocolo_seq to anon; -- usada no protocolo dos problemas
grant usage, select on sequence public.maintenance_orders_numero_seq to anon;
grant execute on function set_updated_at() to anon;
grant execute on function fn_vehicle_plans_guard() to anon;
grant execute on function fn_vehicles_guard() to anon;
grant execute on function is_admin() to anon;
grant execute on function is_aprovado() to anon;
grant execute on function login_obrigatorio() to anon;
grant execute on function fn_apply_measurement() to anon;
grant execute on function fn_measurement_recalc() to anon;
grant execute on function fn_orders_guard() to anon;
grant execute on function fn_recalc_vehicle_readings(uuid) to anon;
grant execute on function fn_validate_measurement() to anon;
update storage.buckets set public = true, file_size_limit = null where id = 'attachments';
drop policy if exists anexos_leitura_aprovado on storage.objects;
drop policy if exists anexos_envio_aprovado on storage.objects;
drop policy if exists anexos_exclusao_admin on storage.objects;
create policy attachments_public_read on storage.objects for select to anon, authenticated using (bucket_id = 'attachments');
create policy attachments_public_write on storage.objects for insert to anon, authenticated with check (bucket_id = 'attachments');
create policy attachments_public_delete on storage.objects for delete to anon, authenticated using (bucket_id = 'attachments');
