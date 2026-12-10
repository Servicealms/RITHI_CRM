-- ===========================================================================
-- A TRANSFER WITH NO NEW WARRANTY DATE CARRIES ITS OWN SA'S WARRANTY (0547).
--
--   The user, 2026-12-10: "Where it doesnt get a new Warranty Date - Use the
--   Same details from its SA Number"; still numbered with the OT number; no
--   new date = blank or the same as its SA's; its own SA, else the latest.
--
--   Proves: a blank start takes the transfer's OWN SA (not the machine's
--   latest) -- start, period, END as the SA records it, PM visits; a start
--   equal to the SA's does the same; a different start is a fresh warranty and
--   kept; with no SA named, the latest sale; the machine's warranty number is
--   still the OT number; the one-time pass corrects old rows and notes it.
--
-- Run ONCE after _stub.sql + every migration.
-- Every error printed is labelled `expect ERROR` — anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

-- Two sales of one machine: SA-T1 (older, 24 months, end recorded 2020-07-15, not the 30-Jun that start + 24 months gives)
-- and SA-T2 (newer). A transfer naming SA-T1 must follow SA-T1.
insert into public.sale_entries (sa_number, entry_at, party_name, warranty_start, warranty_end, warranty_months, pm_visits)
values ('SA-T1', '2018-07-01 10:00+05:30', 'T HOSP', '2018-07-01', '2020-07-15', 24, 4),
       ('SA-T2', '2021-01-01 10:00+05:30', 'T HOSP', '2021-01-01', '2021-12-31', 12, 2);
insert into public.sale_items (uid, sa_number, product_name, serial_number) values
 ('U-T1', 'SA-T1', 'T VENT', 'T-1'), ('U-T2', 'SA-T2', 'T VENT', 'T-1'),
 ('U-T3', 'SA-T2', 'T VENT', 'T-3');

insert into public.ownership_transfers (serial_number, item_name, from_party, to_party, transfer_date, reference_no, sa_number)
values ('T-1', 'T VENT', 'T HOSP', 'T NEW', '2022-01-01', 'OTT1', 'SA-T1');
select 'blank start: its OWN SA''s start, period, recorded end and PM visits',
       (select (warranty_start, warranty_months, warranty_end, pm_visits)
          = (date '2018-07-01', 24::numeric, date '2020-07-15', 4) from public.ownership_transfers where reference_no = 'OTT1') as ok;

insert into public.ownership_transfers (serial_number, item_name, from_party, to_party, transfer_date, reference_no, sa_number,
                                        warranty_start, warranty_months, pm_visits)
values ('T-1', 'T VENT', 'T NEW', 'T NEWER', '2022-02-01', 'OTT2', 'SA-T1', '2018-07-01', 6, 9);
select 'start equal to the SA''s: the SA''s period, end and PM visits replace what was typed',
       (select (warranty_months, warranty_end, pm_visits) = (24::numeric, date '2020-07-15', 4)
          from public.ownership_transfers where reference_no = 'OTT2') as ok;

insert into public.ownership_transfers (serial_number, item_name, from_party, to_party, transfer_date, reference_no, sa_number,
                                        warranty_start, warranty_months)
values ('T-1', 'T VENT', 'T NEWER', 'T FRESH', '2022-03-01', 'OTT3', 'SA-T1', '2022-03-01', 12);
select 'a different start is a fresh warranty, kept',
       (select (warranty_start, warranty_months, warranty_end) = (date '2022-03-01', 12::numeric, date '2023-02-28')
          from public.ownership_transfers where reference_no = 'OTT3') as ok;

insert into public.ownership_transfers (serial_number, item_name, from_party, to_party, transfer_date, reference_no)
values ('T-3', 'T VENT', 'T HOSP', 'T NEW', '2022-01-01', 'OTT4');
select 'no SA named: the machine''s latest sale, and its SA number filled in',
       (select (warranty_start, warranty_months, sa_number) = (date '2021-01-01', 12::numeric, 'SA-T2')
          from public.ownership_transfers where reference_no = 'OTT4') as ok;
select 'the machine''s warranty number is still the OT number',
       (select warranty_number from public.products where item_name = 'T VENT' and serial_number = 'T-3') = 'OTT4' as ok;

\echo '--- THE ONE-TIME PASS ---'
-- An old row as 0531 left it: the latest sale's dates under its own SA-T1.
alter table public.ownership_transfers disable trigger ownership_transfer_carries_warranty;
alter table public.ownership_transfers disable trigger ownership_transfer_warranty;
update public.ownership_transfers set warranty_start = null, warranty_months = null, warranty_end = null, pm_visits = null
 where reference_no = 'OTT1';
alter table public.ownership_transfers enable trigger ownership_transfer_carries_warranty;
alter table public.ownership_transfers enable trigger ownership_transfer_warranty;
delete from public.one_time_fixes_done where name = '0547_transfer_takes_its_sa';
\ir ../migrations/0547_transfer_takes_its_sa.sql
select 'the pass gives it its SA''s warranty',
       (select (warranty_start, warranty_end) = (date '2018-07-01', date '2020-07-15') from public.ownership_transfers where reference_no = 'OTT1') as ok;
select 'and notes what changed',
       (select correction_note like '%warranty taken from SA-T1 (no new warranty date): Warranty Start (blank) -> 01-Jul-2018%' from public.ownership_transfers where reference_no = 'OTT1') as ok;
select 'a fresh warranty gets no note', (select correction_note from public.ownership_transfers where reference_no = 'OTT3') = '' as ok;
select 'not for the public key',
       not has_function_privilege('anon', 'public.ownership_transfer_sa(text, text, text)', 'execute') as ok;

\echo '--- SAVED BY A SIGNED-IN USER WHO MAY RECORD A TRANSFER BUT NOT READ THE SALES ---'
-- The trigger runs as that person. 0547's first draft revoked the helper from
-- `authenticated` and every transfer save was refused (sold_through_dealer_test).
insert into public.app_roles (role, label, permissions) values
  ('tt_transfer', 'TT Transfer', '["ownership.transfer"]'::jsonb) on conflict (role) do nothing;
insert into auth.users (id, email) values ('5e000000-0000-0000-0000-000000000001', 'tt_xfer@x.com') on conflict do nothing;
insert into public.profiles (id, email, full_name, role, active)
values ('5e000000-0000-0000-0000-000000000001', 'tt_xfer@x.com', 'TT Xfer', 'tt_transfer', true)
on conflict (id) do update set role = excluded.role;
create or replace procedure public.be(p text) language plpgsql as $$
begin update public.harness set uid = (select id from auth.users where email = p), email = p; end $$;
grant select on public.harness to authenticated;
call public.be('tt_xfer@x.com');
begin;
  set local role authenticated;
  select 'the person cannot read the sales themselves', not exists (select 1 from public.sale_entries where sa_number = 'SA-T1') as ok;
  insert into public.ownership_transfers (serial_number, item_name, from_party, to_party, transfer_date, reference_no, sa_number)
  values ('T-1', 'T VENT', 'T FRESH', 'T SIGNED', '2022-04-01', 'OTT5', 'SA-T1');
commit;
update public.harness set uid = null, email = null;
select 'and their transfer still takes its SA''s warranty',
       (select (warranty_start, warranty_months, warranty_end) = (date '2018-07-01', 24::numeric, date '2020-07-15')
          from public.ownership_transfers where reference_no = 'OTT5') as ok;
