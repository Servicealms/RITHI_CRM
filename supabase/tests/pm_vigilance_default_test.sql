-- 0511: a PM call's three vigilance answers read NO when left blank; an answer
-- given is never replaced.
\echo == 0511 a new PM call with blanks reads NO on all three ==
insert into public.pm_calls (ucn, call_type, party_name, product_name, serial)
values ('TEST-0511-1', 'P M VISIT', 'X', 'Y', 'Z1');
select public_health_threat = 'NO' and death = 'NO' and serious_incident = 'NO' as defaulted
  from public.pm_calls where ucn = 'TEST-0511-1';

\echo == 0511 a YES is kept, on insert and on update ==
insert into public.pm_calls (ucn, call_type, party_name, product_name, serial, death)
values ('TEST-0511-2', 'P M VISIT', 'X', 'Y', 'Z2', 'YES');
select death = 'YES' and public_health_threat = 'NO' as yes_kept from public.pm_calls where ucn = 'TEST-0511-2';
update public.pm_calls set serious_incident = 'YES' where ucn = 'TEST-0511-2';
select serious_incident = 'YES' as update_kept from public.pm_calls where ucn = 'TEST-0511-2';

\echo == 0511 a blank sent over an answer keeps the answer (a re-upload with an empty cell) ==
update public.pm_calls set death = '' where ucn = 'TEST-0511-2';
select death = 'YES' as answer_kept from public.pm_calls where ucn = 'TEST-0511-2';

\echo == 0511 an edit never turns a blank into NO (the section guard would refuse it) ==
alter table public.pm_calls disable trigger user;
insert into public.pm_calls (ucn, call_type, party_name, product_name, serial) values ('TEST-0511-4', 'P M VISIT', 'X', 'Y', 'Z4');
alter table public.pm_calls enable trigger user;
update public.pm_calls set party_name = 'X2', death = '' where ucn = 'TEST-0511-4';
select coalesce(death, '') = '' as blank_stays_blank from public.pm_calls where ucn = 'TEST-0511-4';

\echo == 0511 a field call is not touched ==
insert into public.field_calls (ucn, call_type, party_name, product_name, serial)
values ('TEST-0511-3', 'FIELD', 'X', 'Y', 'Z3');
select coalesce(death, '') = '' as field_untouched from public.field_calls where ucn = 'TEST-0511-3';
