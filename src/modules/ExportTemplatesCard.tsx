import { useEffect, useMemo, useState } from 'react';
import { SectionCard } from '../components/ui/ui';
import { SelectPicker } from '../components/ui/SelectPicker';
import { useAuth } from '../lib/auth';
import { logAudit } from '../lib/audit';
import { formatDayTime } from '../lib/dates';
import { MAX_UPLOAD_BYTES } from '../lib/sheets';
import { TEMPLATE_REPORT } from '../lib/exportTemplateFields';
import {
  supabaseConfigured, listExportTemplates, uploadExportTemplate, exportTemplateContent, type ExportTemplate,
} from '../lib/supabase';

// ===========================================================================
// ADMIN CONFIG -> EXPORT TEMPLATES (0518, the user, 2026-12-01: "Give me a
// Template upload option for Exports specific to things under Quality and
// Analytics ... Give me a provision to upload").
//
// Upload the fixed template a report must follow -- Field Failure Register,
// Daily Customer Complaint Register, FFR Report, or another one named here.
// Every version is kept; the newest is the one in use. The exports are made to
// follow them once each template has been read.
// ===========================================================================

const REPORTS: { key: string; label: string }[] = [
  { key: 'field_failure_register', label: 'Field Failure Register (R/SER/050)' },
  { key: 'dccr', label: 'Daily Customer Complaint Register' },
  { key: 'ffr_report', label: 'FFR Report (one report)' },
];
const OTHER = '__other__';
const keyFor = (label: string) => label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

const sizeText = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

// The file, base64 -- FileReader rather than btoa over a string, so a 10 MB
// workbook neither blocks the page nor trips over binary bytes.
const readBase64 = (f: File): Promise<string> => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result ?? '').replace(/^data:[^,]*,/, ''));
  r.onerror = () => reject(r.error ?? new Error('Could not read the file.'));
  r.readAsDataURL(f);
});

// What the export does with an upload (the user, 2026-12-02: "if I upload the
// Template, I should get the output in that format").
const FILLED = new Set<string>(Object.values(TEMPLATE_REPORT));
function fillUse(t: ExportTemplate): string {
  if (!FILLED.has(t.report)) return 'Kept for reference — no export fills it yet';
  if (!/\.xls[xm]$/i.test(t.file_name)) return 'Not an Excel file — the built-in format is used';
  return t.active ? 'Filled on export' : 'Earlier version — not used';
}

export function ExportTemplatesCard() {
  const { can, user } = useAuth();
  const may = can('config.manage');
  const [rows, setRows] = useState<ExportTemplate[] | null>(null);
  const [pick, setPick] = useState(REPORTS[0].label);
  const [otherName, setOtherName] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);

  const load = async () => {
    try { setRows(await listExportTemplates()); }
    catch (e) { setMsg({ tone: 'error', text: `Could not read the templates: ${e instanceof Error ? e.message : String(e)}` }); }
  };
  useEffect(() => { if (may && supabaseConfigured()) void load(); }, [may]);

  const options = useMemo(() => [...REPORTS.map((r) => r.label), 'Another report…'], []);
  const chosen = pick === 'Another report…' ? { key: OTHER, label: otherName.trim() } : REPORTS.find((r) => r.label === pick)!;

  const upload = async () => {
    if (!file) { setMsg({ tone: 'error', text: 'Choose the template file first.' }); return; }
    if (chosen.key === OTHER && !chosen.label) { setMsg({ tone: 'error', text: 'Name the report this template is for.' }); return; }
    if (file.size > MAX_UPLOAD_BYTES) { setMsg({ tone: 'error', text: `That file is ${sizeText(file.size)}; the limit is ${sizeText(MAX_UPLOAD_BYTES)}.` }); return; }
    setBusy(true); setMsg(null);
    try {
      const content = await readBase64(file);
      const report = chosen.key === OTHER ? keyFor(chosen.label) : chosen.key;
      const r = await uploadExportTemplate({
        report, label: chosen.label, file_name: file.name, mime_type: file.type || '', size_bytes: file.size,
        content, notes: notes.trim(), uploaded_by_name: user?.fullName || user?.email || '',
      });
      logAudit({ action: 'export_template.upload', target: report, status: r.ok ? 'ok' : 'error', error: r.error, meta: { file: file.name, size: file.size } });
      if (!r.ok) { setMsg({ tone: 'error', text: r.error ?? 'Not saved.' }); return; }
      setMsg({ tone: 'ok', text: `${chosen.label}: “${file.name}” uploaded. It is now the template in use; the one before it is kept.` });
      setFile(null); setNotes('');
      await load();
    } catch (e) {
      setMsg({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally { setBusy(false); }
  };

  const download = async (t: ExportTemplate) => {
    try {
      const b64 = await exportTemplateContent(t.id);
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: t.mime_type || 'application/octet-stream' }));
      const a = document.createElement('a'); a.href = url; a.download = t.file_name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) { setMsg({ tone: 'error', text: `Download failed: ${e instanceof Error ? e.message : String(e)}` }); }
  };

  if (!may) return null;
  const shown = (rows ?? []).filter((t) => showOld || t.active);
  return (
    <SectionCard title="Export templates — Quality & Analytics">
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
        Upload the fixed template each report must follow (Excel, Word or PDF, up to {sizeText(MAX_UPLOAD_BYTES)}). The newest upload for a
        report is the one in use; every earlier version is kept. An <b>Excel</b> template for the Field Failure Register or the Daily
        Complaint Review Register is <b>filled on export</b>: its title band, logo, footer and styles are kept and the rows go under its
        heading row, each column matched by its heading. A heading the app does not know is left empty and named when you export.
      </p>
      <div style={{ display: 'grid', gap: 8, maxWidth: 640 }}>
        <SelectPicker value={pick} onChange={setPick} options={options} placeholder="Which report?" />
        {pick === 'Another report…' && (
          <input className="input" placeholder="Report name, e.g. Spare Consumption Report" value={otherName} onChange={(e) => setOtherName(e.target.value)} />
        )}
        <input className="input" type="file" accept=".xlsx,.xls,.xlsm,.docx,.doc,.pdf,.csv"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)} disabled={busy} />
        <input className="input" placeholder="Notes (optional) — e.g. Rev 03, from QA" value={notes} onChange={(e) => setNotes(e.target.value)} disabled={busy} />
        <div><button className="btn btn-primary btn-sm" disabled={busy || !file} onClick={() => void upload()}>{busy ? 'Uploading…' : '⭱ Upload template'}</button></div>
      </div>
      {rows && rows.length > 0 && (
        <div style={{ marginTop: 12, overflowX: 'auto' }}>
          <label className="muted" style={{ fontSize: 12, display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={showOld} onChange={(e) => setShowOld(e.target.checked)} /> Show earlier versions
          </label>
          <table className="table" style={{ width: '100%', fontSize: 13, marginTop: 6 }}>
            <thead><tr><th>Report</th><th>File</th><th>On export</th><th>Size</th><th>Uploaded</th><th>Notes</th><th /></tr></thead>
            <tbody>
              {shown.map((t) => (
                <tr key={t.id}>
                  <td><b>{t.label || t.report}</b> {t.active ? <span className="badge badge-success">in use</span> : <span className="badge badge-neutral">earlier</span>}</td>
                  <td>{t.file_name}</td>
                  <td>{fillUse(t)}</td>
                  <td>{sizeText(t.size_bytes)}</td>
                  <td>{formatDayTime(t.uploaded_at)}{t.uploaded_by_name ? ` · ${t.uploaded_by_name}` : ''}</td>
                  <td>{t.notes}</td>
                  <td><button className="btn btn-sm btn-ghost" onClick={() => void download(t)}>⭳ Download</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {msg && <div className={`sheet-banner sheet-banner-${msg.tone}`} style={{ marginTop: 8 }}><span>{msg.text}</span></div>}
    </SectionCard>
  );
}
