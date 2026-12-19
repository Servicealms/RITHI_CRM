import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../components/ui/ui';
import { CallRegistrationCard } from './CallRegistrationCard';
import { AuditModeCard } from './AuditModeCard';
import { DataImport } from './DataImport';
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
// somebody came for a long way down. Each is now a tab of its own, as My
// Profile's sections are: a link may name one (#/admin-config?section=pm-calls),
// the one last opened is remembered on this device, and a stored or linked
// value that is not a section is ignored. Still ONE screen and ONE module key
// (mod:/admin-config), so nothing on Roles & Permissions changes -- each card
// keeps its own permission check inside it.
// ===========================================================================

type Section = { key: string; icon: string; label: string; render: () => ReactNode };
const SECTIONS: Section[] = [
  { key: 'data-import', icon: '📥', label: 'Data Import', render: () => <DataImport /> },
  { key: 'call-registration', icon: '☎️', label: 'Call Registration', render: () => <CallRegistrationCard /> },
  { key: 'audit-mode', icon: '🛡️', label: 'Audit Mode', render: () => <AuditModeCard /> },
  { key: 'spare-consumption', icon: '🔧', label: 'Spare Consumption', render: () => <ConsumptionStockRuleCard /> },
  { key: 'pm-calls', icon: '🗓️', label: 'PM Calls', render: () => <PmHideRuleCard /> },
  { key: 'ffr-capa', icon: '📝', label: 'FFR CAPA Wording', render: () => <FfrCapaLabelCard /> },
  { key: 'ffr-pdfs', icon: '📄', label: 'FFR PDFs', render: () => <FfrPdfsCard /> },
  { key: 'product-mirror', icon: '🗄️', label: 'Product Database Mirror', render: () => <ProductMirrorCard /> },
  { key: 'drive-folders', icon: '📁', label: 'Drive Folders', render: () => <DriveShelvesCard /> },
  { key: 'export-templates', icon: '📤', label: 'Export Templates', render: () => <ExportTemplatesCard /> },
  { key: 'report-reader', icon: '🔍', label: 'Report Reader Trial', render: () => <ReportReaderTrialCard /> },
];
/** The sub page keys, in menu order (the in-app guide and the checks read them). */
export const ADMIN_CONFIG_SECTIONS = SECTIONS.map((x) => x.key);
const SECTION_STORE = 'rithi.adminconfig.section';

export function AdminConfig() {
  const [params, setParams] = useSearchParams();
  const [picked, setPicked] = useState<string>(() => {
    const asked = params.get('section');
    if (asked) return asked;
    try { return localStorage.getItem(SECTION_STORE) || SECTIONS[0].key; } catch { return SECTIONS[0].key; }
  });
  useEffect(() => { const asked = params.get('section'); if (asked) setPicked(asked); }, [params]);
  const current = SECTIONS.find((x) => x.key === picked) ?? SECTIONS[0];
  const choose = (k: string) => {
    setPicked(k);
    try { localStorage.setItem(SECTION_STORE, k); } catch { /* storage refused */ }
    // The address names the sub page, so it can be bookmarked or sent.
    setParams((p) => { const n = new URLSearchParams(p); n.set('section', k); return n; }, { replace: true });
  };

  return (
    <div>
      <PageHeader
        title="Admin Config"
        subtitle="One sub page per setting. The SLA targets and the frequent-failure rule are on SLA / Objective Configuration."
        icon="🛠️"
      />

      <div className="dccr-tabs" role="tablist" aria-label="Admin Config">
        {SECTIONS.map((x) => (
          <button key={x.key} role="tab" aria-selected={current.key === x.key}
            className={`dccr-tab${current.key === x.key ? ' is-active' : ''}`} onClick={() => choose(x.key)}>
            <span aria-hidden>{x.icon}</span> {x.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" aria-label={current.label}>
        {current.render()}
      </div>
    </div>
  );
}
