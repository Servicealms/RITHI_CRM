-- ===========================================================================
-- 0529  PRODUCT DATABASE 3.0 -- THE NEWEST RECORD DECIDES (the user, 2026-12-10).
--
-- The user, after sharing the AppSheet workbook ("Appsheet - Forms": the
-- Merge, Merge_Sale_OT_SIC, Sort_* sheets and v3_ProdMaster): "Check how i have
-- arranged, and from here it takes the owner details, Warranty Period", then
-- "Just the logic need not match with the field", for the warranty number
-- "Highest Timestamp, not number - Between Sale Entry, Warranty, Solved Calls",
-- then "Create a new table name it Product Database 3.0 and update it in this
-- style", and "i will re-upload all the sheets - and lets store all the data".
--
-- THE LOGIC, per machine (product + serial, machine_key()):
--   OWNER (party; address, city, state, Service Engineer from that party's
--   Party Master entry) -- the NEWEST of
--       Warranty Sale Entry   by its Sale Entry Date        (sale_entries.entry_at)
--       Contract              by its Contract Entry Date    (contract line, else entry)
--       Ownership Transfer    by its Transfer Date          (transfer_at, else transfer_date)
--   WARRANTY (number, start, end, period, PM visits) -- the NEWEST of
--       Warranty Sale Entry   by its Sale Entry Date
--       Additional Entry      by its Sale Entry Date        (entry_at; "Add?" = No is left out)
--       Ownership Transfer    by its Transfer Date          (only one that gives a fresh warranty)
--       Solved Installation   by its Visit Entry Date       ("Warranty Start Date?" answered:
--                             Installation Call Solved Date -> starts on the solved date,
--                             one warranty period of the call's sale; Invoice Date -> the
--                             call's sale's own start and end)
--     The number comes from the SAME newest record, never the highest number.
--   CONTRACT (number, type, start, end) -- the newest Contract Entry Date.
--   SOLD THROUGH -- the latest transfer's, else the latest sale's.
--   PM VISITS -- the contract's, else the warranty record's.
--   ITEM STATUS (on read, so it is right today) -- warranty first (WGP), then an
--   active contract's type, else OGP. Active = started and not ended.
--   SAME DAY: the later TIMESTAMP wins; an exact tie goes transfer > contract >
--   sale for the owner, transfer > installation > additional entry > sale for the
--   warranty. A record with no date at all loses to every dated one.
--
-- WHAT IS NOT TOUCHED: public.products (Product Database) and Product Database
-- 2.0 -- this is a third structure beside them, as 2.0 was beside 1.0.
--
-- "STORE ALL THE DATA". The AppSheet dates this logic needs had no column:
--   ownership_transfers.transfer_at            -- the Transfer Date WITH its time
--                                                 (transfer_date keeps the day)
--   product_additional_entries.entry_at        -- the AE's Sale Entry Date
--   product_additional_entries.add_entry       -- its "Add?"
--   installation_warranty_starts.visit_entry_at -- the installation's Visit Entry Date
-- An upload kept unknown headings in `extra`; what is there is copied into the
-- new columns now (pd3_ts() reads the AppSheet spellings), and the uploads fill
-- them from here on. A row with neither stays NULL and loses to dated records --
-- never the day it was loaded, which would make every imported row "newest".
--
-- STORED LIKE 2.0 (0220/0223/0465): a materialised view rebuilt by
-- refresh_product_database_3_if_stale() every five minutes after any register
-- moves (statement-level stale flag), read through a gate that lets in only a
-- login with a profile. Rebuild on demand needs pd3.rebuild.
-- ===========================================================================

-- ---- 1. reading an AppSheet date ---------------------------------------------
-- "05-Oct-2026 11:35:00", "17-October-2023", "20/08/2026 11:17:59" (day first),
-- ISO. An India wall clock unless an offset is written. NULL when unreadable.
create or replace function public.pd3_ts(p text)
returns timestamptz language plpgsql stable set search_path = public as $$
declare v text := btrim(coalesce(p, '')); f text; t timestamp;
begin
  if v = '' then return null; end if;
  begin
    if v ~ '^\d{4}-\d{2}-\d{2}' then
      if v ~ '(Z|[+-]\d{2}(:?\d{2})?)$' and v ~ '\d:\d' then return v::timestamptz; end if;
      return v::timestamp at time zone 'Asia/Kolkata';
    end if;
    if    v ~ '^\d{1,2}/\d{1,2}/\d{4}'        then f := 'DD/MM/YYYY';
    elsif v ~ '^\d{1,2}-[A-Za-z]{4,}-\d{4}'   then f := 'DD-FMMonth-YYYY';
    elsif v ~ '^\d{1,2}-[A-Za-z]{3}-\d{4}'    then f := 'DD-Mon-YYYY';
    else return null;
    end if;
    if    v ~ '\d{1,2}:\d{2}:\d{2}' then f := f || ' HH24:MI:SS';
    elsif v ~ '\d{1,2}:\d{2}'       then f := f || ' HH24:MI';
    end if;
    t := to_timestamp(v, f)::timestamp;
    if extract(year from t) not between 1990 and 2100 then return null; end if;
    return t at time zone 'Asia/Kolkata';
  exception when others then
    return null;
  end;
end $$;
comment on function public.pd3_ts(text) is
  'An AppSheet date or date-time as an India wall clock (0529): dd-Mon-yyyy, dd-Month-yyyy, dd/mm/yyyy, ISO; NULL when unreadable.';

-- A heading kept in `extra`, matched ignoring case, spaces and punctuation.
create or replace function public.pd3_extra(payload jsonb, want text)
returns text language sql immutable as $$
  select payload ->> k
    from jsonb_object_keys(case when jsonb_typeof(payload) = 'object' then payload else '{}'::jsonb end) k
   where regexp_replace(lower(k), '[^a-z0-9]', '', 'g') = regexp_replace(lower(want), '[^a-z0-9]', '', 'g')
   limit 1;
$$;

-- ---- 2. the dates, stored --------------------------------------------------------
alter table public.ownership_transfers add column if not exists transfer_at timestamptz;
comment on column public.ownership_transfers.transfer_at is
  'The Transfer Date WITH its time, as the AppSheet export carries it (0529). transfer_date keeps the day; transferred_at is when RITHI recorded the row.';

alter table public.product_additional_entries add column if not exists entry_at timestamptz;
alter table public.product_additional_entries add column if not exists add_entry text;
comment on column public.product_additional_entries.entry_at is
  'The Additional Entry''s Sale Entry Date (0529) -- what Product Database 3.0 dates it by.';
comment on column public.product_additional_entries.add_entry is
  'The AppSheet "Add?" (0529). No leaves the entry out of Product Database 3.0''s warranty.';

alter table public.installation_warranty_starts add column if not exists visit_entry_at timestamptz;
comment on column public.installation_warranty_starts.visit_entry_at is
  'The installation call''s Visit Entry Date as loaded (0529). Product Database 3.0 dates a solved installation by it, else by the solving visit entered in RITHI.';

-- What an earlier upload kept in `extra`, into the columns. Only where empty.
update public.product_additional_entries
   set entry_at = public.pd3_ts(public.pd3_extra(extra, 'Sale Entry Date'))
 where entry_at is null and public.pd3_ts(public.pd3_extra(extra, 'Sale Entry Date')) is not null;
update public.product_additional_entries
   set add_entry = btrim(public.pd3_extra(extra, 'Add?'))
 where add_entry is null and nullif(btrim(coalesce(public.pd3_extra(extra, 'Add?'), '')), '') is not null;
update public.installation_warranty_starts
   set visit_entry_at = public.pd3_ts(public.pd3_extra(extra, 'Visit Entry Date'))
 where visit_entry_at is null and public.pd3_ts(public.pd3_extra(extra, 'Visit Entry Date')) is not null;

-- An Additional Entry made on the screen from now on is dated when it is made.
-- (Set AFTER the copy, so the rows already held are not all dated today.)
alter table public.product_additional_entries alter column entry_at set default now();

-- ---- 3. the store ------------------------------------------------------------------
drop materialized view if exists public.product_database_v3_mv cascade;
create materialized view public.product_database_v3_mv as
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
   where btrim(coalesce(i.product_name, '')) <> '' and btrim(coalesce(i.serial_number, '')) <> ''),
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
   where btrim(coalesce(i.product_name, '')) <> '' and btrim(coalesce(i.serial_number, '')) <> ''),
xf as (
  select public.machine_key(t.item_name, t.serial_number) as mk,
         btrim(t.item_name) as product_name, btrim(t.serial_number) as serial_number,
         t.id, nullif(btrim(coalesce(t.reference_no, '')), '') as reference_no,
         nullif(btrim(coalesce(t.to_party, '')), '') as party_name,
         nullif(btrim(coalesce(t.sold_through, '')), '') as sold_through,
         t.warranty_start as ws, t.warranty_end as we, t.warranty_months::numeric as wm,
         -- the Transfer Date; its time where the export carried one, else the
         -- time RITHI recorded it ONLY when that falls on the Transfer Date
         -- itself (an import's load time must never make a transfer "newest");
         -- no Transfer Date at all is undated and loses to every dated record
         coalesce(t.transfer_at,
                  case when (coalesce(t.transferred_at, t.created_at) at time zone 'Asia/Kolkata')::date = t.transfer_date
                       then coalesce(t.transferred_at, t.created_at) end) as ts,
         coalesce((t.transfer_at at time zone 'Asia/Kolkata')::date, t.transfer_date) as day
    from public.ownership_transfers t
   where btrim(coalesce(t.item_name, '')) <> '' and btrim(coalesce(t.serial_number, '')) <> ''),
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
   where btrim(coalesce(e.item_name, '')) <> '' and btrim(coalesce(e.serial_number, '')) <> ''),
sic as (
  select public.machine_key(w.product_name, w.serial) as mk, w.id, w.ucn,
         lower(btrim(coalesce(w.warranty_choice, ''))) as choice, w.solved_date,
         w.warranty_start as iws, w.warranty_end as iwe, w.period_months as iwm,
         coalesce(w.visit_entry_at, r.solved_entry) as ts,
         (coalesce(w.visit_entry_at, r.solved_entry) at time zone 'Asia/Kolkata')::date as day,
         nullif(btrim(coalesce(ic.warranty_number, '')), '') as call_sa
    from public.installation_warranty_starts w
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
         'Installation call ' || coalesce(ucn, '') ||
           case choice when 'installation call solved date' then ' (solved date)'
                       when 'invoice date' then ' (invoice date)' else '' end,
         ts, day, 3
    from sic_sale
   where iws is not null or (choice = 'installation call solved date' and solved_date is not null)
      or choice = 'invoice date'
  union all
  select mk, reference_no, ws, we, wm, null::integer,
         'Ownership transfer ' || coalesce(reference_no, '') || ' (fresh warranty)', ts, day, 4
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
                    where x.name_key = lower(btrim(o.party_name)) limit 1) pm_ on true;

create unique index product_database_v3_mv_key on public.product_database_v3_mv (machine_key);
revoke all on public.product_database_v3_mv from public, anon, authenticated;

-- ---- 4. when it was built, and whether a register has moved since -------------------
create table if not exists public.product_database_v3_state (
  only_row     boolean primary key default true check (only_row),
  refreshed_at timestamptz,
  rows_built   integer,
  refreshed_by uuid,
  stale        boolean not null default true
);
insert into public.product_database_v3_state (only_row) values (true) on conflict do nothing;
alter table public.product_database_v3_state enable row level security;
revoke all on public.product_database_v3_state from anon;

create or replace function public.product_database_3_reader_ok()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from public.profiles where id = auth.uid());
$$;
comment on function public.product_database_3_reader_ok() is
  'Product Database 3.0 gate (0529): true while the caller has a profile, i.e. is on the User Master.';
revoke all on function public.product_database_3_reader_ok() from public, anon;
grant execute on function public.product_database_3_reader_ok() to authenticated;

drop policy if exists pdv3_state_read on public.product_database_v3_state;
create policy pdv3_state_read on public.product_database_v3_state
  for select using ((select public.product_database_3_reader_ok()));
grant select on public.product_database_v3_state to authenticated;

do $$ begin
  if to_regprocedure('public.sys_columns_attach(regclass)') is not null then
    perform public.sys_columns_attach('public.product_database_v3_state'::regclass);
  end if;
end $$;

create or replace function public.pdv3_mark_stale()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.product_database_v3_state set stale = true where only_row and not stale;
  return null;   -- statement-level
end $$;
revoke execute on function public.pdv3_mark_stale() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'sale_entries', 'sale_items', 'contract_entries', 'contract_items',
    'product_additional_entries', 'ownership_transfers',
    'installation_warranty_starts', 'installation_calls', 'reports', 'parties'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists zz_pdv3_stale on public.%I', t);
      execute format(
        'create trigger zz_pdv3_stale after insert or update or delete on public.%I '
        'for each statement execute function public.pdv3_mark_stale()', t);
    end if;
  end loop;
end $$;

create or replace function public.refresh_product_database_3_if_stale()
returns text language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not exists (select 1 from public.product_database_v3_state where only_row and stale) then
    return 'up to date';
  end if;
  refresh materialized view concurrently public.product_database_v3_mv;
  select count(*) into n from public.product_database_v3_mv;
  update public.product_database_v3_state
     set refreshed_at = now(), rows_built = n, stale = false where only_row;
  return 'rebuilt ' || n || ' machines';
end $$;
revoke all on function public.refresh_product_database_3_if_stale() from public, anon;
grant execute on function public.refresh_product_database_3_if_stale() to authenticated;

create or replace function public.refresh_product_database_3()
returns timestamptz language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not (public.has_perm('pd3.rebuild') or public.is_admin()) then
    raise exception 'Your role may not rebuild Product Database 3.0.' using errcode = '42501';
  end if;
  refresh materialized view concurrently public.product_database_v3_mv;
  select count(*) into n from public.product_database_v3_mv;
  update public.product_database_v3_state
     set refreshed_at = now(), rows_built = n, refreshed_by = auth.uid(), stale = false
   where only_row;
  return (select refreshed_at from public.product_database_v3_state where only_row);
end $$;
revoke all on function public.refresh_product_database_3() from public, anon;
grant execute on function public.refresh_product_database_3() to authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'refresh-product-database-3') then
      perform cron.unschedule('refresh-product-database-3');
    end if;
    perform cron.schedule('refresh-product-database-3', '*/5 * * * *',
                          'select public.refresh_product_database_3_if_stale();');
  end if;
end $$;

-- ---- 5. what the screen reads --------------------------------------------------------
create or replace view public.product_database_v3_gate with (security_barrier = true) as
select m.* from public.product_database_v3_mv m
 where current_user not in ('anon', 'authenticated')
    or (select public.product_database_3_reader_ok());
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
refresh materialized view public.product_database_v3_mv;
update public.product_database_v3_state
   set refreshed_at = now(), rows_built = (select count(*) from public.product_database_v3_mv), stale = false
 where only_row;

-- ---- 6. who may open it: whoever may open 2.0, once ---------------------------------
do $$
declare n integer;
begin
  if exists (select 1 from public.one_time_fixes_done where name = '0529_product_database_3_keys') then
    return;
  end if;
  update public.app_roles ar
     set permissions = (
           select coalesce(jsonb_agg(distinct v), '[]'::jsonb)
             from (select jsonb_array_elements_text(ar.permissions) as v
                   union select 'mod:/product-database-3'
                   union select 'pd3.rebuild' where ar.permissions ? 'pd2.rebuild') u),
         updated_at = now()
   where jsonb_array_length(ar.permissions) > 0
     and ar.permissions ? 'mod:/product-database-2';
  get diagnostics n = row_count;
  insert into public.one_time_fixes_done (name, detail)
  values ('0529_product_database_3_keys',
          n || ' role(s) holding mod:/product-database-2 given mod:/product-database-3 (and pd3.rebuild where they hold pd2.rebuild)');
  raise notice '0529: % role(s) given Product Database 3.0', n;
end $$;
