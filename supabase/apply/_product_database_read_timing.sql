-- READ-ONLY. Why the Product Database mirror (CallReg.gs productDbMirror)
-- times out reading public.product_database in pages. Prints TIMINGS AND
-- PLAN SHAPES ONLY -- no row of data, no name, no id (the workflow log is
-- public). Run through Actions -> Apply database migrations -> mode: probe.
select (select count(*) from public.products) as machines,
       (select string_agg(rolname || ': ' || coalesce(array_to_string(rolconfig, ','), '(none)'), ' ; ')
          from pg_roles where rolname in ('authenticated', 'anon', 'authenticator')) as role_settings;

-- 1. As the owner (no row-level security): the first page, the last page by
--    OFFSET, and the last page by KEYSET.
explain (analyze, timing off, summary on, costs off)
  select * from public.product_database order by id limit 1000;
explain (analyze, timing off, summary on, costs off)
  select * from public.product_database order by id limit 1000 offset 19000;
explain (analyze, timing off, summary on, costs off)
  select * from public.product_database
   where id > (select id from public.products order by id offset 19000 limit 1)
   order by id limit 1000;

-- 2. The same three as a signed-in ADMINISTRATOR (row-level security on).
select length(set_config('request.jwt.claims',
         json_build_object('role', 'authenticated',
           'sub', (select p.id from public.profiles p where p.role = 'admin' and coalesce(p.active, true) order by p.id limit 1))::text,
         false)) > 0 as impersonating_an_admin;
set role authenticated;
explain (analyze, timing off, summary on, costs off)
  select * from public.product_database order by id limit 1000;
explain (analyze, timing off, summary on, costs off)
  select * from public.product_database order by id limit 1000 offset 19000;
explain (analyze, timing off, summary on, costs off)
  select * from public.product_database
   where id > (select id from public.products order by id offset 19000 limit 1)
   order by id limit 1000;
reset role;
