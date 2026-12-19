-- ===========================================================================
-- 0555 -- AN UNATTENDED CALL WHOSE REQUEST WAS ATTENDED GETS THAT VISIT (the
-- user, 2026-12-19: "If the current status of the call is "Unattended", then
-- add the intermediate report and move that to visit report but keep the visit
-- entry date (timestamp) as the current date and time").
--
-- 0552 recorded an Unsolved / Work in Progress visit only for requests that
-- were attended with a date AND still pending. A request already registered or
-- mapped got none, because its call has its own visits. But some of those
-- calls have NO visit at all, so they read Unattended although the request
-- says an engineer attended on a known date.
--
-- For each such call -- the request has a True Key, is Registered or Mapped
-- onto it, is marked attended with an Attended Date, and the call reads
-- Unattended with no row in public.reports -- this:
--   1. adds the request's Req_VisitTable row: Call Status Unsolved, Pending
--      Reason the master's own Work in Progress, visit date = Attended Date,
--      engineer = the request's;
--   2. files it into public.reports (the visit history), exactly as
--      req_visit_file_on_register() files a v2 visit, EXCEPT that the Visit
--      Entry Date (reports.updated_at and the report's "Visit Entry Date") is
--      NOW, the time this ran -- the user's rule for this backfill -- where the
--      trigger uses the call's registration + 1 minute;
--   3. marks the Req_VisitTable row filed against the call.
-- The call then reads Unsolved through sync_call_last_visit().
--
-- ONE VISIT PER CALL: two machines' requests mapped onto the same call would
-- otherwise make two visits of one call on one day; the first by Unique ID is
-- used.
--
-- UNATTENDED is asked of the call's own last status and last visit
-- (call_open_state(), what stamps open_state) and not cancelled, rather than of
-- the stored open_state, so a call whose stamp is stale is judged as it is.
--
-- A ONE-TIME ACTIVITY (the user: "this is only a one time activity part of
-- migration"): nothing new is added to the request or registration path; it
-- runs once when merged, and the migration ledger does not run it again.
--
-- IDEMPOTENT all the same: once a call has a visit it is no longer Unattended, so a re-run
-- finds nothing. Counts only in the notice -- the migration log is public.
-- ===========================================================================

do $$
declare
  v_reason text;
  v_n      integer;
  v_now    timestamptz := now();
  v_add    integer := 0;
  v_filed  integer := 0;
  v_left   integer := 0;
begin
  select min(btrim(m.value)), count(distinct btrim(m.value))
    into v_reason, v_n
    from public.masters m
   where m.name = 'pendingreason' and m.active
     and upper(regexp_replace(m.value, '[^A-Za-z]', '', 'g')) = 'WORKINPROGRESS';
  if v_n <> 1 then
    raise exception 'The Pending Reason master must have exactly one active "Work in Progress" value (it has %), so no visit was added.', v_n;
  end if;

  create temp table _uv on commit drop as
    select distinct on (btrim(r.ucn))
           r.true_key || '-' || coalesce(nullif(btrim(r.product), ''), 'NA') || '-' || coalesce(nullif(btrim(r.serial_no), ''), 'NA') as visit_key,
           r.true_key, r.unique_key, btrim(r.ucn) as ucn,
           coalesce(r.product, '') as product, coalesce(r.serial_no, '') as serial_no,
           r.attended_date, coalesce(r.engineer, '') as engineer, coalesce(r.email, '') as email,
           coalesce(r.call_type, '') as call_type, r.created_by,
           coalesce(c.call_number, '') as call_number
      from public.call_requests r
      join public.calls c on c.ucn = btrim(r.ucn)
     where btrim(coalesce(r.true_key, '')) <> ''
       and lower(btrim(coalesce(r.status, ''))) in ('registered', 'mapped')
       and btrim(coalesce(r.ucn, '')) <> ''
       and lower(btrim(coalesce(r.call_attended, ''))) in ('y', 'yes', 'true', '1', 'attended')
       and r.attended_date is not null
       and c.cancelled_at is null
       and public.call_open_state(c.last_status, c.last_visit_at) = 'Unattended'
       and not exists (select 1 from public.reports p where p.ucn = c.ucn)
     order by btrim(r.ucn), r.unique_key;

  -- 1. The intermediate report. A row already there for the machine (never
  --    filed) is reused rather than duplicated.
  insert into public.req_visit_table (visit_key, true_key, request_unique_key, product, serial_no, call_status, pending_reason, visit_date)
  select visit_key, true_key, unique_key, product, serial_no, 'Unsolved', v_reason, attended_date
    from _uv
  on conflict (visit_key) do nothing;
  get diagnostics v_add = row_count;

  update public.req_visit_table t
     set engineer = u.engineer, engineer_email = u.email, created_by = u.created_by,
         visit_entry_at = v_now
    from _uv u
   where t.visit_key = u.visit_key and t.report_uid = '';

  -- 2. Into the visit history, entry date NOW.
  insert into public.reports (uid, ucn, call_number, call_status, pending_reason, engineer, engineer_email,
                              visit_at, updated_at, data)
  select t.visit_key, u.ucn, u.call_number, t.call_status, t.pending_reason, t.engineer, t.engineer_email,
         (t.visit_date::timestamp at time zone 'UTC'), v_now,
         jsonb_build_object(
           'Email-ID', t.engineer_email,
           'Call Type', u.call_type,
           'Visit Entry Date', to_char(v_now at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI:SS'),
           'Visit Date & Time', to_char(t.visit_date, 'YYYY-MM-DD'),
           'Source', 'Request Registration v2',
           'Request Key', t.visit_key)
    from _uv u join public.req_visit_table t on t.visit_key = u.visit_key
   where t.report_uid = ''
     -- not ON CONFLICT (uid): on a fresh rebuild this module runs before the
     -- key on reports.uid exists, and ON CONFLICT is checked even with no rows.
     and not exists (select 1 from public.reports p where p.uid = t.visit_key);
  get diagnostics v_filed = row_count;

  -- 3. Filed.
  update public.req_visit_table t
     set ucn = u.ucn, report_uid = t.visit_key, filed_at = v_now
    from _uv u
   where t.visit_key = u.visit_key and t.report_uid = ''
     and exists (select 1 from public.reports p where p.uid = t.visit_key);

  select count(*) into v_left
    from _uv u join public.calls c on c.ucn = u.ucn
   where c.cancelled_at is null and public.call_open_state(c.last_status, c.last_visit_at) = 'Unattended';

  raise notice '0555: % Unattended calls had an attended request; % intermediate rows added; % visits filed (Unsolved / %, entry date now); % still Unattended.',
    (select count(*) from _uv), v_add, v_filed, v_reason, v_left;
end $$;
