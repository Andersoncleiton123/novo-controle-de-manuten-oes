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

-- Remove as políticas antigas que davam acesso livre (inclusive sem login) aos arquivos.
drop policy if exists attachments_public_read on storage.objects;
drop policy if exists attachments_public_write on storage.objects;
drop policy if exists attachments_public_delete on storage.objects;
