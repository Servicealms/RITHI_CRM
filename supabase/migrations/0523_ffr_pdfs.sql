-- ===========================================================================
-- EVERY FFR AS A PDF IN DRIVE, AND ITS LINK ON THE REGISTER.
--
-- The user, 2026-12-03: "I want to Generate all FFR and Store it to Drive",
-- "FFRs should be in PDF format", "add this to Sync and probably give it in
-- Admin Config so that I have add the Drive link there", "And give those PDF
-- links in FFR", and of the method: "PDF Library with a Sync would work".
--
-- HOW: the app draws each report as a PDF (the R/SER/03 form) and the CallReg
-- script saves it into the Drive folder set on Admin Config
-- (app_settings.ffr_pdf_folder). This table remembers, per FFR number, the file
-- and when the report was last changed at the moment it was saved -- so a Sync
-- makes only what is missing or out of date, and the register links each one.
--
--   * Read by everybody with a profile: it is a link, and Drive's own sharing
--     decides who can open the file.
--   * Written only through ffr_pdf_saved(), by somebody who can raise FFRs or
--     manage the configuration.
--   * Nothing for the public key.
-- ===========================================================================
create table if not exists public.ffr_pdfs (
  ffr_no            text primary key,
  file_id           text not null default '',
  url               text not null default '',
  saved_at          timestamptz not null default now(),
  -- the FFR's updated_at when this PDF was made; a later edit makes it stale
  source_updated_at timestamptz,
  saved_by          uuid default auth.uid()
);
alter table public.ffr_pdfs enable row level security;
drop policy if exists ffr_pdfs_read on public.ffr_pdfs;
create policy ffr_pdfs_read on public.ffr_pdfs for select using ((select public.has_a_profile()));
revoke all on public.ffr_pdfs from anon;
grant select on public.ffr_pdfs to authenticated;

create or replace function public.ffr_pdf_saved(p_ffr_no text, p_file_id text, p_url text, p_source_updated_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (coalesce(public.has_perm('ffr.manage'), false) or coalesce(public.has_perm('config.manage'), false)) then
    raise exception 'Saving an FFR PDF needs the Field Failure Register or Admin config right.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_ffr_no), '') = '' then raise exception 'No FFR number.'; end if;
  insert into public.ffr_pdfs (ffr_no, file_id, url, saved_at, source_updated_at, saved_by)
  values (btrim(p_ffr_no), coalesce(p_file_id, ''), coalesce(p_url, ''), now(), p_source_updated_at, auth.uid())
  on conflict (ffr_no) do update
    set file_id = excluded.file_id, url = excluded.url, saved_at = excluded.saved_at,
        source_updated_at = excluded.source_updated_at, saved_by = excluded.saved_by;
end $$;
revoke execute on function public.ffr_pdf_saved(text, text, text, timestamptz) from public, anon;
grant execute on function public.ffr_pdf_saved(text, text, text, timestamptz) to authenticated;

-- The folder, set on Admin Config. Seeded with the folder the user named; an
-- existing value is never overwritten.
insert into public.app_settings (key, value)
values ('ffr_pdf_folder', 'https://drive.google.com/drive/folders/1LNwH_m0Ijb_PA2T4EiKBSyrDYMr_5zjs')
on conflict (key) do nothing;

do $$
begin
  if to_regprocedure('public.sys_columns_attach(regclass)') is not null then
    perform public.sys_columns_attach('public.ffr_pdfs'::regclass);
  end if;
end $$;
