-- ===========================================================================
-- WHY DO THE PRODUCT DATABASE AND 3.0 STILL NAME DIFFERENT OWNERS?
-- (READ-ONLY, COUNTS ONLY -- NO NAMES; safe to run through the workflow.)
--
--   The user, 2026-12-10, after 0544/0545: the Party mismatches on machines
--   that DO have a sale or transfer "need a separate look". Both now take the
--   owner from the latest warranty sale, contract or transfer, so what is left
--   is one of:
--     A. the two pick the SAME record and still differ (spelling / blank);
--     B. 3.0 sees a record the Product Database does not, because 3.0 matches
--        model + serial ignoring punctuation ("M-1" = "M1") and the Product
--        Database matches them exactly;
--     C. both see the same records but date them differently, so a different
--        one is "latest" (the Product Database dates a transfer by its entry
--        time, 3.0 by its Transfer Date; a sale by entry, else created).
--   Row 1 is every Party mismatch; rows 10+ split them by which kind of record
--   each side took the owner from.
--
--   A TRANSFER WITH NO REFERENCE NUMBER (the user, 2026-12-10): the Product
--   Database names it by its Transfer Date ("Ownership transfer 05-Mar-2024")
--   and 3.0 by its reference alone, which is blank ("Ownership transfer "), so
--   the same transfer read as two different records and landed in C instead
--   of A. 3.0's label is completed here with the day 3.0 dated that transfer
--   by (its stored owner_day) before the two are compared; row 7 counts how
--   many mismatches that applies to.
-- ===========================================================================
with mm as (
  select r.*, o.decided_by as pd_from,
         (select count(*) from public.sale_items i where lower(btrim(coalesce(i.product_name, ''))) || '|' || lower(btrim(coalesce(i.serial_number, ''))) = lower(btrim(coalesce(p.item_name, ''))) || '|' || lower(btrim(coalesce(p.serial_number, ''))))
       + (select count(*) from public.contract_items i where lower(btrim(coalesce(i.product_name, ''))) || '|' || lower(btrim(coalesce(i.serial_number, ''))) = lower(btrim(coalesce(p.item_name, ''))) || '|' || lower(btrim(coalesce(p.serial_number, ''))))
       + (select count(*) from public.ownership_transfers t where lower(btrim(coalesce(t.item_name, ''))) || '|' || lower(btrim(coalesce(t.serial_number, ''))) = lower(btrim(coalesce(p.item_name, ''))) || '|' || lower(btrim(coalesce(p.serial_number, '')))) as pd_records,
         (select count(*) from public.sale_items i where public.machine_key(i.product_name, i.serial_number) = r.machine_key)
       + (select count(*) from public.contract_items i where public.machine_key(i.product_name, i.serial_number) = r.machine_key)
       + (select count(*) from public.ownership_transfers t where public.machine_key(t.item_name, t.serial_number) = r.machine_key) as v3_records,
         case when r.v3_owner_from ~ '^Ownership transfer\s*$'
              then 'Ownership transfer ' || coalesce(to_char(v.owner_day, 'DD-Mon-YYYY'), '')
              else r.v3_owner_from end as v3_label,
         (r.v3_owner_from ~ '^Ownership transfer\s*$') as v3_no_ref
    from public.product_database_compare_rows() r
    join public.products p on p.id = r.pd_id
    left join public.product_database_v3_rows v on v.machine_key = r.machine_key
    left join lateral public.machine_owner_details(p.item_name, p.serial_number) o on true
   where r.party_name_differs and r.in_product_database and r.in_pd3),
k as (
  select *,
         split_part(coalesce(pd_from, ''), ' ', 1) || case when pd_from like 'Ownership%' then ' transfer' when pd_from like 'Sale%' then ' entry' else '' end as pd_kind,
         case when v3_owner_from like 'Warranty sale%' then 'Sale entry' when v3_owner_from like 'Contract%' then 'Contract'
              when v3_owner_from like 'Ownership%' then 'Ownership transfer' else coalesce(nullif(v3_owner_from, ''), '(none)') end as v3_kind
    from mm)
select row, what, n from (
  select 1 as row, 'Party mismatches (both databases list the machine)' as what, count(*)::bigint as n from k
  union all select 2, '...Product Database has no record to follow (keeps its imported party)', count(*) from k where pd_from is null
  union all select 3, '...3.0 has no owner', count(*) from k where v3_owner_from is null or v3_owner_from = ''
  union all select 4, 'A. same record on both sides (party spelled or filled differently)', count(*) from k
         where pd_from is not null and regexp_replace(pd_from, '^(Sale entry|Ownership transfer|Contract) ', '') = regexp_replace(coalesce(v3_label, ''), '^(Warranty sale|Ownership transfer|Contract) ', '')
  union all select 5, 'B. 3.0 reads records the Product Database does not (punctuation in model/serial)', count(*) from k where v3_records > pd_records
  union all select 6, 'C. same records, a different one is latest', count(*) from k
         where pd_from is not null and v3_records = pd_records
           and regexp_replace(pd_from, '^(Sale entry|Ownership transfer|Contract) ', '') <> regexp_replace(coalesce(v3_label, ''), '^(Warranty sale|Ownership transfer|Contract) ', '')
  union all select 7, '...of which 3.0 took a transfer with no reference number (matched by its date)', count(*) from k where v3_no_ref
  union all select 8, '...of those, A (the same transfer on both sides)', count(*) from k
         where v3_no_ref and pd_from is not null and regexp_replace(pd_from, '^(Sale entry|Ownership transfer|Contract) ', '') = regexp_replace(coalesce(v3_label, ''), '^(Warranty sale|Ownership transfer|Contract) ', '')
  union all select 10 + row_number() over (order by count(*) desc)::int, 'PD from ' || coalesce(nullif(pd_kind, ''), '(nothing)') || ' / 3.0 from ' || v3_kind, count(*)
    from k group by pd_kind, v3_kind
) x order by row;
