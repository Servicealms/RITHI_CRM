-- ===========================================================================
-- 0533  EVERY COLUMN OF THE OWNERSHIP TRANSFER EXPORT HAS A COLUMN OF ITS OWN
-- (the user, 2026-12-10: "I want all these fields retained as Columns").
--
-- The AppSheet OwnershipTransfer export carries 31 headings. Nine already had a
-- column (OT Number, Transfer Date, Party Name FROM / TO, Item Name, Item
-- Serial Number, Remarks, File Upload); the other 22 went into `extra` as text,
-- where nothing can sort, filter or use them. They get columns here, typed.
--
-- WHAT THESE COLUMNS DO NOT DO. They record what the export says. The
-- export's Warranty Start / Period / End are NOT written into warranty_start /
-- warranty_months / warranty_end -- those are the transfer's FRESH warranty
-- (0383), which changes the machine's warranty and is still the user's
-- decision. Likewise the export's Sold Through is kept apart from
-- sold_through, which the database works out from the From party (0328).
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
  add column if not exists export_pm_visits        numeric,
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
  'The export''s "Warranty Start Date", as written (0533). Not the fresh warranty (warranty_start, 0383): it changes no machine''s warranty.';
comment on column public.ownership_transfers.export_sold_through is
  'The export''s "Sold Through", as written (0533). sold_through is worked out from the From party (0328).';
comment on column public.ownership_transfers.sa_start_date is
  'The export''s "StartDate(SA)": the sale''s warranty start as the export showed it (0533).';
