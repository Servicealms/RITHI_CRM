// ===========================================================================
// FAILURE RATE FROM THE DCCR, BY COMMISSIONING MONTH (0393, 2026-10-06).
//
// The user's WRR workbook on the Objective page, as its own tab: for one
// product, one row per month of commissioning with its Parc (machines
// installed that month) and the MACHINES that failed before 3 / 6 / 12 / 24 /
// 36 / 60 months with their rates. A failure is a Field call whose DCCR spare
// category is SPARE or whose Any Potential Effect is YES; a machine counts once
// (0558), so a rate cannot pass 100%. A month is blank until its last machine
// has had the whole window. The figure REPORTED for a month (0558, the user,
// 2026-12-24) is failures / machines POOLED over the 12 complete commissioning
// months ending 3 months before it -- December reports October..September --
// worked out in the database (objective_value) from this same table.
// ===========================================================================
import { useEffect, useMemo, useState } from 'react';
import { SelectPicker } from '../components/ui/SelectPicker';
import { formatDay, todayLocal } from '../lib/dates';
import { xlsxDownload } from '../lib/xlsx';
import { COMPLETE } from '../lib/exportscope';
import { logAudit } from '../lib/audit';
import {
  COHORT_WINDOWS, dccrFailureCalls, dccrFailureCohorts,
  type DccrCohortRow, type DccrFailureCall, type QualityObjective,
} from '../lib/supabase';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (iso: string) => { const [y, m] = iso.split('-'); return `${m}-${y}`; };
// Two decimal places (the user, 2026-10-12: "Make it 2 Decimal digits").
const pct = (v: number | null) => (v == null ? '' : `${(v * 100).toFixed(2)}%`);
type Win = typeof COHORT_WINDOWS[number];
const f = (r: DccrCohortRow, w: Win) => r[`f${w}` as keyof DccrCohortRow] as number | null;
const rt = (r: DccrCohortRow, w: Win) => r[`r${w}` as keyof DccrCohortRow] as number | null;

const shiftMonth = (iso: string, by: number) => {
  // Month arithmetic on the yyyy-mm text itself: no Date, so no time zone.
  const [y, m] = iso.split('-').map(Number);
  const k = y * 12 + (m - 1) + by;
  return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}-01`;
};

/** THE FIGURE REPORTED IN `reportMonth` (yyyy-mm-01), the database's own rule
 *  (objective_value, 0558): failures / machines over the 12 commissioning
 *  months ending `lag` months before it, a month still inside its window (f3
 *  blank) and a month with no machine left out. Pooled, so a month of one
 *  machine weighs one machine, not one twelfth. */
export function rollingAverage(rows: DccrCohortRow[], reportMonth: string, months = 12, lag = 3): { avg: number | null; used: DccrCohortRow[]; from: string; to: string; failures: number; parc: number } {
  const to = shiftMonth(reportMonth, -lag);
  const from = shiftMonth(to, -(months - 1));
  const used = rows.filter((r) => r.month >= from && r.month <= to && r.f3 != null && r.parc > 0);
  const failures = used.reduce((s, r) => s + Number(r.f3), 0);
  const parc = used.reduce((s, r) => s + Number(r.parc), 0);
  return { avg: parc ? failures / parc : null, used, from, to, failures, parc };
}

/** THE REPORTED FIGURE AS A COLUMN: for each row's month, the figure reported
 *  IN that month (as at the table's date). */
export function rollingByMonth(rows: DccrCohortRow[], months = 12): Map<string, number | null> {
  const out = new Map<string, number | null>();
  rows.forEach((r) => out.set(r.month, rollingAverage(rows, r.month, months).avg));
  return out;
}

/** The workbook: the table, the failing calls, and how the month's figure is made. */
export async function downloadCohortWorkbook(o: QualityObjective, asof?: string, objectiveMonth?: number, year?: number) {
  const [rows, calls] = await Promise.all([dccrFailureCohorts(o.id, asof), dccrFailureCalls(o.id, asof)]);
  const ROLL = 'Reported this month: 12 months to 3 months ago (3-month rate)';
  const tableCols = ['Month of commissioning', 'Parc', ...COHORT_WINDOWS.flatMap((w) => [`Number of failures before ${w} months`, `${w}-month failure rate`, ...(w === 3 ? [ROLL] : [])])];
  const rollMap = rollingByMonth(rows);
  const table = rows.map((r) => ({
    'Month of commissioning': monthLabel(r.month), Parc: r.parc,
    ...Object.fromEntries(COHORT_WINDOWS.flatMap((w) => [
      [`Number of failures before ${w} months`, f(r, w) ?? ''], [`${w}-month failure rate`, rt(r, w) == null ? '' : Number(rt(r, w))],
      ...(w === 3 ? [[ROLL, rollMap.get(r.month) == null ? '' : Number((rollMap.get(r.month) as number).toFixed(6))]] : [])])),
  }));
  const callCols = ['UCN', 'Call Number', 'Registered', 'Product', 'Serial', 'Party', 'Installed (Warranty Start)', 'Month of commissioning', 'Days after installation', 'Spare / Consumable / Correction / Calibration', 'Any Potential Effect'];
  const callRows = calls.map((c: DccrFailureCall) => ({
    UCN: c.ucn, 'Call Number': c.call_number, Registered: c.reg_date, Product: c.product_name, Serial: c.serial, Party: c.party_name,
    'Installed (Warranty Start)': c.installed_on, 'Month of commissioning': monthLabel(c.commissioning_month),
    'Days after installation': c.days_to_failure, 'Spare / Consumable / Correction / Calibration': c.spare_category,
    'Any Potential Effect': c.any_potential_effect,
  }));
  // The OBJECTIVE'S month chooses the twelve months averaged; the as-of date
  // only says how far the failures are counted (0416). Without a month, the
  // table's own date does both, as before.
  const endMonth = objectiveMonth != null && year
    ? `${year}-${String(objectiveMonth + 1).padStart(2, '0')}-01`
    : (asof ?? todayLocal()).slice(0, 7) + '-01';
  const roll = rollingAverage(rows, endMonth);
  const calc: Record<string, unknown>[] = [
    { Item: 'Objective', Value: o.parameter },
    ...(objectiveMonth != null && year ? [{ Item: 'Month', Value: `${MON[objectiveMonth]} ${year}` }] : []),
    { Item: 'Measured as at', Value: asof ? formatDay(asof) : 'today' },
    { Item: 'Product filter', Value: String(o.calc_params?.product ?? '') },
    ...(o.calc_params?.serial ? [{ Item: 'Serial filter', Value: String(o.calc_params.serial) }] : []),
    { Item: 'A failure is', Value: 'a machine with a Field call whose DCCR Spare / Consumable / Correction / Calibration is SPARE, or whose Any Potential Effect is YES; cancelled calls and calls with no serial are out; a machine counts once however many calls it had' },
    { Item: 'Commissioning month', Value: 'the month of the machine’s Warranty Start in the Product Database (the latest on or before the call)' },
    { Item: 'Commissioning months', Value: `${monthLabel(roll.from)} to ${monthLabel(roll.to)} (the 12 months ending 3 months before ${monthLabel(endMonth)})` },
    ...roll.used.map((r) => ({ Item: `  ${monthLabel(r.month)}`, Value: `${r.f3} of ${r.parc} machines` })),
    { Item: '3-month failure rate', Value: roll.avg == null ? '(no machine installed in those months)' : `${roll.failures} ÷ ${roll.parc} = ${(roll.avg * 100).toFixed(2)}%` },
    { Item: 'Left out', Value: 'months whose last machine has not yet had 3 months, and months with no machine installed' },
    { Item: 'Downloaded', Value: new Date().toISOString() },
  ];
  const safe = o.parameter.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  xlsxDownload(`failure-rate-${safe}${objectiveMonth != null && year ? `-${year}-${MON[objectiveMonth]}` : ''}.xlsx`, [
    { name: 'By commissioning month', columns: tableCols, rows: table },
    { name: 'Failing calls (DCCR)', columns: callCols, rows: callRows },
    { name: 'Calculation', columns: ['Item', 'Value'], rows: calc },
  ], COMPLETE);
  logAudit({ action: 'objective.failure_cohorts', target: o.parameter, meta: { rows: rows.length, calls: calls.length } });
  return { rows: rows.length, calls: calls.length, avg: roll.avg };
}

export function FailureCohorts({ objectives }: { objectives: QualityObjective[] }) {
  const choices = useMemo(() => objectives.filter((o) => o.calc_key === 'dccr_failure_cohort'), [objectives]);
  const [pick, setPick] = useState<string>('');
  const [rows, setRows] = useState<DccrCohortRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const chosen = choices.find((o) => String(o.id) === pick) ?? choices[0];

  useEffect(() => {
    if (!chosen) return;
    let live = true;
    setBusy(true); setMsg('');
    dccrFailureCohorts(chosen.id)
      .then((r) => { if (live) setRows(r); })
      .catch((e) => { if (live) setMsg(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [chosen?.id]);

  if (!choices.length) return <p className="muted">No objective is worked out by the DCCR failure rate yet.</p>;
  const thisMonth = todayLocal().slice(0, 7) + '-01';
  const roll = rollingAverage(rows, thisMonth);
  // 3, 6, 12, 24, 36, 60 -- the shortest window first (the user, 2026-10-06).
  const wins = COHORT_WINDOWS;
  const rollMap = rollingByMonth(rows);

  return (
    <div>
      <div className="row" style={{ gap: 12, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 8 }}>
        <div className="field" style={{ minWidth: 300 }}><label className="field-label">Objective</label>
          <SelectPicker value={String(chosen?.id ?? '')} onChange={(v) => setPick(v)}
            options={choices.map((o) => ({ value: String(o.id), label: `${o.parameter}${o.status && o.status !== 'Active' ? ` (${o.status})` : ''}` }))} /></div>
        <button className="btn" disabled={!chosen} onClick={() => chosen && void downloadCohortWorkbook(chosen).then((r) =>
          setMsg(`Downloaded: ${r.rows} months, ${r.calls} failing calls.`)).catch((e) => setMsg(e instanceof Error ? e.message : String(e)))}>
          ⭳ Download .xlsx</button>
        <span className="muted">
          3-month failure rate reported for {monthLabel(thisMonth)} (machines installed {monthLabel(roll.from)} to {monthLabel(roll.to)}):{' '}
          <b>{roll.avg == null ? '—' : `${(roll.avg * 100).toFixed(2)}%`}</b>{roll.parc ? ` — ${roll.failures} of ${roll.parc} machines` : ''}
        </span>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>
        A failure is a Field call whose DCCR <b>Spare / Consumable / Correction / Calibration</b> is <b>SPARE</b>, or whose <b>Any Potential Effect</b> is <b>YES</b>.
        A machine counts once, however many calls it had. Parc is the machines installed (Warranty Start) that month. A month is blank until its last machine has had the whole window.
        The figure reported for a month is the machines that failed within 3 months ÷ the machines installed, over the 12 months of commissioning ending 3 months before it (December reports October to September).
      </p>
      {msg && <div className="sheet-banner sheet-banner-info"><span>{msg}</span></div>}
      {busy ? <p className="muted">Loading…</p> : (
        <div className="cohort-scroll">
          <table className="obj-table cohort-table">
            <thead>
              <tr><th rowSpan={2} className="cohort-freeze">Month of commissioning</th><th rowSpan={2} className="obj-num">Parc</th>
                {wins.map((w) => <th key={w} colSpan={w === 3 ? 3 : 2}>{w}-month failure rate</th>)}</tr>
              <tr>{wins.map((w) => [<th key={`f${w}`} className="obj-num">Number of failures before {w} months</th>,
                                    <th key={`r${w}`} className="obj-num">{w}-month failure rate</th>,
                                    ...(w === 3 ? [<th key="roll" className="obj-num cohort-roll"
                                      title="The figure reported in this month: machines that failed within 3 months ÷ machines installed, over the 12 months of commissioning ending 3 months earlier — what the Objective takes for the month">Reported this month (12 months to 3 months ago)</th>] : [])])}</tr>
            </thead>
            <tbody>
              {rows.slice().reverse().map((r) => (
                <tr key={r.month}>
                  <td className="cohort-freeze">{monthLabel(r.month)}</td>
                  <td className="obj-num">{r.parc}</td>
                  {wins.map((w) => [<td key={`f${w}`} className="obj-num">{f(r, w) ?? ''}</td>,
                                    <td key={`r${w}`} className="obj-num">{pct(rt(r, w))}</td>,
                                    ...(w === 3 ? [<td key="roll" className="obj-num cohort-roll">{rollMap.get(r.month) == null ? '' : `${((rollMap.get(r.month) as number) * 100).toFixed(2)}%`}</td>] : [])])}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
