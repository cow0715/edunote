-- Production only, after the route and migration are live. Never replay old rows.
begin;
select cron.schedule('edunote-lesson-notices','* * * * *','select public.dispatch_lesson_delivery_tick()');
commit;
