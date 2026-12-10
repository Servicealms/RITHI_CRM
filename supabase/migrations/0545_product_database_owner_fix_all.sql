-- ===========================================================================
-- 0545 — EVERY MACHINE IN THE PRODUCT DATABASE GIVEN ITS OWNER BY 0544'S RULE.
--
--   The user, 2026-12-10: "apply this to Product Database and Fix it" -- asked,
--   "Fix all now, logged + undo".
--
-- Once (one_time_fixes_done '0545_product_database_owner_fix_all'): every
-- machine whose stored party differs (case and end spaces ignored) from what
-- machine_owner_details() now answers -- the latest warranty sale, contract or
-- ownership transfer -- is re-written THROUGH the products trigger (0457), so
-- the party, and where it changes the address, city, state and Service
-- Engineer, are the trigger's. Machines no record names keep their party.
-- A party that differs only in case or spacing is left for the next save, as
-- before.
--
-- Every changed value is logged in product_database_fixes under batch
-- 00000000-0000-0000-0000-000000000545, so
--   select public.product_database_undo_take('00000000-0000-0000-0000-000000000545');
-- puts the old values back (only where a row still holds what this wrote; a
-- later save re-applies the rule).
-- ===========================================================================
do $$
declare n integer;
begin
  if exists (select 1 from public.one_time_fixes_done where name = '0545_product_database_owner_fix_all') then
    return;
  end if;

  create temp table pd_owner_fix on commit drop as
  select p.id, p.party_name, p.address, p.city, p.state, p.service_engineer, o.party as new_party
    from public.products p
   cross join lateral public.machine_owner_details(p.item_name, p.serial_number) o
   where btrim(coalesce(o.party, '')) <> ''
     and lower(btrim(coalesce(p.party_name, ''))) is distinct from lower(btrim(o.party));

  update public.products p set party_name = f.new_party
    from pd_owner_fix f where p.id = f.id;
  get diagnostics n = row_count;

  insert into public.product_database_fixes (batch, product_id, field, before, after)
  select '00000000-0000-0000-0000-000000000545'::uuid, f.id, x.field, x.bef, x.aft
    from pd_owner_fix f join public.products p on p.id = f.id
   cross join lateral (values ('party_name', f.party_name, p.party_name),
                              ('address', f.address, p.address),
                              ('city', f.city, p.city),
                              ('state', f.state, p.state),
                              ('service_engineer', f.service_engineer, p.service_engineer)) x(field, bef, aft)
   where x.bef is distinct from x.aft;

  insert into public.one_time_fixes_done (name, detail)
  values ('0545_product_database_owner_fix_all',
          format('%s machine(s) given the party of their latest warranty sale, contract or ownership transfer', n));
  raise notice '0545: % machine(s) given the party of their latest warranty sale, contract or ownership transfer', n;
end $$;
