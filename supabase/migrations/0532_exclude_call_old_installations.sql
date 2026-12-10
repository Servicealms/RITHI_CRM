-- ===========================================================================
-- 0532  EXCLUDING A CALL ALSO MOVES ITS OLD INSTALLATION DETAIL (0530).
--
-- exclude_call() (0528) moves every row carrying a UCN out of the live tables
-- by an explicit list. 0530 put the uploaded installation rows in a table of
-- their own, so that list gains it; otherwise an excluded installation would
-- go on deciding its machine's warranty from the new table.
-- 0528's definition verbatim, with that one table added.
-- ===========================================================================

create or replace function public.exclude_call(p_ucn text, p_reason text)
returns text language plpgsql security definer set search_path = public as $$
declare
  u text := btrim(coalesce(p_ucn, ''));
  moved_tables text[] := array[
    'field_calls', 'installation_calls', 'pm_calls', 'reports', 'call_reviews',
    'call_report_reviews', 'call_requests', 'pending_registrations', 'feedback',
    'call_vigilance_changes', 'complaint_suggestions', 'dccr_audit_hidden',
    'req_visit_table', 'visit_date_reads', 'visit_report_crops',
    'installation_warranty_starts', 'old_installation_details', 'call_history', 'call_history_pre_split',
    'dccr_call_history', 'dccr_history_import'];
  holding_tables text[] := array[
    'spare_requests', 'spare_consumption', 'spare_consumption_history',
    'field_failure_reports', 'ffr_sheet_updates', 'indoor_jobs'];
  t text; n bigint; held text := ''; total integer := 0; reg text := '';
begin
  if u = '' then raise exception 'exclude_call: no UCN given.'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'exclude_call: a reason is required.'; end if;
  if exists (select 1 from public.excluded_calls where ucn = u) then
    return 'already excluded';
  end if;

  -- Held back whole if anything it must not move carries the UCN.
  foreach t in array holding_tables loop
    continue when to_regclass('public.' || t) is null;
    execute format('select count(*) from public.%I where ucn = $1', t) into n using u;
    if n > 0 then held := held || format('%s %s; ', t, n); end if;
  end loop;
  if held <> '' then
    return 'held back, nothing moved -- ' || held;
  end if;

  foreach t in array array['field_calls', 'installation_calls', 'pm_calls'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('select count(*) from public.%I where ucn = $1', t) into n using u;
    if n > 0 then reg := t; end if;
  end loop;

  -- Copy, then delete, table by table. The deletes run as the owner, which
  -- 0049's retention guard allows (it refuses the app's role only).
  foreach t in array moved_tables loop
    continue when to_regclass('public.' || t) is null;
    execute format(
      'insert into public.excluded_call_rows (ucn, source_table, row_data)
       select $1, %L, to_jsonb(x) from public.%I x where x.ucn = $1', t, t) using u;
    get diagnostics n = row_count;
    if n > 0 then
      execute format('delete from public.%I where ucn = $1', t) using u;
      total := total + n;
    end if;
  end loop;

  if total = 0 then
    return 'not found, nothing moved';
  end if;
  insert into public.excluded_calls (ucn, call_table, reason, rows_moved)
  values (u, reg, btrim(p_reason), total);
  return format('moved %s row(s)', total);
end $$;
revoke execute on function public.exclude_call(text, text) from public, anon, authenticated;
