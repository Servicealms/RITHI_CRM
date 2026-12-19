// ---------------------------------------------------------------------------
// Google Sheet connector.
// Talks to the Apps Script Web App (see apps-script/Code.gs) that is bound to
// the real "F_I Call Register" spreadsheet. The Sheet is the source of truth;
// this module reads and writes calls through the single Web App /exec URL.
//
// CORS note: Apps Script cannot answer a CORS pre-flight, so POSTs are sent as
// text/plain (a "simple" request that skips pre-flight). GET is simple already.
// ---------------------------------------------------------------------------

import { recordToRow, rowToRecord } from './fieldcall';
import type { DriveFolder } from './drivefolders';
import type { GSheet } from './exportscope';
import * as sb from './supabase';

const URL_KEY = 'rithi.sheets.url';
const VER_KEY = 'rithi.sheets.urlVersion';
const TAB_KEY = 'rithi.sheets.tab';

// Default CallReg Web App URL, shipped so every device/user is connected
// out-of-the-box. Bump DEFAULT_URL_VERSION whenever the URL changes — clients
// on an older version adopt the new default automatically (their stale saved
// URL is superseded until they explicitly Save a new one in Settings).
const DEFAULT_SHEETS_URL = 'https://script.google.com/macros/s/AKfycbxDSnxrGNQ84TvYdXMyY_ePaaN42kWCUwAI8e4gnSDgydWAlOyx4RmbmMPwQn6Lz9En/exec';
const DEFAULT_URL_VERSION = 24;  // v24: redeployed 03-Dec with FFR PDF year subfolders; v23: redeployed 03-Dec with ffrpdfsave (FFR PDFs to Drive); v22: redeployed 01-Dec with the Drive folder sync; v21: redeployed 28-Nov with the mirror building Item Details; v20: redeployed 28-Nov with the mirror leaving row 1 alone; v19: redeployed 28-Nov with the mirror reading in id windows; v18: redeployed 28-Nov with mirror destinations + Run now; v17: redeployed 28-Nov with the Product Database mirror; v16: redeployed 08-Oct with the DCCR mirror sending 2026 calls only; v15: redeployed 04-Oct with the DCCR mirror formulas + oldest-first; v14 Save as Google Sheet; v13 the 04-Oct redeploy; v12 carried the DCCR mirror (26-Sep)
                                 //      to the "Reports" shared drive (0.9.326)
// THE BUMP IS THE WHOLE POINT, not bookkeeping. A device that has ever saved a
// URL in Settings keeps using it, and an engineer's phone holding the OLD /exec
// would go on writing reports into the OLD flat folder -- silently, because the
// old deployment still answers. Raising the version supersedes every stored
// copy on the next load, so nobody has to be told to edit Settings.

export function getSheetsUrl(): string {
  try {
    const stored = localStorage.getItem(URL_KEY) ?? '';
    const ver = Number(localStorage.getItem(VER_KEY) ?? '0');
    if (!stored || ver < DEFAULT_URL_VERSION) return DEFAULT_SHEETS_URL;
    return stored;
  } catch {
    return DEFAULT_SHEETS_URL;
  }
}

export function setSheetsUrl(url: string): void {
  try {
    localStorage.setItem(URL_KEY, url.trim());
    localStorage.setItem(VER_KEY, String(DEFAULT_URL_VERSION));
  } catch { /* ignore */ }
}

// The tab (worksheet) name the Field Call Register reads/writes. Empty = let
// CallReg auto-detect the tab with a "UC Number" header.
export function getSheetsTab(): string {
  try {
    // Default to the FIELD intake tab when nothing is chosen yet.
    return localStorage.getItem(TAB_KEY) ?? 'FIELD';
  } catch {
    return 'FIELD';
  }
}

export function setSheetsTab(tab: string): void {
  localStorage.setItem(TAB_KEY, tab.trim());
}

export function sheetsConfigured(): boolean {
  return /^https:\/\/script\.google(usercontent)?\.com\//.test(getSheetsUrl());
}

// Where the registers actually read from. Supabase wins when it is connected —
// every list/search helper below delegates to it — and the Apps Script bridge
// is the fallback. NOTE: a default Web App URL is baked in, so
// `sheetsConfigured()` is true even on a Supabase-only deployment; use these
// two for anything user-facing or for gating a load.
export type DataSource = 'db' | 'sheet' | 'none';
export function dataSource(): DataSource {
  if (sb.supabaseConfigured()) return 'db';
  return sheetsConfigured() ? 'sheet' : 'none';
}
export function dataConfigured(): boolean {
  return dataSource() !== 'none';
}

export interface PingResult {
  ok: boolean;
  sheet?: string;
  headers?: string[];
  count?: number;
  tabs?: string[];
  error?: string;
}

async function getJson(params: Record<string, string>): Promise<Record<string, unknown>> {
  const base = getSheetsUrl();
  if (!base) throw new Error('No Google Sheet URL configured (Settings → Google Sheet Connection).');
  const tab = getSheetsTab();
  if (tab && !params.tab) params.tab = tab;
  const qs = new URLSearchParams(params).toString();
  const url = `${base}?${qs}`;
  // Try fetch with a short timeout; Apps Script frequently can't satisfy the
  // browser's CORS check, in which case fetch may hang or throw. Either way we
  // fall back to JSONP (a <script> load), which is not subject to CORS.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { method: 'GET', redirect: 'follow', signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`Sheet responded ${res.status}`);
    return await res.json();
  } catch {
    clearTimeout(timer);
    return jsonp(url);
  }
}

// JSONP loader — CallReg wraps its GET reply in callback(...) when ?callback= is set.
function jsonp(url: string, timeoutMs = 45000): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const cb = '__callreg_cb_' + Math.random().toString(36).slice(2);
    const script = document.createElement('script');
    const w = window as unknown as Record<string, unknown>;
    const cleanup = () => {
      clearTimeout(timer);
      delete w[cb];
      script.remove();
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Request timed out — check the CallReg deployment access is "Anyone".'));
    }, timeoutMs);
    w[cb] = (data: Record<string, unknown>) => {
      cleanup();
      resolve(data);
    };
    script.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cb;
    script.onerror = () => {
      cleanup();
      reject(new Error('Could not load from the sheet (network or deployment access).'));
    };
    document.body.appendChild(script);
  });
}

async function postJson(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const base = getSheetsUrl();
  if (!base) throw new Error('No Google Sheet URL configured (Settings → Google Sheet Connection).');
  const tab = getSheetsTab();
  if (tab && body.tab === undefined) body = { ...body, tab };
  // Note: no custom Content-Type header -> browser sends text/plain -> no pre-flight.
  const res = await fetch(base, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' });
  if (!res.ok) throw new Error(`Sheet responded ${res.status}`);
  return res.json();
}

export async function pingSheet(): Promise<PingResult> {
  try {
    const r = (await getJson({ action: 'ping' })) as unknown as PingResult;
    return r;
  } catch (e) {
    return { ok: false, error: String(e instanceof Error ? e.message : e) };
  }
}

/** listFieldCalls, plus every open call older than the most recent `limit`
 *  (sb.listCallsWithAllOpen; the Field and Installation registers). On the
 *  sheet path it is listFieldCalls unchanged. */
export async function listFieldCallsWithAllOpen(limit: number, tab: string): Promise<{ rows: Record<string, unknown>[]; olderOpen: number }> {
  if (sb.supabaseConfigured()) return sb.listCallsWithAllOpen(sb.callTypeForTab(tab), limit);
  return { rows: await listFieldCalls('', limit, tab, false), olderOpen: 0 };
}

// List calls from a tab. Returns records keyed by app keys.
export async function listFieldCalls(type = '', limit = 0, tab = '', openOnly = false): Promise<Record<string, unknown>[]> {
  if (sb.supabaseConfigured()) return sb.listCalls(sb.callTypeForTab(tab), limit || 100000, openOnly);
  const params: Record<string, string> = { action: 'list' };
  if (type) params.type = type;
  if (limit) params.limit = String(limit);
  if (tab) params.tab = tab;
  const r = await getJson(params);
  if (!r.ok) throw new Error(String(r.error ?? 'list failed'));
  const rows = (r.rows as Record<string, unknown>[]) ?? [];
  return rows.map(rowToRecord);
}

export interface AddResult {
  ok: boolean;
  ucn?: string;
  record?: Record<string, unknown>;
  error?: string;
}

// Add a new call. `record` is keyed by app keys; UCN + reg date are assigned
// by the server so the number is unique against the live sheet.
export async function addFieldCall(record: Record<string, unknown>, tab = ''): Promise<AddResult> {
  if (sb.supabaseConfigured()) {
    const rec = { ...record };
    if (!rec.callType && tab) rec.callType = sb.callTypeForTab(tab);
    return sb.addCall(rec);
  }
  const call = recordToRow(record);
  // Sent over GET (JSONP-capable) so writes work even when the browser blocks
  // reading a cross-origin POST response.
  const params: Record<string, string> = { action: 'add', data: JSON.stringify(call) };
  if (tab) params.tab = tab;
  const r = await getJson(params);
  if (!r.ok) return { ok: false, error: String(r.error ?? 'add failed') };
  return { ok: true, ucn: String(r.ucn ?? ''), record: rowToRecord((r.row as Record<string, unknown>) ?? {}) };
}

// ---- Product Database lookup (cascade: Party -> Product -> Serial) ----------
export async function listParties(): Promise<string[]> {
  if (sb.supabaseConfigured()) return sb.sbListParties();
  const r = await getJson({ action: 'parties' });
  if (!r.ok) throw new Error(String(r.error ?? 'parties failed'));
  return (r.values as string[]) ?? [];
}

/** Who the Party Master says looks after this customer, or '' (0200).
 *
 *  Supabase only. The Apps Script bridge has no Party Master to ask, so the
 *  sheet-era path returns '' and the box is left for whoever registers the
 *  call — which is what it did before this existed. */
export async function partyServiceEngineer(party: string): Promise<string> {
  if (!sb.supabaseConfigured()) return '';
  return sb.sbPartyServiceEngineer(party);
}

export async function listPartyProducts(party: string): Promise<string[]> {
  if (sb.supabaseConfigured()) return sb.sbListPartyProducts(party);
  const r = await getJson({ action: 'products', party });
  if (!r.ok) throw new Error(String(r.error ?? 'products failed'));
  return (r.values as string[]) ?? [];
}

export async function listPartyItems(party: string, product = ''): Promise<Record<string, unknown>[]> {
  if (sb.supabaseConfigured()) return sb.sbListPartyItems(party, product);
  const r = await getJson({ action: 'items', party, product });
  if (!r.ok) throw new Error(String(r.error ?? 'items failed'));
  return (r.rows as Record<string, unknown>[]) ?? [];
}

export interface ProdFilters {
  q?: string;       // global (party / product / serial / code)
  party?: string;
  product?: string;
  serial?: string;
  // A product picked from a dropdown is a register value, so it is matched
  // EXACTLY. Left off it stays a contains-match, which is what a typed word
  // wants — but which would also make "MONNAL T75" drag in "MONNAL T75 NF".
  exact?: boolean;
  status?: string;  // exact Item Status (WGP/OGP/CMC/AMC)
}

// Product Database search. Explicit fields + optional global q; empty = browse.
// ONE MACHINE, BY ITS SERIAL — an equality, not a substring scan (0129).
//
// On Supabase this is an indexed match on the stored `serial_key`. On the sheet
// bridge there is no such key, so it falls back to the old shape: ask for
// matches and pick the exact one here. That is what timed out on a 21k-row
// Postgres table; against the sheet it is the only thing available, and the
// sheet is not where the register lives any more.
export async function productBySerial(serial: string, product = ''): Promise<Record<string, unknown> | null> {
  const want = String(serial ?? '').trim();
  if (!want) return null;
  // The PRODUCT is passed through because a serial alone does not name a
  // machine -- see sbProductBySerial.
  if (sb.supabaseConfigured()) return sb.sbProductBySerial(want, product);
  const found = await searchProducts({ serial: want }, 25);
  return found.find((p) => String(p['Item Serial Number'] ?? '').trim().toLowerCase() === want.toLowerCase()) ?? null;
}

export async function searchProducts(filters: ProdFilters | string = {}, limit = 100, offset = 0): Promise<Record<string, unknown>[]> {
  const f: ProdFilters = typeof filters === 'string' ? { q: filters } : filters;
  if (sb.supabaseConfigured()) return sb.sbSearchProducts(f, limit, offset);
  const params: Record<string, string> = { action: 'prodsearch', limit: String(limit) };
  (['q', 'party', 'product', 'serial', 'status'] as const).forEach((k) => {
    const v = f[k];
    if (v && String(v).trim()) params[k] = String(v).trim();
  });
  const r = await getJson(params);
  if (!r.ok) throw new Error(String(r.error ?? 'product search failed'));
  return (r.rows as Record<string, unknown>[]) ?? [];
}

// ---- User Master auth (via CallReg) was REMOVED (D-074, FRS-210.2): the
// only way in is Supabase Auth. The Apps Script `auth` action is no longer
// called by any client.

// ---- Admin config: sheet links stored in the backend + verification -------
export interface SheetConfig {
  register?: string;
  prodmaster?: string;
  partymaster?: string;
  usermaster?: string;
  crn?: string;
  sparereq?: string;
  consumption?: string;
  feedback?: string;
  itemmaster?: string;
}
export interface ConfigCheck {
  ok: boolean;
  name?: string;
  tabs?: string[];
  error?: string;
}

export async function getConfig(): Promise<SheetConfig> {
  const r = await getJson({ action: 'config' });
  return (r.config as SheetConfig) ?? {};
}
export async function setConfig(cfg: SheetConfig): Promise<SheetConfig> {
  const r = await getJson({ action: 'setconfig', data: JSON.stringify(cfg) });
  return (r.config as SheetConfig) ?? {};
}
export async function checkConfig(): Promise<Record<string, ConfigCheck>> {
  const r = await getJson({ action: 'configcheck' });
  return (r.checks as Record<string, ConfigCheck>) ?? {};
}

// ---- Call Registration Request workflow ------------------------------------
// `limit` IS THE APPS SCRIPT PATH'S, and only that path's: it is a parameter of
// the sheet endpoint. The Supabase read PAGES IN FULL, so it has no limit to
// take — the Hotline desk sees every engineer's pending requests and a cap
// there is the difference between "none are waiting" and "none of the first
// 300 are waiting".
export async function listPending(sheetLimit = 200): Promise<Record<string, unknown>[]> {
  if (sb.supabaseConfigured()) return sb.listCallRequestsAsPending();
  const limit = sheetLimit;
  const r = await getJson({ action: 'pending', limit: String(limit) });
  if (!r.ok) throw new Error(String(r.error ?? 'pending failed'));
  return (r.rows as Record<string, unknown>[]) ?? [];
}
export async function addCrnRequest(data: Record<string, unknown>): Promise<boolean> {
  const r = await getJson({ action: 'crnrequest', data: JSON.stringify(data) });
  return !!r.ok;
}
export async function setPendingUcn(row: number, ucn: string, status: 'Registered' | 'Mapped' = 'Registered', by = ''): Promise<boolean> {
  if (sb.supabaseConfigured()) return (await sb.setCallRequestUcn(row, ucn, status, by)).ok;
  const r = await getJson({ action: 'setucn', uid: String(row), ucn });
  return !!r.ok;
}

// User Master directory (all users, regardless of Validity).
export async function listUsers(q = '', limit = 300): Promise<Record<string, unknown>[]> {
  if (sb.supabaseConfigured()) return sb.listDirectoryAsUsers();
  const r = await getJson({ action: 'users', q, limit: String(limit) });
  if (!r.ok) throw new Error(String(r.error ?? 'users failed'));
  return (r.rows as Record<string, unknown>[]) ?? [];
}

// ---- Shared table views (admin "default for everyone") ---------------------
export interface TableView {
  order?: string[];
  widths?: Record<string, number>;
  hidden?: string[];
}

export async function getView(key: string): Promise<TableView | null> {
  try {
    const r = await getJson({ action: 'getview', key });
    return r.ok ? ((r.view as TableView) ?? null) : null;
  } catch {
    return null;
  }
}

export async function setView(key: string, view: TableView): Promise<boolean> {
  try {
    const r = await getJson({ action: 'setview', key, data: JSON.stringify(view) });
    return !!r.ok;
  } catch {
    return false;
  }
}

// Read a tab's rows as raw header-keyed objects (schema-agnostic; used by Call
// Updation over the Reporting-N tab and any other tab).
export async function listTabRows(tab: string, limit = 300, type = '', book = ''): Promise<Record<string, unknown>[]> {
  const params: Record<string, string> = { action: 'list', tab };
  if (type) params.type = type;
  if (limit) params.limit = String(limit);
  if (book) params.book = book;
  const r = await getJson(params);
  if (!r.ok) throw new Error(String(r.error ?? 'list failed'));
  return (r.rows as Record<string, unknown>[]) ?? [];
}

// Update a row in a tab by UC Number; `patch` is already header-keyed (raw).
export async function updateTabRow(ucn: string, patch: Record<string, unknown>, tab: string): Promise<boolean> {
  const r = await getJson({ action: 'update', ucn, patch: JSON.stringify(patch), tab });
  return !!r.ok;
}

// ---- Call reporting (Reporting-N tab) -------------------------------------
export interface CallReport {
  headers: string[]; // Reporting-N column headers (to build the form)
  row: Record<string, unknown>; // existing report for this UCN ({} if none yet)
}

// Fetch the Reporting-N schema + the existing report row for a UCN.
// Resilient: if `reportget` is slow/unsupported (e.g. an older CallReg
// deployment), fall back to reading just the Reporting-N headers so the report
// form still opens (with an empty existing row) instead of hanging on load.
export async function getReport(ucn: string): Promise<CallReport> {
  try {
    const r = await getJson({ action: 'reportget', ucn });
    const headers = (r.headers as string[]) ?? [];
    if (r.ok && headers.length) return { headers, row: (r.row as Record<string, unknown>) ?? {} };
    // Backend answered but without the reportget action / empty schema — fall
    // through to reading the tab schema directly.
  } catch { /* network/timeout — fall through to schema-only */ }
  const headers = await tabMeta('Reporting-N');
  return { headers, row: {} };
}

// Upsert a call report into Reporting-N by UC Number (update in place, else
// append). Falls back to the raw tab update on older deployments that don't yet
// expose the 'report' action.
export async function saveReport(ucn: string, patch: Record<string, unknown>): Promise<{ ok: boolean; mode?: string; error?: string }> {
  const r = await getJson({ action: 'report', ucn, patch: JSON.stringify(patch) });
  if (r.ok) return { ok: true, mode: String(r.mode ?? '') };
  if (String(r.error ?? '').toLowerCase().includes('unknown action')) {
    const ok = await updateTabRow(ucn, patch, 'Reporting-N');
    return ok ? { ok: true, mode: 'updated' } : { ok: false, error: 'Update failed — the call may not have a Reporting-N row yet (redeploy CallReg to enable appends).' };
  }
  return { ok: false, error: String(r.error ?? 'report failed') };
}

// ---- Generic tab helpers (call-report sub-forms: v2Consumption / v2Feedback)
// A `book` selects the spreadsheet: '' / 'register' → the Call Register; any
// other value resolves to a script-property cfg_<book> spreadsheet id if set.

// Column headers of a tab (so the app can build the matching sub-form).
export async function tabMeta(tab: string, book = ''): Promise<string[]> {
  const p: Record<string, string> = { action: 'tabmeta', tab };
  if (book) p.book = book;
  const r = await getJson(p);
  if (!r.ok) throw new Error(String(r.error ?? 'tabmeta failed'));
  return (r.headers as string[]) ?? [];
}

// Append one header-mapped row to a tab.
export async function tabAppend(tab: string, data: Record<string, unknown>, book = ''): Promise<{ ok: boolean; error?: string }> {
  const p: Record<string, string> = { action: 'tabappend', tab, data: JSON.stringify(data) };
  if (book) p.book = book;
  const r = await getJson(p);
  return r.ok ? { ok: true } : { ok: false, error: String(r.error ?? 'append failed') };
}

// ---- Master value lists (Party / Product / Standard Complaint / Call Type) --
// Distinct values of a configured master column, for form dropdowns.
export async function listMaster(name: string, limit = 3000): Promise<string[]> {
  if (sb.supabaseConfigured()) return sb.listMaster(name, limit);
  const r = await getJson({ action: 'master', name, limit: String(limit) });
  if (!r.ok) throw new Error(String(r.error ?? 'master failed'));
  return (r.values as string[]) ?? [];
}

export interface MasterEntry { id?: string; book?: string; tab?: string; col?: string }
export async function getMasters(): Promise<Record<string, MasterEntry>> {
  const r = await getJson({ action: 'masters' });
  return r.ok ? ((r.registry as Record<string, MasterEntry>) ?? {}) : {};
}
export async function setMasters(data: Record<string, MasterEntry>): Promise<boolean> {
  const r = await getJson({ action: 'setmasters', data: JSON.stringify(data) });
  return !!r.ok;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => { const s = String(reader.result); const i = s.indexOf(','); resolve(i >= 0 ? s.slice(i + 1) : s); };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

// Upload a manual report file: POSTs the file (base64) to CallReg, which stores
// it in Drive and writes the link into the report's `column` on Reporting-N.
// The POST response is opaque cross-origin, so the caller confirms by re-reading
// the report (getReport) to pick up the stored link.
export async function uploadManualReport(ucn: string, column: string, file: File): Promise<{ ok: boolean; error?: string }> {
  const base = getSheetsUrl();
  if (!base) return { ok: false, error: 'No Google Sheet URL configured.' };
  try {
    const dataBase64 = await fileToBase64(file);
    await fetch(base, {
      method: 'POST',
      mode: 'no-cors',
      body: JSON.stringify({ action: 'upload', ucn, column, filename: file.name, mimeType: file.type || 'application/octet-stream', dataBase64 }),
      redirect: 'follow',
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

// Upload a standalone file to the Drive folder (no sheet write) and return its
// link — used by Request Call Registration for the Installation Report / KYC
// documents, which have no UCN to attach to yet. The POST response is opaque
// cross-origin, so the file is sent with a client-generated `ref` and the link
// is read back over GET (which is CORS-safe).
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

// WHERE THE FILE GOES: `DriveFolder` and the rule that picks one live in
// `./drivefolders`, which imports nothing — this module reaches `supabase.ts`
// and its `import.meta.env`, so anything defined here cannot be tested.
//
// Omitting the key is a real answer, not an oversight: an upload with no folder
// lands in the drive root. The Document Library uses that deliberately — a
// service manual is not a visit report and has no folder of its own yet.

export async function uploadToDrive(file: File, prefix = '', folder?: DriveFolder): Promise<{ ok: boolean; url?: string; error?: string }> {
  const base = getSheetsUrl();
  if (!base) return { ok: false, error: 'No Google Sheet URL configured.' };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: `${file.name} is larger than ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB.` };
  const ref = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    const dataBase64 = await fileToBase64(file);
    await fetch(base, {
      method: 'POST',
      mode: 'no-cors',
      body: JSON.stringify({ action: 'driveupload', ref, prefix, folder: folder ?? '', filename: file.name, mimeType: file.type || 'application/octet-stream', dataBase64 }),
      redirect: 'follow',
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  // Poll for the stored link (~30s); Drive writes are usually done in a second.
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, i === 0 ? 800 : 2000));
    try {
      const r = await getJson({ action: 'driveref', ref });
      if (r.ok && r.url) return { ok: true, url: String(r.url) };
    } catch { /* keep polling */ }
  }
  return { ok: false, error: 'Upload not confirmed — retry, or check the Drive folder.' };
}

// ---------------------------------------------------------------------------
// SAVE AN FFR PDF INTO THE FFR FOLDER (0523, the CallReg action ffrpdfsave).
//
// The folder is the one set on Admin Config -- the script reads it, the app
// cannot name another. Sharing is not touched. `replaceId` is the file an
// earlier save made: it goes to the bin when it is in that folder, so an edited
// report replaces its PDF rather than adding a second. `year` puts it in that
// year's subfolder (made when first needed).
// ---------------------------------------------------------------------------
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** The id inside a Drive file link (…/file/d/<id>/…, ?id=<id>), or ''. */
export function driveFileIdOf(url: string): string {
  const m = /\/d\/([a-zA-Z0-9_-]{10,})/.exec(url) || /[?&]id=([a-zA-Z0-9_-]{10,})/.exec(url);
  return m ? m[1] : '';
}

export async function saveFfrPdfToDrive(bytes: Uint8Array, filename: string, replaceId = '', year = ''): Promise<{ ok: boolean; url?: string; fileId?: string; error?: string }> {
  const base = getSheetsUrl();
  if (!base) return { ok: false, error: 'No Google Sheet URL configured.' };
  const ref = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    await fetch(base, {
      method: 'POST',
      mode: 'no-cors',
      body: JSON.stringify({ action: 'ffrpdfsave', ref, filename, replaceId, year, dataBase64: bytesToBase64(bytes) }),
      redirect: 'follow',
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, i === 0 ? 1200 : 2000));
    try {
      const r = await getJson({ action: 'driveref', ref });
      if (r.ok && r.url) {
        const url = String(r.url);
        // The script answers a failure through the same ref, as "ERROR: …".
        if (url.startsWith('ERROR:')) return { ok: false, error: url.slice(6).trim() };
        return { ok: true, url, fileId: driveFileIdOf(url) };
      }
    } catch { /* keep polling */ }
  }
  return { ok: false, error: 'Not confirmed by the Drive script -- has CallReg been redeployed with ffrpdfsave?' };
}

// ---------------------------------------------------------------------------
// FETCH A DOCUMENT THE APP UPLOADED, through the bridge.
//
// The user, 2026-09-08: "my org doesn't allow anyone with link can view". So
// the browser cannot open these files and never could — but the bridge is
// deployed "Execute as: Me" and can, which is how it wrote them in the first
// place. It hands back the bytes and the app renders them itself.
//
// ITS OWN TIMEOUT, not getJson's. That helper aborts a fetch after 8 seconds
// and retries over JSONP, which is right for a one-line answer and wrong for a
// few megabytes: the transfer would be abandoned just as it got going and then
// done twice. A document gets a minute, and JSONP stays as the fallback for the
// case getJson exists for — a browser that will not read the CORS response.
//
// A FAILURE IS AN ANSWER, not an exception: the viewer falls back to Drive's own
// preview and says why, which is the honest thing to do when the reason is
// usually "this file was never shared".
// ---------------------------------------------------------------------------
export interface AppDocument { name: string; mimeType: string; size: number; dataBase64: string }

export async function fetchAppDocument(fileId: string): Promise<{ ok: boolean; doc?: AppDocument; error?: string }> {
  const base = getSheetsUrl();
  if (!base) return { ok: false, error: 'No Google Sheet URL configured — set it in Settings.' };
  if (!fileId) return { ok: false, error: 'No file id.' };
  const url = `${base}?${new URLSearchParams({ action: 'drivefile', id: fileId }).toString()}`;
  // JSONP FIRST, AND THAT IS THE PERFORMANCE FIX.
  //
  // The user, 2026-09-08: "It take 45 secs to load the file -- Way looong for
  // Field engineers." Forty-five is not a coincidence: the budget was 25s of
  // `fetch` and then 20s of JSONP, and the file arrived at the end of the
  // second. The browser cannot read a cross-origin Apps Script response — the
  // reason `getJson` above has carried a JSONP fallback since the beginning —
  // so the first attempt was never going to succeed, and every report paid the
  // whole 25 seconds to find that out again.
  //
  // So the order is reversed for THIS action: the path that works is tried
  // first, and `fetch` becomes the fallback in case a future deployment does
  // send the CORS headers. Same work, half the wait, no redeploy.
  //
  // It is still not FAST, and no amount of ordering will make it so: the bridge
  // reads the whole file, base64-encodes it (+33%) and sends it in one piece,
  // because ContentService cannot return binary. That ceiling moves only by
  // storing reports somewhere the browser can fetch directly.
  let r: Record<string, unknown>;
  try {
    r = await jsonp(url, 40000);
  } catch (first) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(url, { method: 'GET', redirect: 'follow', signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`Bridge responded ${res.status}`);
      r = await res.json();
    } catch (e) {
      clearTimeout(timer);
      // BOTH reasons, not just the second. Each attempt fails for its own
      // reason and the second one's is usually the less informative.
      const a = first instanceof Error ? first.message : String(first);
      const b = e instanceof Error ? e.message : String(e);
      return { ok: false, error: a === b ? a : `${a} (then: ${b})` };
    }
  }
  if (!r.ok || !r.dataBase64) return { ok: false, error: String(r.error ?? 'The bridge could not read that file.') };
  return {
    ok: true,
    doc: {
      name: String(r.name ?? 'document'),
      mimeType: String(r.mimeType ?? 'application/octet-stream'),
      size: Number(r.size ?? 0),
      dataBase64: String(r.dataBase64),
    },
  };
}

// ---------------------------------------------------------------------------
// FETCHED ONCE PER SESSION, NOT ONCE PER OPEN.
//
// The user, 2026-09-08: "i think it is taking quite some time to load.." — and
// it does, unavoidably: the bridge reads the file, base64-encodes it (+33%) and
// sends the whole thing, because ContentService cannot return binary. A scanned
// report is megabytes and there is no streaming and no progress to report.
//
// What CAN be fixed is paying that cost twice. A reviewer working the Daily Call
// Review opens the same report, closes it, and opens it again; a second visit to
// a call re-fetches what the browser already had. So the decoded blob is kept.
//
// FOUR OF THEM, and the oldest is dropped. Each is megabytes of live memory, and
// somebody working through fifty calls in a morning would otherwise accumulate
// every one of them. Four covers going back to what you just looked at, which is
// the actual pattern, without holding a session's worth of scans.
//
// The BLOB is cached, not the base64 — a quarter smaller, and it skips the
// decode on the way back out. Revoking an object URL does not touch the Blob it
// came from, so each open makes its own URL from the same cached bytes.
// ---------------------------------------------------------------------------
export interface AppDocumentBlob { name: string; mimeType: string; size: number; blob: Blob }
const docCache = new Map<string, AppDocumentBlob>();
const DOC_CACHE_MAX = 4;

export async function fetchAppDocumentBlob(
  fileId: string,
): Promise<{ ok: boolean; doc?: AppDocumentBlob; cached?: boolean; error?: string }> {
  const hit = docCache.get(fileId);
  if (hit) return { ok: true, doc: hit, cached: true };
  const r = await fetchAppDocument(fileId);
  if (!r.ok || !r.doc) return { ok: false, error: r.error };
  const doc: AppDocumentBlob = {
    name: r.doc.name,
    mimeType: r.doc.mimeType,
    size: r.doc.size,
    blob: base64ToBlob(r.doc.dataBase64, r.doc.mimeType),
  };
  docCache.set(fileId, doc);
  while (docCache.size > DOC_CACHE_MAX) {
    const oldest = docCache.keys().next().value;
    if (oldest === undefined) break;
    docCache.delete(oldest);
  }
  return { ok: true, doc, cached: false };
}

/** base64 → a Blob the browser can render. Chunked: a single
 *  String.fromCharCode over a few million bytes blows the argument limit. */
export function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}

// Resolve AppSheet file names to Drive links, for the bulk report -> call
// mapping. Read-only and served over GET, so unlike the uploads above the
// response IS readable cross-origin and there is no ref/poll dance.
//
// Batched, because a recovery sheet has hundreds of rows and one round trip
// each would take minutes. A name the bridge finds in more than one place comes
// back EMPTY rather than as a guess — the wrong photo on a service record is
// worse than none, and the import surfaces it for a human to settle.
export const DRIVE_FIND_BATCH = 60;

export async function resolveDriveLinks(
  names: string[],
  folderId = '',
  onProgress?: (done: number, total: number) => void,
): Promise<{ ok: boolean; links: Record<string, string>; ambiguous: string[]; error?: string }> {
  const base = getSheetsUrl();
  if (!base) return { ok: false, links: {}, ambiguous: [], error: 'No Google Sheet URL configured — set it in Settings.' };
  const want = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  const links: Record<string, string> = {};
  const ambiguous: string[] = [];
  for (let i = 0; i < want.length; i += DRIVE_FIND_BATCH) {
    const batch = want.slice(i, i + DRIVE_FIND_BATCH);
    try {
      const r = await getJson({ action: 'drivefind', names: batch.join('\n'), folderId });
      if (r.ok) {
        Object.assign(links, (r.links ?? {}) as Record<string, string>);
        (r.ambiguous as string[] | undefined)?.forEach((n) => ambiguous.push(n));
      } else if (i === 0) {
        return { ok: false, links, ambiguous, error: String(r.error ?? 'Drive lookup failed.') };
      }
    } catch (e) {
      // A later batch failing still leaves the earlier ones usable, so report
      // rather than throw the whole run away.
      return { ok: false, links, ambiguous, error: e instanceof Error ? e.message : String(e) };
    }
    onProgress?.(Math.min(i + DRIVE_FIND_BATCH, want.length), want.length);
  }
  return { ok: true, links, ambiguous };
}

// Patch an existing call by UCN (record keyed by app keys).
//
// IT WENT TO THE SHEET EVEN WHEN THE DATABASE WAS CONNECTED. Every sibling here
// delegates — addFieldCall, listFieldCalls, listParties, searchProducts — and
// this one did not, so on a Supabase project an EDIT was posted to the Apps
// Script bridge: at best it failed and said "Update failed", at worst it wrote
// to a sheet nothing reads any more while the database kept the old value.
// Creating a call worked, editing one did not, which is exactly the kind of
// asymmetry nobody goes looking for.
export async function updateFieldCall(ucn: string, patch: Record<string, unknown>, tab = ''): Promise<AddResult> {
  if (sb.supabaseConfigured()) {
    const r = await sb.updateCall(ucn, patch);
    return r.ok ? { ok: true, ucn } : { ok: false, error: r.error };
  }
  const params: Record<string, string> = { action: 'update', ucn, patch: JSON.stringify(recordToRow(patch)) };
  if (tab) params.tab = tab;
  const r = await getJson(params);
  if (!r.ok) return { ok: false, error: String(r.error ?? 'update failed') };
  return { ok: true, ucn };
}

// ---------------------------------------------------------------------------
// SAVE AN EXPORT AS A GOOGLE SHEET (the user, 2026-10-04), in the export
// folder on Drive, inside a folder of the exporter's own — made on their first
// export and reused on every one after it (the bridge remembers it by email).
//
// The same round trip as `uploadToDrive`: the browser cannot read a no-cors
// POST's answer, so it sends a `ref` and polls `driveref` for the link. The
// bridge stores `ERROR: <reason>` under the ref when it fails, so a refusal is
// reported as itself rather than as a timeout.
//
// WHO THE FOLDER BELONGS TO is the signed-in user's name and email as the app
// knows them; the bridge has no sign-in of its own, which is the same footing
// every upload through it already stands on.
// ---------------------------------------------------------------------------
/** A Google Sheet holds 10 million cells; refuse before sending, not after. */
export const GSHEET_MAX_CELLS = 10_000_000;

export async function saveAsGoogleSheet(
  title: string,
  sheets: GSheet[],
  user: { name: string; email: string },
  onWait?: (seconds: number) => void,
): Promise<{ ok: boolean; url?: string; error?: string }> {
  const base = getSheetsUrl();
  if (!base) return { ok: false, error: 'No Google Apps Script URL is configured (Settings).' };
  if (!user.email) return { ok: false, error: 'Your sign-in has no email, so no folder can be named for you.' };
  const cells = sheets.reduce((n, s) => n + (s.rows.length + 1) * Math.max(1, s.columns.length), 0);
  if (cells > GSHEET_MAX_CELLS) return { ok: false, error: `${cells.toLocaleString()} cells is more than a Google Sheet holds (10 million). Download the file instead, or narrow the export.` };
  const ref = `gs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const started = Date.now();
  try {
    await fetch(base, {
      method: 'POST',
      mode: 'no-cors',
      body: JSON.stringify({ action: 'sheetexport', ref, title, user, sheets }),
      redirect: 'follow',
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  // A large register takes the bridge a while to write; wait up to six
  // minutes, which is as long as Apps Script lets one run last.
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, i === 0 ? 800 : 3000));
    onWait?.(Math.round((Date.now() - started) / 1000));
    try {
      const r = await getJson({ action: 'driveref', ref });
      if (r.ok && r.url) {
        const v = String(r.url);
        if (v.startsWith('ERROR:')) return { ok: false, error: v.slice(6).trim() };
        return { ok: true, url: v };
      }
    } catch { /* keep polling */ }
  }
  return { ok: false, error: 'The Google Sheet was not confirmed in time — look in your folder in the export folder before trying again.' };
}

// ---- Run a mirror now (the user, 2026-11-28: "I want to Trigger a Mirror Run
// - Give me an Option to Trigger it Manually") --------------------------------
// SENT ONCE, NEVER RETRIED. getJson() aborts its fetch after 8 seconds and then
// asks again over JSONP -- right for a one-line read, and for a mirror run it
// would START THE RUN TWICE. So this goes over JSONP alone and waits six
// minutes, the longest an Apps Script execution may take. The script answers
// with what it did ({ ok, destinations, rows, failed } / { ok, rows }).
export async function runMirrorNow(which: 'product' | 'dccr' | 'drive'): Promise<Record<string, unknown>> {
  const base = getSheetsUrl();
  if (!base) throw new Error('No CallReg URL configured (Settings → Google Sheet Connection).');
  const action = which === 'product' ? 'pdbmirror' : which === 'dccr' ? 'dccrmirror' : 'drivesync';
  return jsonp(`${base}?${new URLSearchParams({ action }).toString()}`, 6 * 60 * 1000);
}
