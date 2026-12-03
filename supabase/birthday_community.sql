begin;

do $$
begin
  if to_regclass('main.user_profiles') is null then
    raise exception 'Run supabase/main.sql first: main.user_profiles does not exist.';
  end if;
end;
$$;

create table if not exists main.birthday_comments (
  id uuid primary key default gen_random_uuid(),
  celebrant_profile_id uuid not null
    constraint birthday_comments_celebrant_profile_id_fkey
    references main.user_profiles (id) on delete cascade,
  author_profile_id uuid not null
    constraint birthday_comments_author_profile_id_fkey
    references main.user_profiles (id) on delete cascade,
  parent_comment_id uuid,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  constraint birthday_comments_id_celebrant_unique
    unique (id, celebrant_profile_id),
  constraint birthday_comments_parent_celebrant_fkey
    foreign key (parent_comment_id, celebrant_profile_id)
    references main.birthday_comments (id, celebrant_profile_id)
    on delete cascade
);

create index if not exists birthday_comments_celebrant_created_at_idx
  on main.birthday_comments (celebrant_profile_id, created_at desc);

create index if not exists birthday_comments_created_at_idx
  on main.birthday_comments (created_at desc);

alter table main.birthday_comments enable row level security;
revoke all on main.birthday_comments from anon, authenticated;
grant all on main.birthday_comments to service_role;

create table if not exists main.birthday_post_reactions (
  celebrant_profile_id uuid not null
    references main.user_profiles (id) on delete cascade,
  profile_id uuid not null
    references main.user_profiles (id) on delete cascade,
  reaction text not null
    check (reaction in ('like', 'love', 'celebrate', 'laugh', 'support', 'wow')),
  created_at timestamptz not null default now(),
  primary key (celebrant_profile_id, profile_id)
);

alter table main.birthday_post_reactions enable row level security;
revoke all on main.birthday_post_reactions from anon, authenticated;
grant all on main.birthday_post_reactions to service_role;

create table if not exists main.birthday_comment_reactions (
  comment_id uuid not null,
  celebrant_profile_id uuid not null,
  profile_id uuid not null
    references main.user_profiles (id) on delete cascade,
  reaction text not null
    check (reaction in ('like', 'love', 'celebrate', 'laugh', 'support', 'wow')),
  created_at timestamptz not null default now(),
  primary key (comment_id, profile_id),
  constraint birthday_comment_reactions_comment_celebrant_fkey
    foreign key (comment_id, celebrant_profile_id)
    references main.birthday_comments (id, celebrant_profile_id)
    on delete cascade
);

create index if not exists birthday_comment_reactions_celebrant_idx
  on main.birthday_comment_reactions (celebrant_profile_id, comment_id);

alter table main.birthday_comment_reactions enable row level security;
revoke all on main.birthday_comment_reactions from anon, authenticated;
grant all on main.birthday_comment_reactions to service_role;

notify pgrst, 'reload schema';

commit;