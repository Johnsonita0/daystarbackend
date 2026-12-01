begin;

alter role authenticator set pgrst.db_schemas to 'public, graphql_public, main';

do $$
begin
  if to_regclass('main.user_profiles') is null then
    raise exception 'Run supabase/main.sql first: main.user_profiles does not exist.';
  end if;
  if to_regclass('main.business_submissions') is null
    or to_regclass('main.admin_audit_log') is null then
    raise exception 'Run supabase/main.sql first: application tables are missing.';
  end if;
  if to_regprocedure('main.handle_auth_user_created()') is null then
    raise exception 'Run supabase/main.sql first: auth profile trigger function is missing.';
  end if;
  if to_regprocedure('main.review_business_submission(uuid,uuid,text)') is null then
    raise exception 'Run supabase/main.sql first: admin review function is missing.';
  end if;
  if not exists (
    select 1
    from auth.users
    where id = '984d3145-f7d1-445c-ab98-ff089a09c595'::uuid
  ) then
    raise exception 'The designated admin UUID is not present in Supabase Auth.';
  end if;
end;
$$;

alter table main.user_profiles enable row level security;
alter table main.business_submissions enable row level security;
alter table main.admin_audit_log enable row level security;

drop policy if exists user_profiles_select_self on main.user_profiles;
create policy user_profiles_select_self
  on main.user_profiles for select to authenticated
  using (id = (select auth.uid()));

insert into main.user_profiles as profile
  (id, display_name, phone, email, role)
select
  auth_user.id,
  coalesce(
    nullif(btrim(auth_user.raw_user_meta_data ->> 'display_name'), ''),
    nullif(btrim(auth_user.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(auth_user.email, auth_user.phone, ''), '@', 1), ''),
    'Daystar member'
  ),
  nullif(auth_user.phone, ''),
  nullif(auth_user.email, ''),
  'admin'
from auth.users as auth_user
where auth_user.id = '984d3145-f7d1-445c-ab98-ff089a09c595'::uuid
on conflict (id) do update
set role = 'admin',
    status = 'active',
    display_name = coalesce(
      nullif(btrim(profile.display_name), ''),
      excluded.display_name
    ),
    phone = coalesce(profile.phone, excluded.phone),
    email = coalesce(profile.email, excluded.email);

grant usage on schema main to anon, authenticated, service_role, supabase_auth_admin;

revoke all privileges
  on table main.user_profiles, main.business_submissions, main.admin_audit_log
  from public, anon, authenticated;
grant select on table main.user_profiles to authenticated;
grant all privileges
  on table main.user_profiles, main.business_submissions, main.admin_audit_log
  to service_role;

revoke all on function main.handle_auth_user_created()
  from public, anon, authenticated, service_role;
grant execute on function main.handle_auth_user_created()
  to supabase_auth_admin;

revoke all on function main.review_business_submission(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function main.review_business_submission(uuid, uuid, text)
  to service_role;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

commit;

select
  profile.id,
  profile.role,
  profile.status,
  has_schema_privilege('authenticated', 'main', 'USAGE') as authenticated_schema_usage,
  has_table_privilege('authenticated', 'main.user_profiles', 'SELECT') as profile_select_grant
from main.user_profiles as profile
where profile.id = '984d3145-f7d1-445c-ab98-ff089a09c595'::uuid;
