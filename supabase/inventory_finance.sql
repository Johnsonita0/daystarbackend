begin;

create table if not exists main.inventory_items (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 120),
  category text not null check (char_length(category) between 1 and 80),
  unit text not null check (char_length(unit) between 1 and 40),
  quantity numeric(14,2) not null default 0 check (quantity >= 0),
  reorder_level numeric(14,2) not null default 0 check (reorder_level >= 0),
  created_by uuid not null references main.user_profiles (id),
  updated_by uuid not null references main.user_profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists main.inventory_updates (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references main.inventory_items (id) on delete cascade,
  quantity numeric(14,2) not null check (quantity >= 0),
  reason text not null check (char_length(reason) between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  comment text check (comment is null or char_length(comment) <= 500),
  requested_by uuid not null references main.user_profiles (id),
  reviewed_by uuid references main.user_profiles (id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table if not exists main.inventory_requisitions (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references main.inventory_items (id) on delete cascade,
  quantity numeric(14,2) not null check (quantity > 0),
  reason text not null check (char_length(reason) between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  comment text check (comment is null or char_length(comment) <= 500),
  requested_by uuid not null references main.user_profiles (id),
  reviewed_by uuid references main.user_profiles (id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table if not exists main.finance_entries (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('income', 'expense')),
  amount numeric(14,2) not null check (amount >= 0),
  category text not null check (char_length(category) between 1 and 80),
  description text not null check (char_length(description) between 1 and 500),
  entry_date date not null,
  created_by uuid not null references main.user_profiles (id),
  created_at timestamptz not null default now()
);

create index if not exists inventory_updates_status_created_idx
  on main.inventory_updates (status, created_at desc);
create index if not exists inventory_requisitions_status_created_idx
  on main.inventory_requisitions (status, created_at desc);
create index if not exists finance_entries_date_idx
  on main.finance_entries (entry_date desc);

alter table main.inventory_items enable row level security;
alter table main.inventory_updates enable row level security;
alter table main.inventory_requisitions enable row level security;
alter table main.finance_entries enable row level security;

revoke all on main.inventory_items, main.inventory_updates,
  main.inventory_requisitions, main.finance_entries
  from public, anon, authenticated;
grant all on main.inventory_items, main.inventory_updates,
  main.inventory_requisitions, main.finance_entries
  to service_role;

notify pgrst, 'reload schema';

commit;
