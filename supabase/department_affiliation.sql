begin;

create table if not exists main.department_affiliation_requests (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references main.departments (id) on delete cascade,
  profile_id uuid not null references main.user_profiles (id) on delete cascade,
  requested_by uuid not null references main.user_profiles (id),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references main.user_profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists department_affiliation_one_pending_idx
  on main.department_affiliation_requests (department_id, profile_id)
  where status = 'pending';
create index if not exists department_affiliation_queue_idx
  on main.department_affiliation_requests (department_id, created_at)
  where status = 'pending';

alter table main.department_affiliation_requests enable row level security;
revoke all on table main.department_affiliation_requests
  from public, anon, authenticated, service_role;
grant all on table main.department_affiliation_requests to service_role;

create or replace function main.review_department_affiliation(
  p_actor_id uuid,
  p_request_id uuid,
  p_decision text
)
returns main.department_affiliation_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  affiliation main.department_affiliation_requests;
  worker_status text;
begin
  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise exception 'Choose approve or reject.'
      using errcode = '22023';
  end if;

  select *
  into affiliation
  from main.department_affiliation_requests
  where id = p_request_id and status = 'pending'
  for update;

  if not found then
    raise exception 'This department request is no longer pending.'
      using errcode = 'P0002';
  end if;

  if not exists (
    select 1
    from main.user_profiles
    where id = p_actor_id
      and status = 'active'
      and must_change_password = false
      and role in ('member', 'worker')
  ) or not exists (
    select 1
    from main.department_memberships
    where department_id = affiliation.department_id
      and profile_id = p_actor_id
      and position in ('head', 'senior_pastor')
  ) then
    raise exception 'Department leadership access is required.'
      using errcode = '42501';
  end if;

  if p_decision = 'approved' then
    select status
    into worker_status
    from main.user_profiles
    where id = affiliation.profile_id and role = 'worker';

    if worker_status is distinct from 'active' then
      raise exception 'Only active workers can be added to a department.'
        using errcode = '23514';
    end if;

    insert into main.department_memberships (department_id, profile_id, position)
    values (affiliation.department_id, affiliation.profile_id, 'member')
    on conflict (department_id, profile_id) do update
      set position = 'member';
  end if;

  update main.department_affiliation_requests
  set status = p_decision,
      reviewed_by = p_actor_id,
      reviewed_at = now()
  where id = affiliation.id
  returning * into affiliation;

  return affiliation;
end;
$$;

revoke all on function main.review_department_affiliation(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function main.review_department_affiliation(uuid, uuid, text)
  to service_role;

notify pgrst, 'reload schema';

commit;
