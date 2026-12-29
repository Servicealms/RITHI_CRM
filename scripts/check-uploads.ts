// Checks for src/lib/uploads.ts — the shaping behind the individual register
// uploads. No test runner in this repo, so: `npm run check:uploads`.
import { shapeUpload, byColumnSet, planAddOnly, addOnlyKey, UPLOADS, masterUpload, toDate, toTs, coerce, uploadGroups,
  planConsumptionVisits } from '../src/lib/uploads';
import { CALL_HISTORY_FORMAT, HISTORY_SECTIONS, formatKey, shapeHistoryRow, driveHref, otherExtra } from '../src/lib/callHistoryFormat';
import { parseDateParts, toIsoDate, toIsoTimestamp, parseAnyDate } from '../src/lib/dates';
import { findHeaderFor, strict, loose, squash } from '../src/lib/headers';
import { toDate as coverDate, toTimestamp as coverTs } from '../src/lib/coverImport';
import { toTimestamp as mappingTs, pick } from '../src/lib/reportMapping';
import { machineKey } from '../src/lib/machine';
import { parseCSV } from '../src/lib/csv';
import { shapePmRows } from '../src/lib/pmImport';
import { planComplaintKeys, KEY_FIELD } from '../src/lib/complaints';
import { productToCallPrefill, partyToCallPrefill } from '../src/lib/fieldcall';

let fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) { console.log(`  ✗ ${label}\n      got  ${g}\n      want ${w}`); fail++; }
  else console.log(`  ✓ ${label}`);
};
const def = (k: string) => UPLOADS.find((d) => d.key === k)!;

console.log('\n-- ONE date parser, read the same way by every importer --');
for (const [label, v] of [['ISO', '2026-09-03'], ['dd-Month-yyyy', '03-September-2026'], ['dd Mon yyyy', '03 Sep 2026'],
                          ['dd mm yyyy (spaces)', '03 09 2026'], ['dd/mm/yyyy', '03/09/2026'], ['dd.mm.yyyy', '03.09.2026']] as const) {
  eq(`${label} -> 2026-09-03 everywhere`,
     [toIsoDate(v), toDate(v), coverDate(v), mappingTs(v).slice(0, 10)],
     ['2026-09-03', '2026-09-03', '2026-09-03', '2026-09-03']);
}
eq('day-first, not US: 03/04 is 3 April', toIsoDate('03/04/2026'), '2026-04-03');
eq('13/04 is 13 April (day-first), not swapped', toIsoDate('13/04/2026'), '2026-04-13');
eq('04/13 (US order) is refused, never re-read as 13 April', toIsoDate('04/13/2026'), null);
eq('the time of day is carried', parseDateParts('03-Sep-2026 14:30:15')?.hh, 14);
eq('...and its absence is known', parseDateParts('03-Sep-2026')?.hasTime, false);
eq('junk is null, never a guess', [toIsoDate('n/a'), toIsoDate(''), toIsoDate('#REF!')], [null, null, null]);

// One consumption export writes "02 Jul 26". Refusing it was not neutral: the
// visit date was dropped and all 8,356 rows silently took today's date.
eq('a TWO-digit year with a month name reads', [toIsoDate('02 Jul 26'), toIsoDate('02-Jul-26')], ['2026-07-02', '2026-07-02']);
eq('the usual pivot: 69-99 is last century', toIsoDate('02 Jul 99'), '1999-07-02');
// All-numeric with two digits is ambiguous (03/04/26 could be d/m/y or y/m/d)
// and there is nothing in it to say which, so it is refused, not guessed.
eq('all-numeric two-digit years are REFUSED, not guessed', toIsoDate('03/04/26'), null);

console.log('\n-- wall-clock times are LOCAL in every importer (settled 2026-09-03) --');
const wall = '02-Jan-2026 12:54:54';
const local = toIsoTimestamp(wall, 'local');
eq('cover import now reads local like the rest', coverTs(wall), local);
eq('uploads and report mapping read local', [toTs(wall), mappingTs(wall)], [local, local]);
eq('a local reading is the instant the export meant',
   new Date(local!).getHours() + ':' + new Date(local!).getMinutes(), '12:54');

console.log('\n-- display reads day-first too (settled 2026-09-03) --');
eq('03/04/2026 on a report shows 3 April, not 4 March', parseAnyDate('03/04/2026')?.getMonth(), 3);
eq('ISO still reads as ISO', parseAnyDate('2026-04-03')?.getMonth(), 3);
eq('a full timestamp still reads as itself', parseAnyDate('2026-04-03T10:20:30Z')?.toISOString(), '2026-04-03T10:20:30.000Z');
eq('dd-Mon-yyyy hh:mm:ss displays with its time', parseAnyDate('03-Sep-2026 14:30:00')?.getHours(), 14);

console.log('\n-- ONE header matcher, shared --');
eq('strict then loose then squash', findHeaderFor(['Warranty Start Date?', 'Warranty Start Date'], ['warranty start date']), 'Warranty Start Date');
eq('E-Mail ID is Email ID', findHeaderFor(['E-Mail ID'], ['email id']), 'E-Mail ID');
eq('report mapping uses it too', pick({ 'UC Number': '26A02F0001' }, 'ucn'), '26A02F0001');
eq('...including loosened headings', pick({ 'Visit Date & Time': '08 06 2026' }, 'visit_at'), '08 06 2026');
eq('strict/loose/squash agree on a plain name', [strict('Call Number'), loose('Call Number'), squash('Call Number')], ['call number', 'call number', 'callnumber']);
eq('machine identity uses the same squash', machineKey('ORION-G', ' 201 '), 'oriong|201');

console.log('\n-- coercion --');
eq('day-first date', toDate('03/04/2026'), '2026-04-03');
eq('dd-Mon-yyyy', toDate('03-Apr-2026'), '2026-04-03');
eq('iso passes', toDate('2026-04-03'), '2026-04-03');
eq('junk date -> null', toDate('n/a'), null);
eq('timestamp day-first', (toTs('03/04/2026 14:30') ?? '').slice(0, 16).replace('T', ' ').slice(0, 10), '2026-04-03');
eq('number with commas', coerce('1,250', 'num'), 1250);
eq('blank number -> null', coerce('', 'num'), null);
eq('bool yes', coerce('Yes', 'bool'), true);
eq('bool unknown -> null', coerce('maybe', 'bool'), null);

console.log('\n-- the register stamps what the file cannot say --');
const pm = shapeUpload(def('pm_calls'), [{ 'UCN': '26A02P0001', 'Party Name': 'HOSP', 'Registration Date': '03/04/2026' }]);
eq('pm sheet is stamped P M VISIT (0509: one spelling)', pm.rows[0].call_type, 'P M VISIT');
eq('...and cannot land as FIELD', shapeUpload(def('field_calls'), [{ 'UCN': 'X' }]).rows[0].call_type, 'FIELD');
eq('date read day-first', pm.rows[0].reg_date, '2026-04-03');

console.log('\n-- two master lists, same headers, different lists --');
const ct = masterUpload({ key: 'calltype', label: 'Call Type' });
const pr = masterUpload({ key: 'pendingreason', label: 'Call Pending Reason' });
const sheet = [{ 'Call Type Name': 'BREAKDOWN' }];
eq('call type sheet -> calltype', shapeUpload(ct, sheet).rows[0], { name: 'calltype', value: 'BREAKDOWN', extra: {} });
eq('generic "Value" header also works', shapeUpload(pr, [{ 'Value': 'AWAITING SPARE' }]).rows[0],
   { name: 'pendingreason', value: 'AWAITING SPARE', extra: {} });
eq('a list added later needs no code', masterUpload({ key: 'newlist', label: 'Brand New' }).stamp, { name: 'newlist' });

// STANDARD COMPLAINT: a Products column IS the mapping, and a file without one
// leaves every mapping alone (2026-09-29: "If I re-upload masters with Product
// Details, will it update?").
{
  const sc = masterUpload({ key: 'complaint', label: 'Standard Complaint', value_label: 'Complaint Name' });
  const withCol = shapeUpload(sc, [
    { 'Complaint Name': 'ALARM A', Products: 'VEGA, ORION-G' },
    { 'Complaint Name': 'ALARM B', Products: 'All' },
    { 'Complaint Name': 'ALARM C', Products: '' },
    { 'Complaint Name': 'ALARM D', Products: 'VEGA; vega ; EXTEND-XT' },
  ]).rows;
  eq('a Products column becomes the mapping, as a list',
    withCol.map((r) => (r.extra as Record<string, unknown>).products),
    [['VEGA', 'ORION-G'], [], [], ['VEGA', 'EXTEND-XT']]);
  eq('...and is not also kept as text under its heading',
    Object.keys(withCol[0].extra as object), ['products']);
  const without = shapeUpload(sc, [{ 'Complaint Name': 'ALARM A' }, { 'Complaint Name': 'ALARM B' }]).rows;
  eq('a file WITHOUT a Products column sends no details at all, so the mapping on screen survives',
    without.map((r) => 'extra' in r), [false, false]);
  const singular = shapeUpload(sc, [{ 'Complaint Name': 'ALARM A', product: 'VEGA' }]).rows;
  eq('a heading spelled `product` is the mapping, never the DCCR key that would duplicate the complaint',
    [(singular[0].extra as Record<string, unknown>).product, (singular[0].extra as Record<string, unknown>).products], [undefined, ['VEGA']]);
  // PER KEY, NEVER RENAMED ("Map it per Key -- No need to update the Complaint
  // Name at any point in time ... if the Complaint Name is absent then add it
  // as a New Complaint").
  const existing = [
    { id: 11, name: 'complaint', value: 'NO POWER', extra: { products: ['VEGA'] } },
    { id: 12, name: 'standardComplaint', value: 'Alarm - High Pressure', extra: {} },
    { id: 13, name: 'complaint', value: 'CALIBRATION', extra: { stage: 'X', note: 'keep me' } },
  ];
  const keyed = shapeUpload(sc, [
    { Key: '11', 'Complaint Name': 'NO POWER - EDITED', Products: 'ORION-G' },
    { Key: '13', 'Complaint Name': 'CALIBRATION', Products: 'All' },
    { Key: '99', 'Complaint Name': 'GHOST', Products: 'VEGA' },
    { Key: '', 'Complaint Name': 'alarm - high pressure ', Products: 'VEGA' },
    { Key: '', 'Complaint Name': 'BRAND NEW', Products: 'VEGA, ORION-G' },
  ]).rows;
  eq('the Key is lifted out of the details, never stored as one', (keyed[0].extra as Record<string, unknown>).Key, undefined);
  eq('...and parked for the planner', keyed[0][KEY_FIELD], 11);
  const plan = planComplaintKeys(keyed, existing);
  const by = (v: string) => plan.rows.find((r) => r.value === v);
  eq('a KEYED row keeps the LIST\'s name -- the file cannot rename a complaint',
    [by('NO POWER')?.value, !!by('NO POWER - EDITED')], ['NO POWER', false]);
  eq('...and updates only its products', (by('NO POWER')?.extra as Record<string, unknown>).products, ['ORION-G']);
  eq('...keeping the rest of the entry (so it stays the SAME entry)',
    by('CALIBRATION')?.extra, { stage: 'X', note: 'keep me', products: [] });
  eq('a Key that matches nothing is held back, not added', !!by('GHOST'), false);
  eq('no Key: matched on the name ignoring case and spaces, stored spelling and list kept',
    [by('Alarm - High Pressure')?.name, (by('Alarm - High Pressure')?.extra as Record<string, unknown>).products], ['standardComplaint', ['VEGA']]);
  eq('no Key and a name the list lacks: ADDED as a new complaint', [by('BRAND NEW')?.name, (by('BRAND NEW')?.extra as Record<string, unknown>).products], ['complaint', ['VEGA', 'ORION-G']]);
  eq('the planner leaves no key behind for the database', plan.rows.some((r) => KEY_FIELD in r), false);
  eq('it says what it did', /2|3/.test(plan.note) && /Key 99/.test(plan.note) && /NOT changed/.test(plan.note), true);
  eq('two rows meaning one complaint become one write',
    planComplaintKeys(shapeUpload(sc, [{ Key: '11', 'Complaint Name': 'x', Products: 'A' }, { 'Complaint Name': 'no power', Products: 'B' }]).rows, existing).rows.length, 1);

  // THE REPORT MUST SAY WHAT HAPPENED (2026-09-30: "Still the products are
  // kept on the row during upload, fix it" -- they were read; the report said
  // otherwise).
  const rep = shapeUpload(sc, [{ Key: '11', 'Complaint Name': 'A', Products: 'VEGA' }]);
  eq('Products and Key are reported as READ, not "kept on the row"', rep.unmatched, []);
  eq('...and say what each becomes', (rep.consumed ?? []).length, 2);

  eq('another list is untouched: its extra columns still load as before',
    (shapeUpload(ct, [{ 'Call Type': 'FIELD', Products: 'VEGA' }]).rows[0].extra as Record<string, unknown>).Products, 'VEGA');
}

console.log('\n-- required columns hold a fragment back --');
const cons = shapeUpload(def('spare_consumption'), [
  { 'Part': 'TP-1|X', 'Qty': '2', 'UCN': '26A02F0001', 'Job Note': 'kept' },
  { 'Part': '', 'Qty': '1' },
  { 'Part': 'TP-2|Y', 'Qty': '' },
]);
eq('only the complete row loads', cons.rows.length, 1);
// The reason names the HEADER the file should carry, not the database column —
// that is what the operator has to go and look for.
eq('skipped rows name the file row', cons.skipped, [{ row: 3, why: 'no spares used' }, { row: 4, why: 'no consumed qty' }]);
eq('unrecognised column kept in data', cons.rows[0].data, { 'Job Note': 'kept' });

console.log('\n-- every heading reaches a column or the row; none is dropped --');
const party = shapeUpload(def('parties'), [
  { 'Party Name': 'HOSP', 'Type': 'CUSTOMER', 'Profile': 'GOVERNMENT', 'Address': 'Main St', 'Billing Address': 'PO Box 9', 'COUNTRY': 'BD', 'Office Name': 'RITHI' },
]);
// THESE TWO USED TO COLLIDE and one of each pair was kept in `extra` as a
// LOSING ALIAS. Both now have columns of their own (0201), so nothing is
// competing — which is the point of cleaning the columns up.
eq('Type and Profile are different questions, and different columns',
   [party.rows[0].party_type, party.rows[0].profile], ['CUSTOMER', 'GOVERNMENT']);
eq('so are the two addresses',
   [party.rows[0].address, party.rows[0].billing_address], ['Main St', 'PO Box 9']);
// THE INVARIANT THAT MATTERS, and it is stronger than the alias rule it
// replaces: a heading either lands in a column or is kept on the row. A file's
// column may be one this register does not know; it may never be DROPPED.
// COUNTRY has had a column since 0326 (2026-10-03); Office Name still has none.
eq('a heading with no column of its own is still kept', party.rows[0].extra, { 'Office Name': 'RITHI' });
eq('...and Country fills its own column', party.rows[0].country, 'BD');
// AND A FALLBACK IS STILL A FALLBACK where the pair really is one value: a
// party sheet with only a billing address has given us the only address it has.
const billOnly = shapeUpload(def('parties'), [{ 'Party Name': 'HOSP', 'Billing Address': 'PO Box 9' }]);
eq('a lone Billing Address still answers "where is this customer?"',
   [billOnly.rows[0].address, billOnly.rows[0].billing_address], ['PO Box 9', 'PO Box 9']);

console.log('\n-- a mis-picked register is visible before writing --');
const wrong = shapeUpload(def('stock_transfers'), [{ 'UID': 'T1', 'From Engineer': 'A', 'To Engineer': 'B', 'Totally Unknown': 'x' }]);
eq('unmatched headers reported', wrong.unmatched, ['Totally Unknown']);

console.log('\n-- re-run corrects, never duplicates --');
const dup = shapeUpload(def('field_calls'), [
  { 'UCN': '26A02F0001', 'Party Name': 'FIRST' },
  { 'UCN': '26A02F0001', 'Party Name': 'SECOND' },
]);
eq('same key deduped inside the file', dup.rows.length, 1);
eq('last one wins', dup.rows[0].party_name, 'SECOND');

console.log('\n-- approvals are columns, not their own register --');
const lines = shapeUpload(def('spare_request_lines'), [
  { 'Line UID': 'L1', 'Request UID': 'OR1', 'Part': 'TP-1|X', 'Qty': '2', 'RM Approval': 'Approved', 'NSM Approval': 'Auto-Approved' },
]);
eq('rm + nsm land on the same row', [lines.rows[0].rm_approval, lines.rows[0].nsm_approval], ['Approved', 'Auto-Approved']);

console.log('\n-- a blank cell never clears a stamp --');
eq('blank call type does not unset the stamp',
   shapeUpload(def('installation_calls'), [{ 'UCN': 'X', 'call_type': '' }]).rows[0].call_type, 'INSTALLATION');

console.log('\n-- the real Field Call export headers --');
const fc = shapeUpload(def('field_calls'), [{
  'UCN': '26A02F0001', 'Call Number': 'CL2303042-VEGA-36',
  'Call Registeration Date': '02/01/2026', 'Product Serial Number': '36',
  'Warranty Start Date': '01/04/2023', 'Warranty End Date': '31/03/2024',
  'Contract Start Date': '01/04/2024', 'Contract End Date': '31/03/2025',
  'Call Type': 'PM VISIT', 'Call Allocated To': 'A KUMAR',
  'Public Health Threat?': 'NO', 'Death?': 'NO', 'Serious Incident?': 'NO',
  'Mode of Complaint Reporting': 'PHONE', 'Party Name': 'METRO', 'Product Name': 'VEGA',
}]);
eq('registration date (their spelling) is read', fc.rows[0].reg_date, '2026-01-02');
eq('product serial number is read', fc.rows[0].serial, '36');
eq('warranty + contract dates read', [fc.rows[0].warranty_start, fc.rows[0].contract_end], ['2023-04-01', '2025-03-31']);
eq('call allocated to is read', fc.rows[0].allocated_to, 'A KUMAR');
eq('a trailing ? is not a different column', [fc.rows[0].public_health_threat, fc.rows[0].death, fc.rows[0].serious_incident], ['NO', 'NO', 'NO']);
eq('mode of complaint reporting is read', fc.rows[0].mode_of_reporting, 'PHONE');
eq('Call Type is STAMPED, not unknown', [fc.rows[0].call_type, fc.stamped], ['FIELD', ['Call Type']]);
eq('nothing left unrecognised', fc.unmatched, []);

console.log('\n-- an exact header beats a punctuation-stripped one --');
// The Installation Call export carries BOTH `Warranty Start Date` (the date)
// and `Warranty Start Date?` (a label). Matching loosely in one pass bound the
// label, and every installation loaded with no warranty start date.
const inst = shapeUpload(def('installation_calls'), [{
  'UCN': '26A02I0001', 'Warranty Start Date': '24-December-2025',
  'Warranty Start Date?': 'Installation Call Solved Date',
  'Timestamp': '02-Jan-2026 12:54:54', 'Death?': 'NO',
}]);
eq('the real date column wins', inst.rows[0].warranty_start, '2025-12-24');
eq('the label column is kept aside', (inst.rows[0].extra as Record<string, unknown>)['Warranty Start Date?'], 'Installation Call Solved Date');
eq('a ?-suffixed column with no exact twin still matches', inst.rows[0].death, 'NO');
eq('Timestamp is the registration moment', [inst.rows[0].reg_date, String(inst.rows[0].reg_at).slice(0, 10)], ['2026-01-02', '2026-01-02']);
eq('...and an explicit registration date outranks it',
   shapeUpload(def('field_calls'), [{ 'UCN': 'X', 'Call Registeration Date': '05/03/2026', 'Timestamp': '02-Jan-2026 12:54:54' }]).rows[0].reg_date,
   '2026-03-05');

console.log('\n-- the (F) columns are the maintained ones and win --');
const pmF = shapeUpload(def('pm_calls'), [{
  'UC Number': '24I01P0053', 'Call Allocated To': 'SHAHABAS', 'Call Allocated To (F)': 'ANUGRAH',
  'Standard Complaint': 'PM', 'Standard Complaint (F)': 'SCHEDULED PM VISIT',
}]);
eq('the (F) engineer wins over the stale one', pmF.rows[0].allocated_to, 'ANUGRAH');
eq('...and the (F) complaint too', pmF.rows[0].standard_complaint, 'SCHEDULED PM VISIT');
eq('the stale column is kept aside', (pmF.rows[0].extra as Record<string, unknown>)['Call Allocated To'], 'SHAHABAS');

console.log('\n-- the real Field Report export headers --');
const fr = shapeUpload(def('field_reports'), [{
  'UID': 'M_3698', 'UC Number': '26F15F0034', 'Call Number': 'R17697-MONNAL T75-10261',
  'Visit Date & Time': '08 06 2026', 'Visit Entry Date': '03-September-2026 01:45:36',
  'Visiting Service Engineer': 'A Kumar', 'Email-ID': 'a@x.com',
  'Call Status': 'Solved - Report Completed', 'CALL PENDING REASON': 'AWAITING SPARE',
  'Job Done': 'replaced sensor',
}]);
eq('space-separated dd mm yyyy is the visit', String(fr.rows[0].visit_at).slice(0, 10), '2026-06-08');
eq('dd-Month-yyyy hh:mm:ss is the ENTRY', String(fr.rows[0].updated_at).slice(0, 10), '2026-09-03');
eq('the visiting engineer is the engineer', fr.rows[0].engineer, 'A Kumar');
eq('Email-ID is the engineer email', fr.rows[0].engineer_email, 'a@x.com');
eq('call pending reason read', fr.rows[0].pending_reason, 'AWAITING SPARE');
eq('what the engineer wrote is kept', fr.rows[0].data, { 'Job Done': 'replaced sensor' });

console.log('\n-- a call register carries its latest visit, with no row id --');
const pmr = shapeUpload(def('pm_reports'), [
  { 'UC Number': '24I01P0053', 'Visit Date & Time': '02-April-2026',
    'Visiting Service Engineer': 'VICTORY MEDICAL SYSTEMS', 'Call Status': 'Solved - Report Completed',
    'Job Done': 'CHECKED THE UNIT FULLY', 'Service Report': '42v4ReportingP_Images/v2_N1.jpg' },
  { 'UC Number': '24I01P0099', 'Call Status': 'Unsolved' },   // no visit yet
]);
eq('a key is derived from the call and the visit', pmr.rows[0].uid, 'IMP-24I01P0053-20260402000000');
eq('the same file twice derives the SAME key', shapeUpload(def('pm_reports'), [
  { 'UC Number': '24I01P0053', 'Visit Date & Time': '02-April-2026' }]).rows[0].uid, 'IMP-24I01P0053-20260402000000');
eq('a call with NO visit is not made to look attended', [pmr.rows.length, pmr.skipped[0].why], [1, 'no visit date & time']);
eq('the attachment is kept', pmr.rows[0].manual_report, '42v4ReportingP_Images/v2_N1.jpg');
eq('what the engineer wrote is kept', pmr.rows[0].data, { 'Job Done': 'CHECKED THE UNIT FULLY' });

console.log('\n-- consumption, with GRIR / traceability --');
const cons2 = shapeUpload(def('spare_consumption'), [
  { 'UID': 'v2_N1-e2fdf5c5', 'UC Number': '26C23F0028', 'Call Number': 'R16813-EXTEND-XT',
    'Spares Used': 'MP-010|OXYGEN SENSOR', 'QTY': '1.00', 'Consumed Qty': '2',
    'GRIR / Traceability': 'GR-2026-118', 'Visiting Service Engineer': 'FRANKLIN',
    'Visit Date & Time': '02-July-2026', 'Part Code': '#VALUE!' },
  { 'Part Code': '#VALUE!', 'PM DCCR': '2', 'Duplicate?': 'No' },   // a filler row
]);
eq('the real row loads, the filler row does not', cons2.rows.length, 1);
eq('traceability is carried', cons2.rows[0].grir, 'GR-2026-118');
eq('Consumed Qty is the authoritative quantity', cons2.rows[0].qty, 2);
eq('the export row id becomes the key', cons2.rows[0].source_ref, 'v2_N1-e2fdf5c5');
// On the NULLABLE source_ref_key, not the raw column: NULLs are distinct in a
// unique index, so app-entered lines (which have no source ref) coexist while
// imported lines stay unique — and the index is full, so it can be inferred.
eq('...so a re-run corrects rather than duplicates', def('spare_consumption').conflict, 'source_ref_key');

console.log('\n-- the real ITEM Master (Part Master) --');
const pm2 = shapeUpload(def('parts'), [
  { 'Item Code': 'ACC-0081', 'Item Name': 'REUSABLE PATIENT TUBING',
    'Item Details': 'ACC-0081|REUSABLE PATIENT TUBING', 'Active/Inactive?': 'Inactive',
    'Added On': '09-May-2023 15:13:28', 'Purchase Cost': '15' },
  { 'Item Code': 'EM-600', 'Item Name': 'BUZZER MH1-OR', 'Active/Inactive?': 'Active' },
]);
eq('Item Code is the code', pm2.rows[0].code, 'ACC-0081');
eq('"Inactive" means not active', pm2.rows[0].active, false);
eq('"Active" means active', pm2.rows[1].active, true);
eq('a file with no Item Details builds one', pm2.rows[1].item_detail, 'EM-600|BUZZER MH1-OR');
// Purchase Cost stopped being "kept on the row" when 0148/0149 gave `parts` a
// REAL purchase_cost column. This asserted it was still in `extra`, and had
// been failing quietly ever since — check:uploads is not in CLAUDE.md's
// verification list, which is how it drifted. A check that goes on testing
// where a value USED to land is the fault _status.sql had, one file over.
eq('the cost is a column of its own now', pm2.rows[0].purchase_cost, 15);
eq('...and is not also left on the row', (pm2.rows[0].extra as Record<string, unknown>)['Purchase Cost'], undefined);
// On CODE|Description, not the code: the real register uses YR134500 for two
// different parts (LOUDSPEAKER V2-MT50 and SPEAKER V2-MT75), so the code would
// have merged them — and a unique index on it would have refused the load.
eq('matched on CODE|Description', def('parts').conflictFrom, ['item_detail']);
eq('two parts sharing a code both survive',
   shapeUpload(def('parts'), [
     { 'Item Code': 'YR134500', 'Item Name': 'LOUDSPEAKER V2-MT50', 'Item Details': 'YR134500|LOUDSPEAKER V2-MT50' },
     { 'Item Code': 'YR134500', 'Item Name': 'SPEAKER V2-MT75', 'Item Details': 'YR134500|SPEAKER V2-MT75' },
   ]).rows.length, 2);

console.log('\n-- a machine is model + serial, not serial alone --');
const prod = shapeUpload(def('products'), [
  { 'Item Name': 'VEGA', 'Item Serial Number': '219', 'Party Name': 'A' },
  { 'Item Name': 'ORION-G', 'Item Serial Number': '219', 'Party Name': 'B' },
  { 'Item Name': 'VEGA', 'Item Serial Number': '219', 'Party Name': 'C' },
]);
eq('the same serial on two models is two machines', prod.rows.length, 2);
eq('the same model+serial twice is one', prod.rows.filter((x) => x.item_name === 'VEGA').length, 1);
eq('...and the last one wins', prod.rows.find((x) => x.item_name === 'VEGA')?.party_name, 'C');

console.log('\n-- a heading the file CARRIES, left empty, clears its column --');
{
  // REPORTED 2026-09-14 with the source master attached: ORION-G 2410 showed
  // contract MC5521. Two machines share serial 2410 — a CPX CARE
  // (PRD-007-W-220-G) and an ORION-G (PRD-009) — and MC5521 is the CPX CARE's.
  // The user corrected the master at source; re-uploading it changed NOTHING,
  // because every contract cell on the ORION-G row is blank and a blank was
  // never written. Proved against Postgres before it was fixed: the upsert left
  // MC5521 exactly where it was.
  //
  // The fault was that TWO CASES WERE INDISTINGUISHABLE downstream and they
  // mean opposite things — a heading the file does not carry (leave it alone)
  // and a heading it carries with an empty cell (empty it). Both produced a
  // payload with no such key, so a correction could only ever ADD a value and
  // never REMOVE one.
  //
  // These are the two REAL rows, headings and values verbatim.
  const CPX = {
    'Item Code': 'PRD-007-W-220-G', 'Item Name': 'CPX CARE', 'Item Serial Number': '2410',
    'Warranty Number': 'SA7147', 'Warranty End Date': '03-September-2023', 'Warranty Status': 'INACTIVE',
    'Contract Number': 'MC5521', 'Contract End Date': '31-October-2026',
    'Contract Type': 'CMC', 'Contract Status': 'ACTIVE',
  };
  const ORION = {
    'Item Code': 'PRD-009', 'Item Name': 'ORION-G', 'Item Serial Number': '2410',
    'Warranty Number': 'SA9612', 'Warranty End Date': '03-July-2027', 'Warranty Status': 'ACTIVE',
    'Contract Number': '', 'Contract End Date': '', 'Contract Type': '', 'Contract Status': 'INACTIVE',
  };
  const out = shapeUpload(def('products'), [CPX, ORION]);
  eq('the shared serial is still TWO machines', out.rows.length, 2);
  const cpx = out.rows.find((r) => r.item_name === 'CPX CARE') as Record<string, unknown>;
  const org = out.rows.find((r) => r.item_name === 'ORION-G') as Record<string, unknown>;
  // THE ONE THAT WAS BROKEN: an empty contract is now SENT as empty, so the
  // upsert clears what is there instead of leaving it.
  eq('the empty contract is sent as empty, not omitted',
    ['contract_number', 'contract_type', 'contract_end'].map((k) => k in org), [true, true, true]);
  eq('...and its values are the empty ones',
    [org.contract_number, org.contract_type, org.contract_end], ['', '', null]);
  // ...WITHOUT TOUCHING THE MACHINE IT BELONGS TO.
  eq('the CPX CARE keeps its own contract', [cpx.contract_number, cpx.contract_type], ['MC5521', 'CMC']);
  // ...and the warranty that IS on the row is untouched either way.
  eq('each keeps its own warranty', [org.warranty_number, cpx.warranty_number], ['SA9612', 'SA7147']);

  // THE SAFETY PROPERTY, and the whole reason this is opt-in per register: a
  // heading the file does NOT carry must still leave its column ALONE. A
  // partial file must not wipe what it does not talk about.
  const partial = shapeUpload(def('products'),
    [{ 'Item Name': 'ORION-G', 'Item Serial Number': '2410', 'Warranty Number': 'SA9612' }])
    .rows[0] as Record<string, unknown>;
  eq('a heading the file does not carry leaves the column alone',
    Object.keys(partial).filter((k) => k.startsWith('contract')), []);

  // A STAMPED COLUMN IS NEVER BLANKED — the register is the authority on it.
  // Field Calls stamp call_type and are NOT a blanks-clear register, so this
  // checks the guard rather than the flag.
  eq('a register without the flag is unchanged',
    'contract_number' in (shapeUpload(def('parties'), [{ 'Party Name': 'X', 'City': '' }]).rows[0] ?? {}), false);
  // The three cover registers below opted in 2026-12-10 (the user: "For
  // existing record - replace it.. whole row"); Sale and Contract replace the
  // whole row through their own shaper, which sends every column.
  eq('...and only the registers that opted in carry it',
    UPLOADS.filter((u) => u.blanksClear).map((u) => u.key).sort(),
    ['installation_warranty', 'ownership_transfers', 'product_additional_entries', 'products']);
  eq('a re-uploaded transfer with an empty Transfer Date empties it, and its time',
    (({ transfer_date, transfer_at, remarks }) => ({ transfer_date, transfer_at, remarks }))(
      shapeUpload(def('ownership_transfers'), [{ 'Item Serial Number': 'S1', 'Party Name (TO)': 'H', 'OT Number': 'OT1',
        'Transfer Date': '', 'Remarks': '' }]).rows[0] as Record<string, unknown>),
    { transfer_date: null, transfer_at: null, remarks: '' });
  eq('...but a heading the transfer file does not carry is left alone',
    'reason' in (shapeUpload(def('ownership_transfers'), [{ 'Item Serial Number': 'S1', 'Party Name (TO)': 'H', 'OT Number': 'OT1' }]).rows[0] ?? {}),
    false);

  // EVERY HEADING OF THE TWO APPSHEET EXPORTS A COLUMN (0530, 0531, the user,
  // 2026-12-10: "I want all these fields retained as Columns"). The headings
  // are the real exports', in their order -- "Item Details" twice in the
  // installation one -- with made-up values, so nothing is left in `extra`.
  const fromHeadings = (line: string, values: Record<string, string>) => {
    const hs = parseCSV(line + '\n' + line.split(',').map(() => 'x').join(','))[0];
    return { ...Object.fromEntries(Object.keys(hs).map((h) => [h, 'x'])), ...values };
  };
  const OT = 'Priority,Item Details Long,Item Details,OT Number,Transfer Date,Party Name (FROM),Product Details,Item Code,Item Name,Item Serial Number,Party Name (TO),Sold Through,SA Number,Warranty Start Date,Warranty Period (in Years),Warranty End Date,PM Visits,Warranty Period (in Months),Remarks,File Upload,Added By,StartDate(SA),Period(SA),EndDate(SA),Check1,Check2,STATE,CITY,ENGINEER,Add Call,INST Call';
  const ot = shapeUpload(def('ownership_transfers'), [fromHeadings(OT, {
    'Priority': '7', 'Transfer Date': '10/07/2022 18:53:16', 'Warranty Start Date': '01-July-2022',
    'Warranty Period (in Years)': '1', 'Warranty End Date': '30-June-2023', 'PM Visits': '2',
    'Warranty Period (in Months)': '12', 'StartDate(SA)': '05-April-2021', 'Period(SA)': '#N/A',
    'EndDate(SA)': '04-April-2022', 'Sold Through': 'DEALER X' })]).rows[0] as Record<string, unknown>;
  // An unreadable number is not lost: it is kept in extra as written.
  eq('every Ownership Transfer heading has a column: only an unreadable number is left in extra',
    ot.extra ?? {}, { 'Period(SA)': '#N/A' });
  eq('...the item name AND the product details both kept', [typeof ot.item_name, typeof ot.product_details], ['string', 'string']);
  eq('...the export\'s start and months are the transfer\'s warranty (as AppSheet), and recorded as written too',
    [ot.warranty_start, ot.warranty_months, ot.export_warranty_start, ot.export_warranty_end, ot.export_warranty_months],
    ['2022-07-01', 12, '2022-07-01', '2023-06-30', 12]);
  const noMonths = shapeUpload(def('ownership_transfers'), [fromHeadings(OT, {
    'Transfer Date': '10/07/2022 18:53:16', 'Warranty Start Date': '01-July-2022', 'Warranty Period (in Months)': '' })]).rows[0] as Record<string, unknown>;
  eq('...a start with no months is sent with none (the database then carries the sale\'s), the start kept as written',
    [noMonths.warranty_start, noMonths.warranty_months, noMonths.export_warranty_start], [null, null, '2022-07-01']);
  eq('...Sold Through apart from the worked-out sold_through; #N/A is no number; Priority kept',
    [ot.export_sold_through, 'sold_through' in ot, ot.sa_start_date, ot.sa_period_years, ot.priority],
    ['DEALER X', false, '2021-04-05', null, 7]);
  const INST = 'Item Details,UC Number,Call Number,Timestamp,Complaint Date,Party Name (FROM),City,State,Item Name,Item Serial Number,Item Status,SA Number,Warranty Start Date (Old),Warranty End Date (Old),Call Type,Standard Complaint,Complaint Reported,Call Allocated To,Call Solved Date,Visit Entry Date,Warranty Start Date?,Warranty Start Date,Warranty Period (in Years),Warranty End Date,PM VISITS,Item Details,Item Code,Product Details,Sold Through,Call Status,Report,Report Available?';
  const inst = shapeUpload(def('installation_warranty'), [fromHeadings(INST, {
    'Item Details': 'FIRST', 'Item Details [2]': 'SECOND', 'Timestamp': '10-Jul-2022 13:23:16',
    'Complaint Date': '01-July-2022', 'Warranty Start Date (Old)': '05-April-2021', 'Warranty End Date (Old)': '04-April-2022',
    'Call Solved Date': '09-July-2022', 'Visit Entry Date': '10-Jul-2022 13:23',
    'Warranty Start Date?': 'Installation Call Solved Date', 'Warranty Start Date': '09-July-2022',
    'Warranty Period (in Years)': '2', 'Warranty End Date': '08-July-2024', 'PM VISITS': '4' })]).rows[0] as Record<string, unknown>;
  eq('every Old Installation Details heading has a column: nothing left in extra', inst.extra ?? {}, {});
  eq('...both "Item Details" kept, the choice and the three warranty dates each in their own column',
    [inst.item_details, inst.item_details_2, inst.warranty_choice, inst.old_warranty_start, inst.export_warranty_start,
     inst.export_warranty_end, inst.export_warranty_years, inst.pm_visits, 'warranty_start' in inst],
    ['FIRST', 'SECOND', 'Installation Call Solved Date', '2021-04-05', '2022-07-09', '2024-07-08', 2, 4, false]);
}

console.log('\n-- the Product Database keeps every column of its export --');
// A REAL ROW of the user's own v2_ProdMaster sample, headings and values
// verbatim (2026-09-14). The ask was "Product Database has to retain all
// Columns", so the test that matters is the one that reads the file as sent.
const V2: Record<string, string> = {
  'Item Details Long': 'KA006500|OSIRIS - 2|4523', 'Item Details': 'OSIRIS - 2|4523',
  'Party Name': 'GVK EMERGENCY MANAGEMENT AND RESEARCH INSTITUTE-13741', 'Sold Through': '',
  'State': 'GUJARAT', 'City': 'AHMEDABAD', 'Address': 'NARODA KATHWADA ROAD,,NARODA,',
  'Item Code': 'KA006500', 'Item Name': 'OSIRIS - 2', 'Item Serial Number': '4523',
  'PO No.': '011/1112', 'PO Date': '22 Apr 11',
  'Warranty Number': 'SA5481', 'Warranty Start Date': '22 Apr 11', 'Warranty End Date': '21 Apr 14',
  'Warranty Status': 'INACTIVE',
  'Contract Number': 'MC1533', 'Contract Start Date': '20 Mar 18', 'Contract End Date': '19 Mar 19',
  'Contract Type': 'AMC', 'Contract Status': 'INACTIVE',
  'PM Visits': '3', 'Other Details': '', 'Service Engineer': 'DHRUV PATEL', 'Item Status': 'OGP',
  'ProdFinal': '4523', 'Installation Completed?': 'Yes',
  'INST Call': 'To Check', 'INST Date': 'To Check', 'INST Call Status': 'To Check',
  'Report': 'To Check', 'Associated Accessory': 'To Link',
};
const v2 = shapeUpload(def('products'), [V2]);
const v2r = v2.rows[0] as Record<string, unknown>;
eq('the sample has the 32 columns the ask named', Object.keys(V2).length, 32);
// THE HEADLINE. Not "most of them" — no heading in that file is left over.
eq('...and not one heading is unclaimed', v2.unmatched, []);
eq('the code that reaches the product line', v2r.item_code, 'KA006500');
eq('where the machine is', [v2r.state, v2r.city, v2r.address],
   ['GUJARAT', 'AHMEDABAD', 'NARODA KATHWADA ROAD,,NARODA,']);
eq('what bought it', [v2r.po_no, v2r.po_date], ['011/1112', '2011-04-22']);
// COUNTED, so it is a number and not the text '3'.
eq('PM visits is a count', v2r.pm_visits, 3);
// THE EXPORT'S OWN WORDS, kept apart from the state computed from the dates.
eq("the file's own cover statuses, under their own names",
   [v2r.warranty_status_keyed, v2r.contract_status_keyed], ['INACTIVE', 'INACTIVE']);
// ...AND NOT BORROWED AS THE MACHINE'S STATUS. Before 0194 `item_status` fell
// back to them; the machine's own status is OGP, a different vocabulary.
eq('...and the machine keeps its own status', v2r.item_status, 'OGP');
// The fallback only ever fired on a file with NO `Item Status`, so that is the
// file that proves it gone. It used to file the WARRANTY's INACTIVE as the
// machine's status; now the machine simply has none, which is the truth.
{
  const noStatus = { ...V2 } as Record<string, string>;
  delete noStatus['Item Status'];
  const r = shapeUpload(def('products'), [noStatus]).rows[0] as Record<string, unknown>;
  eq('a file with no Item Status does not borrow the warranty\u2019s', r.item_status, undefined);
  eq('...while the warranty\u2019s own column still has it', r.warranty_status_keyed, 'INACTIVE');
}
eq('the installation fields', [v2r.installation_completed, v2r.inst_call, v2r.inst_call_status],
   ['Yes', 'To Check', 'To Check']);
eq('what it is fitted to', v2r.associated_accessory, 'To Link');
eq('and the two detail strings', [v2r.item_details_long, v2r.item_details],
   ['KA006500|OSIRIS - 2|4523', 'OSIRIS - 2|4523']);
// THE ROW THIS FILE MAKES ITS OWN CASE FOR. `INST Date` says "To Check" —
// which is not a date, so the column stays empty. It is NOT dropped: the raw
// word is kept, because an unreadable cell is the one somebody most needs to
// see. It had been safe in `extra` while the heading was unmapped, and giving
// it a typed column is exactly what would have lost it.
eq('an unreadable date leaves the column empty', v2r.inst_date, undefined);
eq('...and is kept verbatim rather than dropped',
   (v2r.extra as Record<string, unknown>)['INST Date'], 'To Check');
// A blank is still nothing — it does not become an `extra` entry either.
eq('a blank cell stays nothing', 'Sold Through' in (v2r.extra as Record<string, unknown>), false);

console.log('\n-- the spare request register: two files, joined by the OR number --');
const sr = shapeUpload(def('spare_requests'), [
  { 'UID': 'S1-30793a25', 'OR NO': 'OR43016', 'Req Type': 'Call Based', 'ENGINEER NAME': 'MEGHANATH',
    'UC Number': '26A02F0001', 'Product Serial Number': '0752', 'Spare (1)': 'MP-010|SENSOR', 'Qty (1)': '1' },
]);
// The OR number is the conflict target, and `uid` is deliberately absent: rows
// loaded earlier carry the sheet's row id there, and writing over it collided
// with the or_no unique index and stopped the file at row 1. 0085 fills it in.
eq('the request is keyed on the OR number', [sr.rows[0].or_no, def('spare_requests').conflict], ['OR43016', 'or_no']);
eq('...and no uid is sent, so the database keeps the one it has', sr.rows[0].uid, undefined);
eq('...and the sheet row id is kept, not lost', (sr.rows[0].extra as Record<string, unknown>)['UID'], 'S1-30793a25');
eq('the wide Spare (n) columns ride along', (sr.rows[0].extra as Record<string, unknown>)['Spare (1)'], 'MP-010|SENSOR');
// A REQUEST WITH NO ENGINEER IS HELD BACK (the user, 2026-10-08: "Yes, block
// uploads with empty engineer"). One loaded blank booked its dispatch to
// nobody's hand stock (D-158).
const srBlank = shapeUpload(def('spare_requests'), [
  { 'OR NO': 'OR90001', 'Req Type': 'Call Based', 'ENGINEER NAME': '' },
  { 'OR NO': 'OR90002', 'Req Type': 'Call Based', 'ENGINEER NAME': '  ' },
  { 'OR NO': 'OR90003', 'Req Type': 'Call Based', 'ENGINEER NAME': 'MEGHANATH' },
]);
eq('a request row with no engineer is held back, named', srBlank.skipped.map((x) => x.why), ['no engineer', 'no engineer']);
eq('...and the one naming an engineer still loads', srBlank.rows.map((r) => r.or_no), ['OR90003']);

const srl = shapeUpload(def('spare_request_lines'), [
  { 'Spare Request No|Part Number': 'OR42608|MWP-026', 'OR NO': 'OR42608', 'Spare': 'MWP-026|COMPRESSOR',
    'Requested Qty': '1', 'Qty': '9', 'RMApproval': 'Approved', 'RMApproval Date': '03-December-2025',
    'ADMIN Approval': 'Cleared for Stores Processing', 'ADMIN Approval Date': '04-December-2025',
    'NSM Approval': 'Cleared for Stores Processing', 'Stores Status': 'Dispatched',
    'SO NO': 'SO17517', 'SO Date': '08-January-2026', 'Dispatched Qty': '1', 'POD': 'not available' },
]);
eq('the line points at its request by OR number', [srl.rows[0].line_uid, srl.rows[0].request_uid], ['OR42608|MWP-026', 'OR42608']);
// The parents are made BEFORE the write, in statements of their own. A trigger's
// insert is invisible to the command inserting the line, so the row-level check
// refused row 1 and with it the whole file.
eq('...and the register prepares those parents itself', def('spare_request_lines').prepare, 'spare-line-parents');
// Four DROPPED lines ask for no quantity, and the database refuses a line below
// 1 — so those four failed all 8,571. Held back by name instead.
const srl0 = shapeUpload(def('spare_request_lines'), [
  { 'Spare Request No|Part Number': 'OR43100|KB030100', 'OR NO': 'OR43100',
    'Spare': 'KB030100|HEPA FILTER', 'Requested Qty': '0', 'Status': 'Dropped' },
]);
eq('a line that asks for nothing is held back, not sent', [srl0.rows.length, srl0.skipped.length], [0, 1]);
eq('"ADMIN Approval" is the COMMERCIAL stage the flow reads', srl.rows[0].commercial_approval, 'Cleared for Stores Processing');
eq('...with its date', String(srl.rows[0].commercial_at).slice(0, 10), '2025-12-04');
eq('Requested Qty wins over the raw Qty column', srl.rows[0].qty, 1);
eq('the stock-out number and date land', [srl.rows[0].stock_out_no, String(srl.rows[0].dispatched_at).slice(0, 10)], ['SO17517', '2026-01-08']);
eq('the rest is kept', (srl.rows[0].extra as Record<string, unknown>)['POD'], 'not available');

console.log('\n-- a return of nothing is not a return --');
const mr = shapeUpload(def('material_returns'), [
  { 'Item Details': 'KY632200|SENSOR', 'Good Qty': '1', 'Defective Qty': '0' },
  { 'Item Details': 'KY632200|SENSOR', 'Good Qty': '0', 'Defective Qty': '0' },
]);
eq('the real return loads', mr.rows.length, 1);
eq('the empty one is held back by name', mr.skipped[0].why, 'nothing returned — good and defective are both zero');

console.log('\n-- a transfer to the same engineer is not a transfer --');
const st = shapeUpload(def('stock_transfers'), [
  { 'Stock Transfer Number': 'ST387', 'From': 'PRATIK', 'To': 'SAIKIRAN' },
  { 'Stock Transfer Number': 'ST999', 'From': 'eBizWiz Admin', 'To': 'eBizWiz Admin' },
]);
eq('the real transfer loads', st.rows.length, 1);
eq('the self-transfer is held back by name', st.skipped[0].why, 'from and to are the same engineer (eBizWiz Admin)');

console.log('\n-- ownership transfer: FROM and TO must not be confused --');
const ot2 = shapeUpload(def('ownership_transfers'), [{
  'Item Serial Number': '2354', 'Party Name (FROM)': 'HOSP ONE', 'Party Name (TO)': 'HOSP TWO',
  'OT Number': 'OT-118', 'Product Details': 'ORION-G', 'File Upload': 'https://drive/x',
  'SA Number': 'SA9765', 'ENGINEER': 'A Kumar',
}]);
eq('the TO party is the destination', ot2.rows[0].to_party, 'HOSP TWO');
eq('the FROM party is the origin', ot2.rows[0].from_party, 'HOSP ONE');
eq('serial and machine read', [ot2.rows[0].serial_number, ot2.rows[0].item_name], ['2354', 'ORION-G']);
eq('the OT number is the reference', ot2.rows[0].reference_no, 'OT-118');
eq('the upload is the document', ot2.rows[0].document_url, 'https://drive/x');
eq('the rest has columns of its own (0531)', [ot2.rows[0].sa_number, ot2.rows[0].engineer, ot2.rows[0].extra], ['SA9765', 'A Kumar', {}]);
eq('a row with no destination is held back',
   shapeUpload(def('ownership_transfers'), [{ 'Item Serial Number': 'X' }]).skipped[0].why, 'no party name (to), ot number');

console.log('\n-- the real DCCR export headers --');
const dc = shapeUpload(def('call_reviews'), [{
  'UC Number': '26A02F0001', 'CALL NUMBER': 'CL1',
  'RISK TO PATIENT/ANY CLINICAL IMPACT': 'NO', 'WARRANTY FAILURE (1YR)': 'YES',
  'DATE OF REVIEW 2': '23-Jul-2026', 'DATE OF REVIEW 3': '10-Jan-2026',
  'COMPLAINT GROUPING': 'SCREEN : HANGING ISSUE', 'ROOT CAUSE KEY WORD': 'DAUGHTER BOARD',
  'SPARE / CONSUMABLE / CORRECTION / CALIBRATION': 'SPARE', 'Service Dept Observation': 'seen',
  'Review Status': 'Review Completed', 'ANY POTENTIAL EFFECT': 'NO',
}]);
eq('UC Number is the ucn', dc.rows[0].ucn, '26A02F0001');
eq('a bracketed suffix is not a different column', dc.rows[0].warranty_failure, 'YES');
eq('a slashed name is not a different column', dc.rows[0].risk_to_patient, 'NO');
eq('dd-Mon-yyyy review dates', [dc.rows[0].review2_at, dc.rows[0].review3_at], ['2026-07-23', '2026-01-10']);
eq('the two DCCR master fields land', [dc.rows[0].complaint_grouping, dc.rows[0].root_cause_keyword],
   ['SCREEN : HANGING ISSUE', 'DAUGHTER BOARD']);
eq('spare category from its long header', dc.rows[0].spare_category, 'SPARE');
eq('DERIVED columns are not loaded', [dc.rows[0].review_status, dc.rows[0].any_potential_effect], [undefined, undefined]);

console.log('\n-- every register is coherent --');
UPLOADS.forEach((d) => {
  // A register with its own shaper declares no columns — it owns the job.
  if (!d.shape && !d.cols.some((c) => c.required)) { console.log(`  ✗ ${d.key} has no required column`); fail++; }
  const keys = d.conflictFrom ?? d.conflict?.split(',') ?? [];
  // A value ASKED on the upload screen fills the row too (Call History's year,
  // 0501 -- the one chosen, else afterAsked() derives it from the call date).
  if (!d.shape && d.conflict && !keys.every((k) => d.cols.some((c) => c.to === k) || Object.keys(d.stamp ?? {}).includes(k)
      || (d.asks ?? []).some((a) => a.to === k))) {
    console.log(`  ✗ ${d.key}: conflict key "${d.conflict}" is not derived from anything it fills`); fail++;
  }
});
// 31 since the Field Failure Register (any year) was added. The count is here
// so a register cannot appear or vanish unnoticed.
console.log('\n-- a column the register was told it does not want --');
{
  // Asked for 2026-09-14: Priority is not wanted on these registers. It is the
  // AppSheet sheet's own row ordering, not a fact about the record.
  // Ownership Transfer keeps it as a column since 0531 (the user, 2026-12-10:
  // "I want all these fields retained as Columns").
  eq('product_additional_entries drops Priority', (def('product_additional_entries').ignore ?? []).includes('priority'), true);
  eq('ownership_transfers keeps it as a column',
    shapeUpload(def('ownership_transfers'), [{ 'Serial Number': 'SN-1', 'To Party': 'HOSP', 'OT Number': 'OT-1', 'Priority': '3' }]).rows[0].priority, 3);
  const ot = shapeUpload(def('product_additional_entries'), [{
    'Serial Number': 'SN-1', 'Product Name': 'VENT', 'Priority': '3', 'Keep Me': 'x',
  }]);
  eq('it is reported as dropped on purpose', ot.ignored, ['Priority']);
  eq('...and NOT as unrecognised', ot.unmatched, ['Keep Me']);
  eq('...and it does not reach the row', Object.keys(ot.rows[0].extra as object), ['Keep Me']);
  // The distinction is the point: "we discarded this deliberately" and "nobody
  // has named this yet" are different messages to somebody deciding what to add.
  eq('the two lists do not overlap', ot.ignored.filter((h) => ot.unmatched.includes(h)), []);
}

// 32 since the Product Master (the catalogue of product LINES) joined the
// Product Database (the machines) — the two are different registers and this
// number is what catches one being added without a test beside it.
eq('registers defined', UPLOADS.length, 39);  // + User Master (directory), from the retired Data Import (v0.10.392)

console.log('\n-- the User Master loads on Bulk Uploads (Data Import retired, v0.10.392) --');
{
  const ud = shapeUpload(def('user_directory'), [
    { 'User Name': ' ASHA K ', 'Email ID': 'a@example.com', 'RM': 'RAVI', 'Validity': 'Inactive', 'Employee No': 'E-9' },
    { 'User Name': '', 'Email ID': 'nobody@example.com' },
  ]);
  eq('a row with no name is not a person', ud.rows.length, 1);
  eq('the sheet headings reach their columns', [ud.rows[0].name, ud.rows[0].email, ud.rows[0].reporting_manager], ['ASHA K', 'a@example.com', 'RAVI']);
  eq('Inactive reads as not valid', ud.rows[0].validity, false);
  eq('an unknown heading is kept in extra', ud.rows[0].extra, { 'Employee No': 'E-9' });
  eq('...offers add-only on the name, as it has no natural key', def('user_directory').addOnly?.column, 'name');
  eq('the four cover registers normalise after an upload',
    UPLOADS.filter((u) => u.after === 'normalise-cover').map((u) => u.key).sort(),
    ['contract_entries', 'contract_items', 'sale_entries', 'sale_items']);
}  // + Hand Stock Reconciliation (0468)  // + Call History, calls before RITHI (0429)  // + DCCR Register -- historical, with its calls (0395)  // + Installation Warranty Start (0332)  // + QMS Master List (0265), Technical / Service Notes (0272)

console.log('\n-- the Contract Entry upload maps the tender (0559) --');
{
  const t = shapeUpload(def('contract_entries'), [
    { 'MC Number': 'MC1', 'Party Name': 'RSRM', 'Tender / Scheme': ' tnmsc ', 'Tender Name': 'CV1K' },
    { 'MC Number': 'MC2', 'Party Name': 'STANLEY', 'Scheme': 'KMSCL', 'Tender': 'K-22' },
  ]).rows as Record<string, unknown>[];
  eq('Tender / Scheme and Tender Name reach their columns, the scheme in capitals',
    [t[0].tender_scheme, t[0].tender_name, t[1].tender_scheme, t[1].tender_name], ['TNMSC', 'CV1K', 'KMSCL', 'K-22']);
  eq('...and are not copied into extra', JSON.stringify(t[0].extra ?? {}).includes('Tender'), false);
  const none = shapeUpload(def('contract_entries'), [
    { 'MC Number': 'MC3', 'Party Name': 'X' },
    { 'MC Number': 'MC4', 'Party Name': 'Y', 'Tender / Scheme': '', 'Tender Name': '' },
  ]).rows as Record<string, unknown>[];
  // AN EXPORT WITHOUT THE COLUMNS MUST NOT WIPE A CONTRACT'S TENDER: the keys
  // are absent, so uploadRows sends those rows without the column at all.
  eq('a file without them, or with them blank, sends no tender key',
    none.map((r) => ['tender_scheme' in r, 'tender_name' in r]), [[false, false], [false, false]]);
  eq('...so byColumnSet puts a tender row and a plain row in different batches',
    byColumnSet([...t.slice(0, 1), ...none.slice(0, 1)]).length, 2);
}

console.log('\n-- the Part Master upload fills the HSN code (0309) --');
{
  const r = shapeUpload(def('parts'), [{ 'Item Code': 'HS-9', 'Item Name': 'VALVE', 'HSN Code': '90330000' }]).rows[0] as Record<string, unknown>;
  eq('"HSN Code" lands in hsn_code, not in extra', [r.hsn_code, JSON.stringify(r.extra ?? {}).includes('HSN')], ['90330000', false]);
  const r2 = shapeUpload(def('parts'), [{ 'Item Code': 'HS-9', 'Item Name': 'VALVE', 'HSN/SAC': '84212190' }]).rows[0] as Record<string, unknown>;
  eq('...and so does "HSN/SAC"', r2.hsn_code, '84212190');
}

console.log('\n-- Technical / Service Notes carry their Drive details (0299) --');
{
  const r = shapeUpload(def('service_notes'), [{
    'Title': 'TN-X', 'Product': 'MONNAL T60, MONNAL T75', 'Drive Link': 'https://drive.google.com/file/d/abc/view',
    'Created': '2022-11-19 12:08', 'Last Modified': '2022-11-19 12:05', 'Last Modified By': 'A Person',
  }]).rows[0] as Record<string, unknown>;
  eq('Created -> source_created_at, read LOCAL like every upload', r.source_created_at, toTs('2022-11-19 12:08'));
  eq('Last Modified -> source_modified_at (not swallowed by "Last Modified By")', r.source_modified_at, toTs('2022-11-19 12:05'));
  eq('Last Modified By -> source_modified_by', r.source_modified_by, 'A Person');
  eq('...and the listing\'s yyyy-mm-dd hh:mm is READ, not dropped', typeof r.source_created_at === 'string' && new Date(String(r.source_created_at)).getMinutes(), 8);
  eq('several products are kept as written', r.product, 'MONNAL T60, MONNAL T75');
  eq('created_at / updated_at are NOT written from the file', ['created_at', 'updated_at'].some((k) => k in r), false);
}
// THE TWO ARE NOT THE SAME REGISTER, and the names invite confusing them. One
// is keyed on the MACHINE (model + serial), the other on the product CODE.
{
  const db = UPLOADS.find((u) => u.key === 'products')!;
  const cat = UPLOADS.find((u) => u.key === 'product_master')!;
  eq('the install base is labelled Product Database', db.label, 'Product Database');
  eq('...and is keyed on the machine', db.conflict, 'machine_key');
  eq('the catalogue is labelled Product Master', /^Product Master/.test(cat.label), true);
  eq('...and is keyed on the product CODE, not the name', cat.conflict, 'product_code');
  eq('...and they write different tables', db.table !== cat.table, true);
}

console.log('\n-- call registration requests --');
const cr = shapeUpload(def('call_requests'), [
  { 'ID': 'R15818', 'UNIQUE ID': 'R15818-ORION-G-1099', 'Timestamp': '02-Jan-2026 12:54:54', 'PARTY NAME': 'METRO',
    'Product Serial Number': '2354', 'UC Number': '26A02F0001', 'Reported Problem': 'no power',
    'Something Else': 'kept' },
  { 'PARTY NAME': 'NO KEY' },
]);
eq('the request id is taken from the file', cr.rows[0].reqid, 'R15818');
eq('the keyed row loads, the unkeyed is held back', [cr.rows.length, cr.skipped[0].why], [1, 'no id']);
// unique_key is rebuilt by the database from reqid + product + serial, so
// sending the file's copy would be a lie about what decides the match.
eq('unique_key is not sent — the database builds it', def('call_requests').cols.some((c) => c.to === 'unique_key'), false);
eq('a registered request keeps its UCN', cr.rows[0].ucn, '26A02F0001');
eq('serial and party read', [cr.rows[0].serial_no, cr.rows[0].party_name], ['2354', 'METRO']);
// The file's own UNIQUE ID rides along as provenance — the database rebuilds
// the real one, but what the source called this row is worth keeping.
eq('unknown columns are kept', cr.rows[0].extra,
   { 'UNIQUE ID': 'R15818-ORION-G-1099', 'Something Else': 'kept' });

// The real export keeps cancellations in the UCN column.
const crc = shapeUpload(def('call_requests'), [
  { 'ID': 'R1', 'UCN number': '26A02F0001' },
  { 'ID': 'R2', 'UCN number': 'Request cancel' },
]);
eq('a UCN-shaped value is the UCN', crc.rows[0].ucn, '26A02F0001');
eq('...and a request with a UCN previews as Registered', crc.rows[0].status, 'Registered');
eq('one without a UCN is left for the app to show as Pending', crc.rows[1].status, undefined);
eq('a status the file DOES carry is kept',
   shapeUpload(def('call_requests'), [{ 'ID': 'R3', 'UCN number': '26A02F0003', 'Status': 'Mapped' }]).rows[0].status, 'Mapped');
eq('"Request cancel" is NOT filed as a UCN', crc.rows[1].ucn, undefined);
eq('...but it is kept, not lost', (crc.rows[1].extra as Record<string, unknown>)['UCN number'], 'Request cancel');
eq('E-Mail ID matches Email ID', shapeUpload(def('call_requests'), [{ 'ID': 'R1', 'E-Mail ID': 'a@x.com' }]).rows[0].email, 'a@x.com');
eq('the export\u2019s ID column is the request id', shapeUpload(def('call_requests'), [{ 'ID': 'R15847' }]).rows[0].reqid, 'R15847');

console.log('\n-- historical consumption --');
const hist = shapeUpload(def('spare_consumption_history'), [
  { 'Engineer': 'A Kumar', 'Part': 'WM-1|Valve', 'Qty': '2', 'Source': 'AppSheet 2023', 'Row ID': 'R7', 'Date': '15/03/2023', 'Job Note': 'kept' },
  { 'Engineer': 'A Kumar', 'Part': 'WM-1|Valve', 'Qty': '1' },
]);
// `ref` is required too now: without it a re-run cannot match the row.
eq('the sourced row loads, the unsourced is held back', [hist.rows.length, hist.skipped[0].why], [1, 'no source, ref']);
eq('ref carried for re-run matching', hist.rows[0].ref, 'R7');
eq('unknown columns kept', hist.rows[0].data, { 'Job Note': 'kept' });
eq('upserts on source + ref', def('spare_consumption_history').conflictFrom, ['source', 'ref']);

console.log('\n-- opening stock pools --');
const hso = shapeUpload(def('handstock_opening'), [
  { 'Engineer': 'A Kumar', 'Part': 'WM-1|Valve', 'Stock Level': '5', 'Source': 'WinMax HS', 'As On': '01/06/2022' },
  { 'Engineer': 'A Kumar', 'Part': 'WM-1|Valve', 'Stock Level': '3', 'Source': '22 H2' },
  { 'Engineer': 'A Kumar', 'Part': 'WM-1|Valve', 'Stock Level': '2' },
]);
eq('two labelled pools load, the unlabelled one is held back', hso.rows.length, 2);
eq('the unlabelled row says why', hso.skipped[0].why, 'no source');
eq('pools stay distinct (not deduped together)', hso.rows.map((r) => r.source), ['WinMax HS', '22 H2']);
eq('as-of read day-first', hso.rows[0].as_of, '2022-06-01');

console.log('\n-- ownership transfer --');
// The OT number is half the key since 0184, so every fixture carries one —
// a hand-over without it cannot be corrected on a re-run, only added again.
const ot = shapeUpload(def('ownership_transfers'), [{ 'Serial Number': 'SN-1', 'To Party': 'HOSP TWO', 'Transfer Date': '01/06/2024', 'OT Number': 'OT-900' }]);
eq('from party may be blank (filled in by the database)', ot.rows[0].from_party, undefined);
eq('transfer date day-first', ot.rows[0].transfer_date, '2024-06-01');
// The reason names the header the file should carry.
eq('a row with no destination is held back',
   shapeUpload(def('ownership_transfers'), [{ 'Serial Number': 'SN-1' }]).skipped[0].why, 'no party name (to), ot number');

console.log('\n-- recovered warranty --');
// The PRODUCT is half the key now, so every fixture names one — see 0185. All
// 2,263 rows of the real AdditionalEntryDetails export do.
const ae = shapeUpload(def('product_additional_entries'), [
  { 'Serial No': 'SN-2', 'Product Name': 'ORION-G', 'Warranty Start': '01-Apr-2019',
    'Warranty End': '31-Mar-2021', 'Source': "Customer's invoice" },
]);
eq('dd-Mon-yyyy read', [ae.rows[0].warranty_start, ae.rows[0].warranty_end], ['2019-04-01', '2021-03-31']);
eq('provenance kept', ae.rows[0].source_note, "Customer's invoice");
// On the STORED machine_key, not the raw columns: `on conflict` cannot infer an
// expression index (0077 learned that), and the key is the MODEL AND THE SERIAL
// because serials repeat across models — 298 of them in that one export.
eq('upserts on the machine', def('product_additional_entries').conflict, 'machine_key');
eq('...which is the product AND the serial',
   def('product_additional_entries').conflictFrom, ['item_name', 'serial_number']);

// THE EXPORT'S OWN HEADING. Its absence held back every row of the real file,
// reported as "nothing loadable, every row is missing serial number" — which
// reads as the FILE being at fault.
const aeReal = shapeUpload(def('product_additional_entries'), [
  { 'Product Serial Number': '2', 'Product Name': 'MONNAL T75', 'Party Name': 'CHRISTUDAS HOSPITAL-179',
    'Warranty Start Date': '15-July-2009', 'Warranty End Date': '14-July-2010', 'AE Number': 'AE00002',
    'PM VISITS': '0', 'Already Sold TO': 'CHRISTUDAS' },
]);
eq('"Product Serial Number" is the serial', aeReal.rows[0]?.serial_number, '2');
eq('"Warranty Start Date" is a date', aeReal.rows[0]?.warranty_start, '2009-07-15');
eq('what the export also carries is KEPT, not dropped',
   Object.keys((aeReal.rows[0]?.extra ?? {}) as Record<string, unknown>).sort(),
   ['Already Sold TO', 'PM VISITS']);
// Two machines can share a serial and must stay two rows.
eq('a shared serial is two machines, not one',
   shapeUpload(def('product_additional_entries'), [
     { 'Product Serial Number': '15', 'Product Name': 'ANAVENT' },
     { 'Product Serial Number': '15', 'Product Name': 'ORION' },
   ]).rows.length, 2);
// A row whose machine cannot be identified is held back and named, rather than
// keyed as "|15" and overwriting the next such row.
eq('no product means the machine is unknown, so the row is held back',
   shapeUpload(def('product_additional_entries'), [{ 'Serial No': 'SN-9' }]).skipped[0]?.why,
   'no product name');
eq('grouped in reading order', uploadGroups(UPLOADS).map((g) => g.title),
   ['Calls', 'Visit Reports', 'Spares', 'Quality', 'Masters', 'Cover']);

console.log('\n-- a batch is one shape --');
// PostgREST writes a batch as ONE insert whose column list is the union of the
// objects' keys, and a row missing one of them is sent as NULL — not DEFAULT.
// That is what refused the DCCR file on `complaint_grouping not null default
// ''`, naming "row ~1" whichever row was actually short. Rows of one shape must
// therefore travel together.
{
  const dccr = shapeUpload(def('call_reviews'), [
    { 'UC Number': 'U1', 'Complaint Grouping': 'BATTERY', 'Risk to Patient': 'NO' },
    { 'UC Number': 'U2', 'Complaint Grouping': '', 'Risk to Patient': 'YES' },
    { 'UC Number': 'U3', 'Complaint Grouping': 'FLOW', 'Risk to Patient': 'NO' },
  ]);
  eq('a blank cell still leaves the column to its database default',
    Object.prototype.hasOwnProperty.call(dccr.rows[1], 'complaint_grouping'), false);
  const groups = byColumnSet(dccr.rows);
  eq('so the batch splits by shape', groups.length, 2);
  eq('...the two full rows together', groups[0].length, 2);
  eq('...and the short one on its own', groups[1].length, 1);
  groups.forEach((g, i) => {
    const shapes = new Set(g.map((r) => Object.keys(r).sort().join(',')));
    eq(`group ${i + 1} is a single shape`, shapes.size, 1);
  });
  eq('every row still goes up exactly once', groups.reduce((n, g) => n + g.length, 0), dccr.rows.length);
  eq('one row needs no grouping', byColumnSet([{ a: 1 }]).length, 1);
  eq('and no rows produce no requests', byColumnSet([]).length, 0);
}

console.log('\n-- hand stock belongs to an active engineer --');
// The WinMax export's User Name column holds dealers and customers as well as
// engineers — 252,592 of its 257,130 parts. Both opening-stock registers filter
// against the ACTIVE User Master before writing, and a register that quietly
// lost that step would give every dealer a hand-stock balance again.
['handstock_winmax', 'handstock_opening'].forEach((k) => {
  eq(`${k} filters to active User Master names`, def(k).prepare, 'handstock-engineers');
});

console.log('\n-- the WinMax opening is the GOOD balance only (D-161), a blank Good kept at 0 --');
{
  // The user, 2026-10-12: MP-010 / SUNIL KUMAR.K.V opened at 170, which was
  // its DEFECTIVE balance -- the Good Balance cell was empty.
  const w = shapeUpload(def('handstock_winmax'), [
    { 'User Name': 'SUNIL KUMAR.K.V', 'Item Code': 'MP-010', 'Item Name': 'OXYGEN SENSOR', 'Good Balance': '', 'Defective Balance': '170.00', 'Missing Balance': '8.00' },
    { 'User Name': 'SUNIL KUMAR.K.V', 'Item Code': 'EM-851', 'Item Name': 'ORG-FUSE', 'Good Balance': '5.00', 'Defective Balance': '2.00', 'Missing Balance': '' },
  ]);
  // The user, 2026-10-12: "If the Good Qty is 0 in the WinMax Opening, keep
  // it as 0, dont skip it." The sheet writes that 0 as an empty cell.
  eq('a row with no Good Balance is KEPT, not held back', w.skipped.length, 0);
  eq('the opening is the Good Balance (blank = 0), the defective never added', w.rows.map((r) => r.qty), [0, 5]);
}

console.log('\n-- the Party Master names who looks after the customer (0200) --');
{
  // The supplied export's own headings, in its own order — 25 columns, four of
  // them REPEATED (Tel 1, Tel 2, Fax, Email ID: once for the installation
  // address, once for billing). 4,752 parties, Serviceman filled on 4,677.
  const HEAD = 'Office Name,Party Name,Type,Profile,State,City,Route,Under,Salesman,Serviceman,Address,'
             + 'Inst. Pincode,Tel 1,Tel 2,Fax,Email ID,Billing Address,Pincode,Tel 1,Tel 2,Fax,Email ID,Tax 1,Tax 2,Tax 3';
  const ROW  = 'CHENNAI,APOLLO HOSPITAL,Hospital,Govt,TN,CHENNAI,R1,HO,A SALESMAN,SIVAKUMAR,12 Install St,'
             + '600001,111,222,333,install@x.com,9 Billing Rd,600002,444,555,666,billing@x.com,T1,T2,T3';
  const rows = parseCSV(`${HEAD}\n${ROW}`);

  // A REPEATED HEADING IS KEPT, not dropped. It used to be dropped, so four of
  // this file's twenty-five columns reached no importer at all — not even
  // `extra` — on a file whose whole point is that every field is retained.
  eq('the FIRST of a repeated heading is the plain one', rows[0]['Email ID'], 'install@x.com');
  eq('...and the second arrives under a suffixed name', rows[0]['Email ID [2]'], 'billing@x.com');
  eq('every repeated heading, not just the first pair',
     [rows[0]['Tel 1 [2]'], rows[0]['Tel 2 [2]'], rows[0]['Fax [2]']], ['444', '555', '666']);
  // SQUARE brackets, and it is load-bearing. `loose()` strips a PARENTHESISED
  // suffix, so "Tel 1 (2)" loosens back to "tel 1" and the billing alias would
  // bind to the INSTALLATION column — silently, and only on files that repeat.
  eq('the second column can be NAMED without binding to the first',
     [findHeaderFor(Object.keys(rows[0]), ['tel 1 [2]']), findHeaderFor(Object.keys(rows[0]), ['tel 1'])],
     ['Tel 1 [2]', 'Tel 1']);
  eq('nothing is lost: 25 columns in, 25 keys out', Object.keys(rows[0]).length, 25);

  const shaped = shapeUpload(def('parties'), rows);
  const r = shaped.rows[0] as Record<string, unknown>;
  eq('Serviceman lands in a COLUMN, not the blob', r.service_engineer, 'SIVAKUMAR');
  eq('the Salesman is never mistaken for it', JSON.stringify(r).includes('A SALESMAN') && r.service_engineer === 'SIVAKUMAR', true);
  // `Address` is where the machine is; `Billing Address` is not, and a call
  // sends somebody to the first of those.
  eq('the INSTALLATION address wins over the billing address', r.address, '12 Install St');
  eq('Type wins over Profile for the classification', r.party_type, 'Hospital');
  const extra = (r.extra ?? {}) as Record<string, unknown>;
  // THE COLUMNS ARE CLEANED UP (0201): two contact blocks, NAMED, not numbered.
  eq('the installation contact block lands in columns',
     [r.pincode, r.phone, r.phone_2, r.fax, r.email],
     ['600001', '111', '222', '333', 'install@x.com']);
  eq('...and the billing block beside it, out of the REPEATED headings',
     [r.billing_address, r.billing_phone, r.billing_phone_2, r.billing_fax, r.billing_email],
     ['9 Billing Rd', '444', '555', '666', 'billing@x.com']);
  // THE BILLING PINCODE IS THE DATABASE'S, and deliberately not the importer's.
  // This file names the installation pincode (`Inst. Pincode`) and leaves the
  // billing one BARE (`Pincode`), so an alias here would race the installation
  // column for the same heading — it did, and the installation pincode came out
  // holding the billing value. The pair is only ambiguous in isolation: 0201
  // takes the bare one as billing precisely when an `Inst. Pincode` sits beside
  // it, which is a question the row can answer and a heading cannot.
  eq('the installation pincode is NOT taken by the bare heading', r.pincode, '600001');
  eq('...and the bare one is left on the row for the database to place',
     [r.billing_pincode, extra['Pincode']], [undefined, '600002']);
  eq('Profile is its own column, no longer swallowed by Type', [r.party_type, r.profile], ['Hospital', 'Govt']);
  eq('the territory is kept too', r.route, 'R1');
  eq('what has no column is still kept on the row',
     [extra['Office Name'], extra['Salesman'], extra['Under'], extra['Tax 1']],
     ['CHENNAI', 'A SALESMAN', 'HO', 'T1']);
}

console.log('\n-- who a new call is allotted to: the machine wins, the party answers --');
{
  // The user's precedence, settled before any of it was built (2026-09-15).
  // Party Master is a FALLBACK, so this widens where an engineer can be found
  // and changes no call that already found one.
  const machine = { 'Item Serial Number': '2410', 'Item Name': 'ORION-G', 'Service Engineer': 'MAYANK GUPTA' };
  eq('the machine has one: the machine wins',
     productToCallPrefill(machine, 'SIVAKUMAR').allocatedTo, 'MAYANK GUPTA');
  eq('the machine has none: the party answers',
     productToCallPrefill({ ...machine, 'Service Engineer': '' }, 'SIVAKUMAR').allocatedTo, 'SIVAKUMAR');
  eq('...and whitespace is not an engineer',
     productToCallPrefill({ ...machine, 'Service Engineer': '   ' }, 'SIVAKUMAR').allocatedTo, 'SIVAKUMAR');
  eq('neither has one: the box is left empty for a person',
     productToCallPrefill({ ...machine, 'Service Engineer': '' }, '').allocatedTo, '');
  // THE INSTALLATION CASE. The customer may have no machine here at all, so the
  // machine can never answer and the Party Master is the only thing that can.
  eq('a party with no machine still names an engineer',
     partyToCallPrefill({ partyName: 'APOLLO HOSPITAL', serviceEngineer: 'SIVAKUMAR' }),
     { partyName: 'APOLLO HOSPITAL', allocatedTo: 'SIVAKUMAR' });
  eq('...and a party nobody looks after writes no name over the form',
     partyToCallPrefill({ partyName: 'APOLLO HOSPITAL' }).allocatedTo, '');
}

{
  // -------------------------------------------------------------------------
  // THE VISIT BEHIND A BULK-LOADED SPARE (0214). The consumption upload files
  // the visit from the FILE's own Visit Date & Time before writing the spares,
  // because otherwise the database refuses row 1 and nothing loads at all.
  // What must hold: nothing is invented, one visit per UCN rather than per
  // line, and a call the file cannot date is held back BY NAME with the rest of
  // the file still going in.
  // -------------------------------------------------------------------------
  console.log('\n-- a bulk-loaded spare gets the visit its file describes --');

  const row = (ucn: string, created_at: string, data: Record<string, unknown> = {}) =>
    ({ ucn, created_at, data, call_number: 'C1', engineer: 'ENG A', engineer_email: 'a@x.com' });

  {
    const p = planConsumptionVisits([row('U-1', '2026-03-04T10:00:00+05:30')], new Set());
    eq('a call with no visit gets one from the file', p.visits.length, 1);
    eq('...keyed by REPORT_COLS\' own convention, so Visit Reports dedupes onto it',
       p.visits[0].uid, 'IMP-U-1-20260304100000');
    eq('...the visit date is the file\'s', p.visits[0].visit_at, '2026-03-04T10:00:00+05:30');
    eq('...and with no Visit Entry Date in the file, the entry IS the visit',
       p.visits[0].updated_at, '2026-03-04T10:00:00+05:30');
    eq('...no call_status is sent, so open_state decides', 'call_status' in p.visits[0], false);
    eq('...nothing is held back', p.holdBack.size, 0);
  }
  {
    const p = planConsumptionVisits(
      [row('U-1', '2026-03-04T10:00:00+05:30', { 'Visit Entry Date': '05/03/2026', 'Call Status': 'Solved' })],
      new Set());
    eq('the file\'s Visit Entry Date becomes the ENTRY date, read day-first',
       String(p.visits[0].updated_at).slice(0, 10), '2026-03-05');
    eq('...and its Call Status is carried, not guessed', p.visits[0].call_status, 'Solved');
  }
  {
    // The heading is whatever somebody typed. Same squash as `imported_ts` in
    // 0215, so the two halves of this feature agree on what the column is.
    const p = planConsumptionVisits(
      [row('U-1', '2026-03-04T10:00:00+05:30', { 'VISIT_ENTRY_DATE': '05/03/2026' })], new Set());
    eq('the heading is matched with case and punctuation squashed',
       String(p.visits[0].updated_at).slice(0, 10), '2026-03-05');
  }
  {
    // THE ONE THAT MATTERS: a visit is ONE event. Three parts fitted on it must
    // not become three visits, or the call's status comes from whichever was
    // written last.
    const p = planConsumptionVisits([
      row('U-1', '2026-03-04T10:00:00+05:30'),
      row('U-1', '2026-03-04T10:00:00+05:30'),
      row('U-1', '2026-03-04T10:00:00+05:30'),
    ], new Set());
    eq('three spares on one visit file ONE visit', p.visits.length, 1);
  }
  {
    // AND WHICH ROW'S DATE WINS IS FIXED: the FIRST dated row in file order.
    // The Map dedupes by UCN whatever the guard says, so this is the only thing
    // that pins it -- without it the last row would win instead, and a file
    // whose rows disagree would file a different visit on a re-run.
    const p = planConsumptionVisits([
      row('U-1', '2026-03-04T10:00:00+05:30'),
      row('U-1', '2026-03-09T18:00:00+05:30'),
    ], new Set());
    eq('the FIRST dated row decides the visit, so a re-run is stable',
       p.visits[0].visit_at, '2026-03-04T10:00:00+05:30');
  }
  {
    const p = planConsumptionVisits([row('U-1', '2026-03-04T10:00:00+05:30')], new Set(['U-1']));
    eq('a call that already has a visit is left alone', p.visits.length, 0);
    eq('...and its rows still load', p.holdBack.size, 0);
  }
  {
    // NOTHING IS INVENTED. No visit and no date is the one case with nothing
    // truthful to record, so those rows are named and the rest still go in.
    const rows = [row('U-1', '2026-03-04T10:00:00+05:30'), row('U-9', ''), row('U-9', '')];
    const p = planConsumptionVisits(rows, new Set());
    eq('a call the file cannot date gets NO invented visit',
       p.visits.map((v) => v.ucn), ['U-1']);
    eq('...its rows are held back by name', [...p.holdBack], ['U-9']);
    eq('...and the rest of the file still loads', p.visits.length, 1);
    eq('...the note says both halves',
       /1 visit filed/.test(p.note) && /2 rows held back/.test(p.note) && /U-9/.test(p.note), true);
  }
  {
    // A row with a date and a row without, on the SAME call: the call can be
    // dated, so nothing is held back.
    const p = planConsumptionVisits([row('U-1', ''), row('U-1', '2026-03-04T10:00:00+05:30')], new Set());
    eq('one dated row is enough to file the call\'s visit', p.visits.length, 1);
    eq('...so the undated sibling is NOT held back', p.holdBack.size, 0);
  }
  {
    const p = planConsumptionVisits([], new Set());
    eq('an empty batch files nothing and says nothing', [p.visits.length, p.note], [0, '']);
  }
  {
    // The register must actually ASK for this, or the planner is dead code.
    const def = UPLOADS.find((d) => d.key === 'spare_consumption');
    eq('the Consumption register runs the step', def?.prepare, 'consumption-visits');
  }
  {
    // TIED TO THE OTHER PATH, not merely equal to a literal today. The Visit
    // Reports upload DERIVES the same uid from UCN + visit date, so loading the
    // same data either way must land on ONE visit. Drift here does not error --
    // it quietly makes a second visit of the same call on the same day, and the
    // call's status then comes from whichever was written last.
    const derive = UPLOADS.find((d) => d.key === 'field_reports')
      ?.cols.find((c) => c.to === 'uid')?.derive;
    eq('the Visit Reports upload still derives a uid', typeof derive, 'function');
    const shaped = { ucn: 'U-1', visit_at: '2026-03-04T10:00:00+05:30' };
    const viaReports = derive ? String(derive(shaped, 0)) : '';
    const viaSpares = String(planConsumptionVisits(
      [row('U-1', '2026-03-04T10:00:00+05:30')], new Set()).visits[0].uid);
    eq('...and both paths build the SAME visit uid', viaSpares, viaReports);
  }
}

// OLD REVIEWS LOAD AS IMPORTED (0269, the user: "no new FFRs"). The database
// keeps an imported row's reviewer and dates and raises no report for it; this
// is the half that proves the upload actually says so on every row.
{
  const def = UPLOADS.find((d) => d.key === 'call_reviews')!;
  const res = shapeUpload(def, [{ 'UC Number': 'U1', 'Risk to Patient': 'NO', 'Warranty Failure': 'NO',
    'Frequent Failure': 'NO', 'Review 2 By': 'Old Person', 'Date of Review 2': '05-03-2024' }]);
  const row = (res.rows ?? [])[0] ?? {};
  eq('a DCCR upload row is marked imported', row.imported, true);
  eq('...keeps the file\u2019s reviewer', row.review2_by, 'Old Person');
  eq('...and reads the date day-first', row.review2_at, '2024-03-05');
}

// THE PM-TO-DO SHEET'S OWN HEADINGS (2026-10-05: "When i upload this list to
// PM Bulk Upload, the Serial nos are not imported.. it is blank"). Its serial
// is "Product Serial Number" and its engineer "Call Allocated To"; neither was
// a recognised name, so both landed in `extra` and the call had no serial.
{
  const [row] = shapePmRows([{ 'Party Name': 'P', 'Product Name': 'MONNAL T75', 'Product Serial Number': '11414',
    'Call Allocated To': 'VICTORY MEDICAL SYSTEMS', 'Complaint Reported': 'SCHEDULED PM VISIT 2 / 15' }],
    '2026-10', '2026-10-01T00:30:00', 5);
  eq('a PM sheet\u2019s Product Serial Number is the serial', row.serial, '11414');
  eq('...Call Allocated To is the engineer', row.allocated_to, 'VICTORY MEDICAL SYSTEMS');
  eq('...Complaint Reported is the reported problem', row.complaint_reported, 'SCHEDULED PM VISIT 2 / 15');
}
// A PM CALL'S COMPLAINT AND BREAKDOWN DATES ARE ITS REGISTRATION DATE (2026-10-05),
// whatever the sheet says.
{
  const [row] = shapePmRows([{ 'Party Name': 'P', 'Product Serial Number': '1', 'Complaint Date': '01-Sep-2026',
    'Breakdown Date': '03-Oct-2026' }], '2026-10', '2026-10-01T00:30:00', 5);
  eq('a PM call\u2019s Complaint Date is its registration date', row.complaint_date, '2026-10-01');
  eq('...and so is its Breakdown Date', row.breakdown_date, '2026-10-01');
  eq('...and the sheet\u2019s own dates are not kept in extra',
    Object.keys((row.extra ?? {}) as Record<string, unknown>).filter((k) => /complaint date|breakdown date/i.test(k)), []);
}

// EXCEL'S SEMICOLON "CSV" (2026-10-05): a PM Reports file saved on a machine
// whose decimal mark is a comma read as ONE column and came back "Nothing
// loadable". The same row must load whichever separator carried it — and a
// comma file must not turn into a semicolon one because a cell has semicolons.
{
  const pm = def('pm_reports');
  const al = { aliases: pm.cols.flatMap((c) => c.from) };
  const head = ['UCN', 'Call Number', 'Call Status', 'Visit Date & Time', 'Visiting Service Engineer'];
  const body = ['26A01P0429', '26PMJAN0429-A-ORION-G-873', 'Solved - Report Completed', '06-January-2026', 'KRISHNAMOORTHY'];
  const load = (t: string) => shapeUpload(pm, parseCSV(t, al)).rows.map((r) => [r.ucn, r.visit_at, r.call_status]);
  const want = [['26A01P0429', '2026-01-06T00:00:00.000Z', 'Solved - Report Completed']];
  eq('a comma file loads the visit', load(head.join(',') + '\n' + body.join(',')), want);
  eq('...a SEMICOLON file (Excel, comma decimal mark) loads the same visit',
     load('﻿' + head.join(';') + '\r\n' + body.join(';') + '\r\n'), want);
  eq('...a TAB file still does', load(head.join('\t') + '\n' + body.join('\t')), want);
  eq('...a comma file whose quoted cells are full of semicolons stays a comma file',
     load(head.join(',') + '\n' + body.slice(0, 2).join(',') + ',"Solved - Report Completed; a; b; c; d; e",'
       + body.slice(3).join(',')).map((r) => r[0]), ['26A01P0429']);
  eq('...a semicolon file with an unquoted decimal comma stays a semicolon file',
     load(head.join(';') + ';Qty\n' + body.join(';') + ';12,5').map((r) => r[0]), ['26A01P0429']);
}

// A BULK CALL CLOSURE GIVES SEVERAL CALLS ONE VISIT UID (2026-10-05). Keyed on
// that UID the rows collapsed and every call but the last was dropped silently
// -- 2,790 of the PM register's 7,470 visits. Each call must keep its visit, a
// UID used by one call must not change, and the rule must be the user's Excel
// one (`UID|UCN`), so a hand-fixed file lands on the same rows.
{
  const pm = def('pm_reports');
  const v = (uid: string, ucn: string, date: string) =>
    ({ UID: uid, 'UC Number': ucn, 'Call Status': 'Solved - Report Completed', 'Visit Date & Time': date });
  const s = shapeUpload(pm, [
    v('v2_N1-4d2ac9b3', '26A01P0429', '06-January-2026'),
    v('v2_N1-4d2ac9b3', '26A01P0430', '06-January-2026'),
    v('v2_N1-4d2ac9b3', '26A01P0431', '06-January-2026'),
    v('v2_N1-solo0001', '26A01P0500', '07-January-2026'),
    v('v2_N1-dupe0001', '26A01P0600', '08-January-2026'),
    v('v2_N1-dupe0001', '26A01P0600', '08-January-2026'),
    v('v2_N1-4d2ac9b3|26A01P0432', '26A01P0432', '06-January-2026'),
  ]);
  eq('every call of a shared UID keeps its own visit', s.rows.map((r) => [r.uid, r.ucn]), [
    ['v2_N1-4d2ac9b3|26A01P0429', '26A01P0429'], ['v2_N1-4d2ac9b3|26A01P0430', '26A01P0430'],
    ['v2_N1-4d2ac9b3|26A01P0431', '26A01P0431'], ['v2_N1-solo0001', '26A01P0500'],
    ['v2_N1-dupe0001', '26A01P0600'], ['v2_N1-4d2ac9b3|26A01P0432', '26A01P0432']]);
  eq('...and the screen is told how many were split', s.splitShared, 3);
  eq('the same on the Field and Installation visit registers',
     [def('field_reports').splitShared, def('installation_reports').splitShared], [{ key: 'uid', by: 'ucn' }, { key: 'uid', by: 'ucn' }]);
  const again = shapeUpload(pm, [v('v2_N1-4d2ac9b3', '26A01P0429', '06-January-2026'), v('v2_N1-4d2ac9b3', '26A01P0430', '06-January-2026')]);
  eq('a re-load gives the same ids, so it updates rather than adds', again.rows.map((r) => r.uid),
     ['v2_N1-4d2ac9b3|26A01P0429', 'v2_N1-4d2ac9b3|26A01P0430']);
}

// THE OLD DCCR REGISTER, WITH ITS CALLS (0395). The register export's own
// headings, as the user's 2025 file carries them, reach the right fields --
// above all CALL DATE (or every call would be dated the day of the load) and
// CUSTOMER NAME as the PARTY (the Field Calls upload reads it as the contact).
{
  const def = UPLOADS.find((d) => d.key === 'dccr_history')!;
  const res = shapeUpload(def, [{ 'UC Number': '25A02F0001', 'CALL DATE': '02-January-2025', 'COMPLAINT DATE': '02-Jan-2025',
    'CUSTOMER NAME': 'DR.KAMAKSHI MEMORIAL HOSPITAL-17262', PLACE: 'CHENNAI', PRODUCT: 'MONNAL T75', 'SERIAL No.': '4694',
    'CALL TYPE': 'FIELD', 'EQUIP. STATUS': 'CMC', ENGINEER: 'KARTHIK SUNDAR', 'CURRENT CALL STATUS': 'Solved - Report Completed',
    'Call Solved Date & Time': '2/1/2025 00:00:00', 'WARRANTY START DATE': 'Nov-2015',
    'SPARE / CONSUMABLE / CORRECTION / CALIBRATION': 'SPARE', 'DATE OF REVIEW 2': '18-Jan-2025' }]);
  const row = (res.rows ?? [])[0] ?? {};
  eq('a historical DCCR row is dated by its CALL DATE', row.call_date, '2025-01-02');
  eq('...CUSTOMER NAME is the party', row.party_name, 'DR.KAMAKSHI MEMORIAL HOSPITAL-17262');
  eq('...PLACE is the place, EQUIP. STATUS the cover', [row.place, row.item_status], ['CHENNAI', 'CMC']);
  eq('...the solved date reads day-first', String(row.call_solved_at ?? '').slice(0, 10), '2025-01-02');
  eq('...the month-only warranty start stays text', row.warranty_start_text, 'Nov-2015');
  eq('...the spare category is carried', row.spare_category, 'SPARE');
}

// THE F/I CALL REGISTER INTO CALL HISTORY (the user, 2026-11-28: "I need the
// Call History in this Format"). Its "Call Registeration Date" is misspelt and
// used to match nothing, so the call date went into `extra` and, with no Year
// chosen, the call to Undated. The other 21 headings are read back from `extra`.
{
  const def = UPLOADS.find((d) => d.key === 'call_history')!;
  const res = shapeUpload(def, [{ 'UC Number': '24A03F0001', 'Call Number': 'R6874', 'Call Registeration Date': '03-Jan-2024 10:43:51',
    'Complaint Date': '29 Dec 23', 'Product Serial Number': 'INXT 0337', 'Contract Number': 'MC5340', 'CALL PENDING REASON': 'Awaiting part',
    'Call Allocated To': 'SHAHABAS' }]);
  const row = def.afterAsked!((res.rows ?? [])[0] ?? {});
  eq('the misspelt Call Registeration Date is the call date', !!row.call_at && !Number.isNaN(Date.parse(String(row.call_at))), true);
  eq('...so the call takes its year from it', row.record_year, 2024);
  const shaped = shapeHistoryRow(row);
  const at = (h: string) => shaped[formatKey(CALL_HISTORY_FORMAT.findIndex((c) => c.header === h))];
  eq('the format has the register\'s columns less the three emails and Call Acceptance, and Drive Link', CALL_HISTORY_FORMAT.length, 34);
  eq('...Call Acceptance is not in it, nor among the other columns', [CALL_HISTORY_FORMAT.some((c) => c.header === 'Call Acceptance'),
    otherExtra({ 'Call Acceptance': 'Accepted' }).length], [false, 0]);
  eq('...no email column is in it', CALL_HISTORY_FORMAT.some((c) => /email|manager/i.test(c.header)), false);
  eq('...keys are named from the heading, so adding a column moves no other',
    [formatKey(0), formatKey(CALL_HISTORY_FORMAT.findIndex((c) => c.header === 'Drive Link'))], ['fmt_ucnumber', 'fmt_drivelink']);
  eq('...Drive Link sits after Service Report',
    CALL_HISTORY_FORMAT.findIndex((c) => c.header === 'Drive Link') - CALL_HISTORY_FORMAT.findIndex((c) => c.header === 'Service Report'), 1);
  const link = shapeHistoryRow({ extra: { 'Drive Link': 'https://drive.google.com/file/d/abc/view' } });
  eq('...the file\'s Drive Link is read back as written',
    link[formatKey(CALL_HISTORY_FORMAT.findIndex((c) => c.header === 'Drive Link'))], 'https://drive.google.com/file/d/abc/view');
  eq('...a web address opens, a bare Drive id becomes its file link',
    [driveHref('https://drive.google.com/file/d/abc/view'), driveHref('1AbCdEfGhIjKlMnOpQrStUvWxYz012')],
    ['https://drive.google.com/file/d/abc/view', 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012/view']);
  eq('every column sits in a drawer section, and every section holds one',
    [CALL_HISTORY_FORMAT.every((c) => (HISTORY_SECTIONS as readonly string[]).includes(c.section)),
     HISTORY_SECTIONS.every((sec) => CALL_HISTORY_FORMAT.some((c) => c.section === sec))], [true, true]);
  eq('...the Field Call form\'s four sections come first, in its order',
    HISTORY_SECTIONS.slice(0, 4), ['Registration', 'Customer & Product', 'Warranty & Contract', 'Complaint']);
  eq('the drawer lists only the headings no column shows',
    otherExtra({ 'Contract Number': 'MC1', 'CALL PENDING REASON': 'x', 'Zone Code': 'Z9', Empty: '', 'Engineer Email': 'a@b', 'Regional Manager': 'c@d' }), [['Zone Code', 'Z9']]);
  eq('...anything else opens nothing', [driveHref('javascript:alert(1)'), driveHref('42Reportingv2_Images/x.jpg'), driveHref('/admin')],
    [undefined, undefined, undefined]);
  eq('...a heading kept in extra is read back', at('Contract Number'), 'MC5340');
  eq('...matched as the importer matches headings', at('CALL PENDING REASON'), 'Awaiting part');
  eq('...a date written as text reads day-first', at('Complaint Date'), '2023-12-29');
  eq('...a column is read from the column', [at('Product Serial Number'), at('Call Allocated To')], ['INXT 0337', 'SHAHABAS']);
  eq('...a heading the file did not carry is blank', at('Call Canceled Date'), '');
  eq('...an old load whose date is only in extra still shows it',
    shapeHistoryRow({ call_at: null, extra: { 'Call Registeration Date': '03-Jan-2024 10:43:51' } })[formatKey(2)], '2024-01-03T10:43:51');
}

{
  // ONLY ADD NEW (Party Master, the user 2026-12-10): nothing already in RITHI
  // is written, matched ignoring case and spacing; a repeat in the file once.
  const rows = [{ party_name: 'APOLLO  HOSPITAL' }, { party_name: 'New Clinic' }, { party_name: 'new  clinic ' },
    { party_name: 'Other\u00a0Care' }, { party_name: '' }];
  const p = planAddOnly(rows, 'party_name', ['Apollo Hospital', 'other care', null]);
  eq('only-add-new: a name RITHI has (any case or spacing) is left out', p.present, 2);
  eq('...a name repeated in the file is added once', [p.repeated, p.add.map((r) => r.party_name)], [1, ['New Clinic', '']]);
  eq('...the comparison key', addOnlyKey('  A\u00a0 B  c '), 'a b c');
  eq('...Party Master offers it, on the party name', UPLOADS.find((d) => d.key === 'parties')?.addOnly?.column, 'party_name');
}

console.log(fail ? `\n${fail} FAILED\n` : '\nall passed\n');
process.exit(fail ? 1 : 0);
