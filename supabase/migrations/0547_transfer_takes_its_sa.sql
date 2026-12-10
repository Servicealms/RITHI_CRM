-- ===========================================================================
-- 0547 — A TRANSFER WITH NO NEW WARRANTY DATE CARRIES ITS OWN SA'S WARRANTY.
--
--   The user, 2026-12-10: "in the Ownership Transfer - Where it doesnt get a
--   new Warranty Date - Use the Same details from its SA Number". Asked, they
--   chose: still numbered with the OT number; "no new warranty date" = the
--   Warranty Start Date is BLANK or the SAME as its SA's; the SA is the one the
--   transfer itself names (sa_number), else the machine's latest sale.
--
-- ownership_transfer_sa(item, serial, sa) -- the sale a transfer follows:
-- its own SA Number's line for that machine (else that SA's entry), and only
-- where it names none, the machine's latest sale (0531's choice). Gives the
-- start, end, period in months and PM visits, line first, entry second.
--
-- ownership_transfer_carries_warranty() (0531): where the start is blank or
-- equals that SA's, the transfer takes the SA's start, period and PM visits
-- (before: blank start only, the latest sale, its own PM visits kept). A
-- different start is a fresh warranty and is left alone.
-- ownership_transfer_warranty() (0383): unchanged, except that such a
-- transfer's END is the SA's own end where the SA has one, not start + period
-- recomputed. The machine's Warranty Number stays the OT number (0383).
--
-- ONCE, every transfer is re-saved so the rule applies to it; each one whose
-- warranty changed gets ownership_transfers.correction_note -- the date, the
-- SA and every value before -> after -- shown in the Ownership Transfer
-- register (one_time_fixes_done '0547_transfer_takes_its_sa').
-- ===========================================================================

alter table public.ownership_transfers add column if not exists correction_note text not null default '';

create or replace function public.ownership_transfer_sa(p_item text, p_serial text, p_sa text)
returns table (sa text, ws date, we date, wm numeric, pm integer)
language sql stable security definer set search_path = public as $$
  -- OWNER RIGHTS, because the transfer trigger calls it AS THE PERSON SAVING
  -- THE TRANSFER, and that person holds ownership.transfer but need not hold
  -- masters.view -- under their own rights the SA would read as missing and
  -- the warranty would silently not be copied. The gate below is what keeps
  -- it from being a way to read sales: a signed-in caller must hold the right
  -- to record a transfer (or to read the sales anyway); no signed-in caller
  -- at all is the migration's own backfill or the SQL editor.
  select x.sa, x.ws, x.we, x.wm, x.pm from (
    -- its own SA Number: that SA's line for this machine first, else the entry
    select 1 as o, h.sa_number as sa,
           coalesce(i.warranty_start, h.warranty_start) as ws,
           coalesce(i.warranty_end, h.warranty_end) as we,
           coalesce(i.warranty_months, h.warranty_months,
                    round(coalesce(i.warranty_years, h.warranty_years) * 12))::numeric as wm,
           coalesce(i.pm_visits, h.pm_visits) as pm,
           (i.id is not null) as own_line, i.id, h.entry_at
      from public.sale_entries h
      left join public.sale_items i
        on i.sa_number = h.sa_number
       and lower(btrim(coalesce(i.product_name, ''))) = lower(btrim(coalesce(p_item, '')))
       and lower(btrim(coalesce(i.serial_number, ''))) = lower(btrim(coalesce(p_serial, '')))
     where nullif(btrim(coalesce(p_sa, '')), '') is not null
       and lower(btrim(h.sa_number)) = lower(btrim(p_sa))
    union all
    -- none named (or not found): the machine's latest sale, 0531's order
    select 2, nullif(btrim(coalesce(i.sa_number, '')), ''),
           coalesce(i.warranty_start, h.warranty_start),
           coalesce(i.warranty_end, h.warranty_end),
           coalesce(i.warranty_months, h.warranty_months,
                    round(coalesce(i.warranty_years, h.warranty_years) * 12))::numeric,
           coalesce(i.pm_visits, h.pm_visits),
           true, i.id, h.entry_at
      from public.sale_items i
      left join public.sale_entries h on h.sa_number = i.sa_number
     where lower(btrim(coalesce(i.product_name, ''))) = lower(btrim(coalesce(p_item, '')))
       and lower(btrim(coalesce(i.serial_number, ''))) = lower(btrim(coalesce(p_serial, '')))
  ) x
  where auth.uid() is null
     or (select public.has_perm('ownership.transfer'))
     or (select public.has_perm('masters.view'))
     or (select public.has_perm('cover.edit.entries'))
  order by x.o, x.own_line desc, x.entry_at desc nulls last, x.we desc nulls last, x.id desc nulls last
  limit 1;
$$;
-- callable by a signed-in user (the trigger runs as them), never by the
-- public key; caught by sold_through_dealer_test, which saves a transfer as
-- `authenticated` -- a revoke here refused EVERY transfer save.
revoke execute on function public.ownership_transfer_sa(text, text, text) from public, anon;
grant execute on function public.ownership_transfer_sa(text, text, text) to authenticated;

create or replace function public.ownership_transfer_carries_warranty()
returns trigger language plpgsql set search_path = public as $$
declare s record;
begin
  select * into s from public.ownership_transfer_sa(new.item_name, new.serial_number, new.sa_number);
  if s.ws is null or coalesce(s.wm, 0) <= 0 then return new; end if;
  -- A different start is a fresh warranty: kept as typed.
  if new.warranty_start is not null and new.warranty_start <> s.ws then return new; end if;
  new.warranty_start  := s.ws;
  new.warranty_months := s.wm;
  new.pm_visits       := coalesce(s.pm, new.pm_visits);
  new.sa_number       := coalesce(nullif(btrim(coalesce(new.sa_number, '')), ''), s.sa);
  return new;
end $$;

create or replace function public.ownership_transfer_warranty()
returns trigger language plpgsql set search_path = public as $$
declare s record;
begin
  if new.warranty_start is null then
    new.warranty_months := null; new.warranty_years := null; new.warranty_end := null;
    return new;
  end if;
  if new.warranty_months is null or new.warranty_months <= 0 then
    raise exception 'A fresh warranty needs its period in months (more than 0).';
  end if;
  -- The Warranty Number the machine will carry is this transfer's OT number.
  if btrim(coalesce(new.reference_no, '')) = '' then
    raise exception 'A fresh warranty needs the transfer''s Reference no. (its OT number) -- it becomes the machine''s Warranty Number.';
  end if;
  new.warranty_months := round(new.warranty_months);
  new.warranty_years  := round(new.warranty_months / 12.0, 2);
  new.warranty_end    := (date_trunc('month', new.warranty_start)::date
                          + make_interval(months => new.warranty_months::int)
                          + make_interval(days   => extract(day from new.warranty_start)::int - 1))::date - 1;
  -- NO NEW WARRANTY DATE (0547): the SA's own end, where it has one.
  select * into s from public.ownership_transfer_sa(new.item_name, new.serial_number, new.sa_number);
  if s.ws is not null and new.warranty_start = s.ws and round(coalesce(s.wm, 0)) = new.warranty_months
     and s.we is not null then
    new.warranty_end := s.we;
  end if;
  return new;
end $$;

-- ---- once: every transfer re-saved, each change noted ------------------------
do $$
declare n integer; r record; skipped integer := 0;
begin
  if exists (select 1 from public.one_time_fixes_done where name = '0547_transfer_takes_its_sa') then
    return;
  end if;
  -- Only the transfers the rule reaches: start blank or equal to its SA's.
  create temp table ot_before on commit drop as
  select t.id, t.warranty_start, t.warranty_months, t.warranty_end, t.pm_visits, t.sa_number
    from public.ownership_transfers t
   cross join lateral public.ownership_transfer_sa(t.item_name, t.serial_number, t.sa_number) s
   where s.ws is not null and coalesce(s.wm, 0) > 0
     and (t.warranty_start is null or t.warranty_start = s.ws);

  -- One at a time: a row another rule refuses is skipped and counted, never
  -- allowed to stop the rest.
  for r in select id from ot_before order by id loop
    begin
      update public.ownership_transfers set warranty_start = warranty_start where id = r.id;
    exception when others then
      skipped := skipped + 1;
    end;
  end loop;

  with ch as (
    select t.id, t.sa_number,
           concat_ws('; ',
             case when b.warranty_start is distinct from t.warranty_start then
               'Warranty Start ' || coalesce(to_char(b.warranty_start, 'DD-Mon-YYYY'), '(blank)') || ' -> ' || coalesce(to_char(t.warranty_start, 'DD-Mon-YYYY'), '(blank)') end,
             case when b.warranty_months is distinct from t.warranty_months then
               'Period ' || coalesce(b.warranty_months::text, '(blank)') || ' -> ' || coalesce(t.warranty_months::text, '(blank)') || ' months' end,
             case when b.warranty_end is distinct from t.warranty_end then
               'Warranty End ' || coalesce(to_char(b.warranty_end, 'DD-Mon-YYYY'), '(blank)') || ' -> ' || coalesce(to_char(t.warranty_end, 'DD-Mon-YYYY'), '(blank)') end,
             case when b.pm_visits is distinct from t.pm_visits then
               'PM Visits ' || coalesce(b.pm_visits::text, '(blank)') || ' -> ' || coalesce(t.pm_visits::text, '(blank)') end,
             case when b.sa_number is distinct from t.sa_number then
               'SA Number ' || coalesce(nullif(b.sa_number, ''), '(blank)') || ' -> ' || coalesce(nullif(t.sa_number, ''), '(blank)') end) as what
      from public.ownership_transfers t join ot_before b on b.id = t.id
     where (b.warranty_start, b.warranty_months, b.warranty_end, b.pm_visits, b.sa_number)
           is distinct from (t.warranty_start, t.warranty_months, t.warranty_end, t.pm_visits, t.sa_number))
  update public.ownership_transfers t
     set correction_note = case when btrim(t.correction_note) = '' then '' else t.correction_note || ' | ' end
         || to_char(now() at time zone 'Asia/Kolkata', 'DD-Mon-YYYY')
         || ' warranty taken from ' || coalesce(nullif(ch.sa_number, ''), 'its SA') || ' (no new warranty date): ' || ch.what
    from ch where t.id = ch.id;
  get diagnostics n = row_count;

  insert into public.one_time_fixes_done (name, detail)
  values ('0547_transfer_takes_its_sa',
          format('%s transfer(s) with no new warranty date now carry their own SA''s warranty; %s skipped (refused by another rule)', n, skipped));
  raise notice '0547: % transfer(s) with no new warranty date now carry their own SA''s warranty; % skipped', n, skipped;
end $$;
