-- Only explicitly listed course posts expose their title. No asset keys or targeting data.
create or replace function public.homepage_locked_titles()
returns table(id text, title text, board text, family boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id::text, p.body->>'title',
    case when p.body->>'section' = 'notice' then 'notices'
         when p.body#>>'{fields,video}' = 'yes' then 'replay' else 'resources' end,
    p.parents
  from public.homepage_course_post p
  join public.teacher t on t.id=p.teacher_id and t.approval_status='approved'
  where p.body#>>'{fields,listing}'='locked'
    and p.body->>'section' in ('resource','notice')
    and p.body->>'visible'='true' and p.body->>'pending' is distinct from 'true'
    and p.id=p.body->>'id' and p.id ~ '^[a-zA-Z0-9_-]{1,160}$'
    and nullif(trim(p.body->>'title'),'') is not null
    and not exists (
      select from public.homepage_document d, jsonb_array_elements(d.body->'blocks') b
      where d.kind='public' and b->>'id'=p.id
    )
  order by p.body#>>'{fields,date}' desc nulls last,p.id;
$$;
revoke all on function public.homepage_locked_titles() from public;
grant execute on function public.homepage_locked_titles() to anon, authenticated;
