-- ===========================================================================
-- SO-2612-0066: KY641700 ISSUED AS RKY641700, REFURBISHED (0550).
--
--   The line becomes RKY641700 with the Part Master's description and the
--   Refurb mark; the request line still says KY641700; the other line on the
--   Stock Out stays; the engineer's balance moves from KY641700 to RKY641700;
--   the change is photographed; a re-run changes nothing; with Audit Mode on
--   it changes nothing.
--
-- Run ONCE after _stub.sql + every migration. Every error printed is labelled
-- `expect ERROR`.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off
update public.harness set uid = null, email = null;

insert into public.parts (code, description, item_detail, active) values
  ('KY641700', 'MICROPROCESSOR BOARD-MT75', 'KY641700|MICROPROCESSOR BOARD-MT75', true),
  ('RKY641700', 'MICROPROCESSOR BOARD-MT75 (R)', 'RKY641700|MICROPROCESSOR BOARD-MT75 (R)', true)
on conflict do nothing;

alter table public.spare_requests disable trigger user;
alter table public.spare_request_lines disable trigger user;
insert into public.spare_requests (id, uid, or_no, req_type, engineer, stage, status, handstock_reason)
overriding system value values
 (19353, 'WA-SO66-REQ', 'OR-2611-0353', 'HandStock', 'SO66 ENGINEER', 'Dispatched', 'Dispatched', 'test');
insert into public.spare_request_lines (id, request_uid, row_no, part, qty, dispatched_qty, stores_status, dispatched_at, line_uid)
overriding system value values
 (11348, 'WA-SO66-REQ', 1, 'KY641700|MICROPROCESSOR BOARD-MT75', 1, 1, 'Dispatched', now(), 'OR-2611-0353-01'),
 (11349, 'WA-SO66-REQ', 2, 'EM-887|OTHER PART', 1, 1, 'Dispatched', now(), 'OR-2611-0353-02');
alter table public.spare_requests enable trigger user;
alter table public.spare_request_lines enable trigger user;
insert into public.spare_dispatches (id, uid, dc_number, engineer, line_count, total_qty, dc_date, dispatched_at, dispatched_by)
overriding system value values (9066, 'SO-2612-0066', 'SO-2612-0066', 'SO66 ENGINEER', 2, 2, current_date, now(), 'STORES');
insert into public.spare_dispatch_lines (id, dispatch_uid, line_id, line_uid, part, qty) overriding system value values
 (2866, 'SO-2612-0066', 11348, 'OR-2611-0353-01', 'KY641700|MICROPROCESSOR BOARD-MT75', 1),
 (2867, 'SO-2612-0066', 11349, 'OR-2611-0353-02', 'EM-887|OTHER PART', 1);

\echo '--- with Audit Mode on, nothing changes'
insert into public.app_settings (key, value) values ('audit_mode', 'on')
on conflict (key) do update set value = 'on';
\i supabase/migrations/0550_so_2612_0066_rky641700_refurb.sql
select 'Audit Mode on: line left as it is' as t,
  public.audit_mode()
  and (select (part, refurbished) = ('KY641700|MICROPROCESSOR BOARD-MT75', false) from public.spare_dispatch_lines where id = 2866) as ok;
update public.app_settings set value = 'off' where key = 'audit_mode';

\i supabase/migrations/0550_so_2612_0066_rky641700_refurb.sql
select 'the line is RKY641700 with the Part Master description, marked Refurb' as t,
  (select (part, refurbished) = ('RKY641700|MICROPROCESSOR BOARD-MT75 (R)', true) from public.spare_dispatch_lines where id = 2866) as ok;
select 'the request line still says what was asked for' as t,
  (select part from public.spare_request_lines where id = 11348) = 'KY641700|MICROPROCESSOR BOARD-MT75' as ok;
select 'the other line on the Stock Out stays' as t,
  (select (part, refurbished) = ('EM-887|OTHER PART', false) from public.spare_dispatch_lines where id = 2867) as ok;
select 'the engineer now holds RKY641700, not KY641700' as t,
  coalesce((select on_hand from public.handstock_balance where part_code = 'RKY641700' and engineer_key = public.handstock_key('SO66 ENGINEER')), 0) = 1
  and coalesce((select on_hand from public.handstock_balance where part_code = 'KY641700' and engineer_key = public.handstock_key('SO66 ENGINEER')), 0) = 0 as ok;
select 'the change is photographed' as t,
  exists (select 1 from public.record_audit where table_name = 'spare_dispatch_lines' and record_key = 'OR-2611-0353-01' and op = 'UPDATE') as ok;

\i supabase/migrations/0550_so_2612_0066_rky641700_refurb.sql
select 'a re-run changes nothing more' as t,
  (select count(*) = 1 from public.record_audit where table_name = 'spare_dispatch_lines' and record_key = 'OR-2611-0353-01' and op = 'UPDATE') as ok;
