begin;

alter table main.user_profiles
  add column if not exists sms_opt_in boolean not null default true;

alter table main.user_profiles
  alter column sms_opt_in set default true;

update main.user_profiles
set display_name =
  btrim(
    regexp_replace(
      regexp_replace(display_name, '(worker|member)$', '', 'i'),
      '^E{2,}',
      'E'
    )
  ),
  updated_at = now()
where display_name ~ '^E{2,}'
   or display_name ~ '(worker|member)$';

create index if not exists user_profiles_sms_birthdays_idx
  on main.user_profiles (birth_date, role)
  where status = 'active' and sms_opt_in = true and birth_date is not null;

create table if not exists main.birthday_sms_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  message_template text not null default 'Happy birthday {{name}}! Daystar Parish celebrates you today. May your year ahead be filled with joy and blessings.',
  updated_by uuid references main.user_profiles (id),
  updated_at timestamptz not null default now(),
  check (char_length(message_template) between 10 and 480)
);

alter table main.birthday_sms_settings
  alter column enabled set default true;

insert into main.birthday_sms_settings (id, enabled)
values (true, true)
on conflict (id) do update
set enabled = true,
    updated_at = now();

create table if not exists main.birthday_sms_log (
  profile_id uuid not null references main.user_profiles (id) on delete cascade,
  birthday_year integer not null check (birthday_year between 2000 and 9999),
  status text not null check (status in ('sending', 'sent', 'failed')),
  provider_message_id text,
  error_code text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  primary key (profile_id, birthday_year)
);

alter table main.birthday_sms_settings enable row level security;
alter table main.birthday_sms_log enable row level security;
revoke all on table main.birthday_sms_settings, main.birthday_sms_log
  from public, anon, authenticated, service_role;
grant all on table main.birthday_sms_settings, main.birthday_sms_log
  to service_role;

create or replace function main.claim_birthday_sms(
  p_profile_id uuid,
  p_birthday_year integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  claimed boolean := false;
begin
  insert into main.birthday_sms_log (profile_id, birthday_year, status)
  values (p_profile_id, p_birthday_year, 'sending')
  on conflict (profile_id, birthday_year) do update
    set status = 'sending',
        provider_message_id = null,
        error_code = null,
        sent_at = null,
        created_at = now()
    where main.birthday_sms_log.status = 'failed'
  returning true into claimed;

  return coalesce(claimed, false);
end;
$$;

revoke all on function main.claim_birthday_sms(uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function main.claim_birthday_sms(uuid, integer)
  to service_role;

notify pgrst, 'reload schema';

commit;