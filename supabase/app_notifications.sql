begin;

do $$
begin
  if to_regclass('main.user_profiles') is null then
    raise exception 'Run supabase/main.sql first: main.user_profiles does not exist.';
  end if;
  if to_regprocedure('main.broadcast_app_data_change()') is null then
    raise exception 'Run supabase/app_realtime.sql before app_notifications.sql.';
  end if;
end;
$$;

create table if not exists main.app_notifications (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references main.user_profiles (id) on delete cascade,
  actor_profile_id uuid references main.user_profiles (id) on delete set null,
  notification_type text not null
    check (notification_type in ('birthday_comment', 'birthday_reply', 'community_message')),
  message text not null check (char_length(btrim(message)) between 1 and 500),
  destination text not null default 'Community',
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists app_notifications_profile_created_idx
  on main.app_notifications (profile_id, created_at desc);

create index if not exists app_notifications_unread_profile_idx
  on main.app_notifications (profile_id, created_at desc)
  where read_at is null;

alter table main.app_notifications enable row level security;
revoke all on table main.app_notifications
  from public, anon, authenticated, service_role;
grant all on table main.app_notifications to service_role;

drop trigger if exists daystar_app_data_changed on main.app_notifications;
create trigger daystar_app_data_changed
  after insert or update or delete on main.app_notifications
  for each row execute function main.broadcast_app_data_change();

notify pgrst, 'reload schema';
commit;
