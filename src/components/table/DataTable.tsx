import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { SelectPicker } from '../ui/SelectPicker';
import { groupTree, NO_GROUP, type GroupNode } from './group';
import { useAuth } from '../../lib/auth';
import { formatSmartDate } from '../../lib/format';
import { useUserNames, looksLikeUserId, nameForUserId } from '../../lib/userNames';
import { getView, setView, sheetsConfigured, type TableView } from '../../lib/sheets';
import { myTableView, setRoleTableView, clearRoleTableView, supabaseConfigured, type RoleTableView } from '../../lib/supabase';
import { ROLE_KEYS } from '../../lib/rbac';
import './table.css';

// Cache of shared (admin-set) views per table key, so we fetch each once.
const globalViewCache: Record<string, TableView | null | undefined> = {};

// ===========================================================================
// TABLE SYSTEM — shared across every module.
// Defaults (per spec):
//   • Text-wrap every cell in every column (wrap = true by default)
//   • Column rearrange via drag-and-drop on the header
//   • Adjustable overall table width
//   • Per-column width adjuster (drag the right edge of a header cell)
//   • Sticky header row
//   • Configurable number of rows shown before the body scrolls
// Per-table overrides are accepted through props but the defaults above apply
// unless a caller opts out.
// ===========================================================================

export interface Column<T> {
  key: string;
  header: string;
  width?: number; // initial px width
  render?: (row: T) => ReactNode;
  accessor?: (row: T) => string | number; // for sorting / default text
  align?: 'left' | 'center' | 'right';
  wrap?: boolean; // override the table-level wrap default
  sortable?: boolean;
  /** A hover note on the heading: what the column means, where its name alone
   *  is easy to misread. */
  headerTitle?: string;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  // ---- system defaults (overridable) ----
  wrapCells?: boolean; // default true → text wrap every cell
  reorderable?: boolean; // default true → drag to rearrange columns
  resizable?: boolean; // default true → per-column width adjuster
  stickyHeader?: boolean; // default true
  rowsBeforeScroll?: number; // default 10 → rows visible before body scrolls
  tableWidth?: number | 'auto'; // overall table width control
  // ---- behaviour ----
  onRowClick?: (row: T) => void;
  emptyText?: string;
  toolbar?: ReactNode;
  /** Where the Filters (and Group) controls render, when the page wants them
   *  in its own search row rather than above the table (Call History,
   *  2026-11-28: "Move Filters also to the Same Row as other Filters are").
   *  Null or absent: above the table, as everywhere else. */
  controlsSlot?: HTMLElement | null;
  onLoadMore?: () => void | Promise<void>; // renders a Load more in the footer
  moreAvailable?: boolean;                  // whether another page may exist
  loadingMore?: boolean;
  storageKey?: string; // persists column order/width per table
  dense?: boolean;
  // Full field list for the Columns picker (so any schema field can be added).
  // If omitted, the field list is derived from the data rows' keys.
  // `render` lets a module make one of those fields readable — a jsonb column
  // is honest as JSON but nobody can read it, so the owner can supply a
  // summary instead.
  allFields?: { key: string; header?: string; render?: (row: T) => ReactNode }[];
  /** Tick boxes down the left, for an action over many rows at once. The
   *  module owns the selection so it can act on it; the table only offers it. */
  selectable?: boolean;
  selected?: Set<string>;
  onSelectedChange?: (next: Set<string>) => void;
  /** Shown above the table while anything is ticked. */
  bulkBar?: (ids: string[], clear: () => void) => ReactNode;
  /** Columns this register can be GROUPED by — "engineer wise" and the like.
   *  The chosen one is remembered per user, as filters are: what you are
   *  looking at is yours, not the machine's. */
  groupable?: { key: string; label: string }[];
  // How the register OPENS when this reader has never chosen a grouping. A
  // stored choice always wins — including the empty one, so somebody who
  // deliberately ungroups stays ungrouped rather than having it put back on
  // every visit.
  defaultGroup?: string[];
  /** A grouping the register ALWAYS uses (the user, 2026-10-04, Technical /
   *  Service Notes: "Group it by Product always. Default."). Overrides the
   *  stored choice and a saved view's grouping, and hides the grouping control,
   *  so nobody's earlier "no grouping" can switch it off. */
  lockGroup?: string[];
  /** Told the keys of the columns shown, in their order, whenever that
   *  changes -- so an export can take "only the selected columns". */
  onVisibleColumns?: (keys: string[]) => void;
}

// A cell value straight from the data may not be a primitive: a jsonb column
// (spare_request_lines.approval_data, user_directory.extra, reports.data …)
// arrives as an object, and React refuses to render one — it throws error #31
// and unmounts the WHOLE app, so a single such column blanks the page. Show it
// as compact JSON instead, and an empty object as nothing.
//
// Only raw values go through this. A column's own render() may legitimately
// return elements or arrays of them, and is left untouched.
//
// A raw value is also STORED, not presented. A timestamp arrives as
// "2026-09-02T06:44:28.719905+00:00" and created_by as the author's UUID —
// neither is what the column means to show. So a value that is unmistakably one
// of those (an anchored ISO shape; a UUID we hold a name for) is rendered the
// way the rest of the app renders it: the app date format, and the person's
// name. Anything else is passed through untouched, and an unknown id still
// shows as itself rather than going blank.
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?$/;
const rawCell = (v: unknown, names: Record<string, string> = {}): ReactNode => {
  if (v !== null && typeof v === 'object') {
    try {
      const text = JSON.stringify(v);
      return text === '{}' || text === '[]' ? '' : text;
    } catch { return ''; }   // circular, or otherwise unserialisable
  }
  if (typeof v === 'string') {
    const t = v.trim();
    if (ISO_DATE_RE.test(t)) return formatSmartDate(t);
    if (looksLikeUserId(t)) return nameForUserId(t, names);
  }
  return v as ReactNode;
};

const INTERNAL_KEYS = new Set(['id', 'createdAt', 'updatedAt', 'ownerId', '_seedOrder', '_synced', '_pending']);

interface TableFilter {
  key: string;
  op: string; // contains | notcontains | eq | neq | gt | lt | between
  value: string;
  value2?: string;
}
const humanize = (k: string) =>
  k.replace(/([A-Z])/g, ' $1').replace(/[_]+/g, ' ').replace(/^./, (c) => c.toUpperCase()).trim();

const ROW_HEIGHT_DEFAULT = 44;
const ROW_HEIGHT_DENSE = 34;

interface Persisted {
  order: string[];
  widths: Record<string, number>;
  hidden?: string[];
  // WHEN this reader arranged it. Compared against the role layout's `set_at`
  // so the later decision wins; absent on a layout saved before 0120, which
  // therefore reads as "arranged at the dawn of time" and yields to an
  // administrator — an upgrade must not look like somebody actively choosing.
  at?: number;
}

export function DataTable<T>({
  columns,
  rows,
  getRowId,
  wrapCells = true,
  reorderable = true,
  resizable = true,
  stickyHeader = true,
  rowsBeforeScroll = 10,
  tableWidth = 'auto',
  onRowClick,
  emptyText = 'No records yet.',
  toolbar,
  controlsSlot,
  onLoadMore,
  moreAvailable,
  loadingMore,
  storageKey,
  dense = false,
  allFields,
  groupable,
  defaultGroup,
  lockGroup,
  onVisibleColumns,
  selectable,
  selected,
  onSelectedChange,
  bulkBar,
}: DataTableProps<T>) {
  const persistKey = storageKey ? `rithi.table.${storageKey}` : null;
  const { can, user } = useAuth();
  // Resolves created_by / recorded_by UUIDs to names (see rawCell).
  const userNameMap = useUserNames();

  // Base (curated) columns + every other schema/data field as an addable column
  // (hidden by default). This makes the ⚙ Columns picker list all fields.
  const baseKeys = useMemo(() => new Set(columns.map((c) => c.key)), [columns]);
  const extraKeys = useMemo(() => {
    const source =
      allFields?.map((f) => f.key) ??
      (() => {
        const ks = new Set<string>();
        rows.slice(0, 50).forEach((r) => Object.keys(r as Record<string, unknown>).forEach((k) => ks.add(k)));
        return [...ks];
      })();
    const seen = new Set<string>();
    const out: string[] = [];
    source.forEach((k) => {
      if (!baseKeys.has(k) && !INTERNAL_KEYS.has(k) && !k.startsWith('_') && !seen.has(k)) {
        seen.add(k);
        out.push(k);
      }
    });
    return out;
  }, [allFields, rows, baseKeys]);
  const labelFor = (k: string) => allFields?.find((f) => f.key === k)?.header ?? humanize(k);
  const renderFor = (k: string) => allFields?.find((f) => f.key === k)?.render;
  const mergedColumns = useMemo<Column<T>[]>(() => {
    const extra: Column<T>[] = extraKeys.map((k) => {
      const own = renderFor(k);
      return {
        key: k,
        header: labelFor(k),
        width: 140,
        render: own ?? ((r: T) => rawCell((r as Record<string, unknown>)[k] ?? '', userNameMap)),
      };
    });
    return [...columns, ...extra];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns, extraKeys, userNameMap]);
  const defaultHidden = useMemo(() => new Set(extraKeys), [extraKeys]);
  const viewActiveRef = useRef(false);

  const [order, setOrder] = useState<string[]>(() => columns.map((c) => c.key));
  const [widths, setWidths] = useState<Record<string, number>>(() =>
    Object.fromEntries(columns.map((c) => [c.key, c.width ?? 160])),
  );
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const [colPanel, setColPanel] = useState(false);
  const [viewMsg, setViewMsg] = useState('');
  // The role layout in force, so the panel can say whose it is.
  const [roleView, setRoleView] = useState<{ view: RoleTableView; setAt: number; role: string } | null>(null);
  const [roleTarget, setRoleTarget] = useState('');

  // Wrap text in every cell — ON by default for every table, with a toggle so a
  // user can switch to single-line (truncated) rows. Persisted per table.
  const wrapKey = persistKey ? `${persistKey}.wrap` : null;
  const [wrapAll, setWrapAll] = useState<boolean>(() => {
    try {
      const saved = wrapKey ? localStorage.getItem(wrapKey) : null;
      return saved == null ? wrapCells : saved !== '0';
    } catch { return wrapCells; }
  });
  const toggleWrap = () => setWrapAll((w) => {
    const next = !w;
    if (wrapKey) { try { localStorage.setItem(wrapKey, next ? '1' : '0'); } catch { /* ignore */ } }
    return next;
  });

  // ---- user-defined filters over the full field list ----
  //
  // Keyed by the SIGNED-IN USER, not just the screen. A filter changes what you
  // are looking at, and one left behind on a shared desk followed the next
  // person into their session: a Hotline Engineer opened Pending Registrations,
  // the page loaded all 130 rows, and a filter someone else had saved hid every
  // one of them. Column widths may be shared; what you can see may not.
  const filtersKey = persistKey ? `${persistKey}.filters.${user?.id ?? 'anon'}` : null;
  const [filters, setFilters] = useState<TableFilter[]>(() => {
    try { return filtersKey ? JSON.parse(localStorage.getItem(filtersKey) || '[]') : []; } catch { return []; }
  });
  const [filterPanel, setFilterPanel] = useState(false);

  // ---- grouping (engineer wise, and whatever else a register offers) ----
  const groupKeyStore = persistKey ? `${persistKey}.group.${user?.id ?? 'anon'}` : null;
  // LEVELS, in order: Region, then Engineer, then Call Status. Stored as a list
  // so an older single-key value still reads.
  const [chosenGroupKeys, setGroupKeys] = useState<string[]>(() => {
    try {
      const raw = groupKeyStore ? localStorage.getItem(groupKeyStore) : null;
      // NOTHING STORED is different from STORED AS EMPTY. The first is a reader
      // who has never touched the grouping, and gets the register's own default;
      // the second is one who deliberately turned it off, and keeps it off.
      if (raw === null) return defaultGroup ?? [];
      const v = raw.startsWith('[') ? JSON.parse(raw) : [raw];
      return Array.isArray(v) ? v.filter((k) => typeof k === 'string' && k) : [];
    } catch { return defaultGroup ?? []; }
  });
  const groupKeys = lockGroup ?? chosenGroupKeys;
  const saveGroupKeys = (ks: string[]) => {
    if (lockGroup) return;
    const clean = ks.filter(Boolean);
    setGroupKeys(clean);
    setExpanded(new Set());
    if (groupKeyStore) { try { localStorage.setItem(groupKeyStore, JSON.stringify(clean)); } catch { /* ignore */ } }
  };
  // GROUPS OPEN CLOSED (the user's rule, 2026-09-06). Held as the set of groups
  // deliberately OPENED rather than the set closed: a group nobody has touched
  // is shut, so groups that appear later — when Load more brings rows for an
  // engineer who was not on the first page — arrive shut too, with no
  // bookkeeping to keep them that way.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const saveFilters = (fs: TableFilter[]) => {
    setFilters(fs);
    if (filtersKey) { try { localStorage.setItem(filtersKey, JSON.stringify(fs)); } catch { /* ignore */ } }
  };

  const fieldMeta = useMemo(() => {
    const meta: Record<string, { type: 'text' | 'number' | 'enum'; values?: string[] }> = {};
    const sample = rows.slice(0, 300);
    mergedColumns.forEach((c) => {
      if (c.key.startsWith('_')) return;
      const vals = sample.map((r) => (r as Record<string, unknown>)[c.key]).filter((v) => v != null && v !== '');
      if (vals.length === 0) { meta[c.key] = { type: 'text' }; return; }
      const allNum = vals.every((v) => !isNaN(Number(v)));
      const distinct = new Set(vals.map((v) => String(v)));
      if (allNum && distinct.size > 8) meta[c.key] = { type: 'number' };
      else if (distinct.size <= 20) meta[c.key] = { type: 'enum', values: [...distinct].sort() };
      else meta[c.key] = { type: 'text' };
    });
    return meta;
  }, [mergedColumns, rows]);

  const opsFor = (key: string): [string, string][] => {
    const t = fieldMeta[key]?.type;
    if (t === 'number') return [['eq', '='], ['neq', '≠'], ['gt', '>'], ['lt', '<'], ['between', 'between']];
    if (t === 'enum') return [['eq', 'is'], ['neq', 'is not']];
    return [['contains', 'contains'], ['notcontains', 'not contains'], ['eq', 'equals']];
  };

  const matchFilter = (f: TableFilter, row: T) => {
    const raw = (row as Record<string, unknown>)[f.key];
    const s = String(raw ?? '').toLowerCase();
    const v = String(f.value ?? '').toLowerCase();
    if (fieldMeta[f.key]?.type === 'number') {
      const n = Number(raw), a = Number(f.value), b = Number(f.value2);
      switch (f.op) {
        case 'eq': return n === a;
        case 'neq': return n !== a;
        case 'gt': return n > a;
        case 'lt': return n < a;
        case 'between': return n >= a && n <= b;
        default: return s.includes(v);
      }
    }
    switch (f.op) {
      case 'eq': return s === v;
      case 'neq': return s !== v;
      case 'notcontains': return !s.includes(v);
      default: return s.includes(v);
    }
  };
  const activeFilters = filters.filter((f) => (f.op === 'between' ? f.value !== '' || (f.value2 ?? '') !== '' : f.value !== ''));
  const filteredRows = useMemo(
    () => (activeFilters.length ? rows.filter((r) => activeFilters.every((f) => matchFilter(f, r))) : rows),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, filters, fieldMeta],
  );

  const applyView = (v: TableView | null | undefined) => {
    if (!v) return;
    // EVERY COLUMN THE PICKER OFFERS, NOT ONLY THE ON-SCREEN ONES (the user,
    // 2026-12-24: "in Product Database there were about 40+ columns, why is it
    // showing only 13?"). This used `columns` -- the curated set -- so a saved
    // layout (the reader's or the role's) rebuilt the order WITHOUT the extra
    // fields, and the ⚙ Columns picker shrank to the curated thirteen. An extra
    // field the saved layout never mentions stays hidden, as it opens.
    const allKeys = mergedColumns.map((c) => c.key);
    const unseenExtras = v.order ? allKeys.filter((k) => !baseKeys.has(k) && !v.order!.includes(k)) : [];
    if (v.order) {
      const valid = v.order.filter((k) => allKeys.includes(k));
      const missing = allKeys.filter((k) => !valid.includes(k));
      // A column added since the layout was saved goes at the END -- except one
      // the screen puts FIRST (Party Master's Actions, 2026-10-03), which would
      // otherwise land thirty columns to the right of where it was put.
      const lead = missing.filter((k) => k === columns[0]?.key);
      setOrder([...lead, ...valid, ...missing.filter((k) => !lead.includes(k))]);
    }
    if (v.widths) setWidths((w) => ({ ...w, ...v.widths }));
    if (Array.isArray(v.hidden)) setHidden(new Set([...v.hidden, ...unseenExtras]));
  };

  // ---- whose layout applies ------------------------------------------------
  //
  // Three answers, and they are ranked BY WHEN THEY WERE DECIDED, not by who
  // decided (0120, the same rule as the DCCR's Auto Save default):
  //
  //   1. what an administrator set FOR THIS READER'S ROLE, or for everyone;
  //   2. what this reader arranged themselves;
  //   3. the register's built-in columns.
  //
  // Between 1 and 2, the LATER one wins. "The admin always wins" would make
  // every reader's column picker a lie; "your own always wins" would make
  // "apply to a role" a lie. The reader's arrangement therefore carries a time
  // (`at`), and the role layout carries `set_at`, stamped by the database so a
  // caller cannot back-date one.
  useEffect(() => {
    if (!persistKey) return;
    let cancelled = false;

    const mine = (() => {
      const raw = localStorage.getItem(persistKey);
      if (!raw) return null;
      try { return JSON.parse(raw) as Persisted; } catch { return null; }
    })();
    const applyMine = () => {
      if (!mine) return;
      setWidths((w) => ({ ...w, ...mine.widths }));
      if (mine.order) applyView({ order: mine.order });
      // An extra field this saved layout never placed opens hidden, as on a
      // first visit (see applyView).
      const placed = new Set(mine.order ?? []);
      const unplaced = [...defaultHidden].filter((k) => !placed.has(k));
      setHidden(new Set(Array.isArray(mine.hidden) ? [...mine.hidden, ...unplaced] : [...defaultHidden]));
      viewActiveRef.current = true;
    };

    // Show the reader's own immediately — the role layout is a round trip away
    // and a register that renders bare for half a second reads as broken.
    applyMine();

    if (!storageKey || !supabaseConfigured()) {
      // No database: the sheet-era shared default is the only other answer.
      if (mine || !sheetsConfigured()) return;
      if (globalViewCache[storageKey ?? ''] !== undefined) {
        const cached = globalViewCache[storageKey ?? ''];
        if (cached) { applyView(cached); viewActiveRef.current = true; }
        return;
      }
      void getView(storageKey ?? '').then((v) => {
        globalViewCache[storageKey ?? ''] = v;
        if (!cancelled && v) { applyView(v); viewActiveRef.current = true; }
      });
      return () => { cancelled = true; };
    }

    void myTableView(storageKey)
      .then((role: { view: RoleTableView; setAt: number; role: string } | null) => {
        if (cancelled || !role) return;
        setRoleView(role);
        // The later decision stands.
        if (mine && Number(mine.at ?? 0) >= role.setAt) return;
        applyView(role.view);
        if (Array.isArray(role.view.group)) saveGroupKeys(role.view.group);
        if (typeof role.view.wrap === 'boolean') setWrapAll(role.view.wrap);
        viewActiveRef.current = true;
      })
      .catch(() => { /* no role layout readable — the reader's own stands */ });

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistKey]);

  // keep order/widths/hidden in sync when the column set (incl. schema fields) changes
  useEffect(() => {
    const allKeys = mergedColumns.map((c) => c.key);
    setOrder((prev) => {
      const known = prev.filter((k) => allKeys.includes(k));
      const added = allKeys.filter((k) => !known.includes(k));
      return [...known, ...added];
    });
    setWidths((prev) => {
      const next = { ...prev };
      mergedColumns.forEach((c) => {
        if (next[c.key] == null) next[c.key] = c.width ?? 160;
      });
      return next;
    });
    // Extra (schema) fields are hidden by default until a saved view says otherwise.
    if (!viewActiveRef.current) {
      setHidden((prev) => {
        const next = new Set(prev);
        allKeys.forEach((k) => { if (!baseKeys.has(k)) next.add(k); });
        return next;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mergedColumns.map((c) => c.key).join('|')]);

  const persist = (nextOrder: string[], nextWidths: Record<string, number>, nextHidden: Set<string> = hidden) => {
    viewActiveRef.current = true; // user has an explicit view now
    if (persistKey)
      // `at` is what makes this a DECISION rather than just a state: it is
      // compared against a role layout's set_at, and the later one wins.
      localStorage.setItem(persistKey, JSON.stringify({
        order: nextOrder, widths: nextWidths, hidden: [...nextHidden], at: Date.now(),
      }));
  };

  const colMap = useMemo(() => Object.fromEntries(mergedColumns.map((c) => [c.key, c])), [mergedColumns]);
  const orderedCols = order.map((k) => colMap[k]).filter(Boolean) as Column<T>[];
  const visibleCols = orderedCols.filter((c) => !hidden.has(c.key));
  const visibleKeyList = visibleCols.map((c) => c.key).join('|');
  useEffect(() => {
    onVisibleColumns?.(visibleKeyList ? visibleKeyList.split('|') : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKeyList]);

  const toggleHidden = (key: string) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      persist(order, widths, next);
      return next;
    });
  };

  const moveCol = (key: string, dir: -1 | 1) => {
    const idx = order.indexOf(key);
    const j = idx + dir;
    if (idx < 0 || j < 0 || j >= order.length) return;
    const next = [...order];
    next.splice(j, 0, next.splice(idx, 1)[0]);
    setOrder(next);
    persist(next, widths);
  };

  const resetLayout = () => {
    if (persistKey) localStorage.removeItem(persistKey);
    setOrder(mergedColumns.map((c) => c.key));
    setWidths(Object.fromEntries(mergedColumns.map((c) => [c.key, c.width ?? 160])));
    setHidden(new Set(defaultHidden));
    viewActiveRef.current = false;
    setViewMsg('Reset to default.');
  };

  // WHAT IS ON SCREEN, as a layout. The grouping and the wrap go with it: a
  // "view" that carried only the columns and left the reader grouped by
  // something else is not the view anybody arranged.
  const currentView = (): RoleTableView => ({
    order, widths, hidden: [...hidden], group: groupKeys, wrap: wrapAll,
  });

  // Apply it to a role — or to everyone, which is the same mechanism with an
  // empty role, so the two cannot drift apart (0120).
  const applyToRole = async (role: string) => {
    if (!storageKey) return;
    setViewMsg(role ? `Applying to ${role}…` : 'Applying to everyone…');
    const res = await setRoleTableView(storageKey, role, currentView());
    if (!res.ok) { setViewMsg(res.error ?? 'Could not apply it.'); return; }
    const fresh = await myTableView(storageKey).catch(() => null);
    setRoleView(fresh);
    setViewMsg(role
      ? `Applied to ${role}. Anyone in that role who rearranges it afterwards keeps their own.`
      : 'Applied to everyone. Anyone who rearranges it afterwards keeps their own.');
  };

  const clearForRole = async (role: string) => {
    if (!storageKey) return;
    setViewMsg('Clearing…');
    const res = await clearRoleTableView(storageKey, role);
    if (!res.ok) { setViewMsg(res.error ?? 'Could not clear it.'); return; }
    setRoleView(await myTableView(storageKey).catch(() => null));
    setViewMsg(role ? `Cleared for ${role}.` : 'Cleared for everyone.');
  };

  const saveForEveryone = async () => {
    if (!storageKey) return;
    // The database is the register's home; the sheet path is what is left of
    // the sheet era and only carries the columns.
    if (supabaseConfigured()) { await applyToRole(''); return; }
    setViewMsg('Saving…');
    const view: TableView = { order, widths, hidden: [...hidden] };
    const ok = await setView(storageKey, view);
    globalViewCache[storageKey] = ok ? view : globalViewCache[storageKey];
    setViewMsg(ok ? 'Saved as default for everyone.' : 'Save failed — check the sheet connection.');
  };

  // ---- sorting ----
  const sortedRows = useMemo(() => {
    if (!sort) return filteredRows;
    const col = colMap[sort.key];
    if (!col) return filteredRows;
    const get = (r: T) =>
      col.accessor ? col.accessor(r) : ((r as Record<string, unknown>)[col.key] as string | number);
    // ONE COLLATOR, AND EACH ROW'S VALUE READ ONCE. localeCompare with options
    // builds a collator on every comparison -- some 300,000 of them for 20,000
    // rows -- and the accessor ran twice per comparison. Same order as before:
    // blanks last, numbers by value, text with its digits read as numbers.
    const collator = new Intl.Collator(undefined, { numeric: true });
    const keyed = filteredRows.map((r) => ({ r, v: get(r) }));
    keyed.sort((x, y) => {
      const av = x.v;
      const bv = y.v;
      if (av == null) return 1;
      if (bv == null) return -1;
      const cmp = typeof av === 'number' && typeof bv === 'number'
        ? av - bv
        : collator.compare(String(av), String(bv));
      return sort.dir === 'asc' ? cmp : -cmp;
    });
    return keyed.map((k) => k.r);
  }, [filteredRows, sort, colMap]);

  const toggleSort = (col: Column<T>) => {
    if (col.sortable === false) return;
    setSort((s) =>
      s?.key === col.key
        ? s.dir === 'asc'
          ? { key: col.key, dir: 'desc' }
          : null
        : { key: col.key, dir: 'asc' },
    );
  };

  // ---- column reorder (drag) ----
  const onDrop = (target: string) => {
    if (!dragKey || dragKey === target) return;
    const next = [...order];
    const from = next.indexOf(dragKey);
    const to = next.indexOf(target);
    next.splice(to, 0, next.splice(from, 1)[0]);
    setOrder(next);
    persist(next, widths);
    setDragKey(null);
    setOverKey(null);
  };

  // ---- column resize ----
  const resizeRef = useRef<{ key: string; startX: number; startW: number } | null>(null);
  const startResize = (e: React.MouseEvent, key: string) => {
    e.stopPropagation();
    e.preventDefault();
    resizeRef.current = { key, startX: e.clientX, startW: widths[key] ?? 160 };
    window.addEventListener('mousemove', onResizing);
    window.addEventListener('mouseup', stopResize);
  };
  const onResizing = (e: MouseEvent) => {
    const r = resizeRef.current;
    if (!r) return;
    const w = Math.max(70, r.startW + (e.clientX - r.startX));
    setWidths((prev) => ({ ...prev, [r.key]: w }));
  };
  const stopResize = () => {
    window.removeEventListener('mousemove', onResizing);
    window.removeEventListener('mouseup', stopResize);
    if (resizeRef.current) {
      setWidths((w) => {
        persist(order, w);
        return w;
      });
    }
    resizeRef.current = null;
  };

  const rowH = dense ? ROW_HEIGHT_DENSE : ROW_HEIGHT_DEFAULT;
  const maxBodyHeight = rowsBeforeScroll > 0 ? rowsBeforeScroll * rowH + 2 : undefined;
  const totalWidth = visibleCols.reduce((s, c) => s + (widths[c.key] ?? 160), 0);

  // ---- the grouped view -----------------------------------------------------
  //
  // Built from the SORTED rows, so whatever sort is on holds inside each group.
  // Groups are alphabetical with the blank one last: "not allotted yet" is a
  // real answer and belongs at the end, not first under an empty heading.
  const liveKeys = groupKeys.filter((k) => groupable?.some((g) => g.key === k));
  const groups = useMemo(
    () => (liveKeys.length ? groupTree(sortedRows, liveKeys) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [liveKeys.join('|'), sortedRows],
  );

  // ---- drawing only what can be seen --------------------------------------
  //
  // THE TABLE DREW EVERY ROW IT HELD (the user, 2026-10-04: "It is freezing up
  // and hanging a lot in pages when the table size is big. Not just the product
  // database"). Measured: 20,000 rows took 16.2 s to open and 11.2 s to sort,
  // and every keystroke in a filter re-drew all of them. So the body draws the
  // first FIRST_ROWS and adds ROW_STEP more each time the bottom comes within
  // reach of the scroll -- sorting, filtering, grouping, the counts, select-all
  // and the export still work on EVERY row, because they run on the data and
  // not on what is drawn. A new sort, filter or grouping starts from the top.
  const FIRST_ROWS = 150;
  const ROW_STEP = 300;
  const [drawLimit, setDrawLimit] = useState(FIRST_ROWS);
  useEffect(() => { setDrawLimit(FIRST_ROWS); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sort?.key, sort?.dir, filters, liveKeys.join('|')]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const moreRowRef = useRef<HTMLTableRowElement>(null);
  const drawnRef = useRef(0);
  const heldBackRef = useRef(0);
  // The "more" row coming within reach draws the next step. Watched against the
  // table's own scroll box where it has one, else the page.
  useEffect(() => {
    const el = moreRowRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) setDrawLimit((l) => l + ROW_STEP);
    }, { root: rowsBeforeScroll > 0 ? scrollRef.current : null, rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  });
  // Every path in the tree, at every depth — what "expand all" has to mean
  // when the grouping is nested.
  const allGroupPaths = (nodes: GroupNode<T>[]): Set<string> => {
    const out = new Set<string>();
    const walk = (ns: GroupNode<T>[]) => ns.forEach((n) => {
      out.add(n.path);
      if (n.children?.length) walk(n.children);
    });
    walk(nodes);
    return out;
  };

  const labelAt = (depth: number) =>
    groupable?.find((g) => g.key === liveKeys[depth])?.label ?? 'value';

  // One select per level, and the next appears once the one before it is set —
  // up to three, which is as deep as a heading can be read at a glance.
  const MAX_LEVELS = 3;
  const groupControl = groupable && groupable.length && !lockGroup ? (
    <span className="dt-group-pick" title="Group the rows — pick a second and a third to nest them">
      <span className="muted">Group</span>
      {Array.from({ length: Math.min(MAX_LEVELS, groupable.length) }, (_, i) => i)
        .filter((i) => i === 0 || groupKeys[i - 1])
        .map((i) => (
          <SelectPicker
            key={i}
            value={groupKeys[i] ?? ''}
            // Clearing a level clears the ones under it: "by engineer, then by
            // nothing, then by status" is not a thing.
            onChange={(v) => saveGroupKeys(v ? [...groupKeys.slice(0, i), v] : groupKeys.slice(0, i))}
            placeholder={i === 0 ? 'None' : '＋ then…'}
            options={groupable
              .filter((g) => g.key === groupKeys[i] || !groupKeys.includes(g.key))
              .map((g) => ({ value: g.key, label: g.label }))}
          />
        ))}
      {/* GROUPS OPEN CLOSED, so opening them one at a time is the common case
          and worth a button — the shape Pending Dispatch already uses. Expand
          all walks the whole tree, not just the top level: a two-level grouping
          that opened only its outer headings would still need a click per
          branch, which is the work this removes. */}
      {liveKeys.length > 0 && groups && (
        <>
          <button className="btn btn-sm" title="Open every group"
            onClick={() => setExpanded(allGroupPaths(groups))}>⌄ Expand all</button>
          <button className="btn btn-sm" title="Close every group"
            onClick={() => setExpanded(new Set())}>⌃ Collapse all</button>
        </>
      )}
    </span>
  ) : null;

  // Filters control (rendered at the top, above the table). Panel opens downward.
  const filtersControl = persistKey ? (
    <div className="dt-cols">
      <button className="btn btn-ghost btn-sm" onClick={() => { setFilterPanel((o) => !o); setColPanel(false); }} title="Filter rows by any field">
        ⚑ Filters{activeFilters.length ? ` (${activeFilters.length})` : ''}
      </button>
      {filterPanel && (
        <>
          <div className="dt-cols-backdrop" onClick={() => setFilterPanel(false)} />
          <div className="dt-cols-panel dt-filter-panel dt-panel-down">
            <div className="dt-cols-head">Filters</div>
            <div className="dt-filter-list">
              {filters.length === 0 && <div className="muted" style={{ padding: '2px 4px 8px' }}>No filters. Add one below.</div>}
              {filters.map((f, i) => {
                const meta = fieldMeta[f.key];
                return (
                  <div className="dt-filter-row" key={i}>
                    <SelectPicker value={f.key}
                      onChange={(key) => { const ops = opsFor(key); saveFilters(filters.map((x, j) => j === i ? { ...x, key, op: ops[0][0] } : x)); }}
                      options={orderedCols.filter((c) => !c.key.startsWith('_')).map((c) => ({ value: c.key, label: c.header || c.key }))} />
                    <SelectPicker value={f.op}
                      onChange={(op) => saveFilters(filters.map((x, j) => j === i ? { ...x, op } : x))}
                      options={opsFor(f.key).map(([op, lbl]) => ({ value: op, label: lbl }))} />
                    {meta?.type === 'enum' ? (
                      <SelectPicker value={f.value} placeholder="—"
                        onChange={(v) => saveFilters(filters.map((x, j) => j === i ? { ...x, value: v } : x))}
                        options={meta.values ?? []} />
                    ) : f.op === 'between' ? (
                      <span className="dt-filter-between">
                        <input className="input" value={f.value} onChange={(e) => saveFilters(filters.map((x, j) => j === i ? { ...x, value: e.target.value } : x))} />
                        <input className="input" value={f.value2 ?? ''} onChange={(e) => saveFilters(filters.map((x, j) => j === i ? { ...x, value2: e.target.value } : x))} />
                      </span>
                    ) : (
                      <input className="input" value={f.value} onChange={(e) => saveFilters(filters.map((x, j) => j === i ? { ...x, value: e.target.value } : x))} />
                    )}
                    <button className="btn btn-ghost btn-sm" title="Remove" onClick={() => saveFilters(filters.filter((_, j) => j !== i))}>✕</button>
                  </div>
                );
              })}
            </div>
            <div className="dt-cols-actions">
              <button className="btn btn-sm" onClick={() => { const k = orderedCols.find((c) => !c.key.startsWith('_'))?.key ?? ''; saveFilters([...filters, { key: k, op: opsFor(k)[0][0], value: '' }]); }}>+ Add filter</button>
              <div className="spacer" />
              {filters.length > 0 && <button className="btn btn-sm" onClick={() => saveFilters([])}>Clear all</button>}
            </div>
          </div>
        </>
      )}
    </div>
  ) : null;

  // One heading per group, nested: Region, then Engineer inside it, then Call
  // Status inside that. A heading counts every row BENEATH it, at any depth,
  // and folds its whole branch away on click. The path is the identity, so
  // "Solved" under one region collapses independently of "Solved" under another.
  const renderGroups = (nodes: GroupNode<T>[]): ReactNode[] =>
    nodes.flatMap((n) => {
      const shut = !expanded.has(n.path);
      const label = n.name === NO_GROUP
        ? `\u2014 no ${labelAt(n.depth).toLowerCase()} \u2014`
        : n.name;
      return [
        <tr key={`g:${n.path}`} className={`dt-group-row dt-group-l${n.depth}`}>
          <td colSpan={Math.max(1, visibleCols.length + (selectable ? 1 : 0))}>
            <button
              type="button"
              className="dt-group-toggle"
              style={{ paddingLeft: 10 + n.depth * 18 }}
              onClick={() => setExpanded((prev) => {
                const next = new Set(prev);
                if (next.has(n.path)) next.delete(n.path); else next.add(n.path);
                return next;
              })}
            >
              <span className="dt-group-caret">{shut ? '\u25b8' : '\u25be'}</span>
              <b>{label}</b>
              {/* A group heading counts the rows LOADED, and more may be waiting behind
                  Load more — so it is a lower bound and says so, exactly as the
                  footer's row count and the title's badge already do. A bare
                  number here read as the whole truth about that engineer. */}
              <span className="muted">{n.rows.length}{moreAvailable ? '+' : ''}</span>
            </button>
          </td>
        </tr>,
        ...(shut
          ? []
          : n.children
            ? renderGroups(n.children)
            : (() => {
              // The same drawing budget across the groups, in their order.
              const take = Math.max(0, Math.min(n.rows.length, drawLimit - drawnRef.current));
              drawnRef.current += take;
              if (take < n.rows.length) heldBackRef.current += n.rows.length - take;
              return n.rows.slice(0, take).map((row) => renderRow(row));
            })()),
      ];
    });

  // ---- selection ------------------------------------------------------------
  const picked = selected ?? new Set<string>();
  const setPicked = (next: Set<string>) => onSelectedChange?.(next);
  const toggleOne = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id); else next.add(id);
    setPicked(next);
  };
  // The header box takes EVERYTHING CURRENTLY LISTED — after the filter, the
  // search and the grouping. Ticking a box that quietly also took the rows a
  // filter is hiding is how a bulk action goes wrong.
  const allShown = sortedRows.map((r) => getRowId(r));
  const allPicked = allShown.length > 0 && allShown.every((id) => picked.has(id));
  const toggleAll = () => {
    const next = new Set(picked);
    if (allPicked) allShown.forEach((id) => next.delete(id));
    else allShown.forEach((id) => next.add(id));
    setPicked(next);
  };

  const renderRow = (row: T) => (
    <tr
      key={getRowId(row)}
      className={onRowClick ? 'dt-clickable' : ''}
      onClick={() => onRowClick?.(row)}
    >
      {selectable && (
        <td className="dt-pick" onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={picked.has(getRowId(row))}
            onChange={() => toggleOne(getRowId(row))}
          />
        </td>
      )}
      {visibleCols.map((c) => {
        // The table-level Wrap toggle wins; it defaults ON, so every table
        // wraps text unless the user turns it off.
        const content = c.render
          ? c.render(row)
          : c.accessor
            ? c.accessor(row)
            : rawCell((row as Record<string, unknown>)[c.key], userNameMap);
        return (
          <td
            key={c.key}
            className={wrapAll ? 'dt-wrap-cell' : 'dt-nowrap-cell'}
            style={{ textAlign: c.align ?? 'left' }}
          >
            {content as ReactNode}
          </td>
        );
      })}
    </tr>
  );

  return (
    <div className="dt-wrap">
      {bulkBar && picked.size > 0 && (
        <div className="dt-bulk">{bulkBar([...picked], () => setPicked(new Set()))}</div>
      )}
      {controlsSlot && (filtersControl || groupControl)
        && createPortal(<>{groupControl}{filtersControl}</>, controlsSlot)}
      {(toolbar || (!controlsSlot && (filtersControl || groupControl))) && (
        <div className="dt-toolbar">
          {toolbar}
          {!controlsSlot && (filtersControl || groupControl) && (
            <>
              <div className="spacer" />
              {groupControl}
              {filtersControl}
            </>
          )}
        </div>
      )}
      <div
        className="dt-scroll"
        ref={scrollRef}
        style={{
          maxHeight: maxBodyHeight,
          width: tableWidth === 'auto' ? '100%' : tableWidth,
        }}
      >
        <table
          className={`dt ${dense ? 'dt-dense' : ''}`}
          style={{ width: tableWidth === 'auto' ? Math.max(totalWidth, 100) : totalWidth }}
        >
          <colgroup>
            {selectable && <col style={{ width: 34 }} />}
            {visibleCols.map((c) => (
              <col key={c.key} style={{ width: widths[c.key] }} />
            ))}
          </colgroup>
          <thead className={stickyHeader ? 'dt-sticky' : ''}>
            <tr>
              {selectable && (
                <th className="dt-pick">
                  <input
                    type="checkbox"
                    checked={allPicked}
                    onChange={toggleAll}
                    title={allPicked ? 'Clear the ones listed' : 'Tick everything listed'}
                  />
                </th>
              )}
              {visibleCols.map((c) => {
                const isSorted = sort?.key === c.key;
                return (
                  <th
                    key={c.key}
                    className={`${overKey === c.key ? 'dt-over' : ''} ${
                      dragKey === c.key ? 'dt-dragging' : ''
                    }`}
                    style={{ textAlign: c.align ?? 'left' }}
                    draggable={reorderable}
                    onDragStart={() => reorderable && setDragKey(c.key)}
                    onDragOver={(e) => {
                      if (!reorderable) return;
                      e.preventDefault();
                      setOverKey(c.key);
                    }}
                    onDragLeave={() => setOverKey((k) => (k === c.key ? null : k))}
                    onDrop={() => onDrop(c.key)}
                  >
                    <span
                      className={`dt-th-label ${c.sortable === false ? '' : 'dt-sortable'}`}
                      onClick={() => toggleSort(c)}
                      title={c.headerTitle}
                    >
                      {c.header}
                      {isSorted && <span className="dt-sort">{sort!.dir === 'asc' ? '▲' : '▼'}</span>}
                    </span>
                    {resizable && (
                      <span className="dt-resizer" onMouseDown={(e) => startResize(e, c.key)} />
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sortedRows.length === 0 && (
              <tr>
                <td colSpan={Math.max(1, visibleCols.length)} className="dt-empty">
                  {/* Rows arrived and the filter removed them all: say THAT, and
                      offer the way out. "No records yet" on a screen holding 130
                      of them reads as a broken screen, and was diagnosed as one. */}
                  {rows.length > 0 && activeFilters.length > 0
                    ? (
                      <>
                        {`None of the ${rows.length.toLocaleString()} row${rows.length === 1 ? '' : 's'} on this screen match the filter${activeFilters.length === 1 ? '' : 's'}.`}
                        {' '}
                        <button type="button" className="btn btn-sm" style={{ marginLeft: 6 }}
                          onClick={() => saveFilters([])}>
                          Clear {activeFilters.length === 1 ? 'it' : 'them'}
                        </button>
                      </>
                    )
                    : emptyText}
                </td>
              </tr>
            )}
            {(() => {
              drawnRef.current = 0; heldBackRef.current = 0;
              const body = groups ? renderGroups(groups) : sortedRows.slice(0, drawLimit).map((row) => renderRow(row));
              const held = groups ? heldBackRef.current : Math.max(0, sortedRows.length - drawLimit);
              return (
                <>
                  {body}
                  {held > 0 && (
                    <tr ref={moreRowRef} className="dt-more-row">
                      <td colSpan={Math.max(1, visibleCols.length + (selectable ? 1 : 0))}>
                        Showing {(sortedRows.length - held).toLocaleString()} of {sortedRows.length.toLocaleString()} — scroll for more
                        {' '}
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDrawLimit((l) => l + ROW_STEP * 5)}>
                          Show more
                        </button>
                      </td>
                    </tr>
                  )}
                </>
              );
            })()}
          </tbody>
        </table>
      </div>
      <div className="dt-footer">
        <span className="muted">{sortedRows.length} row{sortedRows.length === 1 ? '' : 's'}{moreAvailable ? '+' : ''}</span>
        {onLoadMore && moreAvailable && (
          <button className="btn btn-sm dt-loadmore" onClick={() => void onLoadMore()} disabled={loadingMore}>
            {loadingMore ? 'Loading…' : '↓ Load more'}
          </button>
        )}
        {viewMsg && <span className="muted dt-viewmsg">{viewMsg}</span>}
        <div className="spacer" />
        <button
          className={`btn btn-ghost btn-sm ${wrapAll ? 'dt-wrap-on' : ''}`}
          onClick={toggleWrap}
          title={wrapAll ? 'Text wrapping is on — click for single-line rows' : 'Text wrapping is off — click to wrap'}
        >
          {wrapAll ? '⭹ Wrap: on' : '⭰ Wrap: off'}
        </button>
        {persistKey && (
          <div className="dt-cols">
            <button className="btn btn-ghost btn-sm" onClick={() => { setColPanel((o) => !o); setViewMsg(''); }} title="Show / hide & reorder columns">
              ⚙ Columns{hidden.size ? ` (${visibleCols.length}/${orderedCols.length})` : ''}
            </button>
            {colPanel && (
              <>
                <div className="dt-cols-backdrop" onClick={() => setColPanel(false)} />
                <div className="dt-cols-panel">
                  <div className="dt-cols-head">Columns</div>
                  <div className="dt-cols-list">
                    {orderedCols.map((c, i) => (
                      <div className="dt-cols-row" key={c.key}>
                        <label className="dt-cols-check">
                          <input type="checkbox" checked={!hidden.has(c.key)} onChange={() => toggleHidden(c.key)} />
                          <span>{c.header || c.key}</span>
                        </label>
                        <span className="dt-cols-move">
                          <button className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => moveCol(c.key, -1)} title="Move up">↑</button>
                          <button className="btn btn-ghost btn-sm" disabled={i === orderedCols.length - 1} onClick={() => moveCol(c.key, 1)} title="Move down">↓</button>
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="dt-cols-actions">
                    <button className="btn btn-sm" onClick={resetLayout}>Reset</button>
                    <div className="spacer" />
                    {can('layouts.share') && (
                      <button className="btn btn-sm btn-primary" onClick={() => void saveForEveryone()} title="Apply this layout — columns, order, widths, grouping — to everybody">
                        Save for everyone
                      </button>
                    )}
                  </div>
                  {/* AND FOR ONE ROLE. Same layout, same mechanism, narrower
                      audience: "this is how the Stores In-charge should see
                      Pending Dispatch" is a thing an administrator can now say
                      (the user's ask, 2026-09-06). Everyone is the same
                      mechanism with an empty role, so the two cannot drift. */}
                  {can('layouts.share') && supabaseConfigured() && (
                    <div className="dt-cols-role">
                      <label className="field-label" style={{ marginBottom: 4 }}>…or apply it to one role</label>
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <SelectPicker value={roleTarget} onChange={setRoleTarget}
                          placeholder="— pick a role —" options={[...ROLE_KEYS]} />
                        <button className="btn btn-sm" disabled={!roleTarget} onClick={() => void applyToRole(roleTarget)}>
                          Apply to {roleTarget || 'role'}
                        </button>
                        <button className="btn btn-sm btn-ghost" disabled={!roleTarget} onClick={() => void clearForRole(roleTarget)}>
                          Clear
                        </button>
                      </div>
                      {/* Whose layout is actually in force, said rather than
                          left to be worked out. */}
                      {roleView && (
                        <div className="dt-cols-note muted" style={{ marginTop: 6 }}>
                          In force here: the layout set for <b>{roleView.role || 'everyone'}</b>.
                        </div>
                      )}
                    </div>
                  )}
                  <div className="dt-cols-note muted">
                    Your changes are saved for you automatically — and they win over a layout set for
                    your role if you make them afterwards.
                  </div>
                  {viewMsg && <div className="dt-cols-note">{viewMsg}</div>}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
