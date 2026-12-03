-- ===========================================================================
-- FILES GONE FROM DRIVE LEAVE THE LISTS.
--
-- The user, 2026-12-03: "in the Lists where drive files and folders were
-- synced, there are files which show not in drive -- remove those", and "We
-- have cleaned up, so need to remove those". 0513 kept such an entry, marked
-- "Not in Drive"; from now on the sync removes it (Service Manuals, Technical
-- Notes, QMS Documents). Everything else is 0520 as it was.
--
-- Removed: only entries the Drive sync linked to a file (drive_file set) whose
-- file is no longer in the synced folder. An entry added by hand is never
-- touched. An entry a training record names is retired (active = false)
-- rather than deleted, so that record keeps its link.
-- ===========================================================================
create or replace function public.drive_items_to_documents(p_shelf text)
returns integer language plpgsql security definer set search_path = public as $$
declare
  k text := case p_shelf when 'service_manual' then 'service_manual' when 'technical_note' then 'service_note'
                        when 'qms' then 'qms' end;
  added integer := 0;
  r record;
begin
  if k is null then return 0; end if;

  -- Link the entries that already name each file (by the id in their link).
  update public.documents d
     set drive_file = i.id
    from public.drive_items i
   where i.shelf = p_shelf and not i.is_folder
     and d.kind = k and d.drive_file is null
     and public.drive_file_id(d.url) = i.id
     and not exists (select 1 from public.documents o where o.kind = k and o.drive_file = i.id);

  -- The Drive facts of every linked entry.
  update public.documents d
     set in_drive = true,
         source_modified_at = i.modified_at,
         extra = coalesce(d.extra, '{}'::jsonb) || jsonb_build_object('Drive folder', i.path)
    from public.drive_items i
   where i.shelf = p_shelf and not i.is_folder and d.kind = k and d.drive_file = i.id;

  -- A new file: a new entry, waiting to be mapped.
  insert into public.documents (kind, title, product, tags, url, file_name, notes, active, uploaded_by_name,
                                source_modified_at, extra, drive_file, in_drive, needs_mapping)
  select k,
         coalesce(nullif(btrim(regexp_replace(i.name, '\.[A-Za-z0-9]{1,5}$', '')), ''), i.name),
         '', '', i.url, i.name, '', true, 'Drive sync',
         i.modified_at, jsonb_build_object('Drive folder', i.path), i.id, true,
         -- 0520: a QMS document needs no mapping (never offered on a call).
         k <> 'qms'
    from public.drive_items i
   where i.shelf = p_shelf and not i.is_folder and btrim(i.url) <> ''
     and not exists (select 1 from public.documents d where d.kind = k and d.drive_file = i.id);
  get diagnostics added = row_count;

  -- 0522: A FILE GONE FROM DRIVE IS REMOVED FROM THE LIST (the user,
  -- 2026-12-03: "there are files which show not in drive -- remove those ...
  -- We have cleaned up, so need to remove those"). Drive is the record; an
  -- entry for a file nobody can open any more is noise. Only entries the sync
  -- itself linked (drive_file set) are touched, never one typed in by hand.
  -- One that a training record still names cannot be deleted without losing
  -- that record's link, so it is retired instead (active = false), which
  -- takes it off every list and every call.
  for r in
    select d.id from public.documents d
     where d.kind = k and d.drive_file is not null
       and not exists (select 1 from public.drive_items i where i.shelf = p_shelf and i.id = d.drive_file)
  loop
    begin
      delete from public.documents where id = r.id;
    exception when foreign_key_violation then
      update public.documents set in_drive = false, active = false where id = r.id;
    end;
  end loop;

  return added;
end $$;
revoke execute on function public.drive_items_to_documents(text) from public, anon, authenticated;

-- The ones already marked, removed now (same rule).
do $$
declare r record;
begin
  for r in select id from public.documents where drive_file is not null and in_drive = false loop
    begin
      delete from public.documents where id = r.id;
    exception when foreign_key_violation then
      update public.documents set active = false where id = r.id;
    end;
  end loop;
end $$;
