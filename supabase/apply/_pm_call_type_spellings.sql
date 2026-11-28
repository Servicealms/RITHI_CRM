-- READ-ONLY. How each table spells a PM call type: one row per table and
-- spelling, with its count. Counts only (the workflow log is public). Anything
-- whose spaces-removed upper case starts with PM is a PM call type
-- (callFamily() in src/lib/calltype.ts, call_table_for() in SQL).
select t, call_type, n from (
            select 'pm_calls' t, call_type, count(*) n from public.pm_calls group by 2
  union all select 'field_calls', call_type, count(*) from public.field_calls where replace(upper(coalesce(call_type,'')),' ','') like 'PM%' group by 2
  union all select 'installation_calls', call_type, count(*) from public.installation_calls where replace(upper(coalesce(call_type,'')),' ','') like 'PM%' group by 2
  union all select 'call_requests', call_type, count(*) from public.call_requests where replace(upper(coalesce(call_type,'')),' ','') like 'PM%' group by 2
  union all select 'pending_registrations', call_type, count(*) from public.pending_registrations where replace(upper(coalesce(call_type,'')),' ','') like 'PM%' group by 2
  union all select 'feedback', call_type, count(*) from public.feedback where replace(upper(coalesce(call_type,'')),' ','') like 'PM%' group by 2
  union all select 'field_failure_reports', call_type, count(*) from public.field_failure_reports where replace(upper(coalesce(call_type,'')),' ','') like 'PM%' group by 2
  union all select 'call_history', call_type, count(*) from public.call_history where replace(upper(coalesce(call_type,'')),' ','') like 'PM%' group by 2
  union all select 'dccr_history_import', call_type, count(*) from public.dccr_history_import where replace(upper(coalesce(call_type,'')),' ','') like 'PM%' group by 2
) x order by 1, 3 desc;
