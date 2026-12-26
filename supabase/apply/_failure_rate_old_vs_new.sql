-- ===========================================================================
-- THE 3-MONTH FAILURE RATE: THE STORED FIGURE BESIDE THE ONE 0558 GIVES.
-- READ-ONLY. One grid. Safe to run through the probe workflow: it prints
-- objective numbers, months, percentages and machine counts -- no product,
-- serial, customer or call.
--
-- For every objective worked out by the DCCR failure rate (calc_key
-- 'dccr_failure_cohort') in the current year, one row per month:
--   stored_pct  what the Objective page shows now -- the old rule, as at the
--               last Re-calculate (or a figure typed over it)
--   new_pct     what Re-calculate would store under 0558 (pooled, per machine)
--   failed / machines  the counts behind new_pct: machines that failed within
--               the window, over the machines installed in the 12 complete
--               commissioning months ending <window> months before the month
-- A month that has not started yet reads blank in both.
-- ===========================================================================
with o as (
  select q.id, q.sort_order, q.calc_params, q.status,
         array[q.m01, q.m02, q.m03, q.m04, q.m05, q.m06,
               q.m07, q.m08, q.m09, q.m10, q.m11, q.m12] as stored
    from public.quality_objectives q
   where q.calc_key = 'dccr_failure_cohort'
     and q.year = extract(year from (now() at time zone 'Asia/Kolkata'))::int
),
w as (select public.objective_setting('failure_window_months', 3) as win,
             public.objective_setting('failure_rolling_months', 12) as roll),
m as (
  select o.*, g.mon,
         make_date(extract(year from (now() at time zone 'Asia/Kolkata'))::int, g.mon, 1) as first_day
    from o cross join generate_series(1, 12) g(mon)
)
select m.id as objective,
       m.sort_order as objective_no,
       m.status,
       to_char(m.first_day, 'Mon') as month,
       round(m.stored[m.mon] * 100, 2) as stored_pct,
       case when m.first_day <= (now() at time zone 'Asia/Kolkata')::date
            then round(public.objective_value(m.id, m.mon) * 100, 2) end as new_pct,
       c.failed,
       c.machines
  from m
  cross join w
  left join lateral (
    select sum(cr.failures)::int as failed, sum(cr.parc)::int as machines
      from public._dccr_failure_cohort_rows(
             m.calc_params->>'product',
             coalesce(nullif(btrim(m.calc_params->>'serial'), ''), '%'),
             (now() at time zone 'Asia/Kolkata')::date, w.win) cr
     where cr.month >= (m.first_day - make_interval(months => w.win + w.roll - 1))::date
       and cr.month <= (m.first_day - make_interval(months => w.win))::date
       and cr.failures is not null and cr.parc > 0
  ) c on m.first_day <= (now() at time zone 'Asia/Kolkata')::date
 order by m.sort_order, m.id, m.mon;
