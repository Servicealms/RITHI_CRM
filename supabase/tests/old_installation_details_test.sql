-- ===========================================================================
-- OLD INSTALLATION DETAILS USED FOR WARRANTY START DATE (0530-0532).
--
--   The user, 2026-12-10: the AppSheet installation export uploaded as a
--   separate data set for old calls, apart from RITHI's own installations.
--
--   Proves: an uploaded old installation decides its machine's warranty; the
--   system's result columns are not taken from the file; a re-load replaces
--   the row (an emptied choice empties it); RITHI's own installation is never
--   touched by the upload and wins a tie on the same solved date; a role
--   without Bulk Uploads cannot load; a login with no profile reads nothing;
--   Product Database 3.0 names the old row as its warranty source;
--   exclude_call() moves it; and 0530's one-time move takes the rows earlier
--   uploads put in installation_warranty_starts, and only those.
--
-- Run ONCE after _stub.sql + every migration.
-- Every error printed is labelled `expect ERROR` — anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

insert into public.app_roles (role, label, permissions) values
 ('oiup', 'Uploader', '["bulk.upload"]'::jsonb),
 ('oino', 'No upload', '["calls.view"]'::jsonb)
on conflict (role) do update set permissions = excluded.permissions;
insert into auth.users (id, email) values
 ('ac000000-0000-0000-0000-000000000001', 'oiup@x.com'),
 ('ac000000-0000-0000-0000-000000000002', 'oino@x.com'),
 ('ac000000-0000-0000-0000-000000000003', 'oinoprofile@x.com')
on conflict do nothing;
insert into public.profiles (id, email, full_name, role) values
 ('ac000000-0000-0000-0000-000000000001', 'oiup@x.com', 'Uploader', 'oiup'),
 ('ac000000-0000-0000-0000-000000000002', 'oino@x.com', 'No Upload', 'oino')
on conflict (id) do update set role = excluded.role;
create or replace procedure public.be(p text) language plpgsql as $$
begin update public.harness set uid = (select id from auth.users where email = p), email = p; end $$;
grant select on public.harness to authenticated;

-- Two machines sold in 2018 with a 2-year warranty.
insert into public.sale_entries (sa_number, entry_at, party_name, warranty_start, warranty_end, warranty_years)
values ('SA-OI', '2018-04-01 10:00+05:30', 'OLD HOSP', '2018-04-01', '2020-03-31', 2);
insert into public.sale_items (uid, sa_number, product_name, serial_number) values
 ('U-OI-1', 'SA-OI', 'OLD VENT', 'OI-1'),
 ('U-OI-2', 'SA-OI', 'OLD VENT', 'OI-2');

\echo '--- 1. AN UPLOADED OLD INSTALLATION DECIDES ITS MACHINE''S WARRANTY ---'
call public.be('oiup@x.com');
begin;
  set local role authenticated;
  insert into public.old_installation_details
    (ucn, product_name, serial, party_name, warranty_choice, call_solved_at,
     warranty_start, warranty_end)
  values ('18D10O0001', 'OLD VENT', 'OI-1', 'OLD HOSP', 'Installation Call Solved Date',
          '2018-05-10 10:00+05:30', '1999-01-01', '1999-12-31');
commit;
select 'machine starts on the old solved date, ends 2 years on',
       (warranty_start, warranty_end) = (date '2018-05-10', date '2020-05-09') as ok
  from public.products where item_name = 'OLD VENT' and serial_number = 'OI-1';
select 'the row records the system''s result, not the typed one; solved day from its time',
       (solved_date, warranty_start, warranty_end, period_months)
         = (date '2018-05-10', date '2018-05-10', date '2020-05-09', 24::numeric) as ok
  from public.old_installation_details where ucn = '18D10O0001';
select 'nothing written to RITHI''s own installation table',
       not exists (select 1 from public.installation_warranty_starts where ucn_key = '18d10o0001') as ok;

\echo '--- 2. A RE-LOAD REPLACES THE ROW: an emptied choice empties it ---'
begin;
  set local role authenticated;
  insert into public.old_installation_details (ucn, product_name, serial, warranty_choice, call_solved_at)
  values ('18d10o0001 ', 'OLD VENT', 'OI-1', '', '2018-05-10 10:00+05:30')
  on conflict (ucn_key) do update set warranty_choice = excluded.warranty_choice;
commit;
select 'one row, choice empty, machine back on the sale''s start',
       (select count(*) from public.old_installation_details where ucn_key = '18d10o0001') = 1
   and (select warranty_choice = '' from public.old_installation_details where ucn_key = '18d10o0001')
   and (select warranty_start = date '2018-04-01' from public.products
         where item_name = 'OLD VENT' and serial_number = 'OI-1') as ok;

\echo '--- 3. RITHI''S OWN INSTALLATION IS NEVER TOUCHED, AND WINS A TIE ---'
-- RITHI's row (as the system writes it) says Invoice Date; the old upload on
-- the SAME solved date says Installation Call Solved Date. RITHI's decides.
insert into public.installation_warranty_starts (ucn, product_name, serial, warranty_choice, solved_date, source)
values ('26D01I0002', 'OLD VENT', 'OI-2', 'Invoice Date', '2018-06-01', 'RITHI');
begin;
  set local role authenticated;
  insert into public.old_installation_details (ucn, product_name, serial, warranty_choice, solved_date)
  values ('18D10O0002', 'OLD VENT', 'OI-2', 'Installation Call Solved Date', '2018-06-01');
commit;
select 'same day: RITHI''s Invoice Date wins, the machine keeps the sale''s start',
       warranty_start = date '2018-04-01' as ok
  from public.products where item_name = 'OLD VENT' and serial_number = 'OI-2';
select 'RITHI''s row unchanged',
       (select warranty_choice || '|' || source from public.installation_warranty_starts
         where ucn = '26D01I0002') = 'Invoice Date|RITHI' as ok;
-- A LATER old installation is the latest installation, so it decides.
update public.old_installation_details
   set solved_date = '2018-07-01', visit_entry_at = '2018-07-01 12:00+05:30' where ucn = '18D10O0002';
select 'a later old installation decides',
       warranty_start = date '2018-07-01' as ok
  from public.products where item_name = 'OLD VENT' and serial_number = 'OI-2';

\echo '--- 4. PRODUCT DATABASE 3.0 NAMES THE OLD ROW ---'
refresh materialized view public.product_database_v3_mv;
select '3.0 reads the old installation, and says it is one',
       warranty_from like 'Old installation detail 18D10O0002%' as ok
  from public.product_database_v3_mv where product_name = 'OLD VENT' and serial_number = 'OI-2';

\echo '--- 5. expect ERROR: a role without Bulk Uploads cannot load ---'
call public.be('oino@x.com');
begin;
  set local role authenticated;
  insert into public.old_installation_details (ucn, product_name, serial, warranty_choice, solved_date)
  values ('18D10O0099', 'OLD VENT', 'OI-9', 'Installation Call Solved Date', '2018-05-10');
commit;

\echo '--- 6. A SIGNED-IN LOGIN WITH A PROFILE READS; ONE WITHOUT READS NOTHING ---'
begin;
  set local role authenticated;
  select 'a profile reads the rows', count(*) = 2 as ok from public.old_installation_details;
commit;
call public.be('oinoprofile@x.com');
begin;
  set local role authenticated;
  select 'no profile, no rows', count(*) = 0 as ok from public.old_installation_details;
commit;

\echo '--- 7. EXCLUDING THE CALL MOVES THE OLD ROW ---'
select 'exclude_call reports the move', public.exclude_call('18D10O0002', 'test') = 'moved 1 row(s)' as ok;
select 'exclude_call moved it',
       not exists (select 1 from public.old_installation_details where ucn = '18D10O0002')
   and exists (select 1 from public.excluded_call_rows
                where ucn = '18D10O0002' and source_table = 'old_installation_details') as ok;

\echo '--- 8. 0530''S ONE-TIME MOVE TAKES ONLY THE UPLOADED ROWS ---'
insert into public.installation_warranty_starts (ucn, product_name, serial, warranty_choice, solved_date, source)
values ('18D10U0003', 'OLD VENT', 'OI-1', 'Installation Call Solved Date', '2018-08-01', 'Upload');
delete from public.one_time_fixes_done where name = '0530_old_installations_moved';
\ir ../migrations/0530_old_installation_details.sql
select 'the uploaded row moved, RITHI''s stayed, and the machine reads it from the new place',
       not exists (select 1 from public.installation_warranty_starts where ucn = '18D10U0003')
   and exists (select 1 from public.old_installation_details where ucn = '18D10U0003')
   and exists (select 1 from public.installation_warranty_starts where ucn = '26D01I0002')
   and (select warranty_start = date '2018-08-01' from public.products
         where item_name = 'OLD VENT' and serial_number = 'OI-1') as ok;
select 'a second run moves nothing',
       (select count(*) from public.one_time_fixes_done where name = '0530_old_installations_moved') = 1 as ok;

\echo '--- 9. THE NEWEST TRANSFER''S WARRANTY DECIDES IN 3.0, UNDER ITS OT NUMBER (0531, 0533) ---'
-- AppSheet's Transfer form carried the machine's warranty on the transfer and
-- its workbook took the newest of sale, transfer and installation.
insert into public.ownership_transfers
  (serial_number, item_name, from_party, to_party, transfer_date, transfer_at, reference_no,
   warranty_start, warranty_months, pm_visits)
values ('OI-1', 'OLD VENT', 'OLD HOSP', 'NEW HOSP', '2019-01-01', '2019-01-01 10:00+05:30', 'OT77',
        '2019-01-01', 12, 3);
refresh materialized view public.product_database_v3_mv;
select '3.0: the transfer decides, numbered OT77, ending a year on, with its PM visits',
       (warranty_from, warranty_number, warranty_end, pm_visits, party_name)
         = ('Ownership transfer OT77', 'OT77', date '2019-12-31', 3, 'NEW HOSP') as ok
  from public.product_database_v3_mv where product_name = 'OLD VENT' and serial_number = 'OI-1';

\echo '--- 10. UNTICKED, A TRANSFER CARRIES THE SALE''S WARRANTY; TICKED, ITS OWN (0531) ---'
update public.sale_entries set pm_visits = 2 where sa_number = 'SA-OI';
insert into public.ownership_transfers (serial_number, item_name, from_party, to_party, transfer_date, reference_no)
values ('OI-2', 'OLD VENT', 'OLD HOSP', 'THIRD HOSP', '2019-02-01', 'OT78');
select 'no start given: the sale''s start, 24 months, its PM visits and SA number are copied, the end worked out',
       (warranty_start, warranty_months, warranty_end, pm_visits, sa_number)
         = (date '2018-04-01', 24::numeric, date '2020-03-31', 2::numeric, 'SA-OI') as ok
  from public.ownership_transfers where reference_no = 'OT78';
select 'a start given is kept: OT77 keeps its fresh 12 months',
       (warranty_start, warranty_months) = (date '2019-01-01', 12::numeric) as ok
  from public.ownership_transfers where reference_no = 'OT77';
