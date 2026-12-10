-- ===========================================================================
-- "NEEDS MANUAL CHECK" WHERE THE OWNER DIFFERS ONLY THROUGH PUNCTUATION (0548).
--
--   The user, 2026-12-10: "those punctuations are intentional.. will reconcile
--   manually.. add a note needs manual check".
--   Proves: a machine whose sale is written "NM1" while the Product Database
--   says "NM-1" gets the note naming 3.0's owner and record; its owner is NOT
--   changed; a machine that already agrees gets nothing; a second run adds
--   nothing.
-- Run ONCE after _stub.sql + every migration.
-- Every error printed is labelled `expect ERROR` — anything else is a failure.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

insert into public.products (item_name, serial_number, party_name) values ('NM VENT', 'NM-1', 'NM OLD'), ('NM VENT', 'NM-2', 'NM SAME');
insert into public.sale_entries (sa_number, entry_at, party_name, warranty_start, warranty_months)
values ('SA-NM1', '2024-01-01 10:00+05:30', 'NM NEW', '2024-01-01', 12),
       ('SA-NM2', '2024-01-01 10:00+05:30', 'NM SAME', '2024-01-01', 12);
insert into public.sale_items (uid, sa_number, product_name, serial_number) values ('U-NM1', 'SA-NM1', 'NM VENT', 'NM1'),
                                                                                    ('U-NM2', 'SA-NM2', 'NM VENT', 'NM-2');

select 'precondition: the two databases disagree on NM-1',
       (select party_name_differs from public.product_database_compare_rows() where pd_id = (select id from public.products where serial_number = 'NM-1')) as ok;

delete from public.one_time_fixes_done where name = '0548_owner_needs_manual_check';
\ir ../migrations/0548_owner_needs_manual_check.sql
select 'the machine is noted, naming 3.0''s owner and record',
       (select correction_note like '%needs manual check: owner differs from 3.0 (3.0: NM NEW, from Warranty sale SA-NM1)%punctuation'
          from public.products where serial_number = 'NM-1') as ok;
select 'its owner is not changed', (select party_name from public.products where serial_number = 'NM-1') = 'NM OLD' as ok;
select 'a machine that agrees gets nothing', (select coalesce(correction_note, '') from public.products where serial_number = 'NM-2') = '' as ok;

delete from public.one_time_fixes_done where name = '0548_owner_needs_manual_check';
\ir ../migrations/0548_owner_needs_manual_check.sql
select 'a second run adds nothing',
       (select (length(correction_note) - length(replace(correction_note, 'needs manual check', ''))) / length('needs manual check')
          from public.products where serial_number = 'NM-1') = 1 as ok;
