begin;

do $$
begin
  if to_regclass('main.user_profiles') is null then
    raise exception 'Run supabase/main.sql first: main.user_profiles does not exist.';
  end if;
end;
$$;

create table if not exists main.bible_notes (
  profile_id uuid not null references main.user_profiles (id) on delete cascade,
  translation_id text not null check (translation_id in ('yor', 'ibo', 'kjv', 'asv', 'web')),
  book_id text not null check (book_id ~ '^[A-Z0-9]{2,4}$'),
  chapter_id text not null,
  verse_number integer not null check (verse_number between 1 and 200),
  note text not null check (char_length(note) between 1 and 3000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (profile_id, translation_id, book_id, chapter_id, verse_number),
  check (chapter_id ~ ('^' || book_id || '[0-9]{2,3}$'))
);

create index if not exists bible_notes_chapter_idx
  on main.bible_notes (profile_id, translation_id, book_id, chapter_id);

create table if not exists main.bible_preferences (
  profile_id uuid primary key references main.user_profiles (id) on delete cascade,
  default_translation_id text not null default 'kjv'
    check (default_translation_id in ('yor', 'ibo', 'kjv', 'asv', 'web')),
  updated_at timestamptz not null default now()
);

alter table main.bible_notes enable row level security;
alter table main.bible_preferences enable row level security;
grant usage on schema main to service_role;
grant all privileges on table main.bible_notes to service_role;
grant all privileges on table main.bible_preferences to service_role;

commit;
