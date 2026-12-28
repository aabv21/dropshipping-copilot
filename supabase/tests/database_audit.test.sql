-- Rules for every object in the schema. Each query lists what breaks a rule and must come back empty.
begin;

create extension if not exists pgtap with schema extensions;

select plan(11);

-- 1. RLS on every table in public.
select is_empty(
  $$
    select c.relname::text
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
  $$,
  'every public table has row level security enabled'
);

-- 2.
select is_empty(
  $$
    select c.relname::text
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
      and not exists (select 1 from pg_catalog.pg_constraint k where k.conrelid = c.oid and k.contype = 'p')
  $$,
  'every public table has a primary key'
);

-- 3. A bare auth.uid() in a policy runs once per row; wrapped in a select it runs once per statement (an init plan).
select is_empty(
  $$
    select tablename::text || '.' || policyname::text
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and pg_catalog.regexp_replace(
            coalesce(qual, '') || ' ' || coalesce(with_check, ''),
            '\(\s*SELECT\s+auth\.(uid|jwt|role)\(\)\s+AS\s+\w+\)', '', 'gi'
          ) ~* 'auth\.(uid|jwt|role)\(\)'
  $$,
  'every policy calls auth.uid(), auth.jwt() and auth.role() only inside a select'
);

-- 4.
select is_empty(
  $$
    select tablename::text || '.' || policyname::text
    from pg_catalog.pg_policies
    where schemaname = 'public' and roles <> '{authenticated}'::name[]
  $$,
  'every policy is to authenticated only'
);

-- 5. Security invoker functions too: a trigger or check function runs with the writer's search_path otherwise.
select is_empty(
  $$
    select n.nspname::text || '.' || p.proname::text
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and not exists (select 1 from pg_catalog.pg_depend d where d.objid = p.oid and d.deptype = 'e')
      and not ('search_path=""' = any (coalesce(p.proconfig, '{}')))
  $$,
  'every function in public and private sets search_path to empty'
);

-- 6. A null proacl means the default, which grants execute to PUBLIC.
select is_empty(
  $$
    select n.nspname::text || '.' || p.proname::text
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    cross join lateral pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
    where n.nspname in ('public', 'private')
      and not exists (select 1 from pg_catalog.pg_depend d where d.objid = p.oid and d.deptype = 'e')
      and a.grantee = 0
  $$,
  'no function in public or private is executable by PUBLIC'
);

-- 9. A foreign key without an index on its leading columns makes every delete or key update on the referenced table scan
-- the referencing one (the auth.users cascade included). Partial indexes do not cover every row.
select is_empty(
  $$
    select k.conrelid::regclass::text || ' ' || k.conname::text
    from pg_catalog.pg_constraint k
    join pg_catalog.pg_class r on r.oid = k.conrelid
    join pg_catalog.pg_namespace n on n.oid = r.relnamespace
    where k.contype = 'f' and n.nspname = 'public'
      and not exists (
        select 1 from pg_catalog.pg_index i
        where i.indrelid = k.conrelid
          and i.indpred is null
          and (i.indkey::int2[])[0:pg_catalog.cardinality(k.conkey) - 1] @> k.conkey
          and (i.indkey::int2[])[0:pg_catalog.cardinality(k.conkey) - 1] <@ k.conkey
      )
  $$,
  'every public foreign key has an index on its leading columns'
);

-- 10. Supabase's default privileges grant every new sequence (an identity column's included) to the API roles.
select is_empty(
  $$
    select c.relname::text || ' ' || r.rolname::text
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    cross join (values ('anon'::name), ('authenticated'::name)) r (rolname)
    where n.nspname = 'public' and c.relkind = 'S'
      and (has_sequence_privilege(r.rolname, c.oid, 'usage')
        or has_sequence_privilege(r.rolname, c.oid, 'select')
        or has_sequence_privilege(r.rolname, c.oid, 'update'))
  $$,
  'anon and authenticated hold no privilege on a public sequence'
);

-- 11. `on conflict (…)` watches a single unique index. With a second one over the same columns, two equal writes at the
-- same instant can meet there instead, and the person is told that something saved could not be saved.
select is_empty(
  $$
    select i.indexrelid::regclass::text || ' repeats ' || j.indexrelid::regclass::text
    from pg_catalog.pg_index i
    join pg_catalog.pg_index j on j.indrelid = i.indrelid and j.indexrelid <> i.indexrelid
    join pg_catalog.pg_class c on c.oid = i.indrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and i.indisunique and i.indpred is null and i.indexprs is null
      and j.indisunique and j.indpred is null and j.indexprs is null
      and i.indkey::int2[] @> j.indkey::int2[]
  $$,
  'no unique index repeats another'
);

-- 13. Local wall times are `time` and local days `date`; an instant is always timestamptz.
select is_empty(
  $$
    select table_name::text || '.' || column_name::text
    from information_schema.columns
    where table_schema = 'public' and data_type = 'timestamp without time zone'
  $$,
  'no public column is a timestamp without time zone'
);

-- 14. A text column is bounded by a check or a foreign key. Scope: plain text and varchar columns of public tables; any
-- check or foreign key naming the column counts as its bound (its content is not read); jsonb and text[] are left out
-- (text[] columns carry catalog checks).
select is_empty(
  $$
    select c.relname::text || '.' || a.attname::text
    from pg_catalog.pg_attribute a
    join pg_catalog.pg_class c on c.oid = a.attrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
      and a.atttypid in ('text'::regtype, 'varchar'::regtype)
      and not exists (
        select 1 from pg_catalog.pg_constraint k
        where k.conrelid = c.oid and k.contype in ('c', 'f') and a.attnum = any (k.conkey)
      )
  $$,
  'every public text column has a check or a foreign key'
);

select * from finish();
rollback;
