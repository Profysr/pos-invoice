import { randomUUID } from 'node:crypto'

/**
 * Print one receipt and record the outcome on the receipt row.
 *
 * The receipt is flipped to 'printing' first so an interrupted run is visible
 * as failed (failInterruptedPrints) and can be retried later.
 *
 * @returns {Promise<boolean>} true when the receipt printed successfully
 */
async function printReceipt({ database, receipt, printer, send }) {
  database.setInvoicePrintStatus(receipt.id, 'printing')
  try {
    await send(receipt, printer)
    database.recordPrintResult({
      id: randomUUID(),
      invoiceId: receipt.id,
      printerId: printer.id,
      printerName: printer.name,
      connectionMethod: printer.connectionType,
      status: 'succeeded'
    })
    return true
  } catch (error) {
    database.recordPrintResult({
      id: randomUUID(),
      invoiceId: receipt.id,
      printerId: printer.id,
      printerName: printer.name,
      connectionMethod: printer.connectionType,
      status: 'failed',
      errorMessage: error instanceof Error ? error.message : String(error)
    })
    return false
  }
}

function countReceipts(receipts) {
  return {
    successfulPrints: receipts.filter((r) => r.printStatus === 'succeeded').length,
    failedPrints: receipts.filter((r) => r.printStatus === 'failed').length
  }
}

/**
 * Print every receipt of a batch again and record each outcome.
 */
export async function reprintBatch({ database, batchId, printer, send }) {
  const batch = database.getBatch(batchId)
  if (!batch) throw new Error('Batch not found')

  let success = 0
  let failed = 0
  for (const receipt of batch.receipts) {
    if (await printReceipt({ database, receipt, printer, send })) success++
    else failed++
  }

  const status = failed === 0 ? 'completed' : success === 0 ? 'failed' : 'partially_failed'
  database.updateBatchProgress(batchId, status, success, failed)
  return { success, failed }
}

/**
 * Print only the receipts that failed, then re-count the batch from the
 * receipt statuses so a retry does not wipe the successes of the first run.
 */
export async function retryFailedBatch({ database, batchId, printer, send }) {
  const batch = database.getBatch(batchId)
  if (!batch) throw new Error('Batch not found')

  const failedReceipts = batch.receipts.filter((r) => r.printStatus === 'failed')
  let success = 0
  let failed = 0
  for (const receipt of failedReceipts) {
    if (await printReceipt({ database, receipt, printer, send })) success++
    else failed++
  }

  const { successfulPrints, failedPrints } = countReceipts(database.getBatch(batchId).receipts)
  const status =
    failedPrints === 0 ? 'completed' : successfulPrints === 0 ? 'failed' : 'partially_failed'
  database.updateBatchProgress(batchId, status, successfulPrints, failedPrints)
  return { success, failed }
}

/**
 * Finalize the batches that an app crash left in the 'printing' status.
 *
 * A batch is created before the first receipt prints and the receipts are
 * linked into it while they print, so the linked receipts are everything the
 * interrupted run actually stored. The batch is closed with those counts:
 *   - nothing linked or nothing printed -> failed
 *   - every planned receipt printed       -> completed
 *   - anything else                        -> partially_failed (still retryable)
 *
 * Must run after failInterruptedPrints(), so a receipt that was mid-print when
 * the app died is counted as failed.
 */
export function reconcileBatches({ database }) {
  const reconciled = []
  for (const batch of database.listBatchesByStatus('printing')) {
    const full = database.getBatch(batch.id)
    if (!full) continue

    const receipts = full.receipts
    const linked = receipts.length
    const { successfulPrints, failedPrints } = countReceipts(receipts)

    let status
    if (linked === 0 || successfulPrints === 0) {
      status = 'failed'
    } else if (failedPrints === 0 && linked === batch.totalReceipts) {
      status = 'completed'
    } else {
      // Interrupted or partly failed: the batch is incomplete, so it stays
      // retryable and downloadable.
      status = 'partially_failed'
    }

    database.updateBatchProgress(batch.id, status, successfulPrints, failedPrints, linked)
    reconciled.push({
      id: batch.id,
      batchNumber: batch.batchNumber,
      status,
      plannedReceipts: batch.totalReceipts,
      totalReceipts: linked,
      successfulPrints,
      failedPrints
    })
  }
  return reconciled
}
