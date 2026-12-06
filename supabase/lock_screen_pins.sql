begin;

alter table main.user_profiles
  add column if not exists lock_pin_required boolean not null default false;

create table if not exists main.user_lock_pins (
  profile_id uuid primary key references main.user_profiles(id) on delete cascade,
  pin_salt text not null,
  pin_hash text not null,
  failed_attempts smallint not null default 0 check (failed_attempts between 0 and 4),
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table main.user_lock_pins enable row level security;
revoke all on main.user_lock_pins from anon, authenticated;
grant all on main.user_lock_pins to service_role;

commit;