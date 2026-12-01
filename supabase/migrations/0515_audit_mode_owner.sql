-- ===========================================================================
-- AUDIT MODE: ONLY ITS OWNER SWITCHES IT OFF, AND ONLY ITS OWNER DECIDES WHAT
-- IT HIDES.
--
-- The user, 2026-12-01: "when Audit is On, only me (Super Admin -
-- Service.almsind@gmail.com) should be able to disable it", and "Make changes
-- to Roles and Permissions - To enable or Disable views and Actions in Audit
-- Mode" -- asked, they chose that only they may change that list.
--
--   * is_audit_owner(): is the caller that one login. ONE ADDRESS, not the
--     super-admin list (which also holds the DCCR mirror's login): the user
--     named themselves. The browser's copy is AUDIT_OWNER in auditHidden.ts.
--   * set_audit_mode(): switching it ON still needs audit.mode (0307);
--     switching it OFF while it is on needs the owner as well.
--   * set_audit_hidden(): the pages and actions Audit Mode hides, kept in
--     app_settings ('audit_hidden', JSON). Owner only. Every screen reads it
--     (auditHidden.ts); until it is first saved the built-in list applies.
--     Hiding is a VIEW decision -- it changes no role's permissions, and the
--     database gates that refuse an action in Audit Mode (the Product Status
--     Check, Update Party / Product Details) stay as they are.
-- ===========================================================================

create or replace function public.is_audit_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and exists (select 1 from auth.users u
                  where u.id = auth.uid() and lower(btrim(coalesce(u.email, ''))) = 'service.almsind@gmail.com');
$$;
revoke all on function public.is_audit_owner() from public, anon;
grant execute on function public.is_audit_owner() to authenticated;

CREATE OR REPLACE FUNCTION public.set_audit_mode(p_on boolean, p_reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_now boolean;
begin
  if not coalesce(public.has_perm('audit.mode'), false) then
    raise exception 'RBAC: changing Audit Mode needs "Switch Audit Mode on or off"';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Changing Audit Mode needs a reason';
  end if;

  v_now := public.audit_mode();
  if v_now is not distinct from p_on then
    -- Not an error, and not a log entry either: recording "changed from off to
    -- off" would pad the history that the history exists to keep readable.
    return v_now;
  end if;

  -- 0515: while it is on, only its owner switches it off.
  if v_now and not p_on and not public.is_audit_owner() then
    raise exception 'Only the Super Admin (service.almsind@gmail.com) can switch Audit Mode off';
  end if;

  insert into public.app_settings (key, value, updated_at)
       values ('audit_mode', case when p_on then 'on' else 'off' end, now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;

  insert into public.audit_mode_changes (turned_on, reason, changed_by)
       values (p_on, btrim(p_reason), auth.uid());

  return p_on;
end $function$;
revoke all on function public.set_audit_mode(boolean, text) from public, anon;
grant execute on function public.set_audit_mode(boolean, text) to authenticated;

-- WHAT AUDIT MODE HIDES: page routes and permission keys, both lists stored
-- whole. Owner only.
create or replace function public.set_audit_hidden(p_paths text[], p_keys text[])
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_audit_owner() then
    raise exception 'Only the Super Admin (service.almsind@gmail.com) can change what Audit Mode hides';
  end if;
  insert into public.app_settings (key, value, updated_at)
       values ('audit_hidden',
               jsonb_build_object(
                 'paths', to_jsonb(coalesce((select array_agg(distinct btrim(p)) from unnest(p_paths) p where btrim(p) <> ''), '{}'::text[])),
                 'keys',  to_jsonb(coalesce((select array_agg(distinct btrim(k)) from unnest(p_keys) k where btrim(k) <> ''), '{}'::text[])))::text,
               now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  return true;
end $$;
revoke all on function public.set_audit_hidden(text[], text[]) from public, anon;
grant execute on function public.set_audit_hidden(text[], text[]) to authenticated;
