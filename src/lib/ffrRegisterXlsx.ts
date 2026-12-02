// ===========================================================================
// THE FIELD FAILURE REGISTER, EXPORTED IN ITS OWN FORMAT -- R/SER/050.
//
// The user, 2026-12-02 (uploading R-SER-050 Field Failure Register Mar 2016):
// "During Export, I should get the Download in this format." So the workbook is
// THEIR template -- the logo, the merged band ("AIR LIQUIDE MEDICAL SYSTEMS
// PVT.LTD / SERVICE", "FIELD FAILURE REGISTER", "PAGE NO :"), the 19 column
// headings in row 3, the column widths and the footer -- with one row per FFR
// from row 4, in the order the screen shows them.
//
// Nothing of the template is re-typed here: its parts are kept verbatim in
// ffrRegisterTemplate.ts. Dates go in as Excel dates (serial + dd-mmm-yyyy), a
// number as a number, everything else as text -- the standing export rules.
// ===========================================================================
import { zipStore, enc, xmlText, download } from './zip';
import { excelSerial, todayLocal } from './dates';
import { R050_PARTS, R050_SHEET_HEAD, R050_SHEET_TAIL, R050_LOGO_B64 } from './ffrRegisterTemplate';

type Kind = 'no' | 'text' | 'long' | 'date';
/** The template's 19 columns, A..S, and the register field each one shows. */
export const R050_COLUMNS: { col: string; header: string; key: string; kind: Kind }[] = [
  { col: 'A', header: 'S.No', key: '', kind: 'no' },
  { col: 'B', header: 'CRN NO', key: 'ucn', kind: 'text' },
  { col: 'C', header: 'CRN Date', key: 'crn_date', kind: 'date' },
  { col: 'D', header: 'FFR NO: (No/Yr)', key: 'ffr_no', kind: 'text' },
  { col: 'E', header: 'FFR Date', key: 'ffr_date', kind: 'date' },
  { col: 'F', header: 'Customer Name', key: 'customer_name', kind: 'text' },
  { col: 'G', header: 'Place', key: 'place', kind: 'text' },
  { col: 'H', header: 'Product Name', key: 'product_name', kind: 'text' },
  { col: 'I', header: 'WGP/ OGP/ AMC', key: 'cover', kind: 'text' },
  { col: 'J', header: 'Product S. No', key: 'product_serial', kind: 'text' },
  { col: 'K', header: 'Installation Date', key: 'installation_date', kind: 'date' },
  { col: 'L', header: 'Problem reported by customer', key: 'problem_reported', kind: 'long' },
  { col: 'M', header: 'Service Dept Observation', key: 'service_observation', kind: 'long' },
  { col: 'N', header: 'Problem Status', key: 'problem_status', kind: 'long' },
  { col: 'O', header: 'CAPA(if Reqd) Responsibility', key: 'capa_responsibility', kind: 'text' },
  { col: 'P', header: 'CAPA NO: F<No>/Yr', key: 'capa_no', kind: 'text' },
  { col: 'Q', header: 'CAPA Status (Closed=ü )', key: 'capa_status', kind: 'text' },
  { col: 'R', header: 'Remarks', key: 'remarks', kind: 'long' },
  { col: 'S', header: 'FFR STATUS', key: 'ffr_status', kind: 'text' },
];

// The template's cell styles: 15 = column A's data cell, 16 = every other data
// cell; 17 / 18 are the two appended (date; long text).
const STYLE: Record<Kind, number> = { no: 15, text: 16, long: 18, date: 17 };

function cell(ref: string, kind: Kind, v: unknown): string {
  const s = STYLE[kind];
  if (kind === 'no' && typeof v === 'number') return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
  if (kind === 'date') {
    const n = excelSerial(v);
    if (n != null) return `<c r="${ref}" s="${s}"><v>${n}</v></c>`;
  }
  const text = String(v ?? '');
  if (!text) return `<c r="${ref}" s="${s}"/>`;
  return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xmlText(text)}</t></is></c>`;
}

export function buildFfrRegisterXlsx(rows: Record<string, unknown>[]): Uint8Array {
  const body = rows.map((r, i) => {
    const n = i + 4;   // rows 1-3 are the template's band and headings
    return `<row r="${n}">`
      + R050_COLUMNS.map((c) => cell(`${c.col}${n}`, c.kind, c.kind === 'no' ? i + 1 : r[c.key])).join('')
      + '</row>';
  }).join('');
  const logo = Uint8Array.from(atob(R050_LOGO_B64), (ch) => ch.charCodeAt(0));
  return zipStore([
    ...Object.entries(R050_PARTS).map(([path, xml]) => ({ path, data: enc(xml) })),
    { path: 'xl/worksheets/sheet1.xml', data: enc(R050_SHEET_HEAD + body + R050_SHEET_TAIL) },
    { path: 'xl/media/image1.png', data: logo },
  ]);
}

export function ffrRegisterDownload(rows: Record<string, unknown>[]): void {
  download(`R-SER-050 Field Failure Register ${todayLocal()}.xlsx`, buildFfrRegisterXlsx(rows),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
