-- ===========================================================================
-- 0528  A CALL TAKEN OUT OF EVERY REGISTER, KEPT IN A SEPARATE TABLE (2026-12-03).
--
-- The user: "Remove "26H13F0011" and add it in a Different database..", then,
-- asked: removed from EVERYWHERE, kept in a NEW separate table, reason
-- "Missing information".
--
--   1. `excluded_calls` -- one row per call taken out: the UCN, which call
--      register it was in, the reason, who and when, and how many rows moved.
--   2. `excluded_call_rows` -- every row that carried the UCN, AS IT WAS
--      (`to_jsonb`), with the table it came from. Nothing is lost: a row can be
--      put back by hand from here. Neither table is read by any screen, so the
--      call is in no register, count, filter or export.
--   3. `exclude_call(ucn, reason)` -- the move, in one transaction. It is NOT
--      callable through the API (revoked from every API role) -- it is run here
--      or in the SQL editor -- because it removes quality records, which 0049
--      refuses to the app on purpose.
--
-- WHAT IT WILL NOT MOVE. A call with SPARE requests or consumption, an FFR or an
-- indoor job is HELD BACK WHOLE and left exactly as it was: a spare moves an
-- engineer's hand stock and an FFR is a quality record with a register of its
-- own, so moving those is a decision about them, not about the call -- and
-- moving the call without them would leave records pointing at nothing. The
-- result says which held it back; the notice prints counts only (the
-- migration log is public).
--
-- Tables that carry the UCN and ARE moved: the three call registers, the
-- visits (reports), the DCCR review and Call Report review, the call request
-- and the sheet-era pending registration, feedback, vigilance changes,
-- complaint suggestions, the DCCR audit-hide mark, the visit-date reads and
-- crops, the installation warranty start, and the history stores (Call
-- History, its pre-split copy, DCCR History and its import).
-- ===========================================================================

create table if not exists public.excluded_calls (
  ucn          text primary key,
  call_table   text not null default '',
  reason       text not null,
  rows_moved   integer not null default 0,
  excluded_by  text not null default current_user,
  excluded_at  timestamptz not null default now()
);
create table if not exists public.excluded_call_rows (
  id            bigserial primary key,
  ucn           text not null,
  source_table  text not null,
  row_data      jsonb not null,
  moved_at      timestamptz not null default now()
);
create index if not exists excluded_call_rows_ucn on public.excluded_call_rows (ucn);
-- Row-level security ON with no policy: no API role reads or writes either
-- table (the counters' pattern). They are read in the Supabase table editor.
alter table public.excluded_calls enable row level security;
alter table public.excluded_call_rows enable row level security;
revoke all on public.excluded_calls, public.excluded_call_rows from anon, authenticated;

create or replace function public.exclude_call(p_ucn text, p_reason text)
returns text language plpgsql security definer set search_path = public as $$
declare
  u text := btrim(coalesce(p_ucn, ''));
  moved_tables text[] := array[
    'field_calls', 'installation_calls', 'pm_calls', 'reports', 'call_reviews',
    'call_report_reviews', 'call_requests', 'pending_registrations', 'feedback',
    'call_vigilance_changes', 'complaint_suggestions', 'dccr_audit_hidden',
    'req_visit_table', 'visit_date_reads', 'visit_report_crops',
    'installation_warranty_starts', 'call_history', 'call_history_pre_split',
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

do $$
begin
  if to_regprocedure('public.sys_columns_attach(regclass)') is not null then
    perform public.sys_columns_attach('public.excluded_calls'::regclass);
    perform public.sys_columns_attach('public.excluded_call_rows'::regclass);
  end if;
end $$;

-- The one asked for. On a database that does not hold it (a fresh rebuild)
-- this reports "not found" and changes nothing. Counts only in the log.
do $$
declare r text;
begin
  r := public.exclude_call('26H13F0011', 'Missing information');
  raise notice '0528: %', r;
end $$;
