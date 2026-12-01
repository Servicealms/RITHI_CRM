-- READ-ONLY. Has each document page's Drive folder been linked and copied?
-- One row per page: linked (yes/no, never the link itself), On, when it was
-- last copied, how many items, whether the last run failed, and how many items
-- the page holds now. Counts only (the workflow log is public).
select s.shelf,
       btrim(s.folder) <> '' as linked,
       s.active as on_,
       to_char(s.last_sync_at at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') as last_sync_ist,
       s.last_items,
       s.last_error <> '' as last_run_failed,
       (select count(*) from public.drive_items i where i.shelf = s.shelf) as items_now,
       (select count(*) from public.drive_items i where i.shelf = s.shelf and i.is_folder) as folders_now
  from public.drive_shelves s
 order by s.shelf;
