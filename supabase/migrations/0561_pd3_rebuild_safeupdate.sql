-- 0561 · PRODUCT DATABASE 3.0: "Rebuild from the registers" failed with
-- "DELETE requires a WHERE clause" (reported 2026-12-29).
--
-- Supabase runs PostgREST with pg_safeupdate loaded, and it refuses an UPDATE
-- or DELETE with no WHERE in a statement reached from the API -- even inside a
-- SECURITY DEFINER function (0086 met the same refusal). pd3_rebuild_all()
-- emptied the stored rows with a bare `delete from`, which every test passed
-- because a plain Postgres has no pg_safeupdate. The one change is
-- `where true`; the function is otherwise 0537's, unchanged.

create or replace function public.pd3_rebuild_all()
returns timestamptz language plpgsql security definer set search_path = public as $$
declare ks text[] := public.pd3_all_keys(); i integer := 1; n integer;
begin
  -- WHERE true: Supabase loads pg_safeupdate, which refuses a DELETE with
  -- no WHERE from an API call -- "DELETE requires a WHERE clause" (0561).
  delete from public.product_database_v3_rows where true;
  -- IN SLICES OF 500 MACHINES: some of the rules compare each machine with
  -- the rest of the slice, so one pass over 24,000 took 14 s where 48 passes
  -- of 500 take about 1.5 s (measured on 20,000 sale lines).
  while i <= cardinality(ks) loop
    insert into public.product_database_v3_rows (machine_key, product_name, serial_number, product_code, party_name, owner_from, owner_at, owner_day, sold_through, address, city, state, service_engineer, warranty_number, warranty_start, warranty_end, warranty_months, warranty_from, warranty_at, warranty_day, contract_number, contract_type, contract_start, contract_end, contract_months, contract_status_recorded, contract_entry_at, pm_visits, invoice_no, invoice_date, in_warranty_register, in_contract_register, in_transfer_register, in_additional_entries)
    select machine_key, product_name, serial_number, product_code, party_name, owner_from, owner_at, owner_day, sold_through, address, city, state, service_engineer, warranty_number, warranty_start, warranty_end, warranty_months, warranty_from, warranty_at, warranty_day, contract_number, contract_type, contract_start, contract_end, contract_months, contract_status_recorded, contract_entry_at, pm_visits, invoice_no, invoice_date, in_warranty_register, in_contract_register, in_transfer_register, in_additional_entries from public.pd3_compute(ks[i:i + 499]);
    i := i + 500;
  end loop;
  select count(*) into n from public.product_database_v3_rows;
  update public.product_database_v3_state
     set refreshed_at = now(), rows_built = n, refreshed_by = auth.uid(), stale = false
   where only_row;
  return (select refreshed_at from public.product_database_v3_state where only_row);
end $$;
revoke execute on function public.pd3_rebuild_all() from public, anon, authenticated;
