-- ===========================================================================
-- 0516: the raiser's saved signature on every print of an FFR, for a reader
-- who may open that FFR -- and for nobody else.
-- Every error printed is labelled `expect ERROR` -- anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

insert into public.app_roles (role, label, permissions) values
 ('sigviewer', 'Sig Viewer', '["mod:/failure-report","calls.view","ffr.view"]'::jsonb),
 ('sigdesk', 'Sig Desk', '["mod:/failure-report","calls.view"]'::jsonb)
on conflict (role) do update set permissions = excluded.permissions;
insert into auth.users (id,email) values
 ('ab000000-0000-0000-0000-000000000001','sig-raiser@x.com'),
 ('ab000000-0000-0000-0000-000000000002','sig-viewer@x.com'),
 ('ab000000-0000-0000-0000-000000000003','sig-desk@x.com')
on conflict do nothing;
insert into public.profiles (id,email,full_name,role) values
 ('ab000000-0000-0000-0000-000000000001','sig-raiser@x.com','Sig Raiser','engineer'),
 ('ab000000-0000-0000-0000-000000000002','sig-viewer@x.com','Sig Viewer','sigviewer'),
 ('ab000000-0000-0000-0000-000000000003','sig-desk@x.com','Sig Desk','sigdesk')
on conflict (id) do update set role = excluded.role;
insert into public.user_signatures (user_id, signature)
values ('ab000000-0000-0000-0000-000000000001', 'data:image/png;base64,RAISER')
on conflict (user_id) do update set signature = excluded.signature;
insert into public.field_calls (ucn, call_number, call_type, party_name, product_name, allocated_to, reg_date)
values ('SIG-FAR-1','CN-SIG-1','Field Call','Hospital S','MONNAL T60','Somebody Else', current_date);
insert into public.field_failure_reports (ffr_no, source, ucn, ffr_date, customer_name, problem_reported, raised_by, raised_by_name)
values ('FFR - 900/26','PC','SIG-FAR-1', current_date, 'Hospital S', 'alarm',
        'ab000000-0000-0000-0000-000000000001', 'Sig Raiser');

create or replace procedure public.be(p text) language plpgsql as $$
begin update public.harness set uid = (select id from auth.users where email = p), email = p; end $$;
grant select on public.harness to authenticated;

\echo '--- 1. a reader who may open the FFR sees the raiser''s signature ---'
call public.be('sig-viewer@x.com');
set role authenticated;
select public.ffr_raiser_signature('FFR - 900/26') = 'data:image/png;base64,RAISER' as viewer_sees_it;
reset role;

\echo '--- 2. so does the raiser ---'
call public.be('sig-raiser@x.com');
set role authenticated;
select public.ffr_raiser_signature('FFR - 900/26') = 'data:image/png;base64,RAISER' as raiser_sees_it;
reset role;

\echo '--- 3. NOT TIED TO THE CALL (0521): a reader who cannot see the call still gets it ---'
call public.be('sig-desk@x.com');
set role authenticated;
select public.ffr_raiser_signature('FFR - 900/26') = 'data:image/png;base64,RAISER' as desk_sees_it_too;
select public.ffr_raiser_signature('FFR - NO/SUCH') is null as unknown_gets_null;
reset role;

\echo '--- 3b. a login with no profile gets nothing ---'
insert into auth.users (id,email) values ('ab000000-0000-0000-0000-000000000009','sig-nobody@x.com') on conflict do nothing;
call public.be('sig-nobody@x.com');
set role authenticated;
select public.ffr_raiser_signature('FFR - 900/26') is null as no_profile_gets_null;
reset role;

\echo '--- 4. it still answers in Audit Mode ---'
update public.app_settings set value = 'on' where key = 'audit_mode';
call public.be('sig-viewer@x.com');
set role authenticated;
select public.ffr_raiser_signature('FFR - 900/26') is not null as works_in_audit_mode;
reset role;
update public.app_settings set value = 'off' where key = 'audit_mode';

\echo '--- 4b. 0521: an imported FFR (no login, only a name) finds its raiser by that name ---'
-- Nobody signed in while the fixtures go in: the insert triggers stamp the
-- signed-in person onto an FFR's raiser and onto a saved signature.
call public.be(null);
insert into public.field_failure_reports (ffr_no, source, ucn, ffr_date, customer_name, problem_reported, raised_by, raised_by_name)
values ('FFR - 901/26','PC','SIG-FAR-1', current_date, 'Hospital S', 'alarm', null, '  sig raiser ');
insert into auth.users (id,email) values
 ('ab000000-0000-0000-0000-000000000004','dup-a@x.com'), ('ab000000-0000-0000-0000-000000000005','dup-b@x.com')
on conflict do nothing;
insert into public.profiles (id,email,full_name,role) values
 ('ab000000-0000-0000-0000-000000000004','dup-a@x.com','Same Name','engineer'),
 ('ab000000-0000-0000-0000-000000000005','dup-b@x.com','Same Name','engineer')
on conflict (id) do update set full_name = excluded.full_name;
insert into public.user_signatures (user_id, signature) values ('ab000000-0000-0000-0000-000000000004', 'data:image/png;base64,DUPA')
on conflict (user_id) do update set signature = excluded.signature;
insert into public.field_failure_reports (ffr_no, source, ucn, ffr_date, customer_name, problem_reported, raised_by, raised_by_name)
values ('FFR - 902/26','PC','SIG-FAR-1', current_date, 'Hospital S', 'alarm', null, 'Same Name');
call public.be('sig-viewer@x.com');
set role authenticated;
select public.ffr_raiser_signature('FFR - 901/26') = 'data:image/png;base64,RAISER' as name_match_finds_the_raiser;
select public.ffr_raiser_signature('FFR - 902/26') is null as shared_name_finds_nobody;
reset role;

\echo '--- 5. the public key cannot call it ---'
set role anon;
\echo 'expect ERROR: permission denied for function ffr_raiser_signature'
select public.ffr_raiser_signature('FFR - 900/26');
reset role;
call public.be(null);
