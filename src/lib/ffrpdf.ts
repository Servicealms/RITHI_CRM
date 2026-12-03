// ===========================================================================
// THE FIELD FAILURE REPORT AS A PDF — R/SER/03, drawn.
//
// The user, 2026-12-03: "FFRs should be in PDF format" (they work with PDF and
// Excel, not Word), and of the method: "PDF Library with a Sync would work".
//
// Drawn from THE SAME FORM DEFINITION as the printed page and the Word copy
// (FFR_ROWS, FFR_HEADER, FFR_FOOTER, FFR_ROW_MM in ffrform.ts), at the printed
// page's proportions: A4, the header band at the top, the rows at least the
// template's heights, the footer at the foot of the page. Real text (it can be
// searched and copied), the company's logo and the raiser's signature.
//
// A report too long for one page continues on the next, with the band and the
// footer repeated and PAGE NO counting.
//
// Pure (jsPDF only), so `check:ffr-pdf` can build one in node.
// ===========================================================================
import { jsPDF } from 'jspdf';
import { FFR_ROWS, FFR_ROW_MM, FFR_HEADER, FFR_FOOTER, FFR_GRID, ffrCellValue, ffrProblemText, type FfrCell } from './ffrform';
import type { FfrDocFields } from './ffrdoc';

const PAGE_W = 210;
const SIDE = 22.9, TOP = 12.7;
const CONTENT_W = PAGE_W - 2 * SIDE;
const BODY_BOTTOM = 262;            // rows stop here; the footer sits below
const PAD = 1.6;                    // inside a box
const PT = 0.3528;                  // mm per point
const FONT = 11;                    // the form's 11 pt Times
const LINE = FONT * 1.25 * PT;      // ≈ 4.85 mm
const LEFT_W = CONTENT_W * FFR_GRID.left / (FFR_GRID.left + FFR_GRID.right);

// The standard PDF fonts carry Latin-1 only; anything else is spelt plainly
// rather than drawn as a wrong glyph.
const plain = (s: string) => String(s ?? '')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
  .replace(/…/g, '...').replace(/\t/g, ' ')
  .replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '?');

interface Opts { logo?: Uint8Array | null; logoType?: 'jpeg' | 'png'; signature?: string }

export function buildFfrPdf(f: FfrDocFields, opts: Opts = {}): Uint8Array<ArrayBuffer> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  doc.setLineWidth(0.25);
  doc.setDrawColor(0);
  doc.setTextColor(0);
  let page = 1;
  const logo = opts.logo ?? f.logo ?? null;
  const logoType = opts.logoType ?? f.logoType;

  const setFont = (bold: boolean, size = FONT) => { doc.setFont('times', bold ? 'bold' : 'normal'); doc.setFontSize(size); };

  // ---- the header band: logo | organisation over title | page number --------
  const band = (): number => {
    const w1 = CONTENT_W * 0.21, w3 = CONTENT_W * 0.17, w2 = CONTENT_W - w1 - w3;
    const h1 = 12, h2 = 7, x = SIDE, y = TOP;
    doc.rect(x, y, CONTENT_W, h1 + h2);
    doc.line(x + w1, y, x + w1, y + h1 + h2);
    doc.line(x + w1 + w2, y, x + w1 + w2, y + h1 + h2);
    doc.line(x + w1, y + h1, x + w1 + w2, y + h1);
    if (logo && logo.length) {
      try {
        const fmt = logoType === 'png' ? 'PNG' : 'JPEG';
        const p = doc.getImageProperties(logo);
        const k = Math.min((w1 - 3) / p.width, (h1 + h2 - 3) / p.height);
        const iw = p.width * k, ih = p.height * k;
        doc.addImage(logo, fmt, x + (w1 - iw) / 2, y + (h1 + h2 - ih) / 2, iw, ih);
      } catch { /* a logo that cannot be read costs the logo, nothing else */ }
    }
    setFont(true);
    doc.text([FFR_HEADER.org, FFR_HEADER.dept], x + w1 + w2 / 2, y + h1 / 2, { align: 'center', baseline: 'middle', lineHeightFactor: 1.2 });
    doc.text(FFR_HEADER.title, x + w1 + w2 / 2, y + h1 + h2 / 2, { align: 'center', baseline: 'middle' });
    doc.text(`${FFR_HEADER.pageLabel} ${page}`, x + w1 + w2 + w3 / 2, y + (h1 + h2) / 2, { align: 'center', baseline: 'middle' });
    return y + h1 + h2 + 8;          // the template's gap under the band
  };

  // ---- the footer, centred at the foot of every page -------------------------
  const footer = () => {
    setFont(false, 8);
    const lines = doc.splitTextToSize(plain(FFR_FOOTER.notice), CONTENT_W) as string[];
    doc.text(lines, PAGE_W / 2, 270, { align: 'center', lineHeightFactor: 1.2 });
    setFont(false, 10);
    doc.text(FFR_FOOTER.tmpl, PAGE_W / 2, 270 + lines.length * 8 * 1.2 * PT + 3, { align: 'center' });
  };

  // ---- measuring and drawing one labelled value ------------------------------
  // The label in bold, the value after it in plain text, wrapped inside the box
  // with its continuation lines under the value rather than under the label.
  const labelled = (cell: FfrCell, value: string, width: number) => {
    setFont(true);
    const label = plain(cell.label);
    const lw = label.trim() ? doc.getTextWidth(label) : 0;
    setFont(false);
    const room = Math.max(20, width - 2 * PAD - lw);
    const lines = value ? (doc.splitTextToSize(plain(value), room) as string[]) : [];
    return { label, lw, lines, height: Math.max(1, lines.length) * LINE };
  };
  const drawLabelled = (m: ReturnType<typeof labelled>, x: number, yTop: number) => {
    const base = yTop + LINE * 0.78;
    if (m.label.trim()) { setFont(true); doc.text(m.label, x + PAD, base); }
    setFont(false);
    m.lines.forEach((l, i) => doc.text(l, x + PAD + m.lw, base + i * LINE));
  };

  let y = band();
  footer();
  const room = (h: number) => {
    if (y + h <= BODY_BOTTOM) return;
    doc.addPage(); page += 1;
    y = band();
    footer();
  };

  for (const r of FFR_ROWS) {
    if (r.kind === 'section') {
      const h = Math.max(FFR_ROW_MM.section, LINE + 2 * PAD);
      room(h);
      doc.rect(SIDE, y, CONTENT_W, h);
      setFont(true);
      doc.text(plain(r.title), SIDE + PAD, y + h / 2, { baseline: 'middle' });
      y += h;
      continue;
    }
    if (r.kind === 'pair') {
      const a = labelled(r.left, ffrCellValue(f, r.left.key), LEFT_W);
      const b = labelled(r.right, ffrCellValue(f, r.right.key), CONTENT_W - LEFT_W);
      const inner = Math.max(a.height, b.height);
      const h = Math.max(FFR_ROW_MM.pair, inner + 2 * PAD);
      room(h);
      doc.rect(SIDE, y, LEFT_W, h);
      doc.rect(SIDE + LEFT_W, y, CONTENT_W - LEFT_W, h);
      // Vertically centred, as the template sets these boxes.
      drawLabelled(a, SIDE, y + (h - a.height) / 2);
      drawLabelled(b, SIDE + LEFT_W, y + (h - b.height) / 2);
      y += h;
      continue;
    }
    if (r.kind === 'block') {
      const text = r.key === 'problemReported' ? ffrProblemText(f) : ffrCellValue(f, r.key);
      setFont(false);
      const lines = text ? (doc.splitTextToSize(plain(text), CONTENT_W - 2 * PAD) as string[]) : [];
      // A long observation may run onto another page: draw it in slices.
      let first = true;
      let rest = lines;
      do {
        const avail = Math.floor((BODY_BOTTOM - y - 2 * PAD - (first ? LINE : 0)) / LINE);
        if (avail < 1) { room(BODY_BOTTOM); continue; }
        const take = rest.slice(0, avail);
        rest = rest.slice(take.length);
        const inner = (first ? LINE : 0) + take.length * LINE;
        const h = Math.max(first && !rest.length ? FFR_ROW_MM.block : 0, inner + 2 * PAD);
        room(h);
        doc.rect(SIDE, y, CONTENT_W, h);
        let base = y + PAD + LINE * 0.78;
        if (first) { setFont(true); doc.text(plain(r.label), SIDE + PAD, base); base += LINE; }
        setFont(false);
        take.forEach((l, i) => doc.text(l, SIDE + PAD, base + i * LINE));
        y += h;
        first = false;
        if (rest.length) room(BODY_BOTTOM);
      } while (rest.length);
      continue;
    }
    // stack: two labelled lines in one box; the signature line may carry ink.
    const sig = opts.signature ?? f.signature ?? '';
    let sigW = 0, sigH = 0;
    if (r.lines.some((c) => c.label.startsWith('Signature')) && sig) {
      try {
        const p = doc.getImageProperties(sig);
        const k = Math.min(60 / p.width, 16 / p.height);
        sigW = p.width * k; sigH = p.height * k;
      } catch { sigW = 0; sigH = 0; }
    }
    const parts = r.lines.map((c) => {
      const isSig = c.label.startsWith('Signature');
      const m = labelled(c, isSig ? '' : ffrCellValue(f, c.key), CONTENT_W);
      return { m, isSig, h: isSig && sigH ? Math.max(LINE, sigH + 1) : m.height };
    });
    const inner = parts.reduce((n, p) => n + p.h, 0);
    const h = Math.max(FFR_ROW_MM.stack, inner + 2 * PAD);
    room(h);
    doc.rect(SIDE, y, CONTENT_W, h);
    let yy = y + PAD;
    for (const p of parts) {
      drawLabelled(p.m, SIDE, yy);
      if (p.isSig && sigH) {
        try { doc.addImage(sig, 'PNG', SIDE + PAD + p.m.lw + 2, yy, sigW, sigH); } catch { /* no ink, an empty line */ }
      }
      yy += p.h;
    }
    y += h;
  }

  return new Uint8Array(doc.output('arraybuffer'));
}

/** The file name somebody will look for: the same as the Word copy's, as .pdf. */
export function ffrPdfName(f: Pick<FfrDocFields, 'ffrNo' | 'productName' | 'productSerial'>): string {
  const base = `${f.ffrNo} - ${f.productName} ( ${f.productSerial} )`.trim();
  return `${base.replace(/[\\/:*?"<>|]/g, '-')}.pdf`;
}
