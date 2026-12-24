-- ===========================================================================
-- 0558 -- THE 3-MONTH FAILURE RATE, COUNTED THE WAY IT IS REPORTED (the user,
-- 2026-12-24, after the MONNAL T60 reliability workbook was read: "skip
-- template correction. Deploy it correctly in app").
--
-- Three changes to the DCCR failure rate (0393), each one a fault found in the
-- workbook the rate was copied from:
--
--   1. MACHINES, NOT CALLS. A machine called out twice inside its window is
--      one failure. Counting calls let a month read 200%.
--   2. A COMMISSIONING MONTH COUNTS ONCE ITS LAST MACHINE HAS HAD THE WHOLE
--      WINDOW: September (3-month window) from 31 December, not 1 December.
--   3. THE MONTH'S FIGURE IS POOLED OVER THE TWELVE COMPLETE MONTHS ENDING
--      <window> MONTHS EARLIER: December = machines that failed within 3
--      months / machines installed, October to September. It was the AVERAGE
--      of the twelve monthly rates ending in the month itself, where the three
--      newest were always blank.
--
-- What a failure IS does not change: a Field call (or a DCCR-history call)
-- whose review says SPARE, or Any Potential Effect YES; the machine's
-- installation is its Warranty Start in the Product Database.
--
-- _dccr_failure_cohort_rows() restated from 0396 with the two changes above;
-- objective_value() restated FROM A DATABASE built from every migration, with
-- ONLY the dccr_failure_cohort branch changed. Stored figures change when
-- Re-Calculate is run; nothing is rewritten here.
-- ===========================================================================

create or replace function public._dccr_failure_cohort_rows(p_product text, p_serial text, p_asof date, p_window integer)
returns table (month date, parc integer, failures integer, rate numeric)
language sql stable security definer set search_path = public as $$
  with mach as (
    select date_trunc('month', pr.warranty_start)::date as cm, count(*)::integer as n
      from public.products pr
     where pr.item_name ilike p_product
       and coalesce(pr.serial_number, '') ilike p_serial
       and btrim(coalesce(pr.serial_number, '')) <> ''
       and pr.warranty_start is not null
       and pr.warranty_start <= p_asof
     group by 1
  ),
  -- MACHINES, NOT CALLS (0558): a machine called out twice inside its window
  -- is one failure, so a month's rate cannot pass 100%. The machine is its
  -- serial and its installation (the warranty start the call was matched to).
  fails as (
    select k.commissioning_month as cm,
           count(distinct lower(btrim(k.serial)) || '|' || k.installed_on::text)::integer as n
      from public._dccr_failure_calls(p_product, p_serial, p_asof) k
     where k.reg_date <= (k.installed_on + make_interval(months => p_window))::date
     group by 1
  ),
  months as (
    select generate_series((select min(cm) from mach), date_trunc('month', p_asof)::date,
                           interval '1 month')::date as m
  ),
  -- A MONTH IS COMPLETE WHEN ITS LAST MACHINE HAS HAD THE WHOLE WINDOW (0558):
  -- September's machines have until 31 December for a 3-month window. Before,
  -- the FIRST of the month decided, so September counted from 1 December while
  -- a machine installed on the 30th had two months behind it.
  done as (
    select ms.m, ((ms.m + make_interval(months => p_window + 1))::date - 1) <= p_asof as ok
      from months ms
  )
  select ms.m,
         coalesce(mc.n, 0),
         case when d.ok then coalesce(f.n, 0) end,
         case when d.ok and coalesce(mc.n, 0) > 0
              then round(coalesce(f.n, 0)::numeric / mc.n, 6) end
    from months ms
    join done d on d.m = ms.m
    left join mach mc on mc.cm = ms.m
    left join fails f on f.cm = ms.m
$$;
revoke execute on function public._dccr_failure_cohort_rows(text, text, date, integer) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.objective_value(p_id bigint, p_month integer)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  o        public.quality_objectives;
  p        record;
  v_serial text;
  v_prod   text;
  v_days   integer;
  n_num    integer;
  n_den    integer;
  v_from   date;     -- the first day of the rolling window
  v_upto   date;     -- the cut-off
  v_win    integer;  -- months after installation a call is a failure
  v_avg    numeric;  -- the DCCR cohort average (0393)
begin
  select * into o from public.quality_objectives where id = p_id;
  if not found or o.calc_key = '' then return null; end if;

  select * into p from public.objective_period(p_id, p_month);
  if not found or not p.applies then return null; end if;

  -- FAILURE WITHIN <window> MONTHS OF INSTALLATION, over the machines installed
  -- in the rolling <rolling> months to the cut-off (0357). Installation is the
  -- WARRANTY START. Counted in MACHINES, so a machine called out three times
  -- inside its window is one failure.
  -- ONE HASHED JOIN, NOT A SEARCH PER MACHINE (0359). The machines installed
  -- in the window are joined to the calls of the window on the serial; the
  -- settings are read once into variables, and the calls are bounded below by
  -- the window's first day -- a qualifying call is on or after a warranty
  -- start that is itself inside the window, so the bound removes nothing that
  -- could count. Same rule, same answer as 0357.
  if o.calc_key = 'failure_rate_12m' then
    v_prod   := o.calc_params->>'product';
    v_serial := coalesce(nullif(btrim(o.calc_params->>'serial'), ''), '%');
    v_upto   := p.period_end;
    v_from   := (v_upto - make_interval(months => public.objective_setting('failure_rolling_months', 12)))::date;
    v_win    := public.objective_setting('failure_window_months', 3);
    -- EXECUTE, as the other branches here do: a plpgsql query is re-planned
    -- GENERICALLY after its fifth run in a session, and Re-Calculate runs this
    -- one sixty times in one statement. The generic plan was ten times slower
    -- (1.5 s for ten months against 0.16 s); a dynamic query is planned with
    -- its values every time.
    execute $q$
    with base as (
      select pr.id, upper(btrim(pr.serial_number)) as k, pr.warranty_start as ws
        from public.products pr
       where pr.item_name ilike $1
         and coalesce(pr.serial_number, '') ilike $2
         and btrim(coalesce(pr.serial_number, '')) <> ''
         and pr.warranty_start > $3
         and pr.warranty_start <= $4
    ),
    failed as (
      select distinct b.id
        from base b
        join public.field_calls c on upper(btrim(coalesce(c.serial, ''))) = b.k
       where c.cancelled_at is null
         and c.product_name ilike $1
         and c.reg_date > $3
         and c.reg_date <= $4
         and c.reg_date >= b.ws
         and c.reg_date <= (b.ws + make_interval(months => $5))::date
    )
    select (select count(*) from base), (select count(*) from failed)
    $q$ into n_den, n_num using v_prod, v_serial, v_from, v_upto, v_win;
    if coalesce(n_den, 0) = 0 then return null; end if;   -- nothing installed, no rate
    return round(n_num::numeric / n_den, 6);
  end if;

  -- DCCR FAILURE BY COMMISSIONING MONTH (0393, the user 2026-10-06), POOLED
  -- OVER THE TWELVE MONTHS WHOSE WINDOW HAS ENDED (0558, the user, 2026-12-24:
  -- "Deploy it correctly in app"). The month's figure is the machines that
  -- failed within <window> months of installation divided by the machines
  -- installed, over the <rolling> commissioning months ENDING <window> MONTHS
  -- BEFORE this month -- December reports October to September, because the
  -- machines of September have until the end of December. Before 0558 it was
  -- the AVERAGE of the monthly rates of the twelve months ENDING IN this month,
  -- which gave a month of one machine the weight of a month of nine, and let
  -- the three newest months -- always blank -- shrink twelve months to nine.
  -- A month still inside its window is blank in _dccr_failure_cohort_rows()
  -- and left out, so the current month's figure is final at its end.
  -- AS OF TODAY (0416): every failing call registered up to today counts.
  if o.calc_key = 'dccr_failure_cohort' then
    v_upto := least(p.period_end, (now() at time zone 'Asia/Kolkata')::date);
    v_from := (now() at time zone 'Asia/Kolkata')::date;
    v_win  := public.objective_setting('failure_window_months', 3);
    select sum(cr.failures), sum(cr.parc)
      into n_num, n_den
      from public._dccr_failure_cohort_rows(
             o.calc_params->>'product',
             coalesce(nullif(btrim(o.calc_params->>'serial'), ''), '%'),
             v_from, v_win) cr
     where cr.month >= (date_trunc('month', v_upto)
                        - make_interval(months => v_win
                                          + public.objective_setting('failure_rolling_months', 12) - 1))::date
       and cr.month <= (date_trunc('month', v_upto) - make_interval(months => v_win))::date
       and cr.failures is not null
       and cr.parc > 0;
    if coalesce(n_den, 0) = 0 then return null; end if;
    return round(n_num::numeric / n_den, 6);
  end if;

  if o.calc_key = 'open_rate_monthly' then
    -- THE VISIT DATE decides, not the entry date. A solving report with no
    -- visit date recorded falls back to when it was entered, so a missing
    -- keystroke cannot push a closed call back into the open column.
    execute format($q$
      select count(*),
             count(*) filter (where not exists (
               select 1 from public.reports r
                where r.ucn = c.ucn and r.call_status ilike 'solved%%'
                  and coalesce((r.visit_at at time zone 'Asia/Kolkata')::date, (r.updated_at at time zone 'Asia/Kolkata')::date) <= $4))
        from %s c
       where c.cancelled_at is null
         and c.call_type ilike $3
         and c.reg_date >= $1 and c.reg_date <= $2
         -- A MISSED PM (0418): a PM call added after the end of the month it
         -- is registered for. Left out unless the objective says to count it.
         and ($5 or c.added_on is null
              or c.added_on <= (date_trunc('month', c.reg_date) + interval '1 month - 1 day')::date)
    $q$, public.objective_call_table(o.calc_params))
      into n_den, n_num
     using p.period_start, p.period_end,
           coalesce(nullif(btrim(o.calc_params->>'call_type'), ''), '%'),
           p.solve_cutoff,
           (lower(btrim(coalesce(o.calc_params->>'family', ''))) <> 'pm'
                or lower(btrim(coalesce(o.calc_params->>'missed_pm', ''))) = 'include');
    if coalesce(n_den, 0) = 0 then return null; end if;   -- no calls, no rate
    return round(n_num::numeric / n_den, 6);
  end if;

  if o.calc_key = 'attended_within_days' then
    v_days := coalesce((o.calc_params->>'days')::integer, 3);
    execute format($q$
      with c as (
        select cc.ucn, cc.complaint_date, cc.breakdown_date,
               coalesce((cc.reg_at at time zone 'Asia/Kolkata')::date, cc.reg_date) as reg_day
          from %s cc
         where cc.cancelled_at is null
           and cc.call_type ilike $3
           and cc.reg_date >= $1 and cc.reg_date <= $2
      ),
      fv as (select ucn, min((visit_at at time zone 'Asia/Kolkata')::date) as on_date from public.reports
              where visit_at is not null group by ucn),
      fs as (select ucn, min(coalesce(or_req_date, (created_at at time zone 'Asia/Kolkata')::date)) as on_date
               from public.spare_requests
              where coalesce(btrim(ucn), '') <> '' group by ucn)
      select count(*),
             count(*) filter (
               where public.call_days(c.complaint_date, c.breakdown_date, c.reg_day, least(fv.on_date, fs.on_date)) <= $4)
        from c left join fv on fv.ucn = c.ucn left join fs on fs.ucn = c.ucn
    $q$, public.objective_call_table(o.calc_params))
      into n_den, n_num
     using p.period_start, p.period_end,
           coalesce(nullif(btrim(o.calc_params->>'call_type'), ''), '%'), v_days;
    if coalesce(n_den, 0) = 0 then return null; end if;   -- no calls, no rate
    return round(n_num::numeric / n_den, 6);
  end if;

  -- CUSTOMER FEEDBACK SATISFACTION (0422) -- the "Customer Feedback" workbook:
  -- each call's satisfaction % (feedback_satisfaction()), averaged over the
  -- calls whose VISIT DATE (the workbook's Solved Date) falls in the period.
  -- A feedback missing one of its questions is left out, as the workbook's
  -- IFERROR leaves it blank. No feedback, no figure.
  if o.calc_key = 'feedback_satisfaction' then
    select round(avg(z.s), 6) into v_avg
      from (select public.feedback_satisfaction(f.answers, f.call_type) as s
              from public.feedback f
             where (f.visit_at at time zone 'Asia/Kolkata')::date >= p.period_start
               and (f.visit_at at time zone 'Asia/Kolkata')::date <= p.period_end) z
     where z.s is not null;
    return v_avg;
  end if;

  -- -------------------------------------------------------------------------
  -- ffr_count_monthly -- HOW MANY FIELD FAILURE REPORTS WERE RAISED.
  --
  -- A COUNT, not a rate, and the first objective here that is one. Three things
  -- follow from that and none of them is incidental:
  --
  --   * it counts DISTINCT FFR NUMBERS, not rows. 0181 made the register one
  --     row per MACHINE precisely because one report can cover several -- eight
  --     FFR numbers over twelve machines, measured -- so counting rows would
  --     report twelve failures where four reports exist. A report with no
  --     number counts as itself (`row-<id>`) rather than collapsing with every
  --     other unnumbered one.
  --   * ZERO IS AN ANSWER. Every rate above returns null on an empty
  --     denominator because a rate over nothing is undefined; a count over
  --     nothing is nought, and that is the whole point of an objective whose
  --     target is "To Monitor". A blank would read as "not measured yet",
  --     which is a different and worse claim.
  --   * the month is the FFR DATE and there is no fallback, because none is
  --     reachable: 0165 declares `ffr_date date not null default (now() at time
  --     zone 'Asia/Kolkata')::date`. The first draft here carried a
  --     coalesce to created_at and a note explaining it -- dead code, and a
  --     note describing a rule that can never fire is worse than no note in a
  --     record somebody signs. The test found it by inserting a null.
  -- -------------------------------------------------------------------------
  if o.calc_key = 'ffr_count_monthly' then
    v_prod   := coalesce(nullif(btrim(o.calc_params->>'product'), ''), '%');
    v_serial := coalesce(nullif(btrim(o.calc_params->>'serial'), ''), '%');
    select count(distinct coalesce(nullif(btrim(f.ffr_no), ''), 'row-' || f.id))
      into n_num
      from public.field_failure_reports f
     where coalesce(f.product_name, '') ilike v_prod
       and coalesce(f.product_serial, '') ilike v_serial
       and f.ffr_date >= p.period_start
       and f.ffr_date <= p.period_end;
    return coalesce(n_num, 0);
  end if;

  return null;
end $function$;
