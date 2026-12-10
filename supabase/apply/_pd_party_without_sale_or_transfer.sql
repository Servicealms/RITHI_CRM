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
-- Group 1: the ANAVENT 118 case. Group 2: additional entry only, which 3.0 gives no owner.
g1 as (select o.machine_key as mk, o.party as pd_party, c.party as rec_party
         from orphan o join last_con c on c.mk = o.machine_key
        where c.party <> '' and c.party is distinct from o.party),
g2 as (select o.machine_key as mk, o.party as pd_party, a.party as rec_party
         from orphan o join ae a on a.mk = o.machine_key
        where not exists (select 1 from last_con c where c.mk = o.machine_key)),
-- Each machine's latest call registered in 2026 (any register; cancelled left out).
call26 as (
  select distinct on (mk) mk, party, n from (
    select lower(btrim(coalesce(k.product_name, ''))) || '|' || lower(btrim(coalesce(k.serial, ''))) as mk,
           lower(btrim(coalesce(k.party_name, ''))) as party, k.reg_date, k.id,
           count(*) over (partition by lower(btrim(coalesce(k.product_name, ''))) || '|' || lower(btrim(coalesce(k.serial, '')))) as n
      from public.calls k
     where k.reg_date >= date '2026-01-01' and k.reg_date < date '2027-01-01' and k.cancelled_at is null) x
   order by mk, reg_date desc nulls last, id desc),
gc as (
  select g, count(*) as machines,
         count(c.mk) as with_call,
         coalesce(sum(c.n), 0) as calls,
         count(*) filter (where c.mk is not null and c.party = g.rec_party) as call_names_record,
         count(*) filter (where c.mk is not null and c.party = g.pd_party) as call_names_pd,
         count(*) filter (where c.mk is not null and c.party is distinct from g.rec_party and c.party is distinct from g.pd_party) as call_names_other
    from (select 1 as g, * from g1 union all select 2, * from g2) g
    left join call26 c on c.mk = g.mk
   group by g),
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
  (12, '   ...on machines that also mismatch on Party', con_mm_with_party),
  (13, 'Group 1 (row 4): machines', coalesce((select machines from gc where g = 1), 0)),
  (14, '   ...with a call registered in 2026', coalesce((select with_call from gc where g = 1), 0)),
  (15, '   ...2026 calls on them in all', coalesce((select calls from gc where g = 1), 0)),
  (16, '   ...latest 2026 call names the CONTRACT''s party', coalesce((select call_names_record from gc where g = 1), 0)),
  (17, '   ...latest 2026 call names the PRODUCT DATABASE''s party', coalesce((select call_names_pd from gc where g = 1), 0)),
  (18, '   ...latest 2026 call names neither', coalesce((select call_names_other from gc where g = 1), 0)),
  (19, 'Group 2 (row 6, additional entry only): machines', coalesce((select machines from gc where g = 2), 0)),
  (20, '   ...with a call registered in 2026', coalesce((select with_call from gc where g = 2), 0)),
  (21, '   ...2026 calls on them in all', coalesce((select calls from gc where g = 2), 0)),
  (22, '   ...latest 2026 call names the ENTRY''s (= Product Database''s) party', coalesce((select call_names_record from gc where g = 2), 0)),
  (23, '   ...latest 2026 call names neither', coalesce((select call_names_other from gc where g = 2), 0))
) v(row, what, n)
order by v.row;
