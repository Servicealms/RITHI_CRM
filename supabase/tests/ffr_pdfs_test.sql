-- ===========================================================================
-- 0523: every FFR as a PDF in Drive -- the link is recorded by somebody who
-- can raise FFRs (or manage the configuration), read by anybody with a
-- profile, and nothing for the public key. The folder setting is seeded.
-- Every error printed is labelled `expect ERROR` -- anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

insert into public.app_roles (role, label, permissions) values
 ('pdfdesk', 'PDF Desk', '["mod:/failure-report","calls.view","ffr.manage"]'::jsonb),
 ('pdfreader', 'PDF Reader', '["mod:/failure-report","calls.view","ffr.view"]'::jsonb)
on conflict (role) do update set permissions = excluded.permissions;
insert into auth.users (id,email) values
 ('ac000000-0000-0000-0000-000000000001','pdf-desk@x.com'),
 ('ac000000-0000-0000-0000-000000000002','pdf-reader@x.com')
on conflict do nothing;
insert into public.profiles (id,email,full_name,role) values
 ('ac000000-0000-0000-0000-000000000001','pdf-desk@x.com','Pdf Desk','pdfdesk'),
 ('ac000000-0000-0000-0000-000000000002','pdf-reader@x.com','Pdf Reader','pdfreader')
on conflict (id) do update set role = excluded.role;

create or replace procedure public.be(p text) language plpgsql as $$
begin update public.harness set uid = (select id from auth.users where email = p), email = p; end $$;
grant select on public.harness to authenticated;

\echo '--- 1. the folder the user named is seeded ---'
select value like '%1LNwH_m0Ijb_PA2T4EiKBSyrDYMr_5zjs%' as folder_seeded
  from public.app_settings where key = 'ffr_pdf_folder';

\echo '--- 2. somebody who raises FFRs records a PDF, and a re-save replaces it ---'
call public.be('pdf-desk@x.com');
set role authenticated;
select public.ffr_pdf_saved('FFR - 950/26', 'FILE1', 'https://drive.google.com/file/d/FILE1/view', '2026-12-01 10:00+00');
select public.ffr_pdf_saved('FFR - 950/26', 'FILE2', 'https://drive.google.com/file/d/FILE2/view', '2026-12-02 10:00+00');
reset role;
select count(*) = 1 and max(file_id) = 'FILE2' and max(source_updated_at) = '2026-12-02 10:00+00'::timestamptz
       and max(saved_by::text) = 'ac000000-0000-0000-0000-000000000001' as replaced_not_added
  from public.ffr_pdfs where ffr_no = 'FFR - 950/26';

\echo '--- 3. a reader sees the link ---'
call public.be('pdf-reader@x.com');
set role authenticated;
select count(*) = 1 as reader_sees_link from public.ffr_pdfs where ffr_no = 'FFR - 950/26';

\echo '--- 4. expect ERROR: a reader cannot record one ---'
select public.ffr_pdf_saved('FFR - 950/26', 'X', 'https://evil.example/x', now());
\echo '--- 5. expect ERROR: nor write the table directly ---'
insert into public.ffr_pdfs (ffr_no, url) values ('FFR - 951/26', 'https://evil.example/x');
reset role;
select max(file_id) = 'FILE2' as untouched from public.ffr_pdfs where ffr_no = 'FFR - 950/26';

\echo '--- 6. expect ERROR: the public key reads nothing ---'
set role anon;
select count(*) from public.ffr_pdfs;
reset role;
select not has_function_privilege('anon', 'public.ffr_pdf_saved(text, text, text, timestamptz)', 'execute') as anon_cannot_record;
