-- ===========================================================================
-- 0550 -- SO-2612-0066: KY641700 ISSUED AS RKY641700, REFURBISHED (the user,
-- 2026-12-11: "so-2612-0066 - KY641700 - Change it to RKY641700 and fetch the
-- Part Description as per RKY641700 - Mark it as Refurb").
--
-- Measured on the live project first (_so_2612_0066_ky641700.sql):
--   * SO-2612-0066 has three lines; one is KY641700 -- spare_dispatch_lines
--     2866, qty 1, not refurbished, not yet received, for OR-2611-0353
--     (request line 11348). The other two stay as they are.
--   * Part Master: RKY641700 exists and is active, described
--     MICROPROCESSOR BOARD-MT75 (as KY641700 is).
--   * The engineer's hand stock: KY641700 1 (this very line), RKY641700 0.
--     After: KY641700 0, RKY641700 1 -- neither goes below zero. None of the
--     engineer's KY641700 consumption is on this request's call.
--   * Audit Mode off (it refuses a refurbished issue).
--
-- What changes: the line's part becomes "RKY641700|<RKY641700's description
-- in the Part Master, read when this runs>" and refurbished = true -- exactly
-- what Stores would have written had it ticked Refurb when dispatching
-- (0064). The REQUEST line keeps KY641700: as in 0064, the request still says
-- what was asked for, and the issue says what was sent. The quantity does not
-- change, so the stock-cut guard has nothing to refuse; the row's before and
-- after are photographed by its record_audit trigger.
--
-- Matches the line's id AND its content, so a re-run, or a database where the
-- line differs, changes nothing. With Audit Mode on it changes nothing and
-- says so, rather than failing the whole migration run.
-- ===========================================================================
do $once$
declare v_desc text; n integer := 0;
begin
  if to_regclass('public.spare_dispatch_lines') is null or to_regclass('public.parts') is null then return; end if;

  select btrim(p.description) into v_desc
    from public.parts p where upper(btrim(p.code)) = 'RKY641700'
   order by p.active desc, p.id limit 1;

  if not exists (select 1 from public.spare_dispatch_lines
                  where id = 2866 and upper(btrim(dispatch_uid)) = 'SO-2612-0066'
                    and upper(public.part_code(part)) = 'KY641700' and qty = 1) then
    return;   -- a fresh build, or already done
  end if;
  if v_desc is null then
    raise notice '0550: RKY641700 is not in the Part Master -- SO-2612-0066 left as it is';
    return;
  end if;
  if coalesce(public.audit_mode(), false) then
    raise notice '0550: Audit Mode is on, which refuses a refurbished issue -- SO-2612-0066 left as it is';
    return;
  end if;

  update public.spare_dispatch_lines
     set part = 'RKY641700|' || v_desc, refurbished = true
   where id = 2866 and upper(btrim(dispatch_uid)) = 'SO-2612-0066'
     and upper(public.part_code(part)) = 'KY641700' and qty = 1;
  get diagnostics n = row_count;
  raise notice '0550: SO-2612-0066 line(s) now RKY641700 (refurbished): %', n;
end $once$;
