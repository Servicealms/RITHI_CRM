-- ===========================================================================
-- 0557 -- A REQUEST NUMBER IS DRAWN ONLY BY SOMEBODY WITH A PROFILE
--
-- Security scan, 2026-12-24 (F-15): next_call_reqid() is an owner-rights
-- function the call request form calls, and a signed-in login with NO profile
-- could call it in a loop and burn the R-number series -- the F-12 fault (FFR
-- numbers) in a second place. It can only happen while self sign-up is open
-- (F-05), but a counter somebody can run up is a gap in a quality record's
-- numbering that nobody can explain afterwards.
--
-- The caller test is written INLINE, not through a helper: this module runs
-- early in the order, before most helpers exist. An API caller is told apart
-- by the session's role setting, which an owner-rights function does not
-- change (current_user does): the SQL editor, a workflow and the database's
-- own triggers read 'none' and pass untouched.
-- ===========================================================================
create or replace function public.next_call_reqid()
returns text
language plpgsql volatile security definer set search_path = public as $$
begin
  if coalesce(current_setting('role', true), 'none') in ('anon', 'authenticated')
     and not exists (select 1 from public.profiles me where me.id = auth.uid()) then
    raise exception 'RBAC: a call request number needs a RITHI profile -- ask an administrator to add you to the User Master.'
      using errcode = '42501';
  end if;
  return 'R' || nextval('public.call_req_seq')::text;
end $$;
revoke execute on function public.next_call_reqid() from public, anon;
grant execute on function public.next_call_reqid() to authenticated;
