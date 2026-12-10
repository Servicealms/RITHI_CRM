-- ===========================================================================
-- CUSTOMER NAMES WITH EXTRA SPACING INSIDE THEM (READ-ONLY, COUNTS ONLY --
-- NO NAMES; safe to run through the workflow).
--
--   The user, 2026-12-10: "Spacing inside the name - Fix this first".
--
-- "Extra spacing" = anything that collapsing every run of spaces, tabs,
-- line breaks and non-breaking spaces to ONE space (and trimming the ends)
-- would change, e.g. "APOLLO  HOSPITALS" or "APOLLO<tab>HOSPITALS". Such a
-- name does not match the same customer spelled with one space: the Party
-- Master lookup (address, city, engineer), the Product Database's contract
-- (its view joins the contract on the customer) and every comparison miss.
--
-- Rows 1-12: per register, how many names have it. Rows 20-22: what it
-- costs -- names that would match a Party Master entry only once collapsed,
-- and Product Database machines whose contract is hidden only by spacing.
-- ===========================================================================
with nm as (
  select 'products' as t, party_name as v from public.products
  union all select 'parties (Party Master)', party_name from public.parties
  union all select 'sale_entries', party_name from public.sale_entries
  union all select 'contract_entries', party_name from public.contract_entries
  union all select 'contract_items', party_name from public.contract_items
  union all select 'ownership_transfers (to)', to_party from public.ownership_transfers
  union all select 'ownership_transfers (from)', from_party from public.ownership_transfers
  union all select 'product_additional_entries', party_name from public.product_additional_entries
  union all select 'field_calls', party_name from public.field_calls
  union all select 'installation_calls', party_name from public.installation_calls
  union all select 'pm_calls', party_name from public.pm_calls
  union all select 'call_requests', party_name from public.call_requests),
f as (
  select t, v, regexp_replace(btrim(replace(coalesce(v, ''), chr(160), ' ')), '[[:space:]]+', ' ', 'g') as c
    from nm),
per as (
  select t, count(*) filter (where c <> btrim(coalesce(v, ''))) as n,
         count(*) filter (where c <> btrim(coalesce(v, '')) and coalesce(v, '') ~ '[\t\r\n]') as tabs,
         count(*) filter (where c <> btrim(coalesce(v, '')) and position(chr(160) in coalesce(v, '')) > 0) as nbsp
    from f group by t),
pm as (select lower(party_name) as k, lower(regexp_replace(btrim(replace(party_name, chr(160), ' ')), '[[:space:]]+', ' ', 'g')) as kc from public.parties),
miss as (
  select count(distinct lower(f.v)) as n from f
   where f.t <> 'parties (Party Master)' and f.c <> btrim(coalesce(f.v, ''))
     and not exists (select 1 from pm where pm.k = lower(btrim(f.v)))
     and exists (select 1 from pm where pm.kc = lower(f.c))),
hidden as (
  select count(distinct p.id) as n
    from public.products p
    join public.contract_items ci
      on lower(btrim(coalesce(ci.product_name, ''))) = lower(btrim(coalesce(p.item_name, '')))
     and lower(btrim(coalesce(ci.serial_number, ''))) = lower(btrim(coalesce(p.serial_number, '')))
    left join public.contract_entries ce on ce.mc_number = ci.mc_number
   where lower(btrim(coalesce(nullif(btrim(coalesce(ci.party_name, '')), ''), ce.party_name, ''))) <> lower(btrim(coalesce(p.party_name, '')))
     and lower(regexp_replace(btrim(replace(coalesce(nullif(btrim(coalesce(ci.party_name, '')), ''), ce.party_name, ''), chr(160), ' ')), '[[:space:]]+', ' ', 'g'))
       = lower(regexp_replace(btrim(replace(coalesce(p.party_name, ''), chr(160), ' ')), '[[:space:]]+', ' ', 'g')))
select row, what, n from (
  select row_number() over (order by t)::int as row, t || ': names with extra spacing inside' as what, n::bigint as n from per
  union all select 13, 'all registers above: with a tab or line break', sum(tabs)::bigint from per
  union all select 14, 'all registers above: with a non-breaking space', sum(nbsp)::bigint from per
  union all select 20, 'distinct names that match a Party Master entry ONLY once spacing is collapsed', (select n from miss)
  union all select 21, 'Product Database machines whose contract is hidden only by spacing', (select n from hidden)
  union all select 22, 'Party mismatches (Compare tab) that disappear once spacing is collapsed',
    (select count(*) from public.product_database_compare_rows() r
      where r.party_name_differs
        and lower(regexp_replace(btrim(replace(coalesce(r.pd_party_name, ''), chr(160), ' ')), '[[:space:]]+', ' ', 'g'))
          = lower(regexp_replace(btrim(replace(coalesce(r.v3_party_name, ''), chr(160), ' ')), '[[:space:]]+', ' ', 'g')))
) x order by row;
