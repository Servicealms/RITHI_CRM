-- ===========================================================================
-- Undo a stock out (0563). Every "ok" must be t; lines marked "expect ERROR"
-- must fail. Acts as `authenticated`, so grants and policies are really asked.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off
insert into auth.users (id,email) values
 ('a1000000-0000-0000-0000-000000000001','uso_admin@x.com'),
 ('a1000000-0000-0000-0000-000000000002','uso_stores@x.com'),
 ('a1000000-0000-0000-0000-000000000003','uso_eng@x.com');
insert into public.profiles (id,email,full_name,role) values
 ('a1000000-0000-0000-0000-000000000001','uso_admin@x.com','Admin Asha','admin'),
 ('a1000000-0000-0000-0000-000000000002','uso_stores@x.com','Stores Sam','stores_incharge'),
 ('a1000000-0000-0000-0000-000000000003','uso_eng@x.com','USO ENG','engineer')
 on conflict (id) do update set full_name = excluded.full_name, role = excluded.role, email = excluded.email;
create or replace procedure public.be(p text) language plpgsql as $$
begin update public.harness set uid=(select id from auth.users where email=p), email=p; end $$;

insert into public.spare_requests (uid, engineer, engineer_email, req_type, item_status, party_name)
values ('USO1','USO ENG','uso_eng@x.com','Call Based','WGP','USO HOSPITAL');
insert into public.spare_request_lines (request_uid, part, qty, rm_approval, commercial_approval, nsm_approval, rm_by, rm_at) values
 ('USO1','USO-A|Cable',1,'Approved','Auto-Approved','Auto-Approved','RM Ravi',now()),
 ('USO1','USO-B|Sensor',1,'Approved','Auto-Approved','Auto-Approved','RM Ravi',now()),
 ('USO1','USO-C|Filter',3,'Approved','Auto-Approved','Auto-Approved','RM Ravi',now()),
 ('USO1','USO-D|Used',1,'Approved','Auto-Approved','Auto-Approved','RM Ravi',now());
create temp table before_dispatch as
  select id, part, stage, stores_status, dispatched_qty, dc_number, dispatch_uid, stock_out_no, dispatched_at, dispatched_by,
         courier, dispatch_remarks, rm_approval, rm_by, rm_at, commercial_approval, nsm_approval
    from public.spare_request_lines where request_uid = 'USO1';
create temp table so (k text, uid text);
grant all on so, before_dispatch to authenticated;

call public.be('uso_stores@x.com');
set role authenticated;
-- SO 1 carries A, B, one of C's three, and D; SO 2 the other two of C.
insert into so select 'one', (public.dispatch_spare_lines(
  array(select id from before_dispatch order by part), array[1,1,1,1]::numeric[], 'DTDC', 'first', current_date, '')).uid;
insert into so select 'two', (public.dispatch_spare_lines(
  array(select id from before_dispatch where part like 'USO-C%'), array[2]::numeric[], 'BLUEDART', 'second', current_date, '')).uid;
reset role;
select 'fixture: SO one has 4 lines, C is sent in full', (select count(*) from public.spare_dispatch_lines where dispatch_uid = (select uid from so where k='one')) = 4
   and (select stage from public.spare_request_lines where part = 'USO-C|Filter' and request_uid = 'USO1') = 'Dispatched' as ok;

\echo '--- 1. who may: an administrator by default, nobody else ---'
select 'no role holds the key', not exists (select 1 from public.app_roles where permissions ? 'stock_out.undo') as ok;
set role authenticated;
\echo 'expect ERROR: Stores may dispatch but not undo'
select public.undo_stock_out((select uid from so where k='one'), array(select id from public.spare_dispatch_lines where part = 'USO-A|Cable'), 'wrong part');
\echo 'expect ERROR: nor delete the line straight through the API'
delete from public.spare_dispatch_lines where part = 'USO-A|Cable';
reset role;
call public.be('uso_admin@x.com');
set role authenticated;
\echo 'expect ERROR: not even an administrator, past the undo'
delete from public.spare_dispatch_lines where part = 'USO-A|Cable';
\echo 'expect ERROR: a reason is needed'
select public.undo_stock_out((select uid from so where k='one'), array(select id from public.spare_dispatch_lines where part = 'USO-A|Cable'), '  ');
\echo 'expect ERROR: a line of another stock out is not on this one'
select public.undo_stock_out((select uid from so where k='two'), array(select id from public.spare_dispatch_lines where part = 'USO-A|Cable'), 'x');

\echo '--- 2. one spare removed: back to exactly the state before the dispatch ---'
select 'one removed', public.undo_stock_out((select uid from so where k='one'),
  array(select id from public.spare_dispatch_lines where part = 'USO-A|Cable'), 'Wrong part picked') = 1 as ok;
reset role;
select 'every column the dispatch touched reads as it did before', not exists (
  select 1 from public.spare_request_lines l join before_dispatch b on b.id = l.id
   where b.part = 'USO-A|Cable'
     and row(l.stage, l.stores_status, l.dispatched_qty, l.dc_number, l.dispatch_uid, l.stock_out_no, l.dispatched_at, l.dispatched_by, l.courier, l.dispatch_remarks,
             l.rm_approval, l.rm_by, l.rm_at, l.commercial_approval, l.nsm_approval)
         is distinct from
         row(b.stage, b.stores_status, b.dispatched_qty, b.dc_number, b.dispatch_uid, b.stock_out_no, b.dispatched_at, b.dispatched_by, b.courier, b.dispatch_remarks,
             b.rm_approval, b.rm_by, b.rm_at, b.commercial_approval, b.nsm_approval)) as ok;
select 'waiting at Pending Dispatch again', count(*) = 1 as ok from public.spare_pending_dispatch where part = 'USO-A|Cable' and qty = 1;
select 'the request reads Stores', stage = 'Stores' as ok from public.spare_requests where uid = 'USO1';
select 'off the DC, the Declaration and the Stock Out list', not exists (select 1 from public.spare_stock_out_lines where part = 'USO-A|Cable') as ok;
select 'the header counts what is left', line_count = 3 and total_qty = 3 as ok from public.spare_dispatches where uid = (select uid from so where k='one');
select 'out of the engineer''s hand stock', coalesce(sum(on_hand), 0) = 0 as ok from public.handstock_balance where part_code = 'USO-A';
select 'the others are untouched', count(*) = 1 as ok from public.spare_request_lines where part = 'USO-B|Sensor' and stage = 'Dispatched' and stock_out_no = (select uid from so where k='one');
select 'the note says who, what, why', removed_by = 'Admin Asha' and part = 'USO-A|Cable' and qty = 1 and reason = 'Wrong part picked' and removed_at is not null as ok
  from public.spare_stock_out_removals where stock_out_no = (select uid from so where k='one');
select 'the engineer is told', count(*) = 1 as ok from public.notifications where kind = 'spare_stock_out_undone' and body like '%USO-A|Cable%';

\echo '--- 3. a part-sent line keeps the shipment that stays ---'
set role authenticated;
select 'the second shipment of C removed', public.undo_stock_out((select uid from so where k='two'),
  array(select id from public.spare_dispatch_lines where dispatch_uid = (select uid from so where k='two')), 'Sent twice') = 1 as ok;
reset role;
select '2 of 3 are owed again, 1 still sent on the first stock out',
       stage = 'Stores' and dispatched_qty = 1 and courier = 'DTDC' and stock_out_no is null as ok
  from public.spare_request_lines where part = 'USO-C|Filter' and request_uid = 'USO1';
select 'the queue asks for 2', qty = 2 as ok from public.spare_pending_dispatch where part = 'USO-C|Filter';
select 'an emptied stock out stays, with its note', d.line_count = 0 and exists (select 1 from public.spare_stock_out_removals x where x.stock_out_no = d.uid) as ok
  from public.spare_dispatches d where d.uid = (select uid from so where k='two');

\echo '--- 4. what is refused, and nothing half-done ---'
update public.spare_dispatch_lines set received_at = now() where part = 'USO-B|Sensor';
set role authenticated;
\echo 'expect ERROR: acknowledged by the engineer'
select public.undo_stock_out((select uid from so where k='one'), array(select id from public.spare_dispatch_lines where dispatch_uid = (select uid from so where k='one')), 'all of it');
reset role;
select 'refused whole: three lines still on it', count(*) = 3 as ok from public.spare_dispatch_lines where dispatch_uid = (select uid from so where k='one');
-- The part has since left the engineer (a signed adjustment stands in for a use).
alter table public.handstock_adjustments disable trigger user;
insert into public.handstock_adjustments (engineer, part, qty, reason) values ('USO ENG', 'USO-D|Used', -1, 'fixture: used');
alter table public.handstock_adjustments enable trigger user;
select 'fixture: nothing of D left in hand', sum(on_hand) = 0 as ok from public.handstock_balance where part_code = 'USO-D';
set role authenticated;
\echo 'expect ERROR: the part has moved on'
select public.undo_stock_out((select uid from so where k='one'), array(select id from public.spare_dispatch_lines where part = 'USO-D|Used'), 'late');
reset role;
select 'refused whole: D is still on its stock out', count(*) = 1 as ok from public.spare_dispatch_lines where part = 'USO-D|Used';
create temp table was_closed as select closed_through from public.handstock_period;
update public.handstock_period set closed_through = current_date + 1;
set role authenticated;
\echo 'expect ERROR: inside a closed stock period'
select public.undo_stock_out((select uid from so where k='one'), array(select id from public.spare_dispatch_lines where part = 'USO-C|Filter'), 'old');
reset role;
update public.handstock_period set closed_through = (select closed_through from was_closed);

\echo '--- 5. it can be dispatched again, under a new number ---'
call public.be('uso_stores@x.com');
set role authenticated;
insert into so select 'three', (public.dispatch_spare_lines(array(select id from before_dispatch where part = 'USO-A|Cable'), null::numeric[], 'DTDC', '', current_date, '')).uid;
select 'a new stock out number', (select uid from so where k='three') not in (select uid from so where k in ('one','two')) as ok;
select 'Stores can read the note', count(*) = 2 as ok from public.spare_stock_out_removals;
\echo 'expect ERROR: and nobody can write one'
insert into public.spare_stock_out_removals (stock_out_no, dispatch_line_id, line_id, reason) values ('x', 1, 1, 'x');
\echo 'expect ERROR: or remove one'
delete from public.spare_stock_out_removals;
reset role;

\echo '--- 6. the tick on Roles & Permissions is enough for a dispatcher ---'
update public.app_roles set permissions = permissions || '["stock_out.undo"]'::jsonb where role = 'stores_incharge';
set role authenticated;
select 'Stores, once ticked', public.undo_stock_out((select uid from so where k='three'),
  array(select id from public.spare_dispatch_lines where dispatch_uid = (select uid from so where k='three')), 'again') = 1 as ok;
reset role;
