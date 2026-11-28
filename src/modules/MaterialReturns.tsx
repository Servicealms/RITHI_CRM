import { readSliced, REGISTER_PAGE, nextLoad } from '../lib/paging';
import { logAudit } from '../lib/audit';
import { isMissingTable } from '../lib/dberror';
import { useEffect, useMemo, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { SelectPicker } from '../components/ui/SelectPicker';
import { DataTable, type Column } from '../components/table/DataTable';
import { PageHeader, Drawer, Toolbar, SearchBox } from '../components/ui/ui';
import { csvExport, fmtLongDate, timeAgo, todayISO } from '../lib/format';
import {
  addMaterialReturn, listMaterialReturns, handstockForEngineer, supabaseConfigured,
  type MrnLineInput,
} from '../lib/supabase';
import { listUsers } from '../lib/sheets';
import { loadCache, saveCache, isStale, SYNC_TTL_MS, startBackgroundSync } from '../lib/cache';
import { useAuth } from '../lib/auth';
import { useAccessScope, previewScoped, useRegionByEngineer, regionFor } from '../lib/access';
import { engineerKey, num, partDescription, stockOptionLabel, type HandstockBalance } from '../lib/handstock';
import './fieldcalls.css';
import { partial } from '../lib/exportscope';
import { DocPreview } from '../components/doc/DocPreview';
import { PendingFiles, SavedFiles, useStockFiles, type PickedFile } from './stockFiles';
import { addStockRecordFiles, type StockRecordFile } from '../lib/supabase';

// ===========================================================================
// MRN — MATERIAL RETURN NOTE. The engineer sends a spare back to Stores.
//
// A return is the fifth hand-stock movement, and the second that takes stock
// OUT of an engineer's hands:
//   Stock Level = Stock Out − Consumption − Transfer Out + Transfer In − Returned
//
// So an engineer can only return what they are actually holding: the picker
// offers their hand stock and nothing else, the quantity is capped at what is
// left of that spare across the lines already added, and Postgres enforces the
// same rule (0039_material_returns.sql) so neither a stale screen nor a direct
// write can drive a level negative.
//
// One row per returned item — the flattened shape of the sheet's two tabs —
// grouped by MRN number, so a submission returning five spares is five rows.
// ===========================================================================

// v2: rows are keyed on `id` and paged with `id` as the tiebreaker. A cache
// written before that carries the old non-unique `uid-row_no` keys and the old
// order that Load more would page from, so it is ignored rather than reused.
const CACHE_KEY = 'materialReturns.v2';
const MIGRATION_HINT = 'Material returns need migration 0039_material_returns.sql — run it in the Supabase SQL editor (apply bundle: HandStock_X.sql).';

type Row = Record<string, unknown> & { id: string };
const g = (r: Record<string, unknown>, k: string) => String(r[k] ?? '');

const COLUMNS: Column<Row>[] = [
  { key: 'mrn_no', header: 'MRN No', width: 100, wrap: false },
  { key: 'mrn_date', header: 'MRN Date', width: 115, wrap: false, render: (r) => fmtLongDate(r.mrn_date) },
  { key: 'uid', header: 'Reference', width: 135, wrap: false },
  { key: 'row_no', header: '#', width: 45, align: 'right', wrap: false },
  { key: 'engineer', header: 'Engineer', width: 165 },
  { key: 'region', header: 'Region', width: 100, wrap: false },
  { key: 'item_code', header: 'Spare', width: 115, wrap: false },
  { key: 'item_name', header: 'Description', width: 240, render: (r) => g(r, 'item_name') || partDescription(r.part) },
  { key: 'good_qty', header: 'Good', width: 70, align: 'right', wrap: false },
  { key: 'defective_qty', header: 'Defective', width: 85, align: 'right', wrap: false },
  { key: 'customer_name', header: 'Customer', width: 150 },
  { key: 'report_no', header: 'Report No', width: 110, wrap: false },
  { key: 'removed_from_equipment', header: 'Removed from equip.', width: 150 },
  { key: 'remarks', header: 'Remarks', width: 180 },
];

export function MaterialReturns() {
  const { user, can, viewAs } = useAuth();
  const scope = useAccessScope();
  const onDb = supabaseConfigured();
  const cached = onDb ? loadCache<Row>(CACHE_KEY) : null;
  const PAGE = REGISTER_PAGE;
  // Raw as fetched — cached and refreshed as before.
  const [allRows, setRows] = useState<Row[]>(cached?.rows ?? []);
  // RLS scopes a real session; this narrows the list only while an
  // administrator previews as someone else, whose identity the database
  // never sees.
  const rows = useMemo(
    () => previewScoped(allRows, !!viewAs, scope, ['engineer'], ['engineer_email'], viewAs?.email),
    [allRows, viewAs, scope],
  );
  const [search, setSearch] = useState('');
  const [engineerFilter, setEngineerFilter] = useState('');
  const [busy, setBusy] = useState(false);
  // Read by the background sync, which waits while a read is in flight.
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const [lastSync, setLastSync] = useState(cached?.at ?? '');
  const [offset, setOffset] = useState(cached?.rows.length ?? 0);
  const [more, setMore] = useState((cached?.rows.length ?? 0) >= PAGE);
  const [drawer, setDrawer] = useState(false);
  const [detail, setDetail] = useState('');   // uid of the open MRN
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(
    onDb ? null : { tone: 'info', text: 'Connect the database in Settings to load material returns.' },
  );

  const load = async () => {
    if (!onDb) return;
    setBusy(true);
    try {
      const r = await readSliced((l, o) => listMaterialReturns(l, o), 0, PAGE);
      // KEYED ON THE TABLE'S OWN id. `uid-row_no` is not unique: the unique
      // index is (uid, part, row_no), so two parts of one MRN may share a row
      // number -- a file that numbers them so loads both -- and React then drew
      // one row and dropped another with no error. `id` is unique by
      // construction; the index only falls back where a row somehow lacks it.
      const mapped = r.map((x, i) => ({ ...x, id: String(x.id ?? `row-${i}`) } as Row));
      setRows(mapped); setOffset(mapped.length); setMore(r.length === PAGE); setLastSync(saveCache(CACHE_KEY, mapped));
      setMsg({ tone: 'ok', text: `Synced ${mapped.length} returned item${mapped.length === 1 ? '' : 's'}.` });
    } catch (e) {
      const text = e instanceof Error ? e.message : String(e);
      setMsg({
        tone: 'error',
        text: isMissingTable(text, 'material_returns', 'material_return_lines') ? MIGRATION_HINT : `Load failed: ${text}`,
      });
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
      const r = await readSliced((l, o) => listMaterialReturns(l, o), offset, step);
      const mapped = r.map((x, i) => ({ ...x, id: String(x.id ?? `row-${offset + i}`) } as Row));
      const merged = [...rows, ...mapped];
      setRows(merged); setOffset(offset + r.length); setMore(r.length === step); setLastSync(saveCache(CACHE_KEY, merged));
    } catch (e) { setMsg({ tone: 'error', text: `Load more failed: ${e instanceof Error ? e.message : String(e)}` }); } finally { setBusy(false); }
  };

  const engineers = useMemo(
    () => [...new Set(rows.map((r) => g(r, 'engineer')).filter(Boolean))].sort(),
    [rows],
  );

  const regionOf = useRegionByEngineer();
  const visibleBase = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (engineerFilter && g(r, 'engineer') !== engineerFilter) return false;
      if (!q) return true;
      return ['mrn_no', 'uid', 'engineer', 'item_code', 'item_name', 'part', 'customer_name', 'report_no', 'remarks']
        .some((k) => g(r, k).toLowerCase().includes(q));
    });
  }, [rows, search, engineerFilter]);
  // REGION (2026-11-13): the engineer's CURRENT User Master region, on the
  // screen and in its export alike -- read when shown, never stored.
  const visible = useMemo(() => visibleBase.map((r) => ({ ...r, region: regionFor(regionOf, r.engineer) })), [visibleBase, regionOf]);


  const detailRows = useMemo(() => rows.filter((r) => g(r, 'uid') === detail), [rows, detail]);

  // FILES KEPT WITH EACH RETURN (0426), keyed by its Reference: shown on every
  // line of the return and in the MRN, attachable by whoever may record it.
  const { files: returnFiles, reload: reloadFiles } = useStockFiles('material_return', rows.map((r) => g(r, 'uid')));
  const [preview, setPreview] = useState<{ url: string; title: string } | null>(null);
  // mr_insert's audience, which 0426's attach policy restates.
  const mayAttach = (r: Record<string, unknown>) => can('stock.return')
    && (can('stock.return.others') || g(r, 'engineer_email').toLowerCase() === String(user?.email ?? '').toLowerCase());
  const columns = useMemo<Column<Row>[]>(() => [
    ...COLUMNS,
    { key: '_files', header: 'Files', width: 190, wrap: false, sortable: false, render: (r) => (g(r, 'uid') ? (
      <SavedFiles compact kind="material_return" refNo={g(r, 'uid')} label={`MRN ${g(r, 'mrn_no')} - ${g(r, 'engineer')}`}
        files={returnFiles.get(g(r, 'uid')) ?? []} canAttach={mayAttach(r)}
        onOpen={(f) => setPreview({ url: f.url, title: `MRN ${g(r, 'mrn_no')} — ${f.file_name}` })}
        onAttached={(text, ok) => { setMsg({ tone: ok ? 'ok' : 'error', text }); if (ok) reloadFiles(); }} />
    ) : null) },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [returnFiles, user]);

  return (
    <div>
      <PageHeader
        onRefresh={() => void load()}
        refreshing={busy}
        syncedAt={lastSync}
        title="Material Returns (MRN)"
        subtitle="Spares an engineer has sent back to Stores. Every return comes off their hand stock."
        icon="↩️"
        actions={can('stock.return') && <button className="btn btn-primary" onClick={() => setDrawer(true)}>＋ New MRN</button>}
      />

      {msg && (
        <div className={`sheet-banner sheet-banner-${msg.tone}`}>
          <span>{msg.text}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setMsg(null)}>✕</button>
        </div>
      )}


      <DataTable<Row>
        columns={columns}
        rows={visible}
        getRowId={(r) => r.id}
        onRowClick={(r) => setDetail(g(r, 'uid'))}
        storageKey="materialReturns"
        rowsBeforeScroll={14}
        dense
        onLoadMore={onDb ? loadMore : undefined}
        moreAvailable={onDb && more}
        loadingMore={busy}
        emptyText={rows.length ? 'No returns match this filter.' : 'No material returns yet — Refresh to load.'}
        toolbar={
          <Toolbar>
            <SearchBox value={search} onChange={setSearch} placeholder="MRN no, engineer, spare, customer, remarks…" />
            <SelectPicker className="mrn-eng-filter" value={engineerFilter} onChange={setEngineerFilter}
              placeholder="All engineers" options={engineers} />
            <div className="spacer" />
            {rows.length > 0 && (
              <button className="btn btn-sm" onClick={() => csvExport('material-returns.csv', COLUMNS.map((c) => ({ key: c.key, header: c.header })), visible as unknown as Record<string, unknown>[], partial(more))}>⭳ Export CSV</button>
            )}
          </Toolbar>
        }
      />

      <MrnDrawer
        open={drawer}
        defaultEngineer={user?.fullName ?? ''}
        onClose={() => setDrawer(false)}
        onSaved={(uid, fileError) => {
          setMsg(fileError
            ? { tone: 'error', text: `Material return recorded${uid ? ` — ${uid}` : ''}, but its files were not attached: ${fileError} Attach them from the Files column.` }
            : { tone: 'ok', text: `Material return recorded${uid ? ` — ${uid}` : ''}.` });
          void load(); reloadFiles();
        }}
      />

      <Drawer open={!!detail && detailRows.length > 0} onClose={() => setDetail('')} title={`MRN — ${g(detailRows[0] ?? {}, 'mrn_no') || detail}`} width={720}>
        {detailRows.length > 0 && (
          <MrnDetail rows={detailRows} files={returnFiles.get(detail) ?? []} canAttach={mayAttach(detailRows[0])}
            onOpen={(f) => setPreview({ url: f.url, title: `MRN ${g(detailRows[0], 'mrn_no')} — ${f.file_name}` })}
            onAttached={(text, ok) => { setMsg({ tone: ok ? 'ok' : 'error', text }); if (ok) reloadFiles(); }} />
        )}
      </Drawer>
      {preview && <DocPreview url={preview.url} title={preview.title} onClose={() => setPreview(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// One MRN, with every item on it.
// ---------------------------------------------------------------------------
function MrnDetail({ rows, files, canAttach, onOpen, onAttached }: {
  rows: Row[]; files: StockRecordFile[]; canAttach: boolean;
  onOpen: (f: StockRecordFile) => void; onAttached: (msg: string, ok: boolean) => void;
}) {
  const head = rows[0];
  const navigate = useNavigate();
  const field = (label: string, value: unknown) => (
    <div className="rep-field"><span className="field-label">{label}</span><span>{String(value ?? '') || '—'}</span></div>
  );
  const total = (k: string) => rows.reduce((n, r) => n + num(r[k]), 0);
  return (
    <div className="rep-form">
      <section className="rep-sec">
        <div className="rep-sec-title">Return</div>
        <div className="rep-grid">
          {field('MRN No', g(head, 'mrn_no'))}
          {field('MRN Date', fmtLongDate(head.mrn_date))}
          {field('Reference', g(head, 'uid'))}
          {field('Engineer', g(head, 'engineer'))}
          {field('Good returned', total('good_qty'))}
          {field('Defective returned', total('defective_qty'))}
        </div>
        {/* THE MRN, R/SER/STR/002, printed from what this return holds. */}
        <div style={{ marginTop: 8 }}>
          <button className="btn btn-sm" onClick={() => navigate(`/mrn-print/${encodeURIComponent(g(head, 'uid'))}`)}>
            🖨 Print MRN
          </button>
        </div>
        <p className="muted" style={{ fontSize: 12.5, margin: '8px 0 0' }}>
          Every item below has come off {g(head, 'engineer') || 'the engineer'}&rsquo;s hand stock.
        </p>
      </section>

      <section className="rep-sec">
        <div className="rep-sec-title">Files <span className="muted">({files.length})</span></div>
        <SavedFiles kind="material_return" refNo={g(head, 'uid')} label={`MRN ${g(head, 'mrn_no')} - ${g(head, 'engineer')}`}
          files={files} canAttach={canAttach} onOpen={onOpen} onAttached={onAttached} />
        {!files.length && <div className="muted" style={{ fontSize: 12.5 }}>No file kept with this return yet.</div>}
      </section>

      <section className="rep-sec">
        <div className="rep-sec-title">Items <span className="muted">({rows.length})</span></div>
        <ul className="rep-spare-list">
          {[...rows].sort((a, b) => num(a.row_no) - num(b.row_no)).map((r) => (
            <li key={r.id}>
              {String(r.row_no ?? '')}. <b>{g(r, 'item_code')}</b> {g(r, 'item_name') || partDescription(r.part)}
              {' — '}good {num(r.good_qty)}{num(r.defective_qty) > 0 ? `, defective ${num(r.defective_qty)}` : ''}
              {g(r, 'customer_name') && g(r, 'customer_name') !== 'NA' && <span className="muted"> · {g(r, 'customer_name')}</span>}
              {g(r, 'report_no') && g(r, 'report_no') !== 'NA' && <span className="muted"> · report {g(r, 'report_no')}</span>}
              {g(r, 'remarks') && <div className="muted" style={{ fontSize: 12 }}>{g(r, 'remarks')}</div>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Raise an MRN. Only what the engineer is holding can be returned, and only up
// to what is left of it once the lines already on this note are counted.
// ---------------------------------------------------------------------------
interface Pick extends MrnLineInput { }
type QtyField = 'good_qty' | 'defective_qty';

function MrnDrawer({
  open, defaultEngineer, onClose, onSaved,
}: {
  open: boolean;
  defaultEngineer: string;
  onClose: () => void;
  onSaved: (uid: string, fileError?: string) => void;
}) {
  const { user, can } = useAuth();
  // Engineers return their own stock; anyone who acts for others (admin,
  // Stores, an approver) may record a return on their behalf.
  // The database's key (0289): it asked any approval stage or dispatch while
  // this asked users.manage too (finding 64).
  const forOthers = can('stock.return.others');
  const [engineer, setEngineer] = useState(defaultEngineer);
  const [mrnNo, setMrnNo] = useState('');
  const [mrnDate, setMrnDate] = useState(todayISO());
  const [remarks, setRemarks] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const [stock, setStock] = useState<HandstockBalance[]>([]);
  const [loadingStock, setLoadingStock] = useState(false);
  const [picks, setPicks] = useState<Pick[]>([{ part: '', good_qty: 1, defective_qty: 0 }]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // FILES (0426), optional: uploaded to Drive as each is chosen, saved with
  // the return once it has its Reference.
  const [files, setFiles] = useState<PickedFile[]>([]);

  useEffect(() => {
    if (!open) return;
    setEngineer(defaultEngineer); setMrnNo(''); setMrnDate(todayISO()); setRemarks('');
    setPicks([{ part: '', good_qty: 1, defective_qty: 0 }]); setErr(''); setFiles([]);
  }, [open, defaultEngineer]);

  // Directory names, for a return recorded on someone else's behalf.
  useEffect(() => {
    if (!open || !forOthers || names.length) return;
    let alive = true;
    listUsers('', 2000)
      .then((r) => { if (alive) setNames([...new Set(r.map((x) => String(x['User Name'] ?? '').trim()).filter(Boolean))].sort()); })
      .catch(() => { /* the field stays a free-text input */ });
    return () => { alive = false; };
  }, [open, forOthers, names.length]);

  // What that engineer is holding right now — re-read whenever they change.
  useEffect(() => {
    if (!open || !engineer.trim() || !supabaseConfigured()) { setStock([]); return; }
    let alive = true;
    setLoadingStock(true);
    handstockForEngineer(engineer)
      .then((r) => { if (alive) setStock(r as unknown as HandstockBalance[]); })
      .catch((e) => { if (alive) setErr(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (alive) setLoadingStock(false); });
    return () => { alive = false; };
  }, [open, engineer]);

  const heldOf = (part: string) => num(stock.find((s) => s.part === part)?.on_hand);
  // What is left of a spare once the other lines on this note are counted.
  const remainingOf = (part: string, exceptIndex: number) =>
    heldOf(part) - picks.reduce((n, p, i) => (i === exceptIndex || p.part !== part ? n : n + p.good_qty + p.defective_qty), 0);

  // The cap for ONE box. Good and Defective are two halves of a single
  // returned quantity, so a spare held twice cannot go back as 6 good AND 4
  // defective: each box is capped at what is left for this line once the
  // other box on the same line is counted.
  const capFor = (i: number, field: QtyField) => {
    const p = picks[i];
    if (!p?.part) return 0;
    return Math.max(0, remainingOf(p.part, i) - (field === 'good_qty' ? p.defective_qty : p.good_qty));
  };

  const setPick = (i: number, patch: Partial<Pick>) =>
    setPicks((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  // A number input's `max` does not stop anyone typing past it, so the typed
  // value is clamped here and the reason is said out loud — silently rewriting
  // a 6 to a 2 looks like a bug.
  const setQty = (i: number, field: QtyField, raw: string) => {
    const typed = Math.max(0, Math.floor(Number(raw) || 0));
    const cap = capFor(i, field);
    setPick(i, { [field]: Math.min(typed, cap) } as Partial<Pick>);
    setErr(typed > cap
      ? `${(picks[i]?.part ?? '').split('|')[0] || 'That spare'}: only ${heldOf(picks[i]?.part ?? '')} in hand, so at most ${cap} more here.`
      : '');
  };
  const addRow = () => setPicks((ps) => [...ps, { part: '', good_qty: 1, defective_qty: 0 }]);
  const removeRow = (i: number) => setPicks((ps) => (ps.length > 1 ? ps.filter((_, j) => j !== i) : ps));

  const nothingInHand = !loadingStock && stock.length === 0;

  const submit = async () => {
    const lines = picks.filter((p) => p.part.trim());
    if (!engineer.trim()) { setErr('Engineer is required.'); return; }
    if (!mrnNo.trim()) { setErr('Enter the MRN number from the slip.'); return; }
    if (!lines.length) { setErr('Add at least one spare to return.'); return; }
    for (const [i, p] of lines.entries()) {
      const qty = p.good_qty + p.defective_qty;
      if (qty < 1) { setErr(`Line ${i + 1}: return at least one — good or defective.`); return; }
      if (qty > heldOf(p.part)) { setErr(`Line ${i + 1}: only ${heldOf(p.part)} of that spare in hand.`); return; }
    }
    // The same spare on two lines must not exceed what is held in total.
    const byPart = new Map<string, number>();
    lines.forEach((p) => byPart.set(p.part, (byPart.get(p.part) ?? 0) + p.good_qty + p.defective_qty));
    for (const [part, qty] of byPart) {
      if (qty > heldOf(part)) { setErr(`${part.split('|')[0]}: ${qty} returned but only ${heldOf(part)} in hand.`); return; }
    }

    setBusy(true); setErr('');
    try {
      const res = await addMaterialReturn(
        {
          mrn_no: mrnNo.trim(), mrn_date: mrnDate || undefined, engineer: engineer.trim(),
          engineer_email: engineerKey(engineer) === engineerKey(defaultEngineer) ? user?.email ?? '' : '',
          remarks: remarks.trim(),
        },
        lines,
      );
      // A STOCK MOVEMENT IS AUDITED (D-051), as dispatch, drop and
      // consumption are. The database images the rows too (0314).
      logAudit({ action: 'material.return', target: mrnNo.trim() || res.uid || '',
                 status: res.ok ? 'ok' : 'error', error: res.ok ? undefined : res.error,
                 meta: { engineer: engineer.trim(), lines: lines.length, uid: res.uid ?? '' } });
      if (res.ok) {
        // The return is recorded whatever happens to the files; a file that
        // did not attach is said so, and can be attached from the list.
        let fileError: string | undefined;
        if (files.length && res.uid) {
          const fr = await addStockRecordFiles('material_return', res.uid, files);
          if (!fr.ok) fileError = fr.error;
        }
        onSaved(res.uid ?? '', fileError); onClose();
      }
      else setErr(res.error ?? 'Could not record the return.');
    } catch (e) {
      setErr(`Save failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setBusy(false); }
  };

  return (
    <Drawer open={open} onClose={onClose} title="New Material Return (MRN)" width={720}>
      {err && <div className="sheet-banner sheet-banner-error"><span>{err}</span><button className="btn btn-ghost btn-sm" onClick={() => setErr('')}>✕</button></div>}
      <div className="rep-form">
        <section className="rep-sec">
          <div className="rep-sec-title">Return</div>
          <div className="rep-grid">
            <label className="rep-field">
              <span className="field-label">Engineer *</span>
              {forOthers ? (
                <input className="input" list="dl-mrn-engineers" value={engineer} onChange={(e) => { setEngineer(e.target.value); setPicks([{ part: '', good_qty: 1, defective_qty: 0 }]); }} />
              ) : (
                <input className="input" value={engineer} readOnly title="You can only return your own stock" />
              )}
              <datalist id="dl-mrn-engineers">{names.map((n) => <option key={n} value={n} />)}</datalist>
            </label>
            <label className="rep-field">
              <span className="field-label">MRN No *</span>
              <input className="input" value={mrnNo} onChange={(e) => setMrnNo(e.target.value)} placeholder="The number on the MRN slip" />
            </label>
            <label className="rep-field">
              <span className="field-label">MRN Date</span>
              <input className="input" type="date" value={mrnDate} onChange={(e) => setMrnDate(e.target.value)} />
            </label>
          </div>
        </section>

        <section className="rep-sec">
          <div className="rep-sec-title">
            Spares returned <span className="muted">· only what {engineer || 'the engineer'} is holding ({stock.length})</span>
          </div>

          {loadingStock && <div className="muted" style={{ fontSize: 12.5 }}>Loading hand stock…</div>}
          {nothingInHand && (
            <div className="muted" style={{ fontSize: 13 }}>
              <b>{engineer || 'This engineer'}</b> is not holding any stock. Stock comes from a spare Stores has
              dispatched, less what has been consumed, transferred or already returned.
            </div>
          )}

          {!nothingInHand && picks.map((p, i) => {
            const taken = new Set(picks.filter((_, j) => j !== i).map((x) => x.part).filter(Boolean));
            return (
              <div key={i} className="mrn-row">
                <SelectPicker
                  className="mrn-part" value={p.part}
                  onChange={(v) => setPick(i, { part: v, good_qty: 1, defective_qty: 0 })}
                  placeholder="— Pick a spare in hand —"
                  emptyHint="Only what this engineer holds can be returned."
                  options={stock.filter((s) => !taken.has(s.part) || s.part === p.part)
                    .map((s) => ({ value: s.part, label: stockOptionLabel(s) }))} />
                <label className="mrn-qty">
                  <span className="field-label">Good</span>
                  <input
                    className="input" type="number" min={0} max={p.good_qty + capFor(i, 'good_qty')} step={1}
                    value={p.good_qty} disabled={!p.part}
                    onChange={(e) => setQty(i, 'good_qty', e.target.value)}
                  />
                </label>
                <label className="mrn-qty">
                  <span className="field-label">Defective</span>
                  <input
                    className="input" type="number" min={0} max={p.defective_qty + capFor(i, 'defective_qty')} step={1}
                    value={p.defective_qty} disabled={!p.part}
                    onChange={(e) => setQty(i, 'defective_qty', e.target.value)}
                  />
                </label>
                <span className="muted mrn-held">{p.part ? `of ${heldOf(p.part)} in hand` : ''}</span>
                <button className="btn btn-ghost btn-sm" title="Remove" onClick={() => removeRow(i)} disabled={picks.length === 1}>✕</button>
              </div>
            );
          })}

          {!nothingInHand && picks.length < stock.length && (
            <button className="btn btn-sm" onClick={addRow}>＋ Add spare</button>
          )}
        </section>

        <PendingFiles kind="material_return" label={`MRN ${mrnNo} - ${engineer}`} files={files} onChange={setFiles} disabled={busy}
          hint="The signed MRN, a photo of the parts, anything to keep with this return. Saved to the Material Returns folder in Drive; more can be attached later." />

        <section className="rep-sec">
          <div className="rep-sec-title">Remarks</div>
          <textarea className="input" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Why the spare is going back…" />
        </section>

        <div className="rep-actions">
          <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" onClick={() => void submit()} disabled={busy || nothingInHand}>
            {busy ? 'Recording…' : '↩️ Record return'}
          </button>
        </div>
      </div>
    </Drawer>
  );
}
