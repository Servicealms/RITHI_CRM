import { useEffect, useState } from 'react';
import { SectionCard } from '../components/ui/ui';
import { useAuth } from '../lib/auth';
import { logAudit } from '../lib/audit';
import { formatDayTime } from '../lib/dates';
import { runMirrorNow } from '../lib/sheets';
import { supabaseConfigured, listDriveShelves, saveDriveShelf, type DriveShelf } from '../lib/supabase';

// ===========================================================================
// ADMIN CONFIG -> DRIVE FOLDERS (0512): which Google Drive folder feeds which
// document page. The CallReg script copies each linked folder -- every folder
// and file under it -- onto its page at the DCCR mirror's times, or now with
// Sync now. A moved folder is a new link here, never a code change.
// ===========================================================================

export function DriveShelvesCard() {
  const { can } = useAuth();
  const may = can('config.manage');
  const [rows, setRows] = useState<DriveShelf[] | null>(null);
  const [draft, setDraft] = useState<Record<string, { folder: string; active: boolean }>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);

  const load = async () => {
    try {
      const r = await listDriveShelves();
      setRows(r);
      setDraft(Object.fromEntries(r.map((s) => [s.shelf, { folder: s.folder, active: s.active }])));
    } catch (e) { setMsg({ tone: 'error', text: `Could not read the settings: ${e instanceof Error ? e.message : String(e)}` }); }
  };
  useEffect(() => {
    if (!supabaseConfigured()) { setMsg({ tone: 'info', text: 'Connect the database to use this.' }); return; }
    if (may) void load();
  }, [may]);

  const dirty = (s: DriveShelf) => draft[s.shelf] && (draft[s.shelf].folder.trim() !== s.folder || draft[s.shelf].active !== s.active);

  const save = async (s: DriveShelf) => {
    const d = draft[s.shelf]; if (!d) return;
    setBusy(true); setMsg(null);
    const r = await saveDriveShelf(s.shelf, d);
    setBusy(false);
    logAudit({ action: 'config.drive_shelf', target: s.shelf, status: r.ok ? 'ok' : 'error', error: r.error, meta: { active: d.active, linked: !!d.folder.trim() } });
    if (!r.ok) { setMsg({ tone: 'error', text: r.error ?? 'Not saved.' }); return; }
    setMsg({ tone: 'ok', text: `${s.label}: saved. Press Sync now to copy it, or wait for the next run.` });
    await load();
  };

  const syncNow = async () => {
    if (!confirm('Copy every linked Drive folder onto its page now? It can take a few minutes.')) return;
    setBusy(true); setMsg({ tone: 'info', text: 'Syncing — this can take a few minutes. Keep this page open.' });
    const t0 = Date.now();
    try {
      const r = await runMirrorNow('drive');
      const secs = Math.round((Date.now() - t0) / 1000);
      const done = Array.isArray(r.done) ? (r.done as string[]) : [];
      const failed = Array.isArray(r.failed) ? (r.failed as string[]) : [];
      logAudit({ action: 'config.drive_sync_now', status: r.ok ? 'ok' : 'error', error: r.ok ? undefined : String(r.error ?? failed.join(' ; ')), meta: { secs } });
      setMsg(r.ok
        ? { tone: 'ok', text: `Done in ${secs}s — ${done.join(' · ') || 'no folder is linked and On'}.` }
        : { tone: 'error', text: String(r.error ?? '') || `Failed: ${failed.join(' · ')}${done.length ? ` (done: ${done.join(' · ')})` : ''}` });
    } catch (e) {
      // THE REPLY CAN BE LOST WHEN THE RUN WAS NOT (reported 2026-12-01: "Could
      // not load from the sheet" while all four folders had synced). So the
      // database is asked: a Last sync newer than this run's start is the
      // answer, and is reported as one.
      try {
        const now = await listDriveShelves();
        const done = now.filter((s) => s.last_sync_at && new Date(s.last_sync_at).getTime() >= t0 - 5000);
        if (done.length) {
          setMsg({ tone: done.some((s) => s.last_error) ? 'error' : 'ok',
            text: `Synced — ${done.map((s) => `${s.label}: ${(s.last_items ?? 0).toLocaleString()}${s.last_error ? ` (failed: ${s.last_error})` : ''}`).join(' · ')}. (The script's reply did not reach the browser, so this was read back from the database.)` });
          return;
        }
      } catch { /* fall through to the error */ }
      setMsg({ tone: 'error', text: `${e instanceof Error ? e.message : String(e)} The sync may still be running or may have failed — press Refresh in a minute and check Last sync.` });
    } finally {
      setBusy(false);
      await load();
    }
  };

  if (!may) return null;
  return (
    <SectionCard title="Drive folders — the document pages">
      <p className="muted" style={{ marginTop: 0 }}>
        Paste the Google Drive folder link for each page. At the DCCR mirror’s times the CallReg script copies the folder —
        every folder and file under it, in the same structure — onto that page. The script’s Google account must be able
        to open the folders.
      </p>
      {rows && (
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', fontSize: 13 }}>
            <thead><tr><th>Page</th><th>Drive folder link</th><th>On</th><th>Last sync</th><th /></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.shelf}>
                  <td style={{ whiteSpace: 'nowrap' }}><b>{s.label}</b></td>
                  <td style={{ minWidth: 280 }}>
                    <input className="input" style={{ width: '100%' }} placeholder="https://drive.google.com/drive/folders/…"
                      value={draft[s.shelf]?.folder ?? ''} disabled={busy}
                      onChange={(e) => setDraft((d) => ({ ...d, [s.shelf]: { ...d[s.shelf], folder: e.target.value } }))} />
                  </td>
                  <td>
                    <input type="checkbox" checked={draft[s.shelf]?.active ?? false} disabled={busy}
                      onChange={(e) => setDraft((d) => ({ ...d, [s.shelf]: { ...d[s.shelf], active: e.target.checked } }))} />
                  </td>
                  <td>
                    {s.last_sync_at ? <>{formatDayTime(s.last_sync_at)} · {(s.last_items ?? 0).toLocaleString()} items</> : <span className="muted">not yet</span>}
                    {s.last_error ? <div style={{ color: 'var(--danger, #c00)' }}>{s.last_error}</div> : null}
                  </td>
                  <td><button className="btn btn-sm" disabled={busy || !dirty(s)} onClick={() => void save(s)}>Save</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="row" style={{ gap: 8, marginTop: 8 }}>
        <button className="btn btn-sm btn-primary" disabled={busy || !rows?.some((s) => s.active && s.folder.trim())} onClick={() => void syncNow()}>
          {busy ? 'Working…' : '▶ Sync now'}
        </button>
      </div>
      {msg && <div className={`sheet-banner sheet-banner-${msg.tone}`} style={{ marginTop: 8 }}><span>{msg.text}</span></div>}
    </SectionCard>
  );
}
