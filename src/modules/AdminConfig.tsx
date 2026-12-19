import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../components/ui/ui';
import { CallRegistrationCard } from './CallRegistrationCard';
import { AuditModeCard } from './AuditModeCard';
import { ReportReaderTrialCard } from './ReportReaderTrialCard';
import { FfrCapaLabelCard } from './FfrCapaLabelCard';
import { PmHideRuleCard } from './PmHideRuleCard';
import { ProductMirrorCard } from './ProductMirrorCard';
import { DriveShelvesCard } from './DriveShelvesCard';
import { ExportTemplatesCard } from './ExportTemplatesCard';
import { FfrPdfsCard } from './FfrPdfsCard';
import { ConsumptionStockRuleCard } from './ConsumptionStockRuleCard';
import './dccr.css';

// ===========================================================================
// ADMIN CONFIG — what the app itself is configured with.
//
// This screen used to carry the CallReg SHEET LINKS and the MASTER VALUE LIST
// sources: which Google Sheet, tab and column each dropdown read from. Both are
// gone. The data lives in Supabase now, and every value list is maintained on
// its own screen under Master — so those panels pointed at sheets nothing reads
// any more, which is worse than absent: a stale setting invites someone to
// "fix" a dropdown by editing a link that has no effect.
//
// The sheet URL the bridge still uses (Drive uploads, and reads when Supabase
// is not connected) is in Settings, where the connection itself is set.
//
// THE SLA TARGETS MOVED to Admin -> SLA / Objective Configuration (the user,
// 2026-10-04), beside the Product Failure rule, the other target the service
// is measured against. THE FREQUENT-FAILURE RULE followed them there the same
// day ("Move Frequent Failure -- the rule Review 2 applies also to this Page").
//
// ONE SUB PAGE PER SECTION (the user, 2026-12-19: "Clean up Admin Config, Make
// all sections as Sub Pages"). Eleven cards stacked down one scroll put the one
// somebody came for a long way down. Each is now a page of its own, listed
// down the left: a link may name one (#/admin-config?section=pm-calls),
// the one last opened is remembered on this device, and a stored or linked
// value that is not a section is ignored. Still ONE screen and ONE module key
// (mod:/admin-config), so nothing on Roles & Permissions changes -- each card
// keeps its own permission check inside it.
// ===========================================================================

// DATA IMPORT IS RETIRED, AND TWO PAIRS SHARE A PAGE (the user, 2026-12-19:
// "Retire the Following Page 1. Data Import. Merge these Under Respective tabs,
// But add a Small Section list in the Left for ease of Access 1. PM Calls ->
// Audit Mode 2. FFR CAPA Wording, FFR PDFs -> FFR"). What only Data Import did
// moved to Bulk Uploads: the User Master register, and "Normalise cover" after
// the four sale / contract exports. The pages are listed down the LEFT, and a
// page holding more than one card lists its cards under it -- a click scrolls
// to that card. A link or stored choice naming a page that was merged away
// (pm-calls, ffr-capa, ffr-pdfs) opens the page that holds it, at that card.
type Part = { key: string; label: string; render: () => ReactNode };
type Section = { key: string; icon: string; label: string; parts: Part[] };
const one = (key: string, render: () => ReactNode, label = ''): Part[] => [{ key, label, render }];
const SECTIONS: Section[] = [
  { key: 'call-registration', icon: '☎️', label: 'Call Registration', parts: one('call-registration', () => <CallRegistrationCard />) },
  { key: 'audit-mode', icon: '🛡️', label: 'Audit Mode', parts: [
    { key: 'audit-mode', label: 'Audit Mode', render: () => <AuditModeCard /> },
    { key: 'pm-calls', label: 'PM Calls', render: () => <PmHideRuleCard /> },
  ] },
  { key: 'spare-consumption', icon: '🔧', label: 'Spare Consumption', parts: one('spare-consumption', () => <ConsumptionStockRuleCard />) },
  { key: 'ffr', icon: '📝', label: 'FFR', parts: [
    { key: 'ffr-capa', label: 'FFR CAPA Wording', render: () => <FfrCapaLabelCard /> },
    { key: 'ffr-pdfs', label: 'FFR PDFs', render: () => <FfrPdfsCard /> },
  ] },
  { key: 'product-mirror', icon: '🗄️', label: 'Product Database Mirror', parts: one('product-mirror', () => <ProductMirrorCard />) },
  { key: 'drive-folders', icon: '📁', label: 'Drive Folders', parts: one('drive-folders', () => <DriveShelvesCard />) },
  { key: 'export-templates', icon: '📤', label: 'Export Templates', parts: one('export-templates', () => <ExportTemplatesCard />) },
  { key: 'report-reader', icon: '🔍', label: 'Report Reader Trial', parts: one('report-reader', () => <ReportReaderTrialCard />) },
];
/** The sub page keys, in menu order (the in-app guide and the checks read them). */
export const ADMIN_CONFIG_SECTIONS = SECTIONS.map((x) => x.key);
/** The page that holds a key -- a page's own, or a card merged into it. */
const pageOf = (k: string | null): { section: Section; part?: string } | null => {
  if (!k) return null;
  for (const x of SECTIONS) {
    if (x.key === k) return { section: x };
    if (x.parts.some((p) => p.key === k)) return { section: x, part: k };
  }
  return null;
};
const SECTION_STORE = 'rithi.adminconfig.section';

export function AdminConfig() {
  const [params, setParams] = useSearchParams();
  const [picked, setPicked] = useState<string>(() => {
    const asked = params.get('section');
    if (asked) return asked;
    try { return localStorage.getItem(SECTION_STORE) || SECTIONS[0].key; } catch { return SECTIONS[0].key; }
  });
  useEffect(() => { const asked = params.get('section'); if (asked) setPicked(asked); }, [params]);
  const found = pageOf(picked);
  const current = found?.section ?? SECTIONS[0];
  const jumpTo = found?.part && found.part !== current.parts[0].key ? found.part : '';
  // A link to a merged card opens its page AT that card.
  useEffect(() => {
    if (!jumpTo) return;
    const t = setTimeout(() => document.getElementById(`admin-part-${jumpTo}`)?.scrollIntoView({ block: 'start' }), 50);
    return () => clearTimeout(t);
  }, [jumpTo]);
  const choose = (k: string) => {
    setPicked(k);
    try { localStorage.setItem(SECTION_STORE, k); } catch { /* storage refused */ }
    // The address names the sub page, so it can be bookmarked or sent.
    setParams((p) => { const n = new URLSearchParams(p); n.set('section', k); return n; }, { replace: true });
  };
  const goPart = (section: Section, part: string) => {
    if (current.key !== section.key) choose(part);
    else document.getElementById(`admin-part-${part}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div>
      <PageHeader
        title="Admin Config"
        subtitle="One sub page per setting. Loading files is on Bulk Uploads; the SLA targets and the frequent-failure rule are on SLA / Objective Configuration."
        icon="🛠️"
      />

      <div className="admin-config-layout">
        <nav className="admin-config-nav" aria-label="Admin Config sections">
          {SECTIONS.map((x) => (
            <div key={x.key}>
              <button type="button" aria-current={current.key === x.key ? 'page' : undefined}
                className={`admin-config-nav-item${current.key === x.key ? ' is-active' : ''}`} onClick={() => choose(x.key)}>
                <span aria-hidden>{x.icon}</span> {x.label}
              </button>
              {x.parts.length > 1 && x.parts.map((p) => (
                <button key={p.key} type="button" className="admin-config-nav-part" onClick={() => goPart(x, p.key)}>
                  {p.label}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="admin-config-body" aria-label={current.label}>
          {current.parts.map((p) => (
            <div key={p.key} id={`admin-part-${p.key}`} className="admin-config-part">
              {p.render()}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
