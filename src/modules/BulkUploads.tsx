import { useEffect, useMemo, useState } from 'react';
import { PageHeader, SectionCard } from '../components/ui/ui';
import { DriveReportLinks } from './DriveReportLinks';
import { SelectPicker } from '../components/ui/SelectPicker';
import { useAuth } from '../lib/auth';
import { parseCSV } from '../lib/csv';
import { uploadRows, existingValues, prepareUpload, countTable, listMasterLists, supabaseConfigured, type MasterList } from '../lib/supabase';
import { UPLOADS, masterUpload, shapeUpload, planAddOnly, uploadGroups, askedFields, missingAsk, withAsked, type UploadDef, type ShapeResult } from '../lib/uploads';
import { formatDayTime } from '../lib/dates';
import { finishCoverImport } from '../lib/cover';
import './fieldcalls.css';

// ===========================================================================
// BULK UPLOADS — one uploader per register.
//
// The retired Data Import panel guessed the target from a file's headers. For a
// cutover that is the wrong shape: a Call Type sheet and a Pending Reason sheet are BOTH
// `masters` and no header distinguishes them, so guessing puts every value in
// one list. Here you pick the register, and the register stamps what the file
// cannot say — the list name, the call type.
//
// Every upload previews first: how many rows, which were held back and why, and
// any header the register did not recognise. That last one is what catches a
// file loaded against the wrong register, BEFORE it is written.
// ===========================================================================

interface Pending { file: string; shaped: ShapeResult }

export function Register({ def, count, onDone }: { def: UploadDef; count: number | null; onDone: () => void }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);
  const [open, setOpen] = useState(false);
  // What the file cannot say, asked here and written on every row (UploadAsk).
  const [answers, setAnswers] = useState<Record<string, string>>({});
  // "Only add what is not there yet" (UploadDef.addOnly) -- off by default, so
  // the register behaves exactly as before unless somebody ticks it.
  const [addOnly, setAddOnly] = useState(false);
  const missing = missingAsk(def.asks, answers);

  const pick = async (f: File | null) => {
    setMsg(null); setPending(null);
    if (!f) return;
    try {
      // The register's own column names, so the header row can be FOUND rather
      // than assumed to be the first: these sheets are printed for filing and
      // carry a letterhead above the headings.
      const raw = parseCSV(await f.text(), { aliases: def.cols.flatMap((c) => c.from) });
      if (!raw.length) { setMsg({ tone: 'error', text: 'That file has no rows.' }); return; }
      const shaped = shapeUpload(def, raw);
      setPending({ file: f.name, shaped });
      setOpen(true);
      if (!shaped.rows.length) {
        // Naming the register this file DOES belong to was tried and dropped:
        // scored on headers it missed the one register written for the file (a
        // derived column matches no header), and scored on shaped rows it named
        // whichever register claims the most columns — "Part Master" for the
        // WinMax export, "Field Calls" for a consumption report. A suggestion
        // that is wrong half the time is worse than none. The registers say
        // which file they take instead.
        setMsg({ tone: 'error', text: `Nothing loadable — every row is missing ${def.cols.filter((c) => c.required).map((c) => c.from[0]).join(' / ')}. Is this the right register for this file? Each register's note says which export it takes.` });
      }
    } catch (e) {
      setMsg({ tone: 'error', text: `Could not read that file: ${e instanceof Error ? e.message : String(e)}` });
    }
  };

  const write = async () => {
    if (!pending) return;
    // Some registers point at rows that have to be there first, or accept only
    // some of the names in the file (see `prepare`). Done in its own statements
    // BEFORE anything is written — a database trigger cannot do this for us —
    // and before the confirmation, so the number you are asked to approve is the
    // number that will actually be written. It used to run after, which meant
    // agreeing to 257,130 rows and being told afterwards that 4,538 went in.
    let note = '';
    if (def.prepare) {
      setBusy('Checking what these rows point at…');
      const pre = await prepareUpload(def.prepare, pending.shaped.rows);
      setBusy('');
      if (!pre.ok) { setMsg({ tone: 'error', text: pre.error ?? 'Could not prepare the upload.' }); return; }
      note = pre.note ?? '';
      if (!pending.shaped.rows.length) {
        setMsg({ tone: 'error', text: `Nothing left to load.${note ? ` ${note}` : ''}` });
        return;
      }
    }
    if (missing) { setMsg({ tone: 'error', text: `Choose the ${missing} before uploading.` }); return; }
    const asked = askedFields(def.asks, answers);
    // ONE BATCH NUMBER FOR THE WHOLE UPLOAD (0483), so it can be deleted as one.
    const batch = def.batch ? `${def.key.toUpperCase()}-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}` : '';
    const withBatch = (r: Record<string, unknown>) => (def.batch
      ? { ...r, [def.batch]: batch, ...(def.batchFile ? { [def.batchFile]: pending.file } : {}) } : r);
    const rows = pending.shaped.rows.map((r) => {
      const a = Object.keys(asked).length ? withAsked(def.asks, asked, r) : r;
      return withBatch(def.afterAsked ? def.afterAsked(a) : a);
    });
    // A LINE GIVEN TWICE is refused here, named, before anything is written.
    if (def.uniqueIn) {
      const seen = new Map<string, number>();
      rows.forEach((r) => { const k = def.uniqueIn!.key(r); seen.set(k, (seen.get(k) ?? 0) + 1); });
      const dups = [...seen.entries()].filter(([, c]) => c > 1).map(([k]) => k);
      if (dups.length) {
        const names = dups.slice(0, 8).map((k) => { const r = rows.find((x) => def.uniqueIn!.key(x) === k)!; return `${def.uniqueIn!.label(r)} (${seen.get(k)} times)`; });
        setMsg({ tone: 'error', text: `Nothing was uploaded: ${dups.length} line${dups.length === 1 ? ' is' : 's are'} in the file more than once at the same date and time — ${names.join(', ')}${dups.length > 8 ? ` … and ${dups.length - 8} more` : ''}. Give each engineer + part once, or give the repeats their own Reco Date & Time.` });
        return;
      }
    }
    // ONLY ADD NEW: drop what RITHI already has (ignoring case and spacing) and
    // what the file repeats, BEFORE the confirmation, so the number asked about
    // is the number added; the write then skips rather than updates.
    let rowsToWrite = rows;
    let addNote = '';
    if (def.addOnly && addOnly) {
      setBusy(`Reading the ${def.addOnly.label} already in RITHI…`);
      const ex = await existingValues(def.table, def.addOnly.column);
      setBusy('');
      if (!ex.ok) { setMsg({ tone: 'error', text: `Could not read the ${def.addOnly.label} already in RITHI, so nothing was uploaded: ${ex.error}` }); return; }
      const plan = planAddOnly(rows, def.addOnly.column, ex.values);
      rowsToWrite = plan.add;
      addNote = `${rows.length} in the file · ${plan.present} already in RITHI (left untouched)${plan.repeated ? ` · ${plan.repeated} repeated in the file` : ''} · ${plan.add.length} new.`;
      if (!rowsToWrite.length) { setMsg({ tone: 'info', text: `Nothing to add. ${addNote}` }); return; }
    }
    const n = rowsToWrite.length;
    const askedNote = Object.keys(asked).length
      ? `${(def.asks ?? []).some((a) => a.fallback) ? 'Rows without their own value are' : 'Every row is'} recorded with ${(def.asks ?? []).filter((a) => asked[a.to] !== undefined).map((a) => `${a.label}: ${a.type === 'datetime' ? formatDayTime(String(asked[a.to])) : String(asked[a.to])}`).join(', ')}.\n\n` : '';
    const warn = addNote
      ? `${addNote}\n\nOnly the new ones are added; nothing already in RITHI is changed.`
      : def.conflict
      ? `Rows are matched on ${def.conflict}, so running this again corrects them rather than duplicating.${def.batch ? ` This upload is batch ${batch}; it can be deleted as a whole.` : ''}`
      : def.batch
        ? `This upload is batch ${batch}. Running the file again adds new rows; a wrong upload is deleted as a whole by its batch number.`
        : `⚠ This register has NO natural key — running it again will ADD ${n} more rows, not correct these.`;
    if (!confirm(`Upload ${n} rows into ${def.label}?\n\n${askedNote}${note ? `${note}\n\n` : ''}${warn}`)) return;
    setBusy(`Writing 0 / ${n}…`);
    const res = await uploadRows(def.table, rowsToWrite, def.conflict, (d, t) => setBusy(`Writing ${d} / ${t}…`),
      addNote ? { ignoreDuplicates: true } : undefined);
    setBusy('');
    if (!res.ok) { setMsg({ tone: 'error', text: `${res.error} (${res.written} written before it stopped.)` }); onDone(); return; }
    const done = `${res.written} rows ${addNote ? 'added' : 'written'} to ${def.label}.${addNote ? ` ${addNote}` : ''}${batch ? ` Upload batch ${batch}.` : ''}${note ? ` ${note}` : ''}`;
    setMsg({ tone: 'ok', text: done });
    setPending(null);
    if (def.after === 'normalise-cover') await normalise(done);
    onDone();
  };

  // UploadDef.after -- the step the retired Data Import panel ran after the
  // four cover exports: values an item merely repeats from its entry go back to
  // following the entry, and every machine's cover is refreshed. Idempotent, so
  // it is also offered as a button of its own.
  const normalise = async (before = '') => {
    setBusy('Normalising cover…');
    try {
      const r = await finishCoverImport();
      setMsg({ tone: 'ok', text: `${before ? `${before} ` : ''}Cover normalised: ${r.unpinned} item rows that repeated their entry now follow it, and cover was refreshed on ${r.machines} machines.` });
    } catch (e) {
      setMsg({ tone: 'error', text: `${before ? `${before} But n` : 'N'}ormalising the cover failed: ${e instanceof Error ? e.message : String(e)}. Run “Normalise cover” on this row again.` });
    } finally { setBusy(''); }
  };

  const s = pending?.shaped;

  return (
    <div className="rbac-page-row" style={{ display: 'block', padding: '10px 12px', borderBottom: '1px solid var(--border, #e5e5e5)' }}>
      <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <b style={{ minWidth: 260 }}>{def.label}</b>
        <span className="muted" style={{ fontSize: 12, minWidth: 120 }}>
          {count === null ? '' : `${count.toLocaleString()} row${count === 1 ? '' : 's'} now`}
        </span>
        <input type="file" accept=".csv,text/csv" className="input" style={{ maxWidth: 260 }}
          disabled={!!busy} onChange={(e) => void pick(e.target.files?.[0] ?? null)} />
        {s && (
          <>
            <button className="btn btn-sm" onClick={() => setOpen((o) => !o)}>
              {open ? '⌄' : '›'} {s.rows.length} ready
              {s.skipped.length ? ` · ${s.skipped.length} held back` : ''}
              {s.unmatched.length
                ? ` · ${s.unmatched.length} ${def.extraInto ? 'kept on the row' : 'ignored'}`
                : ''}
            </button>
            <button className="btn btn-primary btn-sm" disabled={!!busy || !s.rows.length || !!missing}
              title={missing ? `Choose the ${missing} first` : undefined} onClick={() => void write()}>
              ⤵ Upload {s.rows.length}
            </button>
          </>
        )}
        {def.after === 'normalise-cover' && (
          <button className="btn btn-sm" disabled={!!busy}
            title="Fold values an item repeats from its entry back into inheritance, and refresh every machine's cover. Safe to run again."
            onClick={() => void normalise()}>
            Normalise cover
          </button>
        )}
        {busy && <span className="muted">{busy}</span>}
      </div>

      {def.asks && (
        <div className="row" style={{ gap: 12, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 6 }}>
          {def.asks.map((a) => (
            <label key={a.to} className="rep-field" style={{ minWidth: 180 }} title={a.hint}>
              <span className="field-label">{a.label}{(typeof a.required === 'function' ? a.required(answers) : a.required) ? ' *' : ''}</span>
              {a.type === 'select' ? (
                <SelectPicker value={answers[a.to] ?? ''} disabled={!!busy} placeholder="— choose —"
                  options={a.options ?? []} onChange={(v) => setAnswers((x) => ({ ...x, [a.to]: v }))} />
              ) : a.type === 'datetime' ? (
                <input className="input" type="datetime-local" value={answers[a.to] ?? ''} disabled={!!busy}
                  max={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
                  onChange={(e) => setAnswers((x) => ({ ...x, [a.to]: e.target.value }))} />
              ) : (
                <input className="input" inputMode="numeric" maxLength={4} placeholder="e.g. 2023" value={answers[a.to] ?? ''} disabled={!!busy}
                  onChange={(e) => setAnswers((x) => ({ ...x, [a.to]: e.target.value.replace(/\D/g, '') }))} />
              )}
            </label>
          ))}
          {def.asks.some((a) => a.hint) && (
            <span className="muted" style={{ fontSize: 12, flex: 1, minWidth: 240 }}>
              {def.asks.filter((a) => a.hint).map((a) => `${a.label}: ${a.hint}`).join(' ')}
            </span>
          )}
        </div>
      )}
      {def.addOnly && (
        <label className="row" style={{ gap: 6, alignItems: 'center', marginTop: 6, fontSize: 13 }}>
          <input type="checkbox" checked={addOnly} disabled={!!busy} onChange={(e) => setAddOnly(e.target.checked)} />
          <span>Only add {def.addOnly.label} not already in RITHI — leave the ones it has untouched
            <span className="muted"> (names compared ignoring case and spacing)</span></span>
        </label>
      )}
      {def.note && <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{def.note}</div>}
      {def.requires && <div className="muted" style={{ fontSize: 12 }}>Load <b>{def.requires}</b> first — these rows point at it.</div>}
      {!def.conflict && !def.batch && (
        <div className="muted" style={{ fontSize: 12 }}>
          ⚠ No natural key: a second run adds rows rather than correcting them.
        </div>
      )}

      {msg && (
        <div className={`sheet-banner sheet-banner-${msg.tone}`} style={{ marginTop: 6 }}>
          <span>{msg.text}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setMsg(null)}>✕</button>
        </div>
      )}

      {open && s && (
        <div style={{ marginTop: 8, fontSize: 12 }}>
          {!!s.stamped?.length && (
            <p className="muted" style={{ margin: '4px 0' }}>
              <b>Set by this register, so the file's own value is ignored:</b> {s.stamped.join(', ')}.
            </p>
          )}
          {/* A column with no field of its own is NOT a problem when the
              register keeps it — the visit's own answers (Job Done, Hour Meter,
              Software Version) live exactly there, and that is where the app
              reads them from. Calling it "does not know" read like a failure on
              a load that was entirely correct. */}
          {/* A DATE CONVENTION IS NEVER APPLIED SILENTLY. Day-first is the rule;
              a column is read the other way only where its own values prove it,
              and when that happens the file has to SAY so — a date read the
              wrong way round is wrong by up to eleven months and looks
              perfectly ordinary on screen. */}
          {(s.splitShared ?? 0) > 0 && (
            <p style={{ margin: '4px 0' }}>
              <b>Shared UID, one visit per call ({(s.splitShared ?? 0).toLocaleString('en-IN')} rows):</b>{' '}
              these rows share a UID with other calls (a bulk call closure gives every call it
              closed the same one), so each is filed as its own visit, keyed <code>UID|UCN</code>.
              Without that, every call but the last would be dropped.
            </p>
          )}
          {s.monthFirst.length > 0 && (
            <p style={{ margin: '4px 0' }}>
              <b>Read month-first ({s.monthFirst.length}):</b> {s.monthFirst.join(', ')}.{' '}
              This file writes those dates American-style — 3/28/2016 is 28 March — proved by
              values with a day above 12 in the month position. Every other column is read
              day-first as usual.
            </p>
          )}
          {/* DROPPED ON PURPOSE, and said so. A column the register has been told
              it does not want must not be reported as “kept” — a reader
              looking at the kept list is deciding what to name next, and a
              column nobody wants does not belong on that list. */}
          {s.ignored.length > 0 && (
            <p style={{ margin: '4px 0' }}>
              <b>Not kept ({s.ignored.length}):</b> {s.ignored.join(', ')}.{' '}
              This register was told it does not want these, so they are dropped rather than
              carried on the row.
            </p>
          )}
          {s.unmatched.length > 0 && (
            <p style={{ margin: '4px 0' }}>
              {def.extraInto ? (
                <>
                  <b>Kept on the row ({s.unmatched.length}):</b> {s.unmatched.join(', ')}.{' '}
                  These have no field of their own, so they are stored with the record exactly
                  as written — nothing is lost.
                </>
              ) : (
                <>
                  <b>Not loaded ({s.unmatched.length}):</b> {s.unmatched.join(', ')}.{' '}
                  This register has nowhere to put them. If you expected them to load, this may
                  be the wrong register for this file.
                </>
              )}
            </p>
          )}
          {s.skipped.length > 0 && (
            <p style={{ margin: '4px 0' }}>
              <b>Held back:</b>{' '}
              {s.skipped.slice(0, 8).map((k) => `row ${k.row} (${k.why})`).join(', ')}
              {s.skipped.length > 8 ? ` … and ${s.skipped.length - 8} more` : ''}.
            </p>
          )}
          <p className="muted" style={{ margin: '4px 0' }}>
            <b>Recognised columns:</b> {def.cols.map((c) => c.to + (c.required ? ' *' : '')).join(' · ')}
            {(s.consumed ?? []).length > 0 && <> · {(s.consumed ?? []).join(' · ')}</>}
          </p>
          {s.rows.length > 0 && (
            <pre style={{ margin: '4px 0', overflowX: 'auto', maxHeight: 140, background: 'var(--surface-2, #f6f6f6)', padding: 8 }}>
              {JSON.stringify(s.rows[0], null, 1)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

export function BulkUploads() {
  // ITS OWN KEY, `bulk.upload` (the user, 2026-09-30). What each upload may
  // write is still decided row by row by that table's own policies, so the key
  // opens the screen and adds reach to nothing.
  const { can } = useAuth();
  const mayUpload = can('bulk.upload');
  const [lists, setLists] = useState<MasterList[]>([]);
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const [counting, setCounting] = useState(false);

  // An upload with a `home` lives on that screen instead (Hand Stock's counts).
  const defs = useMemo(() => [...UPLOADS.filter((d) => !d.home), ...lists.map((l) => masterUpload(l))], [lists]);
  const groups = useMemo(() => uploadGroups(defs), [defs]);

  // THE ROW COUNTS ARE ASKED FOR, NOT TAKEN ON EVERY OPEN. Each is an exact
  // count under the table's own read policy, so each is a scan of the whole
  // table -- and this screen used to run all 31 of them, one after another,
  // every time it was opened. On the live project's statement log
  // (2026-10-05) those counts were among the heaviest reads there were:
  // feedback at ~7 s, parties ~5 s, each spare history ~2.5-3.3 s -- about a
  // minute of database time to open a screen whose job is to write. Now a
  // load counts the one register it wrote to (so the number moves by what
  // landed), and "Count every register" counts them all on request. A count
  // not yet taken shows nothing rather than a stale number.
  const refresh = async (only?: string[]) => {
    const tables = only ?? [...new Set(defs.map((d) => d.table))];
    setCounting(true);
    try {
      const got = await Promise.all(tables.map(async (t) => [t, await countTable(t)] as const));
      setCounts((c) => ({ ...c, ...Object.fromEntries(got) }));
    } finally { setCounting(false); }
  };

  useEffect(() => {
    if (!supabaseConfigured()) return;
    listMasterLists().then(setLists).catch(() => setLists([]));
  }, []);

  if (!mayUpload) return <div style={{ padding: 24 }} className="muted">Bulk uploads need “Load registers in bulk” on Roles &amp; Permissions.</div>;
  if (!supabaseConfigured()) return <div style={{ padding: 24 }} className="muted">Connect the database in Settings first.</div>;

  return (
    <div>
      <PageHeader
        title="Bulk Uploads" icon="⤵"
        subtitle="One uploader per register. Pick the register, then its file — the register stamps what the file cannot say."
      />

      <SectionCard title="Before you start">
        <ul className="muted" style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
          <li><b>Order matters.</b> A register that says “load X first” holds rows pointing at X — load the parent, then the children.</li>
          <li><b>Every file previews first</b> — how many rows are ready, which were held back and why, and any column the register did not recognise. That last one is what catches a file loaded against the wrong register.</li>
          <li><b>Dates are read day-first</b> (03/04/2026 = 3 April), which is how these exports are written.</li>
          <li>Registers <b>with</b> a natural key can be re-run safely; the ones marked ⚠ cannot.</li>
          <li><b>Hand stock physical counts</b> are uploaded on <b>Hand Stock</b> (⤵ Upload counts), beside Reconcile.</li>
        </ul>
        <div className="row" style={{ gap: 10, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-sm" disabled={counting} onClick={() => void refresh()}>
            {counting ? 'Counting…' : '🔢 Count every register'}
          </button>
          <span className="muted" style={{ fontSize: 12 }}>
            Exact counts, one scan per register — taken when you ask, and for the register you just loaded.
          </span>
        </div>
      </SectionCard>

      {groups.map((g) => (
        <SectionCard key={g.title} title={`${g.title} · ${g.items.length}`}>
          {g.items.map((d) => (
            <Register key={d.key} def={d} count={counts[d.table] ?? null} onDone={() => void refresh([d.table])} />
          ))}
          {/* Drive report links onto live visits by UID (0505). */}
          {g.title === 'Visit Reports' && <DriveReportLinks />}
        </SectionCard>
      ))}
    </div>
  );
}
