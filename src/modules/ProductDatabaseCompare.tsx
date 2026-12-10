import { useEffect, useMemo, useState } from 'react';
import { DataTable, type Column } from '../components/table/DataTable';
import { Drawer, FacetChips, SearchBox, Toolbar } from '../components/ui/ui';
import { MachineSideBySide } from './MachineSideBySide';
import { csvExport } from '../lib/format';
import { formatDay, todayLocal } from '../lib/dates';
import { listProductDatabaseCompare, takeProductDatabaseFromV3, undoProductDatabaseTake } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { loadFailure } from '../lib/dberror';
import { COMPLETE } from '../lib/exportscope';

// ===========================================================================
// PRODUCT DATABASE AGAINST PRODUCT DATABASE 3.0 (0538).
//
//   The user, 2026-12-10: "prepare a Comparison with Product Database and
//   Product Database 3.0 and Highlight Mismatch. in a Separate Table or
//   Report."
//
// One row per machine where the two disagree on a field that decides
// something, or where only one of them lists the machine. Each field shows
// both values; a mismatch is INVERTED against the page (the project's
// "highlight means contrast" rule), so it projects rather than tints.
// ===========================================================================

type Row = Record<string, unknown> & { id: string };

const FIELDS: { key: string; label: string; date?: boolean }[] = [
  { key: 'party_name', label: 'Party' },
  { key: 'sold_through', label: 'Sold through' },
  { key: 'item_status', label: 'Status today' },
  { key: 'warranty_number', label: 'Warranty no.' },
  { key: 'warranty_start', label: 'Warranty from', date: true },
  { key: 'warranty_end', label: 'Warranty to', date: true },
  { key: 'contract_number', label: 'Contract' },
  { key: 'contract_type', label: 'Contract type' },
  { key: 'contract_start', label: 'Contract from', date: true },
  { key: 'contract_end', label: 'Contract to', date: true },
  { key: 'pm_visits', label: 'PM visits' },
];

// The fields the Product Database STORES and nothing re-decides on save, so
// 3.0's value can be copied in (0539). Party is re-decided from the sale and
// transfer on every write; contract and status are worked out, not stored.
const TAKEABLE = new Set(['sold_through', 'warranty_number', 'warranty_start', 'warranty_end', 'pm_visits']);

const ONLY_PD = 'Only in Product Database';
const ONLY_V3 = 'Only in 3.0';
const fieldOf = (chip: string) => FIELDS.find((f) => f.label === chip)?.key ?? '';

const show = (v: unknown, date?: boolean) =>
  v === null || v === undefined || v === '' ? '—' : date ? formatDay(v) : String(v);

const where = (r: Row) => (!r.in_pd3 ? 'Only in Product Database' : !r.in_product_database ? 'Only in 3.0' : 'Both');

export function ProductDatabaseCompare({ onOpen }: { onOpen?: (product: string, serial: string) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState('');
  const { can } = useAuth();
  const [sideRow, setSideRow] = useState<Row | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);
  const [lastFix, setLastFix] = useState<{ batch: string; label: string; updated: number; blank: number } | null>(null);
  const [fixMsg, setFixMsg] = useState<string | null>(null);

  const load = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await listProductDatabaseCompare();
      setRows(r.map((x, i) => ({ ...x, id: `${String(x.machine_key ?? '')}#${String(x.pd_id ?? '')}#${i}` } as Row)));
    } catch (e) {
      setErr(loadFailure(e, { tables: ['product_database_compare'],
        hint: 'The comparison is not on this project yet — run product_database_3.sql.' }));
    } finally { setBusy(false); }
  };
  useEffect(() => { void load(); }, []);

  // EXACT: every page is read before the chips are counted.
  const facets = useMemo(() => {
    const n = (f: (r: Row) => boolean) => rows.filter(f).length;
    return [
      ...FIELDS.map((f) => ({ key: f.label, count: n((r) => r[`${f.key}_differs`] === true) })),
      { key: ONLY_PD, count: n((r) => !r.in_pd3) },
      { key: ONLY_V3, count: n((r) => !r.in_product_database) },
    ].filter((x) => x.count > 0);
  }, [rows]);

  const visible = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (pick === ONLY_PD && r.in_pd3) return false;
      if (pick === ONLY_V3 && r.in_product_database) return false;
      if (pick && pick !== ONLY_PD && pick !== ONLY_V3 && r[`${fieldOf(pick)}_differs`] !== true) return false;
      if (!s) return true;
      return `${r.product_name} ${r.serial_number} ${r.pd_party_name} ${r.v3_party_name}`.toLowerCase().includes(s);
    });
  }, [rows, q, pick]);

  // FIX ONE COLUMN AT A TIME (the user, 2026-12-10: "Can u update all Sold
  // through information in Product Database? I want to Fix one by One - 1
  // Column at a time"). Offered when a field's chip is picked and that field
  // is one the Product Database stores. A blank in 3.0 never erases a value.
  const pickedField = FIELDS.find((f) => f.label === pick && TAKEABLE.has(f.key));
  const blankV3 = (r: Row, k: string) => r[`v3_${k}`] === null || r[`v3_${k}`] === undefined || String(r[`v3_${k}`]).trim() === '';
  const fixCounts = useMemo(() => {
    if (!pickedField) return null;
    const diff = rows.filter((r) => r[`${pickedField.key}_differs`] === true && r.pd_id != null);
    return { take: diff.filter((r) => !blankV3(r, pickedField.key)).length, blank: diff.filter((r) => blankV3(r, pickedField.key)).length };
  }, [rows, pickedField]);

  const takeFromV3 = async () => {
    if (!pickedField || !fixCounts) return;
    if (!window.confirm(`Copy Product Database 3.0's "${pickedField.label}" into the Product Database for ${fixCounts.take} machine(s)?\n\n`
      + `Only "${pickedField.label}" changes. ${fixCounts.blank ? `${fixCounts.blank} machine(s) where 3.0 has no value keep what they have. ` : ''}`
      + 'Every change is logged and this run can be undone.')) return;
    setFixing(pickedField.key); setFixMsg(null);
    let batch: string | undefined; let updated = 0; let blank = 0;
    try {
      for (let guard = 0; guard < 200; guard++) {
        const r = await takeProductDatabaseFromV3(pickedField.key, batch);
        batch = r.batch; updated += r.updated; blank = r.skipped_blank_in_v3;
        if (r.remaining === 0 || r.updated === 0) break;
      }
      if (batch) setLastFix({ batch, label: pickedField.label, updated, blank });
      await load();
    } catch (e) {
      setFixMsg(`${updated ? `${updated} updated, then it stopped: ` : ''}${e instanceof Error ? e.message : String(e)}`);
      if (batch && updated) setLastFix({ batch, label: pickedField.label, updated, blank });
    } finally { setFixing(null); }
  };

  const undoFix = async () => {
    if (!lastFix || !window.confirm(`Put back the Product Database's previous "${lastFix.label}" on the ${lastFix.updated} machine(s) this run changed? A machine edited since keeps its newer value.`)) return;
    setFixing('undo'); setFixMsg(null);
    try {
      const n = await undoProductDatabaseTake(lastFix.batch);
      setFixMsg(`Undone: ${n} machine(s) given back their previous ${lastFix.label}.`);
      setLastFix(null);
      await load();
    } catch (e) { setFixMsg(e instanceof Error ? e.message : String(e)); }
    finally { setFixing(null); }
  };

  // ONE VALUE PER CELL (the user, 2026-12-10: "What is present in Product
  // Database, what is Product Database 3.0 in separate columns"). Each field
  // is a pair of columns side by side; only a MISMATCHED cell is inverted, so
  // the eye goes straight to it. Only fields that disagree somewhere in the
  // rows on screen are shown — or just the one whose chip is picked — so the
  // table is not 22 columns of agreement.
  const shownFields = useMemo(() => {
    if (pick && pick !== ONLY_PD && pick !== ONLY_V3) return FIELDS.filter((f) => f.label === pick);
    const any = FIELDS.filter((f) => visible.some((r) => r[`${f.key}_differs`] === true));
    return any.length ? any : FIELDS;
  }, [visible, pick]);

  const side = (f: { key: string; date?: boolean }, which: 'pd' | 'v3') => (r: Row) => {
    const listed = which === 'pd' ? r.in_product_database : r.in_pd3;
    if (!listed) return <span style={{ opacity: 0.5 }}>not listed</span>;
    const v = show(r[`${which}_${f.key}`], f.date);
    return r[`${f.key}_differs`] === true
      ? <span style={{ background: 'var(--text)', color: 'var(--surface)', padding: '2px 6px', borderRadius: 4, fontWeight: 600 }}>{v}</span>
      : <span>{v}</span>;
  };

  const columns: Column<Row>[] = [
    { key: 'product_name', header: 'Product', width: 140 },
    { key: 'serial_number', header: 'Serial', width: 110, wrap: false },
    { key: '_where', header: 'Listed in', width: 150, accessor: (r) => where(r), render: (r) => where(r) },
    { key: '_mismatches', header: 'Mismatched fields', width: 200, sortable: false,
      render: (r) => FIELDS.filter((f) => r[`${f.key}_differs`] === true).map((f) => f.label).join(', ') || '—' },
    ...shownFields.flatMap((f) => [
      { key: `pd_${f.key}`, header: `${f.label} · Product Database`, width: f.date ? 150 : 190, render: side(f, 'pd'),
        headerTitle: `${f.label} as the Product Database has it` },
      { key: `v3_${f.key}`, header: `${f.label} · 3.0`, width: f.date ? 130 : 190, render: side(f, 'v3'),
        headerTitle: `${f.label} as Product Database 3.0 works it out` },
    ]),
    { key: 'v3_owner_from', header: '3.0 took the owner from', width: 200,
      headerTitle: 'The record 3.0 used to decide the owner' },
    { key: 'v3_warranty_from', header: '3.0 took the warranty from', width: 220,
      headerTitle: 'The record 3.0 used to decide the warranty number and dates' },
  ];

  const exportCols = [
    { key: 'product_name', header: 'Product' }, { key: 'serial_number', header: 'Serial' },
    { key: '_where', header: 'Listed in' }, { key: '_mismatches', header: 'Mismatched fields' },
    ...FIELDS.flatMap((f) => [
      { key: `pd_${f.key}`, header: `${f.label} (Product Database)` },
      { key: `v3_${f.key}`, header: `${f.label} (3.0)` },
    ]),
    { key: 'v3_owner_from', header: '3.0 owner from (record)' },
    { key: 'v3_warranty_from', header: '3.0 warranty from (record)' },
  ];

  return (
    <div>
      <div className="sheet-banner sheet-banner-info" style={{ display: 'block' }}>
        One row per machine where the two databases disagree. Pick a chip to look at one field: its two columns
        show <strong>what the Product Database has</strong> and <strong>what 3.0 has</strong>, and the value that
        differs is shown dark. Capitals and spaces are ignored; a blank against a value counts as different.
      </div>
      {err && <div className="sheet-banner sheet-banner-error"><span>{err}</span></div>}
      <Toolbar>
        <SearchBox value={q} onChange={setQ} placeholder="Product, serial or party" />
      </Toolbar>
      {/* The chips OVERLAP — one machine can differ on several fields — so the
          total is the number of machines, not the sum. */}
      {pickedField && fixCounts && can('pd3.fix') && (
        <div className="sheet-banner sheet-banner-info" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ flex: 1, minWidth: 240 }}>
            <strong>{pickedField.label}</strong>: {fixCounts.take} machine(s) where the Product Database differs from 3.0
            {fixCounts.blank ? `; ${fixCounts.blank} more where 3.0 has no value are left alone` : ''}.
          </span>
          <button className="btn btn-primary btn-sm" disabled={!!fixing || fixCounts.take === 0} onClick={() => void takeFromV3()}>
            {fixing === pickedField.key ? 'Updating…' : `Take 3.0's ${pickedField.label} into the Product Database`}
          </button>
        </div>
      )}
      {pick && !pickedField && FIELDS.some((f) => f.label === pick) && can('pd3.fix') && (
        <div className="sheet-banner sheet-banner-info" style={{ display: 'block' }}>
          {pick === 'Party'
            ? 'The Product Database works out the party from the sale and the ownership transfer each time a machine is saved, so it cannot be copied in from 3.0 — fix the party in those registers.'
            : `${pick} is not stored in the Product Database: it is worked out from the contracts that name the owner, so it cannot be copied in from 3.0.`}
        </div>
      )}
      {(lastFix || fixMsg) && (
        <div className="sheet-banner sheet-banner-info" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ flex: 1 }}>
            {lastFix ? `${lastFix.updated} machine(s) now carry 3.0's ${lastFix.label}${lastFix.blank ? `; ${lastFix.blank} left alone (3.0 has no value)` : ''}. ` : ''}
            {fixMsg}
          </span>
          {lastFix && <button className="btn btn-ghost btn-sm" disabled={!!fixing} onClick={() => void undoFix()}>{fixing === 'undo' ? 'Undoing…' : 'Undo this run'}</button>}
        </div>
      )}
      <FacetChips options={facets} value={pick} onChange={setPick} more={false}
        total={rows.length} title="Mismatch" allLabel="All mismatches" />
      {/* REMOUNTED when the field columns change. The table hides, for good,
          any key it first met as a plain data field -- and the pd_ and v3_ keys are on
          every row -- so a field column added later stayed hidden: picking
          "Warranty no." showed no Warranty no. columns at all (2026-12-10). */}
      <DataTable<Row>
        key={shownFields.map((f) => f.key).join('|')}
        columns={columns} rows={visible} getRowId={(r) => r.id}
        emptyText={busy ? 'Comparing…' : err ? '' : 'No mismatch: the two agree on every machine both list.'}
        onRowClick={(r) => setSideRow(r)}
        toolbar={(
          <button className="btn btn-ghost btn-sm" onClick={() => csvExport(
            `product-database-vs-3-${todayLocal()}.csv`, exportCols,
            visible.map((r) => ({ ...r, _where: where(r), _mismatches: (Array.isArray(r.mismatches) ? r.mismatches : []).join(', ') })),
            COMPLETE)}>
            ⭳ Export CSV
          </button>
        )} />
      {/* One machine, the two databases side by side (the user, 2026-12-10). */}
      <Drawer open={!!sideRow} onClose={() => setSideRow(null)} width={1100} storeKey="pd-compare-side"
        title={sideRow ? `${String(sideRow.product_name ?? '')} · ${String(sideRow.serial_number ?? '')}` : ''}>
        {sideRow && (
          <>
            {onOpen && sideRow.in_pd3 === true && (
              <div style={{ marginBottom: 10 }}>
                <button className="btn btn-ghost btn-sm"
                  onClick={() => { const r = sideRow; setSideRow(null); onOpen(String(r.product_name ?? ''), String(r.serial_number ?? '')); }}>
                  Open this machine in Product Database 3.0
                </button>
              </div>
            )}
            <MachineSideBySide row={sideRow} />
          </>
        )}
      </Drawer>
    </div>
  );
}
