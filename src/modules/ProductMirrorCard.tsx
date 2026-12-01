import { useEffect, useMemo, useState } from 'react';
import { SectionCard } from '../components/ui/ui';
import { MultiPick } from '../components/ui/MultiPick';
import { useAuth } from '../lib/auth';
import { logAudit } from '../lib/audit';
import { formatDayTime } from '../lib/dates';
import { runMirrorNow } from '../lib/sheets';
import {
  supabaseConfigured, sbListProductNames, listProductMirrorTargets, saveProductMirrorTarget,
  deleteProductMirrorTarget, type ProductMirrorTarget, type ProductName,
} from '../lib/supabase';

// ===========================================================================
// ADMIN CONFIG -> PRODUCT DATABASE MIRROR: WHERE IT WRITES (0510).
//
// The user, 2026-11-28: "the Sheet might change or Increase tomorrow, So i will
// need a Ui to configure this so that i dont come and touch the Code" -- and
// chose this screen, an Item Name filter, the 16 columns of the old ProdMaster
// B:Q, and destination tabs holding only that data. Each row is one
// spreadsheet + tab; CallReg.gs productDbMirror() writes every row that is On,
// at the DCCR mirror's times, and records what happened on the row.
//
// NO ITEM NAMES = EVERY PRODUCT, as the old sheet's QUERY did. "Only machines
// with an Address" is that QUERY's own `Where Col7 <> ''`, on by default.
// ===========================================================================

const EMPTY: ProductMirrorTarget = { name: '', spreadsheet: '', tab_name: '', item_names: [], needs_address: true, active: true };

const COLUMNS = 'Item Details Long, Item Details, Party Name, Sold Through, State, City, Address, Item Code, Item Name, '
  + 'Item Serial Number, PO No., PO Date, Warranty Number, Warranty Start Date, Warranty End Date, Warranty Status';

export function ProductMirrorCard() {
  const { can } = useAuth();
  const may = can('config.manage');
  const [rows, setRows] = useState<ProductMirrorTarget[] | null>(null);
  const [names, setNames] = useState<ProductName[]>([]);
  const [edit, setEdit] = useState<ProductMirrorTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);

  const load = async () => {
    try { setRows(await listProductMirrorTargets()); }
    catch (e) { setMsg({ tone: 'error', text: `Could not read the destinations: ${e instanceof Error ? e.message : String(e)}` }); }
  };
  useEffect(() => {
    if (!supabaseConfigured()) { setMsg({ tone: 'info', text: 'Connect the database to use this.' }); return; }
    void load();
    sbListProductNames().then(setNames).catch(() => setNames([]));
  }, []);

  // HOW MANY MACHINES each destination would get, from the install base's own
  // counts per Item Name. The Address rule is applied by the mirror, so this
  // is an upper bound when it is on.
  const machinesFor = useMemo(() => {
    const by = new Map(names.map((n) => [n.name.trim().toLowerCase(), n.machines]));
    const all = names.reduce((s, n) => s + n.machines, 0);
    return (t: ProductMirrorTarget) => t.item_names.length
      ? t.item_names.reduce((s, n) => s + (by.get(n.trim().toLowerCase()) ?? 0), 0)
      : all;
  }, [names]);

  const save = async () => {
    if (!edit) return;
    if (!edit.spreadsheet.trim() || !edit.tab_name.trim()) { setMsg({ tone: 'error', text: 'The spreadsheet and the tab name are both needed.' }); return; }
    setBusy(true); setMsg(null);
    const r = await saveProductMirrorTarget(edit);
    setBusy(false);
    logAudit({ action: edit.id ? 'config.product_mirror_edit' : 'config.product_mirror_add', target: `${edit.spreadsheet} / ${edit.tab_name}`,
      status: r.ok ? 'ok' : 'error', error: r.error, meta: { items: edit.item_names.length, active: edit.active } });
    if (!r.ok) { setMsg({ tone: 'error', text: r.error ?? 'Not saved.' }); return; }
    setEdit(null); setMsg({ tone: 'ok', text: 'Saved. The next mirror run writes it.' });
    await load();
  };

  const remove = async (t: ProductMirrorTarget) => {
    if (!t.id || !confirm(`Stop writing “${t.name || t.tab_name}”? The tab in the spreadsheet is left as it is.`)) return;
    setBusy(true);
    const r = await deleteProductMirrorTarget(t.id);
    setBusy(false);
    logAudit({ action: 'config.product_mirror_delete', target: `${t.spreadsheet} / ${t.tab_name}`, status: r.ok ? 'ok' : 'error', error: r.error });
    if (!r.ok) { setMsg({ tone: 'error', text: r.error ?? 'Not removed.' }); return; }
    await load();
  };

  // RUN NOW (the user, 2026-11-28: "I want to Trigger a Mirror Run - Give me
  // an Option to Trigger it Manually"). Asks the CallReg script to run the
  // mirror once and waits for its answer -- up to six minutes, sent once.
  const [running, setRunning] = useState<'' | 'product' | 'dccr'>('');
  const runNow = async (which: 'product' | 'dccr') => {
    if (!confirm(which === 'product'
      ? 'Run the Product Database mirror now? Every destination that is On is cleared and rewritten. It can take a few minutes.'
      : 'Run the DCCR mirror now? The DCCR_Mirror tab is cleared and rewritten. It can take a few minutes.')) return;
    setRunning(which); setMsg({ tone: 'info', text: 'Running — this can take a few minutes. Keep this page open.' });
    const t0 = Date.now();
    try {
      const r = await runMirrorNow(which);
      const secs = Math.round((Date.now() - t0) / 1000);
      const failed = Array.isArray(r.failed) ? (r.failed as string[]) : [];
      logAudit({ action: which === 'product' ? 'mirror.product_run_now' : 'mirror.dccr_run_now', status: r.ok ? 'ok' : 'error',
        error: r.ok ? undefined : String(r.error ?? failed.join(' ; ')), meta: { rows: r.rows, destinations: r.destinations, secs } });
      if (r.ok) {
        setMsg({ tone: 'ok', text: which === 'product'
          ? `Done in ${secs}s — ${Number(r.destinations ?? 0)} destination(s), ${Number(r.rows ?? 0).toLocaleString()} rows written.`
          : `Done in ${secs}s — ${Number(r.rows ?? 0).toLocaleString()} rows written to DCCR_Mirror.` });
      } else {
        setMsg({ tone: 'error', text: String(r.error ?? '') || `Some destinations failed: ${failed.join(' · ')}` });
      }
    } catch (e) {
      // THE REPLY CAN BE LOST WHEN THE RUN WAS NOT (see DriveShelvesCard): for
      // the Product Database mirror the destinations' Last run says.
      if (which === 'product') {
        try {
          const now = await listProductMirrorTargets();
          const done = now.filter((t) => t.last_run_at && new Date(t.last_run_at).getTime() >= t0 - 5000);
          if (done.length) {
            setMsg({ tone: done.some((t) => t.last_error) ? 'error' : 'ok',
              text: `Done — ${done.map((t) => `${t.name || t.tab_name}: ${(t.last_rows ?? 0).toLocaleString()} rows${t.last_error ? ` (failed: ${t.last_error})` : ''}`).join(' · ')}. (The script's reply did not reach the browser, so this was read back from the database.)` });
            return;
          }
        } catch { /* fall through to the error */ }
      }
      setMsg({ tone: 'error', text: `${e instanceof Error ? e.message : String(e)} The run may still be going or may have failed — check the Last run column in a minute${which === 'dccr' ? ' (for the DCCR mirror, the DCCR_Mirror_Status tab)' : ''}.` });
    } finally {
      setRunning('');
      if (which === 'product') await load();
    }
  };

  const set = (patch: Partial<ProductMirrorTarget>) => setEdit((e) => (e ? { ...e, ...patch } : e));

  return (
    <SectionCard title="Product Database mirror — where it writes">
      <p className="muted" style={{ marginTop: 0 }}>
        Each row is one Google Sheet tab. At the DCCR mirror’s times the CallReg script clears the tab from row 2 down (row 1, the heading, is left as
        it is) and writes the machines whose Item Name is chosen (none chosen = every product), in these columns: {COLUMNS}. The script’s
        Google account needs edit access to each spreadsheet.
      </p>
      {rows && rows.length === 0 && <p className="muted">No destinations yet.</p>}
      {rows && rows.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', fontSize: 13 }}>
            <thead><tr><th>Name</th><th>Spreadsheet / tab</th><th>Item Names</th><th>Address only</th><th>On</th><th>Machines</th><th>Last run</th><th /></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td>{t.name}</td>
                  <td style={{ wordBreak: 'break-all' }}>{t.spreadsheet}<br /><b>{t.tab_name}</b></td>
                  <td>{t.item_names.length ? t.item_names.join(', ') : <span className="muted">every product</span>}</td>
                  <td>{t.needs_address ? 'Yes' : 'No'}</td>
                  <td>{t.active ? 'On' : 'Off'}</td>
                  <td>{names.length ? `${machinesFor(t).toLocaleString()}${t.needs_address ? ' at most' : ''}` : ''}</td>
                  <td>{t.last_run_at ? <>{formatDayTime(t.last_run_at)} · {(t.last_rows ?? 0).toLocaleString()} rows</> : <span className="muted">not yet</span>}
                    {t.last_error ? <div style={{ color: 'var(--danger, #c00)' }}>{t.last_error}</div> : null}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {may && <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setEdit({ ...t })}>Edit</button>}
                    {may && <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => void remove(t)}>Delete</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {may && !edit && (
        <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-sm" disabled={rows === null || !!running} onClick={() => setEdit({ ...EMPTY })}>+ Add destination</button>
          <button className="btn btn-sm btn-primary" disabled={!!running || !rows?.some((t) => t.active)} onClick={() => void runNow('product')}
            title="Write every destination that is On, now">{running === 'product' ? 'Running…' : '▶ Run Product Database mirror now'}</button>
          <button className="btn btn-sm" disabled={!!running} onClick={() => void runNow('dccr')}
            title="Rewrite the DCCR_Mirror tab now">{running === 'dccr' ? 'Running…' : '▶ Run DCCR mirror now'}</button>
        </div>
      )}
      {edit && (
        <div style={{ display: 'grid', gap: 8, marginTop: 10, maxWidth: 720 }}>
          <input className="input" placeholder="Name (e.g. Air Supply sheet)" value={edit.name} onChange={(e) => set({ name: e.target.value })} />
          <input className="input" placeholder="Spreadsheet link or ID" value={edit.spreadsheet} onChange={(e) => set({ spreadsheet: e.target.value })} />
          <input className="input" placeholder="Tab name" value={edit.tab_name} onChange={(e) => set({ tab_name: e.target.value })} />
          <MultiPick values={edit.item_names} options={names.map((n) => n.name)} onChange={(v) => set({ item_names: v })}
            allLabel="Every product" noun="products" />
          <label className="row" style={{ gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={edit.needs_address} onChange={(e) => set({ needs_address: e.target.checked })} />
            <span>Only machines with an Address</span>
          </label>
          <label className="row" style={{ gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={edit.active} onChange={(e) => set({ active: e.target.checked })} />
            <span>On — written at each run</span>
          </label>
          <div className="muted" style={{ fontSize: 12 }}>
            {names.length ? `${machinesFor(edit).toLocaleString()} machine${machinesFor(edit) === 1 ? '' : 's'}${edit.needs_address ? ' at most (those with no Address are left out)' : ''}.` : ''}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void save()}>Save</button>
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setEdit(null)}>Cancel</button>
          </div>
        </div>
      )}
      {!may && <p className="muted" style={{ fontSize: 12 }}>Changing these needs the Admin config permission.</p>}
      {msg && <div className={`sheet-banner sheet-banner-${msg.tone}`} style={{ marginTop: 8 }}><span>{msg.text}</span></div>}
    </SectionCard>
  );
}
