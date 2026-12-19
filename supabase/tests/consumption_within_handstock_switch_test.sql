-- ===========================================================================
-- BOOKING A SPARE BEYOND THE HAND STOCK IS AN ADMIN SWITCH (0551).
--
-- The user, 2026-12-19: "If Enabled - Engineers can add Spares even if they
-- dont have it in Handstock, if Disabled then it is restricted to what is
-- present in their Handstock with Qty."
--
--   1. never set: reads ON, and a line beyond the balance is booked (0401)
--   2. switched OFF: a visit line beyond the balance is REFUSED, in words
--   3. switched OFF: a line within the balance is booked; two lines that
--      together exceed it -- the second is refused
--   4. switched OFF: a reconciliation and a labour charge are still booked
--   5. switched back ON: a line beyond the balance is booked again
--   6. only config.manage may change the setting; an engineer's write writes
--      nothing
--
-- The bookings run as `authenticated`; a superuser ignores row-level security
-- and EXECUTE grants. Run ONCE after _stub.sql + every migration. Every error
-- printed is labelled `expect ERROR`.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

insert into auth.users (id, email) values
  ('0e610000-0000-0000-0000-000000000001', 'sw-eng@x.com'),
  ('0e610000-0000-0000-0000-000000000002', 'sw-coord@x.com'),
  ('0e610000-0000-0000-0000-000000000003', 'sw-admin@x.com')
on conflict do nothing;
insert into public.profiles (id, email, full_name, role, active) values
  ('0e610000-0000-0000-0000-000000000001', 'sw-eng@x.com',   'SW ENG',   'engineer',          true),
  ('0e610000-0000-0000-0000-000000000002', 'sw-coord@x.com', 'SW COORD', 'spare_coordinator', true),
  ('0e610000-0000-0000-0000-000000000003', 'sw-admin@x.com', 'SW ADMIN', 'admin',             true)
on conflict (id) do update set role = excluded.role, full_name = excluded.full_name, active = excluded.active;
insert into public.user_directory (name, email) values ('SW ENG', 'sw-eng@x.com');

create or replace procedure public.be(p text) language plpgsql as $$
begin update public.harness set uid = (select id from auth.users where email = p), email = p; end $$;
create or replace procedure public.nobody() language plpgsql as $$
begin update public.harness set uid = null, email = null; end $$;
grant select on public.harness to authenticated;

call public.nobody();
delete from public.app_settings where key = 'consumption.allow_beyond_handstock';
insert into public.parts (code, item_detail) values ('SW-1', 'SW-1|SW PART') on conflict do nothing;
insert into public.parts (code, item_detail, labour_charge) values ('SW-LAB', 'SW-LAB|SW LABOUR', true) on conflict do nothing;
update public.parts set labour_charge = true where code = 'SW-LAB';
insert into public.handstock_opening (engineer, part, qty, as_of, source) values
  ('SW ENG', 'SW-1|SW PART', 2, current_date, 'test');
insert into public.field_calls (ucn, call_number, party_name, allocated_to, last_status, last_visit_at, item_status) values
  ('SW-C1', 'CN-SW1', 'SW HOSP', 'SW ENG', 'Solved', now(), 'AMC');
insert into public.reports (uid, ucn, call_status, data, visit_at, updated_at) values
  ('SW-V1', 'SW-C1', 'Solved - Report Completed', '{}'::jsonb, now(), now());

-- ===========================================================================
\echo ''
\echo '--- 1. never set: reads ON, and a line beyond the balance is booked ---'
call public.be('sw-eng@x.com');
begin; set local role authenticated;
  select public.consumption_beyond_handstock_allowed()::text as never_set_reads_true;
  insert into public.spare_consumption (ucn, call_number, part, qty, engineer, engineer_email)
  values ('SW-C1', 'CN-SW1', 'SW-1|SW PART', 3, 'SW ENG', 'sw-eng@x.com');
commit;
reset role;
select (select count(*) from public.spare_consumption where ucn = 'SW-C1' and qty = 3)::text as booked_beyond_should_be_1,
       (select on_hand::text from public.handstock_balance where engineer_key = 'sw eng' and part_code = 'SW-1') as on_hand_should_be_minus_1;

\echo ''
\echo '--- 2. switched OFF: a visit line beyond the balance is refused ---'
call public.nobody();
reset role;
insert into public.handstock_opening (engineer, part, qty, as_of, source) values
  ('SW ENG', 'SW-1|SW PART', 4, current_date, 'test top-up');   -- balance now 3
call public.be('sw-admin@x.com');
begin; set local role authenticated;
  insert into public.app_settings (key, value) values ('consumption.allow_beyond_handstock', 'off')
  on conflict (key) do update set value = excluded.value;
commit;
call public.be('sw-eng@x.com');
begin; set local role authenticated;
  select public.consumption_beyond_handstock_allowed()::text as switched_off_reads_false;
commit;
\echo 'expect ERROR: SW ENG has 3 of SW-1 in hand, so 4 cannot be consumed'
begin; set local role authenticated;
  insert into public.spare_consumption (ucn, call_number, part, qty, engineer, engineer_email)
  values ('SW-C1', 'CN-SW1', 'SW-1|SW PART', 4, 'SW ENG', 'sw-eng@x.com');
commit;

\echo ''
\echo '--- 3. switched OFF: within the balance is booked; the line that tips it is refused ---'
begin; set local role authenticated;
  insert into public.spare_consumption (ucn, call_number, part, qty, engineer, engineer_email)
  values ('SW-C1', 'CN-SW1', 'SW-1|SW PART', 2, 'SW ENG', 'sw-eng@x.com');
commit;
\echo 'expect ERROR: SW ENG has 1 of SW-1 in hand, so 2 cannot be consumed'
begin; set local role authenticated;
  insert into public.spare_consumption (ucn, call_number, part, qty, engineer, engineer_email)
  values ('SW-C1', 'CN-SW1', 'SW-1|SW PART', 2, 'SW ENG', 'sw-eng@x.com');
commit;
reset role;
select (select count(*) from public.spare_consumption where ucn = 'SW-C1' and qty = 2)::text as within_booked_should_be_1,
       (select on_hand::text from public.handstock_balance where engineer_key = 'sw eng' and part_code = 'SW-1') as on_hand_should_be_1;

\echo ''
\echo '--- 4. switched OFF: a reconciliation and a labour charge are still booked ---'
call public.be('sw-coord@x.com');
begin; set local role authenticated;
  insert into public.spare_consumption (ucn, call_number, part, qty, engineer, engineer_email, source, remarks)
  values ('SW-C1', 'CN-SW1', 'SW-1|SW PART', 5, 'SW ENG', 'sw-eng@x.com', 'Reconciliation', 'fitted, never reported');
commit;
call public.be('sw-eng@x.com');
begin; set local role authenticated;
  insert into public.spare_consumption (ucn, call_number, part, qty, engineer, engineer_email)
  values ('SW-C1', 'CN-SW1', 'SW-LAB|SW LABOUR', 1, 'SW ENG', 'sw-eng@x.com');
commit;
reset role;
select (select count(*) from public.spare_consumption where ucn = 'SW-C1' and source = 'Reconciliation' and qty = 5)::text as reconciliation_booked_should_be_1,
       (select count(*) from public.spare_consumption where ucn = 'SW-C1' and part like 'SW-LAB%')::text as labour_booked_should_be_1;

\echo ''
\echo '--- 5. switched back ON: a line beyond the balance is booked again ---'
call public.be('sw-admin@x.com');
begin; set local role authenticated;
  update public.app_settings set value = 'on' where key = 'consumption.allow_beyond_handstock';
commit;
call public.be('sw-eng@x.com');
begin; set local role authenticated;
  insert into public.spare_consumption (ucn, call_number, part, qty, engineer, engineer_email)
  values ('SW-C1', 'CN-SW1', 'SW-1|SW PART', 7, 'SW ENG', 'sw-eng@x.com');
commit;
reset role;
select (select count(*) from public.spare_consumption where ucn = 'SW-C1' and qty = 7)::text as booked_again_should_be_1;

\echo ''
\echo '--- 6. an engineer cannot change the setting ---'
call public.be('sw-eng@x.com');
begin; set local role authenticated;
  update public.app_settings set value = 'off' where key = 'consumption.allow_beyond_handstock';
commit;
reset role;
select (select value from public.app_settings where key = 'consumption.allow_beyond_handstock') as still_on,
  has_function_privilege('anon', 'public.consumption_beyond_handstock_allowed()', 'EXECUTE')::text as public_key_may_call_should_be_false;
