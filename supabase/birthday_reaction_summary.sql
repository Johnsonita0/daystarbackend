begin;

do $$
begin
  if to_regclass('main.birthday_comments') is null
    or to_regclass('main.birthday_post_reactions') is null
    or to_regclass('main.birthday_comment_reactions') is null then
    raise exception 'Run supabase/birthday_community.sql first.';
  end if;
end;
$$;

create or replace function main.birthday_reaction_summary(
  p_celebrant_profile_id uuid,
  p_comment_ids uuid[],
  p_profile_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  with post_counts as (
    select reaction, count(*)::integer as reaction_count
    from main.birthday_post_reactions
    where p_celebrant_profile_id is not null
      and celebrant_profile_id = p_celebrant_profile_id
    group by reaction
  ),
  post_mine as (
    select reaction
    from main.birthday_post_reactions
    where p_celebrant_profile_id is not null
      and celebrant_profile_id = p_celebrant_profile_id
      and profile_id = p_profile_id
    limit 1
  ),
  comment_reaction_rows as (
    select
      comment_id,
      reaction,
      count(*)::integer as reaction_count,
      max(reaction) filter (where profile_id = p_profile_id) as my_reaction
    from main.birthday_comment_reactions
    where comment_id = any(coalesce(p_comment_ids, array[]::uuid[]))
      and (
        p_celebrant_profile_id is null
        or celebrant_profile_id = p_celebrant_profile_id
      )
    group by comment_id, reaction
  ),
  comment_summaries as (
    select
      comment_id,
      jsonb_object_agg(reaction, reaction_count) as counts,
      sum(reaction_count)::integer as total,
      max(my_reaction) as my_reaction
    from comment_reaction_rows
    group by comment_id
  )
  select jsonb_build_object(
    'post',
    jsonb_build_object(
      'counts',
      coalesce(
        (select jsonb_object_agg(reaction, reaction_count) from post_counts),
        '{}'::jsonb
      ),
      'total',
      coalesce((select sum(reaction_count) from post_counts), 0),
      'myReaction',
      (select reaction from post_mine)
    ),
    'comments',
    coalesce(
      (
        select jsonb_object_agg(
          comment_id::text,
          jsonb_build_object(
            'counts', counts,
            'total', total,
            'myReaction', my_reaction
          )
        )
        from comment_summaries
      ),
      '{}'::jsonb
    )
  );
$function$;

revoke all on function main.birthday_reaction_summary(uuid, uuid[], uuid)
  from public, anon, authenticated, service_role;
grant execute on function main.birthday_reaction_summary(uuid, uuid[], uuid)
  to service_role;

notify pgrst, 'reload schema';

commit;
