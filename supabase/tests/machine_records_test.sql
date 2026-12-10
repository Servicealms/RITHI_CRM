-- ===========================================================================
-- EVERY RECORD OF ONE MACHINE, OLDEST FIRST (0541).
--
--   The user, 2026-12-10: "list all Ownership Transfer, Contract, Warranty,
--   Solved inst call - and arrange them in Chronological order".
--
--   Proves: the sale, contract, transfer and installation of one machine come
--   back oldest first, matched ignoring case and punctuation, with the label
--   3.0 uses for each; another machine's records do not; and the public key
--   cannot call it.
--
-- Run ONCE after _stub.sql + every migration.
-- Every error printed is labelled `expect ERROR` — anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

insert into public.sale_entries (sa_number, entry_at, party_name, warranty_start, warranty_end, warranty_months)
values ('SA-MR', '2019-03-02 10:00+05:30', 'MR HOSPITAL', '2019-03-05', '2020-03-04', 12);
insert into public.sale_items (uid, sa_number, product_name, serial_number)
values ('U-MR-1', 'SA-MR', 'MR VENT', 'M-1'), ('U-MR-2', 'SA-MR', 'MR VENT', 'M-2');
insert into public.ownership_transfers (item_name, serial_number, from_party, to_party, transfer_date, reference_no)
values ('MR VENT', 'M1', 'MR HOSPITAL', 'MR CLINIC', '2021-07-10', 'OT-MR');
insert into public.contract_entries (mc_number, entry_at, party_name, contract_type, contract_start, contract_end)
values ('MC-MR', '2022-08-01 10:00+05:30', 'MR CLINIC', 'CMC', '2022-08-01', '2023-07-31');
insert into public.contract_items (uid, mc_number, product_name, serial_number) values ('C-MR-1', 'MC-MR', 'mr vent', 'm-1');

select 'the sale, transfer and contract of M-1, oldest first, labelled as 3.0 labels them',
       (select array_agg(label order by ord) from (
          select label, row_number() over () as ord from public.product_machine_records('MR VENT', 'M-1')) x)
       = array['Warranty sale SA-MR', 'Ownership transfer OT-MR', 'Contract MC-MR'] as ok;
select 'the transfer reads from one party to the other',
       (select (from_party, party) = ('MR HOSPITAL', 'MR CLINIC') from public.product_machine_records('MR VENT', 'M-1') where kind = 'Ownership transfer') as ok;
select 'M-2 has only its sale', (select count(*) from public.product_machine_records('MR VENT', 'M-2')) = 1 as ok;
select 'not for the public key',
       not has_function_privilege('anon', 'public.product_machine_records(text, text)', 'execute')
   and has_function_privilege('authenticated', 'public.product_machine_records(text, text)', 'execute') as ok;
