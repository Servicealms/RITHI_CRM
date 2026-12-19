// ---------------------------------------------------------------------------
// INDIVIDUAL REGISTER UPLOADS.
//
// The retired Data Import panel guessed a file's table from its headers. That is
// fine for a handful of files and wrong for a cutover: a Call Type sheet and a
// Pending Reason sheet are BOTH `masters`, and no header tells them apart — the
// list name is not in the file, it is in the operator's head. Guessing there
// puts every value in one list.
//
// So: you pick the register, and the register says what its file means. The
// list name (or the call type, or the request type) is STAMPED from the choice
// rather than inferred, which is the whole point.
//
// One generic shaper drives every register. Thirty bespoke shapers would drift
// apart; a table of column definitions cannot.
// ---------------------------------------------------------------------------

import { shapeCoverRows, type CoverTable } from './coverImport';
import { shapeDirectoryRows } from './directoryImport';
import { coverCode } from './fieldcall';
import { approvalWord } from './spareflow';
import { toIsoDate, toIsoTimestamp, parseAnyDate, isMonthFirst, type DateOpts } from './dates';
import { loose, findHeaderFor } from './headers';
import { applyProductsFromFile, PRODUCTS_HEADING, KEY_HEADING } from './complaints';
import { splitSharedKeys } from './visitkey';

export type ColType = 'text' | 'date' | 'ts' | 'num' | 'int' | 'bool' | 'json';

export interface Col {
  /** The database column. */
  to: string;
  /** Header names accepted for it, matched case- and space-insensitively. */
  from: string[];
  type?: ColType;
  /** A row without this is not loaded — it would be a fragment, not a record. */
  required?: boolean;
  /** Take the value only when this passes. A real column is not always used for
   *  one thing: the Call Request export's `UCN number` holds a UCN on 4,016
   *  rows and the words "Request cancel" on the other 52. A value that fails is
   *  NOT written to this column — it falls through to `extraInto`, where it can
   *  still be seen, rather than being filed as something it is not. */
  when?: (v: string) => boolean;
  /** Computed from the row AFTER the file's own columns are mapped, and only
   *  when the file supplied nothing. Lets a register whose export carries no row
   *  id of its own still be re-runnable: the derived key is the same on every
   *  run, where a generated one would load the file again as new rows. */
  /** `i` is the row's position in the file (0-based), for a register whose
   *  source has no id of its own: the same file gives the same value every
   *  run, so a re-load corrects rather than duplicates. */
  derive?: (out: Record<string, unknown>, i: number) => unknown;
  /** Run `derive` even when the file DID supply a value — for a column the
   *  register has to combine rather than choose (WinMax holds good stock and
   *  defective stock in two columns, and an engineer holds both). */
  always?: boolean;
  /** A CONTROLLED VOCABULARY, applied to whatever the file spelled.
   *
   *  Not the same job as `when`: `when` decides whether this column takes the
   *  value at all, `clean` decides what the value IS once it has. Cover is the
   *  case it was added for — a file saying "WARRANTY" means WGP, and storing
   *  both spellings SPLITS every count on that dimension without saying so.
   *
   *  It runs after `coerce`, so a typed column is cleaned as text and written
   *  back as text; only `text` columns should use it. Anything the rule does
   *  not recognise must come back UNCHANGED rather than guessed — the database
   *  holds the same rule (`public.cover_code`, 0208) and is the enforcement;
   *  this is so the preview shows what will actually be stored. */
  clean?: (v: string) => string;
}

/** A value the person uploading is ASKED for, because the file cannot say it
 *  (Call History's Source and Year, the user 2026-10-13: "Pick them on the
 *  upload screen"). Written on every row of that upload. */
export interface UploadAsk {
  to: string;
  label: string;
  /** `datetime`: a date and time picked on the screen, written as an instant. */
  type: 'select' | 'year' | 'datetime';
  options?: string[];
  /** Fill only rows whose file left this column blank: a value in the file
   *  wins for its row (the reconciliation date, 0483). */
  fallback?: boolean;
  /** Required always, or only given the other answers. */
  required?: boolean | ((answers: Record<string, string>) => boolean);
  hint?: string;
}

/** The asked values as row fields: a year becomes a number, a blank is left off. */
export function askedFields(asks: UploadAsk[] | undefined, answers: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const a of asks ?? []) {
    const v = String(answers[a.to] ?? '').trim();
    if (!v) continue;
    out[a.to] = a.type === 'year' ? Number(v) : a.type === 'datetime' ? localInputToIso(v) : v;
  }
  return out;
}

/** A `datetime-local` value (local wall clock, no zone) as an instant. */
export function localInputToIso(v: string): string {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toISOString();
}

/** The asked values put on one row: a `fallback` ask fills only a blank. */
export function withAsked(asks: UploadAsk[] | undefined, asked: Record<string, unknown>, row: Record<string, unknown>): Record<string, unknown> {
  const out = { ...row };
  for (const [k, v] of Object.entries(asked)) {
    const fb = (asks ?? []).find((a) => a.to === k)?.fallback;
    if (fb && out[k] !== undefined && out[k] !== null && out[k] !== '') continue;
    out[k] = v;
  }
  return out;
}

/** Does a date the person typed carry a time of day? */
export const hasTimeOfDay = (s: string): boolean => /\d{1,2}:\d{2}/.test(s);

/** The first asked value still missing, or '' when every required one is there. */
export function missingAsk(asks: UploadAsk[] | undefined, answers: Record<string, string>): string {
  for (const a of asks ?? []) {
    const need = typeof a.required === 'function' ? a.required(answers) : !!a.required;
    const v = String(answers[a.to] ?? '').trim();
    if (need && !v) return a.label;
    if (v && a.type === 'year' && !/^(19|20)\d{2}$/.test(v)) return `${a.label} (a four-digit year)`;
    if (v && a.type === 'datetime' && Number.isNaN(new Date(v).getTime())) return `${a.label} (a date and time)`;
  }
  return '';
}

export interface UploadDef {
  key: string;
  label: string;
  group: string;
  table: string;
  cols: Col[];
  /** Constants written on every row — the list name, the call type, and so on. */
  stamp?: Record<string, unknown>;
  /** The screen this upload lives on INSTEAD of Bulk Uploads (its route).
   *  Bulk Uploads leaves it out and says where it went. */
  home?: string;
  /** A column given ONE batch number per upload, so the upload can be found
   *  and deleted as a whole (the hand stock counts, 0483). */
  batch?: string;
  /** A column given the uploaded FILE'S NAME on every row, beside `batch`. */
  batchFile?: string;
  /** Rows that must not repeat within one upload, keyed AFTER the asked values
   *  are applied; a repeat is refused before anything is written, naming the
   *  rows (0484: the same engineer + part at the same moment). */
  uniqueIn?: { key: (row: Record<string, unknown>) => string; label: (row: Record<string, unknown>) => string };
  /** Values ASKED on the upload screen and written on every row (UploadAsk). */
  asks?: UploadAsk[];
  /** Upsert key, where the table has one. Without it a re-run DUPLICATES. */
  conflict?: string;
  /** OFFERS "ONLY ADD WHAT IS NOT THERE YET" (the user, 2026-12-10: "If any of
   *  the Party from this List is not present in RITHI, add them"). Ticked, the
   *  rows whose `column` already exists in the table -- compared ignoring case
   *  and spacing (`addOnlyKey`) -- are dropped before the write and the rest
   *  are INSERTED, never upserted, so nothing already in RITHI is changed. */
  addOnly?: { column: string; label: string };
  /** The conflict target is COMPUTED by the database (generated columns) from
   *  fields this register does fill — so the key is not a column of its own.
   *  `conflictFrom` names the fields it is derived from, which is what the
   *  coherence check verifies instead. */
  conflictFrom?: string[];
  /** A HEADING THE FILE CARRIES, WITH AN EMPTY CELL, MEANS "THIS IS EMPTY" —
   *  so the column is CLEARED rather than left as it was.
   *
   *  Without this the two cases are indistinguishable downstream and they mean
   *  opposite things: a heading the file does NOT carry must leave the column
   *  alone, and a heading it DOES carry with a blank cell must empty it. Both
   *  used to produce a payload with no such key, so a correction could only
   *  ever ADD a value and never REMOVE one.
   *
   *  Reported 2026-09-14: ORION-G 2410 showed contract MC5521, which belongs to
   *  the CPX CARE that shares that serial. The source master was corrected — the
   *  ORION-G row has no contract at all — and re-uploading it changed nothing,
   *  because every contract cell was blank and a blank was never written.
   *
   *  OPT-IN, PER REGISTER, and deliberately so: it is right where the file is
   *  the WHOLE ROW (a master export), and wrong where somebody may load a
   *  partial file whose tool emits every heading whether or not it means to
   *  fill it. A STAMPED column is never cleared, and neither is a `required`
   *  one — a row missing that is held back rather than blanked. */
  blanksClear?: boolean;
  /** jsonb column that catches every header not named above. */
  extraInto?: string;
  /** Headers to DROP rather than keep. `extraInto` keeps everything it does not
   *  recognise, which is right for a column nobody has named yet and wrong for
   *  one the register has been told it does not want: kept on the row it is
   *  still carried, still exported and still listed on screen every load.
   *  Matched through the shared header matcher, so a spelling variant is caught
   *  too, and reported as IGNORED rather than as unrecognised — a reader
   *  should be able to tell "we discarded this on purpose" from "we did not
   *  know what this was". */
  ignore?: string[];
  /** A last look at the whole shaped row: return why it cannot be loaded, or ''.
   *  For rules that span COLUMNS, which a per-column check cannot see — a stock
   *  transfer from an engineer to themselves is refused by the database, and one
   *  such row failed the entire batch. Held back and named here instead. */
  reject?: (row: Record<string, unknown>) => string;
  /** A last change to each shaped row, knowing the file's headings -- for a
   *  register whose rule depends on whether a heading is PRESENT, which a
   *  per-cell mapping cannot see (a blank cell and an absent column arrive
   *  identically). The Standard Complaint's Products column is the case. */
  finish?: (row: Record<string, unknown>, headers: string[]) => void;
  /** A last change to each row AFTER the asked values are on it -- for a value
   *  that depends on what was asked (Call History's year: the one chosen, else
   *  the call's own). */
  afterAsked?: (row: Record<string, unknown>) => Record<string, unknown>;
  /** Headings `finish` READS, with what each becomes -- so the report lists
   *  them as recognised rather than "kept on the row" (the user, 2026-09-30:
   *  "Still the products are kept on the row during upload, fix it" -- the
   *  mapping WAS read; the report said otherwise, which is its own bug). */
  claims?: { heading: RegExp; as: string }[];
  /** What has to be loaded first, because rows here point at it. */
  requires?: string;
  /** An id the FILE may share between different calls (AppSheet's bulk call
   *  closure gives every call it closed one visit UID). Such ids are made
   *  per-call -- `UID|UCN` -- before rows are de-duplicated, or every call but
   *  the last is silently dropped. See `visitkey.ts`. */
  splitShared?: { key: string; by: string };
  /** A step that runs BEFORE the rows are written, when they point at rows the
   *  database has to have first. `spare-line-parents` resolves each line's OR
   *  number to the request that holds it and creates the ones that are missing
   *  — as its own statement, so the line insert can SEE them.
   *
   *  Doing it here rather than in a trigger is deliberate. A trigger's insert is
   *  invisible to the very command inserting the line, so the row-level check
   *  cannot see the parent it is being asked about and refuses the row — which
   *  is what "Your role does not have permission for this action." on row 1
   *  was. Prepared here, the upload no longer depends on that at all. */
  prepare?: 'spare-line-parents' | 'stock-transfer-parents' | 'handstock-engineers'
    | 'consumption-visits' | 'complaint-keys';
  /** How rows that collide on the DATABASE's key are folded together, where the
   *  key is COMPUTED and the raw columns do not show the collision. Hand stock
   *  is keyed on the part CODE, so two WinMax lines for ACC-081 with different
   *  descriptions are one balance — and keeping the last of them would drop the
   *  other's 200 pieces on the floor. `sum` names the fields to add up. */
  fold?: { key: (r: Record<string, unknown>) => string; sum?: string[] };
  /** A register whose file needs more than a column map. The four AppSheet
   *  sale / contract exports are the case: `coverImport.ts` was written for
   *  exactly those files and does things a column map cannot — it DERIVES the
   *  sale-item uid from SA|Product|Serial (the export carries no uid at all),
   *  stubs a header row for an item whose entry has not been loaded yet, and
   *  sorts the header values a child repeats from the ones it overrides.
   *  Re-declaring that as columns would have been a worse copy of it. */
  shape?: (raw: Record<string, unknown>[]) => Record<string, unknown>[];
  /** A step run AFTER a successful write, and offered as its own button.
   *  `normalise-cover` folds the values the four AppSheet cover exports copy
   *  down from their entry back into inheritance, and refreshes the machines'
   *  cover (finishCoverImport) -- what the retired Data Import panel did after
   *  loading them (the user, 2026-12-19: "Move both to Bulk Uploads"). */
  after?: 'normalise-cover';
  note?: string;
}

// ---- coercion -------------------------------------------------------------

// Header matching lives in ./headers — shared with every importer so none of
// them can disagree about which column is which.
const norm = loose;

// Dates live in ./dates — one parser for every import. Kept under the names
// the registers and the checks already use.
export const toDate = (v: unknown, o?: DateOpts): string | null => toIsoDate(v, o);
export const toTs = (v: unknown, o?: DateOpts): string | null => toIsoTimestamp(v, 'local', o);

const TRUE = new Set(['y', 'yes', 'true', '1', 't', 'active', 'enabled', 'live']);
const FALSE = new Set(['n', 'no', 'false', '0', 'f', 'inactive', 'disabled', 'retired']);

export function coerce(v: unknown, type: ColType = 'text', dateOpts?: DateOpts): unknown {
  const s = String(v ?? '').trim();
  switch (type) {
    case 'date': return toDate(s, dateOpts);
    case 'ts': return toTs(s, dateOpts);
    case 'num': { if (!s) return null; const n = Number(s.replace(/,/g, '')); return Number.isFinite(n) ? n : null; }
    case 'int': { if (!s) return null; const n = parseInt(s.replace(/,/g, ''), 10); return Number.isFinite(n) ? n : null; }
    case 'bool': { const l = s.toLowerCase(); return TRUE.has(l) ? true : FALSE.has(l) ? false : null; }
    case 'json': { if (!s) return {}; try { return JSON.parse(s) as unknown; } catch { return { value: s }; } }
    default: return s;
  }
}

// ---- shaping --------------------------------------------------------------

export interface ShapeResult {
  rows: Record<string, unknown>[];
  skipped: { row: number; why: string }[];
  /** Headers in the file that no column claimed — shown so a mis-picked
   *  register is obvious BEFORE anything is written. */
  unmatched: string[];
  /** Headers dropped on purpose, because the register was told it does not want
   *  them. Reported apart from `unmatched`, which means “nobody has named this
   *  yet”. */
  ignored: string[];
  /** Headings a register's own step reads (UploadDef.claims), with what each
   *  becomes: "Products → the product mapping". */
  consumed?: string[];
  /** Columns read MONTH-FIRST because their own values proved it. Surfaced so
   *  a date convention is never applied silently. */
  monthFirst: string[];
  /** Headers the register deliberately overrides (Call Type on a call
   *  register). Not a problem, and not listed as one. */
  stamped?: string[];
  /** Rows whose id the file shared with OTHER calls and which were given a
   *  per-call id (UploadDef.splitShared). */
  splitShared?: number;
}

export function shapeUpload(def: UploadDef, raw: Record<string, unknown>[]): ShapeResult {
  // A register with its own shaper owns the whole job — it knows which columns
  // it consumed, so there is nothing useful to report as "unmatched".
  if (def.shape) {
    const out = def.shape(raw);
    return {
      rows: out,
      skipped: raw.length > out.length
        ? [{ row: 0, why: `${raw.length - out.length} row(s) without the key this register needs, or duplicated within the file` }]
        : [],
      unmatched: [],
      ignored: [],
      monthFirst: [],
    };
  }
  const rows: Record<string, unknown>[] = [];
  const skipped: { row: number; why: string }[] = [];
  const claimed = new Set<string>();
  const headers = Object.keys(raw[0] ?? {});

  // header -> column, resolved once for the whole file rather than per row.
  //
  // ONE header per column, chosen by ALIAS PRIORITY then by exactness. A real
  // export often has several of a column's aliases at once — the AppSheet Party
  // Master carries both `Type` and `Profile`, and both `Address` and `Billing
  // Address`. Binding all of them to the same column let whichever came last in
  // the row overwrite the others, so `Type: CUSTOMER` silently became
  // `Profile: GOVERNMENT`. The losers fall through to `extraInto`, kept rather
  // than fighting over a column.
  //
  // A header may feed MORE than one column where both name it (Timestamp is
  // both the registration date and its time), so this maps header -> columns.
  const bind = new Map<string, Col[]>();
  def.cols.forEach((c) => {
    const h = findHeaderFor(headers, c.from);
    if (h) { bind.set(h, [...(bind.get(h) ?? []), c]); claimed.add(h); }
  });

  // WHAT THE REGISTER STAMPS ITSELF. Needed in TWO places and therefore
  // declared before EITHER: the shaping loop must not blank a stamped column,
  // and the unrecognised-header report must not list one as unknown. It used to
  // sit beside the report alone — below the loop — so reading it from the loop
  // would have thrown `Cannot access 'stamped' before initialization` at
  // RUNTIME, which `tsc --noEmit` does not catch.
  const stamped = new Set(Object.keys(def.stamp ?? {}).map(norm));

  // WHICH WAY ROUND THIS FILE WRITES ITS DATES, decided ONCE PER COLUMN over
  // every row before any row is shaped. Day-first is the rule and the default;
  // a column is read the other way only where its own values PROVE it (a value
  // above 12 in the month position), which no correctly day-first column can
  // do. Per column rather than per file because one sheet can carry both, and
  // once rather than per value because deciding per value would read two rows
  // of one column by two different rules.
  const monthFirst = new Set<string>();
  bind.forEach((cols, h) => {
    if (!cols.some((c) => c.type === 'date' || c.type === 'ts')) return;
    if (isMonthFirst(raw.map((r) => r[h]))) monthFirst.add(h);
  });

  // A header the register has been told it does not want. Resolved BEFORE the
  // rows are shaped, not only for the report: the first version filtered the
  // reporting alone, so the screen said "not kept" while the value was on every
  // row. Neither reported as unrecognised nor carried.
  const ignored = new Set((def.ignore ?? []).flatMap((a) => {
    const h = findHeaderFor(headers, [a]);
    return h ? [h] : [];
  }));

  raw.forEach((r, i) => {
    const out: Record<string, unknown> = { ...(def.stamp ?? {}) };
    const extra: Record<string, unknown> = {};

    Object.entries(r).forEach(([h, v]) => {
      if (ignored.has(h)) return;
      const cols = bind.get(h);
      if (cols) {
        let storedBy = 0;
        cols.forEach((col) => {
          const raw = String(v ?? '').trim();
          if (col.when && raw && !col.when(raw)) return;   // not this column's kind of value
          let val = coerce(v, col.type, { monthFirst: monthFirst.has(h) });
          // A CONTROLLED VOCABULARY, applied to what the file spelled — so the
          // preview shows the value that will be stored rather than the one
          // the database will quietly correct a moment later.
          if (col.clean && typeof val === 'string') val = col.clean(val);
          // Never let a blank cell overwrite a stamped constant.
          if (val !== null && val !== '') { out[col.to] = val; storedBy += 1; }
          // THE FILE CARRIES THIS HEADING AND LEFT IT EMPTY, so the register
          // that asked for it is told EMPTY rather than told nothing. A stamped
          // column keeps its constant, and a required one is never blanked —
          // the row is held back instead, which is a louder answer.
          else if (def.blanksClear && !raw && !stamped.has(norm(col.to)) && !col.required) {
            out[col.to] = col.type && col.type !== 'text' ? null : '';
          }
        });
        // NOTHING KEPT IT — so `extraInto` does, exactly as if no column had
        // claimed the heading. Two ways to land here and both need it:
        //
        //   a column REFUSED the value (`col.when` — not its kind), and
        //   a TYPED column could not READ it: `15/13/24` is not a date,
        //   `two` is not an integer, and `coerce` answers null for both.
        //
        // The second used to be dropped silently, which was backwards: an
        // unreadable cell is the one somebody most needs to SEE, and it was the
        // only one the row did not keep. Found while giving the Product
        // Database its 21 remaining columns (0194) — the moment `PO Date`
        // stopped being loose text and became a date, a malformed PO date
        // would have vanished on the next upload having been safe in `extra`
        // for a year. A blank cell is still nothing and stays nothing.
        if (!storedBy && def.extraInto) {
          const t = String(v ?? '').trim();
          if (t) extra[h.trim()] = t;
        }
      } else if (def.extraInto && !stamped.has(norm(h))) {
        // A HEADER THE REGISTER STAMPS DOES NOT GO INTO `extra` AS WELL.
        //
        // Reported 2026-09-24: "Add a Separate Column in Call Register to
        // Capture the Call Type. At present it is in Extra" -- and then, when
        // asked which register: "the exports are showing Call type in Extras".
        //
        // The column was never missing. `field_calls` has carried `call_type`
        // since it existed and the upload STAMPS it from the register somebody
        // picked ('FIELD' / 'INSTALLATION' / 'PM'). But the file's own
        // "Call Type" header is claimed by no column -- it is stamped, not
        // mapped -- so it fell through to here and was ALSO written into the
        // blob. Every export that carries `extra` therefore shows a Call Type
        // inside it, beside the real one.
        //
        // WORSE THAN NOISE: THEY CAN DISAGREE. A PM sheet loaded through the
        // Field Calls register stores call_type = 'FIELD' (which is the point
        // of stamping -- a PM sheet cannot land as a field call) and
        // extra['Call Type'] = 'PM'. Two answers in one row, and the one in the
        // blob is the one that is wrong.
        //
        // The register is the authority on a value it stamps. That is already
        // why `shapeUpload` does not report the header as unmatched; this makes
        // the DATA agree with that, instead of only the report.
        const s = String(v ?? '').trim();
        if (s) extra[h.trim()] = s;
      }
    });

    if (def.extraInto) out[def.extraInto] = extra;

    // Fill in what the file did not carry, from what it did.
    def.cols.forEach((c) => {
      if (c.derive && (c.always || out[c.to] === undefined || out[c.to] === '' || out[c.to] === null)) {
        const v = c.derive(out, i);
        if (v !== undefined && v !== null && v !== '') out[c.to] = v;
      }
    });
    def.finish?.(out, headers);

    const missing = def.cols.filter((c) => c.required && (out[c.to] === undefined || out[c.to] === '' || out[c.to] === null));
    if (missing.length) {
      skipped.push({ row: i + 2, why: `no ${missing.map((c) => c.from[0]).join(', ')}` });   // +2: header row, 1-based
      return;
    }
    const bad = def.reject?.(out);
    if (bad) { skipped.push({ row: i + 2, why: bad }); return; }
    rows.push(out);
  });

  // A re-run must correct rather than duplicate, so the last of a repeated key
  // wins inside the file too — otherwise the upsert fights itself in one batch
  // ("cannot affect row a second time").
  //
  // Deduped on what the key is DERIVED FROM, not on the key column: several
  // registers never send the key at all. call_requests' `unique_key` is rebuilt
  // by the database from reqid + product + serial, and parties' `name_key` from
  // the party name — deduping on a column the row does not carry silently
  // dedupes nothing.
  // BEFORE the de-duplication below, which keeps the LAST row of a repeated key:
  // a key the file shares between calls is not a repeat of one row.
  const splitShared = def.splitShared ? splitSharedKeys(rows, def.splitShared.key, def.splitShared.by) : 0;
  const dedupeOn = def.conflictFrom ?? (def.conflict ? def.conflict.split(',') : []);
  const deduped = def.fold ? fold(rows, def.fold) : dedupeOn.length ? dedupe(rows, dedupeOn) : rows;

  // A header naming something the register STAMPS (Call Type on a call
  // register, the list name on a master) is not unrecognised — it is
  // deliberately ignored, because the register is the authority on it. Listing
  // it as unknown made a correct load look wrong.
  return {
    rows: deduped,
    skipped,
    unmatched: headers.filter((h) => !claimed.has(h) && !stamped.has(norm(h)) && !ignored.has(h)
      && !(def.claims ?? []).some((c) => c.heading.test(h.trim()))),
    consumed: headers.flatMap((h) => (def.claims ?? []).filter((c) => c.heading.test(h.trim())).map((c) => `${h.trim()} → ${c.as}`)),
    monthFirst: [...monthFirst],
    stamped: headers.filter((h) => !claimed.has(h) && stamped.has(norm(h))),
    ignored: [...ignored],
    splitShared,
  };
}

// ---------------------------------------------------------------------------
// A BATCH MUST BE ONE SHAPE.
//
// A blank cell leaves its key OFF the row (so a blank cannot overwrite a
// stamped constant, and so a column the file does not fill keeps its database
// default). That is right — but PostgREST turns a batch of objects into ONE
// insert whose column list is the UNION of their keys, and a row that lacks one
// of those keys is then sent as NULL. Not as DEFAULT. NULL.
//
// So `complaint_grouping text not null default ''` was refused the moment one
// row of the DCCR file carried a grouping and another did not — a column that
// would have been filled by its own default had every row simply left it out.
// The error names "row ~1" because that is the first row of the batch, not
// because row 1 is at fault, which is what made it so hard to read.
//
// Filling the gaps in is NOT the fix: `''` would defeat a default that means
// something — `status text not null default 'Pending'` would start storing
// blanks. The fix is to send rows of the same shape together. Each group is one
// insert with its own column list, so an absent column really does take its
// default, and a present one really does carry its value.
//
// Files are regular, so this is normally one group. A file that alternates
// between shapes gets more requests and the same result.
// ---------------------------------------------------------------------------
/** How an "only add new" upload compares a value with what is there: case,
 *  non-breaking spaces and runs of spaces ignored, ends trimmed -- so
 *  "APOLLO  HOSPITAL" in the file is not added beside "Apollo Hospital". */
export const addOnlyKey = (v: unknown): string =>
  String(v ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

/** Splits an "only add new" upload: the rows to add, how many are already in
 *  RITHI, and how many repeat an earlier row of the same file (first kept). A
 *  row with a blank value is neither -- it is left for the write to refuse. */
export function planAddOnly(
  rows: Record<string, unknown>[], column: string, existing: Iterable<unknown>,
): { add: Record<string, unknown>[]; present: number; repeated: number } {
  const have = new Set<string>();
  for (const v of existing) { const k = addOnlyKey(v); if (k) have.add(k); }
  const seen = new Set<string>();
  const add: Record<string, unknown>[] = [];
  let present = 0, repeated = 0;
  for (const r of rows) {
    const k = addOnlyKey(r[column]);
    if (k && have.has(k)) { present++; continue; }
    if (k && seen.has(k)) { repeated++; continue; }
    if (k) seen.add(k);
    add.push(r);
  }
  return { add, present, repeated };
}

export function byColumnSet(rows: Record<string, unknown>[]): Record<string, unknown>[][] {
  if (rows.length < 2) return rows.length ? [rows] : [];
  const groups = new Map<string, Record<string, unknown>[]>();
  rows.forEach((r) => {
    const k = Object.keys(r).sort().join('\u0000');
    const had = groups.get(k);
    if (had) had.push(r); else groups.set(k, [r]);
  });
  return [...groups.values()];
}

// Rows that land on the same database key, added up rather than overwritten.
function fold(
  rows: Record<string, unknown>[],
  by: { key: (r: Record<string, unknown>) => string; sum?: string[] },
): Record<string, unknown>[] {
  const out = new Map<string, Record<string, unknown>>();
  rows.forEach((r) => {
    const k = by.key(r);
    const had = out.get(k);
    if (!had) { out.set(k, r); return; }
    (by.sum ?? []).forEach((f) => { had[f] = (Number(had[f]) || 0) + (Number(r[f]) || 0); });
  });
  return [...out.values()];
}

function dedupe(rows: Record<string, unknown>[], keys: string[]): Record<string, unknown>[] {
  const by = new Map<string, Record<string, unknown>>();
  const out: Record<string, unknown>[] = [];
  rows.forEach((r) => {
    const k = keys.map((x) => String(r[x] ?? '')).join('\u0000');
    // A row missing every part of the key cannot collide with anything, so it
    // is kept rather than collapsed onto the other keyless rows.
    if (!keys.some((x) => String(r[x] ?? '').trim())) { out.push(r); return; }
    by.set(k, r);
  });
  return [...out, ...by.values()];
}

// ---- the registers --------------------------------------------------------

const TEXT = (to: string, ...from: string[]): Col => ({ to, from: [to, ...from] });
// WGP / OGP / CMC / AMC, however the file spelled it. Every register that
// carries a cover uses this rather than TEXT — one of them not doing so is how
// "WARRANTY" and "WGP" ended up as two slices of one pie.
const COVER = (to: string, ...from: string[]): Col => ({ to, from: [to, ...from], clean: coverCode });
// Approved / Auto-Approved / Rejected / Pending, however the sheet spelled
// them; any other word is KEPT, which holds the line at that approver
// (finding 20). Never guessed into a yes or a no.
const APPROVAL = (to: string, ...from: string[]): Col => ({ to, from: [to, ...from], clean: approvalWord });
const DATE = (to: string, ...from: string[]): Col => ({ to, from: [to, ...from], type: 'date' });
const TS = (to: string, ...from: string[]): Col => ({ to, from: [to, ...from], type: 'ts' });
const NUM = (to: string, ...from: string[]): Col => ({ to, from: [to, ...from], type: 'num' });

const CALL_COLS: Col[] = [
  { to: 'ucn', from: ['ucn', 'uc number', 'uc no', 'unique call number'], required: true },
  TEXT('call_number', 'call number', 'call no'),
  // "Registeration" is how the export spells it — matched as written rather
  // than corrected, because the file is what it is.
  DATE('reg_date', 'call registeration date', 'call registration date', 'registration date', 'reg date', 'date of registration', 'timestamp'),
  DATE('complaint_date', 'complaint date'),
  DATE('breakdown_date', 'breakdown date'),
  TEXT('party_name', 'party name', 'customer', 'party'),
  TEXT('city'), TEXT('state'),
  TEXT('product_name', 'product name', 'product', 'model'),
  TEXT('serial', 'product serial number', 'item serial number', 'serial no', 'serial number', 'sr no'),
  COVER('item_status', 'item status'),
  // The "(F)" columns are the FORMULA-maintained ones and are what the register
  // currently holds, so they are listed FIRST and win where a file has both. On
  // the PM export the two agree for complaint and call type, but `Call
  // Allocated To (F)` differs from the plain column on 1,556 of 7,029 rows —
  // the plain one is stale, and preferring it would have allocated those calls
  // to an engineer who no longer has them.
  //
  // Written out rather than built with TEXT(), because TEXT() prepends the
  // COLUMN NAME as the first alias — `standard_complaint` normalises to
  // "standard complaint" and so matched the plain header before the (F) one was
  // ever tried. The helper is a convenience, not a place to hide precedence.
  { to: 'standard_complaint', from: ['standard complaint (f)', 'standard_complaint', 'standard complaint'] },
  { to: 'complaint_reported', from: ['complaint reported (f)', 'complaint_reported', 'complaint reported', 'reported problem'] },
  { to: 'allocated_to', from: ['call allocated to (f)', 'allocated_to', 'call allocated to', 'allocated to', 'engineer'] },
  TEXT('allocated_to_email', 'allocated to email', 'engineer email'),
  TEXT('warranty_number', 'warranty number'),
  DATE('warranty_start', 'warranty start date', 'warranty start'),
  DATE('warranty_end', 'warranty end date', 'warranty end'),
  TEXT('contract_number', 'contract number'),
  DATE('contract_start', 'contract start date', 'contract start'),
  DATE('contract_end', 'contract end date', 'contract end'),
  TEXT('contract_type', 'contract type'),
  TEXT('person_calling', 'person calling'),
  TEXT('public_health_threat', 'public health threat'),
  TEXT('death'), TEXT('serious_incident', 'serious incident'),
  TEXT('mode_of_reporting', 'mode of complaint reporting', 'mode of reporting'),
  TEXT('customer_name', 'customer name'), TEXT('customer_number', 'customer number'),
  TEXT('customer_designation', 'customer designation'), TEXT('email_address', 'email address'),
  DATE('added_on', 'call added on', 'added on'),
  // Last resort on both: the AppSheet forms stamp `Timestamp` when the call was
  // raised, and it is the only registration moment those exports carry.
  TS('reg_at', 'registration date time', 'reg at', 'timestamp'),
];

// EXPORTED so `check:mapping` can hold Bulk Report Mapping’s own alias list
// against this one. The comment beside that list has said "keep the two in
// step" since it was written and NOTHING CHECKED IT — which is the fault this
// project keeps naming: a comment claiming a check exists is the reason
// nobody looks. They had drifted, and it cost a 378-row file (2026-09-22):
// this register reads `Service Report` and that one did not, so every row
// read as "no attachment on this row" and the screen offered to write
// nothing, truthfully and uselessly.
export const REPORT_COLS: Col[] = [
  // The call registers carry their latest visit but no row id of their own, so
  // one is DERIVED from the call and the visit date. It is the same on every
  // run — a generated id would load the file again as new visits — and it stays
  // distinct where a call has more than one visit.
  { to: 'uid', from: ['uid', 'row id', 'unique id', 'key'], required: true,
    derive: (o) => (o.ucn
      ? `IMP-${o.ucn}${o.visit_at ? '-' + String(o.visit_at).slice(0, 19).replace(/[:T-]/g, '') : ''}`
      : '') },
  { to: 'ucn', from: ['ucn', 'uc number'], required: true },
  TEXT('call_number', 'call number'),
  TEXT('call_status', 'call status', 'status'),
  TEXT('pending_reason', 'call pending reason', 'pending reason'),
  TEXT('engineer', 'visiting service engineer', 'engineer name'),
  TEXT('engineer_email', 'email id', 'engineer email'),
  // REQUIRED, and this is a data-integrity rule rather than a convenience: a
  // call is Unattended only until it has a visit row, so loading a row with no
  // visit would mark an unattended call as attended. On the PM register 1,368
  // of 7,038 rows are exactly that — a call with no visit yet.
  { to: 'visit_at', from: ['visit date & time', 'visit date and time', 'visit date', 'date of visit'],
    type: 'ts', required: true },
  // WHEN THE ENTRY WAS MADE, which is not the same as when the visit happened —
  // and it is what decides a call's status. `sync_call_last_visit` (0032) takes
  // the LATEST ENTRY by updated_at, so leaving this to default to the import
  // moment would give all 7,509 rows the same timestamp and let an arbitrary
  // one decide every call.
  TS('updated_at', 'visit entry date', 'entry date', 'updated at'),
  // `Service Report` is what the PM/Installation registers call the attachment.
  // It arrives as an AppSheet path, not a link — Bulk Report Mapping is the way
  // to turn those into Drive links; here it is at least kept rather than lost.
  TEXT('manual_report', 'manual report', 'service report', 'attachment'),
];

// ---------------------------------------------------------------------------
// THE VISIT BEHIND A BULK-LOADED SPARE — the pure half, so it can be TESTED.
//
// 0214 refuses a consumption row whose call has no `reports` entry (the user:
// "No Consumption should be accepted without these Details"). On a bulk load
// that arrived as a failure on ROW 1 with nothing written — correct, and
// useless as an answer, because the visit those rows describe is IN THE FILE:
// `Visit Date & Time` is already mapped onto `created_at` by this register, and
// `Visit Entry Date` falls into `data` with the other unmapped headings.
//
// So the visit is RECORDED rather than the guard evaded, and NOTHING IS
// INVENTED: a call the file gives no date for gets no visit, and its rows are
// held back BY NAME so the rest of the file still loads. That last part is the
// whole gain over the database's refusal, which can only stop everything.
//
// IT LIVES HERE, NOT IN `supabase.ts`, FOR THE `paging.ts` REASON: that module
// reads `import.meta.env`, so no node script can import it and nothing in it
// can be tested as behaviour. `prepareUpload` keeps the two round trips and
// this decides what they should say — `check:uploads` proves it.
// ---------------------------------------------------------------------------
export interface ConsumptionVisitPlan {
  /** One row per UCN to upsert into `reports`, keyed on `uid`. */
  visits: Record<string, unknown>[];
  /** UCNs whose rows must be dropped: no visit, and no date to file one from. */
  holdBack: Set<string>;
  /** What to tell the reader — both halves, in their words. */
  note: string;
}

const squashKey = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '');

export function planConsumptionVisits(
  rows: Record<string, unknown>[],
  haveVisit: Set<string>,
): ConsumptionVisitPlan {
  // ONE VISIT PER UCN, never one per spare line. Three parts fitted on one
  // visit are ONE event; keyed per row they become three visits of the same
  // call, and its status then comes from whichever was written last.
  const wanted = new Map<string, Record<string, unknown>>();
  const noDate = new Set<string>();

  for (const r of rows) {
    const ucn = String(r.ucn ?? '').trim();
    if (!ucn || haveVisit.has(ucn) || wanted.has(ucn)) continue;
    const visitAt = String(r.created_at ?? '').trim();
    if (!visitAt) { noDate.add(ucn); continue; }

    const extra = (r.data ?? {}) as Record<string, unknown>;
    let entry = '';
    let status = '';
    for (const [k, v] of Object.entries(extra)) {
      const t = String(v ?? '').trim();
      if (!t) continue;
      if (squashKey(k) === 'visitentrydate') entry = toIsoTimestamp(t) ?? '';
      if (squashKey(k) === 'callstatus') status = t;
    }

    wanted.set(ucn, {
      // `REPORT_COLS`' OWN CONVENTION, character for character, so loading the
      // same data through Bulk Uploads -> Visit Reports lands on the SAME row
      // rather than a second visit of one call on one day.
      uid: `IMP-${ucn}-${visitAt.slice(0, 19).replace(/[:T-]/g, '')}`,
      ucn,
      call_number: String(r.call_number ?? '').trim(),
      engineer: String(r.engineer ?? '').trim(),
      engineer_email: String(r.engineer_email ?? '').trim(),
      visit_at: visitAt,
      // The file's entry date if it carried one, else the visit date — NEVER
      // `now()`, which would let the moment of the import decide the call's
      // status through `sync_call_last_visit()` (0032 takes the latest ENTRY).
      updated_at: entry || visitAt,
      // BLANK IS NOT NEUTRAL: `open_state` reads a visit with no status as
      // "Report pending". A file that carries one is believed; one that does
      // not leaves the call to that rule rather than to a guess of ours.
      ...(status ? { call_status: status } : {}),
    });
  }

  const holdBack = new Set([...noDate].filter((u) => !wanted.has(u)));
  const dropped = rows.filter((r) => holdBack.has(String(r.ucn ?? '').trim())).length;

  const bits: string[] = [];
  if (wanted.size) {
    bits.push(`${wanted.size} visit${wanted.size === 1 ? '' : 's'} filed from this file\u2019s`
      + ' Visit Date & Time, so the spares have a visit behind them \u2014 they carry a Visit UID'
      + ' now, and any call whose status the file did not give reads as Report pending.');
  }
  if (dropped) {
    const shown = [...holdBack].sort().slice(0, 6).join(', ');
    bits.push(`${dropped} row${dropped === 1 ? '' : 's'} held back \u2014 their call has no visit and`
      + ` the file gives no Visit Date & Time (${shown}`
      + `${holdBack.size > 6 ? `, and ${holdBack.size - 6} more` : ''}).`
      + ' Add that column, or file those visits, and load them again.');
  }
  return { visits: [...wanted.values()], holdBack, note: bits.join(' ') };
}

export const UPLOADS: UploadDef[] = [
  // ---- calls. One table behind three registers; the call type is STAMPED
  // from the register you picked, so a PM sheet cannot land as a field call.
  { key: 'field_calls', label: 'Field Calls', group: 'Calls', table: 'field_calls',
    cols: CALL_COLS, stamp: { call_type: 'FIELD' }, conflict: 'ucn', extraInto: 'extra',
    note: 'Written straight to the field-call table rather than through the `calls` view: a view cannot be upserted, so going through it meant a re-run duplicated every call. The call number and registration date are still stamped by the database.' },
  { key: 'installation_calls', label: 'Installation Calls', group: 'Calls', table: 'installation_calls',
    cols: CALL_COLS, stamp: { call_type: 'INSTALLATION' }, conflict: 'ucn', extraInto: 'extra' },
  { key: 'pm_calls', label: 'PM Calls', group: 'Calls', table: 'pm_calls',
    cols: CALL_COLS, stamp: { call_type: 'P M VISIT' }, conflict: 'ucn', extraInto: 'extra' },

  // ---- visit reports. One table; the register only says which calls they are
  // for, so nothing is stamped.
  { key: 'field_reports', label: 'Field Reports', group: 'Visit Reports', table: 'reports',
    cols: REPORT_COLS, conflict: 'uid', extraInto: 'data', requires: 'Field Calls', splitShared: { key: 'uid', by: 'ucn' },
    note: 'For attaching recovered visits with AppSheet attachments, use Bulk Report Mapping instead — it resolves those to Drive links.' },
  { key: 'installation_reports', label: 'Installation Reports', group: 'Visit Reports', table: 'reports',
    cols: REPORT_COLS, conflict: 'uid', extraInto: 'data', requires: 'Installation Calls',
    splitShared: { key: 'uid', by: 'ucn' } },
  { key: 'pm_reports', label: 'PM Reports', group: 'Visit Reports', table: 'reports',
    cols: REPORT_COLS, conflict: 'uid', extraInto: 'data', requires: 'PM Calls',
    splitShared: { key: 'uid', by: 'ucn' } },

  { key: 'call_requests', label: 'Call Registration Requests', group: 'Calls', table: 'call_requests',
    conflict: 'unique_key', conflictFrom: ['reqid', 'product', 'serial_no'], extraInto: 'extra',
    note: 'The Hotline desk: one row per machine on a request. The file MUST carry the request id (its `ID` column): the database builds the match key from it, so without one every load creates a fresh request and a re-load duplicates the lot. A request that was already registered keeps its UCN, which is what links it to the call.',
    cols: [
      // REQUIRED. `unique_key` is not sent at all — call_requests_biu (0003)
      // rebuilds it from reqid + product + serial on every write, so whatever
      // the file says is overwritten. That is fine while the request id comes
      // from the file, and a disaster when it does not: the database generates
      // one, the key is different every run, and the whole file loads again as
      // new requests. Requiring it turns a silent duplication into "no id".
      { to: 'reqid', from: ['id', 'reqid', 'req id', 'request id'], required: true },
      TS('submitted_at', 'timestamp', 'submitted at', 'request date'),
      TEXT('email', 'e mail id', 'email id', 'email'),
      TEXT('engineer', 'engineer name', 'requested by'),
      TEXT('call_type', 'call type'),
      TEXT('party_name', 'party name', 'customer'),
      TEXT('state'), TEXT('city'), TEXT('address'),
      TEXT('customer_contact_details', 'customer contact details', 'contact person', 'name'),
      TEXT('customer_contact_number', 'customer contact number', 'contact number'),
      TEXT('product', 'product name', 'product'),
      TEXT('serial_no', 'product serial number', 'serial no', 'serial number', 'serial'),
      TEXT('standard_complaint', 'standard complaint'),
      TEXT('reported_problem', 'reported problem', 'complaint reported'),
      TEXT('installation_report', 'installation report'),
      TEXT('kyc', 'kyc'),
      TEXT('call_attended', 'call attended'),
      DATE('attended_date', 'attended date'), DATE('plan_date', 'plan date'),
      TEXT('additional_comments', 'additional comments', 'remarks'),
      // A request already turned into a call carries its UCN; that is the link.
      // The export keeps cancellations in the SAME column ("Request cancel" on
      // 52 of 4,159 rows), so only a UCN-shaped value is taken as one — the rest
      // is kept alongside the row instead of being filed as a call number.
      { to: 'ucn', from: ['ucn number', 'uc number', 'ucn'], when: (v) => /^\d{2}[A-Za-z]\d{2}[A-Za-z]\d{4}$/.test(v) },
      // A UCN means the request became a call: the database (0083) sets
      // Registered on any blank / Pending row that carries one. Derived here as
      // well so the PREVIEW shows what will actually be stored.
      { to: 'status', from: ['status'], derive: (o) => (o.ucn ? 'Registered' : '') },
      TEXT('cancel_reason', 'cancel reason', 'cancellation reason'),
    ] },

  // ---- spares
  { key: 'spare_requests', label: 'Spare Request', group: 'Spares', table: 'spare_requests',
    conflict: 'or_no', requires: 'Field Calls', extraInto: 'extra',
    note: 'One row per request, matched on the OR number — which is also the only thing the lines export has to find its parent by, so load this file first. The table’s own `uid` is left to the database: matching on it instead is what made a re-load stop at "duplicate key … spare_requests_or_no_idx" on the first row. The Spare (1..20) / Qty (1..20) columns are the lines repeated across the row; load them from the Lines file, which carries the approvals and quantities too.',
    cols: [
      // The OR NUMBER identifies a request, in this file and in the lines file,
      // and it has a unique index of its own — so it is the conflict target.
      // `uid` is deliberately NOT sent: rows already here carry one (the sheet's
      // own row id, from an earlier import), and writing over it collided with
      // the or_no index and stopped the file. 0085 fills it in on insert.
      { to: 'or_no', from: ['or no', 'or number', 'request uid'], required: true },
      DATE('or_req_date', 'or req date', 'or date', 'request date'),
      TEXT('req_type', 'req type', 'request type'),
      // REQUIRED (the user, 2026-10-08: "Yes, block uploads with empty
      // engineer"). A request loaded with no engineer books its dispatch to
      // nobody's hand stock (D-158: 45 requests, 68 units); such a row is
      // held back and named instead of written.
      { to: 'engineer', from: ['engineer', 'engineer name'], required: true },
      TEXT('engineer_email', 'engineer email'),
      TEXT('ucn', 'uc number', 'ucn'), TEXT('call_number', 'call number'),
      TEXT('party_name', 'party name'), TEXT('product_name', 'product name'),
      TEXT('serial', 'product serial number', 'serial no', 'serial'),
      TEXT('complaint', 'complaint reported', 'complaint'), COVER('item_status', 'item status'),
      TEXT('handstock_reason', 'reason for handstock request', 'handstock reason'),
      TEXT('remarks', 'additional remarks', 'remarks'), TEXT('status'), TEXT('stage'),
      TS('created_at', 'raised on', 'created at'),
    ] },
  // The approvals are COLUMNS on the line, not registers of their own — so the
  // RM / Commercial / NSM sheets all load here, each filling in its own stage.
  { key: 'spare_request_lines', label: 'Spare Request Lines (+ RM / Commercial / NSM approval)', group: 'Spares',
    table: 'spare_request_lines', conflict: 'line_uid', requires: 'Spare Request', extraInto: 'extra',
    prepare: 'spare-line-parents',
    // A request line asks for something: the database refuses a quantity below 1
    // (0011), and four DROPPED lines in the 2026 export ask for none — requested,
    // dispatched and dropped all zero. Those four failed all 8,571. They are not
    // requests for a spare; held back by name, as the MRN rows that return
    // nothing are.
    reject: (r) => (Number(r.qty ?? 0) < 1
      ? 'the export asks for no quantity — a dropped line, which the register cannot hold'
      : ''),
    note: 'The export\u2019s "ADMIN Approval" is the Commercial stage — that is the column the approval flow reads. Before writing, each line\u2019s OR number is matched to the request holding it; a line whose request is not in RITHI is held back and counted — load the Spare Request file first. (It used to create a request for it, with no engineer, which booked its spares to nobody\u2019s hand stock — D-158.) RM, Commercial and NSM approvals are columns on this row, not separate registers. Load the same file three times if the approvals arrived separately — each pass fills in its own stage.',
    cols: [
      // "OR26724|NO-001" — the export's own line identity.
      { to: 'line_uid', from: ['spare request no|part number', 'line uid', 'line id', 'uid'], required: true },
      // The OR number, which is the request's uid (see the Spare Request note).
      { to: 'request_uid', from: ['or no', 'or number', 'request uid'], required: true },
      // `Spare` is already CODE|Description; built from the two halves otherwise.
      { to: 'part', from: ['spare', 'part', 'part no'], required: true,
        derive: (o) => (o.extra && typeof o.extra === 'object'
          ? (() => {
              const e = o.extra as Record<string, unknown>;
              const c = String(e['Part Number'] ?? '').trim();
              const d = String(e['Part Description'] ?? '').trim();
              return c && d ? `${c}|${d}` : '';
            })()
          : '') },
      { to: 'qty', from: ['requested qty', 'qty', 'quantity'], type: 'num' },
      { to: 'row_no', from: ['row no', 'si number', 'sl no'], type: 'int' },
      APPROVAL('rm_approval', 'rmapproval', 'rm approval'), TEXT('rm_by', 'rm by'),
      TS('rm_at', 'rmapproval date', 'rm approval date', 'rm date'),
      // The sheet's "ADMIN Approval" IS the Commercial stage — that is the
      // column the approval flow reads (spareflow.ts); `admin_approval` is a
      // legacy field nothing acts on.
      APPROVAL('commercial_approval', 'admin approval', 'commercial approval'),
      TEXT('commercial_by', 'commercial by'),
      TS('commercial_at', 'admin approval date', 'commercial date'),
      APPROVAL('nsm_approval', 'nsm approval'), TEXT('nsm_by', 'nsm by'),
      TS('nsm_at', 'nsm approval date', 'nsm date'),
      TEXT('stores_status', 'stores status'), TEXT('stage'), TEXT('status'),
      TEXT('reject_reason', 'reject reason'), TEXT('rejected_stage', 'rejected stage'),
      TEXT('stock_out_no', 'so no', 'stock out no'),
      TEXT('dc_number', 'dc number'), TEXT('courier'),
      TS('dispatched_at', 'so date', 'dispatched date'),
      NUM('dispatched_qty', 'dispatched qty'), NUM('received_qty', 'received qty'),
    ] },
  { key: 'spare_dispatches', label: 'Stock Out Register', group: 'Spares', table: 'spare_dispatches',
    conflict: 'uid', requires: 'Spare Request Lines',
    cols: [
      { to: 'uid', from: ['uid', 'stock out no', 'dc number'], required: true },
      TEXT('dc_number', 'dc number'), DATE('dc_date', 'dc date'),
      TEXT('engineer'), TEXT('engineer_email', 'engineer email'),
      TEXT('courier'), TEXT('remarks'),
      { to: 'line_count', from: ['line count'], type: 'int' }, NUM('total_qty', 'total qty'),
      TEXT('dispatched_by', 'dispatched by'), TS('dispatched_at', 'dispatched at', 'dispatch date'),
    ] },
  { key: 'spare_consumption', label: 'Consumption', group: 'Spares', table: 'spare_consumption',
    requires: 'Field Calls', extraInto: 'data', conflict: 'source_ref_key', conflictFrom: ['source_ref'],
    // THE VISIT IS FILED FROM THE FILE'S OWN DATES, BEFORE THE SPARES.
    //
    // 0214 refuses a spare booked against a call nobody has visited (the user:
    // "No Consumption should be accepted without these Details"), and a bulk
    // load hit that on ROW 1 with nothing written -- correct, and useless as an
    // answer, because the visit those rows describe is right there in the file:
    // `Visit Date & Time` is the column this upload already maps onto
    // `created_at`, and `Visit Entry Date` lands in `data`.
    //
    // So the visit is RECORDED rather than the guard evaded. Nothing is
    // invented: a row whose file gives no visit date is held back BY NAME and
    // the rest of the file loads, which is the one thing the all-or-nothing
    // refusal could not do.
    prepare: 'consumption-visits',
    note: 'Matched on the export\u2019s own row id, so re-loading a corrected sheet updates those lines rather than adding them again. GRIR / Traceability is carried through — it is which part was actually fitted, not just which kind. A call with no visit yet has one FILED FROM THIS FILE\u2019s Visit Date & Time before the spares are written (0214 refuses a spare with no visit behind it); a row that gives no visit date is held back and named, and the rest still loads.',
    cols: [
      { to: 'part', from: ['spares used', 'part', 'part no', 'spare'], required: true },
      // `Consumed Qty` is the authoritative one where both are present.
      { to: 'qty', from: ['consumed qty', 'qty', 'quantity'], type: 'num', required: true },
      { to: 'source_ref', from: ['uid', 'row id', 'unique id'] },
      TEXT('ucn', 'uc number', 'ucn'), TEXT('call_number', 'call number'),
      TEXT('engineer', 'visiting service engineer', 'engineer'),
      TEXT('engineer_email', 'e mail id', 'email id', 'engineer email'),
      TEXT('grir', 'grir traceability', 'grir / traceability', 'grir', 'traceability'),
      TEXT('remarks'), TEXT('recorded_by', 'recorded by'),
      TS('created_at', 'visit date & time', 'consumed on', 'date'),
    ] },
  { key: 'material_returns', label: 'MRN Register', group: 'Spares', table: 'material_returns', extraInto: 'extra',
    // `source: import` is what 0039 already looks for: a return that HAPPENED is
    // not refused for leaving the engineer short, because the issues that
    // covered it may be in a file that is not loaded yet. The register simply
    // never stamped it, so every historical MRN was refused.
    stamp: { source: 'import' },
    // The database refuses a return of nothing, and 7 such rows failed the whole
    // 602-row batch. They are not returns; held back by name.
    reject: (r) => (Number(r.good_qty ?? 0) + Number(r.defective_qty ?? 0) > 0
      ? '' : 'nothing returned — good and defective are both zero'),
    note: 'The returns register as exported. `Item Details` is the part — `Part Details` in the same export is a spreadsheet formula with the quantities glued on the end, and is not read. The export has no unique row id (its SI Number repeats), so load it once.',
    cols: [
      // `Item Details` is Item Code|Item Name, which is how a part is stored.
      { to: 'part', from: ['item details', 'part details clean', 'part', 'part no', 'spare'], required: true,
        derive: (o) => (o.item_code && o.item_name ? `${o.item_code}|${o.item_name}` : '') },
      TEXT('item_code', 'item code'), TEXT('item_name', 'item name'),
      TEXT('mrn_no', 'mrn no'), DATE('mrn_date', 'mrn date'),
      TEXT('engineer', 'engineer name', 'engineer'),
      TEXT('engineer_email', 'user email', 'engineer email'),
      TEXT('uid', 'si number', 'reference'),
      { to: 'row_no', from: ['row no', 'si no'], type: 'int' },
      NUM('good_qty', 'good qty', 'good'), NUM('defective_qty', 'defective qty', 'defective'),
      TEXT('customer_name', 'customer name', 'customer'), TEXT('report_no', 'report no'),
      TEXT('removed_from_equipment', 'removed from equip', 'removed from equipment'),
      TEXT('handstock_note', 'handstock'),
      TEXT('remarks'),
      TS('returned_at', 'timestamp', 'returned at'),
    ] },
  { key: 'stock_transfers', label: 'Stock Transfer Register', group: 'Spares', table: 'stock_transfers',
    // `source: Import` marks a transfer that already happened, which the stock
    // check lets past: it cannot be refused for leaving the sender short when
    // the issues that covered it are in a file that is not loaded yet (0089).
    conflict: 'uid', extraInto: 'extra', stamp: { source: 'import' },
    // The database refuses a transfer to the same engineer, and one such row
    // failed the whole batch. Held back by name instead — and it is genuinely
    // not a transfer.
    reject: (r) => {
      const a = String(r.from_engineer ?? '').trim().toLowerCase();
      const b = String(r.to_engineer ?? '').trim().toLowerCase();
      return a && a === b ? `from and to are the same engineer (${String(r.from_engineer ?? '')})` : '';
    },
    cols: [
      { to: 'uid', from: ['stock transfer number', 'uid', 'transfer no'], required: true },
      { to: 'from_engineer', from: ['from engineer', 'from'], required: true },
      { to: 'to_engineer', from: ['to engineer', 'to'], required: true },
      DATE('transfer_date', 'transfer date', 'timestamp', 'date'),
      TEXT('remarks', 'additional remarks', 'remarks'), TEXT('status'),
    ] },
  { key: 'stock_transfer_lines', label: 'Stock Transfer Lines', group: 'Spares', table: 'stock_transfer_lines',
    // A line whose transfer is not in the register cannot be loaded: the two
    // same-engineer rows the register holds back take their lines with them,
    // and one of those failed the first batch of 500. Held back by name.
    prepare: 'stock-transfer-parents',
    requires: 'Stock Transfer Register',
    note: 'No natural key — a re-run ADDS rows rather than correcting them.',
    cols: [
      { to: 'transfer_uid', from: ['transfer uid', 'uid', 'stock transfer number'], required: true },
      { to: 'part', from: ['part', 'part no', 'spare'], required: true },
      { to: 'qty', from: ['qty', 'quantity'], type: 'num', required: true },
      { to: 'row_no', from: ['row no', 'si number'], type: 'int' },
    ] },

  { key: 'handstock_opening', label: 'Opening Stock — a pool you have prepared', group: 'Spares',
    table: 'handstock_opening', conflict: 'engineer_key,part_code,source_key',
    prepare: 'handstock-engineers',
    conflictFrom: ['engineer', 'part', 'source'],
    note: 'For a pool you have PREPARED — one row per engineer + part + quantity, with a Source you give it. If you have the WinMax export itself, with its User Name / Item Code / Good Balance columns, use “Opening Stock — the WinMax export” below: this register cannot read that file and will hold back every row. The hand stock that pre-dates the movement history. Each pool is ADDITIVE and sits alongside the others — WinMax HS (struck June 2022), then 22 H2, 23, 24, 25. Give every row its Source: re-loading a corrected sheet replaces THAT pool rather than adding a second one, and an unlabelled balance cannot be audited.',
    cols: [
      { to: 'engineer', from: ['engineer', 'engineer name'], required: true },
      { to: 'part', from: ['part', 'part no', 'spare', 'item detail'], required: true },
      { to: 'qty', from: ['qty', 'quantity', 'stock', 'stock level', 'balance'], type: 'num', required: true },
      { to: 'source', from: ['source', 'pool', 'stock level name', 'period'], required: true },
      DATE('as_of', 'as of', 'as on', 'date'),
      TEXT('remarks'),
    ] },

  // HAND STOCK RECONCILIATION (0468): the physically verified count, several
  // engineers at once. Each row resets ONE engineer + part; parts not in the
  // file keep their figure. Inserted, never upserted: a count is a record, and
  // counting a part again is a new count, the latest of which wins. Who and
  // when are stamped by the database (the time of the upload), as on screen.
  { key: 'handstock_reconciliation', label: 'Hand Stock Reconciliation — physical count', group: 'Spares',
    table: 'handstock_reconciliations',
    // On Hand Stock, beside Reconcile (the user, 2026-11-13: "Bulk Upload -
    // Move it to Handstock Screen Itself").
    home: '/handstock',
    prepare: 'handstock-engineers',
    stamp: { source: 'Upload' },
    // THE DATE OF THE COUNT (0483, the user, 2026-11-13: "it needs to Collect
    // the Date of Reco"): a date AND time picked on the screen for the whole
    // file, and a Reco Date column overriding it per row. A file value with no
    // time of day is held back rather than read as midnight.
    asks: [{ to: 'reconciled_at', label: 'Reco date & time', type: 'datetime', required: true, fallback: true,
      hint: 'when the physical count was taken; a Reco Date & Time column in the file overrides it for that row.' }],
    finish: (row) => {
      const raw = String(row.reconciled_at ?? '').trim();
      if (!raw) { delete row.reconciled_at; return; }
      const iso = hasTimeOfDay(raw) ? toTs(raw) : null;
      if (iso) row.reconciled_at = iso;
      else row._reco_bad = hasTimeOfDay(raw) ? `Reco Date "${raw}" is not a date` : `Reco Date "${raw}" has no time — give date and time, e.g. 13/11/2026 10:30`;
    },
    reject: (row) => {
      const bad = row._reco_bad ? String(row._reco_bad) : '';
      delete row._reco_bad;
      return bad;
    },
    // ONE BATCH NUMBER PER UPLOAD, so a wrong file can be deleted as a whole.
    batch: 'upload_batch',
    // ONE COUNT PER LINE AND MOMENT (0484): every row takes the picked time
    // unless the file dates it, so a line given twice collides.
    uniqueIn: {
      key: (r) => `${String(r.engineer ?? '').trim().toLowerCase()}|${String(r.part ?? '').split('|')[0].trim().toUpperCase()}|${String(r.reconciled_at ?? '')}`,
      label: (r) => `${String(r.part ?? '').split('|')[0].trim().toUpperCase()} for ${String(r.engineer ?? '').trim()}`,
    },
    note: 'The physically verified hand stock — one row per engineer + part counted, with the Physical Qty. Each row becomes that line\u2019s count AT THE RECO DATE AND TIME (picked here, or a Reco Date & Time column in the file for that row), signed with your name: anything entered for that engineer and part BEFORE that moment is no longer counted (it stays on its own register as history), and anything entered after it counts as usual. A part not in the file keeps its figure. Needs the Reconcile hand stock permission. A count dated before a later count of the same line is refused. Every upload gets a batch number: a wrong upload, or one wrong count, is deleted on Hand Stock \u2192 Counts, and the stock goes back to what it was. ONLY ACTIVE USERS OF THE USER MASTER are loaded; the names left out are named before anything is written. Give each engineer + part only once in a file: if it appears twice, the rows are refused when they reach the database together, and otherwise the later row becomes the count.',
    cols: [
      { to: 'engineer', from: ['engineer', 'engineer name', 'user name'], required: true },
      { to: 'part', from: ['part', 'part no', 'spare', 'item detail'], required: true },
      { to: 'physical_qty', from: ['physical qty', 'physical quantity', 'physical count', 'counted', 'qty', 'quantity'], type: 'num', required: true },
      // Read as TEXT so `finish` can see whether a time was given.
      { to: 'reconciled_at', from: ['reco date & time', 'reco date and time', 'reco date', 'reconciliation date', 'reconciled at', 'count date', 'date of reco'] },
      TEXT('remarks'),
    ] },

  { key: 'spare_consumption_history', label: 'Consumption — historical (pre-2026)', group: 'Spares',
    table: 'spare_consumption_history', conflict: 'source_key,ref', conflictFrom: ['source', 'ref'],
    extraInto: 'data',
    note: 'The consumption that pre-dates this system. It is NOT capped and NOT reconciled — it is the record of what happened, not a control point — and it consolidates into Stock Levels alongside the opening pools. Give every row a Source, and a Ref from that source where you have one: without a Ref a re-run cannot match the row and would add it again.',
    cols: [
      { to: 'engineer', from: ['engineer', 'engineer name'], required: true },
      { to: 'part', from: ['part', 'part no', 'spare', 'item detail'], required: true },
      { to: 'qty', from: ['qty', 'quantity', 'consumed'], type: 'num', required: true },
      { to: 'source', from: ['source', 'pool', 'period', 'data set'], required: true },
      // Required: without it a re-run cannot match the row and would load it again.
      { to: 'ref', from: ['ref', 'row id', 'unique id', 'reference'], required: true },
      TS('consumed_at', 'consumed on', 'date', 'consumption date', 'visit date'),
      TEXT('ucn'), TEXT('call_number', 'call number'), TEXT('party_name', 'party name'),
      TEXT('remarks'),
    ] },

  // The ISSUE side of the historical record, and the other half of
  //     WinMax HS + SO + ST received - Consumption - ST sent - MRN.
  { key: 'spare_issues', label: 'Stock Out — all years', group: 'Spares', table: 'spare_issue_history',
    conflict: 'source_key,ref', conflictFrom: ['source', 'ref'], extraInto: 'data',
    stamp: { source: 'Stock out' },
    // The export has rows dispatched as zero — nothing left the store, so
    // nothing entered a hand. The table refuses them; held back by name.
    reject: (r) => (Number(r.qty ?? 0) > 0 ? '' : 'nothing was dispatched on this row'),
    note: 'Every spare ever issued, from the stock-out export. It is NOT capped, and a spare already counted through its 2026 request line is NOT counted again — the view tests the line id, so loading this whole file alongside the 2026 register is safe in either order. Matched on SO number + line, so a re-run corrects; the export has 35 rows that repeat that pair and they fold into one.',
    cols: [
      { to: 'engineer', from: ['to', 'engineer name', 'engineer'], required: true },
      // `Spare` where the export has it; otherwise the two halves it does.
      { to: 'part', from: ['spare', 'part', 'item detail'], required: true,
        derive: (o) => {
          const e = (o.data ?? {}) as Record<string, unknown>;
          const c = String(e['Part Number'] ?? '').trim();
          const d = String(e['Part Description'] ?? '').trim();
          return c && d ? `${c}|${d}` : c;
        } },
      { to: 'qty', from: ['dispatched qty', 'qty', 'quantity'], type: 'num', required: true },
      TS('issued_at', 'so date', 'dispatch date', 'stock out date'),
      TEXT('so_no', 'so no', 'stock out no', 'so number'),
      { to: 'line_uid', from: ['spare request no|part number', 'line uid'] },
      // The SO and the line identify the row in the export.
      { to: 'ref', from: ['ref', 'row id'], required: true,
        derive: (o) => `${String(o.so_no ?? '').trim()}|${String(o.line_uid ?? '').trim()}` },
      TEXT('remarks', 'address'),
    ] },

  // The WinMax balance struck at the cutover, which is where the record starts.
  { key: 'handstock_winmax', label: 'Opening Stock — the WinMax export, as exported', group: 'Spares',
    table: 'handstock_opening', conflict: 'engineer_key,part_code,source_key',
    conflictFrom: ['engineer', 'part', 'source'], extraInto: 'data',
    stamp: { source: 'WinMax HS', as_of: '2022-06-09' },
    prepare: 'handstock-engineers',
    note: 'The WinMax export exactly as it comes — User Name, Item Code, Item Name, Good Balance, Defective Balance. Nothing to prepare. The WinMax balance as it stood when the sheet era began. ONLY THE GOOD BALANCE is the opening stock: the Defective and Missing balances are not counted, and a row with no Good Balance opens at 0 rather than being left out. Re-loading a corrected sheet replaces this pool rather than adding a second one. ONLY ACTIVE USERS OF THE USER MASTER ARE LOADED: the export\u2019s User Name column also holds dealers and customers, and hand stock is what an engineer carries. The names left out are named before anything is written.',
    cols: [
      { to: 'engineer', from: ['user name', 'engineer name', 'engineer'], required: true },
      { to: 'part', from: ['part', 'item detail', 'spare'], required: true,
        derive: (o) => {
          const e = (o.data ?? {}) as Record<string, unknown>;
          const c = String(e['Item Code'] ?? '').trim();
          const d = String(e['Item Name'] ?? '').trim();
          return c && d ? `${c}|${d}` : c;
        } },
      // THE GOOD BALANCE ONLY (the user, 2026-10-12: "Only the Good balance
      // should be taken as WinMax opening Balance"). It used to add the
      // Defective Balance -- MP-010 / SUNIL KUMAR.K.V opened at 170 from a
      // Good Balance of nothing and a Defective Balance of 170 (D-161). The
      // Defective and Missing balances stay in `data`, as the file had them.
      // A BLANK GOOD BALANCE IS 0 AND THE ROW IS KEPT (the user, 2026-10-12:
      // "If the Good Qty is 0 in the WinMax Opening, keep it as 0, dont skip
      // it"). The sheet writes a zero Good Balance as an empty cell -- 2,443 of
      // its 4,731 rows -- so empty is the case this is about.
      { to: 'qty', from: ['good balance', 'qty', 'quantity', 'balance'], type: 'num', required: true,
        always: true,
        derive: (o) => Number(o.qty ?? 0) || 0 },
      DATE('as_of', 'as of', 'as on', 'date'),
      TEXT('remarks'),
    ],
    // Hand stock is keyed on the part CODE, and two WinMax lines can share one
    // (ACC-081 is both tubings). One balance, so they are ADDED, not replaced.
    fold: {
      key: (r) => `${String(r.engineer ?? '').trim().toLowerCase()}|`
        + `${String(r.part ?? '').split('|')[0].trim().toLowerCase()}|`
        + `${String(r.source ?? '').trim().toLowerCase()}`,
      sum: ['qty'],
    },
  },

  // The yearly consumption exports: one register, four files.
  { key: 'consumption_yearly', label: 'Consumption — yearly export (pre-2026)', group: 'Spares',
    table: 'spare_consumption_history', conflict: 'source_key,ref', conflictFrom: ['source', 'ref'],
    extraInto: 'data',
    note: 'The 22 H2 / 23 / 24 / 25 consumption reports as exported. The Source is taken from each row\u2019s own Visit ENTRY date, so a visit entered in January for December lands in the year it was entered — the year the file is. Rows are matched on their position in the file, so re-loading the same file corrects rather than duplicates.',
    cols: [
      { to: 'engineer', from: ['visiting service engineer', 'engineer name', 'engineer'], required: true },
      { to: 'part', from: ['spares used', 'spares used (1)', 'part', 'spare'], required: true },
      { to: 'qty', from: ['consumed qty', 'qty', 'qty (1)', 'quantity'], type: 'num', required: true },
      TS('consumed_at', 'visit date & time', 'visit date'),
      TEXT('ucn', 'uc number'), TEXT('call_number', 'call number', 'call no'),
      TEXT('party_name', 'customer', 'party name'),
      // The file is a year, and the ENTRY date is what put a row in it.
      { to: 'source', from: ['source', 'data set'],
        derive: (o) => {
          const e = (o.data ?? {}) as Record<string, unknown>;
          const d = parseAnyDate(String(e['Visit Entry Date'] ?? '')) ?? parseAnyDate(String(o.consumed_at ?? ''));
          return d ? `Consumption ${d.getFullYear()}` : '';
        } },
      // The row's POSITION in the file keeps it unique within one load, and the
      // call and part keep it unique BETWEEN loads. Position alone was not
      // enough: 77 rows of the 2023 file were entered in January for December
      // work, so they take Source 2024 and collided with rows 1..77 of the 2024
      // file — one overwrote the other and 77 real consumptions disappeared.
      { to: 'ref', from: ['ref', 'row id'],
        derive: (o, i) => `${i + 1}|${String(o.ucn ?? '').trim()}|${String(o.part ?? '').split('|')[0].trim()}` },
      TEXT('remarks'),
    ] },

  // ---- quality
  // ---------------------------------------------------------------------------
  // THE QMS MASTER LIST (0265). The user, 2026-09-30: "bulk upload on QMS
  // Documents. 99% it will be a One Time Activity, the QMS Department has a
  // Specific format to maintain the MasterList" -- the list with each
  // document's Drive URL (the files are already on Drive).
  //
  // KEYED ON DOCUMENT NUMBER + REVISION (documents.doc_key), so re-loading a
  // corrected list CORRECTS those rows; a new revision is a new row, as on the
  // QMS Documents screen. The department's own headings that have no column
  // here are kept in `extra` under their own spelling, never dropped.
  // A document loaded this way assigns NO training -- a one-time load of the
  // whole shelf is not a new issue; assign training on the Training screen.
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  // TECHNICAL / SERVICE NOTES (0272). The user, 2026-09-30, with the Drive
  // listing of the Technical Note folder: "Normalise this for bulk upload".
  // KEYED ON THE DRIVE LINK (documents.url_key): a note has no controlled
  // number + revision, and one number can be filed under two products. The
  // listing's other columns (Folder Path, Created, Last Modified, File ID...)
  // are kept with the note under their own headings.
  // ---------------------------------------------------------------------------
  { key: 'service_notes', label: 'Technical / Service Notes', group: 'Quality', table: 'documents',
    extraInto: 'extra', conflict: 'url_key', conflictFrom: ['url'], stamp: { kind: 'service_note' },
    note: 'One row per note: Title, Product (as the Product Database spells it; several products comma-separated, e.g. "MONNAL T60, MONNAL T75"), the Drive Link, and optionally Dated (the note\u2019s own date, which decides the Latest tag per product), Document No, Revision, Tags, Notes and the Drive listing\u2019s Created, Last Modified and Last Modified By — shown on the shelf as Added, Updated and Added By. Matched on the Drive link, so a corrected list updates those notes instead of adding them again. Every other column is kept with the note under its own heading.',
    cols: [
      { to: 'title', from: ['title', 'name', 'document title', 'note title'], required: true },
      TEXT('product', 'product', 'product name', 'model'),
      { to: 'url', from: ['drive url', 'link', 'url', 'drive link', 'file link'], required: true },
      TEXT('doc_no', 'document no', 'doc no', 'note no', 'tn no'),
      TEXT('revision', 'rev', 'rev no', 'revision no', 'version'),
      DATE('effective_date', 'effective date', 'issue date'),
      // The note's own date (0354): orders the shelf and decides Latest.
      DATE('dated', 'dated', 'note date'),
      TEXT('file_name', 'file name', 'filename'),
      TEXT('tags', 'tags', 'tag'),
      TEXT('notes', 'remarks', 'comments'),
      // WHAT DRIVE SAYS ABOUT THE FILE (0299, the user: "it has to reflect the
      // Meta data from Drive"). The shelf shows these as Added, Updated and
      // Added By; RITHI's own created_at / updated_at stay the audit trail.
      // A wall clock, read LOCAL like every other upload -- the time Drive showed.
      TS('source_created_at', 'created', 'created on', 'date created', 'created date'),
      TS('source_modified_at', 'last modified', 'modified', 'date modified', 'last modified date', 'modified on'),
      TEXT('source_modified_by', 'last modified by', 'modified by'),
    ] },
  { key: 'qms_master_list', label: 'QMS Documents (Master List)', group: 'Quality', table: 'documents',
    extraInto: 'extra', conflict: 'doc_key', conflictFrom: ['doc_no', 'revision'], stamp: { kind: 'qms' },
    note: 'One row per QMS document: its Document No, Title, Revision, Effective Date and the Drive URL of the file. Matched on Document No + Revision, so a corrected list updates those rows instead of adding them again, and a new revision is a new entry. Every other column of your Master List is kept with the document under its own heading. Loading does not assign training — do that on the Training screen.',
    cols: [
      { to: 'doc_no', from: ['document no', 'document no.', 'doc no', 'doc no.', 'document number', 'doc number', 'sop no', 'document id', 'doc id'], required: true },
      { to: 'title', from: ['title', 'document title', 'document name', 'doc title', 'name', 'description'], required: true },
      TEXT('revision', 'rev', 'rev no', 'rev. no.', 'revision no', 'revision no.', 'version', 'issue no'),
      DATE('effective_date', 'effective date', 'eff date', 'effective from', 'date of issue', 'issue date'),
      { to: 'url', from: ['drive url', 'url', 'link', 'drive link', 'file link', 'document link'], required: true },
      TEXT('file_name', 'file name', 'filename'),
      TEXT('notes', 'remarks', 'comments'),
      // NOT 'status': a Master List's Status reads Released / Obsolete /
      // Superseded, and a word the bool reader cannot read stays TRUE -- an
      // obsolete SOP would come in active. Status is kept in `extra` as written.
      { to: 'active', from: ['active', 'active?'], type: 'bool' },
    ] },
  // THE INSTALLATION'S WARRANTY DECISION (0332, the user, 2026-10-03: "I have
  // details for calls from 2018, I will upload it in one go"). One row per
  // installation call, matched on the UCN so a corrected file updates rather
  // than adds. The headings below are the table's own and the obvious
  // spellings; the user's file's exact headings are mapped when they are
  // given. The warranty START and END are NOT loaded: the database works them
  // out from the choice and the solved date and writes them back.
  // OLD INSTALLATION DETAILS (0530, the user, 2026-12-10: "i want to upload
  // this as a Separate Data for old Calls ... Name it Old Installation Details
  // used for Warranty Start Date"): its own table, never RITHI's
  // installation_warranty_starts, so an upload cannot replace an installation
  // reported here. The Product Database reads both. No Call Status filter --
  // the user does not put open calls in this file.
  { key: 'installation_warranty', label: 'Old Installation Details used for Warranty Start Date', group: 'Cover',
    table: 'old_installation_details', extraInto: 'extra', conflict: 'ucn_key', conflictFrom: ['ucn'],
    // A RE-UPLOAD REPLACES THE WHOLE ROW (the user, 2026-12-10: "For existing
    // record - replace it.. whole row"): a heading the file carries with an
    // empty cell EMPTIES that column. A row whose key the file does not carry
    // is never touched -- and RITHI's own installations are in another table.
    blanksClear: true,
    note: 'Old installation calls from AppSheet, kept apart from the installations reported in RITHI \u2014 an upload here never changes those, and the Product Database reads both (on the same day, RITHI\u2019s own installation counts first). One row per installation call, from 2018 onwards. Warranty Start Date? says where that machine\u2019s warranty starts: "Installation Call Solved Date" makes the Product Database warranty of that product + serial start on the Call Solved Date and end one warranty period (from its Warranty Sale Entry) later; "Invoice Date" keeps the start on the PO / Warranty Sale Entry. The resulting start and end are worked out by the system and shown on the row \u2014 they are not loaded from the file. Matched on the UCN, so re-loading a corrected file updates those rows. Every other column is kept on the row. RE-UPLOADING REPLACES THE WHOLE ROW: for an old installation already loaded, the file\u2019s values replace it, and a cell left empty empties that field. A row the file does not carry is never touched.',
    cols: [
      { to: 'ucn', required: true, from: ['ucn', 'uc number', 'uc no', 'call no'] },
      TEXT('call_number', 'call number', 'wi number', 'installation call number'),
      { to: 'product_name', required: true, from: ['product_name', 'product name', 'item name', 'product'] },
      { to: 'serial', required: true, from: ['serial', 'product serial number', 'serial no', 'serial number', 'item serial number'] },
      TEXT('party_name', 'party name', 'customer name', 'party'),
      DATE('reg_date', 'registration date', 'call registration date', 'reg date', 'complaint date'),
      TEXT('warranty_choice', 'warranty start date?', 'warranty start date basis', 'warranty start'),
      TS('call_solved_at', 'call solved date & time', 'call solved date and time', 'call solved date', 'solved date', 'installation date'),
      TEXT('engineer', 'visiting service engineer', 'service engineer', 'engineer name', 'engineer', 'installed by'),
      TS('visit_at', 'visit date & time', 'visit date and time', 'visit date'),
      // When the solving visit was ENTERED — what Product Database 3.0 dates
      // this installation by against the sale and the transfer (0529).
      TS('visit_entry_at', 'visit entry date', 'visit entry date & time'),
      TEXT('remarks', 'remarks if any', 'remarks', 'installation/pm/field-remarks if any'),
      // EVERY OTHER HEADING OF THE EXPORT, a column of its own (0530, the user,
      // 2026-12-10: "all Fields should be Columns"). Its Warranty Start /
      // Period / End go to export_* columns as written: warranty_start and
      // warranty_end are the system's result and are never loaded. The export
      // repeats "Item Details"; csv.ts names the second "Item Details [2]".
      TEXT('item_details', 'item details'),
      TEXT('item_details_2', 'item details [2]'),
      TS('entry_timestamp', 'timestamp'),
      TEXT('city', 'city'), TEXT('state', 'state'),
      // One cover vocabulary everywhere (0208): WGP / OGP / CMC / AMC.
      COVER('item_status', 'item status'),
      TEXT('sa_number', 'sa number', 'sa no'),
      DATE('old_warranty_start', 'warranty start date (old)'),
      DATE('old_warranty_end', 'warranty end date (old)'),
      TEXT('call_type', 'call type'),
      TEXT('standard_complaint', 'standard complaint'),
      TEXT('complaint_reported', 'complaint reported'),
      TEXT('call_allocated_to', 'call allocated to'),
      DATE('export_warranty_start', 'warranty start date'),
      NUM('export_warranty_years', 'warranty period (in years)'),
      DATE('export_warranty_end', 'warranty end date'),
      NUM('pm_visits', 'pm visits'),
      TEXT('item_code', 'item code'),
      TEXT('product_details', 'product details'),
      TEXT('sold_through', 'sold through'),
      TEXT('call_status', 'call status'),
      TEXT('report', 'report'),
      TEXT('report_available', 'report available?', 'report available'),
    ] },
  { key: 'feedback', label: 'Customer Feedback', group: 'Quality', table: 'feedback',
    requires: 'Field Calls', extraInto: 'answers', conflict: 'ucn_key', conflictFrom: ['ucn'],
    // `imported_from` marks every row as migrated (0190), so the register can
    // show the loaded ones apart from the ones recorded here — and so a figure
    // drawn from both can report the split (URS-037).
    stamp: { imported_from: 'v2Feedback export' },
    note: 'Takes the v2Feedback export. The answers are kept as given — every column not named below becomes one. MATCHED ON THE UCN, one feedback per call, so re-loading a corrected export updates those rows rather than adding the file again. A row with no UCN is not loaded: feedback that names no call cannot be filed against one. The register\u2019s Date is the export\u2019s own "Visit Entry Date", never the day it was uploaded.',
    cols: [
      // "UC Number" is what the v2Feedback export says, and only 'ucn' was
      // listed — so every one of its 24,752 rows was held back as missing a
      // UCN, which reads as the file being wrong rather than the register.
      { to: 'ucn', required: true, from: ['ucn', 'uc number', 'uc no', 'crn no', 'call no'] },
      TEXT('call_number', 'call number'), TEXT('call_type', 'call type'),
      TEXT('engineer', 'visiting service engineer', 'service engineer', 'engineer name'),
      TEXT('engineer_email', 'engineer email'),
      TEXT('party_name', 'party name', 'customer name'), TEXT('state'),
      TEXT('product_name', 'product name'),
      TEXT('serial', 'product serial number', 'serial no', 'serial number'),
      TEXT('complaint', 'complaint reported', 'standard complaint'),
      // The export writes "Visit Date & Time". Loose matching drops the
      // punctuation but keeps the word, so 'visit date' alone never reached it.
      TS('visit_at', 'visit date & time', 'visit date and time', 'visit date'),
      // THE FEEDBACK'S OWN DATE, and the one the register shows. Reported
      // 2026-09-14: every uploaded feedback read as 14-Sep-2026, because the
      // screen showed `created_at` — when the ROW was written — and this column
      // did not exist. It was never lost: `extraInto` had been keeping it under
      // its own heading, which is what let 0190 backfill twenty-four thousand
      // rows instead of asking for the file again.
      TS('entry_at', 'visit entry date', 'feedback date', 'entry date', 'timestamp'),
    ] },
  // ---------------------------------------------------------------------------
  // THE FIELD FAILURE REGISTER, BACK TO 2016 — AND EVERY YEAR IS A DIFFERENT
  // SHEET (the user, 2026-09-13: "I think every year it has a Different Format
  // -- But it needs to be able to merge all into 1 Table").
  //
  // SO THIS IS BUILT NOT TO NEED THE FORMATS IN ADVANCE. Three things carry it:
  //
  //  * MANY NAMES PER COLUMN. Each `from` list holds every heading that year's
  //    sheet might use for the same thing, matched case- and space-insensitively
  //    through headers.ts. A year that says "Hospital Name" and one that says
  //    "Customer Name" land in the same column.
  //  * `extraInto: 'extra'` — ANYTHING NOT RECOGNISED IS KEPT ON THE ROW rather
  //    than dropped. This is the whole answer to "a different format": an
  //    unknown column is not a loss, it is a column nobody has named yet. The
  //    upload screen LISTS what it kept that way, so the next thing to do is
  //    always visible.
  //  * `conflict: 'ffr_no'` — the number is the record's identity and it is
  //    unique, so re-loading a corrected year updates those reports instead of
  //    adding them a second time. Load the years in any order, as many times as
  //    it takes.
  //
  // WHAT IS DELIBERATELY NOT MAPPED: the sheet's AutoCrat columns (Merged Doc
  // ID, Document Merge Status, Add Attachments, Raise CAPA, EO). They exist to
  // make a spreadsheet behave like an application, and the application is here
  // now. They fall into `extra` rather than being named, so nothing is lost and
  // nothing pretends to be a field of this register.
  //
  // `imported_from` marks every row as migrated (0179), so a figure over the
  // register can report the split between the years that were typed into a
  // spreadsheet and the reports this system raised. And ffr_stamp leaves
  // `raised_by` NULL on an imported row — the sheet's "Raised by" is a name,
  // not a user account, and linking it to whoever ran the upload would say a
  // 2016 report was raised by somebody who had not seen it.
  // ---------------------------------------------------------------------------
  { key: 'ffr', label: 'Field Failure Register (any year)', group: 'Quality',
    table: 'field_failure_reports', conflict: 'ffr_no,product_serial', extraInto: 'extra',
    stamp: { imported_from: 'Field Failure Register (sheet)' },
    note: 'Every year of the register, into one table. Export the year’s TAB as CSV and load it — the years do not have to agree with each other, or with 2026. Matched on the FFR NUMBER AND THE MACHINE, so re-loading a corrected year updates those reports rather than adding them again, and the years can be loaded in any order. One paper report often covers several units — 16/18 in the 2018 register covers four — and each keeps its own row, its own serial and its own installation date. ANY COLUMN NOT RECOGNISED IS KEPT ON THE ROW and listed below as "kept on the row" — nothing in the file is discarded, so an unfamiliar heading is something to name later rather than data lost now. Rows are marked as imported, so the register can tell a migrated year from a report this system raised. A row with no FFR number is not loaded: the number is what a re-run matches on, and without it the same row would arrive again on every load.',
    cols: [
      // THE NUMBER IS THE KEY. Required — see the note: without it a re-run
      // cannot correct the row, it can only add it again.
      { to: 'ffr_no', required: true,
        from: ['ffr no: (no/yr)', 'ffr no', 'ffr no.', 'ffr number', 'ffr', 'ffr no (no/yr)',
               'ffr no:', 'report no', 'report number', 'ffr ref', 'ffr no/yr'] },
      DATE('ffr_date', 'ffr date', 'date of ffr', 'date', 'report date', 'raised on'),
      TEXT('source', 'source', 'ffr source'),
      // The sheet calls the call number CRN; the app calls it the UCN. Same
      // thing, and the two names have to reach the same column or a report
      // cannot be read beside its call.
      TEXT('ucn', 'crn no', 'crn no.', 'crn number', 'ucn', 'uc number', 'uc no', 'call no', 'call number'),
      DATE('crn_date', 'crn date', 'complaint date', 'call date', 'date of complaint'),
      TEXT('customer_name', 'customer name', 'hospital name', 'customer', 'party name', 'hospital'),
      TEXT('place', 'place', 'city', 'location', 'address'),
      TEXT('product_name', 'product name', 'equipment name', 'product', 'model name', 'machine'),
      TEXT('cover', 'wgp/ ogp/ amc', 'wgp/ogp/amc', 'wgp / ogp / amc', 'cover', 'equipment status',
           'warranty status', 'item status'),
      TEXT('item_code', 'item code', 'model', 'model no', 'material code'),
      TEXT('product_serial', 'product s. no', 'product s no', 'product serial', 'serial no',
           'serial number', 'sr no', 's. no', 'equipment serial no'),
      DATE('installation_date', 'installation date', 'date of installation', 'install date'),
      TEXT('problem_reported', 'problem reported by customer', 'problem reported', 'problem description',
           'complaint', 'complaint reported', 'fault reported'),
      TEXT('additional_problem', 'additional problem description', 'additional problem',
           'additional problem descripition'),
      TEXT('service_observation', 'service dept observation', 'service department observation',
           'service observation', 'observation', 'findings'),
      TEXT('problem_status', 'problem status', 'status of problem', 'resolution'),
      TEXT('capa_responsibility', 'capa(if reqd) responsibility', 'capa responsibility',
           'capa (if reqd) responsibility', 'responsibility'),
      TEXT('capa_no', 'capa no: f<no>/yr', 'capa no', 'capa no.', 'capa number', 'capa'),
      TEXT('capa_status', 'capa status', 'status of capa'),
      TEXT('verified_by', 'verified by', 'verified'),
      TEXT('remarks', 'remarks', 'remark', 'comments'),
      TEXT('current_call_status', 'current call status', 'call status', 'status'),
      // A TIMESTAMP rather than a date: the sheet's own heading says "& Time",
      // and TS keeps one where the cell carries it.
      TS('call_solved_at', 'call solved date & time', 'call solved date and time', 'call solved date',
         'closed on', 'date closed'),
      TEXT('visit_remarks', 'visit remarks', 'visit details', 'work done', 'job done'),
      TEXT('spares_consumed', 'spares consumed', 'spare consumed', 'spares used', 'parts used',
           'spare parts'),
      TEXT('call_type', 'call type', 'type of call'),
      TEXT('ffr_status', 'ffr status', 'status of ffr', 'report status'),
      // The sheet's own "Raised by" is a NAME. It lands in the name column and
      // never in raised_by, which is a user account this record has none of.
      TEXT('raised_by_name', 'raised by', 'raised by name', 'reported by', 'initiated by'),
    ] },
  // THE OLD DCCR REGISTER, WITH ITS CALLS (0395, the user 2026-10-06: "I need
  // provision to Upload old DCCR and Calls - Historical data"). The file is the
  // register export as it stands; the database files each row's call, review
  // and one visit (dccr_history_apply) and sends no notification.
  // CALLS BEFORE RITHI, KEPT APART (0429; the user, 2026-10-13: "Anything till
  // 2025 is Historical Data. For Calls, Never load them into the Regular
  // Workflow. Store it separately ... no upstream or Down stream"). The file's
  // own status and solved date, as written; nothing follows from a row.
  { key: 'call_history', label: 'Call History — calls before RITHI (up to 2025)', group: 'Calls',
    // KEYED BY YEAR TOO (0501): each year's calls are stored apart, so the same
    // call in two yearly sheets is two records, and a re-load of one year's file
    // corrects that year only.
    table: 'call_history', conflict: 'ucn,call_no,record_year', extraInto: 'extra',
    // ONE BATCH NUMBER PER UPLOAD, and the file's name (0504), so the Uploads
    // tab can list each upload and delete it as a whole.
    batch: 'upload_batch', batchFile: 'upload_file',
    // THE YEAR ROUTES THE ROW to its year's table, before any database trigger
    // runs, so the upload gives it: the Year chosen, else the year of the call's
    // own call date (India), else none -- the "undated" table.
    afterAsked: (row) => {
      if (row.record_year !== undefined && row.record_year !== null && String(row.record_year).trim() !== '') return row;
      const t = row.call_at ? Date.parse(String(row.call_at)) : NaN;
      return Number.isFinite(t) ? { ...row, record_year: new Date(t + 5.5 * 3600 * 1000).getUTCFullYear() } : row;
    },
    // WHERE AND WHICH YEAR, asked on the screen (0432): the same call can come
    // from two systems, or from two yearly sheets as an Old Call, and the
    // latest year's record is the one shown -- the other kept and flagged.
    asks: [
      { to: 'source', label: 'Source', type: 'select', required: true,
        // NOT 'DCCR register' (0496): the DCCR register's calls are DCCR History,
        // apart from this table, and load through "DCCR Register -- historical".
        options: ['e-service', 'WinMax', 'Yearly sheet', 'Other'],
        hint: 'The system this file came from.' },
      { to: 'record_year', label: 'Year', type: 'year',
        required: (a) => a.source === 'Yearly sheet',
        hint: 'For a yearly sheet, the sheet\u2019s year (an Old Call carried into it is recorded with this year). Left blank, each call takes the year of its own call date.' },
      // WHICH REGISTER (0451, the user 2026-10-22: "Add one more Field For PM /
      // Field / Installation"; asked, recorded BESIDE the file's own Call Type,
      // which is kept as written). Mixed reads each row's Call Type.
      { to: 'register', label: 'Call Type', type: 'select', required: true,
        options: ['Field', 'Installation', 'PM', 'Mixed \u2014 read each row\u2019s Call Type'],
        hint: 'Which register these calls belong to: Field, Installation or PM. Recorded beside the file\u2019s own Call Type, which is kept as written. For a file holding several types choose Mixed: each row\u2019s register is then read off its own Call Type (INSTALL\u2026 Installation, PM\u2026 PM, anything else Field).' },
    ],
    // Copies of other columns in the old export: kept once, not twice.
    ignore: ['product details', 'party2', 'state2', 'city2'],
    note: 'HISTORY ONLY — for calls up to 2025. Each row is stored as it is in the file, apart from the live calls: it does not appear in the Field, Installation or PM registers, Pending Calls, the Dashboard, SLA, My Workload, DCCR, Field Failure or the Objectives, and nothing is created from it — no visit, no review, no FFR, no notification, no Product Database change. The call status and solved date are the file\u2019s own. One row per UC No. + Call No., so a UC No. used for two calls keeps both, and loading the same file again corrects it rather than adding it twice. Pick the Source (and, for a yearly sheet, its Year) and the Call Type \u2014 Field, Installation, PM or Mixed \u2014 before uploading: when the same UC No. + Call No. comes from another source or year, the LATEST YEAR\u2019s record is shown and the other is kept with it, flagged Duplicate \u2014 nothing else is done about it. Every other column the file carries is kept with the call. Read on Machine History.',
    cols: [
      { to: 'ucn', from: ['uc no.', 'uc no', 'uc number', 'ucn'], required: true },
      TEXT('call_no', 'call no.', 'call no', 'call number'),
      // "Call Registeration Date" is how the F/I Call Register spells it (the
      // user's 2024 file, 2026-11-28): one letter off, so no pass matched it and
      // the call date went into `extra` -- and with no Year chosen, the call
      // went to Undated.
      TS('call_at', 'call date & time', 'call date and time', 'call date', 'call registration date',
         'call registeration date', 'date'),
      TEXT('call_type', 'call type'),
      TEXT('party_name', 'party', 'party name', 'customer name'),
      TEXT('state', 'state'),
      TEXT('city', 'city', 'place'),
      TEXT('engineer', 'call allocated to', 'engineer', 'allocated to'),
      TEXT('item_code', 'item code'),
      TEXT('item_name', 'item name', 'product', 'product name'),
      // "Product Serial Number" is how the RITHI v1 sheets head it (0452): it was
      // kept among the other columns, and Machine History, which finds a
      // history call by its serial, never listed those calls.
      TEXT('serial', 'item serial no.', 'item serial no', 'serial no.', 'serial no', 'serial number', 'product serial number', 'serial'),
      TEXT('standard_complaint', 'standard complaint'),
      TEXT('complaint_reported', 'complaint reported', 'nature of complaint'),
      // As the file writes it -- "Under Warranty", "Under Contract" -- not WGP / CMC.
      TEXT('item_status', 'item status', 'equip. status'),
      DATE('warranty_start', 'warranty start date', 'warranty start'),
      TEXT('contract_type', 'contract type'),
      TEXT('call_status', 'call status', 'current call status'),
      TS('solved_at', 'call solved date & time', 'call solved date and time', 'call solved date'),
    ] },
  { key: 'dccr_history', label: 'DCCR Register — historical (calls kept in DCCR History)', group: 'Quality',
    table: 'dccr_history_import', conflict: 'ucn', extraInto: 'extra',
    note: 'For a year whose calls are NOT in RITHI (2025 and before). Each row keeps THE CALL in DCCR History (never a live register, and apart from Call History) as the file has it — dated by its CALL DATE, with the customer, place, product, serial, cover, complaint and engineer, and the CURRENT CALL STATUS (else CALL STATUS) and Call Solved Date & Time as its status — and files THE REVIEW, marked imported (the file\u2019s reviewers and dates kept, no Field Failure Report raised), which the Recent Failure Rate counts. NO VISIT is filed and NOBODY IS NOTIFIED. A UC Number that is a live call in RITHI is never overwritten (only its missing review is added). Re-loading the file corrects the history it kept. Read it on DCCR History. Each UC Number\u2019s outcome is recorded on the import row.',
    cols: [
      { to: 'ucn', from: ['uc number', 'ucn', 'uc no'], required: true },
      DATE('call_date', 'call date', 'call registration date'),
      DATE('complaint_date', 'complaint date'),
      TEXT('call_number', 'call number'),
      TEXT('party_name', 'customer name', 'party name'),
      TEXT('place', 'place', 'city'),
      TEXT('product_name', 'product', 'product name'),
      TEXT('serial', 'serial no.', 'serial no', 'serial number'),
      TEXT('call_type', 'call type'),
      TEXT('standard_complaint', 'standard complaint'),
      TEXT('complaint_reported', 'nature of complaint', 'complaint reported'),
      COVER('item_status', 'equip. status', 'equip status', 'item status'),
      TEXT('engineer', 'engineer'),
      TEXT('call_status', 'call status'),
      TEXT('pending_reason', 'call pending reason'),
      TEXT('current_call_status', 'current call status'),
      TS('call_solved_at', 'call solved date & time', 'call solved date and time', 'call solved date'),
      TEXT('warranty_number', 'warranty no', 'warranty number'),
      // Month-only in the register ("Nov-2015"): kept as written, not made a date.
      TEXT('warranty_start_text', 'warranty start date'),
      TEXT('public_health_threat', 'public health threat?', 'public health threat'),
      TEXT('death', 'death?', 'death'),
      TEXT('serious_incident', 'serious incident?', 'serious incident'),
      TEXT('risk_to_patient', 'risk to patient/any clinical impact', 'risk to patient any clinical impact', 'risk to patient'),
      TEXT('warranty_failure', 'warranty failure (1yr)', 'warranty failure'),
      TEXT('frequent_failure', 'frequent failure'),
      DATE('review2_at', 'date of review 2', 'review 2 date'),
      TEXT('service_observation', 'service dept observation', 'service observation'),
      TEXT('complaint_grouping', 'complaint grouping', 'dccr complaint grouping'),
      TEXT('root_cause_keyword', 'root cause key word', 'root cause keyword'),
      TEXT('spare_category', 'spare / consumable / correction / calibration', 'spare consumable correction calibration', 'spare category'),
      DATE('review3_at', 'date of review 3', 'review 3 date'),
      TEXT('imported_updated_by', 'updated by'),
      DATE('imported_updated_date', 'updated date'),
    ] },
  { key: 'call_reviews', label: 'DCCR Register', group: 'Quality', table: 'call_reviews',
    conflict: 'ucn', requires: 'Field Calls',
    note: 'Review Status, Any Potential Effect, Action Taken and the “Review N Completed” flags are DERIVED — the register computes them from the answers below, so the file\u2019s own copies are ignored rather than loaded. Everything else the file carries (call details, visit remarks, spares consumed, the failure-age columns) belongs to the call and its visits, not to the review, and is ignored here too. OLD REVIEWS LOAD AS THEY WERE: every row is marked imported, so it keeps the file\u2019s reviewer names and dates (a date the file does not carry stays blank rather than becoming today), you are not recorded as the reviewer, and loading it raises NO Field Failure Report — load old FFRs through the Field Failure Register upload. Updated By and Updated Date are kept as the file has them. Re-loading a corrected file updates the same calls.',
    cols: [
      { to: 'ucn', from: ['uc number', 'ucn', 'uc no'], required: true },
      // IMPORTED, ALWAYS (0269, the user: old reviews load "no new FFRs"). Not
      // a heading any file carries: the database keeps its reviewers and dates
      // and raises no report for such a row, and only an administrator's write
      // can set it.
      { to: 'imported', from: [], derive: () => true, always: true },
      TEXT('call_number', 'call number'),
      // WHO LAST UPDATED THE ROW IN THE OLD SHEET, AND WHEN, as the file says
      // (0344, the user: "Updated By and Updated Date has to come from the
      // Import"). Not the login doing the load -- that is updated_by/updated_at.
      TEXT('imported_updated_by', 'updated by'), DATE('imported_updated_date', 'updated date'),
      TEXT('risk_to_patient', 'risk to patient any clinical impact', 'risk to patient'),
      TEXT('warranty_failure', 'warranty failure'),
      TEXT('frequent_failure', 'frequent failure'),
      DATE('review2_at', 'date of review 2', 'review 2 date'), TEXT('review2_by', 'review 2 by'),
      TEXT('complaint_grouping', 'complaint grouping', 'dccr complaint grouping'),
      TEXT('root_cause_keyword', 'root cause key word', 'root cause keyword'),
      TEXT('spare_category', 'spare consumable correction calibration', 'spare category'),
      TEXT('service_observation', 'service dept observation', 'service observation'),
      DATE('review3_at', 'date of review 3', 'review 3 date'), TEXT('review3_by', 'review 3 by'),
    ] },

  // ---- the User Master, from the retired Data Import panel (2026-12-19)
  { key: 'user_directory', label: 'User Master (directory)', group: 'Masters', table: 'user_directory',
    addOnly: { column: 'name', label: 'people' },
    note: 'The User Master sheet as exported (User Name, Email ID, RM, RGM, Designation, Region, Validity …) or the clean file (name, email, reporting_manager …). A heading with no column of its own is kept in `extra`; a row with no name is not a person and is left out. The directory has no natural key, so tick “Only add people not already in RITHI” to add the new names and leave everyone else as they are — unticked, every row is added again. Correcting one person is done on User Master.',
    shape: (raw) => shapeDirectoryRows(raw),
    cols: [] },

  // ---- registers with their own screens
  { key: 'parties', label: 'Party Master', group: 'Masters', table: 'parties', extraInto: 'extra',
    conflict: 'name_key', conflictFrom: ['party_name'],
    addOnly: { column: 'party_name', label: 'parties' },
    note: 'The export loads as exported. The installation and billing contact blocks now have columns of their own, so the four headings this file repeats (Tel 1, Tel 2, Fax, Email ID — once per address) stop colliding; before this, the second of each reached nothing at all. Everything still without a column — Office Name (which is our own company on every row), Under and Salesman (both empty in the supplied file), the raw Tax strings — is kept on the row rather than dropped. Each party is given its key (Party-1, Party-2 …) on first load and keeps it; matching is on the party name, so re-loading a corrected sheet updates those parties instead of adding them again. SERVICEMAN gets a column of its own: it is what prefills “Call Allocated To” on a new call where the machine has no Service Engineer, and a value in the kept-as-is blob cannot be looked up.',
    cols: [
      { to: 'party_name', from: ['party name', 'party', 'customer', 'name'], required: true },
      TEXT('city'), TEXT('state'), TEXT('country'),
      // `profile` IS NO LONGER AN ALIAS OF THIS. It was, as a fallback, and that
      // stopped being right the moment Profile got a column of its own (0201):
      // on a file carrying Profile and no Type, BOTH columns would bind the
      // same heading and `party_type` would come out holding "GOVERNMENT",
      // which is not a kind of party. Measured in the supplied export: Type is
      // CUSTOMER and its friends, Profile is PRIVATE / GOVERNMENT. Different
      // questions, and now different columns.
      TEXT('party_type', 'type'),
      // `address` before `billing address`, and this export carries both — the
      // installation address is where the machine is, which is what a call
      // needs; the billing address is kept on the row.
      TEXT('address', 'billing address'),
      // WHO LOOKS AFTER THIS CUSTOMER (0200). `serviceman` is the supplied
      // export's own heading; the others are what the same column is called
      // elsewhere. Deliberately NOT aliased to a bare `engineer`, which on a
      // party sheet is as likely to mean the sales contact.
      TEXT('service_engineer', 'serviceman', 'service engineer', 'service man'),
      // PRIVATE / GOVERNMENT — its OWN column now (0201). It used to be an
      // alias of `party_type` behind `type`, so on a file carrying both — which
      // this one does — it only ever reached `extra`.
      TEXT('profile'),
      TEXT('route'),
      // EXPLICIT ORDER, because `TEXT` puts the column's own name FIRST and
      // that is wrong here: this file carries `Inst. Pincode` AND a bare
      // `Pincode`, and the bare one belongs to the BILLING block. Aliased the
      // usual way, the installation pincode column took the billing value —
      // found by testing the real header row, not by reading it.
      { to: 'pincode', from: ['inst. pincode', 'inst pincode', 'pincode'] },
      // THE INSTALLATION CONTACT BLOCK — where the machine is, which is what a
      // call needs.
      TEXT('phone', 'tel 1', 'telephone'),
      TEXT('phone_2', 'tel 2'),
      TEXT('fax'),
      TEXT('email', 'email id'),
      // THE BILLING BLOCK, and the reason `csv.ts` stopped dropping a repeated
      // heading. This file carries `Tel 1`, `Tel 2`, `Fax` and `Email ID` TWICE
      // — once per address — and the second set reached nothing at all, not
      // even `extra`. `[2]` is the parser's name for the second one, and SQUARE
      // brackets are load-bearing: `loose()` strips a PARENTHESISED suffix, so
      // `tel 1 (2)` would loosen back to `tel 1` and bind to the FIRST column.
      TEXT('billing_address', 'billing address'),
      // NOT aliased to a bare `pincode`: it would then race the installation
      // column above for the same heading. Where this file's lone `Pincode`
      // IS the billing one, the database recognises it — see 0201, which takes
      // it only when an `Inst. Pincode` exists beside it to prove which is which.
      { to: 'billing_pincode', from: ['billing pincode', 'pincode [2]'] },
      TEXT('billing_phone', 'tel 1 [2]', 'billing tel 1'),
      TEXT('billing_phone_2', 'tel 2 [2]', 'billing tel 2'),
      TEXT('billing_fax', 'fax [2]', 'billing fax'),
      TEXT('billing_email', 'email id [2]', 'billing email'),
      // KYC. Only what is CERTAIN: the two statutory numbers, which have a
      // shape. The rest of the format is the user's to supply, and inventing
      // fields to hold it would be inventing the format.
      //
      // The database derives both from the free-text `Tax` columns where a file
      // has no column of its own (0201), so these aliases are for a file that
      // names them properly — and a value here still wins over a derived one.
      TEXT('gstin', 'gst no', 'gst number', 'gstin no'),
      TEXT('pan', 'pan no', 'pan number'),
    ] },
  // RENAMED, NOT REPLACED (the user, 2026-09-14: "Rename Product Master to
  // Product Database"). Same register, same table, same key — one row per
  // MACHINE. The name "Product Master" now belongs to the CATALOGUE of product
  // lines below, which is a different thing entirely.
  { key: 'products', label: 'Product Database', group: 'Masters', table: 'products', extraInto: 'extra',
    conflict: 'machine_key', conflictFrom: ['item_name', 'serial_number'],
    // A BLANK CELL CLEARS ITS COLUMN HERE, because this file IS the machine's
    // whole row — the master export carries all 32 headings on every row, so a
    // blank means "no contract", not "no opinion". Reported 2026-09-14: ORION-G
    // 2410 carried contract MC5521, which belongs to the CPX CARE that shares
    // that serial; the master was corrected at source and re-uploading it
    // changed nothing, because a blank was never written.
    blanksClear: true,
    note: 'A machine is its MODEL plus its SERIAL, not the serial alone — in the real export 3,794 serials repeat (there are eleven machines called “219”). Matched on the two together, so re-loading a corrected sheet updates those machines rather than adding them again. The install base — one row per machine. ALL 32 COLUMNS of the v2_ProdMaster export land in columns of their own (0194) — Item Code, the address, the PO, PM Visits, the installation fields and the rest — so they can be searched, sorted and reported on rather than sitting in a blob.',
    cols: [
      // `Item Serial Number` is what the AppSheet export calls it.
      { to: 'serial_number', from: ['item serial number', 'serial number', 'serial no', 'serial', 'product serial number'], required: true },
      { to: 'item_name', from: ['item name', 'product name', 'product', 'model'], required: true },
      TEXT('party_name', 'party name', 'customer'),
      // NO FALLBACK ONTO THE COVER STATUSES ANY MORE. Until 0194 this field
      // read `warranty status`/`contract status` when the file had no `Item
      // Status`, because they were the only status columns that existed. They
      // have their own columns now, and borrowing one would file a warranty's
      // INACTIVE as the MACHINE's status — in the sample the machine's own
      // status is OGP, which is a different vocabulary entirely.
      COVER('item_status', 'item status'),
      TEXT('warranty_number', 'warranty number'),
      DATE('warranty_start', 'warranty start date', 'warranty start'),
      DATE('warranty_end', 'warranty end date', 'warranty end'),
      TEXT('contract_number', 'contract number'), TEXT('contract_type', 'contract type'),
      DATE('contract_start', 'contract start date', 'contract start'),
      DATE('contract_end', 'contract end date', 'contract end'),
      // ---- THE OTHER TWENTY-ONE (0194). They were never lost — `extraInto`
      // kept every one of them — but a value in a jsonb blob cannot be
      // grouped, filtered or shown as a column, which is the same fault 0148
      // fixed for the Part Master.
      //
      // THE CODE IS THE ONE THAT DOES WORK rather than display: it is how a
      // machine reaches its line on the new Product Master (0193).
      TEXT('item_code', 'item code'),
      TEXT('item_details_long', 'item details long'),
      TEXT('item_details', 'item details'),
      TEXT('sold_through', 'sold through'),
      TEXT('state'), TEXT('city'), TEXT('address'),
      TEXT('po_no', 'po no.', 'po no', 'po number'),
      DATE('po_date', 'po date'),
      // THE EXPORT'S OWN WORDS, not the state this system computes from the
      // dates. Named `_keyed` so the two can never be mistaken for each other;
      // where they disagree, the disagreement is the thing worth seeing.
      TEXT('warranty_status_keyed', 'warranty status'),
      TEXT('contract_status_keyed', 'contract status'),
      // Counted, so a blank stays NULL: "nobody said" and "none" are different
      // answers about a service schedule.
      { to: 'pm_visits', from: ['pm visits'], type: 'int' },
      TEXT('other_details', 'other details'),
      TEXT('service_engineer', 'service engineer'),
      TEXT('prod_final', 'prodfinal', 'prod final'),
      TEXT('installation_completed', 'installation completed?', 'installation completed'),
      TEXT('inst_call', 'inst call'),
      DATE('inst_date', 'inst date'),
      TEXT('inst_call_status', 'inst call status'),
      TEXT('report'),
      TEXT('associated_accessory', 'associated accessory'),
    ] },
  // ---------------------------------------------------------------------------
  // THE PRODUCT MASTER — the catalogue of product LINES (0193), which is what
  // that name means from 2026-09-14 onwards. One row per PRODUCT CODE.
  //
  // KEYED ON THE CODE, measured against the user's own ProductList export
  // rather than assumed: 53 rows, 53 distinct codes, 43 distinct NAMES. CPX
  // CARE alone has nine codes and they do not agree about being active, so a
  // file keyed on the name would collapse nine lines into one and pick an
  // arbitrary one's answer.
  // ---------------------------------------------------------------------------
  { key: 'product_master', label: 'Product Master (product lines)', group: 'Masters',
    table: 'product_master', extraInto: 'extra', conflict: 'product_code',
    note: 'The list of product LINES — not the machines, which are the Product Database. One row per Product Code: the export has 53 rows and 53 distinct codes but only 43 distinct names, because CPX CARE has nine codes, EXTEND-XT two and HORUS two. ACTIVE?/Inactive is carried as given and decides one thing only — an inactive line takes no NEW SALE ENTRY. Contracts, calls, visits, spares and feedback on machines already sold are untouched, because those sales happened. Re-loading a corrected sheet updates those lines rather than adding them again.',
    cols: [
      { to: 'product_code', from: ['product code', 'item code', 'code'], required: true },
      { to: 'product_name', from: ['product name', 'item name', 'name'], required: true },
      TEXT('item_detail', 'item code | item name', 'item details', 'item detail'),
      TEXT('item_type', 'item type', 'type'),
      TEXT('item_category', 'item category', 'category'),
      TEXT('short_form', 'short form', 'short name', 'abbreviation'),
      // "Active"/"Inactive" in the export, which the shared bool reader takes —
      // and anything it cannot read stays TRUE, because a line the file does
      // not clearly retire is one still being sold.
      { to: 'active', from: ['active?', 'active', 'active/inactive?', 'status'], type: 'bool' },
      // IMPORTED (0319), Yes / No. This register has no blanksClear, so a
      // blank cell -- or a file without the column -- leaves the stored value
      // alone; a word it cannot read as Yes / No is kept in `extra` and the
      // column left alone -- never a guess.
      { to: 'imported', from: ['imported', 'imported?', 'imported (yes/no)'], type: 'bool' },
      DATE('added_on', 'added on', 'date added'),
      TEXT('added_by', 'added by'),
    ] },
  { key: 'parts', label: 'Part Master', group: 'Masters', table: 'parts', extraInto: 'extra',
    conflict: 'item_detail_key', conflictFrom: ['item_detail'],
    note: 'Carries the Item Master in full: the Spare / Consumable category, the product family, purchase cost, and the superseded system\u2019s own added/modified stamps (kept as source_* so they are never mistaken for this system\u2019s). A blank category stays blank \u2014 86% of that file has none, and Spare Insights reports those as Unclassified rather than guessing. Matched on CODE|Description — the same thing a consumption line and an engineer\u2019s hand stock reference. Not on the code alone: the register uses YR134500 for two different parts, so the code would have merged them. Re-loading a corrected sheet updates those parts, rather than adding them again. A part marked Inactive comes in retired — it stays on every record that already uses it but is not offered in the pickers.',
    cols: [
      { to: 'code', from: ['item code', 'code', 'part no', 'part code'], required: true },
      // `Item Details` is already the CODE|Description string the app stores;
      // where a file has only the two halves, it is built from them.
      { to: 'item_detail', from: ['item details', 'item detail', 'part description'], required: true,
        derive: (o) => (o.code && o.description ? `${o.code}|${o.description}` : '') },
      TEXT('description', 'item name', 'description'),
      { to: 'active', from: ['active/inactive?', 'active inactive', 'active', 'status'], type: 'bool' },
      // HSN CODE (0309): its own column, so a file carrying it fills it.
      TEXT('hsn_code', 'hsn', 'hsn code', 'hsn no', 'hsn no.', 'hsn/sac', 'hsn / sac', 'hsn sac code'),
      // Indigenous / Imported / TBD (0385), read by the Stores Dispatch Report.
      TEXT('ind_imp', 'ind/imp', 'ind / imp', 'ind imp', 'indigenous/imported', 'imported/indigenous', 'origin'),
      TS('created_at', 'added on'),
      // THE ITEM MASTER'S OWN FIELDS, as fields (0148/0149). They already
      // arrived — `extraInto: 'extra'` keeps every unmapped column — but a
      // value in a jsonb blob cannot be grouped, filtered or shown as a
      // column, so "Spare / Consumable" was in the database and unusable.
      //
      // The vocabulary is the FILE'S, not one invented here: SPARE, PRODUCT,
      // CONSUMABLE, LABOUR, and blank on 86% of rows.
      //
      // `always`, AND THAT IS THE WHOLE BUG (reported 2026-09-09: "new row for
      // relation \"parts\" violates check constraint \"parts_category_check\"
      // (row ~174)"). Without it a derive runs only where the file left the
      // cell EMPTY — so the one job this one has, normalising what the file
      // wrote, was skipped on exactly the rows that had something to normalise.
      // Every non-blank row went in as the file's own SPARE / PRODUCT /
      // CONSUMABLE / LABOUR, the check wanted title case, and the upload died
      // part-written. A normaliser that only sees blanks is not a normaliser.
      //
      // TITLE-CASED, NEVER DISCARDED. A word outside the four is kept as it
      // reads rather than blanked: losing a category silently is how a chart
      // ends up wrong with nobody able to see why. The check constraint that
      // used to refuse it is gone (0152) — a value here is source data, and
      // enforcing a vocabulary in a place that can abort a 1,300-row import is
      // enforcing it in the wrong place.
      { to: 'category', from: ['spare / consumable', 'spare/consumable', 'spare consumable', 'category', 'type'],
        always: true,
        derive: (o) => {
          const raw = String(o['spare / consumable'] ?? o['spare/consumable'] ?? o['spare consumable']
            ?? o.category ?? o.type ?? '').trim();
          const v = raw.toLowerCase().replace(/s$/, '');
          if (v === 'spare') return 'Spare';
          if (v === 'consumable') return 'Consumable';
          if (v === 'product') return 'Product';
          if (v === 'labour' || v === 'labor') return 'Labour';
          return raw ? raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase() : '';
        } },
      TEXT('product', 'product'),
      NUM('purchase_cost', 'purchase cost'),
      NUM('purchase_cost_f', 'purchase cost (f)', 'purchase cost f'),
      TEXT('source_added_by', 'added by'),
      TS('source_added_on', 'added on'),
      TS('source_modified_on', 'modified on'),
      TS('source_inactive_on', 'set to inactive on'),
    ] },

  // ---- ownership & recovered cover
  { key: 'ownership_transfers', label: 'Ownership Transfer', group: 'Cover', table: 'ownership_transfers',
    requires: 'Product Database', extraInto: 'extra', conflict: 'reference_no,serial_number',
    // A RE-UPLOAD REPLACES THE WHOLE ROW (the user, 2026-12-10: "For existing
    // record - replace it.. whole row"): a heading the file carries with an
    // empty cell EMPTIES that column. A row whose key the file does not carry
    // is never touched, so records made in RITHI stay as they are.
    blanksClear: true,
    // Priority was dropped (2026-09-14) and is kept since 0531: "all these
    // fields retained as Columns".
    note: 'One row per hand-over. Leave "From Party" blank and it is filled in from who holds the machine now — which is what makes a historical list loadable in date order. The machine follows the LATEST transfer, so a back-dated row loaded afterwards does not undo a later one. Every other heading of the export has a column of its own \u2014 the SA and warranty context, engineer, city, checks; its Warranty Start Date and Warranty Period (in Months) are the transfer\u2019s warranty, as in AppSheet: the newest of the sale, the transfer and the installation decides the machine\u2019s warranty, numbered with the OT number. A row with no Warranty Start Date, or a start but no period in months, carries the machine\u2019s Warranty Sale Entry instead, as an unticked transfer on the form does. MATCHED ON THE OT NUMBER AND THE MACHINE, so a corrected export \u2014 a changed warranty period, say \u2014 updates those hand-overs rather than adding them again; one OT covering several machines keeps a row per machine. A row with no OT number is not loaded: without it a re-run cannot correct the row, only add it. RE-UPLOADING REPLACES THE WHOLE ROW: for a record already here, the file\u2019s values replace RITHI\u2019s, and a cell left empty empties that field. A record the file does not carry is never touched.',
    cols: [
      { to: 'serial_number', from: ['item serial number', 'serial number', 'serial no', 'serial'], required: true },
      // `Party Name (TO)` and `Party Name (FROM)` both lose their brackets under
      // loose matching and collapse to "party name" — so the bracketed forms are
      // listed FIRST and matched exactly, before loosening can confuse the two.
      { to: 'to_party', from: ['party name (to)', 'party name to', 'to party', 'new party', 'transferred to'], required: true },
      { to: 'from_party', from: ['party name (from)', 'party name from', 'from party', 'old party', 'transferred from'] },
      TEXT('item_name', 'product details', 'item details', 'item name', 'product name', 'product'),
      DATE('transfer_date', 'transfer date', 'ot date', 'date'),
      // The same heading again, WITH its time (0529): Product Database 3.0
      // decides between a sale, a contract and a transfer entered on one day
      // by the later timestamp, and transfer_date keeps only the day.
      TS('transfer_at', 'transfer date', 'ot date'),
      // REQUIRED, because it is half the key. A hand-over with no OT number
      // cannot be matched on a re-run, so it would arrive again on every load —
      // the same rule the Field Failure Register uses for a missing FFR number.
      { to: 'reference_no', required: true,
        from: ['ot number', 'reference_no', 'reference no', 'reference', 'document no'] },
      TEXT('reason'), TEXT('remarks'),
      TEXT('document_url', 'file upload', 'document', 'document link'),
      // THE TRANSFER'S WARRANTY, as AppSheet kept it (the user, 2026-12-10):
      // AppSheet's Transfer form pre-filled Warranty Start Date and Period
      // from the machine and let them be changed, and its workbook took the
      // NEWEST of sale, transfer and solved installation for the machine's
      // dates. So the export's start and months are the transfer's warranty
      // (0383's columns); the years and the end are worked out by the database
      // (ownership_transfer_warranty), as on the form. Its number is the OT
      // number -- the user: "OT number better, keep it that way".
      DATE('warranty_start', 'warranty start date'),
      NUM('warranty_months', 'warranty period (in months)'),
      // EVERY OTHER HEADING OF THE EXPORT, a column of its own (0531, the user,
      // 2026-12-10: "I want all these fields retained as Columns"). The
      // export_* columns record the warranty AS WRITTEN (its own end and years
      // included); Sold Through apart from sold_through, which the database
      // works out from the From party.
      NUM('priority', 'priority'),
      TEXT('item_details_long', 'item details long'),
      TEXT('item_details', 'item details'),
      TEXT('item_code', 'item code'),
      TEXT('product_details', 'product details'),
      TEXT('export_sold_through', 'sold through'),
      TEXT('sa_number', 'sa number', 'sa no'),
      DATE('export_warranty_start', 'warranty start date'),
      NUM('export_warranty_years', 'warranty period (in years)'),
      DATE('export_warranty_end', 'warranty end date'),
      NUM('pm_visits', 'pm visits'),
      NUM('export_warranty_months', 'warranty period (in months)'),
      TEXT('source_added_by', 'added by'),
      DATE('sa_start_date', 'startdate(sa)', 'start date (sa)'),
      NUM('sa_period_years', 'period(sa)', 'period (sa)'),
      DATE('sa_end_date', 'enddate(sa)', 'end date (sa)'),
      TEXT('check1', 'check1'), TEXT('check2', 'check2'),
      TEXT('state', 'state'), TEXT('city', 'city'), TEXT('engineer', 'engineer'),
      TEXT('add_call', 'add call'), TEXT('inst_call', 'inst call'),
    ],
    // A start with no period in months cannot be a warranty -- the database
    // refuses it (0383) and would stop the whole load there. Such a row is
    // sent with NO start, so it carries the sale's warranty like a blank one
    // (0531); what the file said stays in export_warranty_start.
    finish: (o) => {
      const m = Number(o.warranty_months);
      if (o.warranty_start && !(Number.isFinite(m) && m > 0)) {
        o.warranty_start = null; o.warranty_months = null;
      }
    },
    // NO reject for "from equals to". It was tried and it was wrong: the real
    // export resolves its own "Party Name (FROM)" to whoever holds the machine
    // NOW, so every already-applied hand-over reads back as going to where it
    // already is — 2,985 of 4,327 rows on the first real file. Those are
    // hand-overs with an OT number, a date and a machine; only the predecessor
    // is unknown. 0183 discards that one value and keeps the record.
  },
  { key: 'product_additional_entries', label: 'Additional Entry Details (recovered warranty)', group: 'Cover',
    table: 'product_additional_entries', conflict: 'machine_key', conflictFrom: ['item_name', 'serial_number'],
    requires: 'Product Database', extraInto: 'extra', ignore: ['priority'],
    // A RE-UPLOAD REPLACES THE WHOLE ROW (the user, 2026-12-10: "For existing
    // record - replace it.. whole row"): a heading the file carries with an
    // empty cell EMPTIES that column. A row whose key the file does not carry
    // is never touched, so records made in RITHI stay as they are.
    blanksClear: true,
    note: 'Takes the AppSheet “AdditionalEntryDetails” export, for machines whose Sale Entry was lost. Used only where the Sale / Contract registers are silent — load the real paperwork later and it wins automatically. MATCHED ON THE PRODUCT AND THE SERIAL, never the serial alone: serials repeat across models, and this export alone has 298 shared by more than one product. Anything the export carries beyond the fields below is kept on the row. Record where the detail came from in Source Note; a recovered date with no provenance is an assertion, not evidence. RE-UPLOADING REPLACES THE WHOLE ROW: for a record already here, the file\u2019s values replace RITHI\u2019s, and a cell left empty empties that field. A record the file does not carry is never touched.',
    cols: [
      // "Product Serial Number" is what the export says, and its absence held
      // back EVERY row of the real file — reported as "nothing loadable, every
      // row is missing serial number", which read as the file being wrong.
      { to: 'serial_number', required: true,
        from: ['product serial number', 'serial number', 'item serial number', 'product s. no',
               'product s no', 'serial no', 'serial'] },
      // Half the key, so it is required too: without the model, two machines
      // sharing a serial are one row and the second overwrites the first.
      { to: 'item_name', required: true, from: ['product name', 'item name', 'product', 'item details long'] },
      TEXT('party_name', 'party name', 'customer'),
      TEXT('warranty_number', 'warranty number', 'sa number', 'ae number', 'invoice no'),
      DATE('warranty_start', 'warranty start date', 'warranty start'),
      DATE('warranty_end', 'warranty end date', 'warranty end'),
      TEXT('contract_number', 'contract number', 'mc number'), TEXT('contract_type', 'contract type'),
      DATE('contract_start', 'contract start date', 'contract start'),
      DATE('contract_end', 'contract end date', 'contract end'),
      TEXT('source_note', 'source note', 'source'), TEXT('document_url', 'document', 'document link'),
      TEXT('remarks', 'remarks', 'other details'),
      // What Product Database 3.0 dates this entry by, and whether it counts
      // at all ("Add?" = No leaves it out) — 0529.
      TS('entry_at', 'sale entry date', 'entry date'),
      TEXT('add_entry', 'add?', 'add'),
    ] },

  // ---- cover
  { key: 'sale_entries', after: 'normalise-cover', label: 'Sale Entry', group: 'Cover', table: 'sale_entries', conflict: 'sa_number',
    note: 'The AppSheet export loads as exported — every column into the table\u2019s own column where there is one, and into `extra` otherwise. Any order works: a machine whose entry has not been loaded yet gets a stub entry, which the entry file then fills in.',
    shape: (raw) => shapeCoverRows('sale_entries' as CoverTable, raw as Record<string, string>[]),
    cols: [] },
  { key: 'sale_items', after: 'normalise-cover', label: 'Sale Details', group: 'Cover', table: 'sale_items', conflict: 'uid',
    requires: 'Sale Entry',
    note: 'The AppSheet export loads as exported — every column into the table\u2019s own column where there is one, and into `extra` otherwise. Any order works: a machine whose entry has not been loaded yet gets a stub entry, which the entry file then fills in.',
    shape: (raw) => shapeCoverRows('sale_items' as CoverTable, raw as Record<string, string>[]),
    cols: [] },
  { key: 'contract_entries', after: 'normalise-cover', label: 'Contract Entry', group: 'Cover', table: 'contract_entries', conflict: 'mc_number',
    note: 'The AppSheet export loads as exported — every column into the table\u2019s own column where there is one, and into `extra` otherwise. Any order works: a machine whose entry has not been loaded yet gets a stub entry, which the entry file then fills in.',
    shape: (raw) => shapeCoverRows('contract_entries' as CoverTable, raw as Record<string, string>[]),
    cols: [] },
  { key: 'contract_items', after: 'normalise-cover', label: 'Contract Details', group: 'Cover', table: 'contract_items', conflict: 'uid',
    requires: 'Contract Entry',
    note: 'The AppSheet export loads as exported — every column into the table\u2019s own column where there is one, and into `extra` otherwise. Any order works: a machine whose entry has not been loaded yet gets a stub entry, which the entry file then fills in.',
    shape: (raw) => shapeCoverRows('contract_items' as CoverTable, raw as Record<string, string>[]),
    cols: [] },
];

// ---- master value lists ---------------------------------------------------
//
// Every value list gets its OWN upload, built from the registry rather than
// listed here — a list added later needs no code change. The list name is
// stamped from the register you picked, which is exactly what the header of a
// "Call Type" sheet cannot tell anyone.
export function masterUpload(list: { key: string; label: string; value_label?: string }): UploadDef {
  const names = [list.label, `${list.label} name`, list.value_label ?? '', 'value', 'name'].filter(Boolean);
  return {
    key: `master:${list.key}`,
    label: list.label,
    group: 'Master Value Lists',
    table: 'masters',
    stamp: { name: list.key },
    // The database's key is (name, value, stage, product) — the last two held in
    // `extra` and mirrored into STORED columns by 0094 so `on conflict` can
    // infer them. Naming only name,value was refused outright.
    conflict: 'name,value,stage_key,product_key',
    conflictFrom: ['name', 'value'],
    // Folded on the same four, so two rows of one file that differ only by
    // product ("Calibration" for T60 and for T75) both survive the load.
    fold: {
      key: (r) => {
        const e = (r.extra ?? {}) as Record<string, unknown>;
        return [r.name, r.value, e.stage ?? e.Stage ?? '', e.product ?? e.Product ?? '']
          .map((v) => String(v ?? '').trim().toLowerCase()).join('|');
      },
    },
    extraInto: 'extra',
    // STANDARD COMPLAINT: a Products column IS the product mapping, and a file
    // without one leaves every mapping as it is (src/lib/complaints.ts).
    ...(list.key === 'complaint' ? {
      finish: applyProductsFromFile, prepare: 'complaint-keys' as const,
      claims: [
        { heading: PRODUCTS_HEADING, as: 'the products this complaint applies to' },
        { heading: KEY_HEADING, as: 'which complaint to update (never renamed)' },
      ],
    } : {}),
    note: list.key === 'complaint'
      ? `Loads into the ${list.label} list and NEVER renames a complaint. A row with a Key (from this list's Export CSV) updates that complaint's Products only — the name in the file is ignored. A row without a Key updates the complaint of that name, or is ADDED as a new one if the list has no such name. Products: several separated by commas, or blank / "All" for all products. A file WITHOUT a Products column leaves every complaint's products exactly as they are (and keeps no other extra columns).`
      : `Loads into the ${list.label} list. The list name is stamped for you, so the file only needs its values.`,
    cols: [
      { to: 'value', from: names, required: true },
      { to: 'added_by', from: ['added by'] },
      { to: 'added_on', from: ['added on'], type: 'date' },
    ],
  };
}

export const uploadGroups = (defs: UploadDef[]): { title: string; items: UploadDef[] }[] => {
  const order = ['Calls', 'Visit Reports', 'Spares', 'Quality', 'Masters', 'Master Value Lists', 'Cover'];
  const by = new Map<string, UploadDef[]>();
  defs.forEach((d) => { by.set(d.group, [...(by.get(d.group) ?? []), d]); });
  return order.filter((g) => by.has(g)).map((title) => ({ title, items: by.get(title)! }));
};
