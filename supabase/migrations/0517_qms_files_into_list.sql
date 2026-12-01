-- ===========================================================================
-- QMS DOCUMENTS FOLLOW THE DRIVE SYNC TOO.
--
-- The user, 2026-12-01: "QMS documents also move to the list like service
-- manual and Technical note". 0513's step now runs for the QMS folder as well:
-- each file goes into the QMS Documents list, matched by its Drive file id,
-- a new one arriving as "To map" with no document number, revision or
-- effective date -- those are entered on the list, where a controlled record's
-- facts belong. A QMS document is never offered on a call, so "To map" there
-- only says what is still to be filled in. Nothing a person set is touched.
-- Only the shelf-to-kind line changes from 0513.
-- ===========================================================================
create or replace function public.drive_items_to_documents(p_shelf text)
returns integer language plpgsql security definer set search_path = public as $$
declare
  k text := case p_shelf when 'service_manual' then 'service_manual' when 'technical_note' then 'service_note'
                        when 'qms' then 'qms' end;
  added integer := 0;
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
         i.modified_at, jsonb_build_object('Drive folder', i.path), i.id, true, true
    from public.drive_items i
   where i.shelf = p_shelf and not i.is_folder and btrim(i.url) <> ''
     and not exists (select 1 from public.documents d where d.kind = k and d.drive_file = i.id);
  get diagnostics added = row_count;

  -- A file gone from Drive keeps its entry, marked.
  update public.documents d
     set in_drive = false
   where d.kind = k and d.drive_file is not null and d.in_drive is distinct from false
     and not exists (select 1 from public.drive_items i where i.shelf = p_shelf and i.id = d.drive_file);

  return added;
end $$;
revoke execute on function public.drive_items_to_documents(text) from public, anon, authenticated;
