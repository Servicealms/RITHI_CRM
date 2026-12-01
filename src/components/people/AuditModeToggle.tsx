import { useState } from 'react';
import { SectionCard } from '../ui/ui';
import { useAuth } from '../../lib/auth';
import { useAuditMode, publishAuditMode } from '../../lib/auditMode';
import { isAuditOwner } from '../../lib/auditHidden';
import { setAuditMode, supabaseConfigured } from '../../lib/supabase';
import { logAudit } from '../../lib/audit';

// ===========================================================================
// MY PROFILE -> ACCOUNT: THE AUDIT MODE SWITCH, FOR ITS OWNER ONLY (the user,
// 2026-12-01: "I would like a Toggle button in my profile alone for enabling
// and disabling audit mode" -- after Admin Config was out of reach with the
// mode on). Shown to nobody else, in or out of Audit Mode, so it gives nothing
// away. The database still decides (set_audit_mode, 0515: only the owner
// switches it off) and still keeps every change with its reason.
// ===========================================================================

export function AuditModeToggle() {
  const { realUser } = useAuth();
  const audit = useAuditMode();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  if (!isAuditOwner(realUser?.email) || !supabaseConfigured()) return null;
  const on = audit.on && audit.known;

  const flip = async () => {
    const next = !on;
    const why = reason.trim() || (next ? 'Audit started' : 'Audit finished');
    setBusy(true); setMsg(null);
    const r = await setAuditMode(next, why);
    setBusy(false);
    logAudit({ action: next ? 'audit.mode_on' : 'audit.mode_off', status: r.ok ? 'ok' : 'error', error: r.error, meta: { from: 'profile' } });
    if (!r.ok) { setMsg({ tone: 'error', text: r.error ?? 'Not changed.' }); return; }
    setReason('');
    publishAuditMode(next);
    setMsg({ tone: 'ok', text: next ? 'Audit Mode is ON.' : 'Audit Mode is OFF.' });
  };

  return (
    <SectionCard title="Audit Mode">
      <div className="row" style={{ gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" role="switch" aria-checked={on} disabled={busy || !audit.known} onClick={() => void flip()}
          style={{
            width: 52, height: 28, borderRadius: 14, border: 'none', cursor: 'pointer', position: 'relative',
            background: on ? '#c62828' : 'var(--border-strong, #999)', transition: 'background .15s',
          }}
          title={on ? 'Switch Audit Mode off' : 'Switch Audit Mode on'}>
          <span style={{
            position: 'absolute', top: 3, left: on ? 27 : 3, width: 22, height: 22, borderRadius: '50%',
            background: '#fff', transition: 'left .15s', boxShadow: 'var(--shadow-sm)',
          }} />
        </button>
        <b>{!audit.known ? '…' : on ? 'ON' : 'OFF'}</b>
        <input className="input" style={{ minWidth: 240, flex: 1, maxWidth: 420 }}
          placeholder={on ? 'Reason for switching off (optional)' : 'Reason for switching on (optional), e.g. CDSCO audit'}
          value={reason} onChange={(e) => setReason(e.target.value)} disabled={busy} />
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Only you see this switch. Every change is kept with its reason.</div>
      {msg && <div className={`sheet-banner sheet-banner-${msg.tone}`} style={{ marginTop: 8 }}><span>{msg.text}</span></div>}
    </SectionCard>
  );
}
