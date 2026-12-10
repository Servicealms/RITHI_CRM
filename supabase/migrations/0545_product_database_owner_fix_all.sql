-- ===========================================================================
-- 0545 — EVERY MACHINE IN THE PRODUCT DATABASE GIVEN ITS OWNER BY 0544'S RULE.
--
--   The user, 2026-12-10: "apply this to Product Database and Fix it" -- asked,
--   "Fix all now, logged + undo".
--
-- Once (one_time_fixes_done '0545_product_database_owner_fix_all'): every
-- machine whose stored party differs (case and end spaces ignored) from what
-- machine_owner_details() now answers -- the latest warranty sale, contract or
-- ownership transfer -- is given that party and that owner's address, city,
-- state and Service Engineer (the sale entry's while it is the buyer, else the
-- Party Master's; a blank keeps the old value), as the products trigger (0457)
-- gives them on a save. Machines no record names keep their party.
-- A party that differs only in case or spacing is left for the next save, as
-- before.
--
-- Every changed value is logged in product_database_fixes under batch
-- 00000000-0000-0000-0000-000000000545, before and after.
-- NO UNDO: while 0544's rule stands, a machine's party is its latest record's
-- on every save, so writing an old party back (product_database_undo_take)
-- is overridden at once, details included. The old values are kept in the log
-- and in the note below; changing an owner means changing its records.
--
-- AND EACH CHANGED MACHINE SAYS SO ON SCREEN (the user: "Make a Note that it
-- was Corrected and Retain the Details of Correction in one Column"):
-- products.correction_note (0546) gets the date, every value before -> after
-- and the record that decided it. The 54 machines 0542 corrected earlier the
-- same day get the same note from that run's log, so every owner correction
-- of 2026-12-10 is visible. A note already there is added to, never replaced.
-- ===========================================================================

-- 0546 adds it in an earlier module; repeated so this file stands alone.
alter table public.products add column if not exists correction_note text not null default '';

-- The note for one logged batch: one line per machine.
create or replace function public.product_correction_note_from_log(p_batch uuid, p_title text)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with ch as (
    select x.product_id,
           string_agg(
             case x.field when 'party_name' then 'Party' when 'address' then 'Address'
                          when 'city' then 'City' when 'state' then 'State'
                          when 'service_engineer' then 'Service Engineer' else x.field end
             || ' ' || coalesce(nullif(btrim(x.before), ''), '(blank)')
             || ' -> ' || coalesce(nullif(btrim(x.after), ''), '(blank)'),
             '; ' order by case x.field when 'party_name' then 1 when 'address' then 2 when 'city' then 3
                                        when 'state' then 4 when 'service_engineer' then 5 else 6 end) as what,
           max(x.fixed_at) as at
      from public.product_database_fixes x
     where x.batch = p_batch and x.undone_at is null
     group by x.product_id),
  nt as (
    select ch.product_id,
           to_char(ch.at at time zone 'Asia/Kolkata', 'DD-Mon-YYYY') || ' ' || p_title || ': ' || ch.what
           || coalesce(' (latest record: ' || nullif(btrim(o.decided_by), '') || ')', '') as note
      from ch join public.products p on p.id = ch.product_id
      left join lateral public.machine_owner_details(p.item_name, p.serial_number) o on true)
  update public.products p
     set correction_note = case when btrim(coalesce(p.correction_note, '')) = '' then nt.note
                                else p.correction_note || ' | ' || nt.note end
    from nt
   where p.id = nt.product_id
     and position(nt.note in coalesce(p.correction_note, '')) = 0;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.product_correction_note_from_log(uuid, text) from public, anon, authenticated;

-- The fix itself, for one batch: returns how many machines changed.
create or replace function public.product_database_owner_fix_all(p_batch uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if to_regclass('pg_temp.pd_owner_fix') is not null then drop table pd_owner_fix; end if;
  create temp table pd_owner_fix as
  select p.id, p.party_name, p.address, p.city, p.state, p.service_engineer, o.party as new_party,
         coalesce(nullif(btrim(o.address), ''), p.address) as new_address,
         coalesce(nullif(btrim(o.city), ''), p.city) as new_city,
         coalesce(nullif(btrim(o.state), ''), p.state) as new_state,
         coalesce(nullif(btrim(o.engineer), ''), p.service_engineer) as new_engineer
    from public.products p
   cross join lateral public.machine_owner_details(p.item_name, p.serial_number) o
   where btrim(coalesce(o.party, '')) <> ''
     and lower(btrim(coalesce(p.party_name, ''))) is distinct from lower(btrim(o.party));

  -- The owner's details written HERE: the trigger moves them only when the
  -- party it is SENT differs from the owner's, and this sends the owner's.
  update public.products p
     set party_name = f.new_party, address = f.new_address, city = f.new_city,
         state = f.new_state, service_engineer = f.new_engineer
    from pd_owner_fix f where p.id = f.id;
  get diagnostics n = row_count;

  insert into public.product_database_fixes (batch, product_id, field, before, after)
  select p_batch, f.id, x.field, x.bef, x.aft
    from pd_owner_fix f join public.products p on p.id = f.id
   cross join lateral (values ('party_name', f.party_name, p.party_name),
                              ('address', f.address, p.address),
                              ('city', f.city, p.city),
                              ('state', f.state, p.state),
                              ('service_engineer', f.service_engineer, p.service_engineer)) x(field, bef, aft)
   where x.bef is distinct from x.aft;
  drop table pd_owner_fix;

  perform public.product_correction_note_from_log(p_batch, 'owner correction');
  return n;
end $$;
revoke execute on function public.product_database_owner_fix_all(uuid) from public, anon, authenticated;

do $$
declare n integer;
begin
  if exists (select 1 from public.one_time_fixes_done where name = '0545_product_database_owner_fix_all') then
    return;
  end if;
  -- 0542's run (earlier the same day) gets its notes first.
  perform public.product_correction_note_from_log('00000000-0000-0000-0000-000000000542', 'owner correction');
  n := public.product_database_owner_fix_all('00000000-0000-0000-0000-000000000545');
  insert into public.one_time_fixes_done (name, detail)
  values ('0545_product_database_owner_fix_all',
          format('%s machine(s) given the party of their latest warranty sale, contract or ownership transfer', n));
  raise notice '0545: % machine(s) given the party of their latest warranty sale, contract or ownership transfer', n;
end $$;
