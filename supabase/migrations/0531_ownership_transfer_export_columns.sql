-- ===========================================================================
-- 0531  EVERY COLUMN OF THE OWNERSHIP TRANSFER EXPORT HAS A COLUMN OF ITS OWN
-- (the user, 2026-12-10: "I want all these fields retained as Columns").
--
-- The AppSheet OwnershipTransfer export carries 31 headings. Nine already had a
-- column (OT Number, Transfer Date, Party Name FROM / TO, Item Name, Item
-- Serial Number, Remarks, File Upload); the other 22 went into `extra` as text,
-- where nothing can sort, filter or use them. They get columns here, typed.
--
-- THE WARRANTY. The upload ALSO loads the export's Warranty Start Date and
-- Warranty Period (in Months) as the transfer's warranty (warranty_start /
-- warranty_months, 0383) -- AppSheet's Transfer form pre-filled the machine's
-- warranty and its workbook took the newest of sale, transfer and installation
-- (the user, 2026-12-10; numbered with the OT number: "OT number better").
-- The export_* columns below keep what the file said AS WRITTEN, its own end
-- and years included, beside what the database works out. The export's Sold
-- Through is kept apart from sold_through, which the database works out from
-- the From party (0328).
--
-- Filled by the next upload of the export; rows already loaded keep their
-- values in `extra` until then.
-- ===========================================================================

alter table public.ownership_transfers
  add column if not exists priority                numeric,
  add column if not exists item_details_long       text,
  add column if not exists item_details            text,
  add column if not exists item_code               text,
  add column if not exists product_details         text,
  add column if not exists export_sold_through     text,
  add column if not exists sa_number               text,
  add column if not exists export_warranty_start   date,
  add column if not exists export_warranty_years   numeric,
  add column if not exists export_warranty_end     date,
  add column if not exists pm_visits               numeric,
  add column if not exists export_warranty_months  numeric,
  add column if not exists source_added_by         text,
  add column if not exists sa_start_date           date,
  add column if not exists sa_period_years         numeric,
  add column if not exists sa_end_date             date,
  add column if not exists check1                  text,
  add column if not exists check2                  text,
  add column if not exists state                   text,
  add column if not exists city                    text,
  add column if not exists engineer                text,
  add column if not exists add_call                text,
  add column if not exists inst_call               text;

comment on column public.ownership_transfers.export_warranty_start is
  'The export''s "Warranty Start Date", as written (0531). The upload also loads it as the transfer''s warranty (warranty_start, 0383), where it has a period in months.';
comment on column public.ownership_transfers.export_sold_through is
  'The export''s "Sold Through", as written (0531). sold_through is worked out from the From party (0328).';
comment on column public.ownership_transfers.sa_start_date is
  'The export''s "StartDate(SA)": the sale''s warranty start as the export showed it (0531).';

-- ---- UNTICKED, THE TRANSFER CARRIES THE SALE'S WARRANTY ----------------------
-- The user, 2026-12-10, on RITHI's "Give the new owner a fresh warranty": "When
-- unticked - Copy the details that are there in SA Entry to OT.. If ticked then
-- the newer dates and period" -- as AppSheet's Transfer form did, which
-- pre-filled the machine's warranty on every transfer. Numbered with the OT
-- number either way ("Keep the OT number - the SA number is causing
-- confusions").
--
-- So a transfer saved WITHOUT a Warranty Start -- the form unticked, an upload
-- row with none, anything through the API -- takes the machine's latest
-- sale's start, period in months, PM visits and SA number. A transfer WITH a
-- start keeps its own. The end and the years are then worked out by
-- ownership_transfer_warranty (0383), which runs after this one (triggers
-- fire in name order). A sale with a start but no period gives nothing: 0383
-- would refuse a start without months, and a guessed period is worse than none.
create or replace function public.ownership_transfer_carries_warranty()
returns trigger language plpgsql set search_path = public as $$
declare s record;
begin
  if new.warranty_start is not null then return new; end if;
  select coalesce(i.warranty_start, h.warranty_start) as ws,
         coalesce(i.warranty_months, h.warranty_months,
                  round(coalesce(i.warranty_years, h.warranty_years) * 12)) as wm,
         coalesce(i.pm_visits, h.pm_visits) as pm,
         nullif(btrim(coalesce(i.sa_number, '')), '') as sa
    into s
    from public.sale_items i
    left join public.sale_entries h on h.sa_number = i.sa_number
   where lower(btrim(coalesce(i.product_name, ''))) = lower(btrim(coalesce(new.item_name, '')))
     and lower(btrim(coalesce(i.serial_number, ''))) = lower(btrim(coalesce(new.serial_number, '')))
   order by h.entry_at desc nulls last, coalesce(i.warranty_end, h.warranty_end) desc nulls last, i.id desc
   limit 1;
  if s.ws is null or coalesce(s.wm, 0) <= 0 then return new; end if;
  new.warranty_start  := s.ws;
  new.warranty_months := s.wm;
  new.pm_visits       := coalesce(new.pm_visits, s.pm);
  new.sa_number       := coalesce(nullif(btrim(coalesce(new.sa_number, '')), ''), s.sa);
  return new;
end $$;
revoke execute on function public.ownership_transfer_carries_warranty() from public, anon, authenticated;
drop trigger if exists ownership_transfer_carries_warranty on public.ownership_transfers;
create trigger ownership_transfer_carries_warranty before insert or update on public.ownership_transfers
  for each row execute function public.ownership_transfer_carries_warranty();
