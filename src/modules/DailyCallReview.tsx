import { readSliced, REGISTER_PAGE, nextLoad } from '../lib/paging';
import { exportThroughTemplate } from '../lib/templateExport';
import { DCCR_FIELDS, TEMPLATE_REPORT } from '../lib/exportTemplateFields';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { SelectPicker } from '../components/ui/SelectPicker';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useArrivingFilter } from '../lib/arriveWith';
import { PageHeader, SectionCard, Toolbar, Drawer, Modal } from '../components/ui/ui';
import { PickList } from '../components/ui/PickList';
import { DataTable, type Column } from '../components/table/DataTable';
import { csvExport, fmtLongDate, statusBadge, timeAgo } from '../lib/format';
import {
  callReview, countCallReviews, listCallReviews, listMasterValuesForProduct,
  frequentFailure, reportsByCall, spareConsumptionByCall, bulkSetReview2, autoAnswerReview2,
  getAutoReview, setAutoReview, type AutoReviewState,
  getDccrAutoSaveDefault, setDccrAutoSaveDefault, type FrequentFailure,
  reviewPickLists, saveCallReview, supabaseConfigured, type ReviewFilter,
  ffrsForCall,
  listDccrAuditHidden, setDccrAuditHidden,
} from '../lib/supabase';
import { logAudit } from '../lib/audit';
import { useAuditMode } from '../lib/auditMode';
import { formatDayTime } from '../lib/dates';
import {
  CALL_STATE_TONES, curatedProduct, DCCR_EXPORT_COLUMNS, GROUPING_MASTER, REVIEW_STATUSES, REVIEW_STATUS_TONES, ROOT_CAUSE_MASTER,
  bulkReview2Block, firstYearFailure, readMyAutoSave, writeMyAutoSave, effectiveAutoSave, AUTOSAVE_DELAY_MS,
  SPARE_CATEGORY, YES_NO, actionFor, potentialEffect, toExportRow, yearStartISO, DCCR_R35_KEYS, DCCR_R35_DATE_SOURCE,
  type ReviewPatch, type ReviewRow,
} from '../lib/dccr';
import './dccr.css';
import './fieldcalls.css';
import { Ucn, callStatusText } from '../lib/callstate';
import { manualReportLink } from '../lib/reports';
import { DocPreview } from '../components/doc/DocPreview';
import { MachineHistoryDialog } from '../components/machine/MachineHistoryDialog';
import { listProductLines } from '../lib/productLines';
import { COMPLETE, partial } from '../lib/exportscope';
import { todayLocal } from '../lib/dates';

// ===========================================================================
// DAILY COMPLAINT REVIEW REGISTER (R/SER/35) — the DCCR.
//
// Every FIELD call is reviewed, every day, in three stages:
//
//   Review 1  Public Health Threat? / Death? / Serious Incident? — answered on
//             the Call Registration form, so its date IS the registration date
//             and this screen only shows it back.
//   Review 2  Risk to Patient / Warranty Failure (1yr) / Frequent Failure.
//   Review 3  Complaint Grouping / Root Cause Key Word /
//             Spare · Consumable · Correction · Calibration.
//
// Any Potential Effect, Action Taken (FFR Generation) and Review Status are
// DERIVED — the database computes them (0044_daily_call_review.sql); the drawer
// previews them from the same rules in src/lib/dccr.ts as the answers are given.
//
// One screen: the Review Desk and its three worklists, the register, and the
// export in the register's own format. The two masters it reads (DCCR
// Complaint Grouping and Root Cause Key Word, both tagged per product) used to
// be tabs here and live on All Masters instead.
// ===========================================================================

type Tab = 'desk' | 'todo' | 'r2' | 'r3' | 'register' | 'export';

// THE ORDER IS THE USER'S, GIVEN AS NUMBERS ON THE TAB BAR (2026-09-20):
// the REGISTER first, then the desk and its three worklists, then the export.
// The register leads because it is the record — the thing the form is — and the
// worklists behind it are how it gets filled in. It is also what the screen
// already opened on, so the first tab and the default tab now agree; they did
// not before, which is its own small lie about where you are.
//
// DCCR COMPLAINT GROUPING AND ROOT CAUSE KEY WORD ARE NO LONGER HERE (the user,
// same day). They are MASTERS, not review work, and remain fully editable on
// Masters → All Masters, which builds itself from `masterLists.ts` — so nothing
// is stranded by taking them off this bar.
const TABS: { key: Tab; label: string; icon: string }[] = [
  // NAMED IN FULL, like the screen (the user, 2026-09-20). This tab IS the
  // controlled form, so it carries the form's own name and number rather than
  // an in-house shorthand for it; `.dccr-tabs` wraps, so the long label costs
  // the row nothing.
  { key: 'register', label: 'Daily Complaint Review Register (R/SER/35)', icon: '📋' },
  { key: 'desk', label: 'Review Desk', icon: '🗂️' },
  // TO BE REVIEWED — the work that is FINISHED but not signed off (the user,
  // 2026-09-08). Solved calls still waiting on Review 2 or Review 3, which is
  // the one worklist neither of the stage tabs can show: each of those asks for
  // a single stage, and neither asks whether the call is actually done.
  { key: 'todo', label: 'To be Reviewed', icon: '📋' },
  { key: 'r2', label: 'Review 2 Pending', icon: '②' },
  { key: 'r3', label: 'Review 3 Pending', icon: '③' },
  { key: 'export', label: 'Export', icon: '⭳' },
];

const OPT = (arr: string[]) => ['', ...arr];

// How many calls one read brings back. The register is paged rather than
// pulled down whole: the per-call report lookups (0047) run for every row a
// query returns, so a page is the difference between a quarter of a second
// and a stalled screen.
const PAGE = REGISTER_PAGE;

// THE WORKLISTS LOAD IN FULL, NOT A PAGE AT A TIME (the user, 2026-09-20:
// "In Review Desk - Load all Calls in 1 Go, Or at a Minimum Load Recent 1000").
//
// The desk and its three worklists are sat down to and CLEARED, so a page
// boundary in the middle of one is a call nobody gets to — and, worse, it was
// SILENT here: `Load more` was wired to the Review Register tab alone, so the
// desk stopped at 500 with no way forward and no sign that it had stopped.
//
// PostgREST caps a response at 1,000 rows however large the limit says, so
// "load all" is a LOOP over `range()`, never a bigger `limit` — the read is
// ordered `reg_date desc nulls last, id desc`, a tiebreaker after a column full
// of ties, or a page boundary would double a row or drop one.
//
// THE CEILING IS REAL AND IT SHOWS. Everything the desk can reach is loaded up
// to MAX_DESK rows; past that the "+" and `Load more` come back rather than the
// screen quietly pretending it has the lot. 10,000 against a register of ~4,100
// today, so it is a guard rather than a limit.
const MAX_DESK = 10000;
// `field_calls.open_state` — the four it can hold. Cancelled is deliberately
// not here: the full view the rows come from does not carry `cancelled_at`
// (see 0111), so offering it would filter the counters and not the rows.
const CALL_STATES = ['Unattended', 'Unsolved', 'Report pending', 'Solved'];


// "1 month" reads better than "1 months", and the window is an administrator's
// setting rather than a constant, so it cannot be written into the sentence.
function windowLabel(months: number): string {
  return months === 1 ? 'month' : `${months} months`;
}

export function DailyCallReview() {
  const { user, can } = useAuth();
  const live = supabaseConfigured();
  const editable = live && can('review.edit');
  // AUTO SAVE IS A SETTING FOR THE MODULE, not for a record — and there are two
  // of them: this reviewer's, and the one an administrator applied to everyone.
  // The LATER decision wins (see effectiveAutoSave), so "apply for everyone"
  // genuinely reaches everyone and a reviewer who changes it afterwards keeps
  // their change.
  const [mine, setMine] = useState(() => readMyAutoSave());
  const [org, setOrg] = useState<{ on: boolean; at: number } | null>(null);
  const [applying, setApplying] = useState(false);
  // AUTO SAVE IS NON-AUDITABLE (NAR-028, the user 2026-11-26: "Auto Save in
  // Daily Complaint Review Register is also a Non Auditable Requirement, Hide
  // it in Audit Mode"): while Audit Mode is on the switch is not shown and a
  // review is written only by Save review -- a hidden switch that went on
  // saving would write answers with nothing on screen saying so. Each
  // person's choice is kept and comes back when Audit Mode is switched off.
  const auditOnForSave = useAuditMode().on;
  const autoSave = effectiveAutoSave(mine, org) && !auditOnForSave;

  useEffect(() => {
    if (!live) return;
    let alive = true;
    void getDccrAutoSaveDefault()
      .then((d) => { if (alive) setOrg(d); })
      // No default set, or it could not be read: this reviewer's own choice
      // stands, which is what it did before there was an org setting at all.
      .catch(() => { /* leave org null */ });
    return () => { alive = false; };
  }, [live]);

  const chooseAutoSave = (on: boolean) => { writeMyAutoSave(on); setMine(readMyAutoSave()); };

  const applyAutoSaveToEveryone = async () => {
    setApplying(true);
    const res = await setDccrAutoSaveDefault(autoSave);
    setApplying(false);
    if (!res.ok) { setMsg({ tone: 'error', text: res.error ?? 'Could not apply it for everyone.' }); return; }
    logAudit({ action: 'dccr.autosave.default', target: autoSave ? 'on' : 'off', meta: { on: autoSave } });
    setOrg(await getDccrAutoSaveDefault().catch(() => null));
    setMsg({
      tone: 'ok',
      text: `Auto save is now ${autoSave ? 'ON' : 'OFF'} for everyone. Anyone who changes it for themselves after this keeps their own choice.`,
    });
  };

  const [tab, setTab] = useState<Tab>('register');
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // The counters could not be read. Kept apart from the numbers themselves so
  // the screen can say so rather than showing a figure it does not stand behind.
  const [countErr, setCountErr] = useState(false);
  const [counted, setCounted] = useState(false);
  const [counts, setCounts] = useState<{ total: number; byStatus: Record<string, number>; effects: number; solvedPending: number }>(
    { total: 0, byStatus: {}, effects: 0, solvedPending: 0 },
  );
  const [lastSync, setLastSync] = useState('');
  // True when the database predates the report context (0047/0048).
  const [stale, setStale] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(
    live ? null : { tone: 'info', text: 'Connect the database in Settings to run the daily review.' },
  );


  // ---- filters -------------------------------------------------------------
  // Every one of these is applied by the DATABASE, and the register is read a
  // page at a time — the whole register is far too much to pull down at once.
  // IT OPENS ON THE WHOLE OF THIS YEAR. It is a daily review, but the register
  // it keeps is the year's — and the next year starts fresh. Opening on the
  // last 30 days made a register holding 3,850 calls show 425, which reads as
  // an upload that failed rather than a filter that is doing its job.
  const [from, setFrom] = useState(yearStartISO());
  const [to, setTo] = useState('');
  const [status, setStatus] = useState('');       // the PAPERWORK: Review 1/2/3
  // ARRIVING FROM MY WORKLOAD with the review stage that was clicked.
  useArrivingFilter<string>('status', setStatus);
  const [callState, setCallState] = useState('');  // the CALL: Unattended / Solved / …
  const [product, setProduct] = useState('');
  const [engineer, setEngineer] = useState('');
  const [effectOnly, setEffectOnly] = useState(false);
  // ...and with Any Potential Effect, so that card opens the calls it counts (D-022).
  useArrivingFilter<boolean>('effectOnly', (v) => setEffectOnly(!!v));
  const [search, setSearch] = useState('');
  // What the loaded page set was actually read with, so Load more keeps asking
  // for the same thing while the boxes are being typed in.
  const [applied, setApplied] = useState<ReviewFilter>({ from: yearStartISO() });

  // The pick-lists. Read once from the whole register (the summary view, which
  // has no per-call lookups) rather than from whatever page is loaded — a
  // product only used last year must still be selectable.
  const [products, setProducts] = useState<string[]>([]);
  const [engineers, setEngineers] = useState<string[]>([]);

  // The call whose review is open.
  const [open, setOpen] = useState<ReviewRow | null>(null);

  // ---- the Review Desk -----------------------------------------------------
  // Three panes: the calls, grouped; the reviews; what happened on the call.
  // The widths are ADJUSTABLE and remembered, because how much room the visit
  // details need depends on the reviewer and on the day's calls, and a layout
  // somebody has to re-drag every morning is one they stop using.
  const [deskUcn, setDeskUcn] = useState<string>('');
  // Shut by default, same rule as the registers: the set is what has been
  // OPENED, so a stage or a call status that only appears after Load more
  // arrives shut like the rest.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [widths, setWidths] = useState<[number, number]>(() => {
    try {
      const raw = localStorage.getItem('rithi.dccr.desk.widths');
      const v = raw ? JSON.parse(raw) : null;
      return Array.isArray(v) && v.length === 2 ? [Number(v[0]), Number(v[1])] as [number, number] : [26, 38];
    } catch { return [26, 38]; }
  });
  const setWidthsSaved = (w: [number, number]) => {
    setWidths(w);
    try { localStorage.setItem('rithi.dccr.desk.widths', JSON.stringify(w)); } catch { /* a layout is not worth an error */ }
  };
  // Dragging a splitter. Percentages rather than pixels so the panes keep
  // their proportions when the window changes.
  const drag = (which: 0 | 1) => (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const host = (e.currentTarget.parentElement as HTMLElement | null);
    if (!host) return;
    const move = (ev: PointerEvent) => {
      const r = host.getBoundingClientRect();
      const pct = ((ev.clientX - r.left) / Math.max(1, r.width)) * 100;
      // Floors, so a pane can be made small but never dragged out of existence.
      if (which === 0) setWidths(([, b]) => [Math.min(Math.max(pct, 14), 60), b]);
      else setWidths(([a]) => [a, Math.min(Math.max(pct - a, 18), 70)]);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setWidths((w) => { setWidthsSaved(w); return w; });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // GROUP 1 REVIEW STAGE, GROUP 2 CALL STATUS — the user's order. Built from
  // the rows LOADED, so every count here is a lower bound while more is
  // waiting and carries the "+"; the exact per-stage totals are the cards
  // above, which come from a full walk of the register.
  const deskGroups = useMemo(() => {
    const tree = new Map<string, Map<string, ReviewRow[]>>();
    // No client-side narrowing: the READ is already scoped to the tab's stage,
    // so filtering again here would only hide rows the query meant to return.
    rows.forEach((r) => {
      const g1 = String(r.review_status ?? '— no review status —');
      const g2 = String(r.open_state ?? r.last_status ?? '— no call status —');
      if (!tree.has(g1)) tree.set(g1, new Map());
      const inner = tree.get(g1)!;
      if (!inner.has(g2)) inner.set(g2, []);
      inner.get(g2)!.push(r);
    });
    return [...tree.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);

  const deskShown = useMemo(
    () => deskGroups.reduce((n, [, byState]) => n + [...byState.values()].reduce((a, b) => a + b.length, 0), 0),
    [deskGroups],
  );

  const deskRow = useMemo(() => rows.find((r) => r.ucn === deskUcn) ?? null, [rows, deskUcn]);

  // THE WORKLIST TABS SCOPE THE QUERY, not just the list on screen. They used
  // to filter the loaded page in the browser: the register reads 500 rows of
  // everything, of which 85 happened to be Review 2 Pending, so a tab saying
  // 175 showed 85 and Load more was the only way to the rest. The stage now
  // goes into the READ, so one page covers the whole worklist and 175 means
  // 175.
  const deskStage = tab === 'r2' ? 'Review 2 Pending' : tab === 'r3' ? 'Review 3 Pending' : '';
  // "To be Reviewed" is TWO stages and a call state, so it cannot ride on
  // `status` the way the single-stage tabs do. It also OVERRIDES the Call State
  // box while it is open: a tab that says Solved and then shows unsolved calls
  // because a filter was left set is worse than no tab.
  const todo = tab === 'todo';
  const filter = useMemo<ReviewFilter>(() => ({
    from: from || undefined, to: to || undefined,
    status: deskStage || (todo ? undefined : status) || undefined,
    statuses: todo ? ['Review 2 Pending', 'Review 3 Pending'] : undefined,
    callState: todo ? 'Solved' : (callState || undefined),
    product: product || undefined, engineer: engineer || undefined,
    effectOnly: effectOnly || undefined, q: search.trim() || undefined,
  }), [from, to, status, deskStage, todo, callState, product, engineer, effectOnly, search]);

  // THE COUNTERS ARE NOT SCOPED BY THE TAB. They already drop `status` for the
  // reason given in `load()` — a counter narrowed by the thing it counts can
  // only report itself — and the same has to hold for the two constraints this
  // tab adds, or opening it would silently rewrite every other tab's number to
  // its own Solved-only view.
  const countFilter = useMemo<ReviewFilter>(() => ({
    from: from || undefined, to: to || undefined,
    callState: callState || undefined,
    product: product || undefined, engineer: engineer || undefined,
    effectOnly: effectOnly || undefined, q: search.trim() || undefined,
  }), [from, to, callState, product, engineer, effectOnly, search]);

  // The count filter reaches `load()` through a ref rather than a second
  // argument: `load` is called from four places and threading a second filter
  // through all of them is how one of them ends up passing the wrong one.
  const countFilterRef = useRef<ReviewFilter>(countFilter);
  countFilterRef.current = countFilter;

  // WHICH TABS LOAD IN FULL — and it rides the SAME ref, for the same reason
  // written directly above. `load` is called from six places (the filter
  // effect, Refresh, the 0124 sweep, and three save paths); as a PARAMETER this
  // was wrong at five of them, so saving one review on the desk collapsed it
  // back to the first 500 rows. A tab cannot get it wrong if it never passes it.
  //
  // `desk` and `register` produce the SAME `filter` — neither adds a stage —
  // so switching between them does not re-run the effect on `filter` alone;
  // `deep` is in its dependencies so the desk does not inherit the register's
  // one page and show it as the whole worklist.
  const deep = tab === 'desk' || tab === 'todo' || tab === 'r2' || tab === 'r3';
  const deepRef = useRef<boolean>(deep);
  deepRef.current = deep;

  // ONLY THE LATEST LOAD MAY WRITE (finding 10). A desk load is a loop of up to
  // twenty requests, and switching tab while one runs started a second loop
  // beside it: whichever finished LAST owned the screen, so Review 2's calls
  // could sit under the Review 3 tab with its header and count around them.
  // Every load takes a number; one that is no longer the newest stops at its
  // next await and writes nothing — rows, filter, count or message.
  const loadSeq = useRef(0);

  const load = async (f: ReviewFilter) => {
    const deep = deepRef.current;
    if (!live) return;
    const seq = ++loadSeq.current;
    const current = () => seq === loadSeq.current;
    setBusy(true);
    try {
      const page = (await readSliced((l, o) => listCallReviews(f, o, l), 0, PAGE)) as ReviewRow[];
      if (!current()) return;
      // A WORKLIST IS LOADED WHOLE; the Review Register keeps its Load more,
      // which is an explicit choice on a 4,000-row register rather than a
      // truncation. `all` starts as the first page either way, so the register
      // path is exactly what it was.
      let all = page;
      if (deep && page.length === PAGE) {
        // SHOWN AS IT ARRIVES. Reported as "500+ of 0": loading 4,000 calls is
        // eight round trips, and setting the rows only at the END left the
        // PREVIOUS tab's 500 on screen with its "+" and its stale total for
        // the whole of it — numbers that were about to change, with nothing
        // saying so. Painting each page keeps the figure honest while it grows.
        setRows(all);
        while (all.length < MAX_DESK) {
          const next = (await readSliced((l, o) => listCallReviews(f, o, l), all.length, PAGE)) as ReviewRow[];
          if (!current()) return;
          all = all.concat(next);
          setRows(all);
          if (next.length < PAGE) break;
        }
      }
      setRows(all);
      // Exhausted means exhausted: no "+", because the count is now exact.
      // Stopped at the ceiling still means more, and says so.
      setMore(deep ? all.length >= MAX_DESK : page.length === PAGE);
      setApplied(f);
      setLastSync(new Date().toISOString());
      // A register from before 0047/0048 has no report columns at all. Left
      // alone that reads as "no visit reported yet" on every call, which is
      // indistinguishable from a call nobody has attended — so say what it is.
      const stale = all.length > 0 && all[0].visit_details === undefined;
      setStale(stale);
      setMsg(stale
        ? { tone: 'info', text: 'The visits, spares consumed, software version and product age are not in this database yet — run supabase/apply/daily_review.sql, then refresh.' }
        : null);
      // The stage counters cover the WHOLE filtered set, not the page shown —
      // and NOT scoped by review status, whichever tab is open or whatever the
      // Review Status box says. A counter narrowed by the very thing it counts
      // can only ever report itself: every other stage would read 0, and the
      // Review 2 tab would hide the number on the Review 3 tab. Same rule the
      // facet chips follow — a count shows what choosing it would give you.
      // A FAILED COUNT MUST NOT KEEP THE LAST GOOD ANSWER. It used to swallow
      // the error and leave `counts` as it was, so the header could read
      // "showing 99 of 76" — the rows from this filter against a total from a
      // previous one — or a row of zeros that reads as "no calls". A number
      // nobody can tell is stale is worse than an admission.
      setCountErr(false);
      // NOT COUNTED YET IS NOT ZERO. The count walks every page of the
      // register, so it lands well after the rows do — and "of 0" beside 500
      // loaded rows is a number nobody can tell is unfinished, which is the
      // fault this file already records for a stale total.
      setCounted(false);
      // Call Status is passed as the TOTALS' state, not as a query filter, so
      // the "To be Reviewed" count (always Solved) survives a box left on
      // another state. countCallReviews explains why.
      void countCallReviews(
        { ...countFilterRef.current, status: undefined, statuses: undefined, callState: undefined },
        countFilterRef.current.callState ?? '')
        .then((c) => { if (!current()) return; setCounts(c); setCountErr(false); setCounted(true); })
        .catch(() => { if (!current()) return; setCounts({ total: 0, byStatus: {}, effects: 0, solvedPending: 0 }); setCountErr(true); setCounted(true); });
    } catch (e) {
      if (current()) setMsg({ tone: 'error', text: `Could not read the review register: ${e instanceof Error ? e.message : String(e)}` });
    } finally { if (current()) setBusy(false); }
  };

  const loadMore = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    // A page asked for under one load is not appended to the next one's rows.
    const seq = loadSeq.current;
    try {
      // Each Load more doubles what is loaded (nextLoad, 2026-11-28).
      const step = nextLoad(rows.length);
      const next = (await readSliced((l, o) => listCallReviews(applied, o, l), rows.length, step)) as ReviewRow[];
      if (seq !== loadSeq.current) return;
      setRows((r) => [...r, ...next]);
      setMore(next.length === step);
    } catch (e) {
      setMsg({ tone: 'error', text: `Could not read the next page: ${e instanceof Error ? e.message : String(e)}` });
    } finally { setLoadingMore(false); }
  };

  // Re-read when a filter changes. The free-text box is debounced so a query
  // is not fired on every keystroke.
  useEffect(() => {
    if (!live) return;
    const t = setTimeout(() => { void load(filter); }, search ? 400 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, filter, deep]);

  // REVIEW 2 ANSWERS ITSELF THE MORNING AFTER (0124). A call logged today stays
  // pending all day; from 9:15 the next morning its Review 2 is answered No.
  //
  // A scheduled job does this at 9:15, and this does it again when the register
  // opens — the same function, which is idempotent and refuses to mark anything
  // before 9:15, so the rule holds on a project where pg_cron was never enabled.
  // Once per mount, not per filter change: it is a sweep of the whole register,
  // and re-running it on every keystroke of the search box would be absurd.
  //
  // IT SAYS WHAT IT DID. Rows quietly changing state between one visit and the
  // next is exactly how an automatic answer stops being trusted; the ones it
  // deliberately LEFT are the number that matters, because those are the ones
  // still waiting for a person.
  // THE SWITCH ITSELF, and who set it. Shown to everybody — a reader of the
  // register needs to know whether a NO in somebody's name was theirs to give
  // or the auto review's — and changeable only with review.auto.
  // NON-AUDITABLE (NAR-013; the user, 2026-10-27: "URS-080 is a Non Auditable
  // REquirement"; asked: "Hide on screen only"): while Audit Mode is on the
  // switch, its state and the message of what it answered are not shown. The
  // morning sweep goes on as switched -- only the screen changes.
  const auditOn = useAuditMode().on;
  const auditOnRef = useRef(auditOn);
  auditOnRef.current = auditOn;
  const [auto, setAuto] = useState<AutoReviewState | null>(null);
  const [autoBusy, setAutoBusy] = useState(false);
  useEffect(() => {
    if (!live) return;
    void getAutoReview().then(setAuto).catch(() => setAuto(null));
  }, [live]);
  const flipAuto = async () => {
    if (!auto) return;
    const on = !auto.enabled;
    if (!confirm(on
      ? 'Switch auto review ON?\n\nEvery morning, Review 2 will be answered No for calls logged before that day that failed outside their first year — and each of those answers will be recorded IN YOUR NAME. Calls inside the first year, or with no age on record, are always left for a person.'
      : 'Switch auto review OFF?\n\nReview 2 will then be answered only by a person.')) return;
    setAutoBusy(true);
    try {
      setAuto(await setAutoReview(on));
      setMsg({ tone: 'ok', text: on ? 'Auto review is on, in your name.' : 'Auto review is off.' });
    } catch (e) {
      setMsg({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally { setAutoBusy(false); }
  };

  const autoRan = useRef(false);
  useEffect(() => {
    if (!live || autoRan.current) return;
    autoRan.current = true;
    void autoAnswerReview2()
      .then((res) => {
        if (!res.ran || res.marked === 0) return;
        if (auditOnRef.current) { void load(filter); return; }
        const held = res.heldFirstYear + res.heldUnknownAge;
        setMsg({ tone: 'info', text:
          `Review 2 answered No automatically for ${res.marked} call${res.marked === 1 ? '' : 's'} logged before today`
          + (held > 0
              ? `. ${held} still need${held === 1 ? 's' : ''} you: ${res.heldFirstYear} failed inside the first year, ${res.heldUnknownAge} have no age on record.`
              : '.') });
        void load(filter);
      })
      // A role that cannot complete the review cannot trigger the sweep either,
      // and has no business being told about it.
      .catch(() => { /* not permitted, or 0124 not applied yet */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  useEffect(() => {
    if (!live) return;
    void reviewPickLists()
      .then((p) => { setProducts(p.products); setEngineers(p.engineers); })
      .catch(() => { /* the boxes stay empty; the register still reads */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const statusCount = (s: string) => counts.byStatus[s] ?? 0;
  // WHAT IS IN VIEW. The counters are deliberately not scoped by review status
  // (so every tab keeps its own number), which means `counts.total` is the
  // whole register — right for the Review Register tab, wrong the moment a
  // stage is chosen. This is the number for the stage actually being looked at.
  //
  // "TO BE REVIEWED" HAS ITS OWN COUNT. That tab lists Solved calls at Review 2
  // or 3 Pending, but it fell through to `counts.total`, so its "of N" disagreed
  // with its own badge. `solvedPending` is exactly the tab's list, and it
  // ignores the Call Status box the way the tab does (countCallReviews'
  // `totalsState`). `deskStage` is never set on this tab -- it comes only from
  // the R2 and R3 tabs.
  const inView = todo
    ? counts.solvedPending
    : (deskStage || status) ? statusCount(deskStage || status) : counts.total;

  // ---- Review 2 in bulk (0119) --------------------------------------------
  // Tick the routine ones and answer them together. A call that failed inside
  // its first year is NOT tickable — that is the whole rule — and the reason
  // is on the row rather than the row being hidden, so "why can I not select
  // this one?" is answered where it is asked.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirmBulk, setConfirmBulk] = useState<string[] | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const eligible = useMemo(() => rows.filter((r) => bulkReview2Block(r) === ''), [rows]);
  const blockedCount = rows.length - eligible.length;
  const eligibleSet = useMemo(() => new Set(eligible.map((r) => r.ucn)), [eligible]);

  // HIDDEN IN AUDIT MODE (0524; the user, 2026-12-03: "Give me an option to
  // hide Certain Records in DCCR.. These should not show in Audit Mode, The
  // Bulk Select and Hide Selected option in DCCR and Hide this Feature and the
  // Selected records during Audit Mode ON"). Ticked calls are marked; while
  // Audit Mode is on the DATABASE leaves them out of every DCCR view (register,
  // counts, export), and this option -- the marks, the buttons, the filter --
  // is not shown at all. Marking is refused by the database during an audit.
  const mayAuditHide = live && !auditOn && can('review.audit_hide');
  const [auditHidden, setAuditHidden] = useState<Set<string>>(new Set());
  const [onlyHidden, setOnlyHidden] = useState(false);
  const [hideBusy, setHideBusy] = useState(false);
  useEffect(() => {
    if (!mayAuditHide) { setAuditHidden(new Set()); setOnlyHidden(false); return; }
    listDccrAuditHidden().then((u) => setAuditHidden(new Set(u))).catch(() => setAuditHidden(new Set()));
  }, [mayAuditHide]);
  const shownRows = useMemo(
    () => (mayAuditHide && onlyHidden ? rows.filter((r) => auditHidden.has(r.ucn)) : rows),
    [rows, mayAuditHide, onlyHidden, auditHidden]);
  const markAuditHidden = async (ids: string[], hidden: boolean) => {
    if (!ids.length || hideBusy) return;
    if (hidden && !confirm(`Hide ${ids.length} call${ids.length === 1 ? '' : 's'} while Audit Mode is on?\n\nThey stay in the register as they are; while Audit Mode is on they are left out of the DCCR — the register, its counts and its export — and come back when it is turned off.`)) return;
    setHideBusy(true);
    const res = await setDccrAuditHidden(ids, hidden);
    logAudit({ action: hidden ? 'dccr.audit_hide' : 'dccr.audit_unhide', target: `${ids.length} calls`,
      status: res.ok ? 'ok' : 'error', error: res.error, meta: { selected: ids.length, changed: res.changed ?? 0 } });
    setHideBusy(false);
    if (!res.ok) { setMsg({ tone: 'error', text: res.error ?? 'Not saved.' }); return; }
    setAuditHidden((prev) => {
      const next = new Set(prev);
      ids.forEach((u) => (hidden ? next.add(u) : next.delete(u)));
      return next;
    });
    setMsg({ tone: 'ok', text: hidden
      ? `${res.changed ?? 0} call${res.changed === 1 ? '' : 's'} will be hidden while Audit Mode is on${(res.changed ?? 0) < ids.length ? ` (${ids.length - (res.changed ?? 0)} already were)` : ''}.`
      : `${res.changed ?? 0} call${res.changed === 1 ? '' : 's'} will show in Audit Mode again.` });
    setPicked(new Set());
  };

  const runBulkReview2 = async () => {
    if (!confirmBulk?.length) return;
    setBulkBusy(true);
    const t0 = performance.now();
    const res = await bulkSetReview2(confirmBulk, 'NO', 'NO', 'NO', user?.fullName || user?.email || '');
    logAudit({
      action: 'dccr.review.bulk', target: `${confirmBulk.length} calls`,
      status: res.ok ? 'ok' : 'error', error: res.ok ? undefined : res.error,
      duration_ms: Math.round(performance.now() - t0),
      meta: { selected: confirmBulk.length, updated: res.updated ?? 0, skipped: res.skipped ?? 0 },
    });
    setBulkBusy(false);
    if (!res.ok) { setMsg({ tone: 'error', text: res.error ?? 'Could not set Review 2.' }); return; }
    const skipped = res.skipped ?? 0;
    setMsg({
      tone: skipped ? 'info' : 'ok',
      text: `Review 2 answered NO on ${res.updated ?? 0} call${res.updated === 1 ? '' : 's'}`
        + (skipped ? ` — ${skipped} skipped (${res.reason}).` : '.'),
    });
    setConfirmBulk(null); setPicked(new Set());
    void load(applied);
  };


  // Export covers the WHOLE filtered set, not the pages that happen to be on
  // screen — so it is read here rather than taken from `rows`.
  const [exporting, setExporting] = useState(false);
  // What the export will WRITE (D-130): it reads with the register's filter,
  // Review Status included, while counts.total is across every status -- so
  // the button counted calls the file would not carry.
  const exportCount = applied.status ? (counts.byStatus[applied.status] ?? 0) : counts.total;
  const exportRows = async () => {
    if (exporting) return;
    setExporting(true);
    setMsg({ tone: 'info', text: `Reading ${exportCount.toLocaleString()} calls for the export…` });
    try {
      const all: ReviewRow[] = [];
      for (let off = 0; ; off += PAGE) {
        const page = (await readSliced((l, o) => listCallReviews(applied, o, l), off, PAGE)) as ReviewRow[];
        all.push(...page);
        if (page.length < PAGE) break;
        setMsg({ tone: 'info', text: `Read ${all.length.toLocaleString()} of ${exportCount.toLocaleString()}…` });
      }
      const out = all.map((r, i) => toExportRow(r, i));
      // THE UPLOADED TEMPLATE, when there is one (the user, 2026-12-02: "if I
      // upload the Template, I should get the output in that format"): the
      // newest DCCR template on Admin Config is filled. Without one, the CSV
      // as before -- and the message says which.
      const res = await exportThroughTemplate({
        report: TEMPLATE_REPORT.dccr, fields: DCCR_FIELDS, rows: out,
        name: 'R-SER-35 Daily Complaint Review Register',
        // Every page was read into `all` above before this line runs.
        fallback: () => csvExport(`dccr-${todayLocal()}.csv`, DCCR_EXPORT_COLUMNS, out, COMPLETE),
      });
      setMsg({ tone: 'ok', text: `Exported ${all.length.toLocaleString()} calls. ${res.used === 'template' ? res.note : `${res.note} (CSV.)`}` });
      logAudit({ action: 'dccr.export', target: `${all.length} calls`, meta: { rows: all.length, format: res.used } });
    } catch (e) {
      setMsg({ tone: 'error', text: `Could not export: ${e instanceof Error ? e.message : String(e)}` });
    } finally { setExporting(false); }
  };

  // THE R/SER/35 VIEW (the user, 2026-12-02: the template's look on screen
  // too). The template's 51 columns in its order and with its headings, each
  // cell the export's own value, Sl. NO counting the rows as loaded. The
  // working view is one click away; the choice and each view's column layout
  // are remembered separately.
  const [r35, setR35] = useState<boolean>(() => {
    try { return localStorage.getItem('rithi.dccr.r35view') === '1'; } catch { return false; }
  });
  const pickR35 = (on: boolean) => {
    setR35(on);
    try { localStorage.setItem('rithi.dccr.r35view', on ? '1' : '0'); } catch { /* a convenience only */ }
  };
  const r35Rows = useMemo(() => (r35 ? new Map(rows.map((r, i) => [r.ucn, toExportRow(r, i)])) : new Map()), [r35, rows]);
  const r35Columns: Column<ReviewRow>[] = useMemo(() => {
    const head = new Map(DCCR_EXPORT_COLUMNS.map((c) => [c.key, c.header]));
    return DCCR_R35_KEYS.map((k): Column<ReviewRow> => {
      const val = (r: ReviewRow) => r35Rows.get(r.ucn)?.[k];
      const long = ['complaint_reported', 'visit_details', 'spares_consumed', 'service_observation', 'action_taken', 'party_name'].includes(k);
      return {
        key: k === 'review_status' ? 'review_status' : `r35_${k}`,
        header: head.get(k) ?? k,
        width: k === 'sl_no' ? 60 : long ? 220 : 130,
        wrap: long,
        accessor: DCCR_R35_DATE_SOURCE[k]
          ? (r) => String(r[DCCR_R35_DATE_SOURCE[k]] ?? '')
          : (r) => { const v = val(r); return typeof v === 'number' ? v : String(v ?? ''); },
        render: k === 'ucn'
          ? (r) => <Ucn ucn={r.ucn} state={callStatusText(r.open_state, r.last_status)} />
          : (r) => <>{String(val(r) ?? '')}</>,
      };
    });
  }, [r35Rows]);

  const columns: Column<ReviewRow>[] = [
    { key: 'review_status', header: 'Review Status', width: 150, wrap: false, render: (r) => statusBadge(r.review_status, REVIEW_STATUS_TONES) },
    { key: 'ucn', header: 'UC Number', width: 130, wrap: false, render: (r) => (
      <>
        <Ucn ucn={r.ucn} state={callStatusText(r.open_state, r.last_status)} />
        {mayAuditHide && auditHidden.has(r.ucn) && (
          <span title="Hidden while Audit Mode is on" style={{ marginLeft: 4 }}>🙈</span>
        )}
      </>
    ) },
    { key: 'call_number', header: 'Call Number', width: 130, wrap: false },
    { key: 'reg_date', header: 'Call Date', width: 105, wrap: false, render: (r) => fmtLongDate(r.reg_date) },
    { key: 'party_name', header: 'Customer', width: 200 },
    { key: 'product_name', header: 'Product', width: 130 },
    { key: 'serial', header: 'Serial', width: 100, wrap: false },
    { key: 'allocated_to', header: 'Engineer', width: 140 },
    { key: 'complaint_reported', header: 'Nature of Complaint', width: 220 },
    {
      key: 'open_state', header: 'Call Status', width: 130, wrap: false,
      render: (r) => (r.open_state || r.last_status || r.status || <span className="muted">—</span>),
    },
    { key: 'visit_details', header: 'Visit Details', width: 260 },
    { key: 'spares_consumed', header: 'Spares Consumed', width: 220 },
    { key: 'sw_version', header: 'SW Version', width: 100, wrap: false },
    {
      key: 'age_group', header: 'Age of Product', width: 130, wrap: false,
      accessor: (r) => r.age_days ?? -1,
      render: (r) => (r.age_days == null
        ? <span className="muted">—</span>
        : <span title={`${r.age_days.toLocaleString()} days from warranty start`}>{r.age_group}</span>),
    },
    {
      key: 'any_potential_effect', header: 'Any Potential Effect', width: 140, wrap: false,
      render: (r) => (r.any_potential_effect
        ? <span className={`badge badge-${r.any_potential_effect === 'YES' ? 'danger' : 'success'}`}>{r.any_potential_effect}</span>
        : <span className="muted">—</span>),
    },
    { key: 'action_taken', header: 'Action Taken', width: 140 },
    { key: 'complaint_grouping', header: 'Complaint Grouping', width: 170 },
    { key: 'root_cause_keyword', header: 'Root Cause Key Word', width: 170 },
    { key: 'spare_category', header: 'Spare / Consumable / Correction / Calibration', width: 150 },
    { key: 'review1_at', header: 'Date of Review 1', width: 120, wrap: false, render: (r) => fmtLongDate(r.review1_at) },
    { key: 'review2_at', header: 'Date of Review 2', width: 120, wrap: false, render: (r) => fmtLongDate(r.review2_at) },
    { key: 'review3_at', header: 'Date of Review 3', width: 120, wrap: false, render: (r) => fmtLongDate(r.review3_at) },
    {
      key: '_review', header: '', width: 110, sortable: false, wrap: false,
      render: (r) => (
        <button className="btn btn-sm" onClick={(e) => { e.stopPropagation(); setOpen(r); }}>
          {r.review_status === 'Review Completed' ? 'View' : 'Review'}
        </button>
      ),
    },
  ];


  return (
    <div>
      <PageHeader
        onRefresh={() => void load(filter)}
        refreshing={busy || !live}
        syncedAt={lastSync}
        title="Daily Complaint Review Register (R/SER/35)"
        subtitle="DCCR — every field call through Review 1, 2 and 3"
        icon="🩺"
        // The count is EXACT — countCallReviews walks every page of the summary
        // view — so no "+", even though only the first page of rows is on
        // screen. `moreAvailable` is what puts Load more beside it.
        count={tab === 'register' ? inView : undefined}
        moreAvailable={tab === 'register' && more}
        onLoadMore={tab === 'register' ? () => void loadMore() : undefined}
        loadingMore={loadingMore}
        status={tab === 'register' ? (
          <>
            <span className={`conn-dot ${live ? 'conn-on' : 'conn-off'}`}>
              {live ? 'Database connected' : 'Not connected'}
            </span>
            {/* Rows ON SCREEN against the whole filtered set — the one number
                here that IS partial, so it carries the "+". */}
            <span className="conn-dot conn-off">
              showing {rows.length.toLocaleString()}{more ? '+' : ''}
              {countErr ? ' — total could not be counted'
                : counted ? ` of ${inView.toLocaleString()}` : ' — still counting'}
            </span>
          </>
        ) : undefined}
        actions={
          <>
            {auto && !auditOn && (
              <span className="conn-dot conn-off" title={auto.at ? `Changed ${formatDayTime(auto.at)}` : undefined}>
                Auto review: <b>{auto.enabled ? 'On' : 'Off'}</b>
                {auto.byName ? ` — ${auto.enabled ? 'answers in the name of' : 'switched off by'} ${auto.byName}` : ''}
              </span>
            )}
            {auto && !auditOn && can('review.auto') && (
              <button className="btn btn-sm" disabled={autoBusy} onClick={() => void flipAuto()}>
                {auto.enabled ? 'Switch auto review off' : 'Switch auto review on'}
              </button>
            )}
            {/* AUTO SAVE IS A MODULE SETTING, so it lives here — beside the
                register's own controls — and not on each review, where a tick
                box repeated per record invited the reading that it applied to
                that one call. It shows wherever reviews are actually edited. */}
            {editable && !auditOnForSave && (tab === 'desk' || tab === 'todo' || tab === 'r2' || tab === 'r3' || tab === 'register') && (
              <label className="row dccr-autosave" title="Answers are written as you choose them, on every review you open. Completing a stage still needs Save review.">
                <input
                  type="checkbox"
                  checked={autoSave}
                  onChange={(e) => chooseAutoSave(e.target.checked)}
                />
                <span>Auto save</span>
              </label>
            )}
            {tab === 'register' && (
              <button className="btn btn-primary btn-sm" onClick={() => void exportRows()} disabled={exporting || !counts.total}>{exporting ? 'Exporting…' : '⭳ Export DCCR'}</button>
            )}
          </>
        }
      />

      {msg && (
        <div className={`sheet-banner sheet-banner-${msg.tone}`}>
          <span>{msg.text}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setMsg(null)}>✕</button>
        </div>
      )}

      <div className="dccr-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            className={`dccr-tab${tab === t.key ? ' is-active' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.icon} {t.label}
            {t.key === 'register' && counts.total > 0 && <span className="dccr-tab-count">{counts.total.toLocaleString()}</span>}
            {/* EXACT: countCallReviews walks every page of the summary view, so
                these take no "+" even while only the first page is on screen. */}
            {t.key === 'todo' && counts.solvedPending > 0 && <span className="dccr-tab-count">{counts.solvedPending.toLocaleString()}</span>}
            {t.key === 'r2' && statusCount('Review 2 Pending') > 0 && <span className="dccr-tab-count">{statusCount('Review 2 Pending').toLocaleString()}</span>}
            {t.key === 'r3' && statusCount('Review 3 Pending') > 0 && <span className="dccr-tab-count">{statusCount('Review 3 Pending').toLocaleString()}</span>}
          </button>
        ))}
      </div>

      {/* ================= REVIEW DESK — three adjustable panes ============
          The setup the user asked for, and the shape the DCCR is actually
          worked in: the calls on the left (grouped by review stage, then call
          status), the questions in the middle, and what happened on the call
          on the right — so the answer and the evidence for it are on screen at
          the same time. The splitters between them are draggable and the
          widths are remembered.                                             */}
      {/* REVIEW 2 PENDING and REVIEW 3 PENDING are the DESK, narrowed to one
          stage — the two worklists somebody actually sits down to clear, which
          is why they are tabs rather than a filter to set each morning. Same
          panes, same rules, same save; only the left-hand list is scoped, so
          they cannot drift from the desk. */}
      {(tab === 'desk' || tab === 'todo' || tab === 'r2' || tab === 'r3') && (
        <div className="dccr-desk" style={{ gridTemplateColumns: `${widths[0]}% 6px ${widths[1]}% 6px 1fr` }}>
          {/* ---- 1. the calls, grouped --------------------------------- */}
          <div className="dccr-pane dccr-pane-list">
            <div className="dccr-pane-head">
              <b>Calls</b>
              {/* LOADED (a lower bound, so "+") against the EXACT total for
                  whatever this tab is scoped to. */}
              <span className="muted">
                {deskShown.toLocaleString()}{more || busy ? '+' : ''}
                {countErr ? ' — total could not be counted'
                  : counted ? ` of ${inView.toLocaleString()}` : ' — still counting'}
              </span>
              {more && (
                <button className="btn btn-sm btn-ghost" onClick={() => void loadMore()} disabled={loadingMore}>
                  {loadingMore ? '…' : 'Load more'}
                </button>
              )}
            </div>
            {/* The list is grouped and opens closed, so the same pair the
                registers have. Expand all opens BOTH levels — stage and call
                status — or it would still be a click per stage. */}
            {deskGroups.length > 0 && (
              <div className="dccr-pane-head dccr-pane-subhead">
                <button className="btn btn-sm" title="Open every group"
                  onClick={() => setExpanded(new Set(deskGroups.flatMap(([stage, byState]) =>
                    [`g1:${stage}`, ...[...byState.keys()].map((st) => `g2:${stage}:${st}`)])))}>
                  ⌄ Expand all
                </button>
                <button className="btn btn-sm" title="Close every group"
                  onClick={() => setExpanded(new Set())}>⌃ Collapse all</button>
                {/* THE BULK BUTTON BELONGS WHERE THE WORK IS. It shipped on the
                    the register tab only, and the first question asked was
                    "where is it?" — from somebody standing on the Review 2
                    Pending tab, which is the list they were clearing. Same
                    confirmation, same function, same first-year rule; on this
                    tab the loaded calls are already only the ones pending. */}
                {editable && eligible.length > 0 && (
                  <button
                    className="btn btn-sm btn-primary"
                    style={{ marginLeft: 'auto' }}
                    title="Answer Review 2 as NO on every loaded call that may be answered in bulk"
                    onClick={() => setConfirmBulk(eligible.map((r) => r.ucn))}
                  >
                    Mark {eligible.length} as NO
                  </button>
                )}
              </div>
            )}
            {editable && blockedCount > 0 && (
              <div className="dccr-pane-note">
                {blockedCount} of the loaded calls must be reviewed one by one — under a year old,
                age unknown, or already answered.
              </div>
            )}
            {deskGroups.length === 0 && <div className="muted" style={{ padding: 12 }}>No calls match these filters.</div>}
            {deskGroups.map(([stage, byState]) => {
              const n = [...byState.values()].reduce((a, b) => a + b.length, 0);
              const key = `g1:${stage}`;
              const shut = !expanded.has(key);
              return (
                <div className="dccr-grp" key={stage}>
                  <button className="dccr-grp-head" onClick={() => setExpanded((c) => {
                    const next = new Set(c); if (next.has(key)) next.delete(key); else next.add(key); return next;
                  })}>
                    <span className="dccr-grp-caret">{shut ? '▸' : '▾'}</span>
                    <span className="dccr-grp-name">{stage}</span>
                    {/* Loaded rows, so it is a lower bound while more is coming. */}
                    <span className="dccr-grp-count">{n}{more ? '+' : ''}</span>
                  </button>
                  {!shut && [...byState.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([state, list]) => {
                    const k2 = `g2:${stage}:${state}`;
                    const shut2 = !expanded.has(k2);
                    return (
                      <div className="dccr-grp2" key={state}>
                        <button className="dccr-grp-head dccr-grp-head2" onClick={() => setExpanded((c) => {
                          const next = new Set(c); if (next.has(k2)) next.delete(k2); else next.add(k2); return next;
                        })}>
                          <span className="dccr-grp-caret">{shut2 ? '▸' : '▾'}</span>
                          <span className="dccr-grp-name">{state}</span>
                          <span className="dccr-grp-count">{list.length}{more ? '+' : ''}</span>
                        </button>
                        {!shut2 && list.map((r) => (
                          <button
                            key={r.ucn}
                            // MARKED IN THE LIST, not only once it is open. A
                            // machine that failed inside its first year is the
                            // case Review 2 exists for and the one that cannot
                            // be answered in bulk — so it is worth seeing
                            // BEFORE clicking, not after.
                            className={`dccr-callrow${deskUcn === r.ucn ? ' is-on' : ''}${firstYearFailure(r) ? ' is-firstyear' : ''}`}
                            onClick={() => setDeskUcn(r.ucn)}
                            title={firstYearFailure(r) ? `Failed at ${Number(r.age_days).toLocaleString()} days — within the first year` : undefined}
                          >
                            <b>{r.ucn}</b>
                            <span className="muted">{fmtLongDate(r.reg_date)}</span>
                            <span className="dccr-callrow-party">{r.party_name || '—'}</span>
                            <span className="muted">{[r.product_name, r.serial].filter(Boolean).join(' · ')}</span>
                            {firstYearFailure(r) && (
                              <span className="dccr-firstyear-tag">⚠️ {Number(r.age_days).toLocaleString()}d · 1st yr</span>
                            )}
                          </button>
                        ))}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>

          <div className="dccr-split" onPointerDown={drag(0)} role="separator" aria-orientation="vertical" title="Drag to resize" />

          {/* ---- 2 and 3: the reviews, and what happened ----------------- */}
          {deskRow ? (
            <ReviewDrawer
              key={deskRow.ucn}
              row={deskRow}
              stale={stale}
              editable={editable}
              reviewer={user?.fullName || user?.email || ''}
              layout="panes"
              autoSave={autoSave}
              onClose={() => setDeskUcn('')}
              onSaved={async () => { await load(applied); }}
              separator={<div className="dccr-split" onPointerDown={drag(1)} role="separator" aria-orientation="vertical" title="Drag to resize" />}
            />
          ) : (
            <>
              <div className="dccr-pane dccr-pane-empty"><span className="muted">Pick a call on the left.</span></div>
              <div className="dccr-split" onPointerDown={drag(1)} role="separator" aria-orientation="vertical" title="Drag to resize" />
              <div className="dccr-pane dccr-pane-empty" />
            </>
          )}
        </div>
      )}

      {tab === 'register' && (
        <>

          <div className="filter-bar">
            <div>
              <label className="field-label">Call Date from</label>
              <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div>
              <label className="field-label">to</label>
              <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            <div>
              <label className="field-label">Review Status</label>
              <SelectPicker value={status} onChange={setStatus} placeholder="All stages"
                            options={[...REVIEW_STATUSES]} />
            </div>
            <div>
              {/* Two different questions about the same call: Review Status is
                  where the PAPERWORK has got to, this is where the CALL has. */}
              <label className="field-label">Call Status</label>
              <SelectPicker value={callState} onChange={setCallState} placeholder="All call statuses"
                            options={[...CALL_STATES]} />
            </div>
            <div>
              <label className="field-label">Product</label>
              <SelectPicker value={product} onChange={setProduct} placeholder="All products"
                            options={products} />
            </div>
            <div>
              <label className="field-label">Engineer</label>
              <SelectPicker value={engineer} onChange={setEngineer} placeholder="All engineers"
                            options={engineers} />
            </div>
            <div>
              <label className="field-label">&nbsp;</label>
              <label className="row" style={{ height: 36 }}>
                <input type="checkbox" checked={effectOnly} onChange={(e) => setEffectOnly(e.target.checked)} />
                <span>Potential effect only</span>
              </label>
            </div>
          </div>

          <SectionCard title="Daily Complaint Review Register (R/SER/35)">
            <div className="cr-tabs" style={{ marginBottom: 8 }}>
              <button className={`btn btn-sm ${r35 ? 'btn-primary' : 'btn-ghost'}`} onClick={() => pickR35(true)}
                title="The register as the R/SER/35 template lays it out — its 51 columns, in its order">R/SER/35 view</button>
              <button className={`btn btn-sm ${!r35 ? 'btn-primary' : 'btn-ghost'}`} onClick={() => pickR35(false)}
                title="The working view">Working view</button>
            </div>
            <DataTable<ReviewRow>
              key={r35 ? 'r35' : 'work'}
              columns={r35 ? r35Columns : columns}
              rows={shownRows}
              getRowId={(r) => r.ucn}
              onRowClick={(r) => setOpen(r)}
              storageKey={r35 ? 'dccr-register-r35' : 'dccr-register'}
              // Tick boxes only for somebody who can actually complete a
              // review — otherwise it is a column of boxes leading to a button
              // the database would refuse.
              selectable={editable || mayAuditHide}
              selected={picked}
              onSelectedChange={(next) => {
                // A call that failed inside its first year cannot be answered
                // in bulk. Enforced at the button AND in the database (0119).
                // Without the Hide option it cannot be ticked at all; with it,
                // any call can be ticked to be hidden, and the Review 2 button
                // takes only the eligible ones and says how many.
                setPicked(mayAuditHide ? new Set(next) : new Set([...next].filter((u) => eligibleSet.has(u))));
              }}
              bulkBar={editable || mayAuditHide ? (ids, clear) => {
                const r2 = ids.filter((u) => eligibleSet.has(u));
                const hiddenNow = ids.filter((u) => auditHidden.has(u));
                return (
                  <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <b>{ids.length}</b>
                    <span className="muted">selected</span>
                    {mayAuditHide && auditHidden.size > 0 && (
                    <button className={`btn btn-sm ${onlyHidden ? 'btn-primary' : 'btn-ghost'}`}
                      onClick={() => setOnlyHidden((v) => !v)}
                      title="Calls marked to be hidden while Audit Mode is on (of the calls loaded)">
                      🙈 {onlyHidden ? 'Showing' : 'Show'} hidden in Audit Mode ({auditHidden.size})
                    </button>
                  )}
                  <div className="spacer" />
                    {editable && (
                      <button className="btn btn-sm btn-primary" disabled={bulkBusy || r2.length === 0}
                        title="All three Review 2 answers set to NO. A call that failed inside its first year is never included."
                        onClick={() => setConfirmBulk(r2)}>
                        Mark Review 2 as NO ({r2.length}{r2.length < ids.length ? ` of ${ids.length}` : ''})
                      </button>
                    )}
                    {mayAuditHide && (
                      <button className="btn btn-sm" disabled={hideBusy || hiddenNow.length === ids.length}
                        title="Leave these calls out of the DCCR while Audit Mode is on"
                        onClick={() => void markAuditHidden(ids.filter((u) => !auditHidden.has(u)), true)}>
                        🙈 Hide selected in Audit Mode ({ids.length - hiddenNow.length})
                      </button>
                    )}
                    {mayAuditHide && hiddenNow.length > 0 && (
                      <button className="btn btn-sm btn-ghost" disabled={hideBusy}
                        onClick={() => void markAuditHidden(hiddenNow, false)}>
                        Show in Audit Mode again ({hiddenNow.length})
                      </button>
                    )}
                    <button className="btn btn-sm btn-ghost" onClick={clear} disabled={bulkBusy || hideBusy}>Clear</button>
                  </div>
                );
              } : undefined}
              // GROUPED BY REVIEW STATUS, and that is how it OPENS. The register
              // is worked stage by stage — what is waiting at Review 2 is a
              // different job from what is waiting at Review 3 — so the register
              // should say which pile each call is in before anybody filters for
              // it. That is the shape the DCCR has always been read in.
              //
              // Every group heading counts the rows LOADED, so with more waiting
              // behind Load more each one carries the "+" (`moreAvailable`, just
              // below). The EXACT totals per stage are the KPI cards above:
              // `countCallReviews` walks the whole register for those, so they
              // take no "+". The two are different questions and both are
              // labelled for which one they answer.
              groupable={[
                { key: 'review_status', label: 'Review Status' },
                { key: 'open_state', label: 'Call Status' },
                { key: 'product_name', label: 'Product' },
                { key: 'allocated_to', label: 'Engineer' },
                { key: 'complaint_grouping', label: 'Complaint Grouping' },
              ]}
              defaultGroup={['review_status']}
              rowsBeforeScroll={12}
              dense
              // Load more lives beside the count in the heading (see PageHeader),
              // so it is NOT passed here. `moreAvailable` stays: it is what puts
              // the "+" on the footer's row count and on every group heading,
              // which ARE counts over the rows loaded.
              moreAvailable={more}
              emptyText={busy ? 'Loading…' : live ? 'No calls match these filters.' : 'Connect the database to load the register.'}
              toolbar={
                <Toolbar>
                  <input className="input" placeholder="Search UCN, customer, product, complaint…" value={search} onChange={(e) => setSearch(e.target.value)} />
                  {editable && eligible.length > 0 && (
                    <button
                      className="btn btn-sm"
                      onClick={() => setPicked(new Set(eligible.map((r) => r.ucn)))}
                      title="Select every loaded call that may be answered in bulk"
                    >
                      Select all {eligible.length} eligible
                    </button>
                  )}
                  {/* SAID, NOT HIDDEN. A count of rows the button will not take
                      is the answer to "why is it not all of them?". */}
                  {editable && blockedCount > 0 && (
                    <span className="muted" style={{ fontSize: 12.5 }}>
                      {blockedCount} of the loaded calls must be reviewed one by one
                    </span>
                  )}
                  <div className="spacer" />
                </Toolbar>
              }
            />
          </SectionCard>
        </>
      )}



      {tab === 'export' && (
        <SectionCard title="Export — DCCR format">
          <p className="muted" style={{ marginTop: 0 }}>
            The register's own columns, in its own order and under its own headings, so the file
            drops straight into the workbook. It exports <b>every call the register’s
            filters match</b> — not just the pages loaded on screen — so set the date range and
            the filters there first.
          </p>
          <div className="row" style={{ marginBottom: 14 }}>
            <button className="btn btn-primary" onClick={() => void exportRows()} disabled={exporting || !exportCount}>
              {exporting ? 'Exporting…' : `⭳ Export ${exportCount.toLocaleString()} ${exportCount === 1 ? 'call' : 'calls'}`}
            </button>
            <button className="btn" onClick={() => setTab('register')}>Change the filters</button>
          </div>
          <h4 style={{ marginBottom: 8 }}>Columns ({DCCR_EXPORT_COLUMNS.length})</h4>
          <ol className="dccr-export-cols">
            {DCCR_EXPORT_COLUMNS.map((c) => <li key={c.key}>{c.header}</li>)}
          </ol>
        </SectionCard>
      )}

      {confirmBulk && (
        <Modal
          open
          title={`Answer Review 2 on ${confirmBulk.length} call${confirmBulk.length === 1 ? '' : 's'}?`}
          onClose={() => { if (!bulkBusy) setConfirmBulk(null); }}
        >
          <p style={{ marginTop: 0 }}>
            All three Review 2 answers are set to <b>NO</b> — Risk to Patient, Warranty Failure (1 yr)
            and Frequent Failure — which completes Review 2 and moves each call to Review 3.
          </p>
          <div className="dccr-warn" style={{ marginBottom: 10 }}>
            <span aria-hidden="true">⚠️</span>
            <span>
              A call that failed <b>inside its first year</b> is never included, whatever is selected.
              Those are the ones Review 2 exists to catch, and they are answered one at a time.
            </span>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            A call whose Review 2 is already answered is left exactly as it is — this fills what is
            pending, it does not rewrite a judgement somebody made.
          </p>
          <div className="row" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => setConfirmBulk(null)} disabled={bulkBusy}>Cancel</button>
            <button className="btn btn-primary" disabled={bulkBusy} onClick={() => void runBulkReview2()}>
              {bulkBusy ? 'Working…' : `Mark ${confirmBulk.length} as NO`}
            </button>
          </div>
        </Modal>
      )}

      <ReviewDrawer
        row={open}
        stale={stale}
        editable={editable}
        reviewer={user?.fullName || user?.email || ''}
        autoSave={autoSave}
        onClose={() => setOpen(null)}
        onSaved={async () => { setOpen(null); await load(applied); }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// One call's review: Review 1 as it was answered at registration (read-only),
// then Review 2 and Review 3. Any Potential Effect and the action it calls for
// are previewed live from the same rules the database applies on save.
// ---------------------------------------------------------------------------
function ReviewDrawer({
  row, stale, editable, reviewer, onClose, onSaved, layout = 'drawer', separator, autoSave = false,
}: {
  row: ReviewRow | null;
  stale: boolean;
  editable: boolean;
  reviewer: string;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
  // ONE BODY, TWO FRAMES. The drawer stacks the call's details above its
  // reviews, which is right when it is opened over the register. The Review
  // Desk puts them side by side, because that is the whole point of the desk:
  // the reviewer reads the visit and answers the question without scrolling
  // between them. Same fields, same save, same rules — only the frame differs,
  // so the two cannot drift apart.
  layout?: 'drawer' | 'panes';
  // The desk lays its panes out on a grid, so the divider BETWEEN them has to
  // be a grid child in the right place — it cannot be added after the fact.
  // The desk owns the dragging; this only puts the node where it belongs.
  separator?: ReactNode;
  // A MODULE-LEVEL SETTING, not a per-record one (the user's correction,
  // 2026-09-06). It is how this reviewer works through the whole register, so
  // the switch belongs beside the register's own controls and is passed in;
  // a tick box repeated on every review invited the reading that it applied to
  // that one call.
  autoSave?: boolean;
}) {
  // RAISING AN FFR FROM THE REVIEW. The right is its own (`ffr.manage`, 0165):
  // deciding a failure goes to manufacturing is not the same act as coding the
  // call, and the two are held by different people here.
  const nav = useNavigate();
  const { can: canDo } = useAuth();
  // THE FREQUENT-FAILURE VERDICT IS HIDDEN IN AUDIT MODE (the user, 2026-12-01:
  // "This alert should be hidden in Audit Mode" -- the red "Meets rule 2 ..."
  // box). Only the box: the answer on the review and the rule itself are untouched.
  const auditOnHere = useAuditMode().on;
  const canFfr = canDo('ffr.manage');
  // `review.correct_date` (0302): correcting a completion date is its own key,
  // no longer an administrator's alone -- and the database now asks for it too.
  const mayCorrectDate = canDo('review.correct_date');
  const [ffrsHere, setFfrsHere] = useState<Record<string, unknown>[]>([]);
  // MACHINE HISTORY IN A POP-UP (the user, 2026-09-22). Not a permission of
  // its own: a reviewer who may read this call's machine, complaint and visit
  // is already reading that machine's record, and the dialog goes through the
  // same policies as the full screen does.
  const [historyOpen, setHistoryOpen] = useState(false);

  const [draft, setDraft] = useState<ReviewPatch>({});
  const [groupings, setGroupings] = useState<string[]>([]);
  const [keywords, setKeywords] = useState<string[]>([]);
  // THE PRODUCT LINES, for "Change product?". The catalogue (0193) rather than
  // the install base: an accessory like CPX CARE is a product LINE, and the
  // reviewer is naming WHAT failed, not which unit.
  const [productLines, setProductLines] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // AUTO SAVE, off unless this reviewer turned it on (DCCR only, the user's
  // scope). `savedAt` is the acknowledgement — an automatic write that says
  // nothing is indistinguishable from one that did not happen.
  const [savedAt, setSavedAt] = useState<string>('');
  // THE REPORT, SHOWN HERE (the user, 2026-09-08). It is the document the
  // review is judging, so leaving the screen to read it was always the wrong
  // way round; the visit row is kept so the viewer can name which visit it is.
  const [docFor, setDocFor] = useState<Record<string, unknown> | null>(null);
  // What was last WRITTEN, so a debounce that fires with nothing changed does
  // not write anyway — and so switching to another call does not save the new
  // call's untouched draft over itself.
  const written = useRef<string>('');
  // The row on the register is from a page read; re-read this one call so the
  // report context (visits, spares, software version) is what it is right now.
  const [live, setLive] = useState<ReviewRow | null>(null);
  // WHAT THE MACHINE HAS DONE BEFORE (0117). Review 2 asks whether this is a
  // frequent failure; the register knows, so it answers instead of the
  // reviewer's memory. Loaded per call, and a failure to load leaves the
  // question unanswered rather than showing a confident zero.
  const [history, setHistory] = useState<FrequentFailure | null>(null);
  // The visits and the spares as ROWS rather than the view's pre-joined text,
  // so the report can be a link and the spares can be a table.
  const [visits, setVisits] = useState<Record<string, unknown>[] | null>(null);
  const [visitsErr, setVisitsErr] = useState('');
  const [spares, setSpares] = useState<Record<string, unknown>[] | null>(null);

  // THE REVIEW DATES, EDITABLE BY AN ADMINISTRATOR (the user's ask,
  // 2026-09-12). They are the database's by default — 0044 stamps each when its
  // stage completes — but it stamps only when the column is NULL, so a value
  // set here passes through untouched.
  //
  // ADMIN ONLY, and deliberately so: the date is what a reviewer is held to,
  // and the FFR a YES raises carries it. Correcting one is putting history
  // right, which is a different act from answering a review, and it belongs to
  // whoever is accountable for the register rather than to everyone who can
  // complete one.
  // Reviews 2 and 3 only: Review 1's date is the call's registration date and
  // is not stored on the review (see ReviewPatch in dccr.ts).
  const adminDate = (key: 'review2_at' | 'review3_at', current: unknown) => (
    mayCorrectDate ? (
      <label className="dccr-admin-date" title="Correct the date this review was completed">
        <span>set</span>
        <input
          type="date"
          className="input"
          value={String(draft[key] ?? current ?? '').slice(0, 10)}
          onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value || null }))}
        />
      </label>
    ) : null
  );

  const ucn = row?.ucn ?? '';

  // Already reported? A machine can fail twice, so this INFORMS rather than
  // blocks — raising a second FFR is a decision, and one nobody can make
  // without being told the first exists.
  useEffect(() => {
    if (!canFfr || !ucn) { setFfrsHere([]); return; }
    let alive = true;
    ffrsForCall(String(ucn)).then((r) => { if (alive) setFfrsHere(r); }).catch(() => { if (alive) setFfrsHere([]); });
    return () => { alive = false; };
  }, [canFfr, ucn]);
  const productName = row?.product_name ?? '';

  useEffect(() => {
    if (!row) return;
    setErr('');
    setDraft({
      risk_to_patient: row.risk_to_patient ?? '',
      warranty_failure: row.warranty_failure ?? '',
      frequent_failure: row.frequent_failure ?? '',
      complaint_grouping: row.complaint_grouping ?? '',
      root_cause_keyword: row.root_cause_keyword ?? '',
      actual_product: row.actual_product ?? '',
      spare_category: row.spare_category ?? '',
      service_observation: row.service_observation ?? '',
      action_taken: row.action_taken ?? '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ucn]);

  useEffect(() => {
    if (!ucn) { setLive(null); return; }
    let cancelled = false;
    setLive(null);
    void callReview(ucn)
      .then((r) => { if (!cancelled && r) setLive(r as ReviewRow); })
      .catch(() => { /* the register's own row stands */ });
    return () => { cancelled = true; };
  }, [ucn]);

  // The machine's own history, and this call's visits and spares. Three small
  // reads for the call being looked at, not for the page.
  useEffect(() => {
    if (!ucn) { setHistory(null); setVisits(null); setSpares(null); return; }
    let cancelled = false;
    setHistory(null); setVisits(null); setSpares(null);
    const cn = String(row?.call_number ?? '') || ucn;
    void frequentFailure(ucn)
      .then((h) => { if (!cancelled) setHistory(h); })
      // NULL, not an empty answer. "No earlier failures" is a finding; a failed
      // read must never be allowed to say it.
      .catch(() => { /* stays null — the panel says it could not be read */ });
    setVisitsErr('');
    // Matched on the UCN as well as the call number (D-131); a failed read says
    // so rather than reading as "no visit".
    void reportsByCall(cn, ucn).then((v) => { if (!cancelled) setVisits(v); })
      .catch((e) => { if (!cancelled) { setVisits([]); setVisitsErr(e instanceof Error ? e.message : String(e)); } });
    void spareConsumptionByCall(cn).then((v) => { if (!cancelled) setSpares(v); }).catch(() => { if (!cancelled) setSpares([]); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ucn]);

  // The two masters, narrowed to this call's product (plus the COMM values).
  useEffect(() => {
    if (!row) return;
    let cancelled = false;
    void listMasterValuesForProduct(GROUPING_MASTER, productName)
      .then((v) => { if (!cancelled) setGroupings(v); }).catch(() => { if (!cancelled) setGroupings([]); });
    void listMasterValuesForProduct(ROOT_CAUSE_MASTER, productName)
      .then((v) => { if (!cancelled) setKeywords(v); }).catch(() => { if (!cancelled) setKeywords([]); });
    // EVERY line, active or not. A failure can be on an accessory that is no
    // longer sold — `active` stops a NEW SALE ENTRY and nothing else — and
    // refusing to record what failed because the line is retired would lose the
    // finding rather than the sale.
    void listProductLines()
      .then((v) => { if (!cancelled) setProductLines([...new Set(v.map((l) => l.name).filter(Boolean))].sort()); })
      .catch(() => { if (!cancelled) setProductLines([]); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ucn, productName]);

  // ---- EVERY HOOK IS ABOVE THE EARLY RETURN, AND MUST STAY THERE ----------
  //
  // These two used to sit BELOW `if (!row) return null`, so the component ran
  // seven hooks with a call selected and five without. React counts them, and
  // the count changing between renders is error #310 — which is what the Daily
  // Call Review's View button hit (reported 2026-09-12). `npm run check:ui`
  // now refuses a hook placed after a return in this file.
  //
  // `write` is referenced by the debounce below and defined further down: that
  // is safe because the reference resolves when the timeout FIRES, long after
  // render, not when the effect is declared.
  // The draft as written, so an identical redraw is not a reason to save.
  const draftKey = JSON.stringify(draft);

  // WHEN THE CALL CHANGES, the baseline moves with it — otherwise opening a
  // second call would look like an edit to the first and write it back.
  useEffect(() => { written.current = ''; setSavedAt(''); }, [ucn]);

  useEffect(() => {
    if (!autoSave || !editable || !ucn) return;
    // Nothing has been typed yet on this call: the first render is not an edit.
    if (written.current === '') { written.current = draftKey; return; }
    if (written.current === draftKey) return;
    const t = setTimeout(() => {
      written.current = draftKey;
      void write(true);
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey, autoSave, editable, ucn]);

  if (!row) return null;
  const ctx = live ?? row;   // the freshly-read row when it has arrived

  // The latest visit's hour meter, once the visits have arrived. Empty rather
  // than "0" when there is none: an unfilled reading is not a reading of zero.
  const hourMeter = visits && visits.length
    ? String(((visits[0].data ?? {}) as Record<string, unknown>)['Hour Meter Reading'] ?? '').trim()
    : '';

  // WHAT THIS LIST IS. A T60 or a T75 is offered its own curated values and
  // nothing else; every other product is offered all of them (0.9.126). Saying
  // which of the two is in force matters — "12 values" reads as a short list
  // either way, and only one of them means "your machine's own".
  const curated = curatedProduct(productName);
  const masterScope = (n: number) => (curated
    ? `${n} for ${productName || curated} only`
    : `${n} — every product's, because ${productName || 'this product'} has no list of its own`);

  const set = (k: keyof ReviewPatch) => (e: { target: { value: string } }) =>
    setDraft((d) => ({ ...d, [k]: e.target.value }));

  const effect = potentialEffect(draft.risk_to_patient, draft.warranty_failure, draft.frequent_failure);
  const action = actionFor(effect, draft.action_taken ?? '');
  const stage2Done = !!(draft.risk_to_patient && draft.warranty_failure && draft.frequent_failure);
  const stage3Done = !!(draft.complaint_grouping && draft.root_cause_keyword && draft.spare_category);

  // A value already on the record but no longer in its product's list still has
  // to be offered, or opening an old review would silently blank it.
  const withCurrent = (list: string[], current?: string) =>
    current && !list.includes(current) ? [current, ...list] : list;

  // ONE WRITER, TWO CALLERS. `auto` is the difference that matters: an
  // automatic save writes the ANSWERS and nothing else, while pressing Save
  // also stamps "completed by". Choosing the third dropdown must not put
  // somebody's name against a judgement they have not read — and "All NO"
  // fills three boxes in one click precisely so a person can then read them.
  const write = async (auto: boolean) => {
    setBusy(true); setErr('');
    const patch: Record<string, unknown> = { ...draft };
    if (!auto) {
      if (stage2Done && !row.review2_done) patch.review2_by = reviewer;
      if (stage3Done && !row.review3_done) patch.review3_by = reviewer;
    }
    const r = await saveCallReview(ucn, String(row.call_number ?? ''), patch);
    setBusy(false);
    if (!r.ok) { setErr(r.error ?? `Could not ${auto ? 'auto-save' : 'save'} this review.`); return false; }
    logAudit({
      action: auto ? 'dccr.review.autosave' : 'dccr.review',
      target: ucn, meta: { stage2: stage2Done, stage3: stage3Done, auto },
    });
    if (auto) setSavedAt(new Date().toISOString()); else await onSaved();
    return true;
  };
  const save = async () => { await write(false); };



  // ---- pane: what happened (the call, its visits, its spares) -------------
  const detailsPane = (
    <>
      {/* FOUR OF THESE SEVEN ARE WHAT THE REVIEW IS ABOUT — which machine, at
          which customer, in what state, complaining of what. The other three
          are reference. They were all set in the same 13px grey, so the ones
          that decide the answers had to be hunted for; `is-key` lifts them
          (the user's marks on the screen, 2026-09-06). Call Status keeps its
          own state colour, because "Unattended" and "Solved" are not the same
          kind of fact. */}
      {/* RAISE AN FFR FROM HERE. This is where somebody decides a failure is
          worth reporting to manufacturing — the register is where it is then
          completed. The call and its visit fill the report in; re-typing the
          observation from the screen next door is how the two come to
          disagree about the same failure. */}
      <div className="dccr-ffr-bar">
        {/* WHAT HAS THIS MACHINE ALREADY DONE? The question a reviewer asks
            before calling a failure a repeat, and it used to mean leaving a
            half-answered review with Auto Save on, re-picking the model and
            the serial on another screen, and finding the way back. */}
        <button
          className="btn btn-sm"
          title="Everything ever recorded against this machine"
          disabled={!String(row.product_name ?? '').trim() || !String(row.serial ?? '').trim()}
          onClick={() => setHistoryOpen(true)}
        >🔎 Machine History</button>
        {canFfr && (
          <>
          <button
            className="btn btn-sm"
            title="Raise a Field Failure Report for this call"
            onClick={() => nav('/failure-report', { state: { ffrFromCall: {
              // THE WHOLE ROW'S WORTH, because this review already holds the
              // report: Review 3's own "Service Dept Observation" is the FFR
              // column of that name, `visit_details` is already the sheet's
              // VISIT REMARKS format, and `spares_consumed` is already joined.
              // Sending a subset would make the FFR screen fetch again and
              // risk the two disagreeing about one failure.
              ucn: row.ucn, call_number: row.call_number,
              reg_date: row.reg_date, complaint_date: row.complaint_date,
              party_name: row.party_name, city: row.city,
              product_name: row.product_name, serial: row.serial,
              item_status: row.item_status, call_type: row.call_type,
              warranty_start: row.warranty_start,
              complaint_reported: row.complaint_reported,
              standard_complaint: row.standard_complaint,
              service_observation: row.service_observation,
              observation: row.observation,
              job_done: row.job_done,
              visit_details: row.visit_details,
              spares_consumed: row.spares_consumed,
              open_state: row.open_state, last_status: row.last_status,
              last_visit_at: row.last_visit_at,
            } } })}
          >🧪 Raise FFR</button>
          {ffrsHere.length > 0 && (
            <span className="muted dccr-ffr-note">
              Already reported: {ffrsHere.map((f) => String(f.ffr_no ?? '')).join(', ')} — raising another is a decision, not a slip.
            </span>
          )}
          </>
        )}
      </div>

      <MachineHistoryDialog
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        product={String(row.product_name ?? '')}
        serial={String(row.serial ?? '')}
      />

      <div className="dccr-callcard">
        <div><span>Call Number</span>{row.call_number || '—'}</div>
        <div><span>Call Date</span>{fmtLongDate(row.reg_date) || '—'}</div>
        <div className="is-key"><span>Customer</span>{row.party_name || '—'}</div>
        <div className="is-key"><span>Product · Serial</span>{[row.product_name, row.serial].filter(Boolean).join(' · ') || '—'}</div>
        <div><span>Engineer</span>{row.allocated_to || '—'}</div>
        <div className="is-key is-state">
          <span>Call Status</span>
          {statusBadge(String(row.open_state || row.last_status || row.status || '—'), CALL_STATE_TONES)}
        </div>
        <div className="dccr-wide is-key" style={{ gridColumn: '1 / -1' }}>
          <span>Nature of Complaint</span>{row.complaint_reported || row.standard_complaint || '—'}
        </div>
      </div>

      {/* ---- What the reviewer judges the call by, from the report --------- */}
      <div className="dccr-stage dccr-report">
        <div className="dccr-stage-head">
          <h3>From the report</h3>
          <span className="dccr-stage-date">
            {stale ? 'not in this database yet'
              : ctx.visit_count ? `${ctx.visit_count} visit${ctx.visit_count === 1 ? '' : 's'}` : 'no visit reported yet'}
          </span>
        </div>
        <div className="dccr-fields">
          {/* HOUR METER READING, not Call Status: the status is already on the
              call card above, in its own colour, and saying it twice on one
              screen buys nothing. The hours are what a reviewer actually wants
              beside the software version — how hard the machine has been
              worked is part of judging the failure.
              From the LATEST VISIT BY ENTRY: `reportsByCall` orders by
              updated_at desc, id desc, which is the same visit the call's
              status comes from (sync_call_last_visit, 0032). Nothing needed
              from the database — the visits are already loaded for the list
              below. */}
          <ReadOnly label="Hour Meter Reading" value={hourMeter} />
          <ReadOnly label="Software Version" value={ctx.sw_version} />
          {/* The age of the product now sits under Warranty Failure (1 yr), the
              question it answers, rather than three sections above it. */}
        </div>
        {ctx.pending_reason && (
          <p className="muted" style={{ margin: '10px 0 0' }}>Pending reason: {ctx.pending_reason}</p>
        )}
        {/* VISITS, NEWEST FIRST, one block each — not the view's joined text.
            The report is a LINK where the engineer uploaded one: it is the
            document the review is actually judging, and it was previously
            reachable only by leaving this screen. */}
        <div style={{ marginTop: 12 }}>
          <label className="field-label">
            Visit Details{visits && visits.length ? ` (${visits.length}, latest first)` : ''}
          </label>
          {visits === null
            ? <div className="muted">Loading the visits…</div>
            : visits.length === 0
              ? <div className="muted">{visitsErr
                  ? `The visits could not be read: ${visitsErr}`
                  : stale
                  ? 'Run supabase/apply/daily_review.sql to bring the visits onto the review.'
                  : 'No visit has been reported against this call yet.'}</div>
              : (
                <div className="dccr-visitlist">
                  {visits.map((v, i) => {
                    const d = (v.data ?? {}) as Record<string, unknown>;
                    const link = manualReportLink(v);
                    const done = String(d['Job Done'] ?? '').trim() || String(d['Complaint Observation'] ?? '').trim();
                    return (
                      <div className="dccr-visit" key={String(v.uid ?? v.id ?? i)}>
                        <div className="dccr-visit-head">
                          <b>{fmtLongDate(String(v.visit_at ?? v.updated_at ?? ''))}</b>
                          <span className="badge badge-neutral">{String(v.call_status ?? '—')}</span>
                          <span className="muted">{String(v.engineer ?? '')}</span>
                          {link && (
                            <button type="button" className="svc-report-link dccr-report-link"
                                    onClick={() => setDocFor(v)}
                                    title="Show the signed service report">📄 Service Report</button>
                          )}
                        </div>
                        {done && <div className="dccr-visit-body">{done}</div>}
                        {String(v.pending_reason ?? '').trim() && (
                          <div className="muted" style={{ fontSize: 12.5 }}>Pending: {String(v.pending_reason)}</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
        </div>

        {/* SPARES AS A TABLE — #, part number, description, quantity — because
            a comma-joined line of eight parts is not something anybody reads
            a quantity out of. */}
        <div style={{ marginTop: 12 }}>
          <label className="field-label">
            Spares Consumed{spares && spares.length ? ` (${spares.length})` : ''}
          </label>
          {spares === null
            ? <div className="muted">Loading the consumption…</div>
            : spares.length === 0
              ? <div className="muted">{stale
                  ? 'Run supabase/apply/daily_review.sql to bring the consumption onto the review.'
                  : 'No spare booked against this call.'}</div>
              : (
                <div className="assoc-scroll">
                  <table className="assoc-table dccr-sparetable">
                    <thead>
                      <tr>
                        <th style={{ width: 34 }}>#</th>
                        <th style={{ width: 150 }}>Part No</th>
                        <th>Description</th>
                        <th style={{ width: 60, textAlign: 'right' }}>Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      {spares.map((sp, i) => {
                        const part = String(sp.part ?? '');
                        // "CODE|DESCRIPTION" is how a part is written throughout
                        // the register; split so each half gets its own column.
                        const bar = part.indexOf('|');
                        const code = bar >= 0 ? part.slice(0, bar).trim() : part.trim();
                        const desc = bar >= 0 ? part.slice(bar + 1).trim() : '';
                        return (
                          <tr key={String(sp.id ?? i)}>
                            <td>{i + 1}</td>
                            <td>{code || '—'}</td>
                            <td>{desc || '—'}</td>
                            <td style={{ textAlign: 'right' }}>{String(sp.qty ?? '')}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
        </div>
      </div>

    </>
  );

  // ---- pane: what the reviewer decides ------------------------------------
  const reviewPane = (
    <>
      {/* ---- Review 1 — answered at registration -------------------------- */}
      <div className="dccr-stage">
        <div className="dccr-stage-head">
          <h3>Review 1 · at Call Registration</h3>
          {statusBadge(row.review1_done ? 'Completed' : 'Pending', { Completed: 'success', Pending: 'danger' })}
          <span className="dccr-stage-date">{row.review1_at ? fmtLongDate(row.review1_at) : 'not dated'}</span>
        </div>
        <div className="dccr-fields">
          <ReadOnly label="Public Health Threat?" value={row.public_health_threat} />
          <ReadOnly label="Death?" value={row.death} />
          <ReadOnly label="Serious Incident?" value={row.serious_incident} />
        </div>
        {!row.review1_done && (
          <p className="muted" style={{ marginBottom: 0 }}>
            Answered on the Call Registration form — edit the call in the Field Call Register to complete it.
          </p>
        )}
      </div>

      {/* ---- Review 2 ---------------------------------------------------- */}
      <div className="dccr-stage">
        <div className="dccr-stage-head">
          <h3>Review 2 · Risk assessment</h3>
          {statusBadge(stage2Done ? 'Completed' : 'Pending', { Completed: 'success', Pending: 'warning' })}
          <span className="dccr-stage-date">{row.review2_at ? fmtLongDate(row.review2_at) : 'dated when completed'}</span>
          {adminDate('review2_at', row.review2_at)}
          {/* MOST CALLS ARE NO TO ALL THREE, and clicking NO three times per
              call across a day's review is the work this removes. It fills the
              boxes; it does not save — the reviewer still reads the answers and
              presses Save, so nothing is recorded that nobody looked at. */}
          {editable && (
            <button
              className="btn btn-sm"
              style={{ marginLeft: 'auto' }}
              title="Set all three Review 2 answers to NO — then check them and Save"
              onClick={() => setDraft((d) => ({ ...d, risk_to_patient: 'NO', warranty_failure: 'NO', frequent_failure: 'NO' }))}
            >
              All NO
            </button>
          )}
        </div>
        <div className="dccr-fields">
          <Choice label="Risk to Patient / Any Clinical Impact" value={draft.risk_to_patient} onChange={set('risk_to_patient')} disabled={!editable} />
          <div>
            <Choice label="Warranty Failure (1 yr)" value={draft.warranty_failure} onChange={set('warranty_failure')} disabled={!editable} />
            {/* HOW OLD THE MACHINE WAS WHEN IT FAILED, right under the question
                it answers. It was three sections further up, which meant
                scrolling away from the question to find the fact that settles
                it. The one-year line is drawn for the reviewer rather than
                left as mental arithmetic on a day count. */}
            {/* UNDER A YEAR IS THE ANSWER TO THE QUESTION ABOVE IT, so it is a
                WARNING and not a note. A machine that failed inside its first
                year is the case Warranty Failure exists for, and it was set in
                the same grey as "over a year old" — the reviewer had to read
                the number and do the arithmetic to notice. 366, not 365: the
                user's line (2026-09-06). */}
            {ctx.age_days == null ? (
              <div className="field-help" style={{ marginTop: 6 }}>
                Age of the product at failure: not known — no warranty start on the machine.
              </div>
            ) : ctx.age_days < 366 ? (
              <div className="dccr-warn" style={{ marginTop: 6 }}>
                <span aria-hidden="true">⚠️</span>
                <span>
                  Age at failure <b>{ctx.age_days.toLocaleString()} days</b>
                  {ctx.age_group ? ` · ${ctx.age_group}` : ''} — <b>WITHIN THE FIRST YEAR</b>
                </span>
              </div>
            ) : (
              <div className="field-help" style={{ marginTop: 6 }}>
                Age at failure: <b>{ctx.age_days.toLocaleString()} days</b>
                {ctx.age_group ? ` · ${ctx.age_group}` : ''} — over a year old.
              </div>
            )}
          </div>
          <div>
            <Choice label="Frequent Failure" value={draft.frequent_failure} onChange={set('frequent_failure')} disabled={!editable} />
            {/* THE REGISTER ANSWERS, the reviewer decides — and the answer is
                the PROCEDURE'S (0153), not the approximation 0117 shipped:
                the same machine within the window, matched on the same
                complaint OR the same part fitted, counted INCLUDING this call.
                That last word is why the old screen read one short.

                THE COUNT SHOWN IS THE ONE THE RULE USES. A reviewer reading
                "1 earlier failure" beside a rule that says "2 or more" reaches
                the wrong answer without ever making a mistake, so the number
                on screen is `total`, with the earlier ones listed under it.

                The UCNs are listed because the next question after a number is
                always "which ones?", and this judgement may have to be
                defended. `match_on` answers the one after that: a call caught
                by the SAME PART path is not one a reviewer would find by
                looking for the same complaint. */}
            {/* "No earlier failure ..." is hidden in Audit Mode (the user, 2026-12-02), like the rule box below. */}
            {!(auditOnHere && history !== null && history.known && history.earlier === 0) && (
            <div className="field-help" style={{ marginTop: 6 }}>
              {history === null
                ? 'Earlier failures on this machine: could not be read.'
                : !history.known
                  // NOT "no earlier failure". Without a serial there is no
                  // machine to ask about, and a confident "no" here talks
                  // somebody out of raising an FFR.
                  ? 'No serial number on this call, so its machine cannot be identified — this one has to be answered from the file.'
                  : history.earlier === 0
                    ? `No earlier failure on this machine in the ${windowLabel(history.window_months)} before this call.`
                    : <>
                        <b>{history.total}</b> failure{history.total === 1 ? '' : 's'} on this machine
                        in the {windowLabel(history.window_months)} — this call and {history.earlier} earlier:
                      </>}
            </div>
            )}
            {history !== null && history.known && history.rows.length > 0 && (
              <ul className="dccr-history">
                {history.rows.map((h) => (
                  <li key={h.ucn}>
                    <b>{h.ucn}</b> · {fmtLongDate(h.reg_date)} · {h.days_before}d before
                    {h.engineer ? ` · ${h.engineer}` : ''} · <i>{h.match_on}</i>
                  </li>
                ))}
              </ul>
            )}
            {history !== null && history.known && !auditOnHere && (
              // THE RULE IN FORCE, on the screen. An administrator can change
              // the window and the threshold, so a reviewer reading a verdict
              // months later needs to see which rule produced it.
              <div className={history.is_frequent ? 'dccr-warn' : 'field-help'} style={{ marginTop: 6 }}>
                {history.is_frequent && <span aria-hidden="true">⚠️</span>}
                {/* WHICH RULE FIRED, not merely that one did. A reviewer asked
                    to justify this answer months later needs to know whether
                    they were looking at one machine or at a dozen — the action
                    is completely different: a unit to swap, or a batch to
                    investigate. */}
                <span>
                  {history.rule1_is_frequent && (
                    <>Meets <b>rule 1</b>: <b>{history.total}</b> on this machine in the
                    {' '}{windowLabel(history.window_months)}, threshold is {history.threshold}.{' '}</>
                  )}
                  {history.rule2_is_frequent && (
                    <>Meets <b>rule 2</b>: the same complaint on <b>{history.rule2_serials_seen}</b> different
                    {' '}serials of this product in {history.rule2_window_days} days
                    {' '}({history.rule2_calls} call{history.rule2_calls === 1 ? '' : 's'}), threshold is
                    {' '}{history.rule2_serials}.{' '}</>
                  )}
                  {!history.is_frequent && (
                    <>Below both rules: {history.total} on this machine in the
                    {' '}{windowLabel(history.window_months)} (threshold {history.threshold}), and
                    {' '}{history.rule2_serials_seen} serial{history.rule2_serials_seen === 1 ? '' : 's'} of this
                    {' '}product with the same complaint in {history.rule2_window_days} days
                    {' '}(threshold {history.rule2_serials}).</>
                  )}
                </span>
              </div>
            )}
          </div>
        </div>
        <div className="dccr-derived">
          <b>Any Potential Effect:</b>
          {effect
            ? <span className={`badge badge-${effect === 'YES' ? 'danger' : 'success'}`}>{effect}</span>
            : <span className="muted">— all three answers needed</span>}
          {effect === 'YES' && <span className="muted">→ a Field Failure Report is to be raised.</span>}
        </div>
      </div>

      {/* ---- Review 3 ---------------------------------------------------- */}
      <div className="dccr-stage">
        <div className="dccr-stage-head">
          <h3>Review 3 · Root cause</h3>
          {statusBadge(stage3Done ? 'Completed' : 'Pending', { Completed: 'success', Pending: 'info' })}
          <span className="dccr-stage-date">{row.review3_at ? fmtLongDate(row.review3_at) : 'dated when completed'}</span>
          {adminDate('review3_at', row.review3_at)}
        </div>
        <div className="dccr-fields">
          <div>
            <label className="field-label">Complaint Grouping</label>
            {/* A PICK LIST, NOT A SELECT. A native select does type-ahead — press
                "A" and it selects the first option beginning with A — and with
                Auto Save on that is written the instant the key lands. Here
                typing only FILTERS; the answer changes on a click or Enter and
                at no other time. */}
            <PickList
              value={String(draft.complaint_grouping ?? '')}
              options={withCurrent(groupings, draft.complaint_grouping)}
              onPick={(v) => setDraft((d) => ({ ...d, complaint_grouping: v }))}
              disabled={!editable}
              placeholder="Type to search the groupings…"
              emptyHint="If it is not here, add it to Masters."
            />
            <div className="field-help">{masterScope(groupings.length)}</div>
          </div>
          <div>
            <label className="field-label">Root Cause Key Word</label>
            <PickList
              value={String(draft.root_cause_keyword ?? '')}
              options={withCurrent(keywords, draft.root_cause_keyword)}
              onPick={(v) => setDraft((d) => ({ ...d, root_cause_keyword: v }))}
              disabled={!editable}
              placeholder="Type to search the key words…"
              emptyHint="If it is not here, add it to Masters."
            />
            <div className="field-help">{masterScope(keywords.length)}</div>
          </div>
          {/* CHANGE PRODUCT? — the user's own concept, 2026-09-14: "Accessory
              Issues are also Logged in the Main Product - Like CPX Care Failure
              is logged in Extend-XT or Orion-G ... I can select the Actual
              Product [Accessory in this case] and the Failure is included in
              the Accessory and Excluded from the Main Product."

              IT DOES NOT REWRITE THE CALL. The call says a machine was down and
              an engineer went to it; that stays true. This records what the
              review DETERMINED actually failed, and every count reads it — so
              the failure lands on the accessory and leaves the machine, which
              is both halves of the ask at once.

              Blank is the normal answer and means the call was right. */}
          <div className="dccr-wide">
            <label className="field-label">Change product?</label>
            <PickList
              value={String(draft.actual_product ?? '')}
              options={withCurrent(productLines, draft.actual_product)}
              onPick={(v) => setDraft((d) => ({ ...d, actual_product: v }))}
              disabled={!editable}
              placeholder="Leave blank unless an accessory failed, not the machine…"
              emptyHint="The product lines come from Product Master."
            />
            <div className="field-help">
              Only where the thing that failed is <b>not</b> the product on the call — an accessory
              logged against the machine it is fitted to. The failure is then counted against what
              you choose and <b>not</b> against {productName || 'the machine'}. The call itself is
              not changed.
            </div>
          </div>
          {/* Both boxes come from the masters, so the way to change what they
              offer is to change the master — said here, where somebody is
              looking at a list that does not have what they need, rather than
              left for them to work out. */}
          <div className="dccr-wide field-help">
            If what you are looking for is not available here, please add it to Masters
            {' '}— the <b>DCCR Complaint Grouping</b> and <b>Root Cause Key Word</b> tabs on this screen.
          </div>
          <div>
            <label className="field-label">Spare / Consumable / Correction / Calibration</label>
            {/* The third Review 3 answer goes the same way as the other two: it
                is the same drawer, the same auto-save, and the same risk that a
                keystroke picks something. Five options rather than five hundred
                does not make type-ahead safe, only quieter. */}
            <PickList
              value={String(draft.spare_category ?? '')}
              options={withCurrent(SPARE_CATEGORY, draft.spare_category)}
              onPick={(v) => setDraft((d) => ({ ...d, spare_category: v }))}
              disabled={!editable}
              placeholder="Type to search…"
            />
          </div>
          <div className="dccr-wide">
            <label className="field-label">Service Dept Observation</label>
            <textarea className="textarea" rows={2} value={draft.service_observation ?? ''} onChange={set('service_observation')} disabled={!editable} />
          </div>
          <div className="dccr-wide">
            <label className="field-label">Action Taken</label>
            <input
              className="input"
              value={draft.action_taken ?? ''}
              onChange={set('action_taken')}
              placeholder={effect === 'YES' ? 'FFR Generation — replace with the FFR number, e.g. FFR-001/26' : 'Set when Any Potential Effect is YES'}
              disabled={!editable}
            />
            <div className="field-help">
              {effect === 'YES'
                ? <>Any Potential Effect is YES, so this is <b>{action || 'FFR Generation'}</b> until the FFR number is entered.</>
                : 'Filled automatically with “FFR Generation” once Any Potential Effect turns YES.'}
            </div>
          </div>
        </div>
      </div>

      {err && <div className="sheet-banner sheet-banner-error"><span>{err}</span></div>}

      <div className="row" style={{ marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="btn btn-primary" onClick={() => void save()} disabled={!editable || busy}>
          {busy ? 'Saving…' : 'Save review'}
        </button>
        {/* THE ACKNOWLEDGEMENT. An automatic write that says nothing is
            indistinguishable from one that did not happen. */}
        {autoSave && savedAt && (
          <span className="muted" style={{ fontSize: 12.5 }}>
            ✓ answers saved {timeAgo(savedAt)}
          </span>
        )}
        {autoSave && (
          <span className="muted" style={{ fontSize: 12.5 }}>
            {/* THE DATABASE COMPLETES A STAGE, NOT THE BUTTON (0269 call_review_stamp):
                once all its answers are in, the stage is dated and the reviewer
                stamped from the session, however the answers were saved. The
                hint used to say Save review completes it -- found 2026-10-02
                writing How RITHI Functions → Quality & Analytics. */}
            — a stage is complete, dated and signed with your name, as soon as all its answers are in, whether auto save or <b>Save review</b> stored them.
          </span>
        )}
        {layout === 'drawer' && <button className="btn" onClick={onClose}>Close</button>}
        {!editable && <span className="muted">You need the “Complete the daily call review” permission to change this.</span>}
      </div>
    </>
  );

  // THE VIEWER IS MOUNTED ON EVERY LAYOUT, and that is the whole point of it
  // being a variable. This component returns from TWO places -- `panes` for the
  // Review Desk and its worklist tabs, `drawer` for the register -- and the
  // viewer went in on the drawer path only. So on the Desk, which is where the
  // reviewing actually happens, pressing "Service Report" set the state and
  // nothing rendered it: no popup, no error, nothing at all (reported
  // 2026-09-08). A modal that lives on one branch of a two-return component is
  // a bug waiting for somebody to open the other branch.
  const reportViewer = docFor ? (
    <DocPreview
      url={manualReportLink(docFor)}
      title={`Service Report — ${ucn}`}
      subtitle={[
        fmtLongDate(docFor.visit_at ?? docFor.updated_at),
        String(docFor.engineer ?? ''),
        String(docFor.call_status ?? ''),
      ].filter(Boolean).join(' · ')}
      onClose={() => setDocFor(null)}
    />
  ) : null;

  if (layout === 'panes') {
    return (
      <>
        <div className="dccr-pane dccr-pane-review">{reviewPane}</div>
        {separator}
        <div className="dccr-pane dccr-pane-details">{detailsPane}</div>
        {reportViewer}
      </>
    );
  }

  return (
    <>
      <Drawer open onClose={onClose} title={`Daily Review — ${ucn}`} width={760}>
        {detailsPane}
        {reviewPane}
      </Drawer>
      {/* OVER the drawer, not inside it: a document read at drawer width is a
          document nobody reads. */}
      {reportViewer}
    </>
  );
}

function ReadOnly({ label, value }: { label: string; value: unknown }) {
  return (
    <div>
      <label className="field-label">{label}</label>
      <input className="input" value={String(value ?? '') || '—'} readOnly />
    </div>
  );
}

function Choice({
  label, value, onChange, disabled,
}: {
  label: string;
  value?: string;
  onChange: (e: { target: { value: string } }) => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <label className="field-label">{label}</label>
      <SelectPicker value={value ?? ''} onChange={(v) => onChange({ target: { value: v } } as React.ChangeEvent<HTMLSelectElement>)}
                    disabled={disabled} options={[...YES_NO]} />
    </div>
  );
}
