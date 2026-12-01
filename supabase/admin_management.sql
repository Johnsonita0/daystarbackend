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
  add column if not exists updated_at timestamptz not null default now();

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
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_by uuid not null references main.user_profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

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
    check (position in ('head', 'executive', 'member')),
  created_at timestamptz not null default now(),
  unique (department_id, profile_id)
);

create unique index if not exists department_one_head_idx
  on main.department_memberships (department_id)
  where position = 'head';
create index if not exists department_memberships_profile_idx
  on main.department_memberships (profile_id);
alter table main.department_memberships enable row level security;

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

grant usage on schema main to service_role;
revoke all on table
  main.parish_ads,
  main.parish_content,
  main.departments,
  main.department_memberships,
  main.live_stream_settings
  from public, anon, authenticated, service_role;
grant all on table
  main.parish_ads,
  main.parish_content,
  main.departments,
  main.department_memberships,
  main.live_stream_settings
  to service_role;

notify pgrst, 'reload schema';
commit;
