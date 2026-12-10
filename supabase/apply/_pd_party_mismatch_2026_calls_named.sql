-- ===========================================================================
-- WHICH OF THE ANAVENT-118-LIKE MACHINES HAVE A CALL IN 2026? (READ-ONLY.)
--
--   SQL EDITOR ONLY. It prints machine, customer and UCN, so it must NOT be
--   run through the workflow, whose logs are public. The counts-only version
--   is _pd_party_without_sale_or_transfer.sql (rows 13-23).
--
--   One row per 2026 call (registered 1 Jan - 31 Dec 2026, not cancelled) on
--   a machine that has no warranty sale and no ownership transfer, and whose
--   Product Database party differs from the party on its latest contract
--   (group 1) or which is known only from an additional entry (group 2).
--   Machines matched by product name and serial, case and end spaces ignored.
-- ===========================================================================
with p as (
  select p.machine_key, p.item_name as product_name, p.serial_number, p.party_name,
         lower(btrim(coalesce(p.party_name, ''))) as party
    from public.products p),
has_sale as (
  select distinct lower(btrim(coalesce(i.product_name, ''))) || '|' || lower(btrim(coalesce(i.serial_number, ''))) as mk
    from public.sale_items i),
has_xf as (
  select distinct lower(btrim(coalesce(t.item_name, ''))) || '|' || lower(btrim(coalesce(t.serial_number, ''))) as mk
    from public.ownership_transfers t),
last_con as (
  select distinct on (mk) mk, party, party_shown, mc_number from (
    select lower(btrim(coalesce(ci.product_name, ''))) || '|' || lower(btrim(coalesce(ci.serial_number, ''))) as mk,
           lower(btrim(coalesce(nullif(btrim(coalesce(ci.party_name, '')), ''), ce.party_name, ''))) as party,
           coalesce(nullif(btrim(coalesce(ci.party_name, '')), ''), ce.party_name) as party_shown,
           ci.mc_number, coalesce(ci.entry_at, ce.entry_at) as ts, ci.id
      from public.contract_items ci left join public.contract_entries ce on ce.mc_number = ci.mc_number) c
   order by mk, ts desc nulls last, id desc),
ae as (
  select distinct on (machine_key) machine_key as mk, party_name as party_shown
    from public.product_additional_entries order by machine_key, id desc),
orphan as (
  select p.* from p
   where not exists (select 1 from has_sale s where s.mk = p.machine_key)
     and not exists (select 1 from has_xf x where x.mk = p.machine_key)),
g as (
  select 1 as grp, o.*, c.party_shown as record_party, c.mc_number as record_ref
    from orphan o join last_con c on c.mk = o.machine_key
   where c.party <> '' and c.party is distinct from o.party
  union all
  select 2, o.*, a.party_shown, 'additional entry'
    from orphan o join ae a on a.mk = o.machine_key
   where not exists (select 1 from last_con c where c.mk = o.machine_key))
select g.grp as "Group", g.product_name as "Product", g.serial_number as "Serial",
       k.ucn as "UCN", k.reg_date as "Registered", k.call_type as "Call type",
       k.status as "Call status", k.party_name as "Party on the call",
       g.party_name as "Party in Product Database",
       g.record_party as "Party on the contract / entry", g.record_ref as "Contract / entry"
  from g
  join public.calls k
    on lower(btrim(coalesce(k.product_name, ''))) || '|' || lower(btrim(coalesce(k.serial, ''))) = g.machine_key
 where k.reg_date >= date '2026-01-01' and k.reg_date < date '2027-01-01' and k.cancelled_at is null
 order by g.grp, g.product_name, g.serial_number, k.reg_date;
