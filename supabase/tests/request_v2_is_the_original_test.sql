-- ===========================================================================
-- THE v2 REQUEST IS THE ORIGINAL (0553), AND REQUESTS ARE RAISED ON v2 ONLY (0554).
--   0553: each 0552 copy is folded into its original -- the original keeps its
--   Request No, Unique ID, UCN and status and takes the True Key; the visit
--   rows move to it; an answer given on the copy moves to a pending original;
--   the copy goes. A pair answered differently on both sides is left alone.
--   0554: every role opening Request Registration opens v2; saving on v2 needs
--   "Raise call requests"; a signed-in user cannot raise a v1 request, nor
--   register or map one; cancelling one still works; the importer is exempt.
-- Run ONCE after _stub.sql + every migration. Every error printed is labelled
-- `expect ERROR` -- anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

insert into auth.users (id, email) values
  ('0e553000-0000-0000-0000-000000000001', 'v553_eng@x.com'),
  ('0e553000-0000-0000-0000-000000000002', 'v553_viewer@x.com'),
  ('0e553000-0000-0000-0000-000000000003', 'v553_loader@x.com')
on conflict do nothing;
insert into public.profiles (id, email, full_name, role) values
  ('0e553000-0000-0000-0000-000000000001', 'v553_eng@x.com',    'V553 Eng',    'v553_eng'),
  ('0e553000-0000-0000-0000-000000000002', 'v553_viewer@x.com', 'V553 Viewer', 'v553_viewer'),
  ('0e553000-0000-0000-0000-000000000003', 'v553_loader@x.com', 'V553 Loader', 'v553_loader')
on conflict (id) do update set role = excluded.role, full_name = excluded.full_name;
insert into public.app_roles (role, label, permissions) values
  ('v553_eng',    'E', '["mod:/request-registration","request.create","calls.view"]'),
  ('v553_viewer', 'V', '["mod:/request-registration","calls.view","data.view_all"]'),
  ('v553_loader', 'L', '["mod:/request-registration","request.create","calls.view","bulk.upload"]'),
  ('v553_empty',  'X', '[]')
on conflict (role) do update set permissions = excluded.permissions;
create or replace procedure public.be(p text) language plpgsql as $$
begin update public.harness set uid = (select id from auth.users where email = p), email = p; end $$;
grant select on public.harness to authenticated;

-- v1 requests, then 0552's copy of them.
alter table public.call_requests disable trigger a1_call_requests_v2_only;
alter table public.call_requests disable trigger req_visit_file_on_register;
insert into public.call_requests (reqid, submitted_at, engineer, email, call_type, party_name, product, serial_no, call_attended, attended_date, status, ucn, created_by) values
  ('C553-P', '2026-12-10 09:00+05:30', 'V553 Eng', 'v553_eng@x.com', 'FIELD CALL', 'P', 'CP', 'S1', 'Yes', '2026-12-09', 'Pending', null, '0e553000-0000-0000-0000-000000000001'),
  ('C553-Q', '2026-12-10 10:00+05:30', 'V553 Eng', 'v553_eng@x.com', 'FIELD CALL', 'P', 'CP', 'S2', 'No', null, 'Pending', null, '0e553000-0000-0000-0000-000000000001'),
  ('C553-R', '2026-12-10 11:00+05:30', 'V553 Eng', 'v553_eng@x.com', 'FIELD CALL', 'P', 'CP', 'S3', 'No', null, 'Registered', 'U553R', '0e553000-0000-0000-0000-000000000001'),
  ('C553-X', '2026-12-10 12:00+05:30', 'V553 Eng', 'v553_eng@x.com', 'FIELD CALL', 'P', 'CP', 'S4', 'No', null, 'Registered', 'U553X1', '0e553000-0000-0000-0000-000000000001');
-- R's Unique ID was imported in a form the trigger would not rebuild (as the
-- live 'R23704-EXTEND-XT-XT 2907' could be): the fold must keep it as stored.
alter table public.call_requests disable trigger call_requests_biu;
update public.call_requests set unique_key = 'C553-R-EXTEND-XT-XT 2907' where reqid = 'C553-R';
alter table public.call_requests enable trigger call_requests_biu;
\ir ../migrations/0552_request_v1_to_v2.sql
-- Work done on copies before the fold: Q's copy registered; X's copy registered as a DIFFERENT call.
update public.call_requests set ucn = 'U553Q', status = 'Registered' where extra->>'v1_reqid' = 'C553-Q';
update public.call_requests set ucn = 'U553X2', status = 'Registered' where extra->>'v1_reqid' = 'C553-X';
alter table public.call_requests enable trigger req_visit_file_on_register;
alter table public.call_requests enable trigger a1_call_requests_v2_only;

\echo '--- 1. the fold ---'
\ir ../migrations/0553_request_v2_is_the_original.sql
\echo 'expect: C553-P Pending, C553-Q Registered U553Q, C553-R Registered U553R with its imported Unique ID C553-R-EXTEND-XT-XT 2907 kept -- each keeps its own Unique ID and has a True Key; C553-X untouched (U553X1, no True Key)'
select reqid, unique_key, true_key ~ '^RQ2-2612-[0-9]{4}$' as keyed, status, coalesce(ucn, '') as ucn
  from public.call_requests where reqid like 'C553-%' order by reqid;
\echo 'expect: 1 copy left, the conflicting one (of C553-X, U553X2)'
select extra->>'v1_reqid' as copy_of, ucn from public.call_requests where extra ? 'v1_unique_key' and extra->>'v1_reqid' like 'C553-%';
\echo 'expect: P''s visit now belongs to C553-P-CP-S1, Unsolved, not filed'
select t.request_unique_key, t.call_status, t.report_uid = '' as not_filed
  from public.req_visit_table t where t.request_unique_key like 'C553-%' or t.visit_key in (select true_key || '-CP-S1' from public.call_requests where reqid = 'C553-P');
\echo 'expect: t -- call_requests_biu is switched back on'
select tgenabled = 'O' as biu_on from pg_trigger where tgrelid = 'public.call_requests'::regclass and tgname = 'call_requests_biu';
\echo '--- a re-run changes nothing: expect 1 copy left ---'
\ir ../migrations/0553_request_v2_is_the_original.sql
select count(*) as copies_left from public.call_requests where extra ? 'v1_unique_key' and extra->>'v1_reqid' like 'C553-%';

\echo '--- 2. v2 for every role opening Request Registration; an empty role left alone ---'
\ir ../migrations/0554_requests_on_v2_only.sql
\echo 'expect: v553_eng t | v553_loader t | v553_viewer t | v553_empty f'
select role, permissions ? 'mod:/request-registration-v2' as v2 from public.app_roles where role like 'v553_%' order by role;

\echo '--- 3. an engineer raises on v2 ---'
call public.be('v553_eng@x.com');
begin; set local role authenticated;
\echo 'expect: 1'
  select (r->>'count')::int as requests from public.submit_call_request_v2(
    '{"email":"v553_eng@x.com","engineer":"V553 Eng","call_type":"FIELD","party_name":"P","call_attended":"No","plan_date":"2026-12-30"}'::jsonb,
    '[{"product":"CP","serial_no":"S9","standard_complaint":"X","reported_problem":"Y"}]'::jsonb) r;
commit;

\echo '--- 4. ...but not on v1 ---'
begin; set local role authenticated;
\echo 'expect ERROR: New requests are raised on Request Registration v2'
  insert into public.call_requests (reqid, engineer, email, call_type, party_name, product, serial_no)
  values ('C553-NEW', 'V553 Eng', 'v553_eng@x.com', 'FIELD CALL', 'P', 'CP', 'S10');
rollback;

\echo '--- 5. a page-only role cannot raise on v2 ---'
call public.be('v553_viewer@x.com');
begin; set local role authenticated;
\echo 'expect ERROR: Raising a request needs the Request Registration v2 page and "Raise call requests"'
  select public.submit_call_request_v2(
    '{"email":"v553_viewer@x.com","engineer":"V553 Viewer","call_type":"FIELD","party_name":"P","call_attended":"No"}'::jsonb,
    '[{"product":"CP","serial_no":"S11"}]'::jsonb);
rollback;

\echo '--- 6. a v1 request (C553-X, no True Key) cannot be registered or mapped, but can be cancelled ---'
call public.be('v553_eng@x.com');
begin; set local role authenticated;
\echo 'expect ERROR: was raised on Request Registration (v1)'
  update public.call_requests set status = 'Mapped', ucn = 'U553X3' where reqid = 'C553-X';
rollback;
alter table public.call_requests disable trigger req_visit_file_on_register;
update public.call_requests set status = 'Pending', ucn = '' where reqid = 'C553-X';
alter table public.call_requests enable trigger req_visit_file_on_register;
begin; set local role authenticated;
\echo 'expect ERROR: was raised on Request Registration (v1)'
  update public.call_requests set status = 'Registered', ucn = 'U553X3' where reqid = 'C553-X';
rollback;
begin; set local role authenticated;
\echo 'expect: 1 cancelled'
  with u as (update public.call_requests set status = 'Cancelled', cancel_reason = 'old', cancelled_at = now()
              where reqid = 'C553-X' returning 1) select count(*) as cancelled from u;
commit;

\echo '--- 7. a v2 request still registers ---'
begin; set local role authenticated;
\echo 'expect: 1'
  with u as (update public.call_requests set status = 'Mapped', ucn = 'U553R' where reqid = 'C553-P' returning 1) select count(*) as mapped from u;
rollback;

\echo '--- 8. the importer still loads a historical v1 request ---'
call public.be('v553_loader@x.com');
begin; set local role authenticated;
\echo 'expect: 1'
  with i as (insert into public.call_requests (reqid, engineer, email, call_type, party_name, product, serial_no, status, ucn)
             values ('C553-H', 'V553 Loader', 'v553_loader@x.com', 'FIELD CALL', 'P', 'CP', 'S12', 'Registered', 'U553H') returning 1)
  select count(*) as loaded from i;
rollback;
