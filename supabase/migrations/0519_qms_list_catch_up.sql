-- ===========================================================================
-- THE QMS FILES ALREADY COPIED FROM DRIVE, INTO THE QMS LIST, ONCE.
--
-- Reported 2026-12-01: "QMS files are not in the list". The last Drive sync
-- ran at 23:52 IST; 0517 -- which sends the QMS folder's files into the QMS
-- Documents list -- was applied at 23:57, so that sync copied the 7 QMS files
-- into drive_items and listed none of them. This runs the list step for the
-- QMS shelf over what is already copied. It is the same function every sync
-- calls, matched by Drive file id, so running it again (or a later sync)
-- adds nothing twice and touches nothing a person set.
-- ===========================================================================
do $$
declare n integer;
begin
  if to_regprocedure('public.drive_items_to_documents(text)') is not null
     and to_regclass('public.drive_items') is not null then
    n := public.drive_items_to_documents('qms');
    raise notice '0519: % QMS file(s) added to the QMS Documents list', n;
  end if;
end $$;
