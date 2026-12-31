# RITHI CRM — database schema

**GENERATED — do not hand-edit.** Produced by `scripts/schema-doc.mjs` from a
database built out of `supabase/migrations/`. Re-run it after any migration:

```bash
node scripts/schema-doc.mjs "-h /tmp/pg -p 55432 -U postgres -d schema" > docs/DATABASE_SCHEMA.md
```

It is generated rather than written because a schema document that is WRONG is
worse than none — somebody plans around it. Reading 156 migration files to
describe a default is the method that has produced wrong answers in this
project before.

**153 tables · 55 views · 4650 columns · 297 policies · 71 foreign keys.**

## How to read this

**Allowed values** come from three places and they are enforced very differently:

| Source | Shown as | Enforcement |
| --- | --- | --- |
| `CHECK` constraint | the value list | **The database refuses anything else.** |
| Master value list | `master: <key>` | **Maintained, not enforced** — a person keeps the list, and the column will still accept anything written to it directly. |
| Foreign key | `→ table(col)` | It must exist in the other table. |

**Permissions** are the row-level security policies, verbatim. That is the honest
answer to "who can do what": the app's buttons are a suggestion, the policy is the
rule — and a table with RLS on and **no** policy for a command denies everyone.

---

## Contents

- [app_roles](#app-roles)
- [app_settings](#app-settings)
- [app_super_admins](#app-super-admins)
- [audit_log](#audit-log)
- [audit_mode_changes](#audit-mode-changes)
- [auto_review_changes](#auto-review-changes)
- [call_history_pre_split](#call-history-pre-split)
- [call_history_undated](#call-history-undated)
- [call_history_y2015](#call-history-y2015)
- [call_history_y2016](#call-history-y2016)
- [call_history_y2017](#call-history-y2017)
- [call_history_y2018](#call-history-y2018)
- [call_history_y2019](#call-history-y2019)
- [call_history_y2020](#call-history-y2020)
- [call_history_y2021](#call-history-y2021)
- [call_history_y2022](#call-history-y2022)
- [call_history_y2023](#call-history-y2023)
- [call_history_y2024](#call-history-y2024)
- [call_history_y2025](#call-history-y2025)
- [call_history_y2026](#call-history-y2026)
- [call_history_y2027](#call-history-y2027)
- [call_history_y2028](#call-history-y2028)
- [call_history_y2029](#call-history-y2029)
- [call_history_y2030](#call-history-y2030)
- [call_number_seq](#call-number-seq)
- [call_report_reviews](#call-report-reviews)
- [call_requests](#call-requests)
- [call_reviews](#call-reviews)
- [call_vigilance_changes](#call-vigilance-changes)
- [complaint_suggestions](#complaint-suggestions)
- [contract_entries](#contract-entries)
- [contract_items](#contract-items)
- [dccr_audit_hidden](#dccr-audit-hidden)
- [dccr_call_history](#dccr-call-history)
- [dccr_history_import](#dccr-history-import)
- [device_cache_status](#device-cache-status)
- [documents](#documents)
- [drive_items](#drive-items)
- [drive_shelves](#drive-shelves)
- [employee_requests](#employee-requests)
- [engineer_rename_ticket](#engineer-rename-ticket)
- [excluded_call_rows](#excluded-call-rows)
- [excluded_calls](#excluded-calls)
- [export_runs](#export-runs)
- [export_schedules](#export-schedules)
- [export_templates](#export-templates)
- [feedback](#feedback)
- [ffr_counters](#ffr-counters)
- [ffr_history](#ffr-history)
- [ffr_pdfs](#ffr-pdfs)
- [ffr_sheet_updates](#ffr-sheet-updates)
- [field_calls](#field-calls)
- [field_failure_reports](#field-failure-reports)
- [handstock_adjustments](#handstock-adjustments)
- [handstock_opening](#handstock-opening)
- [handstock_period](#handstock-period)
- [handstock_reconciliations](#handstock-reconciliations)
- [harness](#harness)
- [help_screenshots](#help-screenshots)
- [indoor_dc_counters](#indoor-dc-counters)
- [indoor_dc_lines](#indoor-dc-lines)
- [indoor_dc_release_tickets](#indoor-dc-release-tickets)
- [indoor_dcs](#indoor-dcs)
- [indoor_job_accessories](#indoor-job-accessories)
- [indoor_job_checks](#indoor-job-checks)
- [indoor_job_counters](#indoor-job-counters)
- [indoor_job_parts](#indoor-job-parts)
- [indoor_jobs](#indoor-jobs)
- [indoor_pdt](#indoor-pdt)
- [inst_call_repair_log](#inst-call-repair-log)
- [installation_calls](#installation-calls)
- [installation_warranty_starts](#installation-warranty-starts)
- [kb_articles](#kb-articles)
- [master_lists](#master-lists)
- [masters](#masters)
- [material_return_counters](#material-return-counters)
- [material_returns](#material-returns)
- [notifications](#notifications)
- [objective_cutoffs](#objective-cutoffs)
- [objective_settings](#objective-settings)
- [old_installation_details](#old-installation-details)
- [one_time_data_fixes](#one-time-data-fixes)
- [one_time_fixes_done](#one-time-fixes-done)
- [ownership_transfers](#ownership-transfers)
- [part_rename_ticket](#part-rename-ticket)
- [parties](#parties)
- [parts](#parts)
- [party_key_seq](#party-key-seq)
- [password_resets](#password-resets)
- [pdqc_records](#pdqc-records)
- [pending_registrations](#pending-registrations)
- [perm_parents](#perm-parents)
- [permission_copies_done](#permission-copies-done)
- [pm_calls](#pm-calls)
- [product_accessories](#product-accessories)
- [product_additional_entries](#product-additional-entries)
- [product_database_fixes](#product-database-fixes)
- [product_database_v2_state](#product-database-v2-state)
- [product_database_v3_rows](#product-database-v3-rows)
- [product_database_v3_state](#product-database-v3-state)
- [product_master](#product-master)
- [product_mirror_targets](#product-mirror-targets)
- [products](#products)
- [products_install_start_backup](#products-install-start-backup)
- [products_new_owner_address_backup](#products-new-owner-address-backup)
- [products_party_remap_backup](#products-party-remap-backup)
- [products_resync_backup](#products-resync-backup)
- [profiles](#profiles)
- [quality_objectives](#quality-objectives)
- [record_audit](#record-audit)
- [recycle_consumption](#recycle-consumption)
- [recycle_issues](#recycle-issues)
- [recycle_mrs](#recycle-mrs)
- [recycle_mrs_lines](#recycle-mrs-lines)
- [recycle_other_costs](#recycle-other-costs)
- [recycle_requests](#recycle-requests)
- [reports](#reports)
- [req_visit_table](#req-visit-table)
- [role_table_views](#role-table-views)
- [sale_entries](#sale-entries)
- [sale_items](#sale-items)
- [sale_items_inherit_backup](#sale-items-inherit-backup)
- [sale_party_refresh_backup](#sale-party-refresh-backup)
- [saved_charts](#saved-charts)
- [sla_rules](#sla-rules)
- [spare_consumption](#spare-consumption)
- [spare_consumption_history](#spare-consumption-history)
- [spare_dispatch_counters](#spare-dispatch-counters)
- [spare_dispatch_lines](#spare-dispatch-lines)
- [spare_dispatches](#spare-dispatches)
- [spare_issue_history](#spare-issue-history)
- [spare_or_counters](#spare-or-counters)
- [spare_request_engineer_log](#spare-request-engineer-log)
- [spare_request_lines](#spare-request-lines)
- [spare_requests](#spare-requests)
- [stock_record_files](#stock-record-files)
- [stock_transfer_counters](#stock-transfer-counters)
- [stock_transfer_lines](#stock-transfer-lines)
- [stock_transfers](#stock-transfers)
- [tracker_items](#tracker-items)
- [training_assignments](#training-assignments)
- [training_attendance](#training-attendance)
- [training_content_by_designation](#training-content-by-designation)
- [training_requests](#training-requests)
- [training_sessions](#training-sessions)
- [ucn_counters](#ucn-counters)
- [user_directory](#user-directory)
- [user_profile](#user-profile)
- [user_rr](#user-rr)
- [user_signatures](#user-signatures)
- [validation_results](#validation-results)
- [visit_date_reads](#visit-date-reads)
- [visit_report_crops](#visit-report-crops)

Views are listed [after the tables](#views).

---

## app_roles

**Primary key:** `role` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `role` | text | **no** |  |  |
| 2 | `label` | text | yes | `''::text` |  |
| 3 | `permissions` | jsonb | **no** | `'[]'::jsonb` |  |
| 4 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 5 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 6 | `sys_created_by` | uuid | yes |  |  |
| 7 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 8 | `sys_updated_by` | uuid | yes |  |  |
| 9 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(app_roles_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `ar_write` | `has_perm('rbac.manage'::text)` | `has_perm('rbac.manage'::text)` |
| SELECT | `ar_read` | `(auth.role() = 'authenticated'::text)` | — |

---

## app_settings

**Primary key:** `key` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `key` | text | **no** |  |  |
| 2 | `value` | text | **no** |  |  |
| 3 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 4 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 5 | `sys_created_by` | uuid | yes |  |  |
| 6 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 7 | `sys_updated_by` | uuid | yes |  |  |
| 8 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(app_settings_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `app_settings_write` | `(is_admin() OR has_perm('config.manage'::text))` | `(is_admin() OR has_perm('config.manage'::text))` |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| SELECT | `app_settings_read` | `(auth.role() = 'authenticated'::text)` | — |

---

## app_super_admins

**Primary key:** `email` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `email` | text | **no** |  |  |
| 2 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 3 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 4 | `sys_created_by` | uuid | yes |  |  |
| 5 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 6 | `sys_updated_by` | uuid | yes |  |  |
| 7 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(app_super_admins_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `asa_read` | `is_admin()` | — |

---

## audit_log

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `at` | timestamp with time zone | **no** | `now()` |  |
| 3 | `user_id` | uuid | yes |  |  |
| 4 | `email` | text | yes | `''::text` |  |
| 5 | `actor` | text | yes | `''::text` |  |
| 6 | `role` | text | yes | `''::text` |  |
| 7 | `action` | text | **no** |  |  |
| 8 | `target` | text | yes | `''::text` |  |
| 9 | `status` | text | yes | `'ok'::text` |  |
| 10 | `error` | text | yes | `''::text` |  |
| 11 | `duration_ms` | integer | yes |  |  |
| 12 | `meta` | jsonb | **no** | `'{}'::jsonb` |  |
| 13 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 14 | `sys_created_by` | uuid | yes |  |  |
| 15 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 16 | `sys_updated_by` | uuid | yes |  |  |
| 17 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(audit_log_sys_id_key)_

**Triggers:** `audit_biu` → `audit_before_insert()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `audit_insert` | — | `((auth.role() = 'authenticated'::text) OR (action = ANY (ARRAY['login'::text, 'login_failed'::text])))` |
| SELECT | `audit_read` | `(( SELECT is_admin() AS is_admin) OR ( SELECT has_perm('audit.view'::text) AS has_perm))` | — |

---

## audit_mode_changes

> Every change of Audit Mode: on/off, why, who, when. Written only by set_audit_mode(); never purged, never editable through the API.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('audit_mode_changes_id_seq'::regclass)` |  |
| 2 | `at` | timestamp with time zone | **no** | `now()` |  |
| 3 | `turned_on` | boolean | **no** |  |  |
| 4 | `reason` | text | **no** |  |  |
| 5 | `changed_by` | uuid | yes |  | → users(id) |
| 6 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 7 | `sys_created_by` | uuid | yes |  |  |
| 8 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 9 | `sys_updated_by` | uuid | yes |  |  |
| 10 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(audit_mode_changes_sys_id_key)_

**References:**

- `changed_by` → **users**(`id`) · on delete no action _(audit_mode_changes_changed_by_fkey)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `amc_read` | `(is_admin() OR has_perm('audit.view'::text) OR has_perm('audit.mode'::text))` | — |

---

## auto_review_changes

> Every time auto review (Review 2) was switched on or off, by whom and when (0269). Written only by set_auto_review().

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `turned_on` | boolean | **no** |  |  |
| 3 | `changed_by` | uuid | yes |  |  |
| 4 | `changed_by_name` | text | **no** | `''::text` |  |
| 5 | `changed_at` | timestamp with time zone | **no** | `now()` |  |
| 6 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 7 | `sys_created_by` | uuid | yes |  |  |
| 8 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 9 | `sys_updated_by` | uuid | yes |  |  |
| 10 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(auto_review_changes_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| SELECT | `arc_read` | `true` | — |

---

## call_history_pre_split

> Calls before RITHI (up to 2025), kept apart from every workflow (0429): one row per UC Number + Call No, as the historical file has them. No visit, review, FFR, notification or Product Database change follows from a row; status and solved date are the file's.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` | The system of record the row came from: e-service, WinMax, Yearly sheet, DCCR register ... (0432). |
| 29 | `record_year` | integer | yes |  | The year of the record: a yearly sheet's year, else the year of the call (0432). |
| 30 | `duplicate` | boolean | **no** | `false` | Flagged when the same UC No. + Call No. arrived from another source or year; the latest year's record is shown, the others are kept in `duplicates`. A flag only -- nothing is acted on (0432). |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` | The other records of the same UC No. + Call No., each whole with its source and year (0432). |
| 32 | `register` | text | yes |  | Field · Installation · PM · Which register the call belongs to: Field, Installation or PM (0451) -- chosen for the file on the upload screen, or read off the row's own Call Type for a Mixed file. The file's Call Type itself is kept as written. |

**Unique:** `ucn, call_no` _(call_history_pre_split_key)_ · `sys_id` _(call_history_sys_id_key)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_year_default` → `call_history_year_default()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `ch_insert` | — | `( SELECT has_perm('bulk.upload'::text) AS has_perm)` |
| SELECT | `ch_read` | `(( SELECT has_perm('calls.view'::text) AS has_perm) AND (( SELECT can_view_all_calls() AS can_view_all_calls) OR (btrim(engineer) = ''::text) OR (lower(btrim(engineer)) IN ( SELECT…` | — |
| UPDATE | `ch_update` | `( SELECT has_perm('bulk.upload'::text) AS has_perm)` | `( SELECT has_perm('bulk.upload'::text) AS has_perm)` |

---

## call_history_undated

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_undated_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_undated_ucn_call_no_record_year_idx ON public.call_history_undated USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_undated_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2015

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2015_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2015_ucn_call_no_record_year_idx ON public.call_history_y2015 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2015_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2016

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2016_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2016_ucn_call_no_record_year_idx ON public.call_history_y2016 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2016_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2017

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2017_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2017_ucn_call_no_record_year_idx ON public.call_history_y2017 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2017_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2018

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2018_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2018_ucn_call_no_record_year_idx ON public.call_history_y2018 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2018_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2019

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2019_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2019_ucn_call_no_record_year_idx ON public.call_history_y2019 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2019_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2020

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2020_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2020_ucn_call_no_record_year_idx ON public.call_history_y2020 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2020_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2021

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2021_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2021_ucn_call_no_record_year_idx ON public.call_history_y2021 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2021_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2022

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2022_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2022_ucn_call_no_record_year_idx ON public.call_history_y2022 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2022_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2023

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2023_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2023_ucn_call_no_record_year_idx ON public.call_history_y2023 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2023_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2024

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2024_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2024_ucn_call_no_record_year_idx ON public.call_history_y2024 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2024_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2025

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2025_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2025_ucn_call_no_record_year_idx ON public.call_history_y2025 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2025_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2026

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2026_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2026_ucn_call_no_record_year_idx ON public.call_history_y2026 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2026_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2027

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2027_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2027_ucn_call_no_record_year_idx ON public.call_history_y2027 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2027_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2028

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2028_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2028_ucn_call_no_record_year_idx ON public.call_history_y2028 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2028_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2029

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2029_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2029_ucn_call_no_record_year_idx ON public.call_history_y2029 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2029_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_history_y2030

**Primary key:** _none_ · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `party_name` | text | **no** | `''::text` |  |
| 7 | `state` | text | **no** | `''::text` |  |
| 8 | `city` | text | **no** | `''::text` |  |
| 9 | `engineer` | text | **no** | `''::text` |  |
| 10 | `item_code` | text | **no** | `''::text` |  |
| 11 | `item_name` | text | **no** | `''::text` |  |
| 12 | `serial` | text | **no** | `''::text` |  |
| 13 | `standard_complaint` | text | **no** | `''::text` |  |
| 14 | `complaint_reported` | text | **no** | `''::text` |  |
| 15 | `item_status` | text | **no** | `''::text` |  |
| 16 | `warranty_start` | date | yes |  |  |
| 17 | `contract_type` | text | **no** | `''::text` |  |
| 18 | `call_status` | text | **no** | `''::text` |  |
| 19 | `solved_at` | timestamp with time zone | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `loaded_by` | uuid | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `source` | text | **no** | `''::text` |  |
| 29 | `record_year` | integer | yes |  |  |
| 30 | `duplicate` | boolean | **no** | `false` |  |
| 31 | `duplicates` | jsonb | **no** | `'[]'::jsonb` |  |
| 32 | `register` | text | yes |  | Field · Installation · PM |
| 33 | `upload_batch` | text | **no** | `''::text` |  |
| 34 | `upload_file` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(call_history_y2030_sys_id_key)_ · `CREATE UNIQUE INDEX call_history_y2030_ucn_call_no_record_year_idx ON public.call_history_y2030 USING btree (ucn, call_no, record_year) NULLS NOT DISTINCT` _(call_history_y2030_ucn_call_no_record_year_idx)_

**Constraints:**

- `call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_history_register` → `call_history_register()` · `call_history_stamp` → `call_history_stamp()` · `call_history_zz_keep_latest` → `call_history_keep_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_number_seq

**Primary key:** `yy` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `yy` | text | **no** |  |  |
| 2 | `last_no` | integer | **no** | `0` |  |

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## call_report_reviews

> Call Review (/call-review): has this solved call's report been reviewed. One row per UCN.

**Primary key:** `ucn` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `ucn` | text | **no** |  |  |
| 2 | `status` | text | **no** | `'Report Reviewed'::text` |  |
| 3 | `remarks` | text | **no** | `''::text` |  |
| 4 | `reviewed_by` | uuid | yes |  |  |
| 5 | `reviewed_by_name` | text | **no** | `''::text` |  |
| 6 | `reviewed_at` | timestamp with time zone | **no** | `now()` |  |
| 7 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 8 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 9 | `sys_created_by` | uuid | yes |  |  |
| 10 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 11 | `sys_updated_by` | uuid | yes |  |  |
| 12 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(call_report_reviews_sys_id_key)_

**Triggers:** `zz_call_report_reviews_stamp` → `call_report_reviews_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `crr_write` | — | `(has_perm('callreview.mark'::text) AND (EXISTS ( SELECT 1    FROM calls c   WHERE (c.ucn = call_report_reviews.ucn))))` |
| SELECT | `crr_read` | `(EXISTS ( SELECT 1    FROM calls c   WHERE (c.ucn = call_report_reviews.ucn)))` | — |
| UPDATE | `crr_update` | `(has_perm('callreview.mark'::text) AND (EXISTS ( SELECT 1    FROM calls c   WHERE (c.ucn = call_report_reviews.ucn))))` | `has_perm('callreview.mark'::text)` |

---

## call_requests

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `reqid` | text | yes |  |  |
| 3 | `unique_key` | text | yes |  |  |
| 4 | `submitted_at` | timestamp with time zone | **no** | `now()` |  |
| 5 | `email` | text | yes | `''::text` |  |
| 6 | `engineer` | text | yes | `''::text` |  |
| 7 | `call_type` | text | yes | `''::text` |  |
| 8 | `party_name` | text | yes | `''::text` |  |
| 9 | `state` | text | yes | `''::text` |  |
| 10 | `city` | text | yes | `''::text` |  |
| 11 | `address` | text | yes | `''::text` |  |
| 12 | `customer_contact_details` | text | yes | `''::text` |  |
| 13 | `customer_contact_number` | text | yes | `''::text` |  |
| 14 | `product` | text | yes | `''::text` |  |
| 15 | `serial_no` | text | yes | `''::text` |  |
| 16 | `standard_complaint` | text | yes | `''::text` | master: complaint (Standard Complaint) |
| 17 | `reported_problem` | text | yes | `''::text` |  |
| 18 | `installation_report` | text | yes | `''::text` |  |
| 19 | `kyc` | text | yes | `''::text` |  |
| 20 | `call_attended` | text | yes | `''::text` |  |
| 21 | `attended_date` | date | yes |  |  |
| 22 | `plan_date` | date | yes |  |  |
| 23 | `additional_comments` | text | yes | `''::text` |  |
| 24 | `ucn` | text | yes | `''::text` |  |
| 25 | `status` | text | yes | `'Pending'::text` |  |
| 26 | `created_by` | uuid | yes |  | → users(id) |
| 27 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 28 | `cancel_reason` | text | yes | `''::text` |  |
| 29 | `cancelled_at` | timestamp with time zone | yes |  |  |
| 30 | `actioned_by` | text | yes | `''::text` |  |
| 31 | `actioned_at` | timestamp with time zone | yes |  |  |
| 32 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 33 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 34 | `sys_created_by` | uuid | yes |  |  |
| 35 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 36 | `sys_updated_by` | uuid | yes |  |  |
| 37 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 38 | `true_key` | text | yes |  | Request Registration v2's own key, RQ2-yymm-nnnn (0475): one per request, issued by the database. Blank on a v1 request. |

**Unique:** `sys_id` _(call_requests_sys_id_key)_ · `unique_key` _(call_requests_unique_key_uidx)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(call_requests_created_by_fkey)_

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `a1_call_requests_v2_only` → `call_requests_v2_only()` · `call_requests_biu` → `call_requests_biu()` · `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `req_visit_file_on_register` → `req_visit_file_on_register()` · `zz_call_request_content_frozen` → `call_request_content_frozen()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `cr_insert` | — | `has_perm('request.create'::text)` |
| SELECT | `cr_read` | `(( SELECT can_view_all_calls() AS can_view_all_calls) OR (created_by = ( SELECT auth.uid() AS uid)) OR (lower(email) = lower(( SELECT auth.email() AS email))) OR (lower(btrim(engin…` | — |
| UPDATE | `cr_update` | `(has_perm('calls.create'::text) OR has_perm('pending.register'::text) OR (created_by = auth.uid()))` | `(has_perm('calls.create'::text) OR has_perm('pending.register'::text) OR (created_by = auth.uid()))` |

---

## call_reviews

**Primary key:** `ucn` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `ucn` | text | **no** |  |  |
| 2 | `call_number` | text | **no** | `''::text` |  |
| 3 | `risk_to_patient` | text | **no** | `''::text` |  |
| 4 | `warranty_failure` | text | **no** | `''::text` |  |
| 5 | `frequent_failure` | text | **no** | `''::text` |  |
| 6 | `review2_at` | date | yes |  |  |
| 7 | `review2_by` | text | **no** | `''::text` |  |
| 8 | `complaint_grouping` | text | **no** | `''::text` | master: dccrgrouping (DCCR Complaint Grouping) |
| 9 | `root_cause_keyword` | text | **no** | `''::text` | master: rootcause (Root Cause Key Word) |
| 10 | `spare_category` | text | **no** | `''::text` |  |
| 11 | `service_observation` | text | **no** | `''::text` |  |
| 12 | `action_taken` | text | **no** | `''::text` |  |
| 13 | `review3_at` | date | yes |  |  |
| 14 | `review3_by` | text | **no** | `''::text` |  |
| 15 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 16 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 17 | `updated_by` | uuid | yes |  | → users(id) |
| 18 | `review2_done` | boolean _(generated)_ | yes |  |  |
| 19 | `review3_done` | boolean _(generated)_ | yes |  |  |
| 20 | `any_potential_effect` | text _(generated)_ | yes |  |  |
| 21 | `review2_by_uid` | uuid | yes |  | → users(id) · WHO completed Review 2, from auth.uid() at the moment it was completed. The text column beside it is the display name; this is the identity. |
| 22 | `review3_by_uid` | uuid | yes |  | → users(id) |
| 23 | `actual_product` | text | **no** | `''::text` | Set in Review 2 where the thing that failed is not the product the call names — an accessory logged against the machine it is fitted to. Empty means the call was right. The call is never rewritten: this is what the review determined, and field_failure_register.live_product_name is the one the counts use. |
| 24 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 25 | `sys_created_by` | uuid | yes |  |  |
| 26 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 27 | `sys_updated_by` | uuid | yes |  |  |
| 28 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 29 | `review2_auto` | boolean | **no** | `false` | Review 2 was answered by the auto review, in the name of the person who switched it on (0269). Set only by the database. |
| 30 | `imported` | boolean | **no** | `false` | Loaded from an old register by an administrator (0269): keeps its own reviewers and dates and raises no FFR. |
| 31 | `imported_updated_by` | text | yes |  |  |
| 32 | `imported_updated_date` | date | yes |  |  |

**Unique:** `sys_id` _(call_reviews_sys_id_key)_

**References:**

- `review2_by_uid` → **users**(`id`) · on delete no action _(call_reviews_review2_by_uid_fkey)_
- `review3_by_uid` → **users**(`id`) · on delete no action _(call_reviews_review3_by_uid_fkey)_
- `updated_by` → **users**(`id`) · on delete no action _(call_reviews_updated_by_fkey)_

**Triggers:** `a_call_review_markers` → `call_review_markers()` · `call_reviews_stamp` → `call_review_stamp()` · `zz_ffr_from_review` → `ffr_from_review()` · `zz_ffr_observation` → `ffr_observation_from_review()` · `zzz_call_review_reviewer` → `call_review_reviewer_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `call_reviews_write` | `(( SELECT has_perm('review.edit'::text) AS has_perm) AND (( SELECT has_perm('bulk.upload'::text) AS has_perm) OR (EXISTS ( SELECT 1    FROM calls c   WHERE (c.ucn = call_reviews.uc…` | `(( SELECT has_perm('review.edit'::text) AS has_perm) AND (( SELECT has_perm('bulk.upload'::text) AS has_perm) OR (EXISTS ( SELECT 1    FROM calls c   WHERE (c.ucn = call_reviews.uc…` |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| SELECT | `call_reviews_read` | `(auth.role() = 'authenticated'::text)` | — |

---

## call_vigilance_changes

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `field` | text | **no** |  |  |
| 4 | `was` | text | **no** | `''::text` |  |
| 5 | `now_is` | text | **no** | `''::text` |  |
| 6 | `changed_by` | uuid | yes |  |  |
| 7 | `changed_at` | timestamp with time zone | **no** | `now()` |  |
| 8 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 9 | `sys_created_by` | uuid | yes |  |  |
| 10 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 11 | `sys_updated_by` | uuid | yes |  |  |
| 12 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(call_vigilance_changes_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `cvc_read` | `(has_perm('calls.view'::text) OR has_perm('review.edit'::text))` | — |

---

## complaint_suggestions

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `asked_at` | timestamp with time zone | **no** | `now()` |  |
| 3 | `asked_by` | uuid | yes |  |  |
| 4 | `asked_by_name` | text | **no** | `''::text` |  |
| 5 | `product` | text | **no** | `''::text` |  |
| 6 | `reported` | text | **no** | `''::text` |  |
| 7 | `suggested` | jsonb | **no** | `'[]'::jsonb` |  |
| 8 | `accepted` | text | **no** | `''::text` |  |
| 9 | `accepted_rank` | integer | yes |  |  |
| 10 | `ucn` | text | **no** | `''::text` |  |
| 11 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 12 | `sys_created_by` | uuid | yes |  |  |
| 13 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 14 | `sys_updated_by` | uuid | yes |  |  |
| 15 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(complaint_suggestions_sys_id_key)_

**Triggers:** `complaint_suggestions_bi` → `complaint_suggestions_bi()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `cs_insert` | — | `(auth.role() = 'authenticated'::text)` |
| SELECT | `cs_read` | `(( SELECT is_admin() AS is_admin) OR ( SELECT has_perm('audit.view'::text) AS has_perm))` | — |

---

## contract_entries

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `mc_number` | text | **no** |  |  |
| 3 | `entry_at` | timestamp with time zone | yes |  |  |
| 4 | `party_name` | text | yes | `''::text` |  |
| 5 | `payment_schedule` | text | yes | `''::text` |  |
| 6 | `bill_generate_at` | text | yes | `''::text` |  |
| 7 | `contract_type` | text | yes | `''::text` |  |
| 8 | `contract_start` | date | yes |  |  |
| 9 | `contract_end` | date | yes |  |  |
| 10 | `contract_years` | numeric | yes |  |  |
| 11 | `contract_months` | integer | yes |  |  |
| 12 | `pm_visits_total` | integer | yes |  |  |
| 13 | `status` | text | yes | `''::text` |  |
| 14 | `prev_mc_number` | text | yes | `''::text` |  |
| 15 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 16 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 17 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 18 | `created_by` | uuid | yes | `auth.uid()` | → users(id) |
| 19 | `tender_scheme` | text | yes |  | Tender / scheme code (e.g. TNMSC). Read from the line UID B-<SCHEME>-<Product>\|<Serial> where it reads back exactly (0559); typed otherwise. |
| 20 | `tender_name` | text | yes |  | The tender's name (e.g. CV1K for the TNMSC contracts, the user 2026-12-29). Per contract, carried and editable on renewal. |
| 21 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 22 | `sys_created_by` | uuid | yes |  |  |
| 23 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 24 | `sys_updated_by` | uuid | yes |  |  |
| 25 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `mc_number` _(contract_entries_mc_number_key)_ · `mc_number` _(contract_entries_mc_number_key)_ · `sys_id` _(contract_entries_sys_id_key)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(contract_entries_created_by_fkey)_

**Referenced by:** `contract_items.mc_number`

**Triggers:** `contract_entries_sync_cover` → `cover_header_sync()` · `contract_entries_touch` → `touch_updated_at()` · `zz_pdv2_stale` → `pdv2_mark_stale()` · `zz_pdv3_sync_d` → `pd3_on_change()` · `zz_pdv3_sync_i` → `pd3_on_change()` · `zz_pdv3_sync_u` → `pd3_on_change()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `contract_entries_delete` | `( SELECT has_perm('contract.edit.delete'::text) AS has_perm)` | — |
| INSERT | `contract_entries_insert` | — | `( SELECT has_perm('contract.edit.entries'::text) AS has_perm)` |
| SELECT | `contract_entries_read` | `(( SELECT has_perm('masters.view'::text) AS has_perm) OR ( SELECT has_perm('contract.edit.entries'::text) AS has_perm) OR ( SELECT is_admin() AS is_admin))` | — |
| UPDATE | `contract_entries_update` | `( SELECT has_perm('contract.edit.entries'::text) AS has_perm)` | `( SELECT has_perm('contract.edit.entries'::text) AS has_perm)` |

---

## contract_items

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `uid` | text | **no** |  |  |
| 3 | `mc_number` | text | **no** |  | → contract_entries(mc_number) |
| 4 | `priority` | integer | yes | `2` |  |
| 5 | `product_code` | text | yes | `''::text` |  |
| 6 | `product_name` | text | yes | `''::text` |  |
| 7 | `serial_number` | text | yes | `''::text` |  |
| 8 | `entry_at` | timestamp with time zone | yes |  |  |
| 9 | `party_name` | text | yes |  |  |
| 10 | `payment_schedule` | text | yes |  |  |
| 11 | `bill_generate_at` | text | yes |  |  |
| 12 | `contract_type` | text | yes |  |  |
| 13 | `contract_start` | date | yes |  |  |
| 14 | `contract_end` | date | yes |  |  |
| 15 | `contract_years` | numeric | yes |  |  |
| 16 | `contract_months` | integer | yes |  |  |
| 17 | `pm_visits_total` | integer | yes |  |  |
| 18 | `status` | text | yes |  |  |
| 19 | `rate` | numeric | yes |  |  |
| 20 | `item_tax_amount` | numeric | yes |  |  |
| 21 | `total_after_tax` | numeric | yes |  |  |
| 22 | `present_item_status` | text | yes | `''::text` |  |
| 23 | `last_contract_number` | text | yes | `''::text` |  |
| 24 | `last_contract_end` | date | yes |  |  |
| 25 | `sa_number` | text | yes | `''::text` |  |
| 26 | `sa_end_date` | date | yes |  |  |
| 27 | `added_by` | text | yes | `''::text` |  |
| 28 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 29 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 30 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 31 | `created_by` | uuid | yes | `auth.uid()` | → users(id) |
| 32 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 33 | `sys_created_by` | uuid | yes |  |  |
| 34 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 35 | `sys_updated_by` | uuid | yes |  |  |
| 36 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `uid` _(contract_items_uid_key)_ · `sys_id` _(contract_items_sys_id_key)_ · `uid` _(contract_items_uid_key)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(contract_items_created_by_fkey)_
- `mc_number` → **contract_entries**(`mc_number`) · on delete cascade _(contract_items_mc_number_fkey)_

**Triggers:** `contract_items_cover_code` → `present_cover_code_stamp()` · `contract_items_defaults` → `contract_items_defaults()` · `contract_items_stub_header` → `contract_items_stub_header()` · `contract_items_sync_cover` → `cover_item_sync()` · `contract_items_tender_scheme` → `contract_items_tender_scheme()` · `zz_pdv2_stale` → `pdv2_mark_stale()` · `zz_pdv3_sync_d` → `pd3_on_change()` · `zz_pdv3_sync_i` → `pd3_on_change()` · `zz_pdv3_sync_u` → `pd3_on_change()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `contract_items_delete` | `( SELECT has_perm('contract.edit.entries'::text) AS has_perm)` | — |
| INSERT | `contract_items_insert` | — | `( SELECT has_perm('contract.edit.entries'::text) AS has_perm)` |
| SELECT | `contract_items_read` | `(( SELECT has_perm('masters.view'::text) AS has_perm) OR ( SELECT has_perm('contract.edit.entries'::text) AS has_perm) OR ( SELECT is_admin() AS is_admin))` | — |
| UPDATE | `contract_items_update` | `( SELECT has_perm('contract.edit.entries'::text) AS has_perm)` | `( SELECT has_perm('contract.edit.entries'::text) AS has_perm)` |

---

## dccr_audit_hidden

**Primary key:** `ucn` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `ucn` | text | **no** |  |  |
| 2 | `hidden_by` | uuid | yes | `auth.uid()` |  |
| 3 | `hidden_at` | timestamp with time zone | **no** | `now()` |  |
| 4 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 5 | `sys_created_by` | uuid | yes |  |  |
| 6 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 7 | `sys_updated_by` | uuid | yes |  |  |
| 8 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(dccr_audit_hidden_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `dccr_audit_hidden_read` | `((NOT ( SELECT audit_mode() AS audit_mode)) AND ( SELECT has_perm('review.audit_hide'::text) AS has_perm))` | — |

---

## dccr_call_history

> The old DCCR register's calls (0496), apart from Call History: one row per UC No. + Call No., as the DCCR register has them, filed by the DCCR Register -- historical upload (dccr_history_apply). Nothing is created from a row; the Recent Failure Rate reads it through its imported review.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('dccr_call_history_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_no` | text | **no** | `''::text` |  |
| 4 | `call_at` | timestamp with time zone | yes |  |  |
| 5 | `call_type` | text | **no** | `''::text` |  |
| 6 | `register` | text | yes |  | Field · Installation · PM |
| 7 | `party_name` | text | **no** | `''::text` |  |
| 8 | `state` | text | **no** | `''::text` |  |
| 9 | `city` | text | **no** | `''::text` |  |
| 10 | `engineer` | text | **no** | `''::text` |  |
| 11 | `item_code` | text | **no** | `''::text` |  |
| 12 | `item_name` | text | **no** | `''::text` |  |
| 13 | `serial` | text | **no** | `''::text` |  |
| 14 | `standard_complaint` | text | **no** | `''::text` |  |
| 15 | `complaint_reported` | text | **no** | `''::text` |  |
| 16 | `item_status` | text | **no** | `''::text` |  |
| 17 | `warranty_start` | date | yes |  |  |
| 18 | `contract_type` | text | **no** | `''::text` |  |
| 19 | `call_status` | text | **no** | `''::text` |  |
| 20 | `solved_at` | timestamp with time zone | yes |  |  |
| 21 | `record_year` | integer | yes |  |  |
| 22 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 23 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 24 | `loaded_by` | uuid | yes |  |  |
| 25 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 26 | `sys_created_by` | uuid | yes |  |  |
| 27 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 28 | `sys_updated_by` | uuid | yes |  |  |
| 29 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `ucn, call_no` _(dccr_call_history_key)_ · `sys_id` _(dccr_call_history_sys_id_key)_

**Constraints:**

- `dccr_call_history_ucn_check` — `CHECK ((btrim(ucn) <> ''::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `dccr_call_history_stamp` → `dccr_call_history_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `dch_read` | `(( SELECT has_perm('calls.view'::text) AS has_perm) AND (( SELECT can_view_all_calls() AS can_view_all_calls) OR (btrim(engineer) = ''::text) OR (lower(btrim(engineer)) IN ( SELECT…` | — |

---

## dccr_history_import

> The old DCCR register as loaded (0395), one row per UC Number. Since 0496 a row keeps its call in DCCR History (dccr_call_history) with the file's status, and its review; no visit, nothing in a live register or in Call History. `result` says what was kept. A UC Number that is a live call is never overwritten.

**Primary key:** `ucn` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `ucn` | text | **no** |  |  |
| 2 | `call_date` | date | yes |  |  |
| 3 | `complaint_date` | date | yes |  |  |
| 4 | `call_number` | text | **no** | `''::text` |  |
| 5 | `party_name` | text | **no** | `''::text` |  |
| 6 | `place` | text | **no** | `''::text` |  |
| 7 | `product_name` | text | **no** | `''::text` |  |
| 8 | `serial` | text | **no** | `''::text` |  |
| 9 | `call_type` | text | **no** | `''::text` |  |
| 10 | `standard_complaint` | text | **no** | `''::text` |  |
| 11 | `complaint_reported` | text | **no** | `''::text` |  |
| 12 | `item_status` | text | **no** | `''::text` |  |
| 13 | `engineer` | text | **no** | `''::text` |  |
| 14 | `call_status` | text | **no** | `''::text` |  |
| 15 | `pending_reason` | text | **no** | `''::text` |  |
| 16 | `current_call_status` | text | **no** | `''::text` |  |
| 17 | `call_solved_at` | timestamp with time zone | yes |  |  |
| 18 | `warranty_number` | text | **no** | `''::text` |  |
| 19 | `warranty_start_text` | text | **no** | `''::text` |  |
| 20 | `public_health_threat` | text | **no** | `''::text` |  |
| 21 | `death` | text | **no** | `''::text` |  |
| 22 | `serious_incident` | text | **no** | `''::text` |  |
| 23 | `risk_to_patient` | text | **no** | `''::text` |  |
| 24 | `warranty_failure` | text | **no** | `''::text` |  |
| 25 | `frequent_failure` | text | **no** | `''::text` |  |
| 26 | `review2_at` | date | yes |  |  |
| 27 | `service_observation` | text | **no** | `''::text` |  |
| 28 | `complaint_grouping` | text | **no** | `''::text` |  |
| 29 | `root_cause_keyword` | text | **no** | `''::text` |  |
| 30 | `spare_category` | text | **no** | `''::text` |  |
| 31 | `review3_at` | date | yes |  |  |
| 32 | `imported_updated_by` | text | **no** | `''::text` |  |
| 33 | `imported_updated_date` | date | yes |  |  |
| 34 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 35 | `result` | text | **no** | `''::text` |  |
| 36 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 37 | `loaded_by` | uuid | yes |  |  |
| 38 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 39 | `sys_created_by` | uuid | yes |  |  |
| 40 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 41 | `sys_updated_by` | uuid | yes |  |  |
| 42 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(dccr_history_import_sys_id_key)_

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `dccr_history_apply` → `dccr_history_apply()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `dhi_insert` | — | `( SELECT has_perm('bulk.upload'::text) AS has_perm)` |
| SELECT | `dhi_read` | `( SELECT has_perm('bulk.upload'::text) AS has_perm)` | — |
| UPDATE | `dhi_update` | `( SELECT has_perm('bulk.upload'::text) AS has_perm)` | `( SELECT has_perm('bulk.upload'::text) AS has_perm)` |

---

## device_cache_status

> One row per person per device: what that device holds of the offline machine register and Party Master, as the device last reported it (0249).

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `user_id` | uuid | **no** | `auth.uid()` |  |
| 3 | `device_id` | text | **no** |  |  |
| 4 | `device_label` | text | **no** | `''::text` |  |
| 5 | `user_agent` | text | **no** | `''::text` |  |
| 6 | `app_version` | text | **no** | `''::text` |  |
| 7 | `storage_ok` | boolean | **no** | `true` |  |
| 8 | `machines` | integer | **no** | `0` |  |
| 9 | `machines_at` | timestamp with time zone | yes |  |  |
| 10 | `machines_error` | text | **no** | `''::text` |  |
| 11 | `customers` | integer | **no** | `0` |  |
| 12 | `customers_at` | timestamp with time zone | yes |  |  |
| 13 | `customers_error` | text | **no** | `''::text` |  |
| 14 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 15 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 16 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 17 | `sys_created_by` | uuid | yes |  |  |
| 18 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 19 | `sys_updated_by` | uuid | yes |  |  |
| 20 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 21 | `complaints` | integer | **no** | `0` |  |
| 22 | `complaints_at` | timestamp with time zone | yes |  |  |
| 23 | `parts` | integer | **no** | `0` |  |
| 24 | `parts_at` | timestamp with time zone | yes |  |  |
| 25 | `open_calls` | integer | **no** | `0` |  |
| 26 | `open_calls_at` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(device_cache_status_sys_id_key)_ · `user_id, device_id` _(device_cache_status_user_device)_

**Triggers:** `device_cache_status_stamp` → `device_cache_status_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `dcs_insert` | — | `(user_id = auth.uid())` |
| SELECT | `dcs_read` | `((user_id = auth.uid()) OR has_perm('mod:/device-cache'::text))` | — |
| UPDATE | `dcs_update` | `(user_id = auth.uid())` | `(user_id = auth.uid())` |

---

## documents

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `kind` | text | **no** | `'service_manual'::text` |  |
| 3 | `title` | text | **no** |  |  |
| 4 | `product` | text | **no** | `''::text` |  |
| 5 | `doc_no` | text | **no** | `''::text` |  |
| 6 | `revision` | text | **no** | `''::text` |  |
| 7 | `effective_date` | date | yes |  |  |
| 8 | `tags` | text | **no** | `''::text` |  |
| 9 | `url` | text | **no** |  |  |
| 10 | `file_name` | text | **no** | `''::text` |  |
| 11 | `notes` | text | **no** | `''::text` |  |
| 12 | `active` | boolean | **no** | `true` |  |
| 13 | `uploaded_by` | uuid | yes |  | → users(id) |
| 14 | `uploaded_by_name` | text | **no** | `''::text` |  |
| 15 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 16 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 17 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 18 | `sys_created_by` | uuid | yes |  |  |
| 19 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 20 | `sys_updated_by` | uuid | yes |  |  |
| 21 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 22 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 23 | `doc_key` | text _(generated)_ | yes |  |  |
| 24 | `url_key` | text _(generated)_ | yes |  |  |
| 25 | `source_created_at` | timestamp with time zone | yes |  | Drive's Created date-time of the file, from the listing it was loaded from (0299). Not when it was entered here -- that is created_at. |
| 26 | `source_modified_at` | timestamp with time zone | yes |  | Drive's Last Modified date-time of the file (0299). Not when the row was last changed here -- that is updated_at. |
| 27 | `source_modified_by` | text | **no** | `''::text` | Drive's Last Modified By, as the listing wrote it (0299). Not who entered it here -- that is uploaded_by. |
| 28 | `dated` | date | yes |  | Technical / Service Notes: the note's own date, entered by hand. Orders the shelf (newest first) and decides which note is the latest per product (0354). |
| 29 | `latest_for` | ARRAY | **no** | `'{}'::text[]` | Technical / Service Notes: the products this note is the latest for ('' = every product). Written only by refresh_service_note_latest_all() (0354). |
| 30 | `drive_file` | text | yes |  | The Drive file this entry was synced from or linked to (0513). Written by the Drive sync only. |
| 31 | `in_drive` | boolean | yes |  | Drive sync (0513): true while the file is in its Drive folder, false once it is gone; NULL for an entry the sync never saw. |
| 32 | `needs_mapping` | boolean | **no** | `false` | An entry the Drive sync created (0513) that nobody has mapped yet. Not offered on calls until a product, tags or the Edit form map it. |

**Unique:** `doc_key` _(documents_doc_key_uniq)_ · `sys_id` _(documents_sys_id_key)_ · `url_key` _(documents_url_key_uniq)_

**References:**

- `uploaded_by` → **users**(`id`) · on delete no action _(documents_uploaded_by_fkey)_

**Referenced by:** `training_assignments.document_id` · `training_sessions.document_id`

**Triggers:** `documents_biu` → `documents_before_write()` · `documents_mapped` → `documents_mapped()` · `zz_service_note_latest_ins` → `documents_refresh_latest()` · `zz_service_note_latest_upd` → `documents_refresh_latest()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| DELETE | `documents_delete` | `CASE     WHEN (kind = 'qms'::text) THEN has_perm('qms.manage'::text)     ELSE has_perm('docs.manage'::text) END` | — |
| INSERT | `documents_insert` | — | `CASE     WHEN (kind = 'qms'::text) THEN has_perm('qms.manage'::text)     ELSE has_perm('docs.manage'::text) END` |
| SELECT | `documents_read` | `(auth.role() = 'authenticated'::text)` | — |
| UPDATE | `documents_update` | `CASE     WHEN (kind = 'qms'::text) THEN has_perm('qms.manage'::text)     ELSE has_perm('docs.manage'::text) END` | `CASE     WHEN (kind = 'qms'::text) THEN has_perm('qms.manage'::text)     ELSE has_perm('docs.manage'::text) END` |

---

## drive_items

**Primary key:** `shelf, id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `shelf` | text | **no** |  | → drive_shelves(shelf) |
| 2 | `id` | text | **no** |  |  |
| 3 | `parent_id` | text | yes |  |  |
| 4 | `name` | text | **no** | `''::text` |  |
| 5 | `is_folder` | boolean | **no** | `false` |  |
| 6 | `mime_type` | text | **no** | `''::text` |  |
| 7 | `url` | text | **no** | `''::text` |  |
| 8 | `size_bytes` | bigint | yes |  |  |
| 9 | `modified_at` | timestamp with time zone | yes |  |  |
| 10 | `path` | text | **no** | `''::text` |  |
| 11 | `synced_at` | timestamp with time zone | **no** | `now()` |  |
| 12 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 13 | `sys_created_by` | uuid | yes |  |  |
| 14 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 15 | `sys_updated_by` | uuid | yes |  |  |
| 16 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(drive_items_sys_id_key)_

**References:**

- `shelf` → **drive_shelves**(`shelf`) · on delete cascade _(drive_items_shelf_fkey)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `di_read` | `( SELECT has_a_profile() AS has_a_profile)` | — |

---

## drive_shelves

**Primary key:** `shelf` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `shelf` | text | **no** |  | qms · user_manual · service_manual · technical_note |
| 2 | `label` | text | **no** | `''::text` |  |
| 3 | `folder` | text | **no** | `''::text` |  |
| 4 | `active` | boolean | **no** | `true` |  |
| 5 | `last_sync_at` | timestamp with time zone | yes |  |  |
| 6 | `last_items` | integer | yes |  |  |
| 7 | `last_error` | text | **no** | `''::text` |  |
| 8 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 9 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 10 | `sys_created_by` | uuid | yes |  |  |
| 11 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 12 | `sys_updated_by` | uuid | yes |  |  |
| 13 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(drive_shelves_sys_id_key)_

**Referenced by:** `drive_items.shelf`

**Triggers:** `drive_shelves_touch` → `drive_shelves_touch()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `ds_read` | `( SELECT has_perm('config.manage'::text) AS has_perm)` | — |
| UPDATE | `ds_update` | `( SELECT has_perm('config.manage'::text) AS has_perm)` | `( SELECT has_perm('config.manage'::text) AS has_perm)` |

---

## employee_requests

> A new employee asked for by a Reporting or Regional Manager, approved into the User Master by Admin / NSM / Technical Support (0449). The User Master's own Add user is a separate route and is unchanged.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `req_no` | text | yes |  |  |
| 3 | `status` | text | **no** | `'Pending'::text` | Pending · Approved · Rejected |
| 4 | `name` | text | **no** | `''::text` |  |
| 5 | `email` | text | **no** | `''::text` |  |
| 6 | `gmail` | text | **no** | `''::text` |  |
| 7 | `designation` | text | **no** | `''::text` |  |
| 8 | `department` | text | **no** | `''::text` |  |
| 9 | `region` | text | **no** | `''::text` |  |
| 10 | `reporting_manager` | text | **no** | `''::text` |  |
| 11 | `regional_manager` | text | **no** | `''::text` |  |
| 12 | `phone` | text | **no** | `''::text` |  |
| 13 | `address` | text | **no** | `''::text` |  |
| 14 | `city` | text | **no** | `''::text` |  |
| 15 | `state` | text | **no** | `''::text` |  |
| 16 | `remarks` | text | **no** | `''::text` |  |
| 17 | `requested_by` | uuid | yes |  |  |
| 18 | `requested_by_name` | text | **no** | `''::text` |  |
| 19 | `requested_by_email` | text | **no** | `''::text` |  |
| 20 | `requested_by_role` | text | **no** | `''::text` |  |
| 21 | `decided_by` | uuid | yes |  |  |
| 22 | `decided_by_name` | text | **no** | `''::text` |  |
| 23 | `decided_at` | timestamp with time zone | yes |  |  |
| 24 | `reject_reason` | text | **no** | `''::text` |  |
| 25 | `user_directory_id` | bigint | yes |  |  |
| 26 | `approved_data` | jsonb | yes |  |  |
| 27 | `login_email` | text | **no** | `''::text` |  |
| 28 | `login_created_at` | timestamp with time zone | yes |  |  |
| 29 | `login_error` | text | **no** | `''::text` |  |
| 30 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 31 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 32 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 33 | `sys_created_by` | uuid | yes |  |  |
| 34 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 35 | `sys_updated_by` | uuid | yes |  |  |
| 36 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 37 | `training_topic` | text | **no** | `''::text` |  |
| 38 | `trainer_name` | text | **no** | `''::text` |  |
| 39 | `trainer_designation` | text | **no** | `''::text` |  |
| 40 | `training_risk` | text | **no** | `''::text` |  |

**Unique:** `req_no` _(employee_requests_req_no_key)_ · `req_no` _(employee_requests_req_no_key)_ · `sys_id` _(employee_requests_sys_id_key)_

**Referenced by:** `training_requests.employee_request_id`

**Triggers:** `employee_request_stamp` → `employee_request_stamp()` · `employee_request_training_check` → `employee_request_training_check()` · `no_hard_delete` → `block_hard_delete()` · `zz_employee_request_raise_training` → `employee_request_raise_training()` · `zz_employee_request_training_decision` → `employee_request_training_decision()` · `zz_notify_employee_request` → `notify_employee_request()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `er_insert` | — | `( SELECT has_perm('users.request'::text) AS has_perm)` |
| SELECT | `er_read` | `((requested_by = auth.uid()) OR ( SELECT has_perm('users.request.approve'::text) AS has_perm))` | — |

---

## engineer_rename_ticket

> The capability that lets a User Master rename move the records filed under the old name past the guards that refuse a change of engineer (0259). RLS on with NO policy and no grants: only the definer-owned rename trigger writes one, keyed on its own transaction.

**Primary key:** `txid` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `txid` | bigint | **no** |  |  |
| 2 | `old_key` | text | **no** |  |  |
| 3 | `new_name` | text | **no** |  |  |
| 4 | `at` | timestamp with time zone | **no** | `now()` |  |
| 5 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 6 | `sys_created_by` | uuid | yes |  |  |
| 7 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 8 | `sys_updated_by` | uuid | yes |  |  |
| 9 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(engineer_rename_ticket_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## excluded_call_rows

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('excluded_call_rows_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `source_table` | text | **no** |  |  |
| 4 | `row_data` | jsonb | **no** |  |  |
| 5 | `moved_at` | timestamp with time zone | **no** | `now()` |  |
| 6 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 7 | `sys_created_by` | uuid | yes |  |  |
| 8 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 9 | `sys_updated_by` | uuid | yes |  |  |
| 10 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(excluded_call_rows_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## excluded_calls

**Primary key:** `ucn` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `ucn` | text | **no** |  |  |
| 2 | `call_table` | text | **no** | `''::text` |  |
| 3 | `reason` | text | **no** |  |  |
| 4 | `rows_moved` | integer | **no** | `0` |  |
| 5 | `excluded_by` | text | **no** | `CURRENT_USER` |  |
| 6 | `excluded_at` | timestamp with time zone | **no** | `now()` |  |
| 7 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 8 | `sys_created_by` | uuid | yes |  |  |
| 9 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 10 | `sys_updated_by` | uuid | yes |  |  |
| 11 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(excluded_calls_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## export_runs

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('export_runs_id_seq'::regclass)` |  |
| 2 | `schedule_id` | bigint | yes |  | → export_schedules(id) |
| 3 | `label` | text | yes |  |  |
| 4 | `started_at` | timestamp with time zone | **no** | `now()` |  |
| 5 | `finished_at` | timestamp with time zone | yes |  |  |
| 6 | `tables` | ARRAY | yes |  |  |
| 7 | `row_count` | bigint | yes |  |  |
| 8 | `bytes` | bigint | yes |  |  |
| 9 | `recipients` | integer | yes |  |  |
| 10 | `status` | text | yes |  |  |
| 11 | `detail` | text | yes |  |  |
| 12 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 13 | `sys_created_by` | uuid | yes |  |  |
| 14 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 15 | `sys_updated_by` | uuid | yes |  |  |
| 16 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(export_runs_sys_id_key)_

**References:**

- `schedule_id` → **export_schedules**(`id`) · on delete set null _(export_runs_schedule_id_fkey)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `export_runs_read` | `( SELECT has_perm('export.schedules'::text) AS has_perm)` | — |

---

## export_schedules

> What to export and when. NO DESTINATION: the recipients are a deployment secret on the Edge Function (EXPORT_TO), not a column here — see the header of 0228.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('export_schedules_id_seq'::regclass)` |  |
| 2 | `label` | text | **no** |  |  |
| 3 | `tables` | ARRAY | **no** |  |  |
| 4 | `frequency` | text | **no** | `'daily'::text` | ((((hour_ist >= 0) AND (hour_ist <= 23)) AND ((minute_ist >= 0) AND (minute_ist <= 59)) AND (((frequency = 'daily'::text) AND (day_of_week IS NULL)) OR ((frequency = 'weekly'::text) AND ((day_of_week >= 0) AND (day_of_week <= 6)))))) |
| 5 | `day_of_week` | smallint | yes |  | ((((hour_ist >= 0) AND (hour_ist <= 23)) AND ((minute_ist >= 0) AND (minute_ist <= 59)) AND (((frequency = 'daily'::text) AND (day_of_week IS NULL)) OR ((frequency = 'weekly'::text) AND ((day_of_week >= 0) AND (day_of_week <= 6)))))) |
| 6 | `hour_ist` | smallint | **no** | `23` | ((((hour_ist >= 0) AND (hour_ist <= 23)) AND ((minute_ist >= 0) AND (minute_ist <= 59)) AND (((frequency = 'daily'::text) AND (day_of_week IS NULL)) OR ((frequency = 'weekly'::text) AND ((day_of_week >= 0) AND (day_of_week <= 6)))))) |
| 7 | `minute_ist` | smallint | **no** | `0` | ((((hour_ist >= 0) AND (hour_ist <= 23)) AND ((minute_ist >= 0) AND (minute_ist <= 59)) AND (((frequency = 'daily'::text) AND (day_of_week IS NULL)) OR ((frequency = 'weekly'::text) AND ((day_of_week >= 0) AND (day_of_week <= 6)))))) |
| 8 | `enabled` | boolean | **no** | `true` |  |
| 9 | `created_by` | uuid | yes |  | → users(id) |
| 10 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 11 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 12 | `last_run_at` | timestamp with time zone | yes |  |  |
| 13 | `last_status` | text | yes |  |  |
| 14 | `last_detail` | text | yes |  |  |
| 15 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 16 | `sys_created_by` | uuid | yes |  |  |
| 17 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 18 | `sys_updated_by` | uuid | yes |  |  |
| 19 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(export_schedules_sys_id_key)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(export_schedules_created_by_fkey)_

**Referenced by:** `export_runs.schedule_id`

**Constraints:**

- `export_schedules_when_check` — `CHECK ((((hour_ist >= 0) AND (hour_ist <= 23)) AND ((minute_ist >= 0) AND (minute_ist <= 59)) AND (((frequency = 'daily'::text) AND (day_of_week IS NULL)) OR ((frequency = 'weekly'::text) AND ((day_of…`

**Triggers:** `zz_export_schedule_guard` → `export_schedule_guard()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `export_schedules_admin` | `( SELECT has_perm('export.schedules'::text) AS has_perm)` | `( SELECT has_perm('export.schedules'::text) AS has_perm)` |

---

## export_templates

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `report` | text | **no** |  |  |
| 3 | `label` | text | **no** | `''::text` |  |
| 4 | `file_name` | text | **no** |  |  |
| 5 | `mime_type` | text | **no** | `''::text` |  |
| 6 | `size_bytes` | integer | **no** | `0` |  |
| 7 | `content` | text | **no** |  | ((length(content) > 0)) |
| 8 | `notes` | text | **no** | `''::text` |  |
| 9 | `active` | boolean | **no** | `true` |  |
| 10 | `uploaded_by` | uuid | yes | `auth.uid()` |  |
| 11 | `uploaded_by_name` | text | **no** | `''::text` |  |
| 12 | `uploaded_at` | timestamp with time zone | **no** | `now()` |  |
| 13 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 14 | `sys_created_by` | uuid | yes |  |  |
| 15 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 16 | `sys_updated_by` | uuid | yes |  |  |
| 17 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(export_templates_sys_id_key)_

**Constraints:**

- `export_templates_not_empty` — `CHECK ((length(content) > 0))`
- `export_templates_report_set` — `CHECK ((btrim(report) <> ''::text))`
- `export_templates_size` — `CHECK ((length(content) <= 14000000))`

**Triggers:** `export_templates_one_active` → `export_templates_one_active()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `et_insert` | — | `( SELECT has_perm('config.manage'::text) AS has_perm)` |
| SELECT | `et_read` | `( SELECT has_a_profile() AS has_a_profile)` | — |
| UPDATE | `et_update` | `( SELECT has_perm('config.manage'::text) AS has_perm)` | `( SELECT has_perm('config.manage'::text) AS has_perm)` |

---

## feedback

> Customer feedback, one row per call (ucn_key, 0186/0188). A second feedback for the same call REPLACES the first — that is what the key is for — so whoever may file one may correct one (fb_update, 0189). Without that policy the upload inserted until the first collision and then stopped, which is exactly when an upsert is supposed to work.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `ucn` | text | yes | `''::text` |  |
| 3 | `call_number` | text | yes | `''::text` |  |
| 4 | `call_type` | text | yes | `''::text` |  |
| 5 | `engineer` | text | yes | `''::text` |  |
| 6 | `engineer_email` | text | yes | `''::text` |  |
| 7 | `party_name` | text | yes | `''::text` |  |
| 8 | `state` | text | yes | `''::text` |  |
| 9 | `product_name` | text | yes | `''::text` |  |
| 10 | `serial` | text | yes | `''::text` |  |
| 11 | `complaint` | text | yes | `''::text` |  |
| 12 | `answers` | jsonb | **no** | `'{}'::jsonb` |  |
| 13 | `visit_at` | timestamp with time zone | yes |  |  |
| 14 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 15 | `created_by` | uuid | yes |  | → users(id) |
| 16 | `ucn_key` | text | yes |  |  |
| 17 | `entry_at` | timestamp with time zone | **no** | `now()` | When the feedback was taken. For a migrated row this is the export's "Visit Entry Date"; for one recorded here it is when it was recorded. NOT created_at, which is when the ROW was written and reads as the upload date on every migrated feedback. |
| 18 | `imported_from` | text | **no** | `''::text` | The file this feedback was loaded from; EMPTY means it was recorded in this system. Lets a figure drawn from both report the split. |
| 19 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 20 | `sys_created_by` | uuid | yes |  |  |
| 21 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 22 | `sys_updated_by` | uuid | yes |  |  |
| 23 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(feedback_sys_id_key)_ · `ucn_key` _(feedback_ucn_key_uniq)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(feedback_created_by_fkey)_

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `feedback_key_stamp` → `feedback_key_stamp()` · `no_hard_delete` → `block_hard_delete()` · `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `zz_install_start_to_product` → `install_start_to_product()` · `zz_pdv2_stale` → `pdv2_mark_stale()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `fb_write` | — | `(( SELECT has_perm('visit.feedback'::text) AS has_perm) OR ( SELECT has_perm('feedback.view'::text) AS has_perm))` |
| SELECT | `fb_read` | `(( SELECT has_perm('feedback.view'::text) AS has_perm) OR ( SELECT has_perm('visit.feedback'::text) AS has_perm))` | — |
| UPDATE | `fb_update` | `(( SELECT has_perm('visit.feedback'::text) AS has_perm) OR ( SELECT has_perm('feedback.view'::text) AS has_perm))` | `(( SELECT has_perm('visit.feedback'::text) AS has_perm) OR ( SELECT has_perm('feedback.view'::text) AS has_perm))` |

---

## ffr_counters

**Primary key:** `yr` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `yr` | smallint | **no** |  |  |
| 2 | `last_no` | integer | **no** | `0` |  |

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## ffr_history

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('ffr_history_id_seq'::regclass)` |  |
| 2 | `ffr_id` | bigint | **no** |  | → field_failure_reports(id) |
| 3 | `ffr_no` | text | **no** | `''::text` |  |
| 4 | `changed_at` | timestamp with time zone | **no** | `now()` |  |
| 5 | `changed_by` | uuid | yes |  | → users(id) |
| 6 | `changed_by_name` | text | **no** | `''::text` |  |
| 7 | `action` | text | **no** | `'update'::text` |  |
| 8 | `changes` | jsonb | **no** | `'{}'::jsonb` |  |
| 9 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 10 | `sys_created_by` | uuid | yes |  |  |
| 11 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 12 | `sys_updated_by` | uuid | yes |  |  |
| 13 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(ffr_history_sys_id_key)_

**References:**

- `changed_by` → **users**(`id`) · on delete no action _(ffr_history_changed_by_fkey)_
- `ffr_id` → **field_failure_reports**(`id`) · on delete cascade _(ffr_history_ffr_id_fkey)_

**Triggers:** `zz_no_delete` → `block_hard_delete()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `ffrh_read` | `(( SELECT has_perm('ffr.view'::text) AS has_perm) OR ( SELECT has_perm('ffr.manage'::text) AS has_perm) OR ( SELECT is_admin() AS is_admin))` | — |

---

## ffr_pdfs

**Primary key:** `ffr_no` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `ffr_no` | text | **no** |  |  |
| 2 | `file_id` | text | **no** | `''::text` |  |
| 3 | `url` | text | **no** | `''::text` |  |
| 4 | `saved_at` | timestamp with time zone | **no** | `now()` |  |
| 5 | `source_updated_at` | timestamp with time zone | yes |  |  |
| 6 | `saved_by` | uuid | yes | `auth.uid()` |  |
| 7 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 8 | `sys_created_by` | uuid | yes |  |  |
| 9 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 10 | `sys_updated_by` | uuid | yes |  |  |
| 11 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(ffr_pdfs_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `ffr_pdfs_read` | `( SELECT has_a_profile() AS has_a_profile)` | — |

---

## ffr_sheet_updates

> The old "Field Failure Register - Update" sheet as loaded (0409), one row per update, keyed by report + Timestamp. Each is also an entry in ffr_history; the report carries the latest values, a newer logged change winning per field.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('ffr_sheet_updates_id_seq'::regclass)` |  |
| 2 | `ffr_id` | bigint | **no** |  | → field_failure_reports(id) |
| 3 | `ffr_no` | text | **no** | `''::text` |  |
| 4 | `ucn` | text | **no** | `''::text` |  |
| 5 | `updated_at` | timestamp with time zone | **no** |  |  |
| 6 | `problem_status` | text | **no** | `''::text` |  |
| 7 | `service_observation` | text | **no** | `''::text` |  |
| 8 | `capa_responsibility` | text | **no** | `''::text` |  |
| 9 | `capa_no` | text | **no** | `''::text` |  |
| 10 | `capa_status` | text | **no** | `''::text` |  |
| 11 | `ffr_status` | text | **no** | `''::text` |  |
| 12 | `attachment_url` | text | **no** | `''::text` |  |
| 13 | `additional_problem` | text | **no** | `''::text` |  |
| 14 | `word_copy` | text | **no** | `''::text` |  |
| 15 | `source_row` | integer | yes |  |  |
| 16 | `loaded_at` | timestamp with time zone | **no** | `now()` |  |
| 17 | `loaded_by` | uuid | yes |  |  |
| 18 | `loaded_by_name` | text | **no** | `''::text` |  |
| 19 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 20 | `sys_created_by` | uuid | yes |  |  |
| 21 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 22 | `sys_updated_by` | uuid | yes |  |  |
| 23 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `ffr_id, updated_at` _(ffr_sheet_updates_ffr_id_updated_at_key)_ · `ffr_id, updated_at` _(ffr_sheet_updates_ffr_id_updated_at_key)_ · `sys_id` _(ffr_sheet_updates_sys_id_key)_

**References:**

- `ffr_id` → **field_failure_reports**(`id`) · on delete no action _(ffr_sheet_updates_ffr_id_fkey)_

**Triggers:** `zz_no_delete` → `block_hard_delete()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `ffrsu_read` | `(( SELECT has_perm('ffr.view'::text) AS has_perm) OR ( SELECT has_perm('ffr.manage'::text) AS has_perm) OR ( SELECT is_admin() AS is_admin))` | — |

---

## field_calls

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_split_id_seq'::regclass)` |  |
| 2 | `ucn` | text | yes |  |  |
| 3 | `call_number` | text | yes | `''::text` |  |
| 4 | `reg_date` | date | yes |  |  |
| 5 | `complaint_date` | date | yes |  |  |
| 6 | `party_name` | text | yes | `''::text` |  |
| 7 | `city` | text | yes | `''::text` |  |
| 8 | `state` | text | yes | `''::text` |  |
| 9 | `product_name` | text | yes | `''::text` |  |
| 10 | `serial` | text | yes | `''::text` |  |
| 11 | `item_status` | text | yes | `''::text` |  |
| 12 | `warranty_number` | text | yes | `''::text` |  |
| 13 | `warranty_start` | date | yes |  |  |
| 14 | `warranty_end` | date | yes |  |  |
| 15 | `contract_number` | text | yes | `''::text` |  |
| 16 | `contract_start` | date | yes |  |  |
| 17 | `contract_end` | date | yes |  |  |
| 18 | `contract_type` | text | yes | `''::text` |  |
| 19 | `call_type` | text | yes | `'FIELD'::text` | master: calltype (Call Type) |
| 20 | `standard_complaint` | text | yes | `''::text` | master: complaint (Standard Complaint) |
| 21 | `complaint_reported` | text | yes | `''::text` |  |
| 22 | `allocated_to` | text | yes | `''::text` |  |
| 23 | `allocated_to_email` | text | yes | `''::text` |  |
| 24 | `breakdown_date` | date | yes |  |  |
| 25 | `person_calling` | text | yes | `''::text` |  |
| 26 | `public_health_threat` | text | yes | `''::text` |  |
| 27 | `death` | text | yes | `''::text` |  |
| 28 | `serious_incident` | text | yes | `''::text` |  |
| 29 | `mode_of_reporting` | text | yes | `''::text` |  |
| 30 | `customer_name` | text | yes | `''::text` |  |
| 31 | `customer_number` | text | yes | `''::text` |  |
| 32 | `customer_designation` | text | yes | `''::text` |  |
| 33 | `email_address` | text | yes | `''::text` |  |
| 34 | `status` | text | yes | `'Registered'::text` |  |
| 35 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 36 | `created_by` | uuid | yes |  | → users(id) |
| 37 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 38 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 39 | `last_status` | text | yes | `''::text` |  |
| 40 | `last_visit_at` | timestamp with time zone | yes |  |  |
| 41 | `open_state` | text | yes |  |  |
| 42 | `added_on` | date | yes |  |  |
| 43 | `reg_at` | timestamp with time zone | yes |  |  |
| 44 | `reopened_at` | timestamp with time zone | yes |  |  |
| 45 | `reopen_count` | integer | **no** | `0` |  |
| 46 | `cancelled_at` | timestamp with time zone | yes |  |  |
| 47 | `cancel_reason` | text | **no** | `''::text` |  |
| 48 | `cancelled_by` | uuid | yes |  |  |
| 49 | `actual_created_by` | uuid | yes |  | → users(id) · The signed-in user who registered the call. Stamped by the database, never accepted from the caller. created_by is the DESK of record (the Hotline engineer); the two disagreeing is the vigilance finding. |
| 50 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 51 | `sys_created_by` | uuid | yes |  |  |
| 52 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 53 | `sys_updated_by` | uuid | yes |  |  |
| 54 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `ucn` _(field_calls_ucn_key)_ · `sys_id` _(field_calls_sys_id_key)_ · `ucn` _(field_calls_ucn_key)_

**References:**

- `actual_created_by` → **users**(`id`) · on delete no action _(field_calls_actual_created_by_fkey)_
- `created_by` → **users**(`id`) · on delete no action _(field_calls_created_by_fkey)_

**Constraints:**

- `field_calls_type_ck` — `CHECK ((call_table_for(call_type) = 'field'::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_open_state_t` → `call_open_state_stamp()` · `calls_biu` → `calls_before_insert()` · `field_calls_cover_code` → `cover_code_stamp()` · `no_hard_delete` → `block_hard_delete()` · `notify_alloc` → `notify_call_allotted()` · `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `spare_requests_follow_call` → `spare_requests_follow_call()` · `zz_calls_allot_guard` → `calls_allot_guard()` · `zz_calls_edit_section_guard` → `calls_edit_section_guard()` · `zz_calls_stamp_creator` → `calls_stamp_creator()` · `zzy_call_item_status` → `call_item_status_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `calls_insert` | — | `has_perm('calls.create'::text)` |
| SELECT | `calls_scoped_read` | `(( SELECT has_perm('calls.view'::text) AS has_perm) AND (( SELECT can_view_all_calls() AS can_view_all_calls) OR (created_by = ( SELECT auth.uid() AS uid)) OR (actual_created_by = …` | — |
| UPDATE | `calls_update` | `(( SELECT (has_perm('calls.edit.complaint'::text) OR has_perm('calls.edit.customer'::text) OR has_perm('calls.edit.vigilance'::text) OR has_perm('calls.edit.contact'::text) OR has_…` | `(( SELECT (has_perm('calls.edit.complaint'::text) OR has_perm('calls.edit.customer'::text) OR has_perm('calls.edit.vigilance'::text) OR has_perm('calls.edit.contact'::text) OR has_…` |

---

## field_failure_reports

> Field Failure Register (/failure-report). Format: Field_Failure_Register 2026 tab; report R-SER-03 Rev 02.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('field_failure_reports_id_seq'::regclass)` |  |
| 2 | `ffr_no` | text | **no** |  |  |
| 3 | `ffr_date` | date | **no** | `((now() AT TIME ZONE 'Asia/Kolkata'::text))::date` |  |
| 4 | `source` | text | **no** | `'PC'::text` |  |
| 5 | `ucn` | text | **no** | `''::text` |  |
| 6 | `crn_date` | date | yes |  |  |
| 7 | `customer_name` | text | **no** | `''::text` |  |
| 8 | `place` | text | **no** | `''::text` |  |
| 9 | `product_name` | text | **no** | `''::text` |  |
| 10 | `cover` | text | **no** | `''::text` |  |
| 11 | `item_code` | text | **no** | `''::text` |  |
| 12 | `product_serial` | text | **no** | `''::text` |  |
| 13 | `installation_date` | date | yes |  |  |
| 14 | `problem_reported` | text | **no** | `''::text` |  |
| 15 | `additional_problem` | text | **no** | `''::text` |  |
| 16 | `service_observation` | text | **no** | `''::text` |  |
| 17 | `problem_status` | text | **no** | `''::text` |  |
| 18 | `capa_responsibility` | text | **no** | `''::text` |  |
| 19 | `capa_no` | text | **no** | `''::text` |  |
| 20 | `capa_status` | text | **no** | `''::text` |  |
| 21 | `verified_by` | text | **no** | `''::text` |  |
| 22 | `remarks` | text | **no** | `''::text` |  |
| 23 | `current_call_status` | text | **no** | `''::text` |  |
| 24 | `call_solved_at` | timestamp with time zone | yes |  |  |
| 25 | `visit_remarks` | text | **no** | `''::text` |  |
| 26 | `spares_consumed` | text | **no** | `''::text` |  |
| 27 | `call_type` | text | **no** | `''::text` |  |
| 28 | `ffr_status` | text | **no** | `'Open'::text` |  |
| 29 | `doc_url` | text | **no** | `''::text` |  |
| 30 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 31 | `raised_by` | uuid | yes |  |  |
| 32 | `raised_by_name` | text | **no** | `''::text` |  |
| 33 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 34 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 35 | `attachment_url` | text | **no** | `''::text` |  |
| 36 | `attachment_name` | text | **no** | `''::text` |  |
| 37 | `reviewed_at` | date | yes |  | The weekly FFR review. NOT updated_at: any edit moves that, and the question is which reports have not been looked at. |
| 38 | `reviewed_by_name` | text | **no** | `''::text` |  |
| 39 | `imported_from` | text | **no** | `''::text` | The file this report was loaded from. EMPTY means this system raised it. Kept so a figure over the register can report the split (URS-037) — a 2016 sheet row and a report raised by the Daily Call Review are not the same kind of evidence. |
| 40 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 41 | `sys_created_by` | uuid | yes |  |  |
| 42 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 43 | `sys_updated_by` | uuid | yes |  |  |
| 44 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `ffr_no, product_serial` _(ffr_no_machine_uniq)_ · `sys_id` _(field_failure_reports_sys_id_key)_

**Referenced by:** `ffr_history.ffr_id` · `ffr_sheet_updates.ffr_id`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `no_hard_delete` → `block_hard_delete()` · `zz_ffr_capa_wording` → `ffr_capa_wording()` · `zz_ffr_history` → `ffr_history_write()` · `zz_ffr_history_created` → `ffr_history_created()` · `zz_ffr_stamp` → `ffr_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `ffr_write` | — | `( SELECT has_perm('ffr.manage'::text) AS has_perm)` |
| SELECT | `ffr_read` | `(( SELECT has_perm('ffr.view'::text) AS has_perm) OR ( SELECT can_view_all_calls() AS can_view_all_calls) OR (raised_by = ( SELECT auth.uid() AS uid)) OR (COALESCE(btrim(ucn), ''::…` | — |
| UPDATE | `ffr_update` | `( SELECT has_perm('ffr.manage'::text) AS has_perm)` | `( SELECT has_perm('ffr.manage'::text) AS has_perm)` |

---

## handstock_adjustments

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `engineer` | text | **no** |  |  |
| 3 | `engineer_key` | text _(generated)_ | yes |  |  |
| 4 | `part` | text | **no** |  |  |
| 5 | `part_code` | text _(generated)_ | yes |  |  |
| 6 | `qty` | numeric | **no** |  |  |
| 7 | `reason` | text | **no** |  |  |
| 8 | `reference` | text | **no** | `''::text` |  |
| 9 | `adjusted_at` | timestamp with time zone | **no** | `now()` |  |
| 10 | `recorded_by` | uuid | yes | `auth.uid()` |  |
| 11 | `recorded_by_name` | text | **no** | `''::text` |  |
| 12 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 13 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 14 | `sys_created_by` | uuid | yes |  |  |
| 15 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 16 | `sys_updated_by` | uuid | yes |  |  |
| 17 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(handstock_adjustments_sys_id_key)_

**Constraints:**

- `handstock_adjustments_qty_nonzero` — `CHECK ((qty <> (0)::numeric))`
- `handstock_adjustments_reason` — `CHECK ((btrim(reason) <> ''::text))`

**Triggers:** `handstock_adjustments_bi` → `handstock_adjustments_bi()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `hsa_insert` | — | `( SELECT has_perm('consumption.reconcile'::text) AS has_perm)` |
| SELECT | `hsa_read` | `(( SELECT can_view_all_calls() AS can_view_all_calls) OR ( SELECT has_perm('data.view_all'::text) AS has_perm) OR (lower(btrim(engineer)) IN ( SELECT lower(btrim(v.n)) AS lower    …` | — |

---

## handstock_opening

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `engineer` | text | **no** |  |  |
| 3 | `engineer_key` | text _(generated)_ | yes |  |  |
| 4 | `part` | text | **no** |  |  |
| 5 | `part_code` | text _(generated)_ | yes |  |  |
| 6 | `qty` | numeric | **no** |  |  |
| 7 | `as_of` | date | **no** |  |  |
| 8 | `source` | text | **no** |  |  |
| 9 | `source_key` | text _(generated)_ | yes |  |  |
| 10 | `remarks` | text | **no** | `''::text` |  |
| 11 | `recorded_by` | uuid | yes |  | → users(id) |
| 12 | `recorded_by_name` | text | **no** | `''::text` |  |
| 13 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 14 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 15 | `data` | jsonb | **no** | `'{}'::jsonb` |  |
| 16 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 17 | `sys_created_by` | uuid | yes |  |  |
| 18 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 19 | `sys_updated_by` | uuid | yes |  |  |
| 20 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(handstock_opening_sys_id_key)_ · `engineer_key, part_code, source_key` _(handstock_opening_uniq)_

**References:**

- `recorded_by` → **users**(`id`) · on delete no action _(handstock_opening_recorded_by_fkey)_

**Triggers:** `handstock_opening_biu` → `handstock_opening_biu()` · `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `stock_cut_keeps_balance` → `stock_cut_keeps_balance()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `hso_write` | `(( SELECT has_perm('consumption.reconcile'::text) AS has_perm) OR ( SELECT has_perm('spare.dispatch'::text) AS has_perm))` | `(( SELECT has_perm('consumption.reconcile'::text) AS has_perm) OR ( SELECT has_perm('spare.dispatch'::text) AS has_perm))` |
| SELECT | `hso_read` | `(( SELECT can_view_all_calls() AS can_view_all_calls) OR ( SELECT has_perm('data.view_all'::text) AS has_perm) OR (lower(btrim(engineer)) IN ( SELECT lower(btrim(v.n)) AS lower    …` | — |

---

## handstock_period

**Primary key:** `singleton` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `singleton` | boolean | **no** | `true` |  |
| 2 | `closed_through` | date | yes |  |  |
| 3 | `closed_at` | timestamp with time zone | yes |  |  |
| 4 | `closed_by` | uuid | yes |  |  |
| 5 | `closed_by_name` | text | **no** | `''::text` |  |
| 6 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 7 | `sys_created_by` | uuid | yes |  |  |
| 8 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 9 | `sys_updated_by` | uuid | yes |  |  |
| 10 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(handstock_period_sys_id_key)_

**Constraints:**

- `handstock_period_singleton_check` — `CHECK (singleton)`

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| SELECT | `hp_read` | `(auth.role() = 'authenticated'::text)` | — |

---

## handstock_reconciliations

> Hand stock reconciliation (0468): a physically verified quantity per engineer + part. Movements entered before the latest count of that pair are not counted; they are kept.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `engineer` | text | **no** |  |  |
| 3 | `engineer_key` | text _(generated)_ | yes |  |  |
| 4 | `part` | text | **no** |  |  |
| 5 | `part_code` | text _(generated)_ | yes |  |  |
| 6 | `physical_qty` | numeric | **no** |  |  |
| 7 | `system_qty` | numeric | yes |  |  |
| 8 | `reconciled_at` | timestamp with time zone | **no** | `now()` |  |
| 9 | `recorded_by` | uuid | yes |  |  |
| 10 | `recorded_by_name` | text | **no** | `''::text` |  |
| 11 | `remarks` | text | **no** | `''::text` |  |
| 12 | `source` | text | **no** | `'Screen'::text` | Screen · Upload |
| 13 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 14 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 15 | `sys_created_by` | uuid | yes |  |  |
| 16 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 17 | `sys_updated_by` | uuid | yes |  |  |
| 18 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 19 | `upload_batch` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(handstock_reconciliations_sys_id_key)_ · `engineer_key, part_code, reconciled_at` _(handstock_reconciliations_uniq)_

**Constraints:**

- `handstock_reconciliations_qty` — `CHECK ((physical_qty >= (0)::numeric))`

**Triggers:** `handstock_reconciliations_bi` → `handstock_reconciliations_bi()` · `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `hsr_insert` | — | `( SELECT has_perm('handstock.reconcile'::text) AS has_perm)` |
| SELECT | `hsr_read` | `(( SELECT can_view_all_calls() AS can_view_all_calls) OR ( SELECT has_perm('data.view_all'::text) AS has_perm) OR (lower(btrim(engineer)) IN ( SELECT lower(btrim(v.n)) AS lower    …` | — |

---

## harness

**Primary key:** _none_ · **Row-level security:** _off_

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `uid` | uuid | yes |  |  |
| 2 | `email` | text | yes |  |  |
| 3 | `admin` | boolean | yes | `false` |  |

**Permissions**

_No policies, RLS off — reachable by anything with table privileges._

---

## help_screenshots

**Primary key:** `section_id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `section_id` | text | **no** |  |  |
| 2 | `image` | text | **no** |  |  |
| 3 | `caption` | text | **no** | `''::text` |  |
| 4 | `updated_by` | uuid | yes |  | → users(id) |
| 5 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 6 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 7 | `sys_created_by` | uuid | yes |  |  |
| 8 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 9 | `sys_updated_by` | uuid | yes |  |  |
| 10 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(help_screenshots_sys_id_key)_

**References:**

- `updated_by` → **users**(`id`) · on delete no action _(help_screenshots_updated_by_fkey)_

**Triggers:** `help_shot_biu` → `help_shot_before_write()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| DELETE | `help_shot_delete` | `is_admin()` | — |
| INSERT | `help_shot_insert` | — | `is_admin()` |
| SELECT | `help_shot_read` | `(auth.role() = 'authenticated'::text)` | — |
| UPDATE | `help_shot_update` | `is_admin()` | `is_admin()` |

---

## indoor_dc_counters

**Primary key:** `period` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `period` | text | **no** |  |  |
| 2 | `last_no` | integer | **no** | `0` |  |

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## indoor_dc_lines

> The lines of an Indoor DC (0321): per job the equipment, then each accessory, QTY 1, each with its PURPOSE. A snapshot taken when the DC was issued, so a re-print is the same challan.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `dc_id` | bigint | **no** |  | → indoor_dcs(id) |
| 3 | `line_no` | integer | **no** |  |  |
| 4 | `job_id` | bigint | **no** |  | → indoor_jobs(id) |
| 5 | `accessory_id` | bigint | yes |  | → indoor_job_accessories(id) |
| 6 | `part_no` | text | **no** | `''::text` |  |
| 7 | `description` | text | **no** | `''::text` |  |
| 8 | `qty` | numeric | **no** | `1` |  |
| 9 | `purpose` | text | **no** | `''::text` |  |
| 10 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 11 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 12 | `sys_created_by` | uuid | yes |  |  |
| 13 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 14 | `sys_updated_by` | uuid | yes |  |  |
| 15 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `dc_id, line_no` _(indoor_dc_lines_dc_id_line_no_key)_ · `dc_id, line_no` _(indoor_dc_lines_dc_id_line_no_key)_ · `sys_id` _(indoor_dc_lines_sys_id_key)_

**References:**

- `accessory_id` → **indoor_job_accessories**(`id`) · on delete set null _(indoor_dc_lines_accessory_id_fkey)_
- `dc_id` → **indoor_dcs**(`id`) · on delete no action _(indoor_dc_lines_dc_id_fkey)_
- `job_id` → **indoor_jobs**(`id`) · on delete no action _(indoor_dc_lines_job_id_fkey)_

**Constraints:**

- `indoor_dc_lines_qty_check` — `CHECK ((qty > (0)::numeric))`

**Triggers:** `no_hard_delete` → `block_hard_delete()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `indoor_dc_lines_read` | `(( SELECT has_perm('mod:/indoor'::text) AS has_perm) OR indoor_dc_names_me(dc_id))` | — |

---

## indoor_dc_release_tickets

**Primary key:** `job_id, tx` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `job_id` | bigint | **no** |  |  |
| 2 | `tx` | bigint | **no** |  |  |
| 3 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 4 | `sys_created_by` | uuid | yes |  |  |
| 5 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 6 | `sys_updated_by` | uuid | yes |  |  |
| 7 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(indoor_dc_release_tickets_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## indoor_dcs

> Indoor_DC -- the Delivery Challan that takes Indoor Service units out of the workshop (0321). One DC, one consignee, one or more jobs. Number IDC-YYMM-NNNN issued by the database. Written only by create_indoor_dc(); never deleted.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `dc_no` | text | **no** |  |  |
| 3 | `dc_date` | date | **no** | `((now() AT TIME ZONE 'Asia/Kolkata'::text))::date` |  |
| 4 | `consignee` | text | **no** | `''::text` |  |
| 5 | `customer_ref` | text | **no** | `''::text` |  |
| 6 | `customer_ref_date` | date | yes |  |  |
| 7 | `mode_of_despatch` | text | **no** | `''::text` |  |
| 8 | `purpose` | text | **no** | `''::text` |  |
| 9 | `issued_by_name` | text | **no** | `''::text` | The creator's name as the profile gave it when the DC was issued -- printed under ISSUED BY (Stores). Stamped from the session; a value sent is discarded. |
| 10 | `created_by` | uuid | yes |  |  |
| 11 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 12 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 13 | `sys_created_by` | uuid | yes |  |  |
| 14 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 15 | `sys_updated_by` | uuid | yes |  |  |
| 16 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 17 | `authorised_by_name` | text | **no** | `''::text` | AUTHORISED BY on the Indoor DC: one of indoor_dc_authorisers() for the issuer, named when the DC was created (0323). That person -- by their User Master name -- or an administrator approves or rejects it. |
| 18 | `approval_status` | text | **no** | `'Pending approval'::text` | Pending approval · Approved · Rejected · Issued before approval · Pending approval (on creation) -> Approved (approve_indoor_dc, which needs every UCN job's visit filed) or Rejected (reject_indoor_dc, which releases the units). Issued before approval = a DC made before 0323 (0323). |
| 19 | `approved_by` | uuid | yes |  |  |
| 20 | `approved_by_name` | text | **no** | `''::text` |  |
| 21 | `approved_at` | timestamp with time zone | yes |  |  |
| 22 | `rejected_by` | uuid | yes |  |  |
| 23 | `rejected_at` | timestamp with time zone | yes |  |  |
| 24 | `rejection_reason` | text | **no** | `''::text` |  |

**Unique:** `dc_no` _(indoor_dcs_dc_no_key)_ · `dc_no` _(indoor_dcs_dc_no_key)_ · `sys_id` _(indoor_dcs_sys_id_key)_

**Referenced by:** `indoor_dc_lines.dc_id`

**Triggers:** `no_hard_delete` → `block_hard_delete()` · `zz_indoor_dcs_stamp` → `indoor_dcs_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `indoor_dcs_read` | `(( SELECT has_perm('mod:/indoor'::text) AS has_perm) OR indoor_dc_may_approve(authorised_by_name))` | — |

---

## indoor_job_accessories

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `job_id` | bigint | **no** |  | → indoor_jobs(id) |
| 3 | `name` | text | **no** | `''::text` |  |
| 4 | `serial` | text | **no** | `''::text` |  |
| 5 | `tag_no` | text | **no** | `''::text` |  |
| 6 | `returned` | boolean | **no** | `false` |  |
| 7 | `note` | text | **no** | `''::text` |  |
| 8 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 9 | `sys_created_by` | uuid | yes |  |  |
| 10 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 11 | `sys_updated_by` | uuid | yes |  |  |
| 12 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 13 | `qty` | numeric | **no** | `1` | How many of this accessory were RECEIVED with the unit (0323). Printed on the Indoor DC line. |

**Unique:** `sys_id` _(indoor_job_accessories_sys_id_key)_

**References:**

- `job_id` → **indoor_jobs**(`id`) · on delete cascade _(indoor_job_accessories_job_id_fkey)_

**Referenced by:** `indoor_dc_lines.accessory_id`

**Constraints:**

- `indoor_job_accessories_qty_positive` — `CHECK ((qty > (0)::numeric))`

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `indoor_job_accessories_write` | `(has_perm('indoor.work'::text) OR has_perm('indoor.receive'::text))` | `(has_perm('indoor.work'::text) OR has_perm('indoor.receive'::text))` |
| SELECT | `indoor_job_accessories_read` | `has_perm('mod:/indoor'::text)` | — |

---

## indoor_job_checks

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `job_id` | bigint | **no** |  | → indoor_jobs(id) |
| 3 | `seq` | integer | **no** | `0` |  |
| 4 | `parameter` | text | **no** | `''::text` |  |
| 5 | `expected` | text | **no** | `''::text` |  |
| 6 | `measured` | text | **no** | `''::text` |  |
| 7 | `verdict` | text | **no** | `''::text` | (empty) · Pass · Fail · N/A |
| 8 | `instrument` | text | **no** | `''::text` |  |
| 9 | `instrument_serial` | text | **no** | `''::text` |  |
| 10 | `calibration_due` | date | yes |  |  |
| 11 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 12 | `sys_created_by` | uuid | yes |  |  |
| 13 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 14 | `sys_updated_by` | uuid | yes |  |  |
| 15 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(indoor_job_checks_sys_id_key)_

**References:**

- `job_id` → **indoor_jobs**(`id`) · on delete cascade _(indoor_job_checks_job_id_fkey)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `indoor_job_checks_write` | `(has_perm('indoor.work'::text) OR has_perm('indoor.receive'::text))` | `(has_perm('indoor.work'::text) OR has_perm('indoor.receive'::text))` |
| SELECT | `indoor_job_checks_read` | `has_perm('mod:/indoor'::text)` | — |

---

## indoor_job_counters

**Primary key:** `yr` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `yr` | smallint | **no** |  |  |
| 2 | `last_no` | integer | **no** | `0` |  |

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## indoor_job_parts

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `job_id` | bigint | **no** |  | → indoor_jobs(id) |
| 3 | `part_code` | text | **no** | `''::text` |  |
| 4 | `description` | text | **no** | `''::text` |  |
| 5 | `qty` | numeric | **no** | `0` |  |
| 6 | `condition_grade` | text | **no** | `''::text` | (empty) · Serviceable · Repairable · Scrap |
| 7 | `destination` | text | **no** | `''::text` |  |
| 8 | `note` | text | **no** | `''::text` |  |
| 9 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 10 | `sys_created_by` | uuid | yes |  |  |
| 11 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 12 | `sys_updated_by` | uuid | yes |  |  |
| 13 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(indoor_job_parts_sys_id_key)_

**References:**

- `job_id` → **indoor_jobs**(`id`) · on delete cascade _(indoor_job_parts_job_id_fkey)_

**Constraints:**

- `indoor_job_parts_qty_check` — `CHECK ((qty >= (0)::numeric))`

**Triggers:** `zz_indoor_job_parts_guard` → `indoor_job_parts_guard()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `indoor_job_parts_write` | `(has_perm('indoor.work'::text) OR has_perm('indoor.receive'::text))` | `(has_perm('indoor.work'::text) OR has_perm('indoor.receive'::text))` |
| SELECT | `indoor_job_parts_read` | `has_perm('mod:/indoor'::text)` | — |

---

## indoor_jobs

> The Indoor Service Register (procedure §4.5). TWO AXES: kind says whose property the unit is, which turns the custody duties of §7.5.10 on or off; activity says what is being done to it. The call (ucn) is OPTIONAL, because a DEMO unit has no call -- which is why this is a register in its own right and not a stage a call can be in.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `job_no` | text | **no** |  |  |
| 3 | `ucn` | text | yes |  |  |
| 4 | `kind` | text | **no** | `'Customer property'::text` | Customer property · DEMO unit · New device |
| 5 | `activity` | text | **no** | `'Repair'::text` | Repair · Rework · Troubleshooting · Salvage · Pre-delivery inspection · Demo · Other |
| 6 | `product_name` | text | **no** | `''::text` |  |
| 7 | `serial` | text | **no** | `''::text` |  |
| 8 | `party_name` | text | yes |  |  |
| 9 | `received_at` | timestamp with time zone | **no** | `now()` |  |
| 10 | `received_by` | uuid | yes |  |  |
| 11 | `condition_on_arrival` | text | **no** | `''::text` |  |
| 12 | `tag_no` | text | **no** | `''::text` |  |
| 13 | `status` | text | **no** | `'Received'::text` | Received · Cleaned · Under repair · Awaiting spares · QC · Ready · Dispatched · Closed · Condemned |
| 14 | `cleaned_at` | timestamp with time zone | yes |  |  |
| 15 | `cleaned_by` | uuid | yes |  |  |
| 16 | `cleaning_wi` | text | **no** | `'WI/SER/01'::text` |  |
| 17 | `cleaning_wi_rev` | text | **no** | `''::text` |  |
| 18 | `work_done` | text | **no** | `''::text` |  |
| 19 | `findings` | text | **no** | `''::text` |  |
| 20 | `qc_result` | text | yes |  | Pass · Fail |
| 21 | `qc_by` | uuid | yes |  |  |
| 22 | `qc_at` | timestamp with time zone | yes |  |  |
| 23 | `qc_notes` | text | **no** | `''::text` |  |
| 24 | `dispatched_at` | timestamp with time zone | yes |  |  |
| 25 | `dispatched_by` | uuid | yes |  |  |
| 26 | `dispatch_ref` | text | **no** | `''::text` |  |
| 27 | `damage_note` | text | **no** | `''::text` |  |
| 28 | `reported_to_customer_at` | timestamp with time zone | yes |  |  |
| 29 | `reported_to_customer_by` | uuid | yes |  |  |
| 30 | `nc_reference` | text | **no** | `''::text` |  |
| 31 | `rework_instruction` | text | **no** | `''::text` |  |
| 32 | `rework_instruction_rev` | text | **no** | `''::text` |  |
| 33 | `rework_authorised_by` | text | **no** | `''::text` |  |
| 34 | `rework_authorised_at` | timestamp with time zone | yes |  |  |
| 35 | `adverse_effect_assessed` | boolean | yes |  |  |
| 36 | `adverse_effect_note` | text | **no** | `''::text` |  |
| 37 | `reverified_by` | text | **no** | `''::text` |  |
| 38 | `reverified_at` | timestamp with time zone | yes |  |  |
| 39 | `reverification_result` | text | yes |  | Pass · Fail |
| 40 | `disposition` | text | yes |  | Released · Scrapped |
| 41 | `condemned_reason` | text | **no** | `''::text` |  |
| 42 | `condemned_by` | uuid | yes |  |  |
| 43 | `condemned_at` | timestamp with time zone | yes |  |  |
| 44 | `decontaminated` | boolean | **no** | `false` |  |
| 45 | `disposal_method` | text | **no** | `''::text` |  |
| 46 | `disposal_ref` | text | **no** | `''::text` |  |
| 47 | `customer_informed` | boolean | **no** | `false` |  |
| 48 | `source_ref` | text | **no** | `''::text` |  |
| 49 | `checklist_ref` | text | **no** | `''::text` |  |
| 50 | `checklist_rev` | text | **no** | `''::text` |  |
| 51 | `firmware_version` | text | **no** | `''::text` |  |
| 52 | `accessories_per_packing_list` | boolean | yes |  |  |
| 53 | `pdi_result` | text | yes |  | Pass · Pass with observation · Fail |
| 54 | `released_by` | uuid | yes |  |  |
| 55 | `released_at` | timestamp with time zone | yes |  |  |
| 56 | `held_reason` | text | **no** | `''::text` |  |
| 57 | `demo_for_party` | text | **no** | `''::text` |  |
| 58 | `requested_by` | text | **no** | `''::text` |  |
| 59 | `expected_out` | date | yes |  |  |
| 60 | `expected_return` | date | yes |  |  |
| 61 | `actual_out` | date | yes |  |  |
| 62 | `actual_return` | date | yes |  |  |
| 63 | `custody_holder` | text | **no** | `''::text` |  |
| 64 | `condition_out` | text | **no** | `''::text` |  |
| 65 | `condition_back` | text | **no** | `''::text` |  |
| 66 | `consumables_used` | text | **no** | `''::text` |  |
| 67 | `demo_outcome` | text | yes |  | Converted · Returned · Damaged · Lost |
| 68 | `sale_ref` | text | **no** | `''::text` |  |
| 69 | `activity_note` | text | **no** | `''::text` |  |
| 70 | `created_by` | uuid | yes |  |  |
| 71 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 72 | `updated_by` | uuid | yes |  |  |
| 73 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 74 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 75 | `sys_created_by` | uuid | yes |  |  |
| 76 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 77 | `sys_updated_by` | uuid | yes |  |  |
| 78 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 79 | `field_report_no` | text | **no** | `''::text` |  |
| 80 | `engineer_name` | text | **no** | `''::text` |  |
| 81 | `customer_place` | text | **no** | `''::text` |  |
| 82 | `problem_reported` | text | **no** | `''::text` |  |
| 83 | `indoor_report_no` | text | **no** | `''::text` |  |
| 84 | `dc_date` | date | yes |  |  |
| 85 | `remarks` | text | **no** | `''::text` |  |
| 86 | `cover` | text | **no** | `''::text` | R/SER/07 "Status": the machine's COVER (WGP / OGP / CMC / AMC, cover_code()), read from the Product Database when the job is received or its product/serial changes, and editable. Not the workflow stage, which is `status`. |
| 87 | `verified_by` | uuid | yes |  | R/SER/07 "Verified By": stamped from the session by indoor_jobs_guard() (0320) for a holder of indoor.verify, once the job is Dispatched, Closed or Condemned. A value the browser sends is discarded. |
| 88 | `verified_at` | timestamp with time zone | yes |  |  |
| 89 | `standard_complaint` | text | **no** | `''::text` | The call's Standard Complaint as it read when the unit was received from that call (0323). Shown read-only beside Problem Reported. |
| 90 | `report_file_url` | text | **no** | `''::text` | The uploaded Indoor Service Report (stage 4), filed in Drive as "<Indoor Service Report No>_<original file name>". Refused until the unit is cleaned and without a report number; who and when are stamped (0323). |
| 91 | `report_file_name` | text | **no** | `''::text` |  |
| 92 | `report_uploaded_by` | uuid | yes |  |  |
| 93 | `report_uploaded_at` | timestamp with time zone | yes |  |  |
| 94 | `visit_draft` | jsonb | yes |  | For a job with a UCN: the Visit Entry answers captured with the report upload, a DRAFT. Filed against the UCN by the Visit Entry's own save path when the Indoor DC is issued (0323). |
| 95 | `visit_date` | date | yes |  |  |
| 96 | `visit_uid` | text | yes |  | The reports row (visit) filed against the UCN from this job's draft (0323). Must name a visit of this job's UCN. |
| 97 | `visit_filed_at` | timestamp with time zone | yes |  | When the drafted visit was filed in full -- the visit, its spares and its feedback (0323). Stamped; create_indoor_dc() requires it for a job with a UCN. |
| 98 | `call_status` | text | **no** | `''::text` | (empty) · Solved - Report Completed · Unsolved · Solved - Report Pending |
| 99 | `call_pending_reason` | text | **no** | `''::text` |  |

**Unique:** `job_no` _(indoor_jobs_job_no_key)_ · `job_no` _(indoor_jobs_job_no_key)_ · `sys_id` _(indoor_jobs_sys_id_key)_

**Referenced by:** `indoor_dc_lines.job_id` · `indoor_job_accessories.job_id` · `indoor_job_checks.job_id` · `indoor_job_parts.job_id` · `indoor_pdt.job_id`

**Constraints:**

- `indoor_jobs_other_needs_note` — `CHECK (((activity <> 'Other'::text) OR (btrim(activity_note) <> ''::text)))`
- `indoor_jobs_condemned_needs_reason` — `CHECK (((status <> 'Condemned'::text) OR (btrim(condemned_reason) <> ''::text)))`

**Triggers:** `indoor_job_visit_by_approval` → `indoor_job_visit_by_approval()` · `indoor_report_keeps_its_number` → `indoor_report_keeps_its_number()` · `zy_indoor_jobs_call_status` → `indoor_jobs_call_status()` · `zz_indoor_jobs_guard` → `indoor_jobs_guard()` · `zz_indoor_jobs_stamp` → `indoor_jobs_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `indoor_insert` | — | `has_perm('indoor.receive'::text)` |
| SELECT | `indoor_read` | `(( SELECT has_perm('mod:/indoor'::text) AS has_perm) OR indoor_job_on_my_dc(dispatch_ref))` | — |
| UPDATE | `indoor_update` | `(has_perm('indoor.receive'::text) OR has_perm('indoor.work'::text) OR has_perm('indoor.qc'::text) OR has_perm('indoor.dispatch'::text) OR has_perm('indoor.condemn'::text))` | `(has_perm('indoor.receive'::text) OR has_perm('indoor.work'::text) OR has_perm('indoor.qc'::text) OR has_perm('indoor.dispatch'::text) OR has_perm('indoor.condemn'::text))` |

---

## indoor_pdt

> R/SER/QC/007 PRE DELIVERY TESTING, one row per indoor job (0320). Owed by a DEMO unit whose product line is imported (indoor_job_is_imported): such a unit is not Dispatched or Closed until every field here is filled, the inspector has signed, and checks 1-5 all read OK.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `job_id` | bigint | **no** |  | → indoor_jobs(id) |
| 3 | `test_date` | date | yes |  |  |
| 4 | `measuring_equipment_id` | text | **no** | `''::text` |  |
| 5 | `software_version` | text | **no** | `''::text` |  |
| 6 | `hv` | text | **no** | `''::text` |  |
| 7 | `ht` | text | **no** | `''::text` |  |
| 8 | `check1` | text | yes |  | OK · NOT OK |
| 9 | `check2` | text | yes |  | OK · NOT OK |
| 10 | `check3` | text | yes |  | OK · NOT OK |
| 11 | `check4` | text | yes |  | OK · NOT OK |
| 12 | `check5` | text | yes |  | OK · NOT OK |
| 13 | `cmv_vte_21` | numeric | yes |  |  |
| 14 | `cmv_vte_60` | numeric | yes |  |  |
| 15 | `cmv_vte_100` | numeric | yes |  |  |
| 16 | `cmv_peep_21` | numeric | yes |  |  |
| 17 | `cmv_peep_60` | numeric | yes |  |  |
| 18 | `cmv_peep_100` | numeric | yes |  |  |
| 19 | `cmv_o2_21` | numeric | yes |  |  |
| 20 | `cmv_o2_60` | numeric | yes |  |  |
| 21 | `cmv_o2_100` | numeric | yes |  |  |
| 22 | `pcmv_pip_21` | numeric | yes |  |  |
| 23 | `pcmv_pip_60` | numeric | yes |  |  |
| 24 | `pcmv_pip_100` | numeric | yes |  |  |
| 25 | `pcmv_peep_21` | numeric | yes |  |  |
| 26 | `pcmv_peep_60` | numeric | yes |  |  |
| 27 | `pcmv_peep_100` | numeric | yes |  |  |
| 28 | `pcmv_o2_21` | numeric | yes |  |  |
| 29 | `pcmv_o2_60` | numeric | yes |  |  |
| 30 | `pcmv_o2_100` | numeric | yes |  |  |
| 31 | `inspected_by` | uuid | yes |  |  |
| 32 | `inspector_name` | text | **no** | `''::text` |  |
| 33 | `inspector_designation` | text | **no** | `''::text` |  |
| 34 | `inspected_at` | timestamp with time zone | yes |  |  |
| 35 | `created_by` | uuid | yes |  |  |
| 36 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 37 | `updated_by` | uuid | yes |  |  |
| 38 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 39 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 40 | `sys_created_by` | uuid | yes |  |  |
| 41 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 42 | `sys_updated_by` | uuid | yes |  |  |
| 43 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `job_id` _(indoor_pdt_job_id_key)_ · `job_id` _(indoor_pdt_job_id_key)_ · `sys_id` _(indoor_pdt_sys_id_key)_

**References:**

- `job_id` → **indoor_jobs**(`id`) · on delete cascade _(indoor_pdt_job_id_fkey)_

**Triggers:** `zz_indoor_pdt_stamp` → `indoor_pdt_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `indoor_pdt_insert` | — | `(( SELECT has_perm('indoor.work'::text) AS has_perm) OR ( SELECT has_perm('indoor.receive'::text) AS has_perm))` |
| SELECT | `indoor_pdt_read` | `( SELECT has_perm('mod:/indoor'::text) AS has_perm)` | — |
| UPDATE | `indoor_pdt_update` | `(( SELECT has_perm('indoor.work'::text) AS has_perm) OR ( SELECT has_perm('indoor.receive'::text) AS has_perm))` | `(( SELECT has_perm('indoor.work'::text) AS has_perm) OR ( SELECT has_perm('indoor.receive'::text) AS has_perm))` |

---

## inst_call_repair_log

> Every INST Call value 0234 changed, with the value it replaced. Kept so the repair is reversible and checkable.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `sale_item_id` | bigint | **no** |  |  |
| 3 | `sa_number` | text | **no** | `''::text` |  |
| 4 | `product_name` | text | **no** | `''::text` |  |
| 5 | `serial_number` | text | **no** | `''::text` |  |
| 6 | `old_value` | text | **no** | `''::text` |  |
| 7 | `new_value` | text | **no** | `''::text` |  |
| 8 | `why` | text | **no** | `''::text` |  |
| 9 | `changed_at` | timestamp with time zone | **no** | `now()` |  |
| 10 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 11 | `sys_created_by` | uuid | yes |  |  |
| 12 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 13 | `sys_updated_by` | uuid | yes |  |  |
| 14 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(inst_call_repair_log_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `inst_call_repair_log_read` | `is_admin()` | — |

---

## installation_calls

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_split_id_seq'::regclass)` |  |
| 2 | `ucn` | text | yes |  |  |
| 3 | `call_number` | text | yes | `''::text` |  |
| 4 | `reg_date` | date | yes |  |  |
| 5 | `complaint_date` | date | yes |  |  |
| 6 | `party_name` | text | yes | `''::text` |  |
| 7 | `city` | text | yes | `''::text` |  |
| 8 | `state` | text | yes | `''::text` |  |
| 9 | `product_name` | text | yes | `''::text` |  |
| 10 | `serial` | text | yes | `''::text` |  |
| 11 | `item_status` | text | yes | `''::text` |  |
| 12 | `warranty_number` | text | yes | `''::text` |  |
| 13 | `warranty_start` | date | yes |  |  |
| 14 | `warranty_end` | date | yes |  |  |
| 15 | `contract_number` | text | yes | `''::text` |  |
| 16 | `contract_start` | date | yes |  |  |
| 17 | `contract_end` | date | yes |  |  |
| 18 | `contract_type` | text | yes | `''::text` |  |
| 19 | `call_type` | text | yes | `'FIELD'::text` |  |
| 20 | `standard_complaint` | text | yes | `''::text` | master: complaint (Standard Complaint) |
| 21 | `complaint_reported` | text | yes | `''::text` |  |
| 22 | `allocated_to` | text | yes | `''::text` |  |
| 23 | `allocated_to_email` | text | yes | `''::text` |  |
| 24 | `breakdown_date` | date | yes |  |  |
| 25 | `person_calling` | text | yes | `''::text` |  |
| 26 | `public_health_threat` | text | yes | `''::text` |  |
| 27 | `death` | text | yes | `''::text` |  |
| 28 | `serious_incident` | text | yes | `''::text` |  |
| 29 | `mode_of_reporting` | text | yes | `''::text` |  |
| 30 | `customer_name` | text | yes | `''::text` |  |
| 31 | `customer_number` | text | yes | `''::text` |  |
| 32 | `customer_designation` | text | yes | `''::text` |  |
| 33 | `email_address` | text | yes | `''::text` |  |
| 34 | `status` | text | yes | `'Registered'::text` |  |
| 35 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 36 | `created_by` | uuid | yes |  | → users(id) |
| 37 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 38 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 39 | `last_status` | text | yes | `''::text` |  |
| 40 | `last_visit_at` | timestamp with time zone | yes |  |  |
| 41 | `open_state` | text | yes |  |  |
| 42 | `added_on` | date | yes |  |  |
| 43 | `reg_at` | timestamp with time zone | yes |  |  |
| 44 | `reopened_at` | timestamp with time zone | yes |  |  |
| 45 | `reopen_count` | integer | **no** | `0` |  |
| 46 | `cancelled_at` | timestamp with time zone | yes |  |  |
| 47 | `cancel_reason` | text | **no** | `''::text` |  |
| 48 | `cancelled_by` | uuid | yes |  |  |
| 49 | `actual_created_by` | uuid | yes |  | → users(id) |
| 50 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 51 | `sys_created_by` | uuid | yes |  |  |
| 52 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 53 | `sys_updated_by` | uuid | yes |  |  |
| 54 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `ucn` _(installation_calls_ucn_key)_ · `sys_id` _(installation_calls_sys_id_key)_ · `ucn` _(installation_calls_ucn_key)_

**References:**

- `actual_created_by` → **users**(`id`) · on delete no action _(installation_calls_actual_created_by_fkey)_
- `created_by` → **users**(`id`) · on delete no action _(installation_calls_created_by_fkey)_

**Constraints:**

- `installation_calls_type_ck` — `CHECK ((call_table_for(call_type) = 'installation'::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `call_open_state_t` → `call_open_state_stamp()` · `calls_biu` → `calls_before_insert()` · `installation_call_not_for_dealer` → `installation_call_not_for_dealer()` · `installation_calls_cover_code` → `cover_code_stamp()` · `no_hard_delete` → `block_hard_delete()` · `notify_alloc` → `notify_call_allotted()` · `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `spare_requests_follow_call` → `spare_requests_follow_call()` · `zz_calls_allot_guard` → `calls_allot_guard()` · `zz_calls_edit_section_guard` → `calls_edit_section_guard()` · `zz_calls_stamp_creator` → `calls_stamp_creator()` · `zz_install_call_registers_requests` → `install_call_registers_requests()` · `zz_install_start_to_product` → `install_start_to_product()` · `zz_pdv2_stale` → `pdv2_mark_stale()` · `zz_pdv3_sync_d` → `pd3_on_change()` · `zz_pdv3_sync_i` → `pd3_on_change()` · `zz_pdv3_sync_u` → `pd3_on_change()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `calls_insert` | — | `has_perm('install.create'::text)` |
| SELECT | `calls_scoped_read` | `(( SELECT has_perm('calls.view'::text) AS has_perm) AND (( SELECT can_view_all_calls() AS can_view_all_calls) OR (created_by = ( SELECT auth.uid() AS uid)) OR (actual_created_by = …` | — |
| UPDATE | `calls_update` | `(( SELECT (has_perm('install.edit.complaint'::text) OR has_perm('install.edit.customer'::text) OR has_perm('install.edit.vigilance'::text) OR has_perm('install.edit.contact'::text)…` | `(( SELECT (has_perm('install.edit.complaint'::text) OR has_perm('install.edit.customer'::text) OR has_perm('install.edit.vigilance'::text) OR has_perm('install.edit.contact'::text)…` |

---

## installation_warranty_starts

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('installation_warranty_starts_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `ucn_key` | text _(generated)_ | yes |  |  |
| 4 | `call_number` | text | **no** | `''::text` |  |
| 5 | `product_name` | text | **no** | `''::text` |  |
| 6 | `serial` | text | **no** | `''::text` |  |
| 7 | `machine_key` | text _(generated)_ | yes |  |  |
| 8 | `party_name` | text | **no** | `''::text` |  |
| 9 | `reg_date` | date | yes |  |  |
| 10 | `warranty_choice` | text | **no** | `''::text` |  |
| 11 | `call_solved_at` | timestamp with time zone | yes |  |  |
| 12 | `solved_date` | date | yes |  |  |
| 13 | `warranty_start` | date | yes |  |  |
| 14 | `warranty_end` | date | yes |  |  |
| 15 | `period_months` | numeric | yes |  |  |
| 16 | `engineer` | text | **no** | `''::text` |  |
| 17 | `visit_at` | timestamp with time zone | yes |  |  |
| 18 | `remarks` | text | **no** | `''::text` |  |
| 19 | `source` | text | **no** | `'RITHI'::text` |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 22 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 28 | `visit_entry_at` | timestamp with time zone | yes |  | The installation call's Visit Entry Date as loaded (0529). Product Database 3.0 dates a solved installation by it, else by the solving visit entered in RITHI. |

**Unique:** `sys_id` _(installation_warranty_starts_sys_id_key)_ · `ucn_key` _(installation_warranty_starts_ucn_key)_

**Triggers:** `installation_warranty_starts_biu` → `installation_warranty_starts_biu()` · `zz_installation_warranty_to_product` → `installation_warranty_to_product()` · `zz_pdv3_sync_d` → `pd3_on_change()` · `zz_pdv3_sync_i` → `pd3_on_change()` · `zz_pdv3_sync_u` → `pd3_on_change()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| INSERT | `iws_insert` | — | `( SELECT has_perm('bulk.upload'::text) AS has_perm)` |
| SELECT | `iws_read` | `(auth.role() = 'authenticated'::text)` | — |
| UPDATE | `iws_update` | `( SELECT has_perm('bulk.upload'::text) AS has_perm)` | `( SELECT has_perm('bulk.upload'::text) AS has_perm)` |

---

## kb_articles

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `title` | text | **no** |  |  |
| 3 | `body` | text | **no** |  |  |
| 4 | `category` | text | yes | `''::text` |  |
| 5 | `product` | text | yes | `''::text` |  |
| 6 | `tags` | text | yes | `''::text` |  |
| 7 | `attachments` | jsonb | **no** | `'[]'::jsonb` |  |
| 8 | `author_name` | text | yes | `''::text` |  |
| 9 | `author_email` | text | yes | `''::text` |  |
| 10 | `created_by` | uuid | yes |  | → users(id) |
| 11 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 12 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 13 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 14 | `sys_created_by` | uuid | yes |  |  |
| 15 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 16 | `sys_updated_by` | uuid | yes |  |  |
| 17 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(kb_articles_sys_id_key)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(kb_articles_created_by_fkey)_

**Triggers:** `kb_biu` → `kb_before_write()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `kb_delete` | `((created_by = auth.uid()) OR is_admin())` | — |
| INSERT | `kb_insert` | — | `(( SELECT my_role() AS my_role) IS NOT NULL)` |
| SELECT | `kb_read` | `(( SELECT my_role() AS my_role) IS NOT NULL)` | — |
| UPDATE | `kb_update` | `((created_by = auth.uid()) OR is_admin())` | `((created_by = auth.uid()) OR is_admin())` |

---

## master_lists

**Primary key:** `key` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `key` | text | **no** |  |  |
| 2 | `label` | text | **no** |  |  |
| 3 | `value_label` | text | **no** | `'Value'::text` |  |
| 4 | `columns` | jsonb | **no** | `'[]'::jsonb` |  |
| 5 | `sort_order` | integer | **no** | `100` |  |
| 6 | `active` | boolean | **no** | `true` |  |
| 7 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 8 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 9 | `sys_created_by` | uuid | yes |  |  |
| 10 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 11 | `sys_updated_by` | uuid | yes |  |  |
| 12 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(master_lists_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `master_lists_write` | `( SELECT has_perm('masters.edit.records'::text) AS has_perm)` | `( SELECT has_perm('masters.edit.records'::text) AS has_perm)` |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| SELECT | `master_lists_read` | `(auth.role() = 'authenticated'::text)` | — |

---

## masters

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `name` | text | **no** |  |  |
| 3 | `value` | text | **no** |  |  |
| 4 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 5 | `added_on` | date | yes |  |  |
| 6 | `added_by` | text | yes | `''::text` |  |
| 7 | `active` | boolean | **no** | `true` |  |
| 8 | `stage_key` | text _(generated)_ | yes |  |  |
| 9 | `product_key` | text _(generated)_ | yes |  |  |
| 10 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 11 | `sys_created_by` | uuid | yes |  |  |
| 12 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 13 | `sys_updated_by` | uuid | yes |  |  |
| 14 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `name, value, stage_key, product_key` _(masters_name_value_keys_uniq)_ · `sys_id` _(masters_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| DELETE | `masters_delete` | `(has_perm('masters.edit.records'::text) OR has_perm((('master.'::text \|\| COALESCE(name, ''::text)) \|\| '.delete'::text)))` | — |
| INSERT | `masters_insert` | — | `(has_perm('masters.edit.records'::text) OR has_perm((('master.'::text \|\| COALESCE(name, ''::text)) \|\| '.add'::text)) OR has_perm((('master.'::text \|\| COALESCE(name, ''::text)) \|\| '…` |
| SELECT | `masters_read` | `(( SELECT auth.role() AS role) = 'authenticated'::text)` | — |
| UPDATE | `masters_update` | `(has_perm('masters.edit.records'::text) OR has_perm((('master.'::text \|\| COALESCE(name, ''::text)) \|\| '.edit'::text)))` | `(has_perm('masters.edit.records'::text) OR has_perm((('master.'::text \|\| COALESCE(name, ''::text)) \|\| '.edit'::text)))` |

---

## material_return_counters

**Primary key:** `period` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `period` | text | **no** |  |  |
| 2 | `last_no` | integer | **no** | `0` |  |

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## material_returns

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `uid` | text | **no** |  |  |
| 3 | `row_no` | integer | yes |  |  |
| 4 | `mrn_no` | text | yes | `''::text` |  |
| 5 | `mrn_date` | date | yes |  |  |
| 6 | `engineer` | text | **no** | `''::text` |  |
| 7 | `engineer_email` | text | yes | `''::text` |  |
| 8 | `part` | text | **no** | `''::text` |  |
| 9 | `item_code` | text | yes | `''::text` |  |
| 10 | `item_name` | text | yes | `''::text` |  |
| 11 | `good_qty` | numeric | **no** | `0` |  |
| 12 | `defective_qty` | numeric | **no** | `0` |  |
| 13 | `customer_name` | text | yes | `''::text` |  |
| 14 | `report_no` | text | yes | `''::text` |  |
| 15 | `removed_from_equipment` | text | yes | `''::text` |  |
| 16 | `handstock_note` | text | yes | `''::text` |  |
| 17 | `remarks` | text | yes | `''::text` |  |
| 18 | `source` | text | yes | `'app'::text` |  |
| 19 | `returned_at` | timestamp with time zone | **no** | `now()` |  |
| 20 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 21 | `created_by` | uuid | yes | `auth.uid()` | → users(id) |
| 22 | `extra` | jsonb | **no** | `'{}'::jsonb` | Everything the source export carried that has no field of its own, kept as written. |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(material_returns_sys_id_key)_ · `uid, part_code(part), COALESCE(row_no, 0)` _(material_returns_uid_part_idx)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(material_returns_created_by_fkey)_

**Constraints:**

- `material_returns_qty_positive` — `CHECK (((COALESCE(good_qty, (0)::numeric) + COALESCE(defective_qty, (0)::numeric)) > (0)::numeric))`

**Triggers:** `a_import_marker_needs_importer` → `import_marker_needs_importer()` · `material_return_is_own_stock` → `material_return_is_own_stock()` · `material_returns_assign_row_no` → `material_returns_assign_row_no()` · `material_returns_check_stock` → `material_returns_check_stock()` · `material_returns_immutable` → `material_returns_immutable()` · `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `mr_delete` | `is_admin()` | — |
| INSERT | `mr_insert` | — | `(has_perm('stock.return'::text) AND (is_admin() OR has_perm('stock.return.others'::text) OR (lower(COALESCE(engineer_email, ''::text)) = lower(auth.email()))))` |
| SELECT | `mr_read` | `(( SELECT can_view_all_calls() AS can_view_all_calls) OR (created_by = ( SELECT auth.uid() AS uid)) OR (lower(COALESCE(engineer_email, ''::text)) = lower(( SELECT auth.email() AS e…` | — |

---

## notifications

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `recipient_id` | uuid | yes |  | → users(id) |
| 3 | `recipient_email` | text | yes | `''::text` |  |
| 4 | `kind` | text | yes | `''::text` |  |
| 5 | `title` | text | **no** |  |  |
| 6 | `body` | text | yes | `''::text` |  |
| 7 | `link` | text | yes | `''::text` |  |
| 8 | `read` | boolean | **no** | `false` |  |
| 9 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 10 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 11 | `sys_created_by` | uuid | yes |  |  |
| 12 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 13 | `sys_updated_by` | uuid | yes |  |  |
| 14 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(notifications_sys_id_key)_

**References:**

- `recipient_id` → **users**(`id`) · on delete no action _(notifications_recipient_id_fkey)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `notif_read` | `(recipient_id = auth.uid())` | — |
| UPDATE | `notif_update` | `(recipient_id = auth.uid())` | `(recipient_id = auth.uid())` |

---

## objective_cutoffs

> One cut-off date per month per year, shared by every objective: a call counts as closed if it was VISITED on or before this date. A month with no row measures to the end of its own period. Written only through set_objective_cutoff().

**Primary key:** `year, month` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `year` | integer | **no** |  |  |
| 2 | `month` | integer | **no** |  |  |
| 3 | `cutoff_date` | date | **no** |  |  |
| 4 | `updated_by` | uuid | yes |  |  |
| 5 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 6 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 7 | `sys_created_by` | uuid | yes |  |  |
| 8 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 9 | `sys_updated_by` | uuid | yes |  |  |
| 10 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(objective_cutoffs_sys_id_key)_

**Constraints:**

- `objective_cutoffs_month_check` — `CHECK (((month >= 1) AND (month <= 12)))`

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `oc_read` | `(has_perm('calls.view'::text) OR has_perm('reports.view'::text))` | — |

---

## objective_settings

**Primary key:** `key` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `key` | text | **no** |  |  |
| 2 | `label` | text | **no** |  |  |
| 3 | `value` | integer | **no** |  |  |
| 4 | `unit` | text | **no** | `'months'::text` |  |
| 5 | `sort_order` | integer | **no** | `0` |  |
| 6 | `updated_by` | uuid | yes |  |  |
| 7 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 8 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 9 | `sys_created_by` | uuid | yes |  |  |
| 10 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 11 | `sys_updated_by` | uuid | yes |  |  |
| 12 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(objective_settings_sys_id_key)_

**Constraints:**

- `objective_settings_value_check` — `CHECK (((value >= 1) AND (value <= 120)))`

**Triggers:** `record_audit_u` → `record_audit_fn()` · `zz_objective_settings_stamp` → `objective_settings_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| SELECT | `os_read` | `true` | — |
| UPDATE | `os_update` | `( SELECT has_perm('objective.manage'::text) AS has_perm)` | `( SELECT has_perm('objective.manage'::text) AS has_perm)` |

---

## old_installation_details

> Old Installation Details used for Warranty Start Date (0530): the AppSheet InstallationDetails export, loaded by Bulk Uploads. Kept apart from installation_warranty_starts, which RITHI writes itself.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('old_installation_details_id_seq'::regclass)` |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `ucn_key` | text _(generated)_ | yes |  |  |
| 4 | `call_number` | text | **no** | `''::text` |  |
| 5 | `product_name` | text | **no** | `''::text` |  |
| 6 | `serial` | text | **no** | `''::text` |  |
| 7 | `machine_key` | text _(generated)_ | yes |  |  |
| 8 | `party_name` | text | **no** | `''::text` |  |
| 9 | `reg_date` | date | yes |  |  |
| 10 | `warranty_choice` | text | **no** | `''::text` |  |
| 11 | `call_solved_at` | timestamp with time zone | yes |  |  |
| 12 | `solved_date` | date | yes |  |  |
| 13 | `warranty_start` | date | yes |  |  |
| 14 | `warranty_end` | date | yes |  |  |
| 15 | `period_months` | numeric | yes |  |  |
| 16 | `engineer` | text | **no** | `''::text` |  |
| 17 | `visit_at` | timestamp with time zone | yes |  |  |
| 18 | `visit_entry_at` | timestamp with time zone | yes |  |  |
| 19 | `remarks` | text | **no** | `''::text` |  |
| 20 | `item_details` | text | yes |  |  |
| 21 | `item_details_2` | text | yes |  |  |
| 22 | `entry_timestamp` | timestamp with time zone | yes |  |  |
| 23 | `city` | text | yes |  |  |
| 24 | `state` | text | yes |  |  |
| 25 | `item_status` | text | yes |  |  |
| 26 | `sa_number` | text | yes |  |  |
| 27 | `old_warranty_start` | date | yes |  |  |
| 28 | `old_warranty_end` | date | yes |  |  |
| 29 | `call_type` | text | yes |  |  |
| 30 | `standard_complaint` | text | yes |  |  |
| 31 | `complaint_reported` | text | yes |  |  |
| 32 | `call_allocated_to` | text | yes |  |  |
| 33 | `export_warranty_start` | date | yes |  |  |
| 34 | `export_warranty_years` | numeric | yes |  |  |
| 35 | `export_warranty_end` | date | yes |  |  |
| 36 | `pm_visits` | numeric | yes |  |  |
| 37 | `item_code` | text | yes |  |  |
| 38 | `product_details` | text | yes |  |  |
| 39 | `sold_through` | text | yes |  |  |
| 40 | `call_status` | text | yes |  |  |
| 41 | `report` | text | yes |  |  |
| 42 | `report_available` | text | yes |  |  |
| 43 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 44 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 45 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 46 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 47 | `sys_created_by` | uuid | yes |  |  |
| 48 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 49 | `sys_updated_by` | uuid | yes |  |  |
| 50 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(old_installation_details_sys_id_key)_ · `ucn_key` _(old_installation_details_ucn_key)_

**Triggers:** `old_installation_details_biu` → `old_installation_details_biu()` · `zz_old_installation_to_product` → `old_installation_to_product()` · `zz_pdv3_sync_d` → `pd3_on_change()` · `zz_pdv3_sync_i` → `pd3_on_change()` · `zz_pdv3_sync_u` → `pd3_on_change()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `oid_insert` | — | `( SELECT has_perm('bulk.upload'::text) AS has_perm)` |
| SELECT | `oid_read` | `((auth.uid() IS NOT NULL) AND (EXISTS ( SELECT 1    FROM profiles p   WHERE (p.id = auth.uid()))))` | — |
| UPDATE | `oid_update` | `( SELECT has_perm('bulk.upload'::text) AS has_perm)` | `( SELECT has_perm('bulk.upload'::text) AS has_perm)` |

---

## one_time_data_fixes

**Primary key:** `name` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `name` | text | **no** |  |  |
| 2 | `applied_at` | timestamp with time zone | **no** | `now()` |  |
| 3 | `note` | text | **no** | `''::text` |  |
| 4 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 5 | `sys_created_by` | uuid | yes |  |  |
| 6 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 7 | `sys_updated_by` | uuid | yes |  |  |
| 8 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(one_time_data_fixes_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## one_time_fixes_done

**Primary key:** `name` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `name` | text | **no** |  |  |
| 2 | `applied_at` | timestamp with time zone | **no** | `now()` |  |
| 3 | `detail` | text | yes |  |  |
| 4 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 5 | `sys_created_by` | uuid | yes |  |  |
| 6 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 7 | `sys_updated_by` | uuid | yes |  |  |
| 8 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(one_time_fixes_done_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## ownership_transfers

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `serial_number` | text | **no** |  |  |
| 3 | `item_name` | text | **no** | `''::text` |  |
| 4 | `from_party` | text | **no** | `''::text` |  |
| 5 | `to_party` | text | **no** |  |  |
| 6 | `transfer_date` | date | yes |  |  |
| 7 | `reference_no` | text | **no** | `''::text` | The OT number: OT + the next number after the highest on file, given by the database on insert when none is sent (0391). |
| 8 | `reason` | text | **no** | `''::text` |  |
| 9 | `remarks` | text | **no** | `''::text` |  |
| 10 | `document_url` | text | **no** | `''::text` |  |
| 11 | `recorded_by` | uuid | yes |  | → users(id) |
| 12 | `recorded_by_name` | text | **no** | `''::text` |  |
| 13 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 14 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 15 | `extra` | jsonb | **no** | `'{}'::jsonb` | Everything the source export carried that has no field of its own, kept as written. |
| 16 | `transferred_at` | timestamp with time zone | yes | `now()` | When this transfer was RECORDED, to the second. transfer_date is the day the machine changed hands; these differ and both are kept. Used to order a transfer against a sale entry. |
| 17 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 18 | `sys_created_by` | uuid | yes |  |  |
| 19 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 20 | `sys_updated_by` | uuid | yes |  |  |
| 21 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 22 | `sold_through` | text | **no** | `''::text` |  |
| 23 | `warranty_start` | date | yes |  | A fresh warranty given to the new owner on this transfer (0383); blank keeps the machine's warranty. Months entered; years and end worked out. |
| 24 | `warranty_months` | numeric | yes |  |  |
| 25 | `warranty_years` | numeric | yes |  |  |
| 26 | `warranty_end` | date | yes |  |  |
| 27 | `invoice_no` | text | **no** | `''::text` |  |
| 28 | `invoice_date` | date | yes |  |  |
| 29 | `attachments` | jsonb | **no** | `'[]'::jsonb` | Files kept with the transfer: a list of {name, url, at, by}, uploaded to the "Ownership Transfers" Drive folder (0391). |
| 30 | `transfer_at` | timestamp with time zone | yes |  | The Transfer Date WITH its time, as the AppSheet export carries it (0529). transfer_date keeps the day; transferred_at is when RITHI recorded the row. |
| 31 | `priority` | numeric | yes |  |  |
| 32 | `item_details_long` | text | yes |  |  |
| 33 | `item_details` | text | yes |  |  |
| 34 | `item_code` | text | yes |  |  |
| 35 | `product_details` | text | yes |  |  |
| 36 | `export_sold_through` | text | yes |  | The export's "Sold Through", as written (0531). sold_through is worked out from the From party (0328). |
| 37 | `sa_number` | text | yes |  |  |
| 38 | `export_warranty_start` | date | yes |  | The export's "Warranty Start Date", as written (0531). The upload also loads it as the transfer's warranty (warranty_start, 0383), where it has a period in months. |
| 39 | `export_warranty_years` | numeric | yes |  |  |
| 40 | `export_warranty_end` | date | yes |  |  |
| 41 | `pm_visits` | numeric | yes |  |  |
| 42 | `export_warranty_months` | numeric | yes |  |  |
| 43 | `source_added_by` | text | yes |  |  |
| 44 | `sa_start_date` | date | yes |  | The export's "StartDate(SA)": the sale's warranty start as the export showed it (0531). |
| 45 | `sa_period_years` | numeric | yes |  |  |
| 46 | `sa_end_date` | date | yes |  |  |
| 47 | `check1` | text | yes |  |  |
| 48 | `check2` | text | yes |  |  |
| 49 | `state` | text | yes |  |  |
| 50 | `city` | text | yes |  |  |
| 51 | `engineer` | text | yes |  |  |
| 52 | `add_call` | text | yes |  |  |
| 53 | `inst_call` | text | yes |  |  |
| 54 | `correction_note` | text | **no** | `''::text` |  |

**Unique:** `reference_no, serial_number` _(ownership_transfer_key_uniq)_ · `sys_id` _(ownership_transfers_sys_id_key)_

**References:**

- `recorded_by` → **users**(`id`) · on delete no action _(ownership_transfers_recorded_by_fkey)_

**Constraints:**

- `ownership_transfer_parties_differ` — `CHECK ((btrim(lower(from_party)) IS DISTINCT FROM btrim(lower(to_party))))`

**Triggers:** `ownership_transfer_a_timestamp` → `ownership_transfer_timestamp()` · `ownership_transfer_aiu` → `ownership_transfer_move()` · `ownership_transfer_biu` → `ownership_transfer_apply()` · `ownership_transfer_carries_warranty` → `ownership_transfer_carries_warranty()` · `ownership_transfer_number` → `ownership_transfer_number()` · `ownership_transfer_sold_through` → `ownership_transfer_sold_through()` · `ownership_transfer_warranty` → `ownership_transfer_warranty()` · `zz_pdv2_stale` → `pdv2_mark_stale()` · `zz_pdv3_sync_d` → `pd3_on_change()` · `zz_pdv3_sync_i` → `pd3_on_change()` · `zz_pdv3_sync_u` → `pd3_on_change()` · `zz_transfer_to_product` → `transfer_to_product()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `ownership_write` | `has_perm('ownership.transfer'::text)` | `has_perm('ownership.transfer'::text)` |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| SELECT | `ownership_read` | `(auth.role() = 'authenticated'::text)` | — |

---

## part_rename_ticket

> The capability that lets rename_part() move a consumption line. RLS on with NO policy and no grants, so only the definer-owned functions can write or read one — a set_config flag was forgeable by anybody who could update the line.

**Primary key:** `txid` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `txid` | bigint | **no** |  |  |
| 2 | `old_key` | text | **no** |  |  |
| 3 | `new_detail` | text | **no** |  |  |
| 4 | `at` | timestamp with time zone | **no** | `now()` |  |
| 5 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 6 | `sys_created_by` | uuid | yes |  |  |
| 7 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 8 | `sys_updated_by` | uuid | yes |  |  |
| 9 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(part_rename_ticket_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## parties

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `party_name` | text | **no** |  | master: party — derived from the parties table itself |
| 3 | `city` | text | yes | `''::text` |  |
| 4 | `state` | text | yes | `''::text` |  |
| 5 | `party_type` | text | yes | `''::text` |  |
| 6 | `address` | text | yes | `''::text` |  |
| 7 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 8 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 9 | `party_key` | text | yes |  |  |
| 10 | `name_key` | text _(generated)_ | yes |  |  |
| 11 | `service_engineer` | text | yes | `''::text` | The Serviceman on the Party Master — who looks after this customer. Prefills "Call Allocated To" where the machine has no Service Engineer of its own. |
| 12 | `profile` | text | yes | `''::text` | PRIVATE / GOVERNMENT — the export's own Profile column, which Type used to swallow. |
| 13 | `route` | text | yes | `''::text` |  |
| 14 | `pincode` | text | yes | `''::text` |  |
| 15 | `phone` | text | yes | `''::text` |  |
| 16 | `phone_2` | text | yes | `''::text` |  |
| 17 | `fax` | text | yes | `''::text` |  |
| 18 | `email` | text | yes | `''::text` |  |
| 19 | `billing_address` | text | yes | `''::text` |  |
| 20 | `billing_pincode` | text | yes | `''::text` |  |
| 21 | `billing_phone` | text | yes | `''::text` |  |
| 22 | `billing_phone_2` | text | yes | `''::text` |  |
| 23 | `billing_fax` | text | yes | `''::text` |  |
| 24 | `billing_email` | text | yes | `''::text` |  |
| 25 | `gstin` | text | yes | `''::text` | GSTIN, 15 characters. Parsed out of the export's free-text Tax columns. |
| 26 | `pan` | text | yes | `''::text` | PAN, 10 characters. A GSTIN contains one at characters 3-12, so it is derived where only a GSTIN is known. |
| 27 | `kyc_status` | text | yes | `'Pending'::text` | (empty) · Pending · Verified · Rejected · Pending / Verified / Rejected. Every party starts Pending: nobody has verified anything yet. |
| 28 | `kyc_notes` | text | yes | `''::text` |  |
| 29 | `kyc_verified_by` | uuid | yes |  |  |
| 30 | `kyc_verified_at` | timestamp with time zone | yes |  |  |
| 31 | `kyc_docs` | jsonb | **no** | `'[]'::jsonb` | The KYC records attached to this party: a list of { name, url, at, by }. The files live in Drive; this holds the link, the file name and who attached it when. Evidence for kyc_status — a verification with no record behind it is an assertion. |
| 32 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 33 | `sys_created_by` | uuid | yes |  |  |
| 34 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 35 | `sys_updated_by` | uuid | yes |  |  |
| 36 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 37 | `country` | text | **no** | `''::text` |  |

**Unique:** `name_key` _(parties_name_key_uniq)_ · `party_key) WHERE (party_key IS NOT NULL` _(partial)_ _(parties_party_key_uniq)_ · `sys_id` _(parties_sys_id_key)_

**Constraints:**

- `parties_kyc_docs_is_list` — `CHECK ((jsonb_typeof(kyc_docs) = 'array'::text))`

**Triggers:** `master_delete_guard` → `master_delete_guard()` · `master_key_changes_only_by_rename` → `master_key_changes_only_by_rename()` · `parties_aii` → `parties_after_insert()` · `parties_biu` → `parties_before_write()` · `parties_kyc_stamp` → `parties_kyc_stamp()` · `zz_pdv3_sync_d` → `pd3_on_change()` · `zz_pdv3_sync_i` → `pd3_on_change()` · `zz_pdv3_sync_u` → `pd3_on_change()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| DELETE | `parties_delete` | `( SELECT has_perm('masters.parties.delete'::text) AS has_perm)` | — |
| INSERT | `parties_insert` | — | `( SELECT has_perm('masters.parties.add'::text) AS has_perm)` |
| SELECT | `parties_read` | `(( SELECT auth.role() AS role) = 'authenticated'::text)` | — |
| UPDATE | `parties_update` | `( SELECT has_perm('masters.parties.edit'::text) AS has_perm)` | `( SELECT has_perm('masters.parties.edit'::text) AS has_perm)` |

---

## parts

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `code` | text | yes | `''::text` |  |
| 3 | `description` | text | yes | `''::text` |  |
| 4 | `item_detail` | text | yes | `''::text` | master: spare — derived from the parts table itself |
| 5 | `active` | boolean | **no** | `true` |  |
| 6 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 7 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 8 | `code_key` | text _(generated)_ | yes |  |  |
| 9 | `item_detail_key` | text _(generated)_ | yes |  |  |
| 10 | `category` | text | **no** | `''::text` | The Item Master's own Spare / Consumable word -- Spare, Consumable, Product, Labour, or anything else that file carries -- title-cased on import. '' means nobody has said yet, and Spare Insights reports that as Unclassified rather than folding it into a bucket. Deliberately NOT constrained (0152): a check here aborts a bulk import part-written, and a category is worth reporting on rather than refusing data over. |
| 11 | `product` | text | yes |  | The machine family this part belongs to (EXT, ORG, CPX, MT75...), from the Item Master. Blank on about a third of the catalogue. |
| 12 | `purchase_cost` | numeric | yes |  | Purchase cost from the Item Master. Present on 560 of 1,324 rows, so any figure derived from it must say what it covers. |
| 13 | `purchase_cost_f` | numeric | yes |  |  |
| 14 | `source_added_by` | text | yes |  |  |
| 15 | `source_added_on` | timestamp with time zone | yes |  | When the SUPERSEDED system recorded this part. Not this system's created_at, which is when the row arrived here. |
| 16 | `source_modified_on` | timestamp with time zone | yes |  |  |
| 17 | `source_inactive_on` | timestamp with time zone | yes |  |  |
| 18 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 19 | `sys_created_by` | uuid | yes |  |  |
| 20 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 21 | `sys_updated_by` | uuid | yes |  |  |
| 22 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 23 | `hsn_code` | text | **no** | `''::text` | HSN code of the part (0309). Filled once from "(HSN:...)" in the description, which was then removed from it; maintained on the Part Master and its upload since. |
| 24 | `ind_imp` | text | **no** | `''::text` | Indigenous / Imported / TBD -- typed on the Part Master or loaded by its upload. Free text on purpose: a CHECK on parts aborts a bulk import part-written (0152). Shown as IND/IMP on the Stores Dispatch Report (0385). |
| 25 | `labour_charge` | boolean | **no** | `false` | A labour charge (service, transport, installation): booked on a consumption for tracking, quantity 1, never held as hand stock (0413). |

**Unique:** `item_detail_key` _(parts_item_detail_key_uniq)_ · `sys_id` _(parts_sys_id_key)_

**Triggers:** `master_delete_guard` → `master_delete_guard()` · `master_key_changes_only_by_rename` → `master_key_changes_only_by_rename()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| DELETE | `parts_delete` | `( SELECT has_perm('masters.parts.delete'::text) AS has_perm)` | — |
| INSERT | `parts_insert` | — | `( SELECT has_perm('masters.parts.add'::text) AS has_perm)` |
| SELECT | `parts_read` | `(( SELECT auth.role() AS role) = 'authenticated'::text)` | — |
| UPDATE | `parts_update` | `( SELECT has_perm('masters.parts.edit'::text) AS has_perm)` | `( SELECT has_perm('masters.parts.edit'::text) AS has_perm)` |

---

## party_key_seq

**Primary key:** `singleton` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `singleton` | boolean | **no** | `true` |  |
| 2 | `last_no` | bigint | **no** | `0` |  |

**Constraints:**

- `party_key_seq_singleton_check` — `CHECK (singleton)`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## password_resets

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `target_email` | text | **no** |  |  |
| 3 | `target_id` | uuid | yes |  |  |
| 4 | `reset_by` | uuid | yes |  |  |
| 5 | `reset_by_email` | text | **no** | `''::text` |  |
| 6 | `reset_at` | timestamp with time zone | **no** | `now()` |  |
| 7 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 8 | `sys_created_by` | uuid | yes |  |  |
| 9 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 10 | `sys_updated_by` | uuid | yes |  |  |
| 11 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(password_resets_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `pwr_read` | `(( SELECT is_admin() AS is_admin) OR ( SELECT has_perm('users.reset_password'::text) AS has_perm))` | — |

---

## pdqc_records

> Pre-Delivery Quality Check (R/SER/QC/007) of an imported machine in the godown before billing, one row per check (0377). Every field is mandatory; Inspected by is stamped from the session at every save. Record only: nothing else reads it. A quality record: never deleted.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `product_name` | text | **no** |  |  |
| 3 | `serial` | text | **no** |  |  |
| 4 | `test_date` | date | **no** |  |  |
| 5 | `measuring_equipment_id` | text | **no** |  |  |
| 6 | `software_version` | text | **no** |  |  |
| 7 | `hv` | text | **no** |  |  |
| 8 | `ht` | text | **no** |  |  |
| 9 | `check1` | text | **no** |  | OK · NOT OK |
| 10 | `check2` | text | **no** |  | OK · NOT OK |
| 11 | `check3` | text | **no** |  | OK · NOT OK |
| 12 | `check4` | text | **no** |  | OK · NOT OK |
| 13 | `check5` | text | **no** |  | OK · NOT OK |
| 14 | `cmv_vte_21` | numeric | **no** |  |  |
| 15 | `cmv_vte_60` | numeric | **no** |  |  |
| 16 | `cmv_vte_100` | numeric | **no** |  |  |
| 17 | `cmv_peep_21` | numeric | **no** |  |  |
| 18 | `cmv_peep_60` | numeric | **no** |  |  |
| 19 | `cmv_peep_100` | numeric | **no** |  |  |
| 20 | `cmv_o2_21` | numeric | **no** |  |  |
| 21 | `cmv_o2_60` | numeric | **no** |  |  |
| 22 | `cmv_o2_100` | numeric | **no** |  |  |
| 23 | `pcmv_pip_21` | numeric | **no** |  |  |
| 24 | `pcmv_pip_60` | numeric | **no** |  |  |
| 25 | `pcmv_pip_100` | numeric | **no** |  |  |
| 26 | `pcmv_peep_21` | numeric | **no** |  |  |
| 27 | `pcmv_peep_60` | numeric | **no** |  |  |
| 28 | `pcmv_peep_100` | numeric | **no** |  |  |
| 29 | `pcmv_o2_21` | numeric | **no** |  |  |
| 30 | `pcmv_o2_60` | numeric | **no** |  |  |
| 31 | `pcmv_o2_100` | numeric | **no** |  |  |
| 32 | `inspected_by` | uuid | yes |  |  |
| 33 | `inspector_name` | text | **no** | `''::text` |  |
| 34 | `inspector_designation` | text | **no** | `''::text` |  |
| 35 | `inspected_at` | timestamp with time zone | yes |  |  |
| 36 | `created_by` | uuid | yes |  |  |
| 37 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 38 | `updated_by` | uuid | yes |  |  |
| 39 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 40 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 41 | `sys_created_by` | uuid | yes |  |  |
| 42 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 43 | `sys_updated_by` | uuid | yes |  |  |
| 44 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 45 | `pdqc_no` | text | **no** |  |  |

**Unique:** `pdqc_no` _(pdqc_records_pdqc_no)_ · `sys_id` _(pdqc_records_sys_id_key)_

**Constraints:**

- `pdqc_records_product_name_check` — `CHECK ((btrim(product_name) <> ''::text))`
- `pdqc_records_ht_check` — `CHECK ((btrim(ht) <> ''::text))`
- `pdqc_records_hv_check` — `CHECK ((btrim(hv) <> ''::text))`
- `pdqc_records_software_version_check` — `CHECK ((btrim(software_version) <> ''::text))`
- `pdqc_records_measuring_equipment_id_check` — `CHECK ((btrim(measuring_equipment_id) <> ''::text))`
- `pdqc_records_serial_check` — `CHECK ((btrim(serial) <> ''::text))`

**Triggers:** `zy_pdqc_number` → `pdqc_number()` · `zz_pdqc_stamp` → `pdqc_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `pdqc_insert` | — | `( SELECT has_perm('pdqc.record'::text) AS has_perm)` |
| SELECT | `pdqc_read` | `(( SELECT has_perm('mod:/indoor/pdqc'::text) AS has_perm) OR ( SELECT has_perm('pdqc.record'::text) AS has_perm))` | — |
| UPDATE | `pdqc_update` | `( SELECT has_perm('pdqc.record'::text) AS has_perm)` | `( SELECT has_perm('pdqc.record'::text) AS has_perm)` |

---

## pending_registrations

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `requested_at` | timestamp with time zone | **no** | `now()` |  |
| 3 | `engineer` | text | yes | `''::text` |  |
| 4 | `call_type` | text | yes | `'FIELD'::text` |  |
| 5 | `party_name` | text | yes | `''::text` |  |
| 6 | `city` | text | yes | `''::text` |  |
| 7 | `state` | text | yes | `''::text` |  |
| 8 | `product` | text | yes | `''::text` |  |
| 9 | `serial` | text | yes | `''::text` |  |
| 10 | `reported_problem` | text | yes | `''::text` |  |
| 11 | `plan_date` | date | yes |  |  |
| 12 | `ucn` | text | yes | `''::text` |  |
| 13 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 14 | `created_by` | uuid | yes |  | → users(id) |
| 15 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 16 | `sys_created_by` | uuid | yes |  |  |
| 17 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 18 | `sys_updated_by` | uuid | yes |  |  |
| 19 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(pending_registrations_sys_id_key)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(pending_registrations_created_by_fkey)_

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `pend_insert` | — | `(has_perm('pending.register'::text) OR has_perm('request.create'::text))` |
| SELECT | `pend_read` | `(can_view_all_calls() OR (created_by = auth.uid()) OR (has_perm('calls.view'::text) AND (lower(TRIM(BOTH FROM engineer)) IN ( SELECT lower(TRIM(BOTH FROM v.n)) AS lower    FROM vis…` | — |
| UPDATE | `pend_update` | `(has_perm('pending.register'::text) OR has_perm('calls.create'::text))` | `(has_perm('pending.register'::text) OR has_perm('calls.create'::text))` |

---

## perm_parents

**Primary key:** `child, parent` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `child` | text | **no** |  |  |
| 2 | `parent` | text | **no** |  |  |
| 3 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 4 | `sys_created_by` | uuid | yes |  |  |
| 5 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 6 | `sys_updated_by` | uuid | yes |  |  |
| 7 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(perm_parents_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## permission_copies_done

**Primary key:** `name` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `name` | text | **no** |  |  |
| 2 | `applied_at` | timestamp with time zone | **no** | `now()` |  |
| 3 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 4 | `sys_created_by` | uuid | yes |  |  |
| 5 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 6 | `sys_updated_by` | uuid | yes |  |  |
| 7 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(permission_copies_done_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## pm_calls

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('call_split_id_seq'::regclass)` |  |
| 2 | `ucn` | text | yes |  |  |
| 3 | `call_number` | text | yes | `''::text` |  |
| 4 | `reg_date` | date | yes |  |  |
| 5 | `complaint_date` | date | yes |  |  |
| 6 | `party_name` | text | yes | `''::text` |  |
| 7 | `city` | text | yes | `''::text` |  |
| 8 | `state` | text | yes | `''::text` |  |
| 9 | `product_name` | text | yes | `''::text` |  |
| 10 | `serial` | text | yes | `''::text` |  |
| 11 | `item_status` | text | yes | `''::text` |  |
| 12 | `warranty_number` | text | yes | `''::text` |  |
| 13 | `warranty_start` | date | yes |  |  |
| 14 | `warranty_end` | date | yes |  |  |
| 15 | `contract_number` | text | yes | `''::text` |  |
| 16 | `contract_start` | date | yes |  |  |
| 17 | `contract_end` | date | yes |  |  |
| 18 | `contract_type` | text | yes | `''::text` |  |
| 19 | `call_type` | text | yes | `'FIELD'::text` |  |
| 20 | `standard_complaint` | text | yes | `''::text` | master: complaint (Standard Complaint) |
| 21 | `complaint_reported` | text | yes | `''::text` |  |
| 22 | `allocated_to` | text | yes | `''::text` |  |
| 23 | `allocated_to_email` | text | yes | `''::text` |  |
| 24 | `breakdown_date` | date | yes |  |  |
| 25 | `person_calling` | text | yes | `''::text` |  |
| 26 | `public_health_threat` | text | yes | `''::text` |  |
| 27 | `death` | text | yes | `''::text` |  |
| 28 | `serious_incident` | text | yes | `''::text` |  |
| 29 | `mode_of_reporting` | text | yes | `''::text` |  |
| 30 | `customer_name` | text | yes | `''::text` |  |
| 31 | `customer_number` | text | yes | `''::text` |  |
| 32 | `customer_designation` | text | yes | `''::text` |  |
| 33 | `email_address` | text | yes | `''::text` |  |
| 34 | `status` | text | yes | `'Registered'::text` |  |
| 35 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 36 | `created_by` | uuid | yes |  | → users(id) |
| 37 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 38 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 39 | `last_status` | text | yes | `''::text` |  |
| 40 | `last_visit_at` | timestamp with time zone | yes |  |  |
| 41 | `open_state` | text | yes |  |  |
| 42 | `added_on` | date | yes |  |  |
| 43 | `reg_at` | timestamp with time zone | yes |  |  |
| 44 | `reopened_at` | timestamp with time zone | yes |  |  |
| 45 | `reopen_count` | integer | **no** | `0` |  |
| 46 | `cancelled_at` | timestamp with time zone | yes |  |  |
| 47 | `cancel_reason` | text | **no** | `''::text` |  |
| 48 | `cancelled_by` | uuid | yes |  |  |
| 49 | `actual_created_by` | uuid | yes |  | → users(id) |
| 50 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 51 | `sys_created_by` | uuid | yes |  |  |
| 52 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 53 | `sys_updated_by` | uuid | yes |  |  |
| 54 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `ucn` _(pm_calls_ucn_key)_ · `sys_id` _(pm_calls_sys_id_key)_ · `ucn` _(pm_calls_ucn_key)_

**References:**

- `actual_created_by` → **users**(`id`) · on delete no action _(pm_calls_actual_created_by_fkey)_
- `created_by` → **users**(`id`) · on delete no action _(pm_calls_created_by_fkey)_

**Constraints:**

- `pm_calls_type_ck` — `CHECK ((call_table_for(call_type) = 'pm'::text))`

**Triggers:** `a0_call_type_uniform` → `call_type_uniform()` · `a1_pm_vigilance_default` → `pm_vigilance_default()` · `call_open_state_t` → `call_open_state_stamp()` · `calls_biu` → `calls_before_insert()` · `no_hard_delete` → `block_hard_delete()` · `notify_alloc` → `notify_call_allotted()` · `pm_calls_cover_code` → `cover_code_stamp()` · `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `spare_requests_follow_call` → `spare_requests_follow_call()` · `zz_calls_allot_guard` → `calls_allot_guard()` · `zz_calls_edit_section_guard` → `calls_edit_section_guard()` · `zz_calls_stamp_creator` → `calls_stamp_creator()` · `zzy_call_item_status` → `call_item_status_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `calls_insert` | — | `has_perm('pm.create'::text)` |
| SELECT | `calls_scoped_read` | `(( SELECT has_perm('calls.view'::text) AS has_perm) AND (( SELECT can_view_all_calls() AS can_view_all_calls) OR (created_by = ( SELECT auth.uid() AS uid)) OR (actual_created_by = …` | — |
| UPDATE | `calls_update` | `(( SELECT (has_perm('pm.edit.complaint'::text) OR has_perm('pm.edit.customer'::text) OR has_perm('pm.edit.vigilance'::text) OR has_perm('pm.edit.contact'::text) OR has_perm('pm.rep…` | `(( SELECT (has_perm('pm.edit.complaint'::text) OR has_perm('pm.edit.customer'::text) OR has_perm('pm.edit.vigilance'::text) OR has_perm('pm.edit.contact'::text) OR has_perm('pm.rep…` |

---

## product_accessories

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `main_product` | text | **no** |  |  |
| 3 | `accessories` | ARRAY | **no** | `'{}'::text[]` |  |
| 4 | `note` | text | **no** | `''::text` |  |
| 5 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 6 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 7 | `main_product_key` | text _(generated)_ | yes |  |  |
| 8 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 9 | `sys_created_by` | uuid | yes |  |  |
| 10 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 11 | `sys_updated_by` | uuid | yes |  |  |
| 12 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `main_product_key` _(product_accessories_main_key)_ · `sys_id` _(product_accessories_sys_id_key)_

**Triggers:** `product_accessories_touch` → `product_accessories_touch()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| DELETE | `pa_delete` | `( SELECT has_perm('masters.edit.records'::text) AS has_perm)` | — |
| INSERT | `pa_insert` | — | `( SELECT has_perm('masters.edit.records'::text) AS has_perm)` |
| SELECT | `pa_read` | `true` | — |
| UPDATE | `pa_update` | `( SELECT has_perm('masters.edit.records'::text) AS has_perm)` | `( SELECT has_perm('masters.edit.records'::text) AS has_perm)` |

---

## product_additional_entries

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `serial_number` | text | **no** |  |  |
| 3 | `item_name` | text | **no** | `''::text` |  |
| 4 | `party_name` | text | **no** | `''::text` |  |
| 5 | `warranty_number` | text | **no** | `''::text` |  |
| 6 | `warranty_start` | date | yes |  |  |
| 7 | `warranty_end` | date | yes |  |  |
| 8 | `contract_number` | text | **no** | `''::text` |  |
| 9 | `contract_type` | text | **no** | `''::text` |  |
| 10 | `contract_start` | date | yes |  |  |
| 11 | `contract_end` | date | yes |  |  |
| 12 | `source_note` | text | **no** | `''::text` |  |
| 13 | `document_url` | text | **no** | `''::text` |  |
| 14 | `remarks` | text | **no** | `''::text` |  |
| 15 | `recorded_by` | uuid | yes |  | → users(id) |
| 16 | `recorded_by_name` | text | **no** | `''::text` |  |
| 17 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 18 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 19 | `serial_key` | text _(generated)_ | yes |  |  |
| 20 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 21 | `machine_key` | text _(generated)_ | yes |  |  |
| 22 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 23 | `sys_created_by` | uuid | yes |  |  |
| 24 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 25 | `sys_updated_by` | uuid | yes |  |  |
| 26 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 27 | `entry_at` | timestamp with time zone | yes | `now()` | The Additional Entry's Sale Entry Date (0529) -- what Product Database 3.0 dates it by. |
| 28 | `add_entry` | text | yes |  | The AppSheet "Add?" (0529). No leaves the entry out of Product Database 3.0's warranty. |

**Unique:** `machine_key` _(product_additional_entries_machine_key_uniq)_ · `sys_id` _(product_additional_entries_sys_id_key)_

**References:**

- `recorded_by` → **users**(`id`) · on delete no action _(product_additional_entries_recorded_by_fkey)_

**Triggers:** `product_additional_entry_aiu` → `product_additional_entry_apply()` · `product_additional_entry_biu` → `product_additional_entry_biu()` · `zz_pdv2_stale` → `pdv2_mark_stale()` · `zz_pdv3_sync_d` → `pd3_on_change()` · `zz_pdv3_sync_i` → `pd3_on_change()` · `zz_pdv3_sync_u` → `pd3_on_change()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `pae_write` | `has_perm('cover.edit.entries'::text)` | `has_perm('cover.edit.entries'::text)` |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| SELECT | `pae_read` | `(auth.role() = 'authenticated'::text)` | — |

---

## product_database_fixes

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('product_database_fixes_id_seq'::regclass)` |  |
| 2 | `batch` | uuid | **no** |  |  |
| 3 | `product_id` | bigint | **no** |  |  |
| 4 | `field` | text | **no** |  |  |
| 5 | `before` | text | yes |  |  |
| 6 | `after` | text | yes |  |  |
| 7 | `fixed_by` | uuid | yes | `auth.uid()` |  |
| 8 | `fixed_at` | timestamp with time zone | **no** | `now()` |  |
| 9 | `undone_at` | timestamp with time zone | yes |  |  |
| 10 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 11 | `sys_created_by` | uuid | yes |  |  |
| 12 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 13 | `sys_updated_by` | uuid | yes |  |  |
| 14 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(product_database_fixes_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `pd_fixes_read` | `( SELECT product_database_3_reader_ok() AS product_database_3_reader_ok)` | — |

---

## product_database_v2_state

**Primary key:** `only_row` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `only_row` | boolean | **no** | `true` |  |
| 2 | `refreshed_at` | timestamp with time zone | **no** | `now()` |  |
| 3 | `rows_built` | integer | **no** | `0` |  |
| 4 | `refreshed_by` | uuid | yes |  |  |
| 5 | `stale` | boolean | **no** | `true` | Set by the source registers when they change (0223); cleared by a refresh. The screen reads it to say whether it is showing live figures or figures waiting on the next rebuild. |
| 6 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 7 | `sys_created_by` | uuid | yes |  |  |
| 8 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 9 | `sys_updated_by` | uuid | yes |  |  |
| 10 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(product_database_v2_state_sys_id_key)_

**Constraints:**

- `product_database_v2_state_only_row_check` — `CHECK (only_row)`

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| SELECT | `pdv2_state_read` | `(has_perm('masters.view'::text) OR has_perm('cover.edit.entries'::text) OR has_perm('contract.edit.entries'::text) OR is_admin())` | — |
| SELECT | `pdv2_state_read_all` | `(auth.role() = 'authenticated'::text)` | — |

---

## product_database_v3_rows

**Primary key:** `machine_key` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `machine_key` | text | **no** |  |  |
| 2 | `product_name` | text | yes |  |  |
| 3 | `serial_number` | text | yes |  |  |
| 4 | `product_code` | text | yes |  |  |
| 5 | `party_name` | text | yes |  |  |
| 6 | `owner_from` | text | yes |  |  |
| 7 | `owner_at` | timestamp with time zone | yes |  |  |
| 8 | `owner_day` | date | yes |  |  |
| 9 | `sold_through` | text | yes |  |  |
| 10 | `address` | text | yes |  |  |
| 11 | `city` | text | yes |  |  |
| 12 | `state` | text | yes |  |  |
| 13 | `service_engineer` | text | yes |  |  |
| 14 | `warranty_number` | text | yes |  |  |
| 15 | `warranty_start` | date | yes |  |  |
| 16 | `warranty_end` | date | yes |  |  |
| 17 | `warranty_months` | numeric | yes |  |  |
| 18 | `warranty_from` | text | yes |  |  |
| 19 | `warranty_at` | timestamp with time zone | yes |  |  |
| 20 | `warranty_day` | date | yes |  |  |
| 21 | `contract_number` | text | yes |  |  |
| 22 | `contract_type` | text | yes |  |  |
| 23 | `contract_start` | date | yes |  |  |
| 24 | `contract_end` | date | yes |  |  |
| 25 | `contract_months` | numeric | yes |  |  |
| 26 | `contract_status_recorded` | text | yes |  |  |
| 27 | `contract_entry_at` | timestamp with time zone | yes |  |  |
| 28 | `pm_visits` | integer | yes |  |  |
| 29 | `invoice_no` | text | yes |  |  |
| 30 | `invoice_date` | date | yes |  |  |
| 31 | `in_warranty_register` | boolean | yes |  |  |
| 32 | `in_contract_register` | boolean | yes |  |  |
| 33 | `in_transfer_register` | boolean | yes |  |  |
| 34 | `in_additional_entries` | boolean | yes |  |  |
| 35 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 36 | `sys_created_by` | uuid | yes |  |  |
| 37 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 38 | `sys_updated_by` | uuid | yes |  |  |
| 39 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(product_database_v3_rows_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `pdv3_rows_read` | `( SELECT product_database_3_reader_ok() AS product_database_3_reader_ok)` | — |

---

## product_database_v3_state

**Primary key:** `only_row` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `only_row` | boolean | **no** | `true` |  |
| 2 | `refreshed_at` | timestamp with time zone | yes |  |  |
| 3 | `rows_built` | integer | yes |  |  |
| 4 | `refreshed_by` | uuid | yes |  |  |
| 5 | `stale` | boolean | **no** | `true` |  |
| 6 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 7 | `sys_created_by` | uuid | yes |  |  |
| 8 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 9 | `sys_updated_by` | uuid | yes |  |  |
| 10 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(product_database_v3_state_sys_id_key)_

**Constraints:**

- `product_database_v3_state_only_row_check` — `CHECK (only_row)`

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `pdv3_state_read` | `( SELECT product_database_3_reader_ok() AS product_database_3_reader_ok)` | — |

---

## product_master

> The catalogue of PRODUCT LINES — one row per code, 53 today. Not the install base: that is public.products, labelled Product Database. `active` false means the line takes no NEW SALE ENTRY; contracts, calls and everything else are unaffected.

**Primary key:** `product_code` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `product_code` | text | **no** |  |  |
| 2 | `product_name` | text | **no** | `''::text` |  |
| 3 | `item_detail` | text | **no** | `''::text` |  |
| 4 | `item_type` | text | **no** | `''::text` |  |
| 5 | `item_category` | text | **no** | `''::text` |  |
| 6 | `short_form` | text | **no** | `''::text` |  |
| 7 | `active` | boolean | **no** | `true` | Can this line still be SOLD? False stops a NEW sale entry only. Machines already sold stay supported — they take contracts, calls, visits, spares and feedback exactly as before. |
| 8 | `added_on` | date | yes |  |  |
| 9 | `added_by` | text | **no** | `''::text` |  |
| 10 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 11 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 12 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 13 | `created_by` | uuid | yes | `auth.uid()` | → users(id) |
| 14 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 15 | `sys_created_by` | uuid | yes |  |  |
| 16 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 17 | `sys_updated_by` | uuid | yes |  |  |
| 18 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 19 | `imported` | boolean | yes |  | Is this product line IMPORTED (true) or made in-house (false)? NULL = not recorded yet. Decides whether a DEMO unit of the line owes Pre-Delivery Testing R/SER/QC/007 before it leaves the workshop (0320); NULL is treated as not owing it, and the indoor screen says the answer is unknown. |

**Unique:** `sys_id` _(product_master_sys_id_key)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(product_master_created_by_fkey)_

**Triggers:** `master_delete_guard` → `master_delete_guard()` · `master_key_changes_only_by_rename` → `master_key_changes_only_by_rename()` · `product_master_touch` → `product_master_touch()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| DELETE | `pm_delete` | `( SELECT has_perm('masters.product_master.delete'::text) AS has_perm)` | — |
| INSERT | `pm_insert` | — | `( SELECT has_perm('masters.product_master.add'::text) AS has_perm)` |
| SELECT | `pm_read` | `(auth.role() = 'authenticated'::text)` | — |
| UPDATE | `pm_update` | `( SELECT has_perm('masters.product_master.edit'::text) AS has_perm)` | `( SELECT has_perm('masters.product_master.edit'::text) AS has_perm)` |

---

## product_mirror_targets

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `name` | text | **no** | `''::text` |  |
| 3 | `spreadsheet` | text | **no** |  |  |
| 4 | `tab_name` | text | **no** |  |  |
| 5 | `item_names` | ARRAY | **no** | `'{}'::text[]` |  |
| 6 | `needs_address` | boolean | **no** | `true` |  |
| 7 | `active` | boolean | **no** | `true` |  |
| 8 | `last_run_at` | timestamp with time zone | yes |  |  |
| 9 | `last_rows` | integer | yes |  |  |
| 10 | `last_error` | text | **no** | `''::text` |  |
| 11 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 12 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 13 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 14 | `sys_created_by` | uuid | yes |  |  |
| 15 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 16 | `sys_updated_by` | uuid | yes |  |  |
| 17 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `spreadsheet, tab_name` _(product_mirror_targets_one_per_tab)_ · `spreadsheet, tab_name` _(product_mirror_targets_one_per_tab)_ · `sys_id` _(product_mirror_targets_sys_id_key)_

**Constraints:**

- `product_mirror_targets_spreadsheet_set` — `CHECK ((btrim(spreadsheet) <> ''::text))`
- `product_mirror_targets_tab_set` — `CHECK ((btrim(tab_name) <> ''::text))`

**Triggers:** `product_mirror_targets_touch` → `product_mirror_targets_touch()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `pmt_delete` | `( SELECT has_perm('config.manage'::text) AS has_perm)` | — |
| INSERT | `pmt_insert` | — | `( SELECT has_perm('config.manage'::text) AS has_perm)` |
| SELECT | `pmt_read` | `( SELECT has_perm('config.manage'::text) AS has_perm)` | — |
| UPDATE | `pmt_update` | `( SELECT has_perm('config.manage'::text) AS has_perm)` | `( SELECT has_perm('config.manage'::text) AS has_perm)` |

---

## products

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `party_name` | text | yes | `''::text` |  |
| 3 | `item_name` | text | yes | `''::text` | master: product — derived from the products table itself |
| 4 | `serial_number` | text | yes | `''::text` |  |
| 5 | `item_status` | text | yes | `''::text` |  |
| 6 | `warranty_number` | text | yes | `''::text` |  |
| 7 | `warranty_start` | date | yes |  |  |
| 8 | `warranty_end` | date | yes |  |  |
| 9 | `contract_number` | text | yes | `''::text` |  |
| 10 | `contract_start` | date | yes |  |  |
| 11 | `contract_end` | date | yes |  |  |
| 12 | `contract_type` | text | yes | `''::text` |  |
| 13 | `active` | boolean | **no** | `true` |  |
| 14 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 15 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 16 | `machine_key` | text _(generated)_ | yes |  |  |
| 17 | `serial_key` | text _(generated)_ | yes |  | lower(btrim(serial_number)), stored, so a client can look one machine up by serial as an EQUALITY on an indexed column. The expression index products_serial_key_idx (0037) cannot be reached through PostgREST; this can. |
| 18 | `item_code` | text | **no** | `''::text` | The product CODE. Joins this machine to its line on public.product_master (0193) — the Product Database had none until 0194. |
| 19 | `item_details_long` | text | **no** | `''::text` |  |
| 20 | `item_details` | text | **no** | `''::text` |  |
| 21 | `sold_through` | text | **no** | `''::text` |  |
| 22 | `state` | text | **no** | `''::text` |  |
| 23 | `city` | text | **no** | `''::text` |  |
| 24 | `address` | text | **no** | `''::text` |  |
| 25 | `po_no` | text | **no** | `''::text` |  |
| 26 | `po_date` | date | yes |  |  |
| 27 | `warranty_status_keyed` | text | **no** | `''::text` | The export's own ACTIVE/INACTIVE text. NOT the state this system computes from the dates; the two can disagree and the disagreement is worth seeing. |
| 28 | `contract_status_keyed` | text | **no** | `''::text` | As warranty_status_keyed, for the contract. |
| 29 | `pm_visits` | integer | yes |  | How many PM visits the cover carries. NULL means nobody said, which is not the same as none. |
| 30 | `other_details` | text | **no** | `''::text` |  |
| 31 | `service_engineer` | text | **no** | `''::text` |  |
| 32 | `prod_final` | text | **no** | `''::text` |  |
| 33 | `installation_completed` | text | **no** | `''::text` |  |
| 34 | `inst_call` | text | **no** | `''::text` |  |
| 35 | `inst_date` | date | yes |  |  |
| 36 | `inst_call_status` | text | **no** | `''::text` |  |
| 37 | `report` | text | **no** | `''::text` |  |
| 38 | `associated_accessory` | text | **no** | `''::text` |  |
| 39 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 40 | `sys_created_by` | uuid | yes |  |  |
| 41 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 42 | `sys_updated_by` | uuid | yes |  |  |
| 43 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 44 | `invoice_no` | text | yes |  |  |
| 45 | `invoice_date` | date | yes |  |  |
| 46 | `warranty_years` | numeric | yes |  |  |
| 47 | `warranty_months` | integer | yes |  |  |
| 48 | `accessories_included` | boolean | yes |  |  |
| 49 | `transfer_ref` | text | yes |  |  |
| 50 | `transfer_date` | date | yes |  |  |
| 51 | `correction_note` | text | **no** | `''::text` |  |

**Unique:** `machine_key` _(products_machine_key_uniq)_ · `sys_id` _(products_sys_id_key)_

**Triggers:** `products_cover_code` → `cover_code_stamp()` · `zz_products_party_follows_owner` → `products_party_follows_owner()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| INSERT | `products_insert` | — | `( SELECT has_perm('masters.edit.records'::text) AS has_perm)` |
| SELECT | `products_read` | `(( SELECT auth.role() AS role) = 'authenticated'::text)` | — |
| UPDATE | `products_update` | `( SELECT has_perm('masters.edit.records'::text) AS has_perm)` | `( SELECT has_perm('masters.edit.records'::text) AS has_perm)` |

---

## products_install_start_backup

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('products_install_start_backup_id_seq'::regclass)` |  |
| 2 | `machine_key` | text | **no** |  |  |
| 3 | `before` | jsonb | **no** |  |  |
| 4 | `saved_at` | timestamp with time zone | **no** | `now()` |  |
| 5 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 6 | `sys_created_by` | uuid | yes |  |  |
| 7 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 8 | `sys_updated_by` | uuid | yes |  |  |
| 9 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(products_install_start_backup_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## products_new_owner_address_backup

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('products_new_owner_address_backup_id_seq'::regclass…` |  |
| 2 | `machine_key` | text | **no** |  |  |
| 3 | `party_name` | text | yes |  |  |
| 4 | `before` | jsonb | **no** |  |  |
| 5 | `saved_at` | timestamp with time zone | **no** | `now()` |  |
| 6 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 7 | `sys_created_by` | uuid | yes |  |  |
| 8 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 9 | `sys_updated_by` | uuid | yes |  |  |
| 10 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(products_new_owner_address_backup_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## products_party_remap_backup

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `machine_key` | text | **no** |  |  |
| 3 | `old_party` | text | yes |  |  |
| 4 | `old_address` | text | yes |  |  |
| 5 | `old_city` | text | yes |  |  |
| 6 | `old_state` | text | yes |  |  |
| 7 | `old_engineer` | text | yes |  |  |
| 8 | `new_party` | text | yes |  |  |
| 9 | `decided_by` | text | yes |  |  |
| 10 | `saved_at` | timestamp with time zone | **no** | `now()` |  |
| 11 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 12 | `sys_created_by` | uuid | yes |  |  |
| 13 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 14 | `sys_updated_by` | uuid | yes |  |  |
| 15 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(products_party_remap_backup_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## products_resync_backup

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('products_resync_backup_id_seq'::regclass)` |  |
| 2 | `machine_key` | text | **no** |  |  |
| 3 | `before` | jsonb | **no** |  |  |
| 4 | `saved_at` | timestamp with time zone | **no** | `now()` |  |
| 5 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 6 | `sys_created_by` | uuid | yes |  |  |
| 7 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 8 | `sys_updated_by` | uuid | yes |  |  |
| 9 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(products_resync_backup_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## profiles

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | uuid | **no** |  | → users(id) |
| 2 | `email` | text | **no** |  |  |
| 3 | `full_name` | text | **no** | `''::text` |  |
| 4 | `role` | text | **no** | `'engineer'::text` |  |
| 5 | `designation` | text | yes | `''::text` |  |
| 6 | `engineer_code` | text | yes | `''::text` |  |
| 7 | `reporting_manager_email` | text | yes | `''::text` |  |
| 8 | `regional_manager_email` | text | yes | `''::text` |  |
| 9 | `active` | boolean | **no** | `true` |  |
| 10 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 11 | `extra_permissions` | jsonb | **no** | `'[]'::jsonb` |  |
| 12 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 13 | `sys_created_by` | uuid | yes |  |  |
| 14 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 15 | `sys_updated_by` | uuid | yes |  |  |
| 16 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `email` _(profiles_email_key)_ · `email` _(profiles_email_key)_ · `sys_id` _(profiles_sys_id_key)_

**References:**

- `id` → **users**(`id`) · on delete cascade _(profiles_id_fkey)_

**Triggers:** `profiles_login_disable_sync` → `profiles_login_disable_sync()` · `profiles_role_guard` → `profiles_role_guard()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `profiles_admin_delete` | `( SELECT has_perm('users.manage.disable'::text) AS has_perm)` | — |
| INSERT | `profiles_admin_insert` | — | `( SELECT has_perm('users.manage.create'::text) AS has_perm)` |
| SELECT | `profiles_self_read` | `((id = auth.uid()) OR is_admin() OR ( SELECT (has_perm('users.manage.details'::text) OR has_perm('users.manage.access'::text) OR has_perm('users.manage.disable'::text) OR has_perm(…` | — |
| UPDATE | `profiles_admin_update` | `( SELECT (has_perm('users.manage.details'::text) OR has_perm('users.manage.access'::text) OR has_perm('users.manage.disable'::text) OR has_perm('users.manage.create'::text)))` | `( SELECT (has_perm('users.manage.details'::text) OR has_perm('users.manage.access'::text) OR has_perm('users.manage.disable'::text) OR has_perm('users.manage.create'::text)))` |

---

## quality_objectives

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `year` | integer | **no** |  |  |
| 3 | `sort_order` | integer | **no** | `0` |  |
| 4 | `process` | text | **no** | `''::text` |  |
| 5 | `parameter` | text | **no** |  |  |
| 6 | `yearly_target` | text | **no** | `''::text` |  |
| 7 | `current_target` | text | **no** | `''::text` |  |
| 8 | `frequency` | text | **no** | `''::text` |  |
| 9 | `responsible` | text | **no** | `''::text` |  |
| 10 | `m01` | numeric | yes |  |  |
| 11 | `m02` | numeric | yes |  |  |
| 12 | `m03` | numeric | yes |  |  |
| 13 | `m04` | numeric | yes |  |  |
| 14 | `m05` | numeric | yes |  |  |
| 15 | `m06` | numeric | yes |  |  |
| 16 | `m07` | numeric | yes |  |  |
| 17 | `m08` | numeric | yes |  |  |
| 18 | `m09` | numeric | yes |  |  |
| 19 | `m10` | numeric | yes |  |  |
| 20 | `m11` | numeric | yes |  |  |
| 21 | `m12` | numeric | yes |  |  |
| 22 | `total` | numeric | yes |  |  |
| 23 | `source` | text | **no** | `'manual'::text` |  |
| 24 | `notes` | text | **no** | `''::text` |  |
| 25 | `updated_by` | uuid | yes |  |  |
| 26 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 27 | `calc_key` | text | **no** | `''::text` | Which calculation produces this objective's monthly figures, or '' when the figure is typed. failure_rate_12m = failures on a product in the trailing 12 months over the installed base; open_rate_monthly = calls of a family registered in the period that were not solved by the cut-off; attended_within_days = calls attended inside a day limit; ffr_count_monthly = how many Field Failure Reports were registered in the period, counted by FFR number. |
| 28 | `calc_params` | jsonb | **no** | `'{}'::jsonb` |  |
| 29 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 30 | `sys_created_by` | uuid | yes |  |  |
| 31 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 32 | `sys_updated_by` | uuid | yes |  |  |
| 33 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 34 | `overrides` | jsonb | **no** | `'{}'::jsonb` | Months of a computed objective typed over by hand: {"m03": {"by": email, "at": timestamp, "calculated": the figure it replaced}}. Written only by quality_objectives_mark_override(); Re-Calculate keeps these months unless told to discard them (0349). |
| 35 | `status` | text | **no** | `'Active'::text` | Active · Not Working · Do Not Use · Active / Not Working / Do Not Use (0392). The last two are hidden on the Objective page unless Show hidden is on; nothing else changes -- the objective is still edited and re-calculated as before. |

**Unique:** `sys_id` _(quality_objectives_sys_id_key)_ · `year, lower(btrim(parameter))` _(quality_objectives_year_param_uniq)_

**Triggers:** `zx_quality_objectives_total` → `quality_objectives_total()` · `zy_quality_objectives_mark_override` → `quality_objectives_mark_override()` · `zz_quality_objectives_cutoff_guard` → `quality_objectives_cutoff_guard()` · `zz_quality_objectives_stamp` → `quality_objectives_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `qo_write` | `has_perm('objective.manage'::text)` | `has_perm('objective.manage'::text)` |
| SELECT | `qo_read` | `(has_perm('calls.view'::text) OR has_perm('reports.view'::text))` | — |

---

## record_audit

> The row-level audit trail: a before-and-after image of every row changed on the audited tables, written by the record_audit_* triggers (0048, switched off by 0112, back on since 0225). A statement changing more than 150 rows writes one summary row instead. Rows are never edited or deleted through the API.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `table_name` | text | **no** |  |  |
| 3 | `op` | text | **no** |  |  |
| 4 | `record_key` | text | yes |  |  |
| 5 | `actor` | uuid | yes |  |  |
| 6 | `actor_email` | text | yes |  |  |
| 7 | `changed_at` | timestamp with time zone | **no** | `now()` |  |
| 8 | `old_data` | jsonb | yes |  |  |
| 9 | `new_data` | jsonb | yes |  |  |
| 10 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 11 | `sys_created_by` | uuid | yes |  |  |
| 12 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 13 | `sys_updated_by` | uuid | yes |  |  |
| 14 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(record_audit_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `record_audit_read` | `(is_admin() OR has_perm('audit.view'::text))` | — |

---

## recycle_consumption

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `request_id` | bigint | **no** |  | → recycle_requests(id) |
| 3 | `holder` | uuid | yes |  |  |
| 4 | `holder_name` | text | **no** | `''::text` |  |
| 5 | `part_code` | text | **no** |  |  |
| 6 | `qty` | numeric | **no** |  |  |
| 7 | `consumed_at` | timestamp with time zone | **no** | `now()` |  |
| 8 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 9 | `sys_created_by` | uuid | yes |  |  |
| 10 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 11 | `sys_updated_by` | uuid | yes |  |  |
| 12 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(recycle_consumption_sys_id_key)_

**References:**

- `request_id` → **recycle_requests**(`id`) · on delete no action _(recycle_consumption_request_id_fkey)_

**Constraints:**

- `recycle_consumption_qty_check` — `CHECK ((qty > (0)::numeric))`

**Triggers:** `recycle_consumption_guard` → `recycle_consumption_guard()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `rc_delete` | `( SELECT recycle_may('recycle.close'::text) AS recycle_may)` | — |
| INSERT | `rc_insert` | — | `( SELECT recycle_may('recycle.close'::text) AS recycle_may)` |
| SELECT | `rc_read` | `( SELECT recycle_may_see() AS recycle_may_see)` | — |

---

## recycle_issues

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `mrs_line_id` | bigint | **no** |  | → recycle_mrs_lines(id) |
| 3 | `qty` | numeric | **no** |  |  |
| 4 | `unit_cost` | numeric | **no** |  |  |
| 5 | `issued_at` | timestamp with time zone | **no** | `now()` |  |
| 6 | `issued_by` | uuid | yes |  |  |
| 7 | `issued_by_name` | text | **no** | `''::text` |  |
| 8 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 9 | `sys_created_by` | uuid | yes |  |  |
| 10 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 11 | `sys_updated_by` | uuid | yes |  |  |
| 12 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(recycle_issues_sys_id_key)_

**References:**

- `mrs_line_id` → **recycle_mrs_lines**(`id`) · on delete no action _(recycle_issues_mrs_line_id_fkey)_

**Constraints:**

- `recycle_issues_qty_check` — `CHECK ((qty > (0)::numeric))`
- `recycle_issues_unit_cost_check` — `CHECK ((unit_cost >= (0)::numeric))`

**Triggers:** `recycle_issues_guard` → `recycle_issues_guard()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `ri_insert` | — | `( SELECT recycle_may('recycle.issue'::text) AS recycle_may)` |
| SELECT | `ri_read` | `( SELECT recycle_may_see() AS recycle_may_see)` | — |

---

## recycle_mrs

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `mrs_no` | text | yes |  |  |
| 3 | `request_id` | bigint | yes |  | → recycle_requests(id) |
| 4 | `requested_for` | uuid | yes |  |  |
| 5 | `requested_for_name` | text | **no** | `''::text` |  |
| 6 | `remarks` | text | **no** | `''::text` |  |
| 7 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 8 | `created_by` | uuid | yes |  |  |
| 9 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 10 | `sys_created_by` | uuid | yes |  |  |
| 11 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 12 | `sys_updated_by` | uuid | yes |  |  |
| 13 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `mrs_no` _(recycle_mrs_mrs_no_key)_ · `mrs_no` _(recycle_mrs_mrs_no_key)_ · `sys_id` _(recycle_mrs_sys_id_key)_

**References:**

- `request_id` → **recycle_requests**(`id`) · on delete no action _(recycle_mrs_request_id_fkey)_

**Referenced by:** `recycle_mrs_lines.mrs_id`

**Triggers:** `recycle_mrs_guard` → `recycle_mrs_guard()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `rm_insert` | — | `( SELECT recycle_may('recycle.request'::text) AS recycle_may)` |
| SELECT | `rm_read` | `( SELECT recycle_may_see() AS recycle_may_see)` | — |

---

## recycle_mrs_lines

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `mrs_id` | bigint | **no** |  | → recycle_mrs(id) |
| 3 | `part_code` | text | **no** |  |  |
| 4 | `part_description` | text | **no** | `''::text` |  |
| 5 | `qty` | numeric | **no** |  |  |
| 6 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 7 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 8 | `sys_created_by` | uuid | yes |  |  |
| 9 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 10 | `sys_updated_by` | uuid | yes |  |  |
| 11 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(recycle_mrs_lines_sys_id_key)_

**References:**

- `mrs_id` → **recycle_mrs**(`id`) · on delete cascade _(recycle_mrs_lines_mrs_id_fkey)_

**Referenced by:** `recycle_issues.mrs_line_id`

**Constraints:**

- `recycle_mrs_lines_qty_check` — `CHECK ((qty > (0)::numeric))`

**Triggers:** `recycle_mrs_lines_guard` → `recycle_mrs_lines_guard()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `rml_insert` | — | `( SELECT recycle_may('recycle.request'::text) AS recycle_may)` |
| SELECT | `rml_read` | `( SELECT recycle_may_see() AS recycle_may_see)` | — |

---

## recycle_other_costs

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `request_id` | bigint | **no** |  | → recycle_requests(id) |
| 3 | `cost_type` | text | **no** | `'Other'::text` | Labour · Courier · Vendor · Other |
| 4 | `description` | text | **no** | `''::text` |  |
| 5 | `amount` | numeric | **no** |  |  |
| 6 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 7 | `created_by` | uuid | yes |  |  |
| 8 | `created_by_name` | text | **no** | `''::text` |  |
| 9 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 10 | `sys_created_by` | uuid | yes |  |  |
| 11 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 12 | `sys_updated_by` | uuid | yes |  |  |
| 13 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(recycle_other_costs_sys_id_key)_

**References:**

- `request_id` → **recycle_requests**(`id`) · on delete no action _(recycle_other_costs_request_id_fkey)_

**Constraints:**

- `recycle_other_costs_amount_check` — `CHECK ((amount >= (0)::numeric))`

**Triggers:** `recycle_other_costs_guard` → `recycle_other_costs_guard()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `roc_delete` | `( SELECT recycle_may('recycle.close'::text) AS recycle_may)` | — |
| INSERT | `roc_insert` | — | `( SELECT recycle_may('recycle.close'::text) AS recycle_may)` |
| SELECT | `roc_read` | `( SELECT recycle_may_see() AS recycle_may_see)` | — |

---

## recycle_requests

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `rcy_no` | text | yes |  |  |
| 3 | `received_on` | date | **no** | `((now() AT TIME ZONE 'Asia/Kolkata'::text))::date` |  |
| 4 | `part_code` | text | **no** |  |  |
| 5 | `part_description` | text | **no** | `''::text` |  |
| 6 | `serial` | text | **no** | `''::text` |  |
| 7 | `qty` | numeric | **no** | `1` |  |
| 8 | `received_from` | text | **no** | `''::text` |  |
| 9 | `call_ref` | text | **no** | `''::text` |  |
| 10 | `remarks` | text | **no** | `''::text` |  |
| 11 | `job_done` | text | **no** | `''::text` |  |
| 12 | `status` | text | **no** | `'Open'::text` | Open · Returned · Not recyclable |
| 13 | `returned_part_code` | text | **no** | `''::text` |  |
| 14 | `returned_qty` | numeric | yes |  |  |
| 15 | `returned_on` | date | yes |  |  |
| 16 | `not_recyclable_reason` | text | **no** | `''::text` |  |
| 17 | `closed_at` | timestamp with time zone | yes |  |  |
| 18 | `closed_by` | uuid | yes |  |  |
| 19 | `closed_by_name` | text | **no** | `''::text` |  |
| 20 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 21 | `created_by` | uuid | yes |  |  |
| 22 | `created_by_name` | text | **no** | `''::text` |  |
| 23 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 24 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 25 | `sys_created_by` | uuid | yes |  |  |
| 26 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 27 | `sys_updated_by` | uuid | yes |  |  |
| 28 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 29 | `work_started_at` | timestamp with time zone | yes |  |  |
| 30 | `work_started_by` | uuid | yes |  |  |
| 31 | `work_started_by_name` | text | **no** | `''::text` |  |
| 32 | `mrn_ref` | text | **no** | `''::text` |  |

**Unique:** `rcy_no` _(recycle_requests_rcy_no_key)_ · `rcy_no` _(recycle_requests_rcy_no_key)_ · `sys_id` _(recycle_requests_sys_id_key)_

**Referenced by:** `recycle_consumption.request_id` · `recycle_mrs.request_id` · `recycle_other_costs.request_id`

**Constraints:**

- `recycle_requests_qty_check` — `CHECK ((qty > (0)::numeric))`
- `recycle_requests_returned_qty_check` — `CHECK (((returned_qty IS NULL) OR (returned_qty > (0)::numeric)))`

**Triggers:** `recycle_requests_guard` → `recycle_requests_guard()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `rr_insert` | — | `( SELECT recycle_may('recycle.register'::text) AS recycle_may)` |
| SELECT | `rr_read` | `( SELECT recycle_may_see() AS recycle_may_see)` | — |
| UPDATE | `rr_update` | `(( SELECT recycle_may('recycle.register'::text) AS recycle_may) OR ( SELECT recycle_may('recycle.close'::text) AS recycle_may))` | `(( SELECT recycle_may('recycle.register'::text) AS recycle_may) OR ( SELECT recycle_may('recycle.close'::text) AS recycle_may))` |

---

## reports

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `ucn` | text | **no** |  |  |
| 3 | `call_number` | text | yes | `''::text` |  |
| 4 | `call_status` | text | yes | `''::text` |  |
| 5 | `pending_reason` | text | yes | `''::text` | master: pendingreason (Call Pending Reason) |
| 6 | `manual_report` | text | yes | `''::text` |  |
| 7 | `data` | jsonb | **no** | `'{}'::jsonb` |  |
| 8 | `engineer` | text | yes | `''::text` |  |
| 9 | `engineer_email` | text | yes | `''::text` |  |
| 10 | `visit_at` | timestamp with time zone | yes |  |  |
| 11 | `updated_by` | uuid | yes |  | → users(id) |
| 12 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 13 | `uid` | text | yes |  |  |
| 14 | `source_ref` | text | **no** | `''::text` | The original AppSheet file reference this row's manual_report was derived from. Kept so a wrong link can be re-resolved. |
| 15 | `mapped_at` | timestamp with time zone | yes |  | Set when the row was loaded by the bulk report → call mapping, not reported live. |
| 16 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 17 | `sys_created_by` | uuid | yes |  |  |
| 18 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 19 | `sys_updated_by` | uuid | yes |  |  |
| 20 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(reports_sys_id_key)_ · `uid` _(reports_uid_uniq)_

**References:**

- `updated_by` → **users**(`id`) · on delete no action _(reports_updated_by_fkey)_

**Triggers:** `no_hard_delete` → `block_hard_delete()` · `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `reports_touch_call` → `reports_touch_call()` · `reports_visit_date_guard` → `reports_visit_date_guard()` · `zz_pdv3_sync_d` → `pd3_on_change()` · `zz_pdv3_sync_i` → `pd3_on_change()` · `zz_pdv3_sync_u` → `pd3_on_change()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `reports_delete` | `call_perm(ucn, 'report.visit'::text)` | — |
| INSERT | `reports_insert` | — | `call_perm(ucn, 'report.visit'::text)` |
| SELECT | `reports_read` | `(( SELECT is_admin() AS is_admin) OR (( SELECT has_perm('calls.view'::text) AS has_perm) AND (( SELECT can_view_all_calls() AS can_view_all_calls) OR (EXISTS ( SELECT 1    FROM cal…` | — |
| UPDATE | `reports_update` | `call_perm(ucn, 'report.visit'::text)` | `call_perm(ucn, 'report.visit'::text)` |

---

## req_visit_table

> Req_VisitTable (0475): the visit a Request Registration v2 request records when Call Attended? = Yes, keyed <True Key>-<Product>-<Serial>; filed as the call's visit when the request is registered.

**Primary key:** `visit_key` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `visit_key` | text | **no** |  |  |
| 2 | `true_key` | text | **no** |  |  |
| 3 | `request_unique_key` | text | **no** |  |  |
| 4 | `product` | text | **no** | `''::text` |  |
| 5 | `serial_no` | text | **no** | `''::text` |  |
| 6 | `call_status` | text | **no** | `'Unsolved'::text` |  |
| 7 | `pending_reason` | text | **no** |  |  |
| 8 | `engineer` | text | **no** | `''::text` |  |
| 9 | `engineer_email` | text | **no** | `''::text` |  |
| 10 | `visit_date` | date | **no** |  |  |
| 11 | `visit_entry_at` | timestamp with time zone | **no** | `now()` |  |
| 12 | `ucn` | text | **no** | `''::text` |  |
| 13 | `report_uid` | text | **no** | `''::text` |  |
| 14 | `filed_at` | timestamp with time zone | yes |  |  |
| 15 | `created_by` | uuid | yes |  |  |
| 16 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 17 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 18 | `sys_created_by` | uuid | yes |  |  |
| 19 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 20 | `sys_updated_by` | uuid | yes |  |  |
| 21 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(req_visit_table_sys_id_key)_

**Constraints:**

- `req_visit_table_reason` — `CHECK ((btrim(pending_reason) <> ''::text))`

**Triggers:** `req_visit_table_bi` → `req_visit_table_bi()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `rvt_insert` | — | `( SELECT has_perm('mod:/request-registration-v2'::text) AS has_perm)` |
| SELECT | `rvt_read` | `(EXISTS ( SELECT 1    FROM call_requests r   WHERE (r.unique_key = req_visit_table.request_unique_key)))` | — |

---

## role_table_views

> How a register looks for a role: columns, order, widths, grouping, filters. role = '' means everyone. set_at is compared against the reader's own arrangement — the later decision wins.

**Primary key:** `storage_key, role` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `storage_key` | text | **no** |  |  |
| 2 | `role` | text | **no** | `''::text` |  |
| 3 | `view` | jsonb | **no** | `'{}'::jsonb` |  |
| 4 | `set_at` | bigint | **no** | `((EXTRACT(epoch FROM now()) * (1000)::numeric))::bigint` |  |
| 5 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 6 | `updated_by` | uuid | yes |  | → users(id) |
| 7 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 8 | `sys_created_by` | uuid | yes |  |  |
| 9 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 10 | `sys_updated_by` | uuid | yes |  |  |
| 11 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(role_table_views_sys_id_key)_

**References:**

- `updated_by` → **users**(`id`) · on delete no action _(role_table_views_updated_by_fkey)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `rtv_write` | `(is_admin() OR has_perm('layouts.share'::text))` | `(is_admin() OR has_perm('layouts.share'::text))` |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| SELECT | `rtv_read` | `(auth.role() = 'authenticated'::text)` | — |

---

## sale_entries

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `sa_number` | text | **no** |  |  |
| 3 | `entry_at` | timestamp with time zone | yes | `now()` | When the Sale Entry was made. Stamped by default; a value supplied by an import is kept, because the AppSheet export carries the real historical date. Not typed on the form. |
| 4 | `party_name` | text | yes | `''::text` |  |
| 5 | `sold_through` | text | yes | `''::text` |  |
| 6 | `invoice_no` | text | yes | `''::text` |  |
| 7 | `invoice_date` | date | yes |  |  |
| 8 | `warranty_start` | date | yes |  |  |
| 9 | `warranty_end` | date | yes |  |  |
| 10 | `warranty_years` | numeric | yes |  |  |
| 11 | `warranty_months` | integer | yes |  |  |
| 12 | `pm_visits` | integer | yes |  |  |
| 13 | `warranty_status` | text | yes | `''::text` |  |
| 14 | `other_details` | text | yes | `''::text` |  |
| 15 | `party_type` | text | yes | `''::text` |  |
| 16 | `profile` | text | yes | `''::text` |  |
| 17 | `country` | text | yes | `''::text` |  |
| 18 | `state` | text | yes | `''::text` |  |
| 19 | `city` | text | yes | `''::text` |  |
| 20 | `engineer` | text | yes | `''::text` |  |
| 21 | `address` | text | yes | `''::text` |  |
| 22 | `pincode` | text | yes | `''::text` |  |
| 23 | `tel1` | text | yes | `''::text` |  |
| 24 | `tel2` | text | yes | `''::text` |  |
| 25 | `pan` | text | yes | `''::text` |  |
| 26 | `gst` | text | yes | `''::text` |  |
| 27 | `tax` | text | yes | `''::text` |  |
| 28 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 29 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 30 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 31 | `created_by` | uuid | yes | `auth.uid()` | → users(id) |
| 32 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 33 | `sys_created_by` | uuid | yes |  |  |
| 34 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 35 | `sys_updated_by` | uuid | yes |  |  |
| 36 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sa_number` _(sale_entries_sa_number_key)_ · `sa_number` _(sale_entries_sa_number_key)_ · `sys_id` _(sale_entries_sys_id_key)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(sale_entries_created_by_fkey)_

**Referenced by:** `sale_items.sa_number`

**Triggers:** `sale_entries_sync_cover` → `cover_header_sync()` · `sale_entries_touch` → `touch_updated_at()` · `zz_pdv2_stale` → `pdv2_mark_stale()` · `zz_pdv3_sync_d` → `pd3_on_change()` · `zz_pdv3_sync_i` → `pd3_on_change()` · `zz_pdv3_sync_u` → `pd3_on_change()` · `zz_sale_entry_to_products` → `sale_entry_to_products()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `sale_entries_delete` | `( SELECT has_perm('cover.edit.delete'::text) AS has_perm)` | — |
| INSERT | `sale_entries_insert` | — | `( SELECT has_perm('cover.edit.entries'::text) AS has_perm)` |
| SELECT | `sale_entries_read` | `(( SELECT has_perm('masters.view'::text) AS has_perm) OR ( SELECT has_perm('cover.edit.entries'::text) AS has_perm) OR ( SELECT is_admin() AS is_admin))` | — |
| UPDATE | `sale_entries_update` | `( SELECT has_perm('cover.edit.entries'::text) AS has_perm)` | `( SELECT has_perm('cover.edit.entries'::text) AS has_perm)` |

---

## sale_items

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `uid` | text | **no** |  |  |
| 3 | `sa_number` | text | **no** |  | → sale_entries(sa_number) |
| 4 | `priority` | integer | yes | `1` |  |
| 5 | `product_code` | text | yes | `''::text` |  |
| 6 | `product_name` | text | yes | `''::text` |  |
| 7 | `serial_number` | text | yes | `''::text` |  |
| 8 | `invoice_no` | text | yes |  |  |
| 9 | `invoice_date` | date | yes |  |  |
| 10 | `sold_through` | text | yes |  |  |
| 11 | `warranty_start` | date | yes |  |  |
| 12 | `warranty_end` | date | yes |  |  |
| 13 | `warranty_years` | numeric | yes |  |  |
| 14 | `warranty_months` | integer | yes |  |  |
| 15 | `pm_visits` | integer | yes |  |  |
| 16 | `warranty_status` | text | yes |  |  |
| 17 | `other_details` | text | yes |  |  |
| 18 | `state` | text | yes |  |  |
| 19 | `city` | text | yes |  |  |
| 20 | `engineer` | text | yes |  |  |
| 21 | `accessories_included` | boolean | yes |  |  |
| 22 | `consumable_included` | boolean | yes |  |  |
| 23 | `contract_price_fixed` | boolean | yes |  |  |
| 24 | `already_sold_to` | text | yes | `''::text` |  |
| 25 | `replacement_unit` | boolean | yes |  |  |
| 26 | `replacement_unit_sl` | text | yes | `''::text` |  |
| 27 | `add_call` | text | yes | `''::text` |  |
| 28 | `inst_call` | text | yes | `''::text` |  |
| 29 | `added_by` | text | yes | `''::text` |  |
| 30 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 31 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 32 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 33 | `created_by` | uuid | yes | `auth.uid()` | → users(id) |
| 34 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 35 | `sys_created_by` | uuid | yes |  |  |
| 36 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 37 | `sys_updated_by` | uuid | yes |  |  |
| 38 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `uid` _(sale_items_uid_key)_ · `sys_id` _(sale_items_sys_id_key)_ · `uid` _(sale_items_uid_key)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(sale_items_created_by_fkey)_
- `sa_number` → **sale_entries**(`sa_number`) · on delete cascade _(sale_items_sa_number_fkey)_

**Triggers:** `sale_items_defaults` → `sale_items_defaults()` · `sale_items_stub_header` → `sale_items_stub_header()` · `sale_items_sync_cover` → `cover_item_sync()` · `zz_pdv2_stale` → `pdv2_mark_stale()` · `zz_pdv3_sync_d` → `pd3_on_change()` · `zz_pdv3_sync_i` → `pd3_on_change()` · `zz_pdv3_sync_u` → `pd3_on_change()` · `zz_sale_item_inst_call_guard` → `sale_item_inst_call_guard()` · `zz_sale_item_to_product` → `sale_item_to_product()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `sale_items_delete` | `( SELECT has_perm('cover.edit.entries'::text) AS has_perm)` | — |
| INSERT | `sale_items_insert` | — | `( SELECT has_perm('cover.edit.entries'::text) AS has_perm)` |
| SELECT | `sale_items_read` | `(( SELECT has_perm('masters.view'::text) AS has_perm) OR ( SELECT has_perm('cover.edit.entries'::text) AS has_perm) OR ( SELECT is_admin() AS is_admin))` | — |
| UPDATE | `sale_items_update` | `( SELECT has_perm('cover.edit.entries'::text) AS has_perm)` | `( SELECT has_perm('cover.edit.entries'::text) AS has_perm)` |

---

## sale_items_inherit_backup

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('sale_items_inherit_backup_id_seq'::regclass)` |  |
| 2 | `item_id` | bigint | **no** |  |  |
| 3 | `sa_number` | text | yes |  |  |
| 4 | `serial_number` | text | yes |  |  |
| 5 | `before` | jsonb | **no** |  |  |
| 6 | `saved_at` | timestamp with time zone | **no** | `now()` |  |
| 7 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 8 | `sys_created_by` | uuid | yes |  |  |
| 9 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 10 | `sys_updated_by` | uuid | yes |  |  |
| 11 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(sale_items_inherit_backup_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## sale_party_refresh_backup

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('sale_party_refresh_backup_id_seq'::regclass)` |  |
| 2 | `sa_number` | text | **no** |  |  |
| 3 | `party_name` | text | yes |  |  |
| 4 | `before` | jsonb | **no** |  |  |
| 5 | `after` | jsonb | **no** |  |  |
| 6 | `saved_at` | timestamp with time zone | **no** | `now()` |  |
| 7 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 8 | `sys_created_by` | uuid | yes |  |  |
| 9 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 10 | `sys_updated_by` | uuid | yes |  |  |
| 11 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(sale_party_refresh_backup_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## saved_charts

> A chart somebody built and kept. role NULL = private to owner; '' = everyone; otherwise that role key. The spec holds a dimension and a chart type — never data.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `page` | text | **no** |  |  |
| 3 | `name` | text | **no** |  |  |
| 4 | `role` | text | yes |  |  |
| 5 | `owner` | uuid | yes |  | → users(id) |
| 6 | `spec` | jsonb | **no** | `'{}'::jsonb` |  |
| 7 | `set_at` | bigint | **no** | `((EXTRACT(epoch FROM now()) * (1000)::numeric))::bigint` |  |
| 8 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 9 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 10 | `updated_by` | uuid | yes |  | → users(id) |
| 11 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 12 | `sys_created_by` | uuid | yes |  |  |
| 13 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 14 | `sys_updated_by` | uuid | yes |  |  |
| 15 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `page, owner, name) WHERE (role IS NULL` _(partial)_ _(saved_charts_mine_uniq)_ · `page, role, name) WHERE (role IS NOT NULL` _(partial)_ _(saved_charts_shared_uniq)_ · `sys_id` _(saved_charts_sys_id_key)_

**References:**

- `owner` → **users**(`id`) · on delete no action _(saved_charts_owner_fkey)_
- `updated_by` → **users**(`id`) · on delete no action _(saved_charts_updated_by_fkey)_

**Triggers:** `saved_charts_stamp` → `saved_charts_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `sc_write_mine` | `((role IS NULL) AND (owner = auth.uid()))` | `((role IS NULL) AND (owner = auth.uid()))` |
| ALL | `sc_write_shared` | `((role IS NOT NULL) AND (is_admin() OR has_perm('charts.share'::text)))` | `((role IS NOT NULL) AND (is_admin() OR has_perm('charts.share'::text)))` |
| SELECT | `sc_read` | `(((role IS NULL) AND (owner = auth.uid())) OR (role = ''::text) OR (role = my_role()))` | — |

---

## sla_rules

**Primary key:** `key` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `key` | text | **no** |  |  |
| 2 | `label` | text | **no** |  |  |
| 3 | `target_hours` | integer | **no** |  |  |
| 4 | `active` | boolean | **no** | `true` |  |
| 5 | `sort_order` | integer | **no** | `0` |  |
| 6 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 7 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 8 | `sys_created_by` | uuid | yes |  |  |
| 9 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 10 | `sys_updated_by` | uuid | yes |  |  |
| 11 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(sla_rules_sys_id_key)_

**Constraints:**

- `sla_rules_label_named` — `CHECK ((btrim(label) <> ''::text))`

**Triggers:** `sla_rules_touch` → `sla_rules_touch()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `sla_write` | `(is_admin() OR has_perm('config.manage'::text))` | `(is_admin() OR has_perm('config.manage'::text))` |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| SELECT | `sla_read` | `(auth.role() = 'authenticated'::text)` | — |

---

## spare_consumption

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `ucn` | text | yes | `''::text` |  |
| 3 | `call_number` | text | yes | `''::text` |  |
| 4 | `part` | text | yes | `''::text` |  |
| 5 | `qty` | numeric | yes | `1` |  |
| 6 | `engineer` | text | yes | `''::text` |  |
| 7 | `data` | jsonb | **no** | `'{}'::jsonb` |  |
| 8 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 9 | `created_by` | uuid | yes |  | → users(id) |
| 10 | `engineer_email` | text | yes | `''::text` |  |
| 11 | `source` | text | **no** | `'Report'::text` |  |
| 12 | `remarks` | text | yes | `''::text` |  |
| 13 | `recorded_by` | text | yes | `''::text` |  |
| 14 | `original_qty` | numeric | yes |  |  |
| 15 | `adjusted_by` | text | yes |  |  |
| 16 | `adjusted_at` | timestamp with time zone | yes |  |  |
| 17 | `adjustment_reason` | text | yes |  |  |
| 18 | `grir` | text | **no** | `''::text` | GRIR / traceability reference for the part actually fitted — batch, goods-receipt or serial. Recorded by the engineer at consumption. |
| 19 | `source_ref` | text | **no** | `''::text` | The row id this line came from when it was imported. Lets a re-load correct rather than duplicate. |
| 20 | `source_ref_key` | text _(generated)_ | yes |  |  |
| 21 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 22 | `sys_created_by` | uuid | yes |  |  |
| 23 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 24 | `sys_updated_by` | uuid | yes |  |  |
| 25 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `source_ref_key` _(spare_consumption_source_ref_uniq)_ · `sys_id` _(spare_consumption_sys_id_key)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(spare_consumption_created_by_fkey)_

**Triggers:** `a_import_marker_needs_importer` → `import_marker_needs_importer()` · `consumption_adjust_guard` → `consumption_adjust_guard()` · `consumption_biu` → `consumption_before_insert()` · `consumption_reconcile_guard` → `consumption_reconcile_guard()` · `consumption_stamp_people` → `consumption_stamp_people()` · `labour_charge_qty_one` → `labour_charge_qty_one()` · `no_hard_delete` → `block_hard_delete()` · `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `zz_consumption_needs_visit` → `consumption_needs_a_visit()` · `zz_pm_spare_to_dccr` → `pm_spare_to_dccr()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `cons_write` | — | `CASE     WHEN (COALESCE(source, 'Report'::text) = 'Reconciliation'::text) THEN has_perm('consumption.reconcile'::text)     ELSE (has_perm('visit.spares'::text) OR has_perm('spare.d…` |
| SELECT | `cons_read` | `(( SELECT can_view_all_calls() AS can_view_all_calls) OR (created_by = ( SELECT auth.uid() AS uid)) OR (lower(engineer_email) = lower(( SELECT auth.email() AS email))) OR (lower(TR…` | — |
| UPDATE | `cons_update` | `has_perm('consumption.reconcile'::text)` | `has_perm('consumption.reconcile'::text)` |

---

## spare_consumption_history

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `engineer` | text | **no** |  |  |
| 3 | `engineer_key` | text _(generated)_ | yes |  |  |
| 4 | `part` | text | **no** |  |  |
| 5 | `part_code` | text _(generated)_ | yes |  |  |
| 6 | `qty` | numeric | **no** |  |  |
| 7 | `consumed_at` | timestamp with time zone | yes |  |  |
| 8 | `ucn` | text | **no** | `''::text` |  |
| 9 | `call_number` | text | **no** | `''::text` |  |
| 10 | `party_name` | text | **no** | `''::text` |  |
| 11 | `source` | text | **no** |  |  |
| 12 | `source_key` | text _(generated)_ | yes |  |  |
| 13 | `ref` | text | **no** | `''::text` |  |
| 14 | `remarks` | text | **no** | `''::text` |  |
| 15 | `data` | jsonb | **no** | `'{}'::jsonb` |  |
| 16 | `recorded_by` | uuid | yes |  | → users(id) |
| 17 | `recorded_by_name` | text | **no** | `''::text` |  |
| 18 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 19 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 20 | `sys_created_by` | uuid | yes |  |  |
| 21 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 22 | `sys_updated_by` | uuid | yes |  |  |
| 23 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `source_key, ref` _(spare_consumption_history_ref_uniq)_ · `sys_id` _(spare_consumption_history_sys_id_key)_

**References:**

- `recorded_by` → **users**(`id`) · on delete no action _(spare_consumption_history_recorded_by_fkey)_

**Constraints:**

- `spare_consumption_history_qty_check` — `CHECK ((qty >= (0)::numeric))`

**Triggers:** `spare_consumption_history_biu` → `spare_consumption_history_biu()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `sch_write` | `(( SELECT has_perm('consumption.reconcile'::text) AS has_perm) OR ( SELECT has_perm('spare.dispatch'::text) AS has_perm))` | `(( SELECT has_perm('consumption.reconcile'::text) AS has_perm) OR ( SELECT has_perm('spare.dispatch'::text) AS has_perm))` |
| SELECT | `sch_read` | `(( SELECT can_view_all_calls() AS can_view_all_calls) OR ( SELECT has_perm('data.view_all'::text) AS has_perm) OR (lower(btrim(engineer)) IN ( SELECT lower(btrim(v.n)) AS lower    …` | — |

---

## spare_dispatch_counters

**Primary key:** `series, period` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `series` | text | **no** |  |  |
| 2 | `period` | text | **no** |  |  |
| 3 | `last_no` | integer | **no** | `0` |  |

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## spare_dispatch_lines

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `dispatch_uid` | text | **no** |  |  |
| 3 | `line_id` | bigint | **no** |  | → spare_request_lines(id) |
| 4 | `line_uid` | text | yes | `''::text` |  |
| 5 | `part` | text | yes | `''::text` |  |
| 6 | `qty` | numeric | **no** | `0` |  |
| 7 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 8 | `received_at` | timestamp with time zone | yes |  |  |
| 9 | `received_by` | text | yes | `''::text` |  |
| 10 | `receipt_remarks` | text | yes | `''::text` |  |
| 11 | `refurbished` | boolean | **no** | `false` |  |
| 12 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 13 | `sys_created_by` | uuid | yes |  |  |
| 14 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 15 | `sys_updated_by` | uuid | yes |  |  |
| 16 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(spare_dispatch_lines_sys_id_key)_

**References:**

- `line_id` → **spare_request_lines**(`id`) · on delete cascade _(spare_dispatch_lines_line_id_fkey)_

**Triggers:** `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `refurb_not_in_audit_mode` → `refurb_not_in_audit_mode()` · `stock_cut_keeps_balance` → `stock_cut_keeps_balance()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `sdl_write` | `( SELECT has_perm('spare.dispatch'::text) AS has_perm)` | `( SELECT has_perm('spare.dispatch'::text) AS has_perm)` |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| SELECT | `sdl_read` | `(auth.role() = 'authenticated'::text)` | — |

---

## spare_dispatches

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `uid` | text | **no** |  |  |
| 3 | `dc_number` | text | yes |  |  |
| 4 | `dc_date` | date | **no** | `CURRENT_DATE` |  |
| 5 | `engineer` | text | **no** |  |  |
| 6 | `engineer_email` | text | yes | `''::text` |  |
| 7 | `courier` | text | yes | `''::text` |  |
| 8 | `remarks` | text | yes | `''::text` |  |
| 9 | `line_count` | integer | **no** | `0` |  |
| 10 | `total_qty` | numeric | **no** | `0` |  |
| 11 | `dispatched_by` | text | yes | `''::text` |  |
| 12 | `dispatched_at` | timestamp with time zone | **no** | `now()` |  |
| 13 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 14 | `created_by` | uuid | yes | `auth.uid()` | → users(id) |
| 15 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 16 | `sys_created_by` | uuid | yes |  |  |
| 17 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 18 | `sys_updated_by` | uuid | yes |  |  |
| 19 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `uid` _(spare_dispatches_uid_key)_ · `sys_id` _(spare_dispatches_sys_id_key)_ · `uid` _(spare_dispatches_uid_key)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(spare_dispatches_created_by_fkey)_

**Triggers:** `spare_dispatches_assign_no` → `spare_dispatches_assign_no()` · `spare_dispatches_stamp_actor` → `spare_dispatches_stamp_actor()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `sd_insert` | — | `(is_admin() OR has_perm('spare.dispatch'::text))` |
| SELECT | `sd_read` | `(( SELECT is_admin() AS is_admin) OR (created_by = ( SELECT auth.uid() AS uid)) OR ( SELECT has_perm('spare.dispatch'::text) AS has_perm) OR (lower(btrim(engineer)) IN ( SELECT low…` | — |
| UPDATE | `sd_update` | `(is_admin() OR has_perm('spare.dispatch'::text))` | `(is_admin() OR has_perm('spare.dispatch'::text))` |

---

## spare_issue_history

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `engineer` | text | **no** |  |  |
| 3 | `engineer_key` | text _(generated)_ | yes |  |  |
| 4 | `part` | text | **no** |  |  |
| 5 | `part_code` | text _(generated)_ | yes |  |  |
| 6 | `qty` | numeric | **no** |  |  |
| 7 | `issued_at` | timestamp with time zone | yes |  |  |
| 8 | `so_no` | text | **no** | `''::text` |  |
| 9 | `line_uid` | text | **no** | `''::text` |  |
| 10 | `source` | text | **no** |  |  |
| 11 | `source_key` | text _(generated)_ | yes |  |  |
| 12 | `ref` | text | **no** | `''::text` |  |
| 13 | `remarks` | text | **no** | `''::text` |  |
| 14 | `data` | jsonb | **no** | `'{}'::jsonb` |  |
| 15 | `recorded_by` | uuid | yes |  | → users(id) |
| 16 | `recorded_by_name` | text | **no** | `''::text` |  |
| 17 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 18 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 19 | `sys_created_by` | uuid | yes |  |  |
| 20 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 21 | `sys_updated_by` | uuid | yes |  |  |
| 22 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `source_key, ref` _(spare_issue_history_ref_uniq)_ · `sys_id` _(spare_issue_history_sys_id_key)_

**References:**

- `recorded_by` → **users**(`id`) · on delete no action _(spare_issue_history_recorded_by_fkey)_

**Constraints:**

- `spare_issue_history_qty_check` — `CHECK ((qty > (0)::numeric))`

**Triggers:** `spare_issue_history_biu` → `spare_issue_history_biu()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `sih_write` | `(( SELECT has_perm('consumption.reconcile'::text) AS has_perm) OR ( SELECT has_perm('spare.dispatch'::text) AS has_perm))` | `(( SELECT has_perm('consumption.reconcile'::text) AS has_perm) OR ( SELECT has_perm('spare.dispatch'::text) AS has_perm))` |
| SELECT | `sih_read` | `(( SELECT can_view_all_calls() AS can_view_all_calls) OR ( SELECT has_perm('data.view_all'::text) AS has_perm) OR (lower(btrim(engineer)) IN ( SELECT lower(btrim(v.n)) AS lower    …` | — |

---

## spare_or_counters

**Primary key:** `period` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `period` | text | **no** |  |  |
| 2 | `last_no` | integer | **no** | `0` |  |

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## spare_request_engineer_log

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `request_uid` | text | **no** |  | → spare_requests(uid) |
| 3 | `or_no` | text | yes | `''::text` |  |
| 4 | `from_engineer` | text | yes | `''::text` |  |
| 5 | `from_email` | text | yes | `''::text` |  |
| 6 | `to_engineer` | text | yes | `''::text` |  |
| 7 | `to_email` | text | yes | `''::text` |  |
| 8 | `reason` | text | yes | `''::text` |  |
| 9 | `changed_at` | timestamp with time zone | **no** | `now()` |  |
| 10 | `changed_by` | uuid | yes |  |  |
| 11 | `changed_by_name` | text | yes | `''::text` |  |
| 12 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 13 | `sys_created_by` | uuid | yes |  |  |
| 14 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 15 | `sys_updated_by` | uuid | yes |  |  |
| 16 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(spare_request_engineer_log_sys_id_key)_

**References:**

- `request_uid` → **spare_requests**(`uid`) · on delete cascade _(spare_request_engineer_log_request_uid_fkey)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `srel_read` | `(( SELECT is_admin() AS is_admin) OR ( SELECT has_perm('spare.reassign'::text) AS has_perm) OR ( SELECT has_perm('spare.dispatch'::text) AS has_perm) OR ( SELECT has_perm('spare.ap…` | — |

---

## spare_request_lines

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `request_uid` | text | **no** |  | → spare_requests(uid) |
| 3 | `part` | text | yes | `''::text` |  |
| 4 | `qty` | numeric | yes | `1` |  |
| 5 | `rm_approval` | text | yes | `'Pending'::text` |  |
| 6 | `admin_approval` | text | yes | `'Pending'::text` |  |
| 7 | `stores_status` | text | yes | `'Pending'::text` |  |
| 8 | `status` | text | yes | `'Pending'::text` |  |
| 9 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 10 | `row_no` | integer | yes |  |  |
| 11 | `rm_by` | text | yes |  |  |
| 12 | `rm_at` | timestamp with time zone | yes |  |  |
| 13 | `commercial_approval` | text | yes | `'Pending'::text` |  |
| 14 | `commercial_by` | text | yes |  |  |
| 15 | `commercial_at` | timestamp with time zone | yes |  |  |
| 16 | `nsm_approval` | text | yes | `'Pending'::text` |  |
| 17 | `nsm_by` | text | yes |  |  |
| 18 | `nsm_at` | timestamp with time zone | yes |  |  |
| 19 | `dc_number` | text | yes |  |  |
| 20 | `courier` | text | yes |  |  |
| 21 | `dispatch_remarks` | text | yes |  |  |
| 22 | `dispatched_by` | text | yes |  |  |
| 23 | `dispatched_at` | timestamp with time zone | yes |  |  |
| 24 | `received_by` | text | yes |  |  |
| 25 | `received_at` | timestamp with time zone | yes |  |  |
| 26 | `receipt_remarks` | text | yes |  |  |
| 27 | `reject_reason` | text | yes |  |  |
| 28 | `rejected_stage` | text | yes |  |  |
| 29 | `stage` | text | yes | `'RM Approval'::text` |  |
| 30 | `line_uid` | text | yes |  |  |
| 31 | `approval_data` | jsonb | **no** | `'{}'::jsonb` |  |
| 32 | `dispatch_uid` | text | yes |  |  |
| 33 | `stock_out_no` | text | yes |  |  |
| 34 | `dispatched_qty` | numeric | **no** | `0` |  |
| 35 | `received_qty` | numeric | **no** | `0` |  |
| 36 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 37 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 38 | `sys_created_by` | uuid | yes |  |  |
| 39 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 40 | `sys_updated_by` | uuid | yes |  |  |
| 41 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `line_uid` _(spare_request_lines_line_uid_idx)_ · `sys_id` _(spare_request_lines_sys_id_key)_

**References:**

- `request_uid` → **spare_requests**(`uid`) · on delete cascade _(spare_request_lines_request_uid_fkey)_

**Referenced by:** `spare_dispatch_lines.line_id`

**Triggers:** `labour_not_requested` → `labour_not_requested()` · `no_hard_delete` → `block_hard_delete()` · `notify_dispatch` → `notify_spare_dispatched()` · `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `spare_line_fixed_once_decided` → `spare_line_fixed_once_decided()` · `spare_line_needs_a_reason` → `spare_line_needs_a_reason()` · `spare_request_line_stub_parent` → `spare_request_line_stub_parent()` · `spare_request_lines_answer_guard` → `spare_request_lines_answer_guard()` · `spare_request_lines_assign_row_no` → `spare_request_lines_assign_row_no()` · `spare_request_lines_dispatch_guard` → `spare_request_lines_dispatch_guard()` · `spare_request_lines_guard` → `spare_request_lines_guard()` · `spare_request_lines_line_uid` → `spare_request_lines_set_line_uid()` · `spare_request_lines_rm_scope_guard` → `spare_request_lines_rm_scope_guard()` · `spare_request_lines_rollup` → `spare_request_lines_rollup()` · `spare_request_lines_set_stage` → `spare_request_lines_set_stage()` · `spare_request_lines_uid_immutable` → `spare_request_lines_uid_immutable()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `srl_insert` | — | `(has_perm('spare.request'::text) AND spare_line_parent_ok(request_uid))` |
| SELECT | `srl_read` | `(EXISTS ( SELECT 1    FROM spare_requests r   WHERE (r.uid = spare_request_lines.request_uid)))` | — |
| UPDATE | `srl_update` | `(can_approve_spares() OR (EXISTS ( SELECT 1    FROM spare_requests r   WHERE ((r.uid = spare_request_lines.request_uid) AND is_spare_requester(r.*)))))` | `(can_approve_spares() OR (EXISTS ( SELECT 1    FROM spare_requests r   WHERE ((r.uid = spare_request_lines.request_uid) AND is_spare_requester(r.*)))))` |

---

## spare_requests

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `uid` | text | **no** |  |  |
| 3 | `req_type` | text | yes | `'Call Based'::text` |  |
| 4 | `engineer` | text | yes | `''::text` |  |
| 5 | `engineer_email` | text | yes | `''::text` |  |
| 6 | `ucn` | text | yes | `''::text` |  |
| 7 | `call_number` | text | yes | `''::text` |  |
| 8 | `party_name` | text | yes | `''::text` |  |
| 9 | `product_name` | text | yes | `''::text` |  |
| 10 | `serial` | text | yes | `''::text` |  |
| 11 | `complaint` | text | yes | `''::text` |  |
| 12 | `item_status` | text | yes | `''::text` |  |
| 13 | `handstock_reason` | text | yes | `''::text` |  |
| 14 | `remarks` | text | yes | `''::text` |  |
| 15 | `status` | text | yes | `'Pending'::text` |  |
| 16 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 17 | `created_by` | uuid | yes | `auth.uid()` | → users(id) |
| 18 | `rm_approval` | text | yes | `'Pending'::text` |  |
| 19 | `rm_by` | text | yes |  |  |
| 20 | `rm_at` | timestamp with time zone | yes |  |  |
| 21 | `commercial_approval` | text | yes | `'Pending'::text` |  |
| 22 | `commercial_by` | text | yes |  |  |
| 23 | `commercial_at` | timestamp with time zone | yes |  |  |
| 24 | `nsm_approval` | text | yes | `'Pending'::text` |  |
| 25 | `nsm_by` | text | yes |  |  |
| 26 | `nsm_at` | timestamp with time zone | yes |  |  |
| 27 | `stores_status` | text | yes | `'Pending'::text` |  |
| 28 | `dc_number` | text | yes |  |  |
| 29 | `dispatched_by` | text | yes |  |  |
| 30 | `dispatched_at` | timestamp with time zone | yes |  |  |
| 31 | `stage` | text | yes | `'RM Approval'::text` |  |
| 32 | `reject_reason` | text | yes |  |  |
| 33 | `rejected_stage` | text | yes |  |  |
| 34 | `courier` | text | yes |  |  |
| 35 | `dispatch_remarks` | text | yes |  |  |
| 36 | `received_by` | text | yes |  |  |
| 37 | `received_at` | timestamp with time zone | yes |  |  |
| 38 | `receipt_remarks` | text | yes |  |  |
| 39 | `or_no` | text | yes |  |  |
| 40 | `or_req_date` | date | yes |  |  |
| 41 | `extra` | jsonb | **no** | `'{}'::jsonb` | Everything the source export carried that has no field of its own, kept as written. |
| 42 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 43 | `sys_created_by` | uuid | yes |  |  |
| 44 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 45 | `sys_updated_by` | uuid | yes |  |  |
| 46 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `uid` _(spare_requests_uid_key)_ · `or_no` _(spare_requests_or_no_idx)_ · `sys_id` _(spare_requests_sys_id_key)_ · `uid` _(spare_requests_uid_key)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(spare_requests_created_by_fkey)_

**Referenced by:** `spare_request_engineer_log.request_uid` · `spare_request_lines.request_uid`

**Triggers:** `no_hard_delete` → `block_hard_delete()` · `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `spare_request_engineer_guard` → `spare_request_engineer_guard()` · `spare_requests_assign_or_no` → `spare_requests_assign_or_no()` · `spare_requests_cover_code` → `cover_code_stamp()` · `spare_requests_number_immutable` → `spare_requests_number_immutable()` · `spare_requests_stage_guard` → `spare_requests_stage_guard()` · `spare_requests_zz_header_rules` → `spare_requests_zz_header_rules()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `sr_delete` | `((is_admin() OR is_spare_requester(spare_requests.*)) AND (COALESCE(stage, 'RM Approval'::text) = 'RM Approval'::text) AND (COALESCE(rm_approval, 'Pending'::text) = 'Pending'::text…` | — |
| INSERT | `sr_insert` | — | `has_perm('spare.request'::text)` |
| SELECT | `sr_read` | `(( SELECT can_view_all_calls() AS can_view_all_calls) OR (created_by = ( SELECT auth.uid() AS uid)) OR (lower(engineer_email) = lower(( SELECT auth.email() AS email))) OR (lower(bt…` | — |
| UPDATE | `sr_update` | `(can_approve_spares() OR is_spare_requester(spare_requests.*))` | `(can_approve_spares() OR is_spare_requester(spare_requests.*))` |

---

## stock_record_files

> Files kept with a stock transfer (ref = stock_transfers.uid) or a material return (ref = material_returns.uid), any number each, append-only (0426).

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint | **no** | `nextval('stock_record_files_id_seq'::regclass)` |  |
| 2 | `kind` | text | **no** |  | stock_transfer · material_return |
| 3 | `ref` | text | **no** |  |  |
| 4 | `file_name` | text | **no** |  |  |
| 5 | `url` | text | **no** |  |  |
| 6 | `attached_by` | uuid | yes |  |  |
| 7 | `attached_by_name` | text | **no** | `''::text` |  |
| 8 | `attached_at` | timestamp with time zone | **no** | `now()` |  |
| 9 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 10 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 11 | `sys_created_by` | uuid | yes |  |  |
| 12 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 13 | `sys_updated_by` | uuid | yes |  |  |
| 14 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(stock_record_files_sys_id_key)_

**Constraints:**

- `stock_record_files_url_check` — `CHECK ((btrim(url) <> ''::text))`
- `stock_record_files_ref_check` — `CHECK ((btrim(ref) <> ''::text))`
- `stock_record_files_file_name_check` — `CHECK ((btrim(file_name) <> ''::text))`

**Triggers:** `stock_record_files_stamp` → `stock_record_files_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `srf_insert` | — | `(((kind = 'stock_transfer'::text) AND ( SELECT has_perm('stock.transfer'::text) AS has_perm) AND (EXISTS ( SELECT 1    FROM stock_transfers t   WHERE (t.uid = stock_record_files.re…` |
| SELECT | `srf_read` | `(((kind = 'stock_transfer'::text) AND (EXISTS ( SELECT 1    FROM stock_transfers t   WHERE (t.uid = stock_record_files.ref)))) OR ((kind = 'material_return'::text) AND (EXISTS ( SE…` | — |

---

## stock_transfer_counters

**Primary key:** `period` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `period` | text | **no** |  |  |
| 2 | `last_no` | integer | **no** | `0` |  |

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## stock_transfer_lines

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `transfer_uid` | text | **no** |  | → stock_transfers(uid) |
| 3 | `row_no` | integer | yes |  |  |
| 4 | `part` | text | **no** |  |  |
| 5 | `qty` | numeric | **no** |  |  |
| 6 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 7 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 8 | `sys_created_by` | uuid | yes |  |  |
| 9 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 10 | `sys_updated_by` | uuid | yes |  |  |
| 11 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 12 | `reason` | text | **no** | `''::text` | Optional reason for moving THIS part (0322). Blank = the transfer's common remarks apply, which is what the printed MTN shows under Reason for Transfer. |

**Unique:** `sys_id` _(stock_transfer_lines_sys_id_key)_

**References:**

- `transfer_uid` → **stock_transfers**(`uid`) · on delete cascade _(stock_transfer_lines_transfer_uid_fkey)_

**Constraints:**

- `stock_transfer_lines_qty_check` — `CHECK ((qty > (0)::numeric))`

**Triggers:** `stock_transfer_lines_check_stock` → `stock_transfer_lines_check_stock()` · `stock_transfer_lines_row_no` → `stock_transfer_lines_row_no()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `stl_insert` | — | `(has_perm('stock.transfer'::text) AND (EXISTS ( SELECT 1    FROM stock_transfers t   WHERE ((t.uid = stock_transfer_lines.transfer_uid) AND ((t.created_by = auth.uid()) OR is_admin…` |
| SELECT | `stl_read` | `(EXISTS ( SELECT 1    FROM stock_transfers t   WHERE (t.uid = stock_transfer_lines.transfer_uid)))` | — |

---

## stock_transfers

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `uid` | text | **no** |  |  |
| 3 | `from_engineer` | text | **no** |  |  |
| 4 | `to_engineer` | text | **no** |  |  |
| 5 | `transfer_date` | date | **no** | `CURRENT_DATE` |  |
| 6 | `remarks` | text | yes | `''::text` |  |
| 7 | `status` | text | yes | `'Completed'::text` |  |
| 8 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 9 | `created_by` | uuid | yes | `auth.uid()` | → users(id) |
| 10 | `extra` | jsonb | **no** | `'{}'::jsonb` | Everything the source export carried that has no field of its own, kept as written. |
| 11 | `source` | text | **no** | `''::text` | import for a transfer loaded from the sheet era, as material_returns.source already means; empty for one made here. |
| 12 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 13 | `sys_created_by` | uuid | yes |  |  |
| 14 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 15 | `sys_updated_by` | uuid | yes |  |  |
| 16 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `uid` _(stock_transfers_uid_key)_ · `sys_id` _(stock_transfers_sys_id_key)_ · `uid` _(stock_transfers_uid_key)_

**References:**

- `created_by` → **users**(`id`) · on delete no action _(stock_transfers_created_by_fkey)_

**Referenced by:** `stock_transfer_lines.transfer_uid`

**Constraints:**

- `stock_transfer_distinct_parties` — `CHECK ((lower(TRIM(BOTH FROM from_engineer)) <> lower(TRIM(BOTH FROM to_engineer))))`

**Triggers:** `a_import_marker_needs_importer` → `import_marker_needs_importer()` · `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `stock_transfer_header_fixed` → `stock_transfer_header_fixed()` · `stock_transfers_assign_no` → `stock_transfers_assign_no()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `st_insert` | — | `has_perm('stock.transfer'::text)` |
| SELECT | `st_read` | `(( SELECT can_view_all_calls() AS can_view_all_calls) OR (created_by = ( SELECT auth.uid() AS uid)) OR (lower(btrim(from_engineer)) IN ( SELECT lower(btrim(v.n)) AS lower    FROM v…` | — |
| UPDATE | `st_update` | `has_perm('stock.transfer'::text)` | `has_perm('stock.transfer'::text)` |

---

## tracker_items

> A shared list of what is being worked on -- the in-app backlog. One permission (mod:/tracker) grants both the page and the right to add and edit, because "all who have access should be able to add, edit" is the access model. Nothing is auto-deleted: an item is Done or Dropped and stays, because a shared list people delete from is one nobody trusts.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `title` | text | **no** |  |  |
| 3 | `detail` | text | **no** | `''::text` |  |
| 4 | `status` | text | **no** | `'Open'::text` | Open · In progress · Blocked · Done · Dropped |
| 5 | `owner` | text | **no** | `''::text` |  |
| 6 | `area` | text | **no** | `''::text` |  |
| 7 | `due_date` | date | yes |  |  |
| 8 | `sort_order` | integer | **no** | `0` |  |
| 9 | `created_by` | uuid | yes |  |  |
| 10 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 11 | `updated_by` | uuid | yes |  |  |
| 12 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 13 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 14 | `sys_created_by` | uuid | yes |  |  |
| 15 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 16 | `sys_updated_by` | uuid | yes |  |  |
| 17 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(tracker_items_sys_id_key)_

**Triggers:** `zz_tracker_items_stamp` → `tracker_items_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `tracker_delete` | `(has_perm('mod:/tracker'::text) AND has_perm('tracker.delete'::text))` | — |
| INSERT | `tracker_insert` | — | `has_perm('mod:/tracker'::text)` |
| SELECT | `tracker_read` | `has_perm('mod:/tracker'::text)` | — |
| UPDATE | `tracker_update` | `has_perm('mod:/tracker'::text)` | `has_perm('mod:/tracker'::text)` |

---

## training_assignments

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `dir_id` | bigint | **no** |  | → user_directory(id) |
| 3 | `document_id` | bigint | yes |  | → documents(id) |
| 4 | `topic` | text | **no** |  |  |
| 5 | `topic_key` | text _(generated)_ | yes |  |  |
| 6 | `due_date` | date | yes |  |  |
| 7 | `assigned_by` | uuid | yes | `auth.uid()` |  |
| 8 | `assigned_by_name` | text | **no** | `''::text` |  |
| 9 | `assigned_at` | timestamp with time zone | **no** | `now()` |  |
| 10 | `acknowledged_at` | timestamp with time zone | yes |  |  |
| 11 | `cancelled` | boolean | **no** | `false` |  |
| 12 | `cancel_reason` | text | **no** | `''::text` |  |
| 13 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 14 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 15 | `sys_created_by` | uuid | yes |  |  |
| 16 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 17 | `sys_updated_by` | uuid | yes |  |  |
| 18 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `dir_id, topic_key` _(training_assignments_person_topic)_ · `sys_id` _(training_assignments_sys_id_key)_

**References:**

- `dir_id` → **user_directory**(`id`) · on delete no action _(training_assignments_dir_id_fkey)_
- `document_id` → **documents**(`id`) · on delete no action _(training_assignments_document_id_fkey)_

**Triggers:** `training_assignments_touch` → `training_touch()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `tg_insert` | — | `(( SELECT has_perm('training.manage'::text) AS has_perm) OR ( SELECT has_perm('qms.manage'::text) AS has_perm))` |
| SELECT | `tg_read` | `may_see_person(dir_id)` | — |
| UPDATE | `tg_update` | `( SELECT has_perm('training.manage'::text) AS has_perm)` | `( SELECT has_perm('training.manage'::text) AS has_perm)` |

---

## training_attendance

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `session_id` | bigint | **no** |  | → training_sessions(id) |
| 3 | `dir_id` | bigint | **no** |  | → user_directory(id) |
| 4 | `attended` | boolean | **no** | `true` |  |
| 5 | `assessment` | text | **no** | `''::text` | (empty) · Pass · Fail |
| 6 | `score` | numeric | yes |  |  |
| 7 | `remarks` | text | **no** | `''::text` |  |
| 8 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 9 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 10 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 11 | `sys_created_by` | uuid | yes |  |  |
| 12 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 13 | `sys_updated_by` | uuid | yes |  |  |
| 14 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `session_id, dir_id` _(training_attendance_session_person)_ · `sys_id` _(training_attendance_sys_id_key)_

**References:**

- `dir_id` → **user_directory**(`id`) · on delete no action _(training_attendance_dir_id_fkey)_
- `session_id` → **training_sessions**(`id`) · on delete no action _(training_attendance_session_id_fkey)_

**Triggers:** `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `training_attendance_touch` → `training_touch()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `ta_insert` | — | `( SELECT has_perm('training.manage'::text) AS has_perm)` |
| SELECT | `ta_read` | `may_see_person(dir_id)` | — |
| UPDATE | `ta_update` | `( SELECT has_perm('training.manage'::text) AS has_perm)` | `( SELECT has_perm('training.manage'::text) AS has_perm)` |

---

## training_content_by_designation

> The Content of training each User Master designation gets on a Training Form's Record (0458), typed by whoever may manage training.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `designation` | text | **no** |  |  |
| 3 | `designation_key` | text _(generated)_ | yes |  |  |
| 4 | `content` | text | **no** | `''::text` |  |
| 5 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 6 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 7 | `sys_created_by` | uuid | yes |  |  |
| 8 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 9 | `sys_updated_by` | uuid | yes |  |  |
| 10 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `designation_key` _(training_content_designation_key)_ · `sys_id` _(training_content_by_designation_sys_id_key)_ · `designation_key` _(training_content_designation_key)_

**Triggers:** `training_content_stamp` → `training_content_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `tcd_delete` | `( SELECT has_perm('training.manage'::text) AS has_perm)` | — |
| INSERT | `tcd_insert` | — | `( SELECT has_perm('training.manage'::text) AS has_perm)` |
| SELECT | `tcd_read` | `( SELECT has_perm('training.manage'::text) AS has_perm)` | — |
| UPDATE | `tcd_update` | `( SELECT has_perm('training.manage'::text) AS has_perm)` | `( SELECT has_perm('training.manage'::text) AS has_perm)` |

---

## training_requests

> Training Form R/HR/11 (0453): PLAN, RECORD and EVALUATION of the training a new employee is to get, raised with the New Employee Request that asks for them. The Request No. is raised elsewhere and typed in.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `employee_request_id` | bigint | yes |  | → employee_requests(id) |
| 3 | `req_no` | text | **no** | `''::text` |  |
| 4 | `req_date` | date | **no** | `((now() AT TIME ZONE 'Asia/Kolkata'::text))::date` |  |
| 5 | `trainee_name` | text | **no** | `''::text` |  |
| 6 | `designation` | text | **no** | `''::text` |  |
| 7 | `manager_name` | text | **no** | `''::text` |  |
| 8 | `topic` | text | **no** | `''::text` |  |
| 9 | `trainer_name` | text | **no** | `''::text` |  |
| 10 | `trainer_designation` | text | **no** | `''::text` |  |
| 11 | `risk` | text | **no** | `'Low'::text` | Low · Medium · High |
| 12 | `approval` | text | **no** | `'Pending'::text` | Pending · Approved · Not approved |
| 13 | `approved_by_name` | text | **no** | `''::text` |  |
| 14 | `approved_at` | timestamp with time zone | yes |  |  |
| 15 | `not_approved_reason` | text | **no** | `''::text` |  |
| 16 | `from_date` | date | yes |  |  |
| 17 | `to_date` | date | yes |  |  |
| 18 | `record_lines` | jsonb | **no** | `'[]'::jsonb` |  |
| 19 | `evaluation_required` | boolean | yes |  |  |
| 20 | `evaluation_justification` | text | **no** | `''::text` |  |
| 21 | `evaluation_method` | text | **no** | `''::text` |  |
| 22 | `evaluation_plan` | jsonb | **no** | `'[]'::jsonb` |  |
| 23 | `reassessment` | text | **no** | `''::text` | (empty) · Yes · No |
| 24 | `remarks` | text | **no** | `''::text` |  |
| 25 | `created_by` | uuid | yes | `auth.uid()` |  |
| 26 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 27 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 28 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 29 | `sys_created_by` | uuid | yes |  |  |
| 30 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 31 | `sys_updated_by` | uuid | yes |  |  |
| 32 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 33 | `source_doc_url` | text | **no** | `''::text` |  |
| 34 | `source_doc_name` | text | **no** | `''::text` |  |
| 35 | `evaluator_name` | text | **no** | `''::text` |  |
| 36 | `trainer_signed` | jsonb | yes |  |  |
| 37 | `evaluator_signed` | jsonb | yes |  |  |

**Unique:** `employee_request_id` _(training_requests_employee_request_id_key)_ · `employee_request_id` _(training_requests_employee_request_id_key)_ · `sys_id` _(training_requests_sys_id_key)_

**References:**

- `employee_request_id` → **employee_requests**(`id`) · on delete no action _(training_requests_employee_request_id_fkey)_

**Constraints:**

- `training_requests_plan_array` — `CHECK ((jsonb_typeof(evaluation_plan) = 'array'::text))`
- `training_requests_record_array` — `CHECK ((jsonb_typeof(record_lines) = 'array'::text))`
- `training_requests_dates` — `CHECK (((to_date IS NULL) OR (from_date IS NULL) OR (to_date >= from_date)))`

**Triggers:** `no_hard_delete` → `block_hard_delete()` · `training_request_guard` → `training_request_guard()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `trq_insert` | — | `(( SELECT has_perm('training.manage'::text) AS has_perm) AND (employee_request_id IS NULL))` |
| SELECT | `trq_read` | `(( SELECT has_perm('training.manage'::text) AS has_perm) OR ( SELECT has_perm('users.request.approve'::text) AS has_perm) OR (EXISTS ( SELECT 1    FROM employee_requests er   WHERE…` | — |
| UPDATE | `trq_update` | `( SELECT has_perm('training.manage'::text) AS has_perm)` | `( SELECT has_perm('training.manage'::text) AS has_perm)` |

---

## training_sessions

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `topic` | text | **no** |  |  |
| 3 | `document_id` | bigint | yes |  | → documents(id) |
| 4 | `session_date` | date | **no** |  |  |
| 5 | `trainer` | text | **no** | `''::text` |  |
| 6 | `method` | text | **no** | `''::text` |  |
| 7 | `duration_hours` | numeric | yes |  |  |
| 8 | `notes` | text | **no** | `''::text` |  |
| 9 | `attachments` | jsonb | **no** | `'[]'::jsonb` |  |
| 10 | `created_by` | uuid | yes | `auth.uid()` |  |
| 11 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 12 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 13 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 14 | `sys_created_by` | uuid | yes |  |  |
| 15 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 16 | `sys_updated_by` | uuid | yes |  |  |
| 17 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(training_sessions_sys_id_key)_

**References:**

- `document_id` → **documents**(`id`) · on delete no action _(training_sessions_document_id_fkey)_

**Referenced by:** `training_attendance.session_id`

**Constraints:**

- `training_sessions_attachments_array` — `CHECK ((jsonb_typeof(attachments) = 'array'::text))`

**Triggers:** `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `training_sessions_touch` → `training_touch()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| INSERT | `ts_insert` | — | `( SELECT has_perm('training.manage'::text) AS has_perm)` |
| SELECT | `ts_read` | `true` | — |
| UPDATE | `ts_update` | `( SELECT has_perm('training.manage'::text) AS has_perm)` | `( SELECT has_perm('training.manage'::text) AS has_perm)` |

---

## ucn_counters

**Primary key:** `day, type_letter` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `day` | date | **no** |  |  |
| 2 | `type_letter` | character(1) | **no** |  |  |
| 3 | `last_no` | integer | **no** | `0` |  |

**Permissions**

_RLS is ON and there is no policy — **nothing is permitted** to a normal role. Reached only by the owner or a `security definer` function._

---

## user_directory

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `name` | text | **no** |  |  |
| 3 | `email` | text | yes | `''::text` |  |
| 4 | `gmail` | text | yes | `''::text` |  |
| 5 | `designation` | text | yes | `''::text` |  |
| 6 | `reporting_manager` | text | yes | `''::text` |  |
| 7 | `regional_manager` | text | yes | `''::text` |  |
| 8 | `region` | text | yes | `''::text` |  |
| 9 | `validity` | boolean | **no** | `true` |  |
| 10 | `extra` | jsonb | **no** | `'{}'::jsonb` |  |
| 11 | `address` | text | yes | `''::text` |  |
| 12 | `city` | text | yes | `''::text` |  |
| 13 | `state` | text | yes | `''::text` |  |
| 14 | `phone` | text | yes | `''::text` |  |
| 15 | `role` | text | yes | `''::text` | RBAC role key (app_roles.role) granted when this person first signs in. |
| 16 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 17 | `sys_created_by` | uuid | yes |  |  |
| 18 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 19 | `sys_updated_by` | uuid | yes |  |  |
| 20 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 21 | `department` | text | **no** | `''::text` |  |
| 22 | `tags` | ARRAY | **no** | `'{}'::text[]` | Free-text tags, several per person (0408). "CAPA Responsibility" puts the person on the Field Failure Register's CAPA Responsibility list. Trimmed, blanks dropped, one per spelling case-blind. |

**Unique:** `sys_id` _(user_directory_sys_id_key)_

**Referenced by:** `training_assignments.dir_id` · `training_attendance.dir_id` · `user_profile.dir_id` · `user_rr.dir_id`

**Triggers:** `ud_role_guard` → `user_directory_role_guard()` · `user_directory_address_guard` → `user_directory_address_guard()` · `user_directory_carry_rename` → `user_directory_carry_rename()` · `user_directory_carry_rename_records` → `user_directory_carry_rename_records()` · `user_directory_profile_sync` → `sync_profile_from_user_directory()` · `user_directory_tags_tidy` → `user_directory_tags_tidy()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| DELETE | `ud_delete` | `( SELECT has_perm('users.manage.disable'::text) AS has_perm)` | — |
| INSERT | `ud_insert` | — | `( SELECT (has_perm('users.manage.details'::text) OR has_perm('users.manage.create'::text)))` |
| SELECT | `ud_read` | `(auth.role() = 'authenticated'::text)` | — |
| UPDATE | `ud_address_update` | `(is_admin() OR has_perm('spare.dispatch'::text))` | `(is_admin() OR has_perm('spare.dispatch'::text))` |
| UPDATE | `ud_update` | `( SELECT has_perm('users.manage.details'::text) AS has_perm)` | `( SELECT has_perm('users.manage.details'::text) AS has_perm)` |

---

## user_profile

**Primary key:** `dir_id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `dir_id` | bigint | **no** |  | → user_directory(id) |
| 2 | `employee_code` | text | **no** | `''::text` |  |
| 3 | `joining_date` | date | yes |  |  |
| 4 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 5 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 6 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 7 | `sys_created_by` | uuid | yes |  |  |
| 8 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 9 | `sys_updated_by` | uuid | yes |  |  |
| 10 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `lower(btrim(employee_code))) WHERE (btrim(employee_code) <> ''::text` _(partial)_ _(user_profile_employee_code_uniq)_ · `sys_id` _(user_profile_sys_id_key)_

**References:**

- `dir_id` → **user_directory**(`id`) · on delete cascade _(user_profile_dir_id_fkey)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `up_insert` | — | `( SELECT has_perm('users.manage.details'::text) AS has_perm)` |
| SELECT | `up_read` | `may_see_person(dir_id)` | — |
| UPDATE | `up_update` | `( SELECT has_perm('users.manage.details'::text) AS has_perm)` | `( SELECT has_perm('users.manage.details'::text) AS has_perm)` |

---

## user_rr

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `dir_id` | bigint | **no** |  | → user_directory(id) |
| 3 | `title` | text | **no** | `'Roles & Responsibilities'::text` |  |
| 4 | `url` | text | **no** |  |  |
| 5 | `file_name` | text | **no** | `''::text` |  |
| 6 | `effective_from` | date | **no** |  |  |
| 7 | `effective_to` | date | yes |  |  |
| 8 | `notes` | text | **no** | `''::text` |  |
| 9 | `uploaded_by` | uuid | yes | `auth.uid()` |  |
| 10 | `uploaded_by_name` | text | **no** | `''::text` |  |
| 11 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 12 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 13 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 14 | `sys_created_by` | uuid | yes |  |  |
| 15 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 16 | `sys_updated_by` | uuid | yes |  |  |
| 17 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(user_rr_sys_id_key)_

**References:**

- `dir_id` → **user_directory**(`id`) · on delete cascade _(user_rr_dir_id_fkey)_

**Constraints:**

- `user_rr_period` — `CHECK (((effective_to IS NULL) OR (effective_to >= effective_from)))`

**Triggers:** `record_audit_d` → `record_audit_fn()` · `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `user_rr_close_previous` → `user_rr_close_previous()` · `user_rr_touch` → `user_rr_touch()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| INSERT | `rr_insert` | — | `(( SELECT has_perm('users.manage.details'::text) AS has_perm) OR ( SELECT has_perm('training.manage'::text) AS has_perm))` |
| SELECT | `rr_read` | `may_see_person(dir_id)` | — |
| UPDATE | `rr_update` | `(( SELECT has_perm('users.manage.details'::text) AS has_perm) OR ( SELECT has_perm('training.manage'::text) AS has_perm))` | `(( SELECT has_perm('users.manage.details'::text) AS has_perm) OR ( SELECT has_perm('training.manage'::text) AS has_perm))` |

---

## user_signatures

**Primary key:** `user_id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `user_id` | uuid | **no** |  | → users(id) |
| 2 | `signature` | text | **no** | `''::text` |  |
| 3 | `name_line` | text | **no** | `''::text` |  |
| 4 | `title_line` | text | **no** | `''::text` |  |
| 5 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 6 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 7 | `sys_created_by` | uuid | yes |  |  |
| 8 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 9 | `sys_updated_by` | uuid | yes |  |  |
| 10 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 11 | `set_by` | uuid | yes |  |  |
| 12 | `set_by_name` | text | **no** | `''::text` |  |

**Unique:** `sys_id` _(user_signatures_sys_id_key)_

**References:**

- `user_id` → **users**(`id`) · on delete cascade _(user_signatures_user_id_fkey)_

**Triggers:** `zz_user_signature_stamp` → `user_signature_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| DELETE | `usig_delete` | `(user_id = ( SELECT auth.uid() AS uid))` | — |
| INSERT | `usig_insert` | — | `(user_id = ( SELECT auth.uid() AS uid))` |
| SELECT | `usig_read` | `(user_id = ( SELECT auth.uid() AS uid))` | — |
| UPDATE | `usig_update` | `(user_id = ( SELECT auth.uid() AS uid))` | `(user_id = ( SELECT auth.uid() AS uid))` |

---

## validation_results

**Primary key:** `test_id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `test_id` | text | **no** |  |  |
| 2 | `result` | text | **no** | `''::text` |  |
| 3 | `actual` | text | yes | `''::text` |  |
| 4 | `tester` | text | yes | `''::text` |  |
| 5 | `notes` | text | yes | `''::text` |  |
| 6 | `executed_at` | timestamp with time zone | yes |  |  |
| 7 | `recorded_by` | uuid | yes |  | → users(id) |
| 8 | `updated_at` | timestamp with time zone | **no** | `now()` |  |
| 9 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 10 | `sys_created_by` | uuid | yes |  |  |
| 11 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 12 | `sys_updated_by` | uuid | yes |  |  |
| 13 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `sys_id` _(validation_results_sys_id_key)_

**References:**

- `recorded_by` → **users**(`id`) · on delete no action _(validation_results_recorded_by_fkey)_

**Triggers:** `validation_results_stamp` → `validation_results_stamp()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| ALL | `valres_write` | `(is_admin() OR has_perm('validation.manage'::text))` | `(is_admin() OR has_perm('validation.manage'::text))` |
| ALL | `zz_needs_a_profile` | `( SELECT has_a_profile() AS has_a_profile)` | `( SELECT has_a_profile() AS has_a_profile)` |
| SELECT | `valres_read` | `(auth.role() = 'authenticated'::text)` | — |

---

## visit_date_reads

> Visit Date Check (0486): the Service Visit Date a model read on a visit's manual report, one row per visit, written only by the Edge Function read-report-box; resolution set only by resolve_visit_date_read().

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `report_uid` | text | **no** |  |  |
| 3 | `ucn` | text | **no** | `''::text` |  |
| 4 | `recorded_visit_at` | timestamp with time zone | yes |  |  |
| 5 | `read_date` | date | yes |  |  |
| 6 | `read_as_written` | text | yes |  |  |
| 7 | `notes` | text | **no** | `''::text` |  |
| 8 | `outcome` | text | **no** |  | match · mismatch · unreadable · no_box |
| 9 | `model` | text | **no** | `''::text` |  |
| 10 | `tried` | ARRAY | **no** | `'{}'::text[]` |  |
| 11 | `first_error` | text | **no** | `''::text` |  |
| 12 | `ms` | integer | **no** | `0` |  |
| 13 | `input_tokens` | integer | **no** | `0` |  |
| 14 | `output_tokens` | integer | **no** | `0` |  |
| 15 | `cost_usd` | numeric | **no** | `0` |  |
| 16 | `read_by` | uuid | yes |  |  |
| 17 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 18 | `resolution` | text | yes |  | applied · kept |
| 19 | `resolved_by` | uuid | yes |  |  |
| 20 | `resolved_at` | timestamp with time zone | yes |  |  |
| 21 | `old_visit_at` | timestamp with time zone | yes |  |  |
| 22 | `new_visit_at` | timestamp with time zone | yes |  |  |
| 23 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 24 | `sys_created_by` | uuid | yes |  |  |
| 25 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 26 | `sys_updated_by` | uuid | yes |  |  |
| 27 | `sys_updated_on` | timestamp with time zone | yes |  |  |

**Unique:** `report_uid` _(visit_date_reads_report_uid)_ · `sys_id` _(visit_date_reads_sys_id_key)_

**Triggers:** `record_audit_i` → `record_audit_fn()` · `record_audit_u` → `record_audit_fn()` · `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `visit_date_reads_read` | `( SELECT has_perm('visitdate.view'::text) AS has_perm)` | — |

---

## visit_report_crops

> Daily cut-outs (0487): the Service Visit Date box of each visit's manual report, cropped by the daily workflow (no model), one per visit, for a person to compare with the Visit Date.

**Primary key:** `id` · **Row-level security:** **on**

| # | Column | Type | Null | Default | Allowed values / reference |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | bigint _(identity)_ | **no** |  |  |
| 2 | `report_uid` | text | **no** |  |  |
| 3 | `ucn` | text | **no** | `''::text` |  |
| 4 | `engineer` | text | **no** | `''::text` |  |
| 5 | `visit_at` | timestamp with time zone | yes |  |  |
| 6 | `entry_at` | timestamp with time zone | yes |  |  |
| 7 | `entry_day` | date | yes |  |  |
| 8 | `manual_report` | text | **no** | `''::text` |  |
| 9 | `status` | text | **no** |  | found · no_box |
| 10 | `method` | text | **no** | `''::text` |  |
| 11 | `note` | text | **no** | `''::text` |  |
| 12 | `crop_jpeg` | text | **no** | `''::text` |  |
| 13 | `ms` | integer | **no** | `0` |  |
| 14 | `created_at` | timestamp with time zone | **no** | `now()` |  |
| 15 | `sys_id` | uuid | **no** | `gen_random_uuid()` |  |
| 16 | `sys_created_by` | uuid | yes |  |  |
| 17 | `sys_created_on` | timestamp with time zone | yes |  |  |
| 18 | `sys_updated_by` | uuid | yes |  |  |
| 19 | `sys_updated_on` | timestamp with time zone | yes |  |  |
| 20 | `review` | text | yes |  | confirmed · corrected |
| 21 | `reviewed_by` | uuid | yes |  |  |
| 22 | `reviewed_at` | timestamp with time zone | yes |  |  |
| 23 | `old_visit_at` | timestamp with time zone | yes |  |  |
| 24 | `new_visit_at` | timestamp with time zone | yes |  |  |

**Unique:** `report_uid` _(visit_report_crops_report_uid)_ · `sys_id` _(visit_report_crops_sys_id_key)_

**Triggers:** `zzz_sys_stamp` → `sys_stamp()`

**Permissions**

| Command | Policy | Using | With check |
| --- | --- | --- | --- |
| SELECT | `visit_report_crops_read` | `( SELECT has_perm('visitdate.view'::text) AS has_perm)` | — |

---

## Views

A view over an RLS-protected table **must** carry `security_invoker=on`, or it
reads as its OWNER and row-level security stops applying to whoever is reading —
silently, with no error. `npm run check:views` fails any that lacks it.

| View | security_invoker | Columns |
| --- | --- | --- |
| `app_user_names` | _not set_ | 2 |
| `call_dates` | **on** | 6 |
| `call_history_choices` | **on** | 3 |
| `call_history_summary` | **on** | 10 |
| `call_history_uploads` | **on** | 9 |
| `call_report` | **on** | 51 |
| `call_state` | **on** | 6 |
| `calls` | **on** | 54 |
| `consumption_report` | **on** | 40 |
| `contract_details` | **on** | 35 |
| `dccr_call_history_summary` | **on** | 10 |
| `dccr_calls` | **on** | 27 |
| `engineer_stock` | _not set_ | 3 |
| `export_schedule_state` | **on** | 20 |
| `failure_modes_by_product` | **on** | 5 |
| `failure_rate_by_product` | **on** | 15 |
| `feedback_report` | **on** | 28 |
| `feedback_without_report` | **on** | 21 |
| `field_call_review` | **on** | 60 |
| `field_call_review_summary` | **on** | 18 |
| `field_failure_register` | **on** | 62 |
| `handstock_balance` | **on** | 22 |
| `handstock_movements` | **on** | 17 |
| `handstock_movements_history` | **on** | 18 |
| `indoor_dc_list` | **on** | 20 |
| `indoor_job_list` | **on** | 111 |
| `kpi_field_inst` | **on** | 38 |
| `machine_cover` | **on** | 19 |
| `pending_calls` | **on** | 54 |
| `product_database` | **on** | 43 |
| `product_database_compare` | **on** | 43 |
| `product_database_v2` | **on** | 35 |
| `product_database_v2_gate` | _not set_ | 29 |
| `product_database_v3` | **on** | 39 |
| `product_database_v3_gate` | **on** | 34 |
| `product_party_names` | **on** | 2 |
| `product_register_names` | **on** | 2 |
| `recycle_consumption_list` | **on** | 10 |
| `recycle_hand_stock` | **on** | 8 |
| `recycle_mrs_list` | **on** | 17 |
| `recycle_request_list` | **on** | 32 |
| `solved_without_report` | **on** | 16 |
| `spare_pending_dispatch` | **on** | 31 |
| `spare_pending_rm` | **on** | 24 |
| `spare_stock_out_lines` | **on** | 26 |
| `spare_usage` | **on** | 15 |
| `spare_usage_rollup` | **on** | 9 |
| `stores_dispatch_report` | **on** | 28 |
| `tracker_list` | **on** | 20 |
| `training_history` | **on** | 15 |
| `training_status` | **on** | 19 |
| `unused_spare_report` | **on** | 25 |
| `visit_date_check` | **on** | 25 |
| `visit_date_corrections` | **on** | 13 |
| `warranty_sale_details` | **on** | 46 |

**`call_dates`** — Per call: First Attended (earlier of first visit and first spare request), Last Visit and Solved (visit date of the standing Solved - Report Completed entry), all India dates (0424); the Call Pending Reason of the latest visit entry while the call is open (0433); and the engineer of that latest entry, for the Region (0479). security_invoker: one row per call the reader may see.

**`call_report`** — One row per CALL — never per visit — with its latest visit and what was fitted. security_invoker, so it shows a reader exactly the calls they may see and no more.

**`consumption_report`** — One row per spare booked, with its call and that call's latest visit around it. The first sixteen columns are the user's own report format, in their order; everything after is the rest of spare_consumption plus the call fields worth filtering on. `part` is split into code and description here so no consumer repeats it. security_invoker, so a reader sees only the calls their role allows.

**`dccr_call_history_summary`** — DCCR History by year x call type (0496), in the shape of call_history_summary so one screen reads both. security_invoker: counts only what the reader may read.

**`dccr_calls`** — The calls the DCCR reviews (0397): every Field call, and the PM calls that have a DCCR review -- less, while Audit Mode is on, the calls marked hidden for it (0524).

**`feedback_report`** — One row per customer feedback, with the export's own questions as named columns. A blank on a question is "not asked of that kind of visit", not a missing answer. security_invoker, so it shows a reader exactly the feedback they may see.

**`feedback_without_report`** — Customer feedback with no "Solved - Report Completed" visit behind it. The feedback is the evidence that a visit happened; the report is the record of it, and a call carrying one without the other is a visit that was never written up. `missing` names which of the four findings applies. Administrators only, by the module key rather than by a rule of its own (0229).

**`handstock_movements_history`** — Hand stock movements INCLUDING those entered before the latest physical count of the line (before_count = true); the figure reads handstock_movements, which leaves them out (0485).

**`kpi_field_inst`** — The KPI workbook's Field_INST tab, columns A-AG, for Field, Installation and PM calls (PM since 0390); every date an India date and the first spare request read by call_first_spare_dates() (0471; per call by call_first_spare_on() 0425-0450); every day count is the lower of complaint-to and breakdown-to that is not negative (call_days(), 0440), the three "... Days From" columns name the date each count came from (0442), and "Register" says which of the three registers the call is on (0450). The per-call lookup into reports is ONE LATERAL pass (0471; three until then) so the caller's date range narrows the calls FIRST (0159).

**`product_database`** — The install base as it stands NOW: the party from the later of the latest sale and the latest ownership transfer (0238), and the contract and installation call that name that machine AND that party. Item Status is warranty-first over the matching contract; the engineer is always the Party Master's. The stored values are kept beside them as *_keyed.

**`product_database_v2`** — Product Database 2.0 — one row per machine. The ASSEMBLY is stored (refreshed_at says when); the cover STATUS is computed on every read, because it depends on today's date and storing it froze it at the last rebuild (0222).

**`product_party_names`** — Distinct party names FROM THE PRODUCT REGISTER, with how many machines each holds — the source for every Party→Product→Serial picker. The Party Master is a maintained list; this is the record of what exists, and a party with no machines cannot answer "whose machine is this?". Installation call requests are the one exception and fall back to the Party Master and free text, because an installation reaches a customer who has no machine yet (0160).

**`solved_without_report`** — Calls reading Solved whose visit record is incomplete — no visit at all, no visit date, no visit entry date, or no service report. `missing` names every gap on the row. Administrators only, by the module key rather than by a rule of its own (0224).

**`spare_pending_rm`** — Every spare line waiting for a Reporting Manager, with the REQUEST around it: the call, the customer, the product, the SERIAL, the cover, the complaint, the request type and when it was raised. Stage is computed rather than read, because `stage` is a cache and may be stale. security_invoker, so an RM sees only their own team's lines (0116, complaint added 0154).

**`stores_dispatch_report`** — Stores Dispatch Report (0385, 0387, 0388): one row per spare line dispatched, in the AppSheet Stores format -- live dispatches, plus the historical stock outs from 1 January 2025 not already dispatched in RITHI (Source = Historical). Final approval = latest of RM / Commercial / NSM for a live line, the file's Request Final Approval Date for a historical one; blank where none, band "No approval date"; days to dispatch exact to one decimal, banded 00-03D ... >60D; Year / Month / YY - MM of the dispatch in India time.

**`unused_spare_report`** — Not Consumed Against this Call (the report's name; this view keeps its own): two findings -- NOT USED (nothing of that part booked on the call) and SHORT (less booked than was sent). Aggregated per call and part, never per line: a part sent twice on one call would otherwise flag both lines as short whenever the engineer booked the total once. DISPATCHED counts as reached, because acknowledging a delivery is not mandatory and requiring it would empty the report. Spare lines dispatched or received against a call whose part code never appears in that call's consumption. Refused and dropped lines are excluded -- nothing arrived, so nothing could be fitted. Matched on the part CODE because both sides store CODE\|Description and the description drifts. security_invoker, so a reader sees only the calls their role allows.

**`visit_date_corrections`** — Visit Dates corrected through Visit Date Check (0489): when, who, what was present, what it was set to, what is there now. Non-auditable (docs/NON_AUDITABLE_BACKLOG.md).

---

## Master value lists

Maintained by people under **Master**, not enforced by the database. A column fed
by one will still accept anything written to it directly — which is why the app
picks from these lists rather than letting them be typed.

| List key | Feeds |
| --- | --- |
| calltype (Call Type) | `calls.call_type` · `field_calls.call_type` |
| cancelreason (Call Cancel Reason) | `calls.cancel_reason` |
| complaint (Standard Complaint) | `calls.standard_complaint` · `field_calls.standard_complaint` · `installation_calls.standard_complaint` · `pm_calls.standard_complaint` · `call_requests.standard_complaint` |
| dccrgrouping (DCCR Complaint Grouping) | `call_reviews.complaint_grouping` |
| party — derived from the parties table itself | `parties.party_name` |
| pendingreason (Call Pending Reason) | `reports.pending_reason` |
| product — derived from the products table itself | `products.item_name` |
| rootcause (Root Cause Key Word) | `call_reviews.root_cause_keyword` |
| spare — derived from the parts table itself | `parts.item_detail` |

