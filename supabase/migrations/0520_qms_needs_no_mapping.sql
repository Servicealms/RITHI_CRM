-- ===========================================================================
-- QMS DOCUMENTS NEED NO MAPPING.
--
-- The user, 2026-12-01: "QMS doesn't need mapping". "To map" exists so an
-- unmapped service manual is not offered on every call; a QMS document is
-- never offered on a call, so the mark only got in the way. A new QMS file
-- from Drive is listed without it, and the QMS entries already marked are
-- cleared. Only that one value changes from 0517.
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
         i.modified_at, jsonb_build_object('Drive folder', i.path), i.id, true,
         -- 0520: a QMS document needs no mapping (never offered on a call).
         k <> 'qms'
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

update public.documents set needs_mapping = false where kind = 'qms' and needs_mapping;
