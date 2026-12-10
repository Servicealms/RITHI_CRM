-- ===========================================================================
-- 0536 — A TRANSFER'S TIMESTAMP IS ITS TRANSFER DATE AND TIME.
--
--   The user, 2026-12-10, asked why "Transferred at" read 14-Sep-2026 on every
--   AppSheet transfer: "Transfer Date is Date & Time; Use that as Timestamp
--   and Also as a Separate field as Transfer Date [Date field]".
--
-- transferred_at (0240) was "when RITHI was told", defaulting to now(), and the
-- upload never filled it -- so every transfer loaded from AppSheet carried the
-- moment it was first loaded (14-Sep-2026 00:32:04). That is not cosmetic:
-- machine_current_party() and machine_owner_details() order a transfer
-- against a sale entry by it, so a 2022 transfer loaded in 2026 beat a sale
-- entered in 2023, and a machine's several AppSheet transfers tied on one
-- instant and were ordered by load order instead of by date.
--
-- THE RULE: where the row carries the export's Transfer Date WITH its time
-- (transfer_at, 0529), that IS its timestamp. transfer_date stays the day, as
-- a field of its own. A transfer recorded in RITHI has no transfer_at and keeps
-- the moment it was saved.
--
-- A BEFORE trigger rather than the upload alone, so a re-upload, an edit and
-- this backfill all follow one rule. Named to run before every other trigger
-- that reads the column.
-- ===========================================================================

-- The column is 0529's (Product Database 3.0), a module that runs AFTER this
-- one on a fresh build; added here too, identically, so the rule can read it.
alter table public.ownership_transfers add column if not exists transfer_at timestamptz;

create or replace function public.ownership_transfer_timestamp()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.transfer_at is not null then
    new.transferred_at := new.transfer_at;
  end if;
  return new;
end $$;
revoke execute on function public.ownership_transfer_timestamp() from public, anon, authenticated;
drop trigger if exists ownership_transfer_a_timestamp on public.ownership_transfers;
create trigger ownership_transfer_a_timestamp before insert or update on public.ownership_transfers
  for each row execute function public.ownership_transfer_timestamp();

-- The rows already loaded. Each update re-works its machine through the
-- existing after-triggers, so the Product Database's party is re-decided by
-- the corrected time. Idempotent: a row already right is not touched.
do $$
declare n integer;
begin
  update public.ownership_transfers set transferred_at = transfer_at
   where transfer_at is not null and transferred_at is distinct from transfer_at;
  get diagnostics n = row_count;
  raise notice '0536: % transfer(s) now timestamped by their Transfer Date and time', n;
end $$;
