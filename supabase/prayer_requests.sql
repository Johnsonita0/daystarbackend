begin;

create table if not exists main.prayer_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null,
  request text not null check (char_length(request) between 3 and 2000),
  is_anonymous boolean not null default false,
  status text not null default 'pending'
    check (status in ('pending', 'prayed', 'closed')),
  prayer_note text not null default '' check (char_length(prayer_note) <= 1000),
  prayed_by uuid,
  constraint prayer_requests_profile_id_fkey
    foreign key (profile_id) references main.user_profiles (id) on delete cascade,
  constraint prayer_requests_prayed_by_fkey
    foreign key (prayed_by) references main.user_profiles (id),
  prayed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists prayer_requests_profile_created_idx
  on main.prayer_requests (profile_id, created_at desc);
create index if not exists prayer_requests_status_created_idx
  on main.prayer_requests (status, created_at desc);

alter table main.prayer_requests enable row level security;
revoke all on table main.prayer_requests
  from public, anon, authenticated, service_role;
grant usage on schema main to service_role;
grant select, insert, update, delete on table main.prayer_requests to service_role;

notify pgrst, 'reload schema';

commit;
