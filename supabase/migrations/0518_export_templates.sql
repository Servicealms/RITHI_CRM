-- ===========================================================================
-- EXPORT TEMPLATES -- the fixed formats the Quality & Analytics exports must
-- follow, uploaded into RITHI.
--
-- The user, 2026-12-01: "Give me a Template upload option for Exports specific
-- to things under Quality and Analytics. For example I have a Fixed template
-- for Field Failure register, ... Daily Customer Complaint Register, ... FFR
-- report", and then "Give me a provision to upload".
--
-- STEP ONE IS THE UPLOAD: each template is kept here, every version, the
-- newest active one per report being the template. The exports are made to
-- follow them in a later change, once each template has been read.
--
--   * kept in the database, not Drive: a template is a small file, and the
--     export that fills it in must be able to read it without the CallReg
--     bridge.
--   * NEVER DELETED: a replaced template is kept (active = false), so what a
--     report looked like on a given day stays answerable.
--   * config.manage uploads and retires; everybody with a profile reads (the
--     exports that will use them run as whoever presses Export).
-- ===========================================================================
create table if not exists public.export_templates (
  id          bigint generated always as identity primary key,
  report      text not null,                 -- 'field_failure_register', 'dccr', 'ffr_report', or another name
  label       text not null default '',
  file_name   text not null,
  mime_type   text not null default '',
  size_bytes  integer not null default 0,
  content     text not null,                 -- the file, base64
  notes       text not null default '',
  active      boolean not null default true,
  uploaded_by uuid default auth.uid(),
  uploaded_by_name text not null default '',
  uploaded_at timestamptz not null default now(),
  constraint export_templates_report_set check (btrim(report) <> ''),
  constraint export_templates_not_empty check (length(content) > 0),
  -- 10 MB of file is about 13.4 million base64 characters.
  constraint export_templates_size check (length(content) <= 14000000)
);
create index if not exists export_templates_report on public.export_templates (report, uploaded_at desc);

alter table public.export_templates enable row level security;
drop policy if exists et_read on public.export_templates;
create policy et_read on public.export_templates for select using ((select public.has_a_profile()));
drop policy if exists et_insert on public.export_templates;
create policy et_insert on public.export_templates for insert with check ((select public.has_perm('config.manage')));
drop policy if exists et_update on public.export_templates;
create policy et_update on public.export_templates for update
  using ((select public.has_perm('config.manage'))) with check ((select public.has_perm('config.manage')));
revoke all on public.export_templates from anon;
grant select, insert, update on public.export_templates to authenticated;

-- A NEW UPLOAD RETIRES THE ONE BEFORE IT for the same report: one active
-- template per report, the rest kept.
create or replace function public.export_templates_one_active()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.active then
    update public.export_templates set active = false
     where report = new.report and id <> new.id and active;
  end if;
  return null;
end $$;
drop trigger if exists export_templates_one_active on public.export_templates;
create trigger export_templates_one_active after insert on public.export_templates
  for each row execute function public.export_templates_one_active();

do $$
begin
  if to_regprocedure('public.sys_columns_attach(regclass)') is not null then
    perform public.sys_columns_attach('public.export_templates'::regclass);
  end if;
end $$;
