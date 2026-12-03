import { useEffect, useRef, useState } from 'react';
import { SectionCard } from '../components/ui/ui';
import { useAuth } from '../lib/auth';
import { logAudit } from '../lib/audit';
import { safeUrl } from '../lib/safeUrl';
import { companyLogoBytes, COMPANY_LOGO_TYPE } from '../lib/brand';
import { saveFfrPdfToDrive } from '../lib/sheets';
import { ffrGroups, ffrPdfDue, ffrYear, syncFfrPdfs, type FfrPdfProgress, type FfrPdfGroup } from '../lib/ffrPdfSync';
import { SelectPicker } from '../components/ui/SelectPicker';
import {
  supabaseConfigured, listFfrs, listFfrPdfs, recordFfrPdf, getFfrPdfFolder, setFfrPdfFolder, ffrRaiserSignature,
} from '../lib/supabase';

// ===========================================================================
// ADMIN CONFIG -> FFR PDFs IN DRIVE (0523; the user, 2026-12-03: "I want to
// Generate all FFR and Store it to Drive", "FFRs should be in PDF format",
// "add this to Sync and probably give it in Admin Config so that I have add
// the Drive link there", "PDF Library with a Sync would work").
//
// The folder link is set here. Sync draws every FFR that has no PDF yet, or
// changed since its PDF was made, as the R/SER/03 report, and the CallReg
// script saves it into that folder. The register links each one.
// ===========================================================================

export function FfrPdfsCard() {
  const { can } = useAuth();
  const mayConfig = can('config.manage');
  const maySync = mayConfig || can('ffr.manage');
  const [folder, setFolder] = useState('');
  const [saved, setSaved] = useState('');
  // WHICH YEAR TO SYNC (the user, 2026-12-03: "only 2026" for now). The
  // years offered are the ones the register has; 2026 is chosen to start.
  const ALL = 'All years';
  const [year, setYear] = useState('2026');
  const [years, setYears] = useState<string[]>([]);
  const yearRef = useRef(year);
  yearRef.current = year;
  const inYear = (g: FfrPdfGroup) => yearRef.current === ALL || ffrYear(g) === yearRef.current;
  const [counts, setCounts] = useState<{ ffrs: number; saved: number; due: number } | null>(null);
  const [progress, setProgress] = useState<FfrPdfProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const stop = useRef(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);

  const count = async () => {
    const [rows, pdfs] = await Promise.all([listFfrs(), listFfrPdfs()]);
    const have = new Map(pdfs.map((p) => [p.ffr_no, p]));
    const every = ffrGroups(rows);
    setYears([...new Set(every.map(ffrYear).filter(Boolean))].sort().reverse());
    const groups = every.filter(inYear);
    setCounts({ ffrs: groups.length, saved: groups.filter((g) => have.get(g.ffrNo)?.url).length, due: groups.filter((g) => ffrPdfDue(g, have.get(g.ffrNo))).length });
    return { groups, pdfs };  // groups: the chosen year only, so Sync saves that year
  };

  useEffect(() => {
    if (!maySync || !supabaseConfigured()) return;
    getFfrPdfFolder().then((v) => { setFolder(v); setSaved(v); }).catch(() => { /* shown as empty */ });
    count().catch((e) => setMsg({ tone: 'error', text: `Could not read the FFRs: ${e instanceof Error ? e.message : String(e)}` }));
  }, [maySync]);
  useEffect(() => {
    if (maySync && supabaseConfigured()) count().catch(() => { /* the first load reports a failure */ });
  }, [year]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveFolder = async () => {
    const v = folder.trim();
    if (v && !/drive\.google\.com|^[a-zA-Z0-9_-]{20,}$/.test(v)) { setMsg({ tone: 'error', text: 'That does not look like a Google Drive folder link.' }); return; }
    const r = await setFfrPdfFolder(v);
    logAudit({ action: 'ffr_pdf.folder', target: 'ffr_pdf_folder', status: r.ok ? 'ok' : 'error', error: r.error });
    if (!r.ok) { setMsg({ tone: 'error', text: r.error ?? 'Not saved.' }); return; }
    setSaved(v);
    setMsg({ tone: 'ok', text: v ? 'Folder saved. New PDFs go there; PDFs already made stay where they are.' : 'Folder cleared — nothing will be saved until one is set.' });
  };

  const sync = async () => {
    if (!saved) { setMsg({ tone: 'error', text: 'Set and save the Drive folder first.' }); return; }
    setBusy(true); setMsg(null); stop.current = false;
    try {
      const { groups, pdfs } = await count();
      const logo = await companyLogoBytes();
      const p = await syncFfrPdfs(groups, pdfs, {
        signatureOf: ffrRaiserSignature, logo, logoType: COMPANY_LOGO_TYPE,
        save: saveFfrPdfToDrive, record: recordFfrPdf,
      }, setProgress, () => stop.current);
      logAudit({ action: 'ffr_pdf.sync', target: 'ffr_pdfs', status: p.failed ? 'error' : 'ok', error: p.lastError, meta: { done: p.done, failed: p.failed, total: p.total } });
      setMsg({
        tone: p.failed ? 'error' : 'ok',
        text: p.total === 0 ? 'Every FFR already has an up-to-date PDF.'
          : `${p.done} of ${p.total} saved${p.failed ? `, ${p.failed} failed — last: ${p.lastError}` : ''}${stop.current ? ' (stopped)' : ''}.`,
      });
      await count();
    } catch (e) {
      setMsg({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally { setBusy(false); }
  };

  if (!maySync) return null;
  return (
    <SectionCard title="FFR PDFs — Google Drive">
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
        Every Field Failure Report saved as a PDF (the R/SER/03 form) into this Drive folder, one file per FFR number, in a subfolder
        for its year (by FFR Date: 2026, 2025, …), and linked on the Field Failure Register. <b>Sync</b> saves the year chosen. <b>Sync</b> makes the ones that are missing and replaces any whose report has changed since. The files
        keep the folder's own sharing — nothing is made public.
      </p>
      <div style={{ display: 'grid', gap: 8, maxWidth: 640 }}>
        <input className="input" placeholder="https://drive.google.com/drive/folders/…" value={folder}
          onChange={(e) => setFolder(e.target.value)} disabled={!mayConfig || busy} />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {mayConfig && <button className="btn btn-sm" disabled={busy || folder.trim() === saved} onClick={() => void saveFolder()}>Save folder</button>}
          {safeUrl(saved) && <a href={safeUrl(saved)} target="_blank" rel="noreferrer" className="btn btn-sm btn-ghost">Open folder ↗</a>}
          <div style={{ minWidth: 130 }}>
            <SelectPicker value={year} onChange={setYear} options={[...new Set(['2026', ...years])].sort().reverse().concat(ALL)} placeholder="Year" />
          </div>
          <button className="btn btn-primary btn-sm" disabled={busy || !saved} onClick={() => void sync()}>{busy ? 'Syncing…' : '⟳ Sync now'}</button>
          {busy && <button className="btn btn-sm btn-ghost" onClick={() => { stop.current = true; }}>Stop</button>}
        </div>
        {counts && (
          <div className="muted" style={{ fontSize: 13 }}>
            {year === ALL ? 'All years' : year}: {counts.ffrs} FFRs you can read · {counts.saved} PDFs recorded · <b>{counts.due}</b> to make or refresh
          </div>
        )}
        {busy && progress && (
          <div style={{ fontSize: 13 }}>Saving {progress.done + progress.failed} of {progress.total}{progress.failed ? ` (${progress.failed} failed)` : ''}…</div>
        )}
      </div>
      {msg && <div className={`sheet-banner sheet-banner-${msg.tone}`} style={{ marginTop: 8 }}><span>{msg.text}</span></div>}
    </SectionCard>
  );
}
