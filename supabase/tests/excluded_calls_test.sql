-- A CALL TAKEN OUT OF EVERY REGISTER INTO excluded_calls (0528).
\echo '--- a call with a visit and a review is moved whole'
insert into public.field_calls (ucn, call_type, party_name, product_name, complaint_date, status)
values ('26T09F0001', 'FIELD', 'HOSP', 'VEGA', current_date, 'Registered');
insert into public.reports (uid, ucn, visit_at, updated_at, call_status) values ('X-1', '26T09F0001', now(), now(), 'Unsolved');
insert into public.call_reviews (ucn, call_number) values ('26T09F0001', '');
select 'result: ' || public.exclude_call('26T09F0001', 'Missing information') as t;
select 'left in calls: ' || count(*) as t from public.calls where ucn = '26T09F0001';
select 'left in visits: ' || count(*) as t from public.reports where ucn = '26T09F0001';
select 'left in DCCR: ' || count(*) as t from public.field_call_review where ucn = '26T09F0001';
select 'kept: ' || string_agg(source_table, ',' order by source_table) as t from public.excluded_call_rows where ucn = '26T09F0001';
select 'recorded: ' || call_table || ' / ' || reason || ' / ' || rows_moved as t from public.excluded_calls where ucn = '26T09F0001';
select 'again: ' || public.exclude_call('26T09F0001', 'Missing information') as t;
select 'unknown: ' || public.exclude_call('26T09F9999', 'Missing information') as t;

\echo '--- a call with spare consumption is held back, untouched'
insert into public.field_calls (ucn, call_type, party_name, product_name, complaint_date, status)
values ('26T09F0002', 'FIELD', 'HOSP', 'VEGA', current_date, 'Registered');
insert into public.reports (uid, ucn, visit_at, updated_at, call_status) values ('X-2', '26T09F0002', now(), now(), 'Unsolved');
alter table public.spare_consumption disable trigger user;
insert into public.spare_consumption (ucn, part, qty) values ('26T09F0002', 'P-1', 1);
alter table public.spare_consumption enable trigger user;
select 'result: ' || public.exclude_call('26T09F0002', 'Missing information') as t;
select 'still in calls: ' || count(*) as t from public.calls where ucn = '26T09F0002';

\echo '--- the API roles can neither run it nor read the tables'
\echo 'expect ERROR: permission denied for function exclude_call'
set role authenticated;
select public.exclude_call('26T09F0002', 'x');
reset role;
\echo 'expect ERROR: permission denied for table excluded_calls'
set role authenticated;
select count(*) from public.excluded_calls;
reset role;
