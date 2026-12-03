// Checks for src/lib/xlsxTemplate.ts -- filling an uploaded Excel template
// (the user, 2026-12-02: "if I upload the Template, I should get the output in
// that format"). Runs against the R/SER/050 template kept in docs/templates.
// `npm run check:xlsx-template`.
import { readFileSync } from 'fs';
import { fillXlsxTemplate, unzip, templateDateSerial, headingKey } from '../src/lib/xlsxTemplate';
import { FFR_REGISTER_FIELDS, DCCR_FIELDS } from '../src/lib/exportTemplateFields';
import { buildFfrRegisterXlsx } from '../src/lib/ffrRegisterXlsx';

let fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) { console.log(`  ✗ ${label}\n      got  ${g}\n      want ${w}`); fail++; }
  else console.log(`  ✓ ${label}`);
};
const dec = new TextDecoder();

(async () => {
  const tpl = new Uint8Array(readFileSync('docs/templates/R-SER-050_Field_Failure_Register_Mar_2016.xlsx'));
  const rows = [
    { ucn: '0012345', crn_date: '2026-11-03', ffr_no: 'FFR - 57/26', ffr_date: '2026-11-04', customer_name: 'A & <B>', product_serial: '00219' },
    { ucn: 'X2', ffr_no: 'FFR - 56/26', ffr_date: '2026-11-01', remarks: '03-Nov-2026 was the visit' },
  ];

  console.log('\n-- the heading row is FOUND, under the title band --');
  const r = await fillXlsxTemplate(tpl, FFR_REGISTER_FIELDS, rows);
  eq('headings are row 3 of R/SER/050', r.headerRow, 3);
  eq('every R/SER/050 heading is known', r.unknown, []);

  const parts = await unzip(r.bytes);
  const sheet = dec.decode(parts.get('xl/worksheets/sheet1.xml')!);
  console.log('\n-- the template is kept --');
  eq('the logo is still there', parts.has('xl/media/image1.png'), true);
  eq('the band merges are kept', ['A1:A2', 'B1:P1', 'Q1:S2', 'B2:P2'].every((m) => sheet.includes(`ref="${m}"`)), true);
  eq('the footer is kept', sheet.includes('TMPL No: R/SER/50'), true);
  eq('rows 1-3 are the template\'s, the data starts at 4', /<row r="4"[^>]*><c r="A4"[^>]*><v>1<\/v>/.test(sheet), true);
  eq('the template\'s 1,000 empty rows are gone', sheet.includes('<row r="999"'), false);

  console.log('\n-- values --');
  eq('a serial number keeps its leading zeros (text)', sheet.includes('<t xml:space="preserve">00219</t>'), true);
  eq('S.No counts from 1', /<c r="A5"[^>]*><v>2<\/v>/.test(sheet), true);
  eq('a date is a NUMBER (an Excel date)', /<c r="E4" s="\d+"><v>46330<\/v><\/c>/.test(sheet), true);
  eq('text is escaped', sheet.includes('A &amp; &lt;B&gt;'), true);
  eq('text that BEGINS with a date stays text', sheet.includes('03-Nov-2026 was the visit'), true);
  const styles = dec.decode(parts.get('xl/styles.xml')!);
  eq('a dd-mmm-yyyy format was added for the date cells', /formatCode="dd-mmm-yyyy"/.test(styles), true);

  console.log('\n-- dates the screens formatted are read back as dates --');
  eq('dd-Mmm-yyyy', templateDateSerial('04-Nov-2026'), 46330);
  eq('dd-Mmm-yyyy HH:mm:ss', templateDateSerial('04-Nov-2026 12:00:00'), 46330.5);
  eq('ISO', templateDateSerial('2026-11-04'), 46330);
  eq('a part code is not a date', templateDateSerial('MP-010'), null);
  eq('31-Feb is not a date', templateDateSerial('31-Feb-2026'), null);

  console.log('\n-- headings are matched on letters and digits --');
  eq('case, spaces and punctuation ignored', headingKey(' Product S. No '), headingKey('PRODUCT S NO'));
  eq('DCCR "SERIAL No." is the machine serial, not the row number',
    DCCR_FIELDS.find((f) => f.headers.some((h) => headingKey(h) === 'serialno'))?.headers[0], 'SERIAL No.');

  console.log('\n-- a template with no known headings is refused, not filled wrong --');
  let msg = '';
  try { await fillXlsxTemplate(buildFfrRegisterXlsx([]), DCCR_FIELDS, []); } catch (e) { msg = String(e); }
  eq('says it cannot be filled', /cannot be filled/.test(msg), true);

  console.log('\n-- only the chosen columns (the user, 2026-12-03: "Only the selected Columns in the template format") --');
  {
    // S.No and two more of R/SER/050's columns: the rest are removed and
    // these move left, with their widths; the band's merges shrink with them.
    const only = [FFR_REGISTER_FIELDS[0], FFR_REGISTER_FIELDS[2], FFR_REGISTER_FIELDS[5]];
    const k = await fillXlsxTemplate(tpl, FFR_REGISTER_FIELDS, rows, { only });
    const kp = await unzip(k.bytes);
    const ks = dec.decode(kp.get('xl/worksheets/sheet1.xml')!);
    const head = /<row r="3"[^>]*>([\s\S]*?)<\/row>/.exec(ks)?.[1] ?? '';
    eq('the heading row has three cells, A to C', [...head.matchAll(/<c r="([A-Z]+)3"/g)].map((m) => m[1]), ['A', 'B', 'C']);
    eq('a data row has three cells', [...(/<row r="4"[^>]*>([\s\S]*?)<\/row>/.exec(ks)?.[1] ?? '').matchAll(/<c r="([A-Z]+)4"/g)].length, 3);
    eq('three column widths', (/<cols>([\s\S]*?)<\/cols>/.exec(ks)?.[1].match(/<col\b/g) ?? []).length, 3);
    eq('no cell beyond column C', /<c r="[D-Z][0-9]+"/.test(ks), false);
    eq('no merge reaches beyond column C', [...ks.matchAll(/<mergeCell ref="([^"]*)"/g)].every((m) => !/[D-Z]\d/.test(m[1])), true);
    eq('the logo and the footer stay', kp.has('xl/media/image1.png') && ks.includes('TMPL No: R/SER/50'), true);
    let none = '';
    try { await fillXlsxTemplate(tpl, FFR_REGISTER_FIELDS, rows, { only: [DCCR_FIELDS[0]] }); } catch (e) { none = String(e); }
    eq('choosing nothing the template has is refused', /None of the chosen columns/.test(none), true);
  }

  console.log(fail ? `\n${fail} FAILED\n` : '\nall passed\n');
  process.exit(fail ? 1 : 0);
})();
