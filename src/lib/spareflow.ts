// ---------------------------------------------------------------------------
// Spare approval workflow state machine.
//   RM → Commercial → NSM → Stores (dispatch / DC) → Received (engineer ack).
//
// The state belongs to ONE SPARE, not to the request: the RM approves or
// rejects each part separately, so a request for five parts can go forward
// with three. The later stages read the same per-line state, which is what
// lets them be actioned either spare by spare or for a whole OR at once.
// `stage` and `status` are computed by the database from these columns
// (0016_spare_line_approvals.sql), so the patches below never set them.
// RM approval: RM / RGM / Hotline / Spare Coordinator (spare.approve_rm).
// Commercial & NSM only need a manual approval when the item is AMC or OGP;
// otherwise they auto-approve. Stores Incharge dispatches and records a DC;
// the requesting engineer then acknowledges receipt, which closes the request.
// ---------------------------------------------------------------------------

export type Decision = 'approve' | 'reject';
export type Stage = 'RM Approval' | 'Commercial' | 'NSM' | 'Stores' | 'Dispatched' | 'Received' | 'Dropped' | 'Rejected';

export interface SpareReq {
  uid?: unknown; item_status?: unknown; req_type?: unknown;
  rm_approval?: unknown; commercial_approval?: unknown; nsm_approval?: unknown; stores_status?: unknown;
  received_at?: unknown;
  [k: string]: unknown;
}

const s = (v: unknown) => String(v ?? '').trim();

// ---------------------------------------------------------------------------
// THE TWO MIDDLE STAGES NO LONGER SHARE A RULE.
//
// The user, 2026-09-16: "For Handstock request - NSM has to approve the
// request." Until then ONE rule decided both — AMC or OGP — and a HandStock
// request has no machine, so no item status, so the rule was false and the
// RM's approval stamped BOTH stages 'Auto-Approved' and sent the line straight
// to Stores. Replenishment left the building on one signature.
//
//   needsCommercial   AMC or OGP                  (unchanged)
//   needsNsm          AMC or OGP, OR HandStock
//
// Mirrored in SQL by `spare_needs_commercial` / `spare_needs_nsm` (0210), which
// is what the GUARDS test — this copy decides what the app offers and what it
// writes; the database decides what it will accept.
// ---------------------------------------------------------------------------

/** HandStock, however it was spelled. The app writes 'HandStock'; the sheet era
 *  wrote 'Hand Stock' and 'HANDSTOCK', and an import is not going to be
 *  retyped. Same argument as `coverCode()`, and the SQL squashes identically. */
export const isHandStock = (reqType: unknown): boolean =>
  s(reqType).toLowerCase().replace(/[^a-z]/g, '') === 'handstock';

export const needsCommercial = (itemStatus: unknown): boolean => /^(amc|ogp)$/i.test(s(itemStatus));

export const needsNsm = (itemStatus: unknown, reqType: unknown): boolean =>
  needsCommercial(itemStatus) || isHandStock(reqType);

/** @deprecated Ask `needsCommercial` or `needsNsm` — they are different
 *  questions now. Kept because the screens use it for one thing it is still
 *  right about: whether the two middle stages will be skipped ENTIRELY, which
 *  is only true for a Call-Based line that is neither AMC nor OGP. */
export const needsReview = (itemStatus: unknown): boolean => needsCommercial(itemStatus);
// WHOLE WORD, NOT SUBSTRING (finding 20, 0256). The old test asked whether the
// value CONTAINED "approv", and every way of saying no or not-yet contains the
// word approval: "Not Approved", "Approval Pending", "Disapproved" all read as
// approved and the line reached Stores. Only the two words that mean yes pass;
// anything else waits at that stage for the approver. The SQL copy is
// `spare_line_stage` (0256) and `check:ui` holds the two patterns together.
// "CLEARED FOR STORES PROCESSING" IS A YES TOO (the user, 2026-09-30, after
// 0256 went live; SQL 0270) — the whole phrase, so "Not cleared for stores
// processing" still waits.
export const APPROVED_RE = /^\s*((auto[\s-]*)?approved|cleared\s+for\s+stores\s+processing)\s*$/i;
const isApproved = (v: unknown) => APPROVED_RE.test(s(v)); // Approved, Auto-Approved, Cleared for Stores Processing

/** The standard approval words, however a spreadsheet spelled them; anything else
 *  is returned exactly as written. For the Spare Request Lines upload: a
 *  recognised word is tidied, an unrecognised one is KEPT — it holds the line
 *  at that approver, which is the user's decision (2026-09-30) — never guessed
 *  into Approved or Rejected. */
export function approvalWord(v: string): string {
  const t = v.trim();
  if (!APPROVED_RE.test(t)) {
    if (/^rejected$/i.test(t)) return 'Rejected';
    if (/^pending$/i.test(t)) return 'Pending';
    return v;
  }
  // "Cleared for Stores Processing" counts as a yes but is KEPT as written,
  // as 0270 keeps it in the database: it is the approver's own record.
  if (/^cleared/i.test(t)) return v;
  return /^auto/i.test(t) ? 'Auto-Approved' : 'Approved';
}

export function deriveStage(r: SpareReq): Stage {
  if ([r.rm_approval, r.commercial_approval, r.nsm_approval].some((v) => /reject/i.test(s(v)))) return 'Rejected';
  if (s(r.received_at)) return 'Received';
  // Stores dropped the part rather than sending it — closed, but not a
  // rejection: an approver refuses a request, Stores drops an approved part.
  if (/drop/i.test(s(r.stores_status))) return 'Dropped';
  if (/dispatch/i.test(s(r.stores_status))) return 'Dispatched';
  if (!isApproved(r.rm_approval)) return 'RM Approval';
  // FOLLOWS THE RECORD, not the cover. Whether a stage was REQUIRED is settled
  // once, at RM approval, by whether 'Auto-Approved' is written into it — which
  // is the same thing `spare_line_stage` does in SQL since 0210, and the reason
  // that function keeps its six arguments while seven migrations call it.
  if (!isApproved(r.commercial_approval)) return 'Commercial';
  if (!isApproved(r.nsm_approval)) return 'NSM';
  return 'Stores';
}

// The RM decides each spare on its own — never in bulk over a whole OR. Every
// later stage may be actioned either way.
export const canBulkApprove = (stage: Stage): boolean =>
  stage === 'Commercial' || stage === 'NSM' || stage === 'Stores' || stage === 'Dispatched';

// Stage order for filter chips / KPI tiles (terminal stages last).
export const STAGES: Stage[] = ['RM Approval', 'Commercial', 'NSM', 'Stores', 'Dispatched', 'Received', 'Dropped', 'Rejected'];

export function stageTone(stage: Stage): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (stage === 'Rejected') return 'danger';
  if (stage === 'Dropped') return 'warning';
  if (stage === 'Received') return 'success';
  if (stage === 'Dispatched') return 'info';
  if (stage === 'Stores') return 'warning';
  return 'neutral';
}

// The RBAC action needed to act on the current stage (null if terminal).
export function stageAction(stage: Stage): string | null {
  switch (stage) {
    case 'RM Approval': return 'spare.approve_rm';
    case 'Commercial': return 'spare.approve_commercial';
    case 'NSM': return 'spare.approve_nsm';
    case 'Stores': return 'spare.dispatch';
    case 'Dispatched': return 'spare.receive';
    default: return null;
  }
}

// PARTIAL DISPATCH: units delivered on a stock out but not yet acknowledged by
// the engineer. Receipt follows the stock, so a line can have something to
// acknowledge while it is still at Stores waiting for its balance.
const num = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
export const awaitingReceipt = (r: SpareReq): number =>
  Math.max(num((r as Record<string, unknown>).dispatched_qty) - num((r as Record<string, unknown>).received_qty), 0);

// True when the signed-in user can move this request forward right now.
//
// Two restrictions beyond the permission itself:
//   • the engineer acknowledgement is the raiser's own, so an approver's queue
//     doesn't fill with other people's receipts;
//   • RM approval follows the reporting tree — a manager approves the spares of
//     the engineers who report to them, and never their own request, which
//     goes to THEIR manager (`mayRmApprove`, mirroring spare_rm_may_approve()
//     in 0033_rm_approves_own_team.sql). Omitted, it does not restrict, so
//     callers that have no reporting scope to hand behave as before.
export function actionable(
  r: SpareReq,
  can: (action: string) => boolean,
  email = '',
  mayRmApprove?: (engineer: unknown) => boolean,
): boolean {
  const stage = deriveStage(r);
  // Anything delivered and not yet acknowledged is the engineer's to confirm —
  // even at Stores, where a part-sent line waits for the rest.
  if (awaitingReceipt(r) > 0 && can('spare.receive') && isOwnRequest(r, email)) return true;
  const action = stageAction(stage);
  if (!action || !can(action)) return false;
  if (stage === 'Dispatched') return isOwnRequest(r, email);
  if (stage === 'RM Approval' && mayRmApprove) return mayRmApprove(r.engineer ?? r.req_engineer);
  return true;
}

export const isOwnRequest = (r: SpareReq, email: string): boolean =>
  !!email && s(r.engineer_email).toLowerCase() === email.trim().toLowerCase();

// Field patch for an approve/reject decision at the request's current stage.
export function buildPatch(r: SpareReq, decision: Decision, actor: string, reason = ''): Record<string, unknown> {
  const now = new Date().toISOString();
  const stage = deriveStage(r);
  const patch: Record<string, unknown> = {};
  if (decision === 'reject') {
    if (stage === 'RM Approval') Object.assign(patch, { rm_approval: 'Rejected', rm_by: actor, rm_at: now });
    else if (stage === 'Commercial') Object.assign(patch, { commercial_approval: 'Rejected', commercial_by: actor, commercial_at: now });
    else if (stage === 'NSM') Object.assign(patch, { nsm_approval: 'Rejected', nsm_by: actor, nsm_at: now });
    Object.assign(patch, { rejected_stage: stage, reject_reason: reason });
    return patch;
  }
  if (stage === 'RM Approval') {
    Object.assign(patch, { rm_approval: 'Approved', rm_by: actor, rm_at: now });
    // EACH STAGE ASKED SEPARATELY. A HandStock line is waved through Commercial
    // and STOPS AT NSM; an AMC or OGP line stops at both; everything else goes
    // to Stores. No `_by`/`_at` is written with an auto-approval — nobody
    // decided it, and inventing an approver on a quality record is worse than
    // an outcome with no name against it.
    if (!needsCommercial(r.item_status)) patch.commercial_approval = 'Auto-Approved';
    if (!needsNsm(r.item_status, r.req_type)) patch.nsm_approval = 'Auto-Approved';
  } else if (stage === 'Commercial') {
    Object.assign(patch, { commercial_approval: 'Approved', commercial_by: actor, commercial_at: now });
  } else if (stage === 'NSM') {
    Object.assign(patch, { nsm_approval: 'Approved', nsm_by: actor, nsm_at: now });
  }
  return patch;
}

// Stores dispatch has no patch builder on purpose. A stock out is a BATCH —
// many spares, one engineer, one DC — and its numbers are generated by
// Postgres (dispatch_spare_lines(), 0027_spare_dispatch.sql), so there is one
// way to book stock out and no way to type a DC number by hand. See
// src/lib/sparedispatch.ts and the Pending Dispatch screen.

// Engineer acknowledgement — the parts reached the field; the request closes.
export function receivePatch(actor: string, remarks = ''): Record<string, unknown> {
  const now = new Date().toISOString();
  return { received_by: actor, received_at: now, receipt_remarks: remarks };
}

// Stores drops an approved part instead of sending it (short supply, no longer
// needed, superseded). Terminal, distinct from a rejection. Needs the reason.
export function dropPatch(actor: string, reason = ''): Record<string, unknown> {
  const now = new Date().toISOString();
  return { stores_status: 'Dropped', dispatch_remarks: reason, dispatched_by: actor, dispatched_at: now };
}

// ---------------------------------------------------------------------------
// Audit trail for the detail drawer: one entry per stage that has happened.
// ---------------------------------------------------------------------------
export interface TrailEntry { stage: string; outcome: string; by: string; at: string; note?: string }

export function trail(r: SpareReq): TrailEntry[] {
  const out: TrailEntry[] = [];
  const push = (stage: string, outcome: unknown, by: unknown, at: unknown, note?: string) => {
    if (!s(outcome)) return;
    out.push({ stage, outcome: s(outcome), by: s(by), at: s(at), note });
  };
  // THE DAY THE SPARE WAS ASKED FOR, not the day the row reached the database.
  // `created_at` defaults to now(), and the importer only fills it when the
  // export carried a "Raised on" column — so for every request loaded without
  // one it is the moment of the UPLOAD. Saying "Raised … 03-Sep-2026" about a
  // request whose OR Req Date is 16-Mar-2026 is simply wrong, and it is wrong
  // in the audit trail, which is the one place that must not be.
  push('Raised', r.req_type ?? 'Request', r.req_engineer ?? r.engineer,
       r.or_req_date ?? r.requested_at ?? r.created_at, s(r.remarks) || undefined);
  const rejectNote = (stage: string) => (s(r.rejected_stage) === stage ? s(r.reject_reason) || undefined : undefined);
  if (s(r.rm_approval) && !/^pending$/i.test(s(r.rm_approval)))
    push('RM Approval', r.rm_approval, r.rm_by, r.rm_at, rejectNote('RM Approval'));
  if (s(r.commercial_approval) && !/^pending$/i.test(s(r.commercial_approval)))
    push('Commercial', r.commercial_approval, r.commercial_by, r.commercial_at, rejectNote('Commercial'));
  if (s(r.nsm_approval) && !/^pending$/i.test(s(r.nsm_approval)))
    push('NSM', r.nsm_approval, r.nsm_by, r.nsm_at, rejectNote('NSM'));
  if (/dispatch/i.test(s(r.stores_status)))
    push('Stores', `Dispatched${s(r.dc_number) ? ` · DC ${s(r.dc_number)}` : ''}`, r.dispatched_by, r.dispatched_at,
      [s(r.courier) && `Courier: ${s(r.courier)}`, s(r.dispatch_remarks)].filter(Boolean).join(' · ') || undefined);
  if (s(r.received_at)) push('Received', 'Acknowledged', r.received_by, r.received_at, s(r.receipt_remarks) || undefined);
  return out;
}

// NEW OR REFURBISHED, as Stores actually sent it (2026-12-23: "add a column
// to the request and say - a refurbished item or a New item was sent against
// this request"). Read from the line's stock outs, never stored on the request
// line: a partial dispatch can send some new and some refurbished, and the
// stock outs are the record of what went. `sent_part` is the code(s) sent.
export function sentAs(sent: { qty?: unknown; part?: unknown; refurbished?: unknown }[]): { sent_as: string; sent_part: string } {
  const live = sent.filter((d) => Number(d.qty) > 0);
  if (!live.length) return { sent_as: '', sent_part: '' };
  const qty = (f: (d: typeof live[number]) => boolean) => live.filter(f).reduce((t, d) => t + Number(d.qty), 0);
  const refurb = qty((d) => d.refurbished === true), fresh = qty((d) => d.refurbished !== true);
  const sentAsText = refurb && fresh ? `New ${fresh} + Refurbished ${refurb}` : refurb ? 'Refurbished' : 'New';
  const codes = [...new Set(live.map((d) => String(d.part ?? '').split('|')[0].trim()).filter(Boolean))];
  return { sent_as: sentAsText, sent_part: codes.join(', ') };
}
