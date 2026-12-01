import { useEffect, useMemo, useState } from 'react';
import { SectionCard } from '../components/ui/ui';
import { useAuth } from '../lib/auth';
import { logAudit } from '../lib/audit';
import { ACTIONS, PERM_TREE } from '../lib/rbac';
import { hiddenKeys, hiddenPaths, isAuditOwner } from '../lib/auditHidden';
import { publishAuditHidden, useAuditMode } from '../lib/auditMode';
import { setAuditHidden, supabaseConfigured } from '../lib/supabase';

// ===========================================================================
// ROLES & PERMISSIONS -> WHAT AUDIT MODE HIDES (0515, the user, 2026-12-01:
// "Make changes to Roles and Permissions - To enable or Disable views and
// Actions in Audit Mode"; asked, only they may change it).
//
// Every page of the permission matrix, with its actions: a tick hides the page
// (and everything under its route) or the action while Audit Mode is on. It
// starts from the built-in list (auditHidden.ts); Save stores the whole list
// (set_audit_hidden, owner only) and every open screen follows at once.
//
// A VIEW DECISION ONLY: no role gains or loses a permission, and the database
// gates that refuse a few actions in Audit Mode are not loosened by unticking.
// ===========================================================================

const labelOf = new Map(ACTIONS.map((a) => [a.key, a.label]));

export function AuditHiddenEditor() {
  const { user } = useAuth();
  const owner = isAuditOwner(user?.email);
  // NOT SHOWN WHILE AUDIT MODE IS ON (the user, 2026-12-01: "Hidden in audit
  // mode is still present, it gives us away"). Edit it with the mode off.
  const auditOn = useAuditMode().on;
  const [paths, setPaths] = useState<Set<string>>(() => new Set(hiddenPaths()));
  const [keys, setKeys] = useState<Set<string>>(() => new Set(hiddenKeys()));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [q, setQ] = useState('');

  // Re-seed from the live list whenever the panel is opened.
  useEffect(() => { if (open) { setPaths(new Set(hiddenPaths())); setKeys(new Set(hiddenKeys())); } }, [open]);

  const flip = (set: Set<string>, k: string, setter: (s: Set<string>) => void) => {
    const n = new Set(set); if (n.has(k)) n.delete(k); else n.add(k); setter(n);
  };
  const query = q.trim().toLowerCase();
  const tree = useMemo(() => PERM_TREE.map((h) => ({
    ...h,
    pages: h.pages.filter((p) => !query || p.label.toLowerCase().includes(query) || p.path.toLowerCase().includes(query)
      || p.actions.some((a) => (labelOf.get(a) ?? a).toLowerCase().includes(query))),
  })).filter((h) => h.pages.length), [query]);

  const save = async () => {
    if (!supabaseConfigured()) return;
    setBusy(true); setMsg(null);
    const ps = [...paths].sort(); const ks = [...keys].sort();
    const r = await setAuditHidden(ps, ks);
    setBusy(false);
    logAudit({ action: 'audit.hidden_set', status: r.ok ? 'ok' : 'error', error: r.error, meta: { pages: ps.length, actions: ks.length } });
    if (!r.ok) { setMsg({ tone: 'error', text: r.error ?? 'Not saved.' }); return; }
    publishAuditHidden({ paths: ps, keys: ks });
    setMsg({ tone: 'ok', text: `Saved — ${ps.length} page${ps.length === 1 ? '' : 's'} and ${ks.length} action${ks.length === 1 ? '' : 's'} hidden while Audit Mode is on.` });
  };

  if (!owner || auditOn) return null;
  return (
    <SectionCard title="Hidden in Audit Mode">
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
        Tick a page or an action to hide it from everyone while Audit Mode is on — the menu, search, the page itself and its
        buttons. Nobody’s permissions change, and everything shows again when Audit Mode is switched off. Only you can change this list.
      </p>
      {!open ? (
        <button className="btn btn-sm" onClick={() => setOpen(true)}>
          Choose what Audit Mode hides ({hiddenPaths().length} pages, {hiddenKeys().length} actions)
        </button>
      ) : (
        <>
          <div className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
            <input className="input" style={{ maxWidth: 300 }} placeholder="🔎 Find a page or action" value={q} onChange={(e) => setQ(e.target.value)} />
            <span className="muted" style={{ fontSize: 12 }}>{paths.size} pages · {keys.size} actions ticked</span>
          </div>
          <div style={{ maxHeight: '60vh', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '6px 10px' }}>
            {tree.map((h) => (
              <div key={h.title} style={{ marginBottom: 8 }}>
                <div style={{ fontWeight: 650, fontSize: 12, textTransform: 'uppercase', color: 'var(--text-muted)', margin: '6px 0 4px' }}>{h.title}</div>
                {h.pages.map((p) => {
                  const pageHidden = paths.has(p.path);
                  return (
                    <div key={p.path} style={{ marginLeft: 6, marginBottom: 4 }}>
                      <label className="row" style={{ gap: 8, alignItems: 'center', cursor: 'pointer' }}>
                        <input type="checkbox" checked={pageHidden} onChange={() => flip(paths, p.path, setPaths)} />
                        <b>{p.label}</b> <span className="muted" style={{ fontSize: 12 }}>{p.path}</span>
                        {pageHidden && <span className="badge badge-warning">hidden</span>}
                      </label>
                      {p.actions.length > 0 && (
                        <div className="row" style={{ gap: 4, flexWrap: 'wrap', marginLeft: 24, marginTop: 2 }}>
                          {p.actions.map((a) => (
                            <label key={a} className={`chip ${keys.has(a) ? 'chip-on' : ''}`} style={{ cursor: pageHidden ? 'default' : 'pointer', opacity: pageHidden ? 0.5 : 1 }}
                              title={pageHidden ? 'The whole page is hidden' : a}>
                              <input type="checkbox" style={{ marginRight: 4 }} checked={keys.has(a)} disabled={pageHidden}
                                onChange={() => flip(keys, a, setKeys)} />
                              {labelOf.get(a) ?? a}
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="row" style={{ gap: 8, marginTop: 8 }}>
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setOpen(false)}>Close</button>
          </div>
        </>
      )}
      {msg && <div className={`sheet-banner sheet-banner-${msg.tone}`} style={{ marginTop: 8 }}><span>{msg.text}</span></div>}
    </SectionCard>
  );
}
