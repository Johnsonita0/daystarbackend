begin;

create table if not exists main.offering_accounts (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(label) between 2 and 80),
  bank_name text not null,
  bank_code text not null,
  account_number text not null check (char_length(account_number) = 10),
  account_name text not null,
  verified boolean not null default false,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table main.offering_accounts enable row level security;

grant usage on schema main to service_role;
grant select, insert, update on table main.offering_accounts to service_role;

create index if not exists offering_accounts_active_sort_idx
  on main.offering_accounts (active, sort_order);

notify pgrst, 'reload schema';

commit;
