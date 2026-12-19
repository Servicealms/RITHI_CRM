-- ===========================================================================
-- 0553 -- EVERYBODY RAISES REQUESTS ON REQUEST REGISTRATION v2, AND A v1
-- REQUEST IS NO LONGER REGISTERED OR MAPPED (the user, 2026-12-19: asked what
-- should happen to requests raised on v1 now that Pending Registrations lists
-- only v2, "Move engineers to v2"; then "Stop Mapping from v1, and move all
-- users to v2.").
--
--   1. EVERY ROLE THAT OPENS REQUEST REGISTRATION ALSO OPENS v2:
--      `mod:/request-registration-v2` is MERGED into every configured app_roles
--      row holding `mod:/request-registration` (never overwritten; a role with
--      no permissions at all is left alone, its code defaults carry the key).
--   2. SAVING ON v2 NEEDS "RAISE CALL REQUESTS" TOO. The page alone used to be
--      enough, which was right while only administrators had it; now Commercial
--      and others open it to verify KYC, and opening a page must not be the
--      right to raise a request on it. submit_call_request_v2() and
--      next_rq2_key() are rewritten from their CURRENT bodies in the database,
--      changing only the permission test and its message (replace() on
--      pg_get_functiondef, so nothing else in either can drift).
--   3. A NEW REQUEST WITHOUT A TRUE KEY (a v1 request) IS REFUSED from a
--      signed-in user, so it cannot be raised through the API either. The
--      importer (`bulk.upload`) still loads historical requests, and a
--      migration or definer function writing as the owner is not affected.
--   4. A v1 REQUEST IS NOT REGISTERED OR MAPPED from a signed-in user any more
--      -- given a UCN, or the status Registered / Mapped. Its v2 copy is the one
--      Pending Registrations lists and the one to register or map. Cancelling
--      and unmapping a v1 request still work, so the old list can be tidied.
--      The automatic registration of installation requests when their
--      installation call is created (install_call_registers_requests, owner
--      rights) is unaffected and still closes both, which is the truth.
--
-- Tests 3 and 4 run only for the API roles (`current_user` authenticated or
-- anon), which is what tells a person's own write from an owner-rights one.
-- ===========================================================================

-- 1. v2 for every role that opens Request Registration.
do $$
declare n int;
begin
  update public.app_roles ar
     set permissions = ar.permissions || '["mod:/request-registration-v2"]'::jsonb,
         updated_at = now()
   where jsonb_array_length(ar.permissions) > 0
     and ar.permissions ? 'mod:/request-registration'
     and not ar.permissions ? 'mod:/request-registration-v2';
  get diagnostics n = row_count;
  raise notice '0553: % role(s) given Request Registration v2', n;
end $$;

-- 2. Saving on v2 needs the page AND "Raise call requests".
do $$
declare
  f   regprocedure;
  src text;
begin
  foreach f in array array[
      'public.submit_call_request_v2(jsonb,jsonb,text,text)'::regprocedure,
      'public.next_rq2_key()'::regprocedure] loop
    src := pg_get_functiondef(f);
    if position('has_perm(''request.create'')' in src) > 0 then continue; end if;  -- re-run
    if position('if not public.has_perm(''mod:/request-registration-v2'') then' in src) = 0 then
      raise exception '0553: % no longer has the permission test this migration rewrites; read it and update 0553.', f;
    end if;
    src := replace(src,
      'if not public.has_perm(''mod:/request-registration-v2'') then',
      'if not (public.has_perm(''mod:/request-registration-v2'') and public.has_perm(''request.create'')) then');
    src := replace(src,
      'Request Registration v2 is open to administrators only.',
      'Raising a request needs the Request Registration v2 page and "Raise call requests" on Roles & Permissions.');
    execute src;
  end loop;
end $$;

-- 3 + 4. v1: no new request, no registering or mapping, from a person.
create or replace function public.call_requests_v2_only()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if public.has_perm('bulk.upload') then return new; end if;
  if tg_op = 'INSERT' then
    if btrim(coalesce(new.true_key, '')) = '' then
      raise exception 'New requests are raised on Request Registration v2.' using errcode = '42501';
    end if;
    return new;
  end if;
  if btrim(coalesce(old.true_key, '')) = ''
     and ((btrim(coalesce(new.ucn, '')) <> '' and btrim(coalesce(new.ucn, '')) is distinct from btrim(coalesce(old.ucn, '')))
          or (lower(btrim(coalesce(new.status, ''))) in ('registered', 'mapped')
              and lower(btrim(coalesce(new.status, ''))) is distinct from lower(btrim(coalesce(old.status, ''))))) then
    raise exception 'Request % was raised on Request Registration (v1). Register or map its v2 copy on Pending Registrations instead.', old.unique_key
      using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.call_requests_v2_only() from public, anon, authenticated;

drop trigger if exists a1_call_requests_v2_only on public.call_requests;
create trigger a1_call_requests_v2_only
  before insert or update on public.call_requests
  for each row execute function public.call_requests_v2_only();
