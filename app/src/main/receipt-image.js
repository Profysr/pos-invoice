import { opsToPng } from 'retail-print-kit'
import { buildReceiptDocument } from '../shared/receipt.js'
import { makeReceiptData } from '../shared/invoice.js'

/** Pixels per printer dot. 2 = 1152 px wide for an 80 mm receipt, anti-aliased 8-bit greyscale. */
const PNG_SCALE = 2

/**
 * Render a receipt as a PNG, laid out the way a bitmap printer would print
 * it. Main-process only: opsToPng rasterizes text through @napi-rs/canvas,
 * which the renderer bundle cannot load.
 *
 * The PNG uses the full paper width (the print-area margins are printer-only),
 * so a 64-column row does not wrap.
 *
 * @param {object} receipt - DB-shaped receipt record
 * @param {object} printer - printer profile row from the database
 * @returns {Buffer} PNG bytes
 */
export function renderReceiptPng(receipt, printer) {
  if (!receipt) throw new Error('Missing receipt data')
  const { ops, profile } = buildReceiptDocument({
    receiptData: makeReceiptData(receipt),
    printer,
    // The receipt row is the source of truth: a reprint reproduces the layout the receipt was created with.
    templateId: receipt.templateId
  })
  return opsToPng(ops, profile, undefined, { scale: PNG_SCALE })
}
