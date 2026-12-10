-- ===========================================================================
-- THE OWNER IS THE LATEST WARRANTY SALE, CONTRACT OR TRANSFER (0542-0545).
--
--   The user, 2026-12-10: "Merge all Records - Warranty, Contract, Ownership,
--   Solved Calls -- And sort it by latest and update it from there"; "Solved
--   Calls is only applicable for Warranty Start Date. Not the Owner or the
--   Warranty or Contract No"; "apply this to Product Database and Fix it".
--
--   Proves: a machine with no sale and no transfer follows its contract's
--   party (ANAVENT 118), never a later solved installation's; a contract
--   newer than the sale takes the machine, a sale newer than the contract
--   takes it back; a transfer beats a contract on an exact tie; the owner's
--   Party Master city comes with it and the deciding record is named; a
--   machine no record names keeps its party; the one-time group-1 function
--   finds nothing left; 0545 corrects a stale machine, logs it, writes its
--   correction note (shown by the Product Database view); an undo cannot
--   hold while the rule stands;
--   the functions are not for the API.
--
-- Run ONCE after _stub.sql + every migration.
-- Every error printed is labelled `expect ERROR` — anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

insert into public.parties (party_name, city) values ('PL APOLLO', 'PL CITY'), ('PL NEWCO', 'NEW CITY');
-- A: contract only. B: contract, then a LATER solved installation naming a third party.
insert into public.contract_entries (mc_number, entry_at, party_name, contract_type, contract_start, contract_end)
values ('MC-PL-A', '2024-01-10 10:00+05:30', 'PL APOLLO', 'CMC', '2024-01-10', '2025-01-09'),
       ('MC-PL-B', '2023-01-10 10:00+05:30', 'PL APOLLO', 'CMC', '2023-01-10', '2024-01-09');
insert into public.contract_items (uid, mc_number, product_name, serial_number)
values ('C-PL-A', 'MC-PL-A', 'PL VENT', 'A1'), ('C-PL-B', 'MC-PL-B', 'PL VENT', 'B1');
insert into public.old_installation_details (ucn, product_name, serial, party_name, solved_date)
values ('PL-UCN-B', 'PL VENT', 'B1', 'PL KAVERY', '2024-06-01');
-- The imported party, as on ANAVENT 118: the trigger does not let it stand.
update public.products set party_name = 'PL ARUN', city = 'OLD CITY' where item_name = 'PL VENT' and serial_number in ('A1', 'B1');
select 'A follows its contract, with the Party Master''s city',
       (select (party_name, city) = ('PL APOLLO', 'PL CITY') from public.products where item_name = 'PL VENT' and serial_number = 'A1') as ok;
select 'B follows its contract, not the later solved installation',
       (select party_name from public.products where item_name = 'PL VENT' and serial_number = 'B1') = 'PL APOLLO' as ok;
select 'the deciding record is the contract',
       (select decided_by from public.machine_owner_details('PL VENT', 'A1')) = 'Contract MC-PL-A' as ok;

-- C: sold, then a NEWER contract for another customer, then a NEWER sale.
insert into public.sale_entries (sa_number, entry_at, party_name, warranty_start, warranty_end, warranty_months)
values ('SA-PL-C', '2020-01-01 10:00+05:30', 'PL SELLER', '2020-01-01', '2020-12-31', 12);
insert into public.sale_items (uid, sa_number, product_name, serial_number) values ('U-PL-C', 'SA-PL-C', 'PL VENT', 'C1');
select 'C starts with its buyer', (select party_name from public.products where item_name = 'PL VENT' and serial_number = 'C1') = 'PL SELLER' as ok;
insert into public.contract_entries (mc_number, entry_at, party_name, contract_type, contract_start, contract_end)
values ('MC-PL-C', '2024-01-10 10:00+05:30', 'PL NEWCO', 'CMC', '2024-01-10', '2025-01-09');
insert into public.contract_items (uid, mc_number, product_name, serial_number) values ('C-PL-C', 'MC-PL-C', 'PL VENT', 'C1');
select 'a newer contract for another customer takes the machine',
       (select (party_name, city) = ('PL NEWCO', 'NEW CITY') from public.products where item_name = 'PL VENT' and serial_number = 'C1') as ok;
insert into public.sale_entries (sa_number, entry_at, party_name, warranty_start, warranty_end, warranty_months)
values ('SA-PL-C2', '2025-06-01 10:00+05:30', 'PL RESOLD', '2025-06-01', '2026-05-31', 12);
insert into public.sale_items (uid, sa_number, product_name, serial_number) values ('U-PL-C2', 'SA-PL-C2', 'PL VENT', 'C1');
select 'a newer sale takes it back',
       (select party_name from public.products where item_name = 'PL VENT' and serial_number = 'C1') = 'PL RESOLD' as ok;

-- D: a contract and a transfer at the same instant: the transfer wins.
insert into public.contract_entries (mc_number, entry_at, party_name, contract_type, contract_start, contract_end)
values ('MC-PL-D', '2024-03-01 10:00+05:30', 'PL APOLLO', 'CMC', '2024-03-01', '2025-02-28');
insert into public.contract_items (uid, mc_number, product_name, serial_number) values ('C-PL-D', 'MC-PL-D', 'PL VENT', 'D1');
insert into public.ownership_transfers (item_name, serial_number, from_party, to_party, transfer_date, transferred_at)
values ('PL VENT', 'D1', 'PL APOLLO', 'PL NEWCO', '2024-03-01', '2024-03-01 10:00+05:30');
select 'a transfer beats a contract on an exact tie', public.machine_current_party('PL VENT', 'D1') = 'PL NEWCO' as ok;

-- E: named by no record: keeps whatever it is given.
insert into public.products (item_name, serial_number, party_name) values ('PL VENT', 'E1', 'PL LONE');
select 'a machine no record names keeps its party',
       (select party_name from public.products where item_name = 'PL VENT' and serial_number = 'E1') = 'PL LONE' as ok;

select 'the group-1 function finds nothing left', public.product_database_party_from_records('00000000-0000-0000-0000-00000000aaaa') = 0 as ok;
select '0545 ran once', exists (select 1 from public.one_time_fixes_done where name = '0545_product_database_owner_fix_all') as ok;

-- 0545: a machine left on an old party (as imported, before the rule) is
-- corrected, logged, and says so in its correction note.
alter table public.products disable trigger zz_products_party_follows_owner;
update public.products set party_name = 'PL ARUN', city = 'OLD CITY' where item_name = 'PL VENT' and serial_number = 'A1';
alter table public.products enable trigger zz_products_party_follows_owner;
select 'the fix corrects one machine', public.product_database_owner_fix_all('00000000-0000-0000-0000-00000000bbbb') = 1 as ok;
select 'A carries its contract''s party again',
       (select (party_name, city) = ('PL APOLLO', 'PL CITY') from public.products where item_name = 'PL VENT' and serial_number = 'A1') as ok;
select 'the note says what changed and why',
       (select correction_note from public.products where item_name = 'PL VENT' and serial_number = 'A1')
       = to_char(now() at time zone 'Asia/Kolkata', 'DD-Mon-YYYY')
         || ' owner correction: Party PL ARUN -> PL APOLLO; City OLD CITY -> PL CITY (latest record: Contract MC-PL-A)' as ok;
select 'the Product Database view shows it',
       (select correction_note from public.product_database where item_name = 'PL VENT' and serial_number = 'A1') like '%PL ARUN -> PL APOLLO%' as ok;
select 'machines not corrected have no note',
       (select correction_note from public.products where item_name = 'PL VENT' and serial_number = 'E1') = '' as ok;
select 'a second note for the same run is not added twice',
       public.product_correction_note_from_log('00000000-0000-0000-0000-00000000bbbb', 'owner correction') = 0 as ok;
select 'the log keeps every old value',
       (select count(*) from public.product_database_fixes where batch = '00000000-0000-0000-0000-00000000bbbb'
         and (field, before) in (('party_name', 'PL ARUN'), ('city', 'OLD CITY'))) = 2 as ok;
-- An undo cannot hold while the rule stands: the old party is written back and
-- the trigger gives the machine its latest record's party and details again.
select public.product_database_undo_take('00000000-0000-0000-0000-00000000bbbb');
select 'an undo is overridden by the rule',
       (select (party_name, city) = ('PL APOLLO', 'PL CITY') from public.products where item_name = 'PL VENT' and serial_number = 'A1') as ok;

select 'not for the API',
       not has_function_privilege('anon', 'public.product_database_party_from_records(uuid)', 'execute')
   and not has_function_privilege('authenticated', 'public.product_database_party_from_records(uuid)', 'execute')
   and not has_function_privilege('authenticated', 'public.machine_owner_details(text, text)', 'execute')
   and not has_function_privilege('authenticated', 'public.product_database_owner_fix_all(uuid)', 'execute')
   and not has_function_privilege('authenticated', 'public.product_correction_note_from_log(uuid, text)', 'execute') as ok;
