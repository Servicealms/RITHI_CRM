-- ===========================================================================
-- 0559  TENDER / SCHEME ON A CONTRACT, IN COLUMNS OF ITS OWN
--
-- The user, 2026-12-29: "i have a few Tender / Govt or Any Particular set of
-- Products - For Example B-TNMSC-ORION-G|1280 - Which is TNMSC, i want to
-- Extract these into Separate Columns in the Contract Register and also renew
-- the Contract in Bulk"; and "For this one, the Name is CV1K, for all TNMSC
-- items".
--
-- Until now the tender existed in ONE place: inside the imported line's UID,
-- `B-<SCHEME>-<Product>|<Serial>`. Nothing could filter, count or renew by it.
-- Each hospital under a tender has its own MC number, so the tender belongs to
-- the CONTRACT (the header), and every machine line inherits it through
-- `contract_details`, as it inherits the period and the type.
--
--   tender_scheme  the scheme code, e.g. TNMSC -- read from the UID
--   tender_name    the tender's name, e.g. CV1K -- the user's word, per tender
--                  (a renewal may be a different tender of the same scheme, so
--                  it is kept on the contract and not in a master of schemes)
--
-- THE UID IS READ ONLY WHERE IT PROVES ITSELF. A `B-` prefix alone is not a
-- scheme: `B-ORION-G|123` would give "ORION". The code is taken only when what
-- follows it is EXACTLY the line's own product name and serial, so the split
-- reads the UID back. Nothing typed is ever overwritten: both fills are
-- `where ... is null`, and a re-run changes nothing.
-- ===========================================================================

alter table public.contract_entries
  add column if not exists tender_scheme text,
  add column if not exists tender_name   text;

comment on column public.contract_entries.tender_scheme is
  'Tender / scheme code (e.g. TNMSC). Read from the line UID B-<SCHEME>-<Product>|<Serial> where it reads back exactly (0559); typed otherwise.';
comment on column public.contract_entries.tender_name is
  'The tender''s name (e.g. CV1K for the TNMSC contracts, the user 2026-12-29). Per contract, carried and editable on renewal.';

-- The scheme a line's UID names, or NULL when the UID does not prove one.
create or replace function public.contract_uid_scheme(p_uid text, p_product text, p_serial text)
returns text language sql immutable as $$
  select case
           when p_uid ~ '^B-[A-Za-z0-9]{2,12}-.+\|[^|]*$'
            and lower(substring(p_uid from '^B-[A-Za-z0-9]{2,12}-(.*)\|[^|]*$')) = lower(btrim(coalesce(p_product, '')))
            and substring(p_uid from '\|([^|]*)$') = btrim(coalesce(p_serial, ''))
            and btrim(coalesce(p_product, '')) <> ''
           then upper(substring(p_uid from '^B-([A-Za-z0-9]{2,12})-'))
         end;
$$;

-- 1. EXISTING CONTRACTS: the scheme most of the contract's lines name (one
--    scheme per contract in practice; the mode settles a stray line).
with per_line as (
  select i.mc_number, public.contract_uid_scheme(i.uid, i.product_name, i.serial_number) as scheme
    from public.contract_items i
),
pick as (
  select distinct on (mc_number) mc_number, scheme
    from per_line where scheme is not null
   group by mc_number, scheme
   order by mc_number, count(*) desc, scheme
)
update public.contract_entries h
   set tender_scheme = p.scheme
  from pick p
 where p.mc_number = h.mc_number
   and h.tender_scheme is null;

-- 2. THE TNMSC TENDER IS CV1K (the user's instruction, for all TNMSC items).
update public.contract_entries
   set tender_name = 'CV1K'
 where tender_scheme = 'TNMSC'
   and tender_name is null;

-- 3. A LINE LOADED LATER fills its contract's scheme the same way, and only
--    where the contract has none. AFTER insert, so it never touches the line.
create or replace function public.contract_items_tender_scheme()
returns trigger language plpgsql security definer set search_path = public as $$
declare v text := public.contract_uid_scheme(new.uid, new.product_name, new.serial_number);
begin
  if v is not null then
    update public.contract_entries
       set tender_scheme = v
     where mc_number = new.mc_number
       and tender_scheme is null;
  end if;
  return null;
end $$;
-- Called by the trigger only, which runs as the owner (lockdown rule).
revoke execute on function public.contract_items_tender_scheme() from public, anon, authenticated;

drop trigger if exists contract_items_tender_scheme on public.contract_items;
create trigger contract_items_tender_scheme
  after insert on public.contract_items
  for each row execute function public.contract_items_tender_scheme();

-- 4. THE REGISTER'S VIEW GAINS BOTH, APPENDED (a view can only append), from
--    the contract. Restated from the database's own definition (0036).
create or replace view public.contract_details as
 SELECT i.id,
    i.uid,
    i.mc_number,
    i.priority,
    i.product_code,
    i.product_name,
    i.serial_number,
    (((
        CASE
            WHEN (COALESCE(i.product_code, ''::text) = ''::text) THEN ''::text
            ELSE (i.product_code || '|'::text)
        END || COALESCE(i.product_name, ''::text)) || '|'::text) || COALESCE(i.serial_number, ''::text)) AS item_details_long,
    ((COALESCE(i.product_name, ''::text) || '|'::text) || COALESCE(i.serial_number, ''::text)) AS item_details,
    COALESCE(i.entry_at, h.entry_at) AS contract_entry_date,
    COALESCE(i.party_name, h.party_name) AS party_name,
    COALESCE(i.payment_schedule, h.payment_schedule) AS payment_schedule,
    COALESCE(i.bill_generate_at, h.bill_generate_at) AS bill_generate_at,
    COALESCE(i.contract_type, h.contract_type) AS contract_type,
    COALESCE(i.contract_start, h.contract_start) AS contract_start,
    COALESCE(i.contract_end, h.contract_end) AS contract_end,
    COALESCE(i.contract_years, h.contract_years) AS contract_years,
    COALESCE(i.contract_months, h.contract_months) AS contract_months,
    COALESCE(i.pm_visits_total, h.pm_visits_total) AS pm_visits_total,
    COALESCE(i.status, h.status) AS status_keyed,
    cover_state(COALESCE(i.contract_end, h.contract_end)) AS contract_state,
    i.rate,
    i.item_tax_amount,
    i.total_after_tax,
    i.present_item_status,
    i.last_contract_number,
    i.last_contract_end,
    i.sa_number,
    i.sa_end_date,
    i.added_by,
    h.prev_mc_number,
    ( SELECT array_agg(t.k) AS array_agg
           FROM ( VALUES ('entry_at'::text,(i.entry_at IS NOT NULL)), ('party_name'::text,(i.party_name IS NOT NULL)), ('payment_schedule'::text,(i.payment_schedule IS NOT NULL)), ('bill_generate_at'::text,(i.bill_generate_at IS NOT NULL)), ('contract_type'::text,(i.contract_type IS NOT NULL)), ('contract_start'::text,(i.contract_start IS NOT NULL)), ('contract_end'::text,(i.contract_end IS NOT NULL)), ('contract_years'::text,(i.contract_years IS NOT NULL)), ('contract_months'::text,(i.contract_months IS NOT NULL)), ('pm_visits_total'::text,(i.pm_visits_total IS NOT NULL)), ('status'::text,(i.status IS NOT NULL))) t(k, on_)
          WHERE t.on_) AS overridden,
    i.updated_at,
    h.tender_scheme,
    h.tender_name
   FROM (contract_items i
     JOIN contract_entries h ON ((h.mc_number = i.mc_number)));

-- `create or replace view` DROPS security_invoker (CLAUDE.md): re-assert it,
-- or every signed-in user reads every contract line as the owner.
alter view public.contract_details set (security_invoker = on);
grant select on public.contract_details to authenticated;
