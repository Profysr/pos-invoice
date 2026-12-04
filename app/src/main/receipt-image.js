import { opsToPng } from 'retail-print-kit'
import { buildReceiptDocument } from '../shared/receipt.js'
import { makeReceiptData } from '../shared/invoice.js'

/**
 * Render a receipt as a 1-bit PNG, laid out the way a bitmap printer would
 * print it. Main-process only: opsToPng rasterizes text through
 * @napi-rs/canvas, which the renderer bundle cannot load.
 *
 * @param {object} receipt - DB-shaped receipt record
 * @param {object} printer - printer profile row from the database
 * @returns {Buffer} PNG bytes
 */
export function renderReceiptPng(receipt, printer) {
  if (!receipt) throw new Error('Missing receipt data')
  const { ops, profile } = buildReceiptDocument({
    receiptData: makeReceiptData(receipt),
    printer
  })
  return opsToPng(ops, profile)
}
