-- ===========================================================================
-- AN UNATTENDED CALL WHOSE REQUEST WAS ATTENDED GETS THAT VISIT (0555).
-- A Registered/Mapped v2 request marked attended with a date, on a call that
-- reads Unattended, gets its Req_VisitTable row (Unsolved / Work in Progress,
-- visit date = Attended Date) filed into public.reports with the Visit Entry
-- Date = now. A call that already has a visit, a request not attended, and a
-- second machine on the same call get nothing. A re-run adds nothing.
-- Run ONCE after _stub.sql + every migration. Every error printed is labelled
-- `expect ERROR` -- anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

alter table public.field_calls disable trigger user;
insert into public.field_calls (ucn, call_number, call_type, reg_date, complaint_date, product_name, serial, party_name, allocated_to) values
  ('U555A', 'N555A', 'FIELD CALL', '2026-12-01', '2026-12-01', 'CP', 'S5A', 'P', 'ENG'),
  ('U555B', 'N555B', 'FIELD CALL', '2026-12-01', '2026-12-01', 'CP', 'S5B', 'P', 'ENG'),
  ('U555C', 'N555C', 'FIELD CALL', '2026-12-01', '2026-12-01', 'CP', 'S5C', 'P', 'ENG'),
  ('U555D', 'N555D', 'FIELD CALL', '2026-12-01', '2026-12-01', 'CP', 'S5D', 'P', 'ENG');
alter table public.field_calls enable trigger user;
-- B already has a visit of its own.
insert into public.reports (uid, ucn, call_status, visit_at, updated_at) values
  ('R555B', 'U555B', 'Solved', '2026-12-03 10:00+00', '2026-12-03 10:00+00');

alter table public.call_requests disable trigger req_visit_file_on_register;
insert into public.call_requests (reqid, true_key, submitted_at, engineer, email, call_type, party_name, product, serial_no, call_attended, attended_date, status, ucn) values
  ('C555-A', 'RQ2-2612-9551', '2026-12-01 09:00+05:30', 'ENG A', 'a555@x.com', 'FIELD CALL', 'P', 'CP', 'S5A',  'Yes', '2026-12-02', 'Registered', 'U555A'),
  ('C555-B', 'RQ2-2612-9552', '2026-12-01 09:00+05:30', 'ENG B', 'b555@x.com', 'FIELD CALL', 'P', 'CP', 'S5B',  'Yes', '2026-12-02', 'Mapped',     'U555B'),
  ('C555-C', 'RQ2-2612-9553', '2026-12-01 09:00+05:30', 'ENG C', 'c555@x.com', 'FIELD CALL', 'P', 'CP', 'S5C',  'No',  null,         'Registered', 'U555C'),
  ('C555-D', 'RQ2-2612-9554', '2026-12-01 09:00+05:30', 'ENG D', 'd555@x.com', 'FIELD CALL', 'P', 'CP', 'S5D',  'Yes', '2026-12-04', 'Registered', 'U555D'),
  ('C555-E', 'RQ2-2612-9555', '2026-12-01 09:00+05:30', 'ENG D', 'd555@x.com', 'FIELD CALL', 'P', 'CP', 'S5D2', 'Yes', '2026-12-04', 'Mapped',     'U555D');
alter table public.call_requests enable trigger req_visit_file_on_register;

\echo 'expect: U555A Unattended | U555B (has a visit) | U555C Unattended | U555D Unattended'
select ucn, public.call_open_state(last_status, last_visit_at) as state from public.calls where ucn like 'U555%' order by ucn;

\echo '--- 1. the backfill ---'
\ir ../migrations/0555_unattended_call_gets_request_visit.sql

\echo 'expect: U555A 1 visit, U555B 1 (its own, unchanged), U555C 0, U555D 1 (one per call)'
select c.ucn, (select count(*) from public.reports r where r.ucn = c.ucn) as visits
  from public.calls c where c.ucn like 'U555%' order by c.ucn;

\echo 'expect: U555A Unsolved | WORK IN PROGRESS (the master''s spelling) | visit 2026-12-02 | entry is now | engineer ENG A | the report says it came from v2'
select r.ucn, r.call_status, r.pending_reason, (r.visit_at at time zone 'UTC')::date as visit_date,
       r.updated_at > now() - interval '1 hour' as entry_is_now, r.engineer, r.data->>'Source' as source,
       r.data->>'Visit Entry Date' = to_char(r.updated_at at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI:SS') as entry_text_matches
  from public.reports r where r.ucn in ('U555A', 'U555D') order by r.ucn;

\echo 'expect: U555A and U555D now read Unsolved; U555C still Unattended'
select ucn, open_state from public.calls where ucn in ('U555A', 'U555D') union all select ucn, public.call_open_state(last_status, last_visit_at) from public.calls where ucn = 'U555C' order by 1;

\echo 'expect: 2 intermediate rows, both filed against their call'
select t.request_unique_key, t.ucn, t.report_uid = t.visit_key as filed, t.call_status
  from public.req_visit_table t where t.true_key like 'RQ2-2612-955%' order by 1;

\echo '--- 2. a re-run adds nothing: expect 0 | 1 | 1 ---'
\ir ../migrations/0555_unattended_call_gets_request_visit.sql
select (select count(*) from public.reports where ucn = 'U555C') as c,
       (select count(*) from public.reports where ucn = 'U555A') as a,
       (select count(*) from public.reports where ucn = 'U555D') as d;
