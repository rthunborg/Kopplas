-- Run with psql -XqAt -v ON_ERROR_STOP=1. Never print row contents.
\set QUIET on
begin isolation level repeatable read read only;
set local search_path = pg_catalog;
set local timezone = 'UTC';
set local datestyle = 'ISO, YMD';
-- PostgreSQL must refuse a partial view from an RLS-filtered backup role.
set local row_security = off;
select to_regnamespace('admin_recovery_private') is not null as present \gset
select jsonb_agg(jsonb_build_array(version, name) order by version)::text as versions
from supabase_migrations.schema_migrations \gset
-- pg_dump assumes initdb's public schema. Bind its owner, all other
-- grants and effective CREATE separately from the one omitted default.
with ns as (select * from pg_namespace where nspname='public'),
grants as (
  select a.grantee=0 and a.grantor=ns.nspowner and a.privilege_type='USAGE'
           and not a.is_grantable as default_usage,
    jsonb_build_array(pg_get_userbyid(a.grantor),
      case when a.grantee<>0 then pg_get_userbyid(a.grantee) end,
      a.privilege_type,a.is_grantable) as item
  from ns, lateral aclexplode(coalesce(ns.nspacl,acldefault('n',ns.nspowner))) a
), clients as (
  select rolname,has_schema_privilege(rolname,'public','CREATE') as can_create,
    has_schema_privilege(rolname,'public','USAGE') as can_use
  from pg_roles where rolname in ('anon','authenticated','service_role')
)
select jsonb_build_object(
  'otherPrivileges', encode(sha256(convert_to(jsonb_build_array(
    pg_get_userbyid(nspowner),
    (select jsonb_agg(item order by item) from grants where not default_usage),
    (select jsonb_agg(jsonb_build_array(rolname,can_create) order by rolname) from clients)
  )::text,'UTF8')),'hex'),
  'publicUsage', exists(select from grants where default_usage),
  'usage', (select jsonb_agg(can_use order by rolname) from clients)
)::text as public_schema from ns \gset
\if :present
with
  tbl as (select * from pg_class where oid = 'admin_recovery_private.intents'::regclass),
  ns as (select * from pg_namespace where nspname = 'admin_recovery_private'),
  routines as (
    select p.*, n.nspname, n.nspname || '.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ')' as signature
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'admin_recovery_private' or (n.nspname = 'public' and p.proname in
      ('admin_prepare_password_recovery','admin_acknowledge_password_recovery',
       'admin_password_recovery_confirmation','admin_password_recovery_transition','admin_password_recovery_link_status'))
  ),
  clients as (select rolname from pg_roles where rolname in ('anon','authenticated','service_role')),
  keys as (
    select conname, contype, confdeltype, convalidated, pg_get_constraintdef(oid) as definition
    from pg_constraint where conrelid = (select oid from tbl)
  ),
  catalog as (
    select jsonb_build_object(
      'schema', jsonb_build_array(pg_get_userbyid(ns.nspowner), (select jsonb_agg(grant_row order by grant_row) from (
          select jsonb_build_array(pg_get_userbyid(a.grantor),
            case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
            a.privilege_type,a.is_grantable) as grant_row
          from aclexplode(coalesce(ns.nspacl,acldefault('n',ns.nspowner))) a
        ) grants)),
      'table', jsonb_build_array(pg_get_userbyid(tbl.relowner), (select jsonb_agg(grant_row order by grant_row) from (
          select jsonb_build_array(pg_get_userbyid(a.grantor),
            case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
            a.privilege_type,a.is_grantable) as grant_row
          from aclexplode(coalesce(tbl.relacl,acldefault('r',tbl.relowner))) a
        ) grants), tbl.relrowsecurity, tbl.relforcerowsecurity),
      'columns', (select jsonb_agg(jsonb_build_array(attname, format_type(atttypid, atttypmod), attnotnull,
        attacl::text, pg_get_expr(adbin,adrelid)) order by attnum)
        from pg_attribute left join pg_attrdef on adrelid = attrelid and adnum = attnum
        where attrelid = tbl.oid and attnum > 0 and not attisdropped),
      'constraints', (select jsonb_agg(to_jsonb(k) order by conname) from keys k),
      'indexes', (select jsonb_agg(jsonb_build_array(pg_get_indexdef(indexrelid),indisvalid,indisready)
        order by pg_get_indexdef(indexrelid)) from pg_index where indrelid=tbl.oid),
      'functions', (select jsonb_agg(jsonb_build_array(signature,pg_get_userbyid(proowner),(select jsonb_agg(grant_row order by grant_row) from (
          select jsonb_build_array(pg_get_userbyid(a.grantor),
            case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
            a.privilege_type,a.is_grantable) as grant_row
          from aclexplode(coalesce(proacl,acldefault('f',proowner))) a
        ) grants),
        pg_get_functiondef(oid)) order by signature) from routines)
    ) as facts from ns,tbl
  )
select jsonb_build_object(
  'ledger', :'versions'::jsonb, 'publicSchema', :'public_schema'::jsonb,
  'private', jsonb_build_object(
    'catalog', (select encode(sha256(convert_to(facts::text,'UTF8')),'hex') from catalog),
    'count', count(*),
    'rows', encode(sha256(convert_to(coalesce(string_agg(
      encode(sha256(convert_to(to_jsonb(i)::text,'UTF8')),'hex'), '' order by operation_id),''),'UTF8')),'hex'),
    'structure', (select relkind='r' and relrowsecurity from tbl)
      and (select count(*)=15 from pg_attribute where attrelid=(select oid from tbl) and attnum>0 and not attisdropped)
      and (select count(*) filter(where contype='f')=4 and count(*) filter(where contype='p')=1
           and count(*) filter(where contype='u')=2 and count(*) filter(where contype='c')=10
           and bool_and(convalidated and (contype <> 'f' or confdeltype='c')) from keys)
      and (select count(*)=4 and bool_and(indisvalid and indisready)
           and bool_or(indexrelid=to_regclass('admin_recovery_private.admin_recovery_intents_user'))
           from pg_index where indrelid=(select oid from tbl))
      and not exists(select from pg_policy where polrelid=(select oid from tbl)),
    'access', (select count(*)=3 and bool_and(
        not has_schema_privilege(rolname,'admin_recovery_private','USAGE,CREATE')
        and not has_table_privilege(rolname,'admin_recovery_private.intents','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
        and not has_any_column_privilege(rolname,'admin_recovery_private.intents','SELECT,INSERT,UPDATE,REFERENCES'))
        from clients),
    'executors', (select jsonb_object_agg(signature,
        array(select rolname from clients where has_function_privilege(rolname,r.oid,'EXECUTE') order by rolname))
      from routines r),
    'routineCount', (select count(*) from routines)
  )
) from admin_recovery_private.intents i;
\else
-- At 125 even a residual public recovery routine is inconsistent.
select jsonb_build_object('ledger', :'versions'::jsonb, 'publicSchema', :'public_schema'::jsonb, 'private', null)
where not exists (
  select from pg_proc where pronamespace='public'::regnamespace and proname in
    ('admin_prepare_password_recovery','admin_acknowledge_password_recovery',
     'admin_password_recovery_confirmation','admin_password_recovery_transition','admin_password_recovery_link_status')
);
\endif
commit;
