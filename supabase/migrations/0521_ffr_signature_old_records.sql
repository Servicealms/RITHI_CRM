-- ===========================================================================
-- THE RAISER'S SIGNATURE ON OLD FFRs TOO.
--
-- The user, 2026-12-02: "Signature in FFR (the Word document) - add it for all
-- old records." 0516 found the raiser through raised_by, the login that raised
-- the report -- and 596 of the 616 FFRs were imported and carry the raiser
-- only as a NAME (raised_by_name), so they printed no signature.
--
-- Now, where raised_by is empty, the raiser is the ONE profile whose full name
-- matches raised_by_name (case and surrounding spaces ignored). EXACTLY one:
-- a name two people share finds nobody, rather than putting either one's
-- signature on a report. Counted on the live data with _ffr_raiser_match.sql:
-- all 596 names match exactly one profile, each with a saved signature.
-- And the signature no longer depends on the CALL (the user, same day: "the
-- Signature is for Raising the FFR not linked to call status here"): any
-- signed-in person with a profile gets it on every FFR. Still NULL for a login
-- with no profile and for an unknown FFR; still nothing for the public key;
-- still works in Audit Mode.
-- ===========================================================================
create or replace function public.ffr_raiser_signature(p_ffr_no text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_by uuid; v_ucn text; v_name text;
begin
  if auth.uid() is null then return null; end if;
  select f.raised_by, f.ucn, btrim(coalesce(f.raised_by_name, '')) into v_by, v_ucn, v_name
    from public.field_failure_reports f
   where f.ffr_no = btrim(coalesce(p_ffr_no, ''))
   order by (f.raised_by is null), f.id
   limit 1;
  if not found then return null; end if;
  -- 0521: an imported report names its raiser; find the one profile that name is.
  if v_by is null and v_name <> '' then
    select min(p.id::text)::uuid into v_by
      from public.profiles p
     where lower(btrim(coalesce(p.full_name, ''))) = lower(v_name)
    having count(*) = 1;
  end if;
  if v_by is null then return null; end if;
  -- NOT TIED TO THE CALL (the user, 2026-12-02: "Update for all FFRs, the
  -- Signature is for Raising the FFR not linked to call status here"). 0516
  -- answered only a reader who could see the CALL behind the report; the
  -- signature is the raiser's mark on the FFR, so every signed-in person with
  -- a profile gets it for every FFR. A login with no profile still gets
  -- nothing (0464).
  if not coalesce(public.has_a_profile(), false) then
    return null;
  end if;
  return (select nullif(btrim(s.signature), '') from public.user_signatures s where s.user_id = v_by);
end $$;
revoke execute on function public.ffr_raiser_signature(text) from public, anon;
grant execute on function public.ffr_raiser_signature(text) to authenticated;
