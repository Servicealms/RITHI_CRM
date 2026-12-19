-- ===========================================================================
-- DID THE COPY OF REQUEST REGISTRATION (v1) TO v2 WORK? (0552)
-- Read-only. Paste into the Supabase SQL editor and run. ONE grid, counts
-- only -- no names, no customers. Every row but the first two should read OK;
-- row 9 is the verdict. A v1 request raised AFTER the copy ran reads as
-- "not copied" in row 3 -- re-running 0552 copies it (it skips the rest).
-- ===========================================================================
with v1 as (
  select * from public.call_requests
   where btrim(coalesce(true_key, '')) = '' and not (coalesce(extra, '{}'::jsonb) ? 'v1_unique_key')
), cp as (
  select * from public.call_requests where coalesce(extra, '{}'::jsonb) ? 'v1_unique_key'
), pair as (
  select o.*, c.true_key as c_true_key, c.reqid as c_reqid, c.unique_key as c_unique_key,
         (o.submitted_at, o.engineer, o.email, o.call_type, o.party_name, o.state, o.city, o.address,
          o.customer_contact_details, o.customer_contact_number, o.product, o.serial_no, o.standard_complaint,
          o.reported_problem, o.installation_report, o.kyc, o.call_attended, o.attended_date, o.plan_date,
          o.additional_comments)
         is not distinct from
         (c.submitted_at, c.engineer, c.email, c.call_type, c.party_name, c.state, c.city, c.address,
          c.customer_contact_details, c.customer_contact_number, c.product, c.serial_no, c.standard_complaint,
          c.reported_problem, c.installation_report, c.kyc, c.call_attended, c.attended_date, c.plan_date,
          c.additional_comments) as same
    from v1 o join cp c on c.extra->>'v1_unique_key' = o.unique_key
), att as (
  select c.*, t.visit_key, t.call_status as v_status, t.pending_reason as v_reason, t.visit_date as v_date
    from cp c left join public.req_visit_table t on t.request_unique_key = c.unique_key
   where lower(btrim(coalesce(c.status, ''))) in ('', 'pending') and btrim(coalesce(c.ucn, '')) = ''
     and lower(btrim(coalesce(c.call_attended, ''))) in ('y', 'yes', 'true', '1', 'attended')
     and c.attended_date is not null
), n as (
  select (select count(*) from v1) as v1_rows,
         (select count(*) from cp) as copies,
         (select count(*) from v1 where not exists (select 1 from cp where cp.extra->>'v1_unique_key' = v1.unique_key)) as not_copied,
         (select count(*) from pair where not same) as differ,
         (select count(*) from cp where btrim(coalesce(true_key, '')) !~ '^RQ2-[0-9]{4}-[0-9]+$') as bad_key,
         (select count(*) from (select extra->>'v1_reqid' r from cp group by 1 having count(distinct true_key) > 1 or count(distinct reqid) > 1) x) as split,
         (select count(*) from att) as att_pending,
         (select count(*) from att where visit_key is null) as att_no_visit,
         (select count(*) from att where visit_key is not null
             and (v_status <> 'Unsolved' or upper(regexp_replace(v_reason, '[^A-Za-z]', '', 'g')) <> 'WORKINPROGRESS' or v_date is distinct from attended_date)) as att_wrong
)
select * from (
  select 1 as row, 'v1 requests (machines) on Request Registration' as what, v1_rows::text as answer, 'left as they were' as means from n
  union all select 2, 'copies on Request Registration v2', copies::text, 'one per v1 machine' from n
  union all select 3, 'v1 machines with no v2 copy', not_copied::text, case when not_copied = 0 then 'OK' else 'NOT OK -- re-run 0552, or 0552 is not applied' end from n
  union all select 4, 'copies whose request details differ from the original (status and UCN are not compared: they change as the request is worked)', differ::text, case when differ = 0 then 'OK' else 'NOT OK' end from n
  union all select 5, 'copies without a proper True Key (RQ2-yymm-nnnn)', bad_key::text, case when bad_key = 0 then 'OK' else 'NOT OK' end from n
  union all select 6, 'v1 requests split across two True Keys or numbers', split::text, case when split = 0 then 'OK' else 'NOT OK' end from n
  union all select 7, 'attended + dated + pending copies (with a visit row)', att_pending::text || ' (' || (att_pending - att_no_visit)::text || ')',
                      case when att_no_visit = 0 then 'OK' else 'NOT OK -- ' || att_no_visit || ' have no visit row' end from n
  union all select 8, '...whose visit is not Unsolved / Work in Progress / the Attended Date', att_wrong::text, case when att_wrong = 0 then 'OK' else 'NOT OK' end from n
  union all select 9, 'VERDICT', case when copies > 0 and not_copied = 0 and differ = 0 and bad_key = 0 and split = 0 and att_no_visit = 0 and att_wrong = 0
                                      then 'THE COPY WORKED' else 'NOT YET -- read the rows above' end, '' from n
) r order by row;
