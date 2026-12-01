-- ===========================================================================
-- THE RAISER'S SIGNATURE ON EVERY PRINT OF A FIELD FAILURE REPORT.
--
-- The user, 2026-12-01: "In FFR Report I want to add Signature which is
-- missing today" -- the raiser's -- and, asked how, chose that whoever prints
-- the report sees the raiser's CURRENT saved signature (not stamped onto the
-- record). Until now the report printed it only when the raiser printed.
--
-- ffr_raiser_signature(ffr_no) returns that one image and nothing else:
--   * only for a report the caller may READ -- the same five ways in as the
--     register's own read policy (ffr_read, 0176), with the call clause asked
--     through call_visible_to_me(), the read rule every call action uses; a
--     report the caller cannot open answers NULL, exactly like one that does
--     not exist;
--   * only the RAISER's signature (raised_by), never anybody named elsewhere;
--   * it works in Audit Mode: the report is presented then, and this is the
--     report's own signature block, not the administrators' signature viewer
--     (user_signature_of, which stays refused in Audit Mode).
-- ===========================================================================
drop function if exists public.ffr_raiser_signature(text);
create function public.ffr_raiser_signature(p_ffr_no text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_by uuid; v_ucn text;
begin
  if auth.uid() is null then return null; end if;
  select f.raised_by, f.ucn into v_by, v_ucn
    from public.field_failure_reports f
   where f.ffr_no = btrim(coalesce(p_ffr_no, '')) and f.raised_by is not null
   limit 1;
  if v_by is null then return null; end if;
  if not (coalesce(public.has_perm('ffr.view'), false)
          or coalesce(public.can_view_all_calls(), false)
          or v_by = auth.uid()
          or coalesce(btrim(v_ucn), '') = ''
          or coalesce(public.call_visible_to_me(v_ucn), false)) then
    return null;
  end if;
  return (select nullif(btrim(s.signature), '') from public.user_signatures s where s.user_id = v_by);
end $$;
revoke execute on function public.ffr_raiser_signature(text) from public, anon;
grant execute on function public.ffr_raiser_signature(text) to authenticated;
