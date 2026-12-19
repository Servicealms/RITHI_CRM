-- ===========================================================================
-- EVERY v1 REQUEST IS COPIED TO REQUEST REGISTRATION v2 (0552).
--   The v1 original is untouched. Each v1 request gets ONE copy per machine,
--   sharing a new request number and a True Key in the month it was raised,
--   numbered after that month's highest key. Every other field is the
--   original's; extra names the original. An attended, still-pending copy gets
--   a Req_VisitTable row: Unsolved, the master's own WORK IN PROGRESS, the
--   Attended Date, the request's engineer. Answered requests are copied with no
--   visit row, and no visit is filed on any call. A re-run copies nothing new.
--   With no Work in Progress on the master, nothing is copied.
-- Run ONCE after _stub.sql + every migration. Every error printed is labelled
-- `expect ERROR` -- anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

-- A v2 request already holding key 0001 in December 2026, and five v1 requests.
alter table public.call_requests disable trigger req_visit_file_on_register;
insert into public.call_requests (reqid, true_key, submitted_at, engineer, email, call_type, party_name, product, serial_no, status) values
  ('C552-0', 'RQ2-2612-0001', '2026-12-01 10:00+05:30', 'E0', 'e0@x.com', 'FIELD CALL', 'P', 'CP', 'S0', 'Pending');
insert into public.call_requests (reqid, submitted_at, engineer, email, call_type, party_name, product, serial_no,
                                  standard_complaint, reported_problem, call_attended, attended_date, status, ucn, cancel_reason, extra) values
  -- A: pending, attended, two machines
  ('C552-A', '2026-12-05 09:00+05:30', 'ENG A', 'a@x.com', 'FIELD CALL', 'PARTY A', 'CP', 'SA1', 'NOT WORKING', 'dead', 'Yes', '2026-12-04', 'Pending', null, null, '{"note":"kept"}'),
  ('C552-A', '2026-12-05 09:00+05:30', 'ENG A', 'a@x.com', 'FIELD CALL', 'PARTY A', 'CP', 'SA2', 'NOT WORKING', 'dead', 'Yes', '2026-12-04', 'Pending', null, null, '{}'),
  -- B: pending, not attended
  ('C552-B', '2026-12-06 09:00+05:30', 'ENG B', 'b@x.com', 'FIELD CALL', 'PARTY B', 'CP', 'SB1', 'X', 'y', 'No', null, 'Pending', null, null, '{}'),
  -- C: registered, attended
  ('C552-C', '2026-11-20 09:00+05:30', 'ENG C', 'c@x.com', 'FIELD CALL', 'PARTY C', 'CP', 'SC1', 'X', 'y', 'Yes', '2026-11-19', 'Registered', 'U552C', null, '{}'),
  -- D: cancelled, attended
  ('C552-D', '2026-12-07 09:00+05:30', 'ENG D', 'd@x.com', 'FIELD CALL', 'PARTY D', 'CP', 'SD1', 'X', 'y', 'Yes', '2026-12-06', 'Cancelled', null, 'dup', '{}'),
  -- E: pending, Attended = Yes but no date
  ('C552-E', '2026-12-08 09:00+05:30', 'ENG E', 'e@x.com', 'FIELD CALL', 'PARTY E', 'CP', 'SE1', 'X', 'y', 'Yes', null, 'Pending', null, null, '{}');
alter table public.call_requests enable trigger req_visit_file_on_register;

\echo '--- 1. with no Work in Progress on the master, nothing is copied ---'
begin;
  update public.masters set active = false where name = 'pendingreason' and upper(regexp_replace(value, '[^A-Za-z]', '', 'g')) = 'WORKINPROGRESS';
\echo 'expect ERROR: no active "Work in Progress" value'
\ir ../migrations/0552_request_v1_to_v2.sql
rollback;
\echo 'expect: 0'
select count(*) as copies from public.call_requests where extra ? 'v1_unique_key';

\echo '--- 2. the copy runs ---'
\ir ../migrations/0552_request_v1_to_v2.sql

\echo 'expect: 6 copies | 5 requests | the originals still have no True Key and are unchanged (6 rows)'
select count(*) as copies, count(distinct reqid) as requests from public.call_requests where extra ? 'v1_unique_key';
select count(*) as originals_untouched from public.call_requests
 where reqid like 'C552-%' and reqid <> 'C552-0' and true_key is null;

\echo 'expect: A -> RQ2-2612-0002 (2 machines), B -> 0003, D -> 0004, E -> 0005, C -> RQ2-2611-0001; new numbers, not C552-'
select c.extra->>'v1_reqid' as v1, c.true_key, count(*) as machines, bool_and(c.reqid not like 'C552-%') as new_number,
       count(distinct c.reqid) as one_number
  from public.call_requests c where c.extra ? 'v1_unique_key'
 group by 1, 2 order by 1;

\echo 'expect: every field the same as the original, extra keeps "note", status/UCN/cancellation copied'
select o.reqid, (o.submitted_at, o.engineer, o.email, o.call_type, o.party_name, o.product, o.serial_no, o.standard_complaint,
        o.reported_problem, o.call_attended, o.attended_date, o.status, o.ucn, o.cancel_reason)
     is not distinct from
       (c.submitted_at, c.engineer, c.email, c.call_type, c.party_name, c.product, c.serial_no, c.standard_complaint,
        c.reported_problem, c.call_attended, c.attended_date, c.status, c.ucn, c.cancel_reason) as same,
       c.extra->>'note' as note, c.unique_key = c.reqid || '-' || c.product || '-' || c.serial_no as own_unique_key
  from public.call_requests o join public.call_requests c on c.extra->>'v1_unique_key' = o.unique_key
 order by o.unique_key;

\echo 'expect: 2 visit rows, both for A: Unsolved | WORK IN PROGRESS | 2026-12-04 | ENG A | a@x.com | entered at the request time; none for B C D E'
select t.visit_key, t.call_status, t.pending_reason, t.visit_date, t.engineer, t.engineer_email,
       t.visit_entry_at = '2026-12-05 09:00+05:30'::timestamptz as entry_is_request_time, t.filed_at is null as not_filed
  from public.req_visit_table t join public.call_requests c on c.unique_key = t.request_unique_key
 where c.extra ? 'v1_unique_key' order by 1;

\echo 'expect: 0 -- nothing filed on any call (the registered copy C carries U552C but no visit reached it)'
select count(*) as visits_on_u552c from public.reports where ucn = 'U552C';

\echo '--- 3. a re-run copies nothing new ---'
\ir ../migrations/0552_request_v1_to_v2.sql
\echo 'expect: 6 | 2'
select (select count(*) from public.call_requests where extra ? 'v1_unique_key') as copies,
       (select count(*) from public.req_visit_table t join public.call_requests c on c.unique_key = t.request_unique_key
         where c.extra ? 'v1_unique_key') as visits;

\echo '--- 4. registering the pending attended copy files its Unsolved visit on the call ---'
alter table public.field_calls disable trigger user;
insert into public.field_calls (ucn, call_number, call_type, reg_date, complaint_date, product_name, serial, party_name, allocated_to)
values ('U552A', 'N552A', 'FIELD CALL', current_date, current_date, 'CP', 'SA1', 'PARTY A', 'ENG A');
alter table public.field_calls enable trigger user;
update public.call_requests set ucn = 'U552A', status = 'Registered'
 where extra->>'v1_reqid' = 'C552-A' and serial_no = 'SA1';
\echo 'expect: 1 | Unsolved'
select count(*) as filed, min(call_status) as status from public.reports where ucn = 'U552A';
