-- ===========================================================================
-- 0542 — GROUP 1: TAKE THE PARTY FROM THE LATEST RECORD OF THE MACHINE.
--
--   The user, 2026-12-10, on the machines like ANAVENT 118 (no warranty sale,
--   no ownership transfer, and the latest contract names a different party
--   from the Product Database's imported one): "Merge all Records - Warranty,
--   Contract, Ownership, Solved Calls -- And sort it by latest and update it
--   from there". Asked about the one such machine whose 2026 call names the
--   Product Database's party: "Include it".
--
-- product_database_party_from_records(batch): for every machine in GROUP 1 --
--   no sale_items line, no ownership_transfers row (matched as
--   products.machine_key is), and the latest contract line names a party
--   (line's own, else its entry's) that differs from products.party_name --
--   reads product_machine_records() and takes the party of the LATEST record
--   among warranty sales, contracts, ownership transfers and solved
--   installations (RITHI's and the old AppSheet ones), dated as 3.0 dates
--   them: by day, then time, newest first. Additional entries are not read
--   (not in the user's list). A record with no party is skipped.
--   Where the party changes, address, city, state and service engineer come
--   from that party's Party Master entry where it has them, as
--   products_party_follows_owner() does for a transferee (0457).
--
-- WHY IT STAYS: that trigger leaves the party alone when there is no sale and
-- no transfer, so nothing re-decides it on the next save.
--
-- Every change is written to product_database_fixes under ONE fixed batch,
-- 00000000-0000-0000-0000-000000000542, one row per field, so
--   select public.product_database_undo_take('00000000-0000-0000-0000-000000000542');
-- puts the old values back (only where the row still holds what this wrote).
-- Runs ONCE on apply (one_time_fixes_done '0542_party_from_latest_record').
-- Not callable from the API.
-- ===========================================================================

create or replace function public.product_database_party_from_records(p_batch uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  r record; latest text; pm record; n integer := 0;
  na text; nc text; ns text; ne text;
begin
  for r in
    with has_sale as (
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
       order by mk, ts desc nulls last, id desc)
    select p.id, p.item_name, p.serial_number, p.party_name, p.address, p.city, p.state, p.service_engineer
      from public.products p join last_con c on c.mk = p.machine_key
     where c.party <> '' and c.party is distinct from lower(btrim(coalesce(p.party_name, '')))
       and not exists (select 1 from has_sale s where s.mk = p.machine_key)
       and not exists (select 1 from has_xf x where x.mk = p.machine_key)
     order by p.id
  loop
    select m.party into latest
      from public.product_machine_records(r.item_name, r.serial_number) m
     where m.kind in ('Warranty sale', 'Contract', 'Ownership transfer', 'Installation', 'Old installation')
       and m.party is not null
     order by m.day desc nulls last, m.at desc nulls last,
              case m.kind when 'Ownership transfer' then 1 when 'Warranty sale' then 2 when 'Contract' then 3 else 4 end
     limit 1;
    continue when latest is null or lower(btrim(latest)) = lower(btrim(coalesce(r.party_name, '')));

    select x.address, x.city, x.state, x.service_engineer into pm
      from public.parties x where x.name_key = lower(btrim(latest)) limit 1;
    na := coalesce(nullif(btrim(pm.address), ''), r.address);
    nc := coalesce(nullif(btrim(pm.city), ''), r.city);
    ns := coalesce(nullif(btrim(pm.state), ''), r.state);
    ne := coalesce(nullif(btrim(pm.service_engineer), ''), r.service_engineer);

    update public.products
       set party_name = btrim(latest), address = na, city = nc, state = ns, service_engineer = ne
     where id = r.id;

    insert into public.product_database_fixes (batch, product_id, field, before, after)
    select p_batch, r.id, f.field, f.bef, f.aft
      from (values ('party_name', r.party_name, btrim(latest)),
                   ('address', r.address, na), ('city', r.city, nc),
                   ('state', r.state, ns), ('service_engineer', r.service_engineer, ne)) f(field, bef, aft)
     where f.bef is distinct from f.aft;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.product_database_party_from_records(uuid) from public, anon, authenticated;

do $$
declare n integer;
begin
  if exists (select 1 from public.one_time_fixes_done where name = '0542_party_from_latest_record') then
    return;
  end if;
  n := public.product_database_party_from_records('00000000-0000-0000-0000-000000000542');
  insert into public.one_time_fixes_done (name, detail)
  values ('0542_party_from_latest_record',
          format('%s machine(s) with no sale and no transfer now carry the party of their latest record', n));
  raise notice '0542: % machine(s) with no sale and no transfer now carry the party of their latest record', n;
end $$;
