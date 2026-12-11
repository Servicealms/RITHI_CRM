-- ===========================================================================
-- SO-2612-0066: KY641700 -> RKY641700 (REFURB) -- WHAT IS THERE NOW?
-- (READ-ONLY, CODES AND COUNTS ONLY -- NO NAMES; safe to run through the
-- workflow.)
--
--   The user, 2026-12-11: "so-2612-0066 - KY641700 - Change it to RKY641700
--   and fetch the Part Description as per RKY641700 - Mark it as Refurb".
--   Measured before the fix is written: the Stock Out's KY641700 line(s),
--   whether RKY641700 is in the Part Master, whether the engineer has already
--   booked either code (a rename would move the issue but not a consumption),
--   both hand stock balances, and Audit Mode (which refuses a refurbished
--   issue).
-- ===========================================================================
with d as (
  select dl.*, r.engineer, r.ucn, r.or_no
    from public.spare_dispatch_lines dl
    left join public.spare_request_lines l on l.id = dl.line_id
    left join public.spare_requests r on r.uid = l.request_uid
   where upper(btrim(dl.dispatch_uid)) = 'SO-2612-0066'),
k as (select * from d where upper(public.part_code(part)) = 'KY641700'),
e as (select distinct engineer from k where engineer is not null)
select row, what, val from (
  select 1 as row, 'Stock Out SO-2612-0066 exists' as what, (exists (select 1 from public.spare_dispatches where upper(btrim(uid)) = 'SO-2612-0066'))::text as val
  union all select 2, 'lines on it', count(*)::text from d
  union all select 3, 'lines with KY641700', count(*)::text from k
  union all select 4, 'lines already RKY641700', count(*)::text from d where upper(public.part_code(part)) = 'RKY641700'
  union all select 10 + row_number() over (order by id)::int, 'KY641700 line: id / qty / refurbished / received / OR / request line',
         id || ' / ' || qty || ' / ' || refurbished || ' / ' || (received_at is not null) || ' / ' || coalesce(or_no, '-') || ' / ' || coalesce(line_id::text, '-') from k
  union all select 20, 'part text on the line now', min(part) from k
  union all select 21, 'Part Master: KY641700 description', (select min(description) from public.parts where upper(btrim(code)) = 'KY641700')
  union all select 22, 'Part Master: RKY641700 rows', (select count(*)::text from public.parts where upper(btrim(code)) = 'RKY641700')
  union all select 23, 'Part Master: RKY641700 description', (select min(description) from public.parts where upper(btrim(code)) = 'RKY641700')
  union all select 24, 'Part Master: RKY641700 active', (select min(active::text) from public.parts where upper(btrim(code)) = 'RKY641700')
  union all select 30, 'engineers on these lines', count(*)::text from e
  union all select 31, 'consumption by that engineer: KY641700 rows (qty)',
         (select count(*) || ' (' || coalesce(sum(qty), 0) || ')' from public.spare_consumption c, e where c.engineer = e.engineer and upper(public.part_code(c.part)) = 'KY641700')
  union all select 32, '...of which on this request''s call', (select count(*)::text from public.spare_consumption c, k where c.engineer = k.engineer and c.ucn = k.ucn and upper(public.part_code(c.part)) = 'KY641700')
  union all select 33, 'consumption by that engineer: RKY641700 rows (qty)',
         (select count(*) || ' (' || coalesce(sum(qty), 0) || ')' from public.spare_consumption c, e where c.engineer = e.engineer and upper(public.part_code(c.part)) = 'RKY641700')
  -- by CODE: engineer_stock_available() matches the whole part text, so a
  -- bare code reads 0 whatever is held (this probe's first run did exactly that)
  union all select 34, 'hand stock now (by code): KY641700', (select coalesce(string_agg(b.on_hand::text, ','), 'no row') from public.handstock_balance b, e where b.engineer_key = public.handstock_key(e.engineer) and upper(b.part_code) = 'KY641700')
  union all select 35, 'hand stock now (by code): RKY641700', (select coalesce(string_agg(b.on_hand::text, ','), 'no row') from public.handstock_balance b, e where b.engineer_key = public.handstock_key(e.engineer) and upper(b.part_code) = 'RKY641700')
  union all select 36, '...KY641700: stock out / consumed / transfers in / out / returned', (select string_agg(b.stock_out || ' / ' || b.consumed || ' / ' || b.transferred_in || ' / ' || b.transferred_out || ' / ' || b.returned, ',') from public.handstock_balance b, e where b.engineer_key = public.handstock_key(e.engineer) and upper(b.part_code) = 'KY641700')
  union all select 37, '...RKY641700: stock out / consumed / transfers in / out / returned', (select string_agg(b.stock_out || ' / ' || b.consumed || ' / ' || b.transferred_in || ' / ' || b.transferred_out || ' / ' || b.returned, ',') from public.handstock_balance b, e where b.engineer_key = public.handstock_key(e.engineer) and upper(b.part_code) = 'RKY641700')
  union all select 40, 'Audit Mode on', coalesce(public.audit_mode(), false)::text
) x order by row;
