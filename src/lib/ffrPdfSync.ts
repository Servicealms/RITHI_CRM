// ===========================================================================
// FFR PDFs → DRIVE: WHAT IS DUE, AND THE SYNC (0523).
//
// The user, 2026-12-03: "I want to Generate all FFR and Store it to Drive",
// "FFRs should be in PDF format", "add this to Sync ... in Admin Config",
// "And give those PDF links in FFR".
//
// ONE PDF PER FFR NUMBER. The register has a row per machine (0181), so an FFR
// raised for several machines is several rows sharing a number; its PDF names
// every serial, as one report.
//
// DUE = no PDF yet, or the report changed after its PDF was made (the newest
// updated_at among its rows is later than the one recorded). A PDF from before
// the change is replaced, not added to.
// ===========================================================================
import { buildFfrPdf, ffrPdfName } from './ffrpdf';
import { ffrDocFrom } from './ffr';
import type { FfrDocFields } from './ffrdoc';
import type { FfrPdf } from './supabase';

type Row = Record<string, unknown>;

export interface FfrPdfGroup { ffrNo: string; rows: Row[]; updatedAt: string | null }

/** THE FFR'S YEAR, from its FFR Date (the user, 2026-12-03: "i need it year
 *  wise ... only 2026"): the year subfolder it is saved in, and what the Sync's
 *  Year picker selects. '' when the date cannot be read. */
export function ffrYear(g: FfrPdfGroup): string {
  const d = String(g.rows[0]?.ffr_date ?? '').trim();
  const iso = /^(\d{4})-\d{2}-\d{2}/.exec(d);
  if (iso) return iso[1];
  const t = Date.parse(d);
  return Number.isFinite(t) ? String(new Date(t).getFullYear()) : '';
}

const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];

/** The register's rows, one group per FFR number, newest change per group. */
export function ffrGroups(rows: Row[]): FfrPdfGroup[] {
  const by = new Map<string, FfrPdfGroup>();
  for (const r of rows) {
    const no = String(r.ffr_no ?? '').trim();
    if (!no) continue;
    const g = by.get(no) ?? { ffrNo: no, rows: [], updatedAt: null };
    g.rows.push(r);
    const u = r.updated_at ? String(r.updated_at) : null;
    if (u && (!g.updatedAt || Date.parse(u) > Date.parse(g.updatedAt))) g.updatedAt = u;
    by.set(no, g);
  }
  return [...by.values()];
}

/** Is this FFR's PDF missing or older than the report? */
export function ffrPdfDue(g: FfrPdfGroup, pdf: FfrPdf | undefined): boolean {
  if (!pdf || !pdf.url) return true;
  if (!g.updatedAt) return false;
  if (!pdf.source_updated_at) return true;
  return Date.parse(g.updatedAt) > Date.parse(pdf.source_updated_at);
}

/** The report's fields for a group: the first row, every machine named. */
export function ffrGroupFields(g: FfrPdfGroup, raisedBy?: string): FfrDocFields {
  const first = g.rows[0];
  const f = ffrDocFrom(first, raisedBy ?? String(first.raised_by_name ?? ''));
  if (g.rows.length > 1) {
    f.productSerial = uniq(g.rows.map((r) => String(r.product_serial ?? ''))).join(', ');
    f.productName = uniq(g.rows.map((r) => String(r.product_name ?? ''))).join(', ');
    f.itemCode = uniq(g.rows.map((r) => String(r.item_code ?? ''))).join(', ');
  }
  return f;
}

export interface FfrPdfDeps {
  signatureOf: (ffrNo: string) => Promise<string | null>;
  logo: Uint8Array | null;
  logoType: 'jpeg' | 'png';
  save: (bytes: Uint8Array, name: string, replaceId: string, year: string) => Promise<{ ok: boolean; url?: string; fileId?: string; error?: string }>;
  record: (ffrNo: string, fileId: string, url: string, sourceUpdatedAt: string | null) => Promise<{ ok: boolean; error?: string }>;
}

/** Make, save and record one FFR's PDF. */
export async function saveOneFfrPdf(g: FfrPdfGroup, pdf: FfrPdf | undefined, d: FfrPdfDeps): Promise<{ ok: boolean; url?: string; error?: string }> {
  const fields = ffrGroupFields(g);
  const signature = (await d.signatureOf(g.ffrNo).catch(() => null)) ?? '';
  const bytes = buildFfrPdf(fields, { logo: d.logo, logoType: d.logoType, signature: signature || undefined });
  const saved = await d.save(bytes, ffrPdfName(fields), pdf?.file_id ?? '', ffrYear(g));
  if (!saved.ok || !saved.url) return { ok: false, error: saved.error ?? 'not saved' };
  const rec = await d.record(g.ffrNo, saved.fileId ?? '', saved.url, g.updatedAt);
  if (!rec.ok) return { ok: false, error: `saved to Drive, but the link was not recorded: ${rec.error}` };
  return { ok: true, url: saved.url };
}

export interface FfrPdfProgress { done: number; failed: number; total: number; lastError?: string }

/** Save every due PDF, a few at a time, until done or stopped. */
export async function syncFfrPdfs(groups: FfrPdfGroup[], pdfs: FfrPdf[], d: FfrPdfDeps,
  onProgress: (p: FfrPdfProgress) => void, stopped: () => boolean, parallel = 3): Promise<FfrPdfProgress> {
  const have = new Map(pdfs.map((p) => [p.ffr_no, p]));
  const due = groups.filter((g) => ffrPdfDue(g, have.get(g.ffrNo)));
  const p: FfrPdfProgress = { done: 0, failed: 0, total: due.length };
  onProgress({ ...p });
  let next = 0;
  const worker = async () => {
    while (!stopped() && next < due.length) {
      const g = due[next++];
      const r = await saveOneFfrPdf(g, have.get(g.ffrNo), d).catch((e) => ({ ok: false, error: e instanceof Error ? e.message : String(e) }));
      if (r.ok) p.done++; else { p.failed++; p.lastError = `${g.ffrNo}: ${r.error}`; }
      onProgress({ ...p });
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, parallel) }, worker));
  return p;
}
