-- ===========================================================================
-- PRODUCT DATABASE MIRROR -- WHERE IT WRITES, SET ON A SCREEN.
--
-- The user, 2026-11-28: "Instead of Writting it to the Sheet - Can we Write a
-- Set of Filter Columns into Different Sheet? ... from this Master Sheet, i am
-- reading it across some 8 sheet with Product Filters", then "the Sheet might
-- change or Increase tomorrow, So i will need a Ui to configure this so that i
-- dont come and touch the Code", and chose a screen in RITHI, filtered by Item
-- Name, 16 columns, the full tab dropped, each destination tab holding only
-- the mirror's data.
--
-- ONE ROW PER DESTINATION: a spreadsheet (its link or ID), a tab, the Item
-- Names it receives (none = every product), whether only machines with an
-- Address go (the sheets' own QUERY did that), and On/Off. CallReg.gs productDbMirror() reads the rows
-- that are On at every run, writes each tab, and records the outcome on the
-- row (last_run_at / last_rows / last_error), which the screen shows.
--
-- WHO: config.manage (Admin Config) reads and writes the rows -- the same key
-- the screen's other settings answer to. The mirror's own login is a super
-- admin (0343), so it passes the same test; nothing is granted to the public key.
-- ===========================================================================
create table if not exists public.product_mirror_targets (
  id           bigint generated always as identity primary key,
  name         text not null default '',
  spreadsheet  text not null,
  tab_name     text not null,
  item_names   text[] not null default '{}',
  -- "Select * Where Col7 <> ''" -- the destination sheets' own QUERY kept only
  -- machines with an Address (the user's formula, 2026-11-28). On by default.
  needs_address boolean not null default true,
  active       boolean not null default true,
  last_run_at  timestamptz,
  last_rows    integer,
  last_error   text not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint product_mirror_targets_spreadsheet_set check (btrim(spreadsheet) <> ''),
  constraint product_mirror_targets_tab_set check (btrim(tab_name) <> ''),
  constraint product_mirror_targets_one_per_tab unique (spreadsheet, tab_name)
);

alter table public.product_mirror_targets enable row level security;

drop policy if exists pmt_read on public.product_mirror_targets;
create policy pmt_read on public.product_mirror_targets
  for select using ((select public.has_perm('config.manage')));
drop policy if exists pmt_insert on public.product_mirror_targets;
create policy pmt_insert on public.product_mirror_targets
  for insert with check ((select public.has_perm('config.manage')));
drop policy if exists pmt_update on public.product_mirror_targets;
create policy pmt_update on public.product_mirror_targets
  for update using ((select public.has_perm('config.manage')))
  with check ((select public.has_perm('config.manage')));
drop policy if exists pmt_delete on public.product_mirror_targets;
create policy pmt_delete on public.product_mirror_targets
  for delete using ((select public.has_perm('config.manage')));

revoke all on public.product_mirror_targets from anon;
grant select, insert, update, delete on public.product_mirror_targets to authenticated;

-- updated_at follows an edit.
create or replace function public.product_mirror_targets_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists product_mirror_targets_touch on public.product_mirror_targets;
create trigger product_mirror_targets_touch before update on public.product_mirror_targets
  for each row execute function public.product_mirror_targets_touch();

do $$
begin
  if to_regprocedure('public.sys_columns_attach(regclass)') is not null then
    perform public.sys_columns_attach('public.product_mirror_targets'::regclass);
  end if;
end $$;
