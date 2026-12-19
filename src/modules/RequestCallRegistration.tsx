import { useComplaints } from '../lib/useComplaints';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { SelectPicker } from '../components/ui/SelectPicker';
import { PageHeader, Drawer, Toolbar, SearchBox, Modal } from '../components/ui/ui';
import { DataTable, type Column } from '../components/table/DataTable';
import { addCallRequestBatch, addCallRequestV2, listCallRequests, sbPartyInfo, sbProductBySerial, supabaseConfigured,
         updateCallRequest, callRequestEditableKeys, unmapCallRequest, sbKycByParties, kycKeyFor,
         type CallRequestItem } from '../lib/supabase';
import { csvExport, timeAgo, fmtDateTime, fmtLongDate } from '../lib/format';
import { listPartyItems, uploadToDrive, MAX_UPLOAD_BYTES } from '../lib/sheets';
import type { DriveFolder } from '../lib/drivefolders';
import { logAudit } from '../lib/audit';
import { useAuth } from '../lib/auth';
import { useArrivingFilter } from '../lib/arriveWith';
import { isKycVerified } from '../lib/kyc';
import { useTeamEngineers } from '../lib/access';
import { useMaster } from '../lib/masters';
import { PickList } from '../components/ui/PickList';
import { machineRowProblem, productPlaceholder } from '../lib/callrequest';
import { sbSearchPartiesForCall, sbSearchPartiesForInstall, partyOwnsNoMachine, sbSearchMachines, type MachineHit } from '../lib/supabase';
import { SupportingDocs } from './CallAssociations';
import { todayISO } from '../lib/format';
import { formatDay } from '../lib/dates';
import './fieldcalls.css';
import { Ucn } from '../lib/callstate';
import { useCallStates, callStateFor } from '../lib/callstates';
import { partial } from '../lib/exportscope';
import { isSysColumn } from '../lib/syscols';
import { MachineRegisterNote } from '../components/machine/MachineRegisterNote';
import { safeUrl } from '../lib/safeUrl';

// ===========================================================================
// REQUEST CALL REGISTRATION — the register of every request raised, whatever
// became of it (Pending / Mapped / Registered / Cancelled), with "New Request"
// raising one. The Hotline actions a pending request in Pending Registrations.
//
// The form below writes to Supabase `call_requests`. It adapts to call type
// (Installation vs Other). Up to 5 calls per request — a call is a
// Product + Serial No + Standard Complaint + Reported Problem group. Every
// group becomes its own row sharing the REQID (UniqueID = REQID-Product-Serial).
// ===========================================================================

const MAX_ITEMS = 5;
const blank = {
  callType: 'FIELD', partyName: '', state: '', city: '', address: '',
  customerContactDetails: '', customerContactNumber: '',
  callAttended: '', attendedDate: '', planDate: '', additionalComments: '',
};
type Form = typeof blank;
type Item = CallRequestItem;
type Doc = { name: string; url: string } | null;
type Docs = { installationReport: Doc; kyc: Doc };
const blankItem = (install = false): Item => ({
  product: '', serial: '', party: '', city: '', state: '', address: '',
  contactDetails: '', contactNumber: '',
  standardComplaint: install ? 'INSTALLATION CALL' : '',
  reportedProblem: install ? 'INSTALLATION CALL' : '',
});


type Row = Record<string, unknown> & { id: string };

const STATUS_TONE: Record<string, string> = {
  Pending: 'badge-warning', Mapped: 'badge-info', Registered: 'badge-success', Cancelled: 'badge-neutral',
};
const STATUSES = ['', 'Pending', 'Registered', 'Mapped', 'Cancelled'];

// THE TWO DOCUMENT FIELDS ARE LINKS, so they open (the user, 2026-10-05: "make
// the reports and KYC clickable"). Each holds the Drive link the request form
// stored; a cell may carry more than one, and anything that is not a link is
// shown as written rather than dressed up as one.
const DOC_KEYS = new Set(['installationReport', 'kyc']);
const URL_RE = /https?:\/\/[^\s,;]+/g;
function LinkCell({ value }: { value: unknown }) {
  const text = String(value ?? '').trim();
  const urls = text.match(URL_RE) ?? [];
  if (!urls.length) return <>{text}</>;
  return (
    <span style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
      {urls.map((u, i) => (
        <a key={u + i} href={safeUrl(u)} target="_blank" rel="noreferrer" title={u}
          onClick={(e) => e.stopPropagation()}>📎 Open{urls.length > 1 ? ` ${i + 1}` : ''}</a>
      ))}
    </span>
  );
}

const COLUMNS: Column<Row>[] = [
  { key: 'submittedAt', header: 'Requested', width: 160, wrap: false, render: (r) => fmtDateTime(r.submittedAt) },
  { key: 'reqid', header: 'REQID', width: 90, wrap: false },
  {
    key: 'status', header: 'Status', width: 110, wrap: false,
    render: (r) => {
      const st = String(r.status ?? 'Pending');
      return <span className={`badge ${STATUS_TONE[st] ?? 'badge-neutral'}`} title={String(r.cancelReason || r.actionedBy || '')}>{st}</span>;
    },
  },
  { key: 'ucn', header: 'UCN', width: 130, wrap: false, render: (r) => <Ucn ucn={r.ucn} state={callStateFor(r.ucn)} /> },
  { key: 'engineer', header: 'Engineer', width: 150 },
  { key: 'callType', header: 'Call Type', width: 120, wrap: false },
  { key: 'partyName', header: 'Party', width: 210 },
  { key: 'city', header: 'City', width: 110 },
  { key: 'product', header: 'Product', width: 130 },
  { key: 'serial', header: 'Serial', width: 90, wrap: false },
  { key: 'standardComplaint', header: 'Standard Complaint', width: 180 },
  { key: 'reportedProblem', header: 'Reported Problem', width: 220 },
  { key: 'planDate', header: 'Plan Date', width: 120, wrap: false, render: (r) => fmtLongDate(r.planDate) },
];

// REQUEST REGISTRATION v2 (0475, the user 2026-11-13): the same screen, with
// v2's own key (RQ2-yymm-nnnn, the "True Key") and, when the call was
// attended, a Call Pending Reason that goes into Req_VisitTable. Opened only by
// an administrator (`admin: true`); it lists only v2 requests.
export function RequestCallRegistration({ v2 = false }: { v2?: boolean } = {}) {
  const { can } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<Row | null>(null);
  // CORRECTING A REQUEST. The draft is separate from the row on screen so a
  // failed save leaves the register showing what is actually stored, rather
  // than what somebody typed.
  // ARRIVING FROM MY WORKLOAD. The Commercial card sends the slice it counted —
  // pending installations, split by whether the customer is KYC verified — and
  // a card that landed on the right page with the wrong list is a click
  // half-kept, which reads as the list somebody asked for.
  const [callType, setCallType] = useState('');
  const [kycFilter, setKycFilter] = useState('');
  useArrivingFilter<string>('status', setStatus);
  useArrivingFilter<string>('callType', setCallType);
  useArrivingFilter<string>('kyc', setKycFilter);
  // KYC PER CUSTOMER, beside the request. Commercial's question about an
  // installation is whether the customer is cleared; a list without it sends
  // somebody to a second screen per row. One request for the whole page.
  const [kycBy, setKycBy] = useState<Map<string, { status: string; docs: unknown }>>(new Map());
  const [editing, setEditing] = useState(false);
  const [editRow, setEditRow] = useState<Row | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(
    supabaseConfigured() ? null : { tone: 'info', text: 'Connect the database in Settings to load requests.' },
  );


  // The register is read newest-first in pages. `limit` is what "Load more"
  // raises; it is a lower bound on what exists, not a page size.
  const SYNC_KEY = 'rithi.sync.callRequests';
  const [limit, setLimit] = useState(2000);
  const [lastSync, setLastSync] = useState(() => { try { return localStorage.getItem(SYNC_KEY) ?? ''; } catch { return ''; } });

  const load = async (n = limit) => {
    if (!supabaseConfigured()) return;
    setBusy(true);
    try {
      const r = await listCallRequests(n);
      setRows(r.map((x, i) => ({ ...x, id: String(x.id ?? i) })) as Row[]);
      // AFTER the rows, and never blocking them: KYC is context beside a
      // request, not the request itself, so a failed lookup leaves the column
      // blank rather than taking the register down.
      void sbKycByParties(r.map((x) => String(x.partyName ?? ''))).then(setKycBy).catch(() => { /* blank */ });
      const now = new Date().toISOString();
      try { localStorage.setItem(SYNC_KEY, now); } catch { /* ignore */ }
      setLastSync(now);
      setMsg(null);
    } catch (e) {
      setMsg({ tone: 'error', text: `Load failed: ${e instanceof Error ? e.message : String(e)}` });
    } finally { setBusy(false); }
  };
  useEffect(() => { void load(limit); /* eslint-disable-next-line */ }, [limit]);

  // More exist beyond what is loaded. That holds for a FILTERED view as much as
  // an unfiltered one: a match can be among the requests not loaded yet.
  const moreAvailable = rows.length >= limit;

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) =>
      (!v2 || String(r.trueKey ?? '') !== '') &&
      (!status || String(r.status ?? '') === status) &&
      // `INSTALL%` is the same test the UCN generator and the call router use
      // (0001, 0040), so "INSTALLATION" and "INSTALLATION CALL" are one thing
      // here as they are everywhere else.
      (!callType || String(r.callType ?? '').toUpperCase().startsWith(callType.toUpperCase())) &&
      (!kycFilter || matchesKyc(r)) &&
      (!needle || ['trueKey', 'reqid', 'ucn', 'engineer', 'partyName', 'city', 'product', 'serial', 'reportedProblem', 'standardComplaint'].some(
        (k) => String(r[k] ?? '').toLowerCase().includes(needle),
      )),
    );
  }, [rows, q, status, callType, kycFilter, kycBy, v2]);

  // The UCNs on screen, coloured by their calls' status (the standing rule,
  // 2026-09-06). This register does not carry the state — a spare line knows
  // the UCN it was raised against, not what happened to that call — so they
  // are looked up in ONE request and shared. A UCN whose state has not arrived,
  // or that this reader may not see, stays uncoloured rather than guessed.
  useCallStates(visible.map((r) => String((r as { ucn?: unknown }).ucn ?? '')).filter(Boolean));

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    rows.forEach((r) => { const s = String(r.status ?? 'Pending'); c[s] = (c[s] ?? 0) + 1; });
    return c;
  }, [rows]);

  // PENDING IS THE EDITABLE STATE. Anything else means the request has been
  // answered — registered as a call, mapped to one, or cancelled — and the
  // answer is what the rest of the system reads.
  const kycFor = (r: Row) => kycBy.get(kycKeyFor(String(r.partyName ?? '')));
  // THE CUSTOMER'S KYC, ON THE ROW. Added here rather than in the module-level
  // list because it reads a map this screen loads; three answers, each with a
  // different next step.
  // Every field of the loaded rows stays offered in the Columns picker, as the
  // table derives it -- named as the drawer names them, with the two document
  // fields rendered as links.
  const extraFields = useMemo(() => {
    const ks = new Set<string>();
    rows.slice(0, 50).forEach((r) => Object.keys(r as Record<string, unknown>).forEach((k) => ks.add(k)));
    return [...ks].map((k) => ({
      key: k, header: LABELS[k],
      render: DOC_KEYS.has(k) ? (r: Row) => <LinkCell value={(r as Record<string, unknown>)[k]} /> : undefined,
    }));
  }, [rows]);
  const columnsWithKyc = useMemo<Column<Row>[]>(() => {
    const kyc: Column<Row> = {
      key: '_kyc', header: 'KYC', width: 120, wrap: false,
      render: (r) => {
        const hit = kycFor(r);
        if (!hit) return <span className="muted" title="No such customer on the Party Master">not on master</span>;
        return isKycVerified(hit.status)
          ? <span className="badge badge-success" title="Cleared for a Sale Entry and an installation call">✓ Verified</span>
          : <span className="badge badge-warning">{hit.status || 'Pending'}</span>;
      },
    };
    const at = COLUMNS.findIndex((c) => c.key === 'partyName');
    const cols = at < 0 ? [...COLUMNS, kyc] : [...COLUMNS.slice(0, at + 1), kyc, ...COLUMNS.slice(at + 1)];
    // v2: the True Key first -- the key of the request on this screen.
    return v2 ? [{ key: 'trueKey', header: 'True Key', width: 140, wrap: false } as Column<Row>, ...cols] : cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kycBy, v2]);

  // THREE ANSWERS, NOT TWO. "The Party Master has not got this customer" is a
  // different problem from "this customer is not verified yet", with a
  // different fix, and lumping them together sends somebody to verify a
  // customer who does not exist.
  const matchesKyc = (r: Row) => {
    const hit = kycFor(r);
    if (kycFilter === 'unknown') return !hit;
    if (kycFilter === 'verified') return !!hit && isKycVerified(hit.status);
    if (kycFilter === 'unverified') return !!hit && !isKycVerified(hit.status);
    return true;
  };

  const isPending = (r: Row) => {
    const st = String(r.status ?? 'Pending').trim().toLowerCase();
    return st === '' || st === 'pending';
  };

  // Back to Pending: the UCN is cleared and the request returns to the Pending
  // Registrations list. The call it was mapped to is not touched -- mapping
  // never wrote to it.
  const [unmapping, setUnmapping] = useState(false);
  const unmap = async () => {
    if (!detail) return;
    const ucn = String(detail.ucn ?? '');
    if (!confirm(`Unmap ${String(detail.reqid ?? 'this request')} from ${ucn || 'its call'} and put it back on the Pending list?\n\nThe call ${ucn} itself is not changed.`)) return;
    setUnmapping(true);
    const res = await unmapCallRequest(Number(detail.id));
    setUnmapping(false);
    if (!res.ok) { setMsg({ tone: 'error', text: res.error ?? 'Could not unmap the request.' }); return; }
    setDetail(null);
    setMsg({ tone: 'ok', text: `${String(detail.reqid ?? 'Request')} unmapped from ${ucn} — back on the Pending list.` });
    await load();
  };

  const saveDetail = async () => {
    if (!editRow || !detail) return;
    setSavingEdit(true);
    const res = await updateCallRequest(Number(detail.id), editRow);
    setSavingEdit(false);
    if (!res.ok) {
      // THE DATABASE'S OWN WORDS. 0232 refuses a correction to a request that
      // has become a call in a sentence written to be read; replacing it with
      // "Could not save" would throw away the only part that says why.
      setMsg({ tone: 'error', text: res.error ?? 'Could not save the correction.' });
      return;
    }
    const merged = { ...detail, ...editRow } as Row;
    setDetail(merged);
    setRows((rs) => rs.map((r) => (r.id === detail.id ? merged : r)));
    setEditing(false); setEditRow(null);
    setMsg({ tone: 'ok', text: `Request ${String(detail.reqid ?? '')} corrected.` });
  };

  return (
    <div>
      <PageHeader
        syncedAt={lastSync}
        onRefresh={() => void load()}
        refreshing={busy}
        title={v2 ? 'Request Registration v2' : 'Request Call Registration'}
        subtitle={v2
          ? 'Every request, keyed by its True Key (RQ2-yymm-nnnn). New requests are raised here. An attended request records its visit in Req_VisitTable, filed on the call when the request is registered.'
          : 'Every call registration request raised, and what became of it. New requests are raised on Request Registration v2.'}
        icon="📝"
        count={visible.length}
        // A FILTERED COUNT OVER A PARTIAL LOAD IS A LOWER BOUND TOO (finding 32).
        // "Waiting on KYC" opens this screen filtered to Pending, and a pending
        // request older than the newest 2,000 was counted on the card and simply
        // absent here, under a number with no "+".
        countMore={moreAvailable}
        // EVERYBODY RAISES ON v2 (0554, the user 2026-12-19: "Stop Mapping from
        // v1, and move all users to v2"): the button is v2's, for whoever may
        // raise a request; v1 points there, and the database refuses a v1 insert.
        actions={!can('request.create') ? undefined : v2
          ? <button className="btn btn-primary" onClick={() => setNewOpen(true)}>＋ New Request</button>
          : <Link className="btn btn-primary" to="/request-registration-v2">＋ New Request on v2</Link>}
      />

      {msg && (
        <div className={`sheet-banner sheet-banner-${msg.tone}`}>
          <span>{msg.text}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setMsg(null)}>✕</button>
        </div>
      )}

      <DataTable<Row>
        rows={visible}
        getRowId={(r) => r.id}
        storageKey="callRequests"
        rowsBeforeScroll={16}
        dense
        columns={columnsWithKyc}
        allFields={extraFields}
        onRowClick={(r) => setDetail(r)}
        onLoadMore={() => setLimit((l) => l * 2)}
        moreAvailable={moreAvailable}
        loadingMore={busy}
        emptyText={busy ? 'Loading…' : 'No requests yet — raise one with New Request.'}
        toolbar={
          <Toolbar>
            <SearchBox value={q} onChange={setQ} placeholder="REQID, UCN, party, product, serial, engineer…" />
            <div className="row">
              {STATUSES.map((s) => (
                <button key={s || 'all'} className={`chip ${status === s ? 'chip-on' : ''}`} onClick={() => setStatus(s)}>
                  {s || 'All'}{s && counts[s] ? <b>{counts[s]}{moreAvailable ? '+' : ''}</b> : null}
                </button>
              ))}
            </div>
            <button
              className="btn btn-sm"
              onClick={() => csvExport('call-requests.csv', COLUMNS.map((c) => ({ key: c.key, header: c.header })), visible as unknown as Record<string, unknown>[], partial(moreAvailable))}
            >
              ⭳ Export CSV
            </button>
          </Toolbar>
        }
      />

      <Drawer open={newOpen} onClose={() => setNewOpen(false)} title="New Call Registration Request" width={900}>
        <NewRequestForm v2={v2} onSaved={() => void load()} />
      </Drawer>

      <Drawer open={!!detail} onClose={() => { setDetail(null); setEditing(false); }}
              title={`Request ${String((v2 && detail?.trueKey) || detail?.reqid || '')}`} width={620}>
        {detail && (
          <div className="reg-detail-list">
            {/* CORRECTING A REQUEST (the user, 2026-09-22). A request is typed
                in the field, often from a phone, and the serial, the model or
                the customer is what is most often wrong; the only way to fix
                one was to cancel it and raise another, which loses the original
                timestamp and leaves two rows for one request.

                ONLY WHILE IT IS PENDING. Once it has become a call, the CALL
                carries the customer, the machine and the complaint, and it is
                what everything downstream reads — correcting the request
                afterwards would leave the two disagreeing about one machine.
                0232 enforces that in the database, because `cr_update` lets the
                person who raised a request write their own row and a rule that
                lives only here is one a direct API call walks past. */}
            <div className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 8 }}>
              {isPending(detail) ? (
                editing ? (
                  <>
                    <button className="btn btn-sm btn-primary" disabled={savingEdit}
                      onClick={() => void saveDetail()}>{savingEdit ? 'Saving…' : 'Save changes'}</button>
                    <button className="btn btn-sm" disabled={savingEdit}
                      onClick={() => { setEditing(false); setEditRow(null); }}>Cancel</button>
                  </>
                ) : (
                  <button className="btn btn-sm" onClick={() => { setEditRow({ ...detail }); setEditing(true); }}>
                    ✎ Correct this request
                  </button>
                )
              ) : (
                <>
                  <span className="muted" style={{ fontSize: 12 }}>
                    This request is <b>{String(detail.status ?? '')}</b>. The call carries these details now —
                    correct them on the call, where the change is recorded.
                  </span>
                  {/* UNMAP (the user, 2026-10-05: "I want to unmap this and put
                      it back on pending list"). Only a MAPPED request: a
                      Registered one created its call, a Cancelled one was closed
                      on purpose. The same permission as mapping it. */}
                  {String(detail.status ?? '').trim().toLowerCase() === 'mapped' && can('pending.register') && (
                    <button className="btn btn-sm" disabled={unmapping} onClick={() => void unmap()}
                      title="Clear the UCN and put this request back on the Pending list">
                      {unmapping ? 'Unmapping…' : '↩ Unmap'}
                    </button>
                  )}
                </>
              )}
            </div>

            {editing && editRow ? (
              callRequestEditableKeys().map((k) => (
                <div className="reg-detail-row" key={k}>
                  <div className="reg-detail-k">{LABELS[k] ?? k}</div>
                  <div className="reg-detail-v">
                    <input className="input" value={String(editRow[k] ?? '')}
                      type={k === 'planDate' ? 'date' : 'text'}
                      onChange={(e) => setEditRow((r) => r && ({ ...r, [k]: e.target.value }))} />
                  </div>
                </div>
              ))
            ) : (
            Object.entries(detail)
              .filter(([k, v]) => k !== 'id' && !k.startsWith('_') && !isSysColumn(k) && v != null && String(v).trim() !== '')
              .map(([k, v]) => (
                <div className="reg-detail-row" key={k}>
                  <div className="reg-detail-k">{LABELS[k] ?? k}</div>
                  <div className="reg-detail-v">{/^https?:\/\//.test(String(v).trim()) ? <LinkCell value={v} /> : String(v)}</div>
                </div>
              )))}
            {/* THE SUBMITTED REQUEST, not just the form. This drawer was missed
                when supporting documents were added to the request (reported
                2026-09-09): they reached the NEW-request form and the Pending
                Registrations pane, but not the view of a request already sent —
                which is the one somebody opens days later to ask what happened.
                Same component, same matching rule, everywhere the three fields
                exist. */}
            <SupportingDocs
              product={String(detail.product ?? '')}
              complaint={String(detail.standardComplaint ?? '')}
              reported={String(detail.reportedProblem ?? '')}
            />
          </div>
        )}
      </Drawer>
    </div>
  );
}

const LABELS: Record<string, string> = {
  reqid: 'REQID', uniqueKey: 'Unique ID', submittedAt: 'Requested', engineer: 'Engineer', email: 'Submitted by',
  callType: 'Call Type', partyName: 'Party Name', state: 'State', city: 'City', address: 'Address',
  product: 'Product', serial: 'Serial No', standardComplaint: 'Standard Complaint', reportedProblem: 'Reported Problem',
  customerContactDetails: 'Customer Contact Details', customerContactNumber: 'Customer Contact Number',
  installationReport: 'Installation Report', kyc: 'KYC', callAttended: 'Call Attended?', attendedDate: 'Attended Date',
  planDate: 'Plan Date', additionalComments: 'Additional Comments', ucn: 'UCN', status: 'Status',
  cancelReason: 'Cancel Reason', actionedBy: 'Actioned By', actionedAt: 'Actioned At',
};

// The Visit Report's own spellings (STATUS_OPTIONS in CallReporting.tsx); the
// database refuses any other (0476).
const V2_STATUSES = ['Unsolved', 'Solved - Report Pending'];
// SOLVED - REPORT PENDING CARRIES ITS OWN REASON, LOCKED (0478, the user
// 2026-11-13: "Solved - Report Pending should set the Call Pending Reason to
// REPORT PENDING and Lock it"). The database writes it whatever is sent.
const REPORT_PENDING_STATUS = 'Solved - Report Pending';
const REPORT_PENDING_REASON = 'REPORT PENDING';

function NewRequestForm({ onSaved, v2 = false }: { onSaved: () => void; v2?: boolean }) {
  const { user } = useAuth();
  // v2 (0475): when attended, the Call Pending Reason -- the Visit Report's own
  // list, mandatory -- and (0476, the user 2026-11-13: "Show Call Status, But
  // Limit the Options to Unsolved and Solved Report Pending") the Call Status,
  // Unsolved by default. The engineer (the requester) is fixed by the database.
  const pendingReasons = useMaster('pendingreason');
  const [pendingReason, setPendingReason] = useState('');
  const [callStatus, setCallStatus] = useState(V2_STATUSES[0]);
  // SAME FOR ALL CALLS, OR PER CALL (0482, the user 2026-11-13: "Call Attended?
  // and its associated fields should move into the Call Specific Field. But the
  // user should have the option to make it as a Common Entry for all, or per
  // Call ... A Table Maybe"). v2 only. Per call keeps each call's answers on
  // the call item itself, so adding or removing a call cannot misalign them.
  // OFF BY DEFAULT (the user, 2026-11-13: "Toggle button should be off by
  // default"): each call is answered in its own card unless Call 1's switch
  // is turned on.
  const [visitMode, setVisitMode] = useState<'common' | 'per'>('per');
  // v2: which calls have their customer details opened (closed by default once
  // the serial has named the customer -- the details are prefilled from it).
  const [custOpen, setCustOpen] = useState<Set<number>>(new Set());
  // SUPPORTING DOCUMENTS AFTER SUBMIT, in a pop-up (the user, 2026-11-13: "Show
  // supporting documents once the request is submitted as a pop up. Remove from
  // the main screen"). The calls just submitted; null while nothing is shown.
  const [docsFor, setDocsFor] = useState<{ product: string; serial: string; complaint: string; reported: string }[] | null>(null);
  const blankVisit = () => ({ attended: '', date: '', plan: todayISO(), status: V2_STATUSES[0], reason: '' });
  const visitOf = (it: Item) => it.visit ?? blankVisit();
  const setVisit = (i: number, patch: Partial<NonNullable<Item['visit']>>) =>
    setItems((s) => s.map((x, j) => (j === i ? { ...x, visit: { ...visitOf(x), ...patch } } : x)));
  // WHO THIS REQUEST IS FOR. A Reporting Manager raises one on behalf of any
  // engineer reporting to them; an engineer raises their own. It used to be
  // stamped from the login with no say in it, so a manager could not raise a
  // request for their own team. Same list as the spare request and the report.
  const team = useTeamEngineers();
  const [engineer, setEngineer] = useState('');
  useEffect(() => { if (!engineer && user?.fullName) setEngineer(user.fullName); }, [user?.fullName, engineer]);
  const callTypeMaster = useMaster('calltype', ['FIELD', 'INSTALLATION CALL']);
  // Per call row: that row's product's complaints plus the all-products ones.
  const complaintMaster = useComplaints();
  const productMaster = useMaster('product');

  const [f, setF] = useState<Form>(blank);
  const [items, setItems] = useState<Item[]>([blankItem()]);
  // The machines each serial search returned, kept so a PICK can find the
  // customer that came with it: PickList hands back the value, not the object,
  // and the customer is the whole point of the search.
  //
  // PER ROW, and that is the fix for "now product serial no search is an
  // issue". One shared list meant a search in call 2 replaced call 1's options,
  // and picking in call 1 then found no machine -- so the row got a serial with
  // NO CUSTOMER, and the request was refused for a serial that is on the
  // register. Five calls, one variable.
  const [machineHits, setMachineHits] = useState<Record<number, MachineHit[]>>({});
  const hitsFor = (i: number): MachineHit[] => machineHits[i] ?? [];

  // MERGED, NOT REPLACED, and that is a second fault of the same shape as the
  // one above. Two searches can be in flight at once — the picker debounces but
  // does not cancel the request it has already sent — and the SLOWER one lands
  // LAST. PickList guards its own rows against that (it keys them to the query
  // that produced them); this map was not guarded at all, so a stale answer
  // overwrote the hits for the list actually on screen. Clicking a row then
  // found no machine behind it and the row got a serial with NO CUSTOMER:
  // exactly the refusal reported on 2026-09-24, for a machine that is on the
  // register.
  //
  // Keeping what we have already seen cannot be wrong — a machine does not stop
  // existing because a later search did not mention it — and it makes the order
  // of two replies stop mattering. Newest first, capped, because this is a
  // lookup rather than a list: it is only ever read by `.find()`.
  const REMEMBERED_HITS = 500;
  const hitKey = (m: MachineHit) => `${m.product.trim().toLowerCase()}|${m.serial.trim().toLowerCase()}`;
  const rememberHits = (i: number, hits: MachineHit[]) => setMachineHits((h) => {
    const fresh = new Set(hits.map(hitKey));
    return { ...h, [i]: [...hits, ...(h[i] ?? []).filter((m) => !fresh.has(hitKey(m)))].slice(0, REMEMBERED_HITS) };
  });
  // Installation Report / KYC are documents: uploaded to the Drive folder and
  // stored on the request as their Drive link.
  const [docs, setDocs] = useState<Docs>({ installationReport: null, kyc: null });
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(
    supabaseConfigured() ? null : { tone: 'info', text: 'Connect the database in Settings to submit requests.' },
  );
  const set = (k: keyof Form, v: string) => setF((c) => ({ ...c, [k]: v }));
  const isInstall = /install/i.test(f.callType);
  const attended = /^yes$/i.test(f.callAttended);

  // Installation calls carry a fixed complaint on every item.
  useEffect(() => {
    if (!isInstall) return;
    setItems((s) => s.map((it) => ({
      ...it,
      standardComplaint: 'INSTALLATION CALL',
      reportedProblem: it.reportedProblem || 'INSTALLATION CALL',
    })));
  }, [isInstall]);

  const fillParty = async (party: string) => {
    if (!party.trim() || !supabaseConfigured()) return;
    const info = await sbPartyInfo(party).catch(() => null);
    if (info) setF((c) => ({ ...c, state: info.state || c.state, city: info.city || c.city, address: info.address || c.address }));
  };

  // THE MACHINE NAMES THE CUSTOMER, not the other way round (the user's
  // design, 2026-09-11). The old order made you find the customer first, and
  // finding a customer is an infix search over five thousand names -- which is
  // the search that kept timing out on a phone. A serial is a prefix on an
  // indexed column (0.21 ms over all 19,253 machines) and it is what the
  // engineer is looking at while they stand there.
  //
  // So the product list is now the WHOLE register -- about forty names, already
  // held on the device -- and the serial is searched across every customer.
  const [partyItems, setPartyItems] = useState<Record<string, unknown>[]>([]);
  useEffect(() => {
    if (!isInstall || !f.partyName.trim()) { setPartyItems([]); return; }
    listPartyItems(f.partyName).then(setPartyItems).catch(() => setPartyItems([]));
  }, [isInstall, f.partyName]);

  const productOptions = useMemo(() => productMaster.values, [productMaster.values]);

  // THE FIRST CALL FIXES WHOSE MACHINES THE REQUEST IS ABOUT (the user's rule,
  // 2026-09-12). A request is one visit to one site; once call 1 has named the
  // customer, every later call is looking among that customer's machines, and
  // its site and contact are the same site and contact.
  const lockedParty = (items[0]?.party ?? '').trim();

  // What that customer owns — the product list for calls 2..5. Loaded once per
  // customer, not per keystroke: it is a filter on a fixed set, not a search.
  //
  // THROUGH THE SAME READ THE SERIAL SEARCH USES, and that matters. It was
  // sbListPartyItems, which matches with `ilike` plus a JavaScript re-check,
  // while the machine search matches with `.eq('party_name', …)`. Two rules for
  // one relationship diverge, and the divergence was invisible: an empty result
  // fell through to the whole register, so call 2 offered every product in the
  // company (reported 2026-09-12). The name here came verbatim from
  // products.party_name when the machine was picked, so equality cannot miss
  // where the serial search hits.
  const [ownedProducts, setOwnedProducts] = useState<string[]>([]);
  const [ownedState, setOwnedState] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  useEffect(() => {
    if (isInstall || !lockedParty) { setOwnedProducts([]); setOwnedState('idle'); return; }
    let alive = true;
    setOwnedState('loading');
    sbSearchMachines('', '', 500, lockedParty)
      .then((ms) => {
        if (!alive) return;
        setOwnedProducts([...new Set(ms.map((m) => m.product).filter(Boolean))].sort());
        setOwnedState('ready');
      })
      .catch(() => { if (alive) { setOwnedProducts([]); setOwnedState('failed'); } });
    return () => { alive = false; };
  }, [isInstall, lockedParty]);


  /**
   * The products call `i` may choose from, and what the CLOSED BOX should read.
   *
   * The second is easy to get wrong and was: a message explaining an empty list
   * must appear ONLY when the list is empty. Used as the placeholder outright,
   * it read "<customer> has no machines on the register" over a perfectly good
   * list of two (reported 2026-09-12) — the words contradicting the dropdown
   * directly beneath them.
   */
  const productChoices = (i: number): { list: string[]; placeholder: string } => {
    // NO SILENT FALLBACK TO THE WHOLE REGISTER. Offering a product this customer
    // does not own leads to an empty serial box and a dead end, and it hides the
    // fault that produced the empty list.
    const narrowed = !isInstall && i > 0 && !!lockedParty;
    const list = narrowed ? (ownedState === 'ready' ? ownedProducts : []) : productOptions;
    return {
      list,
      placeholder: productPlaceholder({
        isInstall, isFirstCall: i === 0, party: lockedParty, state: ownedState, count: list.length,
        masterFailed: productMaster.failed,
      }),
    };
  };

  // The customer's details, as call 1 has them — copied onto a new call rather
  // than asked for again.
  const customerOf = (it: Item) => ({
    party: it.party ?? '', city: it.city ?? '', state: it.state ?? '',
    address: it.address ?? '', contactDetails: it.contactDetails ?? '', contactNumber: it.contactNumber ?? '',
  });

  // WHEN CALL 1'S CUSTOMER CHANGES, the later calls follow it. A machine
  // belonging to the customer who has just been replaced cannot stay on the
  // request, so it is cleared — leaving it would file a call against a machine
  // this customer does not own, which is the fault this whole design removes.
  useEffect(() => {
    if (isInstall) return;
    setItems((s) => {
      if (s.length < 2 || !s[0]) return s;
      const src = customerOf(s[0]);
      if (!src.party) return s;
      let touched = false;
      const next = s.map((it, i) => {
        if (i === 0) return it;
        const staleMachine = (it.party ?? '').trim() !== '' && (it.party ?? '').trim() !== src.party;
        if (!staleMachine && (it.party ?? '') === src.party) return it;
        touched = true;
        return staleMachine
          ? { ...it, ...src, product: '', serial: '' }
          : { ...it, ...src };
      });
      return touched ? next : s;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedParty, isInstall]);
  // Serial numbers this party owns of this product, minus the ones another
  // call on the request has already taken — one machine cannot be two calls
  // (its UniqueID is REQID-Product-Serial, so the DB would reject the pair
  // twice anyway).
  const serialsFor = (product: string, forIndex = -1) => {
    if (!isInstall || !product) return [];
    const taken = new Set(
      items.filter((it, j) => j !== forIndex && it.product === product && it.serial)
        .map((it) => it.serial),
    );
    return [...new Set(
      partyItems.filter((r) => String(r['Item Name'] ?? '') === product)
        .map((r) => String(r['Item Serial Number'] ?? '')).filter(Boolean),
    )].filter((v) => !taken.has(v));
  };

  // ONE MACHINE CANNOT BE TWO CALLS on the same request: its UniqueID is
  // REQID-Product-Serial, so the database would refuse the pair anyway. The
  // check now spans customers, because the rows may be for different ones.
  const serialTakenElsewhere = (serial: string, forIndex: number) =>
    items.some((it, j) => j !== forIndex && it.serial.trim().toLowerCase() === serial.trim().toLowerCase() && it.serial.trim());

  // Picking a machine fills its customer IN THAT ROW. City comes with it --
  // the user's decision (2026-09-11): city per row, State / Address / Contact
  // stay on the request, since those describe where the engineer is going.
  // Picking a machine fills its customer AND its site into that row. The site
  // fields stay EDITABLE: the register records where the machine was sold, and
  // a hospital moves a ventilator between wards without telling anybody.
  // Anything already typed in the row is kept — a correction is not overwritten
  // by the register it was correcting.
  const takeMachine = (i: number, m: MachineHit) =>
    setItems((s) => s.map((it, j) => (j === i
      ? {
          ...it,
          product: m.product || it.product,
          serial: m.serial,
          party: m.party,
          city: it.city?.trim() ? it.city : m.city,
          state: it.state?.trim() ? it.state : m.state,
          address: it.address?.trim() ? it.address : m.address,
        }
      : it)));

  const setItem = (i: number, k: keyof Item, v: string) => setItems((s) => s.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  // A NEW CALL INHERITS THE CUSTOMER. Asking for the same hospital, city,
  // address and contact five times over is how they end up disagreeing.
  const addItem = () => setItems((s) => {
    if (s.length >= MAX_ITEMS) return s;
    const fresh = blankItem(isInstall);
    return [...s, isInstall || !s[0]?.party ? fresh : { ...fresh, ...customerOf(s[0]) }];
  });
  const removeItem = (i: number) => setItems((s) => (s.length > 1 ? s.filter((_, j) => j !== i) : s));
  const reset = () => { setF(blank); setItems([blankItem()]); setDocs({ installationReport: null, kyc: null }); };

  const filled = items.filter((it) => it.product.trim() || it.serial.trim() || it.standardComplaint.trim() || it.reportedProblem.trim());

  const validate = (rows: Item[] = filled): string => {
    if (!f.callType) return 'Choose a Call Type.';
    // The customer is asked for only on an INSTALLATION now; everywhere else
    // it arrives with the machine, per row, and is checked there.
    if (isInstall && !f.partyName.trim()) return 'Enter the Party Name.';
    if (!rows.some((it) => it.product.trim())) return 'Add at least one call (Product is required).';
    const bad = rows.findIndex((it) => !it.product.trim());
    if (bad >= 0) return `Call ${bad + 1}: Product is required (or clear the other fields).`;
    // The serial is what ties the call to ONE machine. Without it the request's
    // UniqueID reads REQID-Product-NA, every downstream lookup matches the
    // wrong unit or none, and the call has to be corrected by hand afterwards.
    // On an installation it is typed (the machine is new); everywhere else it
    // comes from the Product Database, so an empty one is a MASTER to fix, not a
    // field to skip.
    const noSerial = rows.findIndex((it) => !it.serial.trim());
    if (noSerial >= 0)
      return isInstall
        ? `Call ${noSerial + 1}: Serial No is required — type the serial of the machine being installed.`
        : `Call ${noSerial + 1}: Serial No is required. If the serial is not on the list, the machine is missing from Product Database — have it added there.`;
    // AND THE MACHINE MUST HAVE NAMED A CUSTOMER. On a field or PM call the
    // customer is not typed, so a row without one means the serial matched no
    // machine — which would file the call against nobody. The rule is in
    // lib/callrequest.ts so it can be run with real inputs.
    const machineProblem = machineRowProblem(rows, isInstall);
    if (machineProblem) return machineProblem;
    const noProblem = rows.findIndex((it) => !it.reportedProblem.trim());
    if (noProblem >= 0) return `Call ${noProblem + 1}: Reported Problem is required.`;
    // One row per Product + Serial within a request (its UniqueID), so the same
    // pair can't appear twice.
    const seen = new Set<string>();
    for (let i = 0; i < rows.length; i++) {
      const key = `${rows[i].product.trim().toLowerCase()}|${rows[i].serial.trim().toLowerCase()}`;
      if (seen.has(key)) return `Call ${i + 1}: this Product + Serial is already on the request.`;
      seen.add(key);
    }
    if (v2 && visitMode === 'per') {
      for (let i = 0; i < rows.length; i++) {
        const v = visitOf(rows[i]);
        if (!v.attended) return `Call ${i + 1}: answer Call Attended?`;
        if (/^yes$/i.test(v.attended) && !v.date) return `Call ${i + 1}: Attended Date is required when Call Attended? = Yes.`;
        if (/^yes$/i.test(v.attended) && v.status !== REPORT_PENDING_STATUS && !v.reason.trim()) return `Call ${i + 1}: Call Pending Reason is required when Call Attended? = Yes.`;
      }
    } else {
      if (!f.callAttended) return 'Answer Call Attended?';
      if (attended && !f.attendedDate) return 'Attended Date is required when Call Attended? = Yes.';
      if (v2 && attended && callStatus !== REPORT_PENDING_STATUS && !pendingReason.trim()) return 'Call Pending Reason is required when Call Attended? = Yes.';
    }
    if (uploading > 0) return 'Wait for the document upload to finish.';
    return '';
  };

  // =========================================================================
  // ASK THE REGISTER BEFORE REFUSING A MACHINE (2026-09-24).
  //
  // A row carries its customer because a machine was PICKED and the pick filled
  // it in. So "no customer came with it" really says "this row has no machine
  // behind it in the browser" — which is NOT the same claim as "that serial is
  // not on the register", and the two came apart twice: a serial the search
  // never offered (it was unordered and capped), and a stale search overwriting
  // the hits for the list on screen. Both are fixed above; this is the net
  // under them, and it is the right net whatever else goes wrong, because the
  // register is the authority and the cached hits never were.
  //
  // MODEL AND SERIAL BOTH, never the serial alone: the install base holds
  // eleven machines numbered 219, and sbProductBySerial returns NOTHING for an
  // ambiguous serial rather than guessing — so an unanswerable row is still
  // refused, with the message it always had.
  //
  // IT RUNS ONLY WHERE THE ROW IS ALREADY GOING TO BE REFUSED: at most five
  // lookups, on submit, on a request that would otherwise have failed.
  const resolveMachines = async (rows: Item[]): Promise<Item[]> => {
    if (isInstall || !supabaseConfigured()) return rows;
    const out = await Promise.all(rows.map(async (it) => {
      if (!it.serial.trim() || (it.party ?? '').trim()) return it;
      const m = await sbProductBySerial(it.serial.trim(), it.product.trim()).catch(() => null);
      const party = String(m?.['Party Name'] ?? '').trim();
      if (!m || !party) return it;
      // The SAME precedence as picking from the list: what somebody typed into
      // the row is a correction and is never overwritten by the register.
      return {
        ...it,
        party,
        city: it.city?.trim() ? it.city : String(m['City'] ?? ''),
        state: it.state?.trim() ? it.state : String(m['State'] ?? ''),
        address: it.address?.trim() ? it.address : String(m['Address'] ?? ''),
      };
    }));
    // Shown on the form too, so the "Customer:" line under the serial agrees
    // with what is about to be submitted.
    const bySerial = new Map(out.filter((it) => it.serial.trim()).map((it) => [it.serial.trim().toLowerCase(), it]));
    setItems((s2) => s2.map((it) => bySerial.get(it.serial.trim().toLowerCase()) ?? it));
    return out;
  };

  const submit = async () => {
    const rows = await resolveMachines(filled);
    const v = validate(rows);
    if (v) { setMsg({ tone: 'error', text: v }); return; }
    setBusy(true); setMsg({ tone: 'info', text: 'Submitting request…' });
    const base: Record<string, unknown> = {
      email: user?.email ?? '', engineer: engineer.trim() || (user?.fullName ?? ''), call_type: f.callType,
      party_name: f.partyName, state: f.state, city: f.city, address: f.address,
      customer_contact_details: f.customerContactDetails, customer_contact_number: f.customerContactNumber,
      installation_report: isInstall ? docs.installationReport?.url ?? '' : '',
      kyc: isInstall ? docs.kyc?.url ?? '' : '',
      call_attended: f.callAttended, attended_date: f.attendedDate || null,
      // WHAT THE FORM SHOWS IS WHAT IS SAVED (D-167): an untouched Planned Visit
      // Date displays today, so it saves today -- it used to save blank. Hidden
      // (and left as it is) once the call is attended.
      plan_date: attended ? (f.planDate || null) : (f.planDate || todayISO()),
      additional_comments: f.additionalComments,
    };
    const t0 = performance.now();
    try {
      if (v2) {
        // Same for all: drop any per-call answers left from switching modes.
        const r2 = await addCallRequestV2(base, visitMode === 'per' ? rows : rows.map(({ visit: _v, ...rest }) => rest),
          attended ? (callStatus === REPORT_PENDING_STATUS ? REPORT_PENDING_REASON : pendingReason) : '',
          attended ? callStatus : 'Unsolved');
        logAudit({ action: 'request.create.v2', target: r2.trueKey ?? '', status: r2.ok ? 'ok' : 'error', error: r2.error, duration_ms: Math.round(performance.now() - t0), meta: { products: filled.length, callType: f.callType, reqid: r2.reqid } });
        if (r2.ok) {
          const submittedCalls = rows.map((x) => ({ product: x.product, serial: x.serial, complaint: x.standardComplaint, reported: x.reportedProblem }));
          setMsg({ tone: 'ok', text: `Request ${r2.trueKey} submitted — ${r2.count} call${r2.count === 1 ? '' : 's'}.`
            + (r2.visitKeys?.length ? ` Req_VisitTable: ${r2.visitKeys.join(', ')}.` : '') + ' Now in Pending Registrations.' });
          reset(); setPendingReason(''); setCallStatus(V2_STATUSES[0]); setVisitMode('per'); setCustOpen(new Set()); setDocsFor(submittedCalls); onSaved();
        } else setMsg({ tone: 'error', text: `Submit failed: ${r2.error}` });
        return;
      }
      const res = await addCallRequestBatch(base, rows);
      logAudit({ action: 'request.create', target: res.reqid ?? '', status: res.ok && !res.error ? 'ok' : 'error', error: res.error, duration_ms: Math.round(performance.now() - t0), meta: { products: filled.length, callType: f.callType } });
      if (res.ok) {
        setMsg({ tone: res.error ? 'error' : 'ok', text: res.error ?? `Request ${res.reqid} submitted — ${res.count} call${res.count === 1 ? '' : 's'}. Now in Pending Registrations.` });
        if (!res.error) { reset(); onSaved(); }
      } else setMsg({ tone: 'error', text: `Submit failed: ${res.error}` });
    } catch (e) {
      setMsg({ tone: 'error', text: `Submit failed: ${e instanceof Error ? e.message : String(e)}` });
    } finally { setBusy(false); }
  };

  // A complaint the row already carries but the master no longer lists still has
  // to be offered, or opening a saved request would silently blank it.
  const withCurrent = (list: string[], current: string) =>
    current && !list.includes(current) ? [current, ...list] : list;

  const field = (label: string, node: React.ReactNode, span2 = false) => (
    <label className={`rep-field ${span2 ? 'rep-span2' : ''}`}><span className="field-label">{label}</span>{node}</label>
  );

  // ---- v2: THE VISIT, INSIDE EACH CALL CARD (the user, 2026-11-13: "call
  // attended should be part of the per call, position it should be inside the
  // Call <no> Window itself. And there add a Toggle button of sort if the same
  // needs to be applied for all the calls. Important point is the Mobile
  // friendly UI"). Call 1 carries the toggle. While it is on, Call 1's answers
  // are used for every call and the other cards say so; off, each card answers
  // for itself. The same responsive grid as the rest of the form: one column on
  // a phone, with tap-sized controls.
  const sharedVisit = { attended: f.callAttended, date: f.attendedDate, plan: f.planDate || todayISO(), status: callStatus, reason: pendingReason };
  const putShared = (patch: Partial<NonNullable<Item['visit']>>) => {
    if (patch.attended !== undefined) set('callAttended', patch.attended);
    if (patch.date !== undefined) set('attendedDate', patch.date);
    if (patch.plan !== undefined) set('planDate', patch.plan);
    if (patch.status !== undefined) setCallStatus(patch.status);
    if (patch.reason !== undefined) setPendingReason(patch.reason);
  };
  const toggleSameForAll = (on: boolean) => {
    // Turning it on takes Call 1's answers as everybody's, so nothing typed in
    // Call 1 is lost.
    if (on) { if (items[0]?.visit) putShared({ ...items[0].visit }); setVisitMode('common'); return; }
    // Turning it off starts every call from Call 1's answers, so nothing typed is lost.
    setItems((s2) => s2.map((x) => ({ ...x, visit: x.visit ?? { ...sharedVisit } })));
    setVisitMode('per');
  };
  const visitSummary = (v: NonNullable<Item['visit']>) => (/^yes$/i.test(v.attended)
    ? `Attended ${v.date ? formatDay(v.date) : '—'} · ${v.status}${v.status === REPORT_PENDING_STATUS ? '' : v.reason ? ` · ${v.reason}` : ''}`
    : /^no$/i.test(v.attended) ? `Not attended · planned ${v.plan ? formatDay(v.plan) : '—'}` : 'Not answered yet');
  const visitBlock = (it: Item, i: number) => {
    const same = visitMode === 'common';
    const editable = !same || i === 0;
    const v = same ? sharedVisit : visitOf(it);
    const put = same ? putShared : (patch: Partial<NonNullable<Item['visit']>>) => setVisit(i, patch);
    const yes = /^yes$/i.test(v.attended);
    return (
      <div className="req-visit">
        <div className="req-visit-head">
          <span className="req-visit-title">Visit</span>
          {i === 0 && items.length > 1 && (
            <label className="req-switch">
              <input type="checkbox" role="switch" checked={same} onChange={(e) => toggleSameForAll(e.target.checked)} />
              <span>Use these answers for all calls</span>
            </label>
          )}
        </div>
        {!editable ? (
          <div className="req-visit-same">Same as Call 1 — {visitSummary(v)}</div>
        ) : (
          <div className="rep-grid">
            {field('Call Attended? *', (
              <SelectPicker value={v.attended} onChange={(x) => put({ attended: x })} placeholder="—" options={['Yes', 'No']} />
            ))}
            {yes
              ? field('Attended Date *', <input type="date" className="input" value={v.date} onChange={(e) => put({ date: e.target.value })} />)
              : field('Planned Visit Date', <input type="date" className="input" value={v.plan || todayISO()} onChange={(e) => put({ plan: e.target.value })} />)}
            {yes && field('Call Status *', (
              <SelectPicker value={v.status} onChange={(x) => put({ status: x || V2_STATUSES[0] })} options={V2_STATUSES} />
            ))}
            {yes && field('Call Pending Reason *', v.status === REPORT_PENDING_STATUS
              ? <input className="input" value={REPORT_PENDING_REASON} readOnly disabled title="Set by Solved - Report Pending; it cannot be changed" />
              : <SelectPicker value={v.reason} onChange={(x) => put({ reason: x })} placeholder="—" options={pendingReasons.values} />)}
          </div>
        )}
      </div>
    );
  };

  return (
    <div>
      {/* The product, serial and customer below answer from this device first. */}
      <MachineRegisterNote />
      {msg && (
        <div className={`sheet-banner sheet-banner-${msg.tone}`}>
          <span>{msg.text}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setMsg(null)}>✕</button>
        </div>
      )}

      <div className="rep-form">
        <section className="rep-sec">
          <div className="rep-grid">
            {field('Call Type *', (
              <SelectPicker value={f.callType} onChange={(v) => set('callType', v)}
                            options={callTypeMaster.values} />
            ))}
            {field('Submitted by', <input className="input" value={user?.email ?? ''} readOnly />)}
            {field('Engineer', team.canPick ? (
              <SelectPicker value={engineer} onChange={setEngineer} options={team.names}
                            emptyHint="Only engineers on your team are listed." />
            ) : <input className="input" value={engineer} readOnly title="Taken from your login" />)}
          </div>
        </section>

        {/* THE WHOLE SITE BLOCK IS THE INSTALLATION'S NOW (the user's ask,
            2026-09-12). On a field or PM call the customer, the city, the
            state, the address and the contact are all PER CALL — a request
            whose calls name their own customers cannot carry one site at the
            top. An installation has no machine to read any of it from, so it
            keeps the block exactly as it was. */}
        {isInstall && (
        <section className="rep-sec">
          {/* Reached only when isInstall — the block above is gated on it. */}
          <div className="rep-sec-title">Customer</div>
          <div className="rep-grid">
            {/* THE PARTY IS PICKED, NOT TYPED — and this is the fix for "it is
                taking a very long time to accept the party" (2026-09-09).
                Two faults, one cause, both cured by the same control:

                1. It was an `<input list>` backed by a datalist of up to EIGHT
                   THOUSAND options. `value` is state, so every keystroke
                   re-rendered all eight thousand `<option>` nodes.
                2. The products effect below depends on `f.partyName`, which the
                   old onChange set PER CHARACTER — so typing a party name fired
                   one products query per letter, each of them an ilike over the
                   whole products table. That is what was "impacting on listing
                   the products": the cascade was being run forty times and the
                   last answer won whenever it happened to arrive.

                A PickList commits ONCE, on a click or Enter, so the cascade runs
                once with the finished name. It is also the app's design default
                for a dropdown, which this field had been missed out of.

                FREE TEXT ONLY FOR AN INSTALLATION, where the customer may be
                new and is therefore legitimately not in the master. For every
                other call type the party must exist, because the products are
                looked up BY it — a typed name matches no machine. */}
            {/* THE PARTY FIELD IS NOW THE INSTALLATION'S ALONE (the user's
                design, 2026-09-11). On a FIELD or PM call the customer is read
                off the machine, per row, so asking for it here would be asking
                somebody to find by an infix search over five thousand names
                what a serial answers in a prefix — and that search is the one
                that kept timing out. On an INSTALLATION there is no machine on
                the register yet, so the question still has to be asked. */}
            {isInstall && field('Party Name *', (
              <PickList
                value={f.partyName}
                // SEARCHED ON THE SERVER, not downloaded. Thousands of customers
                // was three paged requests and a few hundred KB before this
                // field worked at all — reported as 8 seconds on a phone. Now
                // one small request per search, debounced, and the same cost
                // whatever the register grows to.
                //
                // Only the CURRENT value is seeded, so a re-opened draft keeps
                // its customer while a search is in flight.
                options={f.partyName ? [f.partyName] : []}
                onSearch={isInstall ? sbSearchPartiesForInstall : sbSearchPartiesForCall}
                // A customer on the Party Master with no machine against them is
                // SHOWN and unpickable, with the reason — about a thousand of
                // them exist. "Nothing matches" on a customer somebody is
                // looking straight at is a lie by omission.
                isDisabled={isInstall ? undefined : partyOwnsNoMachine}
                labelFor={isInstall ? undefined : (v) => (partyOwnsNoMachine(v)
                  ? <>{v} <span className="muted">— no machine on record</span></>
                  : v)}
                onPick={(v) => { set('partyName', v); void fillParty(v); }}
                allowFreeText={isInstall}
                placeholder={isInstall ? 'Type to search, or enter a new customer' : 'Type to search customers'}
                emptyLabel="— pick the customer —"
                emptyHint={isInstall
                  ? 'A new customer can be typed in — installations reach people who are not on the master yet.'
                  : 'Only customers who own a machine are listed: the products and serials are looked up by this name.'}
              />
            ), true)}
            {field('State', <input className="input" value={f.state} onChange={(e) => set('state', e.target.value)} />)}
            {/* CITY IS PER ROW NOW (the user's decision, 2026-09-11): it comes
                off the machine, and two machines on one request can be in two
                cities. State, Address and Contact stay here — they describe
                where the engineer is going and who to ask for. The installation
                keeps its own City box, having no machine to read one from. */}
            {isInstall && field('City', <input className="input" value={f.city} onChange={(e) => set('city', e.target.value)} />)}
            {field('Address', <textarea className="input" rows={2} value={f.address} onChange={(e) => set('address', e.target.value)} />, true)}
            {field('Customer Contact Details', <textarea className="input" rows={2} value={f.customerContactDetails} onChange={(e) => set('customerContactDetails', e.target.value)} />)}
            {field('Customer Contact Number', <input className="input" value={f.customerContactNumber} onChange={(e) => set('customerContactNumber', e.target.value)} />)}
          </div>
        </section>
        )}

        <section className="rep-sec">
          <div className="rep-sec-title">
            Calls <span className="muted">(up to {MAX_ITEMS} — Product + Serial + Complaint + Reported Problem; each becomes its own UniqueID)</span>
          </div>

          {items.map((it, i) => (
            <div className="req-item" key={i}>
              <div className="req-item-head">
                <span className="req-item-title">Call {i + 1}</span>
                <button className="btn btn-ghost btn-sm" title="Remove this call" onClick={() => removeItem(i)} disabled={items.length === 1}>✕</button>
              </div>
              <div className="rep-grid">
                {field('Product *', (
                  <SelectPicker
                    value={it.product}
                    onChange={(v) => setItems((s) => s.map((x, j) => (j === i
                      ? { ...x, product: v, serial: '', party: '', city: '', state: '', address: '' }
                      : x)))}
                    // SelectPicker carries the closed-box text here, so the
                    // reason an empty list is empty is said where it is read —
                    // and ONLY when it is empty.
                    placeholder={productChoices(i).placeholder}
                    // CALL 1 SEARCHES THE WHOLE REGISTER, because nothing is
                    // known yet. From call 2 the customer is fixed, so the list
                    // is what THEY own — a product they have none of is not an
                    // option, and offering it only leads to an empty serial box.
                    options={withCurrent(productChoices(i).list, it.product)}
                    // THE LIST IS STILL COMING. Call 1 waits on the product
                    // master; calls 2..5 wait on this customer's machines.
                    // Without this the box says "Nothing matches" at a person
                    // who is simply early.
                    loading={i === 0 || isInstall ? !productMaster.ready : ownedState === 'loading'} />
                ))}
                {field('Serial No *', (
                  // An installation is a machine the party does not own yet, so
                  // its serial is typed. Otherwise it is picked from what this
                  // party owns of this product.
                  isInstall
                    ? <input className="input" placeholder="Serial (new machine)" value={it.serial} onChange={(e) => setItem(i, 'serial', e.target.value)} />
                    : (() => {
                      // THE MACHINE PICKER. It searches SERIALS ACROSS EVERY
                      // CUSTOMER, because the customer is what it is going to
                      // tell us — the old order asked you to find the customer
                      // first, and finding a customer is an infix search over
                      // five thousand names, which is what kept timing out on a
                      // phone. A serial is a prefix on an indexed column.
                      //
                      // Each row reads "serial · customer · city", so the person
                      // can see they have the right machine BEFORE picking it —
                      // two hospitals own the same model and the serial is all
                      // that tells them apart.
                      const taken = (v: string) => serialTakenElsewhere(v, i);
                      return (
                        <PickList
                          value={it.serial}
                          options={withCurrent(hitsFor(i).map((m: MachineHit) => m.serial), it.serial)}
                          onSearch={async (qq) => {
                            // Party + product from call 2 onward. On call 1
                            // there is no customer yet, so it is product alone.
                            const hits = await sbSearchMachines(it.product, qq, 50, i > 0 ? lockedParty : '');
                            rememberHits(i, hits);
                            return hits.map((m: MachineHit) => m.serial);
                          }}
                          onPick={(v) => {
                            const m = hitsFor(i).find((x: MachineHit) => x.serial === v);
                            if (m) takeMachine(i, m); else setItem(i, 'serial', v);
                          }}
                          labelFor={(v: string) => {
                            const m = hitsFor(i).find((x: MachineHit) => x.serial === v);
                            if (!m) return v;
                            return `${m.serial} · ${m.party}${m.city ? ` · ${m.city}` : ''}${taken(v) ? ' — already on this request' : ''}`;
                          }}
                          isDisabled={taken}
                          // The rows carry the customer; the BOX carries the
                          // machine. Decorating both turned this field into two
                          // wrapped lines of hospital name.
                          plainValue
                          placeholder="Type any part of the serial…"
                          emptyLabel="— type a serial to find the machine —"
                          emptyHint={i > 0 && lockedParty
                            ? `Machines belonging to ${lockedParty}${it.product ? ` — ${it.product} only` : ''}. The customer is set by call 1.`
                            : it.product
                              ? `Serials of ${it.product}, across every customer. The customer is filled in from the machine.`
                              : 'Every machine on the register. Pick a product above to narrow it.'}
                        />
                      );
                    })()
                ))}
                {/* WHAT THE MACHINE SAID. Read-only, because it is the
                    register's answer and not an opinion — and shown rather than
                    hidden, so a wrong serial is caught here instead of on the
                    call. */}
                {!isInstall && (it.serial.trim() !== '' || (it.party ?? '').trim() !== '') && (
                  <div className="req-machine-party">
                    {it.party
                      ? <>Customer: <b>{it.party}</b>{i > 0 ? <span className="muted"> · from call 1</span> : null}
                          {/* v2 (2026-11-13: "hide the Customer Details ... Which is
                              occupying soooooo much space"): the site in one line,
                              its fields behind Show details. */}
                          {/* Call 1 stays open (the user, 2026-11-13: "don't collapse
                              Customer details in Call 1 .. only from Call 2 onwards"). */}
                          {v2 && i > 0 && (
                            <span className="req-cust-line">
                              {[it.city, it.state].filter((x) => String(x ?? '').trim()).join(', ') || 'No city / state'}
                              {String(it.contactNumber ?? '').trim() ? ` · ${it.contactNumber}` : ''}
                              <button type="button" className="btn btn-ghost btn-sm req-cust-toggle"
                                aria-expanded={custOpen.has(i)}
                                onClick={() => setCustOpen((o) => { const n = new Set(o); if (n.has(i)) n.delete(i); else n.add(i); return n; })}>
                                {custOpen.has(i) ? 'Hide details' : 'Show details'}
                              </button>
                            </span>
                          )}</>
                      : <span className="muted">This serial is not on the register, so no customer came with it — check it, or have the machine added to Product Database.</span>}
                  </div>
                )}
                {/* THE SITE, PER CALL (the user's ask, 2026-09-12). It used to
                    sit once at the top of the request, which only works while
                    every call on it is for one customer — and since the machine
                    started naming the customer, they need not be. Prefilled from
                    the register and EDITABLE: the register says where the
                    machine was sold, and a ward move is not filed with anybody. */}
                {!isInstall && (!v2 || i === 0 || !it.party || custOpen.has(i)) && (
                  <>
                    {field('City', <input className="input" value={it.city ?? ''} onChange={(e) => setItem(i, 'city', e.target.value)} />)}
                    {field('State', <input className="input" value={it.state ?? ''} onChange={(e) => setItem(i, 'state', e.target.value)} />)}
                    {field('Address', <textarea className="input" rows={2} value={it.address ?? ''} onChange={(e) => setItem(i, 'address', e.target.value)} />, true)}
                    {field('Customer Contact Details', <input className="input" value={it.contactDetails ?? ''} onChange={(e) => setItem(i, 'contactDetails', e.target.value)} />)}
                    {field('Customer Contact Number', <input className="input" value={it.contactNumber ?? ''} onChange={(e) => setItem(i, 'contactNumber', e.target.value)} />)}
                  </>
                )}
                {/* TYPE TO SEARCH, because the master is five hundred entries
                    long and a native dropdown offers no way through it but the
                    scrollbar (user's ask, 2026-09-09). The same PickList the
                    the Daily Complaint Review Register uses: typing FILTERS and never selects, so
                    a keystroke over the box cannot quietly change the complaint.
                    The row's own value is kept when it is not on the list.

                    NO FREE-TEXT FALLBACK (the user, 2026-09-09). An empty
                    master is a MASTER problem: the box says so and stays a
                    picker, rather than quietly accepting a complaint that
                    every later count, filter and frequent-failure match will
                    fail to recognise. */}
                {field('Standard Complaint', (
                  isInstall
                    ? <input className="input" value={it.standardComplaint} readOnly />
                    : (
                      <PickList
                        value={it.standardComplaint}
                        options={withCurrent(complaintMaster.forProduct(it.product), it.standardComplaint)}
                        onPick={(v) => setItem(i, 'standardComplaint', v)}
                        disabled={!complaintMaster.all.length && !it.standardComplaint}
                        placeholder={complaintMaster.all.length ? '— pick the standard complaint —'
                          : complaintMaster.ready ? '— the Standard Complaint master is empty —'
                          : '— loading the complaints… —'}
                        emptyHint="If it is not here, it needs adding under Masters."
                      />
                    )
                ))}
                {field('Reported Problem *', (
                  isInstall
                    ? <input className="input" value={it.reportedProblem} onChange={(e) => setItem(i, 'reportedProblem', e.target.value)} />
                    : <textarea className="input" rows={2} value={it.reportedProblem} onChange={(e) => setItem(i, 'reportedProblem', e.target.value)} />
                ), true)}
              </div>
              {/* THE MANUAL WHILE THE FAULT IS BEING DESCRIBED, not after
                  somebody registers it (the user, 2026-09-09). Per MACHINE,
                  because a request may carry several and they are not the same
                  machine — one panel under the whole form would offer the
                  wrong product's manual for every row but the first.
                  It is the call's own component, so the matching rule is the
                  same one; it renders nothing until there is a product, and
                  nothing when nothing matches. */}
              {/* v2 shows these in a pop-up once the request is submitted. */}
              {!v2 && (
                <SupportingDocs
                  product={it.product}
                  complaint={it.standardComplaint}
                  reported={it.reportedProblem}
                />
              )}
              {v2 && visitBlock(it, i)}
            </div>
          ))}
          {items.length < MAX_ITEMS && <button className="btn btn-sm" onClick={addItem}>＋ Add call</button>}
        </section>

        {isInstall && (
          <section className="rep-sec">
            <div className="rep-sec-title">Installation documents <span className="muted">(uploaded to the Drive folder)</span></div>
            <div className="rep-grid">
              <DriveFileField
                label="Installation Report (if available)"
                doc={docs.installationReport}
                prefix={`${f.partyName || 'Request'} - Installation Report`}
                folder="additional"
                onBusy={(b) => setUploading((n) => n + (b ? 1 : -1))}
                onChange={(d) => setDocs((c) => ({ ...c, installationReport: d }))}
              />
              <DriveFileField
                label="KYC"
                doc={docs.kyc}
                prefix={`${f.partyName || 'Request'} - KYC`}
                folder="kyc"
                onBusy={(b) => setUploading((n) => n + (b ? 1 : -1))}
                onChange={(d) => setDocs((c) => ({ ...c, kyc: d }))}
              />
            </div>
          </section>
        )}

        {!v2 && (
          <section className="rep-sec">
            <div className="rep-sec-title">Visit</div>
            <div className="rep-grid">
              {field('Call Attended? *', (
                <SelectPicker value={f.callAttended} onChange={(v) => set('callAttended', v)}
                              placeholder="—" options={['Yes', 'No']} />
              ))}
              {attended && field('Attended Date *', <input type="date" className="input" value={f.attendedDate} onChange={(e) => set('attendedDate', e.target.value)} />)}
              {v2 && attended && field('Call Status *', (
                <SelectPicker value={callStatus} onChange={(v) => setCallStatus(v || V2_STATUSES[0])} options={V2_STATUSES} />
              ))}
              {v2 && attended && field('Call Pending Reason *', callStatus === REPORT_PENDING_STATUS
                ? <input className="input" value={REPORT_PENDING_REASON} readOnly disabled
                    title="Set by Solved - Report Pending; it cannot be changed" />
                : (
                <SelectPicker value={pendingReason} onChange={setPendingReason} placeholder="—"
                  options={pendingReasons.values} />
              ))}
              {!attended && field('Planned Visit Date', <input type="date" className="input" value={f.planDate || todayISO()} onChange={(e) => set('planDate', e.target.value)} />)}
              {field('Additional Comments', <textarea className="input" rows={2} value={f.additionalComments} onChange={(e) => set('additionalComments', e.target.value)} />, true)}
            </div>
          </section>
        )}

        {/* v2: the visit is asked INSIDE each Call card (below); only the
            request's comments remain here. */}
        {v2 && (
          <section className="rep-sec">
            <div className="rep-grid">
              {field('Additional Comments', <textarea className="input" rows={2} value={f.additionalComments} onChange={(e) => set('additionalComments', e.target.value)} />, true)}
            </div>
          </section>
        )}

        {v2 && docsFor && (
          <Modal open onClose={() => setDocsFor(null)} title="Supporting documents" width={720}>
            <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
              The request is submitted. These are the service manuals and knowledge-base articles for the calls on it.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '70vh', overflowY: 'auto' }}>
              {docsFor.map((c, k) => (
                <div key={k}>
                  <div className="req-item-title" style={{ marginBottom: 4 }}>Call {k + 1} · {[c.product, c.serial].filter(Boolean).join(' · ')}</div>
                  <SupportingDocs product={c.product} complaint={c.complaint} reported={c.reported} />
                </div>
              ))}
            </div>
            <div className="rep-actions" style={{ position: 'static' }}>
              <button className="btn btn-primary" onClick={() => setDocsFor(null)}>Close</button>
            </div>
          </Modal>
        )}

        <div className="rep-actions">
          <button className="btn" onClick={reset} disabled={busy}>Clear</button>
          <button className="btn btn-primary" onClick={() => void submit()} disabled={busy || uploading > 0 || !supabaseConfigured()}>{busy ? 'Submitting…' : uploading > 0 ? 'Uploading…' : 'Submit Request'}</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// A document field: pick a file → uploaded straight to the CallReg Drive folder
// → the request stores the resulting link.
// ---------------------------------------------------------------------------
function DriveFileField({
  label, doc, prefix, folder, onChange, onBusy,
}: {
  label: string;
  doc: Doc;
  prefix: string;
  // REQUIRED, not optional: these two documents are the whole reason the KYC
  // and Additional Reports folders exist, and a field added later without one
  // would silently go back to heaping them in the drive root.
  folder: DriveFolder;
  onChange: (d: Doc) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setErr(''); setBusy(true); onBusy(true);
    try {
      const res = await uploadToDrive(file, prefix, folder);
      if (res.ok && res.url) onChange({ name: file.name, url: res.url });
      else setErr(res.error ?? 'Upload failed.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); onBusy(false); }
  };


  return (
    <label className="rep-field rep-span2">
      <span className="field-label">{label}</span>
      {doc ? (
        <div className="req-doc">
          <a className="req-doc-link" href={safeUrl(doc.url)} target="_blank" rel="noreferrer">📎 {doc.name}</a>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>Remove</button>
        </div>
      ) : (
        <input
          type="file"
          className="input"
          disabled={busy}
          onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }}
        />
      )}
      <span className="muted req-doc-hint">
        {busy ? 'Uploading to Drive…' : err || `Optional — max ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB, saved to the Drive folder.`}
      </span>
    </label>
  );
}
