-- ===========================================================================
-- PRODUCT DATABASE AGAINST PRODUCT DATABASE 3.0 (0538), AND 3.0 KEPT PER
-- MACHINE (0537).
--
--   The user, 2026-12-10: "i want it like Product Database not Product
--   Database 2.0"; "prepare a Comparison with Product Database and Product
--   Database 3.0 and Highlight Mismatch".
--
--   Proves: a sale saved puts its machine in 3.0 at once, with no rebuild;
--   where the two agree there is no mismatch; a differing party is flagged by
--   name, while a difference of case and spaces is not; a machine only the
--   Product Database lists says so; and a login with no profile sees nothing.
--
-- Run ONCE after _stub.sql + every migration.
-- Every error printed is labelled `expect ERROR` — anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

create or replace procedure public.be(p text) language plpgsql as $$
begin update public.harness set uid=(select id from auth.users where email=p), email=p; end $$;
insert into auth.users (id, email) values
  ('bbbbbbbb-0000-0000-0000-000000000538','cmp_eng@x.com'),
  ('bbbbbbbb-0000-0000-0000-000000000539','cmp_nobody@x.com') on conflict do nothing;
insert into public.profiles (id, email, full_name, role) values
  ('bbbbbbbb-0000-0000-0000-000000000538','cmp_eng@x.com','CMP Eng','engineer') on conflict do nothing;

\echo '--- 1. A SAVED SALE IS IN 3.0 AT ONCE ---'
insert into public.sale_entries (sa_number, entry_at, party_name, warranty_start, warranty_end, warranty_months)
values ('SA-CMP', '2024-01-10 10:00+05:30', 'CMP HOSPITAL', '2024-01-10', '2025-01-09', 12);
insert into public.sale_items (uid, sa_number, product_name, serial_number)
values ('U-CMP-1', 'SA-CMP', 'CMP VENT', 'C-1'), ('U-CMP-2', 'SA-CMP', 'CMP VENT', 'C-2');
select 'both machines are in 3.0 without a rebuild',
       (select count(*) from public.product_database_v3_rows where product_name = 'CMP VENT') = 2 as ok;
select '...and in the Product Database',
       (select count(*) from public.products where item_name = 'CMP VENT') = 2 as ok;

\echo '--- 2. WHERE THEY AGREE THERE IS NO MISMATCH ---'
select 'C-1 agrees on the party and the warranty',
       (in_product_database, in_pd3, party_name_differs, warranty_start_differs, warranty_end_differs)
         = (true, true, false, false, false) as ok
  from public.product_database_compare where serial_number = 'C-1';

\echo '--- 3. A DIFFERENT PARTY IS A MISMATCH; CASE AND SPACES ARE NOT ---'
set session_replication_role = replica;
update public.products set party_name = 'SOMEBODY ELSE' where item_name = 'CMP VENT' and serial_number = 'C-1';
update public.products set party_name = '  cmp hospital ' where item_name = 'CMP VENT' and serial_number = 'C-2';
set session_replication_role = origin;
select 'C-1: the party is flagged, with both values and its name in the list',
       party_name_differs and pd_party_name = 'SOMEBODY ELSE' and v3_party_name = 'CMP HOSPITAL'
       and 'party_name' = any(mismatches) and mismatch_count >= 1 as ok
  from public.product_database_compare where serial_number = 'C-1';
select 'C-2: the same name in other case and spacing is not a mismatch',
       not party_name_differs as ok
  from public.product_database_compare where serial_number = 'C-2';

\echo '--- 4. A MACHINE ONLY ONE OF THEM LISTS ---'
set session_replication_role = replica;
insert into public.products (item_name, serial_number, party_name) values ('CMP VENT', 'C-9', 'ORPHAN HOSP');
set session_replication_role = origin;
select 'only in the Product Database, with nothing to compare',
       (in_product_database, in_pd3, mismatches is null) = (true, false, true) as ok
  from public.product_database_compare where serial_number = 'C-9';

\echo '--- 5. DELETING THE SALE LINE TAKES THE MACHINE OUT OF 3.0 ---'
delete from public.sale_items where uid = 'U-CMP-2';
select 'C-2 is gone from 3.0, no rebuild',
       not exists (select 1 from public.product_database_v3_rows where serial_number = 'C-2') as ok;

\echo '--- 6. A LOGIN WITH A PROFILE READS IT; ONE WITH NONE SEES NOTHING ---'
call public.be('cmp_eng@x.com');
set role authenticated;
select 'a login with a profile sees the mismatch', count(*) >= 1 as ok
  from public.product_database_compare where serial_number = 'C-1';
reset role;
call public.be('cmp_nobody@x.com');
set role authenticated;
select 'no profile, no rows', count(*) = 0 as ok from public.product_database_compare;
reset role;
select 'not open to the public key',
       not has_function_privilege('anon', 'public.product_database_compare_rows()', 'execute') as ok;
