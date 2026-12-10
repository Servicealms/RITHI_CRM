-- ===========================================================================
-- 0530  OLD INSTALLATION DETAILS USED FOR WARRANTY START DATE -- a table of
-- their own (the user, 2026-12-10).
--
-- The user: "Its not installation calls old - i want to upload this as a
-- Separate Data for old Calls ... Name it Old Installation Details used for
-- Warranty Start Date", and, asked whether it should be a separate table or a
-- new name for the existing upload: "Separate table".
--
-- WHY. installation_warranty_starts (0332) is written by RITHI itself -- every
-- installation call reported here files its row when its feedback answers
-- "Warranty Start Date?" -- AND by the Bulk Upload of the AppSheet
-- InstallationDetails export. Since 0372's whole-row re-upload, a row in that
-- file sharing a UCN with a RITHI installation would REPLACE RITHI's row. The
-- uploaded old details now live here instead, so an upload can never touch
-- what RITHI recorded, and RITHI's own installations never touch the upload.
--
-- WHAT READS IT. The two decide the same thing and are read together:
--   machine_install_warranty_start()  -- the Product Database warranty start:
--       the machine's latest solved installation across BOTH tables; on the
--       same solved date RITHI's own row wins (0531 does the same for 3.0).
-- Its warranty start, end and period are written by the system after the
-- machine is re-synced, exactly as 0332 does for RITHI's rows.
--
-- THE MOVE. Rows already uploaded into installation_warranty_starts (source =
-- 'Upload') are copied here, then removed there -- once, recorded in
-- one_time_fixes_done. Rows RITHI made (source RITHI / Feedback) stay. The
-- machines they name are re-synced, so the Product Database reads the same
-- answer from the new place.
--
-- No filter on Call Status (the user: "No" to holding back open calls).
-- ===========================================================================

create table if not exists public.old_installation_details (
  id              bigserial primary key,
  ucn             text not null,
  ucn_key         text generated always as (lower(btrim(ucn))) stored,
  call_number     text not null default '',
  product_name    text not null default '',
  serial          text not null default '',
  machine_key     text generated always as
                    (lower(btrim(coalesce(product_name, ''))) || '|' || lower(btrim(coalesce(serial, '')))) stored,
  party_name      text not null default '',
  reg_date        date,
  warranty_choice text not null default '',
  call_solved_at  timestamptz,
  solved_date     date,
  warranty_start  date,
  warranty_end    date,
  period_months   numeric,
  engineer        text not null default '',
  visit_at        timestamptz,
  visit_entry_at  timestamptz,
  remarks         text not null default '',
  -- Every other heading of the AppSheet InstallationDetails export, a column of
  -- its own (the user, 2026-12-10: "all Fields should be Columns"). The
  -- export's Warranty Start / Period / End are recorded AS WRITTEN in export_*
  -- columns: warranty_start / warranty_end above are the system's result and
  -- are never taken from the file.
  item_details           text,
  item_details_2         text,      -- the export repeats "Item Details"; the second one
  entry_timestamp        timestamptz,  -- "Timestamp"
  city                   text,
  state                  text,
  item_status            text,
  sa_number              text,
  old_warranty_start     date,      -- "Warranty Start Date (Old)"
  old_warranty_end       date,      -- "Warranty End Date (Old)"
  call_type              text,
  standard_complaint     text,
  complaint_reported     text,
  call_allocated_to      text,
  export_warranty_start  date,      -- "Warranty Start Date"
  export_warranty_years  numeric,   -- "Warranty Period (in Years)"
  export_warranty_end    date,      -- "Warranty End Date"
  export_pm_visits       numeric,   -- "PM VISITS"
  item_code              text,
  product_details        text,
  sold_through           text,
  call_status            text,
  report                 text,
  report_available       text,      -- "Report Available?"
  extra           jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
comment on table public.old_installation_details is
  'Old Installation Details used for Warranty Start Date (0530): the AppSheet InstallationDetails export, loaded by Bulk Uploads. Kept apart from installation_warranty_starts, which RITHI writes itself.';
create unique index if not exists old_installation_details_ucn_key on public.old_installation_details (ucn_key);
create index if not exists old_installation_details_machine on public.old_installation_details (machine_key);

alter table public.old_installation_details enable row level security;
-- Read: a signed-in login WITH A PROFILE (0464's rule, written into the policy
-- so no restrictive companion is needed). Write: Bulk Uploads, as 0332.
drop policy if exists oid_read on public.old_installation_details;
create policy oid_read on public.old_installation_details for select
  using (auth.uid() is not null and exists (select 1 from public.profiles p where p.id = auth.uid()));
drop policy if exists oid_insert on public.old_installation_details;
create policy oid_insert on public.old_installation_details for insert
  with check ((select public.has_perm('bulk.upload')));
drop policy if exists oid_update on public.old_installation_details;
create policy oid_update on public.old_installation_details for update
  using ((select public.has_perm('bulk.upload'))) with check ((select public.has_perm('bulk.upload')));
revoke all on public.old_installation_details from anon;
grant select, insert, update on public.old_installation_details to authenticated;
grant usage on sequence public.old_installation_details_id_seq to authenticated;

do $$
begin
  if to_regprocedure('public.sys_columns_attach(regclass)') is not null then
    perform public.sys_columns_attach('public.old_installation_details'::regclass);
  end if;
end $$;

-- The same before-trigger as 0332: the solved day from its time, and the
-- system-written warranty fields not taken from the caller.
create or replace function public.old_installation_details_biu()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.warranty_choice := btrim(coalesce(new.warranty_choice, ''));
  if new.solved_date is null and new.call_solved_at is not null then
    new.solved_date := (new.call_solved_at at time zone 'Asia/Kolkata')::date;
  end if;
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.warranty_start := null; new.warranty_end := null; new.period_months := null;
    else
      new.warranty_start := old.warranty_start; new.warranty_end := old.warranty_end;
      new.period_months := old.period_months;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists old_installation_details_biu on public.old_installation_details;
create trigger old_installation_details_biu before insert or update on public.old_installation_details
  for each row execute function public.old_installation_details_biu();

-- The latest solved installation of a machine, across RITHI's rows and the old
-- uploaded ones. Replaces 0332's (which read installation_warranty_starts only).
create or replace function public.machine_install_warranty_start(p_item text, p_serial text)
returns date language sql stable security definer set search_path = public as $$
  select case when lower(w.warranty_choice) = 'installation call solved date' then w.solved_date end
    from (select x.warranty_choice, x.solved_date, 1 as rithi, x.id
            from public.installation_warranty_starts x
           where x.machine_key = lower(btrim(coalesce(p_item, ''))) || '|' || lower(btrim(coalesce(p_serial, '')))
          union all
          select o.warranty_choice, o.solved_date, 0, o.id
            from public.old_installation_details o
           where o.machine_key = lower(btrim(coalesce(p_item, ''))) || '|' || lower(btrim(coalesce(p_serial, '')))) w
   order by w.solved_date desc nulls last, w.rithi desc, w.id desc
   limit 1;
$$;
revoke execute on function public.machine_install_warranty_start(text, text) from public, anon, authenticated;

-- After a row is saved: re-sync the machine (and the old one if the product or
-- serial changed), then show the resulting warranty on the row -- 0332's rule.
create or replace function public.old_installation_to_product()
returns trigger language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if tg_op = 'UPDATE' and (old.product_name, old.serial) is distinct from (new.product_name, new.serial) then
    perform public.sync_product_machine(old.product_name, old.serial);
  end if;
  perform public.sync_product_machine(new.product_name, new.serial);
  select x.warranty_start, x.warranty_end into p from public.products x where x.machine_key = new.machine_key;
  update public.old_installation_details w
     set warranty_start = p.warranty_start,
         warranty_end   = p.warranty_end,
         period_months  = (select coalesce(i.warranty_months, h.warranty_months, i.warranty_years * 12, h.warranty_years * 12)
                             from public.sale_items i left join public.sale_entries h on h.sa_number = i.sa_number
                            where lower(btrim(coalesce(i.product_name, ''))) || '|' || lower(btrim(coalesce(i.serial_number, ''))) = new.machine_key
                            order by coalesce(i.warranty_end, h.warranty_end) desc nulls last, i.id desc limit 1)
   where w.id = new.id
     and ((w.warranty_start, w.warranty_end) is distinct from (p.warranty_start, p.warranty_end)
          or w.period_months is null);
  return null;
end $$;
revoke execute on function public.old_installation_to_product() from public, anon, authenticated;
drop trigger if exists zz_old_installation_to_product on public.old_installation_details;
create trigger zz_old_installation_to_product
  after insert or update of product_name, serial, warranty_choice, solved_date, call_solved_at
  on public.old_installation_details
  for each row execute function public.old_installation_to_product();

-- THE MOVE, once.
do $$
declare n integer; m integer := 0; k record;
begin
  if exists (select 1 from public.one_time_fixes_done where name = '0530_old_installations_moved') then
    raise notice '0530: the uploaded installation rows were moved before -- not touched again';
    return;
  end if;
  create temp table _moved on commit drop as
    select * from public.installation_warranty_starts where source = 'Upload';
  insert into public.old_installation_details
    (ucn, call_number, product_name, serial, party_name, reg_date, warranty_choice,
     call_solved_at, solved_date, warranty_start, warranty_end, period_months,
     engineer, visit_at, visit_entry_at, remarks, extra, created_at)
  -- visit_entry_at is read through jsonb: 0529 adds it in a module that runs
  -- AFTER this one on a fresh build, where there is nothing to move anyway.
  select ucn, call_number, product_name, serial, party_name, reg_date, warranty_choice,
         call_solved_at, solved_date, warranty_start, warranty_end, period_months,
         engineer, visit_at, (to_jsonb(x) ->> 'visit_entry_at')::timestamptz, remarks, extra, created_at
    from _moved x
  on conflict (ucn_key) do nothing;
  get diagnostics n = row_count;
  delete from public.installation_warranty_starts w using _moved x where w.id = x.id;
  -- The machines they name, re-read from the new place.
  for k in select distinct product_name, serial from _moved loop
    perform public.sync_product_machine(k.product_name, k.serial);
    m := m + 1;
  end loop;
  insert into public.one_time_fixes_done (name, detail)
  values ('0530_old_installations_moved',
          format('%s uploaded installation row(s) moved to old_installation_details; %s machine(s) re-synced', n, m));
  raise notice '0530: % uploaded installation row(s) moved; % machine(s) re-synced', n, m;
end $$;
