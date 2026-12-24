-- ===========================================================================
-- 0556 -- A CALL'S ITEM STATUS IS WORKED OUT BY THE DATABASE WHEN IT IS SAVED,
--         FROM THE PRODUCT DATABASE; PRODUCT STATUS CHECK READS EVERY SOURCE TOO
--
-- The user, 2026-12-23: "Even today, Products are getting incorrect Item
-- Status.. How is it happening?" ... "This is happening in call registration..
-- all down stream activities are getting impacted badly". And, on the first
-- draft of this file: "But the Product status should include Ownership
-- Transfer and also the call solved details right".
--
-- HOW IT HAPPENED. Nothing in the database set a call's Item Status. The call
-- form filled it from the DEVICE COPY of the Product Database and saved
-- whatever the form held. That copy is a snapshot: a warranty, contract or
-- transfer entered after the device last downloaded it is not in it, and a
-- machine not in the copy at all was picked by hand. So the status could be
-- wrong at the very moment of registration, and spare approvals, charging and
-- the KPIs followed it. Product Status Check (0506/0508) caught it afterwards,
-- but read only the warranty and contract registers -- not the ownership
-- transfer or the installation call -- so it judged by a narrower rule than the
-- Product Database itself.
--
-- THE CALL TAKES THE PRODUCT DATABASE'S ITEM STATUS, READ ON THE SERVER (the
-- user, on the second draft: "Instead of calculating again, can we simply use
-- what is there in Product Database?"). public.product_database (0239 and
-- later) already works out every machine's status for TODAY from the warranty
-- the machine wears -- which sync_product_machine keeps from the sale, the
-- installation call's solved date and an ownership transfer's fresh warranty --
-- and the contract naming its current owner. At the moment a call is saved,
-- today IS the registration date, so that is the call's status; what the form
-- held is discarded. A machine the Product Database does not hold, or a call
-- with no product or serial, is OGP. call_item_status_stamp, on field_calls and
-- pm_calls; installation calls are left alone, as Product Status Check leaves
-- them:
--   * INSERT of a call registered today or yesterday (India time), or with no
--     registration date -- a live registration. An OLDER call being loaded
--     keeps what it carries (today's Product Database is not its day);
--   * UPDATE that changes the product or serial of such a call.
-- Every other edit leaves the status alone, so Product Status Check's update
-- and an authorised hand correction stand.
--
-- PRODUCT STATUS CHECK cannot read the Product Database the same way: it judges
-- calls registered on OTHER days, and the Product Database answers only for
-- today. So it judges by _cover_at_registration() below -- the Product
-- Database's rule asked AS AT each call's registration moment, counting only
-- what had been entered by then (the user: "the Product status should include
-- Ownership Transfer and also the call solved details"):
--   WARRANTY the machine wears --
--     * the SALE (Warranty Register), latest-ending, entered by then; its start
--       replaced by the INSTALLATION CALL'S SOLVED DATE where the machine's
--       latest installation record (RITHI's installation_warranty_starts, or
--       the old installation details) chose "Installation Call Solved Date" and
--       was solved by then -- its end then the start plus the sale's period;
--     * a FRESH WARRANTY given on an OWNERSHIP TRANSFER (0383), the latest
--       entered by then, worn instead when it starts on or after the sale's
--       (or installation's) start;
--     * an Additional Entry's warranty, where the machine has no sale and the
--       entry adds the machine (Add Entry not No).
--   CONTRACT -- running on the registration date, entered by then (the
--     Contract Register, as the Product Database reads it), and naming the machine's
--     OWNER at that moment: the party of the latest OWNERSHIP TRANSFER entered
--     by then, else the sale's party. A machine with neither has no owner to
--     test, and any contract counts. Latest-started, then latest-ending.
--   THE STATUS -- the worn warranty running on the registration date -> WGP;
--     else the contract -> its cover (contract_cover_code) or CONTRACT (TYPE
--     NOT RECORDED); else OGP. No product or no serial -> OGP.
-- Machines matched by machine_key(product, serial), as the check matches.
--
-- _product_status_judged() (0508's body; only the correct status and its
-- reference change) asks _cover_at_registration() for every call. Its "entered
-- after the call" columns are unchanged.
-- ===========================================================================

create or replace function public._cover_at_registration(
  p_keys text[], p_products text[], p_serials text[], p_dates date[], p_ats timestamptz[])
returns table (key text, item_status text, cover_ref text)
-- PL/pgSQL, not SQL: a SQL function's body is checked when it is created, and
-- this one reads product_additional_entries.entry_at, which 0529 -- a LATER
-- module -- adds. Replayed on its own, this bundle must still create it.
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  with c as (
    select u.key,
           public.machine_key(u.product, u.serial) as mk,
           coalesce(u.d, (now() at time zone 'Asia/Kolkata')::date) as d,
           coalesce(u.at, ((coalesce(u.d, (now() at time zone 'Asia/Kolkata')::date) + 1)::timestamp at time zone 'Asia/Kolkata')) as at,
           (btrim(coalesce(u.serial, '')) = '' or btrim(coalesce(u.product, '')) = '') as blank
      from unnest(p_keys, p_products, p_serials, p_dates, p_ats) as u(key, product, serial, d, at)
  ),
  -- the SALE the machine carries, latest-ending, entered by then
  sale as (
    select distinct on (c.key) c.key, s.sa_number as ref, s.warranty_start as ws, s.warranty_end as we,
           coalesce(s.warranty_months, s.warranty_years * 12) as months,
           lower(btrim(coalesce(s.party_name, ''))) as party
      from c join public.warranty_sale_details s on public.machine_key(s.product_name, s.serial_number) = c.mk
     where not c.blank and (s.sale_entry_date is null or s.sale_entry_date <= c.at)
     order by c.key, s.warranty_end desc nulls last, s.id desc
  ),
  -- the INSTALLATION record, latest solved by then (machine_install_warranty_start's order)
  inst as (
    select distinct on (c.key) c.key,
           case when lower(btrim(coalesce(i.warranty_choice, ''))) = 'installation call solved date' then i.solved_date end as start
      from c join (
        select x.product_name, x.serial, x.warranty_choice, x.solved_date, x.call_solved_at, 1 as rithi, x.id
          from public.installation_warranty_starts x
        union all
        select o.product_name, o.serial, o.warranty_choice, o.solved_date, o.call_solved_at, 0, o.id
          from public.old_installation_details o
      ) i on public.machine_key(i.product_name, i.serial) = c.mk
     where not c.blank and i.solved_date is not null and i.solved_date <= c.d
       and (i.call_solved_at is null or i.call_solved_at <= c.at)
     order by c.key, i.solved_date desc, i.rithi desc, i.id desc
  ),
  -- an ADDITIONAL ENTRY, entered by then
  addl as (
    select distinct on (c.key) c.key, e.warranty_number, e.warranty_start, e.warranty_end,
           e.contract_number, e.contract_type, e.contract_start, e.contract_end,
           lower(btrim(coalesce(e.party_name, ''))) as party
      from c join public.product_additional_entries e on public.machine_key(e.item_name, e.serial_number) = c.mk
     where not c.blank and coalesce(e.entry_at, e.created_at) <= c.at
       and public.additional_entry_adds(e.add_entry)   -- only an entry that adds the machine (0326)
     order by c.key, coalesce(e.entry_at, e.created_at) desc, e.id desc
  ),
  -- OWNERSHIP TRANSFERS entered by then: the latest (the owner) and the latest with a fresh warranty
  ot as (
    select distinct on (c.key) c.key, lower(btrim(coalesce(x.to_party, ''))) as party
      from c join public.ownership_transfers x on public.machine_key(x.item_name, x.serial_number) = c.mk
     where not c.blank and coalesce(x.transferred_at, x.created_at, x.transfer_date::timestamptz) <= c.at
     order by c.key, coalesce(x.transferred_at, x.created_at, x.transfer_date::timestamptz) desc, x.id desc
  ),
  ft as (
    select distinct on (c.key) c.key, x.reference_no as ref, x.warranty_start as ws, x.warranty_end as we
      from c join public.ownership_transfers x on public.machine_key(x.item_name, x.serial_number) = c.mk
     where not c.blank and x.warranty_start is not null
       and coalesce(x.transferred_at, x.created_at, x.transfer_date::timestamptz) <= c.at
     order by c.key, coalesce(x.transferred_at, x.created_at, x.transfer_date::timestamptz) desc, x.id desc
  ),
  -- THE WARRANTY THE MACHINE WEARS (sync_product_machine's choice)
  worn as (
    select c.key,
           case when ft.ws is not null
                 and ft.ws >= coalesce(inst.start, sale.ws, addl.warranty_start, '-infinity'::date)
                  then ft.ref
                when sale.key is not null or inst.start is not null then sale.ref
                else nullif(addl.warranty_number, '') end as ref,
           case when ft.ws is not null
                 and ft.ws >= coalesce(inst.start, sale.ws, addl.warranty_start, '-infinity'::date)
                  then ft.ws
                when inst.start is not null then inst.start
                when sale.key is not null then sale.ws
                else addl.warranty_start end as ws,
           case when ft.ws is not null
                 and ft.ws >= coalesce(inst.start, sale.ws, addl.warranty_start, '-infinity'::date)
                  then ft.we
                when inst.start is not null and sale.months > 0 then public.cover_period_end(inst.start, sale.months)
                when inst.start is not null then sale.we
                when sale.key is not null then sale.we
                else addl.warranty_end end as we
      from c
      left join sale on sale.key = c.key
      left join inst on inst.key = c.key
      left join addl on addl.key = c.key
      left join ft   on ft.key   = c.key
     where not c.blank
  ),
  -- THE OWNER at that moment: the latest transfer's party, else the sale's
  owner as (
    select c.key, coalesce(nullif(ot.party, ''), nullif(sale.party, '')) as party
      from c left join ot on ot.key = c.key left join sale on sale.key = c.key
  ),
  -- THE CONTRACT naming that owner, running on the day, entered by then
  con as (
    select distinct on (k.key) k.key, k.ref, k.contract_type
      from (
        select c.key, x.mc_number as ref, x.contract_type, x.contract_start as cs, x.contract_end as ce,
               lower(btrim(coalesce(x.party_name, ''))) as party
          from c join public.contract_details x on public.machine_key(x.product_name, x.serial_number) = c.mk
         where not c.blank
           and coalesce(x.contract_start, '-infinity'::date) <= c.d and x.contract_end >= c.d
           and (x.contract_entry_date is null or x.contract_entry_date <= c.at)
      ) k
      join owner o on o.key = k.key
     where o.party is null or k.party = o.party
     order by k.key, k.cs desc nulls last, k.ce desc
  )
  select c.key,
         case when c.blank then 'OGP'
              when coalesce(w.ws, '-infinity'::date) <= c.d and w.we >= c.d then 'WGP'
              when con.key is not null then coalesce(public.contract_cover_code(con.contract_type), 'CONTRACT (TYPE NOT RECORDED)')
              else 'OGP' end,
         case when c.blank then null
              when coalesce(w.ws, '-infinity'::date) <= c.d and w.we >= c.d then w.ref
              when con.key is not null then con.ref end
    from c
    left join worn w on w.key = c.key
    left join con on con.key = c.key;
end $$;
revoke execute on function public._cover_at_registration(text[], text[], text[], date[], timestamptz[]) from public, anon, authenticated;
comment on function public._cover_at_registration(text[], text[], text[], date[], timestamptz[]) is
  'A machine''s cover AS AT a call''s registration (0556): the warranty it wears (sale, installation solved date, ownership-transfer fresh warranty, additional entry) and the contract naming its owner then, counting only what was entered by that moment.';

-- One machine, today: the Product Database's own answer.
create or replace function public.call_status_from_product_database(p_product text, p_serial text)
returns text
language sql stable security definer set search_path = public as $$
  select case
           when btrim(coalesce(p_product, '')) = '' or btrim(coalesce(p_serial, '')) = '' then 'OGP'
           else coalesce((select nullif(btrim(v.item_status), '') from public.product_database v
                           where v.machine_key = lower(btrim(p_product)) || '|' || lower(btrim(p_serial))
                           limit 1), 'OGP')
         end
$$;
revoke execute on function public.call_status_from_product_database(text, text) from public, anon, authenticated;
comment on function public.call_status_from_product_database(text, text) is
  'The Item Status the Product Database gives a machine today (0556); OGP for a machine it does not hold or a blank product/serial. What a call takes when it is saved.';

-- ---- the stamp ---------------------------------------------------------------
create or replace function public.call_item_status_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if upper(coalesce(new.call_type, '')) like 'INSTALL%' then return new; end if;
  -- a live registration only: today's Product Database is not an older call's day
  if new.reg_date is not null and new.reg_date < v_today - 1 then return new; end if;
  if tg_op = 'UPDATE'
     and lower(btrim(coalesce(new.product_name, ''))) = lower(btrim(coalesce(old.product_name, '')))
     and lower(btrim(coalesce(new.serial, ''))) = lower(btrim(coalesce(old.serial, ''))) then
    return new;
  end if;
  new.item_status := public.call_status_from_product_database(new.product_name, new.serial);
  return new;
end $$;
revoke execute on function public.call_item_status_stamp() from public, anon, authenticated;

drop trigger if exists zzy_call_item_status on public.field_calls;
create trigger zzy_call_item_status before insert or update on public.field_calls
  for each row execute function public.call_item_status_stamp();
drop trigger if exists zzy_call_item_status on public.pm_calls;
create trigger zzy_call_item_status before insert or update on public.pm_calls
  for each row execute function public.call_item_status_stamp();

-- ---- Product Status Check judges by the same rule ------------------------------
-- 0508's body, read out of a database built from every migration: the correct
-- status and its reference now come from _cover_at_registration(); the "entered
-- after the call" columns are as they were.
create or replace function public._product_status_judged()
returns table (
  ucn text, register text, reg_date date, reg_at timestamptz, party_name text, product_name text, serial text,
  stored_status text, correct_status text,
  cover_ref text, late_ref text, late_kind text, late_entered_at timestamptz,
  engineer text, call_state text
)
language sql stable security definer set search_path = public
-- HASH JOINS FOR THE WHOLE REGISTER: the planner cannot see how many calls the
-- arrays hold and plans for ten, which sent every call through a loop over the
-- registers -- 24 s for 30,000 calls, measured; 0.5 s with nested loops off.
-- Set HERE, not on _cover_at_registration(), because for ONE call (the trigger)
-- the loops are the fast plan: 7 ms against 32 ms.
set enable_nestloop = off
as $$
  with c as (
    select k.ucn, k.call_type, k.reg_date, k.reg_at, k.party_name, k.product_name, k.serial, k.item_status,
           k.allocated_to,
           case when k.cancelled_at is not null then 'Cancelled' when k.reopened_at is not null then 'Reopened'
                else coalesce(k.open_state, '') end as call_state,
           public.machine_key(k.product_name, k.serial) as mk,
           coalesce(k.reg_date, current_date) as d,
           coalesce(k.reg_at, ((coalesce(k.reg_date, current_date) + 1)::timestamp at time zone 'Asia/Kolkata')) as at,
           (btrim(coalesce(k.serial, '')) = '' or btrim(coalesce(k.product_name, '')) = '') as blank
      from public.calls k
     where btrim(coalesce(k.ucn, '')) <> ''
       and upper(coalesce(k.call_type, '')) not like 'INSTALL%'
  ),
  judged as (
    select j.key as ucn, j.item_status, j.cover_ref
      from public._cover_at_registration(
             (select array_agg(ucn order by ucn) from c),
             (select array_agg(product_name order by ucn) from c),
             (select array_agg(serial order by ucn) from c),
             (select array_agg(reg_date order by ucn) from c),
             (select array_agg(reg_at order by ucn) from c)) j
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
  )
  select c.ucn, c.call_type, c.reg_date, c.reg_at, c.party_name, c.product_name, c.serial,
         coalesce(c.item_status, ''),
         coalesce(j.item_status, 'OGP'),
         j.cover_ref,
         coalesce(lx.ref, lw.ref),
         case when lx.ucn is not null then 'Contract' when lw.ucn is not null then 'Warranty' end,
         coalesce(lx.entered, lw.entered),
         coalesce(c.allocated_to, ''), c.call_state
    from c
    left join judged j on j.ucn = c.ucn
    left join lx on lx.ucn = c.ucn
    left join lw on lw.ucn = c.ucn
$$;
revoke execute on function public._product_status_judged() from public, anon, authenticated;
