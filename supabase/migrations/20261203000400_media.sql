-- Fase 2 · Mídia
-- Variantes WebP das imagens, antivírus nos arquivos restritos e avatares otimizados.

-- Variantes geradas pelo worker: { "320": "<caminho>", "768": "...", "1280": "..." }
alter table public.project_images add column if not exists variants jsonb not null default '{}'::jsonb;

-- Resultado do antivírus. Arquivos que já existiam ficam 'pending' até serem escaneados.
alter table public.project_restricted_files add column if not exists scan_status text not null default 'pending'
  check (scan_status in ('pending', 'clean', 'infected', 'error'));
alter table public.project_restricted_files add column if not exists scanned_at timestamptz;

-- Só o servidor (service_role) define variantes e resultado do antivírus.
create or replace function public.protect_media_columns()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  -- Função sem security definer: current_user é o papel de quem fez a mudança.
  if current_user in ('service_role', 'postgres', 'supabase_admin') or coalesce(auth.role(), '') = 'service_role' then return new; end if;
  if tg_table_name = 'project_images' then
    new.variants := case when tg_op = 'INSERT' then '{}'::jsonb else old.variants end;
  elsif tg_table_name = 'project_restricted_files' then
    new.scan_status := case when tg_op = 'INSERT' then 'pending' else old.scan_status end;
    new.scanned_at := case when tg_op = 'INSERT' then null else old.scanned_at end;
  end if;
  return new;
end $$;
drop trigger if exists project_images_protect_media on public.project_images;
create trigger project_images_protect_media before insert or update on public.project_images
  for each row execute function public.protect_media_columns();
drop trigger if exists restricted_files_protect_media on public.project_restricted_files;
create trigger restricted_files_protect_media before insert or update on public.project_restricted_files
  for each row execute function public.protect_media_columns();

-- Download pelo Storage (fallback sem API) também exige arquivo escaneado e limpo.
drop policy if exists withub_project_files_read_authorized on storage.objects;
create policy withub_project_files_read_authorized on storage.objects for select to authenticated
  using (bucket_id = 'withub-project-files' and exists(
    select 1 from public.projects p
    join public.project_restricted_files f on f.project_id = p.id and f.storage_path = storage.objects.name
    where p.id = (storage.foldername(storage.objects.name))[1] and f.scan_status = 'clean'
      and public.can_view_restricted_project(p.id)));

-- Avatares: o original sobe direto (até 2 MB) e o worker gera a versão de 256 px.
update storage.buckets set file_size_limit = 2097152 where id = 'withub-avatars';

-- Eventos de upload para o módulo de mídia.
create or replace function public.events_on_media()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'project_images' then
    perform public.emit_event('media.image_uploaded', new.project_id,
      jsonb_build_object('imageId', new.id, 'storagePath', new.storage_path));
  elsif tg_table_name = 'project_restricted_files' then
    perform public.emit_event('media.file_uploaded', new.project_id,
      jsonb_build_object('fileId', new.id, 'storagePath', new.storage_path));
  elsif tg_table_name = 'profiles' then
    -- A versão final gerada pelo worker se chama avatar-256-<versão>.webp: não gera outro evento.
    if new.avatar_path is not null and new.avatar_path is distinct from old.avatar_path
       and new.avatar_path not like '%/avatar-256-%.webp' then
      perform public.emit_event('media.avatar_uploaded', null,
        jsonb_build_object('userId', new.id, 'storagePath', new.avatar_path));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists project_images_emit_media on public.project_images;
create trigger project_images_emit_media after insert on public.project_images
  for each row execute function public.events_on_media();
drop trigger if exists restricted_files_emit_media on public.project_restricted_files;
create trigger restricted_files_emit_media after insert on public.project_restricted_files
  for each row execute function public.events_on_media();
drop trigger if exists profiles_emit_media on public.profiles;
create trigger profiles_emit_media after update of avatar_path on public.profiles
  for each row execute function public.events_on_media();

revoke all on function public.events_on_media(), public.protect_media_columns() from public, anon, authenticated;
grant update (variants) on public.project_images to service_role;
grant update (scan_status, scanned_at) on public.project_restricted_files to service_role;

-- O script de reprocessamento (server/scripts/media-backfill.js) publica eventos de mídia
-- para imagens e arquivos que já existiam; só o servidor pode fazer isso.
grant execute on function public.emit_event(text, text, jsonb, int) to service_role;
