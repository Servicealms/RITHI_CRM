-- ===========================================================================
-- PRODUCT DATABASE 3.0: OWNER FROM A TRANSFER -> WARRANTY NUMBER IS ITS OT
-- NUMBER (0549).
--
--   The user, 2026-12-11: "Show the OT Number if the owner is from OT and not
--   the SA number".
--   Proves: a machine whose owner is from a transfer that does not decide the
--   warranty still shows the OT number (and the warranty dates still come from
--   the sale); a machine owned through its sale shows the SA number; a
--   transfer with a blank OT number keeps the SA number; the stored rows the
--   screen reads carry it.
-- Run ONCE after _stub.sql + every migration.
-- Every error printed is labelled `expect ERROR` — anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

insert into public.sale_entries (sa_number, entry_at, party_name, warranty_start, warranty_months)
values ('SA-OTN', '2023-01-01 10:00+05:30', 'OTN HOSP', '2023-01-01', 12);
insert into public.sale_items (uid, sa_number, product_name, serial_number) values
  ('U-OTN1', 'SA-OTN', 'OTN VENT', 'OTN-1'), ('U-OTN2', 'SA-OTN', 'OTN VENT', 'OTN-2'), ('U-OTN3', 'SA-OTN', 'OTN VENT', 'OTN-3');
insert into public.ownership_transfers (serial_number, item_name, from_party, to_party, transfer_date, reference_no, sa_number) values
  ('OTN-1', 'OTN VENT', 'OTN HOSP', 'OTN CLINIC', '2024-06-01', 'OT-777', 'SA-OTN'),
  ('OTN-3', 'OTN VENT', 'OTN HOSP', 'OTN BLANK', '2024-06-01', null, 'SA-OTN');
-- the transfers bring no warranty of their own, so the SALE decides the
-- warranty while the TRANSFER decides the owner (as on a row 0547 could not fill)
alter table public.ownership_transfers disable trigger ownership_transfer_carries_warranty;
alter table public.ownership_transfers disable trigger ownership_transfer_warranty;
alter table public.ownership_transfers disable trigger ownership_transfer_number;
update public.ownership_transfers set warranty_start = null, warranty_end = null, warranty_months = null
 where serial_number in ('OTN-1', 'OTN-3');
-- a new transfer is always numbered (ownership_transfer_number); a blank OT
-- number is an old import's, made here the same way
update public.ownership_transfers set reference_no = '' where serial_number = 'OTN-3';
alter table public.ownership_transfers enable trigger ownership_transfer_number;
alter table public.ownership_transfers enable trigger ownership_transfer_carries_warranty;
alter table public.ownership_transfers enable trigger ownership_transfer_warranty;

select 'owner from the transfer: the OT number, the sale''s dates',
       (select (owner_from, warranty_number, warranty_start, warranty_from)
          = ('Ownership transfer OT-777', 'OT-777', date '2023-01-01', 'Warranty sale SA-OTN')
          from public.pd3_compute(array[public.machine_key('OTN VENT', 'OTN-1')])) as ok;
select 'owner from the sale: the SA number',
       (select warranty_number from public.pd3_compute(array[public.machine_key('OTN VENT', 'OTN-2')])) = 'SA-OTN' as ok;
select 'a transfer with no OT number keeps the SA number',
       (select (owner_from like 'Ownership transfer%', warranty_number) = (true, 'SA-OTN')
          from public.pd3_compute(array[public.machine_key('OTN VENT', 'OTN-3')])) as ok;

select public.pd3_sync(array[public.machine_key('OTN VENT', 'OTN-1')]) is null or true as synced;
select 'the screen''s stored row carries it',
       (select warranty_number from public.product_database_v3_rows where machine_key = public.machine_key('OTN VENT', 'OTN-1')) = 'OT-777' as ok;
