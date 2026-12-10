-- ===========================================================================
-- AN ADDITIONAL ENTRY MARKED "ADD? = YES" ADDS ITS MACHINE (0540).
--
--   The user, 2026-12-10: "If the Product is only Present in Additional Entry
--   - it should add to Product Database with the Information Present in
--   Additional Entry"; "Only Yes gets added".
--
--   Proves: Yes adds the machine with the entry's party, warranty, contract
--   and PM visits and the Party Master's address; No and blank add nothing;
--   a machine already held is not duplicated and a sale still decides; and
--   the function is not callable through the API.
--
-- Run ONCE after _stub.sql + every migration.
-- Every error printed is labelled `expect ERROR` — anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

insert into public.parties (party_name, address, city, state, service_engineer)
values ('AE HOSPITAL', '1 AE Road', 'AE City', 'AE State', 'AE ENGINEER') on conflict do nothing;

\echo '--- 1. ADD? = YES ADDS THE MACHINE WITH THE ENTRY''S DETAILS ---'
insert into public.product_additional_entries (item_name, serial_number, party_name, warranty_number,
  warranty_start, warranty_end, contract_number, contract_type, contract_start, contract_end, add_entry, extra)
values ('AE VENT', 'A-1', 'AE HOSPITAL', 'AE-W1', '2023-01-01', '2024-12-31',
        'AE-MC1', 'CMC', '2025-01-01', '2025-12-31', 'Yes', '{"PM VISITS": "4"}');
select 'A-1 is in the Product Database',
       (select count(*) from public.products where item_name = 'AE VENT' and serial_number = 'A-1') = 1 as ok;
select '...with the entry''s party, warranty, contract and PM visits',
       (party_name, warranty_number, warranty_start, warranty_end, contract_number, contract_type, contract_start, contract_end, pm_visits)
       = ('AE HOSPITAL', 'AE-W1', '2023-01-01'::date, '2024-12-31'::date, 'AE-MC1', 'CMC', '2025-01-01'::date, '2025-12-31'::date, 4) as ok
  from public.products where item_name = 'AE VENT' and serial_number = 'A-1';
select '...and the Party Master''s address and engineer',
       (address, city, state, service_engineer) = ('1 AE Road', 'AE City', 'AE State', 'AE ENGINEER') as ok
  from public.products where item_name = 'AE VENT' and serial_number = 'A-1';
select '...and it now agrees with 3.0 on the warranty',
       not warranty_number_differs and not warranty_start_differs and not warranty_end_differs as ok
  from public.product_database_compare where product_name = 'AE VENT' and serial_number = 'A-1';

\echo '--- 2. NO AND BLANK ADD NOTHING; "y" COUNTS AS YES ---'
insert into public.product_additional_entries (item_name, serial_number, party_name, add_entry)
values ('AE VENT', 'A-2', 'AE HOSPITAL', 'No'), ('AE VENT', 'A-3', 'AE HOSPITAL', null),
       ('AE VENT', 'A-4', 'AE HOSPITAL', ' y ');
select 'No and blank are not added, "y" is',
       (select array_agg(serial_number order by serial_number) from public.products where item_name = 'AE VENT') = array['A-1', 'A-4'] as ok;
update public.product_additional_entries set add_entry = 'Yes' where item_name = 'AE VENT' and serial_number = 'A-2';
select 'changing Add? to Yes later adds it',
       exists (select 1 from public.products where item_name = 'AE VENT' and serial_number = 'A-2') as ok;

\echo '--- 3. A MACHINE ALREADY HELD IS NOT DUPLICATED; A SALE STILL DECIDES ---'
insert into public.sale_entries (sa_number, entry_at, party_name, warranty_start, warranty_end, warranty_months)
values ('SA-AE', '2024-01-10 10:00+05:30', 'AE HOSPITAL', '2024-01-10', '2025-01-09', 12);
insert into public.sale_items (uid, sa_number, product_name, serial_number) values ('U-AE-5', 'SA-AE', 'AE VENT', 'A-5');
insert into public.product_additional_entries (item_name, serial_number, party_name, warranty_number, warranty_start, add_entry)
values ('AE VENT', 'A-5', 'AE HOSPITAL', 'AE-W5', '2020-01-01', 'Yes');
select 'one row for A-5', (select count(*) from public.products where item_name = 'AE VENT' and serial_number = 'A-5') = 1 as ok;
select '...carrying the sale''s warranty, not the entry''s',
       (warranty_number, warranty_start) = ('SA-AE', '2024-01-10'::date) as ok
  from public.products where item_name = 'AE VENT' and serial_number = 'A-5';

\echo '--- 4. NOT THROUGH THE API ---'
select 'not callable by a signed-in user or the public key',
       not has_function_privilege('authenticated', 'public.product_from_additional_entry(bigint)', 'execute')
   and not has_function_privilege('anon', 'public.product_from_additional_entry(bigint)', 'execute') as ok;
