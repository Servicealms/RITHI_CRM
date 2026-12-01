-- ===========================================================================
-- DRIVE FOLDERS, MIRRORED ONTO THE DOCUMENT PAGES.
--
-- The user, 2026-12-01, of the shared drive "Service_ALMS":
--   1. QMS -> "QMS Documents"; 2. "User Manual", a page of its own;
--   3. Maintenance Manual -> "Service Manual"; 4. Technical Note -- "inside
--   that there are Folders and Files - So i need to mimic it here -
--   recursively and maintain the Structure as in Drive."
--
-- HOW: the CallReg script (driveShelvesSync) walks each configured folder and
-- every folder under it, and hands the whole tree to replace_drive_items(),
-- which swaps the shelf's rows in ONE transaction -- a reader sees the old tree
-- or the new one, never half of each. The pages read drive_items; nobody's
-- screen waits on Drive. Which Drive folder feeds which page is set on Admin
-- Config (drive_shelves), so a moved folder is a settings change, not code.
--
-- WHO:
--   * drive_items is read by everybody with a profile -- the same audience as
--     the document catalogue (documents_read, 0070), which every signed-in
--     user reads. The page's own module key decides who opens the page.
--   * drive_shelves (the folder links) and the sync are config.manage's, the
--     Admin Config key. The mirror's login is a super admin (0343).
--   * nothing for the public key.
-- ===========================================================================

create table if not exists public.drive_shelves (
  shelf        text primary key
               constraint drive_shelves_known check (shelf in ('qms', 'user_manual', 'service_manual', 'technical_note')),
  label        text not null default '',
  folder       text not null default '',
  active       boolean not null default true,
  last_sync_at timestamptz,
  last_items   integer,
  last_error   text not null default '',
  updated_at   timestamptz not null default now()
);

insert into public.drive_shelves (shelf, label) values
  ('qms', 'QMS Documents'),
  ('user_manual', 'User Manual'),
  ('service_manual', 'Service Manuals'),
  ('technical_note', 'Technical / Service Notes')
on conflict (shelf) do nothing;

create table if not exists public.drive_items (
  shelf       text not null references public.drive_shelves (shelf) on delete cascade,
  id          text not null,                -- the Drive id
  parent_id   text,                         -- NULL: directly in the shelf's folder
  name        text not null default '',
  is_folder   boolean not null default false,
  mime_type   text not null default '',
  url         text not null default '',
  size_bytes  bigint,
  modified_at timestamptz,
  path        text not null default '',     -- "Folder / Sub folder" it sits in
  synced_at   timestamptz not null default now(),
  primary key (shelf, id)
);
create index if not exists drive_items_parent on public.drive_items (shelf, parent_id);

alter table public.drive_shelves enable row level security;
alter table public.drive_items enable row level security;

drop policy if exists ds_read on public.drive_shelves;
create policy ds_read on public.drive_shelves for select using ((select public.has_perm('config.manage')));
drop policy if exists ds_update on public.drive_shelves;
create policy ds_update on public.drive_shelves for update
  using ((select public.has_perm('config.manage'))) with check ((select public.has_perm('config.manage')));

drop policy if exists di_read on public.drive_items;
create policy di_read on public.drive_items for select using ((select public.has_a_profile()));

revoke all on public.drive_shelves from anon;
revoke all on public.drive_items from anon;
grant select, update on public.drive_shelves to authenticated;
grant select on public.drive_items to authenticated;

create or replace function public.drive_shelves_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists drive_shelves_touch on public.drive_shelves;
create trigger drive_shelves_touch before update on public.drive_shelves
  for each row execute function public.drive_shelves_touch();

-- THE SWAP: one shelf's whole tree, replaced in one transaction, and the run
-- recorded on the shelf. p_items is a JSON array of
-- {id, parent_id, name, is_folder, mime_type, url, size_bytes, modified_at, path}.
drop function if exists public.replace_drive_items(text, jsonb);
create function public.replace_drive_items(p_shelf text, p_items jsonb)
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
  update public.drive_shelves set last_sync_at = now(), last_items = n, last_error = '' where shelf = p_shelf;
  return n;
end $$;
revoke execute on function public.replace_drive_items(text, jsonb) from public, anon;
grant execute on function public.replace_drive_items(text, jsonb) to authenticated;

do $$
begin
  if to_regprocedure('public.sys_columns_attach(regclass)') is not null then
    perform public.sys_columns_attach('public.drive_shelves'::regclass);
    perform public.sys_columns_attach('public.drive_items'::regclass);
  end if;
end $$;
