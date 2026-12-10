-- ===========================================================================
-- 0543 — A SOLVED CALL NEVER DECIDES THE OWNER.
--
--   The user, 2026-12-10, after 0542: "Solved Calls is only applicable for
--   Warranty Start Date. Not the Owner or the Warranty or Contract No".
--
-- 0542 took the party of the latest warranty sale, contract, transfer OR
-- SOLVED INSTALLATION. The installation is dropped: the owner comes from the
-- latest warranty sale, contract or ownership transfer only -- the same three
-- 3.0 reads (0529 owner_ev). Ties on the same day and time: transfer, then
-- sale, then contract.
--
-- The run is repeated ONCE (one_time_fixes_done '0543_party_not_from_installations')
-- under batch 00000000-0000-0000-0000-000000000543. A machine 0542 gave an
-- installation's party again disagrees with its latest contract, so it is in
-- group 1 again and is corrected here; the rest already agree and are left.
-- product_database_undo_take() reverses either batch.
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
     where m.kind in ('Warranty sale', 'Contract', 'Ownership transfer')
       and m.party is not null
     order by m.day desc nulls last, m.at desc nulls last,
              case m.kind when 'Ownership transfer' then 1 when 'Warranty sale' then 2 else 3 end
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
  if exists (select 1 from public.one_time_fixes_done where name = '0543_party_not_from_installations') then
    return;
  end if;
  n := public.product_database_party_from_records('00000000-0000-0000-0000-000000000543');
  insert into public.one_time_fixes_done (name, detail)
  values ('0543_party_not_from_installations',
          format('%s machine(s) given an installation''s party by 0542 now carry their latest contract''s', n));
  raise notice '0543: % machine(s) re-decided without solved installations', n;
end $$;
