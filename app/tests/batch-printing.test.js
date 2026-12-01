import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { reprintBatch, retryFailedBatch } from '../src/main/batch-printing.js'
import { createDatabaseStore, initializeUserData } from '../src/main/database.js'

const PRINTER = { id: 'printer-1', name: 'Test Printer', connectionType: 'network' }

function createTestStore(t) {
  const root = mkdtempSync(join(tmpdir(), 'invoice-generator-batch-'))
  const paths = initializeUserData(root)
  const store = createDatabaseStore(paths.database)
  t.after(() => {
    store.close()
    rmSync(root, { recursive: true, force: true })
  })
  return store
}

// Creates a batch of three receipts: two printed, one failed.
function createBatchWithFailure(store) {
  for (let index = 1; index <= 3; index += 1) {
    store.saveInvoice(
      {
        id: `invoice-${index}`,
        invoiceNumber: `INV-00${index}`,
        invoiceDate: '2026-11-17',
        invoiceTime: '10:30',
        currency: 'USD',
        trackingNumber: `92019903670075364099${index}`
      },
      [
        {
          id: `item-${index}`,
          description: 'Delivery service',
          quantityMilli: 1000,
          unitPrice: 1000
        }
      ]
    )
    store.setInvoicePrintStatus(`invoice-${index}`, 'printing')
    store.setInvoicePrintStatus(`invoice-${index}`, index === 3 ? 'failed' : 'succeeded')
  }

  const batch = store.createBatch('BATCH-001', ['invoice-1', 'invoice-2', 'invoice-3'])
  store.updateBatchProgress(batch.id, 'partially_failed', 2, 1)
  return batch
}

test('a batch exposes the print status of each receipt', (t) => {
  const store = createTestStore(t)
  const batch = createBatchWithFailure(store)

  const statuses = store.getBatch(batch.id).receipts.map((r) => r.printStatus)
  assert.deepEqual(statuses, ['succeeded', 'succeeded', 'failed'])
})

test('retry prints only the failed receipts and completes the batch', async (t) => {
  const store = createTestStore(t)
  const batch = createBatchWithFailure(store)
  const sent = []

  const result = await retryFailedBatch({
    database: store,
    batchId: batch.id,
    printer: PRINTER,
    send: async (receipt) => {
      sent.push(receipt.id)
    }
  })

  assert.deepEqual(result, { success: 1, failed: 0 })
  assert.deepEqual(sent, ['invoice-3'])

  const retried = store.getBatch(batch.id)
  assert.deepEqual(
    retried.receipts.map((r) => r.printStatus),
    ['succeeded', 'succeeded', 'succeeded']
  )
  // The successes of the first run are kept, not replaced by the retry count.
  assert.equal(retried.successfulPrints, 3)
  assert.equal(retried.failedPrints, 0)
  assert.equal(retried.status, 'completed')
})

test('retry keeps a receipt failed when the printer still fails', async (t) => {
  const store = createTestStore(t)
  const batch = createBatchWithFailure(store)

  const result = await retryFailedBatch({
    database: store,
    batchId: batch.id,
    printer: PRINTER,
    send: async () => {
      throw new Error('Printer offline')
    }
  })

  assert.deepEqual(result, { success: 0, failed: 1 })

  const retried = store.getBatch(batch.id)
  assert.equal(retried.receipts[2].printStatus, 'failed')
  assert.equal(retried.successfulPrints, 2)
  assert.equal(retried.failedPrints, 1)
  assert.equal(retried.status, 'partially_failed')
})

test('retry on a batch without failures changes nothing', async (t) => {
  const store = createTestStore(t)
  const batch = createBatchWithFailure(store)
  await retryFailedBatch({
    database: store,
    batchId: batch.id,
    printer: PRINTER,
    send: async () => {}
  })

  const sent = []
  const result = await retryFailedBatch({
    database: store,
    batchId: batch.id,
    printer: PRINTER,
    send: async (receipt) => {
      sent.push(receipt.id)
    }
  })

  assert.deepEqual(result, { success: 0, failed: 0 })
  assert.deepEqual(sent, [])
  assert.equal(store.getBatch(batch.id).status, 'completed')
})

test('reprint prints every receipt again and records the outcomes', async (t) => {
  const store = createTestStore(t)
  const batch = createBatchWithFailure(store)
  const sent = []

  const result = await reprintBatch({
    database: store,
    batchId: batch.id,
    printer: PRINTER,
    send: async (receipt) => {
      sent.push(receipt.id)
    }
  })

  assert.deepEqual(result, { success: 3, failed: 0 })
  assert.deepEqual(sent, ['invoice-1', 'invoice-2', 'invoice-3'])
  assert.deepEqual(
    store.getBatch(batch.id).receipts.map((r) => r.printStatus),
    ['succeeded', 'succeeded', 'succeeded']
  )
  assert.equal(store.getBatch(batch.id).status, 'completed')
})

test('print results are recorded in the print history', async (t) => {
  const store = createTestStore(t)
  const batch = createBatchWithFailure(store)

  await retryFailedBatch({
    database: store,
    batchId: batch.id,
    printer: PRINTER,
    send: async () => {
      throw new Error('Printer offline')
    }
  })

  const history = store.listPrintHistory('invoice-3')
  assert.equal(history.length, 1)
  assert.equal(history[0].status, 'failed')
  assert.equal(history[0].errorMessage, 'Printer offline')
})
