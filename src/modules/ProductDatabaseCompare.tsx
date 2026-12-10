import { useEffect, useMemo, useState } from 'react';
import { DataTable, type Column } from '../components/table/DataTable';
import { FacetChips, SearchBox, Toolbar } from '../components/ui/ui';
import { csvExport } from '../lib/format';
import { formatDay, todayLocal } from '../lib/dates';
import { listProductDatabaseCompare } from '../lib/supabase';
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
    { key: 'v3_owner_from', header: '3.0 owner from (record)', width: 200 },
    { key: 'v3_warranty_from', header: '3.0 warranty from (record)', width: 220 },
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
        Each field has two columns side by side — what the <strong>Product Database</strong> holds and what
        <strong>3.0</strong> works out — and a value that differs is shown inverted. Only the fields that disagree
        are shown; pick a chip to see one field alone. Text is compared ignoring case and spaces; a blank against
        a value is a mismatch. Only machines where the two disagree, or that only one of them lists, are listed.
      </div>
      {err && <div className="sheet-banner sheet-banner-error"><span>{err}</span></div>}
      <Toolbar>
        <SearchBox value={q} onChange={setQ} placeholder="Product, serial or party" />
      </Toolbar>
      {/* The chips OVERLAP — one machine can differ on several fields — so the
          total is the number of machines, not the sum. */}
      <FacetChips options={facets} value={pick} onChange={setPick} more={false}
        total={rows.length} title="Mismatch" allLabel="All mismatches" />
      <DataTable<Row>
        columns={columns} rows={visible} getRowId={(r) => r.id}
        emptyText={busy ? 'Comparing…' : err ? '' : 'No mismatch: the two agree on every machine both list.'}
        onRowClick={onOpen ? (r) => onOpen(String(r.product_name ?? ''), String(r.serial_number ?? '')) : undefined}
        toolbar={(
          <button className="btn btn-ghost btn-sm" onClick={() => csvExport(
            `product-database-vs-3-${todayLocal()}.csv`, exportCols,
            visible.map((r) => ({ ...r, _where: where(r), _mismatches: (Array.isArray(r.mismatches) ? r.mismatches : []).join(', ') })),
            COMPLETE)}>
            ⭳ Export CSV
          </button>
        )} />
    </div>
  );
}
