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
  contractLineRates, yearsHint, type Row, type ContractLine,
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
  const [lines, setLines] = useState<Map<string, ContractLine[]>>(new Map());
  const [party, setParty] = useState('');   // filters (the user, 2026-12-29: "add filter option in Renew Tender - for Party, City")
  const [city, setCity] = useState('');
  const [focus, setFocus] = useState('');   // the contract whose products show on the right
  const rateList = (mc: string) => (lines.get(mc) ?? []).map((l) => l.rate);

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
    if (!mcs.length) { setLines(new Map()); return; }
    setFocus((f) => (mcs.includes(f) ? f : mcs[0]));
    contractLineRates(mcs).then(setLines).catch(() => setLines(new Map()));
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
  // THE FILTERS NARROW WHAT IS RENEWED, not only what is shown: a contract
  // filtered out is never renewed, so the totals and the button always speak
  // for exactly the rows on screen.
  const parties = useMemo(() => [...new Set(batch.map((r) => str(r.party_name)).filter(Boolean))].sort(), [batch]);
  const cities = useMemo(() => [...new Set(batch.map((r) => str(r.filter_city)).filter(Boolean))].sort(), [batch]);
  const shown = batch.filter((r) => (!party || str(r.party_name) === party) && (!city || str(r.filter_city) === city));
  const ticked = shown.filter((r) => picks[str(r.mc_number)]?.on);
  const machines = ticked.reduce((t, r) => t + Number(r.item_count ?? 0), 0);
  const pctN = pct.trim() === '' ? null : Number(pct);
  const badPct = pctN !== null && !Number.isFinite(pctN);
  type Sum = { oldTotal: number; newRate: number; newTotal: number; priced: number; unpriced: number };
  const sum = ticked.reduce<Sum>((t, r) => {
    const a = amounts(rateList(str(r.mc_number)), badPct ? null : pctN);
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

  const revising = pctN !== null && !badPct;
  const allMachines = shown.reduce((t, r) => t + Number(r.item_count ?? 0), 0);
  // HIGHLIGHT IS CONTRAST, not a tint (the user's standing rule): the revised
  // value is printed inverted against the page, in either theme.
  const hi: React.CSSProperties = { background: 'var(--text, #111827)', color: 'var(--surface, #ffffff)', padding: '1px 8px', borderRadius: 6, fontWeight: 700, whiteSpace: 'nowrap' };
  const focusRow = shown.find((r) => str(r.mc_number) === focus);
  const focusLines = lines.get(focus) ?? [];
  const col: React.CSSProperties = { border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: 10, overflowY: 'auto', maxHeight: '62vh', minWidth: 0 };
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

  return (
    <div>
      {/* STICKY AT THE TOP (the user, 2026-12-29: "Revised amount.. now I have
          to search.. make it as a sticky column (Top) with the revised value").
          What is being renewed, last year's total and the revised one, and the
          button -- always in view however far the lists are scrolled. */}
      <div style={{ position: 'sticky', top: 0, zIndex: 2, background: 'var(--surface)', borderBottom: '1px solid var(--border)',
                    padding: '6px 0 10px', marginBottom: 10, display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
        {/* THE COUNTS (the user, 2026-12-29: "Also show total number of
            products and MC nos"): what is ticked out of what is listed. */}
        <span style={{ whiteSpace: 'nowrap' }}><b>{ticked.length}</b> of {shown.length} MC No{shown.length === 1 ? '' : 's'}</span>
        <span style={{ whiteSpace: 'nowrap' }}><b>{machines}</b> of {allMachines} product{allMachines === 1 ? '' : 's'}</span>
        <span className="muted">Last year (after GST) <b style={{ color: 'var(--text)' }}>{money(sum.oldTotal)}</b></span>
        <span style={{ fontSize: 15 }}>
          Revised {revising ? <span style={hi}>{money(sum.newTotal)}</span> : <span className="muted">— give a revision %</span>}
        </span>
        {revising && sum.oldTotal > 0 && (
          <span className="muted">{sum.newTotal >= sum.oldTotal ? '+' : '−'}{money(Math.abs(sum.newTotal - sum.oldTotal))}</span>
        )}
        {sum.unpriced > 0 && <span className="muted">{plural(sum.unpriced, 'machine')} without an old rate stay blank</span>}
        <div className="spacer" style={{ flex: 1 }} />
        <button className="btn btn-primary" disabled={busy || !ticked.length || badPct} onClick={() => void go()}>
          {busy ? `Renewing ${results.length + 1} of ${ticked.length}…` : `Renew ${plural(ticked.length, 'contract')}`}
        </button>
      </div>

      {msg && <div className="sheet-banner sheet-banner-error" style={{ marginBottom: 8 }}><span>{msg}</span></div>}
      {results.length > 0 && (
        <div style={{ marginBottom: 8, fontSize: 13 }}>
          {results.map((x) => (
            <div key={x.from} style={x.ok ? undefined : { color: 'var(--danger, #b91c1c)' }}>{x.ok ? '✓' : '✗'} {x.text}</div>
          ))}
        </div>
      )}

      {schemes && !schemes.length && (
        <div className="sheet-banner sheet-banner-info"><span>
          No contract carries a Tender / Scheme yet. Imported tender lines are read from their UID
          (<code>B-TNMSC-ORION-G|1280</code> is TNMSC); for others, fill Tender / Scheme on the contract.
        </span></div>
      )}

      {/* THREE SCREENS SIDE BY SIDE (the user, 2026-12-29: "Split screen - 3
          screens, the new contract details, then contract entry list, then
          products"). */}
      {!!schemes?.length && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 0.9fr) minmax(320px, 1.2fr) minmax(320px, 1.2fr)', gap: 10 }}>
          {/* 1 · THE NEW CONTRACT DETAILS */}
          <div style={col}>
            <div className="rep-sec-title">New contract details</div>
            <div style={{ display: 'grid', gap: 8 }}>
              <label className="rep-field">
                <span className="field-label">Tender / Scheme</span>
                <SelectPicker value={scheme} onChange={setScheme}
                  options={schemes.map((x) => ({ value: x.scheme, label: `${x.scheme} · ${plural(x.contracts, 'contract')}` }))} />
              </label>
              <label className="rep-field">
                <span className="field-label">Period ending</span>
                <SelectPicker value={end} onChange={setEnd} placeholder="— pick —"
                  options={ends.map(([e, n]) => ({ value: e, label: `${fmtDate(e)} · ${plural(n, 'contract')}` }))} />
              </label>
              <label className="rep-field">
                <span className="field-label">New start</span>
                <LongDateInput value={start} onChange={setStart} />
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
                <span className="field-label">New end <span className="muted">· Start + Period</span></span>
                <LongDateText value={newEnd} />
              </label>
              <label className="rep-field">
                <span className="field-label">Contract Type</span>
                <SelectPicker value={type} onChange={setType} placeholder="— none —" options={['CMC', 'AMC']} />
              </label>
              <label className="rep-field">
                <span className="field-label">Tender Name</span>
                <input className="input" value={tenderName} placeholder="e.g. CV1K" onChange={(e) => setTenderName(e.target.value)} />
              </label>
              <label className="rep-field">
                <span className="field-label">Revise each machine's old rate by (%)</span>
                <input className="input" type="number" step="0.01" value={pct} placeholder="blank = price later"
                  onChange={(e) => setPct(e.target.value)} />
                <span className="muted rep-hint">0% holds last year's price.</span>
              </label>
            </div>
            <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>
              Each ticked contract is renewed as Renew does it on one: its own new MC Number, from the day after the old
              one ends, every machine carried over and linked back. Rates are never carried as they stand.
            </p>
          </div>

          {/* 2 · THE CONTRACT ENTRIES */}
          <div style={col}>
            <div className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <span className="rep-sec-title" style={{ marginBottom: 0 }}>
                MC Nos <span className="muted">· {ticked.length} of {shown.length} ticked · {machines} of {allMachines} products</span>
              </span>
              <div className="spacer" style={{ flex: 1 }} />
              {/* EVERY OPEN CONTRACT STARTS TICKED, so one press renews the whole
                  tender (the user, 2026-12-29: "Will it be able to select all and
                  renew in one go?"). A contract already renewed is never ticked. */}
              <button type="button" className="linklike" disabled={busy}
                onClick={() => setPicks((x) => ({ ...x, ...Object.fromEntries(shown.map((r) => {
                  const mc = str(r.mc_number); const p = x[mc] ?? { on: false, mc: '' };
                  return [mc, { ...p, on: !str(r.renewed_by) }];
                })) }))}>Select all</button>
              <button type="button" className="linklike" disabled={busy}
                onClick={() => setPicks((x) => ({ ...x, ...Object.fromEntries(shown.map((r) => {
                  const mc = str(r.mc_number); return [mc, { ...(x[mc] ?? { mc: '' }), on: false }];
                })) }))}>Clear</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
              <SelectPicker value={party} onChange={setParty} placeholder={`All parties (${parties.length})`}
                options={[{ value: '', label: `All parties (${parties.length})` }, ...parties.map((x) => ({ value: x, label: x }))]} />
              <SelectPicker value={city} onChange={setCity} placeholder={`All cities (${cities.length})`}
                options={[{ value: '', label: `All cities (${cities.length})` }, ...cities.map((x) => ({ value: x, label: x }))]} />
            </div>
            {!batch.length && <div className="muted" style={{ fontSize: 12.5 }}>Pick a tender and the period that is ending.</div>}
            {!!batch.length && !shown.length && <div className="muted" style={{ fontSize: 12.5 }}>No contract matches the Party / City filter.</div>}
            {shown.map((r) => {
              const from = str(r.mc_number);
              const p = picks[from] ?? { on: false, mc: '' };
              const done = str(r.renewed_by);
              const a = amounts(rateList(from), revising ? pctN : null);
              const isFocus = from === focus;
              return (
                <div key={from} onClick={() => setFocus(from)}
                  style={{ padding: '6px 8px', borderRadius: 6, cursor: 'pointer', marginBottom: 4,
                           border: `1px solid ${isFocus ? 'var(--text)' : 'var(--border)'}`, opacity: p.on || isFocus ? 1 : 0.6 }}>
                  <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                    <input type="checkbox" checked={p.on} disabled={!!done || busy}
                      onClick={(e) => e.stopPropagation()} onChange={() => setPick(from, { on: !p.on })} />
                    <b>{from}</b>
                    <span className="muted" style={{ fontSize: 12 }}>{plural(Number(r.item_count ?? 0), 'machine')}</span>
                    <div className="spacer" style={{ flex: 1 }} />
                    {done
                      ? <span className="badge badge-success" title="Another contract names this one as its Prev MC Number">renewed as {done}</span>
                      : <input className="input" style={{ width: 110 }} value={p.mc} placeholder="new MC" disabled={!p.on || busy}
                          onClick={(e) => e.stopPropagation()} onChange={(e) => setPick(from, { mc: e.target.value })} />}
                  </div>
                  <div className="row" style={{ gap: 8, fontSize: 12, marginTop: 2, alignItems: 'baseline' }}>
                    <span className="muted" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{str(r.party_name)}</span>
                    {!done && a.lines > 0 && (
                      <span className="muted">was {money(a.oldTotal)}{revising && <> → <span style={hi}>{money(a.newTotal)}</span></>}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 3 · THE PRODUCTS OF THE CONTRACT PICKED IN THE MIDDLE */}
          <div style={col}>
            <div className="rep-sec-title">
              Products {focusRow ? <span className="muted">· {focusLines.length} on {focus} · {str(focusRow.party_name)}</span> : null}
            </div>
            {!focusRow && <div className="muted" style={{ fontSize: 12.5 }}>Click a contract to see its machines.</div>}
            {focusRow && (
              <table className="table" style={{ width: '100%', fontSize: 12.5 }}>
                <thead>
                  <tr><th style={{ textAlign: 'left' }}>Serial</th><th style={{ textAlign: 'left' }}>Product</th>
                    <th style={{ textAlign: 'right' }}>Old rate</th><th style={{ textAlign: 'right' }}>Revised rate</th>
                    <th style={{ textAlign: 'right' }}>Revised total (GST)</th></tr>
                </thead>
                <tbody>
                  {focusLines.map((l, i) => {
                    const n = revising && l.rate !== null ? upliftRate(l.rate, pctN) : null;
                    return (
                      <tr key={`${l.serial}-${i}`}>
                        <td>{l.serial}</td><td>{l.product}</td>
                        <td style={{ textAlign: 'right' }}>{l.rate === null ? <span className="muted">—</span> : money(l.rate)}</td>
                        <td style={{ textAlign: 'right' }}>{n === null ? <span className="muted">{l.rate === null ? 'blank' : 'price later'}</span> : money(n)}</td>
                        <td style={{ textAlign: 'right' }}>{n === null ? '' : <span style={hi}>{money(totalAfterTax(n) ?? n)}</span>}</td>
                      </tr>
                    );
                  })}
                  {!focusLines.length && <tr><td colSpan={5} className="muted">No machines read for this contract.</td></tr>}
                </tbody>
                {focusLines.length > 0 && (() => {
                  const a = amounts(focusLines.map((l) => l.rate), revising ? pctN : null);
                  return (
                    <tfoot>
                      <tr><td colSpan={2}><b>Contract total</b></td>
                        <td style={{ textAlign: 'right' }}>{money(a.oldRate)}</td>
                        <td style={{ textAlign: 'right' }}>{revising ? money(a.newRate) : ''}</td>
                        <td style={{ textAlign: 'right' }}>{revising ? <span style={hi}>{money(a.newTotal)}</span> : <span className="muted">was {money(a.oldTotal)}</span>}</td></tr>
                    </tfoot>
                  );
                })()}
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
