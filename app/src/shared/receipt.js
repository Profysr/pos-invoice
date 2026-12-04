import { render, opsToHtml, profiles } from 'retail-print-kit/browser'
import {
  formatReceiptDate,
  formatReceiptDateOnly,
  formatReceiptTime,
  groupTrackingNumber
} from './invoice.js'
import { paperPreset } from './paper.js'
import { getReceiptTemplate } from './receipt-templates.js'

export { formatReceiptDate, formatReceiptDateOnly, formatReceiptTime, groupTrackingNumber }

/**
 * The receipt templates live in app/src/templates so they can be edited
 * visually at https://arka162.github.io/retail-print-kit/designer/ and
 * re-imported without touching source code. All receipt layout — block order,
 * alignment, bolding, column widths, table headers and the logo image — is
 * defined there. This module only prepares the raw data values that fill
 * {{...}} placeholders and turns the rendered operations into the canonical
 * document shared by preview and printing.
 *
 * The user picks the template in Settings; shared/receipt-templates.js is the
 * registry that maps the stored id to the layout document.
 */
export {
  RECEIPT_TEMPLATES,
  DEFAULT_RECEIPT_TEMPLATE_ID,
  RECEIPT_TEMPLATE_SETTING_KEY,
  getReceiptTemplate,
  getReceiptTemplateName,
  isReceiptTemplateId
} from './receipt-templates.js'

/**
 * Build the printer profile from a printer profile row.
 * MVP: 80 mm paper only, LAN printing only.
 *
 * @param {object} printer - { characterWidth, paperWidthMm, ... }
 * @returns {object} profile for retail-print-kit render()
 */
export function buildPrinterProfile(printer) {
  // const config = paperPreset(printer?.paperWidthMm) Coerce to a real boolean: the settings form sends 'true'/'false' strings.
  const partialCut = printer?.partialCut === true || printer?.partialCut === 'true'
  return {
    ...profiles['epson-tm-t88'],
    // defaultFont: printer?.font ?? 'b',  // let the printer choose its own default font
    // paper: config.paperWidthMm,
    // columns: {
    //   a: Number(printer?.characterWidth) || config.characterWidth,
    //   b: Number(printer?.characterWidth) || config.characterWidth
    // },
    // CP437 (Epson default, codepage 0) cannot encode U+00AE ® — iconv turns it into `?`.
    // CP850 keeps every CP437 accented character (é=0x82, ü=0x81, …) and adds ® (0xA9).
    // codepage 2 is Epson PC850, so the encoded bytes match what the printer renders.
    encoding: 'cp850',
    codepage: 2,
    cut: 'feed-and-cut',
    partialCut
  }
}

/**
 * Build the single canonical receipt artifact used by both preview and printing.
 *
 * Accepts template-ready data (from makeReceiptData) and a printer profile.
 * Ops lifecycle: ESC @ init → template ops → cut.
 *
 * @param {object} receiptData - template-ready data from makeReceiptData()
 * @param {object} printer - { characterWidth, paperWidthMm, ... }
 * @param {string} [templateId] - template from the registry; defaults to the
 *   template the app prints with
 * @returns {{ data: object, profile: object, ops: import('retail-print-kit').Op[] }}
 */
export function buildReceiptDocument({ receiptData, printer, templateId }) {
  const profile = buildPrinterProfile(printer)
  const template = getReceiptTemplate(templateId).template
  let ops = render(template, receiptData, profile)

  // ESC @ initialization at the start.
  ops.unshift({ kind: 'init' })

  // Horizontal print area: center the usable width with equal margins on both sides so narrower fonts (Font B: 9 dots/char) don't look crammed to the left. Values are in dots (8 dots/mm at 203 dpi on TM-T88VI). Inserted after the logo raster op so the logo stays centered on full paper width; only text blocks receive the margins.
  const marginDots = 20
  const logoIndex = ops.findIndex((op) => op.kind === 'raster')
  ops.splice(logoIndex >= 0 ? logoIndex + 1 : 1, 0, {
    kind: 'printArea',
    leftMargin: marginDots,
    width: profile.dots - marginDots * 2
  })

  // Sanitize text operations so characters printers choke on never reach output.
  for (const op of ops) {
    if (op.kind === 'text') {
      op.text = sanitizeReceiptText(op.text)
    }
  }

  // Cut policy: partial vs full cut comes from the printer profile
  // (retail-print-kit emits GS V 66 partial / GS V 65 full for Epson).
  // The template's cut block(s) keep their feed; only `partial` is overridden.
  const partialCut = Boolean(profile.partialCut)
  for (const op of ops) {
    if (op.kind === 'cut') op.partial = partialCut
  }

  return { data: receiptData, profile, ops }
}

/**
 * Sanitize text for output. Strips characters thermal printers choke on
 * (non-breaking spaces, curly quotes, control characters).
 */
function sanitizeReceiptText(value) {
  return String(value ?? '')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/[×]/g, 'x')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .split('')
    .filter((character) => {
      const code = character.charCodeAt(0)
      // Keep newline/carriage-return (10/13) so opsToHtml can flush lines. Everything below 32 is a control character printers choke on.
      return code >= 32 || code === 10 || code === 13
    })
    .join('')
}

/**
 * Render preview HTML from canonical operations via retail-print-kit.opsToHtml.
 *
 * @param {import('retail-print-kit').Op[]} ops
 * @param {object} profile
 * @returns {string} complete preview HTML string
 */
export function buildReceiptPreviewHtml({ ops, profile }) {
  return opsToHtml(ops, profile, { document: true })
}

/**
 * The same preview, split into the stylesheet and the markup.
 *
 * The on-screen preview renders this inside a shadow root instead of an
 * iframe, so the library's full HTML document is taken apart here. Inside a
 * shadow root there is no body element: the document's `body` rule becomes
 * the rule of the surface that wraps the receipt.
 *
 * @param {import('retail-print-kit').Op[]} ops
 * @param {object} profile
 * @returns {{ style: string, body: string }}
 */
export function buildReceiptPreviewParts({ ops, profile }) {
  const html = buildReceiptPreviewHtml({ ops, profile })
  const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? ''
  const body = html.match(/<body>([\s\S]*?)<\/body>/)?.[1] ?? ''
  return { style: style.replace('body{', '.receipt-preview-surface{'), body }
}
