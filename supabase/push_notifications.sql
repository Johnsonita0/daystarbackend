begin;

do $$
begin
  if to_regclass('main.user_profiles') is null then
    raise exception 'Run supabase/main.sql first: main.user_profiles does not exist.';
  end if;
end;
$$;

create table if not exists main.web_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references main.user_profiles (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) between 1 and 2048),
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists web_push_subscriptions_profile_idx
  on main.web_push_subscriptions (profile_id);

alter table main.web_push_subscriptions enable row level security;
revoke all on table main.web_push_subscriptions
  from public, anon, authenticated, service_role;
grant all on table main.web_push_subscriptions to service_role;

notify pgrst, 'reload schema';
commit;
