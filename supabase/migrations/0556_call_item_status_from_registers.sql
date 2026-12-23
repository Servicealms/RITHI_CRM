-- ===========================================================================
-- 0556 -- A CALL'S ITEM STATUS IS WORKED OUT BY THE DATABASE WHEN IT IS SAVED
--
-- The user, 2026-12-23: "Even today, Products are getting incorrect Item
-- Status.. How is it happening?" ... "This is happening in call registration..
-- all down stream activities are getting impacted badly".
--
-- HOW IT HAPPENED. Nothing in the database set a call's Item Status. The call
-- form filled it from the DEVICE COPY of the Product Database (itemStatusToday
-- on the cached machine, v0.10.269) and saved whatever the form held. That
-- copy is a snapshot: a warranty or contract entered, corrected or extended
-- after the device last downloaded it is not in it, and the machine row holds
-- ONE warranty and ONE contract where the registers can hold several. Where
-- the machine was not in the copy at all, the field was left open and picked
-- by hand. So the status saved could differ from the registers at the very
-- moment of registration -- which is exactly what Product Status Check
-- (0506/0508) then reports, and everything downstream (spare approvals, the
-- Commercial and NSM stages, charging, the KPIs) follows the wrong value.
--
-- THE FIX. The database decides, by Product Status Check's own rule, so the
-- two can no longer disagree: call_status_at_registration() --
--   * no product or no serial -> OGP;
--   * a warranty running on the registration date and ENTERED by the
--     registration moment (or with no entry time) -> WGP;
--   * else such a contract, latest-started then latest-ending -> its cover
--     (contract_cover_code), or CONTRACT (TYPE NOT RECORDED);
--   * else OGP.
-- Matching is by machine_key(product, serial), as the check matches.
--
-- WHEN (call_item_status_stamp, on field_calls and pm_calls; installation
-- calls are left alone, as the check leaves them -- their warranty starts
-- at installation):
--   * INSERT of a call registered today or yesterday (India time), or with no
--     registration date -- a live registration. What the form sent is
--     discarded. An OLDER call being loaded (history, a bulk import) keeps the
--     status it carries: the registers may not hold the cover it had then,
--     and Product Status Check is where those are reviewed;
--   * UPDATE that changes the product or the serial -- a different machine
--     has a different cover; the status follows, judged at the call's own
--     registration moment.
-- Every other edit leaves the status alone, so Product Status Check's update
-- and an authorised hand correction stand.
--
-- The trigger runs AFTER the edit guards (zz_*) -- they judge what the caller
-- sent, not what the database derives -- and before cover_code's normaliser
-- would matter (the values are already in the vocabulary).
-- ===========================================================================

create or replace function public.call_status_at_registration(
  p_product text, p_serial text, p_reg_date date, p_reg_at timestamptz)
returns text
language sql stable security definer set search_path = public as $$
  with k as (
    select public.machine_key(p_product, p_serial) as mk,
           coalesce(p_reg_date, (now() at time zone 'Asia/Kolkata')::date) as d,
           coalesce(p_reg_at,
                    ((coalesce(p_reg_date, (now() at time zone 'Asia/Kolkata')::date) + 1)::timestamp at time zone 'Asia/Kolkata')) as at,
           (btrim(coalesce(p_serial, '')) = '' or btrim(coalesce(p_product, '')) = '') as blank
  ),
  w as (
    select 1 from k, public.warranty_sale_details s
     where not k.blank and public.machine_key(s.product_name, s.serial_number) = k.mk
       and coalesce(s.warranty_start, '-infinity'::date) <= k.d and s.warranty_end >= k.d
       and (s.sale_entry_date is null or s.sale_entry_date <= k.at)
     limit 1
  ),
  c as (
    select x.contract_type from k, public.contract_details x
     where not k.blank and public.machine_key(x.product_name, x.serial_number) = k.mk
       and coalesce(x.contract_start, '-infinity'::date) <= k.d and x.contract_end >= k.d
       and (x.contract_entry_date is null or x.contract_entry_date <= k.at)
     order by x.contract_start desc nulls last, x.contract_end desc
     limit 1
  )
  select case
           when (select blank from k) then 'OGP'
           when exists (select 1 from w) then 'WGP'
           when exists (select 1 from c) then
             coalesce(public.contract_cover_code((select contract_type from c)), 'CONTRACT (TYPE NOT RECORDED)')
           else 'OGP'
         end
$$;
revoke execute on function public.call_status_at_registration(text, text, date, timestamptz) from public, anon, authenticated;
comment on function public.call_status_at_registration(text, text, date, timestamptz) is
  'Product Status Check''s rule for one call (0556): the cover running on the registration date among the warranty and contract entries made by the registration moment.';

create or replace function public.call_item_status_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if upper(coalesce(new.call_type, '')) like 'INSTALL%' then return new; end if;
  if tg_op = 'INSERT' then
    if new.reg_date is not null and new.reg_date < v_today - 1 then return new; end if;
  else
    if public.machine_key(new.product_name, new.serial) is not distinct from public.machine_key(old.product_name, old.serial) then
      return new;
    end if;
  end if;
  new.item_status := public.call_status_at_registration(new.product_name, new.serial, new.reg_date, new.reg_at);
  return new;
end $$;
revoke execute on function public.call_item_status_stamp() from public, anon, authenticated;

drop trigger if exists zzy_call_item_status on public.field_calls;
create trigger zzy_call_item_status before insert or update on public.field_calls
  for each row execute function public.call_item_status_stamp();
drop trigger if exists zzy_call_item_status on public.pm_calls;
create trigger zzy_call_item_status before insert or update on public.pm_calls
  for each row execute function public.call_item_status_stamp();
