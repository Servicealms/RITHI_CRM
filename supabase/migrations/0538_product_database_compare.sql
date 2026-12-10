-- ===========================================================================
-- 0538 — PRODUCT DATABASE AGAINST PRODUCT DATABASE 3.0, MACHINE BY MACHINE.
--
--   The user, 2026-12-10: "Now, prepare a Comparison with Product Database
--   and Product Database 3.0 and Highlight Mismatch. in a Separate Table or
--   Report."
--
-- One row per machine either of them lists, matched on the machine (model +
-- serial, machine_key(): punctuation and case do not split a machine), with
-- BOTH values of every field that decides something and a flag where they
-- differ:
--   party, sold through, warranty number / start / end, contract number /
--   type / start / end, today's item status, PM visits.
-- Text compares trimmed and case-blind, so "Apollo " and "APOLLO" are not a
-- mismatch; dates and numbers compare exactly, a blank against a value IS one.
-- A machine only one of them lists says so (in_product_database / in_pd3) and
-- has no per-field flags: there is nothing to compare it with.
--
-- The Product Database side is public.product_database -- the view its own
-- screen reads, with today's item status -- so the comparison is of what the
-- two screens SHOW. Read as the caller (security_invoker), so each side's own
-- row-level security applies: nobody sees a machine here they could not open
-- on either screen.
-- ===========================================================================

-- A FUNCTION UNDER THE VIEW, NOT A VIEW OVER product_database: the
-- product_database_2 bundle drops and re-creates product_database, and a view
-- reading it would make that bundle fail ("other objects depend on it"). A
-- SQL function's body records no such dependency. It runs as its CALLER, so
-- both sides' row-level security still applies.
create or replace function public.product_database_compare_rows()
returns table (machine_key text, pd_id bigint, product_name text, serial_number text, in_product_database boolean, in_pd3 boolean, pd_party_name text, v3_party_name text, party_name_differs boolean, pd_sold_through text, v3_sold_through text, sold_through_differs boolean, pd_warranty_number text, v3_warranty_number text, warranty_number_differs boolean, pd_warranty_start date, v3_warranty_start date, warranty_start_differs boolean, pd_warranty_end date, v3_warranty_end date, warranty_end_differs boolean, pd_contract_number text, v3_contract_number text, contract_number_differs boolean, pd_contract_type text, v3_contract_type text, contract_type_differs boolean, pd_contract_start date, v3_contract_start date, contract_start_differs boolean, pd_contract_end date, v3_contract_end date, contract_end_differs boolean, pd_item_status text, v3_item_status text, item_status_differs boolean, pd_pm_visits integer, v3_pm_visits integer, pm_visits_differs boolean, mismatches text[], mismatch_count integer, v3_owner_from text, v3_warranty_from text)
language sql stable set search_path = public as $$
select
  coalesce(v.machine_key, public.machine_key(p.item_name, p.serial_number)) as machine_key,
  p.id                                         as pd_id,
  coalesce(v.product_name, p.item_name)        as product_name,
  coalesce(v.serial_number, p.serial_number)   as serial_number,
  p.id is not null                             as in_product_database,
  v.machine_key is not null                    as in_pd3,
  p.party_name as pd_party_name, v.party_name as v3_party_name,
  (p.id is not null and v.machine_key is not null and lower(btrim(coalesce(p.party_name, ''))) <> lower(btrim(coalesce(v.party_name, '')))) as party_name_differs,
  p.sold_through as pd_sold_through, v.sold_through as v3_sold_through,
  (p.id is not null and v.machine_key is not null and lower(btrim(coalesce(p.sold_through, ''))) <> lower(btrim(coalesce(v.sold_through, '')))) as sold_through_differs,
  p.warranty_number as pd_warranty_number, v.warranty_number as v3_warranty_number,
  (p.id is not null and v.machine_key is not null and lower(btrim(coalesce(p.warranty_number, ''))) <> lower(btrim(coalesce(v.warranty_number, '')))) as warranty_number_differs,
  p.warranty_start as pd_warranty_start, v.warranty_start as v3_warranty_start,
  (p.id is not null and v.machine_key is not null and p.warranty_start is distinct from v.warranty_start) as warranty_start_differs,
  p.warranty_end as pd_warranty_end, v.warranty_end as v3_warranty_end,
  (p.id is not null and v.machine_key is not null and p.warranty_end is distinct from v.warranty_end) as warranty_end_differs,
  p.contract_number as pd_contract_number, v.contract_number as v3_contract_number,
  (p.id is not null and v.machine_key is not null and lower(btrim(coalesce(p.contract_number, ''))) <> lower(btrim(coalesce(v.contract_number, '')))) as contract_number_differs,
  p.contract_type as pd_contract_type, v.contract_type as v3_contract_type,
  (p.id is not null and v.machine_key is not null and lower(btrim(coalesce(p.contract_type, ''))) <> lower(btrim(coalesce(v.contract_type, '')))) as contract_type_differs,
  p.contract_start as pd_contract_start, v.contract_start as v3_contract_start,
  (p.id is not null and v.machine_key is not null and p.contract_start is distinct from v.contract_start) as contract_start_differs,
  p.contract_end as pd_contract_end, v.contract_end as v3_contract_end,
  (p.id is not null and v.machine_key is not null and p.contract_end is distinct from v.contract_end) as contract_end_differs,
  p.item_status as pd_item_status, v.item_status as v3_item_status,
  (p.id is not null and v.machine_key is not null and lower(btrim(coalesce(p.item_status, ''))) <> lower(btrim(coalesce(v.item_status, '')))) as item_status_differs,
  p.pm_visits as pd_pm_visits, v.pm_visits as v3_pm_visits,
  (p.id is not null and v.machine_key is not null and p.pm_visits is distinct from v.pm_visits) as pm_visits_differs,
  case when p.id is null or v.machine_key is null then null else array_remove(array[
    case when lower(btrim(coalesce(p.party_name, ''))) <> lower(btrim(coalesce(v.party_name, ''))) then 'party_name' end,
    case when lower(btrim(coalesce(p.sold_through, ''))) <> lower(btrim(coalesce(v.sold_through, ''))) then 'sold_through' end,
    case when lower(btrim(coalesce(p.warranty_number, ''))) <> lower(btrim(coalesce(v.warranty_number, ''))) then 'warranty_number' end,
    case when p.warranty_start is distinct from v.warranty_start then 'warranty_start' end,
    case when p.warranty_end is distinct from v.warranty_end then 'warranty_end' end,
    case when lower(btrim(coalesce(p.contract_number, ''))) <> lower(btrim(coalesce(v.contract_number, ''))) then 'contract_number' end,
    case when lower(btrim(coalesce(p.contract_type, ''))) <> lower(btrim(coalesce(v.contract_type, ''))) then 'contract_type' end,
    case when p.contract_start is distinct from v.contract_start then 'contract_start' end,
    case when p.contract_end is distinct from v.contract_end then 'contract_end' end,
    case when lower(btrim(coalesce(p.item_status, ''))) <> lower(btrim(coalesce(v.item_status, ''))) then 'item_status' end,
    case when p.pm_visits is distinct from v.pm_visits then 'pm_visits' end
  ], null) end                                 as mismatches,
  case when p.id is null or v.machine_key is null then null else cardinality(array_remove(array[
    case when lower(btrim(coalesce(p.party_name, ''))) <> lower(btrim(coalesce(v.party_name, ''))) then 'party_name' end,
    case when lower(btrim(coalesce(p.sold_through, ''))) <> lower(btrim(coalesce(v.sold_through, ''))) then 'sold_through' end,
    case when lower(btrim(coalesce(p.warranty_number, ''))) <> lower(btrim(coalesce(v.warranty_number, ''))) then 'warranty_number' end,
    case when p.warranty_start is distinct from v.warranty_start then 'warranty_start' end,
    case when p.warranty_end is distinct from v.warranty_end then 'warranty_end' end,
    case when lower(btrim(coalesce(p.contract_number, ''))) <> lower(btrim(coalesce(v.contract_number, ''))) then 'contract_number' end,
    case when lower(btrim(coalesce(p.contract_type, ''))) <> lower(btrim(coalesce(v.contract_type, ''))) then 'contract_type' end,
    case when p.contract_start is distinct from v.contract_start then 'contract_start' end,
    case when p.contract_end is distinct from v.contract_end then 'contract_end' end,
    case when lower(btrim(coalesce(p.item_status, ''))) <> lower(btrim(coalesce(v.item_status, ''))) then 'item_status' end,
    case when p.pm_visits is distinct from v.pm_visits then 'pm_visits' end
  ], null)) end                                as mismatch_count,
  v.owner_from                                 as v3_owner_from,
  v.warranty_from                              as v3_warranty_from
from public.product_database p
full join public.product_database_v3 v
  on v.machine_key = public.machine_key(p.item_name, p.serial_number)
$$;
revoke execute on function public.product_database_compare_rows() from public, anon;
grant execute on function public.product_database_compare_rows() to authenticated;

drop view if exists public.product_database_compare;
create view public.product_database_compare with (security_invoker = on) as
select * from public.product_database_compare_rows();

grant select on public.product_database_compare to authenticated;
