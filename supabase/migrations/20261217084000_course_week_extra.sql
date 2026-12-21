create table public.course_week_extra (
 week_id uuid references public.week(id) on delete cascade,
 student_id uuid references public.student(id) on delete cascade,
 mock boolean not null, vocab boolean not null, material boolean not null,
 primary key(week_id,student_id)
);
alter table public.course_week_extra enable row level security;
revoke all on public.course_week_extra from anon,authenticated;
grant select,insert,update,delete on public.course_week_extra to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('weekly-papers','weekly-papers',false,52428800,array['application/pdf']) on conflict(id) do nothing;