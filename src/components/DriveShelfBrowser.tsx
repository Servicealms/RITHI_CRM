import { useEffect, useMemo, useState } from 'react';
import { DriveIcon } from './ui/DriveIcon';
import { formatDay, formatDayTime } from '../lib/dates';
import { safeUrl } from '../lib/safeUrl';
import { supabaseConfigured, listDriveItems, type DriveItem, type DriveShelfKey } from '../lib/supabase';

// ===========================================================================
// THE DRIVE FOLDERS OF A DOCUMENT PAGE (0512, the user, 2026-12-01: "inside
// that there are Folders and Files - So i need to mimic it here - recursively
// and maintain the Structure as in Drive").
//
// Reads drive_items -- the tree the CallReg script copied in -- and shows it the
// way Drive does: folders first, then files, one level at a time, with a trail
// back up. Typing in the search looks through EVERY level and says where each
// match lives. A file opens in Google Drive in a new tab, so the reader needs
// access to the shared drive itself.
// ===========================================================================

const byName = (a: DriveItem, b: DriveItem) =>
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

const sizeText = (n: number | null) => {
  if (n == null || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
};

const kindIcon = (it: DriveItem) => {
  if (it.is_folder) return '📁';
  const m = it.mime_type.toLowerCase();
  if (m.includes('pdf')) return '📕';
  if (m.includes('spreadsheet') || m.includes('excel') || m.includes('csv')) return '📊';
  if (m.includes('presentation') || m.includes('powerpoint')) return '📽️';
  if (m.includes('image')) return '🖼️';
  if (m.includes('video')) return '🎞️';
  if (m.includes('document') || m.includes('word')) return '📄';
  return '📄';
};

export function DriveShelfBrowser({ shelf, title }: { shelf: DriveShelfKey; title: string }) {
  const [items, setItems] = useState<DriveItem[] | null>(null);
  const [err, setErr] = useState('');
  const [trail, setTrail] = useState<DriveItem[]>([]);   // the folders opened, top first
  const [q, setQ] = useState('');

  useEffect(() => {
    if (!supabaseConfigured()) { setErr('Connect the database to see the Drive folders.'); return; }
    listDriveItems(shelf).then(setItems).catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  }, [shelf]);

  const children = useMemo(() => {
    const m = new Map<string, DriveItem[]>();
    (items ?? []).forEach((it) => {
      const k = it.parent_id ?? '';
      const list = m.get(k) ?? [];
      list.push(it); m.set(k, list);
    });
    m.forEach((list) => list.sort((a, b) => (a.is_folder === b.is_folder ? byName(a, b) : a.is_folder ? -1 : 1)));
    return m;
  }, [items]);

  // How many files sit under each folder, at any depth -- shown beside it.
  const fileCount = useMemo(() => {
    const memo = new Map<string, number>();
    const count = (id: string): number => {
      if (memo.has(id)) return memo.get(id)!;
      memo.set(id, 0);
      const n = (children.get(id) ?? []).reduce((s, c) => s + (c.is_folder ? count(c.id) : 1), 0);
      memo.set(id, n);
      return n;
    };
    (items ?? []).filter((i) => i.is_folder).forEach((f) => count(f.id));
    return memo;
  }, [items, children]);

  const here = trail.length ? trail[trail.length - 1].id : '';
  const query = q.trim().toLowerCase();
  const shown = query
    ? (items ?? []).filter((it) => it.name.toLowerCase().includes(query)).sort(byName).slice(0, 500)
    : (children.get(here) ?? []);
  const lastSync = (items ?? []).reduce((m, it) => (it.synced_at > m ? it.synced_at : m), '');
  const totalFiles = (items ?? []).filter((i) => !i.is_folder).length;

  const open = (f: DriveItem) => { setQ(''); setTrail((t) => [...t, f]); };
  // A search hit that is a folder: rebuild the trail from the root down to it.
  const openDeep = (f: DriveItem) => {
    const byId = new Map((items ?? []).map((i) => [i.id, i]));
    const chain: DriveItem[] = [];
    let cur: DriveItem | undefined = f;
    while (cur) { chain.unshift(cur); cur = cur.parent_id ? byId.get(cur.parent_id) : undefined; }
    setQ(''); setTrail(chain);
  };

  if (err) return <div className="sheet-banner sheet-banner-error"><span>{err}</span></div>;
  if (items === null) return <p className="muted">Loading the Drive folders…</p>;
  if (items.length === 0) {
    return (
      <p className="muted">
        No Drive folder has been copied here yet. An administrator links the {title} folder on Admin Config →
        Drive folders and presses Sync now.
      </p>
    );
  }

  return (
    <div>
      <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
        <input className="input" style={{ maxWidth: 320 }} placeholder="🔎 Search every folder" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted" style={{ fontSize: 12 }}>
          {totalFiles.toLocaleString()} file{totalFiles === 1 ? '' : 's'} · copied from Drive {lastSync ? formatDayTime(lastSync) : ''}
        </span>
      </div>
      {!query && (
        <div className="row" style={{ gap: 4, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8, fontSize: 14 }}>
          <button className="btn btn-ghost btn-sm" onClick={() => setTrail([])}>📁 {title}</button>
          {trail.map((f, i) => (
            <span key={f.id} className="row" style={{ gap: 4, alignItems: 'center' }}>
              <span className="muted">›</span>
              <button className="btn btn-ghost btn-sm" onClick={() => setTrail((t) => t.slice(0, i + 1))}>{f.name}</button>
            </span>
          ))}
        </div>
      )}
      {query && <p className="muted" style={{ fontSize: 12, margin: '0 0 8px' }}>{shown.length.toLocaleString()}{shown.length === 500 ? '+' : ''} match{shown.length === 1 ? '' : 'es'} in every folder.</p>}
      <div style={{ overflowX: 'auto' }}>
        <table className="table" style={{ width: '100%', fontSize: 13 }}>
          <thead><tr><th>Name</th>{query && <th>Folder</th>}<th>Modified</th><th>Size</th><th /></tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={query ? 5 : 4} className="muted">{query ? 'Nothing matches.' : 'This folder is empty.'}</td></tr>}
            {shown.map((it) => (
              <tr key={it.id}>
                <td>
                  {it.is_folder
                    ? <button className="btn btn-ghost btn-sm" style={{ padding: 0 }} onClick={() => (query ? openDeep(it) : open(it))}>
                        {kindIcon(it)} <b>{it.name}</b> <span className="muted">({(fileCount.get(it.id) ?? 0).toLocaleString()})</span>
                      </button>
                    : <a href={safeUrl(it.url)} target="_blank" rel="noreferrer">{kindIcon(it)} {it.name}</a>}
                </td>
                {query && <td className="muted">{it.path || title}</td>}
                <td>{it.modified_at ? formatDay(it.modified_at) : ''}</td>
                <td>{it.is_folder ? '' : sizeText(it.size_bytes)}</td>
                <td>{!it.is_folder && it.url && (
                  <a className="btn btn-sm btn-ghost" href={safeUrl(it.url)} target="_blank" rel="noreferrer" title="Open in Google Drive">
                    <DriveIcon /> Open
                  </a>
                )}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
