-- ===========================================================================
-- A PM VISIT ANSWERS THE THREE VIGILANCE QUESTIONS "NO" BY DEFAULT.
--
-- The user, 2026-11-28: "Set Public Health Threat?, Death?, Serious Incident?
-- to No for all P M VISITs by Default and Update for all calls now."
--
-- Spelt "NO", the value every Field, Installation and most PM calls already
-- carry and the form's own default (FieldCalls.tsx VIGILANCE_SECTION) --
-- counted 2026-11-28 with _vigilance_answer_spellings.sql: 7,931 PM calls NO,
-- 1,903 blank on all three, none YES.
--
-- ONLY A BLANK IS FILLED. An answer somebody gave -- YES, or anything else --
-- is never replaced, now or later:
--   1. a1_pm_vigilance_default on pm_calls. ON INSERT it writes NO into
--      whichever of the three is blank, so a new, generated or uploaded PM call
--      reads NO. ON UPDATE a blank never CHANGES anything: a blank sent over an
--      answer keeps the answer (a re-upload with an empty cell), and a blank
--      over a blank stays blank. That second half is deliberate: the section
--      guard (0127) refuses a change to these answers by anybody without
--      <register>.edit.vigilance, and the visit sync rewrites the call under the
--      engineer's own session -- so a trigger that turned blank into NO there
--      would make the guard refuse a visit save that changed no answer.
--      (Found by call_dates_test, whose fixtures are inserted with triggers off.)
--   2. the PM calls stored with a blank are filled once, now, as the owner.
-- What follows from it: the DCCR reads these answers from the call, so those
-- PM calls leave "Review 1 Pending" (review1_done is the three answered).
-- ===========================================================================

create or replace function public.pm_vigilance_default()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if btrim(coalesce(new.public_health_threat, '')) = '' then new.public_health_threat := 'NO'; end if;
    if btrim(coalesce(new.death, '')) = '' then new.death := 'NO'; end if;
    if btrim(coalesce(new.serious_incident, '')) = '' then new.serious_incident := 'NO'; end if;
  else
    if btrim(coalesce(new.public_health_threat, '')) = '' then new.public_health_threat := old.public_health_threat; end if;
    if btrim(coalesce(new.death, '')) = '' then new.death := old.death; end if;
    if btrim(coalesce(new.serious_incident, '')) = '' then new.serious_incident := old.serious_incident; end if;
  end if;
  return new;
end $$;

drop trigger if exists a1_pm_vigilance_default on public.pm_calls;
create trigger a1_pm_vigilance_default
  before insert or update of public_health_threat, death, serious_incident on public.pm_calls
  for each row execute function public.pm_vigilance_default();

update public.pm_calls
   set public_health_threat = case when btrim(coalesce(public_health_threat, '')) = '' then 'NO' else public_health_threat end,
       death                = case when btrim(coalesce(death, '')) = '' then 'NO' else death end,
       serious_incident     = case when btrim(coalesce(serious_incident, '')) = '' then 'NO' else serious_incident end
 where btrim(coalesce(public_health_threat, '')) = ''
    or btrim(coalesce(death, '')) = ''
    or btrim(coalesce(serious_incident, '')) = '';
