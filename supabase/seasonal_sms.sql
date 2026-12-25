begin;

create table if not exists main.seasonal_sms_log (
  campaign_id text primary key check (campaign_id ~ '^(christmas|new-year)-[0-9]{4}$'),
  status text not null check (status in ('sending', 'sent', 'failed')),
  provider_message_id text,
  error_code text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

alter table main.seasonal_sms_log enable row level security;
revoke all on table main.seasonal_sms_log from public, anon, authenticated, service_role;
grant all on table main.seasonal_sms_log to service_role;

create or replace function main.claim_seasonal_sms(p_campaign_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  claimed boolean := false;
begin
  insert into main.seasonal_sms_log (campaign_id, status)
  values (p_campaign_id, 'sending')
  on conflict (campaign_id) do update
    set status = 'sending',
        provider_message_id = null,
        error_code = null,
        sent_at = null,
        created_at = now()
    where main.seasonal_sms_log.status = 'failed'
  returning true into claimed;

  return coalesce(claimed, false);
end;
$$;

revoke all on function main.claim_seasonal_sms(text)
  from public, anon, authenticated, service_role;
grant execute on function main.claim_seasonal_sms(text)
  to service_role;

create table if not exists main.seasonal_email_log (
  campaign_id text primary key check (campaign_id ~ '^(christmas|new-year)-[0-9]{4}$'),
  status text not null check (status in ('sending', 'sent', 'failed')),
  sent_count integer not null default 0,
  error_code text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

alter table main.seasonal_email_log enable row level security;
revoke all on table main.seasonal_email_log from public, anon, authenticated, service_role;
grant all on table main.seasonal_email_log to service_role;

create or replace function main.claim_seasonal_email(p_campaign_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  claimed boolean := false;
begin
  insert into main.seasonal_email_log (campaign_id, status)
  values (p_campaign_id, 'sending')
  on conflict (campaign_id) do update
    set status = 'sending',
        sent_count = 0,
        error_code = null,
        sent_at = null,
        created_at = now()
    where main.seasonal_email_log.status = 'failed'
  returning true into claimed;

  return coalesce(claimed, false);
end;
$$;

revoke all on function main.claim_seasonal_email(text)
  from public, anon, authenticated, service_role;
grant execute on function main.claim_seasonal_email(text)
  to service_role;

notify pgrst, 'reload schema';

commit;
