-- Temporary, service-role-only transport for a development data copy.
-- Ordinary migrations are a no-op; explicitly opt in only on edunote-dev.
DO $stage$
BEGIN
 IF current_setting('edunote.target_project_ref',true) IS DISTINCT FROM 'otlyfjciikngdoazjusq' THEN
  RAISE NOTICE 'Skipping development-only copy staging'; RETURN;
 END IF;
 CREATE TABLE IF NOT EXISTS public.edunote_dev_copy_stage (
  run_id uuid NOT NULL,
  kind text NOT NULL CHECK(kind IN ('source','backup','manifest','ready')),
  schema_name text NOT NULL,
  table_name text NOT NULL,
  batch integer NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY(run_id,kind,schema_name,table_name,batch)
 );
 ALTER TABLE public.edunote_dev_copy_stage ENABLE ROW LEVEL SECURITY;
 REVOKE ALL ON public.edunote_dev_copy_stage FROM PUBLIC,anon,authenticated,edunote_app;
 GRANT ALL ON public.edunote_dev_copy_stage TO service_role;
END $stage$;
