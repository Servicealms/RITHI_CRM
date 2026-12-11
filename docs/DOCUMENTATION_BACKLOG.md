# Documentation backlog

The user, 2026-11-27: *"dont update documentation for now, we can do that after
all the work is completed. Just keep a Track of the changes in a Documentation
backlog and we can do it later - keep it brief, keep all the logics."*

Each entry below is a change whose documentation has **not** been written yet.
Write it up into the places named, then delete the entry. Until then the code is
the fact; these notes hold every rule so nothing is lost.

Places a change usually reaches: `docs/HOW_TO_USE.md` (handbook) ·
`src/lib/validation.ts` (URS / FRS / OQ) then `npm run docs:reqs` ·
`src/lib/moduleGuide.ts` · `src/lib/flows.ts` · `CLAUDE.md` · `docs/BACKLOG.md`.

Changes up to v0.10.281 (Call History screen, DCCR History, the three Missed PM
hide boxes) are already documented.

---

<!-- New entries go below, newest first. Format:
## vX.Y.Z — title (date)
- What changed, and every rule/decision behind it.
- Where it must be written: handbook section, FRS to add/amend, module guide, etc.
-->

## v0.10.390 — SO-2612-0066 KY641700 -> RKY641700 refurb (2026-12-11)
- The user: "so-2612-0066 - KY641700 - Change it to RKY641700 and fetch the Part Description as per RKY641700 - Mark it as Refurb".
- 0550 (handstock, one-time data fix): spare_dispatch_lines 2866 (SO-2612-0066, OR-2611-0353, request line 11348, qty 1) part := 'RKY641700|' || Part Master description, refurbished := true. Request line unchanged (0064 rule). Matched on id + content; skips with a notice if RKY641700 is missing from the Part Master or Audit Mode is on. Live before: engineer KY641700 1 (this line), RKY641700 0. Probe _so_2612_0066_ky641700.sql; test so_2612_0066_rky641700_test.
- Found: engineer_stock_available() matches the whole part TEXT ("CODE|Description"), so a bare code reads 0 -- use handstock_balance by part_code.
- Write up: nothing beyond the changelog (one-off data fix).

## v0.10.389 — 3.0: owner from a transfer -> Warranty Number = OT number (2026-12-11)
- The user: "In Product Database 3.0 - change logic to Show the OT Number if the owner is from OT and not the SA number".
- 0549 (product_database_3): pd3_compute() = 0537 text + owner_ev carries ot_number (transfer arm: reference_no); warranty_number = coalesce(case when owner rnk = 3 then nullif(btrim(ot_number),'') end, warranty record's num). Dates/months/PM/warranty_from unchanged (warranty record). Blank OT -> warranty record's number. pd3_rebuild_all() once. _status row 448; test pd3_ot_number_test.
- Write up: HOW_TO_USE Product Database 3.0 (Warranty Number), COVER_REQUIREMENTS 3.0 rules.

## v0.10.388 — "Needs manual check" on punctuation-only owner mismatches (2026-12-10)
- The user, on the 13 cause-B Party mismatches: "those punctuations are intentional.. will reconcile manually.. add a note needs manual check". PD matching stays EXACT (lower(btrim) model + serial); 3.0 keeps machine_key().
- 0548 (product_database_3), one-time ('0548_owner_needs_manual_check'): machines with party_name_differs where 3.0 counts more sale/contract/transfer records by machine_key than PD by exact match get products.correction_note += '<DD-Mon-YYYY> needs manual check: owner differs from 3.0 (3.0: <party>, from <record>) -- a record writes this model or serial with different punctuation' (after ' | ', never twice). Owner untouched; not re-added or removed later. _status row 447; test owner_needs_manual_check_test.
- Probe _pd_compare_breakdown.sql (counts only): per-field mismatch shapes + combinations.
- Write up: HOW_TO_USE Product Database (Correction Note meanings).

## v0.10.387 — Party Master: only add parties not in RITHI (2026-12-10)
- The user: "If any of the Party from this List is not present in RITHI, add them" (AppSheet PartyMaster export). The register upserts on name_key, so a plain load would OVERWRITE parties corrected in RITHI.
- UploadDef.addOnly {column,label} (uploads.ts) -> a checkbox on that register in Bulk Uploads (off by default). Ticked: existingValues(table, column) reads every value (paged, by id); planAddOnly drops rows whose addOnlyKey (lowercase, NBSP->space, spaces collapsed, trimmed) exists, and later repeats within the file (first kept; blank names left for the write to refuse); counts shown before confirm; uploadRows(..., {ignoreDuplicates:true}) = ON CONFLICT DO NOTHING as the safety net. Only Party Master has it. check:uploads covers it.
- Also 0547 fix: ownership_transfer_sa is SECURITY DEFINER, executable by authenticated (not anon) -- the transfer trigger runs as the saver; a revoke refused every transfer save (sold_through_dealer_test). Gate inside: no signed-in caller (migration/SQL editor) or has ownership.transfer / masters.view / cover.edit.entries.
- Write up: HOW_TO_USE Bulk Uploads (Party Master).

## v0.10.386 — Transfer with no new warranty date = its own SA's warranty (2026-12-10)
- The user: "in the Ownership Transfer - Where it doesnt get a new Warranty Date - Use the Same details from its SA Number". Chosen: keep OT number; not new = start blank OR equal to its SA's start; SA = transfer.sa_number, else latest sale.
- 0547 (sales_contracts): ownership_transfer_sa(item, serial, sa) (own SA's line for the machine, else that SA's entry; else latest sale, 0531 order). carries_warranty: blank/equal start -> SA start, months, PM visits (SA's overwrite typed), sa_number filled. ownership_transfer_warranty (0383): same, plus END = SA's recorded end when start+months match the SA. Fresh (different start) untouched. Warranty number on PD/3.0 still OT (0383/0533 unchanged).
- Once: candidate transfers re-saved one by one (refused rows skipped + counted); ownership_transfers.correction_note '<date> warranty taken from SA.. (no new warranty date): Warranty Start a -> b; Period..; Warranty End..; PM Visits..; SA Number..'. UI: Ownership Transfer register 'Correction Note' column. _status row 446; test transfer_takes_its_sa_test.
- Write up: HOW_TO_USE Ownership Transfer (fresh warranty tick), COVER_REQUIREMENTS transfer warranty rule.

## v0.10.385 — Product Database owner = latest sale, contract or transfer (2026-12-10)
- The user: "apply this to Product Database and Fix it"; chose "Owner from latest record" + "Warranty start from solved call", "Fix all now, logged + undo".
- 0544 (sales_contracts): machine_current_party() adds contract lines (party: line's else entry's; dated entry_at line/entry, else created_at); latest wins; tie: transfer > contract > sale (3.0's rank). Never installations. machine_owner_details(): contract owner -> Party Master details, decided_by 'Contract MC..'. All callers (products trigger 0457, upsert_product_from_sale, transfers) follow. _status row 443.
- 0545 (product_database_3): product_database_owner_fix_all(batch): every product whose party differs (case/space-insensitive) from machine_owner_details() gets that party + owner's address/city/state/engineer (blank keeps old); logged batch ...000545. Ran once. NO UNDO while the rule stands (trigger re-decides party + details on save; undo_take is overridden -- proved in the test). _status row 444.
- The user: "Make a Note that it was Corrected and Retain the Details of Correction in one Column so that i can check in the UI". 0546 (product_database_2): products.correction_note text default ''; product_database view (0492 text) gains it as LAST column. product_correction_note_from_log(batch, title): '<DD-Mon-YYYY> owner correction: Party A -> B; City X -> Y ... (latest record: Contract MC..)', appended after ' | ', never duplicated. Written for batch 0542 (54 machines) and 0545. UI: Product Database (ProductMaster.tsx) 'Correction Note' column shown by default + in export; productRowToSheet maps it. _status row 445.
- Warranty NOT changed: PD already uses a solved installation for the START only (end = start + period; number = sale's). Reading 3.0's warranty was refused: 3.0 reads installation_warranty_starts.warranty_start, which PD writes (0332) -> circular; a changed "Invoice Date" answer kept the old start (install_warranty_start_test step 5). Remaining PD vs 3.0 warranty differences are about which record counts as latest, not solved calls.
- Supersedes FRS-282.1/.3 wording (sale or transfer only). Write up: FRS-282, HOW_TO_USE Product Database, COVER_REQUIREMENTS owner rule, CLAUDE.md none.

## v0.10.384 — A solved call never decides the owner (2026-12-10)
- The user: "Solved Calls is only applicable for Warranty Start Date. Not the Owner or the Warranty or Contract No".
- 0543 redefines product_database_party_from_records(): only Warranty sale / Contract / Ownership transfer (tie: transfer, sale, contract). Re-run once (one_time_fixes_done '0543_party_not_from_installations', batch ...000543): machines 0542 gave an installation's party disagree with their contract again, so they are group 1 again and get corrected. _status.sql row 442.
- 3.0 already matched: owner_ev and the contract read no installation; an installation supplies the warranty START (end worked out from start + period); its warranty no. is the sale's SA (the call's own, else the machine's latest sale).
- Write up: replace v0.10.383's "or solved installation" in the owner rule.

## v0.10.383 — Group 1 takes the party of its latest record (2026-12-10)
- Asked: "fix group1" -> "Merge all Records - Warranty, Contract, Ownership, Solved Calls -- And sort it by latest and update it from there"; the one machine whose 2026 call names the old party: "Include it".
- Group 1: products with no sale_items line and no ownership_transfers row (lower/btrim name|serial) whose latest contract line's party (line's, else entry's) differs from products.party_name. Live count before: 54.
- 0542 product_database_party_from_records(batch): latest of product_machine_records() kinds Warranty sale / Contract / Ownership transfer / Installation / Old installation with a party, by day desc, at desc (tie: transfer, sale, contract, installation). Additional entries NOT read. Party Master address/city/state/engineer where non-blank. Ran ONCE on apply (one_time_fixes_done '0542_party_from_latest_record'); logged in product_database_fixes under batch 00000000-0000-0000-0000-000000000542; product_database_undo_take() reverses it. Definer, not callable from the API. Stays because products_party_follows_owner leaves the party alone without a sale/transfer.
- Not a standing rule: a later contract naming a new party does not move it. _status.sql row 441; test party_from_latest_record_test.
- Write up: HOW_TO_USE Product Database (where the customer comes from); COVER_REQUIREMENTS owner rule.

## v0.10.382 — One machine side by side (2026-12-10)
- 0541 `product_machine_records(product, serial)` (invoker SQL, authenticated only): sale lines, contract lines, transfers, additional entries, solved installations (RITHI + old) of one machine by machine_key(); dated as 3.0 (sale/contract entry, transfer date, installation visit entry else solved date), oldest first; `label` = 3.0's "took … from" name.
- Compare tab row click → drawer (`MachineSideBySide.tsx`): left Product Database, right 3.0; details (differences inverted) + records. 3.0 marks exact (owner_from / warranty_from / contract no.); PD marks by value (party, warranty no. else installation solved date = warranty from, contract no.), latest matching record. "Open this machine in 3.0" button. _status row 440; suite machine_records_test.
- Docs: HOW_TO_USE (PD3 Compare drawer).

## v0.10.381 — Add? = Yes additional entry adds its machine (2026-12-10)
- 0540 `product_from_additional_entry(id)` (definer, not API): Add? in (yes, y) and machine (lower/btrim name|serial) not in products → insert with entry's party, warranty no/start/end, contract no/type/start/end, PM visits (extra "PM VISITS"), address/city/state/engineer from Party Master. Then sync_product_machine as before (sale/contract still decide). Called first in product_additional_entry_apply().
- No/blank never insert; existing machines filled whatever Add? says; nothing deleted when Add? changes. One-time backfill ('0540_additional_entries_added'), count only. _status row 439; suite additional_entry_adds_machine_test.
- Docs: HOW_TO_USE (Additional Entries / Product Database), CW requirements.

## v0.10.380 — Compare tab: picked field's columns always show (2026-12-10)
- DataTable hides for good any key it first met as an EXTRA (data) field; narrowing the field columns to one chip turned the others' pd_/v3_ keys into extras, so a later chip showed no columns. The Compare tab remounts its DataTable keyed on the shown fields. Record columns renamed "3.0 took the owner / warranty from".

## v0.10.379 — Fix the Product Database from 3.0, one column at a time (2026-12-10)
- 0539 `product_database_take_from_v3(field, batch, limit=1500)` (definer, `pd3.fix` or admin): for rows of `product_database_compare_rows()` flagged on that field, sets `products.<field>` to 3.0's value. Fields: sold_through, warranty_number, warranty_start, warranty_end, pm_visits only. Party refused (products_party_follows_owner re-decides it on write); contract_*/item_status refused (worked out, not stored).
- A blank in 3.0 never erases: counted as `skipped_blank_in_v3`. Slices of ≤1500 per call (API timeout); returns batch/updated/remaining, the screen loops with the same batch.
- Log `product_database_fixes` (batch, product_id, field, before, after, fixed_by/at, undone_at; RLS read = PD3 readers). `product_database_undo_take(batch)` restores `before` only where the row still holds `after`.
- UI: Compare tab, a takeable field's chip → count + "Take 3.0's <field>…" (confirm) + "Undo this run". New key `pd3.fix` (PERM_TREE PD3 row; audit-hidden like pd3.rebuild; no role granted). _status row 438; suite product_database_take_from_v3_test.
- Docs: HOW_TO_USE (PD3 Compare), validation URS/FRS/OQ for pd3.fix.

## v0.10.378 — Comparison in separate columns (2026-12-10)
- Compare tab (`ProductDatabaseCompare.tsx`): each field = two columns, `<Field> · Product Database` and `<Field> · 3.0`; one value per cell, a differing value inverted; "not listed" where the machine is in one database only.
- Field columns shown = those differing in the rows on screen (all if none); a picked field chip shows that field alone. New columns: Listed in, Mismatched fields. CSV unchanged.
- Docs: HOW_TO_USE (PD3 Compare tab).

## v0.10.377 — PD3 stored per machine; PD vs PD3 comparison (2026-12-10)
- User: "why is it re-building every time? i want it like Product Database not Product Database 2.0"; "prepare a Comparison with Product Database and Product Database 3.0 and Highlight Mismatch. in a Separate Table or Report."
- 0537: product_database_v3_mv (materialised view, stale flags, 5-minute pg_cron rebuild) replaced by table product_database_v3_rows (RLS: reader_ok; not anon). pd3_compute(keys) = 0533's rules verbatim, each register filtered by machine_key(...) = any(keys) via new expression indexes. pd3_sync(keys) deletes + re-inserts those machines, in slices of 500 (the rules are quadratic within a pass: 24k machines in one pass 14 s, in slices 1.1 s). Statement-level triggers zz_pdv3_sync_i/_u/_d (transition tables; PG allows only one event per such trigger) on 11 tables; headers reach machines through their lines (sale_entries → sale_items, contract_entries → contract_items, installation_calls/reports → installation rows by UCN, parties → stored rows by party). Cron unscheduled; refresh_product_database_3_if_stale and pdv3_mark_stale dropped. "Rebuild from the registers" = pd3_rebuild_all() behind pd3.rebuild. Gate view now security_invoker over the table. _status rows 430/432 moved.
- 0538: product_database_compare view over function product_database_compare_rows() (a function so the product_database_2 bundle can still drop/recreate product_database). Full join of product_database (today's status) and product_database_v3 on machine_key(); per field pd_/v3_/_differs for party, sold through, warranty no/start/end, contract no/type/start/end, item status, PM visits; text trimmed + case-blind, dates/numbers exact; mismatches[] + mismatch_count; in_product_database / in_pd3. _status row 437; suite product_database_compare_test.
- Screen: PD3 header "Updated as each record is saved"; new tab "Compare with Product Database" (ProductDatabaseCompare.tsx): both values per cell, mismatch inverted, field chips (overlapping, total = machines), Only-in chips, CSV export.
- Write into: handbook PD3 section (no rebuild wait; Compare tab); FRS + test for the compare tab (new action); CLAUDE.md PD3 note (no longer a matview).

## v0.10.376 — A transfer is timestamped by its Transfer Date and time (2026-12-10)
- User: "Transfer Date is Date & Time; Use that as Timestamp and Also as a Separate field as Transfer Date [Date field]".
- 0536: BEFORE trigger ownership_transfer_a_timestamp → transferred_at := transfer_at whenever transfer_at (the export's date+time, 0529) is set; transfer_date stays the day. RITHI-form transfers (no transfer_at) keep now(). Backfill re-times every uploaded row (they carried the 14-Sep-2026 load time); after-triggers re-decide the machine party — machine_current_party / machine_owner_details order transfer vs sale by transferred_at, so a 2022 transfer loaded in 2026 used to beat a 2023 sale. Adds transfer_at itself too (0529 runs later on a fresh build). _status row 436; suite transfer_timestamp_test.
- Write into: CLAUDE.md / handbook — transferred_at is no longer "when RITHI was told" for uploaded rows; it is the Transfer Date+time.

## v0.10.375 — Older transfers given the sale's warranty; upload speed; transfer drawer (2026-12-10)
- 0535: old_installation_to_product()'s sale-period lookup compared a concatenated product|serial string, which sale_items_machine_expr_idx cannot serve → full scan per row (9 ms/row on 20k lines; live batch of 500 hit the 8 s timeout). Now two equalities on the indexed expressions (<0.01 ms). Same rule. Upload batch size 200 for old_installation_details / installation_warranty_starts / ownership_transfers (supabase.ts upsert SIZE).
- Ownership Transfer screen: row click opens a read-only drawer (TransferRecord): the transfer, the warranty it carries, the AppSheet export columns (0531) in their own section, files. Empty fields omitted. Write into: handbook Ownership Transfer; FRS + test for the row-click view (new action on the screen).
- 0534 (sales_contracts, once: one_time_fixes_done '0534_transfer_warranty_filled'): every ownership_transfers row with no warranty_start is touched by a no-op UPDATE, and 0531's ownership_transfer_carries_warranty() fills start / months / PM visits / SA no. from the machine's latest sale (end and years by 0383). ALL such rows, not only RITHI-made: no column says reliably where a row came from, and an uploaded row gets the same value from a fresh upload. No sale warranty → left empty. _status.sql row 435; suite transfer_warranty_backfill_test.
- Write into: handbook Ownership Transfer section (transfers carry the sale's warranty, including older ones).

## v0.10.374 — Ownership transfers shown on PD3 and in the history (2026-12-10)
- PD3 drawer: new "Ownership transfers" section, read live from `ownership_transfers` when the drawer opens (`listMachineTransfers`: eq serial in the DB, model matched by `machineKey`, newest first by transfer_at else transfer_date). Shows OT no., date, from → to, sold through, warranty start–end / months / PM visits ("none carried" when no start), SA no., reason, remarks.
- PD3 "Dated" (owner, warranty): falls back to owner_day / warranty_day when the deciding record has no timestamp.
- Machine History: a transfer's detail adds its warranty and PM visits.
- Write into: handbook PD3 + Machine History sections; FRS for the PD3 drawer.

## v0.10.373 — Old Installation Details used for Warranty Start Date (2026-12-10)
- Bulk Uploads → Cover: the installation upload renamed and pointed at a NEW table `old_installation_details` (0530); RITHI's own installations stay in `installation_warranty_starts` and an upload never writes there. No Call Status filter (user: open calls are not put in this file).
- Earlier uploaded rows (`source = 'Upload'`) moved once (`one_time_fixes_done` 0530_old_installations_moved), machines re-synced.
- Warranty start reads both: latest solved date wins; same date → RITHI's row first (`machine_install_warranty_start`). PD 3.0 (0533) reads both too, labelled "Old installation detail <UCN>", RITHI first on a tie. `exclude_call` moves rows of the new table (0532).
- Every heading of both AppSheet exports a typed column (user: "all Fields should be Columns"): `old_installation_details` (in 0530) and `ownership_transfers` (0531). Export warranty dates → `export_warranty_*` (recorded only, NOT the fresh warranty of 0383 / not the system's warranty_start); OT "Sold Through" → `export_sold_through` (sold_through is computed from From party); duplicate "Item Details" → `item_details_2`; an unreadable number (#N/A) stays in extra. Priority now kept on OT.
- Handbook: Bulk Uploads / Product Database pages to name the new upload.

## v0.10.372 — Product Database 3.0; the AppSheet dates stored (2026-12-10)
- The user shared the AppSheet workbook (Merge, Merge_Sale_OT_SIC, Sort_*, v3_ProdMaster) and asked: "Create a new table name it Product Database 3.0 and update it in this style"; "Just the logic need not match with the field"; warranty number = "Highest Timestamp, not number - Between Sale Entry, Warranty, Solved Calls"; "lets store all the data". 1.0 and 2.0 untouched.
- 0529. Per machine (machine_key(product, serial)):
  - OWNER = newest of sale (sale_entries.entry_at), contract (contract_items.entry_at else contract_entries.entry_at), transfer (transfer_at, else transfer_date). Address/city/state/Service Engineer from that party's Party Master row (parties.name_key).
  - WARRANTY (number, start, end, months, PM) = newest of sale; Additional Entry (entry_at; add_entry No/N left out; months/PM read from extra "Warranty Period (in Months)"/"PM VISITS"); transfer with a fresh warranty (warranty_start set); solved installation (installation_warranty_starts.visit_entry_at, else the max updated_at of its Solved% visits). Installation uses its own stored start/end/period first, else solved date + the sale's period ("Installation Call Solved Date") or the sale's dates ("Invoice Date"); its number = the installation call's warranty_number, else that sale's SA. The number always comes from the winning record.
  - Order: day desc, then timestamp desc, nulls last. Exact tie: owner transfer > contract > sale; warranty transfer > installation > AE > sale. A transfer with no Transfer Date is UNDATED (its RITHI record time orders only a same-day tie) — load time must never make a row newest.
  - CONTRACT = newest Contract Entry Date. SOLD THROUGH = latest transfer's, else latest sale's. PM = contract's, else warranty record's. Invoice/product code = newest sale's.
  - ITEM STATUS on read: WGP if warranty started and not ended, else active contract's type (contract_cover_code), else OGP.
- Storage as 2.0: product_database_v3_mv (no API grant) → product_database_v3_gate (profile only) → product_database_v3 (security_invoker) + product_database_v3_state. Statement triggers zz_pdv3_stale on 10 tables; cron refresh-product-database-3 every 5 min; manual refresh needs pd3.rebuild or admin. Keys merged once (one_time_fixes_done '0529_product_database_3_keys') into roles holding mod:/product-database-2 (+pd3.rebuild where pd2.rebuild). Hidden in Audit Mode (NAR-018, as 2.0).
- New columns: ownership_transfers.transfer_at, product_additional_entries.entry_at (default now() after backfill) + add_entry, installation_warranty_starts.visit_entry_at. Backfilled once from `extra` via pd3_ts() (dd-Mon-yyyy, dd-Month-yyyy, dd/mm/yyyy, ISO; IST unless an offset) and pd3_extra() (heading match ignoring case/punctuation). Uploads: OT "Transfer Date" → transfer_date AND transfer_at; AE "Sale Entry Date" → entry_at, "Add?" → add_entry; Installation Warranty "Visit Entry Date" → visit_entry_at.
- Re-upload = WHOLE ROW (the user, 2026-12-10: "For existing record - replace it.. whole row"): blanksClear on ownership_transfers, product_additional_entries, installation_warranty (products already had it). An empty cell under a heading the file carries empties that column (text '', date null); a heading the file lacks leaves its column alone; stamped/required never blanked; keys the file lacks are never touched (RITHI-made SA10000+, MC7678+, OT14329+ safe). Sale/Contract already replaced every column through shapeCoverRows. Measured 2026-12-10: 8 SA + 53 MC numbers exist in both AppSheet and RITHI (same dates, same records) and will take the file's version; SA9998 dated 08-Oct in RITHI vs 05-Oct in AppSheet, user to check. Do NOT re-upload the Product Database (1.0) master: it would restore stale owners/warranties.
- Write up: handbook (new screen + upload headings), validation.ts URS/FRS (like URS-141/FRS-183 for 2.0) + OQ for product_database_3_test, flows.ts (machine record), CLAUDE.md (3.0 beside 2.0), _status rows 429-430 done.

## v0.10.371 — Audit Mode: Re-open call and the update notice hidden (2026-12-04)
- The user: "Hide the Re-open call action in Audit Mode". FieldCalls `canReopen` and the Call Review button / reason panel test `!useAuditMode().on`. Close-again of an already re-opened call unchanged. UI only: the database still allows a re-open with the right (not asked). check:ui holds it.
- The user: "Dont send header Notification for updates when Audit Mode is turned on". Layout's `app-newbuild` banner renders only when `!auditOn`; the build check keeps running, so it shows once Audit Mode is off. Footer Clear Cache and Update unchanged.
- Write up: handbook (Audit Mode).

## v0.10.370 — Pending Calls: Call Pending Reason column (2026-12-04)
- The user: "Add call pending reason in Pending Call screen -- add this in the column", "Name it as Call Pending Reason itself" -- NOT an Audit Mode requirement (the user's correction; the "Audit mode requirement" in the same message was the Re-opened hide). `callDatesFor()` (call_dates.pending_reason, 0433 -- the registers' source) for the loaded UCNs, joined onto each row as `pendingReason`; column after Last Visit Status, in the search and the CSV. Shown in every mode, Audit Mode included.
- Write up: handbook (Pending Calls).

## v0.10.369 — Call registers: Re-opened filters hidden in Audit Mode (2026-12-04)
- The user: "Hide Re-opened and it's associated filters on all call registers" -- then "Reopen hide was an audit requirement": hidden ONLY while Audit Mode is on (`useAuditMode().on`). PendingCalls: the Reopened tile and status choice; FieldCalls (Field / Installation / PM): the "↻ Re-opened" chip and the Reopened status pick. A Reopened filter left set is cleared when Audit Mode comes on. check:ui holds both. Re-open / close-again actions and the Reopened status chip on a row untouched.
- Write up: handbook (Pending Calls, call registers).

## v0.10.368 — FFR: CAPA tag on the Desk (2026-12-03)
- The user (screenshots of the Desk and of the R/SER/050 view): the tag was only in the Table's Full view. Added to the Desk list and the report heading (`FieldFailureDesk` takes `capaNone`). Not in the R/SER/050 view ("Dont add this tag to R/SER/050 view alone").
- Write up: handbook (FFR Desk).

## v0.10.367 — FFR register: CAPA tag on the FFR No (2026-12-03)
- The user: "If there is a CAPA linked to the FFR, then Add a Small Tag - CAPA to the FFR NO". `ffrHasCapa(r, noneLabel)` in ffr.ts: CAPA NO not blank and not a "none" word (NA, N/A, -, No, Nil, None, Not Required, CAPA Not Required) nor the Admin Config label (0494). Register column only; exports, print and PDF unchanged. `check:ffr-pdf` covers the rule.
- Write up: handbook (FFR register).

## v0.10.366 — A call taken out of every register: excluded_calls (2026-12-03)
- The user: "Remove "26H13F0011" and add it in a Different database.." -- answered: everywhere, a new separate table, reason "Missing information". 0528: `excluded_calls` (ucn, register, reason, rows moved, by, at) + `excluded_call_rows` (source table + `to_jsonb` of each row). `exclude_call(ucn, reason)` copies then deletes every row carrying the UCN in 20 call-scoped tables (registers, visits, DCCR / Call Report reviews, request, feedback, vigilance, suggestions, audit-hide, visit-date reads/crops, warranty start, Call History, DCCR History); HELD BACK whole if spares, FFR or indoor job carry it. Owner only (no API role); RLS on, no policy. Run once in the migration; `_status.sql` row 428; `excluded_calls_test`.
- Write up: handbook (how a call is taken out), BACKLOG (no screen for excluded calls; put back by hand from excluded_call_rows).

## v0.10.365 — DCCR register: Reset filters (2026-12-03)
- The user: "Add reset filters". Button at the end of the register's filter bar: from = yearStartISO(), every other filter and the search cleared; disabled while nothing differs. Table column settings untouched.
- Write up: handbook (DCCR filters).

## v0.10.364 — DCCR CALL STATUS: Registered reads Unattended (2026-12-03)
- The user: "There is something called as Registered in call status, change that to Unattended". 0527 restates `call_status` on both review views: Cancelled, else the latest visit's status, else the call's, with 'Registered' (case/space-insensitive) as 'Unattended'. `toExportRow`'s fallback matches. Stored status untouched. `_status.sql` row 427.
- Write up: handbook (DCCR CALL STATUS column).

## v0.10.363 — DCCR register: Call Status filter, Current Call Status filter removed (2026-12-03)
- The user: "Add a filter for the CALL STATUS column too, Remove Current Call Status". 0526 appends `call_status` = coalesce(nullif(last_status,''), nullif(status,''), '') -- the CALL STATUS column's rule -- and 'Cancelled' when cancelled_at is set ("Cancelled is not coming in Call Status"); `toExportRow` takes the view's `call_status` -- to field_call_review and field_call_review_summary; `ReviewFilter.callStatus` -> `call_status =`; choices from `reviewPickLists().callStatuses`; `_status.sql` row 426. The open_state filter is gone from the screen (`callState` stays in ReviewFilter for the To be Reviewed tab's Solved).
- Write up: handbook (DCCR filters), FRS for the filters.

## v0.10.362 — DCCR register: Call Type and Current Call Status filters (2026-12-03)
- The user: "Add Call Type Filter, Add Current Call Status Filter". `ReviewFilter.callType` -> `call_type =` on both reads; 0525 appends `call_type` to `field_call_review_summary` (the counters / pick-lists read it), `_status.sql` row 425. Choices from `reviewPickLists().callTypes`. The existing open_state filter relabelled "Current Call Status" (it is the CURRENT CALL STATUS column's value); the CALL STATUS column (latest visit status) has no filter.
- Write up: handbook (DCCR filters), FRS for the filters.

## v0.10.361 — DCCR register oldest first, loaded whole (2026-12-03)
- The user: "Sort the calls ... by call date ascending, auto load the complete data". `listCallReviews(..., ascending)`; the DCCR screen (register, worklists, both exports) reads `reg_date asc nulls last, id asc`; Product Failure Analysis keeps newest-first (it scans to a cap). The register tab is `deep` like the worklists: loaded page by page to MAX_DESK (raised 10,000 -> 50,000), painted as it arrives; Load more only past the cap.
- Write up: handbook (DCCR register).

## v0.10.360 — DCCR: Excel of the R/SER/35 view, chosen columns only (2026-12-03)
- The user: "Give download in Excel format for R/SER/35 View.. Only the selected Columns in the template format". Button "⭳ Excel — R/SER/35 view (n columns)": reads the whole filtered register (as Export DCCR), keeps the columns visible in the table (DataTable `onVisibleColumns`; `r35_<key>` -> export key).
- `fillXlsxTemplate(..., { only })`: keeps the template columns whose field is chosen (template order), removes the rest incl. unmatched headings, moves cells/widths left; merges shrink to kept columns (dropped when nothing or one cell is left); dataValidation / conditionalFormatting sqref remapped or dropped; drawing anchors moved; Print_Area defined name removed. Refuses when no chosen column is in the template. No template -> plain .xlsx of the chosen columns in view order. `check:xlsx-template` covers it.
- Write up: handbook (DCCR export), FRS/OQ for the export.

## v0.10.359 — DCCR records hidden in Audit Mode (2026-12-03)
- 0524: `dccr_audit_hidden(ucn pk, hidden_by, hidden_at)`; read only while Audit Mode is OFF and with `review.audit_hide`; written only by `set_dccr_audit_hidden(ucns[], hidden)` (definer; needs the key; refused while Audit Mode is ON; returns rows changed). `dccr_audit_hidden_ucns()` (definer) = the marked UCNs while Audit Mode is ON, '{}' while off; `dccr_calls` (0397) leaves them out (`ucn <> all(...)`, an InitPlan), so field_call_review / _summary / export / counts all drop them during an audit. Known exposure: during an audit a signed-in user calling the RPC directly gets the UCN list (numbers only). `_status` row 424; suite `dccr_hidden_in_audit_mode_test`.
- UI (DailyCallReview): with the key and Audit Mode off, every row tickable; bulk bar "🙈 Hide selected in Audit Mode", "Show in Audit Mode again"; Review 2 bulk takes only eligible of the ticked (count shown); 🙈 beside the UCN; toolbar toggle to show only marked (of loaded rows). All of it absent while Audit Mode is on. Key on the DCCR row of PERM_TREE; nobody but Admin holds it until ticked.
- Same version, the user: "Hide Select all n eligible", "Remove working view", "Remove default grouping". DCCR register = R/SER/35 columns only (storage key `dccr-register-r35`; the `rithi.dccr.r35view` toggle and the working-view column set removed; 🙈 marker moved into the R/SER/35 UC Number cell). No `defaultGroup` (grouping still offered; a grouping a reader saved earlier is kept). The toolbar's "Select all n eligible" removed; "n of the loaded calls must be reviewed one by one" note kept. The "Show hidden in Audit Mode" toggle moved from the bulk bar to the toolbar.
- Write up: handbook (DCCR, Audit Mode), FRS/OQ, NAR list (non-auditable), module guide.

## v0.10.358 — FFR PDFs year-wise (2026-12-03)
- The user: "i need it year wise", "only 2026". Year = FFR Date's year (`ffrYear`, ISO prefix as written, else parsed; none -> folder itself). CallReg `ffrpdfsave` takes `year`: finds/creates subfolder `<year>` in the configured folder; replace/bin limited to the folder itself or that subfolder. Admin Config card: Year picker (default 2026, years present + All years); counts and Sync are for that year only. Raise/edit auto-save puts the PDF in its year's subfolder. Needs a CallReg redeploy.
- Write up with v0.10.357.

## v0.10.357 — FFR PDFs to Drive; gone Drive files removed from lists (2026-12-03)
- 0522: `drive_items_to_documents()` now DELETES a list entry (service manual / technical note / QMS) whose `drive_file` is no longer in the shelf's `drive_items`; on foreign_key_violation (a training record names it) it sets `in_drive=false, active=false` instead. One-off: existing `in_drive=false` Drive-linked rows deleted the same way. Hand-typed entries (no drive_file) untouched. `_status` row 417.
- 0523: `ffr_pdfs` (ffr_no pk, file_id, url, saved_at, source_updated_at, saved_by); read = has_a_profile, nothing for anon; written only by `ffr_pdf_saved()` (definer; ffr.manage or config.manage). `app_settings.ffr_pdf_folder` seeded with the user's folder. `_status` row 423; suite `ffr_pdfs_test`.
- PDF = `ffrpdf.ts` (jsPDF, Times, A4, R/SER/03 from FFR_ROWS/FFR_ROW_MM, logo, signature, overflow onto PAGE NO 2+, Latin-1 only). One PDF per FFR number; multi-machine FFRs list every serial/name/code (`ffrGroupFields`). Due = no row, or the newest `updated_at` among its rows > `source_updated_at`. `check:ffr-pdf`.
- Saving: CallReg `ffrpdfsave` — reads the folder from app_settings via the DCCR sign-in, PDF only (%PDF + .pdf), writes ONLY to that folder, no sharing change, bins the replaced file / same-name files only inside that folder; answer via driveref (failure = "ERROR: …"). Needs a CallReg redeploy.
- UI: Admin Config card "FFR PDFs — Google Drive" (folder: config.manage; Sync: ffr.manage or config.manage; 3 at a time, Stop; counts = FFRs the person can read). Register Report column: ⬇ PDF, 📎 Drive PDF. Save on raise/edit auto-saves that FFR's PDF in the background when a folder is set.
- Write up: handbook (FFR register, Admin Config, Drive lists), FRS/OQ for both, module guide.

## v0.10.356 — DCCR R/SER/35 view (2026-12-02)
- `DCCR_R35_KEYS` (dccr.ts): the template's 51 headings in order = DCCR_EXPORT_COLUMNS less complaint_date / dummy_column, updated_by/updated_date last. Cells = `toExportRow(r, i)` (i = position as loaded); date columns sort by the raw field (`DCCR_R35_DATE_SOURCE`). Toggle "R/SER/35 view" / "Working view" in the register card (localStorage `rithi.dccr.r35view`, layout key `dccr-register-r35`). No title band: the template has none (headings are its row 1; footer only).

## v0.10.355 — exports fill the uploaded template; R/SER/050 view (2026-12-02)
- `xlsxTemplate.ts` (pure): unzip (DecompressionStream deflate-raw), first sheet via workbook rels; heading row = row <= 20 with the most known headings (>= 2 AND >= half the row's non-empty cells); columns matched by `headingKey` (letters+digits, lowercase), a field's OWN heading beats another's alias; style per column from the first row under the headings; dates -> serial (dd-Mmm-yyyy[ HH:mm[:ss]] strict, else excelSerial), template's date xf kept, else an appended dd-mmm-yyyy copy; rows below the heading row dropped (and their merges); dimension removed, autoFilter ref rewritten, calcChain removed; unknown headings left empty and reported.
- `exportTemplateFields.ts`: FFR_REGISTER_FIELDS (R050 + FFR_COLUMNS + FFR_LIVE_COLUMNS + aliases, S.No), DCCR_FIELDS (DCCR_EXPORT_COLUMNS via toExportRow). Report keys = Admin Config keys `field_failure_register`, `dccr`.
- `templateExport.ts`: `activeExportTemplate(report)` (supabase.ts) -> fill, else fallback (FFR: built-in R050; DCCR: CSV); message says which. Only .xlsx/.xlsm fillable.
- `check:xlsx-template` (node, against docs/templates/R-SER-050...xlsx).
- ExportTemplatesCard: "On export" column + explanation.
- FieldFailureReport: "R/SER/050 view" / "Full view" toggle (localStorage `rithi.ffr.r050view`, own column layout key `rithi.ffr.table.r050`), title band (`.r050-band` in fieldcalls.css), S.No = position in the shown order; Report buttons kept at the end.
- Not done: the DCCR on-screen view in R/SER/35 form (not asked yet); the FFR Report (R/SER/03) template is a form, not a register, and is not filled from an upload.

## v0.10.354 — FFR signature (all records, not call-bound), FFR Date sort, R/SER/03 layout (2026-12-02)
- 0521 (daily_review, after 0516): ffr_raiser_signature() -- where raised_by is NULL, the raiser is the ONE profile whose full_name matches raised_by_name (lower/btrim), else none; prefers a linked row on multi-machine FFRs. Live (probe `_ffr_raiser_match.sql`): 616 FFRs, 20 linked (all with a signature), 596 name-only, every name matching exactly one profile with a saved signature. ffr_raiser_signature_test: name match + shared name -> NULL (fixtures inserted signed out: the insert triggers stamp the signed-in person). `_status.sql` row 420 checks the name path.
- FieldFailureReport.tsx `doc()` (the .docx): uses ffrRaiserSignature, falling back to the raiser's own signature, else empty.
- 0521 also drops 0516's five ways in (ffr.view / view-all / raiser / no UCN / call visible): the user -- "the Signature is for Raising the FFR not linked to call status". Now any caller with has_a_profile() gets it; no profile -> NULL. Test 3 flipped (desk sees it), 3b added (no profile -> NULL); `_status` row 420 asserts call_visible_to_me is gone.
- Register sort: client-side `byFfrDate` -- ffr_date desc, same day by FFR number (YY, NNN) desc. Header click overrides.
- Layout (user: "Retain the Header and Footer Positions and the Look"): `FFR_ROW_MM` in ffrform.ts (section 8, pair 9, block 14, stack 14 mm, measured off the template) -> tr height on the print page, `w:trHeight hRule=atLeast` in the .docx. ffr.css: sheet is a flex column, `.ffr-foot{margin-top:auto}` (footer at page foot), print `min-height:256mm` (A4 inside the @page margins), 8mm gap under the header band, pair cells vertically centred. Buttons renamed "PDF / Print" / "Print / Save as PDF" (the user has no Word).
- Rename: "Field Failure Register" -> "Field Failure Register (R/SER/050)" (Layout menu, rbac MODULES + PERM_TREE, page title, App access message, HowToUse, ExportTemplatesCard; check-ui regex updated). Handbook HOW_TO_USE.md / moduleGuide text still say the old name -- to update.
- Export in R/SER/050: `ffrRegisterXlsx.ts` (R050_COLUMNS: A S.No .. S FFR STATUS -> ucn, crn_date, ffr_no, ffr_date, customer_name, place, product_name, cover, product_serial, installation_date, problem_reported, service_observation, problem_status, capa_responsibility, capa_no, capa_status, remarks, ffr_status) over `ffrRegisterTemplate.ts` (the template's parts verbatim; source kept at docs/templates/R-SER-050_Field_Failure_Register_Mar_2016.xlsx). Appended styles 17 (date dd-mmm-yyyy) and 18 (long text left/top). Date cols C/E/K 11.71 wide; page A4 landscape fit 1 wide. Exports `visible` (filters + FFR Date order). Not in the template so not exported: source, item code, verified by, live call columns (CSV still has them).
- Open question to the user: mimic R/SER/050 in the on-screen VIEW too (asked before building).

## v0.10.353 — DCCR "No earlier failure" hidden in Audit Mode (2026-12-02)
- DailyCallReview ReviewDrawer: the history line is not rendered when Audit Mode is on AND the machine has no earlier failure (history.known && earlier === 0). Other states (could not be read, no serial, N failures + list) unchanged.

## v0.10.352 — QMS needs no mapping (2026-12-01)
- 0520 (lockdown, after 0519): drive_items_to_documents() inserts QMS entries with needs_mapping = false (k <> 'qms'); clears existing QMS needs_mapping. drive_files_into_lists_test expects no mapping on the QMS file; `_status.sql` row 421 also asserts no QMS entry needs mapping.

## v0.10.351 — QMS list catch-up (2026-12-01)
- 0519 (lockdown, after 0518): one call of drive_items_to_documents('qms') over the 7 QMS files already in drive_items (last sync 23:52 IST, 0517 applied 23:57). Idempotent.
- Probe `_drive_sync_state.sql`: per shelf last sync / items / error / files copied / list entries / to map. At 01-Dec ~01:00 IST no sync had reached the database since 23:52 and none recorded an error -- the failures stop before the script talks to the database (lock, Drive access or the deployment); needs the Apps Script Executions log.

## v0.10.350 — Sync now / Run now read the result back (2026-12-01)
- Reported: Sync now said "Could not load from the sheet (network or deployment access)"; the live probe showed all four shelves synced at 23:52 IST (qms 10, service_manual 56, technical_note 148, user_manual 19, no errors) -- the JSONP reply was lost, not the run. DriveShelvesCard / ProductMirrorCard: on a failed reply, re-read drive_shelves / product_mirror_targets and report any shelf/destination whose last sync/run is at or after the press (t0 - 5 s); otherwise the error, worded as "may still be running or may have failed". DCCR Run now has no table to read; its message names DCCR_Mirror_Status.

## v0.10.349 — 3-level grouping on the document lists; cover registers' PM lists hidden in Audit Mode (2026-12-01)
- DocumentLibrary: ShelfRow `_f1/_f2/_f3` (Drive path split on ' / ', 'Top folder' for the root), `_map` (To map / Mapped), `_product` on every list; groupable Product / Folder level 1-3 / Drive folder / Mapping (DataTable MAX_LEVELS = 3). Technical Notes: lockGroup -> defaultGroup ['_product'] so it can be changed; "Save for everyone" (role view '' via setRoleTableView) carries the grouping.
- CoverRegister: in Audit Mode the PM Schedule tab button + its PmDue view and the entry pop-up's PmScheduleSection are not rendered (pmTab falls back to Entries); installSection unchanged.
- BACKLOG: Contract Register PM counted against the wrong year -- queued, to trace with one MC number.

## v0.10.348 — Export templates copied to git (2026-12-01)
- `.github/workflows/export-templates-copy.yml` (workflow_dispatch, contents: write): reads every export_templates row read-only via SUPABASE_DB_URL, writes templates/<report>/<id>-<file> to the `export-templates` branch (never main; preview only builds claude/** and preview/**), logs file names and sizes only. The user confirmed the templates are not sensitive although the repository is PUBLIC. Stop-gap -- the lasting home is Drive.

## v0.10.347 — Export templates upload (2026-12-01)
- 0518 (lockdown bundle, has_a_profile read): `export_templates` (report key, label, file_name, mime, size, content base64 <= 14M chars, notes, active, uploaded_by/_name/_at); trigger `export_templates_one_active` retires the previous active of the same report (kept, never deleted); insert/update config.manage, read has_a_profile, nothing for anon. Suite export_templates_test; `_status.sql` row 422.
- Admin Config `ExportTemplatesCard`: report (Field Failure Register / DCCR / FFR Report / another named), file, notes, upload; list with in use / earlier versions, download.
- NEXT: read the uploaded templates (the user attaches them in chat -- the project host is not reachable from the build environment and workflow logs are public), then make the exports and the template-format views follow them.

## v0.10.346 — Audit Mode switch on My Profile; editor hidden in Audit Mode (2026-12-01)
- `AuditModeToggle` (components/people) on My Profile -> Account, owner only (isAuditOwner(realUser.email)): on/off switch, optional reason (blank -> "Audit started"/"Audit finished"), set_audit_mode + publishAuditMode. Depends on no permission key, so a hidden key cannot lock the owner out (reported: Admin Config unreachable with the mode on; the stored list hid 32 routes + 29 action keys, Admin Config not among the routes).
- AuditHiddenEditor renders nothing while Audit Mode is on ("it gives us away").
- Probe `_audit_mode_state.sql` (routes + action count only).

## v0.10.345 — DCCR Frequent Failure verdict hidden in Audit Mode (2026-12-01)
- DailyCallReview ReviewDrawer: the rule verdict box (dccr-warn "Meets rule 1/2" / "Below both rules") renders only when Audit Mode is off (the user's screenshot: "This alert should be hidden in Audit Mode"). Answer, history list and rule unchanged; view only.

## v0.10.344 — QMS files into the list; Drive folder column (2026-12-01)
- 0517 (lockdown bundle, after 0513): `drive_items_to_documents()` maps shelf qms -> kind qms as well (To map, doc_no '' so doc_key stays NULL -- no collision with documents_doc_key_uniq). drive_files_into_lists_test now expects the QMS file listed. `_status.sql` row 421.
- DocumentLibrary: `_folder` (extra 'Drive folder'; 'Top folder' for the shelf root; blank for non-Drive entries) as a "Drive folder" column on every list, in the search; groupable by Drive folder on Service Manuals and QMS (Technical Notes keep the locked group by product).

## v0.10.343 — FFR report prints the raiser's signature (2026-12-01)
- 0516 (daily_review bundle): `ffr_raiser_signature(ffr_no)` definer -- the raiser's (raised_by) current user_signatures image, only if the caller passes ffr_read's five ways in (ffr.view / can_view_all_calls / is raiser / no UCN / call_visible_to_me(ucn)); NULL otherwise; works in Audit Mode (not the admin signature viewer). The user chose the CURRENT signature on every print (not stamped on the record) -- note: changes if the raiser later changes their signature. Suite ffr_raiser_signature_test; `_status.sql` row 420.
- FieldFailureReportPrint: uses it; falls back to the raiser's own signature when the raiser prints; a failed lookup is an empty block.

## v0.10.342 — Audit Mode owner; hidden list on Roles & Permissions (2026-12-01)
- 0515 (audit bundle, after 0307/0315): `is_audit_owner()` = auth.users email 'service.almsind@gmail.com' (ONE address, not the super-admin list, which holds the DCCR mirror's login); `set_audit_mode()` refuses ON->OFF by anyone else; `set_audit_hidden(paths, keys)` (owner only) stores app_settings 'audit_hidden' JSON. audit_mode_test: admin refused to switch off, owner switches off and saves the list. `_status.sql` row 419.
- auditHidden.ts: `AUDIT_OWNER`, `isAuditOwner()`, override (`setAuditHiddenOverride`, `hiddenPaths()`, `hiddenKeys()`) -- the built-in lists are the starting set until first saved; isAuditHiddenPath/Key read the override, so every screen follows. auditMode.ts loads it with the switch; `publishAuditHidden()` after Save.
- `AuditHiddenEditor` on Roles & Permissions (owner only): every PERM_TREE page (hide page) and its actions (hide action), search, Save. View-only: database Audit-Mode gates unchanged. AuditModeCard: Switch OFF disabled for non-owner with the reason.
- Pending from the same request: DCCR Frequent Failure items (user attaching), export templates upload + template-format view + arrange views (user sending files), FFR signature (design question).

## v0.10.341 — List first on the document pages (2026-12-01)
- ShelfPage: default tab 'list' (the user: "Make the list as the primary view, not the drive folders"); tab order list | Drive folders; 'drive' remembered per device once picked.

## v0.10.340 — Beta Edit on Service Manuals (2026-12-01)
- 0514 (documents bundle, after 0356): `save_service_notes()` writes kind IN ('service_note', 'service_manual'); still refuses every other kind (QMS); messages say "Document". service_notes_batch_save_test: the refused kind is now QMS, plus a manual saved. `_status.sql` row 418.
- DocumentLibrary: `Cfg.betaEdit` (Service Manuals); grid columns per shelf (`betaCols`): manuals drop Dated / Doc No / Revision / Effective and pick ONE product (SelectPicker, blank = Every product); wording "documents" vs "notes".
- Write up: HOW_TO_USE Service Manuals (Beta Edit).

## v0.10.339 — Drive files into the Service Manual / Technical Note lists (2026-12-01)
- 0513 (lockdown bundle, after 0512): `documents.drive_file`, `in_drive`, `needs_mapping`; `drive_file_id(url)` (/d/<id> or ?id=<id>); `drive_items_to_documents(shelf)` (definer, internal) at the end of `replace_drive_items()` for service_manual -> kind service_manual and technical_note -> service_note: link existing entries by Drive file id in their url, refresh Drive facts (source_modified_at, extra 'Drive folder', in_drive), insert new files (title = name without extension, needs_mapping, uploaded_by_name 'Drive sync'), mark gone files in_drive = false. Never touches title/product/tags/dated/active; never deletes. Trigger `documents_mapped` clears needs_mapping when product or tags change; the Edit form sends needs_mapping = false on save. QMS / User Manual not listed. `_status.sql` row 417; suite drive_files_into_lists_test.
- Calls: `serviceManualsForProduct` drops needs_mapping rows (a manual with no product is general = every call).
- List UI: "To map" / "Not in Drive" badges on the title; "To map only (n)" filter.
- Write up: HOW_TO_USE Service Manuals / Technical Notes (mapping Drive files), FRS.

## v0.10.338 — Drive folders: expandable tree, column picker (2026-12-01)
- DriveShelfBrowser rewritten (the user: "The UI is way too bad" -> "One expandable tree + Match the UI of the App"): table.css frame (.dt-wrap / .dt-toolbar / .dt), folders expand in place (open set), Expand all / Collapse all, search keeps matches + their ancestors opened (keep map), file count per folder, whole folder row toggles, file row links to Drive.
- ⚙ Columns (the user: "I want to be able to Hide or Unhide columns"): Modified / Size / Type (off by default) / Open in Drive; Name fixed; localStorage `rithi.driveshelf.cols.<shelf>`, try/catch.

## v0.10.337 — Drive folders on the document pages; User Manual page (2026-12-01)
- 0512 (lockdown bundle, after 0464 -- its read policy IS has_a_profile()): `drive_shelves` (qms / user_manual / service_manual / technical_note; folder link, active, last_sync_at/items/error; config.manage) + `drive_items` (shelf, Drive id, parent_id NULL = top, name, is_folder, mime, url, size, modified_at, path, synced_at; read: has_a_profile) + `replace_drive_items(shelf, jsonb)` (definer, asks config.manage, delete+insert in one transaction, records the run). `_status.sql` row 416; suite drive_shelves_test.
- CallReg.gs `driveShelvesSync()` (action drivesync; `installDriveShelvesSync` = daily at DCCR hours :30): reads On shelves with a link, walks DriveApp folders recursively (folders then files, path kept), 5-minute budget, posts the tree to the RPC; a failing shelf keeps its last tree and gets last_error. `_driveFolderId()` reads /folders/<id>, /d/<id>, ?id= or a bare id. Script lock shared with the mirrors.
- UI: `DriveShelfBrowser` (folders first, natural name sort, trail, file count per folder at any depth, search across every level with folder path, open in Drive via safeUrl). DocumentLibrary `ShelfPage`: tabs "📁 Drive folders" (default) | "<title> list" (the catalogue, which calls still read), remembered per device. New route `/service-manuals/user-manuals` (User Manual, Drive only) -- registered in MODULES, PERM_TREE (no actions), Layout menu + document-group test, App, moduleGuide, URS-020 modules, validationDoc; opened by `mod:/service-manuals` through parentAction, so no role migration. Admin Config `DriveShelvesCard` (links, On, last sync/error, Sync now via runMirrorNow('drive')).
- CallReg redeployed 01-Dec: new /exec URL in DEFAULT_SHEETS_URL; DEFAULT_URL_VERSION 21 -> 22.
- Not mapped (not asked): 5.KB Material, Misc. Opening a file needs access to the shared drive.
- Write up: HOW_TO_USE Knowledge (User Manual, Drive folders tab), Admin Config (Drive folders); FRS for the new page/actions.

## v0.10.336 — Drive button reads Report (2026-11-29)
- FieldCalls.tsx call-status row and CallHistory.tsx (table cell + pop-up): label "Drive" -> "Report", DriveIcon kept; non-Drive links unchanged ("Open" / "Open report").

## v0.10.335 — CallReg redeployed (2026-11-28)
- New /exec URL in DEFAULT_SHEETS_URL; DEFAULT_URL_VERSION 20 -> 21.

## v0.10.334 — Mirror builds Item Details (2026-11-28)
- `_pdbLine`: Item Details Long = Item Code|Item Name|Serial, Item Details = Item Name|Serial, built from the row's own cells (always; the stored columns are blank on the install base). Same shape as contractExport's FRS-289.2.

## v0.10.333 — CallReg redeployed (2026-11-28)
- New /exec URL in DEFAULT_SHEETS_URL; DEFAULT_URL_VERSION 19 -> 20.

## v0.10.332 — Mirror leaves row 1 alone (2026-11-28)
- `_pdbWriteTarget`: no heading written, no setFrozenRows; clears rows 2..lastRow (width max(lastColumn, 16)) and writes the machines from row 2. Card text says so.

## v0.10.331 — CallReg redeployed (2026-11-28)
- New /exec URL in DEFAULT_SHEETS_URL; DEFAULT_URL_VERSION 18 -> 19.

## v0.10.330 — Mirror reads in id windows (2026-11-28)
- v0.10.324's keyset (`id > last` + limit) still timed out on the FIRST page: the view joins every machine the WHERE lets through before the limit, so only a window closed at BOTH ends bounds it. `_pdbIds()` lists products.id (plain table, 1,000 a page), `_pdbWindow(lo, hi)` reads `product_database?id=gte.lo&id=lte.hi` in windows of 300 ids, splitting a window in two on 57014. Measured (`_product_database_window_timing.sql`, signed in as admin): first window 1.56 s, middle 2.20 s.
- The underlying slowness (parties join as a nested loop under RLS) is still OPEN -- see v0.10.324.

## v0.10.329 — CallReg redeployed (2026-11-28)
- New /exec URL in DEFAULT_SHEETS_URL; DEFAULT_URL_VERSION 17 -> 18.

## v0.10.328 — Run the mirrors now (2026-11-28)
- ProductMirrorCard: "▶ Run Product Database mirror now" / "▶ Run DCCR mirror now" (config.manage), confirm first, shows rows / destinations / failures, audit mirror.product_run_now / mirror.dccr_run_now. `runMirrorNow()` in sheets.ts: JSONP ONLY, 6-minute wait, never retried -- getJson()'s 8 s fetch-then-JSONP fallback would start a run twice.
- CallReg.gs: productDbMirror() and dccrMirror() take LockService.getScriptLock() (tryLock 5 s, released in finally); a second run gets { ok:false, error:'A mirror run is already going' }. One script lock, so the two mirrors also wait for each other.
- The web-app action runs the DEPLOYED version: paste + redeploy for the button to work.

## v0.10.327 — PM vigilance answers default NO (2026-11-28)
- 0511 (product_database_2 bundle): trigger `a1_pm_vigilance_default` (BEFORE INSERT OR UPDATE OF the three) on pm_calls ON INSERT writes 'NO' into any blank public_health_threat / death / serious_incident; ON UPDATE a blank NEW keeps OLD (never introduces a change -- the 0127 vigilance guard refuses a change by anyone without <reg>.edit.vigilance, and the visit sync rewrites the call in the engineer's session; found by call_dates_test); one owner UPDATE filled the stored blanks. Never replaces a given answer. Live before: 1,903 PM calls blank on all three, 7,931 NO, none YES; Field/Installation all NO already. Spelt 'NO' (the stored value and the form default).
- Consequence: DCCR review1_done for those PM calls -> no longer "Review 1 Pending"; Review 2's 9:15 auto rule may then reach them as it does other calls.
- `_status.sql` row 415; suite pm_vigilance_default_test.
- Write up: HOW_TO_USE PM register / DCCR (PM calls default NO).

## v0.10.326 — Product Database mirror destinations on Admin Config (2026-11-28)
- 0510 (product_database_2 bundle): `product_mirror_targets` (name, spreadsheet link/ID, tab_name, item_names text[] -- empty = every product, needs_address default true = the old sheets' `Where Col7 <> ''`, active, last_run_at/last_rows/last_error); unique (spreadsheet, tab_name); RLS, all four policies `(select has_perm('config.manage'))`; nothing for anon; sys columns attached. `_status.sql` row 414; suite product_mirror_targets_test.
- Admin Config card `ProductMirrorCard`: list / add / edit / delete, Item Names through MultiPick over the install base's names (sbListProductNames), machine count per destination (upper bound when Address-only), last run / rows / error. Writes ask for rows back (finding 48); audit config.product_mirror_add/edit/delete.
- CallReg.gs productDbMirror(): reads On destinations, reads product_database ONCE (keyset), shapes each machine once, filters per destination (item name trimmed, case-insensitive), clears and rewrites the tab with the 16 ProdMaster B:Q columns, PATCHes the row's last_* fields; one failing destination does not stop the others (status PARTLY). ProductDB_Mirror tab no longer written; "Open Call" gone with it. Mirror login is a super admin (0343) so passes config.manage.
- Write up: HOW_TO_USE Admin Config (new card) and the mirror section; requirement for the new Admin Config actions (FRS) when documentation resumes.

## v0.10.325 — PM Call Type uniform "P M VISIT" (2026-11-28)
- 0509 (product_database_2 bundle): `uniform_call_type()` -- upper case, spaces removed, EXACTLY 'PM' or 'PMVISIT' -> 'P M VISIT'; anything else unchanged ('P M VISIT & FIELD' is a combined type found live: 487 Call History, 8 FFR, so not callFamily()'s starts-with). Trigger `a0_call_type_uniform` (BEFORE INSERT OR UPDATE OF call_type, runs first) on field/installation/pm_calls, call_requests, pending_registrations, feedback, field_failure_reports, call_history (cloned to each year partition), dccr_history_import, dccr_call_history; one UPDATE per table. Not call_history_pre_split (the backup copy).
- Live before (probe `_pm_call_type_spellings.sql`): pm_calls PM 7,920 / P M VISIT 1,914; feedback PM 1,214; call_history PM VISIT 128.
- uploads.ts PM Calls stamp 'PM' -> 'P M VISIT'; check:uploads updated. `_status.sql` row 413; suite pm_call_type_uniform_test.
- Write up: HOW_TO_USE PM register / Bulk Uploads (Call Type reads P M VISIT).

## v0.10.324 — Product Database mirror: keyset reads (2026-11-28)
- 57014 on the first run. Measured (`_product_database_read_timing.sql`, workflow probe): signed in (RLS on), `product_database` runs its Party Master join as a nested loop (46M comparisons) -- 67-75 s per page by OFFSET; as owner 0.4 s; by keyset (`id > last`) 351 rows in 1.4 s. Mirror now reads `id=gt.<last>&order=id.asc&limit=500`, one retry at half size on 57014.
- OPEN (not fixed): the same nested loop makes any signed-in, unfiltered read of `product_database` slow for the app's server path too (the device copy reads `products` and is unaffected). Candidate fix in SQL: make the parties join hash (e.g. a definer helper or pre-aggregated join), to be measured the same way.
- Write up: the DCCR mirror section of HOW_TO_USE (second tab).

## v0.10.323 — CallReg redeployed (2026-11-28)
- New /exec URL baked into DEFAULT_SHEETS_URL; DEFAULT_URL_VERSION 16 → 17 so every client supersedes its stored URL.

## v0.10.322 — PSC: cancel late-warranty PM calls, Call Type filter; Product Database mirror (2026-11-28)
- Product Status Check: a row whose Note is a late WARRANTY entry on a PM call (callFamily) reads "Suggested action: Cancel the PM call" (open calls only — Unattended/Unsolved; otherwise "not possible, it is <state>"). "Cancel selected PM calls" cancels the ticked ones through cancel_call() with a reason (default "Warranty entered after the PM call was registered (Product Status Check)"); needs pm.cancel, added to the screen's PERM_TREE row. Installation calls are not on this screen (0508), so the user's "I will look into the details" needs nothing here. Late warranty on a Field call: unchanged (impact rule applies).
- Product Status Check: Call Type drop-down (register / call_type), matched whole.
- Product Database mirror (apps-script/CallReg.gs, productDbMirror): reads `product_database` (select=*, id.asc, pages of 1,000, extra fallbacks as productRowToSheet), writes tab ProductDB_Mirror of the DCCR mirror spreadsheet, cleared and rewritten; 30 columns in the user's order; "Open Call" written blank (not a Product Database field — awaiting the user); dates as real dates only where ISO; serial column as text. Own triggers at DCCR_HOURS (installProductDbMirror / removeProductDbMirror; actions pdbmirror/pdbinstall/pdbremove); status tab ProductDB_Mirror_Status. Signs in as DCCR_EMAIL, so that login must read the Product Database.
- Write up: HOW_TO_USE Product Status Check (cancel, Call Type); the DCCR mirror section (second tab, install step).

## v0.10.321 — Product Status Check: late contract is non-impacting (2026-11-28)
- Second exception to the financial rule: an impact case (WGP/CMC → OGP/AMC with spares) is NON-IMPACTING when a CONTRACT covering the registration date was entered after the call (the report's Note reads "Contract entry made after…"). A late WARRANTY entry does not qualify. `financialImpact(…, lateContract)` + `isLateContract(note)` in productStatus.ts; check:ui cases.
- Write up: HOW_TO_USE Product Status Check financial rule; NAR-031 text if it states the rule.

## v0.10.320 — Product Status Check: Note filter (2026-11-28)
- A Note drop-down in the search row: the notes the report holds ("Contract / Warranty entry made after the call was registered") plus "(No note)" for calls with neither. Matched whole; the report (Excel/CSV) is what is shown, so it follows the filter.
- Write up: HOW_TO_USE Product Status Check search row.

## v0.10.319 — Product Status Check: no installation calls; search row (2026-11-28)
- Asked: "Ignore Installation Calls"; "Give a Search like Field Call Register in Product Status Check"; "Is consumption also considered now?" (yes: 0507).
- 0508 (product_database_2): _product_status_judged / product_status_mismatches / product_status_report dropped and re-made: calls whose call_type starts INSTALL are left out (so never updated either); + engineer (allocated_to) and call_state (cancelled, else reopened, else open_state). 0506 now drops the three before creating them (check:replay: a bundle re-run on a project with 0508 stopped at "cannot change return type"). Suite product_status_check_test 14 assertions.
- Screen: the call-search-compact row (UCN, Product, Serial, Party, Engineer, Call Status, Global, Reset) filters the loaded report; Engineer and Call Status columns.
- Write up: NAR-031 (installation calls excluded); HOW_TO_USE.

## v0.10.318 — Load more doubles everywhere (2026-11-28)
- Asked: "Load more used to double each time for all registers" -- asked, chose "Double each time, everywhere".
- paging.ts nextLoad(loaded) = max(REGISTER_PAGE, loaded): each Load more fetches as many rows as are loaded (read in 1,000-row slices), "more" judged against that step. Applied to every register in v0.10.316's list; FieldCalls l + nextLoad(l); CallReview n*2; PendingCalls / RequestCallRegistration limit*2; CallHistory size max(PAGE, loaded); CoverRegister step*2 again (check:ui assertion restored).
- Write up: HOW_TO_USE (registers open with 2,000; Load more doubles).

## v0.10.317 — Product Status Check: the financial rule (2026-11-28)
- The user's rule: NON-IMPACTING OGP->CMC, OGP->AMC, WGP->CMC; IMPACT CMC->OGP, CMC->AMC, WGP->OGP, WGP->AMC, EXCEPT non-impacting when "No Spares Requested / Consumed".
- Generalised in src/lib/productStatus.ts financialImpact(): impact = stored FREE (WGP/CMC) -> correct CHARGED (OGP/AMC), or either unplaceable, AND (spares requested > 0 OR consumed > 0). check:ui holds every case the user listed.
- 0507 (product_database_2): product_status_mismatches()/product_status_report() dropped and re-made with spares_requested (all spare_requests on the UCN) and spares_consumed (spare_consumption qty > 0 + spare_consumption_history qty > 0). Columns "Spares requested on the call" / "Spares consumed on the call" on the screen and report.
- Write up: NAR-031 (the rule); HOW_TO_USE Product Status Check.

## v0.10.316 — Registers: 2,000 to open and per Load more (2026-11-28)
- Asked: "Load all Registers with 2000 Rows to start with - The Max it can load in 1 Go and every Load more should be set to the Max it can load in 1 go."
- paging.ts REGISTER_PAGE = 2000 and readSliced(page, offset, want, 1000) -- a 2,000 page read as 1,000-row requests (PostgREST cap), stopping at a short slice. Applied: FieldCalls (RECENT_LIMIT 800 -> 2000, +2000), AuditLog (500), DailyCallReview (500), CallReview (500, client), PartyMaster, Reports, ProductMaster, CustomerFeedback, MaterialReturns, SpareConsumption, SpareRequests, HandStock (1000 -> 2000); readUpTo callers keep 1,000-row slices (want = max(loaded, PAGE)). CoverRegister already opened with 2 x 1,000; its Load more now stays 2,000 instead of doubling (check:ui assertion changed with it). Already 2,000: CallHistory, PendingCalls, RequestCallRegistration.
- Write up: HOW_TO_USE (registers load 2,000 at a time); check:ui comments.

## v0.10.315 — Product Status Check: choose the calls; financial impact (2026-11-28)
- Asked: "Give me option to Change only Specific Calls ... OGP but actually CMC - not Costing me anything ... AMC and OGP are almost the Same - Spare is Chargeable ... give me the Groups for which i can Change and Also if there is no Spare Request against that Call, Still no financial Impact."
- Screen only (fix_product_status already takes a list): group chips by "stored -> correct" (multi-select), impact chips (All / No financial impact / Financial impact), row tick boxes, Select all shown, Select shown with no financial impact, Update selected (confirm says how many have an impact). Charging: OGP, AMC charged; WGP, CMC free; anything else unknown (= impact). Impact = charging changes AND spare_requests > 0. Columns "Spare charging (now -> at registration)" and "Financial impact"; the report downloads what is shown, scope on the About sheet.
- Write up: with v0.10.313 (NAR-031.5 -> update the chosen calls).

## v0.10.314 — Open only on the server (2026-11-28)
- Asked: "The All Calls / Open Calls Toggle should be a Server Search."
- supabase.ts onlyOpen(q): cancelled_at is null AND (open_state is null OR open_state not in (Solved, Cancelled) OR reopened_at not null) -- dbToCall's shown state. listCalls(callType, limit, openOnly) and searchCalls({..., openOnly}); listFieldCalls passes it through. FieldCalls: the browse load, Load more, Refresh and every search send openOnly; toggling it re-queries. The client-side filter stays (harmless) for the device fallback and the sheet path.
- Write up: HOW_TO_USE call registers (Open only covers the whole register).

## v0.10.313 — Product Status Check (2026-11-28)
- Asked: "Product Status Check in 1 Go and update it"; "At the time of Call Registration - What is the Status of the Product? - List all Mismatches and Update it - Do this in a Separate Screen. Non Auditable ... When i update all Affected Spare Request should also show and Update - But i should be able to get this as a Report before I update"; the example (contract entered 21 Nov back-dated to 11 Nov does not cover a call registered 20 Nov 11:00); "Add the MC No and ... State that the Contract Entry was Made after the Call was Registered. Give the Contract Entry Time as well".
- 0506 (product_database_2 module): _product_status_judged() (internal) -- per call: cover entered by the registration moment (sale_entry_date / contract_entry_date <= reg_at, else end of reg_date IST; a NULL entry time counts) and running on reg_date: WGP, else contract_cover_code(type) / 'CONTRACT (TYPE NOT RECORDED)', else OGP; blank product/serial OGP; plus cover_ref and the latest LATE entry (contract first, then warranty) covering the date but entered after registration. product_status_mismatches() (cover_code differs; + spare requests whose status would change, by OR no.) and product_status_report() (jsonb, one response, no 1,000-row cap); fix_product_status(ucns) writes item_status only, spare requests follow by 0268. Gates: Audit Mode off, mod:/product-status-check (0506 -> admin, technical_support), fix also calls.edit or calls.edit.customer. _status.sql row 412; suite product_status_check_test (incl. the user's example, and agreement with call_cover_as_of where entry time does not matter).
- NOT changed: the call screen's "Update Product Details" (call_cover_as_of) still ignores entry time -- the two rules differ for a back-dated entry.
- Screen Administration -> Product Status Check (ProductStatusCheck.tsx): Check every call, summary (stored -> correct counts, spare requests, late entries), table, Report (Excel/CSV), Update all (200 UCNs per call), re-check. NAR-031; AUDIT_HIDDEN_PATHS; MODULES_WITHOUT_REQUIREMENT reason; validationDoc process; moduleGuide.
- Write up: HOW_TO_USE Administration (the screen); CLAUDE.md note (two cover rules: as-of vs as-entered-by).

## v0.10.312 — Call registers' filters on one row; Call History Drive button (2026-11-28)
- Asked: "Add the same Drive button in Call History"; "Move all Filters to 1 Row - Applicable to Field, Pm, Installation Calls".
- DriveIcon + isDriveUrl moved to src/components/ui/DriveIcon.tsx (shared). Call History: the opened call's Drive Link and the list's Drive Link cell use the svc-drive-link chip with the Drive mark ("Drive"; a non-Drive web link reads "Open report"/"Open").
- Call registers (FieldCalls.tsx toolbar): .call-search-compact -- boxes 92px, pickers 138px, Global 140px, no wrapping among themselves at >= 1400px; "Reset filters" -> "Reset". Rendered at 1660px with the real CSS: one row.
- Write up: HOW_TO_USE call registers' search line (Reset); Call History (Drive button).

## v0.10.311 — Service Report on the status row; Drive button (2026-11-28)
- Asked (screenshot): "Add one more link to open it in Drive Directly. Next to the Service Report - Add it with Drive Symbol"; "move the Service Report to the Same row as Call Status"; "Do this change in Field, Installation, PM Calls" (one screen, FieldCalls.tsx).
- The 📄 Service Report button (and "No service report was filed") moved from the actions row into the call-status-hero, at its right (light chips on the dark bar). New "Drive" chip with an inline Drive mark (no external image): an <a> to the report URL via safeUrl, new tab, shown only when the URL is drive.google.com / docs.google.com.
- Write up: HOW_TO_USE call registers (opened call: where the report and the Drive button are).

## v0.10.310 — Drive report links mapped to live visits by UID (2026-11-28)
- Asked: "I want to be able to Map Drive Links to the Live calls as well. I has built Bulk Report Mapping, But i dont think that will work... I want to upload Drive Report Links." Chose: by the visit UID; keep an existing link (skip); a UID with no visit held back.
- 0505 (reports module): map_report_drive_links(jsonb [{uid, link}]) SECURITY DEFINER, asks has_perm('bulk.upload'), not executable by anon. Writes reports.manual_report only; "has a link" = http(s) in manual_report or data 'Manual Report' (manualReportLink's test); a non-link manual_report (AppSheet path) is filled and its old value kept in source_ref when empty. Never inserts; updated_at / call_status / visit_at untouched (reports_touch_call re-derives the same state). Returns counts + up to 500 UIDs per outcome. _status.sql row 411; suite report_drive_links_test.
- Workflow (the user): "First export the visit report, Attach the link and then re-upload" -- the Visit Reports export carries Row ID (uid) and Service Report (manual_report, often a 42Reportingv2_Images/... AppSheet path); replace the path with the Drive URL (or add a Drive Link column, which wins) and upload. A path left as it was is reported "left as it was", not an error.
- Screen: Bulk Uploads -> Visit Reports -> "Drive Report Links — map to visits by UID" (DriveReportLinks.tsx): CSV headings UID (uid / visit uid / report uid / visit id / row id) + Drive Link (drive link / drive url / report link / link / manual report / service report); 500 per call; result lists kept / not found / not a link. Audit line report.drive_links.
- Write up: HOW_TO_USE Bulk Uploads (the new upload); a requirement + test for the mapping; mention beside Bulk Report Mapping.

## v0.10.309 — Call History colour coding off by default, with a switch (2026-11-28)
- Asked: "I want to Remove the Colour Coding in Call History, But give me a Toggle button to enable or Disable Colour Coding for now."
- "🎨 Colours" tick box on the year row (beside Excel / CSV); OFF by default; localStorage rithi.callhistory.colours ('on'/'off'), per device. A React context (ColourOn) feeds HistoryStatus / HistoryUcn in the list and the opened call; off = plain text ("Solved In Winmax" label still applies).
- Write up: with v0.10.305 (the colours are now optional).

## v0.10.308 — Call History: the opened call in two columns (2026-11-28)
- Asked: "Make it 2 Columns, and Split the 2nd Column Vertically into 2 and Fit the Consumption to Lower Part of the Vertically Split 2nd Column. Move Complaint Section Up and Warranty & Contract Section Down"; "I dont want the Breakdown Date and Complaint Date in the Pop Up window".
- Layout: Call details | (Visit details over Spare consumption). Column divider drags 25-75% of the width, the row divider 20-80% of the right column's height; localStorage rithi.callhistory.split (default 48 / 58). Stacks under 1100px. ✕ moved to the Visit details head.
- Left order: Registration, Customer & Product, Complaint, Warranty & Contract (+ Other columns in the file).
- HIDDEN_IN_POPUP: Breakdown Date, Complaint Date (still in the list and the Excel/CSV).
- Write up: with v0.10.305 (supersedes its three-pane wording).

## v0.10.307 — Call History: Call Acceptance removed (2026-11-28)
- Told: "Call Acceptance - Field has been removed in the upload." Removed from CALL_HISTORY_FORMAT (34 columns now) and added to NOT_SHOWN, so a file that still carries it keeps it in `extra`, unshown.
- Write up: with v0.10.290 (the format's column list).

## v0.10.306 — Call History panes: draggable, inline values, folding sections (2026-11-28)
- Asked: "Make the pane dividers draggable like Pending Registration. Arrange the Value next to the Field Name, Dont go to Next Line. And I still want to be able to Collapse Sections."
- Dividers: Pending Registrations' drag rule (each of the first two panes 15-60%, together <= 70%), widths in localStorage rithi.callhistory.cols (default 36 / 32). Rows: .ch-kv grid -- name (min 110px, 42%) | value beside it. Sections: <details open> with the section title as the summary.
- Write up: with v0.10.305.

## v0.10.305 — Call History: three panes like Pending Registrations; status colours (2026-11-28)
- Asked: "Split it into 3 Column Screen, Screen 1 - Call Details, Complaint, Screen 2 Visit Details, Screen 3 Spare Consumption. Add the Drive Link at the Top of Screen 2"; "Remove both Recorded as and Remarks columns"; "Add the Solved / Unsolved Colour Coding. For Solved - Mark it as Solved In Winmax, for Solved - Waiting for Manual Report - Make these as Light Green"; "Match the UI with how it looks in Pending Registration".
- The opened call uses Pending Registrations' overlay and panes (reg-overlay / reg-split-3, label-over-value reg-detail-rows, fixed 36% | 32% | rest, stacks under 1100px; Esc / ✕ / outside click close). Pane 1 Call details: Registration, Customer & Product, Warranty & Contract, Complaint (+ Other columns in the file). Pane 2 Visit details: Drive Link button first, Visit & Report, Call Status. Pane 3 Spare consumption: Part, Qty, Date, Engineer.
- Colours: list's UC Number and Call Status columns and the pane: RITHI's STATE_COLOUR by bucket; plain "Solved" relabelled "Solved In Winmax" (historyStatusLabel -- list, pane, download, status dropdown; stored as the file had it); it and "Solved - Waiting for Manual Report" light green HISTORY_SOLVED_LIGHT (#a5d6a7 / #1b5e20, callstate.tsx, same in both themes).
- Write up: HOW_TO_USE Call History (the panes, the colours, "Solved In Winmax").

## v0.10.304 — Call History: spares consumed on each call (2026-11-28)
- Asked: "I want to link the Consumption for these Historical Calls. I Think the Data is already there." Probe _call_history_consumption_link.sql (live, 2026-11-28): spare_consumption_history 39,724 lines, 38,073 name a Call History UCN, 0 a live call, 1,647 neither; spare_consumption 11,335 lines, 624 name a Call History UCN, 10,681 a live call. Calls with historical consumption: 2022 3,119 / 18,414, 2023 4,663 / 6,483, 2024 5,162 / 6,652, 2025 5,165 / 6,739.
- No data change: linked at read time by UC No. (exact). callHistorySpares(ucn) reads both tables (up to 500 lines each), under the reader's RLS (sch_read / cons_read). Pop-up section "Spares consumed (n)": Part, Qty, Date, Engineer, Recorded as (Historical / RITHI · source), Remarks.
- Write up: HOW_TO_USE Call History (the pop-up's spares); the requirement for the link.

## v0.10.303 — Call History: All years first (2026-11-28)
- Asked: "Move All Years as the first tab then go Descending." Tabs: All years, years newest first, Undated; opens on All years (the first tab).
- Also: supabase/apply/_call_history_open_calls_migrated.sql (read-only, counts only, one grid) -- per year x loaded-as register x file Call Status x file Open/Close: in the same live register by UCN / another / none, found by Call Number only, and the live copy's state. Asked: "All Open Calls from Previous year were migrated to the Current Call register ... check and Confirm".
- Write up: HOW_TO_USE Call History (tab order).

## v0.10.302 — Call History dropdowns refreshed with the summary (2026-11-28)
- Reported: "Product, Engineer, Call Status Drop down is blank in Call History - Search / Filter".
- callHistoryChoices() was called once on mount and its error swallowed; now called in loadSummary (open, Refresh, after upload / delete), the pickers show loading, and a failure is shown in the summary's error banner. The view itself (call_history_choices) answered correctly when tested on a database.
- Write up: nothing beyond v0.10.289's dropdowns.

## v0.10.301 — Call History: one search row; email columns out; stable column keys (2026-11-28)
- Asked (screenshot): "Why is it still wraped to next line? Removed Email Columns from Source itself - Engineer Email, Reporting Manager Email, Regional Manager Email."
- Wrap: the search row (.call-search.ch-search) now takes the whole toolbar width (flex 1 1 100%) and holds Reset filters; it fitted one line at 1660px in a render with the real CSS.
- Engineer Email / Reporting Manager / Regional Manager removed from CALL_HISTORY_FORMAT (35 columns now: 34 of the register + Drive Link) -- not in list, pop-up or Excel/CSV; NOT_SHOWN keeps them out of "Other columns in the file" too. A file carrying them still keeps them in `extra`, unshown.
- Drive Link appeared FIRST: format keys were positional (fmt_<index>), so inserting a column shifted every later key and a saved layout read the newcomer as unknown. Keys are now named from the heading (fmt_<squashed header>); storageKey call-history-v3 resets saved layouts once.
- Write up: with v0.10.290 (the format's column list).

## v0.10.300 — Call History layout tidied (2026-11-28)
- Asked (screenshot): "Load More Stays only alongside the Page Name. Global Search Bar can be smaller and moved to the Above Row. Export can be moved to the Row where Year is mentioned. Move Filters also to the Same Row as other Filters are."
- Call History only (DCCR History unchanged): table toolbar keeps only "N shown of M"; Load more only in the page header; Excel / CSV on the year-tab row (.ch-tabs-row); Global 170px (.call-search-global-sm) in the search row; the table's ⚑ Filters (and Group) rendered into the search row through a new DataTable prop `controlsSlot` (a portal; absent = above the table as everywhere else).
- Write up: HOW_TO_USE Call History (where Load more / downloads / Filters are).

## v0.10.299 — Call History: delete a whole upload (2026-11-28)
- Asked: "Till i Finalize the Uploads, i might need to clean it up quite often, Give me a Button to Clear it, Add it to Actions list in Roles & Permission so that i can remove at my Will - the Whole Upload - So keep it at Upload Level". Replaces a one-time migration per clean-up (0502/0503).
- 0504 (daily_review): call_history.upload_batch + upload_file (text, default ''), index; the Call History upload stamps ONE batch number (UploadDef.batch, 0483's mechanism) and the file name (new UploadDef.batchFile) on every row. View call_history_uploads (security_invoker): one row per batch -- file, calls, first/last loaded, loaded_by (latest), years, sources, registers. Policy ch_delete: (select has_perm('call_history.delete')); grant delete to authenticated, never anon.
- Key call_history.delete "Delete a Call History upload" (Admin group; PERM_TREE /call-history actions). Administrators pass has_perm; any other role only when ticked. No migration grants it.
- Uploads & summary tab: an "Uploads" table above the summary, newest first; "🗑 Delete upload" (only with the key) -> confirm naming calls/years/source/type and "no undo" -> DELETE ... WHERE upload_batch = x, count returned; 0 deleted is said as such (RLS refuses silently). Audit line call_history.delete_upload (batch, count).
- Rules: a re-upload takes over the rows it names (stamped with the newer batch); deleting the newer upload removes them entirely, the earlier version is NOT restored. Rows loaded before 0504: batch '' -> "Before uploads were numbered", deletable as one.
- Tests: call_history_upload_delete_test (new); call_history_test (an engineer's delete now removes nothing, no error); _status.sql row 349 moved (delete grant allowed only beside ch_delete), row 410 new.
- Write up: HOW_TO_USE Call History (Uploads list, Delete upload, the re-upload rule); FRS for the delete + RBAC key; CLAUDE.md gotcha (call_history is deletable now -- only by upload batch, only with the key).

## v0.10.298 — Call History: the call opens in a pop-up (2026-11-28)
- Asked (with a screenshot of "Recorded by RITHI"): "I dont want this. Make it a Pop up window instead of a Drawer. I want to Hide certain fields - Engineer Email, Reporting Manager, Regional Manager."
- Drawer -> Modal (760 wide). Removed from it: the Recorded by RITHI section (Register, Source, Year, Duplicate) and the "History only" note; Engineer Email, Reporting Manager, Regional Manager (HIDDEN_IN_POPUP). All still in the list's columns and the Excel/CSV. Sections and "Other columns in the file" unchanged.
- Write up: with v0.10.294 (supersedes its drawer wording).

## v0.10.297 — Call History drawer in sections (2026-11-28)
- Asked: "Segregate it into Sections like the Field Call Form - In Call History also."
- Drawer only (list + download keep the register's order). HISTORY_SECTIONS in callHistoryFormat.ts; each format column has a `section`. The Field Call form's four, same fields: Registration (UC Number, Call Number, Call Registeration Date, Complaint Date, Call Type), Customer & Product (Party, City, State, Product, Serial, Item Status, Region), Warranty & Contract (Warranty No/Start/End, Contract No/Start/End, Contract Type), Complaint (Standard Complaint, Complaint Reported, Call Allocated To, Breakdown Date, Engineer Email, Reporting Manager, Regional Manager). Then Call Status (Call Acceptance, Open/Close, Call Status, CALL PENDING REASON, Call Solved, Call Canceled) and Visit & Report (Visiting Service Engineer, Visit Date & Time, Complaint Observation, Job Done, Service Report, Drive Link). Then Recorded by RITHI, Other columns in the file. Each foldable (<details>).
- Write up: with v0.10.294.

## v0.10.296 — Call History pages of 2,000 (2026-11-28)
- Asked: "Load More should load 2000 in one go in Call History Page [Including all Sub Pages]."
- PAGE 500 -> 2000 (first load and each Load more; every year tab, Undated, All years, any search; DCCR History shares the component). listCallHistory reads a page in slices of 1,000 (PostgREST's silent cap) under the same order, exact count from the first slice, stops on a short slice.
- Write up: HOW_TO_USE Call History (2,000 at a time).

## v0.10.295 — Call History: load who/when only on the summary (2026-11-28)
- Asked: "Dont keep tab of Who Uploaded or When it was Uploaded in the View - Move it to the Summary or Log."
- loaded_at / loaded_by taken off each call's row on the client (withoutLoad): not in the drawer, the list's column picker or the Excel/CSV ("Loaded At" dropped). The summary (Uploads & summary tab) keeps Last loaded / By per year x source x call type. Still stored on the row (the summary is counted from it). DCCR History unchanged.
- Write up: with v0.10.294.

## v0.10.294 — Call History: Calls / Uploads tabs; a call opens in a drawer (2026-11-28)
- Asked: "Keep the Log and Upload option in a Separate Tab in Call History.. Also the Summary goes there. When i click on the Row, I want the Inform to come up in a Drawer or Pop Up." Asked what "Log" is: THE SUMMARY IS THE LOG -- no separate upload log (none exists: a Call History upload writes no audit line; only each row's loaded_at / loaded_by).
- Call History only (DCCR History keeps one page): tab Calls (default; year tabs, search, list) and tab Uploads & summary (upload + "What has been loaded"). A summary row opens its year on the Calls tab.
- Row click -> drawer "Call History -- <UCN>": the 38 format columns in order (dates dd-MMM-yyyy, Drive Link as a link); Recorded by RITHI (Register, Source, Year, Duplicate, Loaded at, Loaded by); Other columns in the file (extra headings no format column shows -- otherExtra). Read only.
- Write up: HOW_TO_USE Call History (tabs, drawer); FRS-295.

## v0.10.293 — Call History emptied a second time (2026-11-28)
- Asked: "clean it again". 0503 (daily_review): 0502's rules exactly, its own once-marker '0503_call_history_emptied_again'. _status.sql row 409; call_history_emptied_test extended.
- Write up: with v0.10.292. If this keeps being asked for, an "Empty Call History" admin action would replace a migration per clean-up.

## v0.10.292 — Call History emptied once, for a clean re-load (2026-11-28)
- Asked: "Clean up what is already Loaded in Call History"; chosen: "Delete everything and re-load".
- 0502 (daily_review): TRUNCATE call_history (parent + every year's table), ONCE -- guarded by public.one_time_data_fixes row '0502_call_history_emptied' (new marker table: RLS on, no API access), so a re-run of daily_review.sql is a no-op and never deletes the re-load. Prints the count removed (numbers only). NOT touched: dccr_call_history, call_history_pre_split (0501's one-table copy -- the only way back; still to be dropped when the user says), upload audit lines. _status.sql row 408; suite call_history_emptied_test.
- Write up: BACKLOG (re-load pending: upload each yearly file again); HOW_TO_USE Call History (nothing to say beyond the re-load); CLAUDE.md pattern note (a one-time data change in a re-runnable bundle needs a done-marker).

## v0.10.291 — Call History: Drive Link column (2026-11-28)
- Asked: "one more Column for 'Drive Link' - Which should present as a Drive Link." Chosen: the FILES CARRY IT (no Drive lookup from Service Report).
- Column 38, after Service Report, screen + Excel/CSV. Read from `extra` (headings Drive Link / Drive URL / Google Drive Link / Drive, squash-matched); no migration. Shown as "Open in Drive ↗" (new tab): http(s) address as given; a bare Drive file id (25+ of A-Za-z0-9_-) -> https://drive.google.com/file/d/<id>/view; anything else shown as text, no link (driveHref, callHistoryFormat.ts). The export carries the address as text.
- Write up: HOW_TO_USE Call History (columns) + Bulk Uploads Call History (add a Drive Link column to the file); FRS-295.

## v0.10.290 — Call History in the F/I Call Register format (2026-11-28)
- Asked (with "24_v0 - F_I Call Register - Field 24.csv"): "I need the Call History in this Format."
- Call History's list AND its Excel/CSV: the register's 37 columns, its order, its headings (misspelling "Call Registeration Date" kept), then Register (chosen at upload), Source, Year, Duplicate (+ Loaded At in the file). DCCR History unchanged. Spec: src/lib/callHistoryFormat.ts (CALL_HISTORY_FORMAT).
- 16 come from call_history columns (UC Number ucn, Call Number call_no, Call Registeration Date call_at, Party Name, City, State, Product Name item_name, Product Serial Number serial, Item Status, Warranty Start Date, Contract Type, Call Type (file's own), Standard Complaint, Complaint Reported, Call Allocated To engineer, Call Status, Call Solved Date & Time solved_at). The other 21 are read from `extra` (where the upload keeps unmapped headings as written), matched by squash (letters+digits); a heading the file lacked shows blank. Dates in extra are read day-first to dd-MMM-yyyy / a real Excel date; unreadable kept as written. No migration; search/filter does not reach the extra columns.
- Upload fix: 'call registeration date' added to call_at's aliases -- the misspelt heading matched nothing, so the call date went into extra and (no Year chosen) the call to Undated. A row loaded before the fix still shows its date from extra, but stays in the year it was stored in (re-load the file to move it).
- check:uploads pins it; check-ui's Call History cover window widened 5000 -> 6000 chars (comment length only).
- Write up: HOW_TO_USE Call History (columns) + Bulk Uploads Call History (the heading); FRS-295 (the format).

## v0.10.289 — Call History stored year by year; year tabs; Field Call search (2026-11-28)
- Asked: "In Call History Add Tabs Per year, Field, Installation, PM all can be in the Same List, But Year should be in Different Tabs. For Server Search Filters - Go with these [UCN, Product, Serial, Party, Engineer, Call Status, Global] - Same as Field Call" and "It should be Stored in Separate Database for the Year." Chosen: a call in two yearly sheets is KEPT IN EACH YEAR; no year chosen -> the year of the call date.
- 0501 (daily_review): call_history PARTITIONED BY record_year -- call_history_y<year> (every year with data, and 2015-2030), call_history_undated (DEFAULT: no year). Key call_history_key = (ucn, call_no, record_year) NULLS NOT DISTINCT. Copies 0432 had tucked into a later year's record moved out into their own year, whole, with their load time; same-year other-source copies stay as that record's `duplicates` (keep_latest now within a year). Old table kept as call_history_pre_split, no API access. Year tables: RLS on, no grants -- reached only through call_history. call_history_year_default dropped (a BEFORE trigger may not change the partition key) -- the upload gives the year: chosen, else call date (India) via uploads.ts afterAsked, else undated. Upload conflict 'ucn,call_no,record_year'. Views 0495 / 0500 rebuilt on it. _status.sql row 407.
- Made replay-safe: 0429's unique index guarded by name (Postgres checks the partition rule before IF NOT EXISTS); 0430's backfill on conflict without target; 0244 sys_columns_attach handles a partitioned table (columns + trigger on the parent, a sys_id key per partition) and skips partitions in its loop.
- 0500: call_history_choices -- distinct product / engineer / call status with counts (security_invoker), for the dropdowns; values as stored. _status.sql row 406.
- Screen (Call History only; DCCR History unchanged): year tabs (newest first, Undated, All years; opens on the newest); search row UCN / Product▾ / Serial / Party / Engineer▾ / Call Status▾ / Global + Reset filters; Year/Source/Call Type pickers and Duplicates box removed; a summary row opens its year's tab. UCN / Serial / Party fragments; picks matched whole (likeWhole: escapes \ % _ only, keeps brackets/commas -- also now used by the Field Call register's Engineer / Product).
- Tests updated: call_history_test (year-by-year rules), call_history_screen_test, call_type_filters_test. check-uploads counts an asked value as filling the key.
- Write up: HOW_TO_USE Call History + Bulk Uploads Call History (key by year, no cross-year Duplicate, year from call date); FRS-278.x (duplicates rule superseded), FRS-295 (tabs/search); CLAUDE.md gotcha (partitioned call_history: the upload gives record_year; no trigger may set it).

## v0.10.288 — Reset filters on the call registers (2026-11-28)
- Asked: "Add Reset Filter Option."
- Field / Installation / PM: "✕ Reset filters" beside Open only / Re-opened. Clears UCN, Product, Serial, Party, Engineer, Call Status and Global; Re-opened off; Engineer, Pending Reason and Missed PM chips back to All; Open only back to its opening state (ON for an engineer, OFF otherwise). Disabled when nothing differs from that. Column filters inside the table are not touched.
- Write up: HOW_TO_USE call registers' search/filter line.

## v0.10.287 — Product dropdown on the call registers (2026-11-27)
- Asked: "Add Product filter dropdown too."
- The register's Product search box became a type-to-search picker of useMaster('product') -- the stored product list the call form offers (6 h on the device).
- Server: product_name ILIKE the picked name with no wildcard (whole, ignoring case) -- it was a fragment match (%x%), so VEGA also matched VEGA XT. Device-copy fallback and sheet path match whole too. No other screen pre-fills the product.
- Write up: HOW_TO_USE call registers' search line (with v0.10.284 / .286).

## v0.10.286 — Call Status search on the call registers (2026-11-27)
- Asked: "Similar to Engineer Name search, add Call Status also in filter."
- Field / Installation / PM: a Call Status picker beside Engineer: Unattended, Unsolved, Solved - Report Pending (value "Report pending"), Solved, Reopened, Cancelled -- the state the register shows (dbToCall: cancelled_at -> Cancelled, else reopened_at -> Reopened, else open_state).
- Server: Cancelled -> open_state = 'Cancelled'; Reopened -> reopened_at not null; others -> open_state = value and reopened_at null; then each row is kept only if its shown state equals the pick (so a reopened call whose latest visit reads "cancel" is only under Reopened). ANDed with the other terms. Device-copy fallback and the sheet path filter on the shown state.
- Write up: HOW_TO_USE call registers' search line; the register-search FRS (with v0.10.284's engineer search).

## v0.10.285 — Device Cache Status: open calls; PM Calls subtitle removed (2026-11-27)
- Device Cache Status: new columns Open calls / Open calls downloaded (0499: device_cache_status.open_calls / open_calls_at; device_cache_report() rebuilt with them last, 0380's body otherwise; _status.sql row 405). Each device reports the count of its open-calls copy and when it was downloaded -- nothing else. Blank for a device on a build before 0.10.285. A project without 0499 still accepts the rest of the report.
- Call registers' header: subtitles removed -- PM ("Preventive-maintenance visits (call_type = P M VISIT). Bulk-load monthly; back-dating supported.", the user: "Remove this statement"), Field and Installation ("Live ... register — new calls get a UCN and are written back.", the user: "Remove Duplicate Info"); the status line's "⟳ synced Xs ago" removed (the same time reads beside Refresh); "Loading calls from the Google Sheet…" shown only on the sheet path, and a failed read on the database path says "Could not load calls" (the user: "This is no longer true").
- Write up: HOW_TO_USE Device Cache Status (the columns); the device-copy requirement (with the v0.10.283 entry).

## v0.10.284 — Engineer search on the call registers (2026-11-27)
- Asked: "Add Engineer Search in all Calls Page like UCN, Party .. Preferably Drop down to select From."
- Field / Installation / PM registers: an Engineer picker (type-to-search, PickList) beside UCN / Product / Serial / Party. Options = useTeamEngineers(): every active User Master name for an office role, self + reports for a manager, self for an engineer (the Call Allocated To list).
- Server search: allocated_to ILIKE the picked name with no wildcard (equal ignoring case, never a fragment), ANDed with the other terms; the device-copy fallback and the sheet path match the same way.
- Pending Calls already has engineer chips; not changed.
- Write up: HOW_TO_USE call registers' search line; FRS for the register search (beside FRS-131).

## v0.10.283 — Open calls kept on each device (2026-11-27)
- Asked: "Similar to Customer, Party, Product Database, can we also cache Calls?" Chosen: OPEN calls only; used by the call registers, Pending Calls, the search box and the call-status colours. (My Workload was also chosen but reads no calls -- nothing to do there.)
- Store: machinestore.ts register `open-calls` (IndexedDB), downloaded from `pending_calls` (not the historical import), id-keyset, under the reader's RLS; keyed by the signed-in user, wiped on sign-out. Used 30 min; every 15 min / tab focus / signal back it asks `calls` (not pending_calls -- a solved call leaves that view) whether any row has sys_updated_on after the copy's latest, and re-downloads if so. Replaced only by a complete download. Indexes: 0498 (sys_columns module), _status.sql row 404.
- READ ONLY: every save (visit, edit, allot, cancel) still goes to the server; no offline saving.
- Pending Calls: shows the device copy at once, replaced by the server list; on failure keeps the copy with "Could not reach the server ... as of <time>".
- Field / Installation / PM registers: server as before; on failure, the device's open calls of that register (search terms matched on the device), with a banner; solved/cancelled calls need a connection.
- Search box: on server failure, searches the device copy (ucn, call no, party, serial, product).
- Call-status colours (listCallStates): UCNs in the copy answered from it (call_state's rule); others asked of the server. A call solved since the last check keeps its open colour for up to 15 minutes.
- Not in Device Cache Status's report yet (machines / parties / lists only).
- Write up: HOW_TO_USE (offline / device copy section, Pending Calls, the registers, search); URS/FRS for the device copy (alongside the machine-register requirement); module guide for Pending Calls.

## v0.10.282 — No "N Missed PM calls hidden" line (2026-11-27)
- The PM register and Pending Calls no longer show how many Missed PM calls the hide rules left out (the user: "Remove the line"). The rules themselves are unchanged (all / unsolved / cancelled boxes, FRS-131.24); Admin Config → PM Calls still shows which are on, and is NOT hidden in Audit Mode.
- Asked for (not built): making the rules a Non-Auditable Requirement hidden in Audit Mode while still hiding the calls. Declined because it would show an auditor a PM register with Missed PM calls removed and no trace of why. Open alternative offered: switch the rules off while Audit Mode is on.
- Write up: HOW_TO_USE PM register "Hiding Missed PM calls" (drop "says how many it left out"); FRS-131.24 (drop "saying how many and what"); the Admin Config card text is already updated.
