-- 0513: the Maintenance Manual / Technical Note Drive files go into the lists.
\echo == 0513 setup: a manual already in the list, under an older link shape ==
insert into public.documents (kind, title, product, tags, url, file_name, active)
values ('service_manual', 'Extend XT Manual (mapped by hand)', 'EXTEND-XT', 'oxygen', 'https://drive.google.com/open?id=FILE0000001', 'x.pdf', true);

\echo == 0513 a sync puts every file into the list, once ==
select public.replace_drive_items('service_manual', '[
  {"id":"FOLD000001","name":"Extend","is_folder":true},
  {"id":"FILE0000001","parent_id":"FOLD000001","name":"Extend XT.pdf","url":"https://drive.google.com/file/d/FILE0000001/view","path":"Extend"},
  {"id":"FILE0000002","parent_id":"FOLD000001","name":"CPX Care.pdf","url":"https://drive.google.com/file/d/FILE0000002/view","path":"Extend","modified_at":"2026-11-30T10:00:00Z"}
]'::jsonb) = 3 as synced;
select count(*) = 2 as two_entries_not_three from public.documents where kind = 'service_manual';

\echo == 0513 the existing entry is linked, and nothing a person set moves ==
select title = 'Extend XT Manual (mapped by hand)' and product = 'EXTEND-XT' and tags = 'oxygen'
   and drive_file = 'FILE0000001' and in_drive and not needs_mapping and extra->>'Drive folder' = 'Extend' as linked_untouched
  from public.documents where url like '%FILE0000001%';

\echo == 0513 the new file waits to be mapped, named after the file ==
select title = 'CPX Care' and product = '' and needs_mapping and in_drive and active as new_needs_mapping
  from public.documents where drive_file = 'FILE0000002';

\echo == 0513 a second sync adds nothing ==
select public.replace_drive_items('service_manual', '[
  {"id":"FILE0000001","name":"Extend XT.pdf","url":"https://drive.google.com/file/d/FILE0000001/view"},
  {"id":"FILE0000002","name":"CPX Care.pdf","url":"https://drive.google.com/file/d/FILE0000002/view"}
]'::jsonb) = 2 as resynced;
select count(*) = 2 as still_two from public.documents where kind = 'service_manual';

\echo == 0513 giving it a product maps it ==
update public.documents set product = 'CPX CARE' where drive_file = 'FILE0000002';
select not needs_mapping as mapped from public.documents where drive_file = 'FILE0000002';

\echo == 0522 a file gone from Drive leaves the list; an entry typed in by hand stays ==
insert into public.documents (kind, title, url, active) values ('service_manual', 'Hand entry', 'https://example.com/hand.pdf', true);
select public.replace_drive_items('service_manual', '[{"id":"FILE0000001","name":"Extend XT.pdf","url":"https://drive.google.com/file/d/FILE0000001/view"}]'::jsonb) = 1 as resynced_without;
select count(*) = 0 as gone_entry_removed from public.documents where drive_file = 'FILE0000002';
select count(*) = 1 as hand_entry_kept from public.documents where title = 'Hand entry';
delete from public.documents where title = 'Hand entry';

\echo == 0513 Technical Note files go in as notes; 0517 QMS files go into the QMS list ==
select public.replace_drive_items('technical_note', '[{"id":"NOTE0000001","name":"TN-12 Valve.pdf","url":"https://drive.google.com/file/d/NOTE0000001/view"}]'::jsonb) = 1 as notes_synced;
select count(*) = 1 as one_note from public.documents where kind = 'service_note' and drive_file = 'NOTE0000001' and needs_mapping;
select public.replace_drive_items('qms', '[{"id":"QMS00000001","name":"SOP-12 Complaints.pdf","url":"https://drive.google.com/file/d/QMS00000001/view","path":"SOPs"}]'::jsonb) = 1 as qms_synced;
-- 0517: QMS files go into the QMS list too; 0520: with no mapping needed.
select kind = 'qms' and title = 'SOP-12 Complaints' and not needs_mapping and doc_no = '' and extra->>'Drive folder' = 'SOPs' as qms_listed_needs_no_mapping
  from public.documents where drive_file = 'QMS00000001';

\echo == 0513 the public key cannot run the list step ==
select not has_function_privilege('anon', 'public.drive_items_to_documents(text)', 'execute')
   and not has_function_privilege('authenticated', 'public.drive_items_to_documents(text)', 'execute') as internal_only;
