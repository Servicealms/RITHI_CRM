// ===========================================================================
// The two cover registers, as the UI sees them.
//
// Each is a HEADER (the deal) with ITEMS under it (one machine each):
//
//   Sale Entry     SA…  →  sale_items       (Warranty Sale Details)
//   Contract Entry MC…  →  contract_items   (Contract Details)
//
// A field that belongs to the deal lives on the header. The same field on an
// item is an OVERRIDE: null means "follow the header", so editing the header
// moves every machine under it (0036_sales_contracts.sql). The screen shows an
// inheriting field as the header's value greyed out, and pins it the moment
// someone types into it.
// ===========================================================================
import { getSupabase, addCall } from './supabase';
import { dayAfter, addPeriod, todayLocal } from './dates';
import { allRows } from './paging';
import { PARTY_TYPES, PARTY_PROFILES } from './partyRules';
import { nextInSeries, itemTaxAmount, totalAfterTax, periodToMonths, periodYears,
         inheritAllPatch, isPinnedValue, installCallFromSale, machinesNeedingInstallCall,
         coverStatus, contractPmVisits, periodEnd, withAnotherCustomer, TRANSFERRED_AWAY,
         isDealerType, DEALER_NO_INSTALL,
         type SaleForCall, type SaleItemForCall } from './coverspec';

export type CoverKind = 'sale' | 'contract';

export interface CoverField {
  name: string;
  label: string;
  type?: 'text' | 'date' | 'number' | 'select' | 'textarea' | 'bool';
  options?: string[];
  /** Options this form loads at run time rather than declaring here.
   *  `sellable-name` / `sellable-code` are the Product Master's ACTIVE lines —
   *  the user's rule (2026-09-14): an inactive line takes no NEW SALE ENTRY.
   *  Only the SALE carries these; a contract may name a retired line, because
   *  the machine it covers was sold when the line was current. */
  /**  `party` is the PARTY MASTER, searched on the server rather than
   *  downloaded: 5,873 customers is a few hundred KB before the field would
   *  work at all, and the same box on the call registers already searches.
   *  `product-party` is the PRODUCT DATABASE's customers -- whoever owns a
   *  machine on record (the user, 2026-10-02, for the Contract Register: a
   *  contract covers machines already installed, so its party is one that
   *  owns them). Picked from the list, never typed. */
  optionsFrom?: 'sellable-name' | 'sellable-code' | 'party' | 'product-party' | 'dealer'
    /** `active-user` is the USER MASTER's active people (validity true), the
     *  only names a Service Engineer may be (the user, 2026-10-05). */
    | 'active-user';
  section: string;
  /** THE FORM DOES NOT ASK FOR THIS ONE — it is worked out, or it is stamped.
   *  Shown, and not typeable: a box somebody can type into is a box whose value
   *  they expect to keep, and the next keystroke elsewhere would overwrite it.
   *  `why` says what decides it, beside the field. */
  derived?: string;
  /** On an item: this field inherits from the header unless it is pinned. */
  inherits?: boolean;
  /** THE FORM REFUSES TO SAVE THE ENTRY WITHOUT IT. Checked by
   *  `missingRequired()` before the write, so the refusal names every blank
   *  field at once. Deliberately not a database rule: the registers are also
   *  loaded from the superseded system's exports, where these columns are
   *  often blank, and a NOT NULL would refuse that history. */
  required?: boolean;
  /** NOT SHOWN ON THE FORM, but still a column the entry may write -- the
   *  field list is also the save's whitelist (`writable` below), so removing a
   *  field would stop it being written at all. Set by the code instead: Prev
   *  MC Number is written by Renew this contract (the user, 2026-10-02:
   *  "Prev MC Number - Hide it -> Auto Populate this when I use the Renew
   *  Contract Button"). */
  hidden?: boolean;
  /** WORKED OUT ON THE SCREEN FROM THE REST OF THE ROW, never stored by the
   *  form -- for a value that depends on TODAY, which a stored copy would get
   *  wrong by tomorrow. Shown read-only in place of the stored column. */
  compute?: (row: Row) => string;
  /** A short line under the field, worked out from the row (e.g. the years a
   *  number of months comes to), for a value not worth a box of its own. */
  hint?: (row: Row) => string;
}

// contractStatusText lives in coverspec.ts (no database import), so the
// Contract Details export can be tested in node; re-exported here.
import { contractStatusText } from './coverspec';
export { contractStatusText };

/** "= 2 years" under a period typed in months. */
export function yearsHint(row: Row, field: string): string {
  const y = periodYears(row[field]);
  if (y == null) return '';
  // 7 months is 0.58 years on screen, not 0.5833333333 -- the stored value
  // keeps its precision; only the reading is rounded.
  const r = Math.round(y * 100) / 100;
  return `= ${r} year${r === 1 ? '' : 's'}`;
}

/** The labels of the required header fields this row leaves blank. */
export function missingRequired(fields: CoverField[], row: Row): string[] {
  return fields
    .filter((f) => f.required && !f.derived && !f.hidden)
    .filter((f) => { const v = row[f.name]; return v == null || String(v).trim() === ''; })
    .map((f) => f.label);
}

/** IS THIS CONTRACT UNDER A TENDER? -- the answer the entry form asks for
 *  (0559, the user 2026-12-29). Kept on the draft as `_under_tender`, a key
 *  with no column, so the save's whitelist drops it; an entry opened later
 *  answers from what it holds. '' means not answered yet (a new entry). */
export const TENDER_FIELDS = ['tender_scheme', 'tender_name'];
export function tenderAnswer(row: Row): '' | 'yes' | 'no' {
  const a = row._under_tender;
  if (a === 'yes' || a === 'no') return a;
  if (String(row.tender_scheme ?? '').trim() || String(row.tender_name ?? '').trim()) return 'yes';
  return row.id ? 'no' : '';
}
/** What the answer still needs before the entry can be saved, or ''. */
export function tenderProblem(row: Row): string {
  const a = tenderAnswer(row);
  if (a === '') return 'Say whether this contract is part of a tender (Yes or No).';
  if (a === 'yes') {
    const miss = [['tender_scheme', 'Tender / Scheme'], ['tender_name', 'Tender Name']]
      .filter(([k]) => !String(row[k] ?? '').trim()).map(([, l]) => l);
    if (miss.length) return `A contract under a tender needs its ${miss.join(' and ')}.`;
  }
  return '';
}

export interface CoverConfig {
  kind: CoverKind;
  title: string;
  subtitle: string;
  icon: string;
  /** Header table, its key column, and the items table keyed to it. */
  headerTable: 'sale_entries' | 'contract_entries';
  itemTable: 'sale_items' | 'contract_items';
  key: 'sa_number' | 'mc_number';
  keyLabel: string;
  /** The view that serves effective (inheritance-resolved) rows. */
  detailsView: 'warranty_sale_details' | 'contract_details';
  /** Column on the details view holding the cover state, and its end date. */
  stateColumn: string;
  endColumn: string;
  headerFields: CoverField[];
  itemFields: CoverField[];
}

export const SALE: CoverConfig = {
  kind: 'sale',
  title: 'Warranty Register',
  subtitle: 'Sale Entry and the machines sold under it, with the warranty each one carries',
  icon: '🛡️',
  headerTable: 'sale_entries',
  itemTable: 'sale_items',
  key: 'sa_number',
  keyLabel: 'SA Number',
  detailsView: 'warranty_sale_details',
  stateColumn: 'warranty_state',
  endColumn: 'warranty_end',
  headerFields: [
    { name: 'sa_number', label: 'SA Number', section: 'Sale' },
    // STAMPED WHEN THE ENTRY IS CREATED (0230 defaults it to now()), not typed.
    // The user, 2026-09-22: "Warranty Entry date - Automatic - Timestamp".
    { name: 'entry_at', label: 'Sale Entry Date', type: 'date', section: 'Sale',
      derived: 'stamped when the entry is created' },
    // SIX REQUIRED, IN A SENSIBLE ORDER (the user, 2026-10-05: "Mandatory
    // Fields in Warranty Entry: Party Name, Invoice No, Invoice Date, Warranty
    // Start Date, Warranty Period (Months), PM Visits ... Arrange this in a
    // Sensible Order"). The sale first, then its warranty, then the party.
    // Party Name is LOCKED once the sale is saved (CoverRegister.tsx).
    { name: 'party_name', label: 'Party Name', section: 'Sale', optionsFrom: 'party', required: true },
    { name: 'invoice_no', label: 'Invoice No', section: 'Sale', required: true },
    { name: 'invoice_date', label: 'Invoice Date', type: 'date', section: 'Sale', required: true },
    // THE DEALER (the user, 2026-10-03): only Party Master entries typed DEALER.
    { name: 'sold_through', label: 'Sold Through', section: 'Sale', optionsFrom: 'dealer' },
    { name: 'warranty_start', label: 'Warranty Start Date', type: 'date', section: 'Warranty', required: true },
    // THE PERIOD IS ENTERED IN MONTHS AND THE REST FOLLOWS (the user,
    // 2026-09-22). `deriveHeader` has computed all three from the start date
    // and the months since it was written; what changes here is that the form
    // stops inviting somebody to type over the answer.
    { name: 'warranty_months', label: 'Warranty Period (in Months)', type: 'number', section: 'Warranty', required: true },
    { name: 'warranty_years', label: 'Warranty Period (in Years)', type: 'number', section: 'Warranty',
      derived: 'the months above' },
    { name: 'warranty_end', label: 'Warranty End Date', type: 'date', section: 'Warranty',
      derived: 'Warranty Start + Period (months)' },
    // TYPED, AND SUGGESTED FROM THE PERIOD (the user, 2026-09-22: "PM visit
    // should editable by the user. It varies based on PO"). It follows the
    // period until somebody changes it, and is theirs from then on -- what was
    // actually sold is on the purchase order, not in the standard offer.
    { name: 'pm_visits', label: 'PM Visits', type: 'number', section: 'Warranty', required: true },
    { name: 'warranty_status', label: 'Warranty Status (as keyed)', section: 'Warranty' },
    { name: 'other_details', label: 'Other Details', type: 'textarea', section: 'Warranty' },
    // FROM THE PARTY MASTER, AND BACK TO IT (the user, 2026-10-05: "To be
    // Loaded from Party Master Based on Party Name ... All Party Details can be
    // Updated through the Warranty Entry Page itself" and "All Party Related
    // Fields, if Updated - Should be Saved to Party Master once the Entry is
    // Saved"). Filled by partyFillForSale, written back by partyEdits.
    // ONE LIST WITH THE PARTY MASTER'S DROPDOWNS (partyRules, 2026-10-08).
    { name: 'party_type', label: 'Party Type', type: 'select', options: ['', ...PARTY_TYPES], section: 'Party' },
    { name: 'profile', label: 'Party Profile', type: 'select', options: ['', ...PARTY_PROFILES], section: 'Party' },
    { name: 'country', label: 'Country', section: 'Party' },
    { name: 'state', label: 'State', section: 'Party' },
    { name: 'city', label: 'City', section: 'Party' },
    { name: 'address', label: 'Address', type: 'textarea', section: 'Party' },
    { name: 'pincode', label: 'Inst. Pincode', section: 'Party' },
    { name: 'tel1', label: 'Tel 1', section: 'Party' },
    { name: 'tel2', label: 'Tel 2', section: 'Party' },
    { name: 'pan', label: 'PAN', section: 'Party' },
    { name: 'gst', label: 'GST', section: 'Party' },
    // "Also the Service Engineer Name has to come from Party Master" (the
    // user, 2026-10-05) -- its Serviceman, picked from active users.
    { name: 'engineer', label: 'Service Engineer - Initial', section: 'Party', optionsFrom: 'active-user' },
    { name: 'tax', label: 'TAX', section: 'Tax' },
  ],
  itemFields: [
    // THE ONLY TWO FIELDS IN THE APPLICATION THAT REFUSE A RETIRED PRODUCT
    // LINE. A new sale may not name one (the user's rule, 2026-09-14); a
    // contract, a call, a visit, a spare and a feedback all may, because the
    // machine they are about was sold when the line was current.
    { name: 'product_code', label: 'Product Code', section: 'Machine', optionsFrom: 'sellable-code' },
    { name: 'product_name', label: 'Product Name', section: 'Machine', optionsFrom: 'sellable-name' },
    { name: 'serial_number', label: 'Serial Number', section: 'Machine' },
    { name: 'warranty_start', label: 'Warranty Start Date', type: 'date', section: 'Warranty', inherits: true },
    { name: 'warranty_end', label: 'Warranty End Date', type: 'date', section: 'Warranty', inherits: true },
    { name: 'warranty_years', label: 'Warranty Period (in Years)', type: 'number', section: 'Warranty', inherits: true },
    { name: 'warranty_months', label: 'Warranty Period (in Months)', type: 'number', section: 'Warranty', inherits: true },
    { name: 'pm_visits', label: 'PM Visits', type: 'number', section: 'Warranty', inherits: true },
    { name: 'warranty_status', label: 'Warranty Status', section: 'Warranty', inherits: true },
    { name: 'invoice_no', label: 'Invoice No', section: 'Sale', inherits: true },
    { name: 'invoice_date', label: 'Invoice Date', type: 'date', section: 'Sale', inherits: true },
    { name: 'sold_through', label: 'Sold Through', section: 'Sale', inherits: true, optionsFrom: 'dealer' },
    { name: 'other_details', label: 'Other Details', type: 'textarea', section: 'Sale', inherits: true },
    { name: 'state', label: 'State', section: 'Installation', inherits: true },
    { name: 'city', label: 'City', section: 'Installation', inherits: true },
    { name: 'engineer', label: 'Engineer', section: 'Installation', inherits: true, optionsFrom: 'active-user' },
    { name: 'accessories_included', label: 'Accessories Included?', type: 'bool', section: 'Supplied' },
    { name: 'consumable_included', label: 'Consumable Included?', type: 'bool', section: 'Supplied' },
    { name: 'contract_price_fixed', label: 'Contract Price Fixed?', type: 'bool', section: 'Supplied' },
    { name: 'already_sold_to', label: 'Already Sold To', section: 'Supplied' },
    { name: 'replacement_unit', label: 'Replacement Unit?', type: 'bool', section: 'Supplied' },
    { name: 'replacement_unit_sl', label: 'Replacement Unit Sl. No', section: 'Supplied' },
    { name: 'add_call', label: 'Add Call', section: 'Calls' },
    { name: 'inst_call', label: 'INST Call', section: 'Calls' },
    { name: 'added_by', label: 'Added By', section: 'Calls' },
  ],
};

export const CONTRACT: CoverConfig = {
  kind: 'contract',
  title: 'Contract Register',
  subtitle: 'Contract Entry (AMC / CMC) and the machines covered under it',
  icon: '📋',
  headerTable: 'contract_entries',
  itemTable: 'contract_items',
  key: 'mc_number',
  keyLabel: 'MC Number',
  detailsView: 'contract_details',
  stateColumn: 'contract_state',
  endColumn: 'contract_end',
  headerFields: [
    { name: 'mc_number', label: 'MC Number', section: 'Contract' },
    // TODAY, AND LOCKED (the user, 2026-10-05: "Contract Entry Date - Default
    // it to Today [Locked]"). Shown as today on a new entry and stamped with
    // the moment of saving, as the Sale Entry Date is; never re-dated on edit.
    { name: 'entry_at', label: 'Contract Entry Date', type: 'date', section: 'Contract',
      derived: 'today, stamped when the entry is created' },
    // FROM THE PARTY MASTER ON THIS DEVICE, TYPE TO SEARCH (the user,
    // 2026-10-05: "Party Cache has to be used in Contract Entry"). It replaces
    // 2026-10-02's search over the Product Database's owners, which needs the
    // machine copy -- the one that is not downloading. The machines are then
    // picked from the Product Database under Add machine.
    { name: 'party_name', label: 'Party Name', section: 'Contract', optionsFrom: 'party' },
    { name: 'contract_type', label: 'Contract Type', type: 'select', options: ['', 'CMC', 'AMC'], section: 'Contract' },
    // THE TENDER, IN COLUMNS OF ITS OWN (the user, 2026-12-29: "B-TNMSC-ORION-G|1280
    // - Which is TNMSC, i want to Extract these into Separate Columns"; "the
    // Name is CV1K, for all TNMSC items"). Read from the imported line UID by
    // 0559, typed here for a new contract, carried by Renew and Renew tender.
    // On the HEADER only: every machine line inherits them through
    // contract_details, and contract_items has no such columns to write.
    // THEIR OWN SECTION, behind a question (the user, 2026-12-29: "when a next
    // Entry is made - ask the user if it's part of a Group of products Falling
    // under a Tender ... added to the Entry itself.. and then flow to Child
    // records"). The form asks Yes / No first (tenderAnswer in CoverRegister);
    // Yes shows these two and makes both required.
    { name: 'tender_scheme', label: 'Tender / Scheme', section: 'Tender',
      hint: () => 'e.g. TNMSC — leave blank for a contract that is not under a tender' },
    { name: 'tender_name', label: 'Tender Name', section: 'Tender',
      hint: () => 'e.g. CV1K' },
    // HIDDEN, AND FILLED BY RENEW (renewContract sets it to the contract being
    // renewed). Still read by Machine History ("renewed from …") and still
    // loaded from the old system's exports.
    { name: 'prev_mc_number', label: 'Prev MC Number', section: 'Contract', hidden: true },
    // WORKED OUT FROM THE END DATE AND TODAY (the user, 2026-10-02), not typed.
    // The stored column keeps whatever the old system's export carried; the
    // form shows the computed status in its place and never writes it, since a
    // status stored today is wrong the day the 30-day line is crossed.
    { name: 'status', label: 'Status', section: 'Contract',
      derived: 'the Contract End Date and today', compute: contractStatusText },
    // THE PERIOD IS ENTERED IN MONTHS AND THE REST FOLLOWS, as on the
    // Warranty Register (the user, 2026-10-02: "Contract Start Date can
    // Default to Today, Contract Period (Months) is Mandatory. Contract Period
    // Years is Auto Calculated, Contract End Date is also Auto Calculate based
    // on the Contract Start Date + Period in Months"). `deriveHeader` already
    // computed both; the form now stops inviting anybody to type over them.
    { name: 'contract_start', label: 'Contract Start Date', type: 'date', section: 'Period' },
    { name: 'contract_months', label: 'Contract Period (Months)', type: 'number', section: 'Period', required: true,
      hint: (r) => yearsHint(r, 'contract_months') },
    // HIDDEN, AND STILL WRITTEN (the user, 2026-10-02: "hide this ... since it
    // is a Calculated Field"). `deriveHeader` keeps it equal to months / 12 and
    // the save writes it; the years show as a line under the months instead.
    { name: 'contract_years', label: 'Contract Period (Years)', type: 'number', section: 'Period',
      derived: 'the months', hidden: true },
    { name: 'contract_end', label: 'Contract End Date', type: 'date', section: 'Period',
      derived: 'Contract Start + Period (months)' },
    // Suggested from the period and still typeable (FRS-090), now required.
    { name: 'pm_visits_total', label: 'PM Visits (Total)', type: 'number', section: 'Period', required: true },
    // MONTHLY IS ON THE SHEET AND WAS MISSING HERE. ContractEntry_Schema col 5
    // lists Yearly / Half Yearly / Quarterly / Monthly; three of the four were
    // transcribed. The field takes no fallback, so a monthly contract could not
    // be keyed at all — and an import carrying "Monthly" would show a value the
    // form cannot re-select.
    { name: 'payment_schedule', label: 'Payment Schedule', type: 'select',
      options: ['', 'Yearly', 'Half Yearly', 'Quarterly', 'Monthly'], section: 'Billing', required: true },
    { name: 'bill_generate_at', label: 'Bill Generate At', type: 'select',
      options: ['', 'Beginning Of Period', 'End Of Period'], section: 'Billing', required: true },
  ],
  itemFields: [
    // FOUR SECTIONS, IN THIS ORDER (the user, 2026-10-05: "Section 1 - Product
    // Details - Product Code, Product Name, Serial Number. Section 2 - Rate,
    // Tax Amount, Total After Tax. Total After Tax is Auto Calculated (Rate+Tax
    // Amount). Section 3 - All Inherited Details from Parent. Section 4 -
    // History -> From Product Database - SA Number, MC Number").
    { name: 'product_code', label: 'Product Code', section: 'Product Details' },
    { name: 'product_name', label: 'Product Name', section: 'Product Details' },
    { name: 'serial_number', label: 'Serial Number', section: 'Product Details' },
    { name: 'rate', label: 'Rate', type: 'number', section: 'Price' },
    { name: 'item_tax_amount', label: 'Tax Amount', type: 'number', section: 'Price' },
    { name: 'total_after_tax', label: 'Total After Tax', type: 'number', section: 'Price',
      derived: 'Rate + Tax Amount' },
    { name: 'contract_start', label: 'Contract Start Date', type: 'date', section: 'From the entry', inherits: true },
    { name: 'contract_end', label: 'Contract End Date', type: 'date', section: 'From the entry', inherits: true },
    { name: 'contract_type', label: 'Contract Type', section: 'From the entry', inherits: true },
    { name: 'contract_years', label: 'Contract Period (Years)', type: 'number', section: 'From the entry', inherits: true },
    { name: 'contract_months', label: 'Contract Period (Months)', type: 'number', section: 'From the entry', inherits: true },
    { name: 'pm_visits_total', label: 'PM Visits (Total)', type: 'number', section: 'From the entry', inherits: true },
    { name: 'status', label: 'Status', section: 'From the entry', inherits: true },
    { name: 'party_name', label: 'Party Name', section: 'From the entry', inherits: true },
    { name: 'payment_schedule', label: 'Payment Schedule', section: 'From the entry', inherits: true },
    { name: 'bill_generate_at', label: 'Bill Generate At', section: 'From the entry', inherits: true },
    // FROM THE PRODUCT DATABASE when the machine is picked (contractItemFromMachine).
    { name: 'sa_number', label: 'SA Number', section: 'History' },
    { name: 'last_contract_number', label: 'MC Number (before this one)', section: 'History' },
    { name: 'present_item_status', label: 'Item Status when added', section: 'History' },
    { name: 'sa_end_date', label: 'SA End Date', type: 'date', section: 'History' },
    { name: 'last_contract_end', label: 'Last Contract End', type: 'date', section: 'History' },
    { name: 'added_by', label: 'Added By', section: 'History' },
  ],
};

export const configFor = (kind: CoverKind): CoverConfig => (kind === 'sale' ? SALE : CONTRACT);

export type Row = Record<string, unknown>;

function client() {
  const c = getSupabase();
  if (!c) throw new Error('Not connected to the database (Settings → Database connection).');
  return c;
}
// AN ERROR BANNER WITH NO TEXT IN IT IS WORSE THAN NO BANNER — it says
// something went wrong and refuses to say what, and the reader cannot even tell
// whether it is about the thing they just did. `?? ` only catches null and
// undefined, so a PostgREST error carrying an EMPTY message went straight
// through and painted a blank red bar across the register (seen 2026-09-23).
// `||` catches the empty string too, and the code is kept where there is one:
// "42501" and "57014" are the two that tell somebody what to do next.
const err = (e: { message?: string; code?: string; details?: string; hint?: string } | null) => {
  const parts = [e?.message, e?.details, e?.hint].map((x) => String(x ?? '').trim()).filter(Boolean);
  const text = parts.join(' — ') || 'The database refused the request and gave no reason.';
  return new Error(e?.code ? `${text} (${e.code})` : text);
};
const like = (t: string) => `%${t.replace(/[%,()]/g, ' ').trim()}%`;

export interface HeaderFilter { q?: string; party?: string; number?: string; state?: string; pendingInstall?: boolean }

// PENDING INSTALLATION CALLS PER SALE (the user, 2026-10-02: "Add the pending
// count to the Entries tab as well"). The Register tab's rule
// (PENDING_INSTALL) applied to a sale's own lines, as a FILTERED EMBEDDED
// COUNT -- PostgREST counts only the lines the filters on that alias pass --
// and, for the filter, an inner-joined embed of the same lines limited to one,
// which drops a sale with none. Both shapes were run against PostgREST 12
// before shipping: counts 2 / 0 / 1 on three fixture sales, and the filter
// returning exactly the two with pending machines.
const UCN_RE_SQL = '^[0-9]{2}[A-La-l][0-9]{2}[A-Za-z][0-9]{4}$';
type Filterable = { neq: (c: string, v: string) => Filterable; or: (f: string, o: { referencedTable: string }) => Filterable };
function pendingLines<T>(q: T, alias: string): T {
  const b = q as unknown as Filterable;
  return b.neq(`${alias}.product_name`, '').neq(`${alias}.serial_number`, '')
    .or(`inst_call.is.null,inst_call.not.imatch."${UCN_RE_SQL}"`, { referencedTable: alias }) as unknown as T;
}

/** Headers, newest first, with the machine count on each -- and, on a sale,
 *  how many of its machines still wait for an installation call. */
export async function listHeaders(kind: CoverKind, f: HeaderFilter, offset = 0, limit = 200): Promise<Row[]> {
  const cfg = configFor(kind);
  const sale = kind === 'sale';
  const embeds = [`items:${cfg.itemTable}(count)`,
    ...(sale ? [`pending:${cfg.itemTable}(count)`] : []),
    ...(sale && f.pendingInstall ? [`has_pending:${cfg.itemTable}!inner(id)`] : [])];
  let q = client().from(cfg.headerTable)
    .select(`*, ${embeds.join(', ')}`)
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1);
  if (sale) q = pendingLines(q, 'pending');
  if (sale && f.pendingInstall) q = pendingLines(q, 'has_pending').limit(1, { referencedTable: 'has_pending' });
  if (f.number) q = q.ilike(cfg.key, like(f.number));
  if (f.party) q = q.ilike('party_name', like(f.party));
  // ONE `or` PARAMETER: the search and, when filtering pending, "not a dealer"
  // (0328) as one logic tree -- two separate `or`s are not a combination
  // PostgREST documents.
  // A CONTRACT IS ALSO FOUND BY ITS TENDER (0559): typing TNMSC or CV1K.
  const tender = sale ? '' : `,tender_scheme.ilike.${like(f.q ?? '')},tender_name.ilike.${like(f.q ?? '')}`;
  const ors = [f.q ? `or(${cfg.key}.ilike.${like(f.q)},party_name.ilike.${like(f.q)}${tender})` : '',
               sale && f.pendingInstall ? NOT_DEALER : ''].filter(Boolean);
  if (ors.length) q = q.or(`and(${ors.join(',')})`);
  const { data, error } = await q;
  if (error) throw err(error);
  return (data ?? []).map((r) => {
    const { items, pending, has_pending: _hp, ...rest } = r as unknown as Row & { items?: { count: number }[]; pending?: { count: number }[]; has_pending?: unknown };
    return { ...rest, item_count: items?.[0]?.count ?? 0,
             // A dealer's sale waits for no call of its own (0328).
             ...(sale ? { pending_install: isDealerType(rest.party_type) ? 0 : pending?.[0]?.count ?? 0 } : {}) };
  });
}

/** How many sales have at least one machine waiting for an installation call. */
export async function countPendingSales(f: { q?: string }): Promise<number> {
  const cfg = configFor('sale');
  let q = client().from(cfg.headerTable)
    .select(`id, has_pending:${cfg.itemTable}!inner(id)`, { count: 'exact', head: true });
  q = pendingLines(q, 'has_pending');
  // One `or`: the search and "not a dealer" (0328), as listHeaders does.
  const ors = [f.q ? `or(${cfg.key}.ilike.${like(f.q)},party_name.ilike.${like(f.q)})` : '', NOT_DEALER].filter(Boolean);
  q = q.or(`and(${ors.join(',')})`);
  const { count, error } = await q;
  if (error) throw err(error);
  return count ?? 0;
}

/** ONE entry by its number, in the shape `listHeaders` returns it -- so an
 *  entry opened from a Register line is the same object as one opened from
 *  the Entries tab, and the window's "unsaved" test compares like with like.
 *  Null when no such entry exists (a line whose header was never imported). */
export async function getHeader(kind: CoverKind, key: string): Promise<Row | null> {
  const cfg = configFor(kind);
  if (!key.trim()) return null;
  const { data, error } = await client().from(cfg.headerTable)
    .select(`*, items:${cfg.itemTable}(count)`)
    .eq(cfg.key, key).limit(1).maybeSingle();
  if (error) throw err(error);
  if (!data) return null;
  const items = (data as Row).items as { count: number }[] | undefined;
  return { ...(data as Row), item_count: items?.[0]?.count ?? 0 };
}

/** The number to offer for a new entry.
 *
 *  Reads the most recent 500 numbers and continues the series from the highest
 *  (src/lib/coverspec.ts). Ordered by `id`, not by the number: `SA999` sorts
 *  after `SA1200` as TEXT, so asking the database for the "largest" number
 *  would answer with the wrong one as soon as the series passed 999. Numbers
 *  are issued in order, so the newest rows carry the highest.
 *
 *  It is an OFFER, not a reservation. Two people starting an entry at the same
 *  moment are offered the same number and the second is refused on save by the
 *  unique key — which is the honest failure: a number handed out and then not
 *  used leaves a gap in a series somebody audits. */
export async function nextCoverNumber(kind: CoverKind): Promise<string> {
  const cfg = configFor(kind);
  const { data, error } = await client().from(cfg.headerTable)
    .select(cfg.key).order('id', { ascending: false }).limit(500);
  if (error) throw err(error);
  return nextInSeries(kind, (data ?? []).map((r) => String((r as Row)[cfg.key] ?? '')));
}

/** The next `n` numbers of the series, in order, for a renewal that raises
 *  several contracts at once (Renew tender). Each is still checked for being
 *  free when it is used (renewContract), so a number taken meanwhile is
 *  refused rather than merged into. */
export async function nextCoverNumbers(kind: CoverKind, n: number): Promise<string[]> {
  const first = await nextCoverNumber(kind);
  const m = /^(\D*)(\d+)$/.exec(first);
  if (!m) return [first];
  return Array.from({ length: Math.max(0, n) }, (_, i) => `${m[1]}${Number(m[2]) + i}`);
}

// ===========================================================================
// RENEW A TENDER (the user, 2026-12-29: "renew the Contract in Bulk ... at
// present we have Renew option against a particular MC number but this
// scenario is different"; "New MC per hospital"). A tender is one scheme
// (TNMSC) with one contract per hospital, all on one period; renewing it is
// the single renewal repeated for every contract, each raising its own MC.
// ===========================================================================

/** The schemes contracts carry, with how many contracts each. */
export async function tenderSchemes(): Promise<{ scheme: string; contracts: number }[]> {
  const rows = await allRows<Row>((a, b) => client().from('contract_entries')
    .select('id, tender_scheme').not('tender_scheme', 'is', null).neq('tender_scheme', '')
    .order('id').range(a, b));
  const n = new Map<string, number>();
  for (const r of rows) { const k = str(r.tender_scheme).trim().toUpperCase(); if (k) n.set(k, (n.get(k) ?? 0) + 1); }
  return [...n.entries()].map(([scheme, contracts]) => ({ scheme, contracts }))
    .sort((a, b) => a.scheme.localeCompare(b.scheme));
}

/** Every contract of a scheme, with its machine count and the contract that
 *  already renewed it (an entry naming it as Prev MC Number), if any. */
export async function tenderContracts(scheme: string): Promise<Row[]> {
  const c = client();
  const heads = await allRows<Row>((a, b) => c.from('contract_entries')
    .select('*, items:contract_items(count)').ilike('tender_scheme', scheme.trim())
    .order('contract_end', { ascending: false, nullsFirst: false }).order('id').range(a, b));
  const mcs = heads.map((h) => str(h.mc_number)).filter(Boolean);
  const renewedBy = new Map<string, string>();
  for (let i = 0; i < mcs.length; i += 100) {
    const { data, error } = await c.from('contract_entries').select('mc_number, prev_mc_number')
      .in('prev_mc_number', mcs.slice(i, i + 100));
    if (error) throw err(error);
    for (const r of (data ?? []) as Row[]) renewedBy.set(str(r.prev_mc_number), str(r.mc_number));
  }
  // THE CITY TO FILTER BY (the user, 2026-12-29: "city is 0 - why?" -- no
  // tender contract had City filled on its entry). Asked in turn of every
  // place a city is recorded, the first that answers winning:
  //   1. the contract entry's own City;
  //   2. the city most of its machine lines carry;
  //   3. the Party Master's city for that party;
  //   4. the place after the last comma of the party name
  //      ("DISTRICT HEAD QUARTERS HOSPITAL, CHEYYAR" -> CHEYYAR).
  // Only a filter reads it; nothing is written back to any record.
  const lineCity = new Map<string, Map<string, number>>();
  for (let i = 0; i < mcs.length; i += 100) {
    const rows = await allRows<Row>((a, b) => c.from('contract_items').select('id, mc_number, city')
      .in('mc_number', mcs.slice(i, i + 100)).not('city', 'is', null).neq('city', '').order('id').range(a, b));
    for (const r of rows) {
      const k = str(r.mc_number), v = str(r.city).toUpperCase();
      if (!v) continue;
      const m = lineCity.get(k) ?? new Map<string, number>();
      m.set(v, (m.get(v) ?? 0) + 1); lineCity.set(k, m);
    }
  }
  const names = [...new Set(heads.map((h) => str(h.party_name)).filter(Boolean))];
  const partyCity = new Map<string, string>();
  for (let i = 0; i < names.length; i += 100) {
    const { data, error } = await c.from('parties').select('party_name, city').in('party_name', names.slice(i, i + 100));
    if (error) break;   // the city is a convenience: never let it stop the renewal screen
    for (const r of (data ?? []) as Row[]) if (str(r.city)) partyCity.set(str(r.party_name), str(r.city).toUpperCase());
  }
  const cityOf = (h: Row): string => {
    const own = str(h.city).toUpperCase();
    if (own) return own;
    const m = lineCity.get(str(h.mc_number));
    if (m?.size) return [...m.entries()].sort((x, y) => y[1] - x[1])[0][0];
    const pc = partyCity.get(str(h.party_name));
    if (pc) return pc;
    const name = str(h.party_name).replace(/[-\s]*\d+\s*$/, '');   // drop a trailing party code
    const at = name.lastIndexOf(',');
    return at >= 0 ? name.slice(at + 1).replace(/[.\s]+$/, '').trim().toUpperCase() : '';
  };
  return heads.map((h) => {
    const { items, ...rest } = h as Row & { items?: { count: number }[] };
    // filter_city, NOT city: this row is what Renew copies onto the new
    // contract, and a city inferred for a filter must not be saved as recorded.
    return { ...rest, filter_city: cityOf(h), item_count: items?.[0]?.count ?? 0, renewed_by: renewedBy.get(str(h.mc_number)) ?? '' };
  });
}

/** Every machine line's rate on these contracts, by MC Number -- what Renew
 *  tender prices against and totals (the user, 2026-12-29: "show the Total
 *  when I enter the revised rate"). */
export interface ContractLine { serial: string; product: string; rate: number | null }
export async function contractLineRates(mcs: string[]): Promise<Map<string, ContractLine[]>> {
  const out = new Map<string, ContractLine[]>();
  for (let i = 0; i < mcs.length; i += 100) {
    const part = mcs.slice(i, i + 100);
    const rows = await allRows<Row>((a, b) => client().from('contract_items')
      .select('id, mc_number, serial_number, product_name, rate').in('mc_number', part).order('id').range(a, b));
    for (const r of rows) {
      const k = str(r.mc_number);
      const v = r.rate == null || r.rate === '' ? null : Number(r.rate);
      out.set(k, [...(out.get(k) ?? []), { serial: str(r.serial_number), product: str(r.product_name),
        rate: v !== null && Number.isFinite(v) ? v : null }]);
    }
  }
  return out;
}

/** The raw items under one header — raw, so an override is visible as such. */
export async function listItems(kind: CoverKind, key: string): Promise<Row[]> {
  const cfg = configFor(kind);
  const { data, error } = await client().from(cfg.itemTable).select('*').eq(cfg.key, key).order('id');
  if (error) throw err(error);
  return data ?? [];
}

/** Machines, cover resolved — the register's "by machine" view. */
// PENDING INSTALLATION CALL (the user, 2026-10-02: "In Warranty, add an
// Identifier [Should be Filterable as well] for Pending Installation Call
// Generation"). The rule is machinesNeedingInstallCall's: a machine -- a
// product AND a serial -- whose INST Call holds no call number. "No call
// number" is the UCN shape (isCallNumber / is_call_number()) NOT matching, or
// nothing there at all: the AppSheet "To Check" is pending, not done.
//
// ON THE SERVER, because the register is paged: a filter over the rows loaded
// so far would answer "pending among the first 2,000", which reads as all.
const UCN_PATTERN = '^[0-9]{2}[A-La-l][0-9]{2}[A-Za-z][0-9]{4}$';
// A DEALER'S MACHINE IS NEVER "PENDING" (0328): it gets no installation call
// of its own -- the transfer raises the customer's.
const NOT_DEALER = 'or(party_type.is.null,party_type.not.ilike.dealer)';
const PENDING_INSTALL = `and(product_name.neq.,serial_number.neq.,or(inst_call.is.null,inst_call.not.imatch."${UCN_PATTERN}"),${NOT_DEALER})`;
const searchExpr = (cfg: CoverConfig, text: string) => {
  const t = like(text);
  return `serial_number.ilike.${t},product_name.ilike.${t},party_name.ilike.${t},${cfg.key}.ilike.${t}`
    + (cfg.kind === 'contract' ? `,tender_scheme.ilike.${t},tender_name.ilike.${t}` : '');
};
/** The search box and the pending filter as ONE logic tree: two separate
 *  `or` parameters are not a combination PostgREST documents, a nested
 *  and(or(...), ...) is. */
const machineFilter = (cfg: CoverConfig, f: { q?: string; pendingInstall?: boolean }): string | null => {
  const parts = [f.q ? `or(${searchExpr(cfg, f.q)})` : '', f.pendingInstall && cfg.kind === 'sale' ? PENDING_INSTALL : '']
    .filter(Boolean);
  return parts.length ? `and(${parts.join(',')})` : null;
};

export async function listMachines(
  kind: CoverKind, f: { q?: string; state?: string; pendingInstall?: boolean }, offset = 0, limit = 500,
): Promise<Row[]> {
  const cfg = configFor(kind);
  let q = client().from(cfg.detailsView).select('*')
    .order(cfg.endColumn, { ascending: false, nullsFirst: false })
    // A TIEBREAKER (D-103): an import gives many machines one end date, and
    // without a unique last key a page boundary can put a machine on two pages
    // and another on none while the count looks complete.
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1);
  const tree = machineFilter(cfg, f);
  if (tree) q = q.or(tree);
  if (f.state) q = q.eq(cfg.stateColumn, f.state);
  const { data, error } = await q;
  if (error) throw err(error);
  return data ?? [];
}

export async function countMachines(
  kind: CoverKind, state: string, f: { q?: string; pendingInstall?: boolean },
): Promise<number> {
  const cfg = configFor(kind);
  let q = client().from(cfg.detailsView).select('id', { count: 'exact', head: true });
  if (state) q = q.eq(cfg.stateColumn, state);
  const tree = machineFilter(cfg, f);
  if (tree) q = q.or(tree);
  const { count, error } = await q;
  if (error) throw err(error);
  return count ?? 0;
}

export async function saveHeader(kind: CoverKind, row: Row): Promise<Row> {
  const cfg = configFor(kind);
  // The same whitelist as saveItem. It used to name the two fields to DROP
  // (item_count, items) — which worked until a third arrived, and a derived
  // value with no column behind it loses the whole save rather than itself.
  const { id, ...all } = row as Row & { id?: number };
  const rest = onlyWritable(all, writableFor(cfg, 'header'));
  const c = client();
  const { data, error } = id
    ? await c.from(cfg.headerTable).update(rest).eq('id', id).select().single()
    : await c.from(cfg.headerTable).insert(rest).select().single();
  if (error) throw err(error);
  return data as Row;
}

/** Only the columns this register DECLARES, plus the key that links a machine
 *  to its entry.
 *
 *  A WHITELIST, not a strip, and the reason is a fault this codebase has now
 *  shipped twice: a value derived for the screen (or read from a view) that has
 *  no column behind it makes PostgREST refuse the WHOLE row — "could not find
 *  the column in the schema cache" — so one stray key loses the entire save,
 *  not just itself. A blacklist works until the next such value is added and
 *  nobody remembers to list it.
 *
 *  Built from the field definitions, so a column added to a form is writable by
 *  that fact alone and cannot be forgotten here. `uid` is deliberately absent:
 *  the database fills it (cover_item_uid), and a client that sent its own would
 *  be inventing a key. */
const writableFor = (cfg: ReturnType<typeof configFor>, part: 'header' | 'item'): Set<string> =>
  new Set([...(part === 'header' ? cfg.headerFields : cfg.itemFields).map((f) => f.name), cfg.key, 'extra']);

const onlyWritable = (row: Row, allow: Set<string>): Row =>
  Object.fromEntries(Object.entries(row).filter(([k]) => allow.has(k)));

export async function saveItem(kind: CoverKind, key: string, row: Row): Promise<Row> {
  const cfg = configFor(kind);
  const { id, ...all } = row as Row & { id?: number };
  const rest = onlyWritable(all, writableFor(cfg, 'item'));
  const c = client();
  const { data, error } = id
    ? await c.from(cfg.itemTable).update(rest).eq('id', id).select().single()
    : await c.from(cfg.itemTable).insert({ ...rest, [cfg.key]: key }).select().single();
  if (error) throw err(error);
  return data as Row;
}

export async function deleteItem(kind: CoverKind, id: number): Promise<void> {
  const { error } = await client().from(configFor(kind).itemTable).delete().eq('id', id);
  if (error) throw err(error);
}

export async function deleteHeader(kind: CoverKind, id: number): Promise<void> {
  const { error } = await client().from(configFor(kind).headerTable).delete().eq('id', id);
  if (error) throw err(error);
}

/**
 * After a bulk import: fold the copied-down values back into inheritance, then
 * bring the machine master's cover up to date. Both are idempotent.
 */
export async function finishCoverImport(): Promise<{ unpinned: number; machines: number }> {
  const c = client();
  const a = await c.rpc('cover_unpin_inherited');
  if (a.error) throw err(a.error);
  const b = await c.rpc('refresh_product_cover');
  if (b.error) throw err(b.error);
  return { unpinned: Number(a.data ?? 0), machines: Number(b.data ?? 0) };
}

/**
 * FORCE UPDATE CHILD RECORDS — put every machine back onto its entry.
 *
 * The user, 2026-09-22. Clears every INHERITING field on every machine of this
 * entry in one statement, so each one follows the entry again. What it will
 * clear is counted and shown first (`summarisePinned`); there is no undo, and a
 * pinned value that genuinely differs from the entry is somebody's decision
 * about one machine.
 *
 * ONE STATEMENT, NOT ONE PER MACHINE: a sale with forty machines would
 * otherwise be forty round trips, any of which can fail half way and leave the
 * entry half-inherited — which is the state this is meant to resolve.
 *
 * It does not touch a field the register does not declare as inheriting: the
 * product, the serial and the machine's own supplied-with answers are ITS
 * facts, not the entry's, and clearing them would delete the machine's
 * identity.
 */
export async function forceInherit(kind: CoverKind, key: string): Promise<number> {
  const cfg = configFor(kind);
  const patch = inheritAllPatch(cfg.itemFields);
  const { data, error } = await client()
    .from(cfg.itemTable).update(patch).eq(cfg.key, key).select('id');
  if (error) throw err(error);
  return (data ?? []).length;
}

/**
 * RAISE THE INSTALLATION CALLS FOR A SALE ENTRY.
 *
 * One call per machine that has not got one, and the call's UCN is written
 * straight back onto that machine's line (`inst_call`) — the mapping the user
 * asked for, keyed on the line itself, which is Product + Serial.
 *
 * ONE MACHINE AT A TIME, AND A FAILURE STOPS RATHER THAN CONTINUING. The two
 * writes per machine are not one transaction — the call is inserted through the
 * `calls` view and the mapping is an update on `sale_items` — so a machine
 * whose call was created and whose mapping failed would be offered a SECOND
 * call on the next press. Stopping leaves exactly one machine in that state and
 * names it, which somebody can see and fix; carrying on hides it among the
 * successes.
 */
export async function raiseInstallCalls(
  header: Row, items: Row[], onProgress?: (done: number, total: number) => void,
): Promise<{ created: { serial: string; ucn: string }[]; error?: string }> {
  // A DEALER GETS NO INSTALLATION CALL (the user, 2026-10-03; 0328 refuses it
  // in the database too): the call is raised from the Ownership Transfer when
  // the dealer sells the machine.
  if (isDealerType(header.party_type)) return { created: [], error: DEALER_NO_INSTALL };
  const todo = machinesNeedingInstallCall(items as SaleItemForCall[]) as Row[];
  const created: { serial: string; ucn: string }[] = [];
  for (const it of todo) {
    onProgress?.(created.length, todo.length);
    const r = await addCall(installCallFromSale(header as SaleForCall, it as SaleItemForCall));
    if (!r.ok) return { created, error: `${str(it.serial_number)}: ${r.error ?? 'the call was refused'}` };
    const ucn = str(r.ucn);
    if (!ucn) {
      return { created, error: `${str(it.serial_number)}: the call was created but its UCN came back empty, so it could not be mapped to the machine. Find it on the Installation Call register.` };
    }
    // THROUGH `link_install_call`, NOT AN UPDATE ON THE LINE (0258, finding
    // 31). The call is gated on `install.create` and a direct write to this
    // line on `cover.edit`, and Hotline holds the first without the second:
    // the UPDATE matched NO rows, PostgREST reported success, and the button
    // came back offering a SECOND call for the same machine. The function
    // writes INST Call and nothing else, for either permission, and REFUSES
    // (an error, never zero rows) when it cannot: a call number already there,
    // or a call that is not this machine's installation.
    const { error } = await client().rpc('link_install_call', { p_item_id: Number(it.id), p_ucn: ucn });
    if (error) {
      return { created, error: `${str(it.serial_number)}: call ${ucn} was created but could not be written back to the machine — ${error.message}. Do not raise another: ask somebody who can edit the warranty register to put ${ucn} in INST Call.` };
    }
    created.push({ serial: str(it.serial_number), ucn });
  }
  onProgress?.(created.length, todo.length);
  return { created };
}

/** The value an item shows for a field: its own if pinned, else the header's. */
export const effective = (item: Row, header: Row, field: string): unknown =>
  item[field] === null || item[field] === undefined || item[field] === '' ? header[field] : item[field];

// ONE COPY OF THE RULE, in coverspec.ts, because `summarisePinned` counts what
// Force Update Child Records is about to clear and the two must agree about
// what "pinned" means or the screen promises one thing and the write does
// another.
export const isPinned = (item: Row, field: string): boolean => isPinnedValue(item[field]);

// ===========================================================================
// RENEWING A CONTRACT — raising the next MC from an expiring one.
//
// The last open piece of the Warranty/Contract work (docs/BACKLOG.md: "the
// AMC/CMC renewal flow (raising the next MC from an expiring one)"), and the
// data model was built for it from the start: the header carries
// `prev_mc_number` and every item carries `last_contract_number` /
// `last_contract_end`. Nothing here needs a migration — the columns are already
// there, unused.
//
// WHAT IT COPIES AND WHAT IT DELIBERATELY DOES NOT.
//
// Copied: the machines, the contract type, the party, the period, the PM visit
// count and the billing schedule. Those are what makes it the SAME contract
// continuing.
//
// NOT copied: the MONEY. Rate, tax and total are left blank on every machine.
// A renewal is re-priced, and a figure carried forward silently is a price
// nobody agreed that looks exactly like one they did — the kind of number that
// reaches an invoice because it was already in the box. Blank asks a question;
// a stale rate answers it wrongly.
//
// NOT copied either: `status`, which is the imported "as keyed" text of the old
// contract and says nothing about the new one.
//
// THE DATES CONTINUE RATHER THAN RESTART: the new contract starts the day AFTER
// the old one ends, so cover has no gap and no overlap — `machine_cover` answers
// "what is this serial under today?" and two contracts covering one day would
// make that ambiguous.
// ===========================================================================

const str = (v: unknown) => (v == null ? '' : String(v));

export { dayAfter, addPeriod };

export interface RenewalDraft {
  mc_number: string;
  contract_type: string;
  contract_start: string;
  contract_end: string;
  contract_years: number | null;
  contract_months: number | null;
  serials: string[];          // which machines carry over
  // THE NEW RATE PER MACHINE, keyed by serial. A missing or empty entry means
  // "leave it blank", which is what every machine starts as and what the whole
  // renewal used to do — filling these in is the revision, and it is optional.
  // Held as the TYPED STRING rather than a number so a half-typed "12" is not
  // read as a rate of twelve rupees while somebody is still typing 12000.
  rates: Record<string, string>;
  // THE TENDER NAME OF THE NEW CONTRACT (0559). Proposed as the old one's and
  // editable, because the next cycle of a scheme can be a different tender.
  // The scheme itself is carried unchanged.
  tender_name?: string;
}

/** What a renewal of `header` would look like, before anybody edits it. */
export function proposeRenewal(header: Row, items: Row[]): RenewalDraft {
  const end = str(header.contract_end).slice(0, 10);
  const start = end ? dayAfter(end) : todayLocal();
  // ONE PERIOD, not two added together. A one-year contract is stored as
  // years = 1 AND months = 12 — the same twelve months written twice, because
  // `contract_years` is derived from `contract_months`. This used to read both
  // and pass both to `addPeriod`, which renewed a one-year contract for TWO
  // years and a two-year one for four. The end date was wrong on every renewal
  // that had a period at all.
  const months = periodToMonths(header.contract_years, header.contract_months);
  const years = months === null ? null : periodYears(months);
  return {
    mc_number: '',
    contract_type: str(header.contract_type),
    contract_start: start,
    contract_end: addPeriod(start, 0, months ?? 0),
    contract_years: years,
    contract_months: months,
    // Every machine on the old contract, and the caller unticks what is not
    // being renewed — dropping one is the common case, adding one is not.
    serials: items.map((i) => str(i.serial_number)).filter(Boolean),
    // EMPTY, and that is the default the renewal has always had: no price is
    // proposed. The old rate is shown beside the box as context, because that
    // is what anybody pricing a renewal is working from — but it is not put IN
    // the box, since a figure sitting in a field reads as one somebody agreed.
    rates: {},
    tender_name: str(header.tender_name),
  };
}

/** Is this MC number already taken? A renewal must not silently merge into an
 *  existing contract, which is what an insert on a duplicate key would look
 *  like from the outside. */
export async function contractNumberExists(mc: string): Promise<boolean> {
  const { data, error } = await client().from('contract_entries')
    .select('mc_number').eq('mc_number', mc).limit(1);
  if (error) throw err(error);
  return !!(data && data.length);
}

/**
 * Create the next contract from an expiring one. Returns the new MC number.
 * Header first, then the machines: if a machine fails, the header is still
 * there to add it to by hand, which is recoverable — whereas machines with no
 * header would be orphans.
 */
export async function renewContract(
  from: Row, items: Row[], d: RenewalDraft,
): Promise<{ mc_number: string; machines: number }> {
  const mc = d.mc_number.trim();
  if (!mc) throw new Error('Give the new MC Number — it comes from the contract, not from here.');
  if (await contractNumberExists(mc)) {
    throw new Error(`MC Number ${mc} already exists. Renewing into it would merge two contracts.`);
  }
  if (!d.contract_start) throw new Error('The new contract needs a start date.');
  // THE PERIOD IN MONTHS IS REQUIRED, as on the contract form (2026-10-02):
  // without it there is no end date to work out, and the end is no longer typed.
  if (d.contract_months == null || !(d.contract_months > 0)) {
    throw new Error('Give the new contract its Period (Months) — the end date is worked out from it.');
  }
  if (!d.serials.length) throw new Error('Tick at least one machine to carry over.');

  // EVERY RATE IS CHECKED BEFORE ANYTHING IS WRITTEN. The header goes in first
  // (see the note above), so a rate that turns out to be unreadable halfway
  // down the machines would leave a real contract carrying some of its prices
  // and not others — and a contract that exists is much harder to walk back
  // than one that was refused. A blank is fine and means "price it later"; a
  // value that is not a number is not.
  const rateFor = (serial: string): number | null => {
    const raw = (d.rates ?? {})[serial];
    if (raw == null || String(raw).trim() === '') return null;
    const n = Number(String(raw).trim());
    if (!Number.isFinite(n)) throw new Error(`Rate for ${serial} is not a number: "${raw}"`);
    if (n < 0) throw new Error(`Rate for ${serial} cannot be negative.`);
    return n;
  };
  for (const sn of d.serials) rateFor(sn);

  await saveHeader('contract', {
    mc_number: mc,
    entry_at: todayLocal(),
    party_name: from.party_name ?? null,
    contract_type: d.contract_type || null,
    // THE LINK BACK. Without it a renewal is just another contract that happens
    // to follow, and "what did this machine used to be on?" has no answer.
    prev_mc_number: str(from.mc_number) || null,
    contract_start: d.contract_start,
    contract_end: d.contract_end || null,
    contract_years: d.contract_years,
    contract_months: d.contract_months,
    pm_visits_total: from.pm_visits_total ?? null,
    payment_schedule: from.payment_schedule ?? null,
    bill_generate_at: from.bill_generate_at ?? null,
    // THE TENDER GOES WITH IT (0559): the same scheme, and the name the
    // renewal was given (the old one unless somebody changed it).
    tender_scheme: str(from.tender_scheme) || null,
    tender_name: (d.tender_name ?? str(from.tender_name)).trim() || null,
  });

  const keep = new Set(d.serials);
  const carried = items.filter((i) => keep.has(str(i.serial_number)));
  let machines = 0;
  for (const it of carried) {
    await saveItem('contract', mc, {
      product_code: it.product_code ?? null,
      product_name: it.product_name ?? null,
      serial_number: it.serial_number ?? null,
      present_item_status: it.present_item_status ?? null,
      // The item's own history of where it came from.
      last_contract_number: str(from.mc_number) || null,
      last_contract_end: from.contract_end ?? null,
      sa_number: it.sa_number ?? null,
      sa_end_date: it.sa_end_date ?? null,
      // Dates, type and period are left EMPTY so each machine follows the new
      // header — the whole point of the header/item inheritance.
      //
      // THE MONEY IS THE ONE THING TAKEN FROM THE DRAFT AND NEVER FROM `it`.
      // `it` is the machine on the OLD contract and its rate is last year's
      // price; copying it is the thing this flow has always refused, because a
      // figure carried forward silently is a price nobody agreed that looks
      // exactly like one they did. What goes in is what somebody entered in the
      // renewal panel, and when they entered nothing, null — the old default.
      //
      // Tax and total are DERIVED, through the same two functions the contract
      // form uses. Restating "18%" here would be a second copy of the pricing
      // rule, and the two would part company the first time the rate changed.
      ...(() => {
        const rate = rateFor(str(it.serial_number));
        return rate === null
          ? { rate: null, item_tax_amount: null, total_after_tax: null }
          : { rate, item_tax_amount: itemTaxAmount(rate), total_after_tax: totalAfterTax(rate) };
      })(),
    });
    machines += 1;
  }
  return { mc_number: mc, machines };
}

// ===========================================================================
// CONVERT A WARRANTY INTO A CONTRACT (the user, 2026-10-02: "Give a Provision
// to convert the Warranty into a Contract - Can you map it to the Respective
// fields + Add the Products to the List").
//
// THE SAME SHAPE AS A RENEWAL, from the other register: the facts the sale
// already holds are carried, the ones a sale cannot know are asked for.
//
//   carried   Party Name; each machine's Product Code, Product Name and
//             Serial Number; the SA Number and that machine's warranty end on
//             the contract line (sa_number, sa_end_date -- the columns the
//             AppSheet sheet kept for exactly this history).
//   proposed  Contract Start = the day after the warranty ends, so cover runs
//             on without a gap or an overlap (CW-010). Editable.
//   asked     MC Number (the next in the series offered, not reserved),
//             Contract Type, Period (Months), PM Visits (Total), Payment
//             Schedule, Bill Generate At -- the contract form's own required
//             fields, refused here by the same rule -- and a rate per machine,
//             optional, never invented: a sale has no service price to carry.
//
// End date and years are WORKED OUT, through `deriveHeader`, exactly as the
// contract form works them out, so a converted contract and a typed one
// cannot disagree about when the cover ends.
// ===========================================================================
export interface ConversionDraft {
  mc_number: string;
  contract_type: string;
  contract_start: string;
  contract_months: number | null;
  pm_visits_total: number | null;
  payment_schedule: string;
  bill_generate_at: string;
  serials: string[];
  rates: Record<string, string>;
}

/** A machine line's warranty end: its own if pinned, else the sale's. */
const itemWarrantyEnd = (sale: Row, it: Row): string =>
  str(it.warranty_end || sale.warranty_end).slice(0, 10);

/** What a conversion of `sale` would look like before anybody edits it. */
export function proposeConversion(sale: Row, items: Row[]): ConversionDraft {
  const end = str(sale.warranty_end).slice(0, 10);
  return {
    mc_number: '',
    // NOT GUESSED (CW-008): CMC and AMC are different promises.
    contract_type: '',
    contract_start: end ? dayAfter(end) : todayLocal(),
    contract_months: null,
    pm_visits_total: null,
    payment_schedule: '',
    bill_generate_at: '',
    // Every machine with a serial, ticked to start with; one without a serial
    // is not a machine a contract can cover.
    serials: items.map((i) => str(i.serial_number)).filter(Boolean),
    rates: {},
  };
}

/** The contract this draft would write: the header, with end and years worked out. */
export function conversionHeader(sale: Row, d: ConversionDraft): Row {
  const base: Row = {
    mc_number: d.mc_number.trim(),
    entry_at: todayLocal(),
    party_name: sale.party_name ?? null,
    contract_type: d.contract_type || null,
    contract_start: d.contract_start,
    contract_months: d.contract_months,
    pm_visits_total: d.pm_visits_total,
    payment_schedule: d.payment_schedule || null,
    bill_generate_at: d.bill_generate_at || null,
  };
  const months = d.contract_months;
  return {
    ...base,
    contract_years: periodYears(months),
    contract_end: periodEnd(d.contract_start, months) || null,
  };
}

/** What a contract machine line carries over from a sale machine line. */
export function conversionItem(sale: Row, it: Row): Row {
  return {
    product_code: it.product_code ?? null,
    product_name: it.product_name ?? null,
    serial_number: it.serial_number ?? null,
    sa_number: str(sale.sa_number) || null,
    sa_end_date: itemWarrantyEnd(sale, it) || null,
    // Dates, type and period left EMPTY so the machine follows the contract.
  };
}

/** The suggestion for PM Visits (Total), from the months -- the form's rule. */
export const suggestedContractPmVisits = (months: number | null): number | null =>
  contractPmVisits(months);

/** Contracts that already carry a machine from this sale, so converting twice
 *  is a decision rather than an accident. */
export async function contractsFromSale(sa: string): Promise<string[]> {
  if (!sa) return [];
  const { data, error } = await client().from('contract_items')
    .select('mc_number').eq('sa_number', sa).limit(1000);
  if (error) throw new Error(error.message);
  return [...new Set((data ?? []).map((r) => str((r as Row).mc_number)).filter(Boolean))];
}

/** The machines of a sale that are now with a DIFFERENT customer, by serial,
 *  each with the customer who has it. Asked of machine_current_party() — the
 *  database's own rule (latest dated sale or transfer) — a few machines at a
 *  time. A failed read THROWS: a list that could not be checked must not be
 *  offered as though it had been. */
export async function machinesWithAnotherCustomer(sale: Row, items: Row[]): Promise<Map<string, string>> {
  const away = new Map<string, string>();
  const todo = items.filter((i) => str(i.serial_number));
  for (let k = 0; k < todo.length; k += 8) {
    await Promise.all(todo.slice(k, k + 8).map(async (it) => {
      const { data, error } = await client().rpc('machine_current_party', {
        p_item_name: str(it.product_name), p_serial: str(it.serial_number),
      });
      if (error) throw new Error(`Could not check who has ${str(it.serial_number)}: ${error.message}`);
      if (withAnotherCustomer(sale.party_name, data)) away.set(str(it.serial_number), str(data).trim());
    }));
  }
  return away;
}

export async function convertWarrantyToContract(
  sale: Row, items: Row[], d: ConversionDraft,
): Promise<{ mc_number: string; machines: number }> {
  const mc = d.mc_number.trim();
  if (!mc) throw new Error('Give the MC Number for the new contract.');
  if (!d.contract_start) throw new Error('The new contract needs a start date.');
  // THE CONTRACT FORM'S REQUIRED FIELDS, refused by the same rule and named
  // together (FRS-220.4).
  const header = conversionHeader(sale, d);
  const missing = missingRequired(CONTRACT.headerFields, header);
  if (missing.length) throw new Error(`Fill in ${missing.join(', ')} — ${missing.length === 1 ? 'it is' : 'they are'} required on a contract.`);
  if (!d.serials.length) throw new Error('Tick at least one machine to put on the contract.');
  // ASKED AGAIN AT THE WRITE, not only when the panel opened: a transfer
  // recorded meanwhile, or a draft that never went through the panel, must not
  // put another customer's machine on this customer's contract.
  const ticked = new Set(d.serials);
  const away = await machinesWithAnotherCustomer(sale, items.filter((i) => ticked.has(str(i.serial_number))));
  if (away.size) {
    throw new Error(`${[...away.keys()].join(', ')}: ${TRANSFERRED_AWAY} — untick ${away.size === 1 ? 'it' : 'them'}; `
      + `${away.size === 1 ? 'it is' : 'they are'} not ${str(sale.party_name) || 'this customer'}'s to put on a contract.`);
  }
  if (await contractNumberExists(mc)) {
    throw new Error(`MC Number ${mc} already exists. Converting into it would merge two contracts.`);
  }
  // Every rate checked before anything is written, as on a renewal.
  const rateFor = (serial: string): number | null => {
    const raw = (d.rates ?? {})[serial];
    if (raw == null || String(raw).trim() === '') return null;
    const n = Number(String(raw).trim());
    if (!Number.isFinite(n)) throw new Error(`Rate for ${serial} is not a number: "${raw}"`);
    if (n < 0) throw new Error(`Rate for ${serial} cannot be negative.`);
    return n;
  };
  for (const sn of d.serials) rateFor(sn);

  await saveHeader('contract', header);
  const keep = new Set(d.serials);
  let machines = 0;
  for (const it of items.filter((i) => keep.has(str(i.serial_number)))) {
    const rate = rateFor(str(it.serial_number));
    await saveItem('contract', mc, {
      ...conversionItem(sale, it),
      ...(rate === null
        ? { rate: null, item_tax_amount: null, total_after_tax: null }
        : { rate, item_tax_amount: itemTaxAmount(rate), total_after_tax: totalAfterTax(rate) }),
    });
    machines += 1;
  }
  return { mc_number: mc, machines };
}
