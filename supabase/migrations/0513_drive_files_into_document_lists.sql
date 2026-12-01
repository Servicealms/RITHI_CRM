-- ===========================================================================
-- THE DRIVE FILES GO INTO THE SERVICE MANUAL AND TECHNICAL NOTE LISTS.
--
-- The user, 2026-12-01: "i want to be able to map the Product + Tags for the
-- Docs that are fetched from Drive - Can we Re-route the list to Database and
-- push it into the Existing Service Manual, Technical Note list?"
--
-- After each Drive sync (0512) of the Maintenance Manual and Technical Note
-- folders, every FILE there is put into `documents` -- the list a call's
-- Supporting documents reads -- as a service manual / technical note:
--
--   * MATCHED BY THE DRIVE FILE ID, never by the link's spelling: the lists
--     already hold links in several shapes (/file/d/<id>/view?usp=…, open?id=…)
--     and a match on the text would enter the same file twice.
--   * A FILE ALREADY IN THE LIST is linked to its entry (drive_file) and only
--     its Drive facts move: modified time, the Drive folder it is in, and
--     whether it is still in Drive. Title, product, tags, Dated, active --
--     everything a person set -- are never touched.
--   * A NEW FILE gets an entry named after the file, NEEDS MAPPING (needs_mapping)
--     and is NOT OFFERED ON CALLS until it is mapped: a service manual with no
--     product is a GENERAL manual that every call is offered, so an unmapped
--     Drive file would otherwise land on every call in the company. Saving the
--     entry on the Edit form maps it, as does giving it a product or tags.
--   * A FILE GONE FROM DRIVE keeps its entry -- documents are never deleted
--     (calls were worked from it) -- and reads in_drive = false.
--
-- QMS Documents and User Manual are not touched: the user asked for these two.
-- ===========================================================================

-- The Drive file id inside a Drive link, whatever its shape; NULL if none.
create or replace function public.drive_file_id(p_url text)
returns text language sql immutable as $$
  select coalesce(
    substring(coalesce(p_url, '') from '/d/([A-Za-z0-9_-]{10,})'),
    substring(coalesce(p_url, '') from '[?&]id=([A-Za-z0-9_-]{10,})'))
$$;

alter table public.documents add column if not exists drive_file text;
alter table public.documents add column if not exists in_drive boolean;
alter table public.documents add column if not exists needs_mapping boolean not null default false;
create index if not exists documents_drive_file on public.documents (kind, drive_file);

comment on column public.documents.drive_file is
  'The Drive file this entry was synced from or linked to (0513). Written by the Drive sync only.';
comment on column public.documents.in_drive is
  'Drive sync (0513): true while the file is in its Drive folder, false once it is gone; NULL for an entry the sync never saw.';
comment on column public.documents.needs_mapping is
  'An entry the Drive sync created (0513) that nobody has mapped yet. Not offered on calls until a product, tags or the Edit form map it.';

-- MAPPED BY A PERSON: giving the entry a product or tags clears the mark (the
-- Beta Edit grid writes those through save_service_notes). The Edit form also
-- sends needs_mapping = false itself, which maps a GENERAL manual whose product
-- is deliberately blank.
create or replace function public.documents_mapped()
returns trigger language plpgsql as $$
begin
  if old.needs_mapping and new.needs_mapping
     and (new.product is distinct from old.product or new.tags is distinct from old.tags) then
    new.needs_mapping := false;
  end if;
  return new;
end $$;
drop trigger if exists documents_mapped on public.documents;
create trigger documents_mapped before update on public.documents
  for each row execute function public.documents_mapped();

-- THE LISTS FOLLOW THE SYNC: one shelf's files into documents.
create or replace function public.drive_items_to_documents(p_shelf text)
returns integer language plpgsql security definer set search_path = public as $$
declare
  k text := case p_shelf when 'service_manual' then 'service_manual' when 'technical_note' then 'service_note' end;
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

-- 0512's swap, now ending with the lists. The same checks, the same swap.
create or replace function public.replace_drive_items(p_shelf text, p_items jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.has_perm('config.manage') then
    raise exception 'Syncing the Drive folders needs the Admin config permission.';
  end if;
  if not exists (select 1 from public.drive_shelves where shelf = p_shelf) then
    raise exception 'No such shelf: %', p_shelf;
  end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then
    raise exception 'The items must be a JSON array.';
  end if;
  delete from public.drive_items where shelf = p_shelf;
  insert into public.drive_items (shelf, id, parent_id, name, is_folder, mime_type, url, size_bytes, modified_at, path)
  select p_shelf, x.id, nullif(x.parent_id, ''), coalesce(x.name, ''), coalesce(x.is_folder, false),
         coalesce(x.mime_type, ''), coalesce(x.url, ''), x.size_bytes, x.modified_at, coalesce(x.path, '')
    from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb))
         as x(id text, parent_id text, name text, is_folder boolean, mime_type text, url text,
              size_bytes bigint, modified_at timestamptz, path text)
   where coalesce(x.id, '') <> ''
  on conflict (shelf, id) do nothing;
  get diagnostics n = row_count;
  -- 0513: the Service Manual and Technical Note folders feed their lists.
  perform public.drive_items_to_documents(p_shelf);
  update public.drive_shelves set last_sync_at = now(), last_items = n, last_error = '' where shelf = p_shelf;
  return n;
end $$;
revoke execute on function public.replace_drive_items(text, jsonb) from public, anon;
grant execute on function public.replace_drive_items(text, jsonb) to authenticated;
