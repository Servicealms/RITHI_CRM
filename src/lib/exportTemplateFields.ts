// ===========================================================================
// WHAT EACH REPORT CAN PUT INTO AN UPLOADED TEMPLATE (xlsxTemplate.ts): every
// column the report knows, by the headings it answers to. A template column is
// filled when its heading matches one of these (case, spaces and punctuation
// ignored); any other heading is left empty and named to the person exporting.
//
// Kept apart from the screens so `check:xlsx-template` can read it in node.
// ===========================================================================
import type { TemplateField } from './xlsxTemplate';
import { R050_COLUMNS } from './ffrRegisterXlsx';
import { FFR_COLUMNS, FFR_LIVE_COLUMNS } from './ffr';
import { DCCR_EXPORT_COLUMNS } from './dccr';

/** The report keys Admin Config -> Export templates stores templates under. */
export const TEMPLATE_REPORT = {
  ffrRegister: 'field_failure_register',
  dccr: 'dccr',
} as const;

const SERIAL_HEADINGS = ['S.No', 'Sl. NO', 'Sl No', 'S No', 'Sr No', 'Sr. No'];
const serial: TemplateField = { headers: SERIAL_HEADINGS, value: (_r, i) => i };

// ---- Field Failure Register -------------------------------------------------
const FFR_DATES = new Set(['ffr_date', 'crn_date', 'installation_date', 'call_solved_at']);
const FFR_ALIASES: Record<string, string[]> = {
  ucn: ['UC Number', 'UCN', 'CRN No.'],
  capa_status: ['CAPA Status (Closed=ü )', 'CAPA Status (Closed=ü)'],
  ffr_no: ['FFR NO', 'FFR No.', 'FFR Number'],
  cover: ['WGP/OGP/AMC/CMC', 'Equipment status', 'Cover'],
  product_serial: ['Serial No', 'SERIAL No.', 'Product Serial'],
};
export const FFR_REGISTER_FIELDS: TemplateField[] = [
  serial,
  ...[...R050_COLUMNS.filter((c) => c.kind !== 'no').map((c) => ({ key: c.key, header: c.header })),
    ...FFR_COLUMNS, ...FFR_LIVE_COLUMNS]
    .map((c): TemplateField => ({
      headers: [c.header, ...(FFR_ALIASES[c.key] ?? [])],
      value: (r) => r[c.key],
      date: FFR_DATES.has(c.key),
    })),
];

// ---- Daily Complaint Review Register (rows from toExportRow) ----------------
const DCCR_DATES = new Set(['updated_date', 'reg_date', 'complaint_date', 'warranty_start',
  'review1_at', 'review2_at', 'review3_at', 'last_visit_at']);
const DCCR_ALIASES: Record<string, string[]> = {
  sl_no: SERIAL_HEADINGS,
  ucn: ['UCN', 'CRN NO'],
  serial: ['Serial No', 'Product S. No'],
};
export const DCCR_FIELDS: TemplateField[] = DCCR_EXPORT_COLUMNS.map((c): TemplateField => ({
  headers: [c.header, ...(DCCR_ALIASES[c.key] ?? [])],
  value: (r) => r[c.key],
  date: DCCR_DATES.has(c.key),
}));
