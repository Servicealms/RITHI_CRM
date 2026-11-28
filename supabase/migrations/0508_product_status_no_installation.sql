-- ===========================================================================
-- 0508  PRODUCT STATUS CHECK: INSTALLATION CALLS LEFT OUT; ENGINEER AND CALL
--       STATUS CARRIED FOR THE SEARCH
--
-- The user, 2026-11-28: "Ignore Installation Calls" -- an installation call is
-- neither listed nor updated (the judgement leaves it out, and
-- fix_product_status only ever writes what the judgement lists). And "Give a
-- Search like Field Call Register in Product Status Check": each call now
-- carries its engineer (Call Allocated To) and the status the register shows
-- (cancelled, else reopened, else open_state), so the screen can search by
-- them as the Field Call register does.
--
-- The OUT columns change, so the three readers are dropped and made again;
-- fix_product_status (0506) reads the judgement by column name and is left as
-- it is. Same grants as 0506 / 0507.
-- ===========================================================================

drop function if exists public.product_status_report();
drop function if exists public.product_status_mismatches();
drop function if exists public._product_status_judged();

create or replace function public._product_status_judged()
returns table (
  ucn text, register text, reg_date date, reg_at timestamptz, party_name text, product_name text, serial text,
  stored_status text, correct_status text,
  cover_ref text, late_ref text, late_kind text, late_entered_at timestamptz,
  engineer text, call_state text
)
language sql stable security definer set search_path = public as $$
  with c as (
    select k.ucn, k.call_type, k.reg_date, k.reg_at, k.party_name, k.product_name, k.serial, k.item_status,
           k.allocated_to,
           -- the state the register SHOWS (dbToCall): cancelled, else reopened, else open_state
           case when k.cancelled_at is not null then 'Cancelled' when k.reopened_at is not null then 'Reopened'
                else coalesce(k.open_state, '') end as call_state,
           public.machine_key(k.product_name, k.serial) as mk,
           coalesce(k.reg_date, current_date) as d,
           -- the registration moment: its time, else the end of its day (India)
           coalesce(k.reg_at, ((coalesce(k.reg_date, current_date) + 1)::timestamp at time zone 'Asia/Kolkata')) as at,
           (btrim(coalesce(k.serial, '')) = '' or btrim(coalesce(k.product_name, '')) = '') as blank
      from public.calls k
     where btrim(coalesce(k.ucn, '')) <> ''
       -- INSTALLATION CALLS ARE LEFT OUT (the user, 2026-11-28: "Ignore
       -- Installation Calls"): not listed, not updated.
       and upper(coalesce(k.call_type, '')) not like 'INSTALL%'
  ),
  w as (
    select public.machine_key(s.product_name, s.serial_number) as mk, s.sa_number as ref, s.warranty_start, s.warranty_end, s.sale_entry_date as entered
      from public.warranty_sale_details s
  ),
  x as (
    select public.machine_key(t.product_name, t.serial_number) as mk, t.mc_number as ref, t.contract_start, t.contract_end, t.contract_type,
           t.contract_entry_date as entered
      from public.contract_details t
  ),
  wr as (
    select distinct on (c.ucn) c.ucn, w.ref
      from c join w on w.mk = c.mk
     where not c.blank
       and coalesce(w.warranty_start, '-infinity'::date) <= c.d and w.warranty_end >= c.d
       and (w.entered is null or w.entered <= c.at)
     order by c.ucn, w.warranty_start desc nulls last, w.warranty_end desc
  ),
  -- WHAT WAS ENTERED AFTER THE CALL (the user, 2026-11-28: "Add the MC No and in
  -- the Next Column State that the Contract Entry was Made after the Call was
  -- Registered. Give the Contract Entry Time as well"): a contract, else a
  -- warranty, covering the registration date but entered after it -- the one
  -- that would count today and did not then. The latest-entered.
  lx as (
    select distinct on (c.ucn) c.ucn, x.ref, x.entered
      from c join x on x.mk = c.mk
     where not c.blank
       and coalesce(x.contract_start, '-infinity'::date) <= c.d and x.contract_end >= c.d
       and x.entered > c.at
     order by c.ucn, x.entered desc
  ),
  lw as (
    select distinct on (c.ucn) c.ucn, w.ref, w.entered
      from c join w on w.mk = c.mk
     where not c.blank
       and coalesce(w.warranty_start, '-infinity'::date) <= c.d and w.warranty_end >= c.d
       and w.entered > c.at
     order by c.ucn, w.entered desc
  ),
  cr as (
    select distinct on (c.ucn) c.ucn, x.contract_type, x.ref
      from c join x on x.mk = c.mk
     where not c.blank
       and coalesce(x.contract_start, '-infinity'::date) <= c.d and x.contract_end >= c.d
       and (x.entered is null or x.entered <= c.at)
     order by c.ucn, x.contract_start desc nulls last, x.contract_end desc
  )
  select c.ucn, c.call_type, c.reg_date, c.reg_at, c.party_name, c.product_name, c.serial,
         coalesce(c.item_status, ''),
         case when c.blank then 'OGP'
              when wr.ucn is not null then 'WGP'
              when cr.ucn is not null then coalesce(public.contract_cover_code(cr.contract_type), 'CONTRACT (TYPE NOT RECORDED)')
              else 'OGP' end,
         case when c.blank then null when wr.ucn is not null then wr.ref when cr.ucn is not null then cr.ref end,
         coalesce(lx.ref, lw.ref),
         case when lx.ucn is not null then 'Contract' when lw.ucn is not null then 'Warranty' end,
         coalesce(lx.entered, lw.entered),
         coalesce(c.allocated_to, ''), c.call_state
    from c
    left join wr on wr.ucn = c.ucn
    left join cr on cr.ucn = c.ucn
    left join lx on lx.ucn = c.ucn
    left join lw on lw.ucn = c.ucn
$$;
revoke execute on function public._product_status_judged() from public, anon, authenticated;

-- THE REPORT: every call whose stored status is not what it was at registration,
-- with the spare requests on it whose own status would change with it.
create or replace function public.product_status_mismatches()
returns table (
  ucn text, register text, reg_date date, reg_at timestamptz, party_name text, product_name text, serial text,
  stored_status text, correct_status text, spare_requests integer, spare_request_refs text,
  cover_ref text, late_ref text, late_note text, late_entered_at timestamptz,
  spares_requested integer, spares_consumed integer,
  engineer text, call_state text
)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._product_status_gate(false);
  return query
  with bad as (
    select j.* from public._product_status_judged() j
     where public.cover_code(j.stored_status) is distinct from public.cover_code(j.correct_status)
  ),
  sr as (
    select b.ucn, count(*)::int as n,
           string_agg(coalesce(nullif(r.or_no, ''), r.uid), ', ' order by r.uid) as refs
      from bad b
      join public.spare_requests r on upper(btrim(r.ucn)) = upper(btrim(b.ucn))
     where public.cover_code(coalesce(r.item_status, '')) is distinct from public.cover_code(b.correct_status)
     group by b.ucn
  ),
  -- EVERY SPARE REQUESTED on the call (whatever its status) and every spare
  -- CONSUMED on it -- RITHI's lines with a quantity (a voided line reads 0) and
  -- the historical consumption -- for the financial rule's exception.
  rq as (
    select b.ucn, count(*)::int as n
      from bad b join public.spare_requests r on upper(btrim(r.ucn)) = upper(btrim(b.ucn))
     group by b.ucn
  ),
  cs as (
    select b.ucn, count(*)::int as n
      from bad b join (
        -- QUALIFIED: a bare `ucn` here is also this function's OUT column.
        select sc.ucn from public.spare_consumption sc where coalesce(sc.qty, 0) > 0
        union all
        select sh.ucn from public.spare_consumption_history sh where coalesce(sh.qty, 0) > 0
      ) x on upper(btrim(x.ucn)) = upper(btrim(b.ucn))
     group by b.ucn
  )
  select b.ucn, b.register, b.reg_date, b.reg_at, b.party_name, b.product_name, b.serial,
         b.stored_status, b.correct_status, coalesce(sr.n, 0), coalesce(sr.refs, ''),
         coalesce(b.cover_ref, ''), coalesce(b.late_ref, ''),
         case when b.late_ref is not null then b.late_kind || ' entry made after the call was registered' else '' end,
         b.late_entered_at,
         coalesce(rq.n, 0), coalesce(cs.n, 0),
         b.engineer, b.call_state
    from bad b left join sr on sr.ucn = b.ucn
               left join rq on rq.ucn = b.ucn
               left join cs on cs.ucn = b.ucn
   order by b.reg_date desc nulls last, b.ucn;
end $$;
revoke execute on function public.product_status_mismatches() from public, anon;
grant execute on function public.product_status_mismatches() to authenticated;

create or replace function public.product_status_report()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) from public.product_status_mismatches() m
$$;
revoke execute on function public.product_status_report() from public, anon;
grant execute on function public.product_status_report() to authenticated;
