-- Development only: private administrator entrypoint for prepared data copies.
DO $install$
BEGIN
 IF current_setting('edunote.target_project_ref',true) IS DISTINCT FROM 'otlyfjciikngdoazjusq' THEN
  RAISE NOTICE 'Skipping development-only copy administrator helper'; RETURN;
 END IF;
 CREATE SCHEMA IF NOT EXISTS edunote_dev_tools;
 REVOKE ALL ON SCHEMA edunote_dev_tools FROM PUBLIC,anon,authenticated,service_role,edunote_app;
 CREATE OR REPLACE FUNCTION edunote_dev_tools.apply_copy(p_run uuid,p_kind text DEFAULT 'source')
 RETURNS void LANGUAGE plpgsql SECURITY INVOKER
 AS $admin_apply$
DECLARE
 copy_run uuid := p_run;
 copy_kind text := p_kind;
 r record; batch_row record; cols text; table_list text; expected bigint; actual bigint; manifest jsonb;
BEGIN
 IF current_setting('edunote.target_project_ref',true) IS DISTINCT FROM 'otlyfjciikngdoazjusq'
    OR copy_run IS NULL OR copy_kind NOT IN ('source','backup') OR current_user NOT IN ('postgres','supabase_admin') THEN
  RAISE EXCEPTION 'Explicit development administrator target/run required';
 END IF;
 SELECT payload->0 INTO manifest FROM public.edunote_dev_copy_stage
 WHERE run_id=copy_run AND kind='ready' AND schema_name='meta' AND table_name='manifest';
 IF manifest IS NULL THEN RAISE EXCEPTION 'Validated Storage/data preparation is required'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m')
    AND (has_table_privilege('anon',c.oid,'SELECT') OR has_table_privilege('anon',c.oid,'INSERT')
      OR has_table_privilege('anon',c.oid,'UPDATE') OR has_table_privilege('anon',c.oid,'DELETE')))
 THEN RAISE EXCEPTION 'Development anonymous access is open'; END IF;

 -- Reject missing pages and concurrent development inserts/deletes before truncating.
 FOR r IN SELECT * FROM jsonb_to_recordset(manifest->'summary') AS x(kind text,"table" text,rows bigint) LOOP
  SELECT coalesce(sum(jsonb_array_length(payload)),0) INTO actual FROM public.edunote_dev_copy_stage
   WHERE run_id=copy_run AND kind=r.kind AND schema_name='public' AND table_name=r."table";
  IF actual<>r.rows THEN RAISE EXCEPTION 'Staged row count mismatch'; END IF;
  IF r.kind='backup' AND copy_kind='source' THEN
   EXECUTE format('SELECT count(*) FROM public.%I',r."table") INTO actual;
   IF actual<>r.rows THEN RAISE EXCEPTION 'Development changed after backup'; END IF;
  END IF;
 END LOOP;
 SELECT count(DISTINCT table_name) INTO expected FROM public.edunote_dev_copy_stage
  WHERE run_id=copy_run AND kind=copy_kind AND schema_name='public';
 SELECT count(*),string_agg(format('%I.%I',n.nspname,c.relname),', ' ORDER BY c.relname)
  INTO actual,table_list FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind='r' AND c.relname<>'edunote_dev_copy_stage';
 IF expected<>actual OR expected<>50 THEN RAISE EXCEPTION 'Unexpected development table inventory'; END IF;
 EXECUTE 'TRUNCATE '||table_list||' RESTART IDENTITY';

 FOR r IN SELECT table_name,sum(jsonb_array_length(payload)) AS expected FROM public.edunote_dev_copy_stage
  WHERE run_id=copy_run AND kind=copy_kind AND schema_name='public' GROUP BY table_name ORDER BY table_name LOOP
  SELECT string_agg(format('%I',a.attname),', ' ORDER BY a.attnum) INTO cols
   FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public' AND c.relname=r.table_name AND a.attnum>0 AND NOT a.attisdropped AND a.attgenerated='';
  IF cols IS NULL THEN RAISE EXCEPTION 'Unexpected staged table'; END IF;
  FOR batch_row IN SELECT payload FROM public.edunote_dev_copy_stage WHERE run_id=copy_run
    AND kind=copy_kind AND schema_name='public' AND table_name=r.table_name ORDER BY batch LOOP
   EXECUTE format('INSERT INTO public.%I (%s) OVERRIDING SYSTEM VALUE SELECT %s FROM jsonb_populate_recordset(NULL::public.%I,$1)',r.table_name,cols,cols,r.table_name) USING batch_row.payload;
  END LOOP;
  EXECUTE format('SELECT count(*) FROM public.%I',r.table_name) INTO actual;
  IF actual<>r.expected THEN RAISE EXCEPTION 'Restored row count mismatch'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.teacher t WHERE NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=t.auth_id))
 THEN RAISE EXCEPTION 'Development login mapping is invalid'; END IF;

 -- Validate foreign keys skipped by replica mode. UNIQUE/CHECK constraints still run on insert.
 FOR r IN
  SELECT c.conname,c.conrelid::regclass AS child,c.confrelid::regclass AS parent,
   string_agg(format('x.%I IS NOT NULL',a.attname),' AND ' ORDER BY k.ord) AS nonnull,
   string_agg(format('x.%I = y.%I',a.attname,b.attname),' AND ' ORDER BY k.ord) AS comparison
  FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace
  CROSS JOIN LATERAL unnest(c.conkey,c.confkey) WITH ORDINALITY k(a,b,ord)
  JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.a
  JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=k.b
  WHERE c.contype='f' AND n.nspname='public'
  GROUP BY c.oid,c.conname,c.conrelid,c.confrelid
 LOOP
  EXECUTE format('SELECT count(*) FROM %s x WHERE %s AND NOT EXISTS(SELECT 1 FROM %s y WHERE %s)',r.child,r.nonnull,r.parent,r.comparison) INTO actual;
  IF actual<>0 THEN RAISE EXCEPTION 'Foreign key validation failed'; END IF;
 END LOOP;
 FOR r IN
  SELECT s.oid::regclass AS seq,n.nspname,c.relname,a.attname,q.seqstart
  FROM pg_class s JOIN pg_sequence q ON q.seqrelid=s.oid
  JOIN pg_depend d ON d.objid=s.oid AND d.classid='pg_class'::regclass AND d.refclassid='pg_class'::regclass AND d.deptype IN ('a','i')
  JOIN pg_class c ON c.oid=d.refobjid JOIN pg_namespace n ON n.oid=c.relnamespace
  JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=d.refobjsubid
  WHERE s.relkind='S' AND n.nspname='public' AND c.relname<>'edunote_dev_copy_stage'
 LOOP
  EXECUTE format('SELECT max(%I) FROM %I.%I',r.attname,r.nspname,r.relname) INTO actual;
  PERFORM pg_catalog.setval(r.seq,coalesce(actual,r.seqstart),actual IS NOT NULL);
 END LOOP;
 INSERT INTO public.edunote_dev_copy_stage(run_id,kind,schema_name,table_name,batch,payload)
 VALUES(copy_run,'manifest','meta','applied',0,jsonb_build_array(jsonb_build_object('applied_at',clock_timestamp(),'public_tables',expected,'copy_kind',copy_kind,'auth_mode','preserved-development-login')))
 ON CONFLICT(run_id,kind,schema_name,table_name,batch) DO UPDATE SET payload=excluded.payload;

END;
$admin_apply$;
 REVOKE ALL ON FUNCTION edunote_dev_tools.apply_copy(uuid,text) FROM PUBLIC,anon,authenticated,service_role,edunote_app;
END $install$;
