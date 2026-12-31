#!/usr/bin/env node
// ===========================================================================
// Build one self-sufficient "apply" bundle per MODULE from the migrations.
// ---------------------------------------------------------------------------
// A module's migrations are spread across the numbered files and interleaved
// with other modules', so applying a module to a project that is behind means
// hunting for its pieces — and finding them one error at a time. Each bundle
// carries every migration for its module, in order, with a preflight that
// names any missing prerequisite up front instead of failing mid-script.
//
// Bundles are GENERATED — edit the migrations, then re-run this. One file per
// module, regenerated in place, so nothing is duplicated or overwritten by a
// neighbouring module.
//
//   node scripts/build-apply-bundles.mjs           # all modules
//   node scripts/build-apply-bundles.mjs spare_requests
//
// Apply one by pasting it into the Supabase SQL Editor and running it. Every
// bundle is idempotent: running it twice is a no-op.
// ===========================================================================
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = join(__dir, '..', 'supabase', 'migrations');
const OUT = join(__dir, '..', 'supabase', 'apply');

// A prerequisite the bundle needs but does not itself install, as
// [SQL existence test, what it is, which migration provides it].
const NEEDS = {
  profiles: [`to_regclass('public.profiles')`, 'the profiles table', '0001_init.sql'],
  visibleEngineers: [`to_regprocedure('public.visible_engineer_names()')`, 'visible_engineer_names()', '0004_user_directory.sql (apply bundle: user_directory)'],
  spareTables: [`to_regclass('public.spare_requests')`, 'the spare_requests table', '0001_init.sql (apply bundle: base)'],
  callRequestTable: [`to_regclass('public.call_requests')`, 'the call_requests table', '0003_call_requests.sql (apply bundle: base)'],
  auditMode: [`to_regprocedure('public.audit_mode()')`, 'audit_mode()', '0114_audit_mode.sql (apply bundle: audit)'],
  rbac: [`to_regprocedure('public.has_perm(text)')`, 'has_perm()', '0008_rbac_enforcement.sql (apply bundle: rbac)'],
  isAdmin: [`to_regprocedure('public.is_admin()')`, 'is_admin()', '0008_rbac_enforcement.sql (apply bundle: rbac)'],
  approvers: [`to_regprocedure('public.can_approve_spares()')`, 'can_approve_spares()', '0008_rbac_enforcement.sql (apply bundle: rbac)'],
  callTables: [`to_regclass('public.calls')`, 'the calls table', '0001_init.sql'],
  reportTables: [`to_regclass('public.reports')`, 'the reports table', '0001_init.sql'],
  // Product Database 2.0's two cross-module dependencies. It does not install
  // either, and BOTH a SQL function body and a view are resolved AT CREATION —
  // so without these the bundle dies mid-file on a Postgres error naming a
  // function, which says nothing about WHAT TO RUN. Reported from use
  // (2026-09-20): `ERROR: 42883: function public.imported_ts(jsonb, unknown)
  // does not exist`.
  importedTs: [`to_regprocedure('public.imported_ts(jsonb,text)')`, 'imported_ts()',
               '0215_visit_dates_fall_back_to_first_booked.sql (apply bundle: performance)'],
  dccrCallHistory: [`to_regclass('public.dccr_call_history')`, 'the dccr_call_history table',
                    '0496_dccr_history_apart.sql (apply bundle: daily_review)'],
  coverCode: [`to_regprocedure('public.cover_code(text)')`, 'cover_code()',
              '0208_cover_code_normalised.sql (apply bundle: data_integrity)'],
  // The Product Database's computed Service Engineer (0235). Its OTHER
  // dependency, contract_cover_code(), is satisfied inside this same module by
  // 0218, so it needs no preflight -- this one crosses a module boundary.
  partyServiceEngineer: [`to_regprocedure('public.party_service_engineer(text)')`, 'party_service_engineer()',
                         '0200_party_service_engineer.sql (apply bundle: masters)'],
  // Product Database 3.0 (0529) reads both. 0218 is in product_database_2,
  // 0331 in sales_contracts; a view and a SQL body resolve AT CREATION.
  contractCoverCode: [`to_regprocedure('public.contract_cover_code(text)')`, 'contract_cover_code()',
                      '0218_product_database_v2.sql (apply bundle: product_database_2)'],
  installWarrantyStarts: [`to_regclass('public.installation_warranty_starts')`, 'the installation_warranty_starts table',
                          '0331_install_solved_date_starts_warranty.sql (apply bundle: sales_contracts)'],
  oldInstallationDetails: [`to_regclass('public.old_installation_details')`, 'the old_installation_details table',
                           '0530_old_installation_details.sql (apply bundle: sales_contracts)'],
  spareLineStages: [`to_regprocedure('public.spare_line_stage(text,text,text,text,timestamptz,text)')`,
                    'per-spare approvals (spare_request_lines.dispatched_at)',
                    '0016_spare_line_approvals.sql (apply bundle: Spare_X.sql)'],
  // The delete guard on the Product Master (0325, masters) is the function the
  // rbac module defines for parties and parts; a trigger names its function at
  // creation, so the masters bundle cannot run before it.
  masterDeleteGuard: [`to_regprocedure('public.master_delete_guard()')`, 'master_delete_guard()',
                      '0325_party_part_add_edit_delete.sql (apply bundle: rbac)'],
  transferTables: [`to_regclass('public.stock_transfer_lines')`, 'the stock-transfer tables',
                   '0020_stock_transfer.sql (apply bundle: stock_transfer)'],
  fieldCalls: [`to_regclass('public.field_calls')`, 'the split call tables (field_calls)',
               '0040_call_tables_split.sql (apply bundle: call_requests)'],
  masterLists: [`to_regclass('public.master_lists')`, 'the master_lists registry',
                '0021_master_lists.sql (apply bundle: masters)'],
  // A COLUMN, not a relation — `feedback` has existed since 0001 and gained
  // this in 0190, so `to_regclass` would say yes and the bundle would still
  // die. The scalar subquery is null when the column is absent, which is what
  // preflight() tests.
  // A User Master rename (0259) files a ticket the change-of-engineer guards
  // ask about. Those guards are plpgsql, so a missing helper would not stop a
  // bundle -- it would turn a rename, or any change of engineer, into
  // "function does not exist" later. Declared so the bundle says so up front.
  engineerRename: [`to_regprocedure('public.engineer_rename_in_progress(text,text)')`,
                   'engineer_rename_in_progress()',
                   '0259_directory_rename_carries_the_records.sql (apply bundle: user_directory)'],
  feedbackEntryAt: [`(select 1 from information_schema.columns
                        where table_schema = 'public' and table_name = 'feedback'
                          and column_name = 'entry_at')`,
                    'feedback.entry_at',
                    '0190_feedback_dates_and_origin.sql (apply bundle: data_integrity)'],
};

const MODULES = {
  base: {
    title: 'Base schema',
    blurb: ['Tables, RLS and the UCN generator that every other module builds on:',
            'profiles, parties/products/parts, calls, reports-as-history, and the',
            'call_requests table the RBAC policies reference.',
            '',
            'BOOTSTRAP ONLY. Once Roles & Permissions is in, this file REFUSES to',
            'run: 0001-0003 create the pre-RBAC version of 23 policies and 6',
            'functions that later modules narrow, and replaying it would put every',
            'one of them back. Run all.sql instead --- it includes this.'],
    needs: [],
    // The one bundle a mirror tail cannot fix: it would mean copying 29 objects
    // into it. It refuses instead, which is the honest answer — a database that
    // has rbac does not need base, and running it there only ever loses ground.
    refuse: {
      test: `to_regclass('public.app_roles') is not null`,
      message: 'This database is already past the base schema (app_roles is present). '
             + 'Running base.sql here would put the pre-RBAC version of 23 policies and '
             + '6 functions back — every user seeing every call among them. '
             + 'Run supabase/apply/all.sql instead; it carries this file and everything after it.',
    },
    files: ['0001_init.sql', '0002_reports_history.sql', '0003_call_requests.sql'],
  },
  user_directory: {
    title: 'User Directory',
    blurb: ['The engineer directory (User Master) and the reporting-tree helpers that',
            'call and spare visibility are scoped by, including the delivery address a',
            'parcel is sent to.',
            '',
            'Also `app_user_names` --- id -> display name and nothing else --- so the',
            'tables can show WHO created a row instead of a raw UUID. Readable by any',
            'signed-in user, which discloses no more than the directory itself.'],
    needs: ['profiles'],
    // 0092 REDEFINES `visible_engineer_names()`, which 0004 above creates — so it
    // belongs to THIS module and has to come after it. It used to sit in `rbac`,
    // which runs later and so was right for a full apply, and wrong for every
    // other use: running `user_directory.sql` ON ITS OWN replayed 0004 and put
    // the old definition back, silently undoing the fix. That is exactly what
    // happened on the live project — a Reporting Manager stopped seeing their
    // team again, and the backlog note that sent somebody to run this bundle
    // was the thing that broke it. A bundle must carry the LATEST definition of
    // everything it defines, or re-running one is not safe.
    files: ['0004_user_directory.sql', '0029_engineer_address.sql', '0068_app_user_names.sql',
            '0092_visible_engineers_by_name.sql',
            // AFTER 0092, which owns the previous definition. Same module, so
            // no mirror is needed: a replay of this bundle alone still ends on
            // the newest body.
            '0212_visible_engineers_no_blank_match.sql',
            // A rename carries the people who name the renamed person as
            // their manager (finding 23). Matches as 0212's tree does.
            '0257_directory_rename_carries_the_team.sql',
            // ...and the RECORDS filed under the old name (finding 23, the
            // user's "Rename existing records"). Defines the ticket the three
            // guards below ask about -- 0260, 0261, 0262, each in its owner's
            // module.
            '0259_directory_rename_carries_the_records.sql',
            // 0259's function again, with the hand stock adjustments (0266)
            // on its list of tables filed by engineer name.
            '0267_rename_carries_adjustments.sql',
            // D-144: an Indoor DC still waiting for its authoriser follows a
            // rename (0346). Redefines 0267's function, so it follows it.
            '0346_rename_carries_pending_indoor_dc.sql',
            // Free-text tags on a person (0408); "CAPA Responsibility" feeds
            // the Field Failure Register's CAPA list. A column and its tidy
            // trigger only, so anywhere before the tail is right.
            '0408_user_tags.sql',
            // One address corrected everywhere, login included (0444). Data
            // only, and nothing to find on a freshly built database.
            '0444_email_harshvardhan_corrected.sql',
            // F-11 (re-scan 2026-11-07): the staff name list answers only a
            // caller with a profile. Redefines 0068's function, so after it.
            '0466_staff_names_need_a_profile.sql',
            // A rename carries the hand stock counts (0469). Redefines 0346's
            // function, so after it; the table is made by handstock (0468) and
            // the loop skips it until then.
            '0469_rename_carries_reconciliations.sql',
      // LAST: 0004 above creates `ud_admin_write` and 0008 (rbac) drops it. A
      // replay of this bundle alone put it back, and policies are OR'd.
      '0122_user_directory_replay_tail.sql'],
  },
  rbac: {
    title: 'Roles & Permissions',
    blurb: ['The role → action matrix, per-user extra access, and its enforcement in',
            'Postgres (policies plus the per-stage approval guard), the All Masters',
            'module grant, the rule letting dispatch fix a delivery address, and the',
            'role a User Master row grants when that person first signs in.'],
    needs: ['profiles', 'visibleEngineers', 'callRequestTable'],
    files: ['0005_rbac.sql', '0007_user_access.sql', '0008_rbac_enforcement.sql', '0013_all_masters_module.sql',
            '0030_engineer_address_write.sql', '0033_user_directory_role.sql', '0034_office_roles_see_all.sql',
            '0035_data_view_all.sql', '0037_call_read_scale.sql', '0051_pending_registrations_view_all.sql',
            '0069_nsm_service_manager.sql', '0093_lookup_module.sql',
            '0110_admin_reset_password.sql',
            '0120_role_table_views.sql',
            // The Product Master / Product Database rename. It moves a MODULE
            // KEY, so it belongs with the other role migrations and must run
            // after 0005 creates app_roles.
            '0192_product_database_rename.sql',
            // The three module keys that shipped without ever being granted.
            // Same reason as 0192: it writes MODULE KEYS into app_roles, so it
            // belongs with the role migrations and must run after 0005.
            '0195_new_module_keys.sql',
            // My Workload — the queues moved off the registers. Same reason as
            // 0195: a module key reaches nobody until a migration writes it.
            '0202_workload_module_key.sql',
            // Daily Call Review Insights — same reason as 0202.
            '0204_dccr_insights_module_key.sql',
            // ...and the key again, because the screen was renamed the next
            // day and the module key IS the route.
            '0205_product_failure_module_key.sql',
            // A chart somebody builds and keeps. Modelled on role_table_views
            // (0120), which is also in this module.
            '0206_saved_charts.sql',
            // The two ANALYSIS roles could open the analytics pages and see
            // nothing on them: the module key opens a screen, the read
            // policies decide the rows, and neither role passed either. It
            // touches those two roles alone.
            '0207_analysis_roles_see_the_data.sql',
            // The How RITHI Functions page, restricted to four roles. A module
            // key is only a restriction once it is IN app_roles — a code
            // default reaches nobody on a project whose roles are all tuned.
            '0209_how_rithi_functions_key.sql',
            // Stores Incharge and Spare Coordinator see every row (the user,
            // 2026-09-18). Belt and braces rather than a new capability: both
            // roles already pass can_view_all_calls() by NAME, and every policy
            // consulting data.view_all consults that too. It makes the intent
            // explicit on Roles & Permissions and survives a role key that is
            // not one of the six hard-coded names. Those two roles only.
            '0213_stores_and_spare_coordinator_see_all.sql',
            // THE RULE rather than a list (the user, 2026-09-18): every role
            // EXCEPT Regional Manager, Reporting Manager and Engineer. It
            // supersedes the open question 0213 left about Commercial. Written
            // as "grant, minus the three" so a role added later is covered by
            // default, which is the failure mode 0207 was: a role the list did
            // not know about saw nothing. It never REMOVES the key from the
            // three, since those are the roles the user has said not to touch —
            // it reports one holding it instead.
            '0216_view_all_except_the_three.sql',
            // The Product Database 2.0 module key, copied onto whoever already
            // holds the Product Database. app_roles lives in THIS module.
            '0219_product_database_2_key.sql',
            // The Hand Stock Report's module key. app_roles lives in THIS
            // module, and the migration writes nothing else -- it grants the
            // key to `admin` alone, because the user asked for administrators
            // to begin with and will tick the rest on Roles & Permissions.
            '0241_handstock_report_permission.sql',
            // User Master is the master: a role set there reaches the
            // sign-in by itself. It redefines nothing, but it needs BOTH
            // app_roles (0005, this module) and user_directory, so this is
            // the only module it can sit in.
            '0199_user_master_is_the_master.sql',
            // HERE, NOT IN spare_requests, AND THAT IS THE POINT. `srl_insert` is
            // created by 0008 in THIS module and redefined by these two. While they
            // sat in spare_requests, replaying `rbac.sql` on its own put 0008's
            // version back — silently — and a spare line whose parent is a stub was
            // refused again. It is the `visible_engineer_names()` fault exactly, and
            // it happened: the user ran rbac.sql for 0110 on 2026-09-05 and
            // `_status.sql` row 40 went from yes to NO.
            // Safe to run here: `spare_request_lines`, `request_uid` and
            // `spare_requests` are all 0001 (base, which runs first), `has_perm` and
            // `is_admin` are 0008 above, and the helper's body is plpgsql, so it is
            // not parsed until it runs.
            '0087_spare_line_stub_rls.sql', '0088_spare_line_parent_visible.sql',
            // The Technical Support role — a grant into app_roles, no policy and
            // no function, so it is safe anywhere after 0008 seeds the matrix.
            '0145_technical_support_role.sql',
            '0151_module_keys_catch_up.sql',
            // AFTER 0145: it clones the technical_support row, so that row has
            // to exist by the time this runs.
            '0155_zoho_migration_role.sql',
            // AFTER 0008, which seeds app_super_admins: replaying this bundle
            // runs that insert and then this delete, so the revocation holds.
            // The other order would restore a super admin on every replay.
            '0156_remove_super_admin_mmdev74.sql',
            // AFTER 0008 too, like any later change to the super-admin list.
            '0343_add_super_admin_dccr_mirror.sql',
            // A grant into app_roles and nothing else, so it is safe anywhere
            // after 0008 seeds the matrix — but AFTER 0151, which is what puts
            // the mod: keys into the roles this reads.
            '0171_stock_out_module.sql',
            // A table of its own with its own policies; needs is_admin() and
            // has_perm() (0008 above) for the status view, and nothing else.
            '0172_user_signatures.sql',
            // AFTER 0155, which is what created the role, and after every
            // grant above that could put a key on it. It takes ONE key off
            // ONE role, so it has to run once they have all had their say.
            '0180_zoho_readonly.sql',
            // The machine/party/part WRITE policy asked once per query instead
            // of once per row -- the 24.7-second machine download (2026-09-29).
            // It ALTERS 0008's policies, so it lives with 0008 and before the
            // mirror tail, which does not re-assert these three.
            '0250_master_write_policy_once_per_query.sql',
            // A key can have a PARENT (perm_parents + has_perm), and the rules
            // rbac owns move to the per-screen and split keys (findings 63-67).
            // Before the tail below, which mirrors cons_write and masters_*.
            '0286_permission_parents.sql',
            // A signed-in login with no profile holds nothing (D-074): has_perm()
            // stops answering for it with the engineer fallback. Redefines 0286
            // above, so it follows it; before the tail, which does not touch it.
            '0300_unresolved_login_holds_nothing.sql',
            // Resetting a password is users.reset_password. Redefines 0110 above; before the tail.
            '0305_reset_password_key.sql',
            // Part Search (Overview, read only) merged into every configured
            // role (0308), the 0195 pattern. Before the tail, which does not touch it.
            '0308_part_search_key.sql',
            // One key to add, one to edit, one to delete on the Party and Part
            // Masters, and the guard that refuses deleting a row still named
            // (2026-10-03). Redefines 0286's parties/parts policies, so after it;
            // before the tail, which does not touch them.
            '0325_party_part_add_edit_delete.sql',
            // D-132 / D-139: fb_read and fb_write asked once per query, and the
            // machine write policy split with no API delete (0347). Redefines
            // 0286's policies, so after it; before the tail, which does not
            // touch them.
            '0347_feedback_read_once_and_no_machine_delete.sql',
            // D-137: the delete guard counts Sold Through, consignees, demo
            // parties, FFR and return customers, and indoor job parts (0350).
            // Redefines 0325's master_delete_guard(), so after it.
            '0350_delete_guard_counts_every_name.sql',
            // The master read policies (0008's loop) asked once per query, not
            // once per row (0381). Redefines 0008's, so after it; the tail
            // does not touch them.
            '0381_master_reads_once_per_query.sql',
            // An administrator may upload a person's signature (0459, NAR-012):
            // restates 0172's stamp above, so in this module, before the tail.
            '0459_admin_uploads_a_signature.sql',
            // Security scan (0461): an anonymous caller holds no permission --
            // restates 0300's has_perm() -- and 0459's notification link.
            '0461_anonymous_caller_holds_nothing.sql',
            // A profile only for an address on an active User Master row
            // (0463, security scan F-02); restates 0033's ensure_my_profile.
            '0463_profile_only_for_the_user_master.sql',
            // A disabled login sets its User Master rows inactive (0481):
            // restates the 0033 address guard with one narrow exception.
            '0481_disabled_login_inactive_on_user_master.sql',
            // The delete guard counts the hand stock counts (0470). Redefines
            // 0350's master_delete_guard(), so after it.
            '0470_delete_guard_counts_reconciliations.sql',
            // LAST, and it must stay last: it re-asserts the six policies 0008
            // above creates and other modules narrow, so a replay of rbac.sql
            // alone stops reverting them. Every block is guarded on what it
            // names, so on a fresh apply — where rbac runs before masters,
            // spare_requests and handstock — each one skips and the owning
            // module defines it a moment later.
            '0121_rbac_policy_tail.sql'],
  },
  call_requests: {
    title: 'Call Requests & Call State',
    blurb: [
      'The Hotline request desk: a request is one row per call (Product + Serial +',
      'Complaint + Reported Problem), closed out by mapping it to an existing call,',
      'registering a new one, or cancelling it. Plus the call_state / pending_calls',
      'views the Call Status column and the Pending Calls module read, and Call',
      'Number assignment (the request UniqueID, or CLYY##### for a direct call).',
    ],
    needs: ['profiles', 'visibleEngineers', 'callTables', 'reportTables', 'rbac', 'engineerRename'],
    files: [
      '0008_calls_creator_read.sql',
      '0010_call_request_items.sql',
      '0011_call_request_actions.sql',
      '0012_call_state.sql',
      '0014_call_state_denorm.sql',
      '0015_call_number.sql',
      '0024_call_request_extra.sql',
      '0032_call_state_by_entry.sql',
      '0040_call_tables_split.sql',
      '0041_call_split_hardening.sql',
      '0043_installation_create_gate.sql',
      '0050_pm_schedule_fields.sql',
      // PM register read newest registration first; the index for that order (0389).
      '0389_pm_calls_newest_registration_first.sql',
      '0053_call_requests_view_all.sql',
      '0057_call_reopen.sql',
      '0058_close_reopened_call.sql',
      '0083_request_status_from_ucn.sql',
      '0097_call_reqid_continues.sql',
      '0104_complaint_suggestions.sql',
      '0105_calls_view_security_invoker.sql',
      '0107_complaint_text_help.sql',
      '0108_call_cancel.sql',
      '0109_close_call.sql',
      '0113_call_creator_authoritative.sql',
      '0114_call_registrant_split.sql',
      // LAST in this module for next_ucn: 0001 (base) creates it and 0040 above
      // redefines it, so the daily counter has to come after both.
      '0125_ucn_daily_reset.sql',
      // AFTER 0040 above, which creates the three call tables the guard attaches
      // to — and after rbac in ALL_ORDER, which creates app_roles.
      '0126_call_allot_permission.sql',
      '0127_call_edit_sections.sql',
      // AFTER 0040 above: it converts `open_state` on the three call tables
      // 0040 creates, and it must not run before they exist. It is also after
      // 0032, whose generated expression it replaces -- replayed the other way
      // round the generated column would be put back and the cancelled branch
      // lost, which is the "a bundle must carry the LATEST definition" rule.
      '0226_cancelled_is_not_report_pending.sql',
      // A call cancelled in RITHI reads Cancelled (0434): restates the 0226
      // trigger function, so directly after it.
      '0434_cancelled_call_reads_cancelled.sql',
      // Calls registered from a request take their Complaint Date from the day it
      // was raised and their Breakdown Date from the day it was attended (0435).
      '0435_call_dates_from_request.sql',
      // The calls cancelled in the old system, cancelled here from its file (0439).
      '0439_cancel_calls_from_old_system.sql',
      // AFTER 0108 above, which defines the cancel_call() this one loops over:
      // a SQL function body is resolved at CREATION, so filed before it the
      // batch wrapper dies on `function public.cancel_call(text, text) does
      // not exist`.
      '0242_cancel_calls_in_one_go.sql',
      // LAST in this module: 0003 and 0053 both define cr_read, so a bundle
      // replayed alone would otherwise restore the per-row version.
      // A request may be corrected while it is Pending (0232). BEFORE the
      // cr_read tail, which must stay last in this module.
      '0232_call_request_edit.sql',
      // AFTER 0232, which owns the previous body: the engineer on an answered
      // request follows a User Master rename (0259).
      '0260_rename_passes_the_request_freeze.sql',
      // Findings 63-67 (2026-09-30): the rules of this module move to the per-screen
      // and split keys (0286 has the parent rule). BEFORE the file below, which
      // must stay last.
      '0287_call_keys_per_register.sql',
      // D-036: cancel_call() refuses a call that is no longer open -- the
      // rule of the Cancel button, in the function 0108 defines and 0242 loops.
      '0311_cancel_needs_an_open_call.sql',
      // Re-open, close, close-again, cancel and restore ask whether the caller
      // can SEE the call (D-128). Redefines 0287's and 0311's functions, so after both.
      '0341_call_actions_need_sight_of_the_call.sql',
      // PM calls already uploaded: complaint / breakdown date = registration
      // date, and the serial their upload carried (2026-10-05). Data only.
      '0386_pm_dates_are_registration.sql',
      // An installation call registers the pending INSTALLATION requests for
      // its product + serial (the user, 2026-10-08), and once, the ones
      // already pending for a machine already installed.
      '0406_install_call_registers_requests.sql',
      // Request Registration v2 and Req_VisitTable (0475): the True Key, the
      // one save, and the visit filed when the request is registered.
      '0475_request_registration_v2.sql',
      // ...Call Status shown, Unsolved or Solved - Report Pending (0476):
      // replaces the 0475 save function and its table guard.
      '0476_request_v2_call_status.sql',
      // ...Solved - Report Pending carries the reason REPORT PENDING, locked
      // (0478): replaces the 0476 save function and table guard.
      '0478_request_v2_report_pending_reason.sql',
      // ...and a request mapped to a call with no visit carries it too (0480):
      // replaces the 0475 filing trigger function.
      '0480_mapped_request_carries_visit.sql',
      // ...and Call Attended? answered per call, or once for all (0482):
      // replaces the 0478 save function.
      '0482_request_v2_visit_per_call.sql',
      // ...and every v1 request COPIED to v2, attended + pending ones Unsolved /
      // Work in Progress (0552). A data step; idempotent through extra.v1_unique_key.
      '0552_request_v1_to_v2.sql',
      // ...folded into the ORIGINALS, which keep their Request No, Unique ID, UCN
      // and status and take the True Key; the copies go (0553).
      '0553_request_v2_is_the_original.sql',
      // ...and everybody raises on v2; a v1 request is not registered or mapped (0554).
      '0554_requests_on_v2_only.sql',
      '0555_unattended_call_gets_request_visit.sql',
      // F-15 (security scan 2026-12-24): a request number needs a profile.
      '0557_call_reqid_needs_profile.sql',
      '0164_cr_read_initplan.sql',
    ],
  },
  sla: {
    title: 'SLA Rules',
    blurb: ['Configurable service-level targets (sla_rules): the hours + on/off for',
            'first visit, closure, closure-with-spare and stores dispatch. Read by',
            'everyone; edited by admins / config.manage. Highlights open calls.'],
    needs: ['profiles', 'rbac', 'isAdmin'],
    files: ['0044_sla_rules.sql',
            // Every SLA has a name (0427): the Dashboard lists each under it.
            '0427_sla_rule_named.sql'],
  },
  knowledge_base: {
    title: 'Knowledge Base',
    blurb: ['Team-written field-solution articles (kb_articles): anyone signed in reads',
            'every article and contributes one; the author or an admin edits or deletes.',
            'Rich text with images and tables is stored as sanitized HTML on the row.'],
    needs: ['profiles', 'isAdmin'],
    files: ['0042_knowledge_base.sql', '0043_help_screenshots.sql',
            // Field Solutions asks for a known login (D-074). Redefines 0042's
            // two policies, so it lives with them.
            '0301_knowledge_base_needs_a_profile.sql'],
  },
  daily_review: {
    title: 'Daily Call Review (DCCR)',
    blurb: ['The three-stage daily review every field call goes through: Review 1 is',
            'the registration\'s own Public Health Threat / Death / Serious Incident',
            'answers, Review 2 is Risk to Patient / Warranty Failure / Frequent',
            'Failure, and Review 3 is Complaint Grouping / Root Cause Key Word /',
            'Spare-Consumable-Correction-Calibration.',
            '',
            'Stages 2 and 3 are stored in `call_reviews`; ANY POTENTIAL EFFECT, ACTION',
            'TAKEN and REVIEW STATUS are derived, so the register cannot drift from',
            'its own formulas. `field_call_review` is what the module reads.',
            '',
            'Also installs the two per-product masters the review reads — DCCR',
            'Complaint Grouping and Root Cause Key Word — with the register\'s values.',
            '',
            'Writing a review needs the `review.edit` action, granted here to admin,',
            'hotline, NSM, RGM, RM and Commercial.',
            '',
            'The register also carries what the reviewer judges the call by, all of it',
            'derived from the report: every visit as "date : what was done", the latest',
            'visit\'s status and software version, the spares consumed, and the age of',
            'the product at failure with the register\'s own banding of it. The visits',
            'and the consumption are matched to a call by CALL NUMBER (or its UCN), the',
            'same association the Field Call view\'s own panels read.'],
    needs: ['profiles', 'rbac', 'fieldCalls', 'masterLists'],
    files: ['0044_daily_call_review.sql', '0046_dccr_master_values.sql', '0094_masters_upsert_target.sql', '0047_daily_review_report_context.sql', '0111_dccr_call_status.sql',
            '0117_frequent_failure.sql',
            // AFTER 0117 and it must stay there: 0117 creates
            // frequent_failure_history() and this drops it for the rule the
            // procedure actually states. A bundle replayed alone has to see
            // them in that order.
            '0153_frequent_failure_rule.sql',
            // Rule 2 (the same complaint across other units of a model). It
            // redefines frequent_failure() and frequent_failure_rule(), both
            // owned by this module, so it must come after 0153 — a bundle
            // carries the LATEST definition of everything it defines.
            '0198_frequent_failure_rule2.sql',
            '0119_bulk_review2.sql', '0124_auto_review2.sql',
            '0048_daily_review_map_by_call_number.sql',
            // Call Review (/call-review) -- a SECOND review, on the report rather
            // than the failure. It lives in this module because it runs after
            // rbac (its permission grants) and after call_requests (its policies
            // read the `calls` view).
            '0163_call_report_review.sql',
            // The Field Failure Register is raised FROM the Daily Call Review,
            // and its policies read the `calls` view and has_perm — so it
            // belongs after rbac and call_requests, as this module is.
            '0165_field_failure_register.sql',
            // The review RAISES the FFR (any_potential_effect = YES), so it must
            // come after both the review tables and the FFR table — both in
            // this module.
            '0167_ffr_from_review.sql',
            // The weekly review's columns, and the register view re-asserted with
            // them. LAST, because it replaces the view 0167 defines.
            '0168_ffr_weekly_review.sql',
            // The catch-up, and the one definition of what a review-raised FFR
            // contains. LAST: it redefines next_ffr_no and ffr_from_review.
            '0169_ffr_backfill.sql',
            // 0170 redefines backfill_ffrs(), so it must come after 0169 —
            // otherwise a replay of this bundle puts the locked-out gate back.
            '0170_ffr_backfill_gate.sql',
            // 0173 redefines raise_ffr() (0169) and stamps call_reviews (0044),
            // both of which this module owns — so it belongs here and AFTER
            // them, or a replay would put the old raise_ffr back.
            '0173_dccr_reviewer.sql',
            // AFTER 0173: it replaces that file's name-prefix lookup, and a
            // replay in the other order would put the prefix match back.
            '0175_ffr_reviewer_nsm.sql',
            // LAST in this module, and it must stay last: it redefines ffr_read,
            // which 0165 above creates. In any other module a replay of
            // daily_review.sql alone would restore 0165's version and the
            // register would go empty again.
            '0176_ffr_view_right.sql',
            // A function of its own — it defines nothing another module owns,
            // so it is safe last here beside the right it is gated on.
            '0178_ffr_call_context.sql',
            // Redefines ffr_stamp(), which 0165 creates in THIS module and 0168
            // last redefined — so it belongs here and after both.
            '0179_ffr_import.sql',
            // Review 2 may correct which product failed, and the register's
            // view is rebuilt to expose the effective one. In `daily_review`
            // with the rest of the review, and AFTER 0179 which last defined
            // that view — a module replaying an older definition would drop
            // the column and every count would go back to the call's product.
            '0197_review_actual_product.sql',
      // The corrected product reaches the view the register reads, so the
      // Insights page counts under it. Must run AFTER 0048, which defines the
      // view, and after 0197, which creates the column.
      '0203_review_view_actual_product.sql',
            // The imported register's Updated By / Updated Date (the user,
            // 2026-10-04). AFTER 0203: it appends two columns to that view.
            '0344_dccr_updated_from_import.sql',
            // After 0179: it re-keys the same table, and the import needs the
            // pair as its conflict target.
            '0181_ffr_one_row_per_machine.sql',
            // Auto review switched on and off by a named person, old reviews
            // loaded without raising reports, CAPA blank at generation (the
            // user, 2026-09-30). LAST: it redefines raise_ffr (0173), the
            // auto answer (0124) and both review stamps (0044, 0173).
            '0269_dccr_auto_review_switch.sql',
            // Correcting a review date and marking a review imported have keys (review.correct_date, bulk.upload). Redefines 0269 above.
            '0302_review_dates_and_imports_have_keys.sql',
            // Who may switch it is a ROLE (admin, nsm, technical_support),
            // not two names; after 0269, whose by-name grant it takes back.
            '0285_auto_review_by_role.sql',
            // D-129: a review is written only on a call that exists and the writer
            // can see (bulk.upload keeps loading history). Replaces 0044's policy.
            '0342_review_needs_a_call_you_can_see.sql',
            // D-130: the summary view carries the five columns the register's
            // search names, so a search no longer zeroes the counts (0353).
            // Redefines 0111's view, appending only.
            '0353_review_summary_carries_the_searched_columns.sql',
            // The old DCCR register WITH its calls (2026-10-06): a staging
            // register whose trigger files the call, the review and one visit.
            '0395_dccr_history_import.sql',
            // Calls before RITHI, kept apart from every workflow (0429).
            '0429_call_history.sql',
            // The 2025 DCCR-history calls move into Call History, and the import
            // files there from now on (0430). AFTER 0429, which creates it.
            '0430_dccr_history_into_call_history.sql',
            // Call History from several systems: source, year, duplicates
            // flagged and the latest year shown (0432).
            '0432_call_history_sources.sql',
            // Which register each history call belongs to (0451): chosen on the
            // upload, or read off the row's own Call Type for a Mixed file.
            '0451_call_history_register.sql',
            // The serial a file wrote under "Product Serial Number", copied into
            // the serial column Machine History searches by (0452).
            '0452_call_history_serial_from_file.sql',
            // A PM call whose consumption is a Spare joins the DCCR review
            // (2026-10-06). Restates 0353's / 0344's two review views, so after
            // both; and the DCCR rows whose UC Number was an Excel date, removed.
            '0397_pm_spare_dccr.sql', '0398_dccr_junk_rows.sql',
            // The 2026 PM catch-up re-run once the Part Master mapping grew (2026-10-06).
            '0399_pm_spare_dccr_rerun.sql',
            // SPARE on a PM review row that is blank; restates 0397's trigger function.
            '0400_pm_spare_blank_review.sql',
            // "No closed in FFR" reads "CAPA Not Required" on every report and
            // every write (the user, 2026-11-26).
            '0493_capa_not_required.sql',
            // ...and the words are a setting, "No" by default, changed on Admin
            // Config and applied to every report (the user, 2026-11-26).
            '0494_ffr_capa_none_label.sql',
            // The Call History screen: what was loaded, by year x source x call
            // type, and its page key for administrators (the user, 2026-11-27).
            '0495_call_history_screen.sql',
            // DCCR History is its own table and screen, apart from Call History
            // (the user, 2026-11-27: "2 Separate ... Containers").
            '0496_dccr_history_apart.sql',
            // The Call History search's dropdowns: what the history holds (0500).
            '0500_call_history_choices.sql',
            // Call History stored year by year: partitioned by record_year (0501).
            '0501_call_history_by_year.sql',
            // Call History emptied ONCE for a clean re-load (the user,
            // 2026-11-28: "Delete everything and re-load"); a re-run is a no-op.
            '0502_call_history_emptied.sql',
            // ...and a second time (the user, 2026-11-28: "clean it again"),
            // its own once, with its own record.
            '0503_call_history_emptied_again.sql',
            // Each Call History upload numbered, listed and deletable as a whole
            // with call_history.delete (the user, 2026-11-28).
            '0504_call_history_upload_delete.sql',
            // The raiser's signature on every print of an FFR (0516).
            '0516_ffr_raiser_signature.sql',
            // ...and on imported FFRs, found by the raiser's name (0521).
            '0521_ffr_signature_old_records.sql',
            // DCCR records marked to be left out while Audit Mode is on (0524).
            '0524_dccr_hidden_in_audit_mode.sql',
            // The review summary carries Call Type, so the register can filter by it (0525).
            '0525_review_summary_call_type.sql',
            // ...and the register's CALL STATUS value on both review views (0526).
            '0526_review_call_status_filter.sql',
            // ...with Registered read as Unattended (0527).
            '0527_review_registered_reads_unattended.sql',
            // F-16 (security scan 2026-12-24): a registrant's email is not
            // answered to a login with no profile.
            '0557_registrant_email_needs_profile.sql'],
  },
  notifications: {
    title: 'Notifications',
    blurb: ['Per-user in-app notifications (notifications): a bell that fires when a call',
            'is allotted to an engineer or a spare they requested is dispatched. Read/',
            'marked by the recipient; rows created by SECURITY DEFINER triggers.'],
    needs: ['profiles', 'engineerRename'],
    files: ['0045_notifications.sql', '0054_notify_uid_ambiguous.sql',
      '0123_clear_notifications_on_signout.sql',
      // A rename is not an allotment (0259). After 0054, which owns the
      // previous body; before the replay tail, which must stay last.
      '0262_rename_is_not_an_allotment.sql',
      // A historical call load notifies nobody (2026-10-06). Restates 0262's
      // notify_call_allotted, so after it; before the replay tail.
      '0394_notify_silent_import.sql',
      // LAST: 0064 (handstock) extends `notify_spare_dispatched()` with the
      // REFURBISHED line, and this module running after handstock had been
      // discarding it on every apply. Ends the module with 0064's version.
      '0122_notifications_replay_tail.sql'],
  },
  objective: {
    title: 'Quality & Business Objectives',
    blurb: [
      'The ALMS-INDIA Quality & Business Objectives register --- twelve objectives,',
      'each with its yearly target, how often it is measured, who is responsible,',
      'and the month-by-month actual. Kept in Excel until now.',
      '',
      'Every actual is TYPED today (`source` says so). As each objective is',
      'automated it stops being typed and starts being read from the calls; the',
      'column is there so the page can say which are and which are not.',
      '',
      'Also grants the Objective page to every role that can see KPI & Failure',
      'Analysis --- the same audience, and the KPI workbook export moved onto it.',
    ],
    needs: ['profiles', 'rbac', 'dccrCallHistory'],
    files: ['0130_quality_objectives.sql', '0132_objective_recalc.sql', '0133_objective_serial_filter.sql',
             '0134_objective_evidence_rows.sql', '0135_evidence_product_master.sql',
             '0136_objective_periods.sql', '0137_objective_solve_cutoff.sql',
             '0138_objective_cutoff_visit_date.sql',
             '0139_objective_cutoffs_per_month.sql',
             '0140_evidence_product_details.sql',
             '0141_reliability_template.sql',
             // LAST in this module. It re-states objective_value,
             // objective_evidence and objective_notes IN FULL, so it has to be
             // the module's final word on all three -- five earlier files in
             // here define objective_value alone, and the bundles replay one at
             // a time.
             '0142_objective_ffr_count.sql',
             // After 0142, which it copies: objective_evidence with a tiebreaker
             // on four ORDER BYs and nothing else (finding 15).
             '0251_objective_evidence_tiebreak.sql',
            // Findings 63-67 (2026-09-30): the rules of this module move to the per-screen
            // and split keys; see 0286 for the parent rule.
            '0292_objective_manage_key.sql',
            // The objective cut-off lock is objective.lock. Redefines 0138/0139/0292 above.
            '0303_objective_lock_key.sql',
            // A figure typed over a calculated month is a manual override;
            // Re-Calculate keeps or discards them (the user, 2026-10-04).
            // Redefines 0292's recalc_quality_objectives.
            '0349_objective_manual_overrides.sql',
            // Product failure = within 3 months of installation (warranty
            // start) over the machines installed in a rolling 12 months, both
            // set on Admin -> SLA / Objective Configuration (the user,
            // 2026-10-04). Redefines 0142's objective_value / objective_notes
            // and 0251's objective_evidence, so it stays after both.
            '0357_failure_within_months_of_install.sql',
            // The page to Technical Support as well (the user, 2026-10-04).
            '0358_sla_objective_config_to_technical_support.sql',
            // Re-Calculate timed out on 0357's failure rate (the user, same
            // day): one hashed join, EXECUTEd so it is never generic-planned.
            // Redefines 0357's objective_value / objective_evidence.
            '0359_failure_rate_one_join.sql',
            // An objective's Status (Active / Not Working / Do Not Use), and the
            // five deleted 2026 objectives restored as Not Working (2026-10-06).
            '0392_objective_status.sql',
            // The failure rate from the DCCR by commissioning month, and the six
            // product failure rates moved onto it (2026-10-06). Restates 0359's
            // objective_value, so after it.
            '0393_dccr_failure_cohorts.sql',
            // Re-calculate only Active objectives, and the DCCR rate counted
            // once per month (2026-10-06). Restates 0349's recalc and 0393's
            // two helpers, so after both.
            '0396_objective_recalc_active_fast.sql',
            // A recent failure rate counts failures up to TODAY, the month only
            // choosing the twelve commissioning months (0416). Restates 0393's
            // objective_value with one branch changed.
            '0416_recent_failure_as_of_today.sql',
            // A Missed PM (added after its month) is left out of the PM
            // objective unless it says to count it (0418). Restates
            // objective_value and objective_evidence, one branch each.
            '0418_missed_pm_left_out.sql',
            // The Customer Feedback objective as the workbook works it out
            // (0422): feedback_satisfaction() + one branch in objective_value
            // and objective_evidence each.
            '0422_feedback_satisfaction_objective.sql',
            // The objective figures date a visit in India time (D-168, 0423).
            // Restates objective_value and objective_evidence.
            '0423_objective_dates_in_india_time.sql',
            // The Total column calculated the sheet's way (0428).
            '0428_objective_total_calculated.sql',
            // The Recent Failure Rate reads the 2025 DCCR history through its
            // reviews, now that its calls are in Call History (0431).
            '0431_failure_rate_reads_dccr_history.sql',
            // Attended within N days counts from the Breakdown Date (0438):
            // restates the two functions 0423 last defined.
            '0438_objective_attended_from_breakdown.sql',
            // ...the same rule, call_days() (0440, performance), in the two
            // functions 0438 last defined (0441). plpgsql + EXECUTE, so it is
            // resolved when an objective is worked out, not at creation.
            '0441_objective_days_lower_of_two.sql',
            // Objective 11's evidence carries every date behind the TTA (0443):
            // restates objective_evidence() from 0441.
            '0443_objective_tta_evidence.sql',
            // The evidence line names the registration date too (0473):
            // restates 0443's objective_evidence() with one expression changed.
            '0473_objective_evidence_names_registration.sql',
            // The Recent Failure Rate's history arm reads DCCR History (0497),
            // apart from Call History since 0496 (daily_review). Restates 0431.
            '0497_failure_rate_reads_dccr_history_table.sql',
            // The 3-month failure rate counted the way it is reported (0558):
            // machines not calls, a month complete at the end of its window,
            // pooled over the twelve complete months. Restates 0396's cohort
            // rows and objective_value's dccr branch.
            '0558_failure_rate_machines_pooled.sql'],
  },
  validation: {
    title: 'Software Validation',
    blurb: ['Validation execution tracker (validation_results): stores the executed',
            'result of each IQ/OQ/PQ test case in the database. Read by signed-in',
            'users; recorded by admins / config.manage.'],
    needs: ['profiles', 'rbac', 'isAdmin'],
    files: ['0046_validation_results.sql',
            // Findings 63-67 (2026-09-30): the rules of this module move to the per-screen
            // and split keys; see 0286 for the parent rule.
            '0293_validation_manage_key.sql'],
  },
  data_integrity: {
    title: 'Data Integrity (audit trail & retention)',
    blurb: ['Database-enforced audit trail (record_audit) on the quality-record tables',
            'and a record-retention guard blocking application deletion of quality',
            'records. Read by admins / audit.view; written only by triggers.',
            'ARMED by 0225 --- a before/after image of every row, which the client-',
            'written audit_log cannot give you because it can be bypassed and purged.'],
    needs: ['profiles', 'rbac', 'isAdmin'],
    files: ['0048_record_audit.sql', '0049_record_retention_guard.sql', '0103_record_audit_not_bulk.sql',
            '0112_stop_record_audit.sql',
            // 0225 REVERSES 0112 and must stay AFTER it: replaying this bundle
            // otherwise re-runs the drop and leaves the trail off.
            '0225_record_audit_on.sql',
            // AFTER 0225: the table's description says the audit is ON again,
            // where 0112 left it saying "historical, not maintained".
            '0246_record_audit_description.sql',
            // D-051/D-062: five more tables imaged -- returns, transfers,
            // training sessions, attendance and R&R periods. After 0225, whose
            // triggers it copies; here, after every module that creates them.
            '0314_record_audit_on_movements_and_training.sql',
            // The FFR register's retention trigger. HERE, not beside the table
            // in 0165: block_hard_delete() is defined in this module, which runs
            // after daily_review — check:replay caught the fresh apply failing.
            '0166_ffr_retention_guard.sql',
            // Here for the same reason 0166 is: it arms block_hard_delete() on
            // the history table, and that function is defined in THIS module.
            '0174_ffr_history.sql',
            // AFTER 0174: it redefines that file's ffrh_read policy, and the
            // other order would put the ffr.manage-only version back.
            '0177_ffr_history_view_right.sql',
            // The feedback key. HERE and not in `base`, which creates the table
            // in 0001 but REFUSES to run once RBAC is in — a migration filed
            // there would never reach a live project.
            '0186_feedback_key.sql',
            // LAST, and immediately after 0186: `if not exists` guards a NAME,
            // never a DEFINITION, so 0186 cannot correct a project that ran its
            // first version. 0188 inspects and replaces.
            '0188_feedback_key_repair.sql',
            // The UPDATE policy the key made necessary. Its audience is copied
            // from `fb_write` (0008, rbac) but it is a DIFFERENT policy, so
            // replaying rbac.sql alone cannot undo it.
            '0189_feedback_update_policy.sql',
            // The feedback's OWN date and where it came from. After 0186/0188,
            // which own the key it is loaded on.
            '0190_feedback_dates_and_origin.sql',
            // ONE VOCABULARY FOR COVER — and it must run after every table that
            // stores one exists: field/installation/PM calls, products,
            // spare_requests and contract_items span five modules, and this is
            // the last module in ALL_ORDER that runs after all of them. It
            // defines two functions nothing else redefines, so no bundle can
            // put an older rule back.
            '0208_cover_code_normalised.sql',
            // Findings 63-67 (2026-09-30): the rules of this module move to the per-screen
            // and split keys; see 0286 for the parent rule.
            '0288_feedback_update_visit_key.sql',
            // D-132: fb_update asked once per query (0348). Redefines 0288's.
            '0348_feedback_update_once_per_query.sql',
            // Indexes for the call-number, serial and newest-first lookups
            // (0381). Indexes only; no policy or function.
            '0381_feedback_lookup_indexes.sql',
            // A second feedback on a call is kept under its counted key
            // (0445). After 0186/0188, which create the key it rewrites.
            '0445_feedback_count_key.sql',
            // The old FFR update sheet, loaded into the update log (0409).
            // Redefines 0174's ffr_history_write(), which is in THIS module,
            // so it must come after it; reads block_hard_delete() from here.
            '0409_ffr_update_sheet_import.sql',
            // An imported report's "Report raised" log entry on its FFR Date
            // (0410). Redefines 0174's ffr_history_created(), in THIS module.
            '0410_ffr_log_raised_on_ffr_date.sql'],
  },
  performance: {
    title: 'Search performance (trigram indexes)',
    blurb: ['pg_trgm trigram indexes so substring searches (product, party, call',
            'registers) are index-backed instead of full table scans — the fix for',
            '"canceling statement due to statement timeout" on Search. Runs last so',
            'every table it indexes already exists; skips the calls view / absent columns.'],
    needs: [],
    files: ['0052_search_indexes.sql',
            // Eight prefix-redundant btrees dropped (0382); their creators no
            // longer write them, so no replay puts them back.
            '0382_redundant_indexes_dropped.sql',
            '0098_product_register_names.sql', '0099_no_jit.sql', '0101_kpi_views.sql',
      // The KPI workbook's Field_INST tab. LAST in this module: it reads the
      // split call tables and `reports`, both of which earlier modules create.
      '0128_kpi_field_inst.sql',
      // Phase 2: AC-AG and Pending Days. Redefines the view, so it must come
      // after 0128 and stay after it.
      '0131_kpi_phase2.sql',
      // The consumption report. Here rather than in a spares module because it
      // reads the `calls` view and `reports` as well as `spare_consumption`, and
      // this module already runs after everything it needs exists.
      '0142_consumption_report.sql',
      // Re-defines that view: the visit dates fall back to the first booking,
      // and it gains the visit UID. Must follow 0142, which owns the original.
      '0215_visit_dates_fall_back_to_first_booked.sql',
      '0147_unused_spare_report.sql', '0148_spare_insights.sql', '0149_part_master_fields.sql',
      // AFTER 0148 and it must stay there: 0148 adds the category check and
      // this drops it, so a bundle replayed on its own has to see them in that
      // order or the constraint comes back.
      '0152_part_category_free_text.sql',
      // The KPI export's lateral rewrite. AFTER 0131 and it must stay there:
      // 0131 defines kpi_field_inst and this replaces its body, so a bundle
      // replayed on its own has to see them in that order or the whole-register
      // pre-aggregation comes back and the export times out again.
      '0159_kpi_export_lateral.sql',
      // PM calls join the Field_INST export (2026-10-06): restates 0159's view
      // with a third arm, so AFTER it.
      '0390_kpi_field_inst_pm.sql',
      // The party list for every Party->Product->Serial cascade, distinct from
      // the PRODUCT register. Sits beside 0098, which does the same for product
      // names and for the same reason.
      '0160_product_party_names.sql',
      // Drops the duplicate index 0160 added. AFTER it, necessarily.
      '0161_drop_duplicate_party_index.sql',
      // The Call and Customer Feedback reports, beside the consumption one and
      // for the same reason: they read the `calls` view, `reports` and
      // `feedback`, and this module runs after everything they need exists.
      '0191_call_and_feedback_reports.sql',
      // spare_insights() counts India's days (finding 13). AFTER 0148, which
      // it replaces.
      '0254_spare_insights_ist_window.sql',
      // Spare Insights planned with its dates (D-166, 0417): plpgsql + EXECUTE,
      // 0254's query word for word; the generic plan timed out.
      '0417_spare_insights_planned_with_dates.sql',
      // First Attended, Last Visit and Solved per call (0424): a view over
      // `calls`, `reports` and `spare_requests`, so here, after all three exist.
      '0424_call_dates.sql',
      // The KPI export in India dates (D-169, 0425). AFTER 0390, whose view it
      // restates, and after 0424, whose call_first_spare_on() it reads.
      '0425_kpi_export_india_dates.sql',
      // The Call Pending Reason of each open call (0433): appended to 0424's
      // call_dates, so after it.
      '0433_call_pending_reason.sql',
      // The KPI export counts its days from the Breakdown Date (0437): restates
      // the view 0425 last defined.
      '0437_kpi_counts_from_breakdown.sql',
      // Every day count the lower of complaint-to and breakdown-to: call_days()
      // and the KPI view restated from 0437 (0440).
      '0440_days_lower_of_complaint_and_breakdown.sql',
      // ...and which date each count came from, three columns after Pending
      // Days (0442): restates 0440's view.
      '0442_kpi_days_basis.sql',
      // ...and which register each call is on, for the Call Type filter
      // (0450): restates 0442's view with one column appended.
      '0450_kpi_register_column.sql',
      // The KPI export timed out (D-180, 0471): the first spare request read
      // once for the whole export, the visits in one pass. Restates 0450's view.
      '0471_kpi_export_reads_once.sql',
      // Every day count also counts from the registration date, the lowest of
      // the three (0472): restates 0440's call_days() and 0442's
      // call_days_from().
      '0472_days_count_from_registration_too.sql',
      // KPI & Failure Analysis by Call Type (0474): the four 0101 views gain
      // the register each call is on, appended.
      '0474_kpi_views_by_register.sql',
      // The latest visit engineer on call_dates, for the Region (0479):
      // appended to the 0433 view.
      '0479_call_dates_visit_engineer.sql'],
  },
  audit: {
    title: 'Audit Log',
    blurb: ['The audit trail: who did what, when, whether it worked and how long it',
            'took. Clients insert their own events; the identity is stamped by the',
            'database so it cannot be forged, and only admins can read it.'],
    needs: ['profiles', 'isAdmin', 'rbac'],
    files: ['0009_audit_log.sql', '0033_audit_retention.sql', '0047_audit_retention_compliance.sql',
            '0114_audit_mode.sql',
            // Switching Audit Mode is audit.mode. Redefines 0114 above.
            '0307_audit_mode_key.sql',
            // D-066: audit_log admits audit.view as record_audit does (0048).
            '0315_audit_log_read_admits_audit_view.sql',
            // Only its owner switches Audit Mode off and decides what it hides
            // (0515): set_audit_mode() redefined after 0307, set_audit_hidden().
            '0515_audit_mode_owner.sql'],
  },
  tracker: {
    title: 'Tracker (the shared activity list)',
    blurb: ['tracker_items --- the in-app backlog: what is being worked on, who it is',
            'with, and where it has got to. ONE permission (mod:/tracker) grants both',
            'the page and the right to add and edit, because everyone who can see it',
            'can change it. Granted to ADMIN only here; anyone else is added by hand',
            'on Roles & Permissions.'],
    // `visibleEngineers` is 0004's marker, which is what creates app_user_names'
    // ancestor table -- the tracker's view joins it for the "who touched it last"
    // name. `rbac` is has_perm(), which the one policy asks.
    needs: ['rbac', 'visibleEngineers'],
    files: ['0143_tracker.sql', '0144_tracker_seed_backlog.sql', '0146_tracker_air_liquide_id.sql', '0150_tracker_sync_backlog.sql', '0157_tracker_sync_0909.sql',
            // Findings 63-67 (2026-09-30): deleting a Tracker item is its own key.
            // BEFORE the renamer below, which must stay last.
            '0296_tracker_delete_key.sql',
            '0162_tracker_nl_team.sql'],
  },
  recycling: {
    title: 'Spare Recycling (a parallel track under Indoor Service)',
    blurb: ['A defective spare registered for recycling (RCY/YY/NNNN), the spares used',
            'raised on an MRS without approval (RMRS/YY/NNNN), booked out by Stores',
            'with a unit cost into the requester\'s RECYCLING hand stock, consumed on',
            'closing, and closed Returned (as R<PartNo>, recorded only) or Not',
            'recyclable. Its own tables and ledger: nothing in it touches calls, the',
            'spare module or the regular hand stock. Every read and write is refused',
            'while Audit Mode is on (a non-auditable requirement).'],
    needs: ['profiles', 'rbac', 'auditMode'],
    files: ['0355_spare_recycling.sql',
            // Start Work and its SLA in working days (settings on the SLA
            // page), one request per spare, import from MRN (2026-10-04).
            // Redefines 0355's request guard and request list.
            '0365_spare_recycling_start_sla_mrn.sql',
            // Delete a request (2026-10-04); re-states 0355's two guards.
            '0376_spare_recycling_delete.sql',
            // An MRN import's Source is Defective Spare (2026-10-05).
            '0379_recycle_mrn_source.sql'],
  },
  indoor: {
    title: 'Indoor Service (the workshop register, §4.5)',
    blurb: ['indoor_jobs --- the Indoor Service Register: one row per piece of equipment',
            'taken into the workshop. TWO AXES rather than one: `kind` says whose',
            'property it is (customer property or a DEMO unit), which is what turns the',
            'custody duties of 7.5.10 on or off; `activity` says what is being done to',
            'it (Repair, Rework, Salvage, Pre-delivery inspection, Demo, Other). The',
            'call is OPTIONAL --- a DEMO unit has no call --- which is why this is a',
            'register in its own right and not a stage a call can be in.',
            'indoor.qc, indoor.dispatch and indoor.condemn are enforced by a TRIGGER,',
            'not by hiding buttons; condemn is granted to admin alone.'],
    // `rbac` for has_perm()/is_admin(), which every policy and the guard ask;
    // `visibleEngineers` is 0004's marker, which creates app_user_names'
    // ancestor table --- the list view joins it five times for the who-did-what
    // names.
    needs: ['rbac', 'visibleEngineers'],
    files: ['0158_indoor_service.sql',
            // Findings 63-67 (2026-09-30): the rules of this module move to the per-screen
            // and split keys; see 0286 for the parent rule.
            '0297_indoor_status_needs_dispatch.sql',
            // The R/SER/07 register's columns, Verified By (indoor.verify), and
            // R/SER/QC/007 Pre-Delivery Testing for a DEMO unit of an imported
            // product (2026-10-02). Reads product_master.imported (0319, masters)
            // at RUN time only, so it does not depend on that module's order.
            '0320_indoor_register_and_pdt.sql',
            // Indoor_DC (2026-10-02): the workshop's own delivery challan,
            // IDC-YYMM-NNNN, written only by create_indoor_dc(), which tries
            // each unit against indoor_jobs_guard() above. Reads products /
            // product_master (masters) at RUN time only.
            '0321_indoor_dc.sql',
            // The workflow as STAGES (2026-10-02): accessory quantities, the
            // Indoor Service Report upload (after cleaning), the visit drafted
            // with it and filed at the Indoor DC's APPROVAL (Authorised By:
            // RM / RgM / NSM; approve_indoor_dc / reject_indoor_dc), and
            // "Return to Field" on the Call Pending Reason master. Reads
            // reports (base) and my_dir_name() (0004) -- both earlier.
            '0323_indoor_stages.sql',
            // Deleting a job PERMANENTLY (2026-10-03): delete_indoor_job(),
            // indoor.delete (granted to no role), refused once a DC or a filed
            // visit names the job; writes audit_log (0009, earlier) at RUN time.
            '0324_indoor_delete_job.sql',
            // The Indoor DC approved by whoever the User Master names
            // (2026-10-03): Reporting Manager, Regional Manager, and the
            // Regional Manager own Reporting Manager as NSM, never the issuer;
            // the person named sees that DC, its lines and units whatever their
            // role; approving files the visit and its spares in the database;
            // only the approval marks a visit filed (D-108, D-109, D-110).
            '0327_indoor_dc_approver_from_user_master.sql',
            // The Indoor test data emptied once, with the visits and spares its
            // DC approvals filed (the user, 2026-10-04).
            '0334_indoor_testing_data_emptied.sql',
            // D-142: a job that has been worked on is a quality record and is not
            // deleted. Redefines 0324's delete_indoor_job().
            '0336_indoor_job_worked_on_is_kept.sql',
            // D-115: a job with an uploaded report keeps its report number --
            // a trigger of its own beside the stage guard (0352).
            '0352_indoor_report_keeps_its_number.sql',
            // A Field Return is a Troubleshooting job, held to the Repair rule
            // (2026-10-04). Re-states indoor_jobs_guard() from the database's
            // current definition (0352's), so AFTER it.
            '0370_indoor_troubleshooting.sql',
            // The job's Call Status / Call Pending Reason (2026-10-04): the
            // visit files with them and the job's status is derived from them.
            // Re-states 0370's guard and 0327's approve_indoor_dc, so AFTER both.
            '0372_indoor_call_status.sql',
            // "New device" as its own kind (2026-10-04); re-states 0327's
            // create_indoor_dc(), so after it.
            '0374_indoor_new_device_kind.sql',
            // Pre-Delivery Quality Check (2026-10-05): its own register, the
            // R/SER/QC/007 columns with the product and serial on the row.
            '0377_pre_delivery_qc.sql',
            // Its number, PDQC/YY/NNNN (2026-10-05).
            '0378_pdqc_number.sql'],
  },
  documents: {
    title: 'Document Library (service manuals & QMS)',
    blurb: ['The service-manual shelf and the QMS shelf (`documents`). The FILES live',
            'in Google Drive; this is the catalogue that makes one findable --- above',
            'all which PRODUCT a manual covers, so a call can hand the engineer the',
            'manual for the machine in front of them instead of a folder to hunt',
            'through. Read by everyone signed in; maintained by `docs.manage` for the',
            'manuals and `qms.manage` for the controlled QMS documents, which are two',
            'separate jobs. A superseded document is RETIRED, never deleted.'],
    needs: ['profiles', 'rbac'],
    files: ['0070_documents.sql',
            // The QMS Master List bulk upload's key (doc no + revision) and
            // `extra` for the department's own headings (0265).
            '0265_qms_document_key.sql',
            // The Technical / Service Notes upload's key: the Drive link (0272).
            '0272_service_note_upload_key.sql',
            // A note's Drive details -- Created, Last Modified, Last Modified By
            // -- kept beside RITHI's own created_at / updated_at (0299).
            '0299_document_drive_details.sql',
            // Technical / Service Notes: Dated, and the latest note per
            // product marked (stored, recalculated, and by a button).
            '0354_service_note_dated_latest.sql',
            // Beta Edit: many notes edited, one save, all or nothing (0356).
            '0356_service_notes_batch_save.sql',
            // Beta Edit takes Service Manuals too (0514): the same function,
            // both kinds.
            '0514_beta_edit_service_manuals.sql'],
  },
  training: {
    title: 'People: profile, Roles & Responsibilities, Training',
    blurb: ['A person\'s private profile (employee code, joining date), their Roles &',
            'Responsibilities documents with effective periods (a new one closes the',
            'one before it), and training: sessions with bulk attendance and',
            'assessment, assignments made when a QMS document is uploaded, and the',
            'trainee\'s own "read & understood". Seen by the person, their managers,',
            'users.manage and training.manage; the Training screen and',
            'training.manage are granted to VP Technical and R&D Engineer only.',
            'Nothing here is ever deleted.'],
    needs: ['profiles', 'rbac', 'visibleEngineers'],
    files: ['0264_people_and_training.sql',
            // Findings 63-67 (2026-09-30): the rules of this module move to the per-screen
            // and split keys; see 0286 for the parent rule.
            '0295_user_profile_details_key.sql',
            // A new employee asked for by a Reporting / Regional Manager and
            // approved into the User Master (0449). Its own table and three
            // functions; the User Master's own Add user is untouched.
            '0449_new_employee_requests.sql',
            // The Training Request (Training Form R/HR/11) a new employee
            // request raises (0453): its plan, record and evaluation.
            '0453_training_requests.sql',
            // Training forms added from the HR document, signed in RITHI by the
            // people they name, and the signature tracker (0454). Restates
            // 0453's guard, so after it.
            '0454_training_signing_and_upload.sql',
            // The signature on User Master: one person's image, to whoever
            // edits User Master details, every look audited (0455).
            '0455_signature_on_user_master.sql',
            // ...narrowed to administrators (its own key, granted by nobody)
            // and refused in Audit Mode (0456, NAR-011).
            '0456_signature_view_admins_only.sql',
            // A form from HR: only the Record is filled in, the plan and the
            // evaluation locked; the content of training per designation
            // (0458). Restates 0454's guard, so after it.
            '0458_training_record_only_and_content_by_designation.sql',
            // No signature asked of a test account or an inactive user (0477):
            // the rule, and the 0454 tracker re-created with it appended.
            '0477_signature_not_required.sql'],
  },
  masters: {
    title: 'Master Value Lists',
    blurb: ['The master lists registry — each value list (Call Type, Standard Complaint,',
            'Pending Reason, Cancel Reason, Feedback, Spare Approval Reason) as its own',
            'maintained table, seeded from the "200 All Masters" workbook.',
            '',
            'Values can be deactivated (kept on every record that uses them, dropped',
            'from the pickers), and access is granted list by list: master.<list>.edit',
            'to add or change values and master.<list>.delete to remove one, with the',
            'global `masters.edit` still granting both on every list.'],
    needs: ['profiles', 'rbac', 'masterDeleteGuard'],
    files: ['0021_master_lists.sql', '0066_master_values_active.sql', '0067_master_list_permissions.sql', '0076_party_key.sql', '0086_party_key_safe_update.sql', '0079_part_product_keys.sql',
            // AFTER 0079, which is where the products keys live. A stored serial
            // key so a client can match one machine by EQUALITY instead of a
            // substring scan — see the file for why that timed out.
            '0129_product_serial_key.sql',
      // THE CATALOGUE OF PRODUCT LINES — the new Product Master (0193). Here
      // rather than with `products`, because it is a MASTER: a list somebody
      // maintains, not a register the work writes to.
      '0193_product_master_lines.sql',
      // Every column of the v2_ProdMaster export, read back out of `extra`.
      // AFTER 0193 only for tidiness; it touches a different table.
      '0194_product_database_all_columns.sql',
      // The Party Master's Serviceman gets a column, so the call form can look
      // it up. Here because `parties` is this module's table (0076).
      '0200_party_service_engineer.sql',
      // The Party Master's own columns (the export's Profile, Route, the two
      // contact blocks) and somewhere to record KYC.
      '0201_party_columns_and_kyc.sql',
            // The KYC records themselves (0231), attached to the party.
            '0231_party_kyc_documents.sql',
            // Main product -> its accessories / allied products, on the product
            // line (0255): the placeholder the spare request's Phase 2 reads.
            '0255_product_accessories.sql',
            // Department on the User Master, and its master list (0263). Here
            // and not in user_directory: the list's registry (0021) is this
            // module's table, and user_directory runs before it.
            '0263_user_department.sql',
            // Findings 63-67 (2026-09-30): the rules of this module move to the per-screen
            // and split keys; see 0286 for the parent rule.
            '0290_master_keys_split.sql',
            // Is the product line imported? (2026-10-02) -- decides whether a
            // DEMO unit owes Pre-Delivery Testing R/SER/QC/007 (0320, indoor).
            '0319_product_master_imported.sql',
            // Add / edit / delete keys on the Product Master and the value lists
            // (2026-10-03). Replaces 0290's pm_write and masters_insert, so after
            // it; reads master_delete_guard() from 0325 in rbac, which runs first.
            '0325_product_line_and_list_add_edit_delete.sql',
            // A party's Country (2026-10-03), a plain column, blank by default.
            '0326_party_country.sql'],
  },
  reports: {
    title: 'Reports',
    blurb: ['The visit history: the indexes behind its newest-first ordering, and the',
            'two columns the bulk report -> call mapping needs --- `source_ref` (the',
            'AppSheet reference a Drive link was derived from, kept so a wrong one can',
            'be re-resolved) and `mapped_at` (this visit was recovered in bulk, not',
            'reported live).'],
    needs: ['profiles'],
    // 0115 belongs HERE and not in call_requests: it is a trigger on `reports`.
    // The `reports` module runs AFTER call_requests in ALL_ORDER, so the `calls`
    // view it reads already exists on a fresh apply.
    files: ['0010_reports_ordering.sql', '0071_report_source_ref.sql', '0115_visit_date_sanity.sql',
            // A visit may be dated from the Breakdown Date (0436): restates 0115.
            '0436_visit_date_from_breakdown.sql',
            // HERE RATHER THAN daily_review, AND THAT IS NOT FILING TIDINESS: the
            // view reads `public.reports`, a VIEW IS RESOLVED AT CREATION, and
            // `daily_review` runs BEFORE `reports` in ALL_ORDER. Filed there it
            // would die on a fresh apply.
            '0224_solved_without_a_report.sql',
            // Visit Date Check (0486): the model's reading of the Service Visit
            // Date, kept, and resolve_visit_date_read() to correct the visit.
            '0486_visit_date_reads.sql',
            // Daily cut-outs (0487): the 06:00 workflow's crops, no model.
            '0487_visit_report_crops.sql',
            // Checked / corrected from a cut-out (0488).
            '0488_visit_report_crop_review.sql',
            // Corrected Visit Dates as a report (0489).
            '0489_visit_date_corrections.sql',
            // Drive report links mapped to live visits by UID (0505).
            '0505_report_drive_links.sql'],
  },
  handstock: {
    // Written to the repo root as HandStock_X.sql, alongside Spare_1.sql — it
    // is the file handed round for hand stock.
    out: 'HandStock_X.sql',
    title: 'Hand Stock',
    blurb: [
      'The stock level an engineer is carrying, per spare:',
      '',
      '  Stock Level = Stock Out (Stores) - Consumption',
      '              - Stock Transfer From + Stock Transfer To',
      '              - Returned to Stores (MRN)',
      '',
      'The movement behind every figure (the DC, the call, the other engineer),',
      'each term of the formula as its own column, and `engineer_stock` --- what',
      'Stock Transfer and its stock guard read --- redefined over the same',
      'derivation, so the two screens cannot disagree.',
      '',
      'Includes MRN (Material Return Note) --- the return register itself, its',
      'MRN-YYMM-NNNN numbering, and the guard that stops an engineer returning',
      'more than they are holding.',
      '',
      'Needs the spare workflow through per-spare approvals and the stock-transfer',
      'tables; _status.sql says which of those are missing.',
    ],
    needs: ['spareTables', 'rbac', 'isAdmin', 'approvers', 'spareLineStages', 'transferTables', 'engineerRename', 'auditMode'],
    // MRN lives here rather than in a bundle of its own: it adds a term to the
    // same two views, so a later re-run of this file must carry it or it would
    // redefine them back without returns.
    // 0038 scopes spare_consumption, whose engineer_email column 0023 adds —
    // so it belongs here, not in rbac, which applies before this module.
    files: ['0023_handstock.sql', '0038_spare_consumption_scope.sql', '0039_material_returns.sql',
            '0041_stock_read_scope.sql', '0055_partial_dispatch.sql', '0056_receive_per_shipment.sql',
            '0059_consumption_reconciliation.sql',
            '0060_reconcile_within_handstock.sql',
            '0061_cap_all_consumption.sql',
            '0062_adjust_consumption_qty.sql',
            '0063_void_consumption_line.sql',
            // A spare cannot be booked against a call nobody has visited (the
            // user, 2026-09-18). It sits beside the other consumption guards
            // and reads `reports`, which `base` creates long before this.
            '0214_consumption_needs_a_visit.sql',
            // ...except a reconciliation, the one path built for a part fitted
            // but never reported (the user, 2026-09-26). Replaces 0214's
            // function body, so it must follow 0214 in this same module.
            '0243_reconciliation_needs_no_visit.sql',
            '0064_stock_out_lines_and_refurb.sql',
            '0065_refurb_stock_and_part_master.sql', '0074_handstock_opening.sql', '0075_spare_history.sql', '0078_consumption_grir.sql', '0081_part_product_keys_inferable.sql', '0082_part_key_is_item_detail.sql', '0089_spare_imports_load.sql', '0090_spare_issue_history.sql', '0091_handstock_read_indexes.sql', '0095_rls_initplans.sql', '0096_handstock_period_close.sql', '0100_spare_request_reassign.sql',
            // Changing the engineer on a request is spare.reassign. Redefines 0100 above.
            '0304_spare_reassign_key.sql',
            '0102_handstock_balance_history_split.sql',
            // LAST IN THIS MODULE, and in this module rather than `masters`
            // though the Part Master is a master: it redefines
            // consumption_adjust_guard(), which 0062 and 0081 define HERE, and
            // `masters` runs BEFORE `handstock` — so filing it there would let
            // this module quietly put the old guard back on a fresh apply.
            '0196_rename_part.sql',
            // AFTER 0196 and 0100, which own the previous bodies of the two
            // guards it redefines: the engineer on a spare follows a User Master
            // rename (0259).
            '0261_rename_passes_the_spare_guards.sql',
            // Hand stock ADJUSTMENTS (+/- with a reason), the tenth arm of
            // handstock_movements, and eBizWiz Admin's opening rows removed.
            '0266_handstock_adjustments.sql',
            // Findings 63-67 (2026-09-30): the rules of this module move to the per-screen
            // and split keys; see 0286 for the parent rule.
            '0289_spares_on_a_visit_rename_and_returns.sql',
            // A part's HSN code; rename_part split into the checked call and
            // rename_part_records() (which now moves stock adjustments too);
            // the one-time fill from "(HSN:...)" in descriptions (0309).
            // Redefines 0289's rename_part, so it follows it.
            '0309_part_hsn_code.sql',
            // A rename passes the material-return guard, moves transfers last,
            // and 0309's HSN clean-up finishes (0310). After 0309, which it
            // redefines rename_part_records() over.
            '0310_rename_passes_the_return_guard.sql',
            // D-042: who booked a reconciliation line and who adjusted a line
            // come from the session (the rule of 0211), in a trigger of its own
            // beside the adjust guard rather than a re-typed copy of it.
            '0312_consumption_people_are_stamped.sql',
            // D-043: a rejection, a drop and a reassignment each need their
            // reason. Redefines reassign_spare_request from 0304, so it follows it.
            '0313_a_reason_is_required.sql',
            // A quantity going UP called handstock_available(), which never
            // existed. Redefines consumption_adjust_guard from 0261, so it follows it.
            '0316_adjust_guard_reads_the_balance.sql',
            // An amended or voided consumption line keeps its original quantity
            // and adjustment time again (0317, D-082). Redefines 0316's guard.
            '0317_void_keeps_original_qty.sql',
            // Second re-review (D-119, D-120, D-123, D-124): an import marker is the
            // importer's alone, a transfer header is not re-pointed, a return is one's
            // own stock, a cut never goes below zero. Redefines 0317's adjust guard.
            '0339_stock_moves_only_within_what_is_held.sql',
            // D-121, D-122: part and quantity fixed once the RM decides; the engineer
            // moves only by Change engineer; the cover follows the call. Reads
            // stock_import_allowed() from 0339.
            '0340_spare_request_fixed_once_decided.sql',
            // D-136: a master key changes only through a rename. Reads
            // part_rename_ticket (0196) and stock_import_allowed() (0339).
            '0335_master_key_changes_only_by_rename.sql',
            // The Stores Dispatch Report (the AppSheet Stores view) and the part's
            // IND/IMP; reads the dispatch, request-line and parts tables (0385).
            '0385_stores_dispatch_report.sql',
            // Calendar 2025 from the historical stock outs (0387); redefines
            // 0385's view, so it follows it.
            '0387_stores_dispatch_2025_history.sql',
            // And the 2026 historical stock outs (0388); replaces 0387's view.
            '0388_stores_dispatch_2026_history.sql',
            // Consumption beyond the hand stock is booked and the Spare Coordinator
            // told (0401). Redefines 0089's insert guard and 0339's adjust guard.
            '0401_negative_handstock_allowed_and_notified.sql',
            // A spare request loaded with no engineer takes the one its Stock
            // Out history names (2026-10-08), so its unit reaches that
            // engineer's hand stock. A one-time, idempotent data fix.
            '0405_spare_request_engineer_from_history.sql',
            // The WinMax opening is the Good Balance only (D-161, 0411): a
            // one-time, re-runnable data fix of the WinMax HS pool.
            '0411_winmax_opening_good_only.sql',
            // Hand stock starts at the WinMax opening, 09-Jun-2022 (D-162, 0412):
            // the period line, drawn at midnight in India, and the close reads
            // the same line. Redefines 0096's handstock_cutoff and close.
            '0412_handstock_starts_at_winmax.sql',
            // Labour charges (D-163, 0413): parts.labour_charge, out of every arm
            // of handstock_movements (wraps 0266's view), no negative-stock
            // notice (redefines 0401's), quantity 1 on a consumption.
            '0413_labour_charges.sql',
            // A labour charge is not requested as a spare (FRS-275.6, 0414): a
            // trigger on spare_request_lines reading 0413's labour_part_codes().
            '0414_labour_not_requested.sql',
            // A refurbished issue is refused while Audit Mode is on (0415): a
            // trigger on spare_dispatch_lines reading 0114's audit_mode().
            '0415_refurb_hidden_in_audit_mode.sql',
            // A one-time data fix (0419): KY732930 off SO16233 and its transfer
            // line ST-2609-0005 / 867, at the user's request; row images kept.
            '0419_delete_so16233_ky732930.sql',
            // A one-time data fix (0420): OR44271's KY550200 line dropped, SO18001's
            // row and transfer line ST-2609-0005 / 866 deleted, at the user's request.
            '0420_drop_or44271_ky550200.sql',
            // A one-time data fix (0421): the voided KY550200 consumption on
            // 26G06F0006 deleted at the user's request; the row audit keeps it.
            '0421_delete_voided_ky550200_consumption.sql',
            // Files kept with a transfer or a return (0426): a table of its
            // own, reading stock_transfers and material_returns in its policies.
            '0426_stock_record_files.sql',
            // A one-time data fix (0448): the test request OR-2610-0356 and its
            // stock out SO-2610-0135 deleted at the user's request; images kept.
            '0448_delete_test_or_2610_0356.sql',
            // A one-time data fix (0550): SO-2612-0066's KY641700 line issued as
            // its refurbished RKY641700, at the user's request.
            '0550_so_2612_0066_rky641700_refurb.sql',
            // Hand stock reconciliation (0468): a physical count per engineer +
            // part; movements entered before it stop counting. Wraps 0413's
            // view and 0102's balance, redefines 0310's rename_part_records and
            // 0309's part_rename_impact, so after all of them.
            '0468_handstock_reconciliation.sql',
            // An uploaded count keeps its date and time, carries its upload
            // batch, and a wrong count can be deleted (0483). Redefines
            // 0468's guard, so after it.
            '0483_handstock_count_dated_and_deletable.sql',
            // The same line at the same moment refused in words (0484).
            // Redefines 0483's guard, so after it.
            '0484_handstock_count_same_moment_in_words.sql',
            // The movements before a count, on request (0485): 0468's arms
            // without the count filter, so after it.
            '0485_handstock_history_before_count.sql',
            // Booking beyond the hand stock becomes an Admin Config switch
            // (0551). Redefines 0401's insert guard, so after it.
            '0551_consumption_within_handstock_switch.sql',
            // Undo a stock out (0563): its own table, function and trigger;
            // reads handstock_balance, so after the files that define it.
            '0563_undo_stock_out.sql',
            // LAST: the whole balance in one request (0384). A SQL-language
            // body resolves the view at creation, so it follows every file
            // that defines handstock_balance.
            '0384_handstock_balance_all.sql'],
    tail: () => cookbook(),
  },
  sales_contracts: {
    title: 'Sale / Warranty and Contract registers',
    blurb: ['The two parent/child registers behind machine cover: Sale Entry -> Warranty',
            'Sale Details, and Contract Entry -> Contract Details.',
            '',
            'A value common to the deal is stored once on the HEADER; the matching',
            'column on an item is an OVERRIDE that is null unless someone pins it, so',
            'editing a header moves every machine under it. The *_details views serve',
            'the effective (coalesced) rows, machine_cover answers "what is this serial',
            'under today", and sync_product_cover() keeps products --- what the call',
            'form reads --- in step.',
            '',
            'Writing needs the `cover.edit` action; the bundle grants it to admin,',
            'commercial and nsm so an existing project keeps working.'],
    needs: ['profiles', 'rbac', 'isAdmin'],
    files: ['0036_sales_contracts.sql', '0037_cover_import_speed.sql', '0072_ownership_transfer.sql', '0073_product_additional_entries.sql', '0080_ownership_extra.sql', '0077_upsert_targets.sql',
             // AFTER 0077: it replaces the serial-only key that file created.
             '0185_additional_entry_machine_key.sql', '0106_cover_views_security_invoker.sql',
             // LAST in this module: it redefines ownership_transfer_apply(),
             // which 0072 above creates.
             '0182_ownership_transfer_same_party.sql',
             '0183_ownership_from_equals_to.sql',
             '0184_ownership_transfer_key.sql',
             // AFTER 0036: it redefines cover_state() with the 30-day band the
             // AppSheet formula export finally supplied.
             '0187_cover_expiry_30_days.sql',
            // One ALTER: the Sale Entry Date is stamped by default (0230).
            '0230_sale_entry_at_stamped.sql',
            // The Standard Complaint an installation call carries, on the
            // master and on the calls already raised (0233). It guards both
            // `masters` and `calls` with to_regclass, so it is harmless here
            // even though both belong to `base`.
            '0233_installation_call_wording.sql',
            // INST Call holds a UCN or nothing: the placeholders are mapped or
            // cleared, and a trigger stops the next import putting them back
            // or wiping a real UCN (0234). Guards `calls` with to_regclass.
            '0234_inst_call_is_a_call.sql',
            // LAST in this module: it re-states the four read/write policies
            // 0036 above creates, as InitPlans. Filed anywhere earlier and
            // 0036's per-row versions would go straight back on a replay.
            '0236_cover_policies_are_initplans.sql',
            // BEFORE 0237/0238/0240, NOT after them: those three rewrite every
            // sale line and transfer through a per-row lookup these indexes
            // serve. Filed after them, a first run on the live project did the
            // rewrite WITHOUT the indexes -- measured at 20,000 sale lines and
            // 4,000 transfers: 0238 took 304 s and 0240 52 s (4 s and 0.4 s
            // with the indexes), and the SQL editor gave up with "Failed to
            // fetch (api.supabase.com)" (2026-09-29). Finding 38.
            '0252_ownership_trigger_indexes.sql',
            // AFTER 0234: it calls is_call_number(), which that file creates.
            '0237_sale_fills_product_database.sql',
            // AFTER 0237: it replaces that file's upsert so the party comes
            // from the LATER of the sale and the ownership transfer.
            '0238_machine_belongs_to_its_latest_owner.sql',
            // AFTER 0238: it gives the transfer a real timestamp and rewrites
            // machine_current_party() to compare two timestamps rather than a
            // date against one.
            '0240_ownership_transfer_timestamp.sql',
            // LAST: the two cover admin functions (0036/0037) ask for cover.edit
            // (finding 51), redefined from the database's current bodies.
            '0247_cover_maintenance_needs_cover_edit.sql',
            // Whoever raises a machine's installation call can map it back,
            // and only that (finding 31). Defines a new function; nothing
            // else in any module redefines it.
            '0258_link_install_call.sql',
            // Findings 63-67 (2026-09-30): the rules of this module move to the per-screen
            // and split keys; see 0286 for the parent rule.
            '0291_cover_keys_split.sql',
            // ONE TIME (2026-10-02): every sale re-read from the Party Master
            // and every machine put back on its sale, guarded by a marker row
            // so a replay of this bundle never repeats it. Reads `parties`
            // (masters) and asks for its columns rather than assuming them.
            '0318_warranty_party_refresh_once.sql',
            // ONE TIME (2026-10-02): each warranty machine mapped to its
            // installation call (WI- number, product + serial + party, product
            // + serial; installation calls only, exactly one or nothing), and
            // install_calls_unmapped() -- the administrators' list of the rest.
            // Needs is_call_number() and inst_call_repair_log (0234, above).
            '0319_install_call_mapping_once.sql',
            // Sold Through is the DEALER (2026-10-03): stamped on an ownership
            // transfer from a From party the Party Master types DEALER; the
            // Product Database Sold Through follows the latest such transfer;
            // no installation call for a DEALER party (the transfer raises it,
            // OT-PRODUCT-SERIAL); and, once, the Sold Through 0318 cleared put
            // back. Reads parties (masters, earlier) at run time.
            '0328_sold_through_dealer_workflow.sql',
            // A transferred machine carries its NEW owner's Party Master address
            // (D-098, the user, 2026-10-03); redefines 0328's two functions.
            '0329_transferred_machine_carries_new_owner_address.sql',
            // The sale, the contract and the transfer fill the Product Database
            // by product + serial (the user, 2026-10-03); after 0329, whose two
            // functions it extends.
            '0330_registers_fill_product_database.sql',
            // The installing engineer's "Warranty Start Date?" answer decides
            // the Product Database warranty start (the user, 2026-10-03).
            '0331_install_solved_date_starts_warranty.sql',
            // The installation's warranty decision in a table of its own, with
            // a bulk upload for calls from 2018 (the user, 2026-10-03).
            '0332_installation_warranty_starts.sql',
            // D-148: the dealer guard stands aside for a re-load of a call that
            // is already there, party unchanged (0351). Redefines 0328's.
            '0351_dealer_guard_stands_aside_on_reload.sql',
            // A transfer can give the new owner a fresh warranty, worn by the
            // machine (the user, 2026-10-05); redefines 0331's sync_product_machine.
            '0383_transfer_fresh_warranty.sql',
            // The OT number given by the database, the transfer's invoice on
            // the machine, and its files (the user, 2026-10-06); redefines
            // 0383's sync_product_machine.
            '0391_transfer_ot_number_invoice_files.sql',
            // The Product Database's party is always the latest sale entry's or
            // ownership transfer's, enforced by a trigger on products, and every
            // machine re-mapped once (the user, 2026-10-27, VEGA | 31). After
            // 0391, whose sync it now completes without rewriting it.
            '0457_product_party_follows_latest_owner.sql',
            // PM Due (the user, 2026-10-08): the month's PM visits from the
            // Warranty and Contract Registers, visit k on start + k x months x
            // 30 / visits days, only what the raised PM calls have not covered.
            '0401_pm_due.sql',
            // PM Due by the visit (the user, 2026-10-08): GENERATED when the
            // "k / N" PM call exists, MISSED PM otherwise; accessories marked.
            // Replaces 0401's count-based pm_due, so after it.
            '0402_pm_visits_due.sql',
            // Two more rules, each a filter (the user, 2026-10-08): the
            // installation call Solved, the party a CUSTOMER. Recreates 0402's.
            '0403_pm_due_install_and_customer.sql',
            // A machine with no installation call may be created (the user,
            // 2026-10-08); restates 0403's pm_visits_due, so after it.
            '0404_pm_due_no_install_call_allowed.sql',
            // The PM schedule of one Warranty / Contract entry (the user,
            // 2026-10-09), listed and generated from the entry window.
            '0407_pm_schedule.sql',
            // The month's latest PM call by name (0446), so PM Due can say which
            // call a new batch follows. Same rule and right as 0401's time.
            '0446_pm_due_latest_call.sql',
            // The month's next PM call-number sequence (0447), so a call made
            // from PM Due continues <YY>PM<MON><NNNN>-<letter>-<product>-<serial>.
            '0447_pm_due_next_call_seq.sql',
            // A cover is ACTIVE from its start date, not only until its end
            // (the user, 2026-11-19): the saved status (sync_product_machine,
            // from 0391) and machine_cover (0036). After 0391 and 0457.
            '0491_cover_active_means_started.sql',
            // Old Installation Details used for Warranty Start Date: the
            // uploaded AppSheet installations in a table of their own, apart
            // from RITHI's (the user, 2026-12-10); redefines 0332's
            // machine_install_warranty_start to read both.
            '0530_old_installation_details.sql',
            // Every heading of the Ownership Transfer export a column of its
            // own (the user, 2026-12-10); the warranty ones apart from 0383's
            // fresh warranty.
            '0531_ownership_transfer_export_columns.sql',
            '0534_transfer_warranty_backfill.sql',
            '0535_old_installation_upload_speed.sql',
            '0536_transfer_timestamp_from_file.sql',
            '0540_additional_entry_adds_machine.sql',
            // The owner is the latest warranty sale, contract or transfer (the
            // user, 2026-12-10); redefines 0240's machine_current_party and
            // 0457's machine_owner_details.
            '0544_product_database_owner_as_3.sql',
            // A transfer with no new warranty date carries its own SA's warranty,
            // noted (the user, 2026-12-10); redefines 0531's and 0383's triggers.
            '0547_transfer_takes_its_sa.sql',
            // Tender / scheme columns on a contract, read from the line UID,
            // and appended to contract_details (0559).
            '0559_contract_tender.sql',
            // A PM call counts for a visit only within the cover's period (0560).
            '0560_pm_schedule_within_period.sql'],
  },
  stock_transfer: {
    title: 'Stock Transfer',
    blurb: ['Engineer-to-engineer hand-stock transfers, with the stock balance derived',
            'from what each engineer was dispatched and has consumed.'],
    needs: ['spareTables', 'rbac', 'visibleEngineers'],
    files: ['0020_stock_transfer.sql',
      // The UPDATE policy the register's conflict target needs. Without it the
      // Stock Transfer Register loads once and refuses every re-load at the
      // first repeated transfer number.
      '0123_stock_transfer_update_policy.sql',
      // An optional reason per line, for the printed MTN (2026-10-02).
      // BEFORE the replay tail, which must stay last.
      '0322_stock_transfer_line_reason.sql',
      // LAST: re-asserts `engineer_stock`, `st_read` and the transfer stock
      // guard, all owned by handstock. Without it a replay of this bundle put
      // the SHEET-ERA engineer_stock back, silently.
      '0122_stock_transfer_replay_tail.sql'],
  },
  spare_requests: {
    // Handed round as a NUMBERED consolidated file at the repo root rather
    // than from supabase/apply/. The number is a revision: bump it when
    // handing over a new consolidated SQL, so it never overwrites one that
    // has already been applied somewhere.
    out: 'Spare_1.sql',
    title: 'Spare Requests',
    blurb: [
      'The spare-request workflow end to end: the approval chain (RM → Commercial',
      '→ NSM → Stores), the engineer receipt that closes it, the OR/RowNo',
      'numbering (OR-YYMM-NNNN, restarting each month), and per-SPARE approvals —',
      'the RM decides each line on its own, so one OR can go forward partly approved.',
    ],
    needs: ['spareTables', 'rbac', 'isAdmin', 'approvers'],
    files: [
      '0006_spare_workflow.sql',
      '0009_spare_receipt.sql',
      '0011_spare_intake.sql',
      '0012_spare_auto_approval.sql',
      '0016_spare_line_approvals.sql',
      '0017_spare_or_number_monthly.sql',
      '0018_spare_or_number_padded.sql',
      '0019_spare_or_number_format.sql',
      '0022_spare_line_uid.sql',
      '0025_spare_dropped_stage.sql',
      '0026_spare_approval_data.sql',
      '0027_spare_dispatch.sql',
      '0028_dc_number_is_stock_out.sql',
      '0031_pending_dispatch_live_stage.sql',
      '0032_stores_sees_pending_dispatch.sql',
      '0033_rm_approves_own_team.sql',
      '0040_spare_read_scope.sql',
      '0036_spare_drop.sql',
      // A HANDSTOCK REQUEST GOES TO NSM. LAST in this module: it redefines
      // spare_line_stage (0016/0025) and both stage guards (0012/0016), so
      // replaying this bundle with it anywhere earlier would put the old
      // AMC/OGP-only rule back — no error, and the bundle would report success.
      '0210_handstock_needs_nsm.sql',
      // AND THE THREE RULES 0210 DELETED, PUT BACK. It rebuilt this guard from
      // an OLD revision and kept only RM/Commercial/NSM, losing dispatch,
      // rejection, receipt and the parts rule — so a line could be marked
      // received before it was dispatched, by an engineer who did not raise it.
      // IMMEDIATELY AFTER 0210 and before anything else touches the function.
      '0217_restore_the_line_guard_rules.sql',
      // "NOT APPROVED" IS NOT AN APPROVAL (finding 20): whole-word approval
      // test. AFTER 0210, which owns the previous body of spare_line_stage, so
      // a replay of this bundle alone ends on this one.
      '0256_spare_approval_whole_word.sql',
      // "Cleared for Stores Processing" is a yes too (the user, after 0256
      // went live). AFTER 0256, which owns the previous body.
      '0270_cleared_for_stores_is_approved.sql',
      // WHO DISPATCHED IS STAMPED, NOT SENT. A trigger on spare_dispatches, so
      // the (much-revised) dispatch function is not touched at all.
      '0211_dispatched_by_is_stamped.sql',
      // D-126: once issued, the stock out keeps the name it was booked under --
      // the same trigger made INSERT OR UPDATE (0345). Redefines 0211's function.
      '0345_dispatched_by_kept_after_issue.sql',
      '0084_spare_request_import.sql',
      '0085_spare_request_or_no_key.sql',
      '0116_spare_bulk_approval.sql',
      '0118_spare_bulk_decisions.sql',
      // AFTER 0116 and it must stay there: it re-creates spare_pending_rm to
      // append `complaint`, and a bundle replayed alone has to see 0116's
      // definition first or the column disappears again.
      '0154_rm_queue_request_fields.sql',
      // A request's Complaint and Item Status follow its call -- automatically,
      // and by the register's button / bulk action (0268).
      '0268_spare_request_follows_call.sql',
      // A part RENAME passes the line guard's parts rule, by rename_part's
      // ticket (0310). Redefines 0217's guard with that one condition added.
      '0310_rename_passes_the_line_guard.sql',
      // A tick-box RM approval auto-approves Commercial / NSM by the same rule
      // as the single-spare Approve (0311, D-081). Redefines 0118's function.
      '0311_tick_box_rm_auto_approves.sql',
      // A request on a call with no visit files the visit it implies:
      // Unsolved, "spare not available", Update Visit Work Details = No (0333).
      '0333_spare_request_files_visit.sql',
      // LAST, and it must stay last: it re-asserts `dispatch_spare_lines()` and
      // `sd_read`, which handstock owns, so a replay of Spare_1.sql alone stops
      // reverting them. Guarded, so a fresh apply skips it.
      '0122_spare_requests_replay_tail.sql'],
  },
  product_database_2: {
    title: 'Product Database 2.0',
    blurb: ['One row per MACHINE — model and serial — assembled from the warranty',
            'sale register, the contract register, the additional entries, the',
            'ownership transfer register and the installation call. A VIEW beside',
            '`products` and `machine_cover`, which it does not touch.',
            '',
            'A MODULE OF ITS OWN BECAUSE OF WHERE IT HAS TO RUN, not because it is',
            'big. It reads `imported_ts()` (0215, in `performance`) and',
            '`cover_code()` (0208, in `data_integrity`), and both a SQL-language',
            'function body and a view are resolved AT CREATION — so filed with the',
            'registers it reads it died twice, first on cover_code and then on',
            'imported_ts. Everything it needs exists only after the last module,',
            'so it runs after the last module. `check:replay` found both.',
            '',
            'IT IS MATERIALISED (0220). The plain view TIMED OUT in use: the',
            'screen pages it, so all five registers were re-derived on every',
            'page -- 2,936 ms a page measured under RLS, against a Supabase',
            'statement timeout. It is now a matview plus a thin gating view',
            '(3-6 ms a page), rebuilt by `refresh_product_database_2()`.',
            'IT KEEPS ITSELF ALIVE (0223). The five registers mark it stale on',
            'change -- a STATEMENT-level trigger, so a 12,000-row upload costs',
            'one flag write -- and pg_cron rebuilds every five minutes only if',
            'something moved. The COVER STATUS is not stored at all (0222): it',
            'depends on today, so materialising it froze it at the last',
            'rebuild, and it is computed on every read instead.',
            '',
            'AND IT CARRIES THE 1.0 VIEW TOO (0235). `product_database` gives the',
            'OLD Product Database the same treatment for two columns -- Item',
            'Status worked out warranty-first, Service Engineer always from the',
            'Party Master -- and it is HERE rather than beside `products` for',
            'exactly the reason this module exists: it calls',
            '`contract_cover_code()` (0218, above) and `party_service_engineer()`',
            '(0200, in `masters`), and a view resolves its body AT CREATION.',
            'Filed with the cover registers it died on the first of those, in',
            '`all.sql` as well as on its own -- `check:replay` found it, the',
            'third time that check has caught this exact class.'],
    needs: ['importedTs', 'coverCode', 'partyServiceEngineer'],
    files: ['0218_product_database_v2.sql', '0220_product_database_2_is_materialised.sql',
            '0221_product_database_2_needs_no_gate.sql',
            '0222_status_is_computed_when_read.sql',
            '0223_product_database_2_keeps_itself_alive.sql',
            // AFTER 0218: it calls contract_cover_code(), which that file creates.
            '0235_product_database_computed.sql',
            // AFTER 0235: it replaces that view so the contract and the
            // installation call match the machine's CURRENT owner.
            '0239_attachments_follow_the_owner.sql',
            // A call's Party / Product details refreshed from the masters, cover
            // as on the registration date (0271). Here because it reads
            // machine_key() and contract_cover_code(), which 0218 owns.
            '0271_call_refresh_from_masters.sql',
            // Findings 63-67 (2026-09-30): the rules of this module move to the per-screen
            // and split keys; see 0286 for the parent rule. AFTER 0271, whose gate it widens
            // to every register.
            '0294_product_database_2_rebuild_key.sql',
            // D-127: the stored copy is not readable without signing in. LAST, so a
            // re-run of this bundle (which re-creates the view) closes it again.
            '0337_product_database_2_store_not_public.sql',
            // F-10 (re-scan 2026-11-07): the copy is granted to nobody and read
            // through a gate that answers only a caller with a profile. AFTER
            // 0337, which grants the copy again on a re-run.
            '0465_product_database_2_needs_a_profile.sql',
            // The stored Item Status copied from product_database (0239, above)
            // every night at 00:05 IST (the user, 2026-11-19).
            '0490_product_status_refreshed_daily.sql',
            // A cover is ACTIVE from its start date, not only until its end
            // (the user, 2026-11-19): the Product Database view and 2.0.
            '0492_cover_active_means_started_views.sql',
            // Product Status Check (0506): every call's status against its cover
            // as it stood when the call was registered; the report and the fix.
            '0506_product_status_check.sql',
            // ...the spares requested and consumed on each call, for the
            // financial rule (0507).
            '0507_product_status_spares.sql',
            // Installation calls left out; engineer and call status for the
            // search (0508).
            '0508_product_status_no_installation.sql',
            // A field or PM call takes the Product Database's Item Status when
            // it is saved; Product Status Check judges every call by the
            // Product Database's rule as at registration (0556). Its rule is
            // PL/pgSQL so that product_additional_entries.entry_at (0529, a
            // later module) is read when it runs, not when it is created.
            '0556_call_item_status_from_registers.sql',
            // F-17 (security scan 2026-12-24): a machine's cover is not
            // answered to a login with no profile.
            '0557_cover_as_of_needs_profile.sql',
            // One spelling for a PM call's type, "P M VISIT", on every table
            // with a call_type (0509). Here because it reaches call_history and
            // dccr_history_import, created by later modules.
            '0509_pm_call_type_uniform.sql',
            // Where the Product Database mirror writes, set on Admin Config
            // (0510): one row per destination spreadsheet + tab + Item Names.
            '0510_product_mirror_targets.sql',
            // A PM call's three vigilance answers read NO when blank (0511).
            '0511_pm_vigilance_default_no.sql',
            // A correction note on every machine a one-time fix changed, the
            // Product Database view's last column (0546). Restates 0492's view.
            '0546_product_database_correction_note.sql'],
  },
  product_database_3: {
    title: 'Product Database 3.0',
    blurb: ['One row per MACHINE, arranged the way the AppSheet workbook arranges',
            'it: THE NEWEST RECORD DECIDES. The owner is the newest of the warranty',
            'sale, the contract and the ownership transfer; the warranty is the',
            'newest of the sale, the additional entry, a transfer with a fresh',
            'warranty and the solved installation call -- by Sale Entry Date,',
            'Contract Entry Date, Transfer Date and Visit Entry Date, the later',
            'timestamp winning on one day. Beside `products` and 2.0, which it',
            'does not touch.',
            '',
            'It also stores the AppSheet dates the rule needs as real columns',
            '(transfer_at, the additional entry\'s entry_at and Add?, the',
            'installation\'s visit_entry_at), copied once from what earlier',
            'uploads kept in `extra`.',
            '',
            'A MODULE OF ITS OWN, AFTER product_database_2, because it reads',
            '`machine_key()`, `cover_period_end()` and `contract_cover_code()`,',
            'which 0218 creates there. Stored like 2.0: a matview, marked stale',
            'by the registers, rebuilt every five minutes, read through a gate',
            'that answers only a login with a profile.'],
    needs: ['contractCoverCode', 'installWarrantyStarts', 'oldInstallationDetails'],
    files: ['0529_product_database_3.sql',
            // 3.0 reads the old installation details too (0530).
            '0533_product_database_3_old_installations.sql',
            '0537_product_database_3_stored.sql',
            '0538_product_database_compare.sql',
            '0539_product_database_take_from_v3.sql',
            '0541_machine_records.sql',
            // Group 1 takes the party of its latest record (0542).
            '0542_party_from_latest_record.sql',
            // ...but never from a solved installation (0543).
            '0543_party_not_from_installations.sql',
            // Every machine given its owner by 0544's rule, once, logged (0545).
            '0545_product_database_owner_fix_all.sql',
            '0548_owner_needs_manual_check.sql',
            '0549_pd3_ot_number_when_owner_is_transfer.sql',
            // The rebuild's DELETE gets a WHERE, for pg_safeupdate (0561).
            '0561_pd3_rebuild_safeupdate.sql',
            // Two sales at the same timestamp: the higher SA number (0562).
            '0562_pd3_same_day_sales.sql'],
  },
  feedback_checks: {
    title: 'Feedback Without a Report',
    blurb: ['Reports -> Feedback Without a Report: customer feedback with no visit',
            'reading "Solved - Report Completed" behind it. Feedback is collected',
            'AFTER a visit, so it is evidence the work happened; the completed',
            'report is the record of what was done, and a call carrying one',
            'without the other is a visit that was never written up.',
            '',
            'A MODULE OF ITS OWN BECAUSE OF WHERE IT HAS TO RUN. It reads',
            '`feedback.entry_at`, which 0190 ADDS TO A TABLE THAT HAS EXISTED',
            'SINCE 0001 (data_integrity), and a view is resolved AT CREATION —',
            'so filed with `reports`, where its sibling 0224 lives, it died on a',
            'fresh apply with `column f.entry_at does not exist`. check:replay',
            'found it. It is also two objects, so it is a small file to run',
            'rather than a replay of the whole reports module.'],
    needs: ['feedbackEntryAt', 'callTables', 'reportTables'],
    files: ['0229_feedback_without_report.sql'],
  },
  data_export: {
    title: 'Data Export',
    blurb: ['Administration -> Data Export: the table picker and its CSV download,',
            'and the schedules that mail a chosen set of tables on a chosen day.',
            '',
            'A MODULE OF ITS OWN SO IT IS CHEAP TO RUN. These two migrations were',
            'filed under `call_requests` and the screen went live before they were',
            'applied, so the first person to open it got "Could not find the',
            'function public.exportable_tables" and the only remedy on offer was',
            'replaying a 40-file bundle against a live project -- which is exactly',
            'the thing that has taken locks here before. Two self-contained objects',
            'belong in a file that installs two self-contained objects.',
            '',
            'THERE IS NO DESTINATION IN THE DATABASE. What to export and when are',
            'rows an administrator edits; WHO RECEIVES IT is a secret on the Edge',
            'Function, set with the CLI. The earlier design kept the address in a',
            'settings row and was refused as an exfiltration primitive -- rightly:',
            'it made the nightly copy of the whole customer base redirectable from',
            'a screen.'],
    // is_admin() gates the picker; app_roles takes the module key (guarded, so
    // the file still runs on a database that has not got it yet).
    needs: ['isAdmin'],
    files: ['0227_data_export.sql', '0228_export_schedules.sql',
    // Data Export has two keys, export.tables and export.schedules. Redefines 0227/0228 above.
    '0306_export_keys.sql'],
  },
  device_cache: {
    title: 'Device Cache Status',
    blurb: ['Administration -> Device Cache Status: which phones and laptops hold',
            'the offline machine register and Party Master, how many rows, and',
            'when each was downloaded -- as every device reports it.',
            '',
            'One table the devices write (their own row only, the person stamped',
            'from the session), one report function the screen reads (every',
            'profile, including anybody who has never reported), and the screen',
            'key for admin and Technical Support. A module of its own so it is a',
            'small file to run, not a replay of rbac.'],
    needs: ['profiles', 'rbac'],
    files: ['0249_device_cache_status.sql', '0253_device_cache_complaints.sql',
            // The Part Master too (2026-10-05).
            '0380_device_cache_parts.sql',
            // Devices report their open calls too (0499).
            '0499_device_cache_open_calls.sql'],
  },
  permissions: {
    title: 'Per-screen permission keys: today\'s grants copied across',
    blurb: ['Findings 63, 64 and 67 gave several screens keys of their own',
            '(Installation and PM calls, the Contract Register, Objective, the',
            'Tracker\'s delete, and more). This copies each new key ONCE to',
            'exactly the roles and people holding the key it replaces, so nobody',
            'gains or loses anything the day it ships, and records that it did so',
            'a re-run never hands back a key an administrator has since removed.',
            'It also takes off the two ticks that did nothing (finding 66).',
            '',
            'LATE IN THE ORDER so every earlier module has granted its keys first.',
            '_status.sql row 225 says whether it has run.'],
    needs: [],
    files: ['0298_permission_grants_copied.sql'],
  },
  sys_columns: {
    title: 'System columns on every table',
    blurb: ['sys_id, sys_created_by, sys_created_on, sys_updated_by and',
            'sys_updated_on on every table except the number counters, written',
            'by the DATABASE on every insert and update, and never by the app.',
            'They overlap no existing field: created_at, created_by and the rest',
            'keep their business meaning (on a call, created_by is the Hotline',
            'desk). Rows already there are filled ONCE from same-meaning fields',
            '-- created_at, the author column, updated_at, updated_by -- without',
            'firing a single trigger, and left blank where nothing was recorded.',
            '',
            'LAST IN THE ORDER, AND THAT IS THE POINT: it attaches itself to',
            'every table that exists when it runs. A table added later is',
            'covered by running this bundle again; _status.sql row 187 names any',
            'table still without it.'],
    needs: ['profiles'],
    // 0245 is a GUARDED MIRROR (check:bundles MIRRORS): the views written
    // `select t.*` rebuilt so they carry the new columns, each its owner's
    // definition word for word. LAST in the module, or 0244 would run after it.
    // 0460: the indexes a device's copy asks "anything changed?" with -- on
    // sys_updated_on, which 0244 creates, so after it and before the tail.
    files: ['0244_sys_columns.sql', '0460_device_copy_sees_server_changes.sql', '0498_call_copy_sees_server_changes.sql', '0245_sys_columns_view_tail.sql'],
  },
  lockdown: {
    title: 'What the public key can reach',
    blurb: ['Row-level security ON for the Party Key counter, and EXECUTE withdrawn',
            'from the API roles on the owner-rights functions the app never calls:',
            'raise_ffr(), the register-wide maintenance functions and every',
            'numbered-series generator. Each is reached from inside the database by',
            'a definer trigger or function, so it keeps working there. The three the',
            'app does call keep signed-in access and lose only the not-signed-in',
            'role. Findings 49-52 of the table review, 2026-09-26.',
            '',
            'LAST IN THE ORDER so every function it names exists when it runs; each',
            'is guarded, so it is harmless on a project behind on other modules.',
            '_status.sql rows 188 and 189 say whether it holds.'],
    needs: [],
    files: ['0248_lock_down_internal_functions.sql',
            // D-134: three more helpers the public key could run.
            '0338_helpers_not_public.sql',
            // The security scan's lockdown (0462): spare_request_rollup off
            // every API role, the dispatch and receipt actions off anon.
            '0462_security_scan_lockdown.sql',
            // F-12 (re-scan 2026-11-07): the FFR number off the API roles.
            '0467_ffr_number_not_public.sql',
            // Security scan 2026-12-24 (F-14, F-17): three internal functions
            // off the API roles.
            '0557_security_rescan_lockdown.sql',
            // No profile, no rows (0464, F-02): a restrictive policy on every
            // table with row-level security. LAST, to reach every table.
            '0464_no_profile_no_rows.sql',
            // Drive folders on the document pages (0512). AFTER 0464 because
            // its read policy is has_a_profile() itself, which 0464 creates --
            // so it needs none of 0464's restrictive policy, and gets none.
            '0512_drive_shelves.sql',
            // ...and the Maintenance Manual / Technical Note files into the
            // Service Manual and Technical Note lists (0513), after 0512 whose
            // replace_drive_items() it redefines.
            '0513_drive_files_into_document_lists.sql',
            // ...and the QMS folder into the QMS Documents list (0517).
            '0517_qms_files_into_list.sql',
            // Export templates (0518): read policy is has_a_profile() (0464).
            '0518_export_templates.sql',
            // The QMS files already copied, listed once (0519).
            '0519_qms_list_catch_up.sql',
            // QMS documents need no mapping (0520).
            '0520_qms_needs_no_mapping.sql',
            // A file gone from Drive leaves the list (0522).
            '0522_drive_gone_files_removed.sql',
            // Every FFR as a PDF in Drive (0523): read policy is has_a_profile() (0464).
            '0523_ffr_pdfs.sql',
            // A call taken out of every register into excluded_calls /
            // excluded_call_rows, by exclude_call() -- owner only (0528).
            '0528_excluded_calls.sql',
            // ...and moves the old installation details too (0530).
            '0532_exclude_call_old_installations.sql'],
  },
};

// Read queries for the objects above, kept with them so whoever applies the
// module also has the queries to check it. Commented out: pasting the file
// applies the module and nothing else.
function cookbook() {
  const bar = '='.repeat(75);
  return [
    `-- ${bar}`,
    `-- Reading a stock level back. Uncomment one and run it on its own.`,
    `-- ${bar}`,
    `--`,
    `-- 1. What is the field holding right now?`,
    `-- select engineer, part_code, part, stock_out, consumed,`,
    `--        transferred_in, transferred_out, on_hand`,
    `--   from public.handstock_balance`,
    `--  where on_hand > 0`,
    `--  order by engineer, part_code;`,
    `--`,
    `-- 2. One engineer's stock — what the report form's consumption picker offers`,
    `--    and what Stock Transfer will let them hand over.`,
    `-- select part, on_hand from public.handstock_balance`,
    `--  where engineer_key = lower(btrim('Engineer Name')) and on_hand > 0`,
    `--  order by part_code;`,
    `--`,
    `-- 3. Where a disputed level came from: every movement behind one line.`,
    `-- select moved_at, movement, qty, ref, ref_type, ucn, party_name, remarks`,
    `--   from public.handstock_movements`,
    `--  where engineer_key = lower(btrim('Engineer Name')) and part_code = 'SP-100'`,
    `--  order by moved_at desc;`,
    `--`,
    `-- 4. Short lines — consumed or handed on more than Stores ever issued.`,
    `-- select engineer, part_code, stock_out, consumed, transferred_out, on_hand`,
    `--   from public.handstock_balance where on_hand < 0 order by on_hand;`,
    `--`,
    `-- 5. Transfers, newest first (0020_stock_transfer.sql's tables).`,
    `-- select t.uid, t.transfer_date, t.from_engineer, t.to_engineer,`,
    `--        l.row_no, l.part, l.qty, t.remarks`,
    `--   from public.stock_transfer_lines l`,
    `--   join public.stock_transfers t on t.uid = l.transfer_uid`,
    `--  order by t.transfer_date desc, t.uid, l.row_no;`,
    `--`,
    `-- 6. Spares dispatched to an engineer and never consumed or handed on`,
    `--    (a spare sitting in a car long after the call closed).`,
    `-- select engineer, part_code, part, stock_out, on_hand, last_in`,
    `--   from public.handstock_balance`,
    `--  where on_hand > 0 and last_in < now() - interval '30 days'`,
    `--  order by last_in;`,
    `--`,
    `-- 7. Do the register and the transfer screen agree? (they read one view now)`,
    `-- select b.engineer_key, b.part_code, b.on_hand, e.qty`,
    `--   from public.handstock_balance b`,
    `--   join public.engineer_stock e on e.engineer = b.engineer_key and e.part = b.part`,
    `--  where b.on_hand <> e.qty;   -- expect no rows`,
    ``,
  ].join('\n');
}

function preflight(needs) {
  const checks = needs.map((k) => {
    const [test, what, from] = NEEDS[k];
    return `  if ${test} is null then\n    missing := array_append(missing, '${what} — ${from}');\n  end if;`;
  }).join('\n');
  return `-- Stop with a readable list rather than a cryptic error partway through.
do $$
declare missing text[] := '{}';
begin
${checks}
  if array_length(missing, 1) is not null then
    raise exception E'Apply these first, then re-run this bundle:\\n  - %',
      array_to_string(missing, E'\\n  - ');
  end if;
end $$;
`;
}

// A bundle that must not run against a database already past it. Only `base`
// has one, and only because mirroring its 29 later-narrowed objects into it
// would be worse than saying no.
function refusal(r) {
  if (!r) return '';
  return `-- Refuse to run where this bundle would LOSE ground.
do $$
begin
  if ${r.test} then
    raise exception '%', $refuse$${r.message}$refuse$;
  end if;
end $$;
`;
}

function build(name) {
  const m = MODULES[name];
  if (!m) throw new Error(`Unknown module "${name}". Known: ${Object.keys(MODULES).join(', ')}`);
  const bar = '='.repeat(75);
  const parts = [
    `-- ${bar}`,
    `-- RITHI CRM — ${m.title}: apply bundle`,
    `--`,
    ...m.blurb.map((l) => `-- ${l}`),
    `--`,
    `-- GENERATED by scripts/build-apply-bundles.mjs — do not edit by hand.`,
    `-- Edit the migrations below and re-run the generator.`,
    `--`,
    `-- Carries, in order:`,
    ...m.files.map((f) => `--   ${f}`),
    `--`,
    `-- Paste into the Supabase SQL Editor and Run. Safe to run more than once.`,
    `-- ${bar}`,
    ``,
    preflight(m.needs) + refusal(m.refuse),
    ``,
    `begin;`,
    ``,
  ];
  for (const f of m.files) {
    parts.push(`-- ${'-'.repeat(72)}`, `-- ${f}`, `-- ${'-'.repeat(72)}`, ``);
    parts.push(readFileSync(join(MIGRATIONS, f), 'utf8').trimEnd(), ``);
  }
  parts.push(`commit;`, ``);
  if (m.tail) parts.push(m.tail());
  const out = m.out ? join(__dir, '..', m.out) : join(OUT, `${name}.sql`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, parts.join('\n'));
  return out;
}

// A single ordered file: every module above, in dependency order, for a project
// that is behind on several. Generated from the same lists, so it cannot drift
// from the per-module bundles.
// Dependency order: base, then the shared foundations, then the modules.
const ALL_ORDER = ['base', 'user_directory', 'rbac', 'audit', 'tracker', 'indoor', 'recycling', 'masters', 'documents', 'training', 'call_requests', 'daily_review', 'reports', 'spare_requests', 'stock_transfer', 'handstock', 'sales_contracts', 'sla', 'knowledge_base', 'notifications', 'validation', 'objective', 'data_integrity', 'performance', 'product_database_2', 'product_database_3', 'feedback_checks', 'data_export', 'device_cache', 'permissions', 'sys_columns', 'lockdown'];

MODULES.all = {
  title: 'Everything, in dependency order',
  blurb: ['Every module below, in dependency order — enough to bring an empty',
          'database, or one behind on several modules, fully up to date.',
          '',
          'Prefer a per-module bundle when you only need that one module.'],
  needs: [],
  files: ALL_ORDER.flatMap((m) => MODULES[m].files),
};

// Every migration must belong to exactly one module, or `all` silently stops
// meaning all — which is how 0002 and 0008_calls_creator_read went unbundled.
{
  const onDisk = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
  // Every module, not just the ordered ones — a module missing from ALL_ORDER
  // used to be invisible here as well as absent from all.sql.
  const modules = Object.keys(MODULES).filter((m) => m !== 'all');
  const unordered = modules.filter((m) => !ALL_ORDER.includes(m));
  const inBundles = modules.flatMap((m) => MODULES[m].files);
  const missing = onDisk.filter((f) => !inBundles.includes(f));
  const unknown = inBundles.filter((f) => !onDisk.includes(f));
  const dupes = inBundles.filter((f, i) => inBundles.indexOf(f) !== i);
  const problems = [
    ...unordered.map((m) => `module "${m}" is missing from ALL_ORDER, so all.sql would omit it`),
    ...missing.map((f) => `${f} is in no module`),
    ...unknown.map((f) => `${f} is bundled but not on disk`),
    ...dupes.map((f) => `${f} is in more than one module`),
  ];
  if (problems.length) {
    console.error('Migration coverage problems:\n  - ' + problems.join('\n  - '));
    process.exit(1);
  }
}

const want = process.argv.slice(2);
const names = want.length ? want : Object.keys(MODULES);
for (const n of names) console.log(`wrote ${build(n).replace(/.*\/RITHI_CRM\//, '')}`);
