begin;

do $$
begin
  if to_regclass('main.user_profiles') is null then
    raise exception 'Run supabase/main.sql first: main.user_profiles does not exist.';
  end if;
end;
$$;

create table if not exists main.member_form_submissions (
  profile_id uuid primary key references main.user_profiles (id) on delete cascade,
  source_row_number integer not null,
  submitted_at timestamptz,
  source_role text,
  passport_photo_url text,
  title text,
  full_name text,
  gender text,
  birth_date date,
  place_of_birth text,
  sms_phone text,
  whatsapp_phone text,
  email text,
  residential_address text,
  landmark text,
  hometown text,
  state_of_origin text,
  country text,
  occupation text,
  marital_status text,
  spouse_name text,
  wedding_anniversary text,
  children text,
  emergency_contact text,
  spiritual_milestones text,
  joined_rccg_date text,
  departments text,
  employer text,
  qualifications text,
  former_religion text,
  bible_college text,
  wit_completion text,
  ordination_level text,
  marriage_type text,
  previous_marriage text,
  previous_church text,
  service_reason text,
  consent text,
  next_of_kin text,
  raw_data jsonb not null,
  imported_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table main.member_form_submissions
  add column if not exists raw_data jsonb,
  add column if not exists imported_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists lga_of_origin text,
  add column if not exists number_of_children integer;

alter table main.user_profiles
  add column if not exists birth_date date,
  add column if not exists avatar_url text;

create index if not exists member_form_submissions_submitted_at_idx
  on main.member_form_submissions (submitted_at desc);
create index if not exists member_form_submissions_full_name_idx
  on main.member_form_submissions (full_name);

alter table main.member_form_submissions enable row level security;

revoke all on table main.member_form_submissions from anon, authenticated;
grant all privileges on table main.member_form_submissions to service_role;

commit;
