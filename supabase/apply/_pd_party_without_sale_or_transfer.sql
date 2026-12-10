-- ===========================================================================
-- HOW MANY PRODUCT DATABASE MACHINES KEEP AN IMPORTED PARTY BECAUSE NO SALE
-- OR TRANSFER NAMES THEM? (READ-ONLY, COUNTS ONLY — NO NAMES.)
--
--   The user, 2026-12-10, looking at ANAVENT 118: the Product Database said
--   ARUN NURSING HOME (imported, named by no record) while its only records,
--   an additional entry and contract MC78, both say APOLLO HOSPITALS. The
--   Product Database takes the owner only from a warranty sale or an
--   ownership transfer, and shows a contract only when it names that owner,
--   so the contract vanished with the party.
--
-- Machines are matched the Product Database's way (name and serial, case and
-- spaces ignored). Safe to run through the workflow: it prints counts only.
-- ===========================================================================
with p as (
  select p.id, p.machine_key, lower(btrim(coalesce(p.party_name, ''))) as party
    from public.products p),
has_sale as (
  select distinct lower(btrim(coalesce(i.product_name, ''))) || '|' || lower(btrim(coalesce(i.serial_number, ''))) as mk
    from public.sale_items i),
has_xf as (
  select distinct lower(btrim(coalesce(t.item_name, ''))) || '|' || lower(btrim(coalesce(t.serial_number, ''))) as mk
    from public.ownership_transfers t),
last_con as (
  select distinct on (mk) mk, party from (
    select lower(btrim(coalesce(ci.product_name, ''))) || '|' || lower(btrim(coalesce(ci.serial_number, ''))) as mk,
           lower(btrim(coalesce(nullif(btrim(coalesce(ci.party_name, '')), ''), ce.party_name, ''))) as party,
           coalesce(ci.entry_at, ce.entry_at) as ts, ci.id
      from public.contract_items ci left join public.contract_entries ce on ce.mc_number = ci.mc_number) c
   order by mk, ts desc nulls last, id desc),
ae as (
  select distinct on (machine_key) machine_key as mk, lower(btrim(coalesce(party_name, ''))) as party
    from public.product_additional_entries order by machine_key, id desc),
orphan as (   -- no sale, no transfer: the Product Database never re-decides the party
  select p.* from p
   where not exists (select 1 from has_sale s where s.mk = p.machine_key)
     and not exists (select 1 from has_xf x where x.mk = p.machine_key)),
cmp as (select * from public.product_database_compare_rows()),
n as (
  select
    (select count(*) from p) as total,
    (select count(*) from orphan) as orphan,
    (select count(*) from orphan o join last_con c on c.mk = o.machine_key) as orphan_con,
    (select count(*) from orphan o join last_con c on c.mk = o.machine_key
      where c.party <> '' and c.party is distinct from o.party) as orphan_con_differs,
    (select count(*) from orphan o join last_con c on c.mk = o.machine_key
      where c.party <> '' and o.party = '') as orphan_con_pd_blank,
    (select count(*) from orphan o join ae a on a.mk = o.machine_key
      where not exists (select 1 from last_con c where c.mk = o.machine_key)) as orphan_ae_only,
    (select count(*) from orphan o join ae a on a.mk = o.machine_key
      where not exists (select 1 from last_con c where c.mk = o.machine_key)
        and a.party <> '' and a.party is distinct from o.party) as orphan_ae_differs,
    (select count(*) from orphan o
      where not exists (select 1 from last_con c where c.mk = o.machine_key)
        and not exists (select 1 from ae a where a.mk = o.machine_key)) as orphan_no_record,
    (select count(*) from cmp where party_name_differs) as party_mm,
    (select count(*) from cmp r join orphan o on o.id = r.pd_id where r.party_name_differs) as party_mm_orphan,
    (select count(*) from cmp where contract_number_differs) as con_mm,
    (select count(*) from cmp where contract_number_differs and party_name_differs) as con_mm_with_party)
select v.row, v.what, v.n from n, lateral (values
  (1,  'Machines in the Product Database', total),
  (2,  '...with NO warranty sale and NO ownership transfer (party never re-decided)', orphan),
  (3,  '   ...of which have a contract', orphan_con),
  (4,  '      ...whose latest contract names a DIFFERENT party (the ANAVENT 118 case)', orphan_con_differs),
  (5,  '      ...whose own party is BLANK while the contract names one', orphan_con_pd_blank),
  (6,  '   ...with an additional entry but no contract', orphan_ae_only),
  (7,  '      ...whose additional entry names a DIFFERENT party', orphan_ae_differs),
  (8,  '   ...with no contract and no additional entry either (nothing to follow)', orphan_no_record),
  (9,  'Compare tab: Party mismatches in all', party_mm),
  (10, '   ...on machines with no sale and no transfer', party_mm_orphan),
  (11, 'Compare tab: Contract mismatches in all', con_mm),
  (12, '   ...on machines that also mismatch on Party', con_mm_with_party)
) v(row, what, n)
order by v.row;
