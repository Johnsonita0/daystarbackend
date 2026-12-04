begin;

create or replace function main.broadcast_app_data_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    jsonb_build_object('table', tg_table_name, 'operation', tg_op),
    'data_changed',
    'daystar-app',
    false
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function main.broadcast_app_data_change()
  from public, anon, authenticated, service_role;
grant execute on function main.broadcast_app_data_change()
  to service_role;

do $$
declare
  target_table record;
begin
  for target_table in
    select tablename
    from pg_tables
    where schemaname = 'main'
  loop
    execute format(
      'drop trigger if exists daystar_app_data_changed on main.%I',
      target_table.tablename
    );
    execute format(
      'create trigger daystar_app_data_changed after insert or update or delete on main.%I for each row execute function main.broadcast_app_data_change()',
      target_table.tablename
    );
  end loop;
end;
$$;

commit;
