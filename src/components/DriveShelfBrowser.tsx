import { useEffect, useMemo, useState } from 'react';
import { DriveIcon } from './ui/DriveIcon';
import { formatDay, formatDayTime } from '../lib/dates';
import { safeUrl } from '../lib/safeUrl';
import { supabaseConfigured, listDriveItems, type DriveItem, type DriveShelfKey } from '../lib/supabase';
import './table/table.css';

// ===========================================================================
// THE DRIVE FOLDERS OF A DOCUMENT PAGE (0512, the user, 2026-12-01: "inside
// that there are Folders and Files - So i need to mimic it here - recursively
// and maintain the Structure as in Drive").
//
// ONE EXPANDABLE TREE, IN THE APP'S OWN TABLE (the user, 2026-12-01: "One
// expandable tree + Match the UI of the App"): the same frame, toolbar,
// headings, zebra rows and hover as every register (table.css, the theme
// tokens), so it reads as part of RITHI in either theme. Every folder opens in
// place (▸ / ▾); the search keeps each match and the folders above it, opened.
// A file opens in Google Drive in a new tab, so the reader needs access to the
// shared drive itself.
// ===========================================================================

const byName = (a: DriveItem, b: DriveItem) =>
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

const sizeText = (n: number | null) => {
  if (n == null || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
};

const kindIcon = (it: DriveItem, open: boolean) => {
  if (it.is_folder) return open ? '📂' : '📁';
  const m = it.mime_type.toLowerCase();
  if (m.includes('pdf')) return '📕';
  if (m.includes('spreadsheet') || m.includes('excel') || m.includes('csv')) return '📊';
  if (m.includes('presentation') || m.includes('powerpoint')) return '📽️';
  if (m.includes('image')) return '🖼️';
  if (m.includes('video')) return '🎞️';
  return '📄';
};

type Row = { it: DriveItem; depth: number };
const INDENT = 20;

// HIDE OR SHOW COLUMNS (the user, 2026-12-01: "I want to be able to Hide or
// Unhide columns"). Name always shows -- it is the tree. The choice is kept per
// page on this device; a private window or blocked storage just shows the
// defaults.
type ColKey = 'modified' | 'size' | 'type' | 'open';
const OPTIONAL_COLS: { key: ColKey; label: string; width: number; on: boolean }[] = [
  { key: 'modified', label: 'Modified', width: 140, on: true },
  { key: 'size', label: 'Size', width: 100, on: true },
  { key: 'type', label: 'Type', width: 130, on: false },
  { key: 'open', label: 'Open in Drive', width: 96, on: true },
];
const colsKey = (shelf: string) => `rithi.driveshelf.cols.${shelf}`;
const typeText = (it: DriveItem) => {
  if (it.is_folder) return 'Folder';
  const m = it.mime_type.toLowerCase();
  if (m.includes('pdf')) return 'PDF';
  if (m.includes('google-apps.document') || m.includes('word')) return 'Document';
  if (m.includes('spreadsheet') || m.includes('excel')) return 'Spreadsheet';
  if (m.includes('csv')) return 'CSV';
  if (m.includes('presentation') || m.includes('powerpoint')) return 'Presentation';
  if (m.includes('image')) return 'Image';
  if (m.includes('video')) return 'Video';
  if (m.includes('zip') || m.includes('compressed')) return 'Archive';
  if (m.includes('shortcut')) return 'Shortcut';
  return 'File';
};

export function DriveShelfBrowser({ shelf, title }: { shelf: DriveShelfKey; title: string }) {
  const [items, setItems] = useState<DriveItem[] | null>(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [q, setQ] = useState('');
  const [shown, setShown] = useState<Set<ColKey>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(colsKey(shelf)) ?? 'null') as ColKey[] | null;
      if (Array.isArray(saved)) return new Set(saved.filter((k) => OPTIONAL_COLS.some((c) => c.key === k)));
    } catch { /* defaults */ }
    return new Set(OPTIONAL_COLS.filter((c) => c.on).map((c) => c.key));
  });
  const [colMenu, setColMenu] = useState(false);
  const flipCol = (k: ColKey) => setShown((cur) => {
    const n = new Set(cur); if (n.has(k)) n.delete(k); else n.add(k);
    try { localStorage.setItem(colsKey(shelf), JSON.stringify([...n])); } catch { /* per-device only */ }
    return n;
  });
  const cols = OPTIONAL_COLS.filter((c) => shown.has(c.key));
  const span = cols.length + 1;

  useEffect(() => {
    if (!supabaseConfigured()) { setErr('Connect the database to see the Drive folders.'); return; }
    listDriveItems(shelf).then(setItems).catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  }, [shelf]);

  // Each folder's contents, folders first then files, by name as Drive sorts.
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

  // Files under each folder, at any depth.
  const fileCount = useMemo(() => {
    const memo = new Map<string, number>();
    const count = (id: string): number => {
      const hit = memo.get(id);
      if (hit !== undefined) return hit;
      memo.set(id, 0);
      const n = (children.get(id) ?? []).reduce((s, c) => s + (c.is_folder ? count(c.id) : 1), 0);
      memo.set(id, n);
      return n;
    };
    (items ?? []).filter((i) => i.is_folder).forEach((f) => count(f.id));
    return memo;
  }, [items, children]);

  const query = q.trim().toLowerCase();

  // SEARCHING: an item stays if its name matches or something under it does;
  // every folder on the way to a match is shown open.
  const keep = useMemo(() => {
    if (!query) return null;
    const memo = new Map<string, boolean>();
    const visit = (it: DriveItem): boolean => {
      const hit = memo.get(it.id);
      if (hit !== undefined) return hit;
      const self = it.name.toLowerCase().includes(query);
      const below = it.is_folder && (children.get(it.id) ?? []).map(visit).some(Boolean);
      memo.set(it.id, self || below);
      return self || below;
    };
    (children.get('') ?? []).forEach(visit);
    return memo;
  }, [query, children]);

  const rows = useMemo(() => {
    const out: Row[] = [];
    const walk = (parent: string, depth: number) => {
      for (const it of children.get(parent) ?? []) {
        if (keep && !keep.get(it.id)) continue;
        out.push({ it, depth });
        if (it.is_folder && (keep ? true : open.has(it.id))) walk(it.id, depth + 1);
      }
    };
    walk('', 0);
    return out;
  }, [children, open, keep]);

  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allFolders = useMemo(() => (items ?? []).filter((i) => i.is_folder).map((i) => i.id), [items]);
  const lastSync = (items ?? []).reduce((m, it) => (it.synced_at > m ? it.synced_at : m), '');
  const totalFiles = (items ?? []).filter((i) => !i.is_folder).length;
  const matches = keep ? (items ?? []).filter((i) => i.name.toLowerCase().includes(query)).length : 0;

  if (err) return <div className="sheet-banner sheet-banner-error"><span>{err}</span></div>;

  return (
    <div className="dt-wrap">
      <div className="dt-toolbar">
        <input className="input" style={{ maxWidth: 320, flex: '1 1 220px' }} placeholder="🔎 Search every folder"
          value={q} onChange={(e) => setQ(e.target.value)} disabled={!items?.length} />
        <button className="btn btn-sm btn-ghost" disabled={!allFolders.length || !!query} onClick={() => setOpen(new Set(allFolders))}>▾ Expand all</button>
        <button className="btn btn-sm btn-ghost" disabled={!open.size || !!query} onClick={() => setOpen(new Set())}>▸ Collapse all</button>
        <div style={{ position: 'relative' }}>
          <button className="btn btn-sm btn-ghost" onClick={() => setColMenu((v) => !v)} aria-expanded={colMenu}>⚙ Columns</button>
          {colMenu && (
            <div style={{ position: 'absolute', top: '100%', left: 0, zIndex: 20, marginTop: 4, padding: '8px 10px', minWidth: 180,
              background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', boxShadow: 'var(--shadow)' }}
              onMouseLeave={() => setColMenu(false)}>
              <label className="row" style={{ gap: 8, alignItems: 'center', padding: '3px 0', color: 'var(--text-muted)' }}>
                <input type="checkbox" checked disabled /> Name
              </label>
              {OPTIONAL_COLS.map((c) => (
                <label key={c.key} className="row" style={{ gap: 8, alignItems: 'center', padding: '3px 0', cursor: 'pointer' }}>
                  <input type="checkbox" checked={shown.has(c.key)} onChange={() => flipCol(c.key)} /> {c.label}
                </label>
              ))}
            </div>
          )}
        </div>
        <div className="spacer" style={{ flex: 1 }} />
        <span className="muted" style={{ fontSize: 12 }}>
          {query
            ? `${matches.toLocaleString()} match${matches === 1 ? '' : 'es'}`
            : items ? `${totalFiles.toLocaleString()} file${totalFiles === 1 ? '' : 's'}` : ''}
          {lastSync ? ` · copied from Drive ${formatDayTime(lastSync)}` : ''}
        </span>
      </div>
      <div className="dt-scroll">
        <table className="dt" style={{ width: '100%', minWidth: 360 + cols.reduce((n, c) => n + c.width, 0) }}>
          <colgroup><col />{cols.map((c) => <col key={c.key} style={{ width: c.width }} />)}</colgroup>
          <thead>
            <tr>
              <th><span className="dt-th-label" style={{ cursor: 'default' }}>Name</span></th>
              {cols.map((c) => <th key={c.key}>{c.key === 'open' ? '' : <span className="dt-th-label" style={{ cursor: 'default' }}>{c.label}</span>}</th>)}
            </tr>
          </thead>
          <tbody>
            {items === null && <tr><td colSpan={span} className="dt-empty">Loading the Drive folders…</td></tr>}
            {items !== null && items.length === 0 && (
              <tr><td colSpan={span} className="dt-empty">
                No Drive folder has been copied here yet. An administrator links the {title} folder on Admin Config →
                Drive folders and presses Sync now.
              </td></tr>
            )}
            {items !== null && items.length > 0 && rows.length === 0 && <tr><td colSpan={span} className="dt-empty">Nothing matches “{q.trim()}”.</td></tr>}
            {rows.map(({ it, depth }) => {
              const isOpen = it.is_folder && (keep ? true : open.has(it.id));
              const href = it.is_folder ? undefined : safeUrl(it.url);
              const name = (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, paddingLeft: depth * INDENT, minWidth: 0 }}>
                  <span style={{ width: 14, display: 'inline-block', color: 'var(--text-muted)', flex: '0 0 auto' }}>
                    {it.is_folder ? (isOpen ? '▾' : '▸') : ''}
                  </span>
                  <span style={{ flex: '0 0 auto' }}>{kindIcon(it, isOpen)}</span>
                  <span className="dt-wrap-cell" style={{ fontWeight: it.is_folder ? 600 : 400 }}>{it.name}</span>
                  {it.is_folder && <span className="muted" style={{ fontSize: 12, flex: '0 0 auto' }}>{(fileCount.get(it.id) ?? 0).toLocaleString()}</span>}
                </span>
              );
              return (
                <tr key={it.id} className={it.is_folder || href ? 'dt-clickable' : undefined}
                  onClick={it.is_folder && !keep ? () => toggle(it.id) : undefined}>
                  <td>
                    {it.is_folder || !href
                      ? name
                      : <a href={safeUrl(it.url)} target="_blank" rel="noreferrer" style={{ color: 'inherit', textDecoration: 'none' }}>{name}</a>}
                  </td>
                  {shown.has('modified') && <td className="dt-nowrap-cell">{it.modified_at ? formatDay(it.modified_at) : ''}</td>}
                  {shown.has('size') && <td className="dt-nowrap-cell">{it.is_folder ? '' : sizeText(it.size_bytes)}</td>}
                  {shown.has('type') && <td className="dt-nowrap-cell">{typeText(it)}</td>}
                  {shown.has('open') && (
                    <td className="dt-nowrap-cell">
                      {href && (
                        <a className="btn btn-sm btn-ghost" href={safeUrl(it.url)} target="_blank" rel="noreferrer" title="Open in Google Drive"
                          onClick={(e) => e.stopPropagation()}>
                          <DriveIcon /> Open
                        </a>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
