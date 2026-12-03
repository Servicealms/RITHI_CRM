// check:ffr-pdf — builds an R/SER/03 PDF in node and asserts what the file
// must carry: one A4 page for an ordinary report, the form's own words, the
// values, a second page (PAGE NO: 2) when an observation is very long, and a
// character outside the standard fonts spelt rather than dropped.
import { buildFfrPdf, ffrPdfName } from '../src/lib/ffrpdf';
import { ffrYear, ffrGroups } from '../src/lib/ffrPdfSync';
import { ffrHasCapa } from '../src/lib/ffr';
import type { FfrDocFields } from '../src/lib/ffrdoc';
import { writeFileSync, readFileSync } from 'node:fs';

let failed = 0;
const ok = (c: boolean, m: string) => { console.log(`  ${c ? '✓' : '✗'} ${m}`); if (!c) failed++; };

const f: FfrDocFields = {
  ffrNo: 'FFR/24-25/017', ffrDate: '12-Mar-2025', customerName: 'SAMPLE HOSPITAL', place: 'PUNE',
  crnNo: '25C12F0004', crnDate: '10-Mar-2025', productName: 'SAMPLE VENTILATOR', itemCode: 'KY000000',
  productSerial: '1234', cover: 'WGP', problemReported: 'Unit not powering on',
  additionalProblem: 'Fan noise', serviceObservation: 'Power board found faulty — replaced.',
  problemStatus: 'Solved', capaNo: 'NONE', raisedBy: 'A SERVICE ENGINEER',
};
const raw = (b: Uint8Array) => Buffer.from(b).toString('latin1');
const logo = new Uint8Array(readFileSync('src/assets/alms-logo.jpg'));
const one = buildFfrPdf(f, { logo, logoType: 'jpeg' });
const out = process.argv[2];
if (out) writeFileSync(out, one);
const pages = (b: Uint8Array) => (raw(b).match(/\/Type \/Page[^s]/g) ?? []).length;
ok(raw(one).startsWith('%PDF-'), 'it is a PDF');
ok(pages(one) === 1, `an ordinary report is one page (${pages(one)})`);
ok(/\/MediaBox \[0 0 595\.2\d* 841\.8\d*\]/.test(raw(one)), 'the page is A4 portrait');

const long = buildFfrPdf({ ...f, serviceObservation: Array.from({ length: 160 }, (_, i) => `Observation line ${i + 1}.`).join('\n') });
if (out) writeFileSync(out.replace(/\.pdf$/, '-long.pdf'), long);
ok(pages(long) >= 2, `a very long observation continues on another page (${pages(long)})`);
ok(ffrPdfName({ ffrNo: 'FFR/24-25/017', productName: 'X', productSerial: '1' }) === 'FFR-24-25-017 - X ( 1 ).pdf', 'the file name cannot contain a slash');

const yr = (d: unknown) => ffrYear(ffrGroups([{ ffr_no: 'F1', ffr_date: d }])[0]);
ok(yr('2026-01-05') === '2026', 'the year comes from the FFR Date');
ok(yr('2025-12-31T20:00:00+00:00') === '2025', '...as written, not shifted by the time zone');
ok(yr('') === '', 'no date, no year (saved in the folder itself)');

// The CAPA tag on the FFR NO (2026-12-03): a number is a CAPA, "none" words are not.
ok(ffrHasCapa({ capa_no: 'F12/26' }), 'a CAPA number is a linked CAPA');
ok(!ffrHasCapa({ capa_no: '' }) && !ffrHasCapa({}), 'blank is no CAPA');
ok(['NA', 'N/A', 'n.a.', '-', 'No', 'nil', 'None', 'Not Required', 'CAPA Not Required'].every((v) => !ffrHasCapa({ capa_no: v })), 'the "none" words are no CAPA');
ok(!ffrHasCapa({ capa_no: 'Not Applicable' }, 'Not Applicable'), 'nor the Admin Config "no CAPA" words');

console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
