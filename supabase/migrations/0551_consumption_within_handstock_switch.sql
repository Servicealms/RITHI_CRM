-- ===========================================================================
-- 0551 -- BOOKING A SPARE BEYOND THE HAND STOCK BECOMES AN ADMIN SWITCH.
--
-- The user, 2026-12-19: "In Consumption, Engineers are allowed to Add Spares
-- even if that is not present in Handstock. I want a Admin Config to Enable /
-- Disable this. If Enabled - Engineers can add Spares even if they dont have it
-- in Handstock, if Disabled then it is restricted to what is present in their
-- Handstock with Qty."
--
-- THE SETTING is app_settings 'consumption.allow_beyond_handstock', 'on' or
-- 'off', written from Admin Config by a holder of config.manage (0047's write
-- policy -- nothing new to grant). A project that has never set it reads ON:
-- that is how 0401 left every project, so applying this changes nothing until
-- an administrator switches it off.
--
-- SWITCHED OFF, consumption_reconcile_guard refuses a visit line larger than
-- the engineer's balance (handstock_balance, the balance the form shows).
-- NOT AFFECTED, deliberately:
--   * a RECONCILIATION (source 'Reconciliation') -- the Spare Coordinator's
--     tool for a part fitted and never reported; it is not an engineer's visit,
--     and refusing it would leave the correction unrecordable;
--   * an IMPORTED line (source_ref set) -- it returns before the balance check,
--     as it always has: a record of what was used, not a request;
--   * a LABOUR charge (0413) -- never held, so it has no balance;
--   * consumption_adjust_guard (raising a saved line) -- it already demands a
--     reason, which is a reconciliation's edit, not a visit's.
-- The negative-stock notification (0401) still fires wherever a line is booked
-- past the balance, which with the switch off means a reconciliation only.
--
-- The guard body was READ OUT OF A DATABASE built from every migration (0401's
-- is the latest) and only the new refusal is added in front of 0401's notice.
-- ===========================================================================

create or replace function public.consumption_beyond_handstock_allowed()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select lower(btrim(s.value)) <> 'off'
       from public.app_settings s
      where s.key = 'consumption.allow_beyond_handstock'),
    true);
$$;
comment on function public.consumption_beyond_handstock_allowed() is
  'True unless Admin Config has switched off booking a spare beyond the engineer''s hand stock (app_settings consumption.allow_beyond_handstock = off, 0551). Never set reads true, the 0401 behaviour.';
revoke execute on function public.consumption_beyond_handstock_allowed() from public, anon;
grant execute on function public.consumption_beyond_handstock_allowed() to authenticated;

CREATE OR REPLACE FUNCTION public.consumption_reconcile_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare avail numeric; is_recon boolean;
begin
  is_recon := coalesce(new.source, 'Report') = 'Reconciliation';

  if coalesce(new.qty, 0) <= 0 then
    raise exception 'Quantity must be more than zero';
  end if;

  -- Everything is required on a hand-booked line: whose stock it came off,
  -- what was used, and why. A stock adjustment with no stated reason is not
  -- auditable, which is the point of flagging these separately.
  if is_recon then
    if coalesce(btrim(new.ucn), '') = '' then
      raise exception 'A reconciliation needs the UCN of the call the spare was used on';
    end if;
    if not exists (select 1 from public.calls c where c.ucn = btrim(new.ucn)) then
      raise exception 'No call found with UCN % — check the number', btrim(new.ucn);
    end if;
    if coalesce(btrim(new.engineer), '') = '' then
      raise exception 'A reconciliation needs the engineer whose hand stock the spare came off';
    end if;
    if coalesce(btrim(new.part), '') = '' then
      raise exception 'A reconciliation needs the part';
    end if;
    if coalesce(btrim(new.remarks), '') = '' then
      raise exception 'A reconciliation needs a reason (why the spare is being booked by hand)';
    end if;
  end if;

  -- An imported line is a record, not a request: it says what was used, and the
  -- issues that covered it may be in a file that is not loaded yet.
  if coalesce(btrim(new.source_ref), '') <> '' then
    return new;
  end if;

  -- THE BALANCE CHECK — every line, however it was written. Skipped only when
  -- the row names no engineer or no part, where there is no balance to check.
  if coalesce(btrim(new.engineer), '') = '' or coalesce(btrim(new.part), '') = '' then
    return new;
  end if;

  select coalesce(b.on_hand, 0) into avail
    from public.handstock_balance b
   where b.engineer_key = public.handstock_key(new.engineer)
     and b.part_code    = public.part_code(new.part);

  -- THE ADMIN SWITCH (0551, the user, 2026-12-19): "I want a Admin Config to
  -- Enable / Disable this. If Enabled - Engineers can add Spares even if they
  -- dont have it in Handstock, if Disabled then it is restricted to what is
  -- present in their Handstock with Qty." Switched OFF, a VISIT line larger
  -- than the balance is refused here, as 0061 did. A reconciliation is not an
  -- engineer's visit -- it is the Spare Coordinator recording a part fitted
  -- and never reported -- so it keeps 0401's rule whatever the switch says;
  -- and a labour charge is never held (0413), so it has no balance to exceed.
  if not is_recon
     and not public.consumption_beyond_handstock_allowed()
     and not (public.part_code(new.part) = any (public.labour_part_codes()))
     and coalesce(avail, 0) < new.qty then
    raise exception '% has % of % in hand, so % cannot be consumed. Booking a spare beyond the hand stock is switched off in Admin Config.',
      btrim(new.engineer),
      trim(to_char(coalesce(avail, 0), 'FM999999990.##')),
      public.part_code(new.part),
      trim(to_char(new.qty, 'FM999999990.##'));
  end if;

  -- NO LONGER A REFUSAL (0401, the user, 2026-10-08: "Allow even if it's
  -- negative but notify the Spare Coordinator about the negative spare").
  -- The line is booked as reported and the hand stock goes below zero; every
  -- active Spare Coordinator is told, so the stock is corrected afterwards
  -- rather than the consumption being refused beforehand.
  if coalesce(avail, 0) < new.qty then
    perform public.notify_negative_handstock(
      new.engineer, new.part, coalesce(avail, 0), new.qty, new.ucn,
      case when is_recon then 'Reconciliation' else 'Visit' end);
  end if;
  return new;
end $function$;
