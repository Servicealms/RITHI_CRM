-- ===========================================================================
-- WHERE IS THIS CALL, AND WHY IS IT NOT IN ITS REGISTER?   (read-only)
--
-- Asked 2026-12-19: "I am missing one Call in the Installation Register and I
-- suspect that it is not being Shown since is not from 2026." Run it in the
-- Supabase SQL editor with the UCN on the CHANGE ME line. It answers, for that
-- UCN, every reason a register can leave a call out:
--
--   * which of the three call tables holds it (Field / Installation / PM) --
--     a call in field_calls is never in the Installation register;
--   * whether it carries the 2025 DCCR-import mark (extra.imported_from,
--     0395), which keeps a call out of EVERY register on purpose;
--   * its state -- Solved or Cancelled calls are left out while Open only is on;
--   * its position, newest first, among its register's calls: the register
--     opens on the most recent 2,000 (REGISTER_PAGE), and Load more adds more;
--   * who it is allotted to -- an engineer is shown their own and a manager
--     their team's;
--   * whether it is only in CALL HISTORY (call_history, 0429 -- the 2018-2025
--     yearly sheets) or DCCR HISTORY (dccr_call_history, 0496). Those are kept
--     apart from the workflow on purpose and no register reads them, so a
--     2025 call that is there and in no call table was never carried forward
--     into this year's register (the user, 2026-12-19: "we used to migrate
--     every year to a new Database").
--
-- Row 1 echoes the UCN asked about; read it first. ONE result grid, as the
-- SQL editor shows only the last one.
-- ===========================================================================
with asked as (
  select btrim('CHANGE-ME') as ucn          -- <== CHANGE ME: the UCN to look for
),
found as (
  select 'Field Calls' as register, f.id, f.ucn, f.call_type, f.reg_date, f.open_state, f.cancelled_at,
         f.reopened_at, f.allocated_to, f.extra->>'imported_from' as imported_from
    from public.field_calls f, asked a where upper(f.ucn) = upper(a.ucn)
  union all
  select 'Installation Calls', i.id, i.ucn, i.call_type, i.reg_date, i.open_state, i.cancelled_at,
         i.reopened_at, i.allocated_to, i.extra->>'imported_from'
    from public.installation_calls i, asked a where upper(i.ucn) = upper(a.ucn)
  union all
  select 'PM Calls', p.id, p.ucn, p.call_type, p.reg_date, p.open_state, p.cancelled_at,
         p.reopened_at, p.allocated_to, p.extra->>'imported_from'
    from public.pm_calls p, asked a where upper(p.ucn) = upper(a.ucn)
),
pos as (
  -- Its place, newest first, among the calls its register lists (id order for
  -- Field and Installation; PM is read by registration date, so its place is
  -- not given). The 2025 DCCR import is left out, as the registers leave it.
  select f.register,
         case f.register
           when 'Field Calls' then (select count(*) from public.field_calls x
                                     where x.id >= f.id and x.extra->>'imported_from' is null)
           when 'Installation Calls' then (select count(*) from public.installation_calls x
                                     where x.id >= f.id and x.extra->>'imported_from' is null)
         end as place
    from found f
)
select n as "row", what, answer from (
  select 1 as n, 'UCN asked about' as what, (select ucn from asked) as answer
  union all
  select 2, 'Held in', coalesce((select string_agg(register, ', ') from found), 'NO CALL TABLE HOLDS THIS UCN -- check the number, or it was never registered')
  union all
  select 10 + row_number() over (), f.register || ': call type / registered',
         coalesce(nullif(f.call_type, ''), '(blank)') || ' / ' || coalesce(to_char(f.reg_date, 'DD-Mon-YYYY'), '(no date)')
    from found f
  union all
  select 20 + row_number() over (), f.register || ': state the register shows',
         case when f.cancelled_at is not null then 'Cancelled -- hidden while Open only is on'
              when f.reopened_at is not null then 'Reopened (open)'
              when f.open_state in ('Solved', 'Cancelled') then f.open_state || ' -- hidden while Open only is on'
              else coalesce(f.open_state, 'open') || ' (open)' end
    from found f
  union all
  select 30 + row_number() over (), f.register || ': 2025 DCCR import mark',
         case when f.imported_from is null then 'none -- a live call'
              else 'imported_from = ' || f.imported_from || ' -- kept out of every register on purpose (0395)' end
    from found f
  union all
  select 40 + row_number() over (), p.register || ': place, newest first',
         case when p.place is null then 'not counted (PM is read by registration date)'
              else p.place::text || case when p.place > 2000 then ' -- beyond the first 2,000 the register opens on: Load more, a search, or Open only (if it is open)'
                                         else ' -- within the first 2,000' end end
    from pos p
  union all
  select 60 + row_number() over (), 'In Call History (' || coalesce(h.source, '?') || ' ' || coalesce(h.record_year::text, '?') || ')',
         coalesce(nullif(h.call_type, ''), '(no type)') || ' / status ' || coalesce(nullif(h.call_status, ''), '(blank)')
           || ' / call ' || coalesce(to_char(h.call_at, 'DD-Mon-YYYY'), '(no date)')
           || ' -- history only: no register lists it'
    from public.call_history h, asked a where upper(h.ucn) = upper(a.ucn)
  union all
  select 70 + row_number() over (), 'In DCCR History (' || coalesce(d.record_year::text, '?') || ')',
         coalesce(nullif(d.call_type, ''), '(no type)') || ' / status ' || coalesce(nullif(d.call_status, ''), '(blank)')
           || ' -- history only: no register lists it'
    from public.dccr_call_history d, asked a where upper(d.ucn) = upper(a.ucn)
  union all
  select 50 + row_number() over (), f.register || ': allotted to',
         coalesce(nullif(btrim(f.allocated_to), ''), '(nobody -- shown to every reader the database returns it to)')
    from found f
) r
order by n;
