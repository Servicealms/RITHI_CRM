-- ===========================================================================
-- 0534 — TRANSFERS WITH NO WARRANTY CARRY THE SALE'S, ONCE.
--
--   The user, 2026-12-10, asked "Should I fill in a warranty, once, for the
--   roughly 25 transfers made in RITHI that have none?" -- "yes".
--
-- 0531's ownership_transfer_carries_warranty() gives a transfer saved with no
-- warranty start the machine's latest Warranty Sale Entry (start, period,
-- PM visits, SA number) -- but only when the row is SAVED, so transfers made
-- before it kept none. This touches each of them once, and the trigger does
-- the rest, by the same rule as a new transfer: nothing is invented here.
--
-- EVERY transfer with no start is touched, not only those made in RITHI,
-- because nothing on a row says reliably where it came from -- and for an
-- uploaded row it is the very value a fresh upload of it gets from the same
-- trigger. A machine with no sale, or a sale with no start or period, is left
-- with no warranty, as before.
--
-- The other triggers on the table recompute (the machine's party, sold
-- through, its Product Database row) from what is filed, so re-running them
-- changes nothing that was right.
--
-- Once only (one_time_fixes_done '0534_transfer_warranty_filled'), so a later
-- re-run of the bundle never fills a transfer somebody deliberately cleared.
-- ===========================================================================

do $$
declare before_n integer; filled integer;
begin
  if exists (select 1 from public.one_time_fixes_done where name = '0534_transfer_warranty_filled') then
    raise notice '0534: transfers were given the sale''s warranty before -- not touched again';
    return;
  end if;
  select count(*) into before_n from public.ownership_transfers where warranty_start is null;
  -- A no-op assignment: the BEFORE UPDATE trigger fills the warranty.
  update public.ownership_transfers set warranty_start = null where warranty_start is null;
  select before_n - count(*) into filled from public.ownership_transfers where warranty_start is null;
  insert into public.one_time_fixes_done (name, detail)
  values ('0534_transfer_warranty_filled',
          format('%s of %s transfer(s) with no warranty now carry the sale''s; the rest have no sale warranty to carry',
                 filled, before_n));
  raise notice '0534: % of % transfer(s) with no warranty now carry the sale''s', filled, before_n;
end $$;
