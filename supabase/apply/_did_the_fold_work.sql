-- ===========================================================================
-- DID THE FOLD WORK? (0553, 0554) -- every request is ONE row, keeping its own
-- Request No and Unique ID (which becomes the call's Call Number), carrying a
-- True Key; and requests are raised on v2 only.
-- Read-only. ONE grid, counts only -- no names, no customers. Row 8 is the
-- verdict; rows 3 and 7 name what a person must settle, if anything.
-- ===========================================================================
with r as (select * from public.call_requests),
n as (
  select (select count(*) from r) as total,
         (select count(*) from r where btrim(coalesce(true_key, '')) <> '' and not (coalesce(extra, '{}'::jsonb) ? 'v1_unique_key')) as keyed,
         (select count(*) from r where coalesce(extra, '{}'::jsonb) ? 'v1_unique_key') as copies_left,
         (select count(*) from r where btrim(coalesce(true_key, '')) = '') as no_key,
         (select count(*) from r where btrim(coalesce(true_key, '')) <> '' and btrim(coalesce(ucn, '')) = ''
             and lower(btrim(coalesce(status, ''))) <> 'cancelled') as pending_v2,
         (select count(*) from r where unique_key is distinct from
             reqid || '-' || coalesce(nullif(product, ''), 'NA') || '-' || coalesce(nullif(serial_no, ''), 'NA')) as key_not_rebuilt,
         (select count(*) from pg_trigger where tgrelid = 'public.call_requests'::regclass and tgname = 'a1_call_requests_v2_only' and tgenabled <> 'D') as guard
)
select * from (
  select 1 as row, 'requests (machines)' as what, total::text as answer, '' as means from n
  union all select 2, 'carrying a True Key (one row each, own Request No and Unique ID)', keyed::text, '' from n
  union all select 3, 'copies left, kept because the copy and its original were answered differently', copies_left::text,
                      case when copies_left = 0 then 'OK' else 'settle these by hand' end from n
  union all select 4, 'requests with no True Key (v1 only)', no_key::text, 'the kept conflicts'' originals, and history loaded since' from n
  union all select 5, 'pending on v2 (what Pending Registrations lists)', pending_v2::text, '' from n
  union all select 6, 'v2 requests raised only on v1 by a person since -- refused by the database', case when guard = 1 then 'refused' else 'NOT GUARDED' end,
                      case when guard = 1 then 'OK' else 'NOT OK -- 0554 is not applied' end from n
  union all select 7, 'Unique IDs that differ from Request No-Product-Serial (kept as stored; any later edit of the row rebuilds them)', key_not_rebuilt::text,
                      case when key_not_rebuilt = 0 then 'OK' else 'worth a look before anybody edits those requests' end from n
  union all select 8, 'VERDICT', case when copies_left = 0 and guard = 1 then 'THE FOLD WORKED'
                                      when guard = 1 then 'THE FOLD WORKED, ' || copies_left || ' pair(s) to settle'
                                      else 'NOT YET' end, '' from n
) x order by row;
