-- ===========================================================================
-- 0552 -- EVERY REQUEST RAISED ON REQUEST REGISTRATION (v1) IS COPIED TO REQUEST
-- REGISTRATION v2 (the user, 2026-12-19: "Migrate all Registeration Request
-- from Request Registeration to Request Registeration v2. If the Call is
-- marked as Attended with a Date , Mark those as Unsolved , along with Pending
-- Reason as Work in Progress [Pick the Exact one from the Pending Reason
-- Master / List]." -- and then: "Copy it for now , Dont move it like cut and
-- Paste.").
--
-- COPIED, NOT MOVED: the v1 request is left exactly as it is. A request is v2
-- when it carries a True Key (RQ2-yymm-nnnn, 0475), and v1 and v2 share one
-- table, so the copy is a NEW call_requests row per machine:
--
--   * A NEW REQUEST NUMBER per v1 request (next_call_reqid(), as v2 itself
--     takes one), shared by its machines -- the Unique Key is Request No-
--     Product-Serial and is unique, so the copy cannot reuse the original's.
--   * A TRUE KEY per request, in the month the request was RAISED (India
--     time), numbered after the highest key already used in that month, oldest
--     request first.
--   * EVERY OTHER FIELD AS IT IS -- raised time, engineer, party, machine,
--     complaint, Call Attended?, dates, status, UCN, cancellation, `extra` --
--     so the v2 register reads what v1 reads. `extra` also gets
--     `v1_reqid` / `v1_unique_key`, naming the request it was copied from:
--     that is how a re-run skips what is already copied, and how the copies
--     can be found (or removed) as a set.
--   * Columns are copied BY NAME from the catalogue, so a column added to the
--     table later is carried too rather than silently dropped.
--
-- ATTENDED WITH A DATE: a copy STILL PENDING (no UCN, not cancelled) whose
-- Call Attended? is Yes with an Attended Date gets its Req_VisitTable row, one
-- per machine, as v2 would have written it: Call Status UNSOLVED, Call Pending
-- Reason the Pending Reason master's own WORK IN PROGRESS (looked up, never
-- typed; if the master has no single active Work in Progress the migration
-- STOPS and writes nothing), visit date the Attended Date. When the copy is
-- registered or mapped, req_visit_file_on_register() files that visit on the
-- call. The row goes through req_visit_table_bi(), which checks the reason
-- against the master again; the engineer, entry time and author it stamps from
-- the session are then set to the REQUEST'S, since the session here is the
-- migration's.
-- An attended request already Registered, Mapped or Cancelled gets no visit
-- row: its call exists with its own visits and status, and a request-side
-- visit could never be filed (the filing trigger runs when status/UCN change).
--
-- WORTH KNOWING: a copied PENDING request is pending twice -- the v1 original
-- and its v2 copy both have no UCN, so Pending Registrations lists both until
-- one is registered and the other cancelled.
--
-- IDEMPOTENT: a v1 request whose Unique Key is already some row's
-- extra.v1_unique_key is skipped. Counts only in the notice -- the migration
-- log is public.
-- ===========================================================================

do $$
declare
  v_reason  text;
  v_n       integer;
  v_cols    text;
  v_reqs    integer := 0;
  v_rows    integer := 0;
  v_visits  integer := 0;
  v_skipped integer := 0;
begin
  -- The Pending Reason master's own spelling of Work in Progress, compared
  -- ignoring case, spacing and punctuation; exactly one, or nothing is copied.
  select min(btrim(m.value)), count(distinct btrim(m.value))
    into v_reason, v_n
    from public.masters m
   where m.name = 'pendingreason' and m.active
     and upper(regexp_replace(m.value, '[^A-Za-z]', '', 'g')) = 'WORKINPROGRESS';
  if v_n = 0 then
    raise exception 'The Pending Reason master has no active "Work in Progress" value, so no request was copied. Add it on Master -> Pending Reason and re-run.';
  end if;
  if v_n > 1 then
    raise exception 'The Pending Reason master has % active "Work in Progress" values that differ only in spelling, so no request was copied. Keep one and re-run.', v_n;
  end if;

  -- The v1 machines not copied yet.
  create temp table _v1 on commit drop as
    select r.*
      from public.call_requests r
     where btrim(coalesce(r.true_key, '')) = ''
       and not exists (select 1 from public.call_requests c
                        where c.extra ? 'v1_unique_key' and c.extra->>'v1_unique_key' = r.unique_key);

  -- One new request number and one True Key per v1 request.
  create temp table _keys on commit drop as
    with req as (
      select reqid, min(submitted_at) as raised,
             to_char(min(submitted_at) at time zone 'Asia/Kolkata', 'YYMM') as ym
        from _v1 group by reqid
    ), used as (
      select substring(true_key from '^RQ2-([0-9]{4})-') as ym,
             max(substring(true_key from '^RQ2-[0-9]{4}-([0-9]+)$')::integer) as top
        from public.call_requests
       where true_key ~ '^RQ2-[0-9]{4}-[0-9]+$'
       group by 1
    )
    select q.reqid as v1_reqid, q.raised,
           'RQ2-' || q.ym || '-' || lpad((coalesce(u.top, 0)
             + row_number() over (partition by q.ym order by q.raised, q.reqid))::text, 4, '0') as true_key,
           null::text as new_reqid
      from req q left join used u on u.ym = q.ym;
  -- Numbers issued oldest first, from the request counter v2 itself uses.
  update _keys k set new_reqid = s.n
    from (select v1_reqid, public.next_call_reqid() as n
            from (select v1_reqid from _keys order by raised, v1_reqid) o) s
   where s.v1_reqid = k.v1_reqid;
  select count(*) into v_reqs from _keys;

  -- Every column but the keys, the stamps and `extra`, by name.
  select string_agg(quote_ident(attname), ', ' order by attnum) into v_cols
    from pg_attribute
   where attrelid = 'public.call_requests'::regclass and attnum > 0 and not attisdropped
     and attidentity = '' and attgenerated = ''
     and attname not in ('reqid', 'unique_key', 'true_key', 'extra')
     and attname not like 'sys\_%';

  execute format(
    'insert into public.call_requests (reqid, true_key, extra, %1$s)
     select k.new_reqid, k.true_key,
            coalesce(v.extra, ''{}''::jsonb) || jsonb_build_object(''v1_reqid'', v.reqid, ''v1_unique_key'', v.unique_key),
            %2$s
       from _v1 v join _keys k on k.v1_reqid = v.reqid',
    v_cols, (select string_agg('v.' || c, ', ') from unnest(string_to_array(v_cols, ', ')) c));
  get diagnostics v_rows = row_count;

  -- Attended with a date and still pending: Unsolved, Work in Progress.
  -- Two statements, not one: an UPDATE cannot see rows a CTE of the same
  -- statement inserted (one snapshot), so it would match nothing.
  create temp table _vis on commit drop as
    select c.true_key || '-' || coalesce(nullif(btrim(c.product), ''), 'NA') || '-' || coalesce(nullif(btrim(c.serial_no), ''), 'NA') as visit_key,
           c.true_key, c.unique_key, coalesce(c.product, '') as product, coalesce(c.serial_no, '') as serial_no,
           c.attended_date, coalesce(c.engineer, '') as engineer, coalesce(c.email, '') as email,
           c.submitted_at, c.created_by
      from public.call_requests c
      join _keys k on k.true_key = c.true_key
     where lower(btrim(coalesce(c.status, ''))) in ('', 'pending')
       and btrim(coalesce(c.ucn, '')) = ''
       and lower(btrim(coalesce(c.call_attended, ''))) in ('y', 'yes', 'true', '1', 'attended')
       and c.attended_date is not null;

  insert into public.req_visit_table (visit_key, true_key, request_unique_key, product, serial_no, call_status, pending_reason, visit_date)
  select visit_key, true_key, unique_key, product, serial_no, 'Unsolved', v_reason, attended_date
    from _vis
  on conflict (visit_key) do nothing;

  update public.req_visit_table t
     set engineer = v.engineer, engineer_email = v.email,
         visit_entry_at = v.submitted_at, created_at = v.submitted_at, created_by = v.created_by
    from _vis v
   where t.visit_key = v.visit_key;
  get diagnostics v_visits = row_count;

  select count(*) into v_skipped
    from public.call_requests c join _keys k on k.true_key = c.true_key
   where lower(btrim(coalesce(c.call_attended, ''))) in ('y', 'yes', 'true', '1', 'attended')
     and c.attended_date is not null
     and not (lower(btrim(coalesce(c.status, ''))) in ('', 'pending') and btrim(coalesce(c.ucn, '')) = '');

  raise notice '0552: % v1 requests (% machines) copied to v2; % attended pending machines recorded as Unsolved / %; % attended machines already answered copied without a request visit.',
    v_reqs, v_rows, v_visits, v_reason, v_skipped;
end $$;
