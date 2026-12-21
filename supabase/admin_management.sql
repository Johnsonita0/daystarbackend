begin;

do $$
begin
  if to_regclass('main.user_profiles') is null then
    raise exception 'Run supabase/main.sql first: main.user_profiles does not exist.';
  end if;
  if not exists (
    select 1
    from main.user_profiles
    where id = '984d3145-f7d1-445c-ab98-ff089a09c595'::uuid
      and role = 'admin'
      and status = 'active'
  ) then
    raise exception 'The designated Daystar administrator must be active before applying this migration.';
  end if;
end;
$$;

alter table main.user_profiles
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists must_change_password boolean not null default false,
  add column if not exists avatar_url text;
alter table main.user_profiles alter column status set default 'pending';
alter table main.user_profiles drop constraint if exists user_profiles_status_check;
alter table main.user_profiles
  add constraint user_profiles_status_check
  check (status in ('pending', 'active', 'suspended'));

create table if not exists main.member_applications (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(display_name) between 2 and 80),
  email text,
  phone text,
  message text check (message is null or char_length(message) <= 1000),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'processing', 'approved', 'rejected')),
  auth_user_id uuid unique references auth.users (id) on delete set null,
  reviewed_by uuid references main.user_profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (email is not null or phone is not null)
);
create index if not exists member_applications_queue_idx
  on main.member_applications (status, created_at asc);
alter table main.member_applications enable row level security;

create table if not exists main.parish_ads (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 100),
  category text not null check (char_length(category) between 2 and 60),
  description text not null check (char_length(description) between 2 and 500),
  target_url text,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_by uuid not null references main.user_profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists parish_ads_status_created_at_idx
  on main.parish_ads (status, created_at desc);
alter table main.parish_ads enable row level security;

create table if not exists main.parish_content (
  id uuid primary key default gen_random_uuid(),
  content_type text not null check (
    content_type in ('sermon', 'sunday_school', 'devotional', 'announcement')
  ),
  title text not null check (char_length(title) between 2 and 150),
  body text not null check (char_length(body) between 2 and 12000),
  scripture_reference text check (
    scripture_reference is null or char_length(scripture_reference) <= 120
  ),
  media_type text,
  media_source text,
  media_url text,
  media_path text,
  media_mime_type text,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_by uuid not null references main.user_profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

alter table main.parish_content
  add column if not exists media_type text,
  add column if not exists media_source text,
  add column if not exists media_url text,
  add column if not exists media_path text,
  add column if not exists media_mime_type text;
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
  );
create unique index if not exists parish_content_media_path_idx
  on main.parish_content (media_path)
  where media_path is not null;

create index if not exists parish_content_published_idx
  on main.parish_content (content_type, published_at desc)
  where status = 'published';
create index if not exists parish_content_admin_idx
  on main.parish_content (content_type, created_at desc);
alter table main.parish_content enable row level security;

create table if not exists main.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 80),
  description text not null default '' check (char_length(description) <= 500),
  created_by uuid not null references main.user_profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table main.departments enable row level security;

create table if not exists main.department_memberships (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references main.departments (id) on delete cascade,
  profile_id uuid not null references main.user_profiles (id) on delete cascade,
  position text not null default 'member'
    check (position in ('head', 'assistant', 'executive', 'member')),
  created_at timestamptz not null default now(),
  unique (department_id, profile_id)
);

create unique index if not exists department_one_head_idx
  on main.department_memberships (department_id)
  where position = 'head';
create index if not exists department_memberships_profile_idx
  on main.department_memberships (profile_id);
alter table main.department_memberships enable row level security;

create table if not exists main.service_photos (
  id uuid primary key default gen_random_uuid(),
  caption text not null check (char_length(caption) between 2 and 300),
  service_date date not null,
  object_path text not null unique,
  photo_url text not null,
  created_by uuid not null references main.user_profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists service_photos_service_date_idx
  on main.service_photos (service_date desc, created_at desc);
alter table main.service_photos enable row level security;

create table if not exists main.member_saved_service_photos (
  profile_id uuid not null references main.user_profiles (id) on delete cascade,
  photo_id uuid not null references main.service_photos (id) on delete cascade,
  saved_at timestamptz not null default now(),
  primary key (profile_id, photo_id)
);
create index if not exists member_saved_service_photos_saved_at_idx
  on main.member_saved_service_photos (profile_id, saved_at desc);
alter table main.member_saved_service_photos enable row level security;

create table if not exists main.member_gallery_photos (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references main.user_profiles (id) on delete cascade,
  object_path text not null unique,
  caption text not null default '' check (char_length(caption) <= 300),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  created_at timestamptz not null default now()
);
create index if not exists member_gallery_photos_profile_idx
  on main.member_gallery_photos (profile_id, created_at desc);
alter table main.member_gallery_photos enable row level security;

create or replace function main.can_publish_service_photos(p_profile_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from main.user_profiles as profile
    where profile.id = p_profile_id
      and profile.status = 'active'
      and profile.must_change_password = false
      and profile.role in ('admin', 'pastoral_team')
  ) or exists (
    select 1
    from main.department_memberships as membership
    join main.departments as department on department.id = membership.department_id
    join main.user_profiles as profile on profile.id = membership.profile_id
    where membership.profile_id = p_profile_id
      and lower(btrim(department.name)) = 'media & technical'
      and profile.status = 'active'
      and profile.must_change_password = false
  );
$$;

create table if not exists main.live_stream_settings (
  id smallint primary key default 1 check (id = 1),
  title text not null default 'Live Service' check (char_length(title) between 2 and 100),
  platform text not null default 'youtube'
    check (platform in ('youtube', 'facebook', 'instagram')),
  stream_url text,
  is_live boolean not null default false,
  updated_by uuid references main.user_profiles (id),
  updated_at timestamptz not null default now(),
  check (not is_live or stream_url is not null)
);
alter table main.live_stream_settings enable row level security;

insert into main.live_stream_settings (id)
values (1)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'sermon-media',
  'sermon-media',
  true,
  52428800,
  array[
    'audio/aac',
    'audio/mp4',
    'audio/mpeg',
    'audio/ogg',
    'audio/wav',
    'audio/webm',
    'video/mp4',
    'video/ogg',
    'video/quicktime',
    'video/webm'
  ]
)
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('profile-photos', 'profile-photos', true, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('service-gallery', 'service-gallery', true, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('member-gallery', 'member-gallery', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

grant usage on schema main to service_role;
revoke all on table
  main.parish_ads,
  main.parish_content,
  main.departments,
  main.department_memberships,
  main.live_stream_settings,
  main.member_applications,
  main.service_photos,
  main.member_saved_service_photos,
  main.member_gallery_photos
  from public, anon, authenticated, service_role;
grant all on table
  main.parish_ads,
  main.parish_content,
  main.departments,
  main.department_memberships,
  main.live_stream_settings,
  main.member_applications,
  main.service_photos,
  main.member_saved_service_photos,
  main.member_gallery_photos
  to service_role;

revoke all on function main.can_publish_service_photos(uuid)
  from public, anon, authenticated, service_role;
grant execute on function main.can_publish_service_photos(uuid) to service_role;

notify pgrst, 'reload schema';
commit;
