// ===========================================================================
// AN EXPORT IN THE UPLOADED TEMPLATE'S FORMAT (the user, 2026-12-02: "going
// forward, if I upload the Template, I should get the output in that format").
//
// The newest Excel template uploaded on Admin Config -> Export templates for a
// report is FILLED, not imitated: everything in it is kept as it is -- the
// logo, the title band, merged cells, column widths, fonts, borders, the
// footer, other sheets -- and only the rows under its HEADING ROW are written.
//
//   * THE HEADING ROW is found, not assumed: the row (of the first 20) whose
//     cells match the most of the report's known column headings. So a
//     template with a title band above its headings works, and so does one
//     whose headings are row 1.
//   * EACH COLUMN IS MATCHED BY ITS HEADING TEXT (case, spaces and punctuation
//     ignored), so a template may put the columns in any order, leave some out,
//     or carry columns this app does not know -- those are written EMPTY and
//     named back to the person exporting, never guessed at.
//   * EACH CELL TAKES THE STYLE of the template's first row under the headings
//     in that column. A date is written as an Excel date (a number plus a date
//     format); where the template's cell has no date format, a copy of its
//     style with dd-mmm-yyyy is added, so a date never arrives as text.
//   * Only .xlsx / .xlsm can be filled. A PDF or Word template is the picture
//     of a format, not a workbook, and the caller falls back to its own format.
//
// Pure: no database and no `import.meta.env`, so `check:xlsx-template` can test
// it as behaviour in node.
// ===========================================================================
import { zipStore, enc, xmlText } from './zip';
import { excelSerial } from './dates';

/** One column the report can fill: the headings it answers to, and its value. */
export interface TemplateField {
  /** Headings this field answers to. The first is the report's own. */
  headers: string[];
  /** The row's value, or the row's position (from 1) for a serial-number column. */
  value: (row: Record<string, unknown>, index: number) => unknown;
  /** Treat the value as a date. */
  date?: boolean;
}

export interface FillResult {
  bytes: Uint8Array;
  /** Template headings that matched no field -- written empty. */
  unknown: string[];
  /** The heading row's number in the template (1-based). */
  headerRow: number;
}

// ---------------------------------------------------------------------------
// UNZIP. The browser has DecompressionStream('deflate-raw'); so does node 18+.
// ---------------------------------------------------------------------------
async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function unzip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('This file is not an Excel workbook (.xlsx).');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const out = new Map<string, Uint8Array>();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('The workbook is damaged (central directory).');
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    const lName = dv.getUint16(local + 26, true);
    const lExtra = dv.getUint16(local + 28, true);
    const start = local + 30 + lName + lExtra;
    const raw = bytes.subarray(start, start + csize);
    if (method === 0) out.set(name, raw.slice());
    else if (method === 8) out.set(name, await inflateRaw(raw));
    else throw new Error(`The workbook uses a compression this app cannot read (${method}).`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// SMALL XML HELPERS. The parts are machine-written and regular, so a pattern
// per element is enough -- and works in node, where there is no DOMParser.
// ---------------------------------------------------------------------------
const unescapeXml = (s: string) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&amp;/g, '&');
const attr = (tag: string, name: string): string | null => {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? m[1] : null;
};
const textOf = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1])).join('');

/** Heading text compared on letters and digits alone. */
export const headingKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

const colNum = (letters: string) => [...letters].reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0);
const colName = (n: number) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

// A date the app formatted for a reader -- dd-Mmm-yyyy, with an optional time.
// Anchored at both ends so text that merely BEGINS with a date stays text.
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function displayDateSerial(v: string): number | null {
  const m = /^(\d{2})-([A-Za-z]{3})-(\d{4})(?: (\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(v.trim());
  if (!m) return null;
  const mon = MON.indexOf(m[2].toLowerCase());
  if (mon < 0) return null;
  const day = Date.UTC(Number(m[3]), mon, Number(m[1]));
  const check = new Date(day);
  if (check.getUTCDate() !== Number(m[1])) return null;
  const secs = m[4] ? Number(m[4]) * 3600 + Number(m[5]) * 60 + Number(m[6] ?? 0) : 0;
  return (day - Date.UTC(1899, 11, 30)) / 86400000 + secs / 86400;
}
export function templateDateSerial(v: unknown): number | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return null;
  return displayDateSerial(String(v)) ?? excelSerial(v);
}

// Built-in Excel number formats that are dates or times.
const DATE_BUILTIN = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

/** ONLY THESE COLUMNS (the user, 2026-12-03: "Only the selected Columns in
 *  the template format"): the template's columns whose field is in `only` are
 *  kept, in the template's order and with its widths and styles; every other
 *  column -- a heading matching nothing included -- is removed and the rest
 *  move left. Merges, the filter, validations, conditional formats and
 *  drawings are moved with them; the print area, which names the old width,
 *  is dropped. */
export interface FillOptions { only?: TemplateField[] }

export async function fillXlsxTemplate(
  template: Uint8Array, fields: TemplateField[], rows: Record<string, unknown>[], opts: FillOptions = {},
): Promise<FillResult> {
  const parts = await unzip(template);
  const dec = new TextDecoder();
  const read = (p: string) => { const b = parts.get(p); return b ? dec.decode(b) : null; };

  // THE FIRST SHEET, through the workbook's own relationships.
  const workbook = read('xl/workbook.xml');
  const wbRels = read('xl/_rels/workbook.xml.rels');
  if (!workbook || !wbRels) throw new Error('This file is not an Excel workbook (.xlsx).');
  const firstSheet = /<sheet\b[^>]*>/.exec(workbook)?.[0] ?? '';
  const rid = attr(firstSheet, 'r:id');
  const rel = [...wbRels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((t) => attr(t, 'Id') === rid);
  const target = rel ? attr(rel, 'Target') ?? '' : '';
  const sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  const sheet = read(sheetPath);
  if (!sheet) throw new Error('The template has no worksheet.');

  const shared = (read('xl/sharedStrings.xml') ?? '').match(/<si>[\s\S]*?<\/si>/g)?.map(textOf) ?? [];
  const cellText = (attrs: string, inner: string) => {
    const t = attr(attrs, 't');
    if (t === 's') { const i = Number(/<v>([^<]*)<\/v>/.exec(inner)?.[1]); return shared[i] ?? ''; }
    if (t === 'inlineStr') return textOf(inner);
    return unescapeXml(/<v>([^<]*)<\/v>/.exec(inner)?.[1] ?? '');
  };

  const sdOpen = sheet.search(/<sheetData\b/);
  const sdStart = sdOpen < 0 ? -1 : sheet.indexOf('>', sdOpen) + 1;
  const sdEnd = sheet.indexOf('</sheetData>');
  const selfClosed = sdOpen >= 0 && sheet[sdStart - 2] === '/';
  if (sdOpen < 0 || (!selfClosed && sdEnd < 0)) throw new Error('The template\'s sheet has no cells.');
  const dataXml = selfClosed ? '' : sheet.slice(sdStart, sdEnd);

  type Cell = { col: number; ref: string; attrs: string; inner: string };
  type Row = { r: number; xml: string; open: string; cells: Cell[] };
  const rowsXml: Row[] = [...dataXml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)].map((m) => {
    const open = `<row${m[1]}>`;
    const cells = [...(m[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((c) => {
      const ref = attr(c[1], 'r') ?? '';
      return { col: colNum(/^[A-Z]+/.exec(ref)?.[0] ?? 'A'), ref, attrs: c[1], inner: c[2] ?? '' };
    });
    return { r: Number(attr(m[1], 'r')), xml: m[0], open, cells };
  });

  // THE HEADING ROW: the row of the first 20 that matches the most headings.
  const byKey = new Map<string, TemplateField>();
  // A field's OWN heading (its first) wins over another field's alias: "SERIAL
  // No." is the machine's serial even though "Serial No" can also mean a row
  // number somewhere else.
  for (const f of fields) if (f.headers[0] && !byKey.has(headingKey(f.headers[0]))) byKey.set(headingKey(f.headers[0]), f);
  for (const f of fields) for (const h of f.headers.slice(1)) if (!byKey.has(headingKey(h))) byKey.set(headingKey(h), f);
  // At least two headings, and at least HALF of what the row holds, must be
  // the report's: two shared words ("Remarks", "Problem Status") are not
  // enough to fill one register's sheet with another register's rows.
  let head: Row | null = null; let best = 0;
  for (const row of rowsXml.filter((x) => x.r <= 20)) {
    const texts = row.cells.map((c) => cellText(c.attrs, c.inner).trim()).filter(Boolean);
    const hits = texts.filter((t) => byKey.has(headingKey(t))).length;
    if (hits >= 2 && hits * 2 >= texts.length && hits > best) { best = hits; head = row; }
  }
  if (!head) throw new Error('No row of this template carries the report\'s column headings, so it cannot be filled. Check the template uploaded on Admin Config.');

  const columns = head.cells
    .map((c) => ({ col: c.col, heading: cellText(c.attrs, c.inner).trim() }))
    .filter((c) => c.heading);
  const unknown: string[] = [];
  const onlySet = opts.only ? new Set(opts.only) : null;
  const plan = columns.map((c) => {
    const f = byKey.get(headingKey(c.heading)) ?? null;
    if (!f && !onlySet) unknown.push(c.heading);
    return { ...c, field: f };
  }).filter((p) => !onlySet || (p.field != null && onlySet.has(p.field)));
  if (onlySet && !plan.length) throw new Error('None of the chosen columns is in the template.');

  // WHERE EACH KEPT COLUMN GOES. Without `only` every column stays put.
  const keptCols = onlySet ? plan.map((p) => p.col).sort((a, b) => a - b) : null;
  const newCol = (c: number) => (keptCols ? keptCols.indexOf(c) + 1 : c);
  const isKept = (c: number) => !keptCols || keptCols.includes(c);
  // A range's ends move to the nearest kept column inside it; a range with no
  // kept column left is gone (null).
  const remapRange = (ref: string): string | null => {
    if (!keptCols) return ref;
    const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(ref);
    if (!m) return ref;
    const c1 = colNum(m[1]); const c2 = m[3] ? colNum(m[3]) : c1;
    const lo = keptCols.find((k) => k >= c1); const hi = [...keptCols].reverse().find((k) => k <= c2);
    if (lo == null || hi == null || lo > hi) return null;
    const a = `${colName(newCol(lo))}${m[2]}`;
    return m[3] ? `${a}:${colName(newCol(hi))}${m[4]}` : a;
  };

  // THE STYLE PER COLUMN, from the first row under the headings.
  const sample = rowsXml.find((x) => x.r === head!.r + 1);
  const styleOf = new Map<number, number>();
  for (const c of sample?.cells ?? []) { const s = attr(c.attrs, 's'); if (s != null) styleOf.set(c.col, Number(s)); }

  // STYLES: which xf is a date, and a dd-mmm-yyyy copy where one is needed.
  let styles = read('xl/styles.xml');
  const xfsMatch = styles ? /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles) : null;
  const xfs = xfsMatch ? (xfsMatch[1].match(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g) ?? []) : [];
  const customFmt = new Map<number, string>();
  for (const m of (styles ?? '').matchAll(/<numFmt\b[^>]*\/>/g)) customFmt.set(Number(attr(m[0], 'numFmtId')), attr(m[0], 'formatCode') ?? '');
  const isDateXf = (i: number) => {
    const xf = xfs[i]; if (!xf) return false;
    const id = Number(attr(xf, 'numFmtId') ?? 0);
    if (DATE_BUILTIN.has(id)) return true;
    const code = (customFmt.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]/g, '').toLowerCase();
    return /[dy]/.test(code) || /m{3,}/.test(code);
  };
  let dateFmtId = 0;
  const added: string[] = [];
  const dateCopy = new Map<number, number>();
  const dateStyle = (base: number | undefined): number | undefined => {
    if (!styles || !xfsMatch) return undefined;
    if (base != null && isDateXf(base)) return base;
    const key = base ?? -1;
    if (dateCopy.has(key)) return dateCopy.get(key);
    if (!dateFmtId) dateFmtId = Math.max(163, ...customFmt.keys()) + 1;
    const src = base != null && xfs[base] ? xfs[base] : '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>';
    const copy = src.replace(/\snumFmtId="\d+"/, ` numFmtId="${dateFmtId}"`)
      .replace(/<xf\b/, (m) => (/applyNumberFormat=/.test(src) ? m : `${m} applyNumberFormat="1"`))
      .replace(/applyNumberFormat="0"/, 'applyNumberFormat="1"');
    added.push(copy);
    const idx = xfs.length + added.length - 1;
    dateCopy.set(key, idx);
    return idx;
  };

  // THE DATA ROWS.
  const firstData = head.r + 1;
  const body = rows.map((row, i) => {
    const r = firstData + i;
    const cells = plan.map((p) => {
      const ref = `${colName(newCol(p.col))}${r}`;
      const base = styleOf.get(p.col);
      const v = p.field ? p.field.value(row, i + 1) : '';
      if (v == null || v === '') return base != null ? `<c r="${ref}" s="${base}"/>` : '';
      if (p.field?.date) {
        const n = templateDateSerial(v);
        if (n != null) {
          const s = dateStyle(base);
          return `<c r="${ref}"${s != null ? ` s="${s}"` : ''}><v>${n}</v></c>`;
        }
      }
      const sAttr = base != null ? ` s="${base}"` : '';
      if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${sAttr}><v>${v}</v></c>`;
      return `<c r="${ref}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${xmlText(String(v))}</t></is></c>`;
    }).join('');
    return `<row r="${r}">${cells}</row>`;
  }).join('');

  // The rows above and at the headings, with only the kept columns' cells.
  const kept = rowsXml.filter((x) => x.r <= head!.r).map((x) => {
    if (!keptCols) return x.xml;
    const open = x.open.replace(/\sspans="[^"]*"/, '');
    const cells = x.cells.filter((c) => isKept(c.col)).map((c) => {
      const ref = `${colName(newCol(c.col))}${x.r}`;
      const attrs = c.attrs.replace(/\sr="[^"]*"/, ` r="${ref}"`);
      return c.inner ? `<c${attrs}>${c.inner}</c>` : `<c${attrs}/>`;
    }).join('');
    return `${open}${cells}</row>`;
  }).join('');
  const lastRow = Math.max(head.r, firstData + rows.length - 1);
  const lastCol = Math.max(...plan.map((p) => newCol(p.col)), 1);
  let outSheet = (selfClosed
    ? `${sheet.slice(0, sdOpen)}<sheetData>${kept}${body}</sheetData>${sheet.slice(sdStart)}`
    : `${sheet.slice(0, sdStart)}${kept}${body}${sheet.slice(sdEnd)}`)
    .replace(/<dimension\b[^>]*\/>/, '')
    // A merge below the headings belonged to the template's empty rows.
    .replace(/<mergeCell ref="[A-Z]+(\d+)(?::[A-Z]+\d+)?"\/>/g, (m, r1) => (Number(r1) > head!.r ? '' : m))
    .replace(/<autoFilter ref="[^"]*"/, () => `<autoFilter ref="A${head!.r}:${colName(lastCol)}${lastRow}"`);
  if (keptCols) {
    // Merges above the data, moved or dropped (a merge left one cell wide is no merge).
    outSheet = outSheet.replace(/<mergeCell ref="([^"]*)"\/>/g, (_m, ref: string) => {
      const r = remapRange(ref);
      return r && r.includes(':') && r.split(':')[0] !== r.split(':')[1] ? `<mergeCell ref="${r}"/>` : '';
    });
    // Column widths and styles, one per kept column.
    outSheet = outSheet.replace(/<cols>([\s\S]*?)<\/cols>/, (_m, inner: string) => {
      const defs = [...inner.matchAll(/<col\b[^>]*\/>/g)].map((d) => d[0]);
      const out = keptCols.map((c, i) => {
        const d = defs.find((x) => Number(attr(x, 'min')) <= c && c <= Number(attr(x, 'max')));
        return d ? d.replace(/\smin="\d+"/, ` min="${i + 1}"`).replace(/\smax="\d+"/, ` max="${i + 1}"`) : '';
      }).join('');
      return out ? `<cols>${out}</cols>` : '';
    });
    // Validations and conditional formats follow their cells.
    const sq = (list: string) => list.split(/\s+/).map(remapRange).filter(Boolean).join(' ');
    outSheet = outSheet.replace(/<dataValidation\b[^>]*?sqref="([^"]*)"[^>]*?(?:\/>|>[\s\S]*?<\/dataValidation>)/g,
      (m, list: string) => { const n = sq(list); return n ? m.replace(`sqref="${list}"`, `sqref="${n}"`) : ''; })
      .replace(/<dataValidations\b[^>]*>([\s\S]*?)<\/dataValidations>/, (m, inner: string) => {
        const n = (inner.match(/<dataValidation\b/g) ?? []).length;
        return n ? m.replace(/count="\d+"/, `count="${n}"`) : '';
      })
      .replace(/<conditionalFormatting\b[^>]*?sqref="([^"]*)"[^>]*>[\s\S]*?<\/conditionalFormatting>/g,
        (m, list: string) => { const n = sq(list); return n ? m.replace(`sqref="${list}"`, `sqref="${n}"`) : ''; });
  }
  outSheet = outSheet.replace(/<mergeCells count="\d+">([\s\S]*?)<\/mergeCells>/, (_m, inner: string) => {
    const n = (inner.match(/<mergeCell\b/g) ?? []).length;
    return n ? `<mergeCells count="${n}">${inner}</mergeCells>` : '';
  });

  if (styles && xfsMatch && added.length) {
    const all = [...xfs, ...added];
    styles = styles.replace(xfsMatch[0], `<cellXfs count="${all.length}">${all.join('')}</cellXfs>`);
    if (dateFmtId) {
      const nf = `<numFmt numFmtId="${dateFmtId}" formatCode="dd-mmm-yyyy"/>`;
      styles = /<numFmts\b/.test(styles)
        ? styles.replace(/<numFmts count="(\d+)">/, (_m, c) => `<numFmts count="${Number(c) + 1}">${nf}`)
        : styles.replace(/<fonts\b/, `<numFmts count="1">${nf}</numFmts><fonts`);
    }
  }

  // A calculation chain names cells by position; with the rows rewritten it
  // would point at the wrong ones, so it goes and Excel rebuilds it.
  const out = new Map(parts);
  out.set(sheetPath, enc(outSheet));
  if (keptCols) {
    // The print area names the template's old width.
    out.set('xl/workbook.xml', enc(workbook.replace(/<definedName\b[^>]*name="_xlnm\.Print_Area"[^>]*>[\s\S]*?<\/definedName>/g, '')));
    // A picture anchored to a column moves with it (0-based in a drawing).
    const relsPath = sheetPath.replace(/([^/]+)$/, '_rels/$1.rels');
    const sheetRels = read(relsPath) ?? '';
    for (const m of sheetRels.matchAll(/<Relationship\b[^>]*drawing[^>]*\/>/g)) {
      const t = attr(m[0], 'Target') ?? '';
      const dp = t.startsWith('/') ? t.slice(1) : `xl/${t.replace(/^\.\.\//, '')}`;
      const dx = read(dp);
      if (!dx) continue;
      out.set(dp, enc(dx.replace(/<xdr:col>(\d+)<\/xdr:col>/g, (_x, n: string) => {
        const c = Number(n) + 1;
        const k = keptCols.find((v) => v >= c) ?? keptCols[keptCols.length - 1];
        return `<xdr:col>${newCol(k) - 1}</xdr:col>`;
      })));
    }
  }
  if (styles) out.set('xl/styles.xml', enc(styles));
  if (out.has('xl/calcChain.xml')) {
    out.delete('xl/calcChain.xml');
    out.set('xl/_rels/workbook.xml.rels', enc(wbRels.replace(/<Relationship\b[^>]*calcChain[^>]*\/>/, '')));
    const ct = read('[Content_Types].xml');
    if (ct) out.set('[Content_Types].xml', enc(ct.replace(/<Override\b[^>]*calcChain[^>]*\/>/, '')));
  }
  // [Content_Types].xml first, as Excel writes it.
  const order = ['[Content_Types].xml', ...[...out.keys()].filter((k) => k !== '[Content_Types].xml')];
  return {
    bytes: zipStore(order.map((path) => ({ path, data: out.get(path)! }))),
    unknown,
    headerRow: head.r,
  };
}

/** base64 (as stored in export_templates) to bytes. */
export const base64Bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
