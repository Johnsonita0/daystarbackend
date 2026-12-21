begin;

do $$
begin
  if to_regclass('main.departments') is null
    or to_regclass('main.department_memberships') is null then
    raise exception 'Run supabase/admin_management.sql before department_operations.sql.';
  end if;
  if not exists (
    select 1
    from main.user_profiles
    where role in ('admin', 'pastoral_team') and status = 'active'
  ) then
    raise exception 'An active administrator is required to seed departments.';
  end if;
end;
$$;

alter table main.departments
  add column if not exists menu_items jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'departments_menu_items_array_check'
      and conrelid = 'main.departments'::regclass
  ) then
    alter table main.departments
      add constraint departments_menu_items_array_check
      check (jsonb_typeof(menu_items) = 'array');
  end if;
end;
$$;

with seed(name, description, menu_items) as (
  values
    ('Evangelism', 'Outreach, follow-up, and weekly Evangelism reports.', '["Weekly reports","Outreach planning","Follow-ups"]'::jsonb),
    ('Ushering', 'Welcome, seating, and service support.', '["Service roster","Guest welcome"]'::jsonb),
    ('Choir & Music', 'Worship, rehearsal, and music ministry coordination.', '["Rehearsals","Service assignments"]'::jsonb),
    ('Prayer', 'Prayer meetings and prayer ministry coordination.', '["Prayer meetings","Prayer requests"]'::jsonb),
    ('Welfare', 'Member care, welfare support, and visits.', '["Care requests","Visits"]'::jsonb),
    ('Follow-up', 'Newcomer care and follow-up coordination.', '["Newcomer follow-ups","Visits"]'::jsonb),
    ('Sunday School & Children', 'Bible teaching and children''s ministry.', '["Class attendance","Lesson planning"]'::jsonb),
    ('Media & Technical', 'Parish media, communications, and service technology.', '["Service media","Publishing calendar"]'::jsonb),
    ('Protocol', 'Service and parish event coordination.', '["Service assignments","Event planning"]'::jsonb),
    ('Hospitality', 'Guest welcome and hospitality coordination.', '["Welcome roster","Guest follow-ups"]'::jsonb),
    ('Facilities & Sanctuary', 'Sanctuary preparation and facilities care.', '["Maintenance","Service preparation"]'::jsonb)
)
insert into main.departments (name, description, created_by, menu_items)
select seed.name,
       seed.description,
       admin.id,
       seed.menu_items
from seed
cross join lateral (
  select id
  from main.user_profiles
  where role in ('admin', 'pastoral_team') and status = 'active'
  order by created_at asc
  limit 1
) as admin
where not exists (
  select 1
  from main.departments existing
  where lower(existing.name) = lower(seed.name)
);

create table if not exists main.evangelism_reports (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references main.user_profiles (id) on delete cascade,
  week_start date not null,
  no_activity boolean not null default false,
  outreach_date date,
  location text not null default '' check (char_length(location) <= 120),
  people_contacted integer not null default 0 check (people_contacted between 0 and 100000),
  first_time_decisions integer not null default 0 check (first_time_decisions between 0 and 100000),
  follow_ups integer not null default 0 check (follow_ups between 0 and 100000),
  notes text not null default '' check (char_length(notes) <= 2000),
  status text not null default 'submitted'
    check (status in ('submitted', 'reviewed', 'follow_up')),
  admin_note text not null default '' check (char_length(admin_note) <= 1000),
  reviewed_by uuid references main.user_profiles (id),
  reviewed_at timestamptz,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (profile_id, week_start),
  check (
    not no_activity
    or (people_contacted = 0 and first_time_decisions = 0 and follow_ups = 0)
  )
);

create index if not exists evangelism_reports_week_idx
  on main.evangelism_reports (week_start desc, submitted_at desc);
alter table main.evangelism_reports enable row level security;
revoke all on table main.evangelism_reports
  from public, anon, authenticated, service_role;
grant all on table main.evangelism_reports to service_role;

create table if not exists main.department_operation_logs (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references main.departments (id) on delete cascade,
  menu_item text not null check (char_length(menu_item) between 1 and 80),
  title text not null check (char_length(title) between 1 and 150),
  details text not null default '' check (char_length(details) <= 2000),
  status text not null default 'planned'
    check (status in ('planned', 'in_progress', 'done')),
  due_at timestamptz,
  created_by uuid not null references main.user_profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists department_operation_logs_department_menu_idx
  on main.department_operation_logs (department_id, menu_item, due_at asc, created_at desc);
alter table main.department_operation_logs enable row level security;
revoke all on table main.department_operation_logs
  from public, anon, authenticated, service_role;
grant all on table main.department_operation_logs to service_role;

notify pgrst, 'reload schema';

commit;
