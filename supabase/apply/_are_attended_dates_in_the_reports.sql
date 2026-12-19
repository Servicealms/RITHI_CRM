-- ===========================================================================
-- ARE THE ATTENDED DATES OF THE REQUESTS IN THE REPORTS? (the user,
-- 2026-12-19: "can u check and confirm if the Attended Dates are consider in
-- Report already - the intermediate report?")
-- Read-only. ONE grid, counts only -- no names, no customers, safe for the
-- public probe log. Every request machine whose Call Attended? is Yes with an
-- Attended Date, on Request Registration (v1 originals; the v2 copies 0552
-- made are left out so nothing is counted twice), split by what became of it:
--   * still PENDING  -> is the attended visit in Req_VisitTable (the
--     intermediate report) on its v2 copy or on itself, dated the Attended Date?
--   * REGISTERED / MAPPED -> does the call carry a visit in the Visit Reports
--     (public.reports) on the Attended Date, a visit on another day only, or
--     none; and is the call's Breakdown Date the Attended Date?
-- ===========================================================================
with req as (
  select r.*
    from public.call_requests r
   where not (coalesce(r.extra, '{}'::jsonb) ? 'v1_unique_key')
     and lower(btrim(coalesce(r.call_attended, ''))) in ('y', 'yes', 'true', '1', 'attended')
     and r.attended_date is not null
), k as (
  select r.*,
         lower(btrim(coalesce(r.status, ''))) = 'cancelled' as cancelled,
         btrim(coalesce(r.ucn, '')) <> '' as has_ucn,
         exists (select 1 from public.req_visit_table t
                  where t.visit_date = r.attended_date
                    and (t.request_unique_key = r.unique_key
                         or t.request_unique_key in (select c.unique_key from public.call_requests c
                                                      where c.extra->>'v1_unique_key' = r.unique_key))) as in_intermediate,
         exists (select 1 from public.calls c where c.ucn = r.ucn) as call_found,
         exists (select 1 from public.reports p where p.ucn = r.ucn
                  and (p.visit_at at time zone 'Asia/Kolkata')::date = r.attended_date) as visit_on_day,
         exists (select 1 from public.reports p where p.ucn = r.ucn) as any_visit,
         exists (select 1 from public.calls c where c.ucn = r.ucn and c.breakdown_date = r.attended_date) as breakdown_is_attended
    from req r
), n as (
  select count(*) as total,
         count(*) filter (where not has_ucn and not cancelled) as pending,
         count(*) filter (where not has_ucn and not cancelled and in_intermediate) as pending_in_rvt,
         count(*) filter (where has_ucn) as answered,
         count(*) filter (where has_ucn and not call_found) as no_call,
         count(*) filter (where has_ucn and call_found and visit_on_day) as on_day,
         count(*) filter (where has_ucn and call_found and any_visit and not visit_on_day) as other_day,
         count(*) filter (where has_ucn and call_found and not any_visit) as no_visit,
         count(*) filter (where has_ucn and call_found and breakdown_is_attended) as breakdown_ok,
         count(*) filter (where has_ucn and in_intermediate) as answered_in_rvt,
         count(*) filter (where cancelled and not has_ucn) as cancelled
    from k
)
select * from (
  select 1 as row, 'request machines attended with a date' as what, total::text as answer from n
  union all select 2, 'still pending', pending::text from n
  union all select 3, '...with the attended visit in Req_VisitTable (intermediate report) on the Attended Date', pending_in_rvt::text from n
  union all select 4, 'registered or mapped (carry a UCN)', answered::text from n
  union all select 5, '...whose call has a visit in the Visit Reports ON the Attended Date', on_day::text from n
  union all select 6, '...whose call has visits, but none on the Attended Date', other_day::text from n
  union all select 7, '...whose call has no visit at all', no_visit::text from n
  union all select 8, '...whose UCN matches no call', no_call::text from n
  union all select 9, '...whose call''s Breakdown Date is the Attended Date', breakdown_ok::text from n
  union all select 10, '...with a row in Req_VisitTable (expected 0: none was made for them)', answered_in_rvt::text from n
  union all select 11, 'cancelled', cancelled::text from n
) r order by row;
