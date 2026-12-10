-- ===========================================================================
-- FIX THE PRODUCT DATABASE FROM 3.0, ONE COLUMN AT A TIME (0539).
--
--   The user, 2026-12-10: "Can u update all Sold through information in
--   Product Database? I want to Fix one by One - 1 Column at a time."
--
--   Proves: taking Sold through changes Sold through and NOTHING else; a blank
--   in 3.0 never erases a value; a run is logged and its undo puts the old
--   value back, but not over a later edit; slices report what is left; a field
--   that is not stored is refused; and a role without pd3.fix is refused.
--
-- Run ONCE after _stub.sql + every migration.
-- Every error printed is labelled `expect ERROR` — anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

create or replace procedure public.be(p text) language plpgsql as $$
begin update public.harness set uid=(select id from auth.users where email=p), email=p; end $$;
insert into auth.users (id, email) values
  ('bbbbbbbb-0000-0000-0000-000000000641','tk_admin@x.com'),
  ('bbbbbbbb-0000-0000-0000-000000000642','tk_eng@x.com') on conflict do nothing;
insert into public.profiles (id, email, full_name, role) values
  ('bbbbbbbb-0000-0000-0000-000000000641','tk_admin@x.com','TK Admin','admin'),
  ('bbbbbbbb-0000-0000-0000-000000000642','tk_eng@x.com','TK Eng','engineer') on conflict do nothing;

insert into public.sale_entries (sa_number, entry_at, party_name, sold_through, warranty_start, warranty_end, warranty_months)
values ('SA-TK', '2024-01-10 10:00+05:30', 'TK HOSPITAL', 'TK DEALER', '2024-01-10', '2025-01-09', 12);
insert into public.sale_items (uid, sa_number, product_name, serial_number)
values ('U-TK-1', 'SA-TK', 'TK VENT', 'T-1'), ('U-TK-2', 'SA-TK', 'TK VENT', 'T-2'), ('U-TK-3', 'SA-TK', 'TK VENT', 'T-3');

-- 3.0 gets TK DEALER from the sale line for T-1/T-2, and nothing for T-3
-- (line and header both blank). The header is blanked under replica so the
-- line updates below are what rebuild 3.0.
set session_replication_role = replica;
update public.sale_entries set sold_through = null where sa_number = 'SA-TK';
set session_replication_role = origin;
update public.sale_items set sold_through = 'TK DEALER' where uid in ('U-TK-1', 'U-TK-2');
update public.sale_items set sold_through = null where uid = 'U-TK-3';
-- THEN the Product Database is made to disagree, behind the triggers.
set session_replication_role = replica;
update public.products set sold_through = 'OLD DEALER', warranty_number = 'W-OLD'
 where item_name = 'TK VENT' and serial_number in ('T-1', 'T-2');
update public.products set sold_through = 'KEEP ME' where item_name = 'TK VENT' and serial_number = 'T-3';
set session_replication_role = origin;
select 'fixture: 3.0 has TK DEALER for T-1/T-2 and nothing for T-3',
       (select count(*) from public.product_database_v3_rows where product_name = 'TK VENT' and sold_through = 'TK DEALER') = 2
   and (select sold_through from public.product_database_v3_rows where product_name = 'TK VENT' and serial_number = 'T-3') is null as ok;

\echo '--- 1. AN ENGINEER WITHOUT pd3.fix IS REFUSED ---'
call public.be('tk_eng@x.com');
set role authenticated;
\echo 'expect ERROR: no pd3.fix'
select public.product_database_take_from_v3('sold_through');
reset role;

\echo '--- 2. A FIELD THE PRODUCT DATABASE DOES NOT STORE IS REFUSED ---'
call public.be('tk_admin@x.com');
\echo 'expect ERROR: party cannot be taken'
select public.product_database_take_from_v3('party_name');
\echo 'expect ERROR: contract cannot be taken'
select public.product_database_take_from_v3('contract_number');

\echo '--- 3. ONE SLICE AT A TIME ---'
create temp table r1 as select public.product_database_take_from_v3('sold_through', null, 1) as j;
select 'first slice: one machine updated, one left, one skipped as blank in 3.0',
       ((j->>'updated')::int, (j->>'remaining')::int, (j->>'skipped_blank_in_v3')::int) = (1, 1, 1) as ok from r1;
create temp table r2 as select public.product_database_take_from_v3('sold_through', (select (j->>'batch')::uuid from r1), 1) as j;
select 'second slice, same batch: the last one', ((j->>'updated')::int, (j->>'remaining')::int) = (1, 0) as ok from r2;

\echo '--- 4. ONLY SOLD THROUGH CHANGED; THE BLANK ERASED NOTHING ---'
select 'T-1 and T-2 now read TK DEALER',
       (select count(*) from public.products where item_name = 'TK VENT' and serial_number in ('T-1','T-2') and sold_through = 'TK DEALER') = 2 as ok;
select 'their warranty number is untouched',
       (select count(*) from public.products where item_name = 'TK VENT' and warranty_number = 'W-OLD') = 2 as ok;
select 'T-3 keeps its value: 3.0 had none', (select sold_through from public.products where item_name = 'TK VENT' and serial_number = 'T-3') = 'KEEP ME' as ok;
select 'the comparison no longer flags T-1/T-2 on Sold through',
       not exists (select 1 from public.product_database_compare where product_name = 'TK VENT' and serial_number in ('T-1','T-2') and sold_through_differs) as ok;
select 'both changes logged under one batch, before and after',
       (select count(*) from public.product_database_fixes x where x.batch = (select (j->>'batch')::uuid from r1)
          and field = 'sold_through' and before = 'OLD DEALER' and after = 'TK DEALER') = 2 as ok;

\echo '--- 5. UNDO PUTS IT BACK, BUT NOT OVER A LATER EDIT ---'
set session_replication_role = replica;
update public.products set sold_through = 'EDITED SINCE' where item_name = 'TK VENT' and serial_number = 'T-2';
set session_replication_role = origin;
create temp table u1 as select public.product_database_undo_take((select (j->>'batch')::uuid from r1)) as j;
select 'one restored', (j->>'restored')::int = 1 as ok from u1;
select 'T-1 is OLD DEALER again', (select sold_through from public.products where item_name = 'TK VENT' and serial_number = 'T-1') = 'OLD DEALER' as ok;
select 'T-2 keeps the later edit', (select sold_through from public.products where item_name = 'TK VENT' and serial_number = 'T-2') = 'EDITED SINCE' as ok;

\echo '--- 6. A DATE FIELD ROUND-TRIPS IN ITS OWN TYPE ---'
set session_replication_role = replica;
update public.products set warranty_end = '2030-01-01' where item_name = 'TK VENT' and serial_number = 'T-1';
set session_replication_role = origin;
create temp table r3 as select public.product_database_take_from_v3('warranty_end') as j;
select 'warranty to taken from 3.0', (select warranty_end from public.products where item_name = 'TK VENT' and serial_number = 'T-1') = '2025-01-09'::date as ok;
select public.product_database_undo_take((select (j->>'batch')::uuid from r3)) is not null as undone;
select '...and undone', (select warranty_end from public.products where item_name = 'TK VENT' and serial_number = 'T-1') = '2030-01-01'::date as ok;

\echo '--- 7. NOT OPEN TO THE PUBLIC KEY ---'
select 'anon cannot run it',
       not has_function_privilege('anon', 'public.product_database_take_from_v3(text, uuid, integer)', 'execute')
   and not has_function_privilege('anon', 'public.product_database_undo_take(uuid)', 'execute') as ok;
