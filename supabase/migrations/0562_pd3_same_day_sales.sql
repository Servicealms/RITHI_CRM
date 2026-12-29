-- 0562 · PRODUCT DATABASE 3.0: TWO WARRANTY SALES WITH THE SAME TIMESTAMP.
--
-- Raised 2026-12-29 on CPX CARE 1116 (two sales entered 27-Mar-2019, SA6327
-- and SA6075; the Product Database shows SA6327, 3.0 SA6075). The user settled
-- the rule: "rule is always this - whichever entry was made last [Timestamp]".
-- So a later Sale Entry timestamp still wins. What was missing was the EXACT
-- tie: both sales rank alike, and the pick between them was arbitrary. Of a
-- machine's sales entered at the same moment, the higher SA number is taken
-- (issued in order, so made later), then the higher row id. Used for the
-- owner, the warranty and the invoice. pd3_compute() is otherwise 0549's.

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
-- TWO SALES OF ONE MACHINE WITH THE SAME TIMESTAMP (0562). The rule is the
-- user's, always: "whichever entry was made last [Timestamp]". Two Warranty
-- Sale Entries share the kind, so only the timestamp separates them; where it
-- is EXACTLY equal (an import carrying the day alone) the pick used to be
-- arbitrary. The higher SA number goes first then, since SA numbers are issued
-- in order, so the higher was made later. Nothing else changes: a later
-- timestamp always wins, whatever the SA numbers or warranty dates.
sale_day as (
  select distinct on (mk, day) * from sale
   order by mk, day, ts desc nulls last,
            nullif(regexp_replace(coalesce(sa_number, ''), '\D', '', 'g'), '')::numeric desc nulls last,
            id desc),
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
  select mk, party_name, 'Warranty sale ' || coalesce(sa_number, '') as src, ts, day, 1 as rnk, null::text as ot_number from sale_day where party_name is not null
  union all
  select mk, party_name, 'Contract ' || coalesce(mc_number, ''), ts, day, 2, null from con where party_name is not null
  union all
  -- the transfer's OT number travels with it: when this transfer is the owner,
  -- it is the machine's Warranty Number (0549)
  select mk, party_name, 'Ownership transfer ' || coalesce(reference_no, ''), ts, day, 3, reference_no from xf where party_name is not null),
owner as (
  select distinct on (mk) * from owner_ev
   order by mk, day desc nulls last, ts desc nulls last, rnk desc),
warr_ev as (
  select mk, sa_number as num, ws, we, wm, pm, 'Warranty sale ' || coalesce(sa_number, '') as src, ts, day, 1 as rnk
    from sale_day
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
  select distinct on (mk) * from sale_day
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
  -- THE OWNER IS FROM AN OWNERSHIP TRANSFER -> ITS OT NUMBER (0549, the user
  -- 2026-12-11: "Show the OT Number if the owner is from OT and not the SA
  -- number"); a transfer with no OT number, or any other owner, keeps the
  -- warranty record's own number. Only the NUMBER: the dates still come from
  -- the warranty record (warranty_from), which 0547 makes the transfer's own
  -- SA's dates when it brought no new warranty date.
  coalesce(case when o.rnk = 3 then nullif(btrim(o.ot_number), '') end, w.num) as warranty_number,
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

-- Every stored row recomputed under the rule.
do $$ begin perform public.pd3_rebuild_all(); end $$;
