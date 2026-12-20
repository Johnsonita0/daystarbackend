begin;

create table if not exists main.member_activity_sessions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references main.user_profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  last_seen_at timestamptz not null default now(),
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  current_page text not null default '',
  visited_pages jsonb not null default '[]'::jsonb,
  location jsonb not null default '{}'::jsonb,
  ip_address text,
  user_agent text,
  device_type text not null default 'Unknown',
  browser text not null default 'Unknown',
  operating_system text not null default 'Unknown',
  end_reason text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists member_activity_sessions_profile_started_idx
  on main.member_activity_sessions (profile_id, started_at desc);
create index if not exists member_activity_sessions_last_seen_idx
  on main.member_activity_sessions (last_seen_at desc);

alter table main.member_activity_sessions enable row level security;

revoke all privileges on table main.member_activity_sessions
  from public, anon, authenticated;
grant all privileges on table main.member_activity_sessions to service_role;

notify pgrst, 'reload schema';
commit;
