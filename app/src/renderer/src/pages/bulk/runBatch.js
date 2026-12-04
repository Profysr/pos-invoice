import { normalizePaymentMethod, parseMoneyToMinorUnits } from '../../../../shared/invoice.js'
import { isPrintableProfile } from '../../../../shared/paper.js'

const DEFAULT_BATCH_NUMBER_PREFIX = 'BATCH'

export function makeBatchNumber() {
  const stamp = Date.now().toString().slice(-6)
  // The random suffix keeps two runs in the same second apart: the batch
  // number is unique in the database and a collision would abort the run
  // before the first receipt prints.
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `${DEFAULT_BATCH_NUMBER_PREFIX}-${stamp}-${suffix}`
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
      acceptanceDate: entry.acceptanceDate || '',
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
 * Execution order (Option B: the batch comes first):
 *   1. createBatch once, before the first receipt is attempted, with the
 *      number of receipts the batch is planned to hold
 *   2. printInvoice each entry (saves invoice + prints), then link the
 *      receipt into the batch together with the running counters
 *   3. updateBatchProgress once to finalize the batch status
 *
 * The batch exists on disk from the first moment, so an app crash in the
 * middle of a run leaves a batch that the startup reconciliation can close
 * from the receipts that were linked.
 *
 * Returns { succeeded, failed, skipped, receiptIds, results, cancelled, batchId,
 * batchNumber, status, stopped, stopMessage }.
 * `api` must implement printInvoice(payload), saveInvoice(payload),
 * createBatch({batchNumber, receiptIds, totalReceipts, status}),
 * linkBatchReceipt({batchId, receiptId, sequenceNumber, successfulPrints,
 * failedPrints}), updateBatchProgress({batchId, status, successfulPrints,
 * failedPrints, totalReceipts}).
 * `onCancelled` is a cooperative flag the runner checks between receipts.
 * A printer that is no longer configured, or a fatal print result (the printer
 * could not be reached), stops the run: the remaining receipts are stored as
 * failed so they stay in the batch and can be retried, `skipped` stays 0 and
 * `stopped` says why.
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
  let batchId = null
  let batchNumber = ''
  let cancelled = false

  // The batch is created before the first receipt is attempted. A run that is
  // cancelled before it starts creates no batch at all.
  const ensureBatch = async () => {
    if (batchId) return
    batchNumber = makeBatchNumber()
    const batch = await api.createBatch({
      batchNumber,
      receiptIds: [],
      totalReceipts: entries.length,
      status: 'printing'
    })
    if (!batch || !batch.id) throw new Error('Batch record was not created')
    batchId = batch.id
  }

  // Links one receipt into the batch and stores the running counters with it.
  // A link that fails aborts the run: the batch is left open on purpose and
  // the startup reconciliation closes it from the receipts that made it in.
  const linkReceipt = async (receiptId, sequenceNumber) => {
    if (!batchId) return
    try {
      await api.linkBatchReceipt({
        batchId,
        receiptId,
        sequenceNumber,
        successfulPrints: succeeded,
        failedPrints: failed
      })
    } catch (error) {
      throw new Error(
        `The receipt could not be added to batch ${batchNumber}: ${
          error instanceof Error ? error.message : String(error)
        }`,
        { cause: error }
      )
    }
  }

  // Stores a receipt that could not be printed so it stays in the batch and
  // can be retried later.
  const saveAsFailed = async (entry, index, invoiceId, reason) => {
    let saved
    try {
      const payload = buildInvoicePayload({ entry, index, invoiceId, printer })
      saved = await api.saveInvoice({ ...payload, printStatus: 'failed' })
    } catch (error) {
      // The receipt could not be stored at all, so it is not part of the batch.
      failed++
      const outcome = { index, entry, status: 'failed', invoiceId, error: error instanceof Error ? error.message : String(error) }
      results.push(outcome)
      if (onProgress) onProgress(outcome)
      return
    }
    receiptIds.push(saved.invoice.id)
    failed++
    const outcome = { index, entry, status: 'failed', invoiceId: saved.invoice.id, error: reason }
    results.push(outcome)
    if (onProgress) onProgress(outcome)
    await linkReceipt(saved.invoice.id, index)
  }

  // 1. Save + print each invoice sequentially (printInvoice saves + prints atomically).
  let printerGone = false
  for (let i = 0; i < entries.length; i++) {
    if (onCancelled()) {
      cancelled = true
      break
    }

    const entry = entries[i]
    const invoiceId = `inv-${Date.now()}-${Math.random().toString(36).slice(2)}`

    await ensureBatch()

    // Once the printer is gone, remaining receipts are saved as failed so they
    // stay in the batch and can be retried later — they are not skipped.
    if (printerGone) {
      await saveAsFailed(entry, i, invoiceId, stopMessage)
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
      await saveAsFailed(entry, i, invoiceId, stopMessage)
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
      // The receipt was stored but the answer was not readable: it still
      // belongs to the batch, so it is linked and counted as failed.
      failed++
      const receiptId = result?.invoice?.id ?? invoiceId
      receiptIds.push(receiptId)
      const outcome = { index: i, entry, status: 'failed', invoiceId: receiptId, error: 'Invalid print response' }
      results.push(outcome)
      if (onProgress) onProgress(outcome)
      await linkReceipt(receiptId, i)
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
    await linkReceipt(result.invoice.id, i)
    if (result.print.fatal) {
      // The printer is gone: save remaining receipts as failed instead of
      // skipping them, so they stay in the batch and can be retried later.
      stopped = 'printer-unreachable'
      stopMessage = result.print.message
      printerGone = true
    }
  }

  if (!batchId) {
    return { succeeded, failed, skipped, receiptIds, results, cancelled, batchId: null, batchNumber: '', stopped, stopMessage, status: 'idle' }
  }

  // 3. Finalize batch status once. A cancelled run leaves the batch
  // incomplete, so it stays partially_failed: that keeps it retryable and
  // downloadable in the print history.
  const status = cancelled
    ? 'partially_failed'
    : failed === 0
      ? 'completed'
      : succeeded === 0
        ? 'failed'
        : 'partially_failed'
  await api.updateBatchProgress({
    batchId,
    status,
    successfulPrints: succeeded,
    failedPrints: failed,
    totalReceipts: receiptIds.length
  })

  return { succeeded, failed, skipped, receiptIds, results, cancelled, batchId, batchNumber, stopped, stopMessage, status }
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
