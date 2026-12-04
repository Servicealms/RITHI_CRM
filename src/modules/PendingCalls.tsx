import { isMissingTable } from '../lib/dberror';
import { useEffect, useMemo, useState } from 'react';
import { SelectPicker } from '../components/ui/SelectPicker';
import { useNavigate } from 'react-router-dom';
import { DataTable, type Column } from '../components/table/DataTable';
import { PageHeader, Toolbar, SearchBox, FacetChips } from '../components/ui/ui';
import { listPendingCalls, deviceOpenCalls, reallocateCalls, callFamily, supabaseConfigured, getPmHideRules, callDatesFor, type CallState, type CallFamily } from '../lib/supabase';
import { formatDayTime } from '../lib/dates';
import { hiddenByMissedPmRule, pmHideOn, NO_PM_HIDE, type PmHideRules } from '../lib/missedPm';
import { StateBadge, Ucn, callStatusText } from '../lib/callstate';
import { allowsAllottee, useAccessScope, useTeamEngineers } from '../lib/access';
import { csvExport, fmtLongDate, fmtLongSmart, timeAgo } from '../lib/format';
import { useAuth } from '../lib/auth';
import { seesEveryRecord } from '../lib/rbac';
import { useAuditMode } from '../lib/auditMode';
import './fieldcalls.css';
import { partial } from '../lib/exportscope';

// ===========================================================================
// PENDING CALLS — every call that nobody has closed, across Field, Installation
// and PM. A call is pending until its latest visit comes back Solved:
//   Unattended     no visit reported yet
//   Unsolved       visited, still broken
//   Report pending visited, report not completed
// Reads the `pending_calls` view (migration 0012); role scoping is the same as
// the registers — engineers see their own calls, RMs their sub-tree.
// ===========================================================================

type Row = Record<string, unknown> & { id: string };

// Matched by FAMILY, not by spelling. `call_type` reads "P M VISIT" on one
// import and "PM VISIT" on another, and the strict comparison that used to be
// here meant the Installation and PM chips found nothing while those very calls
// were listed under All.
const TYPES: { key: CallFamily | ''; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'field', label: 'Field' },
  { key: 'install', label: 'Installation' },
  { key: 'pm', label: 'PM' },
];
const PAGE = 2000;
// Reopened is not offered while Audit Mode is on (the user, 2026-12-04: "Hide
// Re-opened and it's associated filters on all call registers" -- "Reopen hide
// was an audit requirement").
const STATES: (CallState | '')[] = ['', 'Unattended', 'Unsolved', 'Report pending', 'Reopened'];

const COLUMNS: Column<Row>[] = [
  { key: 'ucn', header: 'UCN', width: 130, wrap: false, render: (r) => <Ucn ucn={r.ucn} state={callStatusText(r.callState, r.lastStatus)} /> },
  {
    key: 'state', header: 'Call Status', width: 170, wrap: false,
    render: (r) => (
      <StateBadge
        state={String(r.state ?? '')}
        label={callStatusText(r.state, r.lastStatus)}
        title={Number(r.reopenCount ?? 0) > 0 ? `Re-opened ${r.reopenCount}×` : undefined}
      />
    ),
  },
  { key: 'callType', header: 'Type', width: 120, wrap: false },
  { key: 'regDate', header: 'Registered', width: 150, render: (r) => fmtLongSmart(r.regDate) },
  { key: 'complaintDate', header: 'Complaint Date', width: 140, render: (r) => fmtLongDate(r.complaintDate) },
  { key: 'partyName', header: 'Party Name', width: 220 },
  { key: 'city', header: 'City', width: 110 },
  { key: 'productName', header: 'Product', width: 130 },
  { key: 'serial', header: 'Serial', width: 90, wrap: false },
  { key: 'complaintReported', header: 'Complaint Reported', width: 220 },
  { key: 'allocatedTo', header: 'Allocated To', width: 150 },
  { key: 'lastStatus', header: 'Last Visit Status', width: 170 },
  // The latest visit's Call Pending Reason (call_dates, 0433) -- the user,
  // 2026-12-04: "Add call pending reason in Pending Call screen -- add this in
  // the column", named "Call Pending Reason". Shown in every mode; it is not an
  // Audit Mode requirement. Blank where no visit gave one.
  { key: 'pendingReason', header: 'Call Pending Reason', width: 190 },
];

export function PendingCalls() {
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const scope = useAccessScope();
  const [rows, setRows] = useState<Row[]>([]);
  const [type, setType] = useState<CallFamily | ''>('');
  const [limit, setLimit] = useState(PAGE);
  const [lastSync, setLastSync] = useState<number>(0);
  // Re-allotment, the same one field as on the registers: a pending call is
  // exactly the call somebody most often needs to hand to another engineer,
  // and until now that meant leaving this screen to find it again on its own
  // register — twice over, since the register depends on the call's type.
  const allotTeam = useTeamEngineers();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [allotTo, setAllotTo] = useState('');
  const [allotBusy, setAllotBusy] = useState(false);
  // The same right as on each register (0126), and PER REGISTER since 0287:
  // a Field call moves with calls.allot, an Installation call with
  // install.allot, a PM call with pm.allot. This list mixes all three, so the
  // right is asked of each call, not of the screen.
  const allotKey = (fam: CallFamily | '') => (fam === 'install' ? 'install.allot' : fam === 'pm' ? 'pm.allot' : 'calls.allot');
  const mayAllotAny = can('calls.allot') || can('install.allot') || can('pm.allot');
  const mayAllot = mayAllotAny && allotTeam.names.length > 0;
  const allotBlocked = !mayAllotAny && allotTeam.canPick;
  const [state, setState] = useState<CallState | ''>('');
  const audit = useAuditMode();
  // A Reopened filter left set when Audit Mode comes on is let go of.
  useEffect(() => { if (audit.on && state === 'Reopened') setState(''); }, [audit.on, state]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  // THE LIST FAILED TO LOAD, as distinct from any other error on this screen
  // (a re-allotment that was refused also sets `msg`). An empty list after a
  // failed read proves nothing, so the empty text must not claim anything.
  const [loadFailed, setLoadFailed] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(
    supabaseConfigured() ? null : { tone: 'info', text: 'Connect the database in Settings to load pending calls.' },
  );

  const load = async (want = limit) => {
    if (!supabaseConfigured()) return;
    setBusy(true);
    setMsg({ tone: 'info', text: 'Loading pending calls…' });
    // OPEN FROM THIS DEVICE FIRST (the user, 2026-11-27: open calls cached like
    // the Product Database): the copy shows at once, the server's list replaces
    // it when it arrives, and if the server cannot be reached the copy stays,
    // saying how old it is. Saving (Allot) still goes to the server.
    let fromDevice: { rows: Record<string, unknown>[]; at: number | null } | null = null;
    try {
      fromDevice = await deviceOpenCalls();
      if (fromDevice && fromDevice.rows.length) {
        setRows(fromDevice.rows.slice(0, want).map((c, i) => ({ ...c, id: String(c._id ?? c.ucn ?? i) })) as Row[]);
        setMsg({ tone: 'info', text: `Showing the ${fromDevice.rows.length} open calls kept on this device — checking the server…` });
      }
    } catch { fromDevice = null; }
    try {
      const r = await listPendingCalls('', want);
      setRows(r.map((c, i) => ({ ...c, id: String(c._id ?? c.ucn ?? i) })) as Row[]);
      setLastSync(Date.now());
      setLoadFailed(false);
      setMsg({ tone: 'ok', text: `${r.length} pending call${r.length === 1 ? '' : 's'} — nothing here has been closed yet.` });
    } catch (e) {
      const text = e instanceof Error ? e.message : String(e);
      if (fromDevice && fromDevice.rows.length) {
        // The device's copy stays on screen: older, but not nothing.
        setLoadFailed(false);
        setMsg({ tone: 'info', text: `Could not reach the server — showing the ${fromDevice.rows.length} open calls kept on this device${
          fromDevice.at ? `, as of ${formatDayTime(new Date(fromDevice.at).toISOString())}` : ''}. Allotting needs a connection.` });
        return;
      }
      setLoadFailed(true);
      setMsg({
        tone: 'error',
        text: isMissingTable(text, 'pending_calls')
          ? 'Pending calls need migration 0012_call_state.sql — run it in the Supabase SQL editor.'
          : `Load failed: ${text}`,
      });
    } finally { setBusy(false); }
  };
  useEffect(() => { void load(PAGE); /* eslint-disable-next-line */ }, []);
  const moreAvailable = rows.length >= limit;
  // THE PM HIDE RULE (Admin Config; the user, 2026-11-26: "2. Yes" -- Pending
  // Calls follows it too): a PM call the PM register hides is not listed or
  // counted here either. No line says how many (the user, 2026-11-27: "Remove the line").
  const [pmRule, setPmRule] = useState<PmHideRules>(NO_PM_HIDE);
  useEffect(() => {
    if (!supabaseConfigured()) return;
    getPmHideRules().then(setPmRule).catch(() => { /* unread: nothing hidden */ });
  }, []);
  const ruleHides = (r: Row) => pmHideOn(pmRule) && callFamily(r.callType) === 'pm' && hiddenByMissedPmRule(pmRule, r.regDate, r.addedOn, r.callState ?? r.state);
  // THE CALL PENDING REASON, read for the calls loaded -- the registers' own
  // source (call_dates, 150 UCNs a request) -- and joined onto each row so the
  // column, the search and the CSV all carry it. A failed read leaves it blank.
  const ucnKey = useMemo(() => rows.map((r) => String(r.ucn ?? '')).filter(Boolean).join('|'), [rows]);
  const [reasons, setReasons] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (!supabaseConfigured() || !ucnKey) return;
    let alive = true;
    void callDatesFor(ucnKey.split('|'))
      .then((m) => { if (alive) setReasons(new Map([...m].map(([u, d]) => [u, d.pendingReason.trim()]))); })
      .catch(() => { /* the column stays blank */ });
    return () => { alive = false; };
  }, [ucnKey, lastSync]);
  const withReasons = useMemo(
    () => rows.map((r): Row => ({ ...r, pendingReason: reasons.get(String(r.ucn ?? '')) ?? '' })),
    [rows, reasons]);
  const shown = useMemo(() => (pmHideOn(pmRule) ? withReasons.filter((r) => !ruleHides(r)) : withReasons),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [withReasons, pmRule]);
  // ENGINEER WISE, as the Field Call and Spare registers already do it: a chip
  // per name with what they are carrying, and a click to see only theirs. The
  // register grouped by engineer but had no way to pick one.
  const [engineerFilter, setEngineerFilter] = useState('');
  // Each Load more doubles what is loaded (2026-11-28).
  const loadMore = () => { const n = limit * 2; setLimit(n); void load(n); };

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return shown.filter((r) =>
      (scope.all || allowsAllottee(scope, r.allocatedTo)) &&
      (!type || callFamily(r.callType) === type) &&
      (!engineerFilter || String(r.allocatedTo ?? '').trim() === engineerFilter) &&
      (!state || String(r.state ?? '') === state) &&
      (!needle || ['ucn', 'partyName', 'city', 'productName', 'serial', 'complaintReported', 'allocatedTo', 'pendingReason'].some(
        (k) => String(r[k] ?? '').toLowerCase().includes(needle),
      )),
    );
  }, [shown, type, state, q, scope, engineerFilter]);

  const saveAllotment = async () => {
    const chosen = visible.filter((r) => picked.has(String(r.id)));
    const refused = chosen.filter((r) => !can(allotKey(callFamily(r.callType))));
    if (refused.length) {
      setMsg({ tone: 'error', text: `Your role cannot re-allocate ${refused.length === 1 ? 'this call' : 'these calls'} — `
        + `${refused.map((r) => String(r.ucn ?? '')).join(', ')}. Re-allocating is its own tick on each register `
        + '(Field, Installation, PM) under Roles & Permissions. Nothing was moved.' });
      return;
    }
    const ucns = chosen.map((r) => String(r.ucn ?? '').trim()).filter(Boolean);
    if (!ucns.length || !allotTo) return;
    setAllotBusy(true);
    const res = await reallocateCalls(ucns, allotTo);
    setAllotBusy(false);
    // A PARTIAL move still moved some (finding 48): re-read so they show where they now are.
    if (!res.ok) { setMsg({ tone: 'error', text: res.error ?? 'Could not re-allot.' }); if (res.updated) void load(); return; }
    setMsg({ tone: 'ok', text: `${res.updated} call${res.updated === 1 ? '' : 's'} allotted to ${allotTo}.` });
    setPicked(new Set()); setAllotTo('');
    void load();
  };

  // Counted with every filter applied EXCEPT the engineer's own, so each chip
  // shows what clicking it would actually give you. Over the rows LOADED, so
  // `more` marks them as lower bounds.
  const engineerCounts = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const c = new Map<string, number>();
    shown.forEach((r) => {
      if (!(scope.all || allowsAllottee(scope, r.allocatedTo))) return;
      if (type && callFamily(r.callType) !== type) return;
      if (state && String(r.state ?? '') !== state) return;
      if (needle && !['ucn', 'partyName', 'city', 'productName', 'serial', 'complaintReported', 'allocatedTo']
        .some((k) => String(r[k] ?? '').toLowerCase().includes(needle))) return;
      const n = String(r.allocatedTo ?? '').trim();
      c.set(n, (c.get(n) ?? 0) + 1);
    });
    return [...c.entries()].map(([key, count]) => ({ key, count }));
  }, [shown, type, state, q, scope]);

  // Counted with every filter EXCEPT the state itself (D-040): counted after
  // it, choosing one tile set every other tile to 0, so the tiles stopped
  // saying what clicking them would give. Over the rows LOADED, so a `+` when
  // more exist.
  const counts = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const c: Record<string, number> = {};
    shown.forEach((r) => {
      if (!(scope.all || allowsAllottee(scope, r.allocatedTo))) return;
      if (type && callFamily(r.callType) !== type) return;
      if (engineerFilter && String(r.allocatedTo ?? '').trim() !== engineerFilter) return;
      if (needle && !['ucn', 'partyName', 'city', 'productName', 'serial', 'complaintReported', 'allocatedTo']
        .some((k) => String(r[k] ?? '').toLowerCase().includes(needle))) return;
      const s = String(r.state ?? ''); c[s] = (c[s] ?? 0) + 1;
    });
    return c;
  }, [shown, type, engineerFilter, q, scope]);

  return (
    <div>
      <PageHeader
        onRefresh={() => void load()}
        refreshing={busy}
        syncedAt={lastSync}
        title="Pending Calls"
        subtitle="Every open call across Field, Installation and PM — unattended, unsolved or awaiting a report."
        icon="🔥"
        count={visible.length}
        countMore={moreAvailable}
        onLoadMore={loadMore}
        loadingMore={busy}
        status={
          <>
            <span
              className={`conn-dot ${scope.all ? 'conn-on' : 'conn-off'}`}
              title={scope.all ? 'You can see every pending call' : scope.isManager ? `Your team: ${scope.reports.join(', ')}` : 'You see only calls allotted to you'}
            >
              {scope.all ? '🌐 All calls' : scope.isManager ? `👥 Your team${user?.fullName ? ` · ${user.fullName}` : ''}` : `🙋 Your calls${user?.fullName ? ` · ${user.fullName}` : ''}`}
            </span>
            <span className={`conn-dot ${supabaseConfigured() ? 'conn-on' : 'conn-off'}`} title={supabaseConfigured() ? 'Reading from the Supabase database' : 'Not connected'}>
              {supabaseConfigured() ? '● Database connected' : '○ Not connected'}
            </span>
          </>
        }
      />

      {msg && (
        <div className={`sheet-banner sheet-banner-${msg.tone}`}>
          <span>{msg.text}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setMsg(null)}>✕</button>
        </div>
      )}

      <div className="pc-summary">
        {(['Unattended', 'Unsolved', 'Report pending', 'Reopened'] as CallState[]).filter((s) => !(audit.on && s === 'Reopened')).map((s) => (
          <button
            key={s}
            className={`pc-tile ${state === s ? 'pc-tile-on' : ''}`}
            onClick={() => setState(state === s ? '' : s)}
            title={`Show only ${s.toLowerCase()} calls`}
          >
            <span className="pc-tile-n">{counts[s] ?? 0}{moreAvailable ? '+' : ''}</span>
            <StateBadge state={s} />
          </button>
        ))}
      </div>

      <FacetChips
        options={engineerCounts}
        value={engineerFilter}
        onChange={setEngineerFilter}
        allLabel="All engineers"
        blankLabel="— not allotted —"
        title="Engineer"
        storeKey="pending.engineer"
        more={moreAvailable}
      />

      {allotBlocked && (
        <p className="muted" style={{ margin: '4px 2px 0', fontSize: 12.5 }}>
          Re-allocating a call needs that register’s <b>Re-allocate</b> permission (Field, Installation or PM),
          which your role does not have — an administrator can grant it under Roles &amp; Permissions.
        </p>
      )}

      <DataTable<Row>
        columns={COLUMNS}
        rows={visible}
        getRowId={(r) => r.id}
        storageKey="pendingCalls"
        rowsBeforeScroll={16}
        dense
        selectable={mayAllot}
        selected={picked}
        onSelectedChange={setPicked}
        bulkBar={(ids, clear) => (
          <>
            <b>{ids.length} selected</b>
            <span className="muted">Allot to</span>
            <SelectPicker value={allotTo} onChange={setAllotTo} disabled={allotBusy}
              placeholder="— choose an engineer —" options={allotTeam.names} />
            <button className="btn btn-primary btn-sm" disabled={!allotTo || allotBusy} onClick={() => void saveAllotment()}>
              {allotBusy ? 'Saving…' : `Save ${ids.length}`}
            </button>
            <button className="btn btn-ghost btn-sm" disabled={allotBusy} onClick={clear}>Clear</button>
          </>
        )}
        // Region, engineer, call status — the same three the registers group by.
        groupable={[
          { key: 'callType', label: 'Type' },
          { key: 'allocatedTo', label: 'Engineer' },
          { key: 'state', label: 'Call Status' },
        ]}
        onRowClick={(r) => {
          const fam = callFamily(r.callType);
          navigate(fam === 'install' ? '/installations' : fam === 'pm' ? '/pm-calls' : '/field-calls',
            { state: { editUcn: String(r.ucn ?? '') } });
        }}
        // AN EMPTY LIST PROVES WHAT THE READER WAS SHOWN, never what exists.
        // "Everything is closed" is said only by a role that sees every call,
        // with no filter narrowing the list; otherwise the screen says which.
        emptyText={busy ? 'Loading…'
          : loadFailed ? 'The list could not be loaded — see the message above.'
          : (q.trim() || type || state || engineerFilter) ? 'No pending calls match these filters.'
          : (scope.all && seesEveryRecord(user, can)) ? 'No pending calls — everything is closed.'
          : 'Nothing is pending that you can see — your role is shown its own calls and its team’s, not the whole register.'}
        toolbar={
          <Toolbar>
            <SearchBox value={q} onChange={setQ} placeholder="UCN, party, product, serial, engineer…" />
            <div className="row">
              {TYPES.map((t) => (
                <button key={t.key || 'all'} className={`chip ${type === t.key ? 'chip-on' : ''}`} onClick={() => setType(t.key)}>{t.label}</button>
              ))}
            </div>
            <SelectPicker value={state} onChange={(v) => setState(v as CallState | '')}
              placeholder="Any status" options={STATES.filter((s) => s && !(audit.on && s === 'Reopened')).map((s) => String(s))} />
            <button
              className="btn btn-sm"
              onClick={() => csvExport('pending-calls.csv', COLUMNS.map((c) => ({ key: c.key, header: c.header })), visible as unknown as Record<string, unknown>[], partial(moreAvailable))}
            >
              ⭳ Export CSV
            </button>
          </Toolbar>
        }
      />
    </div>
  );
}
