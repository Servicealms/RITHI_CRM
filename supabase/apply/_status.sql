-- ===========================================================================
-- What is actually applied to this project?
--
-- Run this FIRST in the Supabase SQL Editor. It reports one row per apply
-- bundle: whether the objects that bundle installs are present, so you know
-- what to run instead of discovering it one error at a time.
--
-- Read-only — it changes nothing.
--
-- ORDER NO LONGER MATTERS. It used to: some access rules are written in one
-- bundle and corrected in another, so running the earlier bundle put the older
-- rule back — silently — and `rbac.sql` was the early one. Every bundle now
-- ends with the latest definition of everything it touches, so you can run them
-- in any order, as many times as you like, and nothing goes backwards.
-- `npm run check:replay` proves it by replaying each bundle onto a copy of a
-- fully-applied database and diffing every policy, function and view; the rows
-- at the bottom of this report still show the six that used to drift, so if one
-- ever says NO again you will see it here.
--
-- ONE EXCEPTION: `base.sql` is bootstrap only, and now REFUSES to run on a
-- database that already has Roles & Permissions. If you need it there, you
-- don't — run all.sql.
-- ===========================================================================
with checks(sort_order, bundle, provides, present) as (
  values
    (1, 'base (0001-0003)',        'profiles / calls / spare_requests tables',
        (to_regclass('public.profiles')        is not null
     and to_regclass('public.calls')           is not null
     and to_regclass('public.spare_requests')  is not null)),
    (2, 'user_directory',          'visible_engineer_names()',
        to_regprocedure('public.visible_engineer_names()')   is not null),
    (3, 'rbac',                    'app_roles + has_perm() + is_admin() + can_approve_spares()',
        (to_regclass('public.app_roles')                is not null
     and to_regprocedure('public.has_perm(text)')            is not null
     and to_regprocedure('public.is_admin()')                is not null
     and to_regprocedure('public.can_approve_spares()')      is not null)),
    (4, 'spare_requests: workflow','spare_requests.stage (0006)',
        exists (select 1 from information_schema.columns
                 where table_schema='public' and table_name='spare_requests' and column_name='stage')),
    (5, 'spare_requests: receipt', 'spare_requests.received_at + is_spare_requester() (0009)',
        (exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='spare_requests' and column_name='received_at')
     and to_regprocedure('public.is_spare_requester(public.spare_requests)') is not null)),
    (6, 'spare_requests: intake',  'spare_requests.or_no + RowNo (0011)',
        -- NB: not the OR sequence — 0017 replaced it with a per-month counter.
        (exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='spare_requests' and column_name='or_no')
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='spare_request_lines' and column_name='row_no'))),
    (7, 'spare_requests: approval fix', 'spare_needs_review() (0012)',
        to_regprocedure('public.spare_needs_review(text)')   is not null),
    (8, 'spare_requests: per-spare approvals', 'spare_request_lines.rm_at + spare_line_stage() (0016)',
        (exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='spare_request_lines' and column_name='rm_at')
     and to_regprocedure('public.spare_line_stage(text,text,text,text,timestamptz,text)') is not null)),
    (9, 'spare_requests: monthly OR numbers', 'next_spare_or_no() + spare_or_counters (0017)',
        (to_regprocedure('public.next_spare_or_no(date)') is not null
     and to_regclass('public.spare_or_counters')          is not null)),
    (11, 'stock_transfer', 'engineer_stock view + stock_transfers (0020)',
        (to_regclass('public.stock_transfers') is not null
     and to_regclass('public.engineer_stock')  is not null)),
    (10, 'spare_requests: OR number shape', 'OR-YYMM-NNNN, no slashed numbers left (0018 + 0019)',
        not exists (select 1 from public.spare_requests where or_no ~ '^OR-\d\d/\d\d/')),
    (2, 'user_directory: address', 'user_directory.address / city / state / phone (0029)',
        exists (select 1 from information_schema.columns
                 where table_schema='public' and table_name='user_directory' and column_name='address')),
    (18, 'rbac: Stores sees Pending Dispatch', 'mod:/spare-dispatch on the dispatch roles (0032)',
        (to_regclass('public.app_roles') is not null
     and not exists (select 1 from public.app_roles
                      where role in ('admin','stores_incharge','spare_coordinator')
                        and not coalesce(permissions, '[]'::jsonb) ? 'mod:/spare-dispatch'))),
    (17, 'rbac: address writable by dispatch', 'user_directory_address_guard() (0030)',
        to_regprocedure('public.user_directory_address_guard()') is not null),
    (11, 'spare_requests: approval forms', 'spare_request_lines.approval_data (0026)',
        exists (select 1 from information_schema.columns
                 where table_schema='public' and table_name='spare_request_lines' and column_name='approval_data')),
    (12, 'spare_requests: stores dispatch', 'spare_dispatches + spare_pending_dispatch + dispatch_spare_lines() (0027)',
        (to_regclass('public.spare_dispatches')       is not null
     and to_regclass('public.spare_pending_dispatch') is not null
     and to_regprocedure('public.dispatch_spare_lines(bigint[],text,text,date,text)') is not null)),
    (8, 'call_requests: items',    'call_requests without a unique reqid + next_call_reqid() (0010)',
        (to_regprocedure('public.next_call_reqid()')   is not null
     and not exists (select 1 from pg_constraint
                      where conname = 'call_requests_reqid_key'))),
    (9, 'call_requests: actions',  'call_requests.cancel_reason (0011)',
        exists (select 1 from information_schema.columns
                 where table_schema='public' and table_name='call_requests' and column_name='cancel_reason')),
    (10, 'call_requests: state',   'call_state + pending_calls views (0012)',
        (to_regclass('public.call_state')    is not null
     and to_regclass('public.pending_calls') is not null)),
    (11, 'reports: ordering',      'reports_visit_at_idx (0010_reports_ordering)',
        exists (select 1 from pg_indexes
                 where schemaname='public' and tablename='reports' and indexname='reports_visit_at_idx')),
    (12, 'call_requests: state (fast)', 'calls.open_state + the reports trigger (0014)',
        (exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='calls' and column_name='open_state')
     and exists (select 1 from pg_trigger where tgname = 'reports_touch_call'))),
    (13, 'call_requests: call number', 'next_direct_call_number() + the CL series (0015)',
        to_regprocedure('public.next_direct_call_number(text)') is not null),
    (13, 'call_requests: status by entry', 'the latest visit picked by entry date (0032)',
        exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = 'sync_call_last_visit'
                   and pg_get_functiondef(p.oid) ilike '%order by updated_at%')),
    (14, 'audit', 'audit_log table (0009_audit_log)',
        to_regclass('public.audit_log') is not null),
    (15, 'handstock', 'handstock_balance + handstock_movements, and engineer_stock over them (0023)',
        (to_regclass('public.handstock_balance')   is not null
     and to_regclass('public.handstock_movements') is not null)),
    -- 0013 is a pure DATA grant with no object to look for, so this can only be
    -- inferred. It used to read "no role has mod:/parts without mod:/masters",
    -- which was right when the two always travelled together — but since 0067
    -- masters can be granted LIST BY LIST, and an admin narrowing a role to
    -- Part Master without All Masters is now a deliberate, supported setting.
    -- Flagging that as a missing migration sent people to re-run a grant that
    -- would silently widen a role they had just narrowed. So this now tests the
    -- only thing that genuinely means "never applied": that NO role at all can
    -- open All Masters.
    (16, 'rbac: all-masters module', 'at least one role holds mod:/masters (0013). Per-role narrowing is expected — see 0067.',
        (to_regclass('public.app_roles') is null
      or exists (select 1 from public.app_roles
                  where coalesce(permissions, '[]'::jsonb) ? 'mod:/masters'))),
    (17, 'handstock: material returns (MRN)', 'material_returns table + the Return arm on the balance (0039)',
        (to_regclass('public.material_returns') is not null
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='handstock_balance'
                    and column_name='returned'))),
    (15, 'masters: value lists',   'master_lists registry + masters.added_on (0021)',
        (to_regclass('public.master_lists') is not null
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='masters' and column_name='added_on'))),
    (20, 'sales_contracts: import speed', 'products_serial_key_idx -- without it an item import times out (0037)',
        exists (select 1 from pg_indexes where schemaname='public' and indexname='products_serial_key_idx')),
    (19, 'sales_contracts', 'sale_entries / contract_entries + machine_cover + sync_product_cover() (0036)',
        (to_regclass('public.sale_entries')     is not null
     and to_regclass('public.contract_entries') is not null
     and to_regclass('public.machine_cover')    is not null
     and to_regprocedure('public.sync_product_cover(text)') is not null)),
    (21, 'daily_review (DCCR)', 'call_reviews + field_call_review + the two per-product masters (0044/0046)',
        (to_regclass('public.call_reviews')      is not null
     and to_regclass('public.field_call_review') is not null
     and exists (select 1 from public.master_lists where key in ('dccrgrouping', 'rootcause')))),
    (22, 'daily_review: values', 'the register''s own DCCR Complaint Grouping / Root Cause Key Word values (0046)',
        exists (select 1 from public.masters where name in ('dccrgrouping', 'rootcause'))),
    (23, 'masters: deactivate a value', 'masters.active -- a used value is deactivated, not deleted (0066)',
        exists (select 1 from information_schema.columns
                 where table_schema='public' and table_name='masters' and column_name='active')),
    (24, 'masters: permission per list', 'masters_insert / masters_update / masters_delete policies (0067)',
        (exists (select 1 from pg_policy where polrelid = to_regclass('public.masters') and polname = 'masters_insert')
     and exists (select 1 from pg_policy where polrelid = to_regclass('public.masters') and polname = 'masters_delete'))),
    (25, 'user_directory: who created a row', 'app_user_names -- id -> name, so tables show a name not a UUID (0068)',
        to_regclass('public.app_user_names') is not null),
    (26, 'rbac: NSM is the National SERVICE Manager', 'the app_roles label no longer says Sales (0069)',
        (to_regclass('public.app_roles') is null
      or not exists (select 1 from public.app_roles
                      where role = 'nsm' and label = 'NSM (National Sales Manager)'))),
    (27, 'documents', 'documents table -- service manuals + QMS, and the call''s supporting docs (0070)',
        to_regclass('public.documents') is not null),
    (28, 'reports: bulk mapping', 'reports.source_ref + a NON-partial uid index the upsert can infer (0071)',
        (exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='reports' and column_name='source_ref')
     and exists (select 1 from pg_indexes where schemaname='public' and indexname='reports_uid_uniq'))),
    (29, 'ownership transfer', 'ownership_transfers -- where each machine has been (0072)',
        to_regclass('public.ownership_transfers') is not null),
    (30, 'additional entry details', 'product_additional_entries -- warranty for a lost Sale Entry (0073)',
        to_regclass('public.product_additional_entries') is not null),
    (31, 'handstock: opening pools', 'handstock_opening + the Opening arm on handstock_movements (0074)',
        (to_regclass('public.handstock_opening') is not null
     and exists (select 1 from pg_views where schemaname='public' and viewname='handstock_movements'
                  and definition ilike '%handstock_opening%'))),
    -- Tests the INDEXES, not just the columns. 0079 deliberately SKIPS building
    -- an index when the table already holds duplicates (it cannot be built), and
    -- says so in a NOTICE — which the Supabase editor makes easy to miss. The
    -- column would be there and this row would read "yes" while the upload still
    -- failed with "no unique or exclusion constraint". The index is what matters.
    -- Tests the INDEXES, not the columns: 0079/0081/0082 SKIP building one when
    -- the table already holds duplicates, and say so in a NOTICE the Supabase
    -- editor makes easy to miss. The column would be there, this would read
    -- "yes", and the upload would still fail on ON CONFLICT.
    --
    -- parts is keyed on CODE|Description, not the code: the real register uses
    -- YR134500 for two different parts (0082).
    (35, 'parts + products: natural keys', 'parts_item_detail_key_uniq + products_machine_key_uniq — the upsert needs these (0082)',
        (exists (select 1 from pg_indexes where schemaname='public' and indexname='parts_item_detail_key_uniq')
     and exists (select 1 from pg_indexes where schemaname='public' and indexname='products_machine_key_uniq'))),
    (37, 'call requests: status follows the UCN', 'call_requests_biu fires on update and sets Registered when a UCN is present (0083)',
        exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
                 where c.relname = 'call_requests' and t.tgname = 'call_requests_biu'
                   and t.tgtype::int & 16 = 16)),   -- bit 16 = fires on UPDATE
    (36, 'uploads: extra columns kept', 'ownership_transfers.extra + stock_transfers.extra (0080)',
        (exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='ownership_transfers' and column_name='extra')
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='stock_transfers' and column_name='extra'))),
    -- Tests what the UPLOAD actually needs, not just 0078's columns. It read
    -- "yes" on grir + source_ref while the Consumption upload still failed with
    -- 'column "source_ref_key" does not exist' — that key and its FULL unique
    -- index come from 0081, and a status row that cannot see the difference is
    -- worse than no row. Same lesson as row 35.
    (38, 'spare requests: importable', 'spare_requests.extra + the stub-parent trigger a line needs (0084)',
        (exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='spare_requests' and column_name='extra')
     and exists (select 1 from pg_trigger where tgname = 'spare_request_line_stub_parent'))),
    (34, 'consumption: GRIR + re-loadable', 'spare_consumption.grir, source_ref_key and its unique index (0078 + 0081)',
        (exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='spare_consumption' and column_name='grir')
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='spare_consumption' and column_name='source_ref_key')
     and exists (select 1 from pg_indexes
                  where schemaname='public' and indexname='spare_consumption_source_ref_uniq'))),
    -- The WHERE is part of what this row checks, not a detail: with 0076 alone
    -- the columns and the index are all present and this read "yes", while the
    -- Party Master upload stopped at row 1 with "UPDATE requires a WHERE
    -- clause" — Supabase refuses the counter's WHERE-less bump. Same lesson as
    -- rows 34 and 35: check what the UPLOAD needs.
    (33, 'parties: key + de-duplication', 'parties.party_key (Party-1, Party-2 …), the name_key unique index (0076) and a counter Supabase will run (0086)',
        (exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='parties' and column_name='party_key')
     and exists (select 1 from pg_indexes where schemaname='public' and indexname='parties_name_key_uniq')
     and coalesce(pg_get_functiondef(to_regprocedure('public.next_party_key()'))
                    ilike '%where singleton%', false))),
    -- The stub a line's trigger creates is invisible to the very command that
    -- is inserting the line, so `srl_insert` must not need to SEE it. Until
    -- this is applied, one line whose request is in neither export refuses the
    -- whole upload with "Your role does not have permission for this action."
    --
    -- 0087's shape (is_admin() hoisted out of the EXISTS) reads as fixed and is
    -- not: it works for an ADMIN only, and the register is loaded by whoever
    -- loads it. So test for the function 0088 asks through — the one that takes
    -- a fresh snapshot and can actually see the stub.
    -- Found by loading the four spare files END TO END against a copy of the
    -- live database. `material_returns.extra` had never existed, so the MRN
    -- upload could not write a row; the shortfall guards refused history that
    -- had already happened; and a transfer with no creator would not take its
    -- own lines.
    -- WinMax HS + SO + ST received - Consumption - ST sent - MRN. Every term
    -- had a home except the SO: the issue side was only ever derived from a
    -- spare REQUEST, which exists for 2026 and for nothing before it.
    -- A Reporting Manager whose address in the User Master has gone stale
    -- resolved to no row, so visible_engineer_names() was empty and the database
    -- returned no calls -- while the screen said "Team view - 15 engineers",
    -- because the CLIENT also matches on username. The name is the fallback.
    -- The master value lists could not be uploaded at all: their uniqueness is
    -- (name, value, stage, product) and the last two were EXPRESSIONS, which
    -- `on conflict` cannot infer. The eighth time this project met that wall.
    (46, 'master value lists: uploadable', 'masters keys the upsert can infer — stage_key + product_key and their index (0094)',
        (exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='masters' and column_name='stage_key')
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='masters' and column_name='product_key')
     and exists (select 1 from pg_indexes
                  where schemaname='public' and indexname='masters_name_value_keys_uniq'))),
    (45, 'product & party search', 'the Product & Party Search screen is on the roles that have Product Master (0093)',
        exists (select 1 from public.app_roles
                 where permissions ? 'mod:/lookup')),
    (44, 'manager scope: the name is the fallback', 'visible_engineer_names() finds the caller by name when the address does not (0092)',
        coalesce(pg_get_functiondef(to_regprocedure('public.visible_engineer_names()'))
                   ilike '%me_by_name%', false)),
    (43, 'hand stock: read indexes', 'the balance is DERIVED, and indexed for it — halves a per-engineer read (0091)',
        (select count(*) from pg_indexes where schemaname='public' and right(indexname, 7) = '_hs_idx') >= 8),
    (42, 'hand stock: the issue history', 'spare_issue_history + its arm, which does not re-count a 2026 request line (0090)',
        (to_regclass('public.spare_issue_history') is not null
     and exists (select 1 from pg_views where schemaname='public' and viewname='handstock_movements'
                  and definition ilike '%spare_issue_history%')
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='handstock_opening' and column_name='data'))),
    (41, 'spare imports: the historical files load', 'material_returns.extra, stock_transfers.source + created_by default, and the import exemptions (0089)',
        (exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='material_returns' and column_name='extra')
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='stock_transfers' and column_name='source')
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='stock_transfers'
                    and column_name='created_by' and column_default like '%auth.uid%')
     and coalesce(pg_get_functiondef(to_regprocedure('public.consumption_reconcile_guard()'))
                    ilike '%new.source_ref%', false))),
    (40, 'spare lines: a stub parent is allowed', 'srl_insert asks spare_line_parent_ok(), which can see the stub (0088). Restore: rbac.sql -- 0087/0088 moved there in v0.9.99 so a bundle replay stops reverting them, so Spare_1.sql no longer carries this',
        (to_regprocedure('public.spare_line_parent_ok(text)') is not null
     and exists (select 1 from pg_policies
                  where schemaname='public' and tablename='spare_request_lines'
                    and policyname='srl_insert' and with_check ilike '%spare_line_parent_ok%'))),
    (39, 'spare requests: keyed on the OR number', 'uid filled from the OR number, and a line finding its request by it (0085)',
        (coalesce(pg_get_functiondef(to_regprocedure('public.spare_requests_assign_or_no()'))
                    ilike '%new.uid :=%', false)
     and coalesce(pg_get_functiondef(to_regprocedure('public.spare_request_line_stub_parent()'))
                    ilike '%r.or_no = new.request_uid%', false))),
    (59, 'hand stock: a level says how much of it was IMPORTED', 'handstock_balance carries hist_net / on_hand_live, so the sheet era can be split out (0102)',
        exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'handstock_balance'
                   and column_name = 'on_hand_live')),
    (60, 'audit trail: record_audit is ARMED', 'the database-enforced before/after trail is back on -- 3 statement triggers (i/u/d) on each of the 10 quality tables (0225, reversing 0112). COUNTED, not merely present: a partly-armed table audits some writes and not others, which reads as covered. NO means a change to a quality record is not being photographed by the database, and audit_log alone cannot say what a row was before. Restore: data_integrity.sql',
        -- ON THE TEN TABLES IT NAMES, not every table: 0314 arms five more,
        -- and counting them all made this row read NO on a project with
        -- everything applied (row 240 counts those five).
        (select count(*) from pg_trigger
          where tgname in ('record_audit_i', 'record_audit_u', 'record_audit_d')
            and not tgisinternal
            and tgrelid in (select c.oid from pg_class c
                             where c.relnamespace = 'public'::regnamespace
                               and c.relname in ('field_calls', 'installation_calls', 'pm_calls', 'reports',
                                                 'spare_requests', 'spare_request_lines', 'spare_consumption',
                                                 'feedback', 'call_requests', 'pending_registrations'))) = 30),
    (173, 'calls: a CANCELLED call reads Cancelled, not Report pending', 'call_open_state() + call_open_state_t on the three call tables (0226). open_state''s final ELSE turned any status it did not recognise into "Report pending", so 19 calls whose status is "Canceled" sat in a queue of work somebody was chasing. TESTED BY VALUE, not by the trigger existing: the function is asked about a real cancelled status, because a trigger that is present and wrong reads as covered. NO means those calls are still mis-stated. Restore: call_requests.sql',
        (public.call_open_state('Canceled', now()) = 'Cancelled'
     and public.call_open_state('Cancelled', now()) = 'Cancelled'
     and public.call_open_state('Solved - Report Pending', now()) = 'Report pending'
     and public.call_open_state('Solved - Report Completed', now()) = 'Solved'
     and public.call_open_state('Unsolved', now()) = 'Unsolved'
     and public.call_open_state('', null) = 'Unattended'
     and (select count(*) from pg_trigger where tgname = 'call_open_state_t' and not tgisinternal) = 3)),
    (61, 'complaints: the wording gets the register''s own house style', 'suggest_complaint_text + alarm_value_for -- the alarm number in this product''s spelling, and the phrasings already in use (0107)',
        (to_regprocedure('public.suggest_complaint_text(text,text,integer)') is not null
     and to_regprocedure('public.alarm_value_for(text,integer)')             is not null)),
    (62, 'calls: a call can be CANCELLED', 'cancel_call / restore_call + the cancelled_at column and the Cancelled state (0108)',
        (to_regprocedure('public.cancel_call(text,text)')  is not null
     and to_regprocedure('public.restore_call(text)')      is not null
     and exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'field_calls' and column_name = 'cancelled_at')
     and coalesce((select pg_get_viewdef(to_regclass('public.call_state'), true) like '%Cancelled%'), false))),
    (63, 'calls: an open call can be CLOSED without a visit', 'close_call() -- for a call that ended for operational reasons, recorded as Solved like any other (0109)',
        to_regprocedure('public.close_call(text)') is not null),
    (64, 'logins: an admin can reset a forgotten password', 'admin_reset_password() + the password_resets log -- what the sign-in page now tells people to ask for (0110)',
        (to_regprocedure('public.admin_reset_password(text,text)') is not null
     and to_regclass('public.password_resets')                     is not null)),
    (65, 'DCCR: the register can be filtered by CALL status', 'field_call_review_summary carries open_state, so the rows and the stage counters agree (0111)',
        exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'field_call_review_summary'
                   and column_name = 'open_state')),
    (66, 'calls: who REGISTERED it is the database''s to say', 'zz_calls_stamp_creator overrides a caller-supplied created_by with auth.uid() -- the Hotline is the only role trained on the vigilance questions, so anyone else must be findable (0113)',
        (to_regprocedure('public.calls_stamp_creator()') is not null
     and exists (select 1 from pg_trigger
                  where tgrelid = to_regclass('public.field_calls')
                    and tgname = 'zz_calls_stamp_creator'))),
    (67, 'calls: the desk of record and the person at the keyboard', 'actual_created_by holds who typed the call in; created_by holds the Hotline desk it belongs to. The two disagreeing is the vigilance finding (0114 call_requests)',
        (exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'field_calls'
                    and column_name = 'actual_created_by')
     and to_regprocedure('public.default_registrant()') is not null)),
    (68, 'audit mode: the switch exists and every flip is kept', 'set_audit_mode() + audit_mode_changes -- admin-only, needs a reason, and the history outlives the audit_log retention window (0114 audit)',
        (to_regprocedure('public.set_audit_mode(boolean,text)') is not null
     and to_regclass('public.audit_mode_changes') is not null)),
    (75, 'visits: a visit date that could not have happened is refused', 'reports_visit_date_guard -- not in the future, not before the call''s complaint date, on visits ENTERED on the form (uid WEB-...). Imported history is exempt by design (0115). Restore: reports.sql',
        (to_regprocedure('public.reports_visit_date_guard()') is not null
     and exists (select 1 from pg_trigger
                  where tgrelid = to_regclass('public.reports')
                    and tgname = 'reports_visit_date_guard'))),
    (76, 'spares: approve a batch, and the RM queue', 'approve_spare_lines() + spare_pending_rm -- tick and approve, each line at the stage it is AT so nothing skips a review; the NSM role holds all three approvals (0116). Restore: Spare_1.sql',
        (to_regprocedure('public.approve_spare_lines(bigint[],text)') is not null
     and to_regclass('public.spare_pending_rm') is not null
     and coalesce((select permissions ? 'spare.approve_rm' from public.app_roles where role='nsm'), false))),
    (77, 'DCCR: the register answers "is this a frequent failure?"', 'frequent_failure(ucn) -- the PROCEDURE''s rule (0153), not 0117''s approximation of it: earlier calls on the same machine within the window, matched on the same complaint OR the SAME PART fitted, counted INCLUDING the call under review against the threshold. Window, threshold and whether the equipment path needs a matching complaint are editable in Admin Config; the defaults are the procedure''s (1 month, 2, on). NO means 0117 is still in force -- a six-month window that flags failures the procedure would not, a count that reads one short, and no same-part path at all. Restore: daily_review.sql',
        (to_regprocedure('public.frequent_failure(text)') is not null
     and to_regprocedure('public.frequent_failure_rule()') is not null
         -- The property, not the presence: the old shape must be GONE, or a
         -- stale caller keeps getting the old answer.
     and to_regprocedure('public.frequent_failure_history(text,integer)') is null)),
    (78, 'spares: reject and drop in bulk, and somebody can actually drop', 'decide_spare_lines() -- approve / reject / drop many at once, each at the stage it is AT, a reason required for the last two. AND the spare.drop permission 0036 never granted to any role (0118). Restore: Spare_1.sql',
        (to_regprocedure('public.decide_spare_lines(bigint[],text,text,text)') is not null
     and exists (select 1 from public.app_roles where permissions ? 'spare.drop'))),
    (79, 'DCCR: Review 2 in bulk, except inside the first year', 'bulk_set_review2() -- answers Review 2 for many calls at once and REFUSES any that failed under 366 days or whose age is unknown; those are reviewed one by one (0119). Restore: daily_review.sql',
        to_regprocedure('public.bulk_set_review2(text[],text,text,text,text)') is not null),
    (80, 'registers: a layout can be set for a ROLE', 'role_table_views + set_role_table_view() / my_table_view() -- columns, order, widths and grouping, per role (role '' = everyone). set_at is stamped by the database, so the reader''s own arrangement and the administrator''s are ranked by WHEN, not by who (0120). Restore: rbac.sql',
        (to_regclass('public.role_table_views') is not null
     and to_regprocedure('public.set_role_table_view(text,text,jsonb)') is not null
     and to_regprocedure('public.my_table_view(text)') is not null)),
    -- ---- POLICIES THAT A BUNDLE REPLAY QUIETLY REVERTS -------------------
    -- Each of these is created early (0001/0008) and REDEFINED later, in a
    -- different module. The bundles are replayed one at a time, so re-running
    -- the earlier one puts the older definition back -- no error, and the
    -- bundle reports success. `npm run check:bundles` lists them; these rows
    -- are what makes the drift VISIBLE on a live project.
    -- Proven, not theorised: every migration applied to one database, the
    -- bundle replayed on a copy, pg_policies diffed (2026-09-06). That is now
    -- `npm run check:replay`, and every bundle passes it -- each ends with a
    -- guarded mirror of whatever a later module narrows. These rows stay: they
    -- are how the same drift would be SEEN on the live project if it returned.
    (69, 'spares: who can SEE a spare request', 'sr_read is 0040''s -- scoped by can_view_all_calls() and the reporting tree. Replaying rbac.sql used to put 0035''s back; 0121 ends that bundle with this one, so it no longer does. Restore: Spare_1.sql',
        exists (select 1 from pg_policies
                 where schemaname='public' and tablename='spare_requests'
                   and policyname='sr_read' and qual ilike '%can_view_all_calls%')),
    (70, 'spares: who can UPDATE a spare request', 'sr_update is 0009''s -- is_spare_requester(), so acknowledging receipt works. Replaying rbac.sql used to put 0008''s back; 0121 ends that bundle with this one. Restore: Spare_1.sql',
        exists (select 1 from pg_policies
                 where schemaname='public' and tablename='spare_requests'
                   and policyname='sr_update' and qual ilike '%is_spare_requester%')),
    (71, 'spares: per-LINE approvals', 'srl_update is 0016''s -- the requester may touch their own lines, not only an approver. Replaying rbac.sql used to put 0008''s back; 0121 ends that bundle with this one. Restore: Spare_1.sql',
        exists (select 1 from pg_policies
                 where schemaname='public' and tablename='spare_request_lines'
                   and policyname='srl_update' and qual ilike '%is_spare_requester%')),
    (72, 'consumption: who can SEE it', 'cons_read is 0038''s -- the engineer, their manager''s tree, the office roles. Replaying rbac.sql used to put 0008/0035''s permission-only test back; 0121 ends that bundle with this one. Restore: HandStock_X.sql',
        exists (select 1 from pg_policies
                 where schemaname='public' and tablename='spare_consumption'
                   and policyname='cons_read' and qual ilike '%can_view_all_calls%')),
    (73, 'consumption: a RECONCILIATION line needs its own right', 'cons_write is 0059''s -- a Reconciliation row asks consumption.reconcile, not calls.report. Replaying rbac.sql used to put 0008''s back and amend/void lost its gate; 0121 ends that bundle with this one. Restore: HandStock_X.sql',
        exists (select 1 from pg_policies
                 where schemaname='public' and tablename='spare_consumption'
                   and policyname='cons_write' and with_check ilike '%Reconciliation%')),
    (81, 'spares: the engineer is told when the part is REFURBISHED', 'notify_spare_dispatched carries 0064''s refurbished line. `notifications` runs AFTER `handstock`, so 0054''s version had been overwriting it on every apply and the notice has never been sent. Restore: notifications.sql',
        coalesce((select pg_get_functiondef(p.oid) ilike '%refurb%'
                    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname='public' and p.proname='notify_spare_dispatched'), false)),
    (82, 'spare requests: the per-stage approval guard is 0016''s', 'spare_requests_stage_guard knows the receipt columns, courier / dispatch remarks and reject_reason. Replaying rbac.sql used to put 0008''s back, which refuses an engineer acknowledging receipt. Restore: rbac.sql',
        coalesce((select pg_get_functiondef(p.oid) ilike '%received_at%'
                    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname='public' and p.proname='spare_requests_stage_guard'), false)),
    (83, 'notifications: signing out clears them', 'clear_my_notifications() -- the bell empties in the DATABASE at sign-out, read and unread alike, so the next session starts clean on every device. Takes no arguments and filters on auth.uid(), and `authenticated` is not granted execute on it by PUBLIC (0123). Restore: notifications.sql',
        to_regprocedure('public.clear_my_notifications()') is not null),
    (84, 'DCCR: Review 2 answers itself the morning after', 'auto_answer_review2() -- a call logged today stays pending all day; from 9:15 am Asia/Kolkata the next morning its Review 2 is answered No. Never a first-year failure, never an unknown age, never an answer somebody already gave; recorded as "Auto (9:15 am)" so Review 3 can tell (0124). The scheduled run needs pg_cron -- see row 85. Restore: daily_review.sql',
        to_regprocedure('public.auto_answer_review2()') is not null),
    (85, 'DCCR: ...at a quarter past nine, not just when somebody opens it', 'the pg_cron job `auto-answer-review2`, 03:45 UTC = 09:15 Asia/Kolkata. WITHOUT IT the rule still applies -- the register runs the same function when it loads -- but only once somebody opens the Daily Call Review that day. Enable pg_cron (Dashboard -> Database -> Extensions) and re-run daily_review.sql',
        -- cron.job is READ THROUGH query_to_xml, not named directly: a plain
        -- reference is resolved when this statement is PLANNED, so on a project
        -- without pg_cron the whole report would fail with "relation cron.job
        -- does not exist" instead of reporting the one row as NO -- which is
        -- exactly the project that needs to be told.
        (case when to_regclass('cron.job') is null then false
              else coalesce((xpath('/row/c/text()', query_to_xml(
                     'select count(*) as c from cron.job where jobname = ''auto-answer-review2''',
                     false, true, '')))[1]::text::int > 0, false)
         end)),
    (86, 'calls: the UCN counter restarts every day, per call type', 'ucn_counters + next_ucn() reading Asia/Kolkata. It used to be ONE running sequence for the whole database (ucn_seq), so the date changed daily and the number behind it just kept climbing -- and the date itself rolled at 5:30 am, because next_ucn read UTC. Numbers already issued are untouched: a day is seeded past whatever it already carries (0125). Restore: call_requests.sql',
        (to_regclass('public.ucn_counters') is not null
     and to_regclass('public.ucn_seq') is null)),
    (87, 'calls: re-allocating one is its OWN permission', 'calls.allot -- "Re-allocate a call to another engineer", which now appears on Roles & Permissions and can be granted apart from calls.edit. Every role that had calls.edit was MERGED with it, so nobody lost anything. Enforced by zz_calls_allot_guard on all three call tables, not only by hiding the tick-boxes (0126). Restore: call_requests.sql',
        (exists (select 1 from public.app_roles where permissions ? 'calls.allot')
     and (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
           where t.tgname = 'zz_calls_allot_guard' and not t.tgisinternal) = 3)),
    (88, 'calls: editing one is FOUR rights, not one', 'calls.edit.complaint / .customer / .vigilance / .contact, with calls.edit as their PARENT -- so a role holding the whole right keeps everything and nothing changed on the day it ran. To narrow a manager, untick "Edit calls" and tick the sections they should have. Enforced by zz_calls_edit_section_guard on all three call tables (0127). Restore: call_requests.sql',
        (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
          where t.tgname = 'zz_calls_edit_section_guard' and not t.tgisinternal) = 3),
    (89, 'calls: a section right can actually reach the call', 'calls_update admits calls.allot and the four section rights, not only calls.edit / calls.report. WITHOUT THIS every finer right is decoration: the row does not match the policy, the update reports 0 rows, and nothing says why (0127). Restore: call_requests.sql',
        exists (select 1 from pg_policies
                 where schemaname='public' and tablename='field_calls'
                   and policyname='calls_update' and qual ilike '%calls.edit.vigilance%')),
    (90, 'calls: every change to a vigilance answer is kept', 'call_vigilance_changes -- Public Health Threat / Death / Serious Incident are Review 1, so each change after registration is written with who, when, and from what to what, in the same statement that makes it. No insert or update policy: the trigger is the only author (0127). Restore: call_requests.sql',
        (to_regclass('public.call_vigilance_changes') is not null
     and not exists (select 1 from pg_policies
                      where schemaname='public' and tablename='call_vigilance_changes'
                        and cmd in ('INSERT','UPDATE')))),
    (91, 'KPI: the workbook''s Field_INST tab, from the register', 'kpi_field_inst -- columns A-AB in the workbook''s own order and spelling. Cancelled calls are excluded entirely (the sheet counted them as Close); Close means Solved - Report Completed and nothing else; Call Attended On is the EARLIER of the first visit and the first spare request; Call Solved is the visit date of the entry that completed it. AC-AG are workbook formulas -- Phase 2 (0128). Restore: performance.sql',
        -- Looked up BY NAME, never `'public.kpi_field_inst'::regclass`: a cast
        -- is resolved when this statement is PLANNED, so on a project without
        -- the view the WHOLE report would fail with "relation does not exist"
        -- instead of reporting this one row as NO -- which is exactly the
        -- project that needs telling. (Same trap as cron.job in row 85.)
        (to_regclass('public.kpi_field_inst') is not null
     and coalesce((select array_to_string(c.reloptions, ',') like '%security_invoker=on%'
                     from pg_class c join pg_namespace n on n.oid = c.relnamespace
                    where n.nspname = 'public' and c.relname = 'kpi_field_inst'), false))),
    (92, 'products: one machine can be found by its serial WITHOUT a scan', 'products.serial_key -- a STORED lower(btrim(serial_number)) with its own index, so a client can match one machine by EQUALITY. It used to ask for serial_number ILIKE ''%serial%'': a 4-character pattern gives the trigram index no selectivity, so the planner scanned all ~21k machines and Supabase cancelled the statement -- "canceling statement due to statement timeout" on Pending Registrations. 0037''s expression index cannot be reached through PostgREST, which is why an index alone never fixed it (0129). Restore: masters.sql',
        (exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='products' and column_name='serial_key')
     and exists (select 1 from pg_indexes
                  where schemaname='public' and tablename='products' and indexname='products_serial_key_col_idx'))),
    (93, 'Objective: the Quality & Business Objectives register', 'quality_objectives -- the twelve objectives for the year with their targets, frequency, who is responsible and the month-by-month actual, on their own page. A month not measured is NULL, never 0 ("NA" on a quarterly objective is not zero). Every figure is TYPED today (source = manual); the column is there so the page can say which are automated as they are. Re-running the seed never overwrites one somebody typed. Also grants mod:/objective to every role holding mod:/kpi (0130). Restore: objective.sql',
        (to_regclass('public.quality_objectives') is not null
     and exists (select 1 from pg_policies
                  where schemaname='public' and tablename='quality_objectives' and policyname='qo_write'))),
    (94, 'KPI: the computed columns (Phase 2)', 'AC-AG by the workbook''s own formulas -- days counted from the LATER of complaint and registration and never negative, the band from the FINER of the two LOOKUPVALUES tables (61-90D, 91-180D, >180D, >1 yr ... >5 yrs), Failure Month off the REGISTRATION date. Plus Pending Days, which the workbook has no column for: the sheet computes 0 for a call nobody has been to, so every unattended call reads as attended and solved the same day. Open/Close is now Close for ANY Solved... status, report-pending included, per the sheet (0131). Restore: performance.sql',
        (to_regprocedure('public.kpi_days_band(integer)') is not null
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='kpi_field_inst'
                    and column_name = 'Pending Days'))),
    (95, 'Objective: the figures compute themselves, and can show their working', 'quality_objectives.calc_key + calc_params, recalc_quality_objectives() and objective_evidence(). Re-Calc is EXPLICIT -- never on a page load -- writes only the objectives that have a calc_key, only up to this month, and NEVER touches a typed figure. Each month is measured as at the END of that month, so a call closed since does not move an earlier figure. The evidence is the same query that produced the number, so counting it reproduces the fraction (0132). Restore: objective.sql',
        -- 0138 gave it a cut-off argument and 0139 took it away again: a cut-off
        -- is set per month, in one place, and Re-Calculate only reads them.
        (to_regprocedure('public.recalc_quality_objectives(integer)') is not null
     and to_regprocedure('public.objective_evidence(bigint,integer)') is not null
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='quality_objectives'
                    and column_name='calc_key'))),
    (96, 'Objective: a rate can be narrowed by SERIAL, not only product', 'failure_rate_12m takes an optional `serial` in calc_params -- how the Indian Extend is told from the rest ("Extend XT with serial numbers starting from INXT"), since no column says Indian. It narrows the FAILURES AND THE MACHINES they are counted against: narrowing only the failures would read LOWER than the truth, and a rate that flatters itself is the one nobody questions (0133). Restore: objective.sql',
        coalesce((select calc_params ? 'serial' from public.quality_objectives
                   where year = 2026 and calc_key in ('failure_rate_12m', 'dccr_failure_cohort')
                     and parameter ilike '%extend%' limit 1), false)),
    (97, 'Objective: the evidence lists the MACHINES, not just a count', 'objective_evidence returns the installed base one row per machine (role = machine), so the denominator can be COUNTED rather than taken on trust -- a denominator of 47 nobody can list is as good as none. The page puts the calls, the machines and the arithmetic on three tabs of one workbook, and Sheet 3 is counted from Sheets 1 and 2 so the file adds up to itself (0134). Restore: objective.sql',
        -- The word "machine" alone does NOT discriminate: 0133's version says
        -- "machines in the field" in its summary row. What is new in 0134 is
        -- the ROLE — machines come back as rows labelled 'machine'.
        coalesce((select pg_get_functiondef(p.oid) like '%''machine''::text%'
                    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.proname = 'objective_evidence'
                   limit 1), false)),
    (98, 'Objective: the installation base is a Product Master listing, and says what filtered it', 'objective_evidence returns each machine as its PRODUCT MASTER ROW -- warranty and contract with the rest -- so Sheet 2 reconciles line by line against that screen instead of merely resembling it, and a leading role=filter row names the product pattern and the serial pattern actually applied. Every product except Extend XT is filtered on the PRODUCT ALONE, and the file now says so in words rather than leaving it to be inferred (0135). Restore: objective.sql',
        -- Checked on the SIGNATURE, not on any word in the body: the return
        -- type gaining contract_type is the thing 0135 did, and no earlier
        -- version can accidentally satisfy it.
        coalesce((select pg_get_function_result(p.oid) like '%contract_type%'
                    and pg_get_functiondef(p.oid) like '%''filter''::text%'
                    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.proname = 'objective_evidence'
                   limit 1), false)),
    (99, 'Objective: a QUARTERLY objective is measured over its quarter, cumulatively', 'objective_period() reads the register''s own Monitoring Frequency: Monthly measures the month, "3 Months" measures the WHOLE QUARTER and reports it in the quarter''s last month only -- the other two are NA (NULL), and Re-Calc clears them on an objective it computes. Cumulative means POOLED, not averaged: one fraction over the three months, so a month with four calls does not weigh the same as a month with ninety (0136). Restore: objective.sql',
        (to_regprocedure('public.objective_period(bigint,integer)') is not null
     and to_regprocedure('public.objective_is_quarterly(text)') is not null)),
    (100, 'Objective: calls 8-10 count their OWN register, and 11 counts attended-in-days', 'calc_params.family names the register -- field / pm / installation -- so Preventive Maintenance Calls counts pm_calls and Installation call counts installation_calls, rather than all three reading the field register. Breakdown Calls (8), PM Calls (9) and Installation call (10) are one formula over three registers: calls registered in the period by REGISTRATION DATE, less those solved by its end. Problem Call attending within 3 days (11) is attended_within_days, the attended date being the EARLIER of first visit and first spare request, boundary inclusive. b.Customer feedback (12) stays TYPED -- its logic has not been given (0136). Restore: objective.sql',
        -- Checked on the THREE NAMED objectives, not on a count: a count is
        -- satisfied by any three rows, and a test fixture or an administrator's
        -- own objective would answer for the ones this is about.
        (to_regprocedure('public.objective_call_table(jsonb)') is not null
     and coalesce((select count(*) = 3 from public.quality_objectives o
                    join (values ('breakdown calls', 'field'),
                                 ('preventive maintenance calls', 'pm'),
                                 ('installation call', 'installation')) v(param, fam)
                      on lower(btrim(o.parameter)) = v.param
                   where o.year = 2026 and o.calc_key = 'open_rate_monthly'
                     and o.calc_params->>'family' = v.fam), false)
     and coalesce((select count(*) = 1 from public.quality_objectives
                    where year = 2026 and calc_key = 'attended_within_days'
                      and lower(btrim(parameter)) = 'problem call attending within 3 days'), false))),
    (101, 'Objective: the evidence states its ASSUMPTIONS and its HARD STOPS', 'objective_notes() returns them as rows for the Calculation sheet, told apart on purpose: an ASSUMPTION is a choice that could have gone another way and an administrator can change it (which register, which product pattern, which date the clock runs from); a HARD STOP is what the number MEANS and will not bend (cancelled calls never counted, the cutoff never later than today, no calls means no rate rather than 0%). Derived from the objective''s own definition, so it cannot go on describing a register the objective no longer reads (0136). Restore: objective.sql',
        (to_regprocedure('public.objective_notes(bigint,integer)') is not null
     and coalesce((select pg_get_functiondef(p.oid) like '%HARD STOP%'
                     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'objective_notes'
                    limit 1), false))),
    (102, 'Objective: the "solved by" cut-off is settable, and separate from the registration window', 'objective_period() now returns solve_cutoff alongside period_start/period_end. The WINDOW decides which calls are counted and does not move; the CUT-OFF decides whether each was closed, and calc_params can set it as cutoff_days (a grace after the period, for reports written up late) or cutoff_date (one fixed day, for reporting as at a stated date). Nothing set = the period end, exactly as before. ALWAYS capped at today: a future cut-off would count a period the record cannot yet know about, and can only ever move a call from open to closed -- it would flatter the figure (0137). Restore: objective.sql',
        coalesce((select pg_get_function_result(p.oid) like '%solve_cutoff%'
                    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.proname = 'objective_period'
                   limit 1), false)),
    (103, 'Objective: the evidence carries the ACTUAL closure date and names what the cut-off excluded', 'objective_evidence returns closure_date (the VISIT that solved the call -- the Call Solved Date rule) and closure_recorded_on (when that report was ENTERED, which is what the cut-off tests), plus after_cutoff spelling out that a call was solved after the cut-off and is therefore counted as OPEN. Both dates are carried because they disagree -- a visit late in a period written up after it -- and "still open" and "solved, but later" are different facts that the file must not make look the same (0137). Restore: objective.sql',
        coalesce((select pg_get_function_result(p.oid) like '%after_cutoff%'
                     and pg_get_function_result(p.oid) like '%closure_date%'
                    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.proname = 'objective_evidence'
                   limit 1), false)),
    (104, 'Objective: a call closes on the VISIT DATE, not the date the report was typed up', 'open_rate_monthly tests coalesce(reports.visit_at, reports.updated_at) against the cut-off. A visit on 30 May entered on 3 June is CLOSED in May -- the user''s decision after 0137 put both dates on the sheet. The fallback to the entry date where a solving report carries NO visit date is deliberate and stated in the evidence: treating a blank as "never solved" would move a closed call into the open column for a missing keystroke, making the figure worse for a data-entry lapse (0138). Both are India dates (0423, D-168). Restore: objective.sql',
        coalesce((select pg_get_functiondef(p.oid) like '%coalesce((r.visit_at at time zone ''Asia/Kolkata'')::date, (r.updated_at at time zone ''Asia/Kolkata'')::date) <= $4%'
                    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.proname = 'objective_value'
                   limit 1), false)),
    (105, 'Objective: a cut-off date PER MONTH, and Re-Calculate only reads them', 'objective_cutoffs holds one row per month per year, SHARED by every objective -- the cut-off is a property of the reporting round, not of any one measure. Setting September''s never touches January''s, so a figure already reported cannot be re-based by a later round (which is exactly what 0138''s year-wide date did). A month with no row measures to the end of its own period, the Default EMONTH; a quarterly objective takes its quarter-end month''s date. recalc_quality_objectives is back to ONE argument -- it READS the cut-offs and does not set one, because two ways to set a thing is how a figure ends up disagreeing with the setting behind it (0139). Restore: objective.sql',
        (to_regclass('public.objective_cutoffs') is not null
     and to_regprocedure('public.set_objective_cutoff(integer,integer,date)') is not null
     and to_regprocedure('public.recalc_quality_objectives(integer)') is not null
     and to_regprocedure('public.recalc_quality_objectives(integer,date)') is null)),
    (106, 'Objective: an ADMIN can lock the cut-off, and the lock holds at the table', 'objective_cutoff_locked() / set_objective_cutoff_lock() in app_settings, the same shape as Audit Mode (0114), plus a TRIGGER on quality_objectives -- because a lock the definition screen''s JSON box walks around is decoration. Locked, nobody but an administrator can change cutoff_date or cutoff_days, through Re-Calculate or by editing the row. OFF by default. An administrator is NOT blocked: the lock exists to stop whoever else holds config.manage re-basing the figure, and locking the admin out of their own switch only teaches them to leave it off (0138). Restore: objective.sql',
        -- The lock has ONE door: objective_cutoffs carries a read policy and NO
        -- write policy, so set_objective_cutoff() is the only way in. The
        -- trigger still guards the older per-objective cutoff_date/cutoff_days.
        (to_regprocedure('public.objective_cutoff_locked()') is not null
     and to_regprocedure('public.set_objective_cutoff_lock(boolean)') is not null
     and exists (select 1 from pg_trigger
                  where tgrelid = to_regclass('public.quality_objectives')
                    and tgname = 'zz_quality_objectives_cutoff_guard')
     and not exists (select 1 from pg_policies
                      where schemaname = 'public' and tablename = 'objective_cutoffs' and permissive = 'PERMISSIVE'
                        and cmd <> 'SELECT'))),
    (107, 'Objective: the Installation Base carries the WHOLE Product Master row', 'objective_evidence returns `details` jsonb on a machine row -- everything the Product Master upload kept in products.extra under the SPREADSHEET''S OWN HEADINGS (Item Details Long, Item Details, Sold Through, State, City, Address, Item Code, PO No., PO Date). Nine of the sixteen columns Failure Analysis needs have no column anywhere; the importer is declared extraInto:extra and keeps them. ONE jsonb rather than nine typed columns, so the next field wanted is a line on the page and not another drop-and-recreate of a function four files define (0140). Restore: objective.sql',
        coalesce((select pg_get_function_result(p.oid) like '%details%'
                    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.proname = 'objective_evidence'
                   limit 1), false)),
    (108, 'Reliability template: the "Merge WRR" sheet, filled from the register', 'reliability_wrr(product) returns the fourteen columns of the reliability workbook''s Merge WRR sheet -- ONE ROW PER VISIT, because a call attended three times is three services in a reliability study. Failure fields come from the DCCR, whose columns ARE the template''s headings (any_potential_effect, spare_category, root_cause_keyword). PM calls are excluded: the sheet carries its own "Date of last preventive maintenance" column, which would be meaningless if a PM were a service row. Cancelled calls never appear (0141). Restore: objective.sql',
        to_regprocedure('public.reliability_wrr(text)') is not null),
    (109, 'Reports: the spare consumption report', 'consumption_report -- one row per spare booked, with its call and that call''s LATEST visit around it. The first sixteen columns are the user''s own sheet in its own order (mandatory on the screen); the rest of spare_consumption and the call fields follow, off by default. `part` is "CODE|Description" in the table and two columns on the sheet, so the view splits it ONCE. The two visit dates disagree on purpose -- entry is when the register was told, visit is when the engineer was there. security_invoker, so a reader sees only the calls their role allows (0142). Restore: performance.sql',
        (to_regclass('public.consumption_report') is not null
     and coalesce((select array_to_string(reloptions, ',') like '%security_invoker=on%'
                     from pg_class where relname = 'consumption_report'
                       and relnamespace = 'public'::regnamespace), false)
     and coalesce((select column_name = 'UC Number' from information_schema.columns
                    where table_schema = 'public' and table_name = 'consumption_report'
                      and ordinal_position = 1), false))),
    (110, 'Tracker: the shared activity list', 'tracker_items + tracker_list -- the in-app backlog. mod:/tracker grants the page AND the right to add and edit, because "all who have access should be able add, edit" is the whole access model; DELETING an item is tracker.delete, its own tick since findings 63-67, copied to every role that held the page (0296, 0298). Granted to ADMIN only on apply; anyone else is added by hand on Roles & Permissions, because "a few other" is a choice and not a default. created_by/updated_by are stamped by a TRIGGER, and an edit cannot rewrite who raised it. Nothing is auto-deleted: Done and Dropped stay on the list and the page hides them (0143). Restore: tracker.sql',
        (to_regclass('public.tracker_items') is not null
     and exists (select 1 from pg_policies
                  where schemaname='public' and tablename='tracker_items' and policyname='tracker_delete'
                  and coalesce(qual, '') like '%tracker.delete%')
        -- BY NAME, not `'public.tracker_items'::regclass` -- that cast resolves
        -- at PLAN time and takes the WHOLE report down on a project without the
        -- table. Third time this trap has come up; it is always the same shape.
     and exists (select 1 from pg_trigger tg
                  join pg_class c on c.oid = tg.tgrelid
                  join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public' and c.relname = 'tracker_items'
                   and tg.tgname = 'zz_tracker_items_stamp')
     and coalesce((select array_to_string(reloptions, ',') like '%security_invoker=on%'
                     from pg_class where relname = 'tracker_list'
                       and relnamespace = 'public'::regnamespace), false))),
    (111, 'RBAC: the Technical Support role', 'app_roles carries `technical_support` with EVERY module key the admin role holds, plus `data.view_all` so the call pages are not empty and `admin.view` for the administration screens read-only (0145). THIS ROW TESTS WHAT THE BUNDLE PROVIDES, and no longer tests that the role holds nothing that writes -- which it did, and which made it LIE. An administrator ticked `review.edit` on this role deliberately (2026-09-13) and chose to keep it; the row then read NO on a project where rbac.sql was fully applied, and sent somebody to re-run a bundle that cannot fix it, because 0145 MERGES and never removes. A row that answers NO when nothing is missing is worse than no row -- it teaches the reader that a NO here may mean nothing. What makes the role read-only is still what it does NOT hold, and that is now a QUESTION rather than a verdict: run _zoho_diag.sql, which reports the write actions on this role and on Zoho Migration and says plainly that a grant is somebody''s decision to review, not a bundle to run. NO here means the role is absent or the bundle has not been applied. Restore: rbac.sql',
        (to_regclass('public.app_roles') is not null
     and exists (select 1 from public.app_roles r where r.role = 'technical_support'
                  and r.permissions ? 'data.view_all' and r.permissions ? 'admin.view'
                  and r.permissions ? 'mod:/roles'))),
    (112, 'Reports: Not Consumed Against this Call', 'unused_spare_report -- spare lines DISPATCHED or RECEIVED against a call and not fully accounted for in that call''s consumption: NOT USED where none of the part was booked, SHORT where less was booked than was sent. Aggregated per call and part rather than per line, so a part sent twice and booked once is not two false findings. Refused and dropped lines are EXCLUDED: nothing arrived, so nothing could be fitted, and flagging them would send somebody to look for a part that was never in the van. Matched on the part CODE, because both sides store CODE|Description and the description drifts -- matching the whole string reports a part as unused when somebody re-typed its name. A voided consumption still counts as booked (0049 keeps the row). security_invoker, so a reader sees only the calls their role allows (0147). Restore: performance.sql',
        (to_regclass('public.unused_spare_report') is not null
     and coalesce((select array_to_string(reloptions, ',') like '%security_invoker=on%'
                     from pg_class where relname = 'unused_spare_report'
                       and relnamespace = 'public'::regnamespace), false))),
    (113, 'Spare Insights, and the Part Master that feeds it', 'spare_insights(date,date) -- consumption over a window, five ways: the biggest consumers, the cover fitted under, the products, the consumable/spare split and the shape by month. SECURITY INVOKER, so a reader sees only the consumption their role allows; a definer would hand an engineer the whole company''s figures through a dashboard. Voided lines are excluded (a corrected entry is not consumption) and both ends of the window are inclusive. Plus the Item Master''s own fields on `parts` -- category (Spare/Consumable/Product/Labour, blank on 86% of that file and reported as Unclassified rather than guessed), product family, purchase cost, and the superseded system''s stamps as source_* (0148/0149). Restore: performance.sql',
        (to_regprocedure('public.spare_insights(date,date)') is not null
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='parts' and column_name='category')
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='parts' and column_name='purchase_cost')
        -- NOT a definer: that is the property, not the presence of the function.
     and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname='public' and p.proname='spare_insights' and p.prosecdef))),
    (114, 'RBAC: the stored roles carry every page', 'A new page is INVISIBLE until a role holds its key: DEFAULT_PERMS in the app is only a fallback for a role whose app_roles row is EMPTY, and every role here has a populated row. So adding a module in code grants it to nobody -- the nav asks can(''mod:/x''), the stored list lacks it, and the page never appears, with no error. 0151 catches the stored rows up: Spare Insights to every role that already holds consumption.view (derived, so an administrator''s own tuning decides it), and PM Bulk Upload + Software Validation to admin and technical_support -- the latter because "every module key the admin holds" is what that role IS, and a new admin page skipping it would break that silently. Restore: rbac.sql',
        (to_regclass('public.app_roles') is null
      or (exists (select 1 from public.app_roles where role = 'admin'
                   and permissions ?& array['mod:/spare-insights','mod:/pm-bulk-upload','mod:/software-validation'])
         -- The property, not the presence: Technical Support must still hold
         -- every module key the admin does.
     and not exists (
           select 1 from public.app_roles a, lateral jsonb_array_elements_text(a.permissions) m(v)
            where a.role = 'admin' and m.v like 'mod:%'
              and not exists (select 1 from public.app_roles ts
                               where ts.role = 'technical_support' and ts.permissions ? m.v))))),
    (115, 'Part category: free text, so a bulk upload cannot be refused over it', 'A CHECK on parts.category can ABORT AN IMPORT PART-WRITTEN -- it did, on the Item Master: 173 rows written, then "violates check constraint parts_category_check" and a half-updated table. 0148 named the right four words but put them in the wrong place. 0152 drops the constraint and replaces it with nothing: a word the vocabulary does not know now lands in the data and shows in Spare Insights as its own bar, which is how somebody notices it, rather than the row never arriving. Blank still means "nobody has said" and still reads as Unclassified. NO means the constraint is still there and a non-standard category will stop the next Part Master upload. Restore: performance.sql',
        (to_regclass('public.parts') is null
      or not exists (select 1 from pg_constraint where conname = 'parts_category_check'))),
    (116, 'RM Approval sees the REQUEST, not just the part', 'spare_pending_rm carries the complaint as well as the call, customer, product, SERIAL, cover, request type and date (0154). "Is this part plausible for this fault?" is most of what an approver decides, and the queue could not answer it. NO means the complaint column reads blank on that screen; everything else on it was already in the view and needed no SQL. The view is DROPPED and rebuilt rather than replaced, because create-or-replace can only append columns and 0116''s narrower definition has to stay replayable after this -- and security_invoker is re-asserted, or every signed-in user reads every engineer''s requests. Restore: Spare_1.sql',
        (to_regclass('public.spare_pending_rm') is null
      or (exists (select 1 from information_schema.columns
                   where table_schema='public' and table_name='spare_pending_rm' and column_name='complaint')
          -- The property, not the presence: a view over RLS tables without this
          -- reads as its OWNER, silently.
     and coalesce((select 'security_invoker=on' = any(reloptions) from pg_class
                    where relname = 'spare_pending_rm'
                      and relnamespace = 'public'::regnamespace), false)))),
    (117, 'Zoho Migration: read-only, and free to diverge', 'zoho_migration exists and holds NO WRITE ACTION (0155 seeds it, 0180 keeps it honest). A CLONE SEEDS A ROLE ONCE AND IS NOT A STANDING MIRROR (the user''s rule, 2026-09-13, and it applies to all cloning here) -- so this row NO LONGER TESTS THAT THE TWO MATCH. It used to, and that was wrong twice over: two roles kept identical forever are one role with two names, and the point of a separate role is that it CAN diverge -- narrowed as the migration proceeds, revoked when it ends, without touching the support login. Divergence is the expected state, not drift. What is left is the property that actually defines the role: it holds none of the actions a write policy names, so a refusal is Postgres''s and not the browser''s. THIS ROW EARNED ITS KEEP: it reported NO on the live project and the cause was real. `review.edit` grants ALL commands on call_reviews, and a user on the role answered Review 2 with Risk to Patient = Yes, fired the 0167 trigger and raised FFR - 001/26 in their own name -- a record 0166 means can never be deleted. It arrived by the old merge: an administrator ticked review.edit on TECHNICAL SUPPORT deliberately (it stays there, the user''s decision) and every run of rbac.sql copied it across. NO means the role is absent, or holds a write action -- check WHICH with _zoho_diag.sql before changing a permission, since one of those is somebody''s decision and the other is a leak. Restore: rbac.sql',
        (to_regclass('public.app_roles') is null
      or (exists (select 1 from public.app_roles where role = 'zoho_migration')
          -- The property that defines the role. NOT that it mirrors its source.
     and not exists (
           select 1 from public.app_roles zm, lateral jsonb_array_elements_text(zm.permissions) m(v)
            where zm.role = 'zoho_migration'
              and m.v in ('calls.edit','masters.edit','users.manage','rbac.manage','spare.dispatch',
                          'review.edit','cover.edit','consumption.reconcile'))))),
    (118, 'Super admin: mmdev74@gmail.com is revoked', 'Asked for 2026-09-09. SUPER ADMIN IS THREE PLACES and all three had to change, or the account keeps real access: `app_super_admins` (what is_super_admin() reads, so what POSTGRES allows), SUPER_ADMINS in src/lib/auth.tsx (what the BROWSER offers -- leave it and the screens hand them every button while the database refuses each one, which reads as the app being broken rather than as access withdrawn), and profiles.role, since is_admin() is role=''admin'' OR the super-admin row -- dropping only the row can leave an ordinary Admin standing. 0156 does the first and third; the second shipped in the same change and `npm run check:ui` compares the two lists. Downgraded to `engineer`, the least this codebase can express -- there is no "no access" ROLE; locking the account out entirely is deactivating the User Master row, deliberately NOT assumed. NO means they are still a super admin or still an Admin. Restore: rbac.sql',
        (to_regclass('public.app_super_admins') is null
      or (not exists (select 1 from public.app_super_admins where lower(email) = 'mmdev74@gmail.com')
     and not exists (select 1 from public.profiles
                      where lower(email) = 'mmdev74@gmail.com' and lower(coalesce(role,'')) = 'admin')))),
    (119, 'Tracker: the points open at the end of 2026-09-09 are on the list', 'The six items 0157 seeds -- assign the Zoho Migration role, un-park the auto-apply pipeline, Indoor Service Phase 1, the condemn/salvage decision, the optional party tidy-up, and the unlabelled error in the spare_bulk_approval suite. Checked by TITLE, which is also how the seed decides whether to add: the file is additive and idempotent, so it never re-adds one and never closes one. This row exists because a SEED had no way of being told apart from a bundle that was never run -- every other row here tests an object, and rows are not objects. It reads yes once ANY status: an item somebody has since marked Done or Dropped still counts as on the list, since closing it is the point. NO means tracker.sql has not been run since v0.9.181. Restore: tracker.sql',
        -- tracker_items is READ THROUGH query_to_xml for the same reason
        -- cron.job is on row 85: a plain reference is resolved when this
        -- statement is PLANNED, so a project that has never run tracker.sql
        -- would fail the WHOLE report rather than report this one row as NO --
        -- and that is precisely the project the row is for.
        (case when to_regclass('public.tracker_items') is null then false
              else coalesce((xpath('/row/c/text()', query_to_xml(
                     $q$select count(*) as c from public.tracker_items where title in (
                          'Assign the Zoho Migration role to a login',
                          'Un-park the auto-apply pipeline (one character)',
                          'Indoor Service: Phase 2 (the call loop) and Phase 3 (QC criteria)',
                          'DECISION: who may condemn a unit, and where a salvaged part goes',
                          'Party spellings: run the tidy-up, or leave it',
                          'The spare_bulk_approval suite emits an unlabelled error')$q$,
                     false, true, '')))[1]::text::int = 6, false)
         end)),
    (120, 'Indoor Service: the workshop register', 'indoor_jobs + indoor_job_accessories + indoor_job_parts + indoor_job_checks, and the guard that makes the rights real (0158, procedure 4.5). TWO AXES: `kind` says whose property the unit is, which turns the custody duties of 7.5.10 on or off; `activity` says what is being done to it. The call is OPTIONAL -- a DEMO unit has no call -- which is why this is a register in its own right rather than a stage a call can be in. This row tests the PROPERTY, not the presence: it fails if indoor_job_list has lost security_invoker (a workshop register reading as its owner hands every signed-in user every job), if the guard trigger is missing (indoor.qc, indoor.dispatch and indoor.condemn would become hidden buttons rather than rights), or if the decontamination gate on harvested parts is gone. NO means the page will be empty or absent. Restore: indoor.sql',
        (to_regclass('public.indoor_jobs') is not null
     and to_regprocedure('public.next_indoor_job_no()') is not null
     and exists (select 1 from pg_policies
                  where schemaname='public' and tablename='indoor_jobs' and policyname='indoor_read')
        -- The two triggers are what turn the separated rights into rights. A
        -- register with the tables and neither guard looks identical on screen.
     and exists (select 1 from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
                  join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname='public' and c.relname='indoor_jobs'
                   and tg.tgname='zz_indoor_jobs_guard')
     and exists (select 1 from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
                  join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname='public' and c.relname='indoor_job_parts'
                   and tg.tgname='zz_indoor_job_parts_guard')
     and coalesce((select array_to_string(reloptions, ',') like '%security_invoker=on%'
                     from pg_class where relname = 'indoor_job_list'
                       and relnamespace = 'public'::regnamespace), false))),
    (121, 'KPI export: the date range narrows the calls FIRST', 'kpi_field_inst looks up reports and spare_requests through LATERAL joins keyed on the call in hand, instead of pre-aggregating the WHOLE of both tables into CTEs the caller''s date range could not reach (0159). It matters far more than it sounds: under RLS, reading `reports` re-runs the call-visibility stack -- reports_read carries an EXISTS over the `calls` VIEW, which is itself three RLS-protected tables -- so scanning every visit row ran that nest per row. Measured on a register of 24,000 calls / 55,000 visits, one month of the export: 27,273 ms as a signed-in Hotline engineer, 618 ms after. As SUPERUSER it was 160 ms either way, which is why nothing caught it -- every check runs as the owner unless somebody signs in. This row tests for the lateral shape AND re-asserts security_invoker, which create-or-replace drops. NO means the export still times out for anyone who is not an administrator. Restore: performance.sql',
        (to_regclass('public.kpi_field_inst') is not null
     and coalesce((select definition ilike '%lateral%' from pg_views
                    where schemaname='public' and viewname='kpi_field_inst'), false)
     and coalesce((select array_to_string(reloptions, ',') like '%security_invoker=on%'
                     from pg_class where relname = 'kpi_field_inst'
                       and relnamespace = 'public'::regnamespace), false)
     and to_regclass('public.spare_requests_ucn_idx') is not null)),
    (122, 'Cascades read the party list from the PRODUCT register', 'product_party_names -- distinct party_name from `products`, with the machine count, in ONE request (0160). Every Party->Product->Serial picker reads it: the Party Master is a list somebody maintains, the product register is the record of what EXISTS, and a party with no machines cannot answer "whose machine is this?" -- picking one returned an empty product list with nothing on screen to say why. It also closes the case-mismatch class, since the name you pick now comes from the same column the machines are looked up by. Installation calls are the one exception and fall back to the Party Master and free text, because an installation reaches a customer who has no machine yet. Tests security_invoker as well: without it the view reads as its owner. NO means the pickers fall back to the Party Master -- they still work, they just offer parties that cannot cascade. Restore: performance.sql',
        (to_regclass('public.product_party_names') is not null
     and coalesce((select array_to_string(reloptions, ',') like '%security_invoker=on%'
                     from pg_class where relname = 'product_party_names'
                       and relnamespace = 'public'::regnamespace), false))),
    (74, 'masters: write rights are PER LIST', '0067 replaced the blanket masters_write with per-list insert/update/delete. 0008 recreates it through execute format(), so replaying rbac.sql used to bring it back -- and policies are OR''d, so masters.edit wrote every list again. 0121 drops it at the end of rbac.sql now. Restore: masters.sql',
        not exists (select 1 from pg_policies
                     where schemaname='public' and tablename='masters' and policyname='masters_write')),
    (56, 'calls: row-level security actually applies', 'the `calls` view reads as the READER, not its owner (0105) -- without it every user sees every call',
        coalesce((select array_to_string(reloptions, ',') like '%security_invoker=on%'
                    from pg_class where oid = to_regclass('public.calls')), false)),
    (57, 'cover views: row-level security actually applies', 'warranty_sale_details / contract_details read as the reader (0106)',
        not exists (
          select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'v'
             and c.relname in ('warranty_sale_details', 'contract_details')
             and coalesce(array_to_string(c.reloptions, ',') not like '%security_invoker=on%', true))),
    (58, 'call registration: the complaint suggests itself', 'suggest_standard_complaint() + the offered/accepted log (0104)',
        (to_regprocedure('public.suggest_standard_complaint(text,text,int)') is not null
     and to_regclass('public.complaint_suggestions') is not null)),
    (47, 'performance: JIT is OFF', 'the Hand Stock timeout -- 3.7s COMPILING a query that runs in 174ms (0099)',
        exists (select 1 from pg_db_role_setting s
                  join pg_database d on d.oid = s.setdatabase
                 where d.datname = current_database()
                   and 'jit=off' = any(s.setconfig))),
    (48, 'performance: the product list', 'product_register_names -- the dropdown on Product & Party Search (0098)',
        to_regclass('public.product_register_names') is not null),
    (49, 'performance: the KPIs', 'spare_usage / spare_usage_rollup / failure_rate_by_product / failure_modes_by_product (0101)',
        (to_regclass('public.spare_usage')                is not null
     and to_regclass('public.spare_usage_rollup')         is not null
     and to_regclass('public.failure_rate_by_product')    is not null
     and to_regclass('public.failure_modes_by_product')   is not null)),
    (50, 'call_requests: REQID follows the data', 'resync_call_req_seq(), and the trigger that keeps the counter ahead of an imported REQID (0097)',
        (to_regprocedure('public.resync_call_req_seq()') is not null
     and coalesce(pg_get_functiondef(to_regprocedure('public.call_requests_biu()'))
                    ilike '%pg_sequence_last_value%', false))),
    (51, 'call_requests: the counter is ahead of the register', 'the next REQID is above every REQID on record -- no second R1 (0097)',
        coalesce(
          (select coalesce(pg_sequence_last_value(to_regclass('public.call_req_seq')), 0)
                  >= coalesce(max(case when reqid ~ '^R[0-9]{1,15}$'
                                       then substring(reqid from 2)::bigint end), 0)
             from public.call_requests), true)),
    (52, 'handstock: a period can be CLOSED', 'handstock_period + handstock_cutoff() on every arm + close_handstock_period() (0096)',
        (to_regclass('public.handstock_period')                     is not null
     and to_regprocedure('public.handstock_cutoff()')               is not null
     and to_regprocedure('public.close_handstock_period(date)')     is not null
     and exists (select 1 from pg_views where schemaname='public' and viewname='handstock_movements'
                  and definition ilike '%handstock_cutoff%'))),
    (53, 'handstock: policies are InitPlans, not per-row', 'hso_write asks has_perm ONCE per query, not once per row (0095)',
        exists (select 1 from pg_policies
                 where schemaname='public' and tablename='handstock_opening'
                   and policyname='hso_write' and qual ilike '%( SELECT%')),
    (54, 'spare requests: the engineer can be corrected', 'reassign_spare_request() + its log + the guard that refuses it after dispatch (0100)',
        (to_regclass('public.spare_request_engineer_log')                        is not null
     and to_regprocedure('public.reassign_spare_request(text,text,text,text)')   is not null
     and exists (select 1 from pg_trigger
                  where tgrelid = to_regclass('public.spare_requests')
                    and tgname = 'spare_request_engineer_guard'))),
    (55, 'handstock: opening stock is ENGINEERS only', 'no opening balance is held under a name that is not an active user (_handstock_opening_engineers.sql)',
        (to_regclass('public.handstock_opening') is null
      or not exists (
           select 1 from public.handstock_opening o
            where not exists (select 1 from public.user_directory u
                               where u.validity and lower(btrim(u.name)) = o.engineer_key)))),
    (32, 'handstock: historical consumption', 'spare_consumption_history + its arm -- the pre-2026 record, uncapped (0075)',
        (to_regclass('public.spare_consumption_history') is not null
     and exists (select 1 from pg_views where schemaname='public' and viewname='handstock_movements'
                  and definition ilike '%spare_consumption_history%'))),
    (139, 'Customer Feedback: one per call, so a re-load corrects it', 'feedback.ucn_key + feedback_ucn_key_uniq (0186). The user: "Feedback has KEY - Simply use it." They were right and the export proves it -- v2Feedback has 24,749 rows and 24,748 DISTINCT UC Numbers with ZERO repeats. One feedback per call is what the register always was; nothing enforced it, and the upload''s own note admitted "No natural key, so a re-run ADDS rows". THE INDEX IS TOTAL, NOT PARTIAL, and the first version of the file got that wrong: `where ucn_key <> ''` looks like the careful thing and check:upserts refused it -- NO INFERABLE UNIQUE INDEX -- because a partial index is no more inferable than an expression one. A blank UCN keys off ITS OWN ROW (row-<id>) instead, so it is unique by construction, the index covers every row, and no feedback is deleted to tidy an index. FILED IN data_integrity, not base: base creates the table in 0001 but REFUSES to run once RBAC is in, so a migration there would never reach a live project. NO means loading the export twice duplicates the register. Restore: data_integrity.sql',
        -- BY SHAPE, NOT BY NAME, and 0188 is why. The first version of this
        -- row looked for `feedback_ucn_key_uniq` and checked its definition
        -- for a WHERE -- right about the predicate, and blind to an index
        -- under any other name. PostgREST does not read names either: it
        -- needs SOME unique index on (ucn_key) that is neither partial nor an
        -- expression. Ask what it asks.
        (to_regclass('public.feedback') is null
         or exists (select 1 from pg_index i
                     where i.indrelid = to_regclass('public.feedback')
                       and i.indisunique and i.indpred is null and i.indexprs is null
                       and pg_get_indexdef(i.indexrelid) ilike '%(ucn_key)%'))),
    (138, 'Additional Entry Details: keyed on the machine, not the serial', 'product_additional_entries is keyed on the MODEL AND THE SERIAL, and carries `extra` (0185). Reported from use as "nothing loadable, every row is missing serial number" when loading the AppSheet AdditionalEntryDetails export -- which read as the FILE being wrong. The missing serial was an alias gap (the export says "Product Serial Number"), and fixing it exposed the real fault underneath. MEASURED, not read off the SQL: that file has 2,263 rows and 1,920 distinct serials, and 298 SERIALS BELONG TO MORE THAN ONE PRODUCT -- serial 15 is an ANAVENT and an ORION, serial 239 is four machines -- so 640 rows would have collapsed to 298 and THREE HUNDRED AND FORTY-TWO MACHINES would have vanished on a load reporting success. This project already wrote the rule down in src/lib/machine.ts: a machine is its MODEL plus its SERIAL, never the serial alone, recorded there with the incident where an ORION-G 201 request was offered an open call for VEGA 201. 0077 keyed this table on serial_key alone, contradicting it. A GENERATED STORED column so the index is a plain btree, not an expression one check:upserts refuses. The table also gained `extra`: the export has 24 columns and this table names nine, so the other seventeen -- AE Number, PM VISITS, ACCESSORIES INCLUDED?, Already Sold TO -- were being dropped, alone among the importers here. NO means the serial-only key is still in force and loading that export loses machines quietly. Restore: sales_contracts.sql',
        (exists (select 1 from pg_indexes where schemaname='public'
                  and indexname='product_additional_entries_machine_key_uniq')
     and not exists (select 1 from pg_indexes where schemaname='public'
                      and indexname='product_additional_entries_serial_key_uniq')
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='product_additional_entries'
                    and column_name='extra'))),
    (137, 'Ownership Transfer: a machine already there does not stop the file', 'ownership_transfer_apply() fills from_party ONLY WHERE THE MASTER CAN ANSWER (0182). Reported from use: loading the Ownership Transfer register answered "violates check constraint ownership_transfer_parties_differ (row ~1) (0 written before it stopped)". 0072 fills a blank from_party from the MACHINE MASTER -- right while the master still shows the PREVIOUS owner, wrong the moment it has caught up, because the fill then returns the DESTINATION party itself: from and to come out identical and the constraint refuses the row. One such row stopped the whole file. Not a rare corner either -- a Product Master imported from the live system already names each machine''s CURRENT owner, so loading the transfer HISTORY into it hits this on the last hop of every machine, and the register is least loadable exactly when the master is most correct. Filling it with the destination is NEVER right: "Apollo to Apollo" is not a fact, it is the master saying it cannot answer, so from_party is left EMPTY instead -- which is what the column''s own default already means. The CONSTRAINT IS UNTOUCHED on purpose: a transfer between one party and itself is not a transfer, and that invariant is worth keeping; what was wrong was manufacturing a value that broke it. NO means 0072''s unconditional fill is still in force and the register will stop on its first already-current machine. Restore: sales_contracts.sql',
        (to_regprocedure('public.ownership_transfer_apply()') is not null
     and coalesce((select prosrc like '%v_holder%'
                     from pg_proc where proname = 'ownership_transfer_apply'), false)
          -- the constraint must still be there: the fix is the fill, not the rule
     and exists (select 1 from pg_constraint
                  where conname = 'ownership_transfer_parties_differ'))),
    (136, 'Field Failure Register: one report can cover several machines', 'ffr_no_machine_uniq (0181), and the single-column key is GONE. Found while loading the register back to 2016: EIGHT FFR numbers in the 2016-2019 tabs appear on more than one row, and they are not mistakes -- 16/18 covers serials 252, 253, 254 and 255, one report written for four units that failed the same way, and FQI-18-0113 covers three. Keyed on the number ALONE, 20 rows became 8 and TWELVE MACHINES VANISHED: not with an error, but overwritten by the next row carrying the same number, which is the worst way for a quality record to go. The identity is now the report AND the machine, so each keeps its own serial and installation date and a failure can still be counted per unit. A plain btree over two columns rather than a coalesce, because product_serial is already not null default '''' -- an expression index is not a conflict target check:upserts will accept, and two rows with no serial must still collide rather than multiply on every re-load. WHAT IS GIVEN UP: the database no longer refuses a second report reusing a number with a different machine. That guarantee was doing less than it appeared -- next_ffr_no(yr) issues from the highest already on record and ffr_stamp refuses to let an issued number be edited -- so a report raised HERE still cannot collide. NO means the pair index is missing, and loading the old years will silently lose rows. Restore: daily_review.sql',
        (exists (select 1 from pg_indexes
                  where schemaname = 'public' and indexname = 'ffr_no_machine_uniq'
                    and indexdef like '%(ffr_no, product_serial)%')
     and not exists (select 1 from pg_constraint
                      where conname = 'field_failure_reports_ffr_no_key'))),
    (135, 'Field Failure Register: a row loaded from a sheet says so', 'imported_from + the exception in ffr_stamp() (0179). The user, 2026-09-13: "I want Provision to upload FFR Data from 2016 -- I think every year it has a Different Format -- But it needs to be able to merge all into 1 Table." One table, one uploader, keyed on the FFR number, and every heading a year does not share with the others kept verbatim on the row. This is what has to be TRUE IN THE DATABASE for that to be safe. `imported_from` names the file a row came in from and EMPTY means this system raised it -- a real column rather than a flag in `extra`, because the point of it is to FILTER and to COUNT (URS-037: migrated data stays distinguishable, and a figure over both reports the split). AND ffr_stamp() no longer claims the report: it sets raised_by from auth.uid() on a report raised here, and leaves it NULL on an imported one, or whoever ran the upload is recorded as having raised a failure report nine years before they touched it. The sheet''s own "Raised by" still lands in raised_by_name, which is what the document prints; the uuid is left null, because there is no account behind that name and inventing a link is worse than admitting there is none. The register VIEW is dropped and rebuilt rather than replaced -- it selects f.*, so a new column arrives in the MIDDLE of its output and create-or-replace can only APPEND -- and security_invoker is re-asserted with it, or every signed-in user reads every report. NO means the upload will be refused for an unknown column, so this row is the one to check before loading a year. Restore: daily_review.sql',
        (exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'field_failure_reports'
                    and column_name = 'imported_from')
     and coalesce((select prosrc like '%imported_from%'
                     from pg_proc where proname = 'ffr_stamp'), false)
     and exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'field_failure_register'
                    and column_name = 'imported_from')
     and coalesce((select array_to_string(c.reloptions, ',') like '%security_invoker=on%'
                     from pg_class c join pg_namespace n on n.oid = c.relnamespace
                    where n.nspname = 'public' and c.relname = 'field_failure_register'), false))),
    (134, 'The visits and spares behind a report are readable', 'ffr_call_context() (0178). Reported with two screenshots: an ADMINISTRATOR saw the register''s right-hand pane populated and somebody granted ffr.view saw "0 visits" on the SAME report. 0176 made READING THE REGISTER a right; it could not on its own make the CALL readable, and the pane loads `reports` and `spare_consumption` — both scoped to CALL VISIBILITY. So a role that may read every report still saw an empty pane beside every one of them: the same half-granted shape as the register itself, one layer down. A FUNCTION rather than five policy edits, deliberately: widening it through the policies would mean touching reports_read (owned by call_requests), cons_read (owned through a GUARDED MIRROR that check:bundles compares word for word) and the three call tables — five policies across three modules, each a chance to widen something nobody asked for. NARROW BY CONSTRUCTION: it returns nothing unless the caller may read the register AND the UCN actually has a report, so it is not a general call reader; and it returns NULL rather than raising to anybody else, so the application falls back to the tables and nobody loses a visit their own policies already allow. NO means the right-hand pane is empty for everyone without call visibility. Restore: daily_review.sql',
        (to_regprocedure('public.ffr_call_context(text)') is not null
     and coalesce((select prosrc like '%field_failure_reports%'
                     from pg_proc where proname = 'ffr_call_context'), false))),
    (133, 'Reading the Field Failure Register is its own right', 'ffr.view + ffr_read (0176) and ffrh_read (0177). Reported from use: a role holding ffr.manage AND the page key opened the register and it was EMPTY. ffr_read (0165) tested NEITHER permission — its only clause reaching an ordinary user was "a call you can see", and `calls` is security_invoker, so the register was scoped to CALL VISIBILITY and ffr.manage granted the right to WRITE a register its holder could not READ. That is the "role that sees NOTHING" fault wearing a new coat, and worse than a missing permission because everything LOOKS granted — menu entry present, page opens, box ticked. `ffr.view` now grants the whole register, and the screen says so when it comes up empty rather than looking broken. IT WIDENS NOTHING ON APPLY: only roles that already held ffr.manage are given it, and the old scope is KEPT — a report on your own call is still yours without being granted anything. From here an administrator grants the register role by role (the user''s decision, 2026-09-12). NO means the register is still scoped to call visibility and granting the page will not put rows on it. Restore: daily_review.sql, then data_integrity.sql',
        (exists (select 1 from pg_policy p join pg_class c on c.oid = p.polrelid
                  where c.relname = 'field_failure_reports' and p.polname = 'ffr_read'
                    and pg_get_expr(p.polqual, p.polrelid) like '%ffr.view%')
     and exists (select 1 from pg_policy p join pg_class c on c.oid = p.polrelid
                  where c.relname = 'ffr_history' and p.polname = 'ffrh_read'
                    and pg_get_expr(p.polqual, p.polrelid) like '%ffr.view%'))),
    (132, 'Field Failure Register: every change is recorded', 'ffr_history + its two triggers (0174). "I need to be able to capture everytime it is updated - For log keeping." ONE ROW PER UPDATE holding {column: {from, to}} for only the columns that actually differ, with the person and the time. IN THE DATABASE, not the client: the application''s audit trail is client-written, so it records what a screen chose to report and NOTHING of an edit made straight through the API — a change history a caller can decline to write is not a change history. An update that changes nothing writes nothing, and updated_at is never an entry on its own. APPEND-ONLY BY OMISSION: there is no insert, update or delete policy on the table, so it cannot be forged, edited or tidied through the application, and 0166''s deletion guard is armed on it as well. Reading needs ffr.manage or admin. NO means amendments to a report are not being recorded anywhere. Restore: data_integrity.sql',
        (to_regclass('public.ffr_history') is not null
     and exists (select 1 from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
                  where c.relname = 'field_failure_reports' and tg.tgname = 'zz_ffr_history')
     and not exists (select 1 from pg_policy p join pg_class c on c.oid = p.polrelid
                      where c.relname = 'ffr_history' and p.polcmd in ('a','w','d')))),
    (131, 'The Daily Call Review records WHO reviewed it', 'call_reviews.review2_by_uid / review3_by_uid + zzz_call_review_reviewer (0173). The screen stamped a reviewer only when somebody pressed Save — but the same review is completed by AUTO-SAVE and by the bulk path, neither of which sends a name, so reports were raised naming "Daily Call Review": a screen, not a person. The identity now comes from auth.uid() in the database at the moment a stage becomes COMPLETE, on every write path, and the display name is filled from User Master where the client sent none. A LATER EDIT DOES NOT RE-STAMP — the person who answered the review is the reviewer, not whoever last fixed a typo. The trigger evaluates completion from the SOURCE columns rather than reading review2_done, because Postgres computes a GENERATED column AFTER the BEFORE triggers: the first version read it, got NULL and stamped nothing everywhere. raise_ffr() carries the name onto the report and no longer writes a screen''s name at all. OLD records take their reviewer from ffr_reviewer_backfill() (0175), which finds the person by NAME AND ROLE — "Bagyaraj would be mapped as nsm" — because a prefix match on the spelling alone misses "M Bagyaraj" and cannot tell two people apart. It REFUSES TO GUESS: several matches, or keys that disagree, change nothing, since a quality record naming the wrong person is worse than one naming nobody. Dry run by default; re-runnable after somebody is added to User Master (select * from public.ffr_reviewer_backfill(p_apply => true)). NO means new reviews record nobody. Restore: daily_review.sql',
        (to_regprocedure('public.call_review_reviewer_stamp()') is not null
     and exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='call_reviews' and column_name='review2_by_uid')
     and exists (select 1 from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
                  where c.relname = 'call_reviews' and tg.tgname = 'zzz_call_review_reviewer')
     and coalesce((select prosrc not like '%Daily Call Review%' from pg_proc where proname = 'raise_ffr'), false)
     and to_regprocedure('public.ffr_reviewer_backfill(boolean,text,text)') is not null)),
    (130, 'A user may save their signature', 'user_signatures + remove_user_signature() + user_signature_status() (0172). The user''s ask (2026-09-12). READ AND WRITTEN BY ITS OWNER AND NOBODY ELSE — not a manager, not an administrator: a mark a second person can obtain is one they can put on anything, and a mark a second person can SET is one nobody signed. Its own table rather than a column on profiles, because RLS grants by ROW: a policy letting somebody save a signature on their profile row lets them rewrite every other field on it, and that row is where privilege lives. An administrator can ask WHO has saved one (user_signature_status(), a definer FUNCTION and deliberately not a view — a definer view over RLS tables is the fault 0040/0050/0057 shipped three times) and can REMOVE a leaver''s (remove_user_signature()), but never read one: a plain DELETE policy for an administrator does not work at all, because Postgres applies the SELECT policy to a DELETE that has to find its row. A document prints a saved signature only when the person printing it is the person the block names. NO means nobody can save one and every signature block prints empty, as it does today. Restore: rbac.sql',
        (to_regclass('public.user_signatures') is not null
     and to_regprocedure('public.remove_user_signature(uuid)') is not null
     and to_regprocedure('public.user_signature_status()') is not null
     and exists (select 1 from pg_policy p join pg_class c on c.oid = p.polrelid
                  where c.relname = 'user_signatures' and p.polname = 'usig_read'
                    and pg_get_expr(p.polqual, p.polrelid) not ilike '%is_admin%')
     and coalesce((select relrowsecurity from pg_class
                    where relname = 'user_signatures'
                      and relnamespace = 'public'::regnamespace), false))),
    (129, 'Stock Out is a page of its own', 'mod:/stock-out on every role that has mod:/spare-dispatch (0171). The flat list of what Stores has ISSUED was a tab on Pending Dispatch, so the right to read it was the right to open the queue — one key for two questions asked by different people. Nobody loses anything: the grant MERGES into app_roles, so every role reading the tab yesterday reads the page today, and from here the two can be granted apart. A role with NO permissions at all is deliberately left alone — an empty array means "not configured" and has_perm() falls back to the code defaults, so writing one key into it would turn the fallback off and leave the role holding exactly one permission. NO means the roles that could open Pending Dispatch have not been given the new page; an administrator can also tick it on Roles & Permissions. Restore: rbac.sql',
        (exists (select 1 from public.app_roles
                  where permissions ? 'mod:/spare-dispatch'
                    and permissions ? 'mod:/stock-out')
      or not exists (select 1 from public.app_roles where permissions ? 'mod:/spare-dispatch'))),
    (128, 'Field Failure Register: the catch-up is available', 'raise_ffr() + backfill_ffrs() + next_ffr_no(smallint) (0169). "Create all the FFRs till date": every review already answered YES for Any Potential Effect before 0167 shipped has no report, and this raises them. ONE CODE PATH — the trigger and the catch-up both call raise_ffr(), or the catch-up would be a second, subtly different register. THE NUMBER IS IN THE REVIEW''S YEAR, not today''s: a 2025 review numbered /26 is wrong on the face of the document, so next_ffr_no() now takes the year (the zero-argument signature is DROPPED, because a defaulted argument beside it leaves the call site ambiguous). DRY RUN BY DEFAULT — select * from public.backfill_ffrs() reports what it would create and issues nothing; backfill_ffrs(false) creates them, oldest review first, and skips any call that already has a report, so running it twice is harmless. Administrator only THROUGH THE API — 0170 aims the gate at callers that arrive through PostgREST, because 0169''s is_admin() reads auth.uid(), which is NULL in the Supabase SQL editor: it refused the administrator typing the catch-up into the only place it is ever run. A direct database connection already has every table, so a role check inside one guards nothing. NO means the catch-up cannot be run. Restore: daily_review.sql',
        (to_regprocedure('public.raise_ffr(public.call_reviews)') is not null
     and to_regprocedure('public.backfill_ffrs(boolean)') is not null
     and to_regprocedure('public.next_ffr_no(smallint)') is not null
     and to_regprocedure('public.next_ffr_no()') is null
     and coalesce((select prosrc like '%raise_ffr%' from pg_proc where proname='ffr_from_review'), false)
     -- 0170's gate, or the SQL editor is still locked out of it.
     and coalesce((select prosrc like '%request.jwt.claims%' from pg_proc
                    where proname = 'backfill_ffrs'), false))),
    (127, 'Field Failure Register: the REVIEW raises it', 'zz_ffr_from_review on call_reviews + the field_failure_register view (0167). The user''s rule (2026-09-12): a call answered YES for ANY POTENTIAL EFFECT in the Daily Call Review creates an FFR from the review''s own details, dated the day REVIEW 2 WAS COMPLETED. It is a trigger rather than a screen action because any_potential_effect is a GENERATED column — the answer is made by writing the review, and a register that waits for somebody to press a button afterwards has holes in it. ONE PER CALL: review 2 is edited and re-saved constantly and every write fires this, so all but the first must do nothing. It never undoes itself either — an answer later changed to NO leaves the report standing (0049''s rule), and the register shows that as "withdrawn" rather than deleting a quality record. The VIEW is the record beside the call as it stands now, which is what the register is read for; it carries security_invoker, or every signed-in user would read every report. NO means reports are not raised automatically and the register shows no live data. Restore: daily_review.sql',
        (exists (select 1 from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
                  join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname='public' and c.relname='call_reviews'
                   and tg.tgname='zz_ffr_from_review')
     and to_regclass('public.field_failure_register') is not null
     and coalesce((select array_to_string(reloptions, ',') like '%security_invoker=on%'
                     from pg_class where relname = 'field_failure_register'
                       and relnamespace = 'public'::regnamespace), false)
     -- THE DATE RULE MOVED. "The FFR is dated the day Review 2 was completed"
     -- was tested inside ffr_from_review; 0169 made the trigger a thin wrapper
     -- so the trigger and the catch-up share ONE definition of the record, and
     -- the rule now lives in raise_ffr(). Testing the old home reported NO on a
     -- database where the rule is present and working.
     and coalesce((select prosrc like '%review2_at%' from pg_proc
                    where proname = 'raise_ffr'), false)
     and coalesce((select prosrc like '%raise_ffr%' from pg_proc
                    where proname = 'ffr_from_review'), false))),
    (126, 'Field Failure Register: the register, its number and its retention', 'field_failure_reports + next_ffr_no() + the stamp and retention triggers (0165, 0166). The format is the Field_Failure_Register workbook''s 2026 tab; the report is R-SER-03 Rev 02, generated by the app. Raised from the Daily Call Review, where somebody decides a failure goes to manufacturing. THE NUMBER IS THE DATABASE''S: FFR - NNN/YY restarting each year, and SEEDED PAST WHAT IS ALREADY ON RECORD — the 2026 tab reaches FFR - 035/26, so a counter starting at one would re-issue numbers that exist on paper. This row tests the PROPERTY: the table, the number generator, the stamp trigger (which also refuses to let an issued number be edited), the retention trigger (filed in data_integrity, because block_hard_delete lives there and that module runs later — putting it beside the table failed a fresh apply), and that the write policy asks for the right rather than admitting anyone. NO means the page will be empty or nobody can raise a report. Restore: daily_review.sql, then data_integrity.sql for the retention trigger.',
        (to_regclass('public.field_failure_reports') is not null
     -- THE NUMBER GENERATOR, IN ITS CURRENT SIGNATURE. This asked for
     -- next_ffr_no() — the ZERO-ARGUMENT form — which 0169 DROPPED on purpose,
     -- so the row read NO on a fully-applied database and sent somebody to
     -- re-run a bundle that was already in. A check must follow the definition
     -- it tests when a later migration replaces it; the one that does not goes
     -- on reporting a fault that is not there, which is worse than no check
     -- because it is acted upon.
     and to_regprocedure('public.next_ffr_no(smallint)') is not null
     and exists (select 1 from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
                  join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname='public' and c.relname='field_failure_reports'
                   and tg.tgname='zz_ffr_stamp')
     and exists (select 1 from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
                  join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname='public' and c.relname='field_failure_reports'
                   and tg.tgname='no_hard_delete')
     and exists (select 1 from pg_policies
                  where schemaname='public' and tablename='field_failure_reports'
                    and policyname='ffr_write' and with_check ilike '%ffr.manage%')
     and exists (select 1 from public.app_roles where role='admin' and permissions ? 'ffr.manage'))),
    (125, 'Call requests: the read policy is an InitPlan, not per-row', 'cr_read asks can_view_all_calls(), auth.uid() and auth.email() ONCE per query rather than once per ROW (0164). Reported as "the Party drop-down keeps failing for the engineers -- it works perfectly fine for me", with `canceling statement due to statement timeout` on screen. The OR short-circuits at is_admin() for an administrator and does not for an engineer, which is exactly why one person saw it and the other did not; and the cost is the WHOLE TABLE rather than what the reader sees, since an engineer entitled to 112 requests still makes the database test every row to find them. Measured on 3,000 requests with genuinely partial visibility: engineer 1,840 ms -> 7.4 ms, administrator 189 ms -> 5.5 ms, with the rows returned to each proved byte-identical before and after. NO means the per-row version is in force and the Call Request page gets slower for engineers as the register grows. Restore: call_requests.sql -- 0164 must stay LAST in that module, because 0003 and 0053 both define cr_read.',
        coalesce((select qual like '%( SELECT can_view_all_calls%'
                    and qual like '%( SELECT auth.uid%'
                    and qual like '%( SELECT auth.email%'
                    from pg_policies
                   where schemaname='public' and tablename='call_requests' and policyname='cr_read'), false)),
    (124, 'Call Review: the second review, on the REPORT', 'call_report_reviews + the two rights (0163). A SECOND review and not the Daily Call Review: the DCCR asks what the failure WAS, this asks whether the report the engineer filed stands. It lists SOLVED calls only and lets the reviewer book a spare the engineer did not (a Reconciliation line -- "Reco"), re-open the call, or mark it Report Reviewed. This row tests the PROPERTY: the table, the stamp trigger (which discards a caller-supplied reviewer, as 0113 does on a call -- a review naming somebody who did not do it is worse than one naming nobody), and that the write policy asks for the right rather than admitting anyone who can see the call. The PAGE goes to six roles; the ACTION deliberately NOT to Technical Support or Zoho Migration, since what makes those read-only is what they do not hold -- one tick on Roles & Permissions grants it. NO means the page is absent or nobody can record a review. Restore: daily_review.sql',
        (to_regclass('public.call_report_reviews') is not null
     and exists (select 1 from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
                  join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname='public' and c.relname='call_report_reviews'
                   and tg.tgname='zz_call_report_reviews_stamp')
     and exists (select 1 from pg_policies
                  where schemaname='public' and tablename='call_report_reviews'
                    and policyname='crr_write' and with_check ilike '%callreview.mark%')
     and exists (select 1 from public.app_roles
                  where role = 'admin' and permissions ? 'callreview.mark'))),
    (123, 'Tracker: nobody is assigned to "Claude"', 'The tracker''s With whom names a TEAM somebody can chase, never a tool (the user''s rule, 2026-09-11): 0162 renames the eight seeded rows to NL Team. Like row 119 this tests ROWS rather than an object, and for the same reason -- a rename has nothing to point at. It also tests something an object check could not: 0162 must run LAST in the tracker module, because the bundles are replayed one at a time and the seeds that wrote the old value (0144, 0150, 0157) run in the same one. So a NO here does not mean the migration is missing; it means the ORDER broke and the seeds put the old value back, which is invisible from the migration alone. Restore: tracker.sql',
        -- Read through query_to_xml for row 119''s reason: a plain reference is
        -- resolved when this statement is PLANNED, so a project that has never
        -- run tracker.sql would fail the WHOLE report instead of this one row.
        (case when to_regclass('public.tracker_items') is null then true
              else coalesce((xpath('/row/c/text()', query_to_xml(
                     $q$select count(*) as c from public.tracker_items
                         where btrim(coalesce(owner, '')) ilike 'claude'$q$,
                     false, true, '')))[1]::text::int = 0, false)
         end)),
    (141, 'Cover: "about to expire" is the sheet''s thirty days', 'cover_state() bands the last THIRTY days before an end date, not sixty (0187). 0036 wrote 60 and said openly that the number was this application''s: the supplied AppSheet documentation described the four Status columns only as "a spreadsheet formula ... emits values including ABOUT TO EXPIRE, ACTIVE, INACTIVE" -- it named the outputs and withheld the rule. The formula export (Appsheet - Forms.xlsx) prints the rule, identically on all four sheets that carry the column -- SaleEntry M2, WarrantySaleDetails V2, ContractEntry L2, ContractDetails W2 -- as IF(end>=Today(),IF(end<=(Today()+30),"ABOUT TO EXPIRE","ACTIVE"),"INACTIVE"). Not cosmetic: the registers FILTER and COUNT by this value, so at sixty a contract with 45 days to run was listed as about to expire and chased a month early, and the tile''s count was a month too big. Tested by asking the function rather than by reading it, because that is the only way to tell 30 from 60 in a project that has run one bundle and not the other. NO means the sixty-day band is still live. Restore: sales_contracts.sql',
        (to_regprocedure('public.cover_state(date)') is null
         or (public.cover_state(current_date + 30) = 'ABOUT TO EXPIRE'
         and public.cover_state(current_date + 31) = 'ACTIVE'))),
    (142, 'Customer Feedback: a re-load may CORRECT, not only add', 'fb_update on public.feedback (0189). Reported from use the moment the key went live: "Your role does not have permission for this action. (row ~24093) (24092 written before it stopped.)" -- 24,092 rows inserted, then one COLLIDED, the upsert became an UPDATE, and the table had no UPDATE policy at all. 0001 gave it a read and an insert, 0008 narrowed those two to rights, and nothing ever updated a feedback row until 0186 gave the table a key. GIVING A TABLE A CONFLICT TARGET CHANGES WHICH POLICY THE IMPORTER NEEDS, and the gap shows only at the one moment an upsert earns its keep: the re-load. The audience is copied from fb_write VERBATIM, so this grants no new person any new reach -- whoever may file a feedback may correct one, which is the rule 0186 wrote down. NO means the feedback upload still stops at the first row that is already there. Restore: data_integrity.sql',
        (to_regclass('public.feedback') is null
         or exists (select 1 from pg_policies where schemaname='public'
                     and tablename='feedback' and cmd in ('ALL','UPDATE')))),
    (143, 'Stock Transfer Register: a re-load may CORRECT, not only add', 'st_update on public.stock_transfers (0123). The SAME hole the feedback key had, found by the check written for it -- check:upserts now asks whether the caller may WRITE the row it can infer, not only whether it can infer one. stock_transfers upserts on `uid` and 0020 gave it a read and an insert and no third, so the register loads once and stops dead on the first repeated transfer number of a re-load. It has not bitten only because nobody has re-loaded it. THE QUANTITIES ARE NOT AFFECTED: they live in stock_transfer_lines, which declares no conflict target at all. The audience is st_insert''s verbatim (`stock.transfer`), so nobody gains reach they had not got. NO means that register is load-once. Restore: stock_transfer.sql',
        (to_regclass('public.stock_transfers') is null
         or exists (select 1 from pg_policies where schemaname='public'
                     and tablename='stock_transfers' and cmd in ('ALL','UPDATE')))),
    (144, 'Objective 1 calculates itself', 'quality_objectives.calc_key = ''ffr_count_monthly'' on "No.of Field failures registered in FFR", and objective_value/objective_evidence/objective_notes answer it (0142). The user''s ask: "Automate / Calculate -> No.of Field failures registered in FFR ; Logic = No of FFRs registered for the Month". It was the last SERVICE objective still TYPED. The figure counts DISTINCT FFR NUMBERS rather than rows, because 0181 made the register one row per MACHINE and one report can cover several -- counting rows would report twelve failures where four reports exist. It is also the first COUNT on a page of RATES, so zero is an answer here where a rate over nothing stays blank. NO means the figure is still typed and Re-Calculate leaves it alone. Restore: objective.sql',
        (to_regclass('public.quality_objectives') is null
         or (exists (select 1 from public.quality_objectives where calc_key = 'ffr_count_monthly')
             and to_regprocedure('public.objective_value(bigint,integer)') is not null))),
    (145, 'Customer Feedback: the date on the record is the record''s own', 'feedback.entry_at + feedback.imported_from, with the dates backfilled out of `answers` (0190). Reported from use the moment the export loaded: "I think the Date is taken as 14Sep2026 for all Uploads , I wanted the Actual Dates as per the CSV not the Upload date -- It creates a Complaint issue." The register''s Date column read `created_at`, which is when the ROW was written, so twenty-four thousand feedbacks collected over two years all read as one afternoon. On a complaint record the date a customer complained is part of the record, not a detail of the storage. THE VALUES WERE NEVER LOST: the importer is `extraInto: ''answers''`, which keeps every unmapped column under its ORIGINAL SPREADSHEET HEADING, so "Visit Entry Date" was on every row -- measured at 24,748 of 24,749 filled in the user''s own file -- and 0190 reads it back out rather than asking for the upload again. `imported_from` answers the other half of the same question, "Can I segregate the Uploaded ones and the Ones that were entered in the new CRM?", in the same shape the Field Failure Register uses (0179). NO means the register is still showing the upload date. Restore: data_integrity.sql',
        (to_regclass('public.feedback') is null
         or (exists (select 1 from information_schema.columns
                      where table_schema='public' and table_name='feedback' and column_name='entry_at')
         and exists (select 1 from information_schema.columns
                      where table_schema='public' and table_name='feedback' and column_name='imported_from')))),
    (146, 'Reports: the Call Report and the Customer Feedback Report', 'call_report + feedback_report, both security_invoker (0191). The user: "Add Call Report , Customer Feedback Report -- Follow the Same concept of Consumption Report." One row per CALL on the first -- never per visit, or every count in the file would be wrong -- with the LATEST ENTRY''s visit beside it, which is sync_call_last_visit()''s ordering and not the latest visit date. One row per FEEDBACK on the second, with the export''s own questions as named columns, measured against the user''s v2Feedback file rather than invented: two are asked of every visit (24,748 of 24,749), four of a PM or field visit (23,759), four of an installation (1,009) -- so a BLANK on a question means it was not put, and the file says so. BOTH ARE security_invoker, which is the whole of their access story: a report view running as its OWNER hands every call in the company to anybody who can open the screen, and this project has shipped that fault twice. NO means the two report screens have nothing to read and will error rather than show an empty file. Restore: performance.sql',
        (to_regclass('public.call_report') is not null
     and to_regclass('public.feedback_report') is not null)),
    (147, 'Product Master: the catalogue of product LINES', 'public.product_master + product_line_sellable() (0193), and the module rename in 0192. The user: "Rename Product Master to Product Database" and "Add a Separate Product Master - Which is the Actual List of Product Lines ... All Inactive Products can never have a new Sale Entry, But can still have Contract or Calls". THE TWO NAMES SWAPPED, which is the risk this row exists for: public.products is the INSTALL BASE (one row per MACHINE) and is now labelled PRODUCT DATABASE at /product-database; public.product_master is the CATALOGUE (one row per PRODUCT CODE, 53 of them) at /product-master. KEYED ON THE CODE, measured rather than assumed: the user''s ProductList export has 53 rows, 53 distinct codes and 43 distinct NAMES -- CPX CARE alone has nine codes and they disagree about being active, so a rule written on the name would be wrong eight times on that product. 0192 CARRIES THE AUDIENCE: the module key IS the route, so without it every role holding mod:/product-master would silently stop seeing the install base and start seeing the catalogue; it merges mod:/product-database into every role that had the old key. NO means the catalogue is absent and the Sale Entry has no list of active lines to offer -- the form still works, because free text stays open. Restore: masters.sql and rbac.sql',
        (to_regclass('public.product_master') is not null
     and to_regprocedure('public.product_line_sellable(text,text)') is not null
     and exists (select 1 from public.app_roles where permissions ? 'mod:/product-database'))),
    (148, 'Product Database: every column of its export', 'Twenty-one new columns on public.products, and the backfill that reads them back out of `extra` (0194). The user: "Product Database has to retain all Columns - Attached a Sample. [v2_ProdMaster (1).csv]". Measured against that sample rather than guessed: it has 32 columns and eleven had a column here. THE OTHER TWENTY-ONE WERE NEVER LOST -- the importer is `extraInto: ''extra''` and kept every unnamed heading verbatim -- but a value in a jsonb blob cannot be sorted, filtered, grouped or shown as a column, which is exactly the fault 0148 fixed for the Part Master. So nobody is asked to upload again: the migration reads them out of what is already stored. THREE ARE NOT SIMPLY TEXT. `item_code` is the one that does WORK rather than display -- the Product Database had no product code at all, and it is what joins a machine to its line on the Product Master (0193). `warranty_status_keyed`/`contract_status_keyed` carry the export''s OWN ACTIVE/INACTIVE words, named apart from the state this system computes from the dates so the two can never be mistaken for each other. `pm_visits` is an integer and a blank stays NULL, because on a service schedule "nobody said" and "none" are different answers. The row tests the CODE, since that is the column another register depends on. NO means those values are still only in `extra`. Restore: masters.sql',
        (to_regclass('public.products') is null
         or exists (select 1 from information_schema.columns
                     where table_schema='public' and table_name='products'
                       and column_name in ('item_code','pm_visits','warranty_status_keyed')
                    group by table_name having count(*) = 3))),
    (150, 'Part Master: a part can be renamed without moving stock', 'public.rename_part() + part_rename_impact() + the part_rename_ticket capability (0196). The user: "I need to be able to Edit Part Master", and, asked before building: "Rename carries the history". A part''s identity here is the STRING CODE|Description and NOTHING HAS A FOREIGN KEY TO public.parts -- nine TABLES carry that string as a value (consumption and its history, issues, opening hand stock, request lines, dispatch lines, stock transfers, material returns, indoor job parts). HAND STOCK IS DERIVED from them, so a half-done rename does not merely lose a link: an engineer''s BALANCE CHANGES. One function, one transaction, all nine or none. IT IS NOT A MERGE: a name already taken is refused, because merging two parts means deciding what happens to two sets of stock. AND THE EXEMPTION IS UNFORGEABLE, which took two goes: the first version declared the rename in a transaction-local set_config, and set_config is callable by ANYBODY, so anyone who could update a consumption line could set the flag and re-point the line -- the one thing 0062''s guard exists to prevent. Proved by doing it, before it shipped. The ticket replaces it: a row in a table with RLS on, NO policy and no grants, written only by the definer-owned function and read only by the definer-owned guard. NO means the Edit button on Part Master will fail on any part that has history. Restore: HandStock_X.sql',
        (to_regprocedure('public.rename_part(bigint,text,text)') is not null
     and to_regprocedure('public.part_rename_impact(text)') is not null
     and to_regclass('public.part_rename_ticket') is not null
     and (select relrowsecurity from pg_class where oid = to_regclass('public.part_rename_ticket'))
     and not exists (select 1 from pg_policies where tablename = 'part_rename_ticket' and permissive = 'PERMISSIVE'))),
    (151, 'DCCR: the review may correct which product failed', 'call_reviews.actual_product + field_failure_register.live_product_name / live_product_changed (0197). The user: "Accessory Issues are also Logged in the Main Product -- Like CPX Care Failure is logged in Extend-XT or Orion-G ... I can select the Actual Product [Accessory in this case] and the Failure is included in the Accessory and Excluded from the Main Product." THE ASK HAS TWO HALVES and one effective value satisfies both by construction: the report is counted ONCE, under whatever that value is. Two columns, or a flag beside the original, would let a count include it twice or neither -- and a Pareto that double-counts is worse than one merely wrong. THE CALL IS NEVER REWRITTEN: it says a machine was down and an engineer went to it, which stays true; the review records what actually FAILED, and both are readable with the difference exposed rather than hidden. The row tests the VIEW COLUMN rather than the table column, because the column alone changes no count -- it is the view every rate and Pareto reads. NO means Change product? saves and nothing moves. Restore: daily_review.sql',
        (to_regclass('public.field_failure_register') is null
         or exists (select 1 from information_schema.columns
                     where table_schema='public' and table_name='field_failure_register'
                       and column_name in ('live_product_name','live_product_changed')
                    group by table_name having count(*) = 2))),
    (152, 'Frequent failure: the second rule, across the fleet', 'frequent_failure() returns rule2_is_frequent, and frequent_failure_rule() returns rule2_window_days / rule2_serials / rule2_enabled (0198). The user: "Add more rule. Rule 2, Same Complaint across same product, but multiple serial nos in the last 30 days." THE TWO RULES ANSWER DIFFERENT QUESTIONS, which is why this is a second rule and not a wider first: rule 1 is one MACHINE repeating (same product AND serial); rule 2 is one MODEL failing the same way on DIFFERENT units -- the thing rule 1 can never see, because each of those calls is a first failure on its own machine. IT COUNTS DISTINCT SERIALS, NOT CALLS, and that is load-bearing: five visits to one machine are rule 1''s finding and must not read as a batch problem. The window is THIRTY DAYS held in days, not a month, those being different lengths in February. is_frequent is now EITHER rule -- a rule that did not change the verdict would be a report. NO means the second rule is not running and the screen answers on rule 1 alone. Restore: daily_review.sql',
        (to_regprocedure('public.frequent_failure_rule()') is null
         or ((public.frequent_failure_rule() ? 'rule2_window_days')
         and (public.frequent_failure_rule() ? 'rule2_serials')
         and (public.frequent_failure_rule() ? 'rule2_enabled')))),
    (149, 'Machine History and the two new Reports can be SEEN', 'mod:/machine-history, mod:/exports/calls and mod:/exports/feedback merged into every configured role (0195). The user: "Update the Roles & Permissions - Always when a New UI is introduced or when a UI is re-arranged -- This is often missed." Three screens shipped whose module key NO MIGRATION EVER GRANTED. A code default is not enough and that is the whole point of this row: permsForRole() returns the STORED set whenever it is non-empty, so DEFAULT_PERMS applies only to a role whose app_roles row is EMPTY -- and on a project in use every role has a tuned row. The screen ships, the menu entry exists, the permission is ticked in the code, and the page is invisible to all twelve roles with no error anywhere. Machine History is the severe one: it has no parent key, so nothing stood in for it. The two reports were partly covered by parentAction() making mod:/exports stand in for every mod:/exports/* -- but 0155 gave zoho_migration the report sub-pages ONE BY ONE, and a list written out in full goes stale. MERGED, never overwritten, and a role with ZERO permissions is left alone so its code fallback stays live. Tested on the machine-history key, which is the one with no parent to mask a failure. NO means those three screens are still invisible to everyone. Restore: rbac.sql',
        (to_regclass('public.app_roles') is null
         or not exists (select 1 from public.app_roles
                         where jsonb_array_length(permissions) > 0)
         or not exists (select 1 from public.app_roles
                         where jsonb_array_length(permissions) > 0
                           and not (permissions ? 'mod:/machine-history'))))
,
    (153, 'User Master is the master: a role set there reaches the sign-in', 'sync_profile_from_user_directory() + the user_directory_profile_sync trigger (0199). The user''s rule: "The intent and the fact has to match 100% -- the user master is the only place I can map and configure." TWO VALUES ANSWER TO THE NAME ROLE: user_directory.role is what User Master shows, profiles.role is what the sign-in RUNS ON -- the menu-bar chip, has_perm(), every policy. 0033 copies the first into the second exactly once, inside ensure_my_profile(), which returns early for a row that already exists; after that the only thing that copied it was a BUTTON IN THE BROWSER. So a role changed after somebody first signed in stayed in User Master and the application went on enforcing the old one, with nothing reporting the difference. Reported twice -- "Why is it now Engineer" (2026-09-11, which produced the drift banner: a repair for a problem still being created) and "Why is it showing as engineer and not Zoho Migration" (2026-09-15). THE ROW TESTS THE TRIGGER, NOT THE FUNCTION: a function nothing fires syncs nothing, and that is the failure mode a definition check would miss. It weakens no guard -- profiles_role_guard still refuses a self-change and still refuses to grant admin -- and it never applies a role the matrix does not know, so a typo grants nothing rather than something unintended. NO means User Master and the sign-in can disagree again, silently. Restore: rbac.sql',
        (to_regclass('public.user_directory') is null
         or exists (select 1 from pg_trigger
                     where tgrelid = to_regclass('public.user_directory')
                       and tgname = 'user_directory_profile_sync'
                       and not tgisinternal)))
,
    (154, 'Party Master: who looks after the customer', 'parties.service_engineer + party_service_engineer() (0200). The user: "In Party Master, my old source has service engineer details. So during any new field call or Installation calls or PM Call, it has to map the engineer as per the party master. In case of creating a call from a request, then it has to map it to the requestor. All the fields to be retained as is." The supplied export has a Serviceman on 4,677 of its 4,752 parties, 49 distinct names. IT IS A REAL COLUMN AND NOT A KEY IN `extra`: the importer is extraInto so the value arrives either way, but the call form has to LOOK IT UP on every registration and a jsonb blob is worst at exactly that -- the fault 0148 fixed for the Part Master and 0194 for the Product Database. PRECEDENCE, settled with the user before any of it was built: the MACHINE''s own Service Engineer still wins and the party answers only where the machine has none, so this widens where an engineer can be FOUND and changes no call that already found one. It matters most for an INSTALLATION, which reaches a customer who has no machine here at all, so the machine can never answer for it. IT IS A PREFILL AND NOTHING MORE -- allocated_to keeps no default and gains no trigger, because an assignment the database made would be a rule nobody could see on the form and nobody could correct at the keyboard once the party master went stale. The row tests the FUNCTION as well as the column: the column alone prefills nothing. NO means the Party Master cannot name an engineer and the box is empty wherever the machine has none. Restore: masters.sql',
        (to_regclass('public.parties') is null
         or (exists (select 1 from information_schema.columns
                      where table_schema='public' and table_name='parties'
                        and column_name='service_engineer')
         and to_regprocedure('public.party_service_engineer(text)') is not null)))
,
    (155, 'Party Master: the customer''s own columns, and somewhere for KYC', 'parties gains profile / route / pincode / the two contact blocks / gstin / pan / kyc_status, kyc_gstin() + kyc_pan(), and the parties_kyc_stamp trigger (0201). The user: "Additionally add provision to capture the KYC details of the customer. Clean up the columns, de-dupe the column headers." COUNTED, NOT ASSUMED, against the supplied export (4,752 parties): Profile is filled on every row with PRIVATE/GOVERNMENT and was being THROWN AWAY, because the importer aliased party_type to [type, profile] and Type wins; Office Name is OUR OWN COMPANY on all 4,752 rows so it gets no column; Under, Salesman and Tax 3 are entirely EMPTY so they get none either. DE-DUPED BY NAMING, not by numbering: the file carries Tel 1, Tel 2, Fax and Email ID TWICE -- once per address -- and the second of each reached NOTHING AT ALL until 0200, not even the kept-as-is blob. KYC IS THE FRAME AND NOT THE FIELDS: asked which to capture, the user said "I don''t know.. there is some format for KYC, I will update", so only what was decided is built -- every party starts PENDING (4,752 of them, because a number on file is not a verification and marking five rows Verified would be inventing an audit record) -- plus GSTIN and PAN, which are statutory and have a shape. THE NUMBER IS FOUND BY SHAPE, NOT BY FORMAT: the five values on record are PAN NO:..., GST NO:..., GSTIN:... and GSTIN: ... -- a label, a separator that is sometimes a colon and sometimes a space, then the number. ONE DEFINITION, called by the backfill AND by the trigger, or a file loaded next year is read differently from the file loaded today. The row tests the TRIGGER as well as the columns: columns nothing fills answer nothing. NO means Profile, the territory and the billing contacts are still in the blob and KYC has nowhere to go. Restore: masters.sql',
        (to_regclass('public.parties') is null
         or ((select count(*) from information_schema.columns
               where table_schema='public' and table_name='parties'
                 and column_name in ('profile','route','pincode','phone','billing_address',
                                     'billing_phone','billing_email','gstin','pan','kyc_status')) = 10
         and to_regprocedure('public.kyc_gstin(text)') is not null
         and exists (select 1 from pg_trigger
                      where tgrelid = to_regclass('public.parties')
                        and tgname = 'parties_kyc_stamp' and not tgisinternal))))
,
    (156, 'My Workload can be SEEN', 'mod:/workload merged into every configured role (0202). The user: "Remove such cards in Main Views. Move those to a Separate KPI Cards Page where ever applicable. It should be interactive." A NEW SCREEN IS NOT DONE UNTIL ROLES & PERMISSIONS KNOWS, and this is the part that bites: permsForRole() returns the STORED set whenever it is non-empty, so DEFAULT_PERMS reaches ONLY a role whose app_roles row is EMPTY -- and on a project in use every role has a tuned row. Without the migration the page ships, the menu entry exists, the permission is ticked in code, and the screen is invisible to every role with no error anywhere. That happened four times before 0195; check:ui caught it on this screen''s first build, which is what it is for. THE KEY GRANTS NO REACH: the page holds no authority of its own -- it shows a register''s section only where the reader already holds that register''s key, and a section they cannot open is never even requested, so a queue they may not read is never counted at them. MERGED, never overwritten, and a role with ZERO permissions is left alone so its code fallback stays live. NO means My Workload is invisible to everyone. Restore: rbac.sql',
        (to_regclass('public.app_roles') is null
         or not exists (select 1 from public.app_roles where jsonb_array_length(permissions) > 0)
         or not exists (select 1 from public.app_roles
                         where jsonb_array_length(permissions) > 0
                           and not (permissions ? 'mod:/workload'))))
,
    (157, 'Product Failure Analysis counts under the CORRECTED product', 'field_call_review carries actual_product / live_product_name / live_product_changed (0203), and mod:/product-failure is merged into every configured role (0204, renamed by 0205). The user: "Add one more analytics page to analyse all the data that is part of the daily call review." 0197 gave Review 2 a "Change product?" and taught field_failure_register to count under it; FIELD_CALL_REVIEW NEVER LEARNED. It is the view the register reads and the one the new page groups by, so every "which product fails" chart would have counted under the MAIN product and the correction would have changed nothing on the one screen built to see it -- the failure still reading as EXTEND-XT''s when somebody had said it was the CPX CARE''s. ONE EFFECTIVE VALUE, exactly as 0197 argued: live_product_name is the corrected product where one was chosen and the call''s where none was, so a failure is counted ONCE under whatever that is; two columns would let a count include it twice or neither, and a Pareto that double-counts is worse than one merely wrong. THE WHOLE VIEW IS RESTATED rather than appended to: the first version wrote `select fcr.* from field_call_review fcr` -- appending by selecting from ITSELF -- which Postgres accepts at creation and then answers with "infinite recursion detected in rules for relation". And security_invoker is re-asserted, because create-or-replace drops it and a view without it reads as its OWNER, which this project has shipped three times. THE ROW TESTS THE COLUMN AND THE KEY: a view nobody can open analyses nothing. THE KEY IS THE ROUTE, so the rename from mod:/dccr-insights was a permissions change: the moment the route moved, every role''s old key stopped opening anything and the page went invisible with no error anywhere -- which is the case the standing rule hides best, because the screen was already working for everybody. NO means the page counts under the uncorrected product, or is invisible. Restore: daily_review.sql, then rbac.sql',
        (to_regclass('public.field_call_review') is null
         or (exists (select 1 from information_schema.columns
                      where table_schema='public' and table_name='field_call_review'
                        and column_name = 'live_product_name')
         and (to_regclass('public.app_roles') is null
           or not exists (select 1 from public.app_roles where jsonb_array_length(permissions) > 0)
           or not exists (select 1 from public.app_roles
                           where jsonb_array_length(permissions) > 0
                             and not (permissions ? 'mod:/product-failure'))))))
,
    (158, 'A chart somebody builds can be kept, and shared safely', 'saved_charts + its three policies and the stamp trigger (0206). The user: "Add a provision to create a chart by myself and save it", having asked earlier whether it could be saved "for Everyone or for Specific roles" -- so scope is part of the feature. MODELLED ON role_table_views (0120) DELIBERATELY: that table already answers "this configuration belongs to a role, or to everyone" for register layouts, and a second answer to the same question would be a second set of rules to keep in step. THREE SCOPES and the difference is who else is affected -- MINE (owner = the person, role NULL, anybody may make one), A ROLE, and EVERYONE; the last two need config.manage or an administrator, the same authority 0120 requires to set a layout for a role, because it is the same act. SHARING A CHART CAN NEVER SHARE DATA: the row holds a DIMENSION and a chart type, never numbers, and the counting happens in the reader''s own session over rows their own RLS allowed -- so a chart shared with somebody who may see less simply shows less. THE OWNER IS STAMPED, NOT SENT (0113''s rule): a caller-supplied owner is DISCARDED rather than refused, which is the better behaviour -- refusing makes an honest client fail, discarding makes a dishonest one harmless. The row tests the TABLE and the WRITE policies together, because a table anybody could share from would be worse than none. NO means saved charts are gone, or shareable by anyone. Restore: rbac.sql',
        (to_regclass('public.saved_charts') is null
         or ((select relrowsecurity from pg_class where oid = to_regclass('public.saved_charts'))
         and (select count(*) from pg_policies
               where tablename = 'saved_charts'
                 and policyname in ('sc_read','sc_write_mine','sc_write_shared')) = 3
         and exists (select 1 from pg_trigger
                      where tgrelid = to_regclass('public.saved_charts')
                        and tgname = 'saved_charts_stamp' and not tgisinternal))))
,
    (159, 'The two analysis roles can read the data they analyse', 'data.view_all + the read gates merged into vptechnical and rndengg (0207). Reported from use: "Spare Insights is blank for VPTechnical Role", then "Product Failure Analysis is also Blank for VpTechnical." Both pages were in the menu, both opened, both showed zeros. THE MODULE KEY OPENS A SCREEN; IT DOES NOT SHOW THE ROWS, and that is the whole bug -- the failure mode the standing rule about Roles & Permissions does not cover, because the screen WAS granted correctly and the database still answered with nothing. Product Failure Analysis reads field_call_review, which is built FROM field_calls, so what a reader sees is bounded by the CALL policies (has_perm(''calls.view'') AND visibility); Spare Insights reads spare_consumption, whose cons_read is can_view_all_calls() OR mine OR my team''s, and an analysis role raises no consumption and has no reporting team, so every branch is false. can_view_all_calls() names the OFFICE roles literally and neither of these is one, so the per-role grant built for exactly this case -- data.view_all -- is what they are given, together with the has_perm gates each read path tests FIRST: a role that sees nothing is usually the gate rather than the scope, and here it was both. READ ONLY: not one key granted here writes anything. ONLY THOSE TWO ROLES ARE TOUCHED (the user: "Never Touch those Roles & Permissions. Modify only the VPTechnical and RnDEngg Role") -- rgm, rm and engineer cannot match either pattern the migration uses. NO means the analytics pages are blank for whoever analyses them. Restore: rbac.sql',
        (to_regclass('public.app_roles') is null
         or not exists (select 1 from public.app_roles
                         where regexp_replace(lower(coalesce(role, '')), '[^a-z0-9]', '', 'g')
                               in ('vptechnical', 'rndengg', 'rndengineer')
                           and jsonb_array_length(permissions) > 0)
         or not exists (select 1 from public.app_roles
                         where regexp_replace(lower(coalesce(role, '')), '[^a-z0-9]', '', 'g')
                               in ('vptechnical', 'rndengg', 'rndengineer')
                           and jsonb_array_length(permissions) > 0
                           and not (permissions ? 'data.view_all' and permissions ? 'calls.view'
                                and permissions ? 'consumption.view'))))
,
    (160, 'Cover is one word, and WARRANTY is WGP', 'cover_code() + the stamp triggers and the backfill (0208). Reported from use, looking at Failures per cover: "What is this Warranty? It has to be Normalized -- Warranty is WGP -- Where ever this DAta is feeding - Fix that as well." The chart read CMC 880, OGP 374, WGP 56, AMC 3 and WARRANTY 1 -- not a fifth kind of cover, one cover spelled differently by whatever loaded it. A SECOND SPELLING IS WORSE THAN A WRONG ONE on this dimension: every count and share is a GROUP BY, so two spellings do not read as a small error, they SPLIT the total silently and the reader believes both halves. One row was the visible edge; the same load could have carried a thousand. NORMALISED AT THE DATABASE, NOT IN THE CHART -- rewriting the label where it is drawn leaves the stored value wrong for the DCCR grid, the exports and the spare-approval rule that asks whether an item is AMC or OGP, and the next screen shows the split again. THE TRAP, and the reason the match is on the whole squashed string: "OUT OF WARRANTY" contains the word, so a substring rule turns one cover into its OPPOSITE, which is a worse answer than the split it was fixing. AN UNRECOGNISED VALUE IS LEFT EXACTLY AS IT IS, never guessed into a bucket: a wrong cover on a failure answers "manufacturing question or wear question" wrongly, and a spelling nobody anticipated staying visible as itself is how this one was found. THE ROW TESTS THE FUNCTION AND THE TRIGGERS: the function alone corrects history and lets the next import undo it. NO means the covers can split again. Restore: data_integrity.sql',
        (to_regclass('public.field_calls') is null
         or (exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'public' and p.proname = 'cover_code')
         and (select count(*) from pg_trigger
               where tgname in ('field_calls_cover_code', 'installation_calls_cover_code',
                                'pm_calls_cover_code', 'products_cover_code',
                                'spare_requests_cover_code', 'contract_items_cover_code')
                 and not tgisinternal) = 6
         and not exists (select 1 from public.field_calls
                          where item_status is distinct from public.cover_code(item_status)))))
,
    (161, 'How RITHI Functions reaches four roles and no others', 'mod:/knowledge-base/how-it-works merged into admin, nsm, zoho_migration and technical_support (0209). The user: "How RITHI Functions - Limit Exposure to Admin, NSM, Zoho, Technical Support." The page shipped that morning as alwaysOpen -- not a module at all, open to everybody, like the two help pages beside it -- and is a module with a key now. REMOVING A MENU ENTRY DOES NOT RESTRICT A PAGE: the route still answers and anybody sent the address still reaches it, so the permission is the restriction and the menu merely follows it. AND A CODE DEFAULT REACHES NOBODY: permsForRole() returns the STORED set whenever it is non-empty, so on a project in use -- where every role has a tuned row -- ticking the box in DEFAULT_PERMS grants it to no one until this runs. The standing rule, and the direction is the same whether the change WIDENS or NARROWS. THE ROW CHECKS BOTH HALVES, because "limit exposure" is two statements and a migration that grants the four while leaking to a fifth passes every check that only looks at the four: every one of the four holds it, and nobody outside them does. A role with ZERO permissions is left alone, here as everywhere -- an empty array means "not configured" and writing one key into it would switch the fallback off and take everything else away. NO means the page is either invisible to the people who need it or visible to people who should not have it. Restore: rbac.sql',
        (to_regclass('public.app_roles') is null
         or not exists (select 1 from public.app_roles where jsonb_array_length(permissions) > 0)
         or (not exists (select 1 from public.app_roles
                          where role in ('admin','nsm','zoho_migration','technical_support')
                            and jsonb_array_length(permissions) > 0
                            and not (permissions ? 'mod:/knowledge-base/how-it-works'))
         and not exists (select 1 from public.app_roles
                          where permissions ? 'mod:/knowledge-base/how-it-works'
                            and role not in ('admin','nsm','zoho_migration','technical_support')))))
,
    (162, 'A HandStock request goes to NSM', 'spare_needs_nsm() + spare_is_handstock() and the line guard (0210). The user: "For Handstock request - NSM has to approve the request." Before this ONE rule decided both middle stages -- spare_needs_review(item_status) = AMC or OGP -- and a HandStock request has NO MACHINE, so no item status, so the rule was FALSE: the RM''s approval stamped BOTH Commercial and NSM ''Auto-Approved'' in the same write and the line went straight to Stores. Replenishment left the building on one signature. The two stages stop sharing a rule because they no longer ask the same question: Commercial is AMC/OGP as before, NSM is AMC/OGP OR HandStock. THE RULE MOVED OUT OF THE STAGE FUNCTION AND INTO WHAT IS STAMPED, which is why spare_line_stage keeps its six arguments: SEVEN migrations call it (0016, 0025, 0031, 0055, 0116, 0118, 0154) and three define views whose current definitions live in the later files, so a seventh argument would be a lot of surface for one rule -- and a six-argument version left beside a seven-argument one answers the OLD rule, correctly-looking, for anything still calling it. The stage now reads the recorded columns alone, which is the more honest reading: a stage reports the decisions on the record rather than re-deriving from the cover whether a decision was required. THAT IS ONLY SAFE BECAUSE 0210 FIRST PINS TODAY''S MEANING INTO THE DATA -- every line the old rule waved through has ''Auto-Approved'' written into the columns it waved through, without a by/at, because nobody decided them and inventing an approver on a quality record is worse than an outcome with no name against it. Without that step every settled line would march backwards out of Stores into Commercial. THE ROW TESTS THE RULE AND THE GUARD: the rule alone would be decoration, since the RM would simply stamp NSM themselves in the same write, exactly as they legitimately may on a Call-Based CMC line. AND IT COUNTS ALL THREE GUARDS STEP 2 DROPS. The backfill has to switch off spare_request_lines_guard, spare_request_lines_dispatch_guard and spare_requests_stage_guard to write approval columns nobody decided, and this migration''s first version put back only the first two -- nothing caught it, because check:replay compares FUNCTIONS and the function was untouched; only the TRIGGER was gone. What that cost was measured, not guessed: an engineer holding spare.request alone is the requester, so sr_update lets them write their own request, and with that trigger off ONE update carried it past RM, Commercial, NSM and Stores to Received -- the per-line RBAC never ran because no line was touched. So the count is 3 and not 1: a migration that drops a guard to do its work and leaves it off is a class, not an incident. NO means HandStock replenishment goes out on one signature again, or one of the three guards is off the table. Restore: Spare_1.sql',
        (to_regclass('public.spare_requests') is null
         or (exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'public' and p.proname = 'spare_needs_nsm')
         and public.spare_needs_nsm('', 'HandStock')
         and public.spare_needs_nsm('AMC', 'Call Based')
         and not public.spare_needs_nsm('CMC', 'Call Based')
         and not public.spare_needs_commercial('')
         and (select count(*) from pg_trigger
               where not tgisinternal
                 and (tgrelid, tgname) in (
                   (to_regclass('public.spare_request_lines'), 'spare_request_lines_guard'),
                   (to_regclass('public.spare_request_lines'), 'spare_request_lines_dispatch_guard'),
                   (to_regclass('public.spare_requests'),      'spare_requests_stage_guard'))) = 3)))
,
    (163, 'Who dispatched a stock out is stamped, not sent', 'my_display_name() + the spare_dispatches_stamp_actor trigger (0211). Reported from use: "dispatched_by -- Is not actually taking the Name based on the USer. Kasturi is Dispatching whereas it still shows Jagadesh." THE NAME ON A DELIVERY CHALLAN IS DATA, and it came from the CALLER -- dispatch_spare_lines(..., p_actor) writes whatever the app sent into spare_dispatches.dispatched_by, and the line rows copy it from there. So a fault in the app was a fault on a document that leaves the building with the company''s mark on it. And the app was sending the wrong thing: SpareDispatch.tsx read user?.name, and the User type has no `name` -- it has fullName. It type-checked ONLY because BaseRecord carries an index signature, so the value was undefined at runtime every time and fell through to the email, with no error anywhere. THE SAME RULE AS A CALL''S REGISTRANT (0113/0114): a caller-supplied value is DISCARDED, not refused -- refusing makes an honest client fail, discarding makes a buggy one harmless. A TRIGGER RATHER THAN A REWRITE, and that is the design: this migration''s first draft edited dispatch_spare_lines against 0027''s version, which is FOUR revisions out of date -- the live one carries partial dispatch (per-line quantities, the outstanding balance, the refurbished flags, the spare_dispatch_lines rows) and a tidied copy of the old body would have silently deleted all of it. AN ADMINISTRATIVE CONNECTION HAS NO SESSION, so there the supplied value is kept: blanking it would lose the only record of who booked the stock out. NOTHING ALREADY DISPATCHED IS REWRITTEN. NO means a delivery challan can name somebody who did not send it. Restore: Spare_1.sql',
        (to_regclass('public.spare_dispatches') is null
         or (exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'public' and p.proname = 'my_display_name')
         and exists (select 1 from pg_trigger
                      where tgrelid = to_regclass('public.spare_dispatches')
                        and tgname = 'spare_dispatches_stamp_actor' and not tgisinternal))))
    -- NOT A ROW HERE: the missing "Monthly" payment schedule. It was a fault in
    -- the FORM (a picker with three of the sheet's four values and no free-text
    -- fallback), not in the database -- contract_entries.payment_schedule is
    -- free text and always accepted it. A row that can only ever answer yes is
,
    (164, 'A blank name is not a manager', 'visible_engineer_names() refuses to recurse from an empty name (0212). Reported from use: "Why is a Regional Manager able to see everyone''s call and every spare request?" The function walks the directory DOWNWARDS from the caller -- everyone whose reporting_manager or regional_manager is the caller, then everyone under them -- and the walk matched on name equality with NOTHING excluding the empty string from either side. So a caller whose own user_directory row has a blank name asked for everyone whose manager is '''' and got every row with no manager recorded. That is the shape a partial import, a trimmed cell or a row keyed only by email leaves behind. MEASURED ON A FIXTURE, BOTH WAYS: with the name present a regional manager saw his three and himself; with it blank he saw two STRANGERS and lost one of his own, because the root no longer matched the people who name him. The second list is the dangerous one -- it is not obviously wrong, it just looks like a different region, and nobody reading it could tell. THE FIX ONLY EVER NARROWS: a tree node with a blank name stops recursing, so a caller the directory cannot name sees no team at all -- the honest answer, and they still see their own work through the read policies'' other branches, which match on user id and email rather than on name. The comparison itself is left exactly as it was: adding btrim() to both sides would also make '' HARSH RM '' match ''HARSH RM'', which is a WIDENING and a different decision. NO means a manager with no name on the directory sees strangers'' calls and spare requests. Restore: user_directory.sql',
        (to_regprocedure('public.visible_engineer_names()') is null
         or pg_get_functiondef(to_regprocedure('public.visible_engineer_names()')) ~ 'btrim\(coalesce\(t\.name'))
,
    (165, 'Stores and Spare Coordinator see every row', 'data.view_all merged into stores_incharge and spare_coordinator, and INTO NOBODY ELSE (0213). The user, 2026-09-18: "data.view_all --- Stores In Charge, Spare Co-ordinator should be able to view all Rows." THE ROW CHECKS BOTH HALVES, because a grant is two statements: everyone named holds it, and nobody else does. The second is the one that matters here -- the user''s standing rule is that Regional Manager, Reporting Manager and Engineer are exactly as they set them, so the second half names those three explicitly and fails if any of them picks it up. It does NOT police a whitelist of everyone else: technical_support and zoho_migration hold data.view_all legitimately from 0145, and the first version of this row asserted against a fixed list and therefore read NO on a perfectly correct database -- which is the one thing a row here must never do. Commercial was named in the same message as a MODULE being worked on rather than a role to grant, so it is deliberately not included and is checked against. WHAT THIS DOES AND DOES NOT CHANGE: both roles ALREADY pass can_view_all_calls(), which names them directly, and every policy in this database consulting data.view_all consults that function too -- all three of them (handstock_opening, spare_consumption_history, spare_issue_history). So the grant is belt and braces: it states the intent on Roles & Permissions and keeps working for a role KEY that is not one of the six hard-coded names. IF ROWS ARE STILL MISSING AFTER THIS THE PERMISSION WAS NOT THE CAUSE -- both routes read profiles.role, so somebody whose profile says ''stores'' rather than ''stores_incharge'' matches neither; _who_can_this_person_see.sql row 2 prints what their profile actually holds. A role with ZERO permissions is skipped on purpose, since an empty array means not-configured and writing one key into it switches the engineer fallback off. NO means those two cannot see every row, or somebody else can. Restore: rbac.sql',
        (to_regclass('public.app_roles') is null
         or (not exists (select 1 from public.app_roles
                          where role in ('stores_incharge', 'spare_coordinator')
                            and jsonb_array_length(permissions) > 0
                            and not (permissions ? 'data.view_all'))
         and not exists (select 1 from public.app_roles
                          where permissions ? 'data.view_all'
                            and role in ('rgm', 'rm', 'engineer')))))
,
    (166, 'A spare needs a visit behind it', 'the zz_consumption_needs_visit trigger on spare_consumption (0214). The user, 2026-09-18: "Visit Entry Date is Empty, Visit Date & Time is Empty -- No Consumption should be accepted without these Details." Those two columns are NOT stored on the consumption row: consumption_report reaches them with a LEFT JOIN to the latest visit (Visit Entry Date is reports.updated_at, Visit Date & Time is reports.visit_at), so both are blank for exactly one reason -- the call has no row in reports and the visit was never filed. A consumption line then records a part fitted on a visit that, as far as this system is concerned, did not happen. IT DOES NOT BREAK THE NORMAL PATH, which was the thing to establish before writing any guard: Call Reporting saves the VISIT first and the spares second, so by the time a spare is inserted the report row exists and every ordinary save passes untouched. WHAT IT DOES STOP is the BULK CONSUMPTION UPLOAD for rows whose call has no visit (a RECONCILIATION is exempt since 0243 -- row 186) -- deliberate, and worth saying plainly rather than discovering: those rows are refused rather than landing blank. Genuinely historical consumption has its own table, spare_consumption_history, which this does not touch. It runs LAST among the before-insert guards (the zz_ prefix) so a typo''d UCN still gets consumption_reconcile_guard''s "No call found with UCN -- check the number", which is the better answer when the call does not exist at all. EXISTING ROWS ARE NOT REWRITTEN -- an insert-time rule applied backwards to a quality record would invent a visit that did not happen, which is worse than a blank that is true; _consumption_without_a_visit.sql lists them. NO means a spare can still be booked against a call nobody has visited. Restore: HandStock_X.sql',
        (to_regclass('public.spare_consumption') is null
         or exists (select 1 from pg_trigger
                     where tgrelid = to_regclass('public.spare_consumption')
                       and tgname = 'zz_consumption_needs_visit' and not tgisinternal)))
,
    (167, 'The report''s visit dates have three sources, in order', 'consumption_report + imported_ts() (0215). Two asks on 2026-09-18: "Map the first booked date to Visit Entry Date, Visit Date & Time", then "For Imported Data - I need the Visit Entry Date; Visit Date & Time as in from the Import." THE ORDER IS THE RULE: the REAL visit first, then what the FILE said, then the first booking on that call. An imported date is a recorded fact from the system the data came out of; the first booking is only an approximation, so it goes last, and a real visit beats both. WHERE THE IMPORTED VALUES ARE: the Consumption upload maps Visit Date & Time straight onto created_at, so the first-booked fallback was already surfacing that one; everything it does not map falls into `data` keyed by the header as typed, which is where Visit Entry Date lands. imported_ts() reads it with case and punctuation squashed, so VISIT_ENTRY_DATE is the same column -- and returns NOTHING rather than raising on a cell holding "n/a", because a bare cast there would not spoil one cell, it would take the WHOLE REPORT down. The view also gains "Visit UID" at the END (create or replace can only append), which stays blank on rows with no visit: a date can be approximated and an identifier cannot. NO means the two visit columns are blank again on every row whose call was never visited. Restore: performance.sql',
        (to_regclass('public.consumption_report') is null
         or (to_regprocedure('public.imported_ts(jsonb,text)') is not null
         and exists (select 1 from information_schema.columns
                      where table_schema = 'public' and table_name = 'consumption_report'
                        and column_name = 'Visit UID')
         and pg_get_viewdef(to_regclass('public.consumption_report'), true) ~ 'imported_ts')))
,
    (168, 'The spare line guard still carries all six of its rules', 'spare_request_lines_guard() (0016 -> 0036, repaired by 0217). 0210 rewrote this function to add the HandStock NSM rule and rebuilt its body from an OLD revision: three rules went in and three came out. It kept RM, Commercial and NSM approval and silently lost the dispatch permission, the rejection permission, the whole RECEIPT block and the parts rule. MEASURED, not reasoned about -- on a database built from every migration, an engineer marked a line RECEIVED that had never been dispatched (UPDATE 1, no refusal, stage straight to Received), a DIFFERENT engineer acknowledged somebody else''s spare, and any engineer could change the PART or QUANTITY on another engineer''s line, which no test covered at all. WHY NOTHING SAW IT: check:replay compares each bundle against all.sql and both are built from the same migrations, so a function truncated in the migration is truncated identically in both and they agree perfectly. The suite DID fail and the validation record named the WRONG two expectations, because the harness pairs each expect ERROR with the next error IN ORDER -- two guards stopped firing early in the file, so every later pairing shifted and the report blamed the last two labels. THIS ROW COUNTS THE RULES rather than reading the file: six raise-exception clauses, named individually, so a rewrite that drops any one of them answers NO here however plausible the file looks. It is the 0211 lesson a second time -- READ A FUNCTION OUT OF THE DATABASE BEFORE REPLACING IT, not out of the migration that first created it. NO means receipt, dispatch, rejection or the parts rule is unguarded. Restore: Spare_1.sql',
        (to_regprocedure('public.spare_request_lines_guard()') is null
         or (pg_get_functiondef(to_regprocedure('public.spare_request_lines_guard()')) ~ 'spare.approve_rm'
         and pg_get_functiondef(to_regprocedure('public.spare_request_lines_guard()')) ~ 'spare.approve_commercial'
         and pg_get_functiondef(to_regprocedure('public.spare_request_lines_guard()')) ~ 'spare.approve_nsm'
         and pg_get_functiondef(to_regprocedure('public.spare_request_lines_guard()')) ~ 'dispatch / DC requires'
         and pg_get_functiondef(to_regprocedure('public.spare_request_lines_guard()')) ~ 'recording a rejection requires'
         and pg_get_functiondef(to_regprocedure('public.spare_request_lines_guard()')) ~ 'only be acknowledged after it is dispatched'
         and pg_get_functiondef(to_regprocedure('public.spare_request_lines_guard()')) ~ 'may acknowledge it'
         and pg_get_functiondef(to_regprocedure('public.spare_request_lines_guard()')) ~ 'may change its parts')))
,
    (169, 'Product Database 2.0', 'product_database_v2 + machine_key() + contract_cover_code() + cover_period_end() (0218). The user, 2026-09-20: "All unique product+serial no should be listed [Warranty Sale Details, Contract Details, Additional Entries], then arrange these sources + Ownership Transfer to come to a conclusion on the Party, Warranty period, contract period, then derive the item status." IT DOES NOT REPLACE public.products OR machine_cover -- the ask was explicit ("Do Not disturb the current product Database") -- so this row checks the NEW view exists and says nothing about the old one. THREE PLACES IT DELIBERATELY DIFFERS FROM machine_cover, each of which is why a second view exists rather than an edit to that one: (1) it keys on PRODUCT + SERIAL, where machine_cover keys on lower(btrim(serial)) alone -- src/lib/machine.ts says why that is wrong, "the install base has eleven machines numbered 219", and a serial-only key merges them into one row wearing one machine''s cover; (2) it reads FIVE registers, where machine_cover reads two -- Additional Entries (0073, the machines recovered by hand precisely because the registers missed them) and Ownership Transfer (0072) are not consulted there at all, so a machine that changed hands still reads as the original buyer''s; (3) WARRANTY DECIDES BEFORE CONTRACT, where machine_cover asks the contract first -- the user''s rule, and it changes the answer for every machine inside both, because a machine in warranty is not being billed under its contract. cover_period_end() reproduces addPeriod()''s JAVASCRIPT month overflow (31-Jan + 1 month is 2-Mar, not 27-Feb): Postgres clamps where JS rolls forward, and 26 of 458 start/period combinations disagree if you use a plain interval -- proved against the app rather than reasoned about. A contract whose type is blank reads CONTRACT (TYPE NOT RECORDED) rather than machine_cover''s guess of CMC, because a guess written into a quality record is worse than a value that reads as odd. NO means the 2.0 view or one of its three functions is missing; the old Product Database is unaffected either way. Restore: product_database_2.sql',
        (to_regclass('public.product_database_v2') is not null
         and to_regprocedure('public.machine_key(text,text)') is not null
         and to_regprocedure('public.contract_cover_code(text)') is not null
         and to_regprocedure('public.cover_period_end(date,numeric)') is not null)),
    (170, 'Product Database 2.0 is MATERIALISED', 'product_database_v2_mv + machine_install_start() + refresh_product_database_2() + product_database_v2_state (0220). REPORTED FROM USE, 2026-09-20: the screen came back empty under "Load failed: canceling statement due to statement timeout". MEASURED on a database built from every migration and loaded to the live project''s order of magnitude, as postgres and again under RLS as authenticated: count(*) 164 ms without RLS and 1,361 ms with it, and ONE PAGE of the screen''s own read (select *, order by machine_key, limit 1000) 2,936 ms. The screen PAGES the view, so all five registers were re-derived for every page -- ten pages is ~30 s, and a single page already exceeds Supabase''s statement timeout on live volumes. WHERE IT WENT: the installation-call lookup alone measured 24 ms without RLS and 1,255 ms with it, FIFTY-TWO TIMES, because calls is the one source whose read policy is per ROW (can_view_all_calls() OR mine OR my team''s, and the team branch walks user_directory recursively) -- the other four have whole-table predicates that cost the same on one row or a million. TWO PARTS, AND THE FIRST IS ABOUT CORRECTNESS: machine_install_start() is SECURITY DEFINER because a machine''s warranty start is a fact about the MACHINE, not about who is looking -- through the per-row policy two people got DIFFERENT warranty dates for the same machine and the one who could not see the installation call silently got the selling register''s date instead. Second, the derivation is materialised: the definer function alone took a page to 1,764 ms, still hopeless, because the cost is re-deriving every machine out of eight tables on every page. With the matview and a unique index on machine_key the same reads measure 5 ms, 3 ms and 6 ms. THE GATE IS KEPT: a matview carries no RLS, so product_database_v2 stays a security_invoker view over it with the SAME whole-table predicate as sale_items_read (masters.view OR cover.edit OR admin), the narrowest of its sources -- proved by measurement, an engineer holding neither reads 0 rows and is refused the rebuild. The matview is granted to NOBODY. THE FIGURES ARE AS OF THE LAST REBUILD and refreshed_at is published as a column so the screen can date them. 0221 THEN REMOVED THE GATE 0220 INVENTED. It was the only screen in its family with a permission predicate of its own, and it broke: a security_invoker view over a REVOKED matview refused everybody, and the user asked the right question -- "how does a Super Admin not have access to something???". They do. Four of the five sources assembled here are already readable by any signed-in user (products -- the OLD Product Database -- product_additional_entries, ownership_transfers and machine_cover, which publishes the same machine and cover facts to everyone), so the screen is gated where every other screen is: by mod:/product-database-2 (0219). NO means either the speed fix or that repair is missing, and on a project that ran 0220 alone the screen REFUSES EVERY READER. Restore: product_database_2.sql',
        (to_regclass('public.product_database_v2_mv') is not null
         and to_regclass('public.product_database_v2_state') is not null
         and to_regprocedure('public.machine_install_start()') is not null
         and to_regprocedure('public.refresh_product_database_2()') is not null
         -- AND THE VIEW CAN READ ITS OWN STORAGE. 0220 revoked this while
         -- leaving the view security_invoker -- which reads AS THE CALLER --
         -- so it refused EVERY reader, administrators included, with
         -- "permission denied for materialized view". A project that ran 0220
         -- and not 0221 has all four objects above and a screen that refuses
         -- everybody, so the four are not enough to answer this row.
         -- Since 0465 (re-scan F-10) it reads it through the GATE, which
         -- the API role may read and the stored copy itself it may not.
         and has_table_privilege('authenticated','public.product_database_v2_gate','select')
         and not has_table_privilege('authenticated','public.product_database_v2_mv','select'))),
    (171, 'Product Database 2.0 is ALIVE, and its status is not stored', 'product_database_v2_state.stale + pdv2_mark_stale() on 8 sources + refresh_product_database_2_if_stale() (0223), and the cover status computed on READ (0222). TWO FAULTS IN 0220, BOTH FOUND BY THE USER ASKING "Should I Re-build it everytime?". FIRST: item_status, item_status_reason, warranty_state and contract_state all read current_date, and a MATERIALISED VIEW EVALUATES ITS EXPRESSIONS AT REFRESH TIME AND STORES THE ANSWER -- so every machine''s cover was frozen at whenever somebody last pressed Rebuild. A warranty lapsing overnight went on reading WGP indefinitely, beside a "Built <time>" caption that looks like it accounts for exactly this and does not. Measured on a loaded fixture: 209 machines of 10,000 wrong after thirty days, ~2% a month, silently. The four are computed on every read now and the matview no longer mentions current_date at all -- asserted on the DEFINITION rather than on a value, because a value read the day it was built agrees either way, which is precisely why it shipped. SECOND: "alive data" (the user) cannot mean a button somebody has to remember, least of all on a screen about to become the primary product list. The five registers plus the installation calls and feedback now MARK IT STALE on change -- a STATEMENT-level trigger, so a 12,000-row upload costs ONE flag write rather than 12,000, a structural property of "for each statement" and not an optimisation to hope for -- and pg_cron rebuilds every five minutes ONLY IF something moved. The refresh is deliberately NOT fired from the trigger: that would rebuild once per statement of a bulk load and make somebody''s upload wait on it. NO means the screen still needs rebuilding by hand, or still freezes its cover status at the last rebuild. Restore: product_database_2.sql',
        (to_regprocedure('public.refresh_product_database_2_if_stale()') is not null
         and to_regprocedure('public.pdv2_mark_stale()') is not null
         and exists (select 1 from information_schema.columns
                      where table_name = 'product_database_v2_state' and column_name = 'stale')
         -- The status must NOT be stored: a matview mentioning current_date
         -- freezes it at the last rebuild.
         and not exists (select 1 from pg_matviews
                          where matviewname = 'product_database_v2_mv'
                            and definition ilike '%current_date%'))),
    (172, 'Solved Without a Report', 'solved_without_report + mod:/missing-visit-reports on the three admin roles (0224). The user, 2026-09-20: "Create a Report - Call is Solved, but Report or Visit Entry is missing - View only for Admins and Super Admins." It is the list that says WHICH visits to re-upload, and it exists because the alternative was loading every report again and hoping. FOUR GAPS, NOT ONE, because each needs a different fix and a report that lumps them together cannot be acted on: no visit row at all; a visit with no visit_at; a visit with no manual_report; and an ENTRY DATE THAT IS THE IMPORT MOMENT. That last one is the interesting case. reports.updated_at is NOT NULL and DEFAULTS TO now(), so a file with no Visit Entry Date does not leave a blank -- it silently takes the moment of the import, and the gap CANNOT be found by looking for a null. A test written to check the null case is what proved it. So the report looks for the signature instead: how many visits share that timestamp TO THE MICROSECOND. Twenty-five visits genuinely entered at the same instant does not happen; a batch load does. The count is published as a column either way, so the reader sees the evidence rather than only the verdict. It matters because updated_at is what decides a call''s status -- 0032 takes the LATEST ENTRY -- so a whole batch sharing one stamp lets an arbitrary row decide every call in it. A call''s row lists EVERY gap it has rather than the first: being told, fixing it, and being told the next is three round trips for one call. "Solved" includes "Solved - Report Pending" and the row says which, because they are different findings -- Report Pending is the system stating a known absence, a plain Solved with no report is the system contradicting itself. THE VIEW INVENTS NO PERMISSION RULE: it is security_invoker, so the ordinary call policies decide the rows, and it is the SCREEN that is restricted, by the module key. FILED IN THE `reports` BUNDLE rather than `daily_review` because a view is resolved AT CREATION and daily_review runs first in ALL_ORDER. NO means the report is missing, or its key reaches nobody -- which on a project in use is the same as missing, since a code default applies only to a role with no stored permissions. Restore: reports.sql',
        (to_regclass('public.solved_without_report') is not null
         and exists (select 1 from public.app_roles
                      where role = 'admin' and permissions ? 'mod:/missing-visit-reports'))),
    (173, 'Data Export', 'exportable_tables() + is_exportable_table() + mod:/data-export on admin AND technical_support (0227, 0228). The user, 2026-09-22: "I need to Export CSV only. Maybe I can select the Tables." The screen lists the public tables with an ESTIMATED row count and downloads the chosen ones as one ZIP of CSV files, READ THROUGH THE ORDINARY API AS THE PERSON SIGNED IN -- so an export holds exactly the rows that person is entitled to see, which is the property that makes it safe to put on a menu. exportable_tables() returns NAMES AND COUNTS ONLY and returns nothing at all to a caller who is not an administrator; the audit trails are withheld from it, because a copy of the record of what everyone did, sitting on a laptop, is a liability rather than a backup. THE COUNTS ARE ESTIMATES FROM THE PLANNER and the screen says so -- a count(*) over sixty tables to paint a picker would scan the database every time it opens, which is 0099 again. IT IS ITS OWN BUNDLE, AND THAT WAS LEARNED THE HARD WAY: filed under call_requests, the screen shipped before its migration was applied and the first person to open it got "Could not find the function public.exportable_tables without parameters in the schema cache", with the only remedy on offer being a replay of a 40-file bundle against a live project -- the thing that has taken locks here before. NO means the screen is live and its database side is not, which is exactly what the user reported. Restore: data_export.sql',
        (to_regprocedure('public.exportable_tables()') is not null
         and to_regprocedure('public.is_exportable_table(text)') is not null
         and exists (select 1 from public.app_roles
                      where role = 'admin' and permissions ? 'mod:/data-export'))),
    (174, 'Scheduled export: what and when, never where', 'export_schedules + export_runs + export_run_due_at() + due_export_schedules() + the zz_export_schedule_guard trigger (0228). The user, 2026-09-22: "Or can we have Scheduled Export option in the UI itself so that i will schedule which ever is necessary." THERE IS NO DESTINATION COLUMN, AND THAT IS THE WHOLE DESIGN. The first attempt held the delivery address in a settings row and was refused as an exfiltration primitive -- rightly: it made the nightly copy of the entire customer base redirectable by any administrator, silently, with nothing on any screen looking different the next morning. So WHICH TABLES and AT WHAT TIME are data an administrator edits, and WHO RECEIVES IT is a secret on the Edge Function (EXPORT_TO), set with the CLI by somebody holding the project keys -- a different person through a different channel. THE SECOND CONTROL IS ON THE NAMES: the job reads with the service role, past RLS, because a schedule has no signed-in person behind it, so an unchecked name here would be a way to mail out record_audit. is_exportable_table() is ONE rule, shared with the picker, applied by a trigger on every insert and update. WHEN A SCHEDULE IS DUE IS SQL RATHER THAN JAVASCRIPT, because the Edge Function is the one part of this system no suite here can run: export_run_due_at() returns the MOST RECENT due instant and the job compares it with last_run_at, so a night the container was restarting is caught up at the next tick instead of lost, and nothing is ever sent twice. Asia/Kolkata throughout -- the job runs in UTC and would otherwise fire five and a half hours early and look correct doing it. export_runs is READ-ONLY through the API even to an administrator: what left the building cannot be tidied from a screen. NO means the schedules cannot be saved, or the poke finds nothing to send. Restore: data_export.sql',
        (to_regclass('public.export_schedules') is not null
         and to_regclass('public.export_runs') is not null
         and to_regprocedure('public.due_export_schedules()') is not null
         and exists (select 1 from pg_trigger
                      where tgname = 'zz_export_schedule_guard' and not tgisinternal)
         -- The run history must stay un-writable through PostgREST: the job
         -- holds the service role, which is not subject to this grant.
         and not has_table_privilege('authenticated','public.export_runs','insert')
         and not has_table_privilege('authenticated','public.export_runs','delete'))),
    (175, 'Feedback Without a Report', 'feedback_without_report + is_report_completed() + mod:/feedback-without-report on the three admin roles (0229). The user, 2026-09-22: "If a Customer Feedback is Present for the Said Call, there should be a Report which is Solved - Report Completed. If it is not Present then list it." A feedback form is filled in AFTER a visit, so its existence is evidence the work happened; the completed report is the record of what was done, and a call carrying one without the other is a visit that was never written up -- a gap invisible from either record on its own, because neither is wrong in itself. FOUR FINDINGS, NOT ONE, each needing a different fix: the feedback records no UCN (listed rather than dropped, since a report about missing records must not itself drop records); no call carries that UCN; the call has no visit at all; or the call has visits and none is the completed one. That last is the commonest and the row carries latest_visit_status beside it, so "Solved - Report Pending" -- the system stating a known absence -- is distinguishable from "Unsolved", which is a different problem. THE STATUS IS MATCHED ON ITS LETTERS AND DIGITS RATHER THAN AS A STRING, and that is not defensive coding: the 378-row export this was written for carried "Solved - Report Completed " WITH A TRAILING SPACE in every row, so a string comparison would have reported every one of those calls as missing its report. is_report_completed() reduces to lower-case alphanumerics and isCompletedVisit() in src/lib/reportMapping.ts is the client copy. ANY visit reading completed satisfies it, not the latest one -- a call written up and then re-visited still has its report. security_invoker, so the ordinary call and feedback policies decide the rows; the SCREEN is what is restricted, by the module key. NO means the report is missing, or its key reaches nobody -- which on a project in use is the same as missing, since a code default applies only to a role with no stored permissions. Restore: feedback_checks.sql',
        (to_regclass('public.feedback_without_report') is not null
         and to_regprocedure('public.is_report_completed(text)') is not null
         -- The spelling that actually arrives. A row asserting only that the
         -- function EXISTS would pass on a naive string comparison.
         and public.is_report_completed('Solved - Report Completed ')
         and not public.is_report_completed('Solved - Report Pending')
         and exists (select 1 from public.app_roles
                      where role = 'admin' and permissions ? 'mod:/feedback-without-report'))),
    (176, 'KYC records on a party', 'parties.kyc_docs + parties_kyc_docs_is_list + party_kyc_verified() (0231). The user, 2026-09-22: "In Party Master, add a provision to attach the KYC records. If the customer is already KYC Verified, then display as KYC Verified so that commercial department can proceed with Sale Entry and Installation call." 0201 gave a party a KYC STATUS, a note, and a stamp of who verified it and when; what it did not give it is the EVIDENCE -- the GST certificate, the PAN card, the registration somebody looked at before writing "Verified". A verification with no record behind it is an assertion, and Commercial, who relies on it before a sale entry and an installation call, cannot check it. A JSONB LIST ON THE PARTY RATHER THAN A TABLE, because of what an attachment IS here: the file lives in Drive, so the column holds a link and a name, and a table of two text columns with its own policies and cascade buys nothing over a list read and written exactly when the party is. Each entry records WHO attached it and WHEN -- a KYC record whose provenance is unknown is the same problem one step along. THE CHECK CONSTRAINT IS NOT DECORATION: a single object written here by a mistaken client would make every reader''s jsonb_array_elements fail rather than show nothing, so the column refuses anything that is not a list. VERIFIED IS VERIFIED WHETHER OR NOT A FILE IS ATTACHED, and party_kyc_verified() says so in one place so the screen offering a Sale Entry and the screen listing what Commercial is waiting on cannot answer differently about one customer; the inference never runs the other way, since attaching a file is not a decision. NO means the records cannot be attached at all. Restore: masters.sql',
        (exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'parties' and column_name = 'kyc_docs')
         and exists (select 1 from pg_constraint where conname = 'parties_kyc_docs_is_list')
         and to_regprocedure('public.party_kyc_verified(text)') is not null
         -- The rule itself, not merely the function''s existence.
         and public.party_kyc_verified('Verified')
         and public.party_kyc_verified('  verified ')
         and not public.party_kyc_verified('Pending'))),
    (177, 'A call request can be corrected until it becomes a call', 'call_request_content_frozen() + zz_call_request_content_frozen on call_requests (0232). The user, 2026-09-22: "Add a Provision in Call Request for me to edit it." A request is typed in the field, often from a phone, and the serial, the model or the customer is what is most often wrong; until now the only way to fix one was to CANCEL IT AND RAISE ANOTHER, which loses the original timestamp and leaves two rows for one request. THE PERMISSION ALREADY EXISTED and is not widened: cr_read/cr_update (0003) let calls.create, pending.register or the person who RAISED it write the row. What was missing was a form and one control. THE CONTROL: once a request has become a call, its CONTENT is frozen -- the call carries the customer, the machine and the complaint from that moment and the call is what everything downstream reads, so correcting the request afterwards would leave two records disagreeing about one machine. IT FREEZES THE CONTENT AND NOT THE DISPOSITION, which is why it is a trigger and not a policy: registering writes ucn/status/actioned_by/actioned_at and cancelling writes status/cancel_reason/cancelled_at, so a rule that froze the whole row would refuse the very updates that answer a request -- it would look correct and break the workflow. A TRIGGER RATHER THAN A CLIENT RULE because cr_update lets the raiser write their own row, and a control that lives only in the form is one a direct API call walks past. The message NAMES the fields it refused; the first version appended to a text[] with no cast, so Postgres chose array||array and raised "malformed array literal" -- it refused the write either way, which is exactly why a test of the refusal alone would have passed it. NO means a request that has become a call can still be edited underneath it. Restore: call_requests.sql',
        (to_regprocedure('public.call_request_content_frozen()') is not null
         and exists (select 1 from pg_trigger
                      where tgname = 'zz_call_request_content_frozen' and not tgisinternal))),
    (178, 'An installation call says INSTALLATION CALL, in one spelling', '"INSTALLATION CALL" is on the Standard Complaint master, and no INSTALLATION call is still carrying the old words "Installation Calls" (0233). The user, 2026-09-23: "STANDARD COMPLAINT= INSTALLATION CALL , Reported Complaint= INSTALLATION CALL". THIS ROW EXISTS BECAUSE THE VALUE IS A DIMENSION, not a label: every count, filter and frequent-failure match groups by Standard Complaint, so two spellings do not read as a typo -- they split the total in half and the reader believes both halves. THE MASTER IS THE HALF THAT IS EASY TO FORGET: that field takes NO free text (the user''s standing rule), so a value the master has not got is one nobody can choose and one a call opened in the form cannot show. IT IS SEEDED UNDER WHICHEVER NAME THIS PROJECT USES -- listMaster reads both `complaint` and `standardComplaint` -- because which one a project was seeded with is a fact about the data. THE OLD MASTER ROW IS LEFT WHERE IT IS: it is not a record, but removing it would stop the picker offering a value historical calls still carry, and a filter built on it would silently return nothing. A FIELD CALL SAYING "Installation Calls" IS NOT TOUCHED and this row does not test it -- those are somebody''s own words on their own call, and rewriting a quality record this application did not write is a different act needing a different reason. NO means new calls and old ones disagree, and every installation count is split. Restore: sales_contracts.sql',
        (to_regclass('public.masters') is null
      or (exists (select 1 from public.masters
                   where name in ('complaint', 'standardComplaint')
                     and upper(btrim(regexp_replace(value, '\s+', ' ', 'g'))) = 'INSTALLATION CALL')
          and (to_regclass('public.calls') is null
            or not exists (select 1 from public.calls
                            where upper(coalesce(call_type, '')) like 'INSTALL%'
                              and upper(btrim(regexp_replace(coalesce(standard_complaint, ''), '\s+', ' ', 'g'))) = 'INSTALLATION CALLS'))))),
    (179, 'INST Call holds a call number or nothing', 'is_call_number(), the inst_call_repair_log, and zz_sale_item_inst_call_guard on sale_items (0234). The user, 2026-09-23: "Yes clear the placeholder and map the UCN there." The AppSheet cover export fills INST Call with the literal words "To Check" -- the sheet saying NOBODY HAS LOOKED YET, which is the opposite of "this machine has its installation call" -- and coverImport copies the cell straight through, so a large part of sale_items carried it. It read as a call number to every screen that asked whether a machine had one, which is what hid the + Installation call button on almost the whole register. THE TRIGGER IS THE PART THIS ROW REALLY TESTS, and it is not about tidiness: coverImport UPSERTS on uid, so re-importing the AppSheet file overwrites inst_call with whatever the cell says -- undoing the repair, and worse, replacing the UCN of any call raised in the app since that file was exported with a placeholder, leaving the call orphaned with nothing recording the loss. So the guard DISCARDS a value that is not a call number (the 0113/0114 rule: refusing makes an honest importer fail on a file it cannot help, discarding makes a careless one harmless) and NEVER lets a real UCN be replaced by a blank. It still allows one UCN to replace another, because that is somebody correcting a mapping. NOTHING WAS THROWN AWAY: inst_call_repair_log keeps every old value beside the new one with the reason, and a machine that has TWO installation calls is named there rather than silently blanked -- it is cleared like any other, since "To Check" is not a call number whatever else is true, but it is the one that would otherwise be offered a button raising a THIRD call. NO means the placeholders are back, or a re-import can wipe a UCN. Restore: sales_contracts.sql',
        (to_regprocedure('public.is_call_number(text)') is not null
         and public.is_call_number('26I23I0080')
         and public.is_call_number('  26i23i0080 ')
         -- The words this exists to reject. A row asserting only that the
         -- function EXISTS would pass on a function that returns true.
         and not public.is_call_number('To Check')
         and not public.is_call_number('To Link')
         and not public.is_call_number('')
         and to_regclass('public.inst_call_repair_log') is not null
         and exists (select 1 from pg_trigger
                      where tgrelid = to_regclass('public.sale_items')
                        and tgname = 'zz_sale_item_inst_call_guard'
                        and not tgisinternal)
         and (to_regclass('public.sale_items') is null
           or not exists (select 1 from public.sale_items
                           where btrim(coalesce(inst_call, '')) <> ''
                             and not public.is_call_number(inst_call))))),
    (180, 'Product Database: Item Status and Service Engineer are WORKED OUT', 'the product_database view (0235). The user, 2026-09-23: "Item Status should be a calculated value ... Service Engineer name should be a calculated value. It should always come from Party Master." THE COMPARISON IS READ AS >= TODAY, NOT <=: taken literally an EXPIRED warranty would read WGP and a machine covered by both would read OGP, every one of the three inverted, and OGP is plainly the fallback for a machine covered by nothing. 0036''s sync_product_cover already compared with >= current_date. A VIEW AND NOT A COLUMN, because Item Status compares two dates with TODAY -- a stored answer is right the day it is written and wrong afterwards, which is exactly what 0222 had to correct on Product Database 2.0 where a frozen cover status left 209 machines of 10,000 wrong after thirty days, silently. The engineer is the same argument: the Party Master is the master, so a copy on the machine is a second answer that goes stale the moment the customer''s engineer changes. WARRANTY DECIDES BEFORE CONTRACT, so the two Product Databases now agree (0218); the type comes from the contract THE MC NUMBER NAMES, down to that machine''s own line, and a contract with no type reads CONTRACT (TYPE NOT RECORDED) rather than 0036''s guess of CMC. THE TABLE IS UNTOUCHED -- every importer still writes public.products, and the stored values are kept beside the computed ones as item_status_keyed / service_engineer_keyed so the migrated system''s answer can be compared rather than quietly replaced. THE ROW TESTS THE RULE, NOT THE VIEW''S EXISTENCE: a view that exists and answers the old way reads as covered. NO means the register shows a stored status that decays and an engineer that can disagree with the Party Master. Restore: product_database_2.sql',
        (to_regclass('public.product_database') is not null
         and exists (select 1 from pg_views where schemaname='public' and viewname='product_database')
         -- security_invoker, or the register reads as its owner.
         and exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
                      where n.nspname='public' and c.relname='product_database'
                        and c.reloptions::text ilike '%security_invoker=on%')
         -- THE RULE, ASSERTED ON THE DEFINITION, and for 0222's reason: this
         -- report cannot insert a machine to ask about, and a view read on a
         -- register that happens to hold no expiring cover agrees either way.
         -- Three things, because a view that exists and answers the OLD way
         -- reads as covered: warranty is tested BEFORE the contract, the
         -- fallback is OGP, and the engineer comes from the Party Master.
         and (select pg_get_viewdef(to_regclass('public.product_database'), true)) ~
             'warranty_end >= CURRENT_DATE[\s\S]*contract_end >= CURRENT_DATE'
         and (select pg_get_viewdef(to_regclass('public.product_database'), true)) like '%''OGP''::text%'
         -- The engineer comes from the PARTY MASTER, joined on the same key
         -- party_service_engineer() uses. It was a per-row call to that
         -- function until the timeout (0236) made a join necessary; what has
         -- to stay true is WHERE the value comes from, not how it is fetched.
         and (select pg_get_viewdef(to_regclass('public.product_database'), true)) ~
             'JOIN parties [a-z]+ ON [a-z]+\.name_key = lower\(btrim'
         -- ...AND ASKED OF THE ROWS, not of the text. Postgres renders
         -- `p.service_engineer as service_engineer` as a bare
         -- `p.service_engineer,` -- it drops a redundant alias -- so a pattern
         -- looking for that alias can never match the mutation it is aimed at,
         -- which is how the first version of this clause passed a database
         -- where the engineer had gone back to the machine's own column.
         -- Every row must agree with party_service_engineer(), which is the
         -- rule itself and also catches a join written on the wrong key.
         and not exists (
           select 1
             from public.product_database v
             join public.products pp on pp.id = v.id
            where coalesce(v.service_engineer, '')
                  is distinct from coalesce(public.party_service_engineer(pp.party_name), ''))
         -- and the columns that keep the migrated system's own answer.
         and exists (select 1 from information_schema.columns
                      where table_schema='public' and table_name='product_database'
                        and column_name = 'item_status_keyed')
         and exists (select 1 from information_schema.columns
                      where table_schema='public' and table_name='product_database'
                        and column_name = 'service_engineer_keyed'))),
    (181, 'Cover: the read policies are asked ONCE per query', 'sale_entries / sale_items / contract_entries / contract_items carry their read and write policies as InitPlans -- (select has_perm(...)) -- rather than bare per-row calls (0236). FOUND BY EXPLAIN after "canceling statement due to statement timeout" on the Product Database: `Seq Scan on contract_items ... Rows Removed by Filter: 20001 ... actual time=16209 ms`. SIXTEEN SECONDS TO RETURN NOTHING. The predicate says nothing about the row -- it is the same answer for every row in the table -- but written bare it is a per-row expression, so has_perm() ran four times for each of 20,001 rows and each call reads app_roles. Wrapping it in a scalar subquery makes it an InitPlan: evaluated once, reused. IDENTICAL AUDIENCE -- nobody gains or loses a row -- which is why this is a performance fix and not a permissions change. Measured on 20,000 machines: one page 15,813 ms -> 18.8 ms, a filtered search 5,518 ms -> 26.3 ms, the whole register with every computed column produced OVER 120,000 ms -> 37.2 ms. IT WAS NOT HURTING BEFORE because the cover registers always read with a filter, so the scan was small and 20,001 evaluations never happened; the Product Database reads the whole install base and joins these tables to it, which is what exposed it -- a policy that is fine until somebody writes a bigger query is not fine, it is waiting. The third time this project has made this fix (0095 on hand stock, 0164 on cr_read at 1,840 ms -> 7.4 ms). RE-MEASURED 2026-09-24 on the 0239 view, after a Commercial user reported the same banner again on a register of 20,002 machines, 40,006 contract lines and 15,004 installation calls: the search she typed 7,695 ms -> 184 ms, the opening page 7,892 ms -> 218 ms, a party contains-match 7,984 ms -> 1,058 ms. Supabase stops a statement at eight seconds, which is why 7.7 seconds is not "slow" but an empty screen. RUN `_fix_product_database_timeout.sql` RATHER THAN THE BUNDLE: it applies exactly this and nothing else, in under a second and with a four-second lock_timeout, where the bundle re-executes seventeen migrations and has deadlocked against the live app twice. NO means the per-row form is back and any unfiltered read of the cover registers will time out. Restore: sales_contracts.sql',
        (not exists (
           select 1
             from pg_policy p
             join pg_class c on c.oid = p.polrelid
             -- BOTH HALVES OF THE POLICY. `with check` is evaluated per row on
             -- an UPDATE exactly as `using` is on a SELECT, so a write policy
             -- fixed on one side only is still slow on the other.
             cross join lateral (select coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ' '
                                     || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') as expr) e
            where c.relname in ('sale_entries', 'sale_items',
                                'contract_entries', 'contract_items')
              -- A policy that CALLS has_perm or is_admin without wrapping it in
              -- a scalar subquery is the per-row form. Rendered, the InitPlan
              -- reads `( SELECT has_perm('masters.view'::text) AS has_perm)`.
              --
              -- IT COUNTS THE CALLS RATHER THAN LOOKING FOR ONE, and the first
              -- version of this row did the latter: `~ 'has_perm' and !~
              -- 'SELECT has_perm'` answers YES for a policy with ONE branch
              -- wrapped and the other left bare, which is exactly what a later
              -- migration editing one branch produces and is still slow. Proved
              -- by building that policy: the old test said the fix was in, the
              -- counting test said PER ROW, and the query took 7.7 seconds.
              and ((select count(*) from regexp_matches(e.expr, 'has_perm\(', 'g'))
                 > (select count(*) from regexp_matches(e.expr, 'SELECT has_perm\(', 'g'))
                or (select count(*) from regexp_matches(e.expr, 'is_admin\(', 'g'))
                 > (select count(*) from regexp_matches(e.expr, 'SELECT is_admin\(', 'g')))))),
    (182, 'A Warranty Sale puts its machines into the Product Database', 'upsert_product_from_sale() + zz_sale_item_to_product on sale_items + zz_sale_entry_to_products on sale_entries (0237). The user, 2026-09-24: "Every time I add a Warranty Sale entry, all the products should get added to the product database ... same product is sold again to a different customer, in that case the old data should be over written." sale_items has fired sync_product_cover() since 0036, but that function does an UPDATE: it refreshes the cover of a machine ALREADY on the register and does nothing at all for one that is not, so a machine sold today appeared only if the AppSheet import happened to carry it -- the register of what EXISTS was being kept by an import rather than by the act of selling. AND IT KEYS ON THE SERIAL ALONE, which this project settled long ago: a machine is its MODEL and its SERIAL, the install base holds eleven machines numbered 219, and a serial-only match writes one sale''s cover onto a different model. This keys on machine_key, the same key products_machine_key_uniq already enforces -- so RE-SOLD TO A DIFFERENT CUSTOMER falls out of the key rather than needing a rule. IT WRITES WHAT THE SALE KNOWS AND ONLY THAT: the contract columns, `extra` and item_status are left alone, because the sale knows nothing about the contract and a blank there would erase real cover, and item_status has been worked out on read since 0235. THE ONE FIELD NEVER TAKEN BACKWARDS is inst_call -- 0234''s rule, since a sale re-saved with a blank would orphan a call that exists. BOTH TRIGGERS ARE COUNTED, because the party, the address and the warranty dates live on the HEADER and every machine inherits them: with only the item trigger, correcting the customer on the entry would reach none of its machines. NO means a machine sold today does not reach the Product Database, or a re-sale leaves the previous owner on it. Restore: sales_contracts.sql',
        (to_regprocedure('public.upsert_product_from_sale(bigint)') is not null
         and exists (select 1 from pg_trigger
                      where tgrelid = to_regclass('public.sale_items')
                        and tgname = 'zz_sale_item_to_product' and not tgisinternal)
         and exists (select 1 from pg_trigger
                      where tgrelid = to_regclass('public.sale_entries')
                        and tgname = 'zz_sale_entry_to_products' and not tgisinternal)
         -- THE KEY IS THE MACHINE, NOT THE SERIAL. A version keyed on the
         -- serial alone would pass every check above and quietly write one
         -- sale''s cover onto a different model sharing that number.
         and pg_get_functiondef(to_regprocedure('public.upsert_product_from_sale(bigint)'))
             ~ 'on conflict \(machine_key\)'
         -- and the contract is not among the columns it overwrites.
         and pg_get_functiondef(to_regprocedure('public.upsert_product_from_sale(bigint)'))
             !~ 'contract_(number|start|end|type)\s*=')),
    (183, 'A machine belongs to its latest owner, and so does everything attached', 'machine_current_party() + zz_transfer_to_product, and the contract / installation-call match in product_database (0238, 0239). The user, 2026-09-24: "What should be displayed is entirely based on the Timestamp of when the change was done ... Contract has to match the product, serial no, party .. Same with Installation calls ... and party is decided by sale entry or ownership transfer whichever is latest." THE SECOND SENTENCE IS THE MECHANISM FOR THE FIRST, and reading it that way is what makes this safe: a re-sale does not DELETE the previous owner''s contract and installation call, they stop MATCHING -- so nothing is destroyed, the registers are untouched, and a machine that returns to that customer gets its cover back by itself, which a rule that deleted could never do. TWO HALVES, KEPT APART DELIBERATELY. The PARTY is STORED, because it is decided by two TIMESTAMPED EVENTS and so does not decay -- nothing about it changes because a day passed. The CONTRACT and the CALL are MATCHED ON READ, because they depend on the party and a stored attachment would disagree with it until something rewrote the row; it also keeps every trigger off installation_calls and contract_items, where a per-row rule would make a twelve-thousand-row import pay for this twelve thousand times. SAME DAY, THE TRANSFER WINS: transfer_date is a DATE and a sale entry is a TIMESTAMP, so a transfer recorded on the day of a sale would otherwise lose to it at midnight -- and a machine cannot be transferred before it is sold. A MACHINE WITH NEITHER A SALE NOR A TRANSFER IS LEFT ENTIRELY ALONE, because twenty thousand came from the AppSheet import and deriving their party from registers that do not mention them would blank the only record of who owns them. MEASURED AT THE REGISTER''S REAL SIZE before shipping -- 20,012 machines, 20,001 contract lines, 9,001 installation calls, under RLS: one page 6.6 ms, a filtered search 72.5 ms, the whole register with every computed column 116.6 ms. NO means a re-sold machine still shows the previous owner''s contract or installation call. Restore: sales_contracts.sql, then product_database_2.sql',
        (to_regprocedure('public.machine_current_party(text,text)') is not null
         and exists (select 1 from pg_trigger
                      where tgrelid = to_regclass('public.ownership_transfers')
                        and tgname = 'zz_transfer_to_product' and not tgisinternal)
         -- THE PARTY IS PART OF THE JOIN KEY. That one clause IS the rule, and
         -- a view that joined on product and serial alone would pass every
         -- other test here while showing the previous owner''s cover.
         and (select pg_get_viewdef(to_regclass('public.product_database'), true)) ~
             'cp\.party_key = lower\(btrim'
         and (select pg_get_viewdef(to_regclass('public.product_database'), true)) ~
             'ip\.party_key = lower\(btrim'
         -- ...and the machine''s own columns are no longer what is shown.
         and (select pg_get_viewdef(to_regclass('public.product_database'), true)) ~
             'AS contract_number_keyed'
         and (select pg_get_viewdef(to_regclass('public.product_database'), true)) ~
             'AS inst_call_keyed'))
    ,
    (184, 'Hand Stock Report: its module key reaches somebody', 'mod:/handstock-report is in app_roles for the admin role (0241). The user, 2026-09-24: "Add a Hand Stock Report - Default access to Admin/Super Admin, Rest of the Access I will select from Roles & Permissions." WITHOUT THE GRANT THE SCREEN IS INVISIBLE TO EVERYBODY AND NOTHING SAYS SO: permsForRole() returns the STORED set whenever it is non-empty, so on a project in use -- where every role has a tuned row -- a key no migration writes reaches nobody, however many roles hold it in DEFAULT_PERMS. The page ships, the menu entry exists, the tick is in the code, and no role can open it. That has happened four times here (Machine History, the Call Report, the Customer Feedback Report, Solved Without a Report). WHO IT GRANTS: admin, and technical_support. Super Admin needs none -- it is not a role but a row in app_super_admins that overrides every check, so a key for it would be written to a role that does not exist. TECHNICAL SUPPORT IS NOT A LIBERTY TAKEN WITH A ROLE THE USER DID NOT NAME: row 114 above asserts the PROPERTY that Technical Support holds every module key the admin holds, which is what that role IS ("Mimic Super Admin - But with Read Only"), and an administrators-only page skipping it breaks the role silently. The first version of 0241 granted admin alone and row 114 went red on the validation run, which is exactly what it is for; 0224 granted the previous administrators-only report the same way. A module key opens a SCREEN and confers no write, so row 117 is untouched. Zoho Migration is left alone: no check requires it, the user named Admin, and the rule here is not to touch a role that was not named. MERGED, never overwritten, and a role with zero permissions is skipped, since an empty array means "not configured" and writing one key into it turns off the fallback giving that role its access. NO means nobody but a Super Admin can open the Hand Stock Report, or the grant was overwritten. Restore: rbac.sql',
        (to_regclass('public.app_roles') is null
         or exists (select 1 from public.app_roles
                     where role = 'admin'
                       and permissions ? 'mod:/handstock-report'))
         -- AND IT HAS NOT LEAKED. "Administrators to begin with" is two
         -- statements, and a grant that also reached a fifth role would pass
         -- every check that only looks at the first.
         and not exists (select 1 from public.app_roles
                          where role not in ('admin', 'technical_support', 'zoho_migration')
                            and permissions ? 'mod:/handstock-report'
                            and role <> 'super_admin')),
    (185, 'Cancelling a batch of calls adds no new power', 'cancel_calls(text[], text) exists, is SECURITY INVOKER, and loops cancel_call() (0242). The user, 2026-09-24: "Cancel all these calls in 1 Go with Reason as ''Duplicate Call''". THE PROPERTY CHECKED IS prosecdef = false, AND IT IS THE WHOLE POINT OF THE DESIGN. cancel_call() (0108) is the SECURITY DEFINER function that checks has_perm(''calls.cancel''), refuses an empty reason, refuses an unknown UCN and refuses one already cancelled; the batch wrapper is a loop around it and nothing else, so a role that cannot cancel one call cannot cancel fifty. Made a definer itself -- which is the obvious thing to reach for, and which a later rewrite could easily do while ''fixing'' a permission error -- it would run as postgres and the per-call check would be the only thing standing between any signed-in user and the whole register. So both halves are asserted: the function is there, and it is NOT a definer, and its body still CALLS cancel_call rather than writing its own update. EACH CANCELLATION IS ITS OWN SUBTRANSACTION so one already-cancelled call cannot throw away the other nineteen, and the caller gets one row per UCN saying what happened. NO means the bulk Cancel button on the call register answers "function public.cancel_calls(text[], text) does not exist", or -- worse and silently -- that the wrapper has become a definer and is no longer gated by the permission. Restore: call_requests.sql',
        (to_regprocedure('public.cancel_calls(text[],text)') is not null
         and not (select p.prosecdef from pg_proc p
                   where p.oid = to_regprocedure('public.cancel_calls(text[],text)'))
         -- IT MUST STILL DELEGATE. A wrapper that grew its own `update
         -- public.calls set cancelled_at = ...` would pass both tests above
         -- and skip every rule 0108 wrote down.
         and pg_get_functiondef(to_regprocedure('public.cancel_calls(text[],text)'))
             ~ 'cancel_call\(')),
    (186, 'A reconciliation can be booked on a call nobody has visited', 'consumption_needs_a_visit() passes a Reconciliation line and still refuses every other source (0243). The user, 2026-09-26: "Exempt reconciliation from the visit rule and fix it" (finding 47). "Add consumption (reconciliation)" exists for a part fitted but never reported, which is exactly a call with no visit -- so under 0214 alone the screen built for that case could not save on it, and the refusal landed behind the drawer where nobody saw it. BOTH HALVES ARE ASSERTED, because each alone passes a broken database: the body must name Reconciliation (the exemption) AND must still raise "No visit has been filed" (the rule, for Call Reporting and the bulk upload). NOT A WAY ROUND THE RULE FOR EVERYBODY: cons_write requires consumption.reconcile for a Reconciliation row, so an engineer who writes that source to skip the visit is refused by the policy. WHAT IT COSTS, said plainly and MEASURED: on such a line the Consumption Report shows the BOOKING time in Visit Entry Date and Visit Date & Time (0215''s last fallback -- an approximation standing in for a visit) and a blank Visit UID; filing the visit later replaces all three through the join, with nothing re-entered. NO means the reconciliation drawer is refused on every call with no visit, again. Restore: HandStock_X.sql',
        (to_regprocedure('public.consumption_needs_a_visit()') is null
         or (select p.prosrc ~ 'Reconciliation' and p.prosrc ~ 'No visit has been filed'
               from pg_proc p where p.oid = to_regprocedure('public.consumption_needs_a_visit()')))),
    (187, 'Every table carries its system columns', 'sys_id, sys_created_by, sys_created_on, sys_updated_by and sys_updated_on, a unique index on sys_id and the zzz_sys_stamp trigger, on EVERY table in public except the ten number counters (0244; indoor_dc_counters added by 0321). The user, 2026-09-26: "I need a key, Timestamp, sys_created_by, sys_updated_by in all the tables" and "sys_created_by, sys_created_on shouldn''t overlap with any of the other fields". THE DATABASE WRITES THEM, never the app: sys_stamp() discards what a signed-in caller sends and stamps the login (auth.uid()) and now(); only a trusted role -- the SQL editor, a migration, a SECURITY DEFINER function -- may supply a value, so a restore can put back what it saved. THEY OVERLAP NOTHING: created_at, created_by and the rest keep their business meaning, which is not always the author -- on a call, created_by is the Hotline DESK. Rows that existed before were filled ONCE from same-meaning fields (created_at; actual_created_by, else created_by, else recorded_by; updated_at; updated_by) by a table rewrite that fires no trigger, and left blank where nothing was recorded. _tables_without_key_time_author.sql NAMES the tables missing it (its sys_columns column). The usual cause of a NO is a table added AFTER 0244 ran: the bundle attaches itself to whatever exists when it runs, so re-running it covers the new table and touches nothing else. NO means a table can be written without saying who or when. Restore: sys_columns.sql',
        (to_regprocedure('public.sys_stamp()') is not null
         and not exists (
           select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r'
              and c.relname not in ('call_number_seq', 'ffr_counters', 'indoor_dc_counters', 'indoor_job_counters',
                                    'material_return_counters', 'party_key_seq', 'spare_dispatch_counters',
                                    'spare_or_counters', 'stock_transfer_counters', 'ucn_counters',
                                    'harness', 'schema_migrations')
              and not (
                (select count(*) from pg_attribute a where a.attrelid = c.oid and not a.attisdropped
                   and a.attname in ('sys_id', 'sys_created_by', 'sys_created_on', 'sys_updated_by', 'sys_updated_on')) = 5
                and exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'zzz_sys_stamp'))))),
    (188, 'The Party Key counter is closed to the API', 'party_key_seq has row-level security ON and the API roles hold no privilege on it (0248). The table review (2026-09-26, finding 49) measured the opposite: it was the one application table with row-level security OFF, Supabase grants every table to the not-signed-in role, and as that role the counter was set to 999,999 -- the next Party Key issued was Party-1000000. It is now kept exactly as the other eight counters are: nothing but a definer function reads or writes the row, and next_party_key() and the parties insert trigger that calls it are both definers, so a new party still gets its key (lockdown_test proves it as a signed-in user, not as the superuser, who ignores privileges). NO means anyone holding the app''s public key can move the Party Key series. Restore: lockdown.sql',
        (to_regclass('public.party_key_seq') is null
         or ((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.party_key_seq'))
             and not exists (select 1 from information_schema.role_table_grants g
                              where g.table_schema = 'public' and g.table_name = 'party_key_seq'
                                and g.grantee in ('anon', 'authenticated', 'PUBLIC'))))),
    (189, 'Internal functions are not the API''s to call', 'EXECUTE withdrawn from the API roles on raise_ffr(), the register-wide maintenance functions and the numbered-series generators (0248). The table review (2026-09-26, findings 50-52) measured: the not-signed-in role raised a Field Failure Report on a call of its choosing through raise_ffr(); refresh_product_cover() rewrote a machine for it; an engineer with no cover right ran refresh_product_cover(), cover_unpin_inherited() and purge_audit_log(), and minted a UCN no call will ever have. Every function withdrawn is reached from inside the database by a SECURITY DEFINER trigger or function -- checked against the catalogue -- so calls still get UCNs, parties Party Keys and reviews their FFRs. The three the app calls (next_call_reqid, refresh_product_cover, cover_unpin_inherited) keep signed-in access. THE ROW TESTS TWO THINGS, because each alone passes a half-done state: the anon role can call none of them, and authenticated can call none of the internal ones. The cover.edit check inside the two cover functions is row 190. A NO here usually means a module that owns one of these was rebuilt with DROP FUNCTION, which resets its grants: re-run the bundle named below. Restore: lockdown.sql',
        (to_regprocedure('public.raise_ffr(public.call_reviews)') is null
         or (not exists (
               select 1 from unnest(array[
                 'public.raise_ffr(public.call_reviews)', 'public.upsert_product_from_sale(bigint)',
                 'public.sync_product_cover(text)', 'public.sync_call_last_visit(text)', 'public.purge_audit_log()',
                 'public.next_ucn(text)', 'public.next_party_key()', 'public.next_spare_or_no(date)',
                 'public.next_mrn_uid(date)', 'public.next_dispatch_no(text,date)', 'public.next_stock_out_no(date)',
                 'public.next_stock_transfer_no(date)', 'public.next_direct_call_number(text)',
                 'public.next_call_reqid()', 'public.refresh_product_cover()', 'public.cover_unpin_inherited()']) f
                where to_regprocedure(f) is not null
                  and has_function_privilege('anon', to_regprocedure(f), 'EXECUTE'))
             and not exists (
               select 1 from unnest(array[
                 'public.raise_ffr(public.call_reviews)', 'public.upsert_product_from_sale(bigint)',
                 'public.sync_product_cover(text)', 'public.sync_call_last_visit(text)', 'public.purge_audit_log()',
                 'public.next_ucn(text)', 'public.next_party_key()', 'public.next_spare_or_no(date)',
                 'public.next_mrn_uid(date)', 'public.next_dispatch_no(text,date)', 'public.next_stock_out_no(date)',
                 'public.next_stock_transfer_no(date)', 'public.next_direct_call_number(text)']) f
                where to_regprocedure(f) is not null
                  and has_function_privilege('authenticated', to_regprocedure(f), 'EXECUTE'))))),
    (190, 'Re-folding cover after an import asks for cover.edit', 'cover_unpin_inherited() and refresh_product_cover() refuse a signed-in caller who is neither admin nor holds cover.edit (0247). Both run with the owner''s rights and rewrite a whole register -- every sale and contract line, every machine''s stored cover -- and the table review (2026-09-26, finding 51) measured an engineer with no cover right running both. The app calls them from Data Import''s finish-the-cover-import step, so they could not simply be withdrawn; they now ask for the permission that import already needs. Nobody signed in (the SQL editor, a scheduled job) still passes, and the not-signed-in API role cannot call them at all (row 189). Each body was taken from the database and changed by one statement. NO means any signed-in user can rewrite the cover registers. Restore: sales_contracts.sql',
        (to_regprocedure('public.refresh_product_cover()') is null
         or (select bool_and(p.prosrc ~ 'cover\.edit') from pg_proc p
              where p.oid in (to_regprocedure('public.refresh_product_cover()'),
                              to_regprocedure('public.cover_unpin_inherited()'))))),
    (191, 'The machine register downloads in seconds, not never', 'The write policies on products, parties and parts ask has_perm() ONCE PER QUERY (0250; split since by 0325 and 0347, so the row tests whatever they are called now). Those are FOR ALL policies, so they also apply to every READ, and written bare they asked the question once per ROW, each time reading app_roles. Measured on the live project 2026-09-29: the first 1,000 machines took 24,687 ms for a signed-in user against 322 ms in the SQL editor, over the 20-second API limit, so a device''s offline download was cancelled every time and read "0 so far" for good. On a database loaded to the same size the change took that read from ~920 ms to 11-17 ms. Nobody gains or loses a row or a write: same function, same argument. NO means every read of the machine register and the Party Master pays that cost again. Restore: rbac.sql',
        -- The WRITE policies on the three tables, whatever they are called now:
        -- 0325 split parties_write / parts_write and 0347 split products_write
        -- (D-139), so naming the old policies tested nothing. Every has_perm()
        -- in them must sit in a sub-select, and there must be some to test.
        (select coalesce(bool_and(
                  (length(x.e) - length(replace(x.e, 'has_perm(', ''))) / length('has_perm(')
                  = (length(x.e) - length(replace(x.e, 'select has_perm(', ''))) / length('select has_perm(')), false)
                and count(*) >= 3
           from (select lower(coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) as e
                   from pg_policies p
                  where p.schemaname = 'public'
                    and p.tablename in ('products', 'parties', 'parts')
                    and p.cmd <> 'SELECT') x)),
    (192, 'Devices report what they hold offline', 'device_cache_status and device_cache_report() are in place (0249): every phone and laptop reports how many machines and customers it holds offline and when each was downloaded, and Administration -> Device Cache Status reads them all, including anybody who has never reported. The row checks the parts that make the report TRUE rather than merely present: row-level security is on, the person is stamped from the session by a trigger (so a device cannot report for somebody else), the (user_id, device_id) unique index the upsert needs exists, and the not-signed-in role cannot run the report. NO means the screen reads "not on this project yet" and devices report into nothing -- nothing else is affected. Restore: device_cache.sql',
        (to_regclass('public.device_cache_status') is not null
         and (select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.device_cache_status'))
         and exists (select 1 from pg_trigger t
                      where t.tgrelid = to_regclass('public.device_cache_status') and t.tgname = 'device_cache_status_stamp')
         and exists (select 1 from pg_indexes i
                      where i.schemaname = 'public' and i.indexname = 'device_cache_status_user_device')
         and to_regprocedure('public.device_cache_report()') is not null
         and not has_function_privilege('anon', to_regprocedure('public.device_cache_report()'), 'EXECUTE'))),
    (193, 'The Objective evidence file is read in a fixed order', 'objective_evidence() breaks the tie on every ORDER BY it pages by (0251): the call branches by the UCN after the registration date, the machine branch by item name and id after the serial. The app reads the evidence a thousand rows at a time and every page re-runs the function, so a tie left unordered could put a row on two pages or on none -- in the file somebody checks the Objective''s figure against (finding 15). NO means the evidence export can double or drop rows on a large objective. Restore: objective.sql',
        (to_regprocedure('public.objective_evidence(bigint,integer)') is null
         or (select p.prosrc ~ 'reg_date desc, c\.ucn' and p.prosrc ~ 'serial_number, pr\.item_name, pr\.id'
               from pg_proc p where p.oid = to_regprocedure('public.objective_evidence(bigint,integer)')))),
    (194, 'The ownership triggers look machines up by index', 'sale_items_machine_expr_idx and ownership_transfers_machine_expr_idx (0252) are built on lower(btrim(coalesce(model, ''''))), lower(btrim(coalesce(serial, ''''))) -- the expressions machine_current_party() and transfer_to_product() filter on, character for character. Without them every row of a sale-line or ownership-transfer upload scans both registers: 500 transfers measured 15.6 s against a 20 s statement limit at 20,000 sale lines and 4,000 transfers, and 0.57 s with them (finding 38). NO means large uploads to either register can time out. Restore: sales_contracts.sql',
        ((to_regclass('public.sale_items') is null or to_regclass('public.sale_items_machine_expr_idx') is not null)
         and (to_regclass('public.ownership_transfers') is null or to_regclass('public.ownership_transfers_machine_expr_idx') is not null))),
    (195, 'An edit through the calls view reports only what it wrote', 'calls_view_update() returns NULL when the update it routes to field_calls / installation_calls / pm_calls matched no row (0245, the regenerated trigger; 0114 carries the same generator). Row-level security answers an edit the caller may not make with ZERO rows, not an error, and the trigger used to return the row regardless -- so a role that may see a call but not change it was told "UPDATE 1" over a call left as it was, and the screens said Saved (finding 48, measured). NO means a refused call edit or re-allotment can still be reported as saved. Restore: sys_columns.sql',
        (to_regprocedure('public.calls_view_update()') is null
         or (select p.prosrc ~ 'if not found then return null' from pg_proc p
              where p.oid = to_regprocedure('public.calls_view_update()')))),
    (196, 'Devices report their Standard Complaints too', 'device_cache_status.complaints / complaints_at, and device_cache_report() returning them (0253). Since v0.9.395 every call form filters the Standard Complaint list by the call''s product and each device keeps that list for offline use, so Device Cache Status shows how many complaints each device holds and when they were stored, beside the machines and customers. The report function was rebuilt because its columns grew, with 0249''s permission check inside it and the not-signed-in role still refused. NO means the report has no Complaints columns and devices report without them -- nothing else is affected. Restore: device_cache.sql',
        (exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'device_cache_status' and column_name = 'complaints_at')
         and exists (select 1 from pg_proc p
                      where p.oid = to_regprocedure('public.device_cache_report()')
                        and pg_get_function_result(p.oid) like '%complaints_at%')
         and not has_function_privilege('anon', to_regprocedure('public.device_cache_report()'), 'EXECUTE'))),
    (197, 'Spare Insights counts India''s days', 'spare_insights() bounds its window and groups its months in Asia/Kolkata (0254, finding 13). It cast the dates to timestamptz, which is midnight in the DATABASE''S zone: on a database in UTC, consumption booked before 05:30 India time on the first day fell outside the window, the same hours after the last day fell inside it, and a spare booked before 05:30 on the 1st was charted in the previous month. Tested on the definition, because a value test reads the same either way on a database already in Asia/Kolkata. NO means the window still follows the database''s zone. Restore: performance.sql',
        coalesce((select (select count(*) from regexp_matches(pg_get_functiondef(p.oid), 'at time zone ''Asia/Kolkata''', 'g')) >= 5
                         and pg_get_functiondef(p.oid) !~ 'p_from::timestamptz'
                    from pg_proc p where p.oid = to_regprocedure('public.spare_insights(date,date)')), false)),
    (198, 'Main product -> accessories / allied products', 'product_accessories (0255): one list per main product, keyed on its Product Database name, of the products sold with it -- the placeholder the spare request''s Phase 2 reads to offer the parts of the main product AND its accessories. Edited on the Part Master screen. The row checks what makes it usable rather than merely present: row-level security on, the one-list-per-product key the save needs, and the write policies asking masters.edit once per query. NO means the Accessories panel on the Part Master reads "not on the project yet" -- nothing else is affected. Restore: masters.sql',
        (to_regclass('public.product_accessories') is not null
         and (select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.product_accessories'))
         and exists (select 1 from pg_indexes i where i.schemaname = 'public' and i.indexname = 'product_accessories_main_key')
         and exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = 'product_accessories'
                      and p.policyname = 'pa_update' and p.qual ilike '%select has_perm%'))),
    (199, 'A refused spare is not an approved one', 'spare_line_stage() lets a stage pass only on the WORDS Approved or Auto-Approved -- any case, surrounding space, optional hyphen -- or the whole phrase "Cleared for Stores Processing" (0256, 0270, finding 20; the phrase added on the user''s word once 0256 was live). It asked whether the value CONTAINED "approv", so "Not Approved", "Approval Pending", "Disapproved" and seven other phrasings a spreadsheet brings in read as approved and the line reached Stores, one click from dispatch. Any other word now holds the line at that approver, kept as written. Asked of the function, not its text. NO means a refused spare can still be dispatched. Restore: Spare_1.sql',
        coalesce((select public.spare_line_stage('Not Approved', 'Auto-Approved', 'Auto-Approved', 'Pending', null, '') = 'RM Approval'
                     and public.spare_line_stage('Approved', 'Approval Pending', 'Approved', 'Pending', null, '') = 'Commercial'
                     and public.spare_line_stage('Auto Approved', 'APPROVED', 'Auto-Approved', 'Pending', null, '') = 'Stores'
                     and public.spare_line_stage('Cleared for Stores Processing', 'Auto-Approved', 'Auto-Approved', 'Pending', null, '') = 'Stores'
                     and public.spare_line_stage('Not cleared for stores processing', 'Auto-Approved', 'Auto-Approved', 'Pending', null, '') = 'RM Approval'
                   where to_regprocedure('public.spare_line_stage(text,text,text,text,timestamptz,text)') is not null), false)),
    (200, 'Correcting a manager''s name keeps their team', 'user_directory_carry_rename (0257, finding 23): when a User Master name changes, every row naming the old name as Reporting or Regional Manager follows it in the same save -- matched as the team rule matches, lower case and untrimmed, and not when another row still holds the old name, the old name was blank, or only its case changed. Measured before it: a Reporting Manager saw 3 people before one spelling correction and 1 after. Work filed under the old name (calls, spare requests, consumption, hand stock) keeps it, by decision. NO means a rename still empties a manager''s team. Restore: user_directory.sql',
        exists (select 1 from pg_trigger t
                 where t.tgrelid = to_regclass('public.user_directory')
                   and t.tgname = 'user_directory_carry_rename' and not t.tgisinternal)),
    (201, 'Hotline can map the installation call it raises', 'link_install_call(bigint, text) (0258, finding 31): writes an installation call''s UCN into one warranty machine''s INST Call and nothing else, for install.create or cover.edit. Hotline holds the first and not the second, so the direct write matched zero rows and the button came back offering a second call for the same machine. It refuses to replace a call number and refuses a call that is not this machine''s installation; the not-signed-in role cannot call it. NO means the Warranty register''s "+ Installation call" reports "could not be written back" for Hotline. Restore: sales_contracts.sql',
        (to_regprocedure('public.link_install_call(bigint,text)') is not null
         and not has_function_privilege('anon', to_regprocedure('public.link_install_call(bigint,text)'), 'EXECUTE')
         and has_function_privilege('authenticated', to_regprocedure('public.link_install_call(bigint,text)'), 'EXECUTE'))),
    (202, 'A corrected name carries the person''s calls, spares and stock', 'user_directory_carry_rename_records (0259, finding 23, the user''s "Rename existing records"): when a User Master name changes, every record filed under the old name follows it -- calls allotted to it, call requests, spare requests and dispatches, consumption, hand stock, stock transfers, and the Party Master / Product Database Service Engineer -- matched as each register''s read policy matches (lower, trimmed). Before it, the renamed person and their manager stopped seeing those calls and the hand stock split into two balances. It files a ticket the change-of-engineer guards recognise; the row checks the ticket table can be written by nobody else (RLS on, no grant to signed-in users). NO means a rename moves the team but leaves the work behind. Restore: user_directory.sql',
        (exists (select 1 from pg_trigger t
                  where t.tgrelid = to_regclass('public.user_directory')
                    and t.tgname = 'user_directory_carry_rename_records' and not t.tgisinternal)
         and to_regclass('public.engineer_rename_ticket') is not null
         and (select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.engineer_rename_ticket'))
         and not has_table_privilege('authenticated', 'public.engineer_rename_ticket', 'INSERT'))),
    (203, 'The change-of-engineer guards let a rename through, and nothing else', 'call_request_content_frozen (0260), consumption_adjust_guard and spare_request_engineer_guard (0261) and notify_call_allotted (0262) each ask engineer_rename_in_progress() before refusing a change of engineer, or before sending "Call allotted to you". Without all four a User Master rename is REFUSED outright on anybody with an answered request, a dispatched spare or a consumption line -- or, for the notice, sends one per call. Counted: all four bodies, by name. NO means renaming an engineer fails or floods them with notices. Restore: call_requests.sql, then HandStock_X.sql and notifications.sql',
        ((select count(*) from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('call_request_content_frozen', 'consumption_adjust_guard',
                               'spare_request_engineer_guard', 'notify_call_allotted')
             and p.prosrc ~ 'engineer_rename_in_progress') = 4)),
    (204, 'Department on the User Master', 'user_directory.department and the Department master list (0263): the department each person belongs to, chosen from one list so every screen and every training audience spells it the same way. The list starts empty -- add the departments under Masters -> Department. NO means the User Master has no Department field. Restore: masters.sql',
        (exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'user_directory' and column_name = 'department')
         and to_regclass('public.master_lists') is not null
         and exists (select 1 from public.master_lists where key = 'department'))),
    (205, 'QMS Master List bulk upload', 'documents.doc_key and its unique index, and documents.extra (0265): the key a re-load of the QMS Master List matches on (document number + revision, QMS shelf only) so it corrects a row instead of adding a second copy, and a place for the Master List''s own headings. NO with the column present means two QMS documents already share a number + revision -- the migration said which; retire or correct one on the QMS Documents screen and run the bundle again. Restore: documents.sql',
        (exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'documents' and column_name = 'extra')
         and exists (select 1 from pg_indexes i where i.schemaname = 'public' and i.indexname = 'documents_doc_key_uniq'))),
    (206, 'People: profile, Roles & Responsibilities, Training', 'user_profile, user_rr, training_sessions, training_attendance, training_assignments, the training_status and training_history views and acknowledge_training() (0264). Checks what makes it safe as well as present: row-level security on all five tables, both views security_invoker, a new R&R closing the one before it, and the not-signed-in role refused the acknowledgement. NO means User Master has no profile / R&R and the Training screen reads "not on the project yet". Restore: training.sql',
        (to_regclass('public.user_profile') is not null and to_regclass('public.user_rr') is not null
         and to_regclass('public.training_sessions') is not null and to_regclass('public.training_attendance') is not null
         and to_regclass('public.training_assignments') is not null
         and (select bool_and(c.relrowsecurity) from pg_class c
               where c.oid in (to_regclass('public.user_profile'), to_regclass('public.user_rr'), to_regclass('public.training_sessions'),
                               to_regclass('public.training_attendance'), to_regclass('public.training_assignments')))
         and (select bool_and(coalesce(c.reloptions::text ilike '%security_invoker=on%', false)) from pg_class c
               where c.oid in (to_regclass('public.training_status'), to_regclass('public.training_history')))
         and (select count(*) from pg_class c where c.oid in (to_regclass('public.training_status'), to_regclass('public.training_history'))) = 2
         and exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.user_rr') and t.tgname = 'user_rr_close_previous')
         and to_regprocedure('public.acknowledge_training(bigint)') is not null
         and not has_function_privilege('anon', to_regprocedure('public.acknowledge_training(bigint)'), 'EXECUTE'))),
    (207, 'The Training screen reaches VP Technical and R&D Engineer', 'mod:/training and training.manage merged into the VP Technical and R&D Engineer roles (0264), matched by key OR label with separators squashed, the 0207 rule. A role with ZERO permissions is left alone by design (its row means "not configured") and is not counted here. Yes also when neither role exists on the project. NO means one of them was configured and still lacks the Training screen -- tick it on Roles & Permissions, or re-run the bundle. Restore: training.sql',
        not exists (select 1 from public.app_roles ar
                     where jsonb_array_length(coalesce(ar.permissions, '[]'::jsonb)) > 0
                       and ( regexp_replace(lower(coalesce(ar.role,  '')), '[^a-z0-9]', '', 'g') in ('vptechnical', 'rndengg', 'rndengineer')
                          or regexp_replace(lower(coalesce(ar.label, '')), '[^a-z0-9]', '', 'g') in ('vptechnical', 'rndengg', 'rndengineer') )
                       and not (ar.permissions ?& array['mod:/training', 'training.manage']))),
    (208, 'Hand stock can be adjusted, with a reason, and a rename carries it', 'handstock_adjustments and the tenth arm of handstock_movements (0266), and the User Master rename list including it (0267). The user, 2026-09-30: WinMax''s "eBizWiz Admin" account was how quantity was added to reconcile an engineer; this replaces it -- + or - with a mandatory reason and a reference such as the MTN number, recorded by whoever holds consumption.reconcile, never edited or deleted. Checks: the table with row-level security ON and only a read and an insert policy, the Adjustment arm in the movements view with security_invoker kept, the rename function naming the table, and the public key refused. NO means the Adjust stock button on Hand Stock reads "not on the project yet", or an adjustment is invisible to the balance. Restore: HandStock_X.sql (repository root), then user_directory.sql',
        (to_regclass('public.handstock_adjustments') is not null
         and (select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.handstock_adjustments'))
         and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'handstock_adjustments' and p.permissive = 'PERMISSIVE') = 2
         and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = 'handstock_adjustments' and p.permissive = 'PERMISSIVE'
                          and p.cmd in ('UPDATE', 'DELETE', 'ALL'))
         and coalesce(pg_get_viewdef(to_regclass('public.handstock_movements')) ilike '%handstock_adjustments%', false)
         and coalesce((select c.reloptions::text ilike '%security_invoker=on%' from pg_class c where c.oid = to_regclass('public.handstock_movements')), false)
         and coalesce((select p.prosrc ilike '%handstock_adjustments%' from pg_proc p
                        where p.oid = to_regprocedure('public.user_directory_carry_rename_records()')), false)
         and not has_table_privilege('anon', 'public.handstock_adjustments', 'SELECT'))),
    (209, 'A spare request''s Complaint and Item Status follow its call', 'spare_requests_follow_call on the three call tables and refresh_spare_requests_from_call() (0268). The user, 2026-09-30: "It should inherit as is from the Call register." Changing the call''s Complaint Reported, Standard Complaint or Item Status updates every spare request on that call, at any stage, with the rule the request form uses (Complaint Reported, else the Standard Complaint); the register''s Update from call button and bulk action do the same on demand, as the caller. Checks the trigger on all three call tables and that the public key cannot call the function. NO means requests keep whatever they were raised with. Restore: Spare_1.sql (repository root)',
        ((select count(*) from pg_trigger t
           where t.tgname = 'spare_requests_follow_call' and not t.tgisinternal
             and t.tgrelid in (to_regclass('public.field_calls'), to_regclass('public.installation_calls'), to_regclass('public.pm_calls'))) = 3
         and to_regprocedure('public.refresh_spare_requests_from_call(text[])') is not null
         and not has_function_privilege('anon', to_regprocedure('public.refresh_spare_requests_from_call(text[])'), 'EXECUTE'))),
    (210, 'Auto review is a person''s switch; old reviews load without raising reports; CAPA starts blank', 'set_auto_review() / auto_review_state() and auto_review_changes, the review2_auto and imported markers on call_reviews guarded by a_call_review_markers, and raise_ffr() (0269, the user 2026-09-30). Review 2''s automatic NO runs only while a person holding review.auto has switched it on, and its answers carry THAT PERSON''S name and the review2_auto marker; the API can set neither marker, except that an administrator''s upload may mark a review imported. An imported review keeps its file''s reviewers and dates and raises no FFR. An FFR raised from a review leaves CAPA responsibility, CAPA No and CAPA status blank, and so do the column defaults. The row checks each part by name. NO means Review 2 is still answered as ''Auto (9:15 am)'' whether or not anybody switched it on, old reviews raise reports as they load, or CAPA is pre-filled. Restore: daily_review.sql',
        (to_regprocedure('public.set_auto_review(boolean)') is not null
         and to_regprocedure('public.auto_review_state()') is not null
         and not has_function_privilege('anon', to_regprocedure('public.set_auto_review(boolean)'), 'EXECUTE')
         and exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.call_reviews')
                      and t.tgname = 'a_call_review_markers' and not t.tgisinternal)
         and exists (select 1 from information_schema.columns where table_schema = 'public'
                      and table_name = 'call_reviews' and column_name = 'imported')
         and coalesce((select p.prosrc ~ 'p_review\.imported' and position($q$'', '', '', 'Open',$q$ in p.prosrc) > 0
                         from pg_proc p where p.oid = to_regprocedure('public.raise_ffr(public.call_reviews)')), false)
         and coalesce((select p.prosrc ~ 'auto_review_state' from pg_proc p
                        where p.oid = to_regprocedure('public.auto_answer_review2_asof(timestamptz)')), false)
         and coalesce((select column_default from information_schema.columns where table_schema = 'public'
                        and table_name = 'field_failure_reports' and column_name = 'capa_status'), '') = '''''::text')),
    (211, 'A call''s Party and Product details refreshed from the masters, not in Audit Mode', 'call_cover_as_of(), refresh_calls_party(), refresh_calls_product() and call_refresh_allowed() (0271). The user, 2026-09-30: Update Party Details sets City / State from the Party Master; Update Product Details sets warranty, contract and Item Status AS ON THE CALL''S REGISTRATION DATE from the warranty and contract registers; both hidden, and refused here, while Audit Mode is ON (NAR-006). Checks the four functions, that the gate reads audit_mode(), that the public key can call neither update, and that the cover lookup is a definer function (so a caller who cannot read the cover registers is not told "no cover"). NO means the two buttons fail with "not on the project yet". Restore: product_database_2.sql',
        (to_regprocedure('public.call_cover_as_of(text,text,date)') is not null
         and to_regprocedure('public.refresh_calls_party(text[])') is not null
         and to_regprocedure('public.refresh_calls_product(text[])') is not null
         and coalesce((select p.prosrc ilike '%audit_mode()%' from pg_proc p where p.oid = to_regprocedure('public.call_refresh_allowed()')), false)
         and coalesce((select p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.call_cover_as_of(text,text,date)')), false)
         and not has_function_privilege('anon', to_regprocedure('public.refresh_calls_party(text[])'), 'EXECUTE')
         and not has_function_privilege('anon', to_regprocedure('public.refresh_calls_product(text[])'), 'EXECUTE'))),
    (212, 'Technical / Service Notes can be bulk-loaded and re-loaded', 'documents.url_key and its unique index (0272): the key the Technical / Service Notes upload matches on -- the Drive link, service notes only -- so loading the list again corrects those notes instead of adding a second copy of each. NO with the column present means two service notes already share a Drive link -- the migration said which; retire one of each and run the bundle again. Restore: documents.sql',
        (exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'documents' and column_name = 'url_key')
         and exists (select 1 from pg_indexes i where i.schemaname = 'public' and i.indexname = 'documents_url_key_uniq'))),
    (213, 'Who may switch auto review is a role: Admin, NSM, Technical Support', 'review.auto merged into the admin, nsm and technical_support role rows, and 0269''s grant of it to two people by name taken back (0285, the user 2026-09-30: "instead of hard coded names, can u change it to role - Admin, NSM, Technical Support"). A role row with no permissions at all is not configured and is passed over, as the migration passes it over. NO means one of the three configured rows lacks review.auto: either 0285 has not run, or an administrator has since removed it on Roles & Permissions -- re-running puts it back, so only re-run if that removal was not deliberate. Restore: daily_review.sql',
        (to_regclass('public.app_roles') is not null
         and not exists (select 1 from public.app_roles r
                          where r.role in ('admin', 'nsm', 'technical_support')
                            and jsonb_array_length(r.permissions) > 0
                            and not (r.permissions ? 'review.auto')))),
    (214, 'A permission can have a parent; a call''s register decides its key', 'public.perm_parents and has_perm() reading it, and call_perm(), which asks the key of the register a UCN is on (0286, findings 63-67, the user 2026-09-30). Holding a parent -- users.manage, masters.edit, cover.edit, contract.edit, a register''s edit or report key -- satisfies each of its children, so a role that held the old key keeps everything until an administrator unticks it. The row also checks the visit-report, feedback and user-administration rules moved onto the new keys. NO means rbac.sql has not been re-run since. Restore: rbac.sql',
        (to_regclass('public.perm_parents') is not null
         and exists (select 1 from public.perm_parents where child = 'visit.spares' and parent = 'install.report')
         and coalesce((select p.prosrc like '%perm_parents%' from pg_proc p where p.oid = to_regprocedure('public.has_perm(text)')), false)
         and to_regprocedure('public.call_perm(text,text)') is not null
         and not has_function_privilege('anon', to_regprocedure('public.call_perm(text,text)'), 'EXECUTE')
         and coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%report.visit%' from pg_policies where schemaname = 'public' and tablename = 'reports' and policyname = 'reports_insert'), false)
         and coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%users.manage.create%' from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_admin_insert'), false)
         and coalesce((select p.prosrc like '%users.manage.access%' from pg_proc p where p.oid = to_regprocedure('public.profiles_role_guard()')), false))),
    (215, 'Each call register is governed by its own keys', 'calls_update on the three call tables, the PM insert rule, the section and allot guards, and cancel / restore / re-open / close (0287). An Installation call is edited, re-allocated, reported, cancelled and re-opened with install.* keys, a PM call with pm.*, a Field call with calls.*. NO means call_requests.sql has not been re-run since, and one key still governs all three registers. Restore: call_requests.sql',
        (coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%install.edit.complaint%' from pg_policies where schemaname = 'public' and tablename = 'installation_calls' and policyname = 'calls_update'), false)
         and coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%pm.create%' from pg_policies where schemaname = 'public' and tablename = 'pm_calls' and policyname = 'calls_insert'), false)
         and coalesce((select p.prosrc like '%call_perm%' from pg_proc p where p.oid = to_regprocedure('public.cancel_call(text,text)')), false)
         and coalesce((select p.prosrc like '%reg || ''.edit''%' from pg_proc p where p.oid = to_regprocedure('public.calls_edit_section_guard()')), false))),
    (216, 'Feedback taken on a visit is its own key', 'fb_update asks visit.feedback, the child of every register''s report key (0288). NO means data_integrity.sql has not been re-run since. Restore: data_integrity.sql',
        (coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%visit.feedback%' from pg_policies where schemaname = 'public' and tablename = 'feedback' and policyname = 'fb_update'), false))),
    (217, 'Spares on a visit, a part rename and a return for somebody else have keys of their own', 'cons_write asks visit.spares for a line booked on a visit; mr_insert asks stock.return.others to return stock in another engineer''s name; rename_part asks masters.edit.rename_part (0289). NO means HandStock_X.sql has not been re-run since. Restore: HandStock_X.sql',
        (coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%visit.spares%' from pg_policies where schemaname = 'public' and tablename = 'spare_consumption' and policyname = 'cons_write'), false)
         and coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%stock.return.others%' from pg_policies where schemaname = 'public' and tablename = 'material_returns' and policyname = 'mr_insert'), false)
         and coalesce((select p.prosrc like '%masters.edit.rename_part%' from pg_proc p where p.oid = to_regprocedure('public.rename_part(bigint,text,text)')), false))),
    (218, 'Master records, KYC and the Serviceman swap are separate keys', 'The master lists registry asks masters.edit.records (the Party, Part and Product Master rules moved to their own add / edit / delete keys in 0325 -- rows 256 and 257); a KYC status change asks masters.edit.kyc; the bulk Serviceman swap is swap_service_engineer() with masters.edit.swap_serviceman (0290). NO means masters.sql has not been re-run since. Restore: masters.sql',
        (coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%masters.edit.records%' from pg_policies where schemaname = 'public' and tablename = 'master_lists' and policyname = 'master_lists_write'), false)
         and coalesce((select p.prosrc like '%masters.edit.kyc%' from pg_proc p where p.oid = to_regprocedure('public.parties_kyc_stamp()')), false)
         and to_regprocedure('public.swap_service_engineer(text,text)') is not null
         and not has_function_privilege('anon', to_regprocedure('public.swap_service_engineer(text,text)'), 'EXECUTE'))),
    (219, 'Warranty and contract entries: adding is not deleting, and contracts have their own keys', 'The sale and contract write rules split into add/edit (cover.edit.entries, contract.edit.entries) and delete (cover.edit.delete, contract.edit.delete), and the maintenance functions follow (0291). NO means sales_contracts.sql has not been re-run since. Restore: sales_contracts.sql',
        (coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%cover.edit.delete%' from pg_policies where schemaname = 'public' and tablename = 'sale_entries' and policyname = 'sale_entries_delete'), false)
         and coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%contract.edit.entries%' from pg_policies where schemaname = 'public' and tablename = 'contract_entries' and policyname = 'contract_entries_insert'), false)
         and coalesce((select p.prosrc like '%cover.edit.entries%' from pg_proc p where p.oid = to_regprocedure('public.link_install_call(bigint,text)')), false))),
    (220, 'The Objective screen has a key of its own', 'qo_write, recalc_quality_objectives() and set_objective_cutoff() ask objective.manage instead of config.manage (0292). Locking a month stays an administrator''s. NO means objective.sql has not been re-run since. Restore: objective.sql',
        (coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%objective.manage%' from pg_policies where schemaname = 'public' and tablename = 'quality_objectives' and policyname = 'qo_write'), false)
         and coalesce((select p.prosrc like '%objective.manage%' from pg_proc p where p.oid = to_regprocedure('public.set_objective_cutoff(integer,integer,date)')), false))),
    (221, 'Recording validation results has a key of its own', 'valres_write asks validation.manage (0293). NO means validation.sql has not been re-run since. Restore: validation.sql',
        (coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%validation.manage%' from pg_policies where schemaname = 'public' and tablename = 'validation_results' and policyname = 'valres_write'), false))),
    (222, 'Rebuilding Product Database 2.0 has a key of its own', 'refresh_product_database_2() asks pd2.rebuild (0294). NO means product_database_2.sql has not been re-run since. Restore: product_database_2.sql',
        (coalesce((select p.prosrc like '%pd2.rebuild%' from pg_proc p where p.oid = to_regprocedure('public.refresh_product_database_2()')), false))),
    (223, 'A person''s profile and R&R are "Edit User Master details"', 'The people-and-training rules ask users.manage.details, the child of users.manage (0295). NO means training.sql has not been re-run since. Restore: training.sql',
        (coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%users.manage.details%' from pg_policies where schemaname = 'public' and tablename = 'user_profile' and policyname = 'up_update'), false))),
    (224, 'An Indoor unit is not Dispatched through the status picker without the dispatch right', 'indoor_jobs_guard() asks indoor.dispatch for a status change to Dispatched or Closed, not only for the dispatch date and reference (0297, finding 59). NO means indoor.sql has not been re-run since. Restore: indoor.sql',
        (coalesce((select p.prosrc like '%to mark a unit%' from pg_proc p where p.oid = to_regprocedure('public.indoor_jobs_guard()')), false))),
    (225, 'Today''s grants were copied onto the per-screen keys, once', 'permission_copies_done records that each new per-screen key was given, once, to the roles and people holding the key it replaced, and the two ticks that did nothing (dashboard.view and the User Access page) are held by nobody (0298). NO means permissions.sql has not been run. Run it once; it will not copy a second time. Restore: permissions.sql',
        (to_regclass('public.permission_copies_done') is not null
         and exists (select 1 from public.permission_copies_done where name = '0284_per_screen_keys')
         and not exists (select 1 from public.app_roles where permissions ?| array['dashboard.view', 'mod:/users']))),
    (226, 'A Technical / Service Note keeps its Drive details', 'documents.source_created_at, source_modified_at and source_modified_by (0299): the Created, Last Modified and Last Modified By the Drive listing gave, shown on the Technical / Service Notes shelf as Added, Updated and Added By, beside RITHI''s own created_at / updated_at. NO means documents.sql has not been re-run since. Restore: documents.sql',
        (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'documents' and column_name = 'source_created_at')
         and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'documents' and column_name = 'source_modified_at')
         and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'documents' and column_name = 'source_modified_by'))),
    (227, 'A login nobody has set up holds no permission', 'has_perm() answers FALSE for a signed-in login with no profile instead of the engineer fallback (0300), and Field Solutions asks for a profile to read or add an article (0301). D-074. NO means rbac.sql or knowledge_base.sql has not been re-run since. Restore: rbac.sql (0300), knowledge_base.sql (0301)',
        (coalesce((select p.prosrc like '%not exists (select 1 from public.profiles p where p.id = auth.uid())%' from pg_proc p where p.oid = to_regprocedure('public.has_perm(text)')), false)
         and coalesce((select coalesce(with_check, '') like '%my_role()%' from pg_policies where schemaname = 'public' and tablename = 'kb_articles' and policyname = 'kb_insert'), false)
         and coalesce((select coalesce(qual, '') like '%my_role()%' from pg_policies where schemaname = 'public' and tablename = 'kb_articles' and policyname = 'kb_read'), false))),
    (228, 'Correcting a review date and marking a review imported have keys', 'call_review_markers() refuses a changed Review 2 / 3 completion date without review.correct_date, and keeps the imported marker only for bulk.upload (0302, D-020). NO means daily_review.sql has not been re-run since. Restore: daily_review.sql (0302)',
        (coalesce((select p.prosrc like '%review.correct_date%' from pg_proc p where p.oid = to_regprocedure('public.call_review_markers()')), false)
         and coalesce((select p.prosrc like '%bulk.upload%' from pg_proc p where p.oid = to_regprocedure('public.call_review_markers()')), false))),
    (229, 'Locking the objective cut-off is its own key', 'set_objective_cutoff_lock(), set_objective_cutoff() and the guard ask objective.lock instead of is_admin() (0303). NO means objective.sql has not been re-run since. Restore: objective.sql (0303)',
        (coalesce((select p.prosrc like '%objective.lock%' from pg_proc p where p.oid = to_regprocedure('public.set_objective_cutoff_lock(boolean)')), false)
         and coalesce((select p.prosrc like '%objective.lock%' from pg_proc p where p.oid = to_regprocedure('public.quality_objectives_cutoff_guard()')), false)
         and coalesce((select p.prosrc like '%objective.lock%' from pg_proc p where p.oid = to_regprocedure('public.set_objective_cutoff(integer,integer,date)')), false))),
    (230, 'Changing the engineer on a spare request is its own key', 'reassign_spare_request() asks spare.reassign, and its log is readable with it (0304). NO means HandStock_X.sql has not been re-run since. Restore: HandStock_X.sql (0304)',
        (coalesce((select p.prosrc like '%spare.reassign%' from pg_proc p where p.oid = to_regprocedure('public.reassign_spare_request(text,text,text,text)')), false)
         and coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%spare.reassign%' from pg_policies where schemaname = 'public' and tablename = 'spare_request_engineer_log' and policyname = 'srel_read'), false))),
    (231, 'Resetting a password is its own key, and never reaches an administrator''s', 'admin_reset_password() asks users.reset_password, and refuses a non-administrator resetting an Admin''s password or that of anyone who can grant permissions (0305). NO means rbac.sql has not been re-run since. Restore: rbac.sql (0305)',
        (coalesce((select p.prosrc like '%users.reset_password%' from pg_proc p where p.oid = to_regprocedure('public.admin_reset_password(text,text)')), false)
         and coalesce((select p.prosrc like '%Only an administrator can reset the password of an administrator%' from pg_proc p where p.oid = to_regprocedure('public.admin_reset_password(text,text)')), false)
         and coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%users.reset_password%' from pg_policies where schemaname = 'public' and tablename = 'password_resets' and policyname = 'pwr_read'), false))),
    (232, 'Data Export has two keys: tables and schedules', 'exportable_tables() answers export.tables or export.schedules; the schedules and their runs ask export.schedules (0306). NO means data_export.sql has not been re-run since. Restore: data_export.sql (0306)',
        (coalesce((select p.prosrc like '%export.tables%' from pg_proc p where p.oid = to_regprocedure('public.exportable_tables()')), false)
         and coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%export.schedules%' from pg_policies where schemaname = 'public' and tablename = 'export_schedules' and policyname = 'export_schedules_admin'), false)
         and coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%export.schedules%' from pg_policies where schemaname = 'public' and tablename = 'export_runs' and policyname = 'export_runs_read'), false))),
    (233, 'Switching Audit Mode is its own key', 'set_audit_mode() asks audit.mode, and its history is readable with it (0307). NO means audit.sql has not been re-run since. Restore: audit.sql (0307)',
        (coalesce((select p.prosrc like '%audit.mode%' from pg_proc p where p.oid = to_regprocedure('public.set_audit_mode(boolean,text)')), false)
         and coalesce((select coalesce(qual, '') || coalesce(with_check, '') like '%audit.mode%' from pg_policies where schemaname = 'public' and tablename = 'audit_mode_changes' and policyname = 'amc_read'), false))),
    (234, 'Part Search can be SEEN', 'mod:/part-search merged into every configured role (0308). The user: "Create a Page under Overview - Part Search ... Read only ... for anyone", every role. NO means a configured role still lacks it -- re-run rbac.sql. (A role an administrator later unticked on purpose also reads NO here; tick it again or ignore this row for that role.) Restore: rbac.sql',
        (to_regclass('public.app_roles') is null
         or not exists (select 1 from public.app_roles
                         where jsonb_array_length(permissions) > 0
                           and not (permissions ? 'mod:/part-search')))),
    (235, 'A part has an HSN code, and a rename moves stock adjustments', 'parts.hsn_code (0309), filled once from "(HSN:...)" in the description, which was then removed from it; rename_part() keeps its masters.edit.rename_part check and calls rename_part_records(), which nobody signed in may call directly and which now moves stock adjustments with the part; part_rename_impact() counts them. NO means HandStock_X.sql has not been re-run since. Restore: HandStock_X.sql',
        (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'parts' and column_name = 'hsn_code')
         and to_regprocedure('public.rename_part_records(bigint,text,text)') is not null
         and not has_function_privilege('authenticated', to_regprocedure('public.rename_part_records(bigint,text,text)'), 'EXECUTE')
         and coalesce((select p.prosrc like '%masters.edit.rename_part%' and p.prosrc like '%rename_part_records%' from pg_proc p where p.oid = to_regprocedure('public.rename_part(bigint,text,text)')), false)
         and coalesce((select p.prosrc like '%handstock_adjustments%' from pg_proc p where p.oid = to_regprocedure('public.rename_part_records(bigint,text,text)')), false)
         and coalesce((select p.prosrc like '%handstock_adjustments%' from pg_proc p where p.oid = to_regprocedure('public.part_rename_impact(text)')), false))),
    (236, 'A part rename passes the spare-line and material-return guards', 'spare_request_lines_guard (0310, Spare_1.sql) and material_returns_immutable (0310, HandStock_X.sql) let through the one change a part rename makes, by the ticket only rename_part_records() writes, so a rename no longer needs an administrator for parts on somebody else''s request or on a return; rename_part_records() moves stock transfers last. NO means one of the two bundles has not been re-run since. Restore: Spare_1.sql (0310_rename_passes_the_line_guard) and HandStock_X.sql (0310_rename_passes_the_return_guard)',
        (coalesce((select p.prosrc like '%part_rename_ticket%' from pg_proc p where p.oid = to_regprocedure('public.spare_request_lines_guard()')), false)
         and coalesce((select p.prosrc like '%part_rename_ticket%' from pg_proc p where p.oid = to_regprocedure('public.material_returns_immutable()')), false)
         and coalesce((select position('stock_transfer_lines' in p.prosrc) > position('handstock_adjustments' in p.prosrc) from pg_proc p where p.oid = to_regprocedure('public.rename_part_records(bigint,text,text)')), false))),
    (237, 'Only an Unattended or Unsolved call can be cancelled', 'cancel_call() refuses a Solved, Report-pending or re-opened call, the rule the Cancel button already followed; cancel_calls() loops it (0311, D-036). NO means call_requests.sql has not been re-run since. Restore: call_requests.sql (0311)',
        coalesce((select p.prosrc like '%Unattended%' and p.prosrc like '%reopened_at%' from pg_proc p where p.oid = to_regprocedure('public.cancel_call(text,text)')), false)),
    (238, 'Who booked and who adjusted a consumption line come from the session', 'consumption_stamp_people stamps recorded_by on a reconciliation line and adjusted_by on a changed quantity from the signed-in session, discarding what the browser sent (0312, D-042). NO means HandStock_X.sql has not been re-run since. Restore: HandStock_X.sql (0312)',
        (to_regprocedure('public.consumption_stamp_people()') is not null
         and exists (select 1 from pg_trigger where tgname = 'consumption_stamp_people'
                        and tgrelid = to_regclass('public.spare_consumption')))),
    (239, 'A rejection, a drop and a reassignment each need a reason', 'spare_line_needs_a_reason refuses a line moved into Rejected without reject_reason or into Dropped without dispatch_remarks; reassign_spare_request() refuses a blank reason (0313, D-043). NO means HandStock_X.sql has not been re-run since. Restore: HandStock_X.sql (0313)',
        (exists (select 1 from pg_trigger where tgname = 'spare_line_needs_a_reason'
                    and tgrelid = to_regclass('public.spare_request_lines'))
         and coalesce((select p.prosrc like '%Say why the order is moving%' from pg_proc p where p.oid = to_regprocedure('public.reassign_spare_request(text,text,text,text)')), false))),
    (240, 'Returns, transfers, training and R&R periods are imaged', 'record_audit is armed on material_returns, stock_transfers, training_sessions, training_attendance and user_rr, insert, update and delete -- 15 triggers (0314, D-051, D-062). NO means data_integrity.sql has not been re-run since. Restore: data_integrity.sql (0314)',
        ((select count(*) from pg_trigger t
           where t.tgname in ('record_audit_i', 'record_audit_u', 'record_audit_d')
             and t.tgrelid in (select c.oid from pg_class c
                                where c.relnamespace = 'public'::regnamespace
                                  and c.relname in ('material_returns', 'stock_transfers', 'training_sessions',
                                                    'training_attendance', 'user_rr'))) = 15)),
    (241, 'The audit log is readable with audit.view', 'audit_read on audit_log admits is_admin() or audit.view, as record_audit_read does -- the Audit Log screen opens for audit.view (0315, D-066). NO means audit.sql has not been re-run since. Restore: audit.sql (0315)',
        coalesce((select coalesce(qual, '') like '%audit.view%' from pg_policies where schemaname = 'public' and tablename = 'audit_log' and policyname = 'audit_read'), false)),
    (242, 'Raising a consumption line''s quantity works', 'consumption_adjust_guard() reads handstock_balance for a quantity going up; since 0196 it called handstock_available(), which does not exist, so every increase failed (0316). NO means HandStock_X.sql has not been re-run since. Restore: HandStock_X.sql (0316)',
        coalesce((select p.prosrc like '%handstock_balance%' and p.prosrc not like '%handstock_available%' from pg_proc p where p.oid = to_regprocedure('public.consumption_adjust_guard()')), false)),
    (243, 'A tick-box RM approval auto-approves what the spare does not need', 'decide_spare_lines() writes Auto-Approved into Commercial / NSM by spare_needs_commercial() / spare_needs_nsm() when RM approves, as the single-spare Approve does (0311, D-081). Before it, a warranty spare approved by tick box waited at Commercial; _spares_waiting_at_commercial_by_mistake.sql lists any still waiting. NO means Spare_1.sql has not been re-run since. Restore: Spare_1.sql (0311_tick_box_rm_auto_approves)',
        coalesce((select p.prosrc like '%spare_needs_commercial%' and p.prosrc like '%spare_needs_nsm%' from pg_proc p where p.oid = to_regprocedure('public.decide_spare_lines(bigint[],text,text,text)')), false)),
    (244, 'An amended or voided consumption line keeps its original quantity', 'consumption_adjust_guard() stamps original_qty (the quantity before the first change) and adjusted_at again (0317, D-082); 0196 had dropped both and 0261 / 0316 kept the omission. NO means HandStock_X.sql has not been re-run since. Restore: HandStock_X.sql (0317_void_keeps_original_qty)',
        coalesce((select p.prosrc like '%new.original_qty := old.qty%' and p.prosrc like '%new.adjusted_at := now()%' from pg_proc p where p.oid = to_regprocedure('public.consumption_adjust_guard()')), false)),
    (245, 'Every warranty sale was re-read from the Party Master once, and its machines put back on it', 'The one-time update of 2026-10-02 (0318) ran: one_time_fixes_done holds 0318_warranty_party_refresh, whose detail says how many sales and machine lines it changed; the values it replaced are in sale_party_refresh_backup and sale_items_inherit_backup. It never runs twice -- re-running the bundle leaves everything alone. NO means it has not run on this project. Restore: sales_contracts.sql (0318)',
        (to_regclass('public.one_time_fixes_done') is not null
         and (case when to_regclass('public.one_time_fixes_done') is null then false
                    else coalesce((xpath('/row/c/text()', query_to_xml(
                      'select count(*) as c from public.one_time_fixes_done where name = ''0318_warranty_party_refresh''',
                      false, true, '')))[1]::text::int > 0, false) end))),
    (246, 'Warranty machines mapped to their installation calls once; the rest listed for administrators', 'The one-time mapping of 2026-10-02 (0319) ran -- one_time_fixes_done holds 0319_install_call_mapping, whose detail gives the counts by rule; every change is in inst_call_repair_log -- and install_calls_unmapped() exists, asks for mod:/install-calls-unmapped, and cannot be called by the public key. NO means it has not run on this project. Restore: sales_contracts.sql (0319)',
        (to_regclass('public.one_time_fixes_done') is not null
         and (case when to_regclass('public.one_time_fixes_done') is null then false
                    else coalesce((xpath('/row/c/text()', query_to_xml(
                      'select count(*) as c from public.one_time_fixes_done where name = ''0319_install_call_mapping''',
                      false, true, '')))[1]::text::int > 0, false) end)
         and coalesce((select p.prosrc like '%mod:/install-calls-unmapped%' from pg_proc p where p.oid = to_regprocedure('public.install_calls_unmapped()')), false)
         and not has_function_privilege('anon', to_regprocedure('public.install_calls_unmapped()'), 'EXECUTE'))),
    (247, 'The Product Master says whether a line is imported', 'product_master.imported (0319), boolean, blank until somebody fills it on the Product Master screen or by Bulk Uploads. It decides whether a DEMO unit in the workshop owes Pre-Delivery Testing R/SER/QC/007; blank reads as unknown and does not require it. NO means masters.sql has not been re-run since. Restore: masters.sql (0319)',
        exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'product_master' and column_name = 'imported' and data_type = 'boolean')),
    (248, 'The Indoor register carries R/SER/07, and Verified By is its own key', 'indoor_jobs has the register''s columns (field_report_no, engineer_name, customer_place, problem_reported, indoor_report_no, dc_date, remarks, cover, verified_by, verified_at); indoor_job_list gives the verifier''s name, the accessories and whether the product is imported; indoor_jobs_guard() asks indoor.verify, stamps the verifier from the session, and still keeps 0297''s dispatch rule (0320). NO means indoor.sql has not been re-run since. Restore: indoor.sql (0320)',
        ((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'indoor_jobs'
           and column_name in ('field_report_no', 'engineer_name', 'customer_place', 'problem_reported', 'indoor_report_no',
                               'dc_date', 'remarks', 'cover', 'verified_by', 'verified_at')) = 10
         and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'indoor_job_list'
               and column_name in ('verified_by_name', 'accessories_received', 'product_imported')) = 3
         and coalesce((select p.prosrc like '%indoor.verify%' and p.prosrc like '%new.verified_by := auth.uid()%'
                              and p.prosrc like '%indoor.dispatch is required to mark a unit%'
                         from pg_proc p where p.oid = to_regprocedure('public.indoor_jobs_guard()')), false))),
    (249, 'A DEMO unit of an imported product does not leave without Pre-Delivery Testing', 'indoor_pdt holds R/SER/QC/007 one row per job, its inspector stamped from the session (zz_indoor_pdt_stamp), readable with the page and writable with indoor.work / indoor.receive, with no delete policy; indoor_job_is_imported() reads the Product Master; indoor_jobs_guard() refuses Dispatched / Closed for a DEMO unit of an imported product until the test is complete and checks 1-5 read OK (0320). NO means indoor.sql has not been re-run since. Restore: indoor.sql (0320)',
        (to_regclass('public.indoor_pdt') is not null
         and to_regprocedure('public.indoor_job_is_imported(text,text)') is not null
         and exists (select 1 from pg_trigger where tgname = 'zz_indoor_pdt_stamp' and tgrelid = to_regclass('public.indoor_pdt'))
         and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'indoor_pdt' and permissive = 'PERMISSIVE' and cmd in ('DELETE', 'ALL'))
         and coalesce((select p.prosrc like '%indoor_job_is_imported%' and p.prosrc like '%reads NOT OK%'
                         from pg_proc p where p.oid = to_regprocedure('public.indoor_jobs_guard()')), false))),
    (250, 'Indoor_DC: the workshop''s own delivery challan', 'indoor_dcs + indoor_dc_lines (0321): an IDC-YYMM-NNNN number issued by the database (next_indoor_dc_no() + indoor_dc_counters, monthly by the DC date; a number sent is discarded), readable with the Indoor Service Register''s key, with NO write policy and no write grant -- the only writer is create_indoor_dc(), which asks indoor.dispatch, takes Ready units for one consignee, TRIES each unit against indoor_jobs_guard()''s leaving rules and refuses it in the guard''s words, and stamps each job dispatch_ref = the IDC number and dc_date = the DC date. Never deleted (no_hard_delete). Since 0323 the function takes no DC date (the date of entry) and an AUTHORISED BY, which is why this row names its 0323 signature. NO means indoor.sql has not been re-run since. Restore: indoor.sql (0323)',
        (to_regclass('public.indoor_dcs') is not null
         and to_regclass('public.indoor_dc_lines') is not null
         and to_regclass('public.indoor_dc_counters') is not null
         and to_regclass('public.indoor_dc_list') is not null
         and to_regprocedure('public.next_indoor_dc_no(date)') is not null
         and to_regprocedure('public.indoor_job_product_code(text,text)') is not null
         and exists (select 1 from pg_trigger where tgname = 'zz_indoor_dcs_stamp' and tgrelid = to_regclass('public.indoor_dcs'))
         and exists (select 1 from pg_trigger where tgname = 'no_hard_delete' and tgrelid = to_regclass('public.indoor_dcs'))
         and not exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('indoor_dcs', 'indoor_dc_lines') and permissive = 'PERMISSIVE'
                           and cmd <> 'SELECT')
         and not has_function_privilege('anon', to_regprocedure('public.next_indoor_dc_no(date)'), 'EXECUTE')
         and coalesce((select p.prosrc like '%indoor.dispatch%' and p.prosrc like '%indoor_dc_trial_passed%'
                              and p.prosrc like '%dispatch_ref = v_no%'
                         from pg_proc p where p.oid = to_regprocedure('public.create_indoor_dc(bigint[],text,text,date,text,text,jsonb,text)')), false))),
    (251, 'A stock transfer line may carry its own reason', 'stock_transfer_lines.reason (0322), text, blank by default: the per-item "Reason for Transfer" of the MATERIAL TRANSFER NOTE R/SER/STR/003. The printed MTN shows the line''s reason, else the transfer''s common remarks. NO means the Stock Transfer form''s per-line reason is refused on save. Restore: stock_transfer.sql (0322)',
        exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'stock_transfer_lines'
                   and column_name = 'reason' and data_type = 'text')),
    (252, 'Indoor Service runs in stages: the report after cleaning, the visit drafted with it', 'indoor_jobs carries standard_complaint, report_file_url / report_file_name / report_uploaded_by / report_uploaded_at, visit_draft / visit_date / visit_uid / visit_filed_at, and indoor_job_accessories a qty > 0 (0323). indoor_jobs_guard() refuses the Indoor Service Report before the unit is cleaned or without its report number, asks indoor.work for it, stamps the uploader from the session, refuses a unit on an Indoor DC pending approval leaving, and accepts a filed visit only if it is a visit of the job''s own call reading Unsolved / Return to Field / Update Visit Work Details? = Yes. NO means indoor.sql has not been re-run since. Restore: indoor.sql (0323)',
        ((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'indoor_jobs'
           and column_name in ('standard_complaint', 'report_file_url', 'report_file_name', 'report_uploaded_by', 'report_uploaded_at',
                               'visit_draft', 'visit_date', 'visit_uid', 'visit_filed_at')) = 9
         and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'indoor_job_accessories' and column_name = 'qty')
         and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'indoor_job_list' and column_name = 'report_uploaded_by_name')
         and coalesce((select p.prosrc like '%uploaded after cleaning%' and p.prosrc like '%Return to Field%'
                              and p.prosrc like '%still pending approval%' and p.prosrc like '%indoor.verify%'
                              and p.prosrc like '%indoor.dispatch is required to mark a unit%'
                         from pg_proc p where p.oid = to_regprocedure('public.indoor_jobs_guard()')), false))),
    (253, 'An Indoor DC is approved by its Authorised By, and the visit is filed at approval', 'indoor_dcs carries authorised_by_name and the approval (approval_status, approved_by / approved_by_name / approved_at, rejected_by / rejected_at / rejection_reason) (0323). create_indoor_dc() refuses a unit with no uploaded Indoor Service Report and an AUTHORISED BY that is not the issuer''s Reporting Manager, Regional Manager or an active NSM (indoor_dc_authorisers()), and creates the DC Pending approval. approve_indoor_dc() / reject_indoor_dc() / record_indoor_visit() let only that person (by User Master name) or an administrator decide; approving files every UCN job''s drafted visit itself (0327, which moved this row: before it the approval refused while a visit was unfiled); rejection releases the units through a release ticket nobody else can write. None is callable by the public key. NO means indoor.sql has not been re-run since. Restore: indoor.sql (0327)',
        ((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'indoor_dcs'
           and column_name in ('authorised_by_name', 'approval_status', 'approved_by', 'approved_by_name', 'approved_at',
                               'rejected_by', 'rejected_at', 'rejection_reason')) = 8
         and to_regprocedure('public.indoor_dc_authorisers()') is not null
         and to_regprocedure('public.indoor_dc_may_approve(text)') is not null
         and to_regprocedure('public.record_indoor_visit(bigint,text,boolean)') is not null
         and to_regprocedure('public.approve_indoor_dc(text,boolean)') is not null
         and to_regprocedure('public.reject_indoor_dc(text,text)') is not null
         and to_regclass('public.indoor_dc_release_tickets') is not null
         and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'indoor_dc_release_tickets' and permissive = 'PERMISSIVE')
         and not has_function_privilege('anon', to_regprocedure('public.approve_indoor_dc(text,boolean)'), 'EXECUTE')
         and not has_function_privilege('anon', to_regprocedure('public.reject_indoor_dc(text,text)'), 'EXECUTE')
         and not has_function_privilege('anon', to_regprocedure('public.record_indoor_visit(bigint,text,boolean)'), 'EXECUTE')
         and to_regprocedure('public.create_indoor_dc(bigint[],text,date,text,date,text,text,jsonb)') is null
         and coalesce((select p.prosrc like '%has not been uploaded%' and p.prosrc like '%indoor_dc_authorisers%'
                              and p.prosrc like '%Pending approval%' and p.prosrc like '%a.qty%'
                         from pg_proc p where p.oid = to_regprocedure('public.create_indoor_dc(bigint[],text,text,date,text,text,jsonb,text)')), false)
         and coalesce((select p.prosrc like '%visit_draft%' and p.prosrc like '%insert into public.reports%'
                         from pg_proc p where p.oid = to_regprocedure('public.approve_indoor_dc(text,boolean)')), false))),
    (254, 'Return to Field is a Call Pending Reason', 'The value Return to Field on the pendingreason master, active (0323) -- the pending reason every visit filed from an Indoor DC''s approval carries. NO means indoor.sql has not been re-run since, or the value was deactivated on the Masters screen. Restore: indoor.sql (0323)',
        exists (select 1 from public.masters where name = 'pendingreason' and value = 'Return to Field'
                   and coalesce((to_jsonb(masters) ->> 'active')::boolean, true))),
    (255, 'An Indoor Service job can be deleted -- only by delete_indoor_job(), and never once it left a trace', 'delete_indoor_job(job_id, reason) (0324): asks indoor.delete (granted to no role by the migration; an administrator passes), needs a reason, refuses a job carrying a DC No., named on any Indoor DC line or whose visit is filed, deletes the job with its accessories, harvested parts, checks and PDT, and writes audit_log indoor.job_delete. Callable by a signed-in user (it asks the key itself), not by the public key; DELETE on indoor_jobs and indoor_pdt revoked from the API roles. NO means indoor.sql has not been re-run since. Restore: indoor.sql (0324)',
        (to_regprocedure('public.delete_indoor_job(bigint,text)') is not null
         and not has_function_privilege('anon', to_regprocedure('public.delete_indoor_job(bigint,text)'), 'EXECUTE')
         and not has_table_privilege('authenticated', to_regclass('public.indoor_jobs'), 'DELETE')
         and not has_table_privilege('authenticated', to_regclass('public.indoor_pdt'), 'DELETE')
         and coalesce((select p.prosrc like '%indoor.delete%' and p.prosrc like '%indoor_dc_lines%'
                              and p.prosrc like '%visit_uid is not null%' and p.prosrc like '%indoor.job_delete%'
                         from pg_proc p where p.oid = to_regprocedure('public.delete_indoor_job(bigint,text)')), false))),
    (256, 'Party and Part Master: one key to add, one to edit, one to delete -- and no delete while a record names the row', 'parties and parts each have insert / update / delete policies asking masters.parties.add / .edit / .delete and masters.parts.add / .edit / .delete, and no FOR ALL write policy; the fifteen parents of those keys and the Product Master''s are in perm_parents (add and edit under masters.edit.records and masters.edit, delete under masters.edit only); master_delete_guard() is on both tables and cannot be called through the API (0325). NO means rbac.sql has not been re-run since. Restore: rbac.sql (0325)',
        (to_regprocedure('public.master_delete_guard()') is not null
         and not has_function_privilege('anon', to_regprocedure('public.master_delete_guard()'), 'EXECUTE')
         and not has_function_privilege('authenticated', to_regprocedure('public.master_delete_guard()'), 'EXECUTE')
         and not exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('parties', 'parts') and policyname in ('parties_write', 'parts_write'))
         and (select count(*) from pg_policies where schemaname = 'public' and tablename in ('parties', 'parts')
                and policyname in ('parties_insert', 'parties_update', 'parties_delete', 'parts_insert', 'parts_update', 'parts_delete')
                and coalesce(qual, '') || coalesce(with_check, '') like '%masters.' || tablename || '.%') = 6
         and (select count(*) from public.perm_parents where child like 'masters.parties.%' or child like 'masters.parts.%'
                or child like 'masters.product_master.%') = 15
         and (select count(*) from pg_trigger where tgname = 'master_delete_guard'
                and tgrelid in (to_regclass('public.parties'), to_regclass('public.parts'))) = 2)),
    (257, 'Product Master and the value lists: add, edit and delete keys', 'product_master has pm_insert / pm_update / pm_delete asking masters.product_master.add / .edit / .delete and no pm_write; master_delete_guard() refuses deleting a line any machine, sale or contract names; adding to a value list also admits that list''s own add key, master.<list>.add (0325). NO means masters.sql has not been re-run since. Restore: masters.sql (0325)',
        (not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'product_master' and policyname = 'pm_write')
         and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'product_master'
                and policyname in ('pm_insert', 'pm_update', 'pm_delete')
                and coalesce(qual, '') || coalesce(with_check, '') like '%masters.product_master.%') = 3
         and exists (select 1 from pg_trigger where tgname = 'master_delete_guard' and tgrelid = to_regclass('public.product_master'))
         and coalesce((select with_check like '%.add%' from pg_policies
                        where schemaname = 'public' and tablename = 'masters' and policyname = 'masters_insert'), false))),
    (258, 'A party has a Country', 'parties.country, plain text, blank by default (0326) -- set on the Party Master''s Add and Edit forms and by a Country column in its upload. NO means masters.sql has not been re-run since. Restore: masters.sql (0326)',
        exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'parties' and column_name = 'country')),
    (259, 'The Indoor DC is approved by whoever the User Master names, whatever their role, and the approval files the visit', 'indoor_dc_authorisers() offers the issuer''s Reporting Manager, Regional Manager and -- as NSM -- the Regional Manager''s own Reporting Manager, from the User Master, never the issuer and no longer every nsm login; the person named reads that DC, its lines and its units (indoor_dcs_read, indoor_dc_lines_read, indoor_read admit them through indoor_dc_names_me / indoor_job_on_my_dc, which the public key cannot call); approve_indoor_dc() files each unit''s visit and spares itself, refuses the issuer, and only it or record_indoor_visit() may mark a visit filed (indoor_job_visit_by_approval) (0327). NO means indoor.sql has not been re-run since. Restore: indoor.sql (0327)',
        (coalesce((select p.prosrc like '%rgm_row%' and p.prosrc not like '%role = ''nsm''%'
                     from pg_proc p where p.oid = to_regprocedure('public.indoor_dc_authorisers()')), false)
         and to_regprocedure('public.indoor_dc_names_me(bigint)') is not null
         and to_regprocedure('public.indoor_job_on_my_dc(text)') is not null
         and not has_function_privilege('anon', to_regprocedure('public.indoor_dc_names_me(bigint)'), 'EXECUTE')
         and not has_function_privilege('anon', to_regprocedure('public.indoor_job_on_my_dc(text)'), 'EXECUTE')
         and coalesce((select qual like '%indoor_dc_may_approve%' from pg_policies
                         where schemaname = 'public' and tablename = 'indoor_dcs' and policyname = 'indoor_dcs_read'), false)
         and coalesce((select qual like '%indoor_dc_names_me%' from pg_policies
                         where schemaname = 'public' and tablename = 'indoor_dc_lines' and policyname = 'indoor_dc_lines_read'), false)
         and coalesce((select qual like '%indoor_job_on_my_dc%' from pg_policies
                         where schemaname = 'public' and tablename = 'indoor_jobs' and policyname = 'indoor_read'), false)
         and exists (select 1 from pg_trigger where tgname = 'indoor_job_visit_by_approval' and tgrelid = to_regclass('public.indoor_jobs'))
         and coalesce((select p.prosrc like '%was issued by you%' and p.prosrc like '%spare_consumption%'
                         from pg_proc p where p.oid = to_regprocedure('public.approve_indoor_dc(text,boolean)')), false)
         and coalesce((select p.prosrc like '%rithi.indoor_visit%'
                         from pg_proc p where p.oid = to_regprocedure('public.record_indoor_visit(bigint,text,boolean)')), false))),
    (260, 'Sold Through is the dealer, and a dealer gets no installation call', 'party_is_dealer() (a Party Master entry typed DEALER); ownership_transfers.sold_through stamped from a dealer From party (ownership_transfer_sold_through); the Product Database''s Sold Through follows the latest dealer transfer (machine_sold_through, inside upsert_product_from_sale and transfer_to_product); installation_call_not_for_dealer refuses a signed-in installation call for a dealer; the Sold Through 0318 cleared put back once (one_time_fixes_done 0328_sold_through_restored) (0328). NO means sales_contracts.sql has not been re-run since. Restore: sales_contracts.sql (0328)',
        (to_regprocedure('public.party_is_dealer(text)') is not null
         and not has_function_privilege('anon', to_regprocedure('public.party_is_dealer(text)'), 'EXECUTE')
         and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ownership_transfers' and column_name = 'sold_through')
         and exists (select 1 from pg_trigger where tgname = 'ownership_transfer_sold_through' and tgrelid = to_regclass('public.ownership_transfers'))
         and exists (select 1 from pg_trigger where tgname = 'installation_call_not_for_dealer' and tgrelid = to_regclass('public.installation_calls'))
         and to_regprocedure('public.machine_sold_through(text,text)') is not null
         and coalesce((select p.prosrc like '%machine_sold_through%'
                         from pg_proc p where p.oid = to_regprocedure('public.upsert_product_from_sale(bigint)')), false)
         and coalesce((select p.prosrc like '%machine_sold_through%'
                         from pg_proc p where p.oid = to_regprocedure('public.transfer_to_product()')), false)
         and (to_regclass('public.one_time_fixes_done') is null
              or (case when to_regclass('public.one_time_fixes_done') is null then false
                    else coalesce((xpath('/row/c/text()', query_to_xml(
                      'select count(*) as c from public.one_time_fixes_done where name = ''0328_sold_through_restored''',
                      false, true, '')))[1]::text::int > 0, false) end)
              or not (case when to_regclass('public.one_time_fixes_done') is null then false
                    else coalesce((xpath('/row/c/text()', query_to_xml(
                      'select count(*) as c from public.one_time_fixes_done where name = ''0318_warranty_party_refresh''',
                      false, true, '')))[1]::text::int > 0, false) end)))),
    (261, 'A transferred machine carries its new owner''s address', 'upsert_product_from_sale() and transfer_to_product() take the address, city, state and Service Engineer of a machine now with somebody other than its buyer from that owner''s Party Master entry, a blank there keeping the machine''s own value; the one-time repair has run, its old values in products_new_owner_address_backup, which the API cannot read (0329, D-098). NO means sales_contracts.sql has not been re-run since. Restore: sales_contracts.sql (0329)',
        (coalesce((select p.prosrc like '%v_moved%' and p.prosrc like '%o_address%'
                     from pg_proc p where p.oid = to_regprocedure('public.upsert_product_from_sale(bigint)')), false)
         and coalesce((select p.prosrc like '%pm.address%'
                          from pg_proc p where p.oid = to_regprocedure('public.transfer_to_product()')), false)
         and to_regclass('public.products_new_owner_address_backup') is not null
         and not has_table_privilege('anon', to_regclass('public.products_new_owner_address_backup'), 'SELECT')
         and not has_table_privilege('authenticated', to_regclass('public.products_new_owner_address_backup'), 'SELECT')
         and (case when to_regclass('public.one_time_fixes_done') is null then false
                    else coalesce((xpath('/row/c/text()', query_to_xml(
                      'select count(*) as c from public.one_time_fixes_done where name = ''0329_new_owner_address''',
                      false, true, '')))[1]::text::int > 0, false) end))),
    (262, 'The sale, the contract and the transfer fill the Product Database by product + serial', 'sync_product_machine(product, serial) carries the latest sale (Warranty No., dates, PM visits, Invoice No./Date, Warranty Years/Months, Accessories Included), the latest contract (No., dates, type, status, PM visits overwriting the sale''s), and the latest transfer (Ref, Date) onto that ONE machine, inserting one a contract names that is not held; every register path calls it; a transfer moves that machine only (D-060); the one-time re-sync has run, its old values in products_resync_backup (0330). NO means sales_contracts.sql has not been re-run since. Restore: sales_contracts.sql (0330)',
        (to_regprocedure('public.sync_product_machine(text,text)') is not null
         and not has_function_privilege('anon', to_regprocedure('public.sync_product_machine(text,text)'), 'EXECUTE')
         and not has_function_privilege('authenticated', to_regprocedure('public.sync_product_machine(text,text)'), 'EXECUTE')
         and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'products'
                and column_name in ('invoice_no', 'invoice_date', 'warranty_years', 'warranty_months',
                                    'accessories_included', 'transfer_ref', 'transfer_date')) = 7
         and coalesce((select p.prosrc like '%sync_product_machine%' from pg_proc p
                        where p.oid = to_regprocedure('public.cover_item_sync()')), false)
         and coalesce((select p.prosrc like '%sync_product_machine%' from pg_proc p
                        where p.oid = to_regprocedure('public.upsert_product_from_sale(bigint)')), false)
         and coalesce((select p.prosrc like '%sync_product_machine%' from pg_proc p
                        where p.oid = to_regprocedure('public.transfer_to_product()')), false)
         and coalesce((select p.prosrc like '%machine_key%' from pg_proc p
                        where p.oid = to_regprocedure('public.ownership_transfer_move()')), false)
         and to_regclass('public.products_resync_backup') is not null
         and not has_table_privilege('authenticated', to_regclass('public.products_resync_backup'), 'SELECT')
         and (case when to_regclass('public.one_time_fixes_done') is null then false
                    else coalesce((xpath('/row/c/text()', query_to_xml(
                      'select count(*) as c from public.one_time_fixes_done where name = ''0330_product_database_resync''',
                      false, true, '')))[1]::text::int > 0, false) end))),
    (263, 'The installing engineer''s Warranty Start Date? answer decides the Product Database warranty', 'machine_install_warranty_start() reads the latest installation call''s feedback; "Installation Call Solved Date" on a Solved call makes sync_product_machine() start that product + serial''s warranty on the solved day (IST) and end it a warranty period later; zz_install_start_to_product on feedback and installation_calls re-syncs it; the one-time apply has run, its old values in products_install_start_backup (0331). NO means sales_contracts.sql has not been re-run since. Restore: sales_contracts.sql (0331)',
        (to_regprocedure('public.machine_install_warranty_start(text,text)') is not null
         and not has_function_privilege('anon', to_regprocedure('public.machine_install_warranty_start(text,text)'), 'EXECUTE')
         and coalesce((select p.prosrc like '%machine_install_warranty_start%' from pg_proc p
                        where p.oid = to_regprocedure('public.sync_product_machine(text,text)')), false)
         and exists (select 1 from pg_trigger where tgname = 'zz_install_start_to_product'
                      and tgrelid = to_regclass('public.feedback') and not tgisinternal)
         and exists (select 1 from pg_trigger where tgname = 'zz_install_start_to_product'
                      and tgrelid = to_regclass('public.installation_calls') and not tgisinternal)
         and to_regclass('public.products_install_start_backup') is not null
         and not has_table_privilege('authenticated', to_regclass('public.products_install_start_backup'), 'SELECT')
         and (case when to_regclass('public.one_time_fixes_done') is null then false
                    else coalesce((xpath('/row/c/text()', query_to_xml(
                      'select count(*) as c from public.one_time_fixes_done where name = ''0331_install_warranty_start''',
                      false, true, '')))[1]::text::int > 0, false) end))),
    (264, 'The installation''s warranty decision has a table of its own, and the Product Database reads it', 'installation_warranty_starts: one row per installation call (UCN key), the choice, solved date, the system-written result and the engineer; machine_install_warranty_start() reads it; a saved row re-syncs its product + serial; a RITHI installation fills its row; loading needs Bulk Uploads (bulk.upload); machine_warranty_preview() for the Visit Entry; filled once from the feedback on file (0332). NO means sales_contracts.sql has not been re-run since. Restore: sales_contracts.sql (0332)',
        (to_regclass('public.installation_warranty_starts') is not null
         and exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'installation_warranty_starts'
                      and indexname = 'installation_warranty_starts_ucn_key')
         and coalesce((select p.prosrc like '%installation_warranty_starts%' from pg_proc p
                        where p.oid = to_regprocedure('public.machine_install_warranty_start(text,text)')), false)
         and coalesce((select p.prosrc like '%installation_warranty_starts%' from pg_proc p
                        where p.oid = to_regprocedure('public.install_start_to_product()')), false)
         and exists (select 1 from pg_trigger where tgname = 'zz_installation_warranty_to_product'
                      and tgrelid = to_regclass('public.installation_warranty_starts') and not tgisinternal)
         and coalesce((select with_check like '%bulk.upload%' from pg_policies where schemaname = 'public'
                        and tablename = 'installation_warranty_starts' and policyname = 'iws_insert'), false)
         and to_regprocedure('public.machine_warranty_preview(text,text,date)') is not null
         and not has_function_privilege('anon', to_regprocedure('public.machine_warranty_preview(text,text,date)'), 'EXECUTE')
         and (case when to_regclass('public.one_time_fixes_done') is null then false
                    else coalesce((xpath('/row/c/text()', query_to_xml(
                      'select count(*) as c from public.one_time_fixes_done where name = ''0332_installation_warranty_filled''',
                      false, true, '')))[1]::text::int > 0, false) end))),
    (265, 'A spare request on a call with no visit files the visit it implies', 'file_visit_for_spare_request(uid) files one visit -- Unsolved, the requesting engineer, the request date, pending reason "spare not available" from the master, Update Visit Work Details? = No -- only where the call has no visit; callable by a signed-in user (it checks spare.request and the raiser itself), never by the public key (0333). Restore: Spare_1.sql (0333)',
        (to_regprocedure('public.file_visit_for_spare_request(text)') is not null
         and coalesce((select p.prosecdef from pg_proc p
                        where p.oid = to_regprocedure('public.file_visit_for_spare_request(text)')), false)
         and not has_function_privilege('anon', to_regprocedure('public.file_visit_for_spare_request(text)'), 'EXECUTE')
         and has_function_privilege('authenticated', to_regprocedure('public.file_visit_for_spare_request(text)'), 'EXECUTE'))),
    (266, 'The Indoor Service test data was emptied', 'Once (0334, the user, 2026-10-04: "Empty all data in Indoor"): every Indoor job, accessory, part, check, pre-delivery test, DC, DC line and release ticket, the visits and spare lines Indoor DC approvals filed, and the job and IDC counters; no_hard_delete back on reports, spare_consumption, indoor_dcs and indoor_dc_lines. NO means indoor.sql has not been re-run since. Restore: indoor.sql (0334)',
        (to_regclass('public.one_time_fixes_done') is not null
         and (case when to_regclass('public.one_time_fixes_done') is null then false
                    else coalesce((xpath('/row/c/text()', query_to_xml(
                      'select count(*) as c from public.one_time_fixes_done where name = ''0334_indoor_emptied''',
                      false, true, '')))[1]::text::int > 0, false) end)
         and (select count(*) from pg_trigger where tgname = 'no_hard_delete' and tgenabled <> 'D'
                and tgrelid in (to_regclass('public.reports'), to_regclass('public.spare_consumption'),
                                to_regclass('public.indoor_dcs'), to_regclass('public.indoor_dc_lines'))) = 4)),
    (267, 'Hand stock moves only within what is held, on every route', 'An import marker (consumption source_ref, transfer or return source = import) is kept only for a holder of bulk.upload or import.panel -- anyone else''s is discarded and the stock limit applies (a_import_marker_needs_importer, stock_import_allowed, and the adjust guard''s re-load exemption); a recorded transfer''s engineers and date are not changed (stock_transfer_header_fixed); a return is the returner''s own stock unless they hold stock.return.others (material_return_is_own_stock); a lower stock-out quantity or a deleted opening balance never leaves a balance below zero, and both tables are imaged in record_audit (stock_cut_keeps_balance) (0339, D-119, D-120, D-123, D-124). NO means HandStock_X.sql has not been re-run since. Restore: HandStock_X.sql (0339)',
        (to_regprocedure('public.stock_import_allowed()') is not null
         and not has_function_privilege('authenticated', to_regprocedure('public.stock_import_allowed()'), 'EXECUTE')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.spare_consumption') and tgname = 'a_import_marker_needs_importer')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.stock_transfers') and tgname = 'a_import_marker_needs_importer')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.material_returns') and tgname = 'a_import_marker_needs_importer')
         and coalesce((select p.prosrc like '%stock_import_allowed%' from pg_proc p where p.oid = to_regprocedure('public.consumption_adjust_guard()')), false)
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.stock_transfers') and tgname = 'stock_transfer_header_fixed')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.material_returns') and tgname = 'material_return_is_own_stock')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.spare_dispatch_lines') and tgname = 'stock_cut_keeps_balance')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.handstock_opening') and tgname = 'stock_cut_keeps_balance')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.handstock_opening') and tgname = 'record_audit_u')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.spare_dispatch_lines') and tgname = 'record_audit_d'))),
    (268, 'A spare request is what was approved', 'Once the RM has decided a line, its part and quantity are not changed except by a part rename (spare_line_fixed_once_decided); a request''s engineer changes only through Change engineer or a User Master rename, its Item Status only to the call''s own, and its request type not at all (spare_requests_zz_header_rules) (0340, D-121, D-122). NO means HandStock_X.sql has not been re-run since. Restore: HandStock_X.sql (0340)',
        (exists (select 1 from pg_trigger where tgrelid = to_regclass('public.spare_request_lines') and tgname = 'spare_line_fixed_once_decided')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.spare_requests') and tgname = 'spare_requests_zz_header_rules')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.spare_request_lines') and tgname = 'spare_request_lines_guard'))),
    (269, 'A call is re-opened, closed, cancelled or restored only by somebody who can see it', 'reopen_call, close_call, close_reopened_call, cancel_call and restore_call each ask call_visible_to_me() -- the read rule without the calls.view half -- after the permission, and the public key cannot run reopen_call or close_reopened_call (0341, D-128). NO means call_requests.sql has not been re-run since. Restore: call_requests.sql (0341)',
        (to_regprocedure('public.call_visible_to_me(text)') is not null
         and coalesce((select p.prosrc like '%call_visible_to_me%' from pg_proc p where p.oid = to_regprocedure('public.reopen_call(text,text)')), false)
         and coalesce((select p.prosrc like '%call_visible_to_me%' from pg_proc p where p.oid = to_regprocedure('public.close_call(text)')), false)
         and coalesce((select p.prosrc like '%call_visible_to_me%' from pg_proc p where p.oid = to_regprocedure('public.close_reopened_call(text,text)')), false)
         and coalesce((select p.prosrc like '%call_visible_to_me%' from pg_proc p where p.oid = to_regprocedure('public.cancel_call(text,text)')), false)
         and coalesce((select p.prosrc like '%call_visible_to_me%' from pg_proc p where p.oid = to_regprocedure('public.restore_call(text)')), false)
         and not has_function_privilege('anon', to_regprocedure('public.reopen_call(text,text)'), 'EXECUTE'))),
    (270, 'A review is written only on a call that exists and the writer can see', 'call_reviews_write asks review.edit AND (bulk.upload, for loading history, OR the call read through the security-invoker calls view), so a review -- and the Field Failure Report it may raise -- needs a real call the writer may see (0342, D-129). NO means daily_review.sql has not been re-run since. Restore: daily_review.sql (0342)',
        exists (select 1 from pg_policy where polrelid = to_regclass('public.call_reviews') and polname = 'call_reviews_write'
                  and pg_get_expr(polqual, polrelid) like '%FROM calls c%'
                  and pg_get_expr(polwithcheck, polrelid) like '%bulk.upload%')),
    (271, 'A party''s name, a part''s code and a product line''s code change only through a rename', 'master_key_changes_only_by_rename on parties, parts and product_master refuses a change of the key (ignoring case and outer spaces) except by rename_part''s ticket or an importer, so the delete guard cannot be got round by renaming first (0335, D-136). NO means HandStock_X.sql has not been re-run since. Restore: HandStock_X.sql (0335)',
        (exists (select 1 from pg_trigger where tgrelid = to_regclass('public.parties') and tgname = 'master_key_changes_only_by_rename')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.parts') and tgname = 'master_key_changes_only_by_rename')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.product_master') and tgname = 'master_key_changes_only_by_rename'))),
    (272, 'An Indoor job that has been worked on is not deleted', 'delete_indoor_job() also refuses a job verified or re-verified, PDT signed, reported to the customer, condemned or disposed of, or with its report uploaded; a QC result, checks, parts and an unsigned PDT still do not stop it, as 0324 decided (0336, D-142). NO means indoor.sql has not been re-run since. Restore: indoor.sql (0336)',
        coalesce((select p.prosrc like '%v_trace%' from pg_proc p where p.oid = to_regprocedure('public.delete_indoor_job(bigint,text)')), false)),
    (273, 'Product Database 2.0''s stored copy is not readable without signing in', 'The public (anon) key holds no privilege on product_database_v2_mv; signed-in users read it as before (0337, D-127). NO means product_database_2.sql has not been re-run since. Restore: product_database_2.sql (0337)',
        (to_regclass('public.product_database_v2_mv') is null
         or not has_table_privilege('anon', to_regclass('public.product_database_v2_mv'), 'SELECT'))),
    (274, 'Three more helpers are not callable without signing in', 'The public key cannot run notify_resolve_uid(), engineer_stock_available() or due_export_schedules(); signed-in users keep the first two and the scheduled-export function keeps the third through the service role (0338, D-134). NO means lockdown.sql has not been re-run since. Restore: lockdown.sql (0338)',
        ((to_regprocedure('public.notify_resolve_uid(text,text)') is null
          or not has_function_privilege('anon', to_regprocedure('public.notify_resolve_uid(text,text)'), 'EXECUTE'))
         and (to_regprocedure('public.engineer_stock_available(text,text)') is null
          or not has_function_privilege('anon', to_regprocedure('public.engineer_stock_available(text,text)'), 'EXECUTE'))
         and (to_regprocedure('public.due_export_schedules()') is null
          or not has_function_privilege('anon', to_regprocedure('public.due_export_schedules()'), 'EXECUTE')))),
    (275, 'Super admin: dccr_mirror@gmail.com, the DCCR mirror''s login', 'Asked for 2026-10-04 ("Add it to Admin - Hardcode it like service.almsind@gmail.com"). The address is in app_super_admins (0343), so whoever signs in with it holds every right; SUPER_ADMINS in src/lib/auth.tsx carries it too and check:ui compares the two lists. The LOGIN is not made by any bundle -- create it in Supabase, Authentication -> Add user. NO means the row is missing. Restore: rbac.sql (0343)',
        (to_regclass('public.app_super_admins') is not null
     and exists (select 1 from public.app_super_admins where lower(email) = 'dccr_mirror@gmail.com'))),
    (276, 'DCCR Updated By / Updated Date: the import''s, else the call''s registrant and registration date', 'Asked for 2026-10-04 (the DCCR Google Sheet mirror). call_reviews keeps the imported register''s Updated By / Updated Date (imported_updated_by, imported_updated_date) and field_call_review reads dccr_updated_by / dccr_updated_date: the file''s values where it had them, else the email of the login that registered the call (call_registrant_email(), which answers only for somebody who registered a call) and the call''s reg_date. NO means a column, the function or the view''s two columns are missing. Restore: daily_review.sql (0344)',
        (to_regprocedure('public.call_registrant_email(uuid)') is not null
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'call_reviews' and column_name = 'imported_updated_by')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'field_call_review' and column_name = 'dccr_updated_date'))),
    (277, 'Who booked a stock out stays on it once it is issued', 'The spare_dispatches_stamp_actor trigger fires on UPDATE as well as INSERT: a signed-in update keeps the name the stock out was booked under, so the Delivery Challan and the Declaration cannot be re-signed afterwards, and a re-load of the Stock Out Register no longer writes the uploader''s name over it (0345, D-126). NO means Spare_1.sql has not been re-run since. Restore: Spare_1.sql (0345)',
        exists (select 1 from pg_trigger
                 where tgrelid = to_regclass('public.spare_dispatches') and tgname = 'spare_dispatches_stamp_actor'
                   and (tgtype & 16) <> 0)),
    (278, 'A User Master rename carries the Indoor DCs waiting for that person', 'user_directory_carry_rename_records() also moves indoor_dcs.authorised_by_name on a DC still Pending approval, so the renamed authoriser can still reach and approve it; an approved, rejected or issued-before-approval DC keeps the name it was printed with (0346, D-144). NO means user_directory.sql has not been re-run since. Restore: user_directory.sql (0346)',
        coalesce((select p.prosrc like '%indoor_dcs%' from pg_proc p
                   where p.oid = to_regprocedure('public.user_directory_carry_rename_records()')), false)),
    (279, 'Feedback is read with the permission asked once, and no signed-in user deletes a machine', 'fb_read and fb_write ask has_perm() inside a sub-select, once per query rather than once per row (measured 12,109 ms -> 7.9 ms over 30,000 rows); products_write is split into products_insert and products_update on masters.edit.records with NO delete policy, so the API cannot delete a machine (0347, D-132, D-139). NO means rbac.sql has not been re-run since. Restore: rbac.sql (0347)',
        (exists (select 1 from pg_policy where polrelid = to_regclass('public.feedback') and polname = 'fb_read'
                  and pg_get_expr(polqual, polrelid) like '%SELECT has_perm%')
         and exists (select 1 from pg_policy where polrelid = to_regclass('public.products') and polname = 'products_update')
         and not exists (select 1 from pg_policy where polrelid = to_regclass('public.products') and polpermissive
                          and polcmd in ('d', '*')))),
    (280, 'Updating feedback asks the permission once per query', 'fb_update asks has_perm() inside a sub-select, as 0347 does for fb_read and fb_write; same audience (0348, D-132). NO means data_integrity.sql has not been re-run since. Restore: data_integrity.sql (0348)',
        exists (select 1 from pg_policy where polrelid = to_regclass('public.feedback') and polname = 'fb_update'
                 and pg_get_expr(polqual, polrelid) like '%SELECT has_perm%')),
    (281, 'Objective: a figure typed over a calculated month is a manual override', 'Asked for 2026-10-04. quality_objectives.overrides marks a month of a computed objective typed over by hand -- who, when, the calculated figure -- written only by the trigger zy_quality_objectives_mark_override; recalc_quality_objectives(year, keep_overrides) keeps or discards them, and the one-argument call keeps them. NO means the column, the trigger or the two-argument function is missing. Restore: objective.sql (0349)',
        (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'quality_objectives' and column_name = 'overrides')
     and to_regprocedure('public.recalc_quality_objectives(integer,boolean)') is not null
     and exists (select 1 from pg_trigger where tgname = 'zy_quality_objectives_mark_override' and not tgisinternal))),
    (282, 'Searching the Daily Complaint Review Register keeps its counts', 'field_call_review_summary carries call_number, standard_complaint, complaint_reported, complaint_grouping and root_cause_keyword -- the columns the register searches -- so a search no longer fails the count and zeroes the title, the tabs and the Export; still security_invoker (0353, D-130). NO means daily_review.sql has not been re-run since. Restore: daily_review.sql (0353)',
        (exists (select 1 from information_schema.columns where table_schema = 'public'
                  and table_name = 'field_call_review_summary' and column_name = 'root_cause_keyword')
         and coalesce((select c.reloptions::text like '%security_invoker=on%' from pg_class c
                        where c.oid = to_regclass('public.field_call_review_summary')), false))),
    (283, 'A party named as Sold Through, a consignee or a customer is not deleted', 'master_delete_guard() also counts Sold Through (machines, sales, sale lines, transfers), an Indoor DC consignee, an indoor job''s demo party, a Field Failure Report''s and a material return''s customer, and a part on an indoor job (0350, D-137). NO means rbac.sql has not been re-run since. Restore: rbac.sql (0350)',
        coalesce((select p.prosrc like '%indoor_dcs.consignee%' and p.prosrc like '%indoor_job_parts.part_code%'
                    from pg_proc p where p.oid = to_regprocedure('public.master_delete_guard()')), false)),
    (284, 'Re-loading the Installation Calls register is not refused for a call already on a dealer', 'installation_call_not_for_dealer() stands aside on INSERT when a call with that UCN already exists under the same party -- the row an upsert turns into an update that leaves the party alone; a new call, or a re-load that moves a call onto a dealer, is still refused (0351, D-148). NO means sales_contracts.sql has not been re-run since. Restore: sales_contracts.sql (0351)',
        coalesce((select p.prosrc like '%tg_op = ''INSERT''%' from pg_proc p
                   where p.oid = to_regprocedure('public.installation_call_not_for_dealer()')), false)),
    (285, 'An uploaded Indoor Service Report keeps its number', 'The trigger indoor_report_keeps_its_number refuses a blank Indoor Service Report No on a job that carries a report file; a correction to another number, and a job with no report, are not stopped (0352, D-115). NO means indoor.sql has not been re-run since. Restore: indoor.sql (0352)',
        exists (select 1 from pg_trigger where tgrelid = to_regclass('public.indoor_jobs')
                 and tgname = 'indoor_report_keeps_its_number')),
    (286, 'Technical / Service Notes: Dated, and the latest note per product tagged', 'documents.dated and documents.latest_for; refresh_service_note_latest_all() marks the newest dated live note of each product, run by the zz_service_note_latest_ins / _upd statement triggers and by the Refresh Latest tags button through refresh_service_note_latest() (docs.manage; not the public key) (0354). Restore: documents.sql (0354)',
        ((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'documents'
            and column_name in ('dated', 'latest_for')) = 2
         and to_regprocedure('public.refresh_service_note_latest_all()') is not null
         and not has_function_privilege('authenticated', to_regprocedure('public.refresh_service_note_latest_all()'), 'EXECUTE')
         and to_regprocedure('public.refresh_service_note_latest()') is not null
         and not has_function_privilege('anon', to_regprocedure('public.refresh_service_note_latest()'), 'EXECUTE')
         and has_function_privilege('authenticated', to_regprocedure('public.refresh_service_note_latest()'), 'EXECUTE')
         and exists (select 1 from pg_trigger where tgname = 'zz_service_note_latest_ins'
                      and tgrelid = to_regclass('public.documents') and not tgisinternal)
         and exists (select 1 from pg_trigger where tgname = 'zz_service_note_latest_upd'
                      and tgrelid = to_regclass('public.documents') and not tgisinternal))),
    (287, 'Spare Recycling: its own track, hidden in Audit Mode', 'Asked for 2026-10-04: a parallel track under Indoor Service -- recycle_requests (RCY/YY/NNNN), recycle_mrs + lines (RMRS/YY/NNNN, no approval), recycle_issues (Stores stock out WITH unit cost), recycle_consumption (capped at the RECYCLING hand stock), recycle_other_costs -- none of it touching the regular spare or hand-stock tables, and every policy refusing while Audit Mode is on. NO means a table, the guard on requests or the audit-mode rule is missing. Restore: recycling.sql (0355)',
        (to_regclass('public.recycle_requests') is not null
     and to_regclass('public.recycle_consumption') is not null
     and to_regclass('public.recycle_request_list') is not null
     and exists (select 1 from pg_trigger where tgname = 'recycle_consumption_guard' and not tgisinternal)
     and coalesce((select p.prosrc like '%audit_mode%' from pg_proc p where p.oid = to_regprocedure('public.recycle_may_see()')), false))),
    (288, 'Technical / Service Notes: Beta Edit saves many notes at once', 'save_service_notes(jsonb) writes every edited note in one transaction, all or nothing, as SECURITY INVOKER so documents_update decides; callable by a signed-in user, never the public key (0356). Restore: documents.sql (0356)',
        (to_regprocedure('public.save_service_notes(jsonb)') is not null
         and not coalesce((select p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.save_service_notes(jsonb)')), true)
         and not has_function_privilege('anon', to_regprocedure('public.save_service_notes(jsonb)'), 'EXECUTE')
         and has_function_privilege('authenticated', to_regprocedure('public.save_service_notes(jsonb)'), 'EXECUTE'))),
    (289, 'Objective: product failure is a call within 3 months of installation, over a rolling 12 months', 'objective_settings holds the two numbers (failure_window_months, failure_rolling_months), edited on Admin -> SLA / Objective Configuration by a holder of objective.manage, and objective_value() reads them (0357): a machine of the product whose WARRANTY START is in the rolling window is in the denominator, and it has failed when a field call on its serial falls within the window months of that date. Checked on the function body naming the setting, not on the table alone -- a table beside the old calculation would answer yes and compute the old figure. NO means the Recent Failure Rate objectives still count every field call over the whole fleet. Restore: objective.sql',
        (to_regclass('public.objective_settings') is not null
         and to_regprocedure('public.objective_setting(text,integer)') is not null
         and coalesce((select p.prosrc like '%failure_window_months%'
                         from pg_proc p where p.oid = to_regprocedure('public.objective_value(bigint,integer)')), false))),
    (290, 'Objective: the failure rate re-calculates inside the time limit', 'objective_value() works the failure rate out as ONE hashed join of the window''s machines to the window''s calls, with the two settings read once and the query EXECUTEd so it is never generic-planned (0359). 0357''s version searched the calls once per machine and was generic-planned after its fifth run: Re-Calculate ran past the statement timeout ("Could not re-calculate: canceling statement due to statement timeout", 2026-10-04). Same rule, same figures. NO means Re-Calculate can still time out on a large register. Restore: objective.sql',
        coalesce((select p.prosrc like '%into n_den, n_num using v_prod, v_serial, v_from, v_upto, v_win%'
                    from pg_proc p where p.oid = to_regprocedure('public.objective_value(bigint,integer)')), false)),
    (291, 'SLA / Objective Configuration: Technical Support has the page', 'mod:/sla-objective-config is in the technical_support role (0358, the user, 2026-10-04: "Grant the page to Technical Support as well") -- the page alone, its cards read-only until Admin config or the objective permission is ticked. Row 114 holds the general rule that Technical Support carries every page the Admin does; this row names the one this change granted. Restore: objective.sql',
        (to_regclass('public.app_roles') is null
         or exists (select 1 from public.app_roles where role = 'technical_support'
                     and permissions ? 'mod:/sla-objective-config'))),
    (299, 'Spare Recycling: Start Work, its working-day SLA, one request per spare, import from MRN', 'Asked for 2026-10-04. start_recycle_work() is the only writer of work_started_at; recycle_sla_due() adds the recycling SLA''s working days (app_settings recycle_sla_working_days / recycle_sla_weekend_days, set only by set_recycle_sla() from the SLA page); register_recycle_requests() makes N requests of one spare each and the guard refuses a request of more than one; recycle_mrn_lines() reads material_returns read-only. NO means one of the four functions is missing. Restore: recycling.sql (0365)',
        (to_regprocedure('public.start_recycle_work(bigint,timestamptz)') is not null
     and to_regprocedure('public.recycle_sla_due(timestamptz)') is not null
     and to_regprocedure('public.register_recycle_requests(text,text,text,integer,date,text,text,text,text)') is not null
     and to_regprocedure('public.recycle_mrn_lines(text,integer)') is not null
     and coalesce((select p.prosrc like '%recycle_start%' from pg_proc p where p.oid = to_regprocedure('public.recycle_requests_guard()')), false))),
    (305, 'Indoor Service: a Field Return is a Troubleshooting job, held to the Repair rule', 'Asked for 2026-10-04. indoor_jobs_activity_check admits Troubleshooting, and indoor_jobs_guard() refuses to dispatch or close a Troubleshooting job before its quality check, as for Repair and Rework (0370). NO means the check or the guard has not been re-run. Restore: indoor.sql (0370)',
        (coalesce((select pg_get_constraintdef(c.oid) like '%Troubleshooting%' from pg_constraint c
                    where c.conrelid = to_regclass('public.indoor_jobs') and c.conname = 'indoor_jobs_activity_check'), false)
     and coalesce((select p.prosrc like '%''Troubleshooting''%' from pg_proc p where p.oid = to_regprocedure('public.indoor_jobs_guard()')), false))),
    (306, 'Indoor Service: the job''s Call Status / Call Pending Reason file its visit and set its status', 'Asked for 2026-10-04. indoor_jobs.call_status (the visit form''s three statuses) and call_pending_reason; zy_indoor_jobs_call_status derives the job''s status from them and keeps the visit draft in step; indoor_jobs_guard() and approve_indoor_dc() read them through indoor_visit_status() instead of the fixed Unsolved / Return to Field (0372). NO means indoor.sql has not been re-run since. Restore: indoor.sql (0372)',
        (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'indoor_jobs' and column_name = 'call_pending_reason')
     and exists (select 1 from pg_trigger where tgname = 'zy_indoor_jobs_call_status' and not tgisinternal)
     and coalesce((select p.prosrc like '%indoor_visit_status%' from pg_proc p where p.oid = to_regprocedure('public.approve_indoor_dc(text,boolean)')), false)
     and coalesce((select p.prosrc like '%indoor_visit_status%' from pg_proc p where p.oid = to_regprocedure('public.indoor_jobs_guard()')), false))),
    (307, 'Indoor Service: New device is its own kind', 'Asked for 2026-10-04. indoor_jobs_kind_check admits New device, and create_indoor_dc() consigns it, like a DEMO unit, to the party it is going to (0374). NO means indoor.sql has not been re-run since. Restore: indoor.sql (0374)',
        (coalesce((select pg_get_constraintdef(c.oid) like '%New device%' from pg_constraint c
                    where c.conrelid = to_regclass('public.indoor_jobs') and c.conname = 'indoor_jobs_kind_check'), false)
     and coalesce((select p.prosrc like '%''New device''%' from pg_proc p
                    where p.oid = to_regprocedure('public.create_indoor_dc(bigint[],text,text,date,text,text,jsonb,text)')), false))),
    (308, 'Spare Recycling: a request can be deleted, with its consumption and costs', 'Asked for 2026-10-04. delete_recycle_requests() asks recycle.delete (and Audit Mode off), removes the requests with their consumption and other costs and unlinks their MRSs; the consumption and other-cost guards step aside only for it (0376). NO means recycling.sql has not been re-run since. Restore: recycling.sql (0376)',
        (to_regprocedure('public.delete_recycle_requests(bigint[])') is not null
     and coalesce((select p.prosrc like '%rithi.recycle_delete%' from pg_proc p where p.oid = to_regprocedure('public.recycle_consumption_guard()')), false)
     and coalesce((select p.prosrc like '%rithi.recycle_delete%' from pg_proc p where p.oid = to_regprocedure('public.recycle_other_costs_guard()')), false))),
    (309, 'Pre-Delivery Quality Check: its own register, every field mandatory, never deleted', 'Asked for 2026-10-05. pdqc_records (0377) with the R/SER/QC/007 columns NOT NULL, the inspector stamped by zz_pdqc_stamp, row-level security on, and no DELETE grant to authenticated. NO means indoor.sql has not been re-run since. Restore: indoor.sql (0377)',
        (to_regclass('public.pdqc_records') is not null
     and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.pdqc_records')), false)
     and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.pdqc_records') and tgname = 'zz_pdqc_stamp')
     and coalesce((select a.attnotnull from pg_attribute a where a.attrelid = to_regclass('public.pdqc_records') and a.attname = 'pcmv_o2_100'), false)
     and not coalesce((select has_table_privilege('authenticated', 'public.pdqc_records', 'DELETE') where to_regclass('public.pdqc_records') is not null), false))),
    (310, 'Pre-Delivery Quality Check: every check numbered PDQC/YY/NNNN', 'Asked for 2026-10-05. pdqc_records.pdqc_no (0378), NOT NULL and unique, given by zy_pdqc_number on insert and kept on every update. NO means indoor.sql has not been re-run since. Restore: indoor.sql (0378)',
        (coalesce((select a.attnotnull from pg_attribute a where a.attrelid = to_regclass('public.pdqc_records') and a.attname = 'pdqc_no'), false)
     and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.pdqc_records') and tgname = 'zy_pdqc_number')
     and to_regclass('public.pdqc_records_pdqc_no') is not null)),
    (311, 'Devices report their Part Master too', 'device_cache_status.parts / parts_at, and device_cache_report() returning them (0380). Since v0.10.105 every device keeps the Part Master the spare pickers read for six hours and says how many parts it holds and when they were stored. NO means device_cache.sql has not been re-run since. Restore: device_cache.sql (0380)',
        (exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'device_cache_status' and column_name = 'parts_at')
         and exists (select 1 from pg_proc p
                      where p.oid = to_regprocedure('public.device_cache_report()')
                        and pg_get_function_result(p.oid) like '%parts_at%'))),
    (312, 'Master reads asked once per query', 'parties_read, products_read, parts_read and masters_read wrap auth.role() in a sub-select, so it is asked once per statement instead of once per row (0381). Who may read is unchanged. NO means rbac.sql has not been re-run since. Restore: rbac.sql (0381)',
        (select count(*) = 4 from pg_policies
          where schemaname = 'public' and policyname in ('parties_read', 'products_read', 'parts_read', 'masters_read')
            and qual ilike '%SELECT auth.role()%')),
    (313, 'Feedback found by call number, serial and date without reading the whole table', 'feedback_call_number_created_idx, feedback_serial_idx and feedback_created_id_idx (0381). NO means data_integrity.sql has not been re-run since. Restore: data_integrity.sql (0381)',
        (to_regclass('public.feedback_call_number_created_idx') is not null
     and to_regclass('public.feedback_serial_idx') is not null
     and to_regclass('public.feedback_created_id_idx') is not null)),
    (314, 'Search is index-backed: the trigram indexes behind every substring search', 'pg_trgm GIN indexes on products (serial_number, item_name, party_name), parties (party_name) and the three call tables (ucn, call_number, party_name, serial, product_name) -- 0052, which creates them only where pg_trgm is installed. Without them every type-to-search is a scan of the whole table and the big ones time out. NO means pg_trgm is not enabled (Dashboard -> Database -> Extensions) or performance.sql has not been run since it was. Restore: performance.sql (0052)',
        (to_regclass('public.products_serial_number_trgm') is not null
     and to_regclass('public.products_item_name_trgm') is not null
     and to_regclass('public.products_party_name_trgm') is not null
     and to_regclass('public.parties_party_name_trgm') is not null
     and to_regclass('public.field_calls_ucn_trgm') is not null
     and to_regclass('public.installation_calls_serial_trgm') is not null
     and to_regclass('public.pm_calls_party_name_trgm') is not null)),
    (315, 'No index duplicates a wider one', 'The eight prefix-redundant btrees (masters_name_idx, reports_ucn_idx, reports_call_number_idx, material_returns_uid_idx, documents_kind_idx, handstock_opening_eng_idx, products_machine_idx, parts_item_detail_key_idx) are gone and their wider twins remain (0382). Each cost every write to its table and served no lookup the wider index does not. NO means performance.sql has not been re-run since, OR an older bundle re-created one -- check which name is back. Restore: performance.sql (0382)',
        (to_regclass('public.masters_name_idx') is null and to_regclass('public.reports_ucn_idx') is null
     and to_regclass('public.reports_call_number_idx') is null and to_regclass('public.material_returns_uid_idx') is null
     and to_regclass('public.documents_kind_idx') is null and to_regclass('public.handstock_opening_eng_idx') is null
     and to_regclass('public.products_machine_idx') is null and to_regclass('public.parts_item_detail_key_idx') is null
     and to_regclass('public.masters_active_idx') is not null and to_regclass('public.reports_ucn_entry_idx') is not null
     and to_regclass('public.products_machine_key_uniq') is not null and to_regclass('public.parts_item_detail_key_uniq') is not null)),
    (316, 'A transfer can give the new owner a fresh warranty, which the machine wears', 'ownership_transfers carries warranty_start / warranty_months / warranty_years / warranty_end; ownership_transfer_warranty works out the years and the end and needs the period and the Reference no.; sync_product_machine() gives the machine that warranty, numbered with the transfer''s Reference no., when it starts on or after the sale''s (0383). NO means sales_contracts.sql has not been re-run since. Restore: sales_contracts.sql (0383)',
        (exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'ownership_transfers' and column_name = 'warranty_end')
     and exists (select 1 from pg_trigger where tgname = 'ownership_transfer_warranty' and not tgisinternal)
     and coalesce((select p.prosrc like '%use_ft%' from pg_proc p
                    where p.oid = to_regprocedure('public.sync_product_machine(text,text)')), false))),
    (317, 'Hand Stock: the whole balance in one request', 'handstock_balance_all() (0384) returns the balance as one jsonb array, SECURITY INVOKER (the reader''s own row-level security bounds it, as the view) with work_mem raised for the call, and the public key cannot run it. The Hand Stock and Hand Stock Report screens read it once per load instead of once per page and once per search keystroke. NO means HandStock_X.sql has not been re-run since, or the function was re-created as definer. Restore: HandStock_X.sql (0384)',
        (to_regprocedure('public.handstock_balance_all()') is not null
     and not coalesce((select p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.handstock_balance_all()')), true)
     and coalesce((select 'work_mem=64MB' = any(p.proconfig) from pg_proc p where p.oid = to_regprocedure('public.handstock_balance_all()')), false)
     and not coalesce(has_function_privilege('anon', 'public.handstock_balance_all()', 'EXECUTE'), true)
     and coalesce(has_function_privilege('authenticated', 'public.handstock_balance_all()', 'EXECUTE'), false))),
    (318, 'Stores Dispatch Report and the part''s IND/IMP', 'parts.ind_imp; the view stores_dispatch_report (security_invoker, granted to authenticated) in the AppSheet Stores format, with exact days from the final approval and "No approval date" where none; mod:/exports/stores-dispatch merged into admin, technical_support, stores_incharge and spare_coordinator (0385). Restore: HandStock_X.sql (0385)',
        (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'parts' and column_name = 'ind_imp')
         and to_regclass('public.stores_dispatch_report') is not null
         and coalesce((select array_to_string(c.reloptions, ',') like '%security_invoker=on%' from pg_class c where c.oid = to_regclass('public.stores_dispatch_report')), false)
         and has_table_privilege('authenticated', to_regclass('public.stores_dispatch_report'), 'SELECT')
         and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'stores_dispatch_report' and column_name = 'Dispatched in (Days - Group)'))),
    (319, 'Stores Dispatch Report: the historical stock outs from 2025', 'stores_dispatch_report also reads spare_issue_history for stock outs dated from 1 January 2025 (India time) not already dispatched in RITHI, with a Source column (RITHI / Historical); dmy_ts() reads the file''s day-first dates kept in data (0387, widened to 2026 by 0388). NO means HandStock_X.sql has not been re-run since, or the view lost security_invoker. Restore: HandStock_X.sql (0388)',
        (to_regprocedure('public.dmy_ts(text)') is not null
         and to_regprocedure('public.text_num(text)') is not null
         and coalesce((select array_to_string(c.reloptions, ',') like '%security_invoker=on%' from pg_class c where c.oid = to_regclass('public.stores_dispatch_report')), false)
         and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'stores_dispatch_report' and column_name = 'Source'))),
    (320, 'PM calls: read newest registration first', 'the index pm_calls_reg_at_desc_idx (reg_at desc, reg_date desc, id desc) that serves the PM register''s newest-registration-first read (0389). NO means call_requests.sql has not been re-run since; the register still sorts correctly without it, only slower. Restore: call_requests.sql (0389)',
        (to_regclass('public.pm_calls_reg_at_desc_idx') is not null)),
    (321, 'KPI Export (Field_INST) includes PM calls', 'kpi_field_inst reads pm_calls as well as field_calls and installation_calls (0390), cancelled calls of each left out. NO means performance.sql has not been re-run since. Restore: performance.sql (0390)',
        coalesce((select pg_get_viewdef(to_regclass('public.kpi_field_inst')) like '%pm_calls%'
                   where to_regclass('public.kpi_field_inst') is not null), false)),
    (322, 'An ownership transfer: OT number given by the database, its invoice on the machine, its files', 'ownership_transfers carries invoice_no / invoice_date / attachments; ownership_transfer_number gives a transfer saved with no Reference no. the next OT number after the highest OTnnnn and keeps it on edit; sync_product_machine() gives the machine the latest transfer''s invoice when it is dated on or after the sale''s (0391). NO means sales_contracts.sql has not been re-run since. Restore: sales_contracts.sql (0391)',
        (exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'ownership_transfers' and column_name = 'attachments')
     and to_regprocedure('public.ot_next_no()') is not null
     and exists (select 1 from pg_trigger where tgname = 'ownership_transfer_number' and not tgisinternal)
     and coalesce((select p.prosrc like '%use_ti%' and p.prosrc like '%use_ft%' from pg_proc p
                    where p.oid = to_regprocedure('public.sync_product_machine(text,text)')), false))),
    (323, 'Objective: each objective has a Status', 'quality_objectives.status (Active / Not Working / Do Not Use) with its check (0392); the five deleted 2026 objectives restored as Not Working. NO means objective.sql has not been re-run since. Restore: objective.sql (0392)',
        exists (select 1 from pg_constraint where conrelid = to_regclass('public.quality_objectives')
                  and conname = 'quality_objectives_status_check')),
    (324, 'Objective: failure rate from the DCCR by commissioning month', 'dccr_failure_cohorts() / dccr_failure_calls() and objective_value''s dccr_failure_cohort branch (0393); the 2026 product failure rates on that key. NO means objective.sql has not been re-run since. Restore: objective.sql (0393)',
        (to_regprocedure('public.dccr_failure_cohorts(bigint,date)') is not null
     and coalesce((select p.prosrc like '%dccr_failure_cohort%' from pg_proc p where p.oid = to_regprocedure('public.objective_value(bigint,integer)')), false))),
    (325, 'A historical call load notifies nobody', 'notify_call_allotted() returns early while rithi.silent_import is on (0394). NO means notifications.sql has not been re-run since. Restore: notifications.sql (0394)',
        coalesce((select p.prosrc like '%rithi.silent_import%' from pg_proc p where p.oid = to_regprocedure('public.notify_call_allotted()')), false)),
    (326, 'The old DCCR register loads with its calls', 'dccr_history_import with its dccr_history_apply trigger, row-level security on and no DELETE grant (0395). NO means daily_review.sql has not been re-run since. Restore: daily_review.sql (0395)',
        (to_regclass('public.dccr_history_import') is not null
     and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.dccr_history_import') and tgname = 'dccr_history_apply')
     and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.dccr_history_import')), false))),
    (327, 'Re-calculate works out Active objectives only', 'recalc_quality_objectives(year, keep) loops over objectives whose status is Active (0396). NO means objective.sql has not been re-run since. Restore: objective.sql (0396)',
        coalesce((select p.prosrc like '%coalesce(status, ''Active'') = ''Active''%' from pg_proc p where p.oid = to_regprocedure('public.recalc_quality_objectives(integer,boolean)')), false)),
    (328, 'A PM call whose consumption is a Spare joins the DCCR review', 'dccr_calls (Field + reviewed PM calls, security_invoker), field_call_review and its summary reading it, and zz_pm_spare_to_dccr on spare_consumption (0397). NO means daily_review.sql has not been re-run since. Restore: daily_review.sql (0397)',
        (to_regclass('public.dccr_calls') is not null
     and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.spare_consumption') and tgname = 'zz_pm_spare_to_dccr')
     and coalesce((select pg_get_viewdef(to_regclass('public.field_call_review')) like '%dccr_calls%'
                    where to_regclass('public.field_call_review') is not null), false))),
    (329, 'PM Due: each visit due in the month, Generated or Missed PM, with its two rules', 'pm_visits_due(date) (0403) and pm_due_latest_reg_at(date) (0401), SECURITY DEFINER with their own pm.generate check, not executable by anon: visit k on start + k x months x 30 / visits days, GENERATED when a not-cancelled PM call reads k / N in the cover period, accessories marked, each row''s installation call and party type given for the screen to filter by (0403/0404); 0401''s count-based pm_due is dropped. NO means sales_contracts.sql has not been re-run since. Restore: sales_contracts.sql (0404)',
        (to_regprocedure('public.pm_visits_due(date)') is not null
     and to_regprocedure('public.pm_due_latest_reg_at(date)') is not null
     and to_regprocedure('public.pm_due(date)') is null
     and coalesce((select p.prosecdef and p.prosrc like '%30.0%' and p.prosrc like '%pm.generate%' and p.prosrc like '%ACCESSORY%'
                          and p.prosrc like '%installation_calls%' and p.prosrc like '%CUSTOMER%'
                          and p.prosrc like '%r.istate is null or r.istate = ''Solved''%'
                     from pg_proc p where p.oid = to_regprocedure('public.pm_visits_due(date)')), false)
     and not coalesce(has_function_privilege('anon', to_regprocedure('public.pm_visits_due(date)'), 'execute'), true))),
    (330, 'An installation call registers the pending installation requests for its machine', 'zz_install_call_registers_requests on installation_calls, running install_call_registers_requests() (0406): a new installation call gives its UCN to every PENDING Installation request for the same product + serial and marks it Registered; the function is a trigger only, callable by nobody. NO means call_requests.sql has not been re-run since. Restore: call_requests.sql (0406)',
        (exists (select 1 from pg_trigger where tgrelid = to_regclass('public.installation_calls') and tgname = 'zz_install_call_registers_requests')
     and to_regprocedure('public.install_call_registers_requests()') is not null
     and not coalesce(has_function_privilege('authenticated', to_regprocedure('public.install_call_registers_requests()'), 'execute'), true))),
    (331, 'The PM schedule of one Warranty or Contract entry', 'pm_schedule(text, text) (0407): every visit of every machine on one SA or MC entry, generated when a not-cancelled PM call reads k / N, SECURITY DEFINER with its own pm.generate check, not executable by anon. NO means sales_contracts.sql has not been re-run since. Restore: sales_contracts.sql (0407)',
        (to_regprocedure('public.pm_schedule(text, text)') is not null
     and coalesce((select p.prosecdef and p.prosrc like '%pm.generate%' and p.prosrc like '%30.0%'
                     from pg_proc p where p.oid = to_regprocedure('public.pm_schedule(text, text)')), false)
     and not coalesce(has_function_privilege('anon', to_regprocedure('public.pm_schedule(text, text)'), 'execute'), true))),
    (332, 'Tags on the User Master', 'user_directory.tags with its tidy trigger user_directory_tags_tidy (0408): free-text tags, several per person, trimmed and one per spelling case-blind; a person tagged CAPA Responsibility is offered as CAPA Responsibility on the Field Failure Register. NO means the User Master has no Tags. Restore: user_directory.sql (0408)',
        (exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'user_directory' and column_name = 'tags')
     and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.user_directory') and tgname = 'user_directory_tags_tidy'))),
    (333, 'The old FFR update log loads into each report''s update log', 'ffr_sheet_updates and ffr_load_sheet_updates(jsonb) (0409): the old Field Failure Register - Update sheet, matched on FFR No + UCN, each row a dated entry in ffr_history and the report taking the latest values; a definer with its own ffr.manage + bulk.upload check, not executable by anon; ffr_history_write() silent while it applies. NO means the loader on the Field Failure Register cannot run. Restore: data_integrity.sql (0409)',
        (to_regclass('public.ffr_sheet_updates') is not null
     and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.ffr_sheet_updates')), false)
     and coalesce((select p.prosecdef and p.prosrc like '%bulk.upload%'
                     from pg_proc p where p.oid = to_regprocedure('public.ffr_load_sheet_updates(jsonb)')), false)
     and not coalesce(has_function_privilege('anon', to_regprocedure('public.ffr_load_sheet_updates(jsonb)'), 'execute'), true)
     and coalesce((select p.prosrc like '%rithi.ffr_sheet_import%'
                     from pg_proc p where p.oid = to_regprocedure('public.ffr_history_write()')), false))),
    (334, 'An imported FFR''s update log starts on its FFR Date', 'ffr_history_created() (0410): a report loaded from the old register is logged as raised on its FFR Date, the load time kept as changes._loaded_at (and, once, the entries already written moved to it). Only the function is tested: an FFR Date corrected later leaves its entry on the date the report was raised with, which is not a fault. NO means imported reports are still logged as raised on the day they are loaded. Restore: data_integrity.sql (0410)',
        (coalesce((select p.prosrc like '%_loaded_at%' from pg_proc p where p.oid = to_regprocedure('public.ffr_history_created()')), false))),
    (335, 'Hand stock starts at the WinMax opening, 09-Jun-2022', 'handstock_line(date) (0412): the period line at midnight in India, read by handstock_cutoff() and close_handstock_period() alike; handstock_period closed through 08-Jun-2022 or later, so nothing older than the WinMax opening is counted. NO means hand stock still counts movements the WinMax opening already holds, or splits days at 05:30 IST. Restore: HandStock_X.sql (0412)',
        (to_regprocedure('public.handstock_line(date)') is not null
     and coalesce((select p.prosrc like '%handstock_line%' from pg_proc p where p.oid = to_regprocedure('public.handstock_cutoff()')), false)
     and coalesce((select p.prosrc like '%handstock_line(p_through)%' from pg_proc p where p.oid = to_regprocedure('public.close_handstock_period(date)')), false)
     and coalesce((select closed_through >= date '2022-06-08' from public.handstock_period limit 1), false))),
    (336, 'Labour charges are booked, never stock', 'parts.labour_charge, labour_part_codes() and the trigger labour_charge_qty_one on spare_consumption (0413): a labour charge is quantity 1, has no hand stock line (handstock_movements leaves it out) and sends no negative-stock notice. NO means SC001 / TC001 / INS-001 still show as hand stock below zero. Restore: HandStock_X.sql (0413)',
        (exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'parts' and column_name = 'labour_charge')
     and to_regprocedure('public.labour_part_codes()') is not null
     and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.spare_consumption') and tgname = 'labour_charge_qty_one')
     and coalesce(pg_get_viewdef(to_regclass('public.handstock_movements')) like '%labour_part_codes%', false)
     and coalesce((select p.prosrc like '%labour_part_codes%' from pg_proc p
                     where p.oid = to_regprocedure('public.notify_negative_handstock(text,text,numeric,numeric,text,text)')), false))),
    (337, 'A labour charge is not requested as a spare', 'The trigger labour_not_requested on spare_request_lines (0414): a new spare request line naming a labour charge, or a line re-pointed at one, is refused unless it is an import. NO means a labour charge can still be requested from Stores. Restore: HandStock_X.sql (0414)',
        (exists (select 1 from pg_trigger where tgrelid = to_regclass('public.spare_request_lines') and tgname = 'labour_not_requested'))),
    (338, 'A refurbished part is not issued in Audit Mode', 'The trigger refurb_not_in_audit_mode on spare_dispatch_lines (0415): while Audit Mode is on, a dispatch line written as refurbished, or marked so later, is refused. NO means a refurbished issue can still be written while Audit Mode is on. Restore: HandStock_X.sql (0415)',
        (exists (select 1 from pg_trigger where tgrelid = to_regclass('public.spare_dispatch_lines') and tgname = 'refurb_not_in_audit_mode'))),
    (339, 'A Recent Failure Rate is measured as of today', 'objective_value() (0416): the dccr_failure_cohort branch counts the failing calls registered up to today, the month choosing only its twelve commissioning months. NO means each month is still measured as at its own end. Restore: objective.sql (0416)',
        (coalesce((select p.prosrc like '%v_from, v_win) cr%' from pg_proc p where p.oid = to_regprocedure('public.objective_value(bigint,integer)')), false))),
    (340, 'Spare Insights is planned with its dates', 'spare_insights(date, date) (0417): plpgsql running its query with EXECUTE ... USING, so it is planned with the window''s dates each call, and still security invoker. NO means the SQL-language version is back, whose generic plan times out on a year of consumption. Restore: performance.sql (0417)',
        (coalesce((select l.lanname = 'plpgsql' and p.prosrc ilike '%execute%' and not p.prosecdef
                     from pg_proc p join pg_language l on l.oid = p.prolang
                    where p.oid = to_regprocedure('public.spare_insights(date,date)')), false))),
    (341, 'A Missed PM is left out of the PM objective', 'objective_value() and objective_evidence() (0418): a PM call added after the end of its registration month is left out of a PM open-rate objective unless calc_params.missed_pm is include. NO means Missed PMs are still counted in the PM figure. Restore: objective.sql (0418)',
        (coalesce((select p.prosrc like '%missed_pm%' from pg_proc p where p.oid = to_regprocedure('public.objective_value(bigint,integer)')), false)
     and coalesce((select p.prosrc like '%missed_pm%' from pg_proc p where p.oid = to_regprocedure('public.objective_evidence(bigint,integer)')), false))),
    (342, 'The Customer feedback objective is worked out as the workbook does', 'feedback_satisfaction(jsonb, text) with feedback_score() and feedback_questions(), and the feedback_satisfaction branch of objective_value() and objective_evidence() (0422): Excellent 4 .. Poor 1, installation /20, PM / Field /24, averaged by visit date. NO means the Customer feedback objective cannot be computed. Restore: objective.sql (0422)',
        (to_regprocedure('public.feedback_satisfaction(jsonb,text)') is not null
     and coalesce((select p.prosrc like '%feedback_satisfaction%' from pg_proc p where p.oid = to_regprocedure('public.objective_value(bigint,integer)')), false)
     and coalesce((select p.prosrc like '%feedback_satisfaction%' from pg_proc p where p.oid = to_regprocedure('public.objective_evidence(bigint,integer)')), false))),
    (343, 'Objective figures date a visit in India time', 'objective_value() and objective_evidence() (0423): every stored time is turned into an India date (at time zone Asia/Kolkata) before its date is taken -- no bare visit_at::date is left. NO means a visit between 00:00 and 05:30 IST still counts the day before. Restore: objective.sql (0423)',
        (coalesce((select p.prosrc not like '%r.visit_at::date%' and p.prosrc like '%r.visit_at at time zone%'
                     from pg_proc p where p.oid = to_regprocedure('public.objective_value(bigint,integer)')), false)
     and coalesce((select p.prosrc not like '%r.visit_at::date%' and p.prosrc like '%r.visit_at at time zone%'
                     from pg_proc p where p.oid = to_regprocedure('public.objective_evidence(bigint,integer)')), false))),
    (344, 'Call registers show First Attended, Last Visit and Solved dates', 'call_dates (0424): a security_invoker view over calls giving each call its First Attended (earlier of first visit and first spare request), Last Visit and Solved dates as India dates, granted to authenticated; call_first_spare_on() reads the spare requests for a call the caller may see and is closed to the public key. NO means the three columns on the Field, Installation and PM registers read blank. Restore: performance.sql (0424)',
        (to_regclass('public.call_dates') is not null
     and coalesce((select 'security_invoker=on' = any (c.reloptions) from pg_class c where c.oid = to_regclass('public.call_dates')), false)
     and coalesce(has_table_privilege('authenticated', 'public.call_dates', 'select'), false)
     and to_regprocedure('public.call_first_spare_on(text)') is not null
     and not has_function_privilege('anon', 'public.call_first_spare_on(text)', 'execute')
     and coalesce((select pg_get_viewdef(to_regclass('public.call_dates')) like '%Asia/Kolkata%'), false))),
    (345, 'KPI export dates every call in India time', 'kpi_field_inst (0425): Call Attended On, Call Solved Date & Time, the registration day the day counts start from, and Failure Month are India dates, and the first spare request follows the rule of call_first_spare_on() -- since 0471 through call_first_spare_dates(), the same rule asked once per export -- so the export agrees with the call registers. NO means nearly every Attended and Solved date in the export reads a day early. Restore: performance.sql (0425, 0471)',
        coalesce((select pg_get_viewdef(to_regclass('public.kpi_field_inst')) like '%call_first_spare_dates%'
                     and pg_get_viewdef(to_regclass('public.kpi_field_inst')) like '%Asia/Kolkata%'
                     and pg_get_viewdef(to_regclass('public.kpi_field_inst')) not like '%(s.visit_at)::date%'
                     and pg_get_viewdef(to_regclass('public.kpi_field_inst')) not like '%(v.solved_at)::date%'
                   where to_regclass('public.kpi_field_inst') is not null), false)),
    (346, 'Files can be kept with a stock transfer and a material return', 'stock_record_files (0426): row-level security on, read and attach policies that follow the transfer / return, select and insert granted to authenticated and nothing else, nothing to the public key, and the stamp trigger that writes who attached a file and when. NO means the Files column and the attach buttons on Stock Transfer (MTN) and Material Returns fail. Restore: HandStock_X.sql (0426)',
        (to_regclass('public.stock_record_files') is not null
     and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.stock_record_files')), false)
     and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'stock_record_files' and policyname in ('srf_read', 'srf_insert')) = 2
     and coalesce(has_table_privilege('authenticated', 'public.stock_record_files', 'insert'), false)
     and not coalesce(has_table_privilege('authenticated', 'public.stock_record_files', 'update'), true)
     and not coalesce(has_table_privilege('authenticated', 'public.stock_record_files', 'delete'), true)
     and not coalesce(has_table_privilege('anon', 'public.stock_record_files', 'select'), true)
     and exists (select 1 from pg_trigger where tgname = 'stock_record_files_stamp' and tgrelid = to_regclass('public.stock_record_files')))),
    (347, 'Every SLA has a name', 'sla_rules_label_named (0427): a blank SLA name is refused, because the Dashboard shows each SLA''s tile and list under its name. NO means a blank name can be saved and a tile or list would have no heading. Restore: sla.sql (0427)',
        exists (select 1 from pg_constraint where conname = 'sla_rules_label_named' and conrelid = to_regclass('public.sla_rules'))),
    (348, 'Objective: the Total column is calculated', 'objective_total() and the trigger zx_quality_objectives_total (0428): a calculated objective''s Total is the sum of its months (FFR count) or the average of the months that carry a figure (every percentage), restated whenever a month changes; a typed objective keeps its typed Total. NO means the Total column still shows the figure typed in from the sheet. Restore: objective.sql (0428)',
        (to_regprocedure('public.objective_total(public.quality_objectives)') is not null
     and exists (select 1 from pg_trigger where tgname = 'zx_quality_objectives_total' and tgrelid = to_regclass('public.quality_objectives')))),
    (349, 'Call History: the calls before RITHI, kept apart', 'call_history (0429): row-level security on, read like a call, written with bulk.upload, deleted only by a holder of call_history.delete (0504, a whole upload at a time), never read or deleted through the public key, keyed by UC No. + Call No., and carrying no trigger but the loader stamp, the source / year / duplicate rule (0432) and the register it fills on its own row (0451) and the PM call-type spelling (0509) -- so nothing is created from a historical call. NO means the Call History upload in Bulk Uploads cannot load. Restore: daily_review.sql (0429)',
        (to_regclass('public.call_history') is not null
     and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.call_history')), false)
     and to_regclass('public.call_history_key') is not null
     -- Deleting is call_history.delete's (0504): a DELETE grant only beside the
     -- policy that asks it, and never one for the public key.
     and (not coalesce(has_table_privilege('authenticated', 'public.call_history', 'delete'), true)
          or exists (select 1 from pg_policy where polrelid = to_regclass('public.call_history') and polname = 'ch_delete'
                      and pg_get_expr(polqual, polrelid) like '%call_history.delete%'))
     and not coalesce(has_table_privilege('anon', 'public.call_history', 'delete'), true)
     and not coalesce(has_table_privilege('anon', 'public.call_history', 'select'), true)
     and (select count(*) from pg_trigger where tgrelid = to_regclass('public.call_history') and not tgisinternal
            and tgname not in ('call_history_stamp', 'call_history_year_default', 'call_history_zz_keep_latest', 'call_history_register', 'a0_call_type_uniform', 'zzz_sys_stamp') and tgname not like 'record_audit%') = 0)),
    (350, 'The old DCCR register keeps its calls as history, in DCCR History', 'dccr_history_apply (0496) keeps each call in dccr_call_history -- never call_history -- and files no visit, and _dccr_failure_calls (0497) counts a DCCR History row with an imported review as a failure, so the DCCR history stays out of the live tables and out of Call History without moving a Recent Failure Rate. NO means a DCCR-history load still files calls into Call History or a live register, or the failure rates read Call History. Restore: daily_review.sql (0496), objective.sql (0497)',
        (coalesce((select p.prosrc like '%insert into public.dccr_call_history%' and p.prosrc not like '%insert into public.call_history%'
                          and p.prosrc not like '%insert into public.reports%'
                     from pg_proc p where p.oid = to_regprocedure('public.dccr_history_apply()')), false)
     and coalesce((select p.prosrc like '%public.dccr_call_history h%' and p.prosrc not like '%public.call_history h%'
                     from pg_proc p where p.oid = to_regprocedure('public._dccr_failure_calls(text,text,date)')), false))),
    (351, 'Call History keeps every source: latest year shown, duplicates flagged', 'call_history.source / record_year / duplicate / duplicates and the trigger call_history_zz_keep_latest (0432): when the same UC No. + Call No. comes from another source or year, the later year''s record shows and the other is kept, flagged -- nothing else done. NO means a second system''s file would overwrite a call''s history. Restore: daily_review.sql (0432)',
        (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'call_history' and column_name = 'duplicates')
     and exists (select 1 from pg_trigger where tgname = 'call_history_zz_keep_latest' and tgrelid = to_regclass('public.call_history')))),
    (352, 'Call registers show the Call Pending Reason of each open call', 'call_dates.pending_reason (0433): the pending reason on the latest visit entry, only while the call is open (not cancelled, not Solved unless re-opened); the view stays security_invoker. NO means the Call Pending Reason column on the Field, Installation and PM registers reads blank. Restore: performance.sql (0433)',
        (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'call_dates' and column_name = 'pending_reason')
     and coalesce((select 'security_invoker=on' = any (c.reloptions) from pg_class c where c.oid = to_regclass('public.call_dates')), false))),
    (353, 'A call cancelled in RITHI reads Cancelled', 'call_open_state_stamp() (0434): a call with cancelled_at set is stamped open_state = Cancelled whatever its latest visit says, and goes back to its visits'' state when restored. NO means a cancelled call still shows Unsolved on the registers, the call report and the DCCR. Restore: call_requests.sql (0434)',
        (coalesce((select p.prosrc like '%cancelled_at is not null then ''Cancelled''%'
                     from pg_proc p where p.oid = to_regprocedure('public.call_open_state_stamp()')), false)
     and not exists (select 1 from public.calls where cancelled_at is not null and open_state is distinct from 'Cancelled'))),
    (354, 'A visit may be dated from the Breakdown Date', 'reports_visit_date_guard() (0436): a visit entered on the form cannot be dated before the call''s Breakdown Date, else its Complaint Date, nor after today. NO means a visit made between the breakdown and the request is refused. Restore: reports.sql (0436)',
        coalesce((select p.prosrc like '%coalesce(c.breakdown_date, c.complaint_date)%'
                    from pg_proc p where p.oid = to_regprocedure('public.reports_visit_date_guard()')), false)),
    (355, 'KPI export: every day count the lowest of complaint-to, breakdown-to and registration-to', 'call_days() + kpi_field_inst (0440, the registration day a third count since 0472): Attended / Solved / Pending Days, TTA and TTS take the lowest of the days from the Complaint Date, the Breakdown Date and the registration day that is not negative, 0 when all are; the view stays security_invoker. TESTED BY VALUE. NO means the export counts from fewer dates than that. Restore: performance.sql (0440, 0472)',
        (to_regprocedure('public.call_days(date,date,date,date)') is not null
     and public.call_days(date '2026-08-07', date '2026-08-06', date '2026-08-08', date '2026-08-09') = 1
     and public.call_days(date '2026-08-07', date '2026-08-06', null, date '2026-08-09') = 2
     and public.call_days(date '2026-08-10', date '2026-08-06', null, date '2026-08-08') = 2
     and public.call_days(date '2026-08-07', date '2026-08-06', null, date '2026-08-01') = 0
     and public.call_days(null, null, date '2026-08-08', date '2026-08-09') = 1
     and coalesce((select pg_get_viewdef(to_regclass('public.kpi_field_inst')) like '%call_days(%'
                     and 'security_invoker=on' = any (c.reloptions)
                    from pg_class c where c.oid = to_regclass('public.kpi_field_inst')), false))),
    (356, 'Attended-within-N-days objectives: the lower of complaint-to and breakdown-to', 'objective_value() and objective_evidence() (0441): days to the first attendance are call_days() (0440). NO means the objective counts from one date only. Restore: objective.sql (0441)',
        (coalesce((select p.prosrc like '%public.call_days(c.complaint_date, c.breakdown_date%' from pg_proc p where p.oid = to_regprocedure('public.objective_value(bigint,integer)')), false)
     and coalesce((select p.prosrc like '%public.call_days(c.complaint_date, c.breakdown_date%' from pg_proc p where p.oid = to_regprocedure('public.objective_evidence(bigint,integer)')), false))),
    (357, 'KPI export says which date each day count came from', 'call_days_from() + kpi_field_inst (0442; the registration day since 0472): Attended / Solved / Pending Days From, after Pending Days, name the date call_days() counted from. TESTED BY VALUE. NO means the export gives the counts without saying which date they came from. Restore: performance.sql (0442, 0472)',
        (to_regprocedure('public.call_days_from(date,date,date,date)') is not null
     and public.call_days_from(date '2026-08-07', date '2026-08-06', null, date '2026-08-09') = 'Complaint Date'
     and public.call_days_from(date '2026-08-07', date '2026-08-06', date '2026-08-08', date '2026-08-09') = 'Registration Date'
     and public.call_days_from(date '2026-08-07', date '2026-08-06', date '2026-08-08', date '2026-08-01') = 'None -- all after (0)'
     and public.call_days_from(date '2026-08-10', date '2026-08-06', null, date '2026-08-08') = 'Breakdown Date'
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'kpi_field_inst' and column_name = 'Pending Days From'))),
    (358, 'Attended-within-N-days evidence carries every date behind the TTA', 'objective_evidence() (0443): for an attended-within-N-days objective each call''s details give Call Registration, Complaint, Breakdown, First Visit and First Visit Recorded Dates, the First Spare Request Date, Attended On, TTA Counted From, TTA (Days) and TTA ( R ). NO means the Objective 11 download lists the calls without the dates behind the TTA. Restore: objective.sql (0443)',
        coalesce((select p.prosrc like '%First Visit Recorded Date%' and p.prosrc like '%TTA ( R )%'
                    from pg_proc p where p.oid = to_regprocedure('public.objective_evidence(bigint,integer)')), false)),
    (359, 'A second feedback on a call is kept under its counted key', 'feedback_key_stamp() on public.feedback (0445): the Visit Entry form''s feedback on a call that already has one is saved as <ucn>-2, -3 ...; the upload, which sends no key, still corrects the call''s own feedback. NO means a call solved again after a re-open answers "duplicate key value violates unique constraint feedback_ucn_key_uniq". Restore: data_integrity.sql (0445)',
        (to_regclass('public.feedback') is null
         or (exists (select 1 from pg_trigger where tgrelid = to_regclass('public.feedback')
                      and tgname = 'feedback_key_stamp' and not tgisinternal)
             and not exists (select 1 from pg_attribute where attrelid = to_regclass('public.feedback')
                              and attname = 'ucn_key' and attgenerated = 's')))),
    (360, 'PM Due names the month''s latest PM call before it creates', 'pm_due_latest_call(date) (0446): the PM call holding the largest registration date-and-time in the month -- UCN, call number, party, product, serial and that time -- with pm_due_latest_reg_at''s pm.generate check, not executable by anon. NO means PM Due cannot say which call a new batch follows. Restore: sales_contracts.sql (0446)',
        (to_regprocedure('public.pm_due_latest_call(date)') is not null
         and not has_function_privilege('anon', 'public.pm_due_latest_call(date)', 'execute'))),
    (361, 'A PM call made from PM Due continues its month''s numbering', 'pm_due_next_call_seq(date) (0447): the next running number for <YY>PM<MON><NNNN>-<letter>-<product>-<serial> -- one more than the largest the month''s PM calls carry, never less than the count + 1 -- with pm.generate''s check, not executable by anon. NO means PM Due cannot number its calls and stops before creating. Restore: sales_contracts.sql (0447)',
        (to_regprocedure('public.pm_due_next_call_seq(date)') is not null
         and not has_function_privilege('anon', 'public.pm_due_next_call_seq(date)', 'execute'))),
    (362, 'New Employee Requests: a manager asks, an approver adds them to the User Master', 'public.employee_requests with approve_employee_request(), reject_employee_request() and employee_request_login() (0449): the request is stamped with who asked and their User Master name as Reporting Manager, the first approval adds the row to user_directory, and nobody updates or deletes a request round the functions. NO means the New Employee Requests page cannot read or save. Restore: training.sql (0449)',
        (to_regclass('public.employee_requests') is not null
         and to_regprocedure('public.approve_employee_request(bigint,jsonb)') is not null
         and to_regprocedure('public.reject_employee_request(bigint,text)') is not null
         and to_regprocedure('public.employee_request_login(bigint,text,text)') is not null
         and not has_function_privilege('anon', 'public.approve_employee_request(bigint,jsonb)', 'execute')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.employee_requests') and tgname = 'employee_request_stamp'))),
    (363, 'KPI Export filters by Call Type', 'kpi_field_inst."Register" (0450): Field / Installation / PM, from the table each call was read from, appended last; security_invoker kept. NO means the Call Type filter on the KPI Export answers an error. Restore: performance.sql (0450)',
        exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'kpi_field_inst' and column_name = 'Register')),
    (364, 'Call History records the register beside the file''s Call Type', 'call_history.register + call_history_register() (0451): Field / Installation / PM chosen on the upload, or read off each row''s own Call Type for a Mixed file; the rows already loaded were given theirs. NO means the Call History upload''s Call Type box is refused. Restore: daily_review.sql (0451)',
        exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'call_history' and column_name = 'register')
        and to_regprocedure('public.call_register_of(text)') is not null),
    (365, 'A New Employee Request raises its Training Request (Training Form R/HR/11)', 'public.training_requests + the employee request''s three triggers (0453): the plan is required on the request, the training request is raised with it, the request''s decision is the training''s approval, and only training.manage edits the rest. NO means a New Employee Request is refused or raises no training request. Restore: training.sql (0453)',
        (to_regclass('public.training_requests') is not null
         and to_regprocedure('public.training_methodology(text)') is not null
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.employee_requests') and tgname = 'zz_employee_request_raise_training')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.employee_requests') and tgname = 'zz_employee_request_training_decision')
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.training_requests') and tgname = 'training_request_guard'))),
    (366, 'Training Forms added from the HR document and signed by the people they name; the signature tracker', 'training_requests.source_doc_url / evaluator_name / trainer_signed / evaluator_signed + sign_training_request() + signature_tracker() + the guard firing on INSERT too (0454). NO means Add from HR document, Sign or the User Master signature tracker answers an error. Restore: training.sql (0454)',
        (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'training_requests' and column_name = 'evaluator_signed')
         and to_regprocedure('public.sign_training_request(bigint,text,integer)') is not null
         and to_regprocedure('public.signature_tracker()') is not null
         and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.training_requests') and tgname = 'training_request_guard'
                       and (tgtype & 4) <> 0))),
    (367, 'The signature on User Master: administrators only, every look audited, refused in Audit Mode', 'user_signature_of() (0455, narrowed by 0456): one person''s signature to a holder of users.signature.view (administrators), writing signature.view to audit_log in the same call, refused while Audit Mode is on. NO means Show signature answers an error, or still answers whoever edits User Master details. Restore: training.sql (0456)',
        to_regprocedure('public.user_signature_of(uuid)') is not null
        and position('users.signature.view' in pg_get_functiondef(to_regprocedure('public.user_signature_of(uuid)'))) > 0
        and position('audit_mode()' in pg_get_functiondef(to_regprocedure('public.user_signature_of(uuid)'))) > 0),
    (368, 'The Product Database''s party follows the latest sale entry or ownership transfer', 'zz_products_party_follows_owner + machine_owner_details() (0457): every insert and update of products takes the party of the later of the latest sale entry and transfer, with the owner''s details, whatever an upload sends; and the one-time re-mapping has run. NO means an upload can still give a sold machine another party. Restore: sales_contracts.sql (0457)',
        exists (select 1 from pg_trigger where tgrelid = to_regclass('public.products') and tgname = 'zz_products_party_follows_owner')
        and to_regprocedure('public.machine_owner_details(text,text)') is not null
        and exists (select 1 from public.one_time_fixes_done where name = '0457_product_party_follows_latest_owner')),
    (369, 'A Training Form from HR: only the Record is filled in; content of training by designation', 'training_content_by_designation + the guard keeping the plan and evaluation of a form from the HR document (0458). NO means the content list answers an error, or an edit can change an HR form''s plan. Restore: training.sql (0458)',
        to_regclass('public.training_content_by_designation') is not null
        and position('old.evaluation_method' in coalesce(pg_get_functiondef(to_regprocedure('public.training_request_guard()')), '')) > 0),
    (370, 'An administrator may upload a person''s signature', 'set_user_signature() + user_signatures.set_by / set_by_name + the stamp honouring the one administrative path (0459). NO means Upload signature on User Master answers an error. Restore: rbac.sql (0459)',
        to_regprocedure('public.set_user_signature(uuid,text)') is not null
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'user_signatures' and column_name = 'set_by_name')
        and position('rithi.signature_upload' in coalesce(pg_get_functiondef(to_regprocedure('public.user_signature_stamp()')), '')) > 0),
    (371, 'A device''s copy notices a change on the server', 'products_sys_updated_on_idx + parties_sys_updated_on_idx (0460): what the "anything changed?" check reads. NO means that check scans the whole table. Restore: sys_columns.sql (0460)',
        to_regclass('public.products_sys_updated_on_idx') is not null and to_regclass('public.parties_sys_updated_on_idx') is not null),
    (372, 'Security: a caller who is not signed in holds no permission', 'has_perm() answers no to the anon role (0461, security scan F-01). NO means the public key in the website still carries an engineer''s rights. Restore: rbac.sql (0461)',
        position('auth.role(), '''') = ''anon''' in coalesce(pg_get_functiondef(to_regprocedure('public.has_perm(text)')), '')) > 0),
    (373, 'Security: internal and signed-in-only functions withdrawn from the public key', 'spare_request_rollup() off every API role; dispatch and receipt off anon (0462, F-03). NO means the public key can still call them. Restore: lockdown.sql (0462)',
        to_regprocedure('public.spare_request_rollup(text)') is null
        or (not has_function_privilege('anon', 'public.spare_request_rollup(text)', 'execute')
            and not has_function_privilege('authenticated', 'public.spare_request_rollup(text)', 'execute'))),
    (374, 'Security: a login on no User Master row gets no profile, and no profile reads no row', 'ensure_my_profile() only for an active User Master address (0463) + zz_needs_a_profile on every table whose read policy is only "any signed-in user" (0464, F-02). NO means one lacks it: re-run lockdown.sql. Restore: rbac.sql (0463), lockdown.sql (0464)',
        position('coalesce(validity, true)' in coalesce(pg_get_functiondef(to_regprocedure('public.ensure_my_profile()')), '')) > 0
        and not exists (select 1 from pg_policies b
                         where b.schemaname = 'public' and b.permissive = 'PERMISSIVE' and b.cmd in ('SELECT', 'ALL')
                           and b.tablename <> 'app_roles'
                           and regexp_replace(coalesce(b.qual, ''), '[()\s]|SELECT|AS role|::text', '', 'g') in ('true', 'auth.role=''authenticated''')
                           and not exists (select 1 from pg_policies pp where pp.schemaname = 'public' and pp.tablename = b.tablename and pp.policyname = 'zz_needs_a_profile'))),
    (375, 'Security: Product Database 2.0''s stored copy is read only through its gate', 'product_database_v2_mv granted to no API role; product_database_v2_gate + product_database_2_reader_ok() (0465, re-scan F-10). A materialised view has no row-level security, so while the copy is granted a login with no profile reads the whole install base. NO means it is granted again: re-run product_database_2.sql. Restore: product_database_2.sql (0465)',
        to_regclass('public.product_database_v2_gate') is not null
        and to_regprocedure('public.product_database_2_reader_ok()') is not null
        and not has_table_privilege('authenticated', 'public.product_database_v2_mv', 'select')
        and not has_table_privilege('anon', 'public.product_database_v2_mv', 'select')),
    (376, 'Security: the staff name list answers only somebody with a profile', 'app_user_names_rows() tests the caller''s profile (0466, re-scan F-11). NO means a login with no profile reads every name and some addresses. Restore: user_directory.sql (0466)',
        position('me.id = auth.uid()' in coalesce(pg_get_functiondef(to_regprocedure('public.app_user_names_rows()')), '')) > 0),
    (377, 'Security: the FFR number is drawn only by raising a report', 'next_ffr_no(smallint) off every API role (0467, re-scan F-12). NO means anybody signed in can burn numbers in the Field Failure Register. Restore: lockdown.sql (0467)',
        to_regprocedure('public.next_ffr_no(smallint)') is null
        or (not has_function_privilege('authenticated', 'public.next_ffr_no(smallint)', 'execute')
            and not has_function_privilege('anon', 'public.next_ffr_no(smallint)', 'execute'))),
    (378, 'Hand stock reconciliation: a physical count sets the line', 'handstock_reconciliations + its stamping guard, the Reconciliation arm and the entered-before-the-count filter on handstock_movements, reconciled_qty / reconciled_at on handstock_balance, and part renames carrying the counts (0468). NO means Reconcile on Hand Stock answers an error, or a count does not change the figure. Restore: HandStock_X.sql (0468)',
        to_regclass('public.handstock_reconciliations') is not null
        and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.handstock_reconciliations') and tgname = 'handstock_reconciliations_bi')
        and position('handstock_reconciliations k' in coalesce(pg_get_viewdef(to_regclass('public.handstock_movements')), '')) > 0
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'handstock_balance' and column_name = 'reconciled_at')
        and position('handstock_reconciliations' in coalesce(pg_get_functiondef(to_regprocedure('public.rename_part_records(bigint,text,text)')), '')) > 0
        and not has_table_privilege('authenticated', 'public.handstock_reconciliations', 'update')),
    (379, 'A User Master rename carries the hand stock counts', 'user_directory_carry_rename_records() lists handstock_reconciliations (0469). NO means a renamed engineer''s count stays under the old name and the line splits in two. Restore: user_directory.sql (0469)',
        position('handstock_reconciliations' in coalesce(pg_get_functiondef(to_regprocedure('public.user_directory_carry_rename_records()')), '')) > 0),
    (380, 'A counted part cannot be deleted from the Part Master', 'master_delete_guard() counts handstock_reconciliations.part (0470). NO means a part on a hand stock count can be deleted. Restore: rbac.sql (0470)',
        position('handstock_reconciliations.part' in coalesce(pg_get_functiondef(to_regprocedure('public.master_delete_guard()')), '')) > 0),
    (381, 'KPI export: the first spare request is read once, not per call', 'call_first_spare_dates() joined into kpi_field_inst, and the visits read in one pass per call (0471, D-180). Asked once per call, call_first_spare_on() re-ran its permission checks for every call on every page, and the export timed out ("canceling statement due to statement timeout"). NO means the KPI Export still times out. Restore: performance.sql (0471)',
        to_regprocedure('public.call_first_spare_dates()') is not null
        and position('call_first_spare_dates' in coalesce(pg_get_viewdef(to_regclass('public.kpi_field_inst')), '')) > 0
        and position('call_first_spare_on' in coalesce(pg_get_viewdef(to_regclass('public.kpi_field_inst')), '')) = 0
        and not has_function_privilege('anon', 'public.call_first_spare_dates()', 'execute')),
    (382, 'Objective 11''s evidence names the registration date too', 'objective_evidence() (0473): each call''s line reads "the lowest of from complaint ..., from breakdown ... and from registration ...", the three dates call_days() counts from since 0472. NO means the download names two of the three. Restore: objective.sql (0473)',
        coalesce((select p.prosrc like '%and from registration%'
                    from pg_proc p where p.oid = to_regprocedure('public.objective_evidence(bigint,integer)')), false)),
    (383, 'KPI & Failure Analysis can be filtered by Call Type', 'failure_rate_by_product carries field_ / installation_ / pm_ counts; failure_modes_by_product, spare_usage and spare_usage_rollup carry `register` -- the table each call was read from (0474). All four stay security_invoker. NO means the Call Type chips on KPI & Failure Analysis change nothing. Restore: performance.sql (0474)',
        exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'failure_rate_by_product' and column_name = 'field_12m')
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'failure_modes_by_product' and column_name = 'register')
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'spare_usage_rollup' and column_name = 'register')
        and (select count(*) from pg_class where relnamespace = 'public'::regnamespace
              and relname in ('spare_usage', 'spare_usage_rollup', 'failure_rate_by_product', 'failure_modes_by_product')
              and 'security_invoker=on' = any (reloptions)) = 4),
    (384, 'Request Registration v2: the True Key and Req_VisitTable', 'call_requests.true_key, next_rq2_key(), req_visit_table with its stamping guard and no update or delete privilege, submit_call_request_v2(), and the trigger that files the visit when a v2 request is registered (0475); Call Status shown, Unsolved or Solved - Report Pending only, and the save taking it (0476). NO means the v2 screen answers an error, or a registered v2 request files no visit. Solved - Report Pending carrying the reason REPORT PENDING (0478). Restore: call_requests.sql (0475, 0476, 0478)',
        exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'call_requests' and column_name = 'true_key')
        and to_regclass('public.req_visit_table') is not null
        and to_regprocedure('public.submit_call_request_v2(jsonb,jsonb,text,text)') is not null
        and to_regprocedure('public.submit_call_request_v2(jsonb,jsonb,text)') is null
        and position('Solved - Report Pending' in coalesce(pg_get_functiondef(to_regprocedure('public.req_visit_table_bi()')), '')) > 0
        and position('REPORT PENDING' in coalesce(pg_get_functiondef(to_regprocedure('public.req_visit_table_bi()')), '')) > 0
        and to_regprocedure('public.next_rq2_key()') is not null
        and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.call_requests') and tgname = 'req_visit_file_on_register')
        and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.req_visit_table') and tgname = 'req_visit_table_bi')
        and not has_table_privilege('authenticated', 'public.req_visit_table', 'update')),
    (385, 'No signature asked of a test account or an inactive user', 'signature_not_required() (a User Master row tagged Test Account or inactive, or an inactive login), the signature tracker carrying `required`, and my_signature_required() for the reminder (0477). NO means test accounts and inactive users are still counted as owing a signature and get the reminder. Restore: training.sql (0477)',
        to_regprocedure('public.signature_not_required(uuid)') is not null
        and to_regprocedure('public.my_signature_required()') is not null
        and exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.signature_tracker()')
                     and 'required' = any (p.proargnames))),
    (386, 'Call dates carry the latest visit''s engineer, for the Region', 'call_dates.visit_engineer -- the engineer of the latest visit entry (0479). The call registers read it for Region (the Visiting Service Engineer, else Call Allocated To). NO means the call registers answer an error reading their dates. Restore: performance.sql (0479)',
        exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'call_dates' and column_name = 'visit_engineer')
        and coalesce((select array_to_string(reloptions, ',') like '%security_invoker=on%' from pg_class where oid = to_regclass('public.call_dates')), false)),
    (387, 'A v2 request mapped to a call with no visit carries its visit, entered at registration + 1 minute', 'req_visit_file_on_register() files on Mapped when the call has no visit, and dates the visit entry at the call''s registration + 1 minute (0480). NO means a mapped v2 request files nothing, or the moved visit carries the request''s save time. Restore: call_requests.sql (0480)',
        position('mapped' in coalesce(pg_get_functiondef(to_regprocedure('public.req_visit_file_on_register()')), '')) > 0
        and position('interval ''1 minute''' in coalesce(pg_get_functiondef(to_regprocedure('public.req_visit_file_on_register()')), '')) > 0),
    (388, 'Disabling a login sets the person inactive on User Master', 'profiles_login_disable_sync on profiles + the address guard''s one exception (0481). NO means a disabled login leaves its User Master row Active. Restore: rbac.sql (0481)',
        exists (select 1 from pg_trigger where tgrelid = to_regclass('public.profiles') and tgname = 'profiles_login_disable_sync')
        and position('rithi.login_disable_sync' in coalesce(pg_get_functiondef(to_regprocedure('public.user_directory_address_guard()')), '')) > 0),
    (389, 'Request Registration v2: Call Attended? per call, or the same for all', 'submit_call_request_v2() reads each call''s own call_attended / attended_date / plan_date / call_status / pending_reason and falls back to the request''s (0482). NO means the v2 table''s Per call answers are ignored. Restore: call_requests.sql (0482)',
        position('it->>''call_attended''' in coalesce(pg_get_functiondef(to_regprocedure('public.submit_call_request_v2(jsonb,jsonb,text,text)')), '')) > 0),
    (390, 'An uploaded hand stock count keeps its date and time, and a wrong count can be deleted', 'handstock_reconciliations.upload_batch, the guard keeping an uploaded count''s reconciled_at, and delete_handstock_reconciliations() (0483). NO means an upload is dated at the time of the upload, or Delete on Hand Stock answers an error. Restore: HandStock_X.sql (0483)',
        exists (select 1 from pg_attribute where attrelid = coalesce(to_regclass('public.handstock_reconciliations'), 0::regclass) and attname = 'upload_batch' and not attisdropped)
        and position('v_later' in coalesce(pg_get_functiondef(to_regprocedure('public.handstock_reconciliations_bi()')), '')) > 0
        and to_regprocedure('public.delete_handstock_reconciliations(bigint[],text)') is not null),
    (391, 'A count of the same line at the same moment is refused in words', 'handstock_reconciliations_bi() names the part, the engineer and the other count (this file, an earlier upload or the screen) before the unique index answers (0484). NO means a repeated line in an upload answers "duplicate key value violates unique constraint". Restore: HandStock_X.sql (0484)',
        position('appears more than once in this file' in coalesce(pg_get_functiondef(to_regprocedure('public.handstock_reconciliations_bi()')), '')) > 0),
    (392, 'Hand Stock can show the entries before a count', 'handstock_movements_history, with before_count, security_invoker, and the same arms as handstock_movements (0485). NO means "Show entries before the count" answers an error, or a new arm was added to one view and not the other. Restore: HandStock_X.sql (0485)',
        to_regclass('public.handstock_movements_history') is not null
        and exists (select 1 from pg_attribute where attrelid = coalesce(to_regclass('public.handstock_movements_history'), 0::regclass) and attname = 'before_count' and not attisdropped)
        and coalesce((select 'security_invoker=on' = any (reloptions) from pg_class where oid = to_regclass('public.handstock_movements_history')), false)
        and (length(coalesce(pg_get_viewdef(to_regclass('public.handstock_movements')), '')) - length(replace(coalesce(pg_get_viewdef(to_regclass('public.handstock_movements')), ''), 'UNION ALL', '')))
          = (length(coalesce(pg_get_viewdef(to_regclass('public.handstock_movements_history')), '')) - length(replace(coalesce(pg_get_viewdef(to_regclass('public.handstock_movements_history')), ''), 'UNION ALL', '')))),
    (393, 'Visit Date Check', 'visit_date_reads (one per visit, RLS on, no write policy), the visit_date_check view with security_invoker, and resolve_visit_date_read() (0486). NO means Reports -> Visit Date Check is empty or errors, or a reading cannot be applied. Restore: reports.sql (0486)',
        to_regclass('public.visit_date_reads') is not null
        and to_regclass('public.visit_date_reads_report_uid') is not null
        and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.visit_date_reads')), false)
        and not exists (select 1 from pg_policy where polrelid = coalesce(to_regclass('public.visit_date_reads'), 0::regclass) and polcmd in ('a', 'w', 'd', '*'))
        and coalesce((select 'security_invoker=on' = any (reloptions) from pg_class where oid = to_regclass('public.visit_date_check')), false)
        and to_regprocedure('public.resolve_visit_date_read(bigint,boolean)') is not null),
    (394, 'Daily Visit Date cut-outs', 'visit_report_crops (one per visit, RLS on, no write policy) for the 06:00 daily job (0487). NO means Visit Date Check -> Daily cut-outs errors and the daily job cannot store. Restore: reports.sql (0487)',
        to_regclass('public.visit_report_crops') is not null
        and to_regclass('public.visit_report_crops_report_uid') is not null
        and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.visit_report_crops')), false)
        and not exists (select 1 from pg_policy where polrelid = coalesce(to_regclass('public.visit_report_crops'), 0::regclass) and polcmd in ('a', 'w', 'd', '*'))),
    (395, 'Visit Date corrected from a daily cut-out', 'visit_report_crops.review + review_visit_report_crop() (0488). NO means the Daily cut-outs rows have no "RITHI is right" / "Change to" and the visit cannot be corrected from them. Restore: reports.sql (0488)',
        exists (select 1 from pg_attribute where attrelid = coalesce(to_regclass('public.visit_report_crops'), 0::regclass) and attname = 'review' and not attisdropped)
        and to_regprocedure('public.review_visit_report_crop(bigint,date)') is not null),
    (396, 'Corrected Visit Dates report', 'visit_date_corrections, with security_invoker (0489). NO means Visit Date Check -> Corrected dates errors or reads past row-level security. Restore: reports.sql (0489)',
        to_regclass('public.visit_date_corrections') is not null
        and coalesce((select 'security_invoker=on' = any (reloptions) from pg_class where oid = to_regclass('public.visit_date_corrections')), false)),
    (397, 'Product Database status refreshed nightly', 'refresh_product_item_status(), not executable by the API roles (0490); scheduled at 00:05 IST where pg_cron is on. NO means a contract or warranty that ran out keeps its old Item Status on the machine. Restore: product_database_2.sql (0490)',
        to_regprocedure('public.refresh_product_item_status()') is not null
        and not has_function_privilege('authenticated', coalesce(to_regprocedure('public.refresh_product_item_status()'), 'now()'::regprocedure), 'execute')),
    (398, 'Cover active from its start date (saved status, Machine History)', 'sync_product_machine() and machine_cover count a warranty or contract as running only once it has STARTED (0491). NO means a contract entered ahead -- starting next year -- is read as running and the saved status says CMC during the warranty. Restore: sales_contracts.sql (0491)',
        position('coalesce(c.cs, a.contract_start, ''-infinity''::date) <= current_date' in coalesce(pg_get_functiondef(to_regprocedure('public.sync_product_machine(text,text)')), '')) > 0
        and position('COALESCE(c.contract_start, ''-infinity''::date) <= CURRENT_DATE' in coalesce(pg_get_viewdef(to_regclass('public.machine_cover')), '')) > 0),
    (399, 'Cover active from its start date (Product Database, 2.0)', 'product_database and product_database_v2 count a warranty or contract as running only once it has STARTED (0492). NO means the Product Database, a new call and the nightly refresh read a contract that has not begun as running. Restore: product_database_2.sql (0492)',
        position('COALESCE(p.warranty_start, ''-infinity''::date) <= CURRENT_DATE' in coalesce(pg_get_viewdef(to_regclass('public.product_database')), '')) > 0
        and (to_regclass('public.product_database_v2') is null
             or position('COALESCE(m.contract_start, ''-infinity''::date) <= CURRENT_DATE' in coalesce(pg_get_viewdef(to_regclass('public.product_database_v2')), '')) > 0)),
    (400, 'FFR: "No closed in FFR" reads "CAPA Not Required"', 'zz_ffr_capa_wording rewrites the old words on every write, no report still carries them, and zz_ffr_stamp is back ON after the one-time rewording (0493). NO means a report or an upload still shows "No closed in FFR", or a report''s last-updated stamp has stopped being kept. Restore: daily_review.sql (0493)',
        exists (select 1 from pg_trigger where tgrelid = coalesce(to_regclass('public.field_failure_reports'), 0::regclass) and tgname = 'zz_ffr_capa_wording')
        and exists (select 1 from pg_trigger where tgrelid = coalesce(to_regclass('public.field_failure_reports'), 0::regclass) and tgname = 'zz_ffr_stamp' and tgenabled <> 'D')
        and not exists (select 1 from public.field_failure_reports f
                         where lower(regexp_replace(btrim(coalesce(f.capa_responsibility, '')), '[^a-z]', '', 'gi')) = 'noclosedinffr')),
    (401, 'FFR: the "no CAPA" words are a setting, and every report reads them', 'ffr_capa_none_label() and set_ffr_capa_none_label() (not callable by the public key), the setting present, and no report still carrying an earlier wording -- "No closed in FFR", "CAPA Not Required" or a previous setting (0494). NO means Admin Config cannot change the words, or some reports read old ones. Restore: daily_review.sql (0494)',
        to_regprocedure('public.ffr_capa_none_label()') is not null
        and to_regprocedure('public.set_ffr_capa_none_label(text)') is not null
        and not has_function_privilege('anon', coalesce(to_regprocedure('public.set_ffr_capa_none_label(text)'), 'now()'::regprocedure), 'execute')
        and exists (select 1 from public.app_settings where key = 'ffr.capa_none_label')
        and (to_regprocedure('public.ffr_capa_none_earlier()') is null
             or not exists (select 1 from public.field_failure_reports f
                             where public.ffr_capa_squash(f.capa_responsibility) = any (public.ffr_capa_none_earlier())))),
    (402, 'Call History screen: what was loaded, by year, source and call type', 'call_history_summary (0495) exists, reads as its reader (security_invoker), is granted to signed-in users and not to the public key, and mod:/call-history is held by admin. NO means the Call History screen cannot show its summary. Restore: daily_review.sql (0495)',
        to_regclass('public.call_history_summary') is not null
        and coalesce((select 'security_invoker=on' = any (c.reloptions) or 'security_invoker=true' = any (c.reloptions)
                        from pg_class c where c.oid = to_regclass('public.call_history_summary')), false)
        and has_table_privilege('authenticated', coalesce(to_regclass('public.call_history_summary'), 'pg_class'::regclass), 'select')
        and not has_table_privilege('anon', coalesce(to_regclass('public.call_history_summary'), 'pg_class'::regclass), 'select')
        and exists (select 1 from public.app_roles where role = 'admin' and (jsonb_array_length(permissions) = 0 or permissions ? 'mod:/call-history'))),
    (403, 'DCCR History is its own table, apart from Call History', 'dccr_call_history (0496): row-level security on, read like a call, written by no signed-in user and never read through the public key, keyed by UC No. + Call No.; no DCCR-register record left in call_history, as a row or inside another row''s duplicates; dccr_call_history_summary reads as its reader; mod:/dccr-history held by admin. NO means DCCR History is still mixed into Call History, or its screen cannot show its summary. Restore: daily_review.sql (0496)',
        to_regclass('public.dccr_call_history') is not null
        and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.dccr_call_history')), false)
        and to_regclass('public.dccr_call_history_key') is not null
        and not has_table_privilege('authenticated', coalesce(to_regclass('public.dccr_call_history'), 'pg_class'::regclass), 'insert')
        and not has_table_privilege('anon', coalesce(to_regclass('public.dccr_call_history'), 'pg_class'::regclass), 'select')
        and to_regclass('public.call_history') is not null
        and not exists (select 1 from public.call_history h
                         where coalesce(h.source, '') = 'DCCR register'
                            or h.duplicates @? '$[*] ? (@.source == "DCCR register")')
        and to_regclass('public.dccr_call_history_summary') is not null
        and coalesce((select 'security_invoker=on' = any (c.reloptions) or 'security_invoker=true' = any (c.reloptions)
                        from pg_class c where c.oid = to_regclass('public.dccr_call_history_summary')), false)
        and exists (select 1 from public.app_roles where role = 'admin' and (jsonb_array_length(permissions) = 0 or permissions ? 'mod:/dccr-history'))),
    (404, 'A device''s copy of the open calls can ask whether anything changed', 'field_calls, installation_calls and pm_calls each carry an index on sys_updated_on (0498), so the 15-minute "was any call written after my copy?" lookup every device makes stays one cheap read. NO means that lookup scans the three call tables. Restore: sys_columns.sql (0498)',
        to_regclass('public.field_calls_sys_updated_on_idx') is not null
        and to_regclass('public.installation_calls_sys_updated_on_idx') is not null
        and to_regclass('public.pm_calls_sys_updated_on_idx') is not null),
    (405, 'Devices report their open calls too', 'device_cache_status.open_calls / open_calls_at, and device_cache_report() returning them (0499). Since v0.10.283 every device keeps the open calls its user may see and says how many it holds and when they were downloaded. NO means device_cache.sql has not been re-run since. Restore: device_cache.sql (0499)',
        exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'device_cache_status' and column_name = 'open_calls_at')
        and exists (select 1 from pg_proc p
                     where p.oid = to_regprocedure('public.device_cache_report()')
                       and pg_get_function_result(p.oid) like '%open_calls_at%')),
    (406, 'Call History search: its dropdowns offer what the history holds', 'call_history_choices (0500): each distinct product, engineer and call status in Call History with its count, reading as its reader (security_invoker), granted to signed-in users and not to the public key. NO means the Call History search has no Product, Engineer or Call Status choices. Restore: daily_review.sql (0500)',
        to_regclass('public.call_history_choices') is not null
        and coalesce((select 'security_invoker=on' = any (c.reloptions) or 'security_invoker=true' = any (c.reloptions)
                        from pg_class c where c.oid = to_regclass('public.call_history_choices')), false)
        and has_table_privilege('authenticated', coalesce(to_regclass('public.call_history_choices'), 'pg_class'::regclass), 'select')
        and not has_table_privilege('anon', coalesce(to_regclass('public.call_history_choices'), 'pg_class'::regclass), 'select')),
    (407, 'Call History is stored year by year', 'call_history is partitioned by record_year (0501): a table per year (call_history_y2015 ... _y2030 at least) and call_history_undated; the key is UC No. + Call No. + year; the year trigger that would move a routed row is gone; and no year table can be read or written directly by an API role. NO means Call History is still one table, or a year''s table is open past the parent''s policies. Restore: daily_review.sql (0501)',
        (select relkind from pg_class where oid = to_regclass('public.call_history')) = 'p'
        and to_regclass('public.call_history_y2025') is not null
        and to_regclass('public.call_history_undated') is not null
        and exists (select 1 from pg_index i join pg_class c on c.oid = i.indexrelid
                     where i.indrelid = to_regclass('public.call_history') and i.indisunique and c.relname = 'call_history_key'
                       and pg_get_indexdef(i.indexrelid) like '%(ucn, call_no, record_year)%')
        and not exists (select 1 from pg_trigger where tgrelid = to_regclass('public.call_history') and tgname = 'call_history_year_default')
        and not exists (select 1 from pg_inherits i join pg_class c on c.oid = i.inhrelid
                         where i.inhparent = to_regclass('public.call_history')
                           and (not c.relrowsecurity or has_table_privilege('authenticated', c.oid, 'select')
                                or has_table_privilege('anon', c.oid, 'select')))),
    (408, 'Call History emptied once for a clean re-load', 'Call History was emptied ONCE (0502, the user 2026-11-28: "Delete everything and re-load"), and the record that it was is kept in one_time_data_fixes, so re-running the bundle never empties it again. NO means 0502 has not run (Call History still holds what was loaded before), or its record is missing -- and then a re-run WOULD empty it again. Restore: daily_review.sql (0502)',
        to_regclass('public.one_time_data_fixes') is not null
        and exists (select 1 from public.one_time_data_fixes where name = '0502_call_history_emptied')),
    (409, 'Call History emptied a second time', 'Call History was emptied a second time (0503, the user 2026-11-28: "clean it again"), once, with its own record in one_time_data_fixes, so re-running the bundle never empties it again. NO means 0503 has not run, or its record is missing -- and then a re-run WOULD empty it again. Restore: daily_review.sql (0503)',
        to_regclass('public.one_time_data_fixes') is not null
        and exists (select 1 from public.one_time_data_fixes where name = '0503_call_history_emptied_again')),
    (411, 'Drive report links can be mapped to live visits', 'map_report_drive_links(jsonb) (0505): fills reports.manual_report by the visit UID only where the visit has no report link, never creates a visit, asks bulk.upload itself, and is not executable by the public key. NO means the Drive Report Links upload on Bulk Uploads cannot run. Restore: reports.sql (0505)',
        to_regprocedure('public.map_report_drive_links(jsonb)') is not null
        and not has_function_privilege('anon', 'public.map_report_drive_links(jsonb)', 'execute')
        and has_function_privilege('authenticated', 'public.map_report_drive_links(jsonb)', 'execute')),
    (412, 'Product Status Check: each call against its cover at registration', 'product_status_mismatches() and fix_product_status(text[]) (0506): every call''s Item Status against the cover entered by and running on its registration, the spare requests it would move, and the update; refused in Audit Mode, without mod:/product-status-check, and to the public key. NO means the Product Status Check screen cannot list or update. Restore: product_database_2.sql (0506)',
        to_regprocedure('public.product_status_mismatches()') is not null
        and to_regprocedure('public.fix_product_status(text[])') is not null
        and not has_function_privilege('anon', 'public.product_status_mismatches()', 'execute')
        and not has_function_privilege('anon', 'public.fix_product_status(text[])', 'execute')
        and not has_function_privilege('authenticated', 'public._product_status_judged()', 'execute')),
    (410, 'A Call History upload can be deleted as a whole', 'Each Call History upload carries a batch number and file name (call_history.upload_batch / upload_file, 0504), call_history_uploads lists them (as its reader), and a DELETE policy lets only a holder of call_history.delete remove one. NO means the Uploads tab cannot list or delete uploads. Restore: daily_review.sql (0504)',
        exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'call_history' and column_name = 'upload_batch')
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'call_history' and column_name = 'upload_file')
        and to_regclass('public.call_history_uploads') is not null
        and exists (select 1 from pg_policy where polrelid = to_regclass('public.call_history') and polname = 'ch_delete'
                     and pg_get_expr(polqual, polrelid) like '%call_history.delete%')
        and has_table_privilege('authenticated', 'public.call_history', 'delete')
        and not has_table_privilege('anon', 'public.call_history', 'delete')),
    (413, 'A PM call type is stored as P M VISIT', 'uniform_call_type() and the a0_call_type_uniform trigger on every table with a call_type (0509, the user 2026-11-28: "Call Type = PM should be made uniform to P M VISIT in all Places"): "PM" and "PM VISIT" are stored "P M VISIT"; a combined type such as "P M VISIT & FIELD" is left alone. NO means the function or a trigger is missing, or a PM call still reads "PM" / "PM VISIT". Restore: product_database_2.sql (0509)',
        to_regprocedure('public.uniform_call_type(text)') is not null
        and exists (select 1 from pg_trigger where tgname = 'a0_call_type_uniform' and tgrelid = to_regclass('public.pm_calls'))
        and exists (select 1 from pg_trigger where tgname = 'a0_call_type_uniform' and tgrelid = to_regclass('public.feedback'))
        and not exists (select 1 from public.pm_calls where replace(upper(coalesce(call_type, '')), ' ', '') in ('PM', 'PMVISIT') and call_type <> 'P M VISIT')),
    (414, 'Product Database mirror destinations', 'product_mirror_targets (0510): one row per destination spreadsheet + tab and the Item Names it receives, set on Admin Config -> Product Database mirror; row-level security on, read and written only with config.manage, nothing for the public key. NO means the card cannot list or save, and CallReg.gs productDbMirror() has nowhere to write. Restore: product_database_2.sql (0510)',
        to_regclass('public.product_mirror_targets') is not null
        and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.product_mirror_targets')), false)
        and exists (select 1 from pg_policy where polrelid = to_regclass('public.product_mirror_targets') and polname = 'pmt_update'
                     and pg_get_expr(polqual, polrelid) like '%config.manage%')
        and not coalesce(has_table_privilege('anon', 'public.product_mirror_targets', 'select'), true)),
    (415, 'PM calls answer the vigilance questions NO by default', 'a1_pm_vigilance_default on pm_calls (0511, the user 2026-11-28: "Set Public Health Threat?, Death?, Serious Incident? to No for all P M VISITs by Default and Update for all calls now"): a blank answer is written NO when a PM call is created or uploaded new, the blanks already stored were filled once, and an edit never changes an answer by sending a blank; an answer given is never replaced. NO means the trigger is missing, or a PM call still has one of the three blank. Restore: product_database_2.sql (0511)',
        exists (select 1 from pg_trigger where tgname = 'a1_pm_vigilance_default' and tgrelid = to_regclass('public.pm_calls'))
        and not exists (select 1 from public.pm_calls
                         where btrim(coalesce(public_health_threat, '')) = '' or btrim(coalesce(death, '')) = ''
                            or btrim(coalesce(serious_incident, '')) = '')),
    (416, 'Drive folders mirrored onto the document pages', 'drive_shelves + drive_items + replace_drive_items() (0512, the user 2026-12-01: QMS, User Manual, Service Manual and Technical Note folders "recursively ... as in Drive"): the folder links are read and changed only with config.manage, the copied tree is read by everybody with a profile, the swap asks config.manage itself, and the public key reaches none of it. NO means the Drive folders tabs and Admin Config -> Drive folders cannot load, or the CallReg sync has nowhere to write. Restore: lockdown.sql (0512)',
        to_regclass('public.drive_shelves') is not null
        and to_regclass('public.drive_items') is not null
        and (select count(*) from public.drive_shelves) = 4
        and to_regprocedure('public.replace_drive_items(text, jsonb)') is not null
        and not has_function_privilege('anon', 'public.replace_drive_items(text, jsonb)', 'execute')
        and not coalesce(has_table_privilege('anon', 'public.drive_items', 'select'), true)
        and exists (select 1 from pg_policy where polrelid = to_regclass('public.drive_items') and polname = 'di_read'
                     and pg_get_expr(polqual, polrelid) like '%has_a_profile%')),
    (417, 'Drive files go into the Service Manual and Technical Note lists', 'drive_items_to_documents() runs at the end of replace_drive_items() (0513, the user 2026-12-01: "push it into the Existing Service Manual, Technical Note list"): each file is matched to its list entry by Drive file id, a new one is added marked needs_mapping and is not offered on calls until mapped, nothing a person set is overwritten, and a file gone from Drive is removed from the list (0522; retired instead where a training record names it). NO means the lists do not follow the Drive sync. Restore: lockdown.sql (0522)',
        to_regprocedure('public.drive_items_to_documents(text)') is not null
        and to_regprocedure('public.drive_file_id(text)') is not null
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'documents' and column_name = 'needs_mapping')
        and exists (select 1 from pg_trigger where tgname = 'documents_mapped' and tgrelid = to_regclass('public.documents'))
        and position('drive_items_to_documents' in pg_get_functiondef(to_regprocedure('public.replace_drive_items(text, jsonb)'))) > 0
        and not has_function_privilege('anon', 'public.drive_items_to_documents(text)', 'execute')
        -- 0522: a file gone from Drive is removed, not marked.
        and position('foreign_key_violation' in pg_get_functiondef(to_regprocedure('public.drive_items_to_documents(text)'))) > 0),
    (418, 'Beta Edit saves Service Manuals as well as Technical Notes', 'save_service_notes() (0514, the user 2026-12-01: "I need beta edit in service manuals as well") writes service manuals and technical notes in one all-or-nothing batch, and still no other kind (a QMS document is not edited in the grid). NO means Beta Edit on Service Manuals fails with "was not saved". Restore: documents.sql (0514)',
        to_regprocedure('public.save_service_notes(jsonb)') is not null
        and position('''service_manual''' in pg_get_functiondef(to_regprocedure('public.save_service_notes(jsonb)'))) > 0
        and not has_function_privilege('anon', 'public.save_service_notes(jsonb)', 'execute')),
    (419, 'Audit Mode: only its owner switches it off and chooses what it hides', 'is_audit_owner(), set_audit_mode() and set_audit_hidden() (0515, the user 2026-12-01: "when Audit is On, only me (Super Admin - Service.almsind@gmail.com) should be able to disable it"; what it hides set on Roles & Permissions, by them alone). NO means anybody holding Switch Audit Mode can switch it off, or the Hidden in Audit Mode list on Roles & Permissions cannot be saved. Restore: audit.sql (0515)',
        to_regprocedure('public.is_audit_owner()') is not null
        and to_regprocedure('public.set_audit_hidden(text[], text[])') is not null
        and position('is_audit_owner' in pg_get_functiondef(to_regprocedure('public.set_audit_mode(boolean, text)'))) > 0
        and not has_function_privilege('anon', 'public.set_audit_hidden(text[], text[])', 'execute')),
    (420, 'The raiser''s signature prints on every FFR report', 'ffr_raiser_signature(ffr_no) (0516, the user 2026-12-01: "In FFR Report I want to add Signature which is missing today"): the raiser''s current saved signature on every FFR for anyone signed in with a profile -- not tied to the call (0521, the user 2026-12-02) -- working in Audit Mode, nothing for the public key. An imported FFR with only the raiser''s name finds them when that name is exactly one profile (0521). NO means the report prints the signature only when its raiser prints it, or not at all on old records. Restore: daily_review.sql (0521)',
        to_regprocedure('public.ffr_raiser_signature(text)') is not null
        and has_function_privilege('authenticated', 'public.ffr_raiser_signature(text)', 'execute')
        and not has_function_privilege('anon', 'public.ffr_raiser_signature(text)', 'execute')
        -- 0521: an imported FFR finds its raiser by name.
        and position('raised_by_name' in pg_get_functiondef(to_regprocedure('public.ffr_raiser_signature(text)'))) > 0
        -- 0521: not tied to the call.
        and position('call_visible_to_me' in pg_get_functiondef(to_regprocedure('public.ffr_raiser_signature(text)'))) = 0),
    (421, 'QMS Drive files go into the QMS Documents list', 'drive_items_to_documents() (0517, the user 2026-12-01: "QMS documents also move to the list like service manual and Technical note"): the QMS folder''s files enter the QMS Documents list, needing no mapping (0520), matched by Drive file id, nothing a person set touched. NO means a Drive sync leaves the QMS list as it was. Restore: lockdown.sql (0517)',
        to_regprocedure('public.drive_items_to_documents(text)') is not null
        and position('''qms''' in pg_get_functiondef(to_regprocedure('public.drive_items_to_documents(text)'))) > 0
        -- 0520: QMS entries carry no "To map".
        and not exists (select 1 from public.documents where kind = 'qms' and needs_mapping)),
    (422, 'Export templates can be uploaded', 'export_templates (0518, the user 2026-12-01: "Give me a Template upload option for Exports specific to things under Quality and Analytics"): every version kept, the newest active per report, uploaded with config.manage, read by everybody with a profile, nothing for the public key. NO means Admin Config -> Export templates cannot upload or list. Restore: lockdown.sql (0518)',
        to_regclass('public.export_templates') is not null
        and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.export_templates')), false)
        and exists (select 1 from pg_trigger where tgname = 'export_templates_one_active' and tgrelid = to_regclass('public.export_templates'))
        and not coalesce(has_table_privilege('anon', 'public.export_templates', 'select'), true)),
    (423, 'Every FFR as a PDF in Drive, linked on the register', 'ffr_pdfs and ffr_pdf_saved() (0523, the user 2026-12-03: "I want to Generate all FFR and Store it to Drive", "FFRs should be in PDF format", "give those PDF links in FFR"): one PDF per FFR number, recorded by somebody who raises FFRs or manages the configuration, read by everybody with a profile, nothing for the public key; the folder is app_settings ffr_pdf_folder, set on Admin Config. NO means Admin Config -> FFR PDFs cannot sync and the register shows no Drive PDF links. Restore: lockdown.sql (0523)',
        to_regclass('public.ffr_pdfs') is not null
        and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.ffr_pdfs')), false)
        and to_regprocedure('public.ffr_pdf_saved(text, text, text, timestamptz)') is not null
        and has_function_privilege('authenticated', 'public.ffr_pdf_saved(text, text, text, timestamptz)', 'execute')
        and not has_function_privilege('anon', 'public.ffr_pdf_saved(text, text, text, timestamptz)', 'execute')
        and not coalesce(has_table_privilege('anon', 'public.ffr_pdfs', 'select'), true)
        and exists (select 1 from public.app_settings where key = 'ffr_pdf_folder')),
    (424, 'Chosen DCCR records are hidden while Audit Mode is on', 'dccr_audit_hidden, set_dccr_audit_hidden() and dccr_audit_hidden_ucns() (0524, the user 2026-12-03: "hide Certain Records in DCCR.. These should not show in Audit Mode"): calls ticked and hidden on the DCCR with review.audit_hide are left out of dccr_calls -- and so of the register, its counts and its export -- while Audit Mode is on; marking is refused during an audit and the list cannot be read then. NO means hidden calls still show to an auditor. Restore: daily_review.sql (0524)',
        to_regclass('public.dccr_audit_hidden') is not null
        and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.dccr_audit_hidden')), false)
        and to_regprocedure('public.set_dccr_audit_hidden(text[], boolean)') is not null
        and not has_function_privilege('anon', 'public.set_dccr_audit_hidden(text[], boolean)', 'execute')
        and to_regprocedure('public.dccr_audit_hidden_ucns()') is not null
        and position('dccr_audit_hidden_ucns' in pg_get_viewdef('public.dccr_calls'::regclass)) > 0
        and exists (select 1 from pg_class where oid = 'public.dccr_calls'::regclass and 'security_invoker=on' = any (reloptions))),
    (425, 'The DCCR register can be filtered by Call Type', 'field_call_review_summary carries call_type (0525, the user 2026-12-03: "Add Call Type Filter"), so the Call Type filter narrows the stage counters and the pick-list as well as the rows; still security_invoker. NO means choosing a Call Type on the register fails its count. Restore: daily_review.sql (0525)',
        exists (select 1 from information_schema.columns where table_schema = 'public'
                 and table_name = 'field_call_review_summary' and column_name = 'call_type')
        and coalesce((select c.reloptions::text like '%security_invoker=on%' from pg_class c
                       where c.oid = to_regclass('public.field_call_review_summary')), false)),
    (426, 'The DCCR register can be filtered by its CALL STATUS column', 'field_call_review and field_call_review_summary carry call_status -- the latest visit''s status, else the call''s own, and Cancelled for a cancelled call, as the CALL STATUS column shows it (0526, the user 2026-12-03: "Add a filter for the CALL STATUS column too"); both still security_invoker. NO means choosing a Call Status on the register fails. Restore: daily_review.sql (0526)',
        (select count(*) from information_schema.columns where table_schema = 'public'
          and table_name in ('field_call_review', 'field_call_review_summary') and column_name = 'call_status') = 2
        and position('Cancelled' in pg_get_viewdef(to_regclass('public.field_call_review_summary'))) > 0
        and coalesce((select c.reloptions::text like '%security_invoker=on%' from pg_class c
                       where c.oid = to_regclass('public.field_call_review')), false)
        and coalesce((select c.reloptions::text like '%security_invoker=on%' from pg_class c
                       where c.oid = to_regclass('public.field_call_review_summary')), false)),
    (427, 'The DCCR CALL STATUS reads Unattended, not Registered', 'call_status on field_call_review and field_call_review_summary reads Unattended for a call whose status is Registered -- logged, no visit filed (0527, the user 2026-12-03: "There is something called as Registered in call status, change that to Unattended"). NO means the register and its Call Status filter still show Registered. Restore: daily_review.sql (0527)',
        coalesce(position('registered' in pg_get_viewdef(to_regclass('public.field_call_review'))) > 0, false)
        and coalesce(position('registered' in pg_get_viewdef(to_regclass('public.field_call_review_summary'))) > 0, false)),
    (428, 'A call can be taken out of every register into a separate table', 'excluded_calls, excluded_call_rows and exclude_call() (0528, the user 2026-12-03: "Remove 26H13F0011 and add it in a Different database"): the call and every row carrying its UCN moved, as they were, into excluded_call_rows; a call with spares, an FFR or an indoor job is held back whole; no API role can run it or read the tables. NO means the call is still in the registers. Restore: lockdown.sql (0528)',
        to_regclass('public.excluded_calls') is not null
        and to_regclass('public.excluded_call_rows') is not null
        and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.excluded_calls')), false)
        and to_regprocedure('public.exclude_call(text, text)') is not null
        and not has_function_privilege('authenticated', 'public.exclude_call(text, text)', 'execute')),
    (429, 'The AppSheet dates are stored as columns', 'ownership_transfers.transfer_at (the Transfer Date with its time), product_additional_entries.entry_at and add_entry (its Sale Entry Date and "Add?"), installation_warranty_starts.visit_entry_at (its Visit Entry Date) -- 0529, the user 2026-12-10: "lets store all the data". NO means the uploads have nowhere to put them and Product Database 3.0 dates those records as undated. Restore: product_database_3.sql (0529)',
        (select count(*) from information_schema.columns where table_schema = 'public'
          and (table_name, column_name) in (('ownership_transfers', 'transfer_at'),
                                            ('product_additional_entries', 'entry_at'),
                                            ('product_additional_entries', 'add_entry'),
                                            ('installation_warranty_starts', 'visit_entry_at'))) = 4
        and to_regprocedure('public.pd3_ts(text)') is not null),
    (430, 'Product Database 3.0: the newest record decides, kept per machine', 'product_database_v3 over stored rows (product_database_v3_rows, 0537) that only a login with a profile may read; each register re-works the machines a saved record names (statement triggers zz_pdv3_sync_i/_u/_d), so nothing waits on a rebuild; rebuilding on demand needs pd3.rebuild (0529, 0537, the user 2026-12-10: "i want it like Product Database not Product Database 2.0"). NO means the Product Database 3.0 screen fails to load or stops following the registers. Restore: product_database_3.sql (0537)',
        to_regclass('public.product_database_v3') is not null
        and to_regclass('public.product_database_v3_rows') is not null
        and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.product_database_v3_rows')), false)
        and coalesce((select c.reloptions::text like '%security_invoker=on%' from pg_class c
                       where c.oid = to_regclass('public.product_database_v3')), false)
        and not has_table_privilege('anon', 'public.product_database_v3_rows', 'select')
        and has_table_privilege('authenticated', 'public.product_database_v3', 'select')
        and (select count(*) from pg_trigger where tgname like 'zz_pdv3_sync_%') >= 33
        and not exists (select 1 from pg_trigger where tgname = 'zz_pdv3_stale')
        and to_regprocedure('public.refresh_product_database_3()') is not null),
    (431, 'Old Installation Details used for Warranty Start Date, apart from RITHI''s', 'old_installation_details (0530, the user 2026-12-10: "i want to upload this as a Separate Data for old Calls"): row-level security on, read by a login with a profile, written with bulk.upload, keyed on the UCN; the rows earlier uploads put in installation_warranty_starts moved there once; machine_install_warranty_start() reads both tables. NO means the Bulk Upload of old installations has nowhere to go, or the Product Database warranty ignores them. Restore: sales_contracts.sql (0530)',
        to_regclass('public.old_installation_details') is not null
        and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.old_installation_details')), false)
        and exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'old_installation_details_ucn_key')
        and exists (select 1 from pg_trigger where tgname = 'zz_old_installation_to_product')
        and coalesce(position('old_installation_details' in
              (select prosrc from pg_proc where oid = to_regprocedure('public.machine_install_warranty_start(text,text)'))) > 0, false)
        and exists (select 1 from public.one_time_fixes_done where name = '0530_old_installations_moved')
        and (select count(*) from information_schema.columns where table_schema = 'public'
              and table_name = 'old_installation_details'
              and column_name in ('item_details_2', 'entry_timestamp', 'old_warranty_start', 'export_warranty_start',
                                  'call_allocated_to', 'report_available')) = 6),
    (432, 'Product Database 3.0 reads the old installation details', 'pd3_compute() reads old_installation_details beside installation_warranty_starts, naming such a source "Old installation detail", and a saved old installation re-works its machine (0533, 0537). NO means 3.0 ignores the old installations. Restore: product_database_3.sql (0537)',
        coalesce(position('old_installation_details' in
              (select prosrc from pg_proc where oid = to_regprocedure('public.pd3_compute(text[])'))) > 0, false)
        and exists (select 1 from pg_trigger where tgname = 'zz_pdv3_sync_i'
                     and tgrelid = coalesce(to_regclass('public.old_installation_details'), 0::oid))),
    (433, 'Excluding a call also moves its old installation detail', 'exclude_call() lists old_installation_details among the tables it moves (0532). NO means an excluded installation goes on deciding its machine''s warranty. Restore: lockdown.sql (0532)',
        coalesce(position('old_installation_details' in
              (select prosrc from pg_proc where oid = to_regprocedure('public.exclude_call(text,text)'))) > 0, false)),
    (434, 'Every heading of the Ownership Transfer export has a column', 'ownership_transfers carries the export''s 22 other headings as typed columns -- priority, item_details_long, sa_number, export_warranty_start / _end / _months / _years, pm_visits, sa_start_date, sa_period_years, sa_end_date, check1, check2, state, city, engineer, add_call, inst_call and more (0531, the user 2026-12-10: "I want all these fields retained as Columns"). NO means the upload keeps them in extra only. Restore: sales_contracts.sql (0531)',
        (select count(*) from information_schema.columns where table_schema = 'public'
          and table_name = 'ownership_transfers'
          and column_name in ('priority', 'item_details_long', 'item_details', 'item_code', 'product_details',
                              'export_sold_through', 'sa_number', 'export_warranty_start', 'export_warranty_years',
                              'export_warranty_end', 'pm_visits', 'export_warranty_months', 'source_added_by',
                              'sa_start_date', 'sa_period_years', 'sa_end_date', 'check1', 'check2', 'state', 'city',
                              'engineer', 'add_call', 'inst_call')) = 23),
    (435, 'Transfers made before 0531 were given the sale''s warranty, once', 'one_time_fixes_done records 0534_transfer_warranty_filled: every transfer saved with no warranty start was touched once, and ownership_transfer_carries_warranty() (0531) gave it the machine''s Warranty Sale Entry -- start, period, PM visits, SA number (the user 2026-12-10: "yes"). NO means those transfers still carry no warranty. Restore: sales_contracts.sql (0534)',
        exists (select 1 from public.one_time_fixes_done where name = '0534_transfer_warranty_filled')),
    (436, 'A transfer''s timestamp is its Transfer Date and time', 'ownership_transfer_timestamp() (0536): a transfer carrying the export''s Transfer Date with its time (transfer_at) is timestamped by it (transferred_at), so it is ordered against a sale by when it happened, not when it was loaded; transfer_date stays the day (the user 2026-12-10). NO means AppSheet transfers still read the day they were loaded. Restore: sales_contracts.sql (0536)',
        exists (select 1 from pg_trigger where tgname = 'ownership_transfer_a_timestamp'
                  and tgrelid = to_regclass('public.ownership_transfers'))
        and not exists (select 1 from public.ownership_transfers
                         where transfer_at is not null and transferred_at is distinct from transfer_at)),
    (437, 'Product Database compared with Product Database 3.0', 'product_database_compare (0538): one row per machine either lists, both values of party, sold through, warranty, contract, today''s status and PM visits, a flag per field and the list of mismatched fields; read as the caller through product_database_compare_rows(), never by the public key (the user 2026-12-10: "prepare a Comparison ... and Highlight Mismatch"). NO means the Compare tab on Product Database 3.0 fails to load. Restore: product_database_3.sql (0538)',
        to_regclass('public.product_database_compare') is not null
        and coalesce((select c.reloptions::text like '%security_invoker=on%' from pg_class c
                       where c.oid = to_regclass('public.product_database_compare')), false)
        and has_table_privilege('authenticated', 'public.product_database_compare', 'select')
        and to_regprocedure('public.product_database_compare_rows()') is not null
        and not has_function_privilege('anon', 'public.product_database_compare_rows()', 'execute')),
    (438, 'Product Database fixed from 3.0, one column at a time', 'product_database_take_from_v3(field) and product_database_undo_take(batch) (0539): copy 3.0''s Sold through, warranty number / dates or PM visits into the Product Database for the machines the comparison flags on that field, logged in product_database_fixes and undoable; never by the public key (the user 2026-12-10: "I want to Fix one by One - 1 Column at a time"). NO means the Compare tab''s "Take 3.0''s value" button fails. Restore: product_database_3.sql (0539)',
        to_regprocedure('public.product_database_take_from_v3(text,uuid,integer)') is not null
        and to_regprocedure('public.product_database_undo_take(uuid)') is not null
        and to_regclass('public.product_database_fixes') is not null
        and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.product_database_fixes')), false)
        and not has_function_privilege('anon', 'public.product_database_take_from_v3(text,uuid,integer)', 'execute')
        and not has_function_privilege('anon', 'public.product_database_undo_take(uuid)', 'execute')),
    (439, 'An Add? = Yes additional entry adds its machine to the Product Database', 'product_from_additional_entry() (0540), called by product_additional_entry_apply() before the machine is synced: a machine known only from an additional entry whose Add? is Yes is inserted with the entry''s party, warranty, contract and PM visits and the Party Master''s address; No and blank add nothing (the user 2026-12-10: "Only Yes gets added"). NO means such machines stay only in 3.0. Restore: sales_contracts.sql (0540)',
        to_regprocedure('public.product_from_additional_entry(bigint)') is not null
        and coalesce((select position('product_from_additional_entry' in prosrc) > 0 from pg_proc
                       where oid = to_regprocedure('public.product_additional_entry_apply()')), false)
        and not has_function_privilege('anon', 'public.product_from_additional_entry(bigint)', 'execute')
        and not has_function_privilege('authenticated', 'public.product_from_additional_entry(bigint)', 'execute')),
    (440, 'Every record of one machine, oldest first', 'product_machine_records(product, serial) (0541): the warranty sale lines, contracts, ownership transfers, additional entries and solved installations of one machine, dated as 3.0 dates them, read as the caller; the Compare tab''s side-by-side drawer lists them (the user 2026-12-10: "arrange them in Chronological order"). NO means that drawer fails to load its records. Restore: product_database_3.sql (0541)',
        to_regprocedure('public.product_machine_records(text,text)') is not null
        and not has_function_privilege('anon', 'public.product_machine_records(text,text)', 'execute')
        and has_function_privilege('authenticated', 'public.product_machine_records(text,text)', 'execute')),
    (441, 'Party from the latest record, machines with no sale and no transfer', 'product_database_party_from_records(batch) (0542): ran once on apply for every machine with no warranty sale and no ownership transfer whose latest contract names another party, giving it the party of its latest warranty sale, contract, transfer or solved installation (the user 2026-12-10: "sort it by latest and update it from there"); logged under batch 00000000-0000-0000-0000-000000000542, which product_database_undo_take() reverses. NO means those machines still carry the imported party. Restore: product_database_3.sql (0542)',
        to_regprocedure('public.product_database_party_from_records(uuid)') is not null
        and not has_function_privilege('authenticated', 'public.product_database_party_from_records(uuid)', 'execute')
        and exists (select 1 from public.one_time_fixes_done where name = '0542_party_from_latest_record')),
    (442, 'A solved call never decides the owner', 'product_database_party_from_records() (0543) reads only warranty sales, contracts and ownership transfers, never a solved installation (the user 2026-12-10: "Solved Calls is only applicable for Warranty Start Date. Not the Owner or the Warranty or Contract No"), and was re-run once under batch 00000000-0000-0000-0000-000000000543. NO means a machine may still carry an installation''s party. Restore: product_database_3.sql (0543)',
        coalesce((select position('Installation' in prosrc) = 0 from pg_proc
                   where oid = to_regprocedure('public.product_database_party_from_records(uuid)')), false)
        and exists (select 1 from public.one_time_fixes_done where name = '0543_party_not_from_installations')),
    (443, 'The Product Database''s owner is the latest warranty sale, contract or transfer', 'machine_current_party() (0544) reads contract lines as well as sales and transfers (the user 2026-12-10: "apply this to Product Database"), so a newer contract for another customer moves the machine, and machine_owner_details() names "Contract MC..." as the deciding record. NO means a newer contract is still ignored. Restore: sales_contracts.sql (0544)',
        coalesce((select position('contract_items' in prosrc) > 0 from pg_proc
                   where oid = to_regprocedure('public.machine_current_party(text,text)')), false)
        and coalesce((select position('Contract ' in prosrc) > 0 from pg_proc
                   where oid = to_regprocedure('public.machine_owner_details(text,text)')), false)),
    (444, 'Every machine re-given its owner once, logged', '0545: every Product Database machine whose party differed from the latest warranty sale, contract or transfer re-written through the products trigger, each change logged under batch 00000000-0000-0000-0000-000000000545 (product_database_undo_take reverses it). NO means the existing machines were not fixed. Restore: product_database_3.sql (0545)',
        exists (select 1 from public.one_time_fixes_done where name = '0545_product_database_owner_fix_all')
        and to_regprocedure('public.product_correction_note_from_log(uuid,text)') is not null),
    (445, 'A correction note on each corrected machine, shown in the Product Database', 'products.correction_note and the Product Database view''s last column (0546): what a one-time correction changed, when, before -> after, and the record that decided it (the user 2026-12-10: "Retain the Details of Correction in one Column so that i can check in the UI"). NO means the Correction Note column is missing or blank on screen. Restore: product_database_2.sql (0546)',
        exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'product_database' and column_name = 'correction_note')),
    (446, 'A transfer with no new warranty date carries its own SA''s warranty', 'ownership_transfer_sa() and the transfer triggers (0547): a transfer whose Warranty Start Date is blank or equal to its SA''s takes that SA''s start, period, end and PM visits -- its own SA Number first, else the latest sale -- still numbered with the OT number; changed transfers carry a Correction Note (the user 2026-12-10: "Use the Same details from its SA Number"). NO means transfers still copy the latest sale and only when blank. Restore: sales_contracts.sql (0547)',
        to_regprocedure('public.ownership_transfer_sa(text,text,text)') is not null
        and coalesce((select position('ownership_transfer_sa' in prosrc) > 0 from pg_proc
                   where oid = to_regprocedure('public.ownership_transfer_warranty()')), false)
        and exists (select 1 from public.one_time_fixes_done where name = '0547_transfer_takes_its_sa')),
    (447, 'Owner mismatches from intentional model/serial punctuation are noted for manual check', 'One-time (0548): every machine whose Product Database owner differs from 3.0 only because a sale, contract or transfer writes its model or serial with different punctuation gets "needs manual check" in its Correction Note, naming 3.0''s owner and record; the owner is not changed (the user 2026-12-10: "those punctuations are intentional.. will reconcile manually.. add a note needs manual check"). NO means the note was never written. Restore: product_database_3.sql (0548)',
        to_regclass('public.one_time_fixes_done') is not null
        and exists (select 1 from public.one_time_fixes_done where name = '0548_owner_needs_manual_check')),
    (448, 'Product Database 3.0 shows the OT number when the owner is from a transfer', 'pd3_compute() (0549): where the owner is from an ownership transfer, the Warranty Number is that transfer''s OT number, not the SA number of the record that decided the warranty dates (the user 2026-12-11: "Show the OT Number if the owner is from OT and not the SA number"). NO means 3.0 still shows the SA number on transferred machines. Restore: product_database_3.sql (0549)',
        coalesce((select position('ot_number' in prosrc) > 0 from pg_proc
                   where oid = to_regprocedure('public.pd3_compute(text[])')), false)),
    (449, 'Booking a spare beyond the hand stock follows the Admin Config switch', 'consumption_beyond_handstock_allowed() (0551) reads app_settings consumption.allow_beyond_handstock, never set reading on; consumption_reconcile_guard() refuses a visit line larger than the balance while it is off (the user 2026-12-19: "if Disabled then it is restricted to what is present in their Handstock with Qty"), reconciliations and labour charges excepted. NO means the switch in Admin Config changes nothing in the database. Restore: HandStock_X.sql (0551)',
        to_regprocedure('public.consumption_beyond_handstock_allowed()') is not null
        and coalesce((select position('consumption_beyond_handstock_allowed' in prosrc) > 0 from pg_proc
                   where oid = to_regprocedure('public.consumption_reconcile_guard()')), false)),
    (450, 'Requests are raised on Request Registration v2 only; a v1 request is not registered or mapped', 'call_requests_v2_only() and its trigger a1_call_requests_v2_only on call_requests, and submit_call_request_v2() asking request.create as well as the v2 page (0554). NO means a request without a True Key can still be raised or mapped by a signed-in user, or the v2 page alone lets someone raise. Restore: call_requests.sql (0554)',
        exists (select 1 from pg_trigger where tgrelid = coalesce(to_regclass('public.call_requests'), 0::regclass) and tgname = 'a1_call_requests_v2_only' and tgenabled <> 'D')
        and position('has_perm(''request.create'')' in coalesce(pg_get_functiondef(to_regprocedure('public.submit_call_request_v2(jsonb,jsonb,text,text)')), '')) > 0),
    (451, 'A field or PM call''s Item Status is worked out by the database when it is saved', 'call_status_from_product_database() (a call takes the Product Database''s status), _cover_at_registration() for Product Status Check (the sale, installation solved date, ownership transfer and additional entry, the contract naming the owner then) and the trigger zzy_call_item_status on field_calls and pm_calls (0556). NO means a call takes whatever Item Status the form sent -- the DEVICE copy of the Product Database -- and can be wrong from the moment it is registered. Restore: product_database_2.sql (0556)',
        to_regprocedure('public.call_status_from_product_database(text,text)') is not null
        and to_regprocedure('public._cover_at_registration(text[],text[],text[],date[],timestamptz[])') is not null
        and position('_cover_at_registration' in coalesce(pg_get_functiondef(to_regprocedure('public._product_status_judged()')), '')) > 0
        and exists (select 1 from pg_trigger where tgrelid = coalesce(to_regclass('public.field_calls'), 0::regclass) and tgname = 'zzy_call_item_status' and tgenabled <> 'D')
        and exists (select 1 from pg_trigger where tgrelid = coalesce(to_regclass('public.pm_calls'), 0::regclass) and tgname = 'zzy_call_item_status' and tgenabled <> 'D')),
    (452, 'Three internal functions off the API roles (security scan 2026-12-24)', 'machine_install_start(), spare_request_is_dispatched() and refurb_part_ok() executable by no API role (F-14, F-17). NO means a signed-in login -- or for the last two the public key -- can call them directly. Restore: lockdown.sql (0557)',
        to_regprocedure('public.machine_install_start()') is not null
        and not has_function_privilege('authenticated', to_regprocedure('public.machine_install_start()'), 'execute')
        and not has_function_privilege('anon', to_regprocedure('public.spare_request_is_dispatched(text)'), 'execute')
        and not has_function_privilege('authenticated', to_regprocedure('public.spare_request_is_dispatched(text)'), 'execute')
        and not has_function_privilege('anon', to_regprocedure('public.refurb_part_ok(text)'), 'execute')
        and not has_function_privilege('authenticated', to_regprocedure('public.refurb_part_ok(text)'), 'execute')),
    (453, 'A call request number needs a profile (security scan 2026-12-24)', 'next_call_reqid() refuses an API caller with no profile (F-15). NO means a login with no profile can burn the R-number series. Restore: call_requests.sql (0557)',
        position('current_setting(''role''' in coalesce(pg_get_functiondef(to_regprocedure('public.next_call_reqid()')), '')) > 0),
    (454, 'A registrant''s email needs a profile (security scan 2026-12-24)', 'call_registrant_email() answers nothing to an API caller with no profile (F-16). Restore: daily_review.sql (0557)',
        position('current_setting(''role''' in coalesce(pg_get_functiondef(to_regprocedure('public.call_registrant_email(uuid)')), '')) > 0),
    (455, 'A machine''s cover needs a profile (security scan 2026-12-24)', 'call_cover_as_of() answers no row to an API caller with no profile (F-17). NO means a login with no profile can read any machine''s warranty and contract. Restore: product_database_2.sql (0557)',
        position('current_setting(''role''' in coalesce(pg_get_functiondef(to_regprocedure('public.call_cover_as_of(text,text,date)')), '')) > 0),
    (456, 'The 3-month failure rate counts machines and is pooled (2026-12-24)', '_dccr_failure_cohort_rows() counts failed machines once and fills a month only when its last machine has had the whole window; objective_value() pools failures / machines over the 12 complete months ending 3 months before the month. NO means a machine called out twice is two failures and the Objective averages monthly rates. Restore: objective.sql (0558)',
        position('count(distinct' in coalesce(pg_get_functiondef(to_regprocedure('public._dccr_failure_cohort_rows(text,text,date,integer)')), '')) > 0
        and position('sum(cr.failures)' in coalesce(pg_get_functiondef(to_regprocedure('public.objective_value(bigint,integer)')), '')) > 0),
    (457, 'A contract carries its Tender / Scheme and Tender Name (2026-12-29)', 'contract_entries.tender_scheme and tender_name, filled from a line UID B-<SCHEME>-<Product>|<Serial> where it reads back exactly (TNMSC is CV1K); contract_details carries both to every line and still runs as its reader; a line loaded later fills its contract''s scheme. NO means the Contract Register has no tender columns and Renew tender finds nothing. Restore: sales_contracts.sql (0559)',
        exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'contract_details' and column_name = 'tender_name')
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'contract_entries' and column_name = 'tender_scheme')
        and exists (select 1 from pg_class where oid = to_regclass('public.contract_details') and 'security_invoker=on' = any(coalesce(reloptions, '{}')))
        and exists (select 1 from pg_trigger where tgname = 'contract_items_tender_scheme' and tgrelid = to_regclass('public.contract_items'))),
    (458, 'A PM call counts for a visit only within the cover''s own period (2026-12-29)', 'pm_schedule() matches a k / N PM call to a visit only when the call is dated from the warranty or contract START DATE to its end. NO means a renewal starting late in a month shows the previous contract''s last visit, dated the 1st, as its own -- Generated a year early. Restore: sales_contracts.sql (0560)',
        position('pm.reg_date between vi.cs and vi.ce' in coalesce(pg_get_functiondef(to_regprocedure('public.pm_schedule(text,text)')), '')) > 0),
    (459, 'Product Database 3.0 rebuild passes pg_safeupdate (2026-12-29)', 'pd3_rebuild_all() empties the stored rows with DELETE ... WHERE true. NO means "Rebuild from the registers" stops with "DELETE requires a WHERE clause" -- Supabase loads pg_safeupdate for API calls. Restore: product_database_3.sql (0561)',
        position('delete from public.product_database_v3_rows where true' in coalesce(pg_get_functiondef(to_regprocedure('public.pd3_rebuild_all()')), '')) > 0),
    (460, 'Product Database 3.0: two sales with the same timestamp -- the higher SA number (2026-12-29)', 'pd3_compute() takes, of a machine''s Warranty Sale Entries of one day, the one entered last, and of an exact tie the higher SA number. NO means an exact tie between two sales is picked arbitrarily. Restore: product_database_3.sql (0562)',
        position('sale_day as (' in coalesce(pg_get_functiondef(to_regprocedure('public.pd3_compute(text[])')), '')) > 0),
    (461, 'A stock out can be undone, and only that way (2026-12-31)', 'undo_stock_out() returns a spare to Stores and writes who removed it to spare_stock_out_removals, which no API login may write; the trigger stock_out_line_leaves_by_undo refuses a direct delete of a dispatch line. NO means Undo on the Stock Out page fails, or a line can leave a challan with no note. Restore: HandStock_X.sql (0563)',
        position('stock_out.undo' in coalesce(pg_get_functiondef(to_regprocedure('public.undo_stock_out(text,bigint[],text)')), '')) > 0
        and not has_function_privilege('anon', to_regprocedure('public.undo_stock_out(text,bigint[],text)'), 'execute')
        and to_regclass('public.spare_stock_out_removals') is not null
        and not has_table_privilege('authenticated', to_regclass('public.spare_stock_out_removals'), 'insert,update,delete')
        and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.spare_dispatch_lines') and tgname = 'stock_out_line_leaves_by_undo' and tgenabled <> 'D'))
)
select bundle,
       case when present then 'yes' else 'NO  <-- apply this' end as applied,
       provides
  from checks order by sort_order;
