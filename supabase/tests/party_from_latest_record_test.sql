-- ===========================================================================
-- GROUP 1: THE PARTY FROM THE LATEST RECORD (0542, 0543).
--
--   The user, 2026-12-10: "Merge all Records - Warranty, Contract, Ownership,
--   Solved Calls -- And sort it by latest and update it from there"; then
--   (0543) "Solved Calls is only applicable for Warranty Start Date. Not the
--   Owner or the Warranty or Contract No".
--
--   Proves: a machine with no sale and no transfer whose contract names a
--   different party takes the party of its latest sale, contract or transfer
--   -- NEVER a solved installation, even a later one -- with the Party Master's city; a machine with
--   a sale is left alone; the party stays on the next save; the run is logged
--   and undone; the function is not for the API.
--
-- Run ONCE after _stub.sql + every migration.
-- Every error printed is labelled `expect ERROR` — anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

insert into public.parties (party_name, city) values ('PL APOLLO', 'PL CITY');
-- A: contract only -> the contract's party.
insert into public.contract_entries (mc_number, entry_at, party_name, contract_type, contract_start, contract_end)
values ('MC-PL-A', '2024-01-10 10:00+05:30', 'PL APOLLO', 'CMC', '2024-01-10', '2025-01-09');
insert into public.contract_items (uid, mc_number, product_name, serial_number) values ('C-PL-A', 'MC-PL-A', 'PL VENT', 'A1');
-- B: contract, then a LATER solved installation naming a third party, which must NOT win.
insert into public.contract_entries (mc_number, entry_at, party_name, contract_type, contract_start, contract_end)
values ('MC-PL-B', '2023-01-10 10:00+05:30', 'PL APOLLO', 'CMC', '2023-01-10', '2024-01-09');
insert into public.contract_items (uid, mc_number, product_name, serial_number) values ('C-PL-B', 'MC-PL-B', 'PL VENT', 'B1');
insert into public.old_installation_details (ucn, product_name, serial, party_name, solved_date)
values ('PL-UCN-B', 'PL VENT', 'B1', 'PL KAVERY', '2024-06-01');
-- C: has a warranty sale -> not group 1, left alone.
insert into public.sale_entries (sa_number, entry_at, party_name, warranty_start, warranty_end, warranty_months)
values ('SA-PL-C', '2020-01-01 10:00+05:30', 'PL SELLER', '2020-01-01', '2020-12-31', 12);
insert into public.sale_items (uid, sa_number, product_name, serial_number) values ('U-PL-C', 'SA-PL-C', 'PL VENT', 'C1');
insert into public.contract_entries (mc_number, entry_at, party_name, contract_type, contract_start, contract_end)
values ('MC-PL-C', '2024-01-10 10:00+05:30', 'PL APOLLO', 'CMC', '2024-01-10', '2025-01-09');
insert into public.contract_items (uid, mc_number, product_name, serial_number) values ('C-PL-C', 'MC-PL-C', 'PL VENT', 'C1');

-- The imported party, as on ANAVENT 118.
insert into public.products (item_name, serial_number, party_name, city)
select 'PL VENT', s, 'PL ARUN', 'OLD CITY' from unnest(array['A1', 'B1']) s
 where not exists (select 1 from public.products p where p.item_name = 'PL VENT' and p.serial_number = s);
update public.products set party_name = 'PL ARUN', city = 'OLD CITY' where item_name = 'PL VENT' and serial_number in ('A1', 'B1');
select 'fixture: A and B carry the imported party',
       (select count(*) from public.products where item_name = 'PL VENT' and serial_number in ('A1', 'B1') and party_name = 'PL ARUN') = 2 as ok;
select 'fixture: C follows its sale',
       (select party_name from public.products where item_name = 'PL VENT' and serial_number = 'C1') = 'PL SELLER' as ok;

select 'two machines fixed', public.product_database_party_from_records('00000000-0000-0000-0000-00000000aaaa') = 2 as ok;
select 'A takes the contract''s party and the Party Master''s city',
       (select (party_name, city) = ('PL APOLLO', 'PL CITY') from public.products where item_name = 'PL VENT' and serial_number = 'A1') as ok;
select 'B takes the contract''s party, not the later solved installation''s',
       (select party_name from public.products where item_name = 'PL VENT' and serial_number = 'B1') = 'PL APOLLO' as ok;
select 'C is untouched', (select party_name from public.products where item_name = 'PL VENT' and serial_number = 'C1') = 'PL SELLER' as ok;

update public.products set pm_visits = pm_visits where item_name = 'PL VENT' and serial_number = 'A1';
select 'the party stays on the next save',
       (select party_name from public.products where item_name = 'PL VENT' and serial_number = 'A1') = 'PL APOLLO' as ok;
select 'a second run changes nothing', public.product_database_party_from_records('00000000-0000-0000-0000-00000000bbbb') = 0 as ok;

select 'logged: party and city of A and of B',
       (select count(*) from public.product_database_fixes where batch = '00000000-0000-0000-0000-00000000aaaa') = 4 as ok;
select 'undo restores 4 values', (public.product_database_undo_take('00000000-0000-0000-0000-00000000aaaa') ->> 'restored')::int = 4 as ok;
select 'A is back to the imported party and city',
       (select (party_name, city) = ('PL ARUN', 'OLD CITY') from public.products where item_name = 'PL VENT' and serial_number = 'A1') as ok;

select 'not for the API',
       not has_function_privilege('anon', 'public.product_database_party_from_records(uuid)', 'execute')
   and not has_function_privilege('authenticated', 'public.product_database_party_from_records(uuid)', 'execute') as ok;

-- 0543's repair: a machine 0542 gave the installation's party is group 1 again.
update public.products set party_name = 'PL KAVERY' where item_name = 'PL VENT' and serial_number = 'B1';
select 'the re-run corrects it', public.product_database_party_from_records('00000000-0000-0000-0000-00000000cccc') >= 1 as ok;
select 'B carries the contract''s party again',
       (select party_name from public.products where item_name = 'PL VENT' and serial_number = 'B1') = 'PL APOLLO' as ok;
