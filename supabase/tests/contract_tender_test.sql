-- ===========================================================================
-- Tender / scheme on a contract (0559_contract_tender.sql).
--   The scheme is read from a line UID B-<SCHEME>-<Product>|<Serial> only
--   where it reads back exactly; TNMSC's tender is CV1K; a typed value is
--   never overwritten; contract_details carries both to every machine line.
-- Run after _stub.sql + every migration. No line here is expected to fail.
-- ===========================================================================
\set ON_ERROR_STOP off
\pset pager off

\echo '--- 1. the UID reader: proves a scheme, refuses a look-alike ---'
select public.contract_uid_scheme('B-TNMSC-ORION-G|1280', 'ORION-G', '1280')  as tnmsc,      -- TNMSC
       public.contract_uid_scheme('B-tnmsc-orion-g|1280', 'ORION-G', '1280')  as any_case,   -- TNMSC
       public.contract_uid_scheme('B-ORION-G|123',        'ORION-G', '123')   as lookalike,  -- (null)
       public.contract_uid_scheme('B-TNMSC-ORION-G|1280', 'ORION-G', '1281')  as wrong_sn,   -- (null)
       public.contract_uid_scheme('MC1|ORION-G|1280',     'ORION-G', '1280')  as app_uid,    -- (null)
       public.contract_uid_scheme(null,                   'ORION-G', '1280')  as no_uid;     -- (null)

\echo '--- 2. a line loaded under a contract fills its scheme (trigger) ---'
insert into public.contract_entries (mc_number, party_name, contract_type, contract_start, contract_end, contract_months)
  values ('MCT1','RSRM HOSPITAL','CMC','2023-11-01','2026-10-31',36),
         ('MCT2','STANLEY HOSPITAL','CMC','2023-11-01','2026-10-31',36),
         ('MCT3','PRIVATE HOSPITAL','AMC','2025-01-01','2025-12-31',12);
update public.contract_entries set tender_scheme = 'KMSCL', tender_name = 'K-22' where mc_number = 'MCT2';
insert into public.contract_items (uid, mc_number, product_name, serial_number)
  values ('B-TNMSC-ORION-G|1280','MCT1','ORION-G','1280'),
         ('B-TNMSC-ORION-G|1279','MCT2','ORION-G','1279'),
         ('B-ORION-G|55','MCT3','ORION-G','55');
select mc_number, tender_scheme, tender_name from public.contract_entries
 where mc_number like 'MCT%' order by mc_number;
-- MCT1 TNMSC / (null)   filled from the line
-- MCT2 KMSCL / K-22     typed: never overwritten
-- MCT3 (null)           a look-alike is not a scheme

\echo '--- 3. the backfill (re-run of 0559 step 1-2) names TNMSC CV1K, leaves typed ones ---'
update public.contract_entries
   set tender_name = 'CV1K'
 where tender_scheme = 'TNMSC' and tender_name is null;
select mc_number, tender_scheme, tender_name from public.contract_entries
 where mc_number like 'MCT%' order by mc_number;

\echo '--- 4. every machine line carries the contract''s tender ---'
select mc_number, serial_number, tender_scheme, tender_name
  from public.contract_details where mc_number like 'MCT%' order by mc_number;

\echo '--- 5. the view still runs as its reader ---'
select reloptions from pg_class where relname = 'contract_details';
