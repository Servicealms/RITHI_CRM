-- ===========================================================================
-- 0553 -- THE v2 REQUEST IS THE ORIGINAL, KEEPING ITS UNIQUE ID, UCN AND STATE
-- (the user, 2026-12-19, of the copies 0552 made: "Oh why is it Pending? It
-- should have retained the Unique identifier and Mapped if the Request is
-- registered or not").
--
-- 0552 COPIED every v1 request into a new row. v1 and v2 share one table and
-- the Unique ID (Request No-Product-Serial) is unique, so a copy could not keep
-- its original's Request No or Unique ID -- each got a new one, and a pending
-- request was then pending twice. What was wanted is the original itself, as
-- a v2 request. So, per copy (extra.v1_unique_key names its original):
--
--   1. Its Req_VisitTable rows move to the ORIGINAL (same visit key, same True
--      Key, so the Unsolved / Work in Progress visit is unchanged).
--   2. If the COPY was answered since (registered, mapped or cancelled) and the
--      original is still pending, that answer moves to the original -- UCN,
--      status, who and when, cancellation -- so nothing done on a copy is lost.
--      The visit filing trigger then files any visit not yet filed, exactly as
--      for a v2 request registered from the screen; one already filed is not
--      filed twice (it carries its report_uid).
--   3. The original takes the copy's TRUE KEY. Nothing else of the original is
--      touched: it keeps its Request No, Unique ID (which becomes the call's
--      Call Number, so it is kept byte for byte -- see below), UCN and status. Request
--      Registration still lists it (that screen lists every request); v2 lists
--      it because it now has a True Key.
--   4. The copy is removed.
--
-- A CONFLICT IS KEPT, NOT GUESSED: where the copy and the original were BOTH
-- answered and differ (say, registered as two different calls), neither is
-- changed and the copy stays; the notice counts them. A copy whose original
-- has meanwhile been given a True Key of its own is kept the same way.
--
-- IDEMPOTENT: it acts only on rows that are still copies. Counts only in the
-- notice -- the migration log is public.
-- ===========================================================================

do $$
declare
  v_pairs     integer;
  v_visits    integer := 0;
  v_answered  integer := 0;
  v_keyed     integer := 0;
  v_removed   integer := 0;
  v_conflicts integer := 0;
begin
  create temp table _pair on commit drop as
    select c.id as c_id, c.unique_key as c_uk, c.true_key,
           c.ucn as c_ucn, c.status as c_status, c.actioned_by as c_by, c.actioned_at as c_at,
           c.cancel_reason as c_cancel, c.cancelled_at as c_cancelled_at,
           o.id as o_id, o.unique_key as o_uk,
           lower(btrim(coalesce(c.status, ''))) in ('', 'pending') and btrim(coalesce(c.ucn, '')) = '' as c_pending,
           lower(btrim(coalesce(o.status, ''))) in ('', 'pending') and btrim(coalesce(o.ucn, '')) = '' as o_pending,
           btrim(coalesce(o.true_key, '')) <> '' as o_keyed,
           (lower(btrim(coalesce(c.status, ''))), btrim(coalesce(c.ucn, '')))
             is not distinct from (lower(btrim(coalesce(o.status, ''))), btrim(coalesce(o.ucn, ''))) as same_answer
      from public.call_requests c
      join public.call_requests o on o.unique_key = c.extra->>'v1_unique_key' and o.id <> c.id
     where c.extra ? 'v1_unique_key';
  select count(*) into v_pairs from _pair;

  -- Kept as they are: both answered differently, or the original keyed already.
  create temp table _keep on commit drop as
    select * from _pair
     where o_keyed or (not c_pending and not o_pending and not same_answer);
  select count(*) into v_conflicts from _keep;
  delete from _pair p using _keep k where k.c_id = p.c_id;

  -- THE UNIQUE ID IS KEPT BYTE FOR BYTE (the user: "R23704-EXTEND-XT-XT 2907
  -- -- this becomes the Call Number in UCN so it is important to retain that as
  -- is"). call_requests_biu() REBUILDS unique_key as Request No-Product-Serial
  -- on every UPDATE, so an imported key stored any other way would be rewritten
  -- by an update that only adds the True Key. It is held off for these updates
  -- only, switched back on below, and every original's key is then compared
  -- with what it was: one differing stops the migration and nothing is kept.
  alter table public.call_requests disable trigger call_requests_biu;

  -- 1. The visits move to the original.
  update public.req_visit_table t set request_unique_key = p.o_uk
    from _pair p where t.request_unique_key = p.c_uk;
  get diagnostics v_visits = row_count;

  -- 3. (before 2, so the filing trigger sees a v2 request) the True Key.
  update public.call_requests o set true_key = p.true_key
    from _pair p where o.id = p.o_id;
  get diagnostics v_keyed = row_count;

  -- 2. An answer given on the copy moves to the still-pending original.
  update public.call_requests o
     set ucn = p.c_ucn, status = p.c_status, actioned_by = p.c_by, actioned_at = p.c_at,
         cancel_reason = p.c_cancel, cancelled_at = p.c_cancelled_at
    from _pair p
   where o.id = p.o_id and not p.c_pending and p.o_pending;
  get diagnostics v_answered = row_count;

  alter table public.call_requests enable trigger call_requests_biu;
  if exists (select 1 from _pair p join public.call_requests o on o.id = p.o_id where o.unique_key is distinct from p.o_uk) then
    raise exception '0553: an original''s Unique ID would have changed, so nothing was folded.';
  end if;

  -- 4. The copies go.
  delete from public.call_requests c using _pair p where c.id = p.c_id;
  get diagnostics v_removed = row_count;

  raise notice '0553: % copies; % originals now carry their True Key; % visit rows moved to the original; % answers given on a copy moved to its original; % copies removed; % kept for a person to settle (both answered differently, or the original already keyed).',
    v_pairs, v_keyed, v_visits, v_answered, v_removed, v_conflicts;
end $$;
