import { useEffect, useState } from 'react';
import { SectionCard } from '../components/ui/ui';
import { useAuth } from '../lib/auth';
import { logAudit } from '../lib/audit';
import { supabaseConfigured, getConsumptionBeyondHandstock, setConsumptionBeyondHandstock } from '../lib/supabase';

// ===========================================================================
// ADMIN CONFIG -> SPARE CONSUMPTION: MAY A VISIT BOOK A SPARE BEYOND THE
// ENGINEER'S HAND STOCK? (0551, the user, 2026-12-19: "I want a Admin Config to
// Enable / Disable this. If Enabled - Engineers can add Spares even if they
// dont have it in Handstock, if Disabled then it is restricted to what is
// present in their Handstock with Qty.")
//
// Ticked (the default, and 0401's behaviour): the line is booked, the stock
// goes below zero and the Spare Coordinator is told. Unticked: Call Reporting
// lists only the parts in hand, never more than the quantity held, and the
// database refuses the rest. A reconciliation and a labour charge are not
// affected (0551's header says why).
// ===========================================================================
export function ConsumptionStockRuleCard() {
  const { can } = useAuth();
  const may = can('config.manage');
  const [allow, setAllow] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);

  useEffect(() => {
    if (!supabaseConfigured()) { setMsg({ tone: 'info', text: 'Connect the database to use this.' }); return; }
    getConsumptionBeyondHandstock().then(setAllow)
      .catch((e: unknown) => setMsg({ tone: 'error', text: `Could not read the setting: ${e instanceof Error ? e.message : String(e)}` }));
  }, []);

  const flip = async (next: boolean) => {
    setBusy(true); setMsg(null);
    const res = await setConsumptionBeyondHandstock(next);
    setBusy(false);
    logAudit({ action: 'config.consumption_beyond_handstock', target: next ? 'on' : 'off', status: res.ok ? 'ok' : 'error', error: res.error });
    if (!res.ok) { setMsg({ tone: 'error', text: res.error ?? 'Not saved.' }); return; }
    setAllow(next);
    setMsg({ tone: 'ok', text: next
      ? 'On. Engineers can book a spare they do not hold; the hand stock goes below zero and the Spare Coordinator is notified.'
      : 'Off. Engineers can book only the spares in their hand stock, up to the quantity held.' });
  };

  return (
    <SectionCard title="Spare consumption — booking beyond the hand stock">
      <p className="muted" style={{ marginTop: 0 }}>
        When a visit is reported, the engineer picks the spares used from their <b>hand stock</b>. Ticked, a spare
        they do not hold, or more than they hold, can still be booked: the hand stock goes below zero and the Spare
        Coordinator is notified to correct it. Unticked, the visit is limited to the spares in hand and the quantity
        held. Reconciliations booked by the Spare Coordinator and labour charges are not affected.
      </p>
      <label className="row" style={{ gap: 8, alignItems: 'center' }}>
        <input type="checkbox" checked={allow === true} disabled={!may || busy || allow === null}
          onChange={(e) => void flip(e.target.checked)} />
        <span>Allow engineers to book spares that are not in their hand stock</span>
      </label>
      {!may && <p className="muted" style={{ fontSize: 12 }}>Changing this needs the Admin config permission.</p>}
      {msg && <div className={`sheet-banner sheet-banner-${msg.tone}`} style={{ marginTop: 8 }}><span>{msg.text}</span></div>}
    </SectionCard>
  );
}
