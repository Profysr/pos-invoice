import { encodeEscPos } from 'retail-print-kit'
import { buildReceiptDocument } from '../shared/receipt.js'
import { makeReceiptData } from '../shared/invoice.js'
import { createPrinterTransport, sendBytes } from './printer-transport.js'

/**
 * Build a receipt document from template-ready data and encode it
 * as ESC/POS bytes.
 *
 * @param {object} receiptData - template-ready data from makeReceiptData()
 * @param {object} printer - printer profile { characterWidth, paperWidthMm, ... }
 * @param {string} [templateId] - receipt template id from the registry
 * @returns {Promise<Buffer>} ESC/POS bytes ready to send over LAN or USB
 */
export async function encodeReceipt(receiptData, printer, templateId) {
  const { ops, profile } = buildReceiptDocument({ receiptData, printer, templateId })
  return encodeEscPos(ops, profile)
}

/**
 * Encode a two-line connection test.
 *
 * The test only has to prove that the printer is reachable and accepts ESC/POS
 * bytes, so it prints two short lines instead of a full receipt — a receipt's
 * worth of paper per test is wasteful while setting up a printer.
 *
 * @param {string} target - short description of the connection, e.g. "USB 0x4b8:0x202"
 * @returns {Buffer} ESC/POS bytes
 */
export function encodePrinterTest(target) {
  return Buffer.concat([
    Buffer.from([0x1b, 0x40]), // ESC @ initialize
    Buffer.from([0x1b, 0x61, 0x01]), // ESC a 1 center
    Buffer.from(`PRINTER TEST OK\n${target}\n\n`, 'ascii'),
    Buffer.from([0x1d, 0x56, 0x42]) // GS V 66 partial cut
  ])
}

/**
 * Encode a receipt and send it to the configured printer in one call:
 * build canonical ops → encode ESC/POS → open → write → close.
 *
 * Accepts a DB-shaped invoice; converts it to template-ready data via
 * makeReceiptData() before rendering.
 *
 * @param {string} [templateId] - receipt template id from the registry
 * @returns {Promise<{ ok, bytes, message }>}
 */
export async function sendReceipt(receipt, printer, templateId) {
  const receiptData = makeReceiptData(receipt)
  const bytes = await encodeReceipt(receiptData, printer, templateId)
  const transport = createPrinterTransport(printer)
  return sendBytes(transport, bytes)
}
