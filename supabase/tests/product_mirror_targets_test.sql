-- 0510: the mirror's destinations are read and written with config.manage only.
\echo == 0510 the owner can save a destination ==
insert into public.product_mirror_targets (name, spreadsheet, tab_name, item_names)
values ('Air Supply', 'SHEET-ID-1', 'Air Supply', array['AIR SUPPLY', 'CPX CARE']);
select count(*) = 1 as saved from public.product_mirror_targets;

\echo == 0510 the same spreadsheet + tab again, then a blank tab -- expect ERROR twice ==
insert into public.product_mirror_targets (spreadsheet, tab_name) values ('SHEET-ID-1', 'Air Supply');
insert into public.product_mirror_targets (spreadsheet, tab_name) values ('SHEET-ID-2', '  ');

\echo == 0510 the public key reads nothing ==
select not has_table_privilege('anon', 'public.product_mirror_targets', 'select') as anon_cannot_read;

\echo == 0510 the policies ask config.manage ==
select count(*) = 4 as four_policies_ask_config_manage
  from pg_policy where polrelid = 'public.product_mirror_targets'::regclass
   and coalesce(pg_get_expr(polqual, polrelid), pg_get_expr(polwithcheck, polrelid)) like '%config.manage%';
