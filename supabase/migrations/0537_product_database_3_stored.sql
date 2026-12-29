-- ===========================================================================
-- 0537 — PRODUCT DATABASE 3.0 IS KEPT LIKE THE PRODUCT DATABASE: STORED ROWS,
--        EACH MACHINE UPDATED WHEN ITS OWN RECORDS CHANGE.
--
--   The user, 2026-12-10: "why is it re-building every time? i want it like
--   Product Database not Product Database 2.0".
--
-- Until now 3.0 was a materialised view: any write to any of ten registers
-- marked it stale and a job rebuilt ALL of it every five minutes, so during an
-- upload the screen read "updating within 5 minutes" over and over. The
-- Product Database instead stores one row per machine and re-works only the
-- machines a saved record names. 3.0 now does the same:
--
--   * product_database_v3_rows — one stored row per machine (the same columns
--     the view had);
--   * pd3_compute(keys) — 0533's rules VERBATIM, each register read only for
--     the machines asked about (machine_key(...) = any(keys), served by an
--     expression index per register);
--   * pd3_sync(keys) — replaces those machines' rows; a machine no register
--     names any more disappears;
--   * a statement-level trigger per register and event, reading the rows the
--     statement changed (transition tables), so a 200-row upload batch
--     re-works its machines in ONE set-based pass, not 200;
--   * header tables reach their machines through their lines (a Sale Entry
--     through its items, a Contract through its items), an installation call
--     or a visit through the installation rows of that UCN, a Party Master
--     entry through the machines it owns.
--
-- The five-minute job and the stale flags are removed. "Rebuild from the
-- registers" stays, for an administrator, as a full recompute.
-- ===========================================================================

-- ---- 1. an index per register on the machine key the rules match on ------
create index if not exists sale_items_pd3_mk on public.sale_items (public.machine_key(product_name, serial_number));
create index if not exists contract_items_pd3_mk on public.contract_items (public.machine_key(product_name, serial_number));
create index if not exists ownership_transfers_pd3_mk on public.ownership_transfers (public.machine_key(item_name, serial_number));
create index if not exists product_additional_entries_pd3_mk on public.product_additional_entries (public.machine_key(item_name, serial_number));
create index if not exists installation_warranty_starts_pd3_mk on public.installation_warranty_starts (public.machine_key(product_name, serial));
create index if not exists old_installation_details_pd3_mk on public.old_installation_details (public.machine_key(product_name, serial));

-- ---- 2. the rules, for the machines asked about ----------------------------
create or replace function public.pd3_compute(p_mks text[])
returns table (machine_key text, product_name text, serial_number text, product_code text, party_name text, owner_from text, owner_at timestamptz, owner_day date, sold_through text, address text, city text, state text, service_engineer text, warranty_number text, warranty_start date, warranty_end date, warranty_months numeric, warranty_from text, warranty_at timestamptz, warranty_day date, contract_number text, contract_type text, contract_start date, contract_end date, contract_months numeric, contract_status_recorded text, contract_entry_at timestamptz, pm_visits integer, invoice_no text, invoice_date date, in_warranty_register boolean, in_contract_register boolean, in_transfer_register boolean, in_additional_entries boolean)
language sql stable set search_path = public as $$
with
sale as (
  select public.machine_key(i.product_name, i.serial_number) as mk,
         btrim(i.product_name) as product_name, btrim(i.serial_number) as serial_number,
         i.id, nullif(btrim(coalesce(i.sa_number, '')), '') as sa_number,
         nullif(btrim(coalesce(i.product_code, '')), '') as product_code,
         nullif(btrim(coalesce(h.party_name, '')), '') as party_name,
         coalesce(nullif(btrim(coalesce(i.sold_through, '')), ''), nullif(btrim(coalesce(h.sold_through, '')), '')) as sold_through,
         coalesce(nullif(btrim(coalesce(i.invoice_no, '')), ''), nullif(btrim(coalesce(h.invoice_no, '')), '')) as invoice_no,
         coalesce(i.invoice_date, h.invoice_date) as invoice_date,
         coalesce(i.warranty_start, h.warranty_start) as ws,
         coalesce(i.warranty_end, h.warranty_end) as we,
         coalesce(i.warranty_months::numeric, h.warranty_months::numeric, i.warranty_years * 12, h.warranty_years * 12) as wm,
         coalesce(i.pm_visits, h.pm_visits) as pm,
         h.entry_at as ts,
         (h.entry_at at time zone 'Asia/Kolkata')::date as day
    from public.sale_items i
    left join public.sale_entries h on h.sa_number = i.sa_number
   where btrim(coalesce(i.product_name, '')) <> '' and btrim(coalesce(i.serial_number, '')) <> ''
     and public.machine_key(i.product_name, i.serial_number) = any(p_mks)),
con as (
  select public.machine_key(i.product_name, i.serial_number) as mk,
         btrim(i.product_name) as product_name, btrim(i.serial_number) as serial_number,
         i.id, nullif(btrim(coalesce(i.mc_number, '')), '') as mc_number,
         nullif(btrim(coalesce(i.product_code, '')), '') as product_code,
         coalesce(nullif(btrim(coalesce(i.party_name, '')), ''), nullif(btrim(coalesce(h.party_name, '')), '')) as party_name,
         coalesce(nullif(btrim(coalesce(i.contract_type, '')), ''), nullif(btrim(coalesce(h.contract_type, '')), '')) as ctype,
         coalesce(i.contract_start, h.contract_start) as cs,
         coalesce(i.contract_end, h.contract_end) as ce,
         coalesce(i.contract_months::numeric, h.contract_months::numeric, i.contract_years * 12, h.contract_years * 12) as cm,
         coalesce(i.pm_visits_total, h.pm_visits_total) as pm,
         coalesce(nullif(btrim(coalesce(i.status, '')), ''), nullif(btrim(coalesce(h.status, '')), '')) as st,
         coalesce(i.entry_at, h.entry_at) as ts,
         (coalesce(i.entry_at, h.entry_at) at time zone 'Asia/Kolkata')::date as day
    from public.contract_items i
    left join public.contract_entries h on h.mc_number = i.mc_number
   where btrim(coalesce(i.product_name, '')) <> '' and btrim(coalesce(i.serial_number, '')) <> ''
     and public.machine_key(i.product_name, i.serial_number) = any(p_mks)),
xf as (
  select public.machine_key(t.item_name, t.serial_number) as mk,
         btrim(t.item_name) as product_name, btrim(t.serial_number) as serial_number,
         t.id, nullif(btrim(coalesce(t.reference_no, '')), '') as reference_no,
         nullif(btrim(coalesce(t.to_party, '')), '') as party_name,
         nullif(btrim(coalesce(t.sold_through, '')), '') as sold_through,
         t.warranty_start as ws, t.warranty_end as we, t.warranty_months::numeric as wm,
         -- the transfer's PM Visits (0531), as AppSheet's Product Master read them
         case when t.pm_visits = round(t.pm_visits) then t.pm_visits::integer end as pm,
         -- the Transfer Date; its time where the export carried one, else the
         -- time RITHI recorded it ONLY when that falls on the Transfer Date
         -- itself (an import's load time must never make a transfer "newest");
         -- no Transfer Date at all is undated and loses to every dated record
         coalesce(t.transfer_at,
                  case when (coalesce(t.transferred_at, t.created_at) at time zone 'Asia/Kolkata')::date = t.transfer_date
                       then coalesce(t.transferred_at, t.created_at) end) as ts,
         coalesce((t.transfer_at at time zone 'Asia/Kolkata')::date, t.transfer_date) as day
    from public.ownership_transfers t
   where btrim(coalesce(t.item_name, '')) <> '' and btrim(coalesce(t.serial_number, '')) <> ''
     and public.machine_key(t.item_name, t.serial_number) = any(p_mks)),
ae as (
  select public.machine_key(e.item_name, e.serial_number) as mk,
         btrim(e.item_name) as product_name, btrim(e.serial_number) as serial_number,
         e.id, nullif(btrim(coalesce(e.warranty_number, '')), '') as warranty_number,
         e.warranty_start as ws, e.warranty_end as we,
         case when btrim(coalesce(public.pd3_extra(e.extra, 'Warranty Period (in Months)'), '')) ~ '^\d+(\.\d+)?$'
              then btrim(public.pd3_extra(e.extra, 'Warranty Period (in Months)'))::numeric end as wm,
         case when btrim(coalesce(public.pd3_extra(e.extra, 'PM VISITS'), '')) ~ '^\d+$'
              then btrim(public.pd3_extra(e.extra, 'PM VISITS'))::integer end as pm,
         e.entry_at as ts, (e.entry_at at time zone 'Asia/Kolkata')::date as day,
         lower(btrim(coalesce(e.add_entry, ''))) not in ('no', 'n') as counted
    from public.product_additional_entries e
   where btrim(coalesce(e.item_name, '')) <> '' and btrim(coalesce(e.serial_number, '')) <> ''
     and public.machine_key(e.item_name, e.serial_number) = any(p_mks)),
sic as (
  select public.machine_key(w.product_name, w.serial) as mk, w.id, w.ucn,
         lower(btrim(coalesce(w.warranty_choice, ''))) as choice, w.solved_date,
         w.warranty_start as iws, w.warranty_end as iwe, w.period_months as iwm,
         coalesce(w.visit_entry_at, r.solved_entry) as ts,
         (coalesce(w.visit_entry_at, r.solved_entry) at time zone 'Asia/Kolkata')::date as day,
         nullif(btrim(coalesce(ic.warranty_number, '')), '') as call_sa,
         w.old
    from (select i.id, i.ucn, i.product_name, i.serial, i.warranty_choice, i.solved_date,
                 i.warranty_start, i.warranty_end, i.period_months, i.visit_entry_at, false as old
            from public.installation_warranty_starts i
           where public.machine_key(i.product_name, i.serial) = any(p_mks)
          union all
          select o.id, o.ucn, o.product_name, o.serial, o.warranty_choice, o.solved_date,
                 o.warranty_start, o.warranty_end, o.period_months, o.visit_entry_at, true
            from public.old_installation_details o
           where public.machine_key(o.product_name, o.serial) = any(p_mks)) w
    left join lateral (select max(x.updated_at) as solved_entry from public.reports x
                        where x.ucn = w.ucn and x.call_status ilike 'solved%') r on true
    left join lateral (select c.warranty_number from public.installation_calls c
                        where c.ucn = w.ucn limit 1) ic on true
   where btrim(coalesce(w.product_name, '')) <> '' and btrim(coalesce(w.serial, '')) <> ''
     and (lower(btrim(coalesce(w.warranty_choice, ''))) in ('installation call solved date', 'invoice date')
          or w.warranty_start is not null)),
-- the sale an installation belongs to: the call's own SA, else the machine's latest
sic_sale as (
  select s.*, b.sa_number, b.ws as b_ws, b.we as b_we, b.wm as b_wm, b.pm as b_pm
    from sic s
    left join lateral (select y.* from sale y where y.mk = s.mk
                        order by (y.sa_number is not distinct from s.call_sa) desc,
                                 y.day desc nulls last, y.ts desc nulls last, y.id desc
                        limit 1) b on true),
machines as (
  select distinct on (mk) mk, product_name, serial_number from (
    select mk, product_name, serial_number, 1 as o, id from sale
    union all select mk, product_name, serial_number, 2, id from con
    union all select mk, product_name, serial_number, 3, id from ae
    union all select mk, product_name, serial_number, 4, id from xf) u
   order by mk, o, id desc),
owner_ev as (
  select mk, party_name, 'Warranty sale ' || coalesce(sa_number, '') as src, ts, day, 1 as rnk from sale where party_name is not null
  union all
  select mk, party_name, 'Contract ' || coalesce(mc_number, ''), ts, day, 2 from con where party_name is not null
  union all
  select mk, party_name, 'Ownership transfer ' || coalesce(reference_no, ''), ts, day, 3 from xf where party_name is not null),
owner as (
  select distinct on (mk) * from owner_ev
   order by mk, day desc nulls last, ts desc nulls last, rnk desc),
warr_ev as (
  select mk, sa_number as num, ws, we, wm, pm, 'Warranty sale ' || coalesce(sa_number, '') as src, ts, day, 1 as rnk
    from sale
  union all
  select mk, warranty_number, ws, we, wm, pm, 'Additional entry ' || coalesce(warranty_number, ''), ts, day, 2
    from ae where counted and (ws is not null or warranty_number is not null)
  union all
  -- the installation's own recorded warranty first (0331 / the upload), and
  -- only where that is blank, worked out from the answer and the sale
  select mk, coalesce(call_sa, sa_number),
         coalesce(iws, case when choice = 'installation call solved date' then solved_date else b_ws end),
         coalesce(iwe, case when choice = 'installation call solved date'
                            then case when coalesce(iwm, b_wm) > 0
                                      then public.cover_period_end(solved_date, coalesce(iwm, b_wm)) end
                            else b_we end),
         coalesce(iwm, b_wm), b_pm,
         case when old then 'Old installation detail ' else 'Installation call ' end || coalesce(ucn, '') ||
           case choice when 'installation call solved date' then ' (solved date)'
                       when 'invoice date' then ' (invoice date)' else '' end,
         ts, day, case when old then 3 else 3.5 end
    from sic_sale
   where iws is not null or (choice = 'installation call solved date' and solved_date is not null)
      or choice = 'invoice date'
  union all
  select mk, reference_no, ws, we, wm, pm,
         'Ownership transfer ' || coalesce(reference_no, ''), ts, day, 4
    from xf where ws is not null),
warr as (
  select distinct on (mk) * from warr_ev
   order by mk, day desc nulls last, ts desc nulls last, rnk desc),
contract as (
  select distinct on (mk) * from con
   order by mk, day desc nulls last, ts desc nulls last, id desc),
last_sale as (
  select distinct on (mk) * from sale
   order by mk, day desc nulls last, ts desc nulls last, id desc),
sold as (
  select distinct on (mk) mk, sold_through from (
    select mk, sold_through, day, ts, 2 as o from xf where sold_through is not null
    union all select mk, sold_through, day, ts, 1 from sale where sold_through is not null) u
   order by mk, o desc, day desc nulls last, ts desc nulls last)
select
  m.mk                                    as machine_key,
  m.product_name, m.serial_number,
  coalesce(ls.product_code, c.product_code) as product_code,
  o.party_name,
  o.src                                   as owner_from,
  o.ts                                    as owner_at,
  o.day                                   as owner_day,
  so.sold_through,
  pm_.address, pm_.city, pm_.state, pm_.service_engineer,
  w.num                                   as warranty_number,
  w.ws                                    as warranty_start,
  w.we                                    as warranty_end,
  w.wm                                    as warranty_months,
  w.src                                   as warranty_from,
  w.ts                                    as warranty_at,
  w.day                                   as warranty_day,
  c.mc_number                             as contract_number,
  c.ctype                                 as contract_type,
  c.cs                                    as contract_start,
  c.ce                                    as contract_end,
  c.cm                                    as contract_months,
  c.st                                    as contract_status_recorded,
  c.ts                                    as contract_entry_at,
  coalesce(c.pm, w.pm)                    as pm_visits,
  ls.invoice_no, ls.invoice_date,
  exists (select 1 from sale x where x.mk = m.mk) as in_warranty_register,
  exists (select 1 from con x  where x.mk = m.mk) as in_contract_register,
  exists (select 1 from xf x   where x.mk = m.mk) as in_transfer_register,
  exists (select 1 from ae x   where x.mk = m.mk) as in_additional_entries
from machines m
left join owner o      on o.mk = m.mk
left join warr w       on w.mk = m.mk
left join contract c   on c.mk = m.mk
left join last_sale ls on ls.mk = m.mk
left join sold so      on so.mk = m.mk
left join lateral (select x.address, x.city, x.state, x.service_engineer from public.parties x
                    where x.name_key = lower(btrim(o.party_name)) limit 1) pm_ on true
$$;
revoke execute on function public.pd3_compute(text[]) from public, anon, authenticated;

-- ---- 3. the stored rows ------------------------------------------------------
drop materialized view if exists public.product_database_v3_mv cascade;
create table if not exists public.product_database_v3_rows (
  machine_key text primary key,
  product_name text,
  serial_number text,
  product_code text,
  party_name text,
  owner_from text,
  owner_at timestamptz,
  owner_day date,
  sold_through text,
  address text,
  city text,
  state text,
  service_engineer text,
  warranty_number text,
  warranty_start date,
  warranty_end date,
  warranty_months numeric,
  warranty_from text,
  warranty_at timestamptz,
  warranty_day date,
  contract_number text,
  contract_type text,
  contract_start date,
  contract_end date,
  contract_months numeric,
  contract_status_recorded text,
  contract_entry_at timestamptz,
  pm_visits integer,
  invoice_no text,
  invoice_date date,
  in_warranty_register boolean,
  in_contract_register boolean,
  in_transfer_register boolean,
  in_additional_entries boolean
);
create index if not exists product_database_v3_rows_party on public.product_database_v3_rows (lower(btrim(party_name)));
alter table public.product_database_v3_rows enable row level security;
revoke all on public.product_database_v3_rows from public, anon, authenticated;
drop policy if exists pdv3_rows_read on public.product_database_v3_rows;
create policy pdv3_rows_read on public.product_database_v3_rows
  for select using ((select public.product_database_3_reader_ok()));
grant select on public.product_database_v3_rows to authenticated;
do $$ begin
  if to_regprocedure('public.sys_columns_attach(regclass)') is not null then
    perform public.sys_columns_attach('public.product_database_v3_rows'::regclass);
  end if;
end $$;

-- ---- 4. replace the named machines' rows --------------------------------------
create or replace function public.pd3_sync(p_mks text[])
returns integer language plpgsql security definer set search_path = public as $$
declare i integer := 1; n integer := 0; m integer;
begin
  if p_mks is null or cardinality(p_mks) = 0 then return 0; end if;
  delete from public.product_database_v3_rows where machine_key = any(p_mks);
  -- In slices of 500, as pd3_rebuild_all() does: a statement touching
  -- thousands of machines would otherwise pay for them all at once.
  while i <= cardinality(p_mks) loop
    insert into public.product_database_v3_rows (machine_key, product_name, serial_number, product_code, party_name, owner_from, owner_at, owner_day, sold_through, address, city, state, service_engineer, warranty_number, warranty_start, warranty_end, warranty_months, warranty_from, warranty_at, warranty_day, contract_number, contract_type, contract_start, contract_end, contract_months, contract_status_recorded, contract_entry_at, pm_visits, invoice_no, invoice_date, in_warranty_register, in_contract_register, in_transfer_register, in_additional_entries)
    select machine_key, product_name, serial_number, product_code, party_name, owner_from, owner_at, owner_day, sold_through, address, city, state, service_engineer, warranty_number, warranty_start, warranty_end, warranty_months, warranty_from, warranty_at, warranty_day, contract_number, contract_type, contract_start, contract_end, contract_months, contract_status_recorded, contract_entry_at, pm_visits, invoice_no, invoice_date, in_warranty_register, in_contract_register, in_transfer_register, in_additional_entries from public.pd3_compute(p_mks[i:i + 499]);
    get diagnostics m = row_count;
    n := n + m; i := i + 500;
  end loop;
  return n;
end $$;
revoke execute on function public.pd3_sync(text[]) from public, anon, authenticated;

-- Every machine any register names.
create or replace function public.pd3_all_keys()
returns text[] language sql stable set search_path = public as $$
  select coalesce(array_agg(distinct k), '{}') from (
    select public.machine_key(product_name, serial_number) k from public.sale_items
    union select public.machine_key(product_name, serial_number) from public.contract_items
    union select public.machine_key(item_name, serial_number) from public.ownership_transfers
    union select public.machine_key(item_name, serial_number) from public.product_additional_entries) u;
$$;
revoke execute on function public.pd3_all_keys() from public, anon, authenticated;

-- ---- 5. what a statement changed -> which machines ---------------------------
-- %I is the transition table ('n' new rows, 'o' old rows).
create or replace function public.pd3_keys_sql(p_table text)
returns text language sql immutable as $$
  select case p_table
    when 'sale_items'      then 'select public.machine_key(r.product_name, r.serial_number) from %I r'
    when 'contract_items'  then 'select public.machine_key(r.product_name, r.serial_number) from %I r'
    when 'ownership_transfers'        then 'select public.machine_key(r.item_name, r.serial_number) from %I r'
    when 'product_additional_entries' then 'select public.machine_key(r.item_name, r.serial_number) from %I r'
    when 'installation_warranty_starts' then 'select public.machine_key(r.product_name, r.serial) from %I r'
    when 'old_installation_details'     then 'select public.machine_key(r.product_name, r.serial) from %I r'
    when 'sale_entries' then
      'select public.machine_key(i.product_name, i.serial_number) from public.sale_items i join %I r on i.sa_number = r.sa_number'
    when 'contract_entries' then
      'select public.machine_key(i.product_name, i.serial_number) from public.contract_items i join %I r on i.mc_number = r.mc_number'
    when 'installation_calls' then
      'select public.machine_key(w.product_name, w.serial) from (select ucn, product_name, serial from public.installation_warranty_starts union all select ucn, product_name, serial from public.old_installation_details) w join %I r on w.ucn = r.ucn'
    when 'reports' then
      'select public.machine_key(w.product_name, w.serial) from (select ucn, product_name, serial from public.installation_warranty_starts union all select ucn, product_name, serial from public.old_installation_details) w join %I r on w.ucn = r.ucn'
    when 'parties' then
      'select x.machine_key from public.product_database_v3_rows x join %I r on lower(btrim(x.party_name)) = r.name_key'
  end;
$$;

create or replace function public.pd3_on_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare q text := public.pd3_keys_sql(tg_table_name); k text[] := '{}'; x text[];
begin
  if q is null then return null; end if;
  if tg_op in ('INSERT', 'UPDATE') then
    execute format('select array_agg(distinct k) from (' || q || ') s(k)', 'n') into x;
    k := k || coalesce(x, '{}');
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    execute format('select array_agg(distinct k) from (' || q || ') s(k)', 'o') into x;
    k := k || coalesce(x, '{}');
  end if;
  perform public.pd3_sync(array(select distinct unnest(k)));
  return null;
end $$;
revoke execute on function public.pd3_on_change() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'sale_entries', 'sale_items', 'contract_entries', 'contract_items',
    'product_additional_entries', 'ownership_transfers',
    'installation_warranty_starts', 'old_installation_details',
    'installation_calls', 'reports', 'parties'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists zz_pdv3_stale on public.%I', t);
      execute format('drop trigger if exists zz_pdv3_sync_i on public.%I', t);
      execute format('drop trigger if exists zz_pdv3_sync_u on public.%I', t);
      execute format('drop trigger if exists zz_pdv3_sync_d on public.%I', t);
      execute format('create trigger zz_pdv3_sync_i after insert on public.%I referencing new table as n '
                     'for each statement execute function public.pd3_on_change()', t);
      execute format('create trigger zz_pdv3_sync_u after update on public.%I referencing old table as o new table as n '
                     'for each statement execute function public.pd3_on_change()', t);
      execute format('create trigger zz_pdv3_sync_d after delete on public.%I referencing old table as o '
                     'for each statement execute function public.pd3_on_change()', t);
    end if;
  end loop;
end $$;

-- ---- 6. no more five-minute rebuild -------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'refresh-product-database-3') then
      perform cron.unschedule('refresh-product-database-3');
    end if;
  end if;
end $$;
drop function if exists public.refresh_product_database_3_if_stale();
drop function if exists public.pdv3_mark_stale();

-- The full recompute: pd3_rebuild_all() for this migration and the tests,
-- refresh_product_database_3() for "Rebuild from the registers", which asks
-- for the permission first.
create or replace function public.pd3_rebuild_all()
returns timestamptz language plpgsql security definer set search_path = public as $$
declare ks text[] := public.pd3_all_keys(); i integer := 1; n integer;
begin
  -- WHERE true: Supabase loads pg_safeupdate, which refuses a DELETE with
  -- no WHERE from an API call -- "DELETE requires a WHERE clause" (0561).
  delete from public.product_database_v3_rows where true;
  -- IN SLICES OF 500 MACHINES: some of the rules compare each machine with
  -- the rest of the slice, so one pass over 24,000 took 14 s where 48 passes
  -- of 500 take about 1.5 s (measured on 20,000 sale lines).
  while i <= cardinality(ks) loop
    insert into public.product_database_v3_rows (machine_key, product_name, serial_number, product_code, party_name, owner_from, owner_at, owner_day, sold_through, address, city, state, service_engineer, warranty_number, warranty_start, warranty_end, warranty_months, warranty_from, warranty_at, warranty_day, contract_number, contract_type, contract_start, contract_end, contract_months, contract_status_recorded, contract_entry_at, pm_visits, invoice_no, invoice_date, in_warranty_register, in_contract_register, in_transfer_register, in_additional_entries)
    select machine_key, product_name, serial_number, product_code, party_name, owner_from, owner_at, owner_day, sold_through, address, city, state, service_engineer, warranty_number, warranty_start, warranty_end, warranty_months, warranty_from, warranty_at, warranty_day, contract_number, contract_type, contract_start, contract_end, contract_months, contract_status_recorded, contract_entry_at, pm_visits, invoice_no, invoice_date, in_warranty_register, in_contract_register, in_transfer_register, in_additional_entries from public.pd3_compute(ks[i:i + 499]);
    i := i + 500;
  end loop;
  select count(*) into n from public.product_database_v3_rows;
  update public.product_database_v3_state
     set refreshed_at = now(), rows_built = n, refreshed_by = auth.uid(), stale = false
   where only_row;
  return (select refreshed_at from public.product_database_v3_state where only_row);
end $$;
revoke execute on function public.pd3_rebuild_all() from public, anon, authenticated;

create or replace function public.refresh_product_database_3()
returns timestamptz language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_perm('pd3.rebuild') or public.is_admin()) then
    raise exception 'Your role may not rebuild Product Database 3.0.' using errcode = '42501';
  end if;
  return public.pd3_rebuild_all();
end $$;
revoke all on function public.refresh_product_database_3() from public, anon;
grant execute on function public.refresh_product_database_3() to authenticated;

-- ---- 7. what the screen reads: the same view, over the stored rows ------------
create or replace view public.product_database_v3_gate with (security_invoker = on) as
select machine_key, product_name, serial_number, product_code, party_name, owner_from, owner_at, owner_day, sold_through, address, city, state, service_engineer, warranty_number, warranty_start, warranty_end, warranty_months, warranty_from, warranty_at, warranty_day, contract_number, contract_type, contract_start, contract_end, contract_months, contract_status_recorded, contract_entry_at, pm_visits, invoice_no, invoice_date, in_warranty_register, in_contract_register, in_transfer_register, in_additional_entries
  from public.product_database_v3_rows m;
revoke all on public.product_database_v3_gate from public, anon, authenticated;
grant select on public.product_database_v3_gate to authenticated;

create or replace view public.product_database_v3 as
select
  m.machine_key, m.product_name, m.serial_number, m.product_code,
  m.party_name, m.owner_from, m.owner_at, m.owner_day, m.sold_through,
  m.address, m.city, m.state, m.service_engineer,
  m.warranty_number, m.warranty_start, m.warranty_end, m.warranty_months,
  m.warranty_from, m.warranty_at, m.warranty_day,
  public.cover_state(m.warranty_end)                     as warranty_state,
  m.contract_number, m.contract_type, m.contract_start, m.contract_end, m.contract_months,
  m.contract_status_recorded, m.contract_entry_at,
  public.cover_state(m.contract_end)                     as contract_state,
  case
    when coalesce(m.warranty_start, '-infinity'::date) <= current_date
     and coalesce(m.warranty_end, '-infinity'::date) >= current_date then 'WGP'
    when coalesce(m.contract_start, '-infinity'::date) <= current_date
     and coalesce(m.contract_end, '-infinity'::date) >= current_date
      then coalesce(public.contract_cover_code(m.contract_type), 'CONTRACT (TYPE NOT RECORDED)')
    else 'OGP'
  end                                                    as item_status,
  m.pm_visits, m.invoice_no, m.invoice_date,
  m.in_warranty_register, m.in_contract_register, m.in_transfer_register, m.in_additional_entries,
  s.refreshed_at, s.stale
from public.product_database_v3_gate m
cross join public.product_database_v3_state s;
alter view public.product_database_v3 set (security_invoker = on);
grant select on public.product_database_v3 to authenticated;

-- First build, now.
do $$ begin perform public.pd3_rebuild_all(); end $$;
