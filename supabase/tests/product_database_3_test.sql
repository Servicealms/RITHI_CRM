-- ===========================================================================
-- 0529 -- PRODUCT DATABASE 3.0: THE NEWEST RECORD DECIDES.
--
-- Modelled on a real machine's history (names invented): sold through a dealer
-- in April, transferred to a hospital on 17-Oct at 10:54 with a fresh warranty,
-- installation solved and its visit entered 18-Oct at 11:11 with "Installation
-- Call Solved Date". AppSheet takes the warranty from the installation (newest)
-- and the owner from the transfer (newest of sale / contract / transfer).
--
-- Run ONCE after _stub.sql + every migration.
-- Every error printed is labelled `expect ERROR` -- anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

create or replace procedure public.be(p text) language plpgsql as $$
begin update public.harness set uid=(select id from auth.users where email=p), email=p; end $$;
insert into auth.users (id, email) values
  ('bbbbbbbb-0000-0000-0000-000000000529','pd3_eng@x.com'),
  ('bbbbbbbb-0000-0000-0000-000000000530','pd3_nobody@x.com') on conflict do nothing;
insert into public.profiles (id, email, full_name, role) values
  ('bbbbbbbb-0000-0000-0000-000000000529','pd3_eng@x.com','PD3 Eng','engineer')
  on conflict (id) do update set role = excluded.role;

set session_replication_role = replica;
insert into public.parties (party_name, address, city, state, service_engineer) values
  ('PD3 DEALER', 'Dealer Road', 'SURAT', 'GUJARAT', 'ENG A'),
  ('PD3 HOSPITAL', 'Hospital Road', 'AHMEDABAD', 'GUJARAT', 'ENG B'),
  ('PD3 CONTRACT HOLDER', 'Contract Road', 'VADODARA', 'GUJARAT', 'ENG C');

-- A. the dealer sale, April 2023, 36 months
insert into public.sale_entries (sa_number, entry_at, party_name, sold_through, invoice_no, invoice_date,
                                 warranty_start, warranty_end, warranty_months, pm_visits)
values ('SA-PD3-1', '2023-04-05 12:00+05:30', 'PD3 DEALER', 'PD3 DEALER', 'INV-1', '2023-04-01',
        '2023-04-01', '2026-03-31', 36, 3);
insert into public.sale_items (uid, sa_number, product_code, product_name, serial_number)
values ('PD3-U1', 'SA-PD3-1', 'PC-T75', 'PD3 T75', '10786');

-- B. the transfer, 17-Oct-2023 10:54:53, fresh warranty to 16-Oct-2026, sold through the dealer
insert into public.ownership_transfers (serial_number, item_name, to_party, transfer_date, transfer_at,
                                        reference_no, sold_through, warranty_start, warranty_end, warranty_months)
values ('10786', 'PD3 T75', 'PD3 HOSPITAL', '2023-10-17', '2023-10-17 10:54:53+05:30',
        'OT-PD3-1', 'PD3 DEALER', '2023-10-17', '2026-10-16', 36);

-- C. the installation, solved, visit entered 18-Oct-2023 11:11, start on the solved day
insert into public.installation_warranty_starts (ucn, product_name, serial, party_name, warranty_choice,
                                                 solved_date, warranty_start, warranty_end, period_months, visit_entry_at)
values ('PD3-UCN-1', 'PD3 T75', '10786', 'PD3 HOSPITAL', 'Installation Call Solved Date',
        '2023-10-17', '2023-10-17', '2026-10-15', 36, '2023-10-18 11:11+05:30');

-- D. an Additional Entry marked Add? = No, dated after everything: left out
insert into public.product_additional_entries (item_name, serial_number, warranty_number, warranty_start, warranty_end,
                                               entry_at, add_entry)
values ('PD3 T75', '10786', 'AE-PD3-NO', '2024-01-01', '2030-01-01', '2024-01-01 09:00+05:30', 'No');

-- E. a second machine whose only dated record is an UNDATED transfer: the dated sale must still win
insert into public.sale_entries (sa_number, entry_at, party_name, warranty_start, warranty_end, warranty_months)
values ('SA-PD3-2', '2024-02-01 10:00+05:30', 'PD3 DEALER', '2024-02-01', '2025-01-31', 12);
insert into public.sale_items (uid, sa_number, product_name, serial_number)
values ('PD3-U2', 'SA-PD3-2', 'PD3 T75', '20001');
set session_replication_role = origin;

-- The fixtures above went in with triggers off (replica), so build once.
select public.pd3_rebuild_all() is not null as built;

\echo '--- 1. the owner is the transfer (newest of sale / contract / transfer) ---'
select 'owner from the transfer', (party_name, sold_through, city, service_engineer)
       = ('PD3 HOSPITAL', 'PD3 DEALER', 'AHMEDABAD', 'ENG B') as ok
  from public.product_database_v3 where serial_number = '10786';

\echo '--- 2. the warranty is the installation (visit entered 18-Oct beats the transfer of 17-Oct) ---'
select 'warranty from the installation', (warranty_start, warranty_end, warranty_months)
       = (date '2023-10-17', date '2026-10-15', 36::numeric) and warranty_from like 'Installation call PD3-UCN-1%' as ok
  from public.product_database_v3 where serial_number = '10786';

\echo '--- 3. ...and its number is the installation''s sale, not the highest number ---'
select 'warranty number from the same record', warranty_number = 'SA-PD3-1' as ok
  from public.product_database_v3 where serial_number = '10786';

\echo '--- 4. an Additional Entry with Add? = No is left out, however new ---'
select 'Add? No ignored', warranty_number <> 'AE-PD3-NO' as ok
  from public.product_database_v3 where serial_number = '10786';

\echo '--- 5. invoice and product code come from the sale ---'
select 'invoice from the sale', (invoice_no, product_code) = ('INV-1', 'PC-T75') as ok
  from public.product_database_v3 where serial_number = '10786';

\echo '--- 6. SAME DAY: the later timestamp wins (a transfer at 09:00 on the installation day loses to the 11:11 visit entry) ---'
set session_replication_role = replica;
insert into public.ownership_transfers (serial_number, item_name, to_party, transfer_date, transfer_at,
                                        reference_no, warranty_start, warranty_end, warranty_months)
values ('10786', 'PD3 T75', 'PD3 HOSPITAL', '2023-10-18', '2023-10-18 09:00+05:30',
        'OT-PD3-EARLY', '2023-10-18', '2024-10-17', 12);
set session_replication_role = origin;
-- The fixtures above went in with triggers off (replica), so build once.
select public.pd3_rebuild_all() is not null as built;
select 'same day, later timestamp wins', warranty_from like 'Installation call%' as ok
  from public.product_database_v3 where serial_number = '10786';

\echo '--- 7. a later contract becomes the owner, and its PM visits are used ---'
insert into public.contract_entries (mc_number, entry_at, party_name, contract_type, contract_start, contract_end, pm_visits_total)
values ('MC-PD3-1', '2026-11-01 10:00+05:30', 'PD3 CONTRACT HOLDER', 'CMC', '2026-11-01', '2027-10-31', 4);
insert into public.contract_items (mc_number, product_name, serial_number)
values ('MC-PD3-1', 'PD3 T75', '10786');
-- No rebuild: saving the contract re-works that machine by itself (0537).
select 'owner from the newer contract', (party_name, contract_number, pm_visits, city)
       = ('PD3 CONTRACT HOLDER', 'MC-PD3-1', 4, 'VADODARA') as ok
  from public.product_database_v3 where serial_number = '10786';
select 'item status reads today''s cover', item_status = case
         when current_date between date '2023-10-17' and date '2026-10-15' then 'WGP'
         when current_date between date '2026-11-01' and date '2027-10-31' then 'CMC' else 'OGP' end as ok
  from public.product_database_v3 where serial_number = '10786';

\echo '--- 7b. deleting the contract line re-works the machine too (0537) ---'
delete from public.contract_items where mc_number = 'MC-PD3-1';
select 'the owner goes back to the transfer, no rebuild', (party_name, contract_number is null) = ('PD3 HOSPITAL', true) as ok
  from public.product_database_v3 where serial_number = '10786';
insert into public.contract_items (mc_number, product_name, serial_number)
values ('MC-PD3-1', 'PD3 T75', '10786');

\echo '--- 8. an undated transfer loses to a dated sale ---'
set session_replication_role = replica;
insert into public.ownership_transfers (serial_number, item_name, to_party, reference_no)
values ('20001', 'PD3 T75', 'PD3 HOSPITAL', 'OT-PD3-UNDATED');
update public.ownership_transfers set transferred_at = null, created_at = '2026-12-01'
 where reference_no = 'OT-PD3-UNDATED';
set session_replication_role = origin;
select public.pd3_rebuild_all() is not null as rebuilt;
select 'a transfer with no Transfer Date does not outrank the dated sale (its load time is not a date)',
       party_name = 'PD3 DEALER' and owner_from like 'Warranty sale%' as ok
  from public.product_database_v3 where serial_number = '20001';
select 'parser invents nothing', public.pd3_ts('not a date') is null and public.pd3_ts('') is null as ok;

\echo '--- 9. the dates the uploads kept in extra are copied into the columns ---'
select 'pd3_ts reads the AppSheet forms',
       public.pd3_ts('17-Oct-2023 10:54:53') = timestamptz '2023-10-17 10:54:53+05:30'
   and public.pd3_ts('18/10/2023 11:11:00') = timestamptz '2023-10-18 11:11:00+05:30'
   and public.pd3_ts('17-October-2023')     = timestamptz '2023-10-17 00:00+05:30'
   and public.pd3_ts('31/02/2026') is null as ok;
select 'extra heading matched loosely', public.pd3_extra('{"Sale  Entry-Date": "x"}', 'Sale Entry Date') = 'x' as ok;

\echo '--- 10. a signed-in login with a profile reads it; one without reads nothing ---'
call public.be('pd3_eng@x.com');
set role authenticated;
select 'engineer with a profile reads it', count(*) > 0 as ok from public.product_database_v3;
reset role;
call public.be('pd3_nobody@x.com');
set role authenticated;
select 'no profile, no rows', count(*) = 0 as ok from public.product_database_v3;
reset role;
set role authenticated;
select 'the stored rows themselves show nothing to a login with no profile', count(*) = 0 as ok
  from public.product_database_v3_rows;
reset role;
select 'not even to the public key', has_table_privilege('anon', 'public.product_database_v3_rows', 'select') = false as ok;

\echo 'expect ERROR: an engineer may not rebuild it on demand'
call public.be('pd3_eng@x.com');
set role authenticated;
select public.refresh_product_database_3();
reset role;

\echo '--- 11. Product Database 2.0 and the Product Database are untouched ---'
select 'v2 still exists', to_regclass('public.product_database_v2') is not null as ok;

\echo '--- 12. two sales of one machine on one day: the later timestamp wins; an exact tie, the higher SA number (0562) ---'
reset role;
insert into public.sale_entries (sa_number, party_name, entry_at) values
  ('PD3-SD-6075', 'SAME DAY ENTERED LATER',   '2019-03-27 18:00+05:30'),
  ('PD3-SD-6327', 'SAME DAY ENTERED EARLIER', '2019-03-27 10:00+05:30');
insert into public.sale_items (uid, sa_number, product_name, serial_number, warranty_start, warranty_end) values
  ('PD3-SD-A1', 'PD3-SD-6075', 'PD3 SAMEDAY', '1116', '2019-04-08', '2020-04-07'),
  ('PD3-SD-B1', 'PD3-SD-6327', 'PD3 SAMEDAY', '1116', '2019-08-26', '2020-08-25');
select 'same day: the sale entered LAST wins, whatever its SA number or warranty dates',
       party_name = 'SAME DAY ENTERED LATER' and warranty_number = 'PD3-SD-6075' as ok
  from public.pd3_compute(array[public.machine_key('PD3 SAMEDAY', '1116')]);
update public.sale_entries set entry_at = '2019-03-27 00:00+05:30' where sa_number like 'PD3-SD-%';
select 'an EXACT tie: the higher SA number, every time',
       party_name = 'SAME DAY ENTERED EARLIER' and warranty_number = 'PD3-SD-6327' as ok
  from public.pd3_compute(array[public.machine_key('PD3 SAMEDAY', '1116')]);
