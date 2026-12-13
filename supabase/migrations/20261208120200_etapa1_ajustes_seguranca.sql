-- Ajustes apontados pelo verificador de segurança do Supabase após a etapa 1.
alter function public.somente_digitos(text) set search_path = public;
alter function public.valida_cnpj_cpf(text) set search_path = public;
alter function public.data_no_mes(date, int) set search_path = public;
alter function public.fn_autoria() set search_path = public;

-- Funções de permissão só servem para usuários logados.
revoke execute on function public.perfil_atual() from public, anon;
revoke execute on function public.tem_perfil(text[]) from public, anon;
revoke execute on function public.is_aprovado() from public, anon;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.is_operacional() from public, anon;
revoke execute on function public.pode_ver_lancamento(uuid, uuid) from public, anon;
revoke execute on function public.pode_editar_lancamento(uuid, uuid) from public, anon;
revoke execute on function public.pode_pagar(uuid) from public, anon;
revoke execute on function public.pode_ver_cartao(boolean) from public, anon;
-- Função interna do cálculo de parcelas.
revoke execute on function public.competencia_primeira_fatura(uuid, date) from public, anon, authenticated;
grant execute on function public.perfil_atual(), public.tem_perfil(text[]), public.is_aprovado(), public.is_admin(),
  public.is_operacional(), public.pode_ver_lancamento(uuid, uuid), public.pode_editar_lancamento(uuid, uuid),
  public.pode_pagar(uuid), public.pode_ver_cartao(boolean) to authenticated;
