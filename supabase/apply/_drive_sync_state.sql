-- READ-ONLY. The Drive sync, end to end: per page when it last synced, the
-- error it recorded (the message only -- no links), the items copied, and how
-- many entries each document list holds from Drive. Counts only.
select s.shelf,
       to_char(s.last_sync_at at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') as last_sync_ist,
       s.last_items,
       left(s.last_error, 300) as last_error,
       (select count(*) from public.drive_items i where i.shelf = s.shelf and not i.is_folder) as files_copied,
       (select count(*) from public.documents d
         where d.drive_file is not null
           and d.kind = case s.shelf when 'qms' then 'qms' when 'service_manual' then 'service_manual'
                                     when 'technical_note' then 'service_note' end) as list_entries_from_drive,
       (select count(*) from public.documents d
         where d.needs_mapping
           and d.kind = case s.shelf when 'qms' then 'qms' when 'service_manual' then 'service_manual'
                                     when 'technical_note' then 'service_note' end) as to_map
  from public.drive_shelves s order by s.shelf;
