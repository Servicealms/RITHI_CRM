-- ===========================================================================
-- TRANSFERS WITH NO WARRANTY CARRY THE SALE'S, ONCE (0534).
--
--   The user, 2026-12-10: "yes" to filling, once, the transfers made before
--   0531 that carry no warranty.
--
--   Proves: a transfer saved before the rule (no warranty) is given the
--   sale's start, period, PM visits and SA number; one with its own warranty
--   is untouched; a machine with no sale stays with none; and a second run
--   changes nothing -- a warranty cleared afterwards stays cleared.
--
-- Run ONCE after _stub.sql + every migration.
-- Every error printed is labelled `expect ERROR` — anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

insert into public.sale_entries (sa_number, entry_at, party_name, warranty_start, warranty_end, warranty_years, pm_visits)
values ('SA-BF', '2018-04-01 10:00+05:30', 'OLD HOSP', '2018-04-01', '2020-03-31', 2, 2);
insert into public.sale_items (uid, sa_number, product_name, serial_number) values
 ('U-BF-1', 'SA-BF', 'BF VENT', 'BF-1'),
 ('U-BF-2', 'SA-BF', 'BF VENT', 'BF-2');

-- Transfers as they were saved BEFORE 0531: the rule switched off for them.
alter table public.ownership_transfers disable trigger ownership_transfer_carries_warranty;
insert into public.ownership_transfers (serial_number, item_name, from_party, to_party, transfer_date, reference_no) values
 ('BF-1', 'BF VENT', 'OLD HOSP', 'NEW HOSP', '2019-01-01', 'OTBF1'),
 ('BF-9', 'NO SALE VENT', 'OLD HOSP', 'NEW HOSP', '2019-01-01', 'OTBF9');
insert into public.ownership_transfers (serial_number, item_name, from_party, to_party, transfer_date, reference_no,
                                        warranty_start, warranty_months)
values ('BF-2', 'BF VENT', 'OLD HOSP', 'NEW HOSP', '2019-01-01', 'OTBF2', '2019-01-01', 12);
alter table public.ownership_transfers enable trigger ownership_transfer_carries_warranty;

select 'before: two transfers carry no warranty',
       (select count(*) from public.ownership_transfers
         where reference_no in ('OTBF1', 'OTBF9') and warranty_start is null) = 2 as ok;

\echo '--- 1. THE ONE-TIME FILL ---'
delete from public.one_time_fixes_done where name = '0534_transfer_warranty_filled';
\ir ../migrations/0534_transfer_warranty_backfill.sql
select 'the transfer with none carries the sale''s start, period, end, PM visits and SA number',
       (warranty_start, warranty_months, warranty_end, pm_visits, sa_number)
         = (date '2018-04-01', 24::numeric, date '2020-03-31', 2::numeric, 'SA-BF') as ok
  from public.ownership_transfers where reference_no = 'OTBF1';
select 'a transfer with its own warranty keeps it',
       (warranty_start, warranty_months) = (date '2019-01-01', 12::numeric) as ok
  from public.ownership_transfers where reference_no = 'OTBF2';
select 'a machine with no sale is left with none',
       warranty_start is null as ok
  from public.ownership_transfers where reference_no = 'OTBF9';

\echo '--- 2. ONCE ONLY ---'
alter table public.ownership_transfers disable trigger ownership_transfer_carries_warranty;
update public.ownership_transfers set warranty_start = null, warranty_months = null where reference_no = 'OTBF1';
alter table public.ownership_transfers enable trigger ownership_transfer_carries_warranty;
\ir ../migrations/0534_transfer_warranty_backfill.sql
select 'a second run touches nothing: the cleared warranty stays cleared',
       warranty_start is null as ok
  from public.ownership_transfers where reference_no = 'OTBF1';
select '...and the fix is recorded once',
       (select count(*) from public.one_time_fixes_done where name = '0534_transfer_warranty_filled') = 1 as ok;
