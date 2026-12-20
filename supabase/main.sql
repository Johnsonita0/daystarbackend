begin;

create schema if not exists main;

create table if not exists main.user_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  phone text unique,
  email text unique,
  avatar_url text,
  role text not null default 'member' check (role in ('admin', 'assistant_pastor', 'worker', 'member')),
  status text not null default 'pending',
  must_change_password boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table main.user_profiles
  add column if not exists must_change_password boolean not null default false,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists avatar_url text;
alter table main.user_profiles alter column status set default 'pending';
alter table main.user_profiles drop constraint if exists user_profiles_status_check;
alter table main.user_profiles
  add constraint user_profiles_status_check
  check (status in ('pending', 'active', 'suspended'));

alter table main.user_profiles enable row level security;

create index if not exists user_profiles_role_status_idx
  on main.user_profiles (role, status);

drop policy if exists user_profiles_select_self on main.user_profiles;
create policy user_profiles_select_self
  on main.user_profiles for select to authenticated
  using (id = (select auth.uid()));

create or replace function main.handle_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into main.user_profiles (id, display_name, phone, email, role, status)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(split_part(coalesce(new.email, new.phone, ''), '@', 1), ''),
      'Daystar member'
    ),
    nullif(new.phone, ''),
    nullif(new.email, ''),
    case
      when new.id = '984d3145-f7d1-445c-ab98-ff089a09c595'::uuid then 'admin'
      else 'member'
    end,
    case
      when new.id = '984d3145-f7d1-445c-ab98-ff089a09c595'::uuid then 'active'
      else 'pending'
    end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists daystar_user_profile_created on auth.users;
create trigger daystar_user_profile_created
  after insert on auth.users
  for each row execute function main.handle_auth_user_created();

insert into main.user_profiles (id, display_name, phone, email, role, status)
select
  users.id,
  coalesce(
    nullif(btrim(users.raw_user_meta_data ->> 'display_name'), ''),
    nullif(btrim(users.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(users.email, users.phone, ''), '@', 1), ''),
    'Daystar member'
  ),
  nullif(users.phone, ''),
  nullif(users.email, ''),
  case
    when users.id = '984d3145-f7d1-445c-ab98-ff089a09c595'::uuid then 'admin'
    else 'member'
  end,
  case
    when users.id = '984d3145-f7d1-445c-ab98-ff089a09c595'::uuid then 'active'
    else 'pending'
  end
from auth.users as users
on conflict (id) do nothing;

update main.user_profiles
set role = 'admin', status = 'active', must_change_password = false
where id = '984d3145-f7d1-445c-ab98-ff089a09c595'::uuid;

create table if not exists main.business_submissions (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (char_length(business_name) between 1 and 100),
  category text not null check (category in ('Fashion', 'Food', 'Technology', 'Property')),
  description text not null check (char_length(description) between 1 and 300),
  submitted_by uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending_review' check (status in ('pending_review', 'approved', 'rejected')),
  submitted_at timestamptz not null default now()
);

alter table main.business_submissions enable row level security;

create index if not exists business_submissions_status_submitted_at_idx
  on main.business_submissions (status, submitted_at desc);

create table if not exists main.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references main.user_profiles (id),
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  details jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

alter table main.admin_audit_log enable row level security;

create index if not exists admin_audit_log_actor_occurred_at_idx
  on main.admin_audit_log (actor_id, occurred_at desc);

create or replace function main.review_business_submission(
  p_actor_id uuid,
  p_submission_id uuid,
  p_status text
)
returns main.business_submissions
language plpgsql
security definer
set search_path = ''
as $$
declare
  reviewed_submission main.business_submissions;
begin
  if p_status is null or p_status not in ('approved', 'rejected') then
    raise exception 'Unsupported business submission status.'
      using errcode = '22023';
  end if;

  if p_actor_id is null or not exists (
    select 1
    from main.user_profiles
    where id = p_actor_id and role in ('admin', 'assistant_pastor') and status = 'active'
  ) then
    raise exception 'Administrator access is required.'
      using errcode = '42501';
  end if;

  update main.business_submissions
  set status = p_status
  where id = p_submission_id and status = 'pending_review'
  returning * into reviewed_submission;

  if not found then
    raise exception 'Business submission is no longer pending review.'
      using errcode = 'P0002';
  end if;

  insert into main.admin_audit_log (actor_id, action, entity_type, entity_id, details)
  values (
    p_actor_id,
    'business_advert_' || p_status,
    'business_submission',
    p_submission_id,
    jsonb_build_object('status', p_status)
  );

  return reviewed_submission;
end;
$$;

revoke all on schema main from public, anon, authenticated, service_role;
grant usage on schema main to anon, authenticated, service_role;

revoke all privileges
  on table main.user_profiles, main.business_submissions, main.admin_audit_log
  from public, anon, authenticated, service_role;
grant select on main.user_profiles to authenticated;
grant all privileges
  on table main.user_profiles, main.business_submissions, main.admin_audit_log
  to service_role;

revoke all on function main.handle_auth_user_created()
  from public, anon, authenticated, service_role;
grant execute on function main.handle_auth_user_created() to supabase_auth_admin;
grant usage on schema main to supabase_auth_admin;

revoke all on function main.review_business_submission(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function main.review_business_submission(uuid, uuid, text)
  to service_role;

commit;
