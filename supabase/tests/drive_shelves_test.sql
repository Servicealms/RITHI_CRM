-- 0512: the Drive folders copied onto the document pages.
\echo == 0512 four pages, each with a folder link to set ==
select count(*) = 4 as four_shelves from public.drive_shelves;

\echo == 0512 a sync swaps a page's whole tree ==
select public.replace_drive_items('qms', '[
  {"id":"F1","name":"SOPs","is_folder":true,"mime_type":"folder"},
  {"id":"F2","parent_id":"F1","name":"Service","is_folder":true,"path":"SOPs"},
  {"id":"A1","parent_id":"F2","name":"SOP-01.pdf","url":"https://drive.google.com/file/d/A1/view","path":"SOPs / Service","modified_at":"2026-11-30T10:00:00Z","size_bytes":1234}
]'::jsonb) = 3 as three_written;
select public.replace_drive_items('qms', '[{"id":"A2","name":"Manual.pdf"}]'::jsonb) = 1 as replaced_not_added;
select count(*) = 1 and bool_and(id = 'A2') as only_the_new_tree from public.drive_items where shelf = 'qms';
select last_items = 1 and last_error = '' as run_recorded from public.drive_shelves where shelf = 'qms';

\echo == 0512 an unknown page -- expect ERROR ==
select public.replace_drive_items('nope', '[]'::jsonb);

\echo == 0512 the public key reaches none of it ==
select not has_table_privilege('anon', 'public.drive_items', 'select')
   and not has_table_privilege('anon', 'public.drive_shelves', 'select')
   and not has_function_privilege('anon', 'public.replace_drive_items(text, jsonb)', 'execute') as anon_shut_out;
