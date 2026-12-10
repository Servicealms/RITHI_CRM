import { useEffect, useState, type ReactNode } from 'react';
import { formatDay } from '../lib/dates';
import { listMachineRecords } from '../lib/supabase';

// ===========================================================================
// ONE MACHINE, THE TWO DATABASES SIDE BY SIDE.
//
//   The user, 2026-12-10: "Left Side - Product Details, list all Ownership
//   Transfer, Contract, Warranty, Solved inst call - and arrange them in
//   Chronological order. and right side from Product Database 3.0 - Same
//   Structure." Opened from a row of the Compare tab; each side marks the
//   record IT used for the owner, the warranty and the contract.
//
// The records are the same on both sides -- both databases read the same
// registers -- so what differs is the MARK. 3.0 names the record it took
// ("took the owner / warranty from"), so its marks are exact. The Product
// Database records no source, so its marks are by VALUE: the record whose
// number, date or party equals what it holds. A Product Database value no
// record carries gets no mark, which is itself the finding.
// ===========================================================================

type Row = Record<string, unknown>;
type Rec = Record<string, unknown>;

const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const same = (a: unknown, b: unknown) => txt(a) !== '' && txt(a).toLowerCase() === txt(b).toLowerCase();
const day = (v: unknown) => (txt(v) ? formatDay(v) : '—');
const val = (v: unknown, date?: boolean) => (txt(v) === '' ? '—' : date ? formatDay(v) : txt(v));

type Marks = Map<number, string[]>;

function lastIndex(recs: Rec[], f: (r: Rec) => boolean): number {
  for (let i = recs.length - 1; i >= 0; i--) if (f(recs[i])) return i;
  return -1;
}
function add(m: Marks, i: number, what: string) {
  if (i < 0) return;
  m.set(i, [...(m.get(i) ?? []), what]);
}
const isInstall = (r: Rec) => /installation/i.test(txt(r.kind));
const tookFrom = (r: Rec, src: unknown) => {
  const s = txt(src);
  if (!s) return false;
  // An installation's source carries its choice: "Installation call U1 (solved date)".
  return s === txt(r.label) || (isInstall(r) && s.startsWith(`${txt(r.label)} (`));
};

function marksForV3(recs: Rec[], row: Row): Marks {
  const m: Marks = new Map();
  add(m, lastIndex(recs, (r) => tookFrom(r, row.v3_owner_from)), 'Owner');
  add(m, lastIndex(recs, (r) => tookFrom(r, row.v3_warranty_from)), 'Warranty');
  add(m, lastIndex(recs, (r) => r.kind === 'Contract' && same(r.ref, row.v3_contract_number)), 'Contract');
  return m;
}

function marksForPd(recs: Rec[], row: Row): Marks {
  const m: Marks = new Map();
  add(m, lastIndex(recs, (r) => (r.kind === 'Warranty sale' || r.kind === 'Ownership transfer' || r.kind === 'Contract')
    && same(r.party, row.pd_party_name)), 'Owner');
  let w = lastIndex(recs, (r) => !isInstall(r) && same(r.warranty_number, row.pd_warranty_number));
  if (w < 0) w = lastIndex(recs, (r) => isInstall(r) && txt(row.pd_warranty_start) !== ''
    && (txt(r.solved_date) === txt(row.pd_warranty_start) || txt(r.warranty_start) === txt(row.pd_warranty_start)));
  add(m, w, 'Warranty');
  add(m, lastIndex(recs, (r) => r.kind === 'Contract' && same(r.ref, row.pd_contract_number)), 'Contract');
  return m;
}

function Detail({ label, v, off }: { label: string; v: string; off: boolean }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 8, padding: '3px 0' }}>
      <span style={{ opacity: 0.7 }}>{label}</span>
      <span style={off ? { background: 'var(--text)', color: 'var(--surface)', padding: '0 6px', borderRadius: 4, fontWeight: 600, justifySelf: 'start' } : undefined}>{v}</span>
    </div>
  );
}

const DETAILS: { key: string; label: string; date?: boolean }[] = [
  { key: 'party_name', label: 'Party' },
  { key: 'sold_through', label: 'Sold through' },
  { key: 'warranty_number', label: 'Warranty no.' },
  { key: 'warranty_start', label: 'Warranty from', date: true },
  { key: 'warranty_end', label: 'Warranty to', date: true },
  { key: 'contract_number', label: 'Contract' },
  { key: 'contract_type', label: 'Contract type' },
  { key: 'contract_start', label: 'Contract from', date: true },
  { key: 'contract_end', label: 'Contract to', date: true },
  { key: 'item_status', label: 'Status today' },
  { key: 'pm_visits', label: 'PM visits' },
];

function recordLines(r: Rec): string[] {
  const out: string[] = [];
  if (r.kind === 'Ownership transfer') out.push(`${val(r.from_party)} → ${val(r.party)}`);
  else if (txt(r.party)) out.push(txt(r.party));
  if (txt(r.warranty_start) || txt(r.warranty_end)) out.push(`Warranty ${day(r.warranty_start)} – ${day(r.warranty_end)}`);
  if (r.kind === 'Contract') out.push(`${val(r.contract_type)} ${day(r.contract_start)} – ${day(r.contract_end)}`);
  if (isInstall(r)) out.push(`Solved ${day(r.solved_date)}${txt(r.choice) ? ` · warranty from: ${txt(r.choice)}` : ''}`);
  if (txt(r.sold_through)) out.push(`Sold through ${txt(r.sold_through)}`);
  if (r.kind === 'Additional entry') out.push(`Add? ${val(r.add_entry)}`);
  return out;
}

function Side({ title, note, row, prefix, recs, marks, listed }: {
  title: string; note: ReactNode; row: Row; prefix: 'pd_' | 'v3_'; recs: Rec[]; marks: Marks; listed: boolean;
}) {
  return (
    <div style={{ minWidth: 0 }}>
      <h3 style={{ margin: '0 0 4px' }}>{title}</h3>
      <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 8 }}>{note}</div>
      <div className="card" style={{ padding: 10, marginBottom: 12 }}>
        <strong>Product details</strong>
        {listed
          ? DETAILS.map((d) => (
              <Detail key={d.key} label={d.label} v={val(row[`${prefix}${d.key}`], d.date)}
                off={row[`${d.key}_differs`] === true} />
            ))
          : <div style={{ padding: '6px 0', opacity: 0.75 }}>This machine is not listed here.</div>}
      </div>
      <strong>Records, oldest first</strong>
      {recs.length === 0 && <div style={{ padding: '6px 0', opacity: 0.75 }}>No record names this machine.</div>}
      <ol style={{ listStyle: 'none', padding: 0, margin: '6px 0 0' }}>
        {recs.map((r, i) => {
          const m = listed ? marks.get(i) ?? [] : [];
          return (
            <li key={i} style={{ borderLeft: `3px solid ${m.length ? 'var(--text)' : 'var(--border)'}`, padding: '4px 0 6px 10px', marginBottom: 4 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'baseline' }}>
                <span style={{ minWidth: 92, fontVariantNumeric: 'tabular-nums' }}>{day(r.day)}</span>
                <strong>{txt(r.kind)}</strong>
                <span>{txt(r.ref)}</span>
                {m.map((x) => (
                  <span key={x} style={{ background: 'var(--text)', color: 'var(--surface)', borderRadius: 10, padding: '0 8px', fontSize: 12 }}>
                    {x}
                  </span>
                ))}
              </div>
              {recordLines(r).map((l, j) => <div key={j} style={{ fontSize: 12, opacity: 0.8, paddingLeft: 98 }}>{l}</div>)}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function MachineSideBySide({ row }: { row: Row }) {
  const [recs, setRecs] = useState<Rec[]>([]);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const product = txt(row.product_name);
  const serial = txt(row.serial_number);

  useEffect(() => {
    let gone = false;
    setBusy(true); setErr(null);
    listMachineRecords(product, serial)
      .then((r) => { if (!gone) setRecs(r); })
      .catch((e) => { if (!gone) setErr(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (!gone) setBusy(false); });
    return () => { gone = true; };
  }, [product, serial]);

  return (
    <div>
      {err && <div className="sheet-banner sheet-banner-error"><span>{err}</span></div>}
      {busy && <div style={{ padding: 8, opacity: 0.75 }}>Reading the records…</div>}
      {!busy && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
          <Side title="Product Database" row={row} prefix="pd_" recs={recs} marks={marksForPd(recs, row)}
            listed={row.in_product_database === true}
            note="It does not record which record it used: a mark means this record carries the same value it holds. A value with no mark comes from no record here (for example, imported)." />
          <Side title="Product Database 3.0" row={row} prefix="v3_" recs={recs} marks={marksForV3(recs, row)}
            listed={row.in_pd3 === true}
            note="A mark is the record 3.0 took the owner, the warranty or the contract from." />
        </div>
      )}
    </div>
  );
}
