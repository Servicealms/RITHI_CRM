-- ===========================================================================
-- PRODUCT DATABASE AGAINST 3.0: EVERY MISMATCH, BROKEN DOWN.
-- (READ-ONLY, COUNTS ONLY -- NO NAMES; safe to run through the workflow.)
--
--   The user, 2026-12-10, after 0542-0547: "Now reasses the mismatch and break
--   it down". Reads product_database_compare_rows() (0538, what the Compare
--   tab shows) once, then counts:
--     rows 1-9     machines: on both sides, on one side only, with mismatches,
--                  and how many fields each mismatching machine differs on;
--     rows 100+    per field (100 apart): mismatches in all, then the SHAPE --
--                  only the Product Database has a value, only 3.0 has one,
--                  both have different values; for dates, which side is later
--                  and whether the gap is within a month; for the warranty
--                  fields, which kind of record 3.0 took it from;
--     rows 1300+   the commonest combinations of mismatched fields.
-- ===========================================================================
with c as materialized (select * from public.product_database_compare_rows()),
b as (select * from c where in_product_database and in_pd3),
m as (select * from b where coalesce(mismatch_count, 0) > 0),
f(fno, field) as (values (1,'party_name'),(2,'sold_through'),(3,'warranty_number'),(4,'warranty_start'),(5,'warranty_end'),
                         (6,'contract_number'),(7,'contract_type'),(8,'contract_start'),(9,'contract_end'),(10,'item_status'),(11,'pm_visits')),
v as (  -- one row per machine per mismatched field: both values as text, and as dates where they are dates
  select f.fno, f.field, m.v3_warranty_from,
         case f.field when 'party_name' then pd_party_name when 'sold_through' then pd_sold_through when 'warranty_number' then pd_warranty_number
              when 'warranty_start' then pd_warranty_start::text when 'warranty_end' then pd_warranty_end::text
              when 'contract_number' then pd_contract_number when 'contract_type' then pd_contract_type
              when 'contract_start' then pd_contract_start::text when 'contract_end' then pd_contract_end::text
              when 'item_status' then pd_item_status when 'pm_visits' then pd_pm_visits::text end as pdv,
         case f.field when 'party_name' then v3_party_name when 'sold_through' then v3_sold_through when 'warranty_number' then v3_warranty_number
              when 'warranty_start' then v3_warranty_start::text when 'warranty_end' then v3_warranty_end::text
              when 'contract_number' then v3_contract_number when 'contract_type' then v3_contract_type
              when 'contract_start' then v3_contract_start::text when 'contract_end' then v3_contract_end::text
              when 'item_status' then v3_item_status when 'pm_visits' then v3_pm_visits::text end as v3v,
         case f.field when 'warranty_start' then pd_warranty_start when 'warranty_end' then pd_warranty_end
              when 'contract_start' then pd_contract_start when 'contract_end' then pd_contract_end end as pdd,
         case f.field when 'warranty_start' then v3_warranty_start when 'warranty_end' then v3_warranty_end
              when 'contract_start' then v3_contract_start when 'contract_end' then v3_contract_end end as v3d
    from m join f on f.field = any(m.mismatches)),
s as (select *, nullif(btrim(coalesce(pdv, '')), '') is null as pd_blank, nullif(btrim(coalesce(v3v, '')), '') is null as v3_blank from v)
select row, what, n from (
  select 1 as row, 'Machines on either side' as what, count(*)::bigint as n from c
  union all select 2, '...on both (compared)', count(*) from b
  union all select 3, '...only in the Product Database', count(*) from c where in_product_database and not in_pd3
  union all select 4, '...only in 3.0', count(*) from c where in_pd3 and not in_product_database
  union all select 5, 'Compared machines with at least one mismatch', count(*) from m
  union all select 6, '...on exactly 1 field', count(*) from m where mismatch_count = 1
  union all select 7, '...on 2 fields', count(*) from m where mismatch_count = 2
  union all select 8, '...on 3-4 fields', count(*) from m where mismatch_count between 3 and 4
  union all select 9, '...on 5 or more', count(*) from m where mismatch_count >= 5
  -- per field
  union all select 100 * fno, upper(field) || ': mismatches', count(*) from s group by fno, field
  union all select 100 * fno + 1, upper(field) || ': only the Product Database has a value (3.0 blank)', count(*) from s where v3_blank and not pd_blank group by fno, field
  union all select 100 * fno + 2, upper(field) || ': only 3.0 has a value (Product Database blank)', count(*) from s where pd_blank and not v3_blank group by fno, field
  union all select 100 * fno + 3, upper(field) || ': both filled, different', count(*) from s where not pd_blank and not v3_blank group by fno, field
  union all select 100 * fno + 4, upper(field) || ': ...3.0 is LATER', count(*) from s where pdd is not null and v3d > pdd group by fno, field
  union all select 100 * fno + 5, upper(field) || ': ...3.0 is EARLIER', count(*) from s where pdd is not null and v3d < pdd group by fno, field
  union all select 100 * fno + 6, upper(field) || ': ...within 31 days of each other', count(*) from s where abs(v3d - pdd) <= 31 group by fno, field
  union all select 100 * fno + 7, upper(field) || ': ...exactly 1 day apart (end-date convention)', count(*) from s where abs(v3d - pdd) = 1 group by fno, field
  union all select 100 * fno + 10 + dense_rank() over (partition by fno order by split_part(coalesce(nullif(v3_warranty_from, ''), '(none)'), ' ', 1))::int,
         upper(field) || ': ...3.0 took the warranty from ' || split_part(coalesce(nullif(v3_warranty_from, ''), '(none)'), ' ', 1)
           || case when v3_warranty_from like 'Old installation%' then ' installation detail' when v3_warranty_from like 'Installation%' then ' call'
                   when v3_warranty_from like 'Warranty%' then ' sale' when v3_warranty_from like 'Additional%' then ' entry'
                   when v3_warranty_from like 'Ownership%' then ' transfer' else '' end, count(*)
    from s where field in ('warranty_number', 'warranty_start', 'warranty_end', 'pm_visits') group by fno, field, split_part(coalesce(nullif(v3_warranty_from, ''), '(none)'), ' ', 1),
           case when v3_warranty_from like 'Old installation%' then ' installation detail' when v3_warranty_from like 'Installation%' then ' call'
                   when v3_warranty_from like 'Warranty%' then ' sale' when v3_warranty_from like 'Additional%' then ' entry'
                   when v3_warranty_from like 'Ownership%' then ' transfer' else '' end
  -- commonest combinations
  union all select 1300 + row_number() over (order by count(*) desc, array_to_string(mismatches, ' + '))::int,
         'Combination: ' || array_to_string(mismatches, ' + '), count(*)
    from m group by mismatches
) x where row < 1316 order by row;
