-- ===========================================================================
-- A TRANSFER'S TIMESTAMP IS ITS TRANSFER DATE AND TIME (0536).
--
--   The user, 2026-12-10: "Transfer Date is Date & Time; Use that as Timestamp
--   and Also as a Separate field as Transfer Date [Date field]".
--
--   Proves: a transfer loaded with the export's date and time is timestamped
--   by it, and keeps the day as transfer_date; a corrected time moves the
--   timestamp; a transfer recorded in RITHI keeps the moment it was saved; a
--   row already loaded with the load time is corrected by the backfill; and
--   the machine's party then follows the transfer by WHEN IT HAPPENED, so a
--   2022 transfer no longer beats a 2023 sale.
--
-- Run ONCE after _stub.sql + every migration.
-- Every error printed is labelled `expect ERROR` — anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

\echo '--- 1. AN UPLOADED TRANSFER IS TIMESTAMPED BY ITS TRANSFER DATE AND TIME ---'
insert into public.ownership_transfers (serial_number, item_name, from_party, to_party, transfer_date, transfer_at, reference_no)
values ('TS-1', 'TS VENT', 'A HOSP', 'B HOSP', '2022-07-10', '2022-07-10 18:53:16+05:30', 'OTTS1');
select 'the timestamp is the file''s date and time, the date stays the day',
       (transferred_at, transfer_date) = (timestamptz '2022-07-10 18:53:16+05:30', date '2022-07-10') as ok
  from public.ownership_transfers where reference_no = 'OTTS1';
update public.ownership_transfers set transfer_at = '2022-07-11 09:00+05:30' where reference_no = 'OTTS1';
select 'a corrected time moves the timestamp',
       transferred_at = timestamptz '2022-07-11 09:00+05:30' as ok
  from public.ownership_transfers where reference_no = 'OTTS1';

\echo '--- 2. A TRANSFER RECORDED IN RITHI KEEPS THE MOMENT IT WAS SAVED ---'
insert into public.ownership_transfers (serial_number, item_name, from_party, to_party, transfer_date, reference_no)
values ('TS-2', 'TS VENT', 'A HOSP', 'C HOSP', '2026-12-01', 'OTTS2');
select 'no time from a file: saved now',
       transferred_at > now() - interval '1 minute' as ok
  from public.ownership_transfers where reference_no = 'OTTS2';

\echo '--- 3. THE BACKFILL, AND THE PARTY IT DECIDES ---'
-- A machine transferred in 2022 and sold on in 2023; the transfer was loaded
-- in 2026 before 0536, so it carried the load time.
insert into public.sale_entries (sa_number, entry_at, party_name, warranty_start, warranty_end, warranty_years)
values ('SA-TS3', '2023-03-01 10:00+05:30', 'LATER BUYER', '2023-03-01', '2024-02-29', 1);
insert into public.sale_items (uid, sa_number, product_name, serial_number) values ('U-TS-3', 'SA-TS3', 'TS VENT', 'TS-3');
alter table public.ownership_transfers disable trigger ownership_transfer_a_timestamp;
insert into public.ownership_transfers (serial_number, item_name, from_party, to_party, transfer_date, transfer_at, reference_no, transferred_at)
values ('TS-3', 'TS VENT', 'A HOSP', 'OLD TRANSFEREE', '2022-07-10', '2022-07-10 18:53:16+05:30', 'OTTS3', '2026-09-14 00:32:04+05:30');
alter table public.ownership_transfers enable trigger ownership_transfer_a_timestamp;
select 'before: the load time made the 2022 transfer beat the 2023 sale',
       public.machine_current_party('TS VENT', 'TS-3') = 'OLD TRANSFEREE' as ok;
\ir ../migrations/0536_transfer_timestamp_from_file.sql
select 'after: the transfer carries its own time',
       transferred_at = timestamptz '2022-07-10 18:53:16+05:30' as ok
  from public.ownership_transfers where reference_no = 'OTTS3';
select '...and the later sale decides the party',
       public.machine_current_party('TS VENT', 'TS-3') = 'LATER BUYER' as ok;
select '...and the Product Database row follows',
       party_name = 'LATER BUYER' as ok
  from public.products where item_name = 'TS VENT' and serial_number = 'TS-3';
