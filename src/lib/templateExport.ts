// ===========================================================================
// EXPORT THROUGH THE UPLOADED TEMPLATE, OR SAY WHY NOT (the user, 2026-12-02:
// "if I upload the Template, I should get the output in that format").
//
// The newest active template for the report (Admin Config -> Export
// templates) is filled by xlsxTemplate.ts. Where there is none, or it is not a
// workbook (a PDF or Word picture of the format), the caller's own format is
// used -- and the message says which happened, so nobody takes one for the
// other.
// ===========================================================================
import { activeExportTemplate } from './supabase';
import { fillXlsxTemplate, base64Bytes, type TemplateField } from './xlsxTemplate';
import { download } from './zip';
import { todayLocal } from './dates';

export interface TemplateExportOutcome {
  /** 'template' -- filled the uploaded file; 'fallback' -- used the built-in format. */
  used: 'template' | 'fallback';
  /** One line for the person exporting. */
  note: string;
}

export async function exportThroughTemplate(opts: {
  report: string;
  fields: TemplateField[];
  rows: Record<string, unknown>[];
  /** File name stem, e.g. "R-SER-050 Field Failure Register". */
  name: string;
  /** Keep only these fields' columns (the view's chosen columns). */
  only?: TemplateField[];
  fallback: () => void | Promise<void>;
}): Promise<TemplateExportOutcome> {
  let t: Awaited<ReturnType<typeof activeExportTemplate>> = null;
  try { t = await activeExportTemplate(opts.report); } catch { t = null; }
  const isBook = !!t && /\.xls[xm]$/i.test(t.file_name);
  if (!t || !isBook) {
    await opts.fallback();
    return {
      used: 'fallback',
      note: !t
        ? 'No template is uploaded for this report on Admin Config, so the built-in format was used.'
        : `The template in use (“${t.file_name}”) is not an Excel workbook, so it cannot be filled; the built-in format was used.`,
    };
  }
  try {
    const r = await fillXlsxTemplate(base64Bytes(t.content), opts.fields, opts.rows, { only: opts.only });
    const ext = /\.xlsm$/i.test(t.file_name) ? 'xlsm' : 'xlsx';
    download(`${opts.name} ${todayLocal()}.${ext}`, r.bytes,
      ext === 'xlsm' ? 'application/vnd.ms-excel.sheet.macroEnabled.12'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return {
      used: 'template',
      note: `In the uploaded template “${t.file_name}”.`
        + (r.unknown.length ? ` ${r.unknown.length} of its column${r.unknown.length === 1 ? '' : 's'} matched nothing here and ${r.unknown.length === 1 ? 'is' : 'are'} left empty: ${r.unknown.join(', ')}.` : ''),
    };
  } catch (e) {
    await opts.fallback();
    return { used: 'fallback', note: `The uploaded template “${t.file_name}” could not be filled (${e instanceof Error ? e.message : String(e)}); the built-in format was used.` };
  }
}
