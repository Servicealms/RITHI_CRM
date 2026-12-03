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
// ===========================================================================

export function AdminConfig() {
  return (
    <div>
      <PageHeader
        title="Admin Config"
        subtitle="Bulk data loads, the Call Registration desk, and the two switches with their own permissions (Audit Mode, the Data Import panel). The SLA targets and the frequent-failure rule are on SLA / Objective Configuration."
        icon="🛠️"
      />

      <DataImport />
      <div style={{ height: 16 }} />
      <CallRegistrationCard />
      <div style={{ height: 16 }} />
      <AuditModeCard />
      <div style={{ height: 16 }} />
      <FfrCapaLabelCard />
      <div style={{ height: 16 }} />
      <PmHideRuleCard />
      <div style={{ height: 16 }} />
      <ProductMirrorCard />
      <div style={{ height: 16 }} />
      <DriveShelvesCard />
      <div style={{ height: 16 }} />
      <ExportTemplatesCard />
      <div style={{ height: 16 }} />
      <FfrPdfsCard />
      <div style={{ height: 16 }} />
      <ReportReaderTrialCard />
    </div>
  );
}
