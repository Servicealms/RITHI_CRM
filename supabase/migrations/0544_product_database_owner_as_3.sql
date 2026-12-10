-- ===========================================================================
-- 0544 — THE PRODUCT DATABASE TAKES ITS OWNER THE WAY 3.0 DOES.
--
--   The user, 2026-12-10: "Solved Calls is only applicable for Warranty Start
--   Date. Not the Owner or the Warranty or Contract No" ... "apply this to
--   Product Database and Fix it". Asked, they chose "Owner from latest record"
--   and "Warranty start from solved call", every machine fixed now, logged and
--   reversible (0545 does the fixing).
--
-- 1. THE OWNER IS THE LATEST WARRANTY SALE, CONTRACT OR OWNERSHIP TRANSFER.
--    machine_current_party() (0240) read the sale and the transfer only, so a
--    newer contract naming another customer was ignored (ANAVENT 118). It
--    reads the contract lines too, dated by their entry (line's, else the
--    entry's, else created_at); on an exact tie a transfer beats a contract,
--    and a contract beats a sale -- 3.0's order (0529 owner_ev). Never a
--    solved call. Everything that asks it -- the products trigger (0457), a
--    sale's save, a transfer -- follows. machine_owner_details() gives a
--    contract owner that customer's Party Master details, like a transferee,
--    and says "Contract MC..." as the deciding record.
--
-- 2. THE WARRANTY IS NOT CHANGED HERE. The Product Database already lets a
--    solved installation decide only the warranty START (end = start + the
--    period; the number stays the sale's), as the user's rule says. Taking
--    3.0's warranty wholesale was tried and refused: for a RITHI installation
--    3.0 reads installation_warranty_starts.warranty_start, which is WRITTEN
--    FROM the Product Database (0332), so each would feed the other and a
--    changed answer ("Invoice Date") left the old start in place
--    (install_warranty_start_test, step 5).
-- ===========================================================================

-- ---- 1. the owner ------------------------------------------------------------
create or replace function public.machine_current_party(p_item_name text, p_serial text)
returns text language sql stable set search_path = public as $$
  with m as (select lower(btrim(coalesce(p_item_name, ''))) as n,
                    lower(btrim(coalesce(p_serial, '')))    as s),
  ev as (
    (select coalesce(h.party_name, '') as party, coalesce(h.entry_at, i.created_at) as at, 1 as rnk, i.id
       from public.sale_items i
       join public.sale_entries h on h.sa_number = i.sa_number, m
      where lower(btrim(coalesce(i.product_name, ''))) = m.n
        and lower(btrim(coalesce(i.serial_number, ''))) = m.s
      order by coalesce(h.entry_at, i.created_at) desc nulls last, i.id desc
      limit 1)
    union all
    (select coalesce(nullif(btrim(coalesce(i.party_name, '')), ''), h.party_name, '') as party,
            coalesce(i.entry_at, h.entry_at, i.created_at) as at, 2, i.id
       from public.contract_items i
       left join public.contract_entries h on h.mc_number = i.mc_number, m
      where lower(btrim(coalesce(i.product_name, ''))) = m.n
        and lower(btrim(coalesce(i.serial_number, ''))) = m.s
        and btrim(coalesce(nullif(btrim(coalesce(i.party_name, '')), ''), h.party_name, '')) <> ''
      order by coalesce(i.entry_at, h.entry_at, i.created_at) desc nulls last, i.id desc
      limit 1)
    union all
    (select coalesce(t.to_party, '') as party,
            coalesce(t.transferred_at, t.created_at, t.transfer_date::timestamptz) as at, 3, t.id
       from public.ownership_transfers t, m
      where lower(btrim(coalesce(t.item_name, ''))) = m.n
        and lower(btrim(coalesce(t.serial_number, ''))) = m.s
        and btrim(coalesce(t.to_party, '')) <> ''
      order by coalesce(t.transferred_at, t.created_at, t.transfer_date::timestamptz) desc nulls last, t.id desc
      limit 1))
  select party from ev order by at desc nulls last, rnk desc limit 1;
$$;

create or replace function public.machine_owner_details(p_item_name text, p_serial text)
returns table (party text, address text, city text, state text, engineer text, decided_by text)
language plpgsql stable set search_path = public as $$
declare
  n text := lower(btrim(coalesce(p_item_name, '')));
  s text := lower(btrim(coalesce(p_serial, '')));
  v_party text;
  -- Plain variables, not records: a record never selected into is "not
  -- assigned yet" and reading it errors (0329's lesson).
  v_sa text; v_buyer text; v_addr text; v_city text; v_state text; v_eng text;
  v_ref text; v_tdate date; v_tparty text; v_tat timestamptz;
  v_mc text; v_cparty text; v_cat timestamptz;
begin
  v_party := btrim(coalesce(public.machine_current_party(p_item_name, p_serial), ''));
  if v_party = '' then return; end if;

  -- The latest sale line, picked exactly as machine_current_party() picks it.
  select x.sa_number, coalesce(e.party_name, ''), coalesce(e.address, ''),
         coalesce(nullif(btrim(coalesce(x.city, '')), ''), e.city, ''),
         coalesce(nullif(btrim(coalesce(x.state, '')), ''), e.state, ''),
         coalesce(nullif(btrim(coalesce(x.engineer, '')), ''), e.engineer, '')
    into v_sa, v_buyer, v_addr, v_city, v_state, v_eng
    from public.sale_items x
    left join public.sale_entries e on e.sa_number = x.sa_number
   where lower(btrim(coalesce(x.product_name, ''))) = n and lower(btrim(coalesce(x.serial_number, ''))) = s
   order by coalesce(e.entry_at, x.created_at) desc nulls last, x.id desc limit 1;

  if v_sa is not null and lower(v_party) = lower(btrim(v_buyer)) then
    -- STILL WITH THE SALE'S BUYER: the sale entry's own details (0329).
    return query select v_party, v_addr, v_city, v_state, v_eng, 'Sale entry ' || v_sa;
    return;
  end if;

  -- WITH A TRANSFEREE OR A CONTRACT'S CUSTOMER: that owner's Party Master
  -- entry (0329); the deciding record is whichever of the two is later and
  -- names the owner, a transfer winning a tie.
  select x.reference_no, x.transfer_date, x.to_party,
         coalesce(x.transferred_at, x.created_at, x.transfer_date::timestamptz)
    into v_ref, v_tdate, v_tparty, v_tat
    from public.ownership_transfers x
   where lower(btrim(coalesce(x.item_name, ''))) = n and lower(btrim(coalesce(x.serial_number, ''))) = s
     and btrim(coalesce(x.to_party, '')) <> ''
   order by coalesce(x.transferred_at, x.created_at, x.transfer_date::timestamptz) desc nulls last, x.id desc limit 1;
  select i.mc_number, coalesce(nullif(btrim(coalesce(i.party_name, '')), ''), h.party_name, ''),
         coalesce(i.entry_at, h.entry_at, i.created_at)
    into v_mc, v_cparty, v_cat
    from public.contract_items i left join public.contract_entries h on h.mc_number = i.mc_number
   where lower(btrim(coalesce(i.product_name, ''))) = n and lower(btrim(coalesce(i.serial_number, ''))) = s
     and btrim(coalesce(nullif(btrim(coalesce(i.party_name, '')), ''), h.party_name, '')) <> ''
   order by coalesce(i.entry_at, h.entry_at, i.created_at) desc nulls last, i.id desc limit 1;

  return query
    select v_party,
           coalesce(nullif(btrim(pm.address), ''), ''), coalesce(nullif(btrim(pm.city), ''), ''),
           coalesce(nullif(btrim(pm.state), ''), ''), coalesce(nullif(btrim(pm.service_engineer), ''), ''),
           case when v_mc is not null and lower(btrim(v_cparty)) = lower(v_party)
                     and (v_tparty is null or lower(btrim(v_tparty)) <> lower(v_party)
                          or coalesce(v_cat, '-infinity') > coalesce(v_tat, '-infinity'))
                then 'Contract ' || coalesce(nullif(btrim(coalesce(v_mc, '')), ''), '')
                else 'Ownership transfer ' || coalesce(nullif(btrim(coalesce(v_ref, '')), ''), to_char(v_tdate, 'DD-Mon-YYYY'), '') end
      from (select 1) one
      left join lateral (select * from public.parties x where x.name_key = lower(v_party) limit 1) pm on true;
end $$;
revoke execute on function public.machine_owner_details(text, text) from public, anon, authenticated;
