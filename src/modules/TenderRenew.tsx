// ===========================================================================
// RENEW A TENDER (the user, 2026-12-29: "renew the Contract in Bulk - at
// present we have Renew option against a particular MC number but this
// scenario is different"; answered "New MC per hospital").
//
// A tender (scheme TNMSC, tender CV1K) is one contract PER HOSPITAL, all on
// one period. Renewing it is the single renewal (renewContract) repeated for
// every contract picked here, each raising its own new MC Number and linking
// back to the one it replaces -- so Machine History, the Prev MC Number and
// the cover rules see exactly what a one-by-one renewal would have written.
//
// THE SAME RULES AS THE SINGLE RENEWAL, not a second copy of them:
//   - the new contracts start the day after the old period ends;
//   - every machine carries over; type, party, PM visits and billing carry;
//   - rates are NOT carried as they stand: blank means "price later", and a
//     percentage revises each machine's own old rate (0% holds last year's);
//   - a contract already renewed (another entry names it as Prev MC Number)
//     is shown and left unticked, so pressing the button twice does not raise
//     a second renewal of the same hospital.
// One contract failing does not stop the rest; each line says what happened.
// ===========================================================================
import { useEffect, useMemo, useState } from 'react';
import { SelectPicker } from '../components/ui/SelectPicker';
import { LongDateInput, LongDateText } from '../components/ui/LongDate';
import {
  tenderSchemes, tenderContracts, nextCoverNumbers, listItems, proposeRenewal, renewContract,
  contractLineRates, yearsHint, type Row,
} from '../lib/cover';
import { addPeriod, dayAfter } from '../lib/dates';
import { periodToMonths, periodYears, upliftRate, totalAfterTax } from '../lib/coverspec';
import { fmtDate } from '../lib/format';

const str = (v: unknown) => (v == null ? '' : String(v));
const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
/** Old and revised amounts of one contract's lines: rate, and total after
 *  GST, through the contract form's own two functions. A line with no old
 *  rate is not priced by a percentage and counts as unpriced. */
function amounts(rates: (number | null)[], pct: number | null) {
  let oldRate = 0, oldTotal = 0, newRate = 0, newTotal = 0, priced = 0, unpriced = 0;
  for (const r of rates) {
    if (r === null) { unpriced += 1; continue; }
    oldRate += r; oldTotal += totalAfterTax(r) ?? r;
    const n = pct === null ? null : upliftRate(r, pct);
    if (n !== null) { priced += 1; newRate += n; newTotal += totalAfterTax(n) ?? n; }
  }
  return { oldRate, oldTotal, newRate, newTotal, priced, unpriced, lines: rates.length };
}
const day = (v: unknown) => str(v).slice(0, 10);
/** The value most of `xs` carry -- the tender's common period, type, name. */
const commonest = <T,>(xs: T[]): T | undefined => {
  const n = new Map<T, number>();
  for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
};

type Pick = { on: boolean; mc: string };
type Result = { from: string; ok: boolean; text: string };

export function TenderRenewPanel({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  void onClose; // the pop-up's own ✕ closes it (CoverRegister)
  const [schemes, setSchemes] = useState<{ scheme: string; contracts: number }[] | null>(null);
  const [scheme, setScheme] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [end, setEnd] = useState('');
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [start, setStart] = useState('');
  const [months, setMonths] = useState<number | null>(null);
  const [type, setType] = useState('');
  const [tenderName, setTenderName] = useState('');
  const [pct, setPct] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [rates, setRates] = useState<Map<string, (number | null)[]>>(new Map());

  useEffect(() => {
    tenderSchemes().then((s) => { setSchemes(s); if (s.length) setScheme((x) => x || s[0].scheme); })
      .catch((e) => { setSchemes([]); setMsg(e instanceof Error ? e.message : String(e)); });
  }, []);

  // THE SCHEME'S CONTRACTS, then the latest period of them proposed.
  useEffect(() => {
    if (!scheme) return;
    setRows([]); setResults([]); setMsg('');
    tenderContracts(scheme).then((r) => {
      setRows(r);
      setEnd(day(r.find((x) => day(x.contract_end))?.contract_end));
    }).catch((e) => setMsg(e instanceof Error ? e.message : String(e)));
  }, [scheme]);

  // The periods this scheme's contracts end on, latest first, with a count.
  const ends = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of rows) { const e = day(r.contract_end); if (e) n.set(e, (n.get(e) ?? 0) + 1); }
    return [...n.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [rows]);
  const batch = useMemo(() => rows.filter((r) => day(r.contract_end) === end), [rows, end]);
  // EVERY LINE'S OLD RATE, so the totals follow the percentage as it is typed.
  useEffect(() => {
    const mcs = batch.map((r) => str(r.mc_number)).filter(Boolean);
    if (!mcs.length) { setRates(new Map()); return; }
    contractLineRates(mcs).then(setRates).catch(() => setRates(new Map()));
  }, [batch]);

  // A NEW BATCH proposes its own defaults and numbers the open contracts.
  useEffect(() => {
    if (!batch.length) { setPicks({}); return; }
    const s = dayAfter(end);
    const m = commonest(batch.map((r) => periodToMonths(r.contract_years, r.contract_months)).filter((x): x is number => x != null)) ?? null;
    setStart(s); setMonths(m);
    setType(commonest(batch.map((r) => str(r.contract_type)).filter(Boolean)) ?? '');
    setTenderName(commonest(batch.map((r) => str(r.tender_name)).filter(Boolean)) ?? '');
    const open = batch.filter((r) => !str(r.renewed_by));
    nextCoverNumbers('contract', open.length).then((nums) => {
      const p: Record<string, Pick> = {};
      let i = 0;
      for (const r of batch) {
        const mc = str(r.mc_number);
        p[mc] = r.renewed_by ? { on: false, mc: '' } : { on: true, mc: nums[i++] ?? '' };
      }
      setPicks(p);
    }).catch((e) => setMsg(e instanceof Error ? e.message : String(e)));
  }, [batch, end]);

  const newEnd = start && months ? addPeriod(start, 0, months) : '';
  const ticked = batch.filter((r) => picks[str(r.mc_number)]?.on);
  const machines = ticked.reduce((t, r) => t + Number(r.item_count ?? 0), 0);
  const pctN = pct.trim() === '' ? null : Number(pct);
  const badPct = pctN !== null && !Number.isFinite(pctN);
  type Sum = { oldTotal: number; newRate: number; newTotal: number; priced: number; unpriced: number };
  const sum = ticked.reduce<Sum>((t, r) => {
    const a = amounts(rates.get(str(r.mc_number)) ?? [], badPct ? null : pctN);
    return { oldTotal: t.oldTotal + a.oldTotal, newRate: t.newRate + a.newRate, newTotal: t.newTotal + a.newTotal,
             priced: t.priced + a.priced, unpriced: t.unpriced + a.unpriced };
  }, { oldTotal: 0, newRate: 0, newTotal: 0, priced: 0, unpriced: 0 });

  const setPick = (mc: string, patch: Partial<Pick>) =>
    setPicks((x) => ({ ...x, [mc]: { ...(x[mc] ?? { on: false, mc: '' }), ...patch } }));

  const go = async () => {
    setMsg('');
    // EVERYTHING THAT CAN BE REFUSED IS REFUSED BEFORE THE FIRST CONTRACT IS
    // RAISED -- a half-renewed tender is harder to reason about than none.
    if (!ticked.length) { setMsg('Tick at least one contract to renew.'); return; }
    if (!start) { setMsg('Give the new contracts a start date.'); return; }
    if (!months || months <= 0) { setMsg('Give the new contracts their Period (Months).'); return; }
    if (badPct) { setMsg('The rate revision is not a number — clear it or correct it.'); return; }
    const nums = ticked.map((r) => picks[str(r.mc_number)].mc.trim());
    if (nums.some((n) => !n)) { setMsg('Every ticked contract needs its new MC Number.'); return; }
    const dup = nums.find((n, i) => nums.indexOf(n) !== i);
    if (dup) { setMsg(`${dup} is given to two contracts — each hospital gets its own MC Number.`); return; }

    setBusy(true);
    const out: Result[] = [];
    for (const r of ticked) {
      const from = str(r.mc_number);
      const mc = picks[from].mc.trim();
      try {
        const items = await listItems('contract', from);
        const d = proposeRenewal(r, items);
        d.mc_number = mc;
        d.contract_type = type;
        d.contract_start = start;
        d.contract_months = months;
        d.contract_years = periodYears(months);
        d.contract_end = newEnd;
        d.tender_name = tenderName;
        // EACH MACHINE'S OWN OLD RATE, REVISED -- never one figure for all,
        // since the machines of one tender are not priced alike.
        if (pctN !== null) {
          for (const it of items) {
            const n = upliftRate(it.rate, pctN);   // the single renewal's rule
            if (n !== null) d.rates[str(it.serial_number)] = String(n);
          }
        }
        const res = await renewContract(r, items, d);
        out.push({ from, ok: true, text: `${from} → ${res.mc_number} · ${res.machines} machine${res.machines === 1 ? '' : 's'}` });
      } catch (e) {
        out.push({ from, ok: false, text: `${from}: ${e instanceof Error ? e.message : String(e)}` });
      }
      setResults([...out]);
    }
    setBusy(false);
    onDone();
    // Re-read, so what was just renewed shows as renewed and is unticked.
    tenderContracts(scheme).then(setRows).catch(() => {});
  };

  return (
    <div>
      <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>
        Pick the tender and the period that is ending. Each ticked contract is renewed as Renew does it on one contract:
        a new MC Number, starting the day after the old one ends, every machine carried over and linked back to the old
        contract. <b>Rates are not carried as they stand</b> — leave the revision blank to price them later, or give a
        percentage to revise each machine's own old rate (0% holds last year's price).
      </p>

      {schemes && !schemes.length && (
        <div className="sheet-banner sheet-banner-info"><span>
          No contract carries a Tender / Scheme yet. Imported tender lines are read from their UID
          (<code>B-TNMSC-ORION-G|1280</code> is TNMSC); for others, fill Tender / Scheme on the contract.
        </span></div>
      )}

      {!!schemes?.length && (
        <div className="rep-grid">
          <label className="rep-field">
            <span className="field-label">Tender / Scheme</span>
            <SelectPicker value={scheme} onChange={setScheme}
              options={schemes.map((s) => ({ value: s.scheme, label: `${s.scheme} · ${s.contracts} contract${s.contracts === 1 ? '' : 's'}` }))} />
          </label>
          <label className="rep-field">
            <span className="field-label">Period ending</span>
            <SelectPicker value={end} onChange={setEnd} placeholder="— pick —"
              options={ends.map(([e, n]) => ({ value: e, label: `${fmtDate(e)} · ${n} contract${n === 1 ? '' : 's'}` }))} />
          </label>
          <label className="rep-field">
            <span className="field-label">New start</span>
            <LongDateInput value={start} onChange={setStart} />
          </label>
          <label className="rep-field">
            <span className="field-label">New end <span className="muted">· from Start + Period (months)</span></span>
            <LongDateText value={newEnd} />
          </label>
          <label className="rep-field">
            <span className="field-label">Period (Months) *</span>
            <input className="input" type="number" min={0} value={months ?? ''}
              onChange={(e) => setMonths(e.target.value === '' ? null : Number(e.target.value))} />
            {yearsHint({ contract_months: months } as Row, 'contract_months') && (
              <span className="muted rep-hint">{yearsHint({ contract_months: months } as Row, 'contract_months')}</span>
            )}
          </label>
          <label className="rep-field">
            <span className="field-label">Contract Type</span>
            <SelectPicker value={type} onChange={setType} placeholder="— none —" options={['CMC', 'AMC']} />
          </label>
          <label className="rep-field">
            <span className="field-label">Tender Name <span className="muted">· of the new contracts</span></span>
            <input className="input" value={tenderName} placeholder="e.g. CV1K" onChange={(e) => setTenderName(e.target.value)} />
          </label>
          <label className="rep-field">
            <span className="field-label">Revise each machine's old rate by (%)</span>
            <input className="input" type="number" step="0.01" value={pct} placeholder="blank = price later"
              onChange={(e) => setPct(e.target.value)} />
          </label>
        </div>
      )}

      {batch.length > 0 && (
        <>
          <div className="row" style={{ gap: 8, marginTop: 10, alignItems: 'center' }}>
            <span className="field-label">
              Contracts ({ticked.length} of {batch.length} ticked · {machines} machine{machines === 1 ? '' : 's'})
            </span>
            {/* EVERY OPEN CONTRACT STARTS TICKED, so one press renews the whole
                tender (the user, 2026-12-29: "Will it be able to select all and
                renew in one go?"). These two put it back after unticking. A
                contract already renewed is never ticked by Select all. */}
            <button type="button" className="linklike" disabled={busy}
              onClick={() => setPicks((x) => Object.fromEntries(batch.map((r) => {
                const mc = str(r.mc_number); const p = x[mc] ?? { on: false, mc: '' };
                return [mc, { ...p, on: !str(r.renewed_by) }];
              })))}>Select all</button>
            <button type="button" className="linklike" disabled={busy}
              onClick={() => setPicks((x) => Object.fromEntries(Object.entries(x).map(([k, p]) => [k, { ...p, on: false }])))}>Clear</button>
          </div>
          <div style={{ maxHeight: 320, overflowY: 'auto', marginTop: 6 }}>
            {batch.map((r) => {
              const from = str(r.mc_number);
              const p = picks[from] ?? { on: false, mc: '' };
              const done = str(r.renewed_by);
              return (
                <div key={from} className="renew-row" style={{ opacity: p.on ? 1 : 0.55 }}>
                  <input type="checkbox" checked={p.on} disabled={!!done || busy}
                    onChange={() => setPick(from, { on: !p.on })} />
                  <span className="renew-name">
                    <b>{from}</b> <span className="muted">{str(r.party_name)} · {Number(r.item_count ?? 0)} machine{Number(r.item_count ?? 0) === 1 ? '' : 's'}</span>
                  </span>
                  {(() => {
                    const a = amounts(rates.get(from) ?? [], badPct ? null : pctN);
                    if (!a.lines || done) return null;
                    return (
                      <span className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}
                        title="Total after GST of this contract's machines: last year's, and with the revision">
                        was {money(a.oldTotal)}
                        {pctN !== null && !badPct && <> → <b style={{ color: 'var(--text)' }}>{money(a.newTotal)}</b></>}
                        {a.unpriced > 0 && <> · {a.unpriced} without a rate</>}
                      </span>
                    );
                  })()}
                  <span className="renew-money">
                    {done
                      ? <span className="badge badge-success" title="Another contract names this one as its Prev MC Number">renewed as {done}</span>
                      : <input className="input renew-rate" value={p.mc} placeholder="new MC" disabled={!p.on || busy}
                          onChange={(e) => setPick(from, { mc: e.target.value })} />}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* THE TOTAL, as the percentage is typed (the user, 2026-12-29: "show
          the Total when I enter the revised rate"). After GST, ticked only. */}
      {ticked.length > 0 && (
        <div className="row" style={{ gap: 12, marginTop: 10, fontSize: 13, flexWrap: 'wrap', alignItems: 'baseline' }}>
          <span className="muted">Ticked contracts, total after GST: last year {money(sum.oldTotal)}</span>
          {pctN !== null && !badPct
            ? <span><b>Revised {money(sum.newTotal)}</b> <span className="muted">(rate {money(sum.newRate)} + GST · {sum.priced} machine{sum.priced === 1 ? '' : 's'} priced{sum.oldTotal > 0 ? ` · ${sum.newTotal >= sum.oldTotal ? '+' : ''}${money(sum.newTotal - sum.oldTotal)}` : ''})</span></span>
            : <span className="muted">Give a revision % to see the revised total; blank leaves the rates to price later.</span>}
          {sum.unpriced > 0 && <span className="muted">{sum.unpriced} machine{sum.unpriced === 1 ? ' has' : 's have'} no old rate and stay blank.</span>}
        </div>
      )}

      {msg && <div className="sheet-banner sheet-banner-error" style={{ marginTop: 8 }}><span>{msg}</span></div>}
      {results.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 13 }}>
          {results.map((x) => (
            <div key={x.from} className={x.ok ? '' : 'text-danger'}>{x.ok ? '✓' : '✗'} {x.text}</div>
          ))}
        </div>
      )}
      {batch.length > 0 && (
        <div className="row" style={{ gap: 8, marginTop: 10 }}>
          <button className="btn btn-primary" disabled={busy || !ticked.length || badPct} onClick={() => void go()}>
            {busy ? `Renewing ${results.length + 1} of ${ticked.length}…` : `Renew ${ticked.length} contract${ticked.length === 1 ? '' : 's'}`}
          </button>
        </div>
      )}
    </div>
  );
}
