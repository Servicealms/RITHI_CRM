-- ===========================================================================
-- 0557 -- A REGISTRANT'S EMAIL IS ANSWERED ONLY TO SOMEBODY WITH A PROFILE
--
-- Security scan, 2026-12-24 (F-16): call_registrant_email() (0344) is an
-- owner-rights function the Daily Call Review's view calls, so it must stay
-- executable by signed-in users -- and a signed-in login with NO profile could
-- call it directly and be told the email of anybody who had registered a call,
-- given their login id. Login ids are not published, so this is narrow, but
-- 0466 settled that the staff list is not answered to a login with no profile,
-- and an email is more than a name.
--
-- Inline caller test (see 0557_call_reqid_needs_profile.sql for why): an API
-- caller with no profile gets NULL; the SQL editor and the view's ordinary
-- readers are unchanged.
-- ===========================================================================
create or replace function public.call_registrant_email(p_uid uuid)
returns text
language sql stable security definer set search_path = public as $$
  select nullif(btrim(p.email), '')
    from public.profiles p
   where p.id = p_uid
     and exists (select 1 from public.field_calls f where f.actual_created_by = p_uid)
     and (coalesce(current_setting('role', true), 'none') not in ('anon', 'authenticated')
          or exists (select 1 from public.profiles me where me.id = auth.uid()));
$$;
revoke execute on function public.call_registrant_email(uuid) from public, anon;
grant execute on function public.call_registrant_email(uuid) to authenticated;
