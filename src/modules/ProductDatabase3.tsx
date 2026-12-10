import { useEffect, useMemo, useState } from 'react';
import { DataTable, type Column } from '../components/table/DataTable';
import { useNavigate } from 'react-router-dom';
import { PageHeader, Toolbar, SearchBox, FacetChips, SectionCard, Drawer } from '../components/ui/ui';
import { csvExport } from '../lib/format';
import { formatDay, formatDayTime, todayLocal } from '../lib/dates';
import { listProductDatabaseV3, refreshProductDatabaseV3, supabaseConfigured } from '../lib/supabase';
import { loadFailure } from '../lib/dberror';
import { useAuth } from '../lib/auth';
import { seesEveryRecord } from '../lib/rbac';
import { COMPLETE } from '../lib/exportscope';

// ===========================================================================
// PRODUCT DATABASE 3.0 — THE NEWEST RECORD DECIDES (0529).
//
//   The user, 2026-12-10, after sharing the AppSheet workbook: "Create a new
//   table name it Product Database 3.0 and update it in this style".
//
// The owner is the newest of the warranty sale, the contract and the ownership
// transfer; the warranty (number, start, end, period) is the newest of the
// sale, the additional entry, a transfer with a fresh warranty and the solved
// installation call — dated by Sale Entry Date, Contract Entry Date, Transfer
// Date and Visit Entry Date, the later timestamp winning on one day.
//
// The Product Database and 2.0 are untouched, so the three can be compared.
// Every row says WHICH RECORD decided its owner and its warranty, and when.
// ===========================================================================

type Row = Record<string, unknown> & { id: string };

const day = (v: unknown) => (v ? formatDay(v) : '');
const stamp = (v: unknown) => (v ? formatDayTime(v) : '');
const PD3_HINT = 'Product Database 3.0 is not on this project yet — run product_database_3.sql.';

const COLUMNS: Column<Row>[] = [
  { key: 'product_name', header: 'Product', width: 140 },
  { key: 'serial_number', header: 'Serial', width: 110, wrap: false },
  { key: 'party_name', header: 'Party', width: 220 },
  { key: 'item_status', header: 'Status', width: 100, wrap: false },
  { key: 'warranty_number', header: 'Warranty no.', width: 120, wrap: false },
  { key: 'warranty_start', header: 'Warranty from', width: 115, render: (r) => day(r.warranty_start) },
  { key: 'warranty_end', header: 'Warranty to', width: 115, render: (r) => day(r.warranty_end) },
  { key: 'contract_number', header: 'Contract', width: 110, wrap: false },
  { key: 'contract_end', header: 'Contract to', width: 115, render: (r) => day(r.contract_end) },
  // WHICH RECORD DECIDED — on the screen, not only in the export.
  { key: 'owner_from', header: 'Owner from', width: 200 },
  { key: 'warranty_from', header: 'Warranty from (record)', width: 230 },
];

// Everything the view publishes, for the export.
const ALL_COLUMNS: string[] = [
  'product_name', 'serial_number', 'product_code', 'party_name', 'owner_from', 'owner_at', 'owner_day',
  'sold_through', 'address', 'city', 'state', 'service_engineer', 'item_status',
  'warranty_number', 'warranty_start', 'warranty_end', 'warranty_months', 'warranty_from',
  'warranty_at', 'warranty_day', 'warranty_state',
  'contract_number', 'contract_type', 'contract_start', 'contract_end', 'contract_months',
  'contract_status_recorded', 'contract_entry_at', 'contract_state',
  'pm_visits', 'invoice_no', 'invoice_date',
  'in_warranty_register', 'in_contract_register', 'in_transfer_register', 'in_additional_entries',
  'machine_key', 'refreshed_at', 'stale',
];

export function ProductDatabase3() {
  const { user, can } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [builtAt, setBuiltAt] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [open, setOpen] = useState<Row | null>(null);

  const load = async () => {
    if (!supabaseConfigured()) return;
    setBusy(true); setErr(null);
    try {
      const r = await listProductDatabaseV3();
      setRows(r.map((x, i) => ({ ...x, id: String(x.machine_key ?? i) } as Row)));
      setBuiltAt(String(r[0]?.refreshed_at ?? ''));
      setWaiting(r[0]?.stale === true);
    } catch (e) {
      setErr(loadFailure(e, { tables: ['product_database_v3'], hint: PD3_HINT }));
    } finally { setBusy(false); }
  };
  const rebuild = async () => {
    setRebuilding(true); setErr(null);
    try { await refreshProductDatabaseV3(); await load(); }
    catch (e) { setErr(loadFailure(e, { tables: ['product_database_v3'], hint: PD3_HINT })); }
    finally { setRebuilding(false); }
  };

  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const visible = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (status && String(r.item_status ?? '') !== status) return false;
      if (!s) return true;
      return `${r.product_name} ${r.serial_number} ${r.party_name} ${r.contract_number} ${r.warranty_number}`
        .toLowerCase().includes(s);
    });
  }, [rows, q, status]);

  // EXACT, so no `+`: the read pages until the view is exhausted.
  const facets = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => {
      const k = String(r.item_status ?? '');
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
    });
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([key, count]) => ({ key, count }));
  }, [rows]);

  return (
    <div>
      <PageHeader
        title="Product Database 3.0" icon="🗂"
        subtitle="One row per machine, arranged as the AppSheet workbook arranges it: the newest record decides the owner and the warranty."
        count={visible.length} onRefresh={() => void load()} refreshing={busy}
        actions={(
          <>
            {builtAt && (
              <span className="muted" style={{ fontSize: 12.5 }}>
                {waiting
                  ? `A register has changed since ${formatDayTime(builtAt)} — updating within 5 minutes`
                  : `Live as of ${formatDayTime(builtAt)}`}
              </span>
            )}
            {can('pd3.rebuild') && (
              <button className="btn btn-sm" disabled={rebuilding} onClick={() => void rebuild()}
                title="Re-derive every machine from the registers. Readers are not blocked while it runs.">
                {rebuilding ? 'Rebuilding…' : '⟳ Rebuild from the registers'}
              </button>
            )}
          </>
        )} />

      <div className="sheet-banner sheet-banner-info" style={{ display: 'block' }}>
        <strong>Owner</strong> — the newest of the Warranty Sale Entry (Sale Entry Date), the Contract
        (Contract Entry Date) and the Ownership Transfer (Transfer Date).{' '}
        <strong>Warranty</strong> — the newest of the Sale Entry, the Additional Entry (its Sale Entry
        Date; “Add?” = No is left out), an Ownership Transfer with a fresh warranty and the solved
        Installation Call (Visit Entry Date). On the same day the later time wins; a record with no
        date loses to every dated one.
      </div>

      {err && <div className="sheet-banner sheet-banner-error"><span>{err}</span></div>}

      {!err && !busy && rows.length === 0 && (
        <div className="sheet-banner sheet-banner-info" style={{ display: 'block' }}>
          {seesEveryRecord(user, can)
            ? 'Nothing to list. A machine is listed only where a sale, contract, additional entry or transfer records both a model and a serial — Product Database 2.0 counts what each register holds.'
            : 'Nothing here that you may see.'}
        </div>
      )}

      <Toolbar>
        <SearchBox value={q} onChange={setQ} placeholder="Product, serial, party, contract or warranty number" />
      </Toolbar>

      <FacetChips options={facets} value={status} onChange={setStatus} more={false} />

      <DataTable<Row>
        columns={COLUMNS} rows={visible} getRowId={(r) => r.id}
        onRowClick={(r) => setOpen(r)}
        toolbar={(
          <button className="btn btn-ghost btn-sm" onClick={() => csvExport(
            `product-database-3-${todayLocal()}.csv`,
            ALL_COLUMNS.map((k) => ({ key: k, header: k })), visible,
            COMPLETE)}>
            ⭳ Export CSV
          </button>
        )} />

      <MachineDrawer row={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function MachineDrawer({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const navigate = useNavigate();
  const go = (path: string, state: Record<string, unknown>) => { onClose(); navigate(path, { state }); };
  const v = (k: string) => {
    const x = row?.[k];
    return x === null || x === undefined || x === '' ? '' : String(x);
  };
  const D = ({ label, k }: { label: string; k: string }) =>
    v(k) ? <Fact label={label} value={day(row?.[k])} /> : null;
  const T = ({ label, k }: { label: string; k: string }) =>
    v(k) ? <Fact label={label} value={stamp(row?.[k])} /> : null;
  const F = ({ label, k }: { label: string; k: string }) =>
    v(k) ? <Fact label={label} value={v(k)} /> : null;
  const Link = ({ label, k, to, state }: { label: string; k: string; to: string; state: Record<string, unknown> }) =>
    v(k) ? (
      <div>
        <div className="field-label">{label}</div>
        <button className="btn-link" onClick={() => go(to, state)}>{v(k)} ↗</button>
      </div>
    ) : null;
  const grid = { gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 };

  return (
    <Drawer open={!!row} onClose={onClose} width={720}
      title={row ? `${v('product_name')} · ${v('serial_number')}` : ''}>
      {row && (
        <div style={{ display: 'grid', gap: 12 }}>
          <SectionCard title="The machine">
            <div className="sf-grid" style={grid}>
              <F label="Product" k="product_name" />
              <F label="Product code" k="product_code" />
              <F label="Serial" k="serial_number" />
              <Fact label="Status today" value={v('item_status')} />
              <F label="PM visits" k="pm_visits" />
              <F label="Invoice" k="invoice_no" />
              <D label="Invoice date" k="invoice_date" />
              <Link label="Full history of this machine" k="serial_number" to="/machine-history"
                state={{ product: v('product_name'), serial: v('serial_number') }} />
            </div>
          </SectionCard>

          <SectionCard title="Whose it is">
            <div className="sf-grid" style={grid}>
              <F label="Party" k="party_name" />
              <F label="Decided by" k="owner_from" />
              <T label="Dated" k="owner_at" />
              <F label="Sold through" k="sold_through" />
              <F label="Address" k="address" />
              <F label="City" k="city" />
              <F label="State" k="state" />
              <F label="Service Engineer" k="service_engineer" />
            </div>
          </SectionCard>

          <SectionCard title="Warranty">
            <div className="sf-grid" style={grid}>
              <F label="Warranty number" k="warranty_number" />
              <D label="From" k="warranty_start" />
              <D label="To" k="warranty_end" />
              <F label="Period (months)" k="warranty_months" />
              <F label="State" k="warranty_state" />
              <F label="Decided by" k="warranty_from" />
              <T label="Dated" k="warranty_at" />
            </div>
          </SectionCard>

          <SectionCard title="Contract">
            <div className="sf-grid" style={grid}>
              <Link label="Contract number" k="contract_number" to="/contracts"
                state={{ search: v('contract_number'), tab: 'entries' }} />
              <F label="Type" k="contract_type" />
              <D label="From" k="contract_start" />
              <D label="To" k="contract_end" />
              <F label="Period (months)" k="contract_months" />
              <F label="State" k="contract_state" />
              <T label="Contract entry date" k="contract_entry_at" />
            </div>
          </SectionCard>

          <SectionCard title="Which registers named it">
            <div className="sf-grid" style={grid}>
              <Fact label="Warranty sale register" value={row.in_warranty_register ? 'yes' : 'no'} />
              <Fact label="Contract register" value={row.in_contract_register ? 'yes' : 'no'} />
              <Fact label="Ownership transfer" value={row.in_transfer_register ? 'yes' : 'no'} />
              <Fact label="Additional entries" value={row.in_additional_entries ? 'yes' : 'no'} />
            </div>
          </SectionCard>
        </div>
      )}
    </Drawer>
  );
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div>
    <div className="field-label">{label}</div>
    <div>{value || '—'}</div>
  </div>
);
