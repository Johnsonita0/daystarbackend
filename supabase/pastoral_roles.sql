begin;

alter table main.user_profiles
  drop constraint if exists user_profiles_role_check;

alter table main.user_profiles
  add constraint user_profiles_role_check
  check (role in ('admin', 'pastoral_team', 'worker', 'member'));

alter table main.department_memberships
  drop constraint if exists department_memberships_position_check;

alter table main.department_memberships
  add constraint department_memberships_position_check
  check (position in (
    'head',
    'assistant',
    'executive',
    'member',
    'senior_pastor',
    'assistant_pastor',
    'deacon',
    'deaconess',
    'secretary',
    'financial_secretary',
    'treasurer'
  ));

create or replace function main.assign_department_member(
  p_department_id uuid,
  p_profile_id uuid,
  p_position text
)
returns setof main.department_memberships
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_position is null or p_position not in (
    'head',
    'assistant',
    'executive',
    'member',
    'senior_pastor',
    'assistant_pastor',
    'deacon',
    'deaconess',
    'secretary',
    'financial_secretary',
    'treasurer'
  ) then
    raise exception 'Choose a valid department position.'
      using errcode = '22023';
  end if;

  perform id
  from main.departments
  where id = p_department_id
  for update;
  if not found then
    raise exception 'The selected department could not be found.'
      using errcode = 'P0002';
  end if;

  if not exists (
    select 1
    from main.user_profiles
    where id = p_profile_id and status = 'active'
  ) then
    raise exception 'Only active members can be assigned to a department.'
      using errcode = '23514';
  end if;

  if p_position in ('head', 'senior_pastor') then
    update main.department_memberships
    set position = 'member'
    where department_id = p_department_id
      and position = p_position
      and profile_id <> p_profile_id;
  end if;

  return query
  insert into main.department_memberships (department_id, profile_id, position)
  values (p_department_id, p_profile_id, p_position)
  on conflict (department_id, profile_id) do update
    set position = excluded.position
  returning *;
end;
$$;

revoke all on function main.assign_department_member(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function main.assign_department_member(uuid, uuid, text)
  to service_role;

insert into main.departments (name, description, created_by, menu_items)
select
  'Pastoral Team',
  'Pastoral leadership and care coordination.',
  admin.id,
  '[]'::jsonb
from main.user_profiles as admin
where admin.role = 'admin'
  and admin.status = 'active'
order by admin.created_at asc
limit 1
on conflict do nothing;

insert into main.department_memberships (department_id, profile_id, position)
select
  department.id,
  pastor.id,
  'senior_pastor'
from main.departments as department
cross join lateral (
  select id
  from main.user_profiles
  where role = 'admin'
    and status = 'active'
  order by created_at asc
  limit 1
) as pastor
where lower(department.name) = 'pastoral team'
on conflict (department_id, profile_id) do update
  set position = excluded.position;

insert into main.department_memberships (department_id, profile_id, position)
select
  department.id,
  assistant.id,
  'assistant_pastor'
from main.departments as department
cross join lateral (
  select id
  from main.user_profiles
  where role = 'pastoral_team'
    and status = 'active'
  order by created_at asc
  limit 1
) as assistant
where lower(department.name) = 'pastoral team'
on conflict (department_id, profile_id) do update
  set position = excluded.position;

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
      and lower(btrim(department.name)) = 'media'
      and profile.status = 'active'
      and profile.must_change_password = false
  );
$$;

revoke all on function main.can_publish_service_photos(uuid) from public, anon, authenticated;
grant execute on function main.can_publish_service_photos(uuid) to service_role;

notify pgrst, 'reload schema';

commit;
