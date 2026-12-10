-- ===========================================================================
-- 0541 — EVERY RECORD OF ONE MACHINE, OLDEST FIRST.
--
--   The user, 2026-12-10: "Left Side - Product Details, list all Ownership
--   Transfer, Contract, Warranty, Solved inst call - and arrange them in
--   Chronological order. and right side from Product Database 3.0 - Same
--   Structure." Asked, they chose a drawer on the Compare tab in which each
--   side marks the record IT used.
--
-- product_machine_records(product, serial): one row per warranty sale line,
-- contract line, ownership transfer, additional entry and solved installation
-- (RITHI's own and the old AppSheet ones) of that machine -- matched as 3.0
-- matches, model + serial with case, spaces and punctuation ignored -- each
-- DATED THE WAY 3.0 DATES IT (sale and contract by their entry, a transfer by
-- its Transfer Date, an installation by its visit entry, else its solved
-- date), so the order on screen is the order 3.0 reads them in. `label` is
-- the name 3.0 gives the record in "took the owner / warranty from", so the
-- screen can mark the one it chose.
--
-- Read as the CALLER (language sql, no definer): each register's own
-- row-level security decides what a reader sees. Not for the public key.
-- ===========================================================================

create or replace function public.product_machine_records(p_product text, p_serial text)
returns table (kind text, ref text, label text, day date, at timestamptz,
               party text, from_party text, sold_through text,
               warranty_number text, warranty_start date, warranty_end date,
               contract_type text, contract_start date, contract_end date,
               pm_visits integer, choice text, solved_date date, add_entry text)
language sql stable set search_path = public as $$
with k as (select public.machine_key(p_product, p_serial) as mk)
select * from (
  select 'Warranty sale'::text, nullif(btrim(coalesce(i.sa_number, '')), ''),
         'Warranty sale ' || coalesce(nullif(btrim(coalesce(i.sa_number, '')), ''), ''),
         (h.entry_at at time zone 'Asia/Kolkata')::date, h.entry_at,
         nullif(btrim(coalesce(h.party_name, '')), ''), null::text,
         coalesce(nullif(btrim(coalesce(i.sold_through, '')), ''), nullif(btrim(coalesce(h.sold_through, '')), '')),
         nullif(btrim(coalesce(i.sa_number, '')), ''),
         coalesce(i.warranty_start, h.warranty_start), coalesce(i.warranty_end, h.warranty_end),
         null::text, null::date, null::date,
         coalesce(i.pm_visits, h.pm_visits), null::text, null::date, null::text
    from public.sale_items i left join public.sale_entries h on h.sa_number = i.sa_number, k
   where public.machine_key(i.product_name, i.serial_number) = k.mk
  union all
  select 'Contract', nullif(btrim(coalesce(i.mc_number, '')), ''),
         'Contract ' || coalesce(nullif(btrim(coalesce(i.mc_number, '')), ''), ''),
         (coalesce(i.entry_at, h.entry_at) at time zone 'Asia/Kolkata')::date, coalesce(i.entry_at, h.entry_at),
         coalesce(nullif(btrim(coalesce(i.party_name, '')), ''), nullif(btrim(coalesce(h.party_name, '')), '')), null,
         null, null, null, null,
         coalesce(nullif(btrim(coalesce(i.contract_type, '')), ''), nullif(btrim(coalesce(h.contract_type, '')), '')),
         coalesce(i.contract_start, h.contract_start), coalesce(i.contract_end, h.contract_end),
         coalesce(i.pm_visits_total, h.pm_visits_total), null, null, null
    from public.contract_items i left join public.contract_entries h on h.mc_number = i.mc_number, k
   where public.machine_key(i.product_name, i.serial_number) = k.mk
  union all
  select 'Ownership transfer', nullif(btrim(coalesce(t.reference_no, '')), ''),
         'Ownership transfer ' || coalesce(nullif(btrim(coalesce(t.reference_no, '')), ''), ''),
         coalesce((t.transfer_at at time zone 'Asia/Kolkata')::date, t.transfer_date),
         coalesce(t.transfer_at, t.transferred_at),
         nullif(btrim(coalesce(t.to_party, '')), ''), nullif(btrim(coalesce(t.from_party, '')), ''),
         nullif(btrim(coalesce(t.sold_through, '')), ''),
         case when t.warranty_start is not null then nullif(btrim(coalesce(t.reference_no, '')), '') end,
         t.warranty_start, t.warranty_end, null, null, null,
         case when t.pm_visits = round(t.pm_visits) then t.pm_visits::integer end, null, null, null
    from public.ownership_transfers t, k
   where public.machine_key(t.item_name, t.serial_number) = k.mk
  union all
  select 'Additional entry', nullif(btrim(coalesce(e.warranty_number, '')), ''),
         'Additional entry ' || coalesce(nullif(btrim(coalesce(e.warranty_number, '')), ''), ''),
         (e.entry_at at time zone 'Asia/Kolkata')::date, e.entry_at,
         nullif(btrim(coalesce(e.party_name, '')), ''), null, null,
         nullif(btrim(coalesce(e.warranty_number, '')), ''), e.warranty_start, e.warranty_end,
         nullif(btrim(coalesce(e.contract_type, '')), ''), e.contract_start, e.contract_end,
         public.additional_entry_pm(e.extra), null, null, nullif(btrim(coalesce(e.add_entry, '')), '')
    from public.product_additional_entries e, k
   where public.machine_key(e.item_name, e.serial_number) = k.mk
  union all
  select case when w.old then 'Old installation' else 'Installation' end, w.ucn,
         case when w.old then 'Old installation detail ' else 'Installation call ' end || coalesce(w.ucn, ''),
         coalesce((w.visit_entry_at at time zone 'Asia/Kolkata')::date, w.solved_date),
         w.visit_entry_at,
         nullif(btrim(coalesce(w.party_name, '')), ''), null, null, null,
         w.warranty_start, w.warranty_end, null, null, null, null,
         nullif(btrim(coalesce(w.warranty_choice, '')), ''), w.solved_date, null
    from (select x.ucn, x.party_name, x.warranty_choice, x.solved_date, x.warranty_start, x.warranty_end,
                 x.visit_entry_at, x.product_name, x.serial, false as old
            from public.installation_warranty_starts x
          union all
          select o.ucn, o.party_name, o.warranty_choice, o.solved_date, o.warranty_start, o.warranty_end,
                 o.visit_entry_at, o.product_name, o.serial, true
            from public.old_installation_details o) w, k
   where public.machine_key(w.product_name, w.serial) = k.mk
) r (kind, ref, label, day, at, party, from_party, sold_through, warranty_number, warranty_start, warranty_end,
     contract_type, contract_start, contract_end, pm_visits, choice, solved_date, add_entry)
order by day nulls last, at nulls last, kind
$$;

revoke execute on function public.product_machine_records(text, text) from public, anon;
grant execute on function public.product_machine_records(text, text) to authenticated;
