create schema if not exists main;

create table if not exists main.business_submissions (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (char_length(business_name) between 1 and 100),
  category text not null check (category in ('Fashion', 'Food', 'Technology', 'Property')),
  description text not null check (char_length(description) between 1 and 300),
  submitted_by uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending_review' check (status in ('pending_review', 'approved', 'rejected')),
  submitted_at timestamptz not null default now()
);

alter table main.business_submissions enable row level security;

grant usage on schema main to service_role;
grant select, insert on main.business_submissions to service_role;
