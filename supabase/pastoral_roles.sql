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

do $$
declare
  target_name text;
  canonical_department_id uuid;
begin
  foreach target_name in array array['pastoral team', 'media']
  loop
    select department.id
    into canonical_department_id
    from main.departments as department
    left join main.department_memberships as membership
      on membership.department_id = department.id
    where lower(btrim(department.name)) = target_name
    group by department.id, department.created_at
    order by count(membership.id) desc, department.created_at asc, department.id asc
    limit 1;

    if canonical_department_id is not null then
      update main.department_memberships as target
      set position = source.position
      from main.department_memberships as source
      join main.departments as source_department
        on source_department.id = source.department_id
      where target.department_id = canonical_department_id
        and source.department_id <> canonical_department_id
        and lower(btrim(source_department.name)) = target_name
        and target.profile_id = source.profile_id
        and case source.position
          when 'senior_pastor' then 7
          when 'assistant_pastor' then 6
          when 'deacon' then 5
          when 'deaconess' then 5
          when 'secretary' then 4
          when 'financial_secretary' then 4
          when 'treasurer' then 4
          when 'head' then 3
          when 'assistant' then 2
          when 'executive' then 2
          else 1
        end > case target.position
          when 'senior_pastor' then 7
          when 'assistant_pastor' then 6
          when 'deacon' then 5
          when 'deaconess' then 5
          when 'secretary' then 4
          when 'financial_secretary' then 4
          when 'treasurer' then 4
          when 'head' then 3
          when 'assistant' then 2
          when 'executive' then 2
          else 1
        end;

      insert into main.department_memberships (department_id, profile_id, position)
      select canonical_department_id, source.profile_id, source.position
      from main.department_memberships as source
      join main.departments as source_department
        on source_department.id = source.department_id
      where source.department_id <> canonical_department_id
        and lower(btrim(source_department.name)) = target_name
        and not exists (
          select 1
          from main.department_memberships as target
          where target.department_id = canonical_department_id
            and target.profile_id = source.profile_id
        )
      on conflict (department_id, profile_id) do nothing;

      delete from main.department_memberships as membership
      using main.departments as department
      where membership.department_id = department.id
        and department.id <> canonical_department_id
        and lower(btrim(department.name)) = target_name;

      delete from main.departments
      where id <> canonical_department_id
        and lower(btrim(name)) = target_name;
    end if;
  end loop;
end;
$$;

create unique index if not exists pastoral_team_one_department_idx
  on main.departments ((lower(btrim(name))))
  where lower(btrim(name)) = 'pastoral team';

create unique index if not exists media_one_department_idx
  on main.departments ((lower(btrim(name))))
  where lower(btrim(name)) = 'media';

do $$
declare
  pastoral_department_id uuid;
  senior_pastor_profile_id uuid;
begin
  select id
  into pastoral_department_id
  from main.departments
  where lower(btrim(name)) = 'pastoral team'
  order by created_at asc, id asc
  limit 1;

  if pastoral_department_id is not null then
    select membership.profile_id
    into senior_pastor_profile_id
    from main.department_memberships as membership
    join main.user_profiles as profile on profile.id = membership.profile_id
    where membership.department_id = pastoral_department_id
      and membership.position = 'senior_pastor'
      and profile.status = 'active'
    order by
      (coalesce(btrim(profile.phone), '') <> '') desc,
      membership.created_at asc,
      membership.profile_id asc
    limit 1;

    if senior_pastor_profile_id is not null then
      update main.department_memberships
      set position = 'member'
      where department_id = pastoral_department_id
        and position = 'senior_pastor'
        and profile_id <> senior_pastor_profile_id;
    end if;
  end if;
end;
$$;

create unique index if not exists pastoral_team_one_senior_pastor_idx
  on main.department_memberships (department_id)
  where position = 'senior_pastor';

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
  and not exists (
    select 1
    from main.department_memberships as existing
    where existing.department_id = department.id
      and existing.position = 'senior_pastor'
  )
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
