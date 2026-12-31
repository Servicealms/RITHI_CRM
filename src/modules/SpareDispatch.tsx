import { isMissingTable } from '../lib/dberror';
import { useRegionByEngineer, regionFor } from '../lib/access';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader, Modal, Toolbar, SearchBox, EmptyState, Drawer } from '../components/ui/ui';
import { DataTable, type Column } from '../components/table/DataTable';
import { csvExport, fmtLongDate, timeAgo, todayISO } from '../lib/format';
import {
  listPendingDispatch, dispatchSpareLines, dropSpareLines, supabaseConfigured,
  listStockOutLines, listStockOutRemovals, undoStockOut,
} from '../lib/supabase';
import { loadCache, saveCache, isStale, SYNC_TTL_MS, startBackgroundSync } from '../lib/cache';
import { logAudit } from '../lib/audit';
import { formatDayTime } from '../lib/dates';
import { useAuth } from '../lib/auth';
import { seesEveryRecord } from '../lib/rbac';
import {
  toPendingLine, groupByEngineer, daysWaiting, ageTone, selectionProblem, selectedFrom, summarise,
  type PendingLine, type EngineerQueue,
} from '../lib/sparedispatch';
import { partDescription } from '../lib/handstock';
import './fieldcalls.css';
import { cappedAt } from '../lib/exportscope';
import { useAuditMode } from '../lib/auditMode';

// ===========================================================================
// PENDING DISPATCH — the Stores queue.
//
// Approvals are decided per spare, but dispatch is a BATCH: the Stores
// incharge works one engineer at a time, ticks everything that is going to
// them, and books it all out under a single stock out. So this screen is the
// Stores view of the register, not another copy of it:
//
//   • grouped by ENGINEER, longest-waiting first — the order Stores works in;
//   • multi-select within a group, with select-all per engineer;
//   • one "Dispatch" that creates the stock out, generates the SO and DC
//     numbers and stamps every spare in the batch (dispatch_spare_lines(),
//     migration 0027_spare_dispatch.sql) — atomically, so a batch never lands
//     half done.
//
// A batch may not span two engineers: a DC is one delivery to one person. The
// button says so before the database has to.
//
// What happens next needs no further step: the stock out is what hand stock
// counts (0023), with no acknowledgement needed, so the spares appear in the
// engineer's hand stock and in the call report's consumption picker the moment
// they are booked out. The engineer's acknowledgement stays a confirmation on
// the spare request, not a condition for holding the part.
// ===========================================================================

const CACHE_KEY = 'spareDispatch';
// THE MOST THE QUEUE READS. `listPendingDispatch` pages through `allRows` and
// stops here SILENTLY, so a queue that fills it may hold more than it shows.
// One constant for the read, the counts and the export, so they cannot drift.
const QUEUE_CAP = 2000;
// The same for the flat list of issued spares: `listStockOutLines` stops here.
const STOCK_OUT_CAP = 5000;
const MIGRATION_HINT = 'Pending dispatch needs migration 0027_spare_dispatch.sql — run it in the Supabase SQL editor (apply bundle: Spare_1.sql).';

type Tab = 'queue' | 'sent';

export function SpareDispatch() {
  const { user, can } = useAuth();
  // Whether this reader is shown the WHOLE queue or a slice of it — the client
  // copy of can_view_all_calls(). Used only to decide which of two true things
  // an empty queue is allowed to say.
  const seesAll = seesEveryRecord(user, can);
  const navigate = useNavigate();
  const onDb = supabaseConfigured();
  const mayDispatch = can('spare.dispatch');
  const mayDrop = can('spare.drop');
  const cached = onDb ? loadCache<PendingLine & { id: string }>(CACHE_KEY) : null;
  const [tab, setTab] = useState<Tab>('queue');
  const [lines, setLines] = useState<PendingLine[]>(cached?.rows ?? []);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  // A short queue opens itself the first time it loads — but only as a STARTING
  // point. It used to be `open.has(key) || queues.length <= 3`, which meant that
  // with three or fewer engineers the open set was ignored and neither Collapse
  // all nor the card header could ever close one.
  const seededOpen = useRef(false);
  // The register links here with ?engineer=…, so "Dispatch…" on a spare lands
  // on that engineer's queue instead of the whole list.
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get('engineer') ?? '');
  const [busy, setBusy] = useState(false);
  // Read by the background sync, which waits while a read is in flight.
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const [confirming, setConfirming] = useState(false);
  const [lastSync, setLastSync] = useState(cached?.at ?? '');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(
    onDb ? null : { tone: 'info', text: 'Connect the database in Settings to load the dispatch queue.' },
  );

  const load = async () => {
    if (!onDb) return;
    setBusy(true);
    try {
      const mapped = (await listPendingDispatch(QUEUE_CAP)).map(toPendingLine);
      setLines(mapped);
      setPicked((cur) => new Set([...cur].filter((id) => mapped.some((l) => l.line_id === id))));
      setLastSync(saveCache(CACHE_KEY, mapped.map((l) => ({ ...l, id: String(l.line_id) }))));
      // A ZERO-ROW READ DOES NOT PROVE THE QUEUE IS EMPTY. It proves this
      // reader was shown nothing, and the queue is bounded by the spare read
      // policies: an office role sees every request, everybody else sees their
      // own and their team's. "Every approved spare has been booked out" is the
      // strong claim and only an office role's empty queue supports it.
      // Reported 2026-09-18 — a Stores Incharge looking at this message could
      // not tell whether the queue was clear or whether he was being shown a
      // slice of it, and neither could anybody he asked.
      setMsg(mapped.length
        ? { tone: 'ok', text: `${mapped.length} spare${mapped.length === 1 ? '' : 's'} waiting to go out.` }
        : seesAll
          ? { tone: 'ok', text: 'Nothing waiting — every approved spare has been booked out.' }
          : { tone: 'info', text: 'Nothing waiting to go out that you can see. Your role is shown its own and its team\u2019s spares, not the whole queue.' });
    } catch (e) {
      const text = e instanceof Error ? e.message : String(e);
      setMsg({
        tone: 'error',
        text: isMissingTable(text, 'spare_pending_dispatch') ? MIGRATION_HINT : `Load failed: ${text}`,
      });
    } finally { setBusy(false); }
  };
  useEffect(() => {
    if (onDb && lines.length && !isStale(lastSync)) setMsg({ tone: 'info', text: `Showing cached data — synced ${timeAgo(lastSync)}. ↻ Refresh to update.` });
    else void load();
    const stop = onDb ? startBackgroundSync(() => void load(), () => busyRef.current) : undefined;
    return () => stop?.();
    // eslint-disable-next-line
  }, []);

  const regionOf = useRegionByEngineer();
  const visibleBase = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return lines;
    return lines.filter((l) => [l.engineer, l.or_no, l.line_uid, l.part, l.ucn, l.call_number, l.party_name]
      .some((v) => v.toLowerCase().includes(q)));
  }, [lines, search]);
  // REGION (2026-11-13): the engineer's CURRENT User Master region, on the
  // screen and in its export alike -- read when shown, never stored.
  const visible = useMemo(() => visibleBase.map((r) => ({ ...r, region: regionFor(regionOf, r.engineer) })), [visibleBase, regionOf]);

  const queues = useMemo(() => groupByEngineer(visible), [visible]);
  // Seed once, on the first load that has anything in it: a short queue starts
  // open, and from then on the open set is the only thing that decides.
  useEffect(() => {
    if (seededOpen.current || !queues.length) return;
    seededOpen.current = true;
    if (queues.length <= 3) setOpen(new Set(queues.map((q) => q.engineer_key)));
  }, [queues]);
  const selected = useMemo(() => selectedFrom(lines, picked), [lines, picked]);
  const problem = selectionProblem(selected);

  // The engineer a batch would go to — the only one in the selection.
  const target = selected[0]?.engineer ?? '';

  // PARTIAL DISPATCH: how many units of each line this stock out carries.
  // Defaults to everything still outstanding; Stores types a smaller number
  // when only part of it is on the shelf. The remainder stays in the queue.
  const [qtyFor, setQtyFor] = useState<Record<number, number>>({});
  const qtyOf = (l: PendingLine) => Math.min(qtyFor[l.line_id] ?? l.qty, l.qty);
  const setQty = (id: number, v: number, max: number) =>
    setQtyFor((cur) => ({ ...cur, [id]: Math.max(1, Math.min(Math.floor(v) || 1, max)) }));
  const pickedQty = selected.reduce((t, l) => t + qtyOf(l), 0);

  // REFURBISHED: a recycled spare carries the same description under an
  // R-prefixed part number. Stores marks it as the spare is booked out; the
  // request keeps saying what was asked for.
  const [refurbFor, setRefurbFor] = useState<Set<number>>(new Set());
  // REFURB IS NOT AUDITABLE (the user, 2026-10-12): gone while Audit Mode is on.
  const audit = useAuditMode();
  const isRefurb = (id: number) => refurbFor.has(id);
  const toggleRefurb = (id: number) => setRefurbFor((cur) => {
    const next = new Set(cur);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const toggle = (id: number) => setPicked((cur) => {
    const next = new Set(cur);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  // Ticking a whole engineer replaces the selection rather than adding to it:
  // a batch is one engineer's, so carrying another's forward could only ever
  // produce a selection the dispatch would refuse.
  const toggleGroup = (g: EngineerQueue) => setPicked((cur) => {
    const ids = g.lines.map((l) => l.line_id);
    const allOn = ids.every((id) => cur.has(id));
    if (allOn) return new Set([...cur].filter((id) => !ids.includes(id)));
    const otherEngineer = [...cur].some((id) => !ids.includes(id));
    return new Set(otherEngineer ? ids : [...cur, ...ids]);
  });

  const runDispatch = async (courier: string, remarks: string, dcDate: string) => {
    setBusy(true);
    // `fullName`, NOT `name`. The User type has no `name` — it only
    // type-checked because BaseRecord carries an index signature, so this was
    // `undefined` every time and fell through to the email. The database
    // stamps this column from the session now (0211), so what is sent here is
    // belt-and-braces; it is still what the screen shows before a refresh.
    const actor = String(user?.fullName ?? user?.email ?? '');
    const ids = selected.map((l) => l.line_id);
    const qtys = selected.map((l) => qtyOf(l));
    // NOT AUDITABLE (0415): never sent while Audit Mode is on.
    const refurb = selected.map((l) => !audit.on && isRefurb(l.line_id));
    const res = await dispatchSpareLines(ids, courier, remarks, dcDate, actor, qtys, refurb);
    setBusy(false);
    if (!res.ok) { setMsg({ tone: 'error', text: res.error ?? 'Dispatch failed.' }); return; }
    setQtyFor({}); setRefurbFor(new Set());
    const so = String(res.dispatch?.uid ?? '');
    const dc = String(res.dispatch?.dc_number ?? '');
    logAudit({
      action: 'spare.dispatch', target: so, status: 'ok',
      meta: { engineer: target, spares: ids.length, stock_out: so, dc, courier },
    });
    setConfirming(false);
    setPicked(new Set());
    setMsg({
      tone: 'ok',
      text: `Stock out ${so} — ${ids.length} spare${ids.length === 1 ? '' : 's'} booked out to ${target}. It is in their hand stock now.`,
    });
    await load();
    // Straight to the challan: the delivery does not leave Stores without it.
    navigate(`/dc/${encodeURIComponent(so)}`);
  };

  // Stores drops the selected lines instead of sending them (no DC generated).
  const runDrop = async () => {
    const reason = prompt(`Reason for dropping ${selected.length} spare${selected.length === 1 ? '' : 's'}? (short supply, no longer needed, superseded…)`);
    if (reason == null) return;
    // A DROP IS RECORDED WITH ITS REASON (D-043). OK on an empty box used to
    // send '' and the spares were dropped with none; the database refuses
    // that now too (0313).
    if (!reason.trim()) { setMsg({ tone: 'error', text: 'Nothing was dropped — a drop needs a reason.' }); return; }
    setBusy(true);
    // `fullName`, NOT `name`. The User type has no `name` — it only
    // type-checked because BaseRecord carries an index signature, so this was
    // `undefined` every time and fell through to the email. The database
    // stamps this column from the session now (0211), so what is sent here is
    // belt-and-braces; it is still what the screen shows before a refresh.
    const actor = String(user?.fullName ?? user?.email ?? '');
    const ids = selected.map((l) => l.line_id);
    const res = await dropSpareLines(ids, reason.trim(), actor);
    setBusy(false);
    if (!res.ok) { setMsg({ tone: 'error', text: res.error ?? 'Could not drop the spares.' }); return; }
    logAudit({ action: 'spare.drop', target: String(ids.length), status: 'ok', meta: { spares: ids.length, reason: reason.trim() } });
    setPicked(new Set());
    setMsg({ tone: 'ok', text: `Dropped ${ids.length} spare${ids.length === 1 ? '' : 's'} — recorded as not sent.` });
    await load();
  };

  return (
    <div>
      <PageHeader
        onRefresh={() => void load()}
        refreshing={busy}
        syncedAt={lastSync}
        title="Pending Dispatch"
        subtitle="Approved spares waiting at Stores, grouped by engineer. Tick and book them out in one stock out."
        icon="🚚"
        count={visible.length}
        // A QUEUE THAT FILLED THE READ IS A LOWER BOUND, and says so.
        countMore={lines.length >= QUEUE_CAP}
      />

      {msg && (
        <div className={`sheet-banner sheet-banner-${msg.tone}`}>
          <span>{msg.text}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setMsg(null)}>✕</button>
        </div>
      )}


      <div className="stage-chips hs-tabs">
        <button className={`chip ${tab === 'queue' ? 'chip-on' : ''}`} onClick={() => setTab('queue')}>🚚 Queue <b>{lines.length}{lines.length >= QUEUE_CAP ? '+' : ''}</b></button>
        <button className={`chip ${tab === 'sent' ? 'chip-on' : ''}`} onClick={() => setTab('sent')}>📄 Stock outs</button>
      </div>

      {tab === 'sent' ? <StockOuts onMigrationError={() => setMsg({ tone: 'error', text: MIGRATION_HINT })} onPrint={(so) => navigate(`/dc/${encodeURIComponent(so)}`)}
          onDeclare={(so) => navigate(`/declaration/${encodeURIComponent(so)}`)} /> : (
        <>
          <Toolbar>
            <SearchBox value={search} onChange={setSearch} placeholder="Engineer, OR, spare ID, part, party…" />
            <button className="btn btn-sm" onClick={() => setOpen(new Set(queues.map((q) => q.engineer_key)))}>⌄ Expand all</button>
            <button className="btn btn-sm" onClick={() => setOpen(new Set())}>⌃ Collapse all</button>
            <div className="spacer" />
            {lines.length > 0 && (
              <button
                className="btn btn-sm"
                onClick={() => csvExport('pending-dispatch.csv', [
                  { key: 'engineer', header: 'Engineer' }, { key: 'region', header: 'Region' }, { key: 'or_no', header: 'OR' },
                  { key: 'line_uid', header: 'Spare ID' }, { key: 'part', header: 'Part' },
                  { key: 'qty', header: 'Qty' }, { key: 'req_type', header: 'Type' },
                  { key: 'call_number', header: 'Call' }, { key: 'party_name', header: 'Party' },
                  { key: 'waiting_since', header: 'Waiting since' },
                ], visible as unknown as Record<string, unknown>[], cappedAt(lines.length, QUEUE_CAP))}
              >⭳ Export CSV</button>
            )}
          </Toolbar>

          {/* A QUEUE THAT FILLED ITS READ (finding 21). It is read ENGINEER BY
              ENGINEER, A to Z (listPendingDispatch orders by engineer, OR, row),
              so a cut ends part-way through ONE engineer -- whose total is then
              short -- and everyone after them is not shown at all. Saying "each
              engineer's totals may be short" pointed at the cards on screen,
              which are mostly complete, instead of the engineers who are absent. */}
          {lines.length >= QUEUE_CAP && (
            <div className="sheet-banner sheet-banner-info">
              <span>The queue stopped at {QUEUE_CAP.toLocaleString()} lines. It is read engineer by engineer, A to Z, so it ends part-way through <b>{lines[lines.length - 1]?.engineer || 'the last engineer shown'}</b> — that total may be short — and anyone after them alphabetically is not shown at all.</span>
            </div>
          )}

          {!queues.length ? (
            <EmptyState
              title={!lines.length ? 'Nothing waiting for dispatch'
                : lines.length >= QUEUE_CAP ? 'No spares match this search among the lines loaded'
                : 'No spares match this search.'}
              hint={lines.length ? undefined : 'A spare appears here once it has cleared every approval it needs.'}
            />
          ) : queues.map((q) => (
            <QueueCard
              key={q.engineer_key}
              queue={q}
              picked={picked}
              expanded={open.has(q.engineer_key)}
              onExpand={() => setOpen((cur) => {
                const next = new Set(cur);
                if (next.has(q.engineer_key)) next.delete(q.engineer_key); else next.add(q.engineer_key);
                return next;
              })}
              onToggle={toggle}
              onToggleAll={() => toggleGroup(q)}
              qtyOf={qtyOf}
              onQty={setQty}
              isRefurb={isRefurb}
              auditOn={audit.on}
              onRefurb={toggleRefurb}
            />
          ))}

          {/* The action bar only appears once something is ticked, and says
              what would go out — a DC is a document, not an undo. */}
          {!!selected.length && (
            <div className="dispatch-bar card card-pad">
              <div>
                <b>{selected.length}</b> spare{selected.length === 1 ? '' : 's'}
                {' · '}<b>{pickedQty}</b> unit{pickedQty === 1 ? '' : 's'}
                {!problem && <> → <b>{target}</b></>}
                {problem && <span className="badge badge-warning" style={{ marginLeft: 8 }}>{problem}</span>}
              </div>
              <div className="spacer" />
              <button className="btn btn-sm" onClick={() => setPicked(new Set())}>Clear</button>
              {mayDrop && (
                <button
                  className="btn btn-sm btn-danger"
                  disabled={busy || !selected.length}
                  title="Drop these spares — record as not sent (no DC)"
                  onClick={() => void runDrop()}
                >⊘ Drop {selected.length}</button>
              )}
              <button
                className="btn btn-sm btn-primary"
                disabled={!!problem || !mayDispatch || busy}
                title={mayDispatch ? undefined : 'Dispatch needs the spare.dispatch permission'}
                onClick={() => setConfirming(true)}
              >🚚 Dispatch {selected.length}</button>
            </div>
          )}
        </>
      )}

      <DispatchModal
        open={confirming}
        engineer={target}
        lines={selected}
        busy={busy}
        onClose={() => setConfirming(false)}
        onConfirm={runDispatch}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// One engineer's queue: a header that can be ticked whole, and the spares.
// ---------------------------------------------------------------------------
function QueueCard({ queue, picked, expanded, onExpand, onToggle, onToggleAll, qtyOf, onQty, isRefurb, onRefurb, auditOn }: {
  queue: EngineerQueue;
  picked: Set<number>;
  expanded: boolean;
  onExpand: () => void;
  onToggle: (id: number) => void;
  onToggleAll: () => void;
  qtyOf: (l: PendingLine) => number;
  onQty: (id: number, v: number, max: number) => void;
  isRefurb: (id: number) => boolean;
  onRefurb: (id: number) => void;
  auditOn: boolean;
}) {
  const ids = queue.lines.map((l) => l.line_id);
  const on = ids.filter((id) => picked.has(id)).length;
  const days = daysWaiting(queue.oldest);
  return (
    <div className="card queue-card">
      <div className="queue-head">
        <input
          type="checkbox"
          checked={on === ids.length && ids.length > 0}
          ref={(el) => { if (el) el.indeterminate = on > 0 && on < ids.length; }}
          onChange={onToggleAll}
          aria-label={`Select every spare for ${queue.engineer}`}
        />
        <button className="btn btn-ghost btn-sm queue-name" onClick={onExpand}>
          {expanded ? '⌄' : '›'} <b>{queue.engineer}</b>
        </button>
        <span className="muted">{queue.spares} spare{queue.spares === 1 ? '' : 's'} · {queue.qty} unit{queue.qty === 1 ? '' : 's'} · {queue.orders} OR{queue.orders === 1 ? '' : 's'}</span>
        <div className="spacer" />
        {!!queue.oldest && (
          <span className={`badge badge-${ageTone(days)}`} title={`Oldest waiting since ${fmtLongDate(queue.oldest)}`}>
            waiting {days} day{days === 1 ? '' : 's'}
          </span>
        )}
        {on > 0 && <span className="badge badge-info">{on} ticked</span>}
      </div>

      {expanded && (
        <div className="queue-lines">
          {queue.lines.map((l) => {
            const days = daysWaiting(l.waiting_since ?? '');
            return (
              <label key={l.line_id} className={`queue-line ${picked.has(l.line_id) ? 'queue-line-on' : ''}`}>
                <input type="checkbox" checked={picked.has(l.line_id)} onChange={() => onToggle(l.line_id)} />
                <span className="ql-id" title="Spare ID">{l.line_uid || `${l.or_no}-${l.row_no}`}</span>
                <span className="ql-part">
                  <b>{l.part_code}</b>{partDescription(l.part) && <> — {partDescription(l.part)}</>}
                </span>
                <span className="ql-qty" onClick={(e) => e.preventDefault()}>
                  ×
                  <input
                    className="input ql-qty-in" type="number" min={1} max={l.qty}
                    value={qtyOf(l)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => onQty(l.line_id, Number(e.target.value), l.qty)}
                    title={`Up to ${l.qty} to send${l.dispatched_qty > 0 ? ` (${l.dispatched_qty} of ${l.requested_qty} already sent)` : ''}`}
                  />
                  <span className="muted"> / {l.qty}</span>
                </span>
                {!auditOn && <button
                  className={`btn btn-sm ${isRefurb(l.line_id) ? 'btn-primary' : ''}`}
                  title={isRefurb(l.line_id)
                    ? 'Issuing the recycled part — the engineer is told it is refurbished'
                    : 'Issue the recycled equivalent (R-prefixed part number)'}
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); onRefurb(l.line_id); }}
                >♻ {isRefurb(l.line_id) ? 'Refurbished' : 'Refurb'}</button>}
                {l.dispatched_qty > 0 && (
                  <span className="badge badge-info" title="Sent on an earlier stock out">
                    {l.dispatched_qty} of {l.requested_qty} sent
                  </span>
                )}
                <span className="ql-meta muted">
                  {l.req_type}
                  {l.call_number && ` · call ${l.call_number}`}
                  {l.party_name && ` · ${l.party_name}`}
                </span>
                <span className={`badge badge-${ageTone(days)}`}>{days}d</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The batch. The numbers are NOT entered: Postgres generates the stock out and
// the DC when the batch lands, so two dispatchers cannot mint the same one.
// ---------------------------------------------------------------------------
function DispatchModal({ open, engineer, lines, busy, onClose, onConfirm }: {
  open: boolean;
  engineer: string;
  lines: PendingLine[];
  busy: boolean;
  onClose: () => void;
  onConfirm: (courier: string, remarks: string, dcDate: string) => void | Promise<void>;
}) {
  const [courier, setCourier] = useState('');
  const [remarks, setRemarks] = useState('');
  const [dcDate, setDcDate] = useState(todayISO());
  useEffect(() => { if (open) { setCourier(''); setRemarks(''); setDcDate(todayISO()); } }, [open]);
  const qty = lines.reduce((t, l) => t + l.qty, 0);

  return (
    <Modal open={open} onClose={onClose} title={`Dispatch ${lines.length} spare${lines.length === 1 ? '' : 's'} to ${engineer}`} width={560}>
      <p className="muted" style={{ marginTop: 0 }}>
        {qty} unit{qty === 1 ? '' : 's'} across {new Set(lines.map((l) => l.request_uid)).size} OR
        {new Set(lines.map((l) => l.request_uid)).size === 1 ? '' : 's'}. The stock-out and DC numbers are generated when
        this is booked out. The spares count as {engineer}&rsquo;s hand stock from that moment — the acknowledgement is a
        confirmation, not a condition.
      </p>

      <div className="queue-lines queue-lines-compact">
        {lines.map((l) => (
          <div key={l.line_id} className="queue-line">
            <span className="ql-id">{l.line_uid}</span>
            <span className="ql-part"><b>{l.part_code}</b>{partDescription(l.part) && <> — {partDescription(l.part)}</>}</span>
            <span className="ql-qty">×{l.qty}</span>
          </div>
        ))}
      </div>

      <label className="field">
        <span className="field-label">DC date</span>
        <input className="input" type="date" value={dcDate} onChange={(e) => setDcDate(e.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">Courier / carried by</span>
        <input className="input" value={courier} onChange={(e) => setCourier(e.target.value)} placeholder="Blue Dart, hand delivery…" />
      </label>
      <label className="field">
        <span className="field-label">Dispatch remarks</span>
        <input className="input" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </label>

      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || !lines.length} onClick={() => void onConfirm(courier, remarks, dcDate)}>
          {busy ? 'Booking out…' : '🚚 Book out'}
        </button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Stock outs already booked — the record behind every DC.
//
// EXPORTED, because it is now TWO things: the "Stock outs" tab here, and the
// Stock Out page in its own right (the user, 2026-09-12: "Add a Separate Page
// as Stock Out - the same FlatList under Pending Dispatch"). THE SAME
// component, not a copy — two flat lists of the same record is how the two
// start disagreeing about what a column means.
// ---------------------------------------------------------------------------
export function StockOuts({ onMigrationError, onPrint, onDeclare, onCount }: {
  onMigrationError: () => void; onPrint: (stockOut: string) => void; onDeclare: (stockOut: string) => void;
  // The page above wants the number for its title badge. The tab does not, so
  // it is optional rather than state lifted out of a component that works.
  // `capped` says the read filled STOCK_OUT_CAP, so the number is a floor.
  onCount?: (n: number, capped: boolean) => void;
}) {
  // The Refurbished badge is not auditable (0415): hidden while Audit Mode is on.
  const audit = useAuditMode();
  // A FLAT list: one row per spare actually issued, not a card per stock out —
  // that is what Stores reads to see what went where, and it carries the days
  // it took from the last approval to the dispatch.
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  // ANY OTHER FAILURE IS SAID TOO (D-046). Only a missing table was acted on;
  // a missing grant, a timeout or a column error left the list empty under
  // "No stock outs yet" -- a register that failed to load reading as one with
  // nothing in it.
  const [loadErr, setLoadErr] = useState('');
  // UNDO A STOCK OUT (0563, the user, 2026-12-31). `removals` are the notes;
  // failing to read them never blocks the list, but is said.
  const { can } = useAuth();
  const mayUndo = can('stock_out.undo') && can('spare.dispatch');
  const [removals, setRemovals] = useState<Record<string, unknown>[]>([]);
  const [removalErr, setRemovalErr] = useState('');
  const [removedView, setRemovedView] = useState(false);
  const [undo, setUndo] = useState<{ so: string; lineId: string } | null>(null);
  const [done, setDone] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    listStockOutRemovals()
      .then((x) => { setRemovals(x); setRemovalErr(''); })
      .catch((e) => setRemovalErr(e instanceof Error ? e.message : String(e)));
  }, [reload]);
  const removedOn = useMemo(() => {
    const m = new Map<string, Record<string, unknown>[]>();
    removals.forEach((x) => { const k = String(x.stock_out_no); m.set(k, [...(m.get(k) ?? []), x]); });
    return m;
  }, [removals]);

  useEffect(() => {
    setBusy(true);
    setLoadErr('');
    listStockOutLines(STOCK_OUT_CAP)
      .then(setRows)
      .catch((e) => {
        if (isMissingTable(e, 'spare_stock_out_lines', 'spare_dispatches', 'spare_dispatch_lines')) onMigrationError();
        else setLoadErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
    // eslint-disable-next-line
  }, [reload]);

  const g = (r: Record<string, unknown>, k: string) => String(r[k] ?? '');
  const regionOf = useRegionByEngineer();
  const visibleBase = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => ['stock_out_no', 'dc_number', 'engineer', 'part', 'or_no', 'ucn', 'call_number', 'party_name']
      .some((k) => g(r, k).toLowerCase().includes(q)));
  }, [rows, search]);
  // REGION (2026-11-13): the engineer's CURRENT User Master region, on the
  // screen and in its export alike -- read when shown, never stored.
  const visible = useMemo(() => visibleBase.map((r) => ({ ...r, region: regionFor(regionOf, r.engineer) })), [visibleBase, regionOf]);

  useEffect(() => { onCount?.(visible.length, rows.length >= STOCK_OUT_CAP); }, [visible.length, rows.length, onCount]);

  // Slow dispatches are the point of the column, so they are coloured.
  const daysTone = (d: number) => (d >= 7 ? 'danger' : d >= 3 ? 'warning' : 'success');

  const columns: Column<Record<string, unknown>>[] = [
    {
      key: 'stock_out_no', header: 'Stock out', width: 150, wrap: false,
      render: (r) => {
        const notes = removedOn.get(g(r, 'stock_out_no'));
        return (
          <span>
            {g(r, 'stock_out_no')}
            {notes && (
              <button className="badge badge-warning" style={{ marginLeft: 6, border: 0, cursor: 'pointer' }}
                title={notes.map(removalNote).join('\n')}
                onClick={(e) => { e.stopPropagation(); setSearch(g(r, 'stock_out_no')); setRemovedView(true); }}>
                📝 {notes.length} removed
              </button>
            )}
          </span>
        );
      },
    },
    { key: 'dc_number', header: 'DC', width: 120, wrap: false },
    { key: 'dc_date', header: 'Date', width: 110, wrap: false, render: (r) => fmtLongDate(r.dc_date) },
    { key: 'engineer', header: 'Engineer', width: 150 },
    { key: 'region', header: 'Region', width: 100, wrap: false },
    {
      key: 'part', header: 'Part', width: 250,
      render: (r) => (
        <span>
          {g(r, 'part')}
          {!audit.on && String(r.refurbished) === 'true' && (
            <span className="badge badge-warning" style={{ marginLeft: 6 }} title="Recycled part issued in place of a new one">♻ Refurbished</span>
          )}
        </span>
      ),
    },
    { key: 'qty', header: 'Qty', width: 55, align: 'right', wrap: false },
    {
      key: 'days_to_dispatch', header: 'Days to dispatch', width: 130, align: 'right', wrap: false,
      render: (r) => {
        const d = Number(r.days_to_dispatch);
        if (!Number.isFinite(d)) return <span className="muted">—</span>;
        return <span className={`badge badge-${daysTone(d)}`} title="From the last approval (NSM where required) to the stock out">{d}</span>;
      },
    },
    { key: 'or_no', header: 'OR', width: 120, wrap: false },
    { key: 'call_number', header: 'Call', width: 150, wrap: false },
    { key: 'party_name', header: 'Party', width: 190 },
    { key: 'courier', header: 'Courier', width: 110 },
    { key: 'dispatched_by', header: 'Booked by', width: 130 },
    {
      key: '_doc', header: 'Docs', width: mayUndo ? 210 : 150, sortable: false, wrap: false,
      render: (r) => (
        <div className="row" onClick={(e) => e.stopPropagation()}>
          <button className="btn btn-sm" onClick={() => onPrint(g(r, 'stock_out_no'))}>🖨</button>
          <button className="btn btn-sm" title="Declaration" onClick={() => onDeclare(g(r, 'stock_out_no'))}>📜</button>
          {mayUndo && (
            <button className="btn btn-sm" title="Remove this spare from the stock out and return it to Stores"
              onClick={() => setUndo({ so: g(r, 'stock_out_no'), lineId: g(r, 'line_id') })}>↶ Undo</button>
          )}
        </div>
      ),
    },
  ];

  if (busy && !rows.length) return <EmptyState title="Loading stock outs…" />;
  if (loadErr) return <EmptyState title="The stock outs could not be read" hint={`This is not an empty register. ${loadErr}`} />;
  if (!rows.length && !removals.length) return <EmptyState title="No stock outs yet" hint="Book a batch out from the Queue tab and it appears here." />;

  const q = search.trim().toLowerCase();
  const removedRows = removals.filter((r) => !q || ['stock_out_no', 'engineer', 'part', 'or_no', 'ucn', 'party_name', 'removed_by', 'reason']
    .some((k) => g(r, k).toLowerCase().includes(q)));
  const removedColumns: Column<Record<string, unknown>>[] = [
    { key: 'stock_out_no', header: 'Stock out', width: 130, wrap: false },
    { key: 'part', header: 'Spare removed', width: 250 },
    { key: 'qty', header: 'Qty', width: 55, align: 'right', wrap: false },
    { key: 'removed_by', header: 'Removed by', width: 150 },
    { key: 'removed_at', header: 'Removed on', width: 170, wrap: false, render: (r) => formatDayTime(r.removed_at) },
    { key: 'reason', header: 'Reason', width: 220 },
    { key: 'or_no', header: 'OR', width: 120, wrap: false },
    { key: 'engineer', header: 'Engineer', width: 150 },
    { key: 'party_name', header: 'Party', width: 190 },
    { key: 'dispatched_by', header: 'Booked by', width: 130 },
    { key: 'dispatched_at', header: 'Booked on', width: 170, wrap: false, render: (r) => formatDayTime(r.dispatched_at) },
  ];
  const views = (removals.length > 0 || removedView) && (
    <div className="row" style={{ marginBottom: 8 }}>
      <button className={`chip ${removedView ? '' : 'chip-on'}`} onClick={() => setRemovedView(false)}>📄 Issued</button>
      <button className={`chip ${removedView ? 'chip-on' : ''}`} onClick={() => setRemovedView(true)}>📝 Removed from a stock out <b>{removals.length}{removals.length >= 5000 ? '+' : ''}</b></button>
    </div>
  );

  return (
    <>
    {done && (
      <div className="sheet-banner sheet-banner-ok">
        <span>{done}</span>
        <button className="btn btn-ghost btn-sm" onClick={() => setDone('')}>✕</button>
      </div>
    )}
    {removalErr && <div className="sheet-banner sheet-banner-error"><span>The notes of removed spares could not be read: {removalErr}</span></div>}
    {views}
    {undo && (
      <UndoStockOut
        stockOut={undo.so}
        lines={rows.filter((r) => g(r, 'stock_out_no') === undo.so)}
        picked={undo.lineId}
        onClose={() => setUndo(null)}
        onDone={(text) => { setUndo(null); setDone(text); setReload((n) => n + 1); }}
      />
    )}
    {removedView ? (
      <DataTable<Record<string, unknown>>
        columns={removedColumns}
        rows={removedRows}
        getRowId={(r) => String(r.id)}
        storageKey="stockOutRemovals"
        rowsBeforeScroll={16}
        dense
        emptyText="No removed spare matches your search."
        toolbar={
          <Toolbar>
            <SearchBox value={search} onChange={setSearch} placeholder="Stock out, spare, engineer, who removed it…" />
            <div className="spacer" />
            <span className="muted">{removedRows.length} note{removedRows.length === 1 ? '' : 's'}</span>
          </Toolbar>
        }
      />
    ) : (
    <DataTable<Record<string, unknown>>
      columns={columns}
      rows={visible}
      getRowId={(r) => String(r.line_id)}
      storageKey="stockOutLines"
      rowsBeforeScroll={16}
      dense
      emptyText="No stock outs match your search."
      toolbar={
        <Toolbar>
          <SearchBox value={search} onChange={setSearch} placeholder="Stock out, DC, engineer, part, call…" />
          <div className="spacer" />
          <span className="muted">{visible.length} line{visible.length === 1 ? '' : 's'}</span>
          {visible.length > 0 && (
            <button className="btn btn-sm" onClick={() => csvExport('stock-out-lines.csv', columns.filter((c) => c.key !== '_doc').map((c) => ({ key: c.key, header: c.header })), visible, cappedAt(rows.length, STOCK_OUT_CAP))}>⭳ Export CSV</button>
          )}
        </Toolbar>
      }
    />
    )}
    </>
  );
}

// The note as one line: who took what off, when, and why.
export const removalNote = (r: Record<string, unknown>) =>
  `${String(r.removed_by || 'Unknown')} removed ${String(r.part)} × ${String(r.qty)} on ${formatDayTime(r.removed_at)} — ${String(r.reason)}`;

// UNDO: every spare on the stock out, the one clicked already ticked, and a
// reason. A spare the engineer has acknowledged cannot be ticked; the database
// refuses it too, along with one already used.
function UndoStockOut({ stockOut, lines, picked, onClose, onDone }: {
  stockOut: string; lines: Record<string, unknown>[]; picked: string; onClose: () => void; onDone: (text: string) => void;
}) {
  const received = (r: Record<string, unknown>) => !!r.received_at;
  const [ids, setIds] = useState<Set<string>>(() => new Set(lines.filter((r) => String(r.line_id) === picked && !received(r)).map((r) => String(r.line_id))));
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const toggle = (id: string) => setIds((cur) => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  const submit = async () => {
    setSaving(true); setErr('');
    try {
      const res = await undoStockOut(stockOut, [...ids].map(Number), reason.trim());
      if (!res.ok) { setErr(res.error ?? 'The stock out could not be undone.'); return; }
      onDone(`${res.count} spare${res.count === 1 ? '' : 's'} removed from ${stockOut} and returned to Pending Dispatch.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally { setSaving(false); }
  };

  return (
    <Modal open onClose={onClose} title={`Undo stock out ${stockOut}`} width={620}>
      <p>The spares ticked go back to Pending Dispatch and come off the Delivery Challan, the Declaration and the engineer&rsquo;s hand stock. A note of who removed them stays on {stockOut}.</p>
      <div style={{ maxHeight: 300, overflowY: 'auto', marginBottom: 12 }}>
        {lines.map((r) => {
          const id = String(r.line_id);
          return (
            <label key={id} className="row" style={{ alignItems: 'flex-start', padding: '6px 0' }}>
              <input type="checkbox" checked={ids.has(id)} disabled={received(r)} onChange={() => toggle(id)} />
              <span>
                <b>{String(r.part ?? '')}</b> × {String(r.qty ?? '')} <span className="muted">{String(r.or_no ?? '')}</span>
                {received(r) && <div className="muted">Received by the engineer — bring it back with a Material Return.</div>}
              </span>
            </label>
          );
        })}
      </div>
      <label className="field">
        <span className="field-label">Reason *</span>
        <textarea className="input" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is it being removed?" />
      </label>
      {err && <p style={{ color: 'var(--danger)' }}>{err}</p>}
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button className="btn" onClick={onClose} disabled={saving}>Cancel</button>
        <button className="btn btn-danger" disabled={saving || !ids.size || !reason.trim()} onClick={() => void submit()}>
          {saving ? 'Removing…' : `↶ Remove ${ids.size} spare${ids.size === 1 ? '' : 's'}`}
        </button>
      </div>
    </Modal>
  );
}
