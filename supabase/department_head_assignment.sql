begin;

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
  if p_position is null or p_position not in ('head', 'assistant', 'executive', 'member') then
    raise exception 'Choose Head, Assistant, Executive, or Member for the department position.'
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

  if p_position = 'head' then
    update main.department_memberships
    set position = 'member'
    where department_id = p_department_id
      and position = 'head'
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

notify pgrst, 'reload schema';

commit;
