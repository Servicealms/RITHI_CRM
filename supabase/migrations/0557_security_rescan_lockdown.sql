-- ===========================================================================
-- 0557 -- THREE OWNER-RIGHTS FUNCTIONS THE APP NEVER CALLS, OFF THE API ROLES
--
-- Security scan, 2026-12-24. Each is reached only from inside the database --
-- by a definer function, a trigger or a materialised view refreshed by its
-- owner -- so withdrawing EXECUTE from the API roles changes nothing the app
-- does, and closes what a login could ask directly:
--   * machine_install_start() (F-17): every machine's installation call and
--     warranty start, the whole table, to any signed-in login -- with no
--     profile too. Read by product_database_v2_mv, which its owner refreshes.
--   * spare_request_is_dispatched(text), refurb_part_ok(text) (F-14): yes/no
--     answers about a spare request or a part code, to the PUBLIC key. Called
--     by dispatch_spare_lines, spare_request_engineer_guard and
--     reassign_spare_request, all owner-rights.
-- Their own migrations grant EXECUTE to authenticated; this module is LAST in
-- the order (as 0248 and 0462 are) so the withdrawal is the final word on a
-- fresh apply. Guarded, so it is harmless on a project behind on a module.
-- ===========================================================================
do $$
declare f text;
begin
  foreach f in array array['public.machine_install_start()',
                           'public.spare_request_is_dispatched(text)',
                           'public.refurb_part_ok(text)'] loop
    if to_regprocedure(f) is not null then
      execute format('revoke execute on function %s from public, anon, authenticated', f);
    end if;
  end loop;
end $$;
