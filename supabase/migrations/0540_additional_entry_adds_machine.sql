-- ===========================================================================
-- 0540 — AN ADDITIONAL ENTRY MARKED "ADD? = YES" ADDS ITS MACHINE TO THE
--        PRODUCT DATABASE.
--
--   The user, 2026-12-10: "If the Product is only Present in Additional Entry
--   - it should add to Product Database with the Information Present in
--   Additional Entry", and, asked about the AppSheet "Add?" column: "Only Yes
--   gets added".
--
-- Until now an additional entry only FILLED a machine the Product Database
-- already held (sync_product_machine() returns when there is no row), so a
-- machine known only from its additional entry was in 3.0 and not in the
-- Product Database. Now, when an entry whose Add? is "Yes" (or "Y") is saved
-- for a machine the Product Database lacks, the machine is inserted with the
-- entry's own details:
--   product, serial, party, warranty number / start / end, contract number /
--   type / start / end, and PM visits from the entry's "PM VISITS";
--   address, city, state and service engineer from the Party Master, as a
--   contract for an unknown machine already does (0330).
-- Then sync_product_machine() runs as before, so a sale or contract that
-- exists still decides and the entry fills only where they are silent.
--
-- Only INSERTS are gated by Add?. A machine the Product Database already
-- holds is filled as before whatever Add? says, and Add? = No / blank never
-- adds one. Nothing is ever deleted when Add? changes.
--
-- ONCE (one_time_fixes_done '0540_additional_entries_added'): every Add? = Yes
-- entry already loaded whose machine is missing is added now; the count goes
-- to the log, no names.
-- ===========================================================================

-- 0529 adds the column, in a module that runs after this one on a fresh build.
alter table public.product_additional_entries add column if not exists add_entry text;

-- "Add?" = Yes, however it was typed.
create or replace function public.additional_entry_adds(p_add text)
returns boolean language sql immutable set search_path = public as $$
  select lower(btrim(coalesce(p_add, ''))) in ('yes', 'y')
$$;

-- The entry's own "PM VISITS" (kept in extra by the upload), when it is a
-- whole number. Read here rather than through pd3_extra(), which 0529 creates
-- in a module that runs after this one.
create or replace function public.additional_entry_pm(p_extra jsonb)
returns integer language sql immutable set search_path = public as $$
  select case when btrim(x.value) ~ '^\d+$' then btrim(x.value)::integer end
    from jsonb_each_text(coalesce(p_extra, '{}'::jsonb)) x
   where lower(btrim(x.key)) = 'pm visits'
   limit 1
$$;

-- Insert ONE machine from its additional entry, if the Product Database lacks it.
create or replace function public.product_from_additional_entry(p_id bigint)
returns boolean language plpgsql security definer set search_path = public as $$
declare e record; pm record; v_party text; n integer;
begin
  select * into e from public.product_additional_entries where id = p_id;
  if not found or not public.additional_entry_adds(e.add_entry)
     or btrim(coalesce(e.item_name, '')) = '' or btrim(coalesce(e.serial_number, '')) = '' then
    return false;
  end if;
  if exists (select 1 from public.products p
              where p.machine_key = lower(btrim(e.item_name)) || '|' || lower(btrim(e.serial_number))) then
    return false;
  end if;

  v_party := btrim(coalesce(e.party_name, ''));
  select nullif(btrim(x.address), '') as address, nullif(btrim(x.city), '') as city,
         nullif(btrim(x.state), '') as state, nullif(btrim(x.service_engineer), '') as engineer
    into pm from public.parties x where x.name_key = lower(v_party) limit 1;

  insert into public.products (item_name, serial_number, party_name,
                               warranty_number, warranty_start, warranty_end,
                               contract_number, contract_type, contract_start, contract_end,
                               pm_visits, address, city, state, service_engineer)
  values (btrim(e.item_name), btrim(e.serial_number), v_party,
          coalesce(btrim(e.warranty_number), ''), e.warranty_start, e.warranty_end,
          coalesce(btrim(e.contract_number), ''), coalesce(btrim(e.contract_type), ''),
          e.contract_start, e.contract_end,
          public.additional_entry_pm(e.extra),
          coalesce(pm.address, ''), coalesce(pm.city, ''), coalesce(pm.state, ''), coalesce(pm.engineer, ''))
  on conflict (machine_key) do nothing;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke execute on function public.product_from_additional_entry(bigint) from public, anon, authenticated;

create or replace function public.product_additional_entry_apply()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- 0540: a machine known only from this entry is added first, when Add? = Yes.
  perform public.product_from_additional_entry(new.id);
  perform public.sync_product_machine(new.item_name, new.serial_number);
  return null;
end $$;

-- ---- the ones already loaded ------------------------------------------------
do $$
declare r record; n integer := 0;
begin
  if exists (select 1 from public.one_time_fixes_done where name = '0540_additional_entries_added') then
    return;
  end if;
  for r in select e.id, e.item_name, e.serial_number
             from public.product_additional_entries e
            where public.additional_entry_adds(e.add_entry)
              and not exists (select 1 from public.products p
                               where p.machine_key = lower(btrim(coalesce(e.item_name, ''))) || '|'
                                                     || lower(btrim(coalesce(e.serial_number, ''))))
            order by e.id loop
    if public.product_from_additional_entry(r.id) then
      n := n + 1;
      perform public.sync_product_machine(r.item_name, r.serial_number);
    end if;
  end loop;
  insert into public.one_time_fixes_done (name, detail)
  values ('0540_additional_entries_added',
          format('%s machine(s) known only from an Add? = Yes additional entry added to the Product Database', n));
  raise notice '0540: % machine(s) known only from an Add? = Yes additional entry added to the Product Database', n;
end $$;
