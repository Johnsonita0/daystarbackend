begin;

do $$
begin
  if to_regclass('main.parish_content') is null then
    raise exception 'Run supabase/admin_management.sql first: main.parish_content does not exist.';
  end if;
  if not exists (
    select 1
    from storage.buckets
    where id = 'landing-media'
  ) then
    raise exception 'Run supabase/feature_updates.sql first: the landing-media storage bucket does not exist.';
  end if;
end;
$$;

alter table main.parish_content
  drop constraint if exists parish_content_media_fields_check;
alter table main.parish_content
  add constraint parish_content_media_fields_check
  check (
    (
      media_type is null
      and media_source is null
      and media_url is null
      and media_path is null
      and media_mime_type is null
    )
    or (
      content_type = 'sermon'
      and media_type in ('audio', 'video')
      and media_source = 'supabase'
      and media_url is not null
      and media_path is not null
      and media_mime_type is not null
    )
    or (
      content_type = 'sermon'
      and media_type in ('audio', 'video')
      and media_source = 'google_drive'
      and media_url is not null
      and media_path is null
      and media_mime_type is null
    )
    or (
      content_type = 'announcement'
      and media_type = 'image'
      and media_source = 'supabase'
      and media_url is not null
      and media_path is not null
      and media_mime_type in ('image/jpeg', 'image/png', 'image/webp')
    )
  );

commit;
