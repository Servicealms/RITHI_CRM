import { readSliced, REGISTER_PAGE, nextLoad } from '../lib/paging';
import { useEffect, useState, useRef } from 'react';
import { itemStatusToday } from '../lib/coverToday';
import { todayLocal } from '../lib/dates';
import { SelectPicker } from '../components/ui/SelectPicker';
import { useNavigate } from 'react-router-dom';
import { DataTable, type Column } from '../components/table/DataTable';
import { PageHeader, Toolbar } from '../components/ui/ui';
import { csvExport, timeAgo } from '../lib/format';
import { searchProducts, dataConfigured, type ProdFilters } from '../lib/sheets';
import { ITEM_STATUS, productToCallPrefill } from '../lib/fieldcall';
import { useAuth } from '../lib/auth';
import { loadCache, saveCache, isStale, SYNC_TTL_MS, startBackgroundSync } from '../lib/cache';
import { isTimeout, errText } from '../lib/dberror';
import './fieldcalls.css';
import { partial } from '../lib/exportscope';
import { MachineRegisterNote } from '../components/machine/MachineRegisterNote';
import { refreshMachineRegister } from '../lib/machinestore';

const CACHE_KEY = 'productMasterRows';

// ===========================================================================
// PRODUCT MASTER view — browse/search the ProdMaster sheet (via CallReg) and
// register a Field or Installation call directly from a product row (the call
// form opens pre-filled from that item).
// ===========================================================================

type Row = Record<string, unknown> & { id: string };

const COLUMNS: Column<Row>[] = [
  { key: 'Item Name', header: 'Product', width: 150 },
  { key: 'Item Serial Number', header: 'Serial', width: 110, wrap: false },
  { key: 'Item Code', header: 'Item Code', width: 110, wrap: false },
  { key: 'Party Name', header: 'Party', width: 230 },
  { key: 'City', header: 'City', width: 110 },
  { key: 'State', header: 'State', width: 110 },
  { key: 'Item Status', header: 'Status', width: 70, wrap: false },
  { key: 'Warranty End Date', header: 'Warranty End', width: 120 },
  { key: 'Contract Type', header: 'Contract', width: 90, wrap: false },
  { key: 'Contract End Date', header: 'Contract End', width: 120 },
  { key: 'Service Engineer', header: 'Engineer', width: 150 },
  // WHAT A ONE-TIME CORRECTION CHANGED (0546, the user, 2026-12-10: "Retain
  // the Details of Correction in one Column so that i can check in the UI").
  // Blank on a machine no correction touched.
  { key: 'Correction Note', header: 'Correction Note', width: 320 },
];

// EVERY COLUMN OF THE EXPORT, in the file's own order (the user, 2026-09-14:
// "Product Database has to retain all Columns"). The eleven above are what the
// screen OPENS with; these are what the ⚙ Columns picker offers and what the
// export carries, so a value is reachable without being in everybody's way.
//
// WRITTEN OUT rather than harvested from the loaded rows, which is how the
// other registers do it and is wrong for this one in two ways: the order would
// be whatever the first row happened to have, and a heading absent from the
// first forty machines would not be offered at all — `Sold Through` is blank
// on most of this file.
const ALL_FIELDS = [
  'Item Details Long', 'Item Details', 'Party Name', 'Sold Through', 'State', 'City', 'Address',
  'Item Code', 'Item Name', 'Item Serial Number', 'PO No.', 'PO Date',
  'Warranty Number', 'Warranty Start Date', 'Warranty End Date', 'Warranty Status',
  'Contract Number', 'Contract Start Date', 'Contract End Date', 'Contract Type', 'Contract Status',
  'PM Visits', 'Other Details', 'Service Engineer', 'Item Status', 'ProdFinal',
  'Installation Completed?', 'INST Call', 'INST Date', 'INST Call Status', 'Report',
  'Associated Accessory',
  // Filled by the sale, contract and transfer registers (0330).
  'Invoice No.', 'Invoice Date', 'Warranty Years', 'Warranty Months', 'Accessories Included',
  'Transfer Ref', 'Transfer Date',
  // What a one-time correction changed (0546).
  'Correction Note',
].map((k) => ({ key: k, header: k }));

// ONE MESSAGE FOR BOTH READS. A timeout says what to narrow; anything else is
// the error itself, which is the project's rule — the fault is usually readable
// in the original text and a friendly hint overwrites it.
const searchFailure = (e: unknown) =>
  isTimeout(e)
    ? `That was too much to answer in one go — the install base is 20,000 machines. Narrow it: a full serial, or a few more letters of the party. The database said: ${errText(e)}`
    : `Search failed: ${errText(e)}`;

export function ProductMaster() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const cached = loadCache<Row>(CACHE_KEY);
  const [f, setF] = useState<ProdFilters>({ q: '', party: '', product: '', serial: '', status: '' });
  // 1,000 A LOAD, ONE REQUEST (the user, 2026-09-25: "if it caps at 1000 keep
  // it 1000 rows in one load more"). That is the most a single PostgREST
  // response can carry -- it caps there however large the range asks for, and
  // silently -- so asking for more would come back with 1,000 anyway and the
  // "did I get a full page?" test would then read FALSE and hide the Load more
  // button, announcing the end of a register with thousands left.
  const PAGE = REGISTER_PAGE;
  // A SAVED PAGE FROM AN EARLIER DAY shows today's Item Status, not the one it
  // was saved with (2026-11-19, a contract that ran out still read CMC).
  const [rows, setRows] = useState<Row[]>(() => (cached?.rows ?? []).map((r) => ({ ...r, 'Item Status': itemStatusToday(r, todayLocal()) })));
  const [lastSync, setLastSync] = useState(cached?.at ?? '');
  const [offset, setOffset] = useState(cached?.rows.length ?? 0);
  const [more, setMore] = useState((cached?.rows.length ?? 0) >= PAGE);
  const [busy, setBusy] = useState(false);
  // Read by the background sync, which waits while a read is in flight.
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(
    dataConfigured() ? null : { tone: 'info', text: 'Connect the database in Settings to search the Product Database.' },
  );

  const set = (k: keyof ProdFilters, v: string) => setF((cur) => ({ ...cur, [k]: v }));


  const run = async (filters: ProdFilters = f) => {
    if (!dataConfigured()) return;
    setBusy(true);
    setMsg({ tone: 'info', text: 'Searching the Product Database…' });
    try {
      const r = await readSliced((l, o) => searchProducts(filters, l, o), 0, PAGE);
      // A SHORT READ IS THE ONLY HONEST END SIGNAL. Receiving exactly what you
      // asked for says nothing about whether a next row exists.
      const exhausted = r.length < PAGE;
      const mapped = r.map((p, i) => ({ ...p, id: `${String(p['Item Serial Number'] ?? '')}-${i}` }));
      setRows(mapped); setOffset(mapped.length); setMore(!exhausted);
      const anyFilter = Object.values(filters).some((v) => v && String(v).trim());
      if (!anyFilter) setLastSync(saveCache(CACHE_KEY, mapped)); // cache the browse set
      setMsg({
        tone: r.length ? 'ok' : 'info',
        text: r.length
          ? `${r.length} products${anyFilter ? ' matched' : ' (browse — refine with the filters)'}${!exhausted ? ` — showing the first ${r.length.toLocaleString()}` : ''}.`
          : 'No products matched.',
      });
    } catch (e) {
      // A TIMEOUT IS NOT A FAILED SEARCH, and saying so cost a support round
      // trip (2026-09-24, a Commercial user searching for a serial): the rows
      // on screen were the PREVIOUS search's, so "Search failed" over them
      // reads as a broken register. The same search narrowed comes back in
      // milliseconds. The database's own words are kept on the end.
      setMsg({ tone: 'error', text: searchFailure(e) });
    } finally {
      setBusy(false);
    }
  };

  const clear = () => { const empty = { q: '', party: '', product: '', serial: '', status: '' }; setF(empty); void run(empty); };

  const loadMore = async () => {
    setBusy(true);
    try {
      // Each Load more doubles what is loaded (nextLoad, 2026-11-28).
      const step = nextLoad(offset);
      const r = await readSliced((l, o) => searchProducts(f, l, o), offset, step);
      const exhausted = r.length < step;
      const mapped = r.map((p, i) => ({ ...p, id: `${String(p['Item Serial Number'] ?? '')}-${offset + i}` }));
      const merged = [...rows, ...mapped];
      setRows(merged); setOffset(offset + r.length); setMore(!exhausted);
      const anyFilter = Object.values(f).some((v) => v && String(v).trim());
      if (!anyFilter) setLastSync(saveCache(CACHE_KEY, merged));
    } catch (e) {
      setMsg({ tone: 'error', text: searchFailure(e) });
    } finally { setBusy(false); }
  };

  // Mount: show cache, refresh the browse set if stale/empty. 30-min auto-sync.
  useEffect(() => {
    if (!rows.length || isStale(lastSync)) void run({});
    else setMsg({ tone: 'info', text: `Showing cached data — synced ${timeAgo(lastSync)}. ↻ Refresh to update.` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // THE 30-MINUTE SYNC, IN ITS OWN EFFECT so it sees the CURRENT filter.
  // Registered inside the mount-only effect above, it read the first render's
  // `f` (empty) for ever, so it replaced a filtered result with the unfiltered
  // browse set every half hour while the boxes still showed the filter. No
  // timer at all while a filter is set.
  const anyFilter = Object.values(f).some((v) => v && String(v).trim());
  useEffect(() => {
    if (anyFilter) return;
    return startBackgroundSync(() => { void run({}); }, () => busyRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anyFilter]);

  const register = (row: Row, path: string) =>
    navigate(path, { state: { prefill: productToCallPrefill(row) } });

  // A TRANSFER STARTED FROM THE MACHINE (the user, 2026-10-05: "add the
  // Transfer button"): opens Record a transfer on Ownership Transfer with this
  // machine -- model AND serial -- already picked. Ownership Transfer's own key.
  const mayTransfer = can('ownership.transfer') && can('mod:/ownership-transfer');
  const transfer = (row: Row) =>
    navigate('/ownership-transfer', { state: { transfer: {
      serial: String(row['Item Serial Number'] ?? ''), product: String(row['Item Name'] ?? ''),
      party: String(row['Party Name'] ?? ''), city: String(row['City'] ?? ''),
      state: String(row['State'] ?? ''), address: String(row['Address'] ?? ''),
    } } });

  const actionsColumn: Column<Row> = {
    // A NEW KEY, AND THE BUTTONS WRAP (reported 2026-10-06: "The Transfer
    // button is not Visible for the Commercial Department user"). The column
    // was `_actions`, 170px wide for + Field / + Install, and a table keeps
    // each reader's -- and each role's -- saved width per key, which wins over
    // the code's. ⇄ Transfer was added as a THIRD button to the same key, so
    // a saved 170px cut it off at the cell's edge. The live database showed both
    // Commercial users holding every key the button asks. A new key leaves the
    // old saved widths behind; wrapping means no saved width can hide a button.
    key: '_row_actions', header: 'Actions', width: 250, sortable: false, wrap: true,
    render: (row) => (
      <div className="row" style={{ flexWrap: 'wrap', gap: 4 }} onClick={(e) => e.stopPropagation()}>
        {/* EACH BUTTON ASKS ITS OWN REGISTER'S KEY -- the column used to be shown
            only with install.create, so a role that may raise Field calls and
            not installations got neither button. */}
        {can('calls.create') && <button className="btn btn-sm btn-primary" title="Register a field call for this item" onClick={() => register(row, '/field-calls')}>+ Field</button>}
        {can('install.create') && <button className="btn btn-sm" title="Register an installation call for this item" onClick={() => register(row, '/installations')}>+ Install</button>}
        {mayTransfer && String(row['Item Serial Number'] ?? '').trim() && String(row['Item Name'] ?? '').trim() && (
          <button className="btn btn-sm" title="Record an ownership transfer of this machine" onClick={() => transfer(row)}>⇄ Transfer</button>
        )}
      </div>
    ),
  };

  return (
    <div>
      <PageHeader
        // REFRESH SHOWS WHAT THE DEVICE HAS AT ONCE, then re-downloads the copy
        // and searches again when a complete one has landed -- so a file loaded
        // a minute ago is reachable without waiting out the six hours.
        onRefresh={() => { void run({}); void refreshMachineRegister({ force: true }).then(() => run({})); }}
        refreshing={busy}
        syncedAt={lastSync}
        title="Product Database"
        subtitle="Search the install base, register a call or record a transfer straight from a machine."
        icon="🩺"
        count={rows.length}
        // A LOWER BOUND WHILE MORE PAGES REMAIN. The register is ~20,000 machines
        // loaded 1,000 at a time, so "1000" alone read as the whole of it.
        countMore={more}
      />

      {dataConfigured() && <MachineRegisterNote />}
      {msg && (
        <div className={`sheet-banner sheet-banner-${msg.tone}`}>
          <span>{msg.text}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setMsg(null)}>✕</button>
        </div>
      )}

      <div className="prod-filters">
        <input className="input" placeholder="Party" value={f.party} onChange={(e) => set('party', e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void run()} />
        <input className="input" placeholder="Product" value={f.product} onChange={(e) => set('product', e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void run()} />
        <input className="input" placeholder="Serial Number" value={f.serial} onChange={(e) => set('serial', e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void run()} />
        <SelectPicker value={f.status ?? ''} placeholder="Any status"
          onChange={(v) => { set('status', v); void run({ ...f, status: v }); }}
          options={[...ITEM_STATUS]} />
        <input className="input prod-global" placeholder="🔎 Global search…" value={f.q} onChange={(e) => set('q', e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void run()} />
        <button className="btn btn-primary" onClick={() => void run()} disabled={busy}>{busy ? '…' : 'Search'}</button>
        <button className="btn" onClick={clear} disabled={busy}>Clear</button>
      </div>

      <DataTable<Row>
        // "+ Install" raises an INSTALLATION call: install.create, which the
        // database asks of it (finding 64 -- it tested calls.create); "+ Field"
        // asks calls.create. The column shows when either is held.
        columns={can('install.create') || can('calls.create') || mayTransfer ? [...COLUMNS, actionsColumn] : COLUMNS}
        allFields={ALL_FIELDS}
        rows={rows}
        getRowId={(r) => r.id}
        storageKey="productMaster"
        rowsBeforeScroll={14}
        onLoadMore={loadMore}
        moreAvailable={more}
        loadingMore={busy}
        emptyText="No products — adjust the filters or global search."
        toolbar={
          <Toolbar>
            <span className="muted">{rows.length ? `${rows.length} shown` : ''}</span>
            <div className="spacer" />
            {rows.length > 0 && (
              <button
                className="btn btn-sm"
                title="All 32 columns of the install base, not only the ones on screen"
                onClick={() => csvExport('product-database.csv', ALL_FIELDS, rows as unknown as Record<string, unknown>[], partial(more))}
              >
                ⭳ Export CSV
              </button>
            )}
          </Toolbar>
        }
      />
    </div>
  );
}
