-- 0509: a PM call type is stored "P M VISIT", whatever spelling arrives; a
-- combined or other type is left alone.
\echo == 0509 the rule ==
select public.uniform_call_type('PM') = 'P M VISIT' as pm,
       public.uniform_call_type(' pm visit ') = 'P M VISIT' as pm_visit,
       public.uniform_call_type('P M VISIT') = 'P M VISIT' as already,
       public.uniform_call_type('P M VISIT & FIELD') = 'P M VISIT & FIELD' as combined_kept,
       public.uniform_call_type('FIELD') = 'FIELD' as field_kept,
       public.uniform_call_type('INSTALLATION') = 'INSTALLATION' as install_kept,
       public.uniform_call_type(null) is null as null_kept;

\echo == 0509 every table with a call_type carries the trigger ==
select count(*) = 10 as ten_tables
  from pg_trigger g
 where g.tgname = 'a0_call_type_uniform'
   and g.tgrelid in (select to_regclass('public.' || t) from unnest(array['field_calls', 'installation_calls', 'pm_calls',
         'call_requests', 'pending_registrations', 'feedback', 'field_failure_reports', 'call_history',
         'dccr_history_import', 'dccr_call_history']) t);

\echo == 0509 a Call History row in another spelling is stored uniform (partitioned) ==
select count(*) > 0 as partitions_carry_it from pg_trigger g join pg_inherits i on i.inhrelid = g.tgrelid
 where g.tgname = 'a0_call_type_uniform' and i.inhparent = 'public.call_history'::regclass;

\echo == 0509 an insert and an update in another spelling are stored uniform ==
insert into public.pm_calls (ucn, call_type, party_name, product_name, serial)
values ('TEST-0509-1', 'PM', 'X', 'Y', 'Z');
select call_type = 'P M VISIT' as inserted_uniform from public.pm_calls where ucn = 'TEST-0509-1';
update public.pm_calls set call_type = 'PM VISIT' where ucn = 'TEST-0509-1';
select call_type = 'P M VISIT' as updated_uniform from public.pm_calls where ucn = 'TEST-0509-1';
