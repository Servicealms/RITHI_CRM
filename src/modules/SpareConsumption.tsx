import { useEffect, useMemo, useRef, useState } from 'react';
import { readUpTo, readSliced, REGISTER_PAGE, nextLoad } from '../lib/paging';
import { PickList } from '../components/ui/PickList';
import { useLocation, useSearchParams } from 'react-router-dom';
import { DataTable, type Column } from '../components/table/DataTable';
import { PageHeader, Toolbar, SearchBox } from '../components/ui/ui';
import { csvExport, fmtLongDate, timeAgo } from '../lib/format';
import { listTabRows, sheetsConfigured } from '../lib/sheets';
import {
  listConsumptionRows, supabaseConfigured, addReconciliationConsumption, searchCalls,
  listEngineerStock, adjustConsumptionQty, consumptionRowById, type StockRow,
} from '../lib/supabase';
import { Drawer } from '../components/ui/ui';
import { loadCache, saveCache, isStale, SYNC_TTL_MS, startBackgroundSync } from '../lib/cache';
import { useAuth } from '../lib/auth';
import { useAccessScope, useRegionByEngineer, regionFor } from '../lib/access';
import './fieldcalls.css';
import { partial } from '../lib/exportscope';
import { isSysColumn } from '../lib/syscols';
import { formatDayTime } from '../lib/dates';
import { useLabourParts } from '../lib/useLabourParts';
import { LABOUR_QTY, labourOptionLabel } from '../lib/labour';

const CACHE_KEY = 'spareConsumption';

// ===========================================================================
// SPARE CONSUMPTION — monitor the spares consumed against every call report.
// Reads the standalone v2Consumption book (schema-agnostic). Rows carry the
// call's UC Number (written at report time), so consumption is traceable to the
// report/call. Role-scoped by the engineer column when present.
// ===========================================================================

const BOOK = 'consumption';
const UCN_KEYS = ['UC Number', 'UCN', 'UC No'];
const ENGINEER_KEYS = ['Visiting Service Engineer', 'ENGINEER NAME', 'Engineer', 'engineer', 'Service Engineer', 'Allocated To', 'Call Allocated To'];
const EMAIL_KEYS = ['Engineer Email', 'Email address', 'Email-ID', 'Email ID'];
const PREFERRED = [
  'ucn', 'call_number', 'part', 'qty', 'engineer', 'region', 'source', 'created_at', // Supabase shape (region: 2026-11-13)
  'UC Number', 'Call Number', 'Party Name', 'Product Name', 'Product Serial Number',
  'Spare', 'Part Number', 'Part Description', 'Qty', 'Quantity', 'Consumption Date', 'Date', 'Timestamp',
  'Visiting Service Engineer', 'ENGINEER NAME',
];
const DATEISH = /date|created_at|timestamp/i;

type Row = Record<string, unknown> & { id: string };
const g = (r: Record<string, unknown>, k: string) => String(r[k] ?? '');
const pick = (r: Record<string, unknown>, keys: string[]) => { for (const k of keys) if (g(r, k)) return g(r, k); return ''; };

export function SpareConsumption() {
  const { user } = useAuth();
  const scope = useAccessScope();
  const onDb = supabaseConfigured();
  const cached = onDb ? loadCache<Row>(CACHE_KEY) : null;
  const PAGE = REGISTER_PAGE;
  const [rows, setRows] = useState<Row[]>(cached?.rows ?? []);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  // Read by the background sync, which waits while a read is in flight.
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const [lastSync, setLastSync] = useState(cached?.at ?? '');
  const [offset, setOffset] = useState(cached?.rows.length ?? 0);
  // HOW FAR THE READER HAS GOT, as a ref because the 30-minute sync is
  // registered once at mount: a value read from state inside that timer is
  // the mount-time value for ever, and the sync then re-read only page one,
  // throwing away every page Load more had added (finding 22).
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const [more, setMore] = useState((cached?.rows.length ?? 0) >= PAGE);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(
    (onDb || sheetsConfigured()) ? null : { tone: 'info', text: 'Connect the database in Settings to load spare consumption.' },
  );

  // RECONCILIATION: Admin / Spare Coordinator book spares against a call
  // straight into consumption, without waiting for the engineer's report. Parts
  // come from what that engineer is actually holding, and a line cannot exceed
  // it — the same rule the database enforces.
  const { can } = useAuth();
  const mayReconcile = can('consumption.reconcile');
  // GRIR / traceability belongs to the LINE: which part was actually fitted.
  type Line = { part: string; qty: string; grir: string };
  const emptyForm = { ucn: '', call_number: '', engineer: '', remarks: '', lines: [{ part: '', qty: '1', grir: '' }] as Line[] };
  const [form, setForm] = useState<typeof emptyForm | null>(null);
  const [stock, setStock] = useState<StockRow[]>([]);
  const [stockBusy, setStockBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const setF = (k: 'ucn' | 'call_number' | 'engineer' | 'remarks', v: string) =>
    setForm((f) => f && ({ ...f, [k]: v }));
  // LABOUR CHARGES (0413): offered whatever the engineer holds, quantity 1.
  const labour = useLabourParts(onDb);
  const setLine = (i: number, k: keyof Line, v: string) =>
    setForm((f) => f && ({ ...f, lines: f.lines.map((l, j) => (j !== i ? l
      : k === 'part' && labour.isLabour(v) ? { ...l, part: v, qty: String(LABOUR_QTY) }
      : { ...l, [k]: v })) }));
  const addLine = () => setForm((f) => f && ({ ...f, lines: [...f.lines, { part: '', qty: '1', grir: '' }] }));
  const dropLine = (i: number) => setForm((f) => f && ({ ...f, lines: f.lines.filter((_, j) => j !== i) }));

  const onHand = (part: string) => stock.find((r) => r.part === part)?.qty ?? 0;
  // A part already used on another line eats into what is left for this one.
  const remainingFor = (i: number, part: string) => {
    if (!part) return 0;
    const used = (form?.lines ?? []).reduce((t, l, j) =>
      t + (j !== i && l.part === part ? (Number(l.qty) || 0) : 0), 0);
    return Math.max(onHand(part) - used, 0);
  };

  // Load what this engineer is holding; the part list is only ever their stock.
  const loadStock = async (engineer: string) => {
    const name = engineer.trim();
    if (!name || !onDb) { setStock([]); return; }
    setStockBusy(true);
    try { setStock(await listEngineerStock(name)); }
    catch { setStock([]); }
    finally { setStockBusy(false); }
  };

  // The UCN identifies the call; tabbing out pulls in its call number and the
  // engineer it is allotted to, then that engineer's hand stock.
  const lookupCall = async (term: string) => {
    const t = term.trim();
    if (!t || !onDb) return;
    try {
      const hits = await searchCalls('', { q: t }, 5);
      const hit = hits.find((c) => String(c.ucn ?? '').toLowerCase() === t.toLowerCase()
                               || String(c.callNumber ?? '').toLowerCase() === t.toLowerCase()) ?? hits[0];
      if (!hit) { setMsg({ tone: 'error', text: `No call found for ${t}.` }); return; }
      const eng = String(hit.allocatedTo ?? '');
      setForm((f) => f && ({
        ...f,
        ucn: String(hit.ucn ?? f.ucn),
        call_number: String(hit.callNumber ?? f.call_number),
        engineer: f.engineer || eng,
        lines: f.engineer && f.engineer !== eng ? f.lines : [{ part: '', qty: '1', grir: '' }],
      }));
      await loadStock(eng);
      setMsg(null);
    } catch { /* leave what was typed */ }
  };

  const formProblem = (): string => {
    if (!form) return '';
    if (!form.ucn.trim()) return 'The UCN is required — a reconciliation is booked against a call.';
    if (!form.engineer.trim()) return 'No engineer — enter the UCN so the call fills it in.';
    const picked = form.lines.filter((l) => l.part.trim());
    if (!picked.length) return 'Add at least one part.';
    if (!form.remarks.trim()) return 'Give the reason — every hand-booked line records why.';
    for (const [i, l] of form.lines.entries()) {
      if (!l.part.trim()) continue;
      const q = Number(l.qty);
      if (!Number.isFinite(q) || q <= 0) return `Quantity for ${l.part} must be more than zero.`;
      // A labour charge is not hand stock: quantity 1, no balance to check.
      if (labour.isLabour(l.part)) {
        if (q !== LABOUR_QTY) return `${l.part} is a labour charge — its quantity is always ${LABOUR_QTY}.`;
        continue;
      }
      if (q > remainingFor(i, l.part)) {
        return `${l.part}: only ${onHand(l.part)} in ${form.engineer}'s hand stock.`;
      }
    }
    return '';
  };

  const saveReconciliation = async () => {
    if (!form) return;
    const problem = formProblem();
    if (problem) { setMsg({ tone: 'error', text: problem }); return; }
    setSaving(true);
    const res = await addReconciliationConsumption({
      ucn: form.ucn, call_number: form.call_number, engineer: form.engineer,
      remarks: form.remarks, recorded_by: String(user?.fullName ?? user?.email ?? ''),
      lines: form.lines.filter((l) => l.part.trim()).map((l) => ({ part: l.part, qty: Number(l.qty), grir: l.grir })),
    });
    setSaving(false);
    if (!res.ok) {
      setMsg({ tone: 'error', text: /permission|policy/i.test(res.error ?? '')
        ? 'Your role cannot add a reconciliation line (needs consumption.reconcile).'
        : (res.error ?? 'Could not save.') });
      return;
    }
    setForm(null); setStock([]);
    setMsg({ tone: 'ok', text: `Reconciliation recorded — ${res.count} part${res.count === 1 ? '' : 's'} against ${form.ucn}.` });
    await load();
  };

  // Arriving from a call's RECO action: the UCN / call / engineer come in on the
  // query string, so the entry is never typed against the wrong call.
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const ucn = params.get('ucn') ?? '';
    if (!ucn || !mayReconcile || !onDb) return;
    const engineer = params.get('engineer') ?? '';
    setMsg(null);
    setForm({
      ucn, call_number: params.get('call') ?? '', engineer,
      remarks: '', lines: [{ part: '', qty: '1', grir: '' }],
    });
    void loadStock(engineer);
    // Clear them so a refresh does not reopen the drawer.
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, mayReconcile, onDb]);

  // ADJUST an existing line's quantity — the other half of reconciliation, for
  // when the engineer reported the wrong number. Only the quantity moves; the
  // database keeps the original, the reason and who changed it.
  const [adjust, setAdjust] = useState<{ row: Row; qty: string; reason: string; max: number } | null>(null);
  const [adjusting, setAdjusting] = useState(false);

  const openAdjust = async (row: Row) => {
    const cur = Number(g(row, 'qty')) || 0;
    setMsg(null);
    setAdjust({ row, qty: String(cur), reason: '', max: cur });
    // A labour charge is 1, or 0 to void it — never more (0413).
    if (labour.isLabour(g(row, 'part'))) { setAdjust({ row, qty: String(cur), reason: '', max: LABOUR_QTY }); return; }
    // Raising it consumes more, so the ceiling is what is still in hand plus
    // what this line already accounts for.
    const eng = pick(row, ENGINEER_KEYS);
    if (eng && onDb) {
      try {
        const st = await listEngineerStock(eng);
        const inHand = st.find((r) => r.part === g(row, 'part'))?.qty ?? 0;
        setAdjust((a) => a && ({ ...a, max: cur + inHand }));
      } catch { /* leave the ceiling at the current quantity */ }
    }
  };

  const saveAdjust = async () => {
    if (!adjust) return;
    const id = Number(adjust.row._dbId);
    const qty = Number(adjust.qty);
    if (!Number.isFinite(id) || id <= 0) { setMsg({ tone: 'error', text: 'This line has no database id — Refresh and try again.' }); return; }
    if (!Number.isFinite(qty) || qty < 0) { setMsg({ tone: 'error', text: 'Quantity cannot be negative — use 0 to void the line.' }); return; }
    if (qty > adjust.max) { setMsg({ tone: 'error', text: `Only ${adjust.max} possible — the rest is not in that engineer's hand stock.` }); return; }
    if (!adjust.reason.trim()) { setMsg({ tone: 'error', text: 'Say why the quantity is being adjusted.' }); return; }
    setAdjusting(true);
    const res = await adjustConsumptionQty(id, qty, adjust.reason, String(user?.fullName ?? user?.email ?? ''));
    setAdjusting(false);
    if (!res.ok) { setMsg({ tone: 'error', text: res.error ?? 'Could not adjust.' }); return; }
    const was = g(adjust.row, 'qty');
    setAdjust(null);
    setMsg({ tone: 'ok', text: `Quantity adjusted from ${was} to ${qty}. The change is kept on the line and in the audit trail.` });
    await load();
  };

  const load = async () => {
    if (onDb) {
      setBusy(true); setMsg({ tone: 'info', text: 'Loading spare consumption…' });
      try {
        const { rows: r, more: hasMore } = await readUpTo(listConsumptionRows, Math.max(offsetRef.current, PAGE));
        // The table needs a stable string key, but the DB id is what an
        // adjustment updates — keep both.
        const mapped = r.map((x, i) => ({ ...x, _dbId: x.id, id: `${pick(x, UCN_KEYS)}-${i}` } as Row));
        setRows(mapped); setOffset(mapped.length); setMore(hasMore); setLastSync(saveCache(CACHE_KEY, mapped));
        setMsg({ tone: 'ok', text: `Synced ${mapped.length} consumption lines.` });
      } catch (e) {
        setMsg({ tone: 'error', text: `Load failed: ${e instanceof Error ? e.message : String(e)}` });
      } finally { setBusy(false); }
      return;
    }
    if (!sheetsConfigured()) return;
    setBusy(true); setMsg({ tone: 'info', text: 'Loading spare consumption…' });
    try {
      const r = await listTabRows('', 600, '', BOOK);
      setRows(r.map((x, i) => ({ ...x, id: `${pick(x, UCN_KEYS)}-${i}` })));
      setLastSync(new Date().toISOString());
      setMsg({ tone: 'ok', text: `Loaded ${r.length} consumption lines.` });
    } catch (e) {
      setMsg({ tone: 'error', text: `Load failed: ${e instanceof Error ? e.message : String(e)}` });
    } finally { setBusy(false); }
  };
  useEffect(() => {
    if (onDb && rows.length && !isStale(lastSync)) setMsg({ tone: 'info', text: `Showing cached data — synced ${timeAgo(lastSync)}. ↻ Refresh to update.` });
    else void load();
    const stop = onDb ? startBackgroundSync(() => void load(), () => busyRef.current) : undefined;
    return () => stop?.();
    // eslint-disable-next-line
  }, []);

  const loadMore = async () => {
    setBusy(true);
    try {
      // Each Load more doubles what is loaded (nextLoad, 2026-11-28).
      const step = nextLoad(offset);
      const r = await readSliced((l, o) => listConsumptionRows(l, o), offset, step);
      // _dbId is what an adjustment updates, and a voided line is the ONLY way
      // to correct consumption (0049 blocks deletion). Without it every row
      // past the first page answered "This line has no database id — Refresh",
      // and Refresh reloads page one, so a line below 1,000 could never be put
      // right at all.
      const mapped = r.map((x, i) => ({ ...x, _dbId: x.id, id: `${pick(x, UCN_KEYS)}-${offset + i}` } as Row));
      const merged = [...rows, ...mapped];
      setRows(merged); setOffset(offset + r.length); setMore(r.length === step); setLastSync(saveCache(CACHE_KEY, merged));
    } catch (e) { setMsg({ tone: 'error', text: `Load more failed: ${e instanceof Error ? e.message : String(e)}` }); } finally { setBusy(false); }
  };

  // ONE LINE, READ-ONLY (2026-10-01) -- the header search opens a consumption
  // line here, and a click on a row does the same. Every field the line
  // carries, including what the engineer's report put in `data`; nothing on it
  // can be changed from here (the ✎ adjustment keeps its own drawer and right).
  const [view, setView] = useState<Row | null>(null);
  const location = useLocation();
  const [wantId, setWantId] = useState<number | null>(null);
  useEffect(() => {
    const id = (location.state as { openConsumptionId?: number } | null)?.openConsumptionId;
    if (id) { setWantId(Number(id)); window.history.replaceState({}, ''); }
  }, [location.state]);
  useEffect(() => {
    if (wantId == null || busy || !onDb) return;
    const have = rows.find((r) => Number((r as Record<string, unknown>)._dbId) === wantId);
    const id = wantId; setWantId(null);
    if (have) { setView(have); return; }
    void consumptionRowById(id).then((x) => {
      if (!x) { setMsg({ tone: 'error', text: 'That consumption line could not be opened — you may not be allowed to see it.' }); return; }
      setView({ ...x, _dbId: x.id, id: `open-${id}` } as Row);
    }).catch((e) => setMsg({ tone: 'error', text: `That consumption line could not be opened: ${e instanceof Error ? e.message : String(e)}` }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantId, busy, rows]);
  const viewFields = (r: Row): [string, string][] => {
    const rec = r as Record<string, unknown>;
    const out: [string, string][] = [];
    const show = (v: unknown, k: string) =>
      v == null || v === '' ? '—' : /(_at|_on|date)$/i.test(k) ? (formatDayTime(v) || String(v)) : String(v);
    Object.keys(rec).forEach((k) => {
      if (k.startsWith('_') || k === 'id' || k === 'data' || isSysColumn(k)) return;
      out.push([k, show(rec[k], k)]);
    });
    const data = rec.data;
    if (data && typeof data === 'object') {
      Object.entries(data as Record<string, unknown>).forEach(([k, v]) => out.push([k, show(v, k)]));
    }
    return out;
  };

  // REGION (2026-11-13): the engineer's CURRENT User Master region, carried
  // on each row so the table and the CSV both have it.
  const regionOf = useRegionByEngineer();
  const rowsR = useMemo(() => rows.map((r) => {
    const k = ENGINEER_KEYS.find((x) => g(r, x).trim());
    return k ? { ...r, region: regionFor(regionOf, g(r, k)) } : r;
  }), [rows, regionOf]);
  const headerKeys = useMemo(() => {
    const ks = new Set<string>();
    rowsR.slice(0, 60).forEach((r) => Object.keys(r).forEach((k) => { if (k && !k.startsWith('_') && k !== 'id' && k !== 'data' && !isSysColumn(k) && !/^Page.*Header$/i.test(k)) ks.add(k); }));
    return [...ks];
  }, [rowsR]);

  const engineerKey = useMemo(() => ENGINEER_KEYS.find((k) => headerKeys.includes(k)), [headerKeys]);
  const emailKey = useMemo(() => EMAIL_KEYS.find((k) => headerKeys.includes(k)), [headerKeys]);
  const email = String(user?.email ?? '').trim().toLowerCase();

  // Role scope: engineers/RMs see their own consumption when an engineer column
  // exists; otherwise (no such column) the view is unfiltered.
  //
  // NOT A SECOND TIME OVER THE DATABASE'S ANSWER (D-047). From the database the
  // rows are already exactly what `cons_read` lets this person see -- their
  // own, their team's, or everyone's for an office role -- and filtering them
  // again by a name or e-mail column hid rows the policy allowed (a team
  // member's, a line the office booked for them). Only rows that did NOT come
  // through the policy are narrowed here.
  const scoped = useMemo(() => {
    if (onDb || scope.all || (!engineerKey && !emailKey)) return rowsR;
    return rowsR.filter((r) =>
      (engineerKey && scope.names.has(g(r, engineerKey).trim().toLowerCase())) ||
      (emailKey && g(r, emailKey).toLowerCase() === email),
    );
  }, [rowsR, scope, engineerKey, emailKey, email, onDb]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scoped;
    return scoped.filter((r) => headerKeys.some((k) => g(r, k).toLowerCase().includes(q)));
  }, [scoped, search, headerKeys]);

  const baseCols = PREFERRED.filter((k) => headerKeys.includes(k)).concat(headerKeys.filter((k) => !PREFERRED.includes(k))).slice(0, 9);
  const columns: Column<Row>[] = baseCols.map((k) => ({
    key: k, header: k, width: UCN_KEYS.includes(k) ? 120 : 150, wrap: !UCN_KEYS.includes(k),
    ...(DATEISH.test(k) ? { render: (r: Row) => fmtLongDate(r[k]) } : {}),
    // A reconciliation line was booked by the office, not written by the
    // engineer on a call report — say so plainly.
    ...(k === 'source' ? {
      render: (r: Row) => (g(r, 'source') === 'Reconciliation'
        ? <span className="badge badge-warning" title="Booked by the office, not from a call report">Reconciliation</span>
        : <span className="muted">Report</span>),
    } : {}),
  }));
  // Reconcilers get a per-line adjust action; everyone sees when a line has
  // been corrected, so an amended quantity is never silently different from
  // what the engineer reported.
  if (mayReconcile && onDb) {
    columns.unshift({
      key: '_adj', header: '⚙', width: 46, sortable: false, wrap: false, align: 'center',
      render: (r: Row) => (
        <button className="btn btn-sm btn-icon" title="Adjust this quantity (reconciliation)"
          onClick={(e) => { e.stopPropagation(); void openAdjust(r); }}>✎</button>
      ),
    });
  }
  const qtyCol = columns.find((c) => c.key === 'qty');
  if (qtyCol) {
    qtyCol.render = (r: Row) => {
      const orig = g(r, 'original_qty');
      const voided = Number(g(r, 'qty')) === 0;
      return (
        <span title={orig ? `Engineer reported ${orig}; adjusted by ${g(r, 'adjusted_by') || 'the office'}` : undefined}>
          {voided ? <span className="badge badge-neutral">Voided</span> : g(r, 'qty')}
          {!!orig && <span className="badge badge-warning" style={{ marginLeft: 6 }}>was {orig}</span>}
        </span>
      );
    };
  }
  const allFields = headerKeys.map((k) => ({ key: k, header: k }));

  // AN ERROR RAISED FROM INSIDE A DRAWER IS SHOWN INSIDE IT (finding 47). The
  // page banner sits under the drawer's full-screen overlay, so a refusal
  // written only there left Save looking as though it had done nothing -- which
  // is how a database refusal on "Add consumption" went unseen and was reported
  // as the hand stock not reaching the form. The page banner still gets the
  // message; this repeats it where the reader is looking.
  const drawerError = msg?.tone === 'error'
    ? <div className="sheet-banner sheet-banner-error" role="alert"><span>{msg.text}</span></div>
    : null;

  return (
    <div>
      <PageHeader
        onRefresh={() => void load()}
        refreshing={busy}
        syncedAt={lastSync} title="Spare Consumption" subtitle="Spares consumed against every call report (v2Consumption), traceable by UCN." icon="🧾" count={visible.length}
        // A LOWER BOUND while more pages exist (D-047): the count read exact.
        countMore={onDb && more} />

      {msg && (
        <div className={`sheet-banner sheet-banner-${msg.tone}`}>
          <span>{msg.text}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setMsg(null)}>✕</button>
        </div>
      )}

      <DataTable<Row>
        columns={columns}
        allFields={allFields}
        rows={visible}
        getRowId={(r) => r.id}
        storageKey="spareConsumption"
        rowsBeforeScroll={14}
        dense
        onLoadMore={onDb ? loadMore : undefined}
        moreAvailable={onDb && more}
        loadingMore={busy}
        emptyText="No consumption yet — Refresh to load."
        onRowClick={onDb ? (r) => setView(r) : undefined}
        toolbar={
          <Toolbar>
            <SearchBox value={search} onChange={setSearch} placeholder="UCN, part, party, engineer…" />
            {mayReconcile && onDb && (
              <button className="btn btn-sm btn-primary" onClick={() => { setMsg(null); setForm({ ...emptyForm }); }}>
                ＋ Add consumption
              </button>
            )}
            <div className="spacer" />
            {rows.length > 0 && (
              <button className="btn btn-sm" onClick={() => csvExport('spare-consumption.csv', headerKeys.map((k) => ({ key: k, header: k })), visible as unknown as Record<string, unknown>[], partial(more))}>⭳ Export CSV</button>
            )}
          </Toolbar>
        }
      />

      {view && (
        <Drawer open onClose={() => setView(null)} title={`Consumption — ${g(view, 'part') || g(view, 'ucn') || 'line'}`} width={620}>
          <div className="assoc-scroll">
            <table className="assoc-table">
              <tbody>
                {viewFields(view).map(([k, v]) => (
                  <tr key={k}><td style={{ width: 200, color: 'var(--muted)' }}>{k}</td><td>{v}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Drawer>
      )}

      {adjust && (
        <Drawer open onClose={() => setAdjust(null)} title="Adjust quantity (reconciliation)" width={560}>
          <div className="kb-form">
            <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
              Corrects the quantity on a line the engineer already reported. Only the quantity
              changes — the call, part and engineer stay as they are. What it was, why, and who
              changed it are kept on the line and in the audit trail.
            </p>
            <div className="field">
              <label className="field-label">Line</label>
              <div className="muted" style={{ fontSize: 13 }}>
                <b>{g(adjust.row, 'part')}</b><br />
                {pick(adjust.row, UCN_KEYS)} · {pick(adjust.row, ENGINEER_KEYS)}
              </div>
            </div>
            <div className="field">
              <label className="field-label">Quantity <span style={{ color: 'var(--danger, #c00)' }}>*</span></label>
              <input className="input" type="number" min={0} max={adjust.max} style={{ width: 140 }}
                value={adjust.qty} autoFocus
                onChange={(e) => setAdjust((a) => a && ({ ...a, qty: e.target.value }))} />
              <span className="muted" style={{ fontSize: 12 }}>
                Reported {g(adjust.row, 'original_qty') || g(adjust.row, 'qty')} · up to {adjust.max}
                {labour.isLabour(g(adjust.row, 'part')) ? ' (a labour charge is always 1).' : ' (what is in hand).'}
                Set it to <b>0</b> to void the line — it stays on record and the spare goes back to the engineer's stock.
              </span>
            </div>
            <div className="field">
              <label className="field-label">Why <span style={{ color: 'var(--danger, #c00)' }}>*</span></label>
              <input className="input" value={adjust.reason}
                onChange={(e) => setAdjust((a) => a && ({ ...a, reason: e.target.value }))}
                placeholder="e.g. engineer keyed 2, actually fitted 4" />
            </div>
            {drawerError}

            <div className="kb-form-actions">
              <button className="btn btn-primary" onClick={() => void saveAdjust()} disabled={adjusting}>
                {adjusting ? 'Saving…' : 'Save adjustment'}
              </button>
              <button className="btn" onClick={() => setAdjust(null)} disabled={adjusting}>Cancel</button>
            </div>
          </div>
        </Drawer>
      )}

      {form && (
        <Drawer open onClose={() => setForm(null)} title="Add consumption (reconciliation)" width={720}>
          <div className="kb-form">
            <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
              Books spares against a call without waiting for the engineer's report — for a part
              fitted but never reported, or a stock correction. Saved as a <b>Reconciliation</b> line
              and taken off that engineer's hand stock, exactly as a reported consumption is.
            </p>

            <div className="field">
              <label className="field-label">UCN <span style={{ color: 'var(--danger, #c00)' }}>*</span></label>
              <input className="input" value={form.ucn} autoFocus
                onChange={(e) => setF('ucn', e.target.value)}
                onBlur={(e) => void lookupCall(e.target.value)}
                placeholder="26H29F0003 — tab out to pull the call in" />
              {!!form.call_number && (
                <span className="muted" style={{ fontSize: 12 }}>Call {form.call_number}</span>
              )}
            </div>

            <div className="field">
              <label className="field-label">Engineer (whose hand stock this comes off) <span style={{ color: 'var(--danger, #c00)' }}>*</span></label>
              <input className="input" value={form.engineer}
                onChange={(e) => setF('engineer', e.target.value)}
                onBlur={(e) => void loadStock(e.target.value)}
                placeholder="Filled from the call — change if it was someone else" />
              <span className="muted" style={{ fontSize: 12 }}>
                {stockBusy ? 'Loading hand stock…'
                  : form.engineer && stock.length === 0 ? 'Nothing in this engineer\u2019s hand stock.'
                  : stock.length ? `${stock.length} part${stock.length === 1 ? '' : 's'} in hand` : ''}
              </span>
            </div>

            <div className="field">
              <label className="field-label">Parts used <span style={{ color: 'var(--danger, #c00)' }}>*</span></label>
              {form.lines.map((l, i) => (
                <div className="reco-line" key={i}>
                  {/* TYPE TO SEARCH (user's ask, 2026-09-09). An engineer's
                      hand stock is a list of part codes that differ in the
                      middle, and the code is what identifies a spare — so
                      scrolling for it is the slowest way to find it.

                      THE "in hand" FIGURE STAYS ON EVERY ROW. It is the number
                      that decides whether this line can be booked at all (a
                      trigger caps consumption at the balance), so a picker
                      that dropped it would send people to a refusal they could
                      have seen coming. `labelFor` renders it; the search still
                      matches the PART, and what is stored is still the part. */}
                  <PickList
                    value={l.part}
                    options={[...stock.map((r) => r.part),
                      ...labour.parts.map((p) => p.part).filter((p) => !stock.some((r) => r.part === p))]}
                    onPick={(v) => setLine(i, 'part', v)}
                    disabled={!stock.length && !labour.parts.length}
                    placeholder="Type any part of the code…"
                    emptyLabel={stock.length ? '— pick a part —' : 'Enter the UCN first'}
                    emptyHint="Only what this engineer holds can be consumed."
                    labelFor={(v) => {
                      const lp = labour.parts.find((x) => x.part === v);
                      if (lp) return labourOptionLabel(lp);
                      const r = stock.find((x) => x.part === v);
                      return r ? `${r.part} — ${r.qty} in hand` : v;
                    }}
                  />
                  <input className="input" type="number" min={1} step={1} style={{ width: 110 }}
                    max={l.part && !labour.isLabour(l.part) ? remainingFor(i, l.part) : undefined}
                    value={l.qty} onChange={(e) => setLine(i, 'qty', e.target.value)}
                    disabled={labour.isLabour(l.part)}
                    title={labour.isLabour(l.part) ? 'A labour charge is always 1'
                      : l.part ? `Up to ${remainingFor(i, l.part)}` : 'Pick a part first'} />
                  <input className="input" style={{ width: 180 }} placeholder="GRIR / traceability"
                    title="Which part was actually fitted — batch, goods-receipt or serial number"
                    value={l.grir} onChange={(e) => setLine(i, 'grir', e.target.value)} />
                  <button className="btn btn-ghost btn-sm" title="Remove this part"
                    onClick={() => dropLine(i)} disabled={form.lines.length === 1}>✕</button>
                </div>
              ))}
              <button className="btn btn-sm" onClick={addLine} disabled={!stock.length && !labour.parts.length}>＋ Add another part</button>
            </div>

            <div className="field">
              <label className="field-label">Why <span style={{ color: 'var(--danger, #c00)' }}>*</span></label>
              <input className="input" value={form.remarks} onChange={(e) => setF('remarks', e.target.value)}
                placeholder="e.g. fitted on site, never reported; stock count correction" />
            </div>

            {!!formProblem() && <div className="sheet-banner sheet-banner-error"><span>{formProblem()}</span></div>}
            {drawerError}

            <div className="kb-form-actions">
              <button className="btn btn-primary" onClick={() => void saveReconciliation()}
                disabled={saving || !!formProblem()}>
                {saving ? 'Saving…' : 'Record consumption'}
              </button>
              <button className="btn" onClick={() => setForm(null)} disabled={saving}>Cancel</button>
            </div>
          </div>
        </Drawer>
      )}
    </div>
  );
}
