-- 0518: export templates -- uploaded, every version kept, one active per report.
\echo == 0518 an upload is kept and active ==
insert into public.export_templates (report, label, file_name, content) values ('ffr_report', 'FFR report', 'FFR v1.xlsx', 'AAAA');
select count(*) = 1 as one_active from public.export_templates where report = 'ffr_report' and active;

\echo == 0518 a new upload retires the old one, which is kept ==
insert into public.export_templates (report, label, file_name, content) values ('ffr_report', 'FFR report', 'FFR v2.xlsx', 'BBBB');
select count(*) = 2 as both_kept,
       count(*) filter (where active) = 1 as one_active,
       bool_or(active and file_name = 'FFR v2.xlsx') as newest_active
  from public.export_templates where report = 'ffr_report';

\echo == 0518 another report is not touched ==
insert into public.export_templates (report, label, file_name, content) values ('dccr', 'DCCR', 'DCCR.xlsx', 'CCCC');
select active as dccr_active from public.export_templates where report = 'dccr';
select count(*) filter (where active) = 1 as ffr_still_one_active from public.export_templates where report = 'ffr_report';

\echo == 0518 an empty file -- expect ERROR ==
insert into public.export_templates (report, file_name, content) values ('dccr', 'empty.xlsx', '');

\echo == 0518 the public key reads nothing ==
select not has_table_privilege('anon', 'public.export_templates', 'select') as anon_cannot_read;
