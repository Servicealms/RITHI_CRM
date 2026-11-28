-- READ-ONLY. The Product Database mirror reads product_database in windows of
-- ids closed at both ends (CallReg.gs _pdbWindow). Times the FIRST window and a
-- middle one, as a signed-in administrator (row-level security on). Prints
-- timings and plan shapes only -- no data, no name, no id.
select length(set_config('request.jwt.claims',
         json_build_object('role', 'authenticated',
           'sub', (select p.id from public.profiles p where p.role = 'admin' and coalesce(p.active, true) order by p.id limit 1))::text,
         false)) > 0 as impersonating_an_admin;
set role authenticated;
explain (analyze, timing off, summary on, costs off)
  select * from public.product_database
   where id >= (select min(id) from public.products)
     and id <= (select id from public.products order by id offset 299 limit 1)
   order by id;
explain (analyze, timing off, summary on, costs off)
  select * from public.product_database
   where id >= (select id from public.products order by id offset 10000 limit 1)
     and id <= (select id from public.products order by id offset 10299 limit 1)
   order by id;
reset role;
