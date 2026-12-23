import { REGISTER_PAGE, nextLoad } from '../lib/paging';
import { useEffect, useMemo, useState, type ReactNode, useRef } from 'react';
import { startBackgroundSync } from '../lib/cache';
import { SelectPicker } from '../components/ui/SelectPicker';
import { useMaster } from '../lib/masters';
import { useLocation } from 'react-router-dom';
import { db, genId, type BaseRecord } from '../lib/db';
import { useCollection } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { allowsAllottee, scopeLabel, useAccessScope, useRegionByEngineer, regionFor, useTeamEngineers } from '../lib/access';
import { CallReportDrawer } from './CallReporting';
import { useNavigate } from 'react-router-dom';
import { SpareRequestDrawer } from './SpareRequests';
import { CallAssociations } from './CallAssociations';
import { DocPreview } from '../components/doc/DocPreview';
import { DataTable, type Column } from '../components/table/DataTable';
import { SchemaForm, type FieldDef, type FormValues } from '../components/form/Form';
import { PageHeader, Drawer, Toolbar, FacetChips } from '../components/ui/ui';
import { csvExport, fmtDateTime, fmtLongDate, fmtLongSmart, timeAgo, todayISO } from '../lib/format';
import { callAging, agingTone } from '../lib/aging';
import { C } from './collections';
import {
  addFieldCall,
  listFieldCalls,
  listFieldCallsWithAllOpen,
  listParties,
  listPartyItems,
  listPartyProducts,
  partyServiceEngineer,
  setPendingUcn,
  dataSource,
  dataConfigured,
  updateFieldCall,
} from '../lib/sheets';
import { formatDay, formatDayTime } from '../lib/dates';
import { safeUrl } from '../lib/safeUrl';
import { DriveIcon, isDriveUrl } from '../components/ui/DriveIcon';
import { supabaseConfigured, deviceOpenCalls, callFamily, getPmHideRules, callDatesFor, type CallDates, searchCalls, callByUcn, reopenCall, closeReopenedCall, cancelCall, restoreCall, reallocateCalls, sbLogComplaintSuggestion, serviceReportForCall, refreshCallsParty, refreshCallsProduct, type CallServiceReport } from '../lib/supabase';
import { useAuditMode } from '../lib/auditMode';
import { useCallFieldMasters } from './callFields';
import { StateBadge, Ucn, callStatusText } from '../lib/callstate';
import { useUserNames, nameForUserId } from '../lib/userNames';
import { logAudit } from '../lib/audit';
import './fieldcalls.css';
import { partial, searchScope } from '../lib/exportscope';
import { isMissedPm, hiddenByMissedPmRule, NO_PM_HIDE, type PmHideRules, MISSED_PM_LABEL, MISSED_PM_TITLE } from '../lib/missedPm';
import {
  FC_CONTRACT_TYPE,
  FIELD_HEADERS,
  ITEM_STATUS,
  MODE_OF_REPORTING,
  PERSON_CALLING,
  YES_NO,
  makeLocalUcn,
  partyToCallPrefill,
  productToCallPrefill,
  toSheetDate,
} from '../lib/fieldcall';

// Date fields render as Long Date (Reg. Date shows time when present). Others plain.
const DATE_KEYS = new Set(['regDate', 'complaintDate', 'breakdownDate', 'warrantyStart', 'warrantyEnd', 'contractStart', 'contractEnd']);
const CALL_ALL_FIELDS = [
  ...FIELD_HEADERS.map((h) => (
  DATE_KEYS.has(h.key)
    ? { key: h.key, header: h.header, render: (r: Rec) => (h.key === 'regDate' ? fmtLongSmart(r[h.key]) : fmtLongDate(r[h.key])) }
    : { key: h.key, header: h.header }
  )),
  // Read from `call_dates` (0424), not stored on the call.
  { key: 'firstAttendedOn', header: 'First Attended Date', render: (r: Rec) => fmtLongDate(r.firstAttendedOn) },
  { key: 'lastVisitOn', header: 'Last Visit Date', render: (r: Rec) => fmtLongDate(r.lastVisitOn) },
  { key: 'solvedOn', header: 'Solved Date', render: (r: Rec) => fmtLongDate(r.solvedOn) },
  // The latest visit's Call Pending Reason while the call is open (0433), and
  // the reason it was cancelled while it is cancelled (0108).
  { key: 'pendingReason', header: 'Call Pending Reason' },
  { key: 'region', header: 'Region' },
  { key: 'cancellationReason', header: 'Cancellation Reason' },
  { key: 'cancelledAt', header: 'Cancellation Date', render: (r: Rec) => formatDayTime(r.cancelledAt) },
  { key: 'cancelledByWho', header: 'Cancelled By' },
  // Not sheet columns — the database's own stamp of who registered the call:
  // the Hotline desk it belongs to, and the person who actually typed it in.
  { key: 'createdBy', header: 'Created By (Hotline Desk)' },
  { key: 'actualCreatedBy', header: 'Actually Registered By' },
];

// Warranty/contract fields freeze (read-only) once loaded from Product Database.
// Item Status comes from the machine, like its warranty and contract, so it is
// filled from Product Database and locked rather than chosen on the call.

export const FREEZE_KEYS = ['itemStatus', 'warrantyNumber', 'warrantyStart', 'warrantyEnd', 'contractNumber', 'contractStart', 'contractEnd', 'contractType'];
export function buildCreateFields(prefill: FormValues | undefined): FieldDef[] {
  // Call Number is never typed: a call registered from a request carries the
  // request's UniqueID (REQID-Product-Serial); a direct call is assigned
  // CLYY##### by the database on save.
  const callNumberField = (f: FieldDef): FieldDef =>
    String(prefill?.callNumber ?? '') !== ''
      ? { ...f, readOnly: true, help: 'From the call request (UniqueID)' }
      : { ...f, readOnly: true, help: 'Assigned on save — CLYY##### for a direct customer call' };

  return FIELD_CALL_FIELDS.map((f) => {
    if (f.name === 'callNumber') return callNumberField(f);
    if (prefill && FREEZE_KEYS.includes(f.name) && String(prefill[f.name] ?? '') !== '')
      return { ...f, readOnly: true, help: f.name === 'itemStatus'
        ? 'From Product Database — checked against the warranty and contract registers when the call is saved'
        : 'From Product Database (locked)' };
    return f;
  });
}

// ---------------------------------------------------------------------------
// WHAT A REGISTERED CALL SHOWS — three fields fewer than the form that creates
// it (the user, 2026-09-15: "Created by and actually created by are not
// required in this view ... don't show complaint date. Minimize the no of
// rows").
//
// NOTHING IS LOST, and that is the test each one had to pass:
//
//   Complaint Date          still a COLUMN of the register, still required to
//                           register a call, and still what the DCCR and the
//                           analytics date a failure by. It is captured at
//                           registration and then read from the list, not from
//                           the drawer.
//   Created By              both are still STAMPED, still in the audit trail,
//   Actually Registered By  and still the vigilance finding when they differ.
//                           They are read-only facts about the filing rather
//                           than facts about the call, and they cost two rows
//                           at the top of the screen — above the customer.
//
// They are removed from the VIEW, not from the record. The create form still
// carries the complaint date, because that is where it is answered.
const VIEW_HIDDEN = ['complaintDate', 'registeredBy', 'actuallyRegisteredBy'];
const viewFields = () => FIELD_CALL_FIELDS.filter((f) => !VIEW_HIDDEN.includes(f.name));
// VIEWING, a date is shown as TEXT. The values are formatted dd-MMM-yyyy for
// the view (below), and a browser date box can only hold yyyy-mm-dd -- given
// "06-Aug-2026" it shows NOTHING, which is how the Breakdown Date of every
// opened call read blank while the register held it (D-171).
//
// The Call Pending Reason, Cancellation Reason / Date and Cancelled By are NOT
// fields here (the user, 2026-10-14: "I dont want this in the Form view, i want
// it only on the Register"): they are register columns, and the status band at
// the top of the opened call says what it is pending on or why it was
// cancelled.
const viewOnlyFields = (): FieldDef[] => viewFields()
  .map((f) => (f.type === 'date' ? { ...f, type: 'text' as const } : f));

// ===========================================================================
// FIELD CALL REGISTER — operational.
// Reads and writes the real "F_I Call Register" Google Sheet through the Apps
// Script bridge (src/lib/sheets.ts). New calls are appended to the sheet with a
// server-assigned UCN. When no sheet is connected (or a write fails) calls are
// saved locally and can be pushed later with "Sync pending".
// Reuses the Table + Form + Drawer design systems.
// ===========================================================================

type Rec = BaseRecord & { _synced?: boolean; _pending?: boolean };

const OPT = (arr: string[]) => arr.map((v) => ({ value: v, label: v }));

// ONE STRING, used by the schema below and by every form that renders it, so a
// rename cannot leave the emphasis pointing at a section that no longer exists.
export const VIGILANCE_SECTION = 'Vigilance — answer these';

// ---- Add / edit form schema (mapped to the FIELD tab columns) -------------
export const FIELD_CALL_FIELDS: FieldDef[] = [
  // Registration (auto-assigned)
  { name: 'ucn', label: 'UC Number (UCN)', section: 'Registration', readOnly: true, help: 'Assigned automatically on save — matches the sheet UCN format.', span: 1 },
  { name: 'regDate', label: 'Call Registration Date', section: 'Registration', readOnly: true, help: 'Stamped automatically.', span: 1 },
  { name: 'callNumber', label: 'Call Number', section: 'Registration', placeholder: 'Assigned on save', span: 1 },
  { name: 'complaintDate', label: 'Complaint Date', type: 'date', section: 'Registration', required: true, span: 1 },

  // Customer & product
  { name: 'partyName', label: 'Party Name', section: 'Customer & Product', required: true, span: 2 },
  { name: 'city', label: 'City', section: 'Customer & Product', span: 1 },
  { name: 'state', label: 'State', section: 'Customer & Product', span: 1 },
  { name: 'productName', label: 'Product Name', section: 'Customer & Product', required: true, span: 1 },
  { name: 'serial', label: 'Product Serial Number', section: 'Customer & Product', required: true, span: 1 },
  { name: 'itemStatus', label: 'Item Status', type: 'select', options: OPT(ITEM_STATUS), section: 'Customer & Product', span: 1 },

  // Warranty & contract
  { name: 'warrantyNumber', label: 'Warranty Number', section: 'Warranty & Contract', span: 1 },
  { name: 'warrantyStart', label: 'Warranty Start', section: 'Warranty & Contract', placeholder: 'e.g. 24-December-2025', span: 1 },
  { name: 'warrantyEnd', label: 'Warranty End', section: 'Warranty & Contract', placeholder: 'e.g. 23-December-2026', span: 1 },
  { name: 'contractNumber', label: 'Contract Number', section: 'Warranty & Contract', span: 1 },
  { name: 'contractStart', label: 'Contract Start', section: 'Warranty & Contract', span: 1 },
  { name: 'contractEnd', label: 'Contract End', section: 'Warranty & Contract', span: 1 },
  { name: 'contractType', label: 'Contract Type', type: 'select', options: OPT(FC_CONTRACT_TYPE), section: 'Warranty & Contract', span: 1 },

  // Complaint & allocation
  { name: 'standardComplaint', label: 'Standard Complaint', section: 'Complaint', span: 2 },
  { name: 'complaintReported', label: 'Complaint Reported', type: 'textarea', rows: 2, section: 'Complaint', required: true, span: 2 },
  // Options are injected from the User Master at render (see injectMasters);
  // the value is prefilled from Party Master / the request.
  { name: 'allocatedTo', label: 'Call Allocated To', type: 'select', options: [], section: 'Complaint', span: 1 },
  { name: 'breakdownDate', label: 'Breakdown Date', type: 'date', section: 'Complaint', span: 1 },

  // VIGILANCE — the three answers a regulator asks about, on their own and
  // impossible to skim past (user, 2026-09-06: "highlight these 3 ... so it is
  // prominent and never goes missing").
  //
  // A section of their own because they are not "reporting details": they are
  // Review 1, they are what the DCCR reads, and every change to one after
  // registration is kept (0127). Who called and how they called are ordinary
  // facts about the customer's call, so they have moved in with the customer.
  { name: 'publicHealthThreat', label: 'Public Health Threat?', type: 'select', options: OPT(YES_NO), section: VIGILANCE_SECTION, span: 1, defaultValue: 'NO' },
  { name: 'death', label: 'Death?', type: 'select', options: OPT(YES_NO), section: VIGILANCE_SECTION, span: 1, defaultValue: 'NO' },
  { name: 'seriousIncident', label: 'Serious Incident?', type: 'select', options: OPT(YES_NO), section: VIGILANCE_SECTION, span: 1, defaultValue: 'NO' },

  // Customer contact — who reported it, and how they reached us. Person Calling
  // and Mode of Reporting moved here from Reporting on the user's instruction:
  // they are facts about the person on the phone, and grouping them with the
  // rest of the caller's details is where somebody looks for them.
  { name: 'customerName', label: 'Customer Name', section: 'Customer Contact', span: 1 },
  { name: 'customerNumber', label: 'Customer Number', type: 'tel', section: 'Customer Contact', span: 1 },
  { name: 'customerDesignation', label: 'Customer Designation', section: 'Customer Contact', span: 1 },
  { name: 'personCalling', label: 'Person Calling', type: 'select', options: OPT(PERSON_CALLING), section: 'Customer Contact', span: 1 },
  { name: 'modeOfReporting', label: 'Mode of Complaint Reporting', type: 'select', options: OPT(MODE_OF_REPORTING), section: 'Customer Contact', span: 1 },
  // 'emailAddress' is NOT on this form. It holds the email of the engineer who
  // RAISED the request — not the customer's, and not needed on the call. Who
  // REGISTERED the call is a different fact and a controlled one, and since
  // 0114 it is TWO facts, because they are genuinely different:
  //
  //   Created By          the Hotline DESK the call belongs to. Defaults to the
  //                       Hotline engineer — the only person trained on the
  //                       three vigilance questions — whoever typed it in.
  //   Actually Registered the person who typed it in. One of the stand-ins when
  //   By                  she is on leave.
  //
  // Both are read-only and neither is settable by the app: the database fills
  // them, and the second one is taken from the signed-in session and cannot be
  // supplied at all. The two DISAGREEING is the finding — an untrained person
  // answered the three questions — and a field the app could set would not be
  // evidence of anything. The default desk is an administrator's setting, on
  // Admin Config.
  //
  // The `emailAddress` column and its sheet header stay, so imported values
  // still export.
  { name: 'registeredBy', label: 'Created By (Hotline Desk)', section: 'Registration', readOnly: true,
    help: 'The Hotline desk this call belongs to. Defaults to the Hotline engineer; an administrator sets which one on Admin Config.', span: 1 },
  { name: 'actuallyRegisteredBy', label: 'Actually Registered By', section: 'Registration', readOnly: true,
    help: 'The signed-in person who registered this call. Stamped by the database and not settable by the app.', span: 1 },
];

// THE MISSED PM COLUMN, PM register only (the user, 2026-10-16): Yes on a PM
// call Added On after the month it is registered for (0418's rule), blank
// otherwise; it sorts and goes into the CSV.
const MISSED_PM_COLUMN: Column<Rec> = {
  key: 'missedPmText', header: MISSED_PM_LABEL, width: 110, wrap: false,
  render: (r) => (r.missedPm === true ? <span className="missed-pm-flag" title={MISSED_PM_TITLE}>Yes</span> : ''),
};
const columnsFor = (tab: string): Column<Rec>[] => {
  if (tab !== 'PM') return COLUMNS;
  const at = COLUMNS.findIndex((c) => c.key === 'callState') + 1;
  return [...COLUMNS.slice(0, at), MISSED_PM_COLUMN, ...COLUMNS.slice(at)];
};
const allFieldsFor = (tab: string) => (tab !== 'PM' ? CALL_ALL_FIELDS
  : [...CALL_ALL_FIELDS, { key: 'missedPmText', header: MISSED_PM_LABEL }]);

const COLUMNS: Column<Rec>[] = [
  {
    key: '_sync', header: '', width: 44, sortable: false, wrap: false, align: 'center',
    render: (r) => (r._pending ? <span title="Not yet in the sheet">⏳</span> : <span title="In the sheet" className="muted">✓</span>),
  },
  // The UCN carries its call's status everywhere it is shown (the user's
  // standing rule, 2026-09-06). Here the register already knows it.
  // A MISSED PM carries its flag beside the UCN (the user, 2026-10-16); only a
  // PM row is ever marked (rowsWithRegion).
  { key: 'ucn', header: 'UCN', width: 130, wrap: false, render: (r) => (
    <>
      <Ucn ucn={r.ucn} state={callStatusText(r.callState, r.lastStatus)} />
      {r.missedPm === true && <span className="missed-pm-flag" title={MISSED_PM_TITLE}>{MISSED_PM_LABEL}</span>}
    </>
  ) },
  {
    // Filled from the `call_state` view after the register loads — a call is
    // Solved / Unsolved / Report pending / Unattended by its LATEST visit.
    key: 'callState', header: 'Call Status', width: 170, wrap: false,
    render: (r) => (
      <StateBadge
        state={String(r.callState ?? '')}
        // Cancelled and Reopened are the call's own; otherwise the latest
        // visit's wording (callStatusText, the user 2026-10-14).
        label={callStatusText(r.callState, r.lastStatus)}
        title={Number(r.reopenCount ?? 0) > 0 ? `Re-opened ${r.reopenCount}×` : undefined}
      />
    ),
  },
  { key: 'callNumber', header: 'Call Number', width: 170 },
  // Stamped by the database. GROUP BY "Actually Registered By" to see who has
  // been registering calls: the Hotline engineer is the only person trained on
  // the vigilance questions, so anyone else appearing there is the thing to
  // look at. "Created By" is the desk the call is filed to, which is hers
  // whoever typed it in — so on its own it would show nothing.
  { key: 'createdBy', header: 'Created By (Hotline Desk)', width: 170 },
  { key: 'actualCreatedBy', header: 'Actually Registered By', width: 180 },
  { key: 'regDate', header: 'Registered Date', width: 190, render: (r) => fmtLongSmart(r.regDate) },
  // AGING — one column, every call type, because FieldCalls is the register for
  // Field, Installation and PM alike. The clock stops when the call is Solved
  // (the user, 2026-09-08) and, for the same reason, when it is Cancelled:
  // nobody is waiting, so counting on would report a delay that is not
  // happening. A stopped age says so rather than being coloured — see aging.ts.
  { key: 'agingDays', header: 'Aging', width: 110, wrap: false, align: 'right',
    render: (r) => {
      const a = callAging(r as { regDate?: unknown; breakdownDate?: unknown; callState?: unknown; lastVisitAt?: unknown; cancelledAt?: unknown });
      if (a.days == null) return <span className="muted">—</span>;
      const tone = agingTone(a);
      return (
        <span className={`age-chip age-${tone}`}
              title={a.stopped
                ? `Stopped on ${fmtLongDate(a.on)} — the call is ${String(r.callState ?? 'closed').toLowerCase()}`
                : `Open ${a.days} day${a.days === 1 ? '' : 's'} and counting`}>
          {a.days}d{a.stopped ? ' ⏹' : ''}
        </span>
      );
    } },
  // FIRST ATTENDED, LAST VISIT AND SOLVED (0424, the user, 2026-10-13), read
  // from `call_dates` after the register loads. First Attended is the earlier
  // of the first visit and the first spare request; Solved is the visit date of
  // the standing "Solved - Report Completed" entry -- the KPI Field_INST tab's
  // definitions, so the register and the export agree.
  { key: 'firstAttendedOn', header: 'First Attended Date', width: 160, render: (r) => fmtLongDate(r.firstAttendedOn) },
  { key: 'lastVisitOn', header: 'Last Visit Date', width: 150, render: (r) => fmtLongDate(r.lastVisitOn) },
  { key: 'solvedOn', header: 'Solved Date', width: 140, render: (r) => fmtLongDate(r.solvedOn) },
  // CALL PENDING REASON AND CANCELLATION REASON (the user, 2026-10-13). The
  // pending reason is the latest visit entry's -- the entry the call's status
  // comes from -- and only while the call is open (0433); a Solved or
  // Cancelled call reads blank. The cancellation reason is the one typed when
  // the call was cancelled, shown only while it IS cancelled: a restored call
  // keeps the reason on its record but is no longer cancelled.
  { key: 'pendingReason', header: 'Call Pending Reason', width: 190 },
  { key: 'cancellationReason', header: 'Cancellation Reason', width: 200 },
  // CANCELLATION DATE (the user, 2026-10-14): when the call was cancelled, to
  // the second. Restoring a call clears it (0108), so it shows exactly while
  // the call is cancelled.
  { key: 'cancelledAt', header: 'Cancellation Date', width: 190, render: (r) => formatDayTime(r.cancelledAt) },
  // The login that cancelled it, or the name an old-system file gave (0439).
  { key: 'cancelledByWho', header: 'Cancelled By', width: 200 },
  { key: 'complaintDate', header: 'Complaint Date', width: 150, render: (r) => fmtLongDate(r.complaintDate) },
  { key: 'partyName', header: 'Party Name', width: 220 },
  { key: 'city', header: 'City', width: 110 },
  { key: 'state', header: 'State', width: 110 },
  { key: 'productName', header: 'Product', width: 130 },
  { key: 'serial', header: 'Serial', width: 90, wrap: false },
  { key: 'itemStatus', header: 'Item', width: 70, wrap: false },
  { key: 'standardComplaint', header: 'Standard Complaint', width: 220 },
  { key: 'complaintReported', header: 'Complaint Reported', width: 200 },
  { key: 'allocatedTo', header: 'Allocated To', width: 150 },
  // The engineer's CURRENT User Master region: the latest visit's engineer,
  // else the allottee (2026-11-13).
  { key: 'region', header: 'Region', width: 100, wrap: false },
  { key: 'personCalling', header: 'Person Calling', width: 130 },
];

// Session cache of party names (loaded once from Party Master).
let cachedParties: string[] | null = null;

// Cascade picker: Party → Product → Serial, prefilling the form from the item.
export function ProductLookup({ onPick, onPartyPick }: {
  /** A machine was chosen. `partyEngineer` is the Party Master's Serviceman for
   *  the party in the cascade — the FALLBACK, used only where the machine has
   *  no Service Engineer of its own (0200). */
  onPick: (p: Record<string, unknown>, partyEngineer: string) => void;
  /** A party was chosen and no machine yet. THE INSTALLATION CASE: the customer
   *  may have no machine here at all, so the Party Master is the only thing
   *  that can name an engineer. Optional — a caller that does not want the
   *  party to prefill anything simply leaves it off. */
  onPartyPick?: (party: string, serviceEngineer: string) => void;
}) {
  const [parties, setParties] = useState<string[]>(cachedParties ?? []);
  const [party, setParty] = useState('');
  const [products, setProducts] = useState<string[]>([]);
  const [product, setProduct] = useState('');
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [serial, setSerial] = useState('');
  const [busy, setBusy] = useState<'' | 'parties' | 'products' | 'items'>('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (cachedParties) return;
    setBusy('parties');
    listParties()
      .then((p) => { cachedParties = p; setParties(p); })
      .catch((e) => setErr(`Couldn't load parties: ${e instanceof Error ? e.message : String(e)}`))
      .finally(() => setBusy(''));
  }, []);

  // The Party Master's Serviceman for the party in the box. Held so that
  // picking a serial can fall back to it where the MACHINE has none.
  const [partyEngineer, setPartyEngineer] = useState('');

  const pick = (row: Record<string, unknown>) => {
    setSerial(String(row['Item Serial Number'] ?? ''));
    onPick(row, partyEngineer);
  };

  const onParty = async (val: string) => {
    setParty(val); setProduct(''); setProducts([]); setItems([]); setSerial(''); setPartyEngineer('');
    if (!val || !parties.includes(val)) return;
    setBusy('products'); setErr('');
    // Who looks after this customer, asked once when the party is settled
    // rather than again for every serial. It never fails the cascade: a party
    // master not yet loaded leaves the box empty, exactly as before it existed.
    const svc = await partyServiceEngineer(val).catch(() => '');
    setPartyEngineer(svc);
    onPartyPick?.(val, svc);
    try {
      const p = await listPartyProducts(val);
      setProducts(p);
      if (p.length === 0) setErr('No products found for this party in Product Database.');
    } catch (e) {
      setErr(`Products lookup failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setBusy(''); }
  };

  const onProduct = async (val: string) => {
    setProduct(val); setItems([]); setSerial('');
    if (!val) return;
    setBusy('items'); setErr('');
    try {
      const rows = await listPartyItems(party, val);
      setItems(rows);
      if (rows.length === 1) pick(rows[0]); // single serial → auto-select
    } catch (e) {
      setErr(`Serials lookup failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setBusy(''); }
  };

  // Filter the party datalist to the current input (cap for performance).
  const partyMatches = party.length >= 2
    ? parties.filter((p) => p.toLowerCase().includes(party.toLowerCase())).slice(0, 50)
    : [];

  return (
    <div className="prod-lookup">
      <div className="prod-lookup-head">🔎 Fetch from Product Database &nbsp;<span className="muted">Party → Product → Serial</span></div>

      <div className="cascade-grid">
        <label className="cascade-field">
          <span>Party {busy === 'parties' && <span className="muted">loading…</span>}</span>
          <input
            className="input"
            list="cascade-parties"
            placeholder="Type to search party…"
            value={party}
            onChange={(e) => void onParty(e.target.value)}
          />
          <datalist id="cascade-parties">
            {partyMatches.map((p) => <option key={p} value={p} />)}
          </datalist>
        </label>

        <label className="cascade-field">
          <span>Product {busy === 'products' && <span className="muted">loading…</span>}</span>
          <SelectPicker value={product} disabled={products.length === 0} onChange={(v) => void onProduct(v)}
            placeholder={products.length ? '— Select product —' : '(pick a party first)'} options={products} />
        </label>

        <label className="cascade-field">
          <span>Serial {busy === 'items' && <span className="muted">loading…</span>}</span>
          <SelectPicker
            value={serial}
            disabled={items.length === 0}
            onChange={(v) => { const row = items.find((r) => String(r['Item Serial Number']) === v); if (row) pick(row); }}
            placeholder={items.length ? '— Select serial —' : '(pick a product first)'}
            options={items.map((r) => ({
              value: String(r['Item Serial Number'] ?? ''),
              label: `${String(r['Item Serial Number'] ?? '')}${r['Item Status'] ? ` · ${String(r['Item Status'])}` : ''}`,
            }))} />
        </label>
      </div>

      {err && <div className="muted prod-err">{err}</div>}
      {serial && <div className="muted prod-picked">✓ Filled from serial {serial} — review & complete the complaint details below.</div>}
    </div>
  );
}

const DATE_KEYS_TO_SHEET = ['complaintDate']; // picker (ISO) → sheet style on save

export function buildPayload(values: FormValues, callType: string): Record<string, unknown> {
  const rec: Record<string, unknown> = { ...values };
  DATE_KEYS_TO_SHEET.forEach((k) => {
    if (rec[k]) rec[k] = toSheetDate(rec[k]);
  });
  rec.callType = callType;
  return rec;
}

// Configuration for one call register screen (FIELD tab or INST tab).
export interface CallSheetConfig {
  tab: string;          // sheet tab name, e.g. 'FIELD' / 'INST'
  callType: string;     // written into Call Type, e.g. 'FIELD' / 'INSTALLATION CALL'
  singular: string;     // 'Field Call' / 'Installation Call'
  title: string;
  subtitle: string;
  icon: ReactNode;
  collection: string;   // cache collection name
  storageKey: string;   // table layout key
  csvName: string;
  createPerm?: string;  // permission to create one (default `${perm}.create`)
  // WHICH REGISTER'S KEYS GOVERN IT (findings 63/64, 0287): Field calls answer
  // to calls.*, Installation calls to install.*, PM calls to pm.* -- the same
  // split the database makes, so a button is never offered for a register the
  // role holds no key on.
  perm: 'calls' | 'install' | 'pm';
}

export const FIELD_CONFIG: CallSheetConfig = {
  tab: 'FIELD',
  callType: 'FIELD',
  singular: 'Field Call',
  title: 'Field Call Register',
  // No subtitle: it repeated the title (the user, 2026-11-27: "Remove Duplicate Info").
  subtitle: '',
  icon: '📡',
  collection: C.fieldCalls,
  storageKey: 'fieldCalls',
  csvName: 'field-calls.csv',
  perm: 'calls',
};

export const INST_CONFIG: CallSheetConfig = {
  tab: 'INST',
  callType: 'INSTALLATION CALL',
  singular: 'Installation Call',
  title: 'Installation Call Register',
  // No subtitle: it repeated the title (the user, 2026-11-27: "Remove Duplicate Info").
  subtitle: '',
  icon: '🔧',
  collection: C.instCalls,
  storageKey: 'instCalls',
  csvName: 'installation-calls.csv',
  createPerm: 'install.create',   // installations are created by Commercial (+ admin)
  perm: 'install',
};

export const PM_CONFIG: CallSheetConfig = {
  tab: 'PM',
  callType: 'P M VISIT',
  singular: 'PM Call',
  title: 'Preventive (PM) Calls',
  // No subtitle (the user, 2026-11-27: "Remove this statement").
  subtitle: '',
  icon: '🗓️',
  collection: C.pmcalls,
  storageKey: 'pmCalls',
  csvName: 'pm-calls.csv',
  perm: 'pm',
};

// WHAT OF A CALL MAY THIS PERSON CHANGE? "Edit calls" used to be all of it,
// which suited the Hotline desk and nobody else (0127). Each section has its
// own right, with the register's edit key as the parent — so a role that had
// the whole thing still has it, and a manager can be given the parts they need.
// PER REGISTER since 0287 (`P` is calls / install / pm), and ONE copy shared by
// every screen that edits a call — Pending Registrations' editor had no locks
// at all (finding 57), which is what a second copy of a list turns into.
//
// Read-only with a reason, never removed: what is on the call is worth seeing
// whether or not you may change it, and a field that quietly vanishes is how
// "where has it gone?" starts. The database enforces the same rule (the form
// is the courtesy), so the two cannot drift apart into a lie.
export const callFieldRights = (P: string): Record<string, { perm: string; what: string }> => ({
  allocatedTo:         { perm: `${P}.allot`,          what: 'Re-allocate' },
  standardComplaint:   { perm: `${P}.edit.complaint`, what: 'Edit the complaint' },
  complaintReported:   { perm: `${P}.edit.complaint`, what: 'Edit the complaint' },
  breakdownDate:       { perm: `${P}.edit.complaint`, what: 'Edit the complaint' },
  partyName:           { perm: `${P}.edit.customer`,  what: 'Edit customer & product' },
  city:                { perm: `${P}.edit.customer`,  what: 'Edit customer & product' },
  state:               { perm: `${P}.edit.customer`,  what: 'Edit customer & product' },
  productName:         { perm: `${P}.edit.customer`,  what: 'Edit customer & product' },
  serial:              { perm: `${P}.edit.customer`,  what: 'Edit customer & product' },
  itemStatus:          { perm: `${P}.edit.customer`,  what: 'Edit customer & product' },
  publicHealthThreat:  { perm: `${P}.edit.vigilance`, what: 'Edit the vigilance answers' },
  death:               { perm: `${P}.edit.vigilance`, what: 'Edit the vigilance answers' },
  seriousIncident:     { perm: `${P}.edit.vigilance`, what: 'Edit the vigilance answers' },
  customerName:        { perm: `${P}.edit.contact`,   what: 'Edit customer contact details' },
  customerNumber:      { perm: `${P}.edit.contact`,   what: 'Edit customer contact details' },
  customerDesignation: { perm: `${P}.edit.contact`,   what: 'Edit customer contact details' },
});
export const lockCallFields = (fields: FieldDef[], P: string, can: (k: string) => boolean): FieldDef[] => {
  const rights = callFieldRights(P);
  return fields.map((f) => {
    const r = rights[f.name];
    if (!r || f.readOnly || can(r.perm)) return f;
    return { ...f, readOnly: true, help: `Needs the "${r.what}" permission` };
  });
};
export { callPermPrefix } from '../lib/rbac';
import { ACTIONS } from '../lib/rbac';
/** May this person edit any part of a call on that register? */
export const mayEditCallOn = (P: string, can: (k: string) => boolean): boolean =>
  ['edit', 'edit.complaint', 'edit.customer', 'edit.vigilance', 'edit.contact'].some((k) => can(`${P}.${k}`));

export function FieldCalls() {
  return <CallSheetModule config={FIELD_CONFIG} />;
}
export function InstallationCalls() {
  return <CallSheetModule config={INST_CONFIG} />;
}
export function PMCalls() {
  return <CallSheetModule config={PM_CONFIG} />;
}

// THE CALL STATUSES A REGISTER SHOWS, for the status search (the user,
// 2026-11-27): the value is the call's state as dbToCall gives it, the label
// what the status chip reads -- "Report pending" is "Solved - Report Pending".
const CALL_STATUS_PICK = [
  { value: 'Unattended', label: 'Unattended' },
  { value: 'Unsolved', label: 'Unsolved' },
  { value: 'Report pending', label: 'Solved - Report Pending' },
  { value: 'Solved', label: 'Solved' },
  // Not offered while Audit Mode is on (the user, 2026-12-04: "Hide Re-opened
  // and it's associated filters on all call registers" -- "Reopen hide was an
  // audit requirement").
  { value: 'Reopened', label: 'Reopened' },
  { value: 'Cancelled', label: 'Cancelled' },
];

function CallSheetModule({ config }: { config: CallSheetConfig }) {
  const cached = useCollection<Rec>(config.collection);
  const { user, users, can } = useAuth();
  // A Solved call is read-only for everyone except admins.
  // A call is CLOSED when its latest visit solved it and nobody re-opened it.
  // (calls.status is the registration status, which visits never touch — it is
  // the derived call state that says whether the call is finished.)
  const isSolved = (row: Rec) => String(row.callState ?? '') === 'Solved';
  // A cancelled call is a record, not work: nothing is edited, visited or
  // ordered against it until somebody restores it.
  const isCancelled = (row: Rec) => String(row.callState ?? '') === 'Cancelled';
  const P = config.perm;
  const mayCancel = can(`${P}.cancel`);
  // UPDATE PARTY / PRODUCT DETAILS from the masters (0271, the user,
  // 2026-09-30). ANY STATUS, Solved and Cancelled included; HIDDEN WHILE AUDIT
  // MODE IS ON (and refused by the database then too) -- a non-auditable
  // requirement (NAR-006), not an edit of what happened on the call.
  // The register's own customer-section key (0287; its parent is the
  // register's edit key).
  const audit = useAuditMode();
  const mayRefresh = supabaseConfigured() && !audit.on && can(`${P}.edit.customer`);
  // Closed means closed — for admins too. The way back is Re-open, not an
  // exemption, so a call's history cannot gain a visit that never happened.
  // Any section is a way in: the database admits a section-only holder
  // (0127/0287) and the form locks every field outside their sections.
  const mayEditAny = mayEditCallOn(P, can);
  const canEditRow = (row: Rec) => mayEditAny && !isSolved(row) && !isCancelled(row);
  // A closed call takes no visit entry and no spare request until re-opened.
  const canWorkRow = (row: Rec) => !isSolved(row) && !isCancelled(row);
  // "CLOSE CALL" IS GONE (the user, 2026-09-15: "Remove the Close call option
  // doesn't make sense"). It closed a call without a visit entry, which left a
  // closed call whose record says nobody ever went — and the honest ways to end
  // a call already exist: enter the visit, or cancel it as a call that should
  // not have been raised. "Close again" stays and is a different act: it
  // WITHDRAWS a re-open, giving the count back, on a call that was already
  // closed by a real visit.
  //
  // CANCELLING IS FOR A CALL THAT SHOULD NOT EXIST, so it is offered only while
  // the call is still waiting on somebody (the user's rule, same day: "Cancel
  // call option should not be shown on a solved call. Only if it's pending
  // [Unsolved, Unattended]"). Once an engineer has closed it, the visit
  // happened; erasing it is not a correction but a deletion of what was done,
  // and quality records are not deleted here.
  //
  // A RE-OPENED call is excluded too, and for the same reason rather than a
  // different one: it is re-opened, so it has already been worked and closed
  // once.
  const OPEN_STATES = ['', 'Unattended', 'Unsolved'];
  const canCancelRow = (row: Rec) => !isCancelled(row) && OPEN_STATES.includes(String(row.callState ?? ''));
  // Hidden while Audit Mode is on (the user, 2026-12-04: "Hide the Re-open
  // call action in Audit Mode").
  const canReopen = (row: Rec) => !audit.on && isSolved(row) && !isCancelled(row) && !row._pending && can(`${P}.reopen`);
  // A call re-opened only to correct it is closed again by withdrawing the
  // re-open — entering a visit that never happened is not the way back.
  const isReopened = (row: Rec) => String(row.callState ?? '') === 'Reopened';
  const canCloseReopen = (row: Rec) => isReopened(row) && !row._pending && can(`${P}.reopen`);
  const scope = useAccessScope();
  const userNameMap = useUserNames();
  // Party datalist, the Standard Complaint master + its suggestions, and the
  // engineer list — shared with the Register panel and the pre-mapping editor
  // in Pending Registrations, which are the same form (see callFields.tsx).
  // A NEW CUSTOMER IS ONLY LEGITIMATE ON AN INSTALLATION: it reaches somebody
  // who has no machine yet, so there is nothing in the product register to find
  // them by. On a field call or a PM the machine already exists, so the party
  // must be one that owns one — the products and serials are looked up by it.
  const { inject: injectMasters, offered: offeredComplaints } =
    useCallFieldMasters({ newPartyAllowed: /install/i.test(config.callType) });
  // WHAT OF A CALL MAY THIS PERSON CHANGE? "Edit calls" used to be all of it,
  // which suited the Hotline desk and nobody else (0127). Each section now has
  // its own right, with `calls.edit` as the parent — so a role that had the
  // whole thing still has it, and a manager can be given the parts they need.
  //
  // Read-only with a reason, never removed: what is on the call is worth seeing
  // whether or not you may change it, and a field that quietly vanishes is how
  // "where has it gone?" starts. The database enforces the same rule (the form
  // is the courtesy), so the two cannot drift apart into a lie.
  const lockByRight = (fields: FieldDef[]): FieldDef[] => lockCallFields(fields, P, can);

  const [srch, setSrch] = useState({ ucn: '', productName: '', serial: '', partyName: '', engineer: '', status: '', q: '' });
  // A SEARCH RETURNS AT MOST SEARCH_CAP CALLS -- the server's own cap on one
  // response -- so a search that comes back with exactly that many may have
  // more behind it. It used to say "1000 matches" as if that were the answer,
  // and its download carried no warning (findings 18 and 45).
  const SEARCH_CAP = 1000;
  const [searchCapped, setSearchCapped] = useState(false);
  // Engineers default to seeing only OPEN calls (anything not fully Solved),
  // keeping their register small; a toggle reveals closed ones. Everyone else
  // sees all by default. A call is closed only when its state is exactly Solved.
  const [openOnly, setOpenOnly] = useState(user?.rbacRole === 'engineer');
  const [reopenedOnly, setReopenedOnly] = useState(false);
  // Engineer wise, as the spare register does its stages: a chip per name with
  // what they are carrying, and a click to see only theirs.
  const [engineerFilter, setEngineerFilter] = useState('');
  // A call carries no region; the User Master carries one per engineer, so the
  // register reads it off the allottee. Attached as `_region` for grouping.
  const regionOf = useRegionByEngineer();

  // ---- re-allotting calls, one or many at a time ---------------------------
  //
  // A partial edit: the ONLY field it touches is who the call is allotted to,
  // and the only names it offers are the ones the signed-in person may allot to
  // — themselves and whoever reports to them. Row-level security enforces the
  // same rule on both sides of the change, so the picker is the courtesy and
  // the database is the guarantee.
  const allotTeam = useTeamEngineers();
  // The product list the call form offers, for the Product search (stored on
  // the device for six hours -- mastercache.ts).
  const productNames = useMaster('product').values;
  const [picked, setPicked] = useState<Set<string>>(new Set());
  // PM BULK CLOSE (the user, 2026-11-17: "Multi select call and click on Bulk
  // close but in back end, it should save the visit details as separate line
  // items pointing to the same Manual report"). PM register only, for whoever
  // may file a PM visit; every selected call open and of ONE customer (the
  // same Party name).
  const mayBulkClose = config.tab === 'PM' && can(`${P}.report.visit`);
  const [bulkClose, setBulkClose] = useState<Rec[] | null>(null);
  const startBulkClose = (rows: Rec[]) => {
    const party = (r: Rec) => String(r.partyName ?? r['party_name'] ?? '').trim().toLowerCase();
    if (rows.length < 2) { setBanner({ tone: 'error', text: 'Select two or more PM calls to close together.' }); return; }
    const closed = rows.filter((r) => r._pending || !canWorkRow(r));
    if (closed.length) {
      setBanner({ tone: 'error', text: `Not open, so not closed in bulk: ${closed.map((r) => String(r.ucn ?? '')).join(', ')}. Clear them from the selection.` });
      return;
    }
    const parties = [...new Set(rows.map(party))];
    if (parties.length > 1 || !parties[0]) {
      setBanner({ tone: 'error', text: `Bulk close needs every call from the same customer — the selection has ${parties.filter(Boolean).length || 'no'} customer name${parties.length === 1 ? '' : 's'}${parties.some((p) => !p) ? ' (and a call with none)' : ''}.` });
      return;
    }
    setBulkClose(rows);
  };
  const [allotTo, setAllotTo] = useState('');
  const [allotBusy, setAllotBusy] = useState(false);
  // RE-ALLOCATION IS ITS OWN RIGHT (0126), not a corner of `calls.edit`. It was
  // bundled there, so it could not be given to a manager who should not be
  // rewriting the rest of the call, and it appeared nowhere on Roles &
  // Permissions — which is how "where is re-allocation?" ended up with no
  // answer to find.
  const mayAllot = can(`${P}.allot`) && allotTeam.names.length > 0;
  // A control that is simply absent teaches nobody anything. Said only to
  // people who would otherwise have somebody to allot TO — an engineer whose
  // list is just themselves is not missing a feature.
  const allotBlocked = !can(`${P}.allot`) && allotTeam.canPick;
  const setSrch1 = (k: keyof typeof srch, v: string) => setSrch((c) => ({ ...c, [k]: v }));
  const [drawer, setDrawer] = useState<{ mode: 'create' | 'edit' | 'view'; row?: Rec } | null>(null);
  const [report, setReport] = useState<Rec | null>(null); // "Visit Entry" → a new visit row

  // ---- THE SERVICE REPORT ON A CLOSED CALL -------------------------------
  //
  // The user, 2026-09-08: "in call - for closed calls add the service report
  // (Manual report) as a clickable link."
  //
  // A closed call's signed report was two screens away: open the call, scroll
  // past the whole form to the visit history, find the visit, open it. The
  // document a closed call is judged on belongs at the TOP of the call.
  //
  // FETCHED WHEN THE CALL IS OPENED, not carried on the row. The register pages
  // in hundreds and the link is on the visit, not the call, so putting it in the
  // list would be a join across every page for something read one call at a
  // time. One request per call opened, and only for a CLOSED one -- an open
  // call has nothing to show and asking would be a request that always comes
  // back empty.
  const [svcReport, setSvcReport] = useState<CallServiceReport | null>(null);
  // The report is SHOWN, not handed to another tab (the user, 2026-09-08). The
  // viewer is mounted once for the screen rather than per row.
  const [preview, setPreview] = useState<{ url: string; title: string; subtitle: string } | null>(null);
  const [svcReportBusy, setSvcReportBusy] = useState(false);
  const drawerUcn = drawer?.mode === 'view' ? String(drawer.row?.ucn ?? '') : '';
  const drawerClosed = !!drawer?.row && drawer.mode === 'view' && isSolved(drawer.row as Rec);
  useEffect(() => {
    setSvcReport(null);
    if (!drawerUcn || !drawerClosed || !supabaseConfigured()) return;
    let alive = true;
    setSvcReportBusy(true);
    serviceReportForCall(drawerUcn, String(drawer?.row?.callNumber ?? ''))
      .then((r) => { if (alive) setSvcReport(r); })
      .catch(() => { /* the call still opens; the link is context, not the page */ })
      .finally(() => { if (alive) setSvcReportBusy(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawerUcn, drawerClosed]);
  const navigate = useNavigate();
  // RECO — hand the call over to Spare Consumption so the reconciliation is
  // booked against this exact UCN, never a typed one. Offered wherever the call
  // is: the row actions, the view drawer and its footer.
  const mayReco = can('consumption.reconcile');
  const gotoReco = (row: Rec) => navigate(
    `/spare-consumption?ucn=${encodeURIComponent(String(row.ucn ?? ''))}`
    + `&call=${encodeURIComponent(String(row.callNumber ?? ''))}`
    + `&engineer=${encodeURIComponent(String(row.allocatedTo ?? ''))}`,
  );
  const [spareFor, setSpareFor] = useState<Rec | null>(null); // "Request Spare" → 26_SpareRequest
  const [busy, setBusy] = useState(false);
  // Read by the background sync, which waits while a read is in flight.
  const busyRef = useRef(busy);
  busyRef.current = busy;
  // On Supabase we show the recent set by default and run SEARCH server-side
  // (so older calls are found without loading everything). The 300-cap + "Load
  // more" only exist for the legacy Google-Sheet path.
  const onDb = supabaseConfigured();
  // 2,000 to open and per Load more (the user, 2026-11-28); listCalls reads
  // it in slices of 1,000, PostgREST's cap.
  const RECENT_LIMIT = REGISTER_PAGE;
  const [loadLimit, setLoadLimit] = useState(onDb ? RECENT_LIMIT : 300);
  const [prefill, setPrefill] = useState<FormValues | undefined>(undefined);
  const [prefillKey, setPrefillKey] = useState(0);
  const [pendingRow, setPendingRow] = useState<number | null>(null); // Data-2026 row to back-fill
  const [editUcnTarget, setEditUcnTarget] = useState<string | null>(null);
  const syncKey = `rithi.sync.${config.collection}`;
  const [lastSync, setLastSync] = useState<string>(() => { try { return localStorage.getItem(syncKey) ?? ''; } catch { return ''; } });
  const [banner, setBanner] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);
  const source = dataSource();
  const configured = source !== 'none';
  const pendingCount = cached.filter((r) => r._pending).length;
  const location = useLocation();

  // EVERY OPEN CALL, HOWEVER OLD, on the Field and Installation registers (the
  // user, 2026-12-19: "Show all Open Calls even if they dont belong to the
  // Current Year"). The browse set is the most recent `limit` calls PLUS every
  // open call older than them; with Open only on it is every open call
  // already. PM is unchanged -- the user named the other two.
  const allOpenToo = onDb && config.callType !== 'P M VISIT';
  const browse = async (limit: number): Promise<{ rows: Rec[]; olderOpen: number }> => {
    if (allOpenToo && !openOnly) {
      const r = await listFieldCallsWithAllOpen(limit, config.tab);
      return { rows: r.rows as unknown as Rec[], olderOpen: r.olderOpen };
    }
    return { rows: (await listFieldCalls('', limit, config.tab, openOnly)) as unknown as Rec[], olderOpen: 0 };
  };
  const olderOpenNote = (n: number) => (n ? ` Every open call is listed too: ${n} older than those.` : '');

  // Pull the register tab on first mount (and on manual refresh). Capped to the
  // most recent `limit` rows — the sheet holds thousands.
  const refresh = async (limit = loadLimit) => {
    // WHILE A SEARCH IS SHOWING, REFRESH RE-RUNS THE SEARCH. It used to load
    // the browse set over the search results -- after every save, too --
    // leaving the search boxes filled in above a list they no longer describe.
    // A new object re-triggers the search effect with the same terms.
    if (onDb && searching) { setSrch((s0) => ({ ...s0 })); return; }
    if (!configured) {
      setBanner({ tone: 'info', text: 'No data source connected. Connect the database (or the Google Sheet Web App URL) in Settings to load & publish calls. New calls are saved locally until then.' });
      return;
    }
    setBusy(true);
    // NOT "from the Google Sheet" on the database path (the user, 2026-11-27:
    // "This is no longer true"): the busy state says it is loading.
    if (!onDb) setBanner({ tone: 'info', text: 'Loading calls from the Google Sheet…' });
    try {
      // Open only is asked of the SERVER (the user, 2026-11-28).
      const { rows, olderOpen } = await browse(limit);
      // Replace the synced cache; keep locally-pending rows.
      db.removeWhere(config.collection, (r) => !!(r as Rec)._synced);
      // Insert oldest-first so the newest sit on top after the reverse in
      // visibleRows, and freshly-added calls also appear at the top. ONE write:
      // a row at a time re-serialised the whole collection per row.
      db.insertMany(config.collection,
        [...rows].reverse().map((r) => ({ ...r, id: String(r.ucn || genId()), _synced: true })));
      const now = new Date().toISOString();
      try { localStorage.setItem(syncKey, now); } catch { /* ignore */ }
      setLastSync(now);
      // NOT "Loaded all" on the database path: `limit` is the most recent
      // `loadLimit` calls, the same as the sheet path, so a full read is the
      // newest N and not the register.
      const capped = rows.length >= limit;
      setBanner({
        tone: 'ok',
        text: onDb
          ? (capped
            ? `Loaded the most recent ${rows.length - olderOpen} ${config.singular.toLowerCase()}s — use “Load more” for older; search covers the full register.${olderOpenNote(olderOpen)}`
            : `Loaded all ${rows.length} ${config.singular.toLowerCase()}s — search covers the full register.`)
          : `Synced ${rows.length} ${config.singular.toLowerCase()}s${capped ? ` — most recent ${limit}; use “Load more” for older` : ''}.`,
      });
    } catch (e) {
      setBanner({ tone: 'error', text: `${onDb ? 'Could not load calls' : 'Could not reach the sheet'}: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(false);
    }
  };

  // Use the cached data when it's fresh (< 30 min); only auto-sync when the
  // cache is stale or empty. A 30-minute timer force-syncs in the background.
  useEffect(() => {
    if (onDb) return; // Supabase path: the server-search effect below owns loading.
    if (!configured) { void refresh(); return; }
    const ageMs = lastSync ? Date.now() - new Date(lastSync).getTime() : Infinity;
    const hasCache = cached.some((r) => r._synced);
    if (!hasCache || ageMs > 30 * 60 * 1000) {
      void refresh();
    } else {
      setBanner({ tone: 'info', text: `Showing cached data — last synced ${timeAgo(lastSync)}. Tap ↻ Refresh to update.` });
    }
    return startBackgroundSync(() => { if (dataConfigured()) void refresh(); }, () => busyRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // THE DEVICE'S OPEN CALLS for this register, under the search terms when a
  // search is showing, or NULL when this device holds no copy (or none match
  // nothing to show beats a list that looks like the register and is not).
  const deviceFallback = async (active: boolean): Promise<{ rows: Rec[]; text: string } | null> => {
    try {
      const fam = config.callType ? callFamily(config.callType) : '';
      const dev = await deviceOpenCalls((t) => !fam || callFamily(t) === fam);
      if (!dev || !dev.rows.length) return null;
      const has = (v: unknown, t?: string) => !t || String(v ?? '').toLowerCase().includes(t.trim().toLowerCase());
      const same = (v: unknown, t: string) => !t || String(v ?? '').trim().toLowerCase() === t.trim().toLowerCase();
      const rows = (active
        ? dev.rows.filter((r) => has(r.ucn, srch.ucn) && has(r.serial, srch.serial) && has(r.partyName, srch.partyName)
            && same(r.productName, srch.productName)
            && (!srch.engineer || String(r.allocatedTo ?? '').trim().toLowerCase() === srch.engineer.trim().toLowerCase())
            && (!srch.status || String(r.state ?? '') === srch.status)
            && (!srch.q || ['ucn', 'callNumber', 'partyName', 'serial', 'productName', 'allocatedTo', 'city', 'state', 'standardComplaint', 'complaintReported', 'customerName']
              .some((k) => has(r[k], srch.q))))
        : dev.rows) as Rec[];
      const as = dev.at ? `, as of ${formatDayTime(new Date(dev.at).toISOString())}` : '';
      return { rows, text: `Could not reach the server — showing the ${rows.length} open ${config.singular.toLowerCase()}s kept on this device${as}${
        active ? ' that match your search' : ''}. Solved and cancelled calls, and saving, need a connection.` };
    } catch { return null; }
  };

  // Server-side search (Supabase). Debounced: any active term re-queries the
  // whole register on the server (RLS-scoped); empty terms show the recent set.
  useEffect(() => {
    if (!onDb) return;
    const active = !!(srch.q || srch.ucn || srch.serial || srch.partyName || srch.productName || srch.engineer || srch.status);
    const applyRows = (rows: Rec[]) => {
      db.removeWhere(config.collection, (r) => !!(r as Rec)._synced);
      db.insertMany(config.collection,
        [...rows].reverse().map((r) => ({ ...r, id: String(r.ucn || genId()), _synced: true })));
    };
    const t = window.setTimeout(async () => {
      setBusy(true);
      try {
        const got = active
          ? { rows: (await searchCalls(config.callType, { ...srch, openOnly }, SEARCH_CAP)) as unknown as Rec[], olderOpen: 0 }
          : await browse(loadLimit);
        const rows = got.rows;
        const capped = active && rows.length >= SEARCH_CAP;
        setSearchCapped(capped);
        applyRows(rows);
        const now = new Date().toISOString();
        try { localStorage.setItem(syncKey, now); } catch { /* ignore */ }
        setLastSync(now);
        setBanner({ tone: capped ? 'info' : 'ok', text: active
          ? (capped
            ? `${SEARCH_CAP.toLocaleString()}+ matches — the search stopped at ${SEARCH_CAP.toLocaleString()}. Narrow it to see the rest.`
            : `${rows.length} match${rows.length === 1 ? '' : 'es'} for your search (server-side).`)
          : `Showing ${rows.length}${openOnly ? ' open' : ''} ${config.singular.toLowerCase()}s${rows.length >= loadLimit ? ' — Load more for older' : ''}; search finds any call.${olderOpenNote(got.olderOpen)}` });
      } catch (e) {
        // NO SIGNAL: THE OPEN CALLS KEPT ON THIS DEVICE (the user, 2026-11-27).
        // Open calls only -- solved and cancelled ones need the server -- and a
        // search is matched on the device the way the server would match it.
        const dev = await deviceFallback(active);
        if (dev) { applyRows(dev.rows); setBanner({ tone: 'info', text: dev.text }); }
        else setBanner({ tone: 'error', text: `Search failed: ${e instanceof Error ? e.message : String(e)}` });
      } finally { setBusy(false); }
    }, active ? 350 : 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srch, onDb, loadLimit, openOnly]);

  // Arriving with a prefill (Product Database / pending) opens the create drawer;
  // arriving with editUcn opens the existing call in edit mode.
  useEffect(() => {
    const st = location.state as { prefill?: Record<string, unknown>; pendingRow?: number; editUcn?: string; viewUcn?: string; search?: Partial<typeof srch> } | null;
    // FROM THE HEADER SEARCH (2026-10-01): open that one call READ-ONLY -- the
    // view, with its actions -- whether or not it is among the calls loaded.
    // One that is not is fetched by its UCN and kept in the cache in the same
    // shape a search puts there, so an edit from the view saves as usual.
    if (st?.viewUcn) {
      const u = String(st.viewUcn);
      window.history.replaceState({}, '');
      const have = cached.find((r) => String(r.ucn) === u) as Rec | undefined;
      if (have) { setDrawer({ mode: 'view', row: have }); return; }
      if (!configured) return;
      void callByUcn(u).then((r) => {
        if (!r) { setBanner({ tone: 'error', text: `Call ${u} could not be opened — it may have moved, or you may not be allowed to see it.` }); return; }
        const row = { ...r, id: u, _synced: true } as Rec;
        if (!db.list(config.collection).some((x) => String((x as Rec).ucn) === u)) db.insert(config.collection, row);
        setDrawer({ mode: 'view', row });
      }).catch((e) => setBanner({ tone: 'error', text: `Call ${u} could not be opened: ${e instanceof Error ? e.message : String(e)}` }));
      return;
    }
    // Arriving from a KPI: the register opens already narrowed to the calls the
    // figure was made of, so the number and the calls behind it are one click
    // apart rather than a question you go and re-ask by hand.
    if (st?.search) {
      setSrch((s0) => ({ ...s0, ...st.search }));
      window.history.replaceState({}, '');
      return;
    }
    if (st?.editUcn) {
      const u = String(st.editUcn);
      window.history.replaceState({}, '');
      // A CALL OUTSIDE THE LOADED PAGE IS FETCHED, not silently ignored
      // (D-040): an edit link from Pending Calls to a call older than the
      // loaded rows used to open nothing and say nothing. Same path as the
      // header search's view link above.
      if (cached.some((r) => String(r.ucn) === u) || !configured) { setEditUcnTarget(u); return; }
      void callByUcn(u).then((r) => {
        if (!r) { setBanner({ tone: 'error', text: `Call ${u} could not be opened — it may have moved, or you may not be allowed to see it.` }); return; }
        const row = { ...r, id: u, _synced: true } as Rec;
        if (!db.list(config.collection).some((x) => String((x as Rec).ucn) === u)) db.insert(config.collection, row);
        setDrawer({ mode: 'edit', row });
      }).catch((e) => setBanner({ tone: 'error', text: `Call ${u} could not be opened: ${e instanceof Error ? e.message : String(e)}` }));
      return;
    }
    if (st?.prefill) {
      setPrefill(st.prefill as FormValues);
      setPrefillKey((k) => k + 1);
      setPendingRow(typeof st.pendingRow === 'number' ? st.pendingRow : null);
      setDrawer({ mode: 'create' });
      window.history.replaceState({}, ''); // consume so it doesn't re-trigger
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  // Open the edit drawer once the targeted call is present in the cache.
  useEffect(() => {
    if (!editUcnTarget) return;
    const row = cached.find((r) => String(r.ucn) === editUcnTarget) as Rec | undefined;
    if (row) { setDrawer({ mode: 'edit', row }); setEditUcnTarget(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cached, editUcnTarget]);

  const saveLocal = (rec: Record<string, unknown>, note: string) => {
    const existing = db.list(config.collection).map((r) => String((r as Rec).ucn ?? ''));
    const ucn = makeLocalUcn(config.callType, new Date(), existing);
    db.insert(config.collection, {
      ...rec,
      id: genId(),
      ucn,
      regDate: fmtDateTime(new Date().toISOString()),
      callType: config.callType,
      _pending: true,
      ownerId: user?.id,
    });
    setBanner({ tone: 'info', text: `${note} Saved locally as ${ucn}.` });
  };

  const handleCreate = async (values: FormValues) => {
    const rec = buildPayload(values, config.callType);
    setBusy(true);
    const t0 = performance.now();
    const dur = () => Math.round(performance.now() - t0);
    try {
      if (configured) {
        const res = await addFieldCall(rec, config.tab);
        if (res.ok && res.record) {
          logAudit({ action: 'call.create', target: String(res.ucn), status: 'ok', duration_ms: dur(), meta: { callType: config.callType } });
          // WHAT WAS OFFERED AND WHAT WAS TAKEN. Written once the call exists,
          // so the row can name the UCN it belongs to, and never allowed to
          // fail the registration: the log serves the feature, not the reverse.
          if (offeredComplaints.current.length) {
            const offered = offeredComplaints.current;
            offeredComplaints.current = [];
            void sbLogComplaintSuggestion({
              product: String(rec.productName ?? ''),
              reported: String(rec.complaintReported ?? ''),
              ucn: String(res.ucn ?? ''),
              suggested: offered.map((o) => ({ value: o.value, why: o.why, source: o.source })),
              accepted: offered.some((o) => o.value === String(rec.standardComplaint ?? ''))
                ? String(rec.standardComplaint ?? '') : '',
            });
          }
          db.insert(config.collection, { ...res.record, id: String(res.ucn), _synced: true, ownerId: user?.id });
          // If this came from a pending CRN request, back-fill the UCN there.
          if (pendingRow != null && res.ucn) {
            void setPendingUcn(pendingRow, String(res.ucn));
            setPendingRow(null);
          }
          setBanner({ tone: 'ok', text: `${config.singular} registered as ${res.ucn}${pendingRow != null ? ' — pending request cleared' : ''}.` });
        } else {
          logAudit({ action: 'call.create', status: 'error', error: res.error, duration_ms: dur(), meta: { callType: config.callType } });
          saveLocal(rec, `Write failed (${res.error}).`);
        }
      } else {
        saveLocal(rec, 'No database connected.');
      }
      setDrawer(null);
    } catch (e) {
      logAudit({ action: 'call.create', status: 'error', error: e instanceof Error ? e.message : String(e), duration_ms: dur() });
      saveLocal(rec, `Write failed (${e instanceof Error ? e.message : String(e)}).`);
      setDrawer(null);
    } finally {
      setBusy(false);
    }
  };

  const handleEdit = async (values: FormValues) => {
    const row = drawer?.row;
    if (!row) return;
    if (!canEditRow(row)) { setBanner({ tone: 'error', text: isSolved(row) ? 'This call is Solved and read-only.' : 'You don’t have permission to edit calls.' }); setDrawer(null); return; }
    const patch = buildPayload(values, config.callType);
    setBusy(true);
    const t0 = performance.now();
    try {
      if (row._synced && configured) {
        const res = await updateFieldCall(String(row.ucn), patch, config.tab);
        if (!res.ok) {
          logAudit({ action: 'call.edit', target: String(row.ucn), status: 'error', error: res.error, duration_ms: Math.round(performance.now() - t0) });
          setBanner({ tone: 'error', text: `Update failed: ${res.error}` });
          setBusy(false);
          return;
        }
      }
      db.update(config.collection, row.id, patch);
      logAudit({ action: 'call.edit', target: String(row.ucn), status: 'ok', duration_ms: Math.round(performance.now() - t0) });
      setBanner({ tone: 'ok', text: `Call ${row.ucn} updated.` });
      setDrawer(null);
    } finally {
      setBusy(false);
    }
  };

  const syncPending = async () => {
    if (!configured) return;
    const pend = db.list(config.collection).filter((r) => (r as Rec)._pending) as Rec[];
    if (pend.length === 0) return;
    setBusy(true);
    let done = 0;
    for (const p of pend) {
      // Strip local-only fields; let the server assign a fresh UCN.
      const { id, ucn, _pending, _synced, regDate, ...rest } = p;
      void id; void ucn; void _pending; void _synced; void regDate;
      try {
        const res = await addFieldCall(rest, config.tab);
        if (res.ok && res.record) {
          db.remove(config.collection, p.id);
          db.insert(config.collection, { ...res.record, id: String(res.ucn), _synced: true, ownerId: p.ownerId });
          done++;
        }
      } catch {
        /* leave as pending */
      }
    }
    setBusy(false);
    setBanner({ tone: done === pend.length ? 'ok' : 'error', text: `Synced ${done}/${pend.length} pending calls to the ${onDb ? 'database' : 'sheet'}.` });
  };

  // Discard unsynced local calls (all, or one) without writing to the sheet.
  const discardPending = () => {
    const pend = db.list(config.collection).filter((r) => (r as Rec)._pending) as Rec[];
    if (pend.length === 0) return;
    if (!confirm(`Discard ${pend.length} unsynced local ${pend.length === 1 ? 'call' : 'calls'}? This cannot be undone.`)) return;
    pend.forEach((p) => db.remove(config.collection, p.id));
    setBanner({ tone: 'info', text: `Discarded ${pend.length} pending call${pend.length === 1 ? '' : 's'}.` });
  };
  const discardOne = (row: Rec) => {
    if (!confirm(`Discard local ${String(row.ucn ?? 'call')}? This cannot be undone.`)) return;
    db.remove(config.collection, row.id);
  };

  // The three visit dates (0424) and the Call Pending Reason (0433) for the
  // calls LOADED -- not only those on screen, since the reason chips filter by
  // them -- re-read whenever that set changes or the register syncs, so a
  // visit just filed shows.
  const [callDates, setCallDates] = useState<Map<string, CallDates>>(new Map());
  const datesKey = useMemo(() => cached.map((r) => String(r.ucn ?? '')).filter(Boolean).join('|'), [cached]);
  useEffect(() => {
    if (!onDb || !datesKey) return;
    let alive = true;
    void callDatesFor(datesKey.split('|')).then((m) => { if (alive) setCallDates(m); });
    return () => { alive = false; };
  }, [onDb, datesKey, lastSync]);
  const pendingReasonOf = (row: Rec) => (callDates.get(String(row.ucn ?? ''))?.pendingReason ?? '').trim();
  // Only while cancelled: a restored call keeps the reason on its record (0108)
  // but is not cancelled any more.
  const cancellationReasonOf = (row: Rec) => (row.cancelledAt ? String(row.cancelReason ?? '').trim() : '');
  // Only while cancelled; a login's name where there is one, else the file's.
  const cancelledByOf = (row: Rec) => (!row.cancelledAt ? ''
    : row.cancelledBy ? nameForUserId(String(row.cancelledBy), userNameMap) : String(row.cancelledByName ?? ''));
  const [pendingReasonFilter, setPendingReasonFilter] = useState('');
  // THE MISSED PM FILTER (the user, 2026-10-16), PM register only.
  const isPm = config.tab === 'PM';
  const missedOf = (row: Rec) => (isPm && isMissedPm(row.regDate, row.addedOn) ? MISSED_PM_LABEL : 'Not a Missed PM');
  const [missedPmFilter, setMissedPmFilter] = useState('');
  // RESET FILTERS (the user, 2026-11-28: "Add Reset Filter Option"): every
  // search box and picker, the Open only / Re-opened toggles and the Engineer,
  // Pending Reason and Missed PM chips, back to how the register opens -- Open
  // only stays ON for an engineer, as it starts.
  const openOnlyDefault = user?.rbacRole === 'engineer';
  const BLANK_SEARCH = { ucn: '', productName: '', serial: '', partyName: '', engineer: '', status: '', q: '' };
  const filtersSet = Object.values(srch).some((v) => String(v).trim() !== '')
    || openOnly !== openOnlyDefault || reopenedOnly || !!engineerFilter || !!pendingReasonFilter || !!missedPmFilter;
  const resetFilters = () => {
    setSrch(BLANK_SEARCH);
    setOpenOnly(openOnlyDefault); setReopenedOnly(false);
    setEngineerFilter(''); setPendingReasonFilter(''); setMissedPmFilter('');
  };

  // The strip's counts come from the rows that pass everything else, so a name
  // shows what clicking it would actually give you.
  const engineerCounts = useMemo(() => {
    const c = new Map<string, number>();
    cached.forEach((row) => {
      // Cancelled is not open either — nobody is going to it.
      const solvedOut = openOnly && row._pending !== true && ['Solved', 'Cancelled'].includes(String(row.callState ?? ''));
      const reopenOut = reopenedOnly && !(Number(row.reopenCount ?? 0) > 0);
      const scopeOut = !(scope.all
        || String(row.allocatedTo ?? '').trim() === ''
        || allowsAllottee(scope, row.allocatedTo)
        || (row._pending === true && row.ownerId === user?.id));
      if (solvedOut || reopenOut || scopeOut) return;
      const n = String(row.allocatedTo ?? '').trim();
      c.set(n, (c.get(n) ?? 0) + 1);
    });
    return [...c.entries()].map(([key, count]) => ({ key, count }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cached, scope, user?.id, openOnly, reopenedOnly]);

  const listedRows = useMemo(() => {
    const has = (val: unknown, needle: string) => !needle.trim() || String(val ?? '').toLowerCase().includes(needle.trim().toLowerCase());
    const q = srch.q.trim().toLowerCase();
    // Role-based visibility: engineers see only calls allotted to them; RMs see
    // their reporting sub-tree; admins see all. A user's own unsynced local
    // calls always stay visible so they can finish/sync them.
    // A call with NO allottee is everyone's to see — that is what the database
    // says (can_see_call treats a blank allottee as visible), and a new call is
    // unallocated until someone takes it. Dropping it here made the screen
    // contradict its own banner: "Loaded all 1 field calls", 0 rows.
    const scopeOk = (row: Rec) =>
      scope.all
      || String(row.allocatedTo ?? '').trim() === ''
      || allowsAllottee(scope, row.allocatedTo)
      || (row._pending === true && row.ownerId === user?.id);
    // On Supabase the SERVER already applied the search terms, so the displayed
    // list must stick exactly to what came back — only role-scope (and always
    // the user's own pending rows). On the sheet path we filter client-side.
    // Open-only: keep anything not fully Solved; a user's own unsynced local
    // rows always stay so they can finish them.
    const openOk = (row: Rec) => !openOnly || row._pending === true || !['Solved', 'Cancelled'].includes(String(row.callState ?? ''));
    const reopenOk = (row: Rec) => !reopenedOnly || Number(row.reopenCount ?? 0) > 0;
    const engineerOk = (row: Rec) => !engineerFilter || String(row.allocatedTo ?? '').trim() === engineerFilter;
    const r = cached.filter((row) =>
      scopeOk(row) && openOk(row) && reopenOk(row) && engineerOk(row) &&
      (onDb || (
        has(row.ucn, srch.ucn) &&
        (!srch.productName || String(row.productName ?? '').trim().toLowerCase() === srch.productName.trim().toLowerCase()) &&
        has(row.serial, srch.serial) &&
        has(row.partyName, srch.partyName) &&
        (!srch.engineer || String(row.allocatedTo ?? '').trim().toLowerCase() === srch.engineer.trim().toLowerCase()) &&
        (!srch.status || String(row.callState ?? '') === srch.status) &&
        (!q || ['ucn', 'callNumber', 'partyName', 'city', 'state', 'productName', 'serial', 'standardComplaint', 'complaintReported', 'allocatedTo', 'customerName'].some(
          (k) => String(row[k] ?? '').toLowerCase().includes(q),
        ))
      )),
    );
    // Newest first: cache already appends in load order; reverse for recency.
    const newest = [...r].reverse();
    // PM: NEWEST REGISTRATION FIRST (the user, 2026-10-06), not load order -- a
    // PM month is bulk-loaded and back-dated, so the order calls arrived in is
    // not the order they were registered in. The server reads them in this
    // order too (orderCalls); this keeps it after an edit or a Load more. A
    // call not yet saved has no registration time here and stays on top.
    if (config.tab !== 'PM') return newest;
    const regTime = (row: Rec) => {
      const t = Date.parse(String(row.regAt || row.regDate || ''));
      return Number.isNaN(t) ? -Infinity : t;
    };
    return newest
      .map((row, i) => ({ row, i, t: row._pending === true ? Infinity : regTime(row) }))
      .sort((a, b) => (b.t - a.t) || (a.i - b.i))
      .map((x) => x.row);
  }, [cached, srch, scope, user?.id, onDb, openOnly, reopenedOnly, engineerFilter, config.tab]);

  // THE PENDING REASON FILTER, after everything else. (A Cancellation Reason
  // strip was removed on the user's word, 2026-10-14: "I dont want this
  // grouping"; the column stays.)
  const pendingOk = (row: Rec) => !pendingReasonFilter || pendingReasonOf(row) === pendingReasonFilter;
  // A Missed PM filter picked before every Missed PM call was hidden would
  // empty the list with its chips gone: it is ignored while that box is ticked.
  const missedOk = (row: Rec) => !isPm || !missedPmFilter || pmHideRule.all || missedOf(row) === missedPmFilter;
  // THE PM HIDE RULES (Admin Config; the user, 2026-11-26 and -27: unsolved
  // Missed PM calls, and "have both Rules" -- every Missed PM call): left out of
  // this register while on. NO LINE SAYS HOW MANY (the user, 2026-11-27:
  // "Remove the line"); Admin Config -> PM Calls shows which rules are on.
  const [pmHideRule, setPmHideRule] = useState<PmHideRules>(NO_PM_HIDE);
  useEffect(() => {
    if (!isPm || !supabaseConfigured()) return;
    let live = true;
    getPmHideRules().then((v) => { if (live) setPmHideRule(v); }).catch(() => { /* rules unread: nothing hidden */ });
    return () => { live = false; };
  }, [isPm]);
  const ruleHides = (row: Rec) => isPm && row._pending !== true && hiddenByMissedPmRule(pmHideRule, row.regDate, row.addedOn, row.callState);
  const visibleRows = useMemo(
    () => listedRows.filter((row) => pendingOk(row) && missedOk(row) && !ruleHides(row)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listedRows, callDates, pendingReasonFilter, missedPmFilter, pmHideRule],
  );
  const countBy = (rows: Rec[], of: (row: Rec) => string) => {
    const c = new Map<string, number>();
    rows.forEach((row) => { const k = of(row); c.set(k, (c.get(k) ?? 0) + 1); });
    return [...c.entries()].map(([key, count]) => ({ key, count }));
  };
  // The chips count what the list can show: a call the PM hide rule leaves out
  // is not counted, or a chip would promise calls clicking it never gives.
  const pendingReasonCounts = useMemo(
    () => countBy(listedRows.filter((row) => !ruleHides(row)), pendingReasonOf),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listedRows, callDates, pmHideRule],
  );
  const missedPmCounts = useMemo(
    () => (isPm ? countBy(listedRows.filter((row) => !ruleHides(row)), missedOf) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listedRows, isPm, pmHideRule],
  );

  const refreshFromMasters = async (what: 'party' | 'product', ucns: string[], clear?: () => void) => {
    const list = ucns.map((u) => u.trim()).filter(Boolean);
    if (!list.length) return;
    const label = what === 'party' ? 'Party details (City, State)' : 'Product details (warranty, contract, item status as on the registration date)';
    if (list.length > 1 && !confirm(`Update the ${label} of ${list.length} calls from the masters?`)) return;
    setAllotBusy(true);
    const res = what === 'party' ? await refreshCallsParty(list) : await refreshCallsProduct(list);
    setAllotBusy(false);
    if (!res.ok) { setBanner({ tone: 'error', text: res.error ?? 'Could not update.' }); return; }
    const n = res.updated ?? 0;
    const unmatched = 'unmatched' in res ? Number(res.unmatched ?? 0) : 0;
    setBanner({ tone: 'ok', text: `${label}: ${n} of ${list.length} call${list.length === 1 ? '' : 's'} updated`
      + `${list.length - n - unmatched > 0 ? `, ${list.length - n - unmatched} already matched` : ''}`
      + `${unmatched ? `, ${unmatched} whose party is not in the Party Master (left as they were)` : ''}.` });
    clear?.();
    setPicked(new Set());
    void refresh();
  };

  const saveAllotment = async () => {
    const ucns = rowsWithRegion.filter((r) => picked.has(String(r.id)))
      .map((r) => String((r as Rec).ucn ?? '').trim()).filter(Boolean);
    if (!ucns.length || !allotTo) return;
    setAllotBusy(true);
    const res = await reallocateCalls(ucns, allotTo);
    setAllotBusy(false);
    // A PARTIAL move still moved some (finding 48): re-read so they show where they now are.
    if (!res.ok) { setBanner({ tone: 'error', text: res.error ?? 'Could not re-allot.' }); if (res.updated) void refresh(); return; }
    setBanner({ tone: 'ok', text: `${res.updated} call${res.updated === 1 ? '' : 's'} allotted to ${allotTo}.` });
    setPicked(new Set());
    setAllotTo('');
    void refresh();
  };

  const rowsWithRegion = useMemo(
    () => visibleRows.map((r) => {
      const d = callDates.get(String(r.ucn ?? ''));
      return {
        ...r,
        // REGION (2026-11-13): the latest visit's engineer, else the allottee.
        _region: regionFor(regionOf, d?.visitEngineer, r.allocatedTo),
        region: regionFor(regionOf, d?.visitEngineer, r.allocatedTo),
        firstAttendedOn: d?.firstAttendedOn ?? '',
        lastVisitOn: d?.lastVisitOn ?? '',
        solvedOn: d?.solvedOn ?? '',
        pendingReason: (d?.pendingReason ?? '').trim(),
        cancellationReason: cancellationReasonOf(r),
        cancelledByWho: cancelledByOf(r),
        missedPm: isPm && isMissedPm(r.regDate, r.addedOn),
        missedPmText: isPm && isMissedPm(r.regDate, r.addedOn) ? 'Yes' : '',
      };
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleRows, regionOf, callDates, userNameMap],
  );


  // How many of the loaded calls have been re-opened at least once.

  // More rows exist beyond what is loaded (only in the unfiltered browse set),
  // so the count is a lower bound — shown as "N+".
  const searching = !!(srch.q || srch.ucn || srch.serial || srch.partyName || srch.productName || srch.engineer || srch.status);
  const moreAvailable = configured && !searching && cached.filter((r) => r._synced).length >= loadLimit;
  // One definition, used by the header. The database pages in 800s; the sheet
  // has to be re-read, so it asks for 300 more and refreshes.
  const loadMore = () => {
    // Each Load more doubles what is loaded (2026-11-28).
    if (onDb) setLoadLimit((l) => l + nextLoad(l));
    else { const n = loadLimit + 300; setLoadLimit(n); void refresh(n); }
  };

  // Re-open a closed call: the Hotline's way back in when the fault returns or
  // a visit was entered against the wrong call.
  const reopenedCount = useMemo(() => cached.filter((r) => Number(r.reopenCount ?? 0) > 0).length, [cached]);
  // Audit Mode hides the Re-opened filters, so it also lets go of them: a
  // filter nobody can see must not go on narrowing the register.
  useEffect(() => {
    if (!audit.on) return;
    setReopenedOnly(false);
    if (srch.status === 'Reopened') setSrch1('status', '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audit.on]);
  const reopen = async (row: Rec) => {
    const ucn = String(row.ucn ?? '');
    if (!ucn) return;
    if (!confirm(`Re-open call ${ucn}? It goes back on the open list and is counted as re-opened.`)) return;
    const t0 = performance.now();
    const res = await reopenCall(ucn);
    logAudit({ action: 'calls.reopen', target: ucn, status: res.ok ? 'ok' : 'error', error: res.error, duration_ms: Math.round(performance.now() - t0) });
    if (!res.ok) { setBanner({ tone: 'error', text: `Could not re-open ${ucn}: ${res.error}` }); return; }
    setBanner({ tone: 'ok', text: `${ucn} re-opened.` });
    setDrawer(null);
    void refresh();
  };

  // "CLOSE CALL" WAS HERE AND IS GONE (the user, 2026-09-15: "Remove the Close
  // call option doesn't make sense"). It closed a call without a visit entry,
  // for the operational endings — the customer sorted it, the machine moved —
  // and read as Solved like any other closed call. What it produced was a call
  // whose own history says nobody ever went, indistinguishable afterwards from
  // one that was actually attended. The honest endings are both still here:
  // enter the visit that happened, or cancel a call that should not have been
  // raised. `closeCall` in `supabase.ts` is left in place; nothing calls it.

  // Withdraw a re-open: the call goes back to what its last visit said.
  const closeReopen = async (row: Rec) => {
    const ucn = String(row.ucn ?? '');
    if (!ucn) return;
    if (!confirm(`Close ${ucn} again? It goes back to “${String(row.lastStatus || 'Solved')}” — use this when the call was re-opened only to correct it, not visited.`)) return;
    const t0 = performance.now();
    const res = await closeReopenedCall(ucn);
    logAudit({ action: 'calls.close_reopen', target: ucn, status: res.ok ? 'ok' : 'error', error: res.error, duration_ms: Math.round(performance.now() - t0) });
    if (!res.ok) { setBanner({ tone: 'error', text: `Could not close ${ucn}: ${res.error}` }); return; }
    setBanner({ tone: 'ok', text: `${ucn} closed again.` });
    setDrawer(null);
    void refresh();
  };

  // ---- cancelling a call ---------------------------------------------------
  //
  // For a call that should not exist: raised twice, the customer rang back, it
  // went onto the wrong machine. Leaving it open for ever and closing it as
  // "Solved" are both lies the register then reports on.
  //
  // It is not a delete. The row keeps its UCN, its visits and its quality
  // records; it leaves the open list and reads as Cancelled. And it can be
  // restored, because a one-way action aimed at a whole register is a bad
  // thing to hand anybody.
  const cancel = async (row: Rec) => {
    const ucn = String(row.ucn ?? '');
    if (!ucn) return;
    const visited = String(row.lastStatus ?? '').trim() !== '';
    const reason = prompt(
      `Cancel call ${ucn}?\n\n`
      + `It keeps its UCN and everything recorded against it, leaves the open list, and reads as Cancelled. You can restore it.\n`
      + (visited ? `\nNOTE: this call has been visited (“${row.lastStatus}”). Cancelling does not remove that visit or anything consumed on it.\n` : '')
      + `\nWhy is it being cancelled?`,
    );
    if (reason === null) return;
    if (!reason.trim()) { setBanner({ tone: 'error', text: 'A cancellation needs a reason.' }); return; }
    const t0 = performance.now();
    const res = await cancelCall(ucn, reason.trim());
    logAudit({ action: 'calls.cancel', target: ucn, status: res.ok ? 'ok' : 'error', error: res.error, duration_ms: Math.round(performance.now() - t0) });
    if (!res.ok) { setBanner({ tone: 'error', text: `Could not cancel ${ucn}: ${res.error}` }); return; }
    setBanner({ tone: 'ok', text: `${ucn} cancelled — ${reason.trim()}` });
    setDrawer(null);
    void refresh();
  };

  const restore = async (row: Rec) => {
    const ucn = String(row.ucn ?? '');
    if (!ucn) return;
    if (!confirm(`Restore ${ucn}? It goes back to the state its visits say, and the cancellation stays on the record.`)) return;
    const t0 = performance.now();
    const res = await restoreCall(ucn);
    logAudit({ action: 'calls.restore', target: ucn, status: res.ok ? 'ok' : 'error', error: res.error, duration_ms: Math.round(performance.now() - t0) });
    if (!res.ok) { setBanner({ tone: 'error', text: `Could not restore ${ucn}: ${res.error}` }); return; }
    setBanner({ tone: 'ok', text: `${ucn} restored.` });
    setDrawer(null);
    void refresh();
  };

  // ---- ONE list of what can be done to a call, in ONE order ---------------
  //
  // These buttons appear in the row and again at the top of the call, and they
  // used to be written out twice — so they drifted: different order in each
  // place, a third order in the drawer's footer, and the two newest actions
  // (cancel / restore) in the row only. A button that moves depending on where
  // you opened the call is a button you have to read every time.
  //
  // So: this list is the order, everywhere. Destructive last. `run` is the same
  // in both places — closing the drawer first is a no-op when there isn't one.
  type CallAction = { key: string; icon: string; label: string; title: string; primary?: boolean; run: () => void };
  const callActions = (row: Rec): CallAction[] => ([
    { key: 'edit', icon: '✏️', label: 'Edit', title: 'Edit this call',
      show: canEditRow(row),
      run: () => setDrawer({ mode: 'edit', row }) },
    { key: 'visit', icon: '📝', label: 'Visit Entry', title: 'Visit Entry — record a visit against this call', primary: true,
      show: can(`${P}.report.visit`) && !row._pending && canWorkRow(row),
      run: () => { setDrawer(null); setReport(row); } },
    { key: 'spares', icon: '📦', label: 'Request Spares', title: 'Request spares against this call',
      show: can('spare.request') && !row._pending && canWorkRow(row),
      run: () => { setDrawer(null); setSpareFor(row); } },
    { key: 'reco', icon: '🧾', label: 'Reco', title: 'Reconcile — book spares consumed on this call',
      show: mayReco && !row._pending,
      run: () => gotoReco(row) },
    { key: 'reopen', icon: '↻', label: 'Re-open call', title: 'Put this closed call back on the open list',
      show: canReopen(row),
      run: () => void reopen(row) },
    { key: 'closeagain', icon: '🔒', label: 'Close again', title: 'The re-open was only to correct the call — put it back to closed without entering a visit',
      show: canCloseReopen(row),
      run: () => void closeReopen(row) },
    { key: 'cancel', icon: '🚫', label: 'Cancel call', title: 'Cancel this call — it should not exist',
      show: mayCancel && !row._pending && canCancelRow(row),
      run: () => void cancel(row) },
    { key: 'restore', icon: '♻️', label: 'Restore call', title: `Cancelled${row.cancelReason ? ` — ${row.cancelReason}` : ''}. Click to restore it.`,
      show: mayCancel && isCancelled(row),
      run: () => void restore(row) },
  ] as (CallAction & { show: boolean })[]).filter((a) => a.show);

  const actionsColumn: Column<Rec> = {
    // Icons, not words: the column has to fit four actions without stealing the
    // width the call itself needs. Every button keeps a title for its meaning.
    key: '_actions', header: '⚙', width: 138, sortable: false, wrap: false, align: 'center',
    render: (row) => (
      <div className="row act-row" onClick={(e) => e.stopPropagation()}>
        <button className="btn btn-sm btn-icon" title="View this call" onClick={() => setDrawer({ mode: 'view', row })}>👁</button>
        {callActions(row).map((a) => (
          <button key={a.key} className={`btn btn-sm btn-icon${a.primary ? ' btn-primary' : ''}`} title={a.title} onClick={a.run}>{a.icon}</button>
        ))}
        {isSolved(row) && !canReopen(row) && <span className="muted" title="Closed — Solved">🔒</span>}
        {row._pending && (can(config.createPerm ?? `${P}.create`) || can(`${P}.edit`)) && (
          <button className="btn btn-sm btn-icon btn-ghost" title="Discard this unsynced local call" onClick={() => discardOne(row)}>🗑</button>
        )}
      </div>
    ),
  };

  return (
    <div>
      <PageHeader
        onRefresh={() => void refresh()}
        refreshing={busy}
        syncedAt={lastSync}
        title={config.title}
        subtitle={config.subtitle}
        icon={config.icon}
        count={visibleRows.length}
        // A capped search is a lower bound too; Load more stays off while one
        // shows (it pages the browse set, not the search).
        countMore={moreAvailable || (searching && searchCapped)}
        moreAvailable={moreAvailable}
        // The count raises the question, so the answer sits beside it. It is
        // NOT also passed to the table — one Load more, in the place the number
        // that prompts it is read.
        onLoadMore={loadMore}
        loadingMore={busy}
        status={
          <>
            <span
              className={`conn-dot ${scope.all ? 'conn-on' : 'conn-off'}`}
              title={scope.all ? 'You can view all calls' : scope.isManager ? `Your team: ${scope.reports.join(', ')}` : 'You see only calls allotted to you'}
            >
              {scopeLabel(scope)}
            </span>
            <span
              className={`conn-dot ${configured ? 'conn-on' : 'conn-off'}`}
              title={source === 'db' ? 'Reading from the Supabase database' : source === 'sheet' ? 'Reading from the Google Sheet' : 'Not connected'}
            >
              {source === 'db' ? '● Database connected' : source === 'sheet' ? '● Sheet connected' : '○ Not connected'}
            </span>
            {/* NO "synced Xs ago" here (the user, 2026-11-27: "Remove Duplicate
                Info"): the same time already reads beside Refresh (syncedAt). */}
          </>
        }
        actions={
          can(config.createPerm ?? `${P}.create`) && (
            <button
              className="btn btn-primary"
              onClick={() => { setPrefill(undefined); setPrefillKey((k) => k + 1); setPendingRow(null); setDrawer({ mode: 'create' }); }}
            >
              + New {config.singular}
            </button>
          )
        }
      />

      {banner && (
        <div className={`sheet-banner sheet-banner-${banner.tone}`}>
          <span>{banner.text}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setBanner(null)}>✕</button>
        </div>
      )}

      <FacetChips
        options={engineerCounts}
        value={engineerFilter}
        onChange={setEngineerFilter}
        allLabel="All engineers"
        blankLabel="— not allotted —"
        title="Engineer"
        storeKey={`calls.${config.callType}.engineer`}
        more={moreAvailable || (searching && searchCapped)}
      />
      <FacetChips
        options={pendingReasonCounts}
        value={pendingReasonFilter}
        onChange={setPendingReasonFilter}
        allLabel="All calls"
        blankLabel="— no pending reason —"
        title="Call Pending Reason"
        storeKey={`calls.${config.callType}.pendingReason`}
        more={moreAvailable || (searching && searchCapped)}
      />
      {/* THE MISSED PM GROUPING GOES WITH THEM (the user, 2026-11-27: "This should
          hide the Missed PM Grouping as well"): with every Missed PM call hidden
          there is nothing for the chips to pick. With only the unsolved or
          cancelled box ticked, solved ones are still on screen, so the chips stay. */}
      {isPm && !pmHideRule.all && (
        <FacetChips
          options={missedPmCounts}
          value={missedPmFilter}
          onChange={setMissedPmFilter}
          allLabel="All calls"
          title="Missed PM"
          storeKey={`calls.${config.callType}.missedPm`}
          more={moreAvailable || (searching && searchCapped)}
        />
      )}

      {allotBlocked && (
        <p className="muted" style={{ margin: '4px 2px 0', fontSize: 12.5 }}>
          Re-allocating a call needs the <b>{ACTIONS.find((a) => a.key === `${P}.allot`)?.label ?? `${P}.allot`}</b> permission,
          which your role does not have — an administrator can grant it under Roles &amp; Permissions.
        </p>
      )}

      <DataTable<Rec>
        columns={[actionsColumn, ...columnsFor(config.tab)]}
        allFields={allFieldsFor(config.tab)}
        rows={rowsWithRegion}
        getRowId={(r) => r.id}
        selectable={mayAllot || mayRefresh || mayBulkClose}
        selected={picked}
        onSelectedChange={setPicked}
        bulkBar={(ids, clear) => {
          const ucns = rowsWithRegion.filter((r) => ids.includes(String(r.id))).map((r) => String((r as Rec).ucn ?? ''));
          return (
            <>
              <b>{ids.length} selected</b>
              {mayAllot && (
                <>
                  <span className="muted">Allot to</span>
                  <SelectPicker value={allotTo} onChange={setAllotTo} disabled={allotBusy}
                    placeholder="— choose an engineer —" options={allotTeam.names} />
                  <button className="btn btn-primary btn-sm" disabled={!allotTo || allotBusy} onClick={() => void saveAllotment()}>
                    {allotBusy ? 'Saving…' : `Save ${ids.length}`}
                  </button>
                </>
              )}
              {mayRefresh && (
                <>
                  <button className="btn btn-sm" disabled={allotBusy} title="Update City and State from the Party Master"
                    onClick={() => void refreshFromMasters('party', ucns, clear)}>🏢 Update Party Details</button>
                  <button className="btn btn-sm" disabled={allotBusy} title="Update Warranty, Contract and Item Status as on each call's registration date"
                    onClick={() => void refreshFromMasters('product', ucns, clear)}>🛡️ Update Product Details</button>
                </>
              )}
              {mayBulkClose && (
                <button className="btn btn-primary btn-sm" disabled={allotBusy}
                  title="One visit form for all the selected calls of one customer: a visit is saved on each, pointing at the same manual report"
                  onClick={() => startBulkClose(rowsWithRegion.filter((r) => ids.includes(String(r.id))) as Rec[])}>✅ Bulk close</button>
              )}
              <button className="btn btn-ghost btn-sm" disabled={allotBusy} onClick={clear}>Clear</button>
            </>
          );
        }}
        storageKey={config.storageKey}
        // Region, engineer, call status — in any order, up to three deep.
        groupable={[
          { key: '_region', label: 'Region' },
          { key: 'allocatedTo', label: 'Engineer' },
          { key: 'callState', label: 'Call Status' },
        ]}
        rowsBeforeScroll={12}
        // The footer count and group headings are lower bounds for a capped
        // search too. No Load more appears: this table is given no onLoadMore.
        moreAvailable={moreAvailable || (searching && searchCapped)}
        onRowClick={(r) => setDrawer({ mode: 'view', row: r })}
        emptyText={configured ? `No ${config.singular.toLowerCase()}s yet. Click “New ${config.singular}”.` : 'Connect the Google Sheet in Settings to load calls, or add one now (saved locally).'}
        toolbar={
          <Toolbar>
            {/* ALL ON ONE ROW (the user, 2026-11-28: "Move all Filters to 1 Row -
                Applicable to Field, PM, Installation Calls"): compact boxes that
                do not wrap among themselves on a wide screen. */}
            <div className="call-search call-search-compact">
              <input className="input" placeholder="UCN No" value={srch.ucn} onChange={(e) => setSrch1('ucn', e.target.value)} />
              {/* PRODUCT, picked from the Product list (the user, 2026-11-27): the
                  same stored list the call form offers, matched whole. */}
              <SelectPicker className="call-search-product" value={srch.productName} onChange={(v) => setSrch1('productName', v)}
                placeholder="Product" options={productNames} />
              <input className="input" placeholder="Serial" value={srch.serial} onChange={(e) => setSrch1('serial', e.target.value)} />
              <input className="input" placeholder="Party" value={srch.partyName} onChange={(e) => setSrch1('partyName', e.target.value)} />
              {/* ENGINEER, PICKED FROM A LIST (the user, 2026-11-27): the names this
                  person may allot to -- every active engineer for an office role,
                  the team for a manager -- matched whole on the server. */}
              <SelectPicker className="call-search-engineer" value={srch.engineer} onChange={(v) => setSrch1('engineer', v)}
                placeholder="Engineer" options={allotTeam.names} />
              {/* CALL STATUS, picked from a list (the user, 2026-11-27): the state
                  the register shows, matched on the server across the register. */}
              <SelectPicker className="call-search-status" value={srch.status} onChange={(v) => setSrch1('status', v)}
                placeholder="Call Status" options={audit.on ? CALL_STATUS_PICK.filter((o) => o.value !== 'Reopened') : CALL_STATUS_PICK} />
              <input className="input call-search-global" placeholder="🔎 Global" value={srch.q} onChange={(e) => setSrch1('q', e.target.value)} />
            </div>
            <button
              className={`chip ${openOnly ? 'chip-on' : ''}`}
              onClick={() => setOpenOnly((o) => !o)}
              title={openOnly ? 'Showing only open calls — click to include closed (Solved) ones' : 'Showing all calls — click to hide closed ones'}
            >
              {openOnly ? '🔵 Open only' : '⚪ All calls'}
            </button>
            {/* Hidden while Audit Mode is on (the user, 2026-12-04). */}
            {!audit.on && (
              <button
                className={`chip ${reopenedOnly ? 'chip-on' : ''}`}
                onClick={() => setReopenedOnly((o) => !o)}
                title="Calls that were closed and put back on the list"
              >
                ↻ Re-opened{reopenedCount ? <b>{reopenedCount}</b> : null}
              </button>
            )}
            <button className="btn btn-sm btn-ghost" onClick={resetFilters} disabled={!filtersSet}
              title="Clear every search and filter on this register">
              ✕ Reset
            </button>
            {pendingCount > 0 && (
              <button className="btn btn-sm btn-primary" onClick={() => void syncPending()} disabled={busy || !configured}>
                ⇪ Sync {pendingCount} pending
              </button>
            )}
            {pendingCount > 0 && (
              <button className="btn btn-sm" onClick={discardPending} disabled={busy} title="Discard unsynced local calls">
                🗑 Discard {pendingCount}
              </button>
            )}
            {/* Scope, connection and last sync have gone to the page header:
                they are facts about the screen, not controls, and three of them
                sitting among the buttons pushed Group, Filters and Export to
                the edge. The scope chip also read "All calls" right beside the
                open-only chip reading "All calls", which meant two different
                things in the same row. */}
            <div className="spacer" />
            <button
              className="btn btn-sm"
              onClick={() =>
                csvExport(config.csvName, columnsFor(config.tab).filter((c) => c.key[0] !== '_').map((c) => ({ key: c.key, header: c.header })), rowsWithRegion as unknown as Record<string, unknown>[], searching ? searchScope(searchCapped) : partial(moreAvailable))
              }
            >
              ⭳ Export CSV
            </button>
          </Toolbar>
        }
      />

      <Drawer
        open={!!drawer}
        onClose={() => setDrawer(null)}
        title={
          drawer?.mode === 'create' ? `New ${config.singular}`
            : drawer?.mode === 'edit' ? `Edit ${String(drawer.row?.ucn ?? 'Call')}`
              : `${config.singular} ${String(drawer?.row?.ucn ?? '')}`
        }
        width={760}
      >
        {drawer && (
          <>
            {drawer.row?._pending && (
              <div className="detail-hint" style={{ color: 'var(--warning, #b45309)' }}>
                ⏳ Saved locally, not yet in the sheet. Use “Sync {pendingCount} pending” once a sheet is connected.
              </div>
            )}
            {/* The call's actions — the SAME list, in the same order, as the row.
                They used to be here AND in the form's footer, in two different
                orders; one place is enough and two was worse than one. */}
            {/* THE CALL'S STATUS, FIRST AND HIGHLIGHTED (the user, 2026-10-14:
                "Add the call status in this view. Highlight the Status"): the
                same chip and colour as the register, large, with what it is
                pending on or why it was cancelled beside it. */}
            {drawer.mode === 'view' && drawer.row && !(drawer.row as Rec)._pending && (
              <div className="call-status-hero">
                <span className="call-status-hero-label">Call Status</span>
                <StateBadge
                  state={String((drawer.row as Rec).callState ?? '')}
                  label={callStatusText((drawer.row as Rec).callState, (drawer.row as Rec).lastStatus) || 'Unattended'}
                />
                {/* THE MISSED PM FLAG in the opened call too (the user, 2026-10-16). */}
                {isPm && isMissedPm((drawer.row as Rec).regDate, (drawer.row as Rec).addedOn) && (
                  <span className="missed-pm-flag missed-pm-flag-lg" title={MISSED_PM_TITLE}>{MISSED_PM_LABEL}</span>
                )}
                {cancellationReasonOf(drawer.row as Rec)
                  ? <span className="call-status-hero-why">Cancelled {formatDayTime((drawer.row as Rec).cancelledAt)} — {cancellationReasonOf(drawer.row as Rec)}</span>
                  : pendingReasonOf(drawer.row as Rec)
                    ? <span className="call-status-hero-why">Pending: {pendingReasonOf(drawer.row as Rec)}</span>
                    : null}
                {/* THE SIGNED REPORT, ON THE STATUS ROW (the user, 2026-11-28:
                    "move the Service Report to the Same row as Call Status";
                    Field, Installation and PM -- one screen). It says WHICH
                    visit filed it, since a call closed twice has a later visit
                    that filed none. Pushed to the row's right end. */}
                <span className="call-status-hero-gap" />
                <span className="svc-pair">
                {drawerClosed && svcReport && (
                  <button
                    type="button"
                    className="svc-report-link"
                    style={{ alignSelf: 'center' }}
                    onClick={() => setPreview({
                      url: svcReport.url,
                      title: `Service Report — ${String(drawer.row?.ucn ?? '')}`,
                      subtitle: [svcReport.visitAt ? `Visit ${fmtLongDate(svcReport.visitAt)}` : '', svcReport.engineer, svcReport.status]
                        .filter(Boolean).join(' · '),
                    })}
                    title={`Show the signed service report${svcReport.engineer ? ` filed by ${svcReport.engineer}` : ''}`}
                  >
                    📄 Service Report{svcReport.visitAt ? ` · ${fmtLongDate(svcReport.visitAt)}` : ''}
                  </button>
                )}
                {/* OPEN IT IN DRIVE ITSELF (the user, 2026-11-28: "Add one more
                    link to open it in Drive Directly. Next to the Service
                    Report - Add it with Drive Symbol"). Only for a Drive
                    address -- a report kept anywhere else is opened by the
                    button beside it. A new tab, never this one. */}
                {drawerClosed && svcReport && isDriveUrl(svcReport.url) && (
                  <a className="svc-report-link svc-drive-link" style={{ alignSelf: 'center' }}
                    href={safeUrl(svcReport.url)} target="_blank" rel="noopener noreferrer"
                    title="Open the service report in Google Drive, in a new tab">
                    <DriveIcon /> Report
                  </a>
                )}
                </span>
                {drawerClosed && !svcReport && (
                  <span className="muted" style={{ alignSelf: 'center', fontSize: 12.5 }}>
                    {svcReportBusy ? 'Looking for the service report…' : '📄 No service report was filed on this call.'}
                  </span>
                )}
              </div>
            )}
            {drawer.mode === 'view' && callActions(drawer.row as Rec).length > 0 && (
              <div className="call-actions-top">
                {callActions(drawer.row as Rec).map((a) => (
                  <button key={a.key} className={`btn btn-sm${a.primary ? ' btn-primary' : ''}`} title={a.title} onClick={a.run}>
                    {a.icon} {a.label}
                  </button>
                ))}
                {isSolved(drawer.row as Rec) && <span className="muted" style={{ alignSelf: 'center' }}>🔒 Closed — {String((drawer.row as Rec).lastStatus || 'Solved')}</span>}
              </div>
            )}
            {drawer.mode === 'create' && configured && (
              <ProductLookup
                onPick={(p, partyEngineer) => {
                  setPrefill(productToCallPrefill(p, partyEngineer)); setPrefillKey((k) => k + 1);
                }}
                onPartyPick={(party, serviceEngineer) => {
                  setPrefill(partyToCallPrefill({ partyName: party, serviceEngineer }));
                  setPrefillKey((k) => k + 1);
                }}
              />
            )}
            <SchemaForm
              key={drawer.mode === 'create' ? `create-${prefillKey}` : String(drawer.row?.id)}
              sectionOrderKey="callform"
              collapsible
              emphasisSections={[VIGILANCE_SECTION]}
              // IN THEIR OWN SECTIONS (the user, 2026-09-30: "Move the Update
              // Party Details to the respective section. I don't need the button
              // at the top or the Actions column in the table"). Viewing a saved
              // call only; hidden while Audit Mode is ON (mayRefresh).
              sectionActions={drawer.mode === 'view' && mayRefresh && drawer.row && !(drawer.row as Rec)._pending ? {
                'Customer & Product': (
                  <button type="button" className="btn btn-sm" title="Update City and State from the Party Master"
                    onClick={() => { const r = drawer.row as Rec; setDrawer(null); void refreshFromMasters('party', [String(r.ucn ?? '')]); }}>
                    🏢 Update Party Details
                  </button>
                ),
                'Warranty & Contract': (
                  <button type="button" className="btn btn-sm" title="Update Warranty, Contract and Item Status as on the call's registration date"
                    onClick={() => { const r = drawer.row as Rec; setDrawer(null); void refreshFromMasters('product', [String(r.ucn ?? '')]); }}>
                    🛡️ Update Product Details
                  </button>
                ),
              } : undefined}
              // THREE COLUMNS (the user, 2026-09-15: "Make it 3 columns ...
              // Minimize the no of rows"). The drawer was two fields wide and
              // ran to a phone-screen-and-a-half of scrolling for a record
              // somebody wants to take in at a glance; a third column removes
              // about a third of the rows without shrinking anything.
              columns={3}
              fields={lockByRight(injectMasters(
                drawer.mode === 'create' ? buildCreateFields(prefill) : drawer.mode === 'view' ? viewOnlyFields() : viewFields(),
                // Suggestions belong to the act of registering. See the note in
                // `callFields.tsx`.
                { suggest: drawer.mode === 'create' },
              ))}
              initial={drawer.mode === 'create'
                ? { complaintDate: todayISO(), breakdownDate: todayISO(), ...(prefill ?? {}) }
                : ({
                  ...drawer.row,
                  // DAY-FIRST, THROUGH THE ONE FORMATTER, and only where the
                  // form cannot be submitted. A native date input renders in
                  // the BROWSER'S locale, so this drawer showed a registration
                  // date as `2026-09-12` beside a complaint date as
                  // `09/11/2026` — and 09/11 is either 9 November or 11
                  // September depending on who is reading it. On an edit the
                  // value stays as the input expects it, because a formatted
                  // string in a field that can be saved is a corrupted date.
                  ...(drawer.mode === 'view' ? {
                    regDate: formatDay(drawer.row?.regDate),
                    complaintDate: formatDay(drawer.row?.complaintDate),
                    breakdownDate: formatDay(drawer.row?.breakdownDate),
                  } : {}),
                  // The row carries the UUID; the form shows the person. A call
                  // loaded before the stamp existed has none, and says so
                  // rather than showing a blank box.
                  registeredBy: drawer.row?.createdBy
                    ? nameForUserId(String(drawer.row.createdBy), userNameMap)
                    : '— not recorded (registered before this was kept) —',
                  actuallyRegisteredBy: drawer.row?.actualCreatedBy
                    ? nameForUserId(String(drawer.row.actualCreatedBy), userNameMap)
                    : '— not recorded (registered before this was kept) —',
                } as unknown as FormValues)}
              readOnly={drawer.mode === 'view'}
              submitLabel={busy ? 'Saving…' : drawer.mode === 'edit' ? 'Save Changes' : `Register ${config.singular}`}
              onSubmit={drawer.mode === 'edit' ? handleEdit : handleCreate}
              onCancel={() => setDrawer(null)}
            />
            {drawer.mode === 'view' && !drawer.row?._pending && (drawer.row?.callNumber || drawer.row?.ucn) && (
              <CallAssociations
                callNumber={String(drawer.row.callNumber || drawer.row.ucn)}
                product={String(drawer.row.productName ?? '')}
                complaint={String(drawer.row.standardComplaint ?? '')}
                reported={String(drawer.row.complaintReported ?? '')}
                solved={isSolved(drawer.row as Rec)}
              />
            )}
          </>
        )}
      </Drawer>

      <CallReportDrawer
        call={bulkClose?.[0] ?? null}
        bulk={bulkClose ?? undefined}
        open={!!bulkClose}
        onClose={() => setBulkClose(null)}
        onSaved={(_mode, ucns) => { setPicked(new Set()); setBanner({ tone: 'ok', text: `Visit saved on each call, one manual report for all: ${ucns}.` }); }}
      />

      <CallReportDrawer
        call={report}
        open={!!report}
        onClose={() => setReport(null)}
        onSaved={(mode, ucn) => setBanner({ tone: 'ok', text: `Call ${ucn} report ${mode === 'appended' ? 'added to' : 'updated in'} Reporting-N.` })}
      />

      {preview && (
        <DocPreview
          url={preview.url}
          title={preview.title}
          subtitle={preview.subtitle}
          onClose={() => setPreview(null)}
        />
      )}

      <SpareRequestDrawer
        call={spareFor}
        open={!!spareFor}
        onClose={() => setSpareFor(null)}
        onSaved={(ucn, _uid, _orNo, visitError) => setBanner(visitError
          ? { tone: 'error', text: `Spare request submitted for ${ucn}, but its visit entry was not added: ${visitError}` }
          : { tone: 'ok', text: `Spare request submitted for ${ucn}. Track it under Spares → Spare Requests.` })}
      />
    </div>
  );
}
