begin;

do $$
begin
  if to_regclass('main.user_profiles') is null
    or to_regclass('main.departments') is null
    or to_regclass('main.department_memberships') is null then
    raise exception 'Run supabase/admin_management.sql before community_chats.sql.';
  end if;
end;
$$;

create table if not exists main.community_rooms (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null check (char_length(name) between 2 and 80),
  kind text not null check (kind in ('department', 'men', 'women', 'youth')),
  department_id uuid unique references main.departments (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((kind = 'department') = (department_id is not null))
);

create table if not exists main.community_room_memberships (
  room_id uuid not null references main.community_rooms (id) on delete cascade,
  profile_id uuid not null references main.user_profiles (id) on delete cascade,
  added_by uuid not null references main.user_profiles (id),
  created_at timestamptz not null default now(),
  primary key (room_id, profile_id)
);

create index if not exists community_room_memberships_profile_idx
  on main.community_room_memberships (profile_id, room_id);

create table if not exists main.community_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references main.community_rooms (id) on delete cascade,
  author_profile_id uuid not null references main.user_profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists community_messages_room_created_idx
  on main.community_messages (room_id, created_at desc);

alter table main.community_rooms enable row level security;
alter table main.community_room_memberships enable row level security;
alter table main.community_messages enable row level security;
revoke all on table main.community_rooms, main.community_room_memberships,
  main.community_messages from public, anon, authenticated, service_role;
grant all on table main.community_rooms, main.community_room_memberships,
  main.community_messages to service_role;

insert into main.community_rooms (slug, name, kind)
values
  ('men', 'Men', 'men'),
  ('women', 'Women', 'women'),
  ('youth', 'Teenagers & Youth', 'youth')
on conflict (slug) do update set name = excluded.name;

create or replace function main.sync_department_community_room()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into main.community_rooms (slug, name, kind, department_id)
  values ('department-' || new.id::text, new.name, 'department', new.id)
  on conflict (department_id) do update set name = excluded.name;
  return new;
end;
$$;

revoke all on function main.sync_department_community_room()
  from public, anon, authenticated, service_role;
grant execute on function main.sync_department_community_room()
  to service_role;

drop trigger if exists sync_department_community_room on main.departments;
create trigger sync_department_community_room
  after insert or update of name on main.departments
  for each row execute function main.sync_department_community_room();

insert into main.community_rooms (slug, name, kind, department_id)
select 'department-' || id::text, name, 'department', id
from main.departments
on conflict (department_id) do update set name = excluded.name;

notify pgrst, 'reload schema';
commit;
