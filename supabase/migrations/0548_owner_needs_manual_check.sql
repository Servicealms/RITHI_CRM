-- ===========================================================================
-- 0548 — "NEEDS MANUAL CHECK" ON THE MACHINES WHOSE OWNER DIFFERS ONLY
--        BECAUSE A RECORD WRITES THE MODEL OR SERIAL DIFFERENTLY.
--
--   The user, 2026-12-10, on the 13 Party mismatches where 3.0 finds a sale,
--   contract or transfer the Product Database does not (3.0 ignores
--   punctuation in model + serial, "M-1" = "M1"; the Product Database matches
--   them exactly): "No.. those punctuations are intentional.. will reconcile
--   manually.. add a note needs manual check".
--
--   So NOTHING about the owner changes, and the Product Database's matching
--   stays exact. Each such machine gets one line appended to its Correction
--   Note (products.correction_note, 0546 -- the column shown on the Product
--   Database screen), naming what 3.0 would make the owner and from which
--   record, so the reconciliation can start from the screen:
--     <DD-Mon-YYYY> needs manual check: owner differs from 3.0 (3.0: <party>,
--     from <record>) -- a record writes this model or serial with different
--     punctuation
--   Appended after " | ", never written twice. ONE-TIME
--   (one_time_fixes_done '0548_owner_needs_manual_check'): a machine that is
--   reconciled later keeps the line as history; it is not re-added or removed.
--
--   Which machines: exactly cause B of _pd_party_mismatch_causes.sql -- on
--   both sides, party differs, and 3.0 counts more sale / contract / transfer
--   records for the machine (by machine_key) than the Product Database does
--   (by exact lower(btrim) model + serial). The log prints the count only.
-- ===========================================================================
do $$
declare n integer := 0;
begin
  if to_regclass('public.one_time_fixes_done') is null
     or to_regprocedure('public.product_database_compare_rows()') is null
     or exists (select 1 from public.one_time_fixes_done where name = '0548_owner_needs_manual_check') then
    return;
  end if;

  with r as (
    select r.pd_id, r.v3_party_name, r.v3_owner_from
      from public.product_database_compare_rows() r
      join public.products p on p.id = r.pd_id
     where r.in_product_database and r.in_pd3 and r.party_name_differs
       and (select count(*) from public.sale_items i where public.machine_key(i.product_name, i.serial_number) = r.machine_key)
         + (select count(*) from public.contract_items i where public.machine_key(i.product_name, i.serial_number) = r.machine_key)
         + (select count(*) from public.ownership_transfers t where public.machine_key(t.item_name, t.serial_number) = r.machine_key)
         > (select count(*) from public.sale_items i where lower(btrim(coalesce(i.product_name, ''))) = lower(btrim(coalesce(p.item_name, ''))) and lower(btrim(coalesce(i.serial_number, ''))) = lower(btrim(coalesce(p.serial_number, ''))))
         + (select count(*) from public.contract_items i where lower(btrim(coalesce(i.product_name, ''))) = lower(btrim(coalesce(p.item_name, ''))) and lower(btrim(coalesce(i.serial_number, ''))) = lower(btrim(coalesce(p.serial_number, ''))))
         + (select count(*) from public.ownership_transfers t where lower(btrim(coalesce(t.item_name, ''))) = lower(btrim(coalesce(p.item_name, ''))) and lower(btrim(coalesce(t.serial_number, ''))) = lower(btrim(coalesce(p.serial_number, ''))))),
  l as (
    select pd_id, to_char((now() at time zone 'Asia/Kolkata')::date, 'DD-Mon-YYYY')
             || ' needs manual check: owner differs from 3.0 (3.0: ' || coalesce(nullif(btrim(v3_party_name), ''), '(blank)')
             || coalesce(', from ' || nullif(btrim(v3_owner_from), ''), '')
             || ') -- a record writes this model or serial with different punctuation' as line
      from r)
  update public.products p
     set correction_note = case when coalesce(p.correction_note, '') = '' then l.line else p.correction_note || ' | ' || l.line end
    from l
   where p.id = l.pd_id
     and position('needs manual check' in coalesce(p.correction_note, '')) = 0;
  get diagnostics n = row_count;

  insert into public.one_time_fixes_done (name, detail)
  values ('0548_owner_needs_manual_check', format('%s machine(s) noted "needs manual check" (owner differs from 3.0 only through model/serial punctuation)', n));
  raise notice '0548: % machine(s) noted "needs manual check"; owner left as it is', n;
end $$;
