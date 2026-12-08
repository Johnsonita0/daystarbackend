begin;

create table if not exists main.password_setup_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table main.password_setup_tokens enable row level security;
revoke all privileges on table main.password_setup_tokens from public, anon, authenticated;
grant usage on schema main to service_role;
grant all privileges on table main.password_setup_tokens to service_role;

create index if not exists password_setup_tokens_expires_at_idx
  on main.password_setup_tokens (expires_at);

notify pgrst, 'reload schema';

commit;
