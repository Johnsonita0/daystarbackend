begin;

do $$
begin
  if to_regclass('main.user_profiles') is null then
    raise exception 'Run supabase/main.sql first: main.user_profiles does not exist.';
  end if;
end;
$$;

create sequence if not exists main.worker_id_sequence start with 1;
alter table main.user_profiles add column if not exists worker_id text;
create unique index if not exists user_profiles_worker_id_unique_idx
  on main.user_profiles (worker_id)
  where worker_id is not null;

select setval(
  'main.worker_id_sequence',
  coalesce(max(substring(worker_id from 5)::bigint), 1),
  coalesce(max(substring(worker_id from 5)::bigint), 0) > 0
)
from main.user_profiles
where worker_id ~ '^DSW-[0-9]{6,}$';

create or replace function main.assign_worker_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'worker' and new.worker_id is null then
    new.worker_id := 'DSW-' || lpad(nextval('main.worker_id_sequence')::text, 6, '0');
  end if;
  return new;
end;
$$;

drop trigger if exists user_profiles_assign_worker_id on main.user_profiles;
create trigger user_profiles_assign_worker_id
  before insert or update of role, worker_id on main.user_profiles
  for each row execute function main.assign_worker_id();

update main.user_profiles
set worker_id = 'DSW-' || lpad(nextval('main.worker_id_sequence')::text, 6, '0')
where role = 'worker' and worker_id is null;

create table if not exists main.landing_page_content (
  id text primary key check (id = 'home'),
  content jsonb not null,
  updated_by uuid references main.user_profiles (id),
  updated_at timestamptz not null default now()
);
alter table main.landing_page_content enable row level security;

create table if not exists main.visitor_plans (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(display_name) between 2 and 80),
  email text not null check (char_length(email) <= 254),
  phone text not null check (char_length(phone) between 9 and 24),
  preferred_visit_date date not null,
  message text not null default '' check (char_length(message) <= 1000),
  status text not null default 'new',
  reply_message text,
  replied_by uuid references main.user_profiles (id),
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table main.visitor_plans
  add column if not exists reply_message text,
  add column if not exists replied_by uuid references main.user_profiles (id),
  add column if not exists replied_at timestamptz;
alter table main.visitor_plans drop constraint if exists visitor_plans_status_check;
alter table main.visitor_plans
  add constraint visitor_plans_status_check
  check (status in ('new', 'replying', 'replied', 'archived'));
create index if not exists visitor_plans_status_created_at_idx
  on main.visitor_plans (status, created_at desc);
alter table main.visitor_plans enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'landing-media',
  'landing-media',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

grant usage on schema main to service_role;
grant all privileges on table main.landing_page_content, main.visitor_plans to service_role;
grant usage, select on sequence main.worker_id_sequence to service_role;

commit;
