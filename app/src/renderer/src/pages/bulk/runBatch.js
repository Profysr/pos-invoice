import { normalizePaymentMethod, parseMoneyToMinorUnits } from '../../../../shared/invoice.js'
import { isPrintableProfile } from '../../../../shared/paper.js'

const DEFAULT_BATCH_NUMBER_PREFIX = 'BATCH'

export function makeBatchNumber() {
  const suffix = Date.now().toString().slice(-6)
  return `${DEFAULT_BATCH_NUMBER_PREFIX}-${suffix}`
}

// Print invoice payload construction, extracted from UI logic.
// Fields map 1:1 to the database saveInvoice shape; optional fields default to ''.
export function buildInvoicePayload({ entry, index, invoiceId, printer }) {
  // The shared money rules, so a bulk row and a single receipt price the same
  // way (a price with a thousands separator included).
  const price = parseMoneyToMinorUnits(entry.price, 'Price')
  const packageWeight = [
    entry.weightLb && `${entry.weightLb} lb`,
    entry.weightOz && `${entry.weightOz} oz`
  ]
    .filter(Boolean)
    .join(' ')

  return {
    invoice: {
      id: invoiceId,
      // No reference in the import file: the main process generates one.
      invoiceNumber: '',
      invoiceDate: entry.date,
      invoiceTime: entry.time,
      customerName: '',
      customerPhone: '',
      customerEmail: '',
      customerAddress: '',
      currency: 'USD',
      insurance: 0,
      shippingService: entry.service || 'Prepaid Mail',
      destinationCity: entry.destCity,
      destinationState: entry.destState,
      destinationZip: entry.destZip,
      packageWeight,
      expectedDeliveryDate: entry.expectedDeliveryDate || '',
      trackingNumber: entry.trackingNumber,
      notes: '',
      senderName: entry.senderName,
      senderStreet: entry.senderStreet,
      senderCity: entry.senderCity,
      senderState: entry.senderState,
      senderZip: entry.senderZip,
      senderContact: entry.senderContact,
      insuranceLabel: '',
      cardName: entry.cardName || '',
      accountMasked: entry.accountMasked || '',
      approval: entry.approval || '',
      transaction: entry.transaction || '',
      aid: entry.aid || '',
      applicationLabel: entry.applicationLabel || '',
      cardType: entry.cardType || '',
      paymentMethod: normalizePaymentMethod(entry.paymentMethod) || 'Credit',
      ufn: entry.ufn || '',
      receiptNumber: entry.receiptNumber || '',
      clerk: entry.clerk || ''
    },
    items: [
      {
        id: `${invoiceId}-item-${index}`,
        description: entry.service || 'Prepaid Mail',
        quantityMilli: 1000,
        unitPrice: price
      }
    ],
    // The printer travels with the receipt so the main process does not read it from SQLite again for every receipt of the batch.
    printer
  }
}

// Validate an IPC response shape before touching nested properties.
function isPrintResult(result) {
  return result && result.print && typeof result.print.status === 'string' && result.invoice
}

/**
 * The printer profile the app currently has configured, or null when there is
 * none we can print with.
 *
 * The profile is re-read before every receipt: a batch can run for minutes and
 * the printer may be reconfigured or removed in Settings while it runs.
 */
async function readConfiguredPrinter(api, fallback) {
  if (typeof api?.getPrinter !== 'function') return fallback
  const profile = await api.getPrinter()
  return isPrintableProfile(profile) ? profile : null
}

/**
 * Pure batch runner: no React, no UI.
 *
 * Execution order (FK-safe: receipt_id -> invoices.id requires invoices to exist
 * before batch_receipts links can be created):
 *   1. printInvoice each entry (saves invoice + prints), collecting ids + results
 *   2. createBatch once with all ids (batch_receipts links created here)
 *   3. updateBatchProgress once to finalize batch status
 *
 * Returns { succeeded, failed, skipped, receiptIds, results, cancelled, batchId,
 * stopped, stopMessage }.
 * `api` must implement printInvoice(payload), createBatch({batchNumber, receiptIds}),
 * updateBatchProgress({batchId, status, successfulPrints, failedPrints}).
 * `onCancelled` is a cooperative flag the runner checks between receipts.
 * A printer that is no longer configured, or a fatal print result (the printer
 * could not be reached), stops the run: the remaining receipts are never saved,
 * `skipped` counts them and `stopped` says why.
 */
export async function runBatchPrint({
  api,
  entries,
  printer,
  onCancelled = () => false,
  onProgress
}) {
  const receiptIds = []
  const results = [] // per-entry outcome: { index, entry, status, invoiceId, error }
  let succeeded = 0
  let failed = 0
  let skipped = 0
  let stopped = null // 'printer-not-configured' | 'printer-unreachable'
  let stopMessage = ''

  // 1. Save + print each invoice sequentially (printInvoice saves + prints atomically).
  let printerGone = false
  for (let i = 0; i < entries.length; i++) {
    if (onCancelled()) {
      return { succeeded, failed, skipped, receiptIds, results, cancelled: true, batchId: null, stopped, stopMessage }
    }

    const entry = entries[i]
    const invoiceId = `inv-${Date.now()}-${Math.random().toString(36).slice(2)}`

    // Once the printer is gone, remaining receipts are saved as failed so they
    // stay in the batch and can be retried later — they are not skipped.
    if (printerGone) {
      try {
        const payload = buildInvoicePayload({ entry, index: i, invoiceId, printer })
        const saved = await api.saveInvoice({ ...payload, printStatus: 'failed' })
        receiptIds.push(saved.invoice.id)
        failed++
        const outcome = { index: i, entry, status: 'failed', invoiceId: saved.invoice.id, error: stopMessage }
        results.push(outcome)
        if (onProgress) onProgress(outcome)
      } catch (error) {
        failed++
        const outcome = { index: i, entry, status: 'failed', invoiceId, error: error instanceof Error ? error.message : String(error) }
        results.push(outcome)
        if (onProgress) onProgress(outcome)
      }
      continue
    }

    // The printer is checked before every receipt: without one, no receipt is
    // saved and the batch stops where it is.
    let activePrinter
    try {
      activePrinter = await readConfiguredPrinter(api, printer)
    } catch (error) {
      stopped = 'printer-not-configured'
      stopMessage = `The printer could not be read: ${error instanceof Error ? error.message : String(error)}`
      printerGone = true
    }
    if (!printerGone && !activePrinter) {
      stopped = 'printer-not-configured'
      stopMessage = 'The printer is no longer configured. Open Settings and configure your printer.'
      printerGone = true
    }

    if (printerGone) {
      // Save this entry as failed without attempting to print.
      try {
        const payload = buildInvoicePayload({ entry, index: i, invoiceId, printer })
        const saved = await api.saveInvoice({ ...payload, printStatus: 'failed' })
        receiptIds.push(saved.invoice.id)
        failed++
        const outcome = { index: i, entry, status: 'failed', invoiceId: saved.invoice.id, error: stopMessage }
        results.push(outcome)
        if (onProgress) onProgress(outcome)
      } catch (error) {
        failed++
        const outcome = { index: i, entry, status: 'failed', invoiceId, error: error instanceof Error ? error.message : String(error) }
        results.push(outcome)
        if (onProgress) onProgress(outcome)
      }
      continue
    }

    if (onProgress) onProgress({ index: i, entry, status: 'printing', invoiceId })

    let result
    try {
      // Built inside the try: a row that cannot be priced fails on its own
      // instead of stopping the whole batch.
      const payload = buildInvoicePayload({ entry, index: i, invoiceId, printer: activePrinter })
      result = await api.printInvoice(payload)
    } catch (error) {
      failed++
      const outcome = { index: i, entry, status: 'failed', invoiceId, error: error instanceof Error ? error.message : String(error) }
      results.push(outcome)
      if (onProgress) onProgress(outcome)
      continue
    }

    if (!isPrintResult(result)) {
      failed++
      const outcome = { index: i, entry, status: 'failed', invoiceId, error: 'Invalid print response' }
      results.push(outcome)
      if (onProgress) onProgress(outcome)
      continue
    }

    receiptIds.push(result.invoice.id)
    if (result.print.status === 'succeeded') {
      succeeded++
      results.push({ index: i, entry, status: 'succeeded', invoiceId: result.invoice.id })
    } else {
      failed++
      results.push({ index: i, entry, status: 'failed', invoiceId: result.invoice.id, error: result.print.message })
    }
    if (onProgress) onProgress(results[results.length - 1])
    if (result.print.fatal) {
      // The printer is gone: save remaining receipts as failed instead of
      // skipping them, so they stay in the batch and can be retried later.
      stopped = 'printer-unreachable'
      stopMessage = result.print.message
      printerGone = true
    }
  }

  if (receiptIds.length === 0) {
    return { succeeded: 0, failed, skipped, receiptIds, results, cancelled: false, batchId: null, stopped, stopMessage }
  }

  // 2. Create batch record once, after all invoices exist.
  const batchNumber = makeBatchNumber()
  const batch = await api.createBatch({ batchNumber, receiptIds })
  if (!batch || !batch.id) throw new Error('Batch record was not created')

  // 3. Finalize batch status once.
  const status = failed === 0 ? 'completed' : succeeded === 0 ? 'failed' : 'partially_failed'
  await api.updateBatchProgress({
    batchId: batch.id,
    status,
    successfulPrints: succeeded,
    failedPrints: failed
  })

  return { succeeded, failed, skipped, receiptIds, results, cancelled: false, batchId: batch.id, batchNumber, stopped, stopMessage }
}

/**
 * Print already-saved receipts sequentially. Used after saveBatch + createBatch.
 * Does not create a batch; caller is responsible for batch creation and finalization.
 *
 * Returns { succeeded, failed, cancelled }. `onProgress(current, total, succeeded, failed)`
 * is called after each receipt so the UI can update a progress bar without rerendering
 * unrelated sections.
 */
export async function printReceipts({
  api,
  entries,
  invoiceIds,
  onProgress,
  onCancelled = () => false
}) {
  let succeeded = 0
  let failed = 0

  for (let i = 0; i < entries.length; i++) {
    if (onCancelled()) return { succeeded, failed, cancelled: true }

    const entry = entries[i]
    const invoiceId = invoiceIds[i]
    const payload = buildInvoicePayload({ entry, index: i, invoiceId })

    let result
    try {
      result = await api.printInvoice(payload)
    } catch {
      failed++
      if (onProgress) onProgress(i + 1, entries.length, succeeded, failed)
      continue
    }

    if (!isPrintResult(result)) {
      failed++
    } else if (result.print.status === 'succeeded') {
      succeeded++
    } else {
      failed++
    }

    if (onProgress) onProgress(i + 1, entries.length, succeeded, failed)
  }

  return { succeeded, failed, cancelled: false }
}
