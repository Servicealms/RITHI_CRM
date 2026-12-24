-- ===========================================================================
-- A CALL'S ITEM STATUS IS WORKED OUT BY THE DATABASE (0556).
-- A field or PM call registered today gets the status the registers give --
-- whatever the form sent -- by Product Status Check's own rule, so the check
-- finds nothing to correct on it. An older call being loaded keeps what it
-- carries; an installation call is left alone; changing the machine on a call
-- re-judges it; any other edit leaves the status as it is.
-- Run ONCE after _stub.sql + every migration. Every error printed is labelled
-- `expect ERROR` -- anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

insert into auth.users (id, email) values ('10c55600-0000-0000-0000-000000000001', 'cis-admin@x.com') on conflict do nothing;
insert into public.profiles (id, email, full_name, role) values
  ('10c55600-0000-0000-0000-000000000001', 'cis-admin@x.com', 'CIS Admin', 'admin') on conflict do nothing;
create or replace procedure public.be(p_email text) language plpgsql as $$
begin update public.harness set uid = (select id from auth.users where email = p_email), email = p_email; end $$;
grant select on public.harness to anon, authenticated;

-- S1: a warranty running today. S2: a CMC contract running today. S3: a contract
-- that ended last month. S4: a Labour contract running today, plus a warranty
-- that ended.
insert into public.sale_entries (sa_number, party_name, entry_at, warranty_start, warranty_end) values
  ('CIS-SA-1', 'CIS P', now() - interval '30 days', current_date - 30, current_date + 300),
  ('CIS-SA-4', 'CIS P', now() - interval '900 days', current_date - 900, current_date - 100);
insert into public.sale_items (sa_number, product_name, serial_number) values
  ('CIS-SA-1', 'CIS MODEL', 'CIS-S1'), ('CIS-SA-4', 'CIS MODEL', 'CIS-S4');
insert into public.contract_entries (mc_number, party_name, entry_at, contract_type, contract_start, contract_end) values
  ('CIS-MC-2', 'CIS P', now() - interval '30 days', 'Comprehensive', current_date - 30, current_date + 300),
  ('CIS-MC-3', 'CIS P', now() - interval '400 days', 'Comprehensive', current_date - 400, current_date - 35),
  ('CIS-MC-4', 'CIS P', now() - interval '30 days', 'Labour', current_date - 30, current_date + 300);
insert into public.contract_items (mc_number, product_name, serial_number) values
  ('CIS-MC-2', 'CIS MODEL', 'CIS-S2'), ('CIS-MC-3', 'CIS MODEL', 'CIS-S3'), ('CIS-MC-4', 'CIS MODEL', 'CIS-S4');

\echo '--- 1. registered today: the form''s status is replaced by the Product Database''s ---'
insert into public.field_calls (ucn, call_number, call_type, product_name, serial, reg_date, reg_at, complaint_date, party_name, item_status, allocated_to) values
  ('CIS-1', 'C-CIS1', 'FIELD CALL', 'CIS MODEL', 'CIS-S1', current_date, now(), current_date, 'CIS P', 'OGP', 'E'),
  ('CIS-2', 'C-CIS2', 'FIELD CALL', 'CIS MODEL', 'CIS-S2', current_date, now(), current_date, 'CIS P', 'WGP', 'E'),
  ('CIS-3', 'C-CIS3', 'FIELD CALL', 'CIS MODEL', 'CIS-S3', current_date, now(), current_date, 'CIS P', 'CMC', 'E'),
  ('CIS-4', 'C-CIS4', 'FIELD CALL', 'CIS MODEL', 'CIS-S4', current_date, now(), current_date, 'CIS P', 'WGP', 'E'),
  ('CIS-6', 'C-CIS6', 'FIELD CALL', 'CIS MODEL', '',       current_date, now(), current_date, 'CIS P', 'CMC', 'E'),
  ('CIS-7', 'C-CIS7', 'FIELD CALL', 'CIS MODEL', 'CIS-S2', current_date, now(), current_date, 'CIS P', '',    'E');
insert into public.pm_calls (ucn, call_number, call_type, product_name, serial, reg_date, reg_at, complaint_date, party_name, item_status, allocated_to) values
  ('CIS-P1', 'C-CISP1', 'P M VISIT', 'CIS MODEL', 'CIS-S2', current_date, now(), current_date, 'CIS P', 'OGP', 'E');
\echo 'expect: CIS-1 WGP | CIS-2 CMC | CIS-3 OGP (ended) | CIS-4 AMC (labour, warranty ended) | CIS-6 OGP (no serial) | CIS-7 CMC (blank on the form) | CIS-P1 CMC (a PM call too)'
select ucn, item_status from public.calls where ucn like 'CIS-%' order by ucn;

\echo 'expect: 0 -- Product Status Check, judging by the registers as at registration, agrees with every one'
select count(*) as mismatches from public._product_status_judged()
 where ucn like 'CIS-%' and public.cover_code(stored_status) is distinct from public.cover_code(correct_status);

\echo '--- 2. an older call being loaded keeps its status; an installation call is left alone ---'
insert into public.field_calls (ucn, call_number, call_type, product_name, serial, reg_date, reg_at, complaint_date, party_name, item_status, allocated_to) values
  ('CIS-OLD', 'C-CISO', 'FIELD CALL', 'CIS MODEL', 'CIS-S1', current_date - 40, now() - interval '40 days', current_date - 40, 'CIS P', 'CMC', 'E');
insert into public.installation_calls (ucn, call_number, call_type, product_name, serial, reg_date, reg_at, complaint_date, party_name, item_status, allocated_to) values
  ('CIS-I1', 'C-CISI1', 'INSTALLATION', 'CIS MODEL', 'CIS-S9', current_date, now(), current_date, 'CIS P', 'WGP', 'E');
\echo 'expect: CIS-I1 WGP | CIS-OLD CMC'
select ucn, item_status from public.calls where ucn in ('CIS-OLD', 'CIS-I1') order by ucn;

\echo '--- 3. a different machine on the call re-judges it; another edit leaves it ---'
call public.be('cis-admin@x.com');
update public.field_calls set serial = 'CIS-S1' where ucn = 'CIS-3';
update public.field_calls set item_status = 'AMC', complaint_reported = 'x' where ucn = 'CIS-2';
\echo 'expect: CIS-2 AMC (a hand correction stands) | CIS-3 WGP (now the warranty machine)'
select ucn, item_status from public.calls where ucn in ('CIS-2', 'CIS-3') order by ucn;

\echo '--- 4. the installation call''s solved date, the ownership transfer and additional entries count too ---'
-- S6: the sale's warranty ended 100 days ago -- but the installation chose
--     "Installation Call Solved Date", solved 200 days ago, 12 months -> runs.
-- S7: the sale's warranty ended; a transfer gave a FRESH warranty 30 days ago.
-- S9: a CMC running in the OLD owner's name; the machine was transferred.
-- S10: a CMC running in the NEW owner's name, after the transfer.
-- S11: no sale; an Additional Entry (adding the machine) with a warranty running.
insert into public.sale_entries (sa_number, party_name, entry_at, warranty_start, warranty_end, warranty_months) values
  ('CIS-SA-6', 'CIS P', now() - interval '600 days', current_date - 500, current_date - 100, 12),
  ('CIS-SA-7', 'CIS P', now() - interval '600 days', current_date - 500, current_date - 100, 12),
  ('CIS-SA-9', 'OLD P', now() - interval '600 days', current_date - 500, current_date - 100, 12),
  ('CIS-SA-10', 'OLD P', now() - interval '600 days', current_date - 500, current_date - 100, 12);
insert into public.sale_items (sa_number, product_name, serial_number) values
  ('CIS-SA-6', 'CIS MODEL', 'CIS-S6'), ('CIS-SA-7', 'CIS MODEL', 'CIS-S7'),
  ('CIS-SA-9', 'CIS MODEL', 'CIS-S9'), ('CIS-SA-10', 'CIS MODEL', 'CIS-S10');
insert into public.installation_warranty_starts (ucn, product_name, serial, warranty_choice, solved_date, call_solved_at) values
  ('CIS-INST-6', 'CIS MODEL', 'CIS-S6', 'Installation Call Solved Date', current_date - 200, now() - interval '200 days');
insert into public.ownership_transfers (serial_number, item_name, from_party, to_party, transfer_date, reference_no, transferred_at, warranty_start, warranty_months) values
  ('CIS-S7', 'CIS MODEL', 'CIS P', 'NEXT P', current_date - 30, 'CIS-OT-7', now() - interval '30 days', current_date - 30, 12),
  ('CIS-S9', 'CIS MODEL', 'OLD P', 'NEW P', current_date - 60, 'CIS-OT-9', now() - interval '60 days', null, null),
  ('CIS-S10', 'CIS MODEL', 'OLD P', 'NEW P', current_date - 60, 'CIS-OT-10', now() - interval '60 days', null, null);
insert into public.contract_entries (mc_number, party_name, entry_at, contract_type, contract_start, contract_end) values
  ('CIS-MC-9', 'OLD P', now() - interval '90 days', 'Comprehensive', current_date - 90, current_date + 270),
  ('CIS-MC-10', 'NEW P', now() - interval '30 days', 'Comprehensive', current_date - 30, current_date + 300);
insert into public.contract_items (mc_number, product_name, serial_number) values
  ('CIS-MC-9', 'CIS MODEL', 'CIS-S9'), ('CIS-MC-10', 'CIS MODEL', 'CIS-S10');
insert into public.product_additional_entries (serial_number, item_name, party_name, warranty_number, warranty_start, warranty_end, entry_at, add_entry) values
  ('CIS-S11', 'CIS MODEL', 'CIS P', 'CIS-AE-11', current_date - 10, current_date + 300, now() - interval '10 days', 'Yes');
insert into public.field_calls (ucn, call_number, call_type, product_name, serial, reg_date, reg_at, complaint_date, party_name, item_status, allocated_to) values
  ('CIS-6X', 'C-CIS6X', 'FIELD CALL', 'CIS MODEL', 'CIS-S6',  current_date, now(), current_date, 'CIS P', 'OGP', 'E'),
  ('CIS-7X', 'C-CIS7X', 'FIELD CALL', 'CIS MODEL', 'CIS-S7',  current_date, now(), current_date, 'NEXT P', 'OGP', 'E'),
  ('CIS-9',  'C-CIS9',  'FIELD CALL', 'CIS MODEL', 'CIS-S9',  current_date, now(), current_date, 'NEW P', 'CMC', 'E'),
  ('CIS-10', 'C-CIS10', 'FIELD CALL', 'CIS MODEL', 'CIS-S10', current_date, now(), current_date, 'NEW P', 'OGP', 'E'),
  ('CIS-11', 'C-CIS11', 'FIELD CALL', 'CIS MODEL', 'CIS-S11', current_date, now(), current_date, 'CIS P', 'OGP', 'E');
\echo 'expect: CIS-10 CMC (names the new owner) | CIS-11 WGP (additional entry) | CIS-6X WGP (installation solved date) | CIS-7X WGP (transfer''s fresh warranty) | CIS-9 OGP (contract in the old owner''s name)'
select ucn, item_status from public.calls where ucn in ('CIS-6X', 'CIS-7X', 'CIS-9', 'CIS-10', 'CIS-11') order by ucn;
\echo 'expect: 0 -- and Product Status Check agrees on every one'
select count(*) as mismatches from public._product_status_judged()
 where ucn like 'CIS-%' and ucn not in ('CIS-2', 'CIS-3', 'CIS-OLD')
   and public.cover_code(stored_status) is distinct from public.cover_code(correct_status);

\echo '--- 5. the rule is not callable through the API ---'
set role authenticated;
\echo 'expect ERROR: permission denied for function call_status_from_product_database'
select public.call_status_from_product_database('CIS MODEL', 'CIS-S1');
reset role;
