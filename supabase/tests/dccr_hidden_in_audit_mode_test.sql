-- ===========================================================================
-- 0524: DCCR records marked hidden leave the DCCR while Audit Mode is on, and
-- come back when it is off. Marking needs review.audit_hide and is refused
-- during an audit; the list itself cannot be read during an audit.
-- Every error printed is labelled `expect ERROR` -- anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

insert into public.app_roles (role, label, permissions) values
 ('ahider', 'Audit Hider', '["mod:/daily-review","calls.view","data.view_all","review.edit","review.audit_hide"]'::jsonb),
 ('areader', 'Audit Reader', '["mod:/daily-review","calls.view","data.view_all","review.edit"]'::jsonb)
on conflict (role) do update set permissions = excluded.permissions;
insert into auth.users (id,email) values
 ('ad000000-0000-0000-0000-000000000001','a-hider@x.com'),
 ('ad000000-0000-0000-0000-000000000002','a-reader@x.com')
on conflict do nothing;
insert into public.profiles (id,email,full_name,role) values
 ('ad000000-0000-0000-0000-000000000001','a-hider@x.com','A Hider','ahider'),
 ('ad000000-0000-0000-0000-000000000002','a-reader@x.com','A Reader','areader')
on conflict (id) do update set role = excluded.role;
insert into public.field_calls (ucn, call_number, call_type, party_name, product_name, allocated_to, reg_date) values
 ('AH-1','CN-AH-1','Field Call','Hospital H','MONNAL T60','Somebody', current_date),
 ('AH-2','CN-AH-2','Field Call','Hospital H','MONNAL T60','Somebody', current_date);
insert into public.app_settings (key, value) values ('audit_mode', 'off')
on conflict (key) do update set value = 'off';

create or replace procedure public.be(p text) language plpgsql as $$
begin update public.harness set uid = (select id from auth.users where email = p), email = p; end $$;
grant select on public.harness to authenticated;

\echo '--- 1. the keyholder marks AH-1; with Audit Mode off both still show ---'
call public.be('a-hider@x.com');
set role authenticated;
select public.set_dccr_audit_hidden(array['AH-1', ' AH-1 ', ''], true) = 1 as marked_once;
select count(*) = 2 as both_show_when_off from public.field_call_review where ucn in ('AH-1','AH-2');
select count(*) = 1 as keyholder_sees_list from public.dccr_audit_hidden where ucn = 'AH-1';
reset role;

\echo '--- 2. expect ERROR: somebody without the key cannot mark ---'
call public.be('a-reader@x.com');
set role authenticated;
select public.set_dccr_audit_hidden(array['AH-2'], true);
select count(*) = 0 as reader_cannot_see_list from public.dccr_audit_hidden;
reset role;

\echo '--- 3. Audit Mode on: AH-1 leaves the register, the summary and dccr_calls ---'
update public.app_settings set value = 'on' where key = 'audit_mode';
call public.be('a-reader@x.com');
set role authenticated;
select count(*) = 1 and bool_and(ucn = 'AH-2') as only_ah2_in_register from public.field_call_review where ucn in ('AH-1','AH-2');
select count(*) = 1 as only_ah2_in_summary from public.field_call_review_summary where ucn in ('AH-1','AH-2');
select count(*) = 1 as only_ah2_in_dccr_calls from public.dccr_calls where ucn in ('AH-1','AH-2');
select count(*) = 1 as call_itself_untouched from public.field_calls where ucn = 'AH-1';
reset role;
call public.be('a-hider@x.com');
set role authenticated;
select count(*) = 0 as list_unreadable_during_audit from public.dccr_audit_hidden;
\echo '--- 4. expect ERROR: no changes while Audit Mode is on ---'
select public.set_dccr_audit_hidden(array['AH-1'], false);
reset role;

\echo '--- 5. Audit Mode off: AH-1 is back; unhiding removes the mark ---'
update public.app_settings set value = 'off' where key = 'audit_mode';
call public.be('a-hider@x.com');
set role authenticated;
select count(*) = 2 as back_when_off from public.field_call_review where ucn in ('AH-1','AH-2');
select public.dccr_audit_hidden_ucns() = '{}'::text[] as nothing_listed_when_off;
select public.set_dccr_audit_hidden(array['AH-1'], false) = 1 as unmarked;
reset role;
select count(*) = 0 as mark_gone from public.dccr_audit_hidden;

\echo '--- 6. expect ERROR: the public key holds nothing ---'
set role anon;
select public.set_dccr_audit_hidden(array['AH-2'], true);
reset role;
