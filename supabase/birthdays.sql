begin;

do $$
begin
  if to_regclass('main.user_profiles') is null then
    raise exception 'Run supabase/main.sql first: main.user_profiles does not exist.';
  end if;
end;
$$;

alter table main.user_profiles
  add column if not exists birth_date date,
  add column if not exists birthday_photo_url text;

create index if not exists user_profiles_birth_date_idx
  on main.user_profiles (birth_date)
  where birth_date is not null;

create table if not exists main.birthday_email_log (
  profile_id uuid not null references main.user_profiles (id) on delete cascade,
  birthday_year integer not null,
  status text not null default 'sending' check (status in ('sending', 'sent')),
  sent_at timestamptz,
  primary key (profile_id, birthday_year)
);

alter table main.birthday_email_log enable row level security;
revoke all on main.birthday_email_log from anon, authenticated;
grant all on main.birthday_email_log to service_role;

commit;
