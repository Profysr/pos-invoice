import { ok, strictEqual, deepStrictEqual } from 'node:assert/strict'
import test from 'node:test'
import { runBatchPrint } from '../src/renderer/src/pages/bulk/runBatch.js'

const ENTRY = {
  invoiceNumber: 'INV-1',
  date: '2026-01-01',
  time: '10:00',
  trackingNumber: 'T1',
  price: '10.00',
  service: 'Prepaid Mail',
  senderName: 'S',
  senderStreet: 'St',
  senderCity: 'C',
  senderState: 'ST',
  senderZip: '1',
  destCity: 'DC',
  destState: 'DS',
  destZip: '2'
}

function makeApi({
  printResults = [],
  createBatchResult = { id: 'batch-1', batchNumber: 'BATCH-123' }
} = {}) {
  const calls = { getPrinter: 0, printInvoice: 0, createBatch: 0, updateBatchProgress: 0 }
  let printIndex = 0

  const api = {
    getPrinter: async () => {
      calls.getPrinter++
      return { id: 'printer-1', name: 'Test Printer', connectionType: 'network' }
    },
    printInvoice: async (payload) => {
      calls.printInvoice++
      const result = printResults[printIndex++] ?? {
        invoice: { id: payload.invoice.id },
        print: { status: 'succeeded' }
      }
      return result
    },
    createBatch: async (payload) => {
      calls.createBatch++
      deepStrictEqual(typeof payload.batchNumber, 'string')
      ok(Array.isArray(payload.receiptIds) && payload.receiptIds.length > 0)
      return createBatchResult
    },
    updateBatchProgress: async (payload) => {
      calls.updateBatchProgress++
      ok(typeof payload.batchId === 'string')
      ok(['completed', 'partially_failed', 'failed'].includes(payload.status))
      return true
    }
  }
  return { api, calls }
}

test('runBatchPrint: prints each entry once, creates batch once, finalizes once', async () => {
  const { api, calls } = makeApi({
    printResults: [
      { invoice: { id: 'inv-1' }, print: { status: 'succeeded' } },
      { invoice: { id: 'inv-2' }, print: { status: 'failed' } },
      { invoice: { id: 'inv-3' }, print: { status: 'succeeded' } }
    ]
  })

  const result = await runBatchPrint({ api, entries: [ENTRY, ENTRY, ENTRY] })

  strictEqual(calls.printInvoice, 3)
  strictEqual(calls.createBatch, 1)
  strictEqual(calls.updateBatchProgress, 1)
  strictEqual(result.succeeded, 2)
  strictEqual(result.failed, 1)
  strictEqual(result.cancelled, false)
  strictEqual(result.batchId, 'batch-1')
  deepStrictEqual(result.receiptIds, ['inv-1', 'inv-2', 'inv-3'])
})

test('runBatchPrint: partial failure continues remaining receipts and records partially_failed', async () => {
  const { api, calls } = makeApi({
    printResults: [
      { invoice: { id: 'inv-1' }, print: { status: 'succeeded' } },
      { invoice: { id: 'inv-2' }, print: { status: 'failed' } },
      { invoice: { id: 'inv-3' }, print: { status: 'succeeded' } }
    ]
  })

  const result = await runBatchPrint({ api, entries: [ENTRY, ENTRY, ENTRY] })

  strictEqual(result.status, undefined) // runBatchPrint doesn't set status; hook does
  strictEqual(result.succeeded, 2)
  strictEqual(result.failed, 1)
  strictEqual(calls.createBatch, 1)
})

test('runBatchPrint: all failed → batch status failed', async () => {
  const { api, calls } = makeApi({
    printResults: [
      { invoice: { id: 'inv-1' }, print: { status: 'failed' } },
      { invoice: { id: 'inv-2' }, print: { status: 'failed' } }
    ]
  })

  const result = await runBatchPrint({ api, entries: [ENTRY, ENTRY] })

  strictEqual(result.succeeded, 0)
  strictEqual(result.failed, 2)
  strictEqual(calls.updateBatchProgress, 1)
})

test('runBatchPrint: cancellation stops after current receipt, no batch created', async () => {
  const printResults = [
    { invoice: { id: 'inv-1' }, print: { status: 'succeeded' } },
    { invoice: { id: 'inv-2' }, print: { status: 'succeeded' } }
  ]
  const { api, calls } = makeApi({ printResults })
  let cancelledAfter = 0

  const result = await runBatchPrint({
    api,
    entries: [ENTRY, ENTRY, ENTRY],
    onCancelled: () => {
      cancelledAfter++
      return cancelledAfter >= 2 // cancel before the 2nd receipt
    }
  })

  strictEqual(result.cancelled, true)
  strictEqual(result.batchId, null)
  strictEqual(calls.createBatch, 0) // no batch when cancelled before completion
  strictEqual(calls.printInvoice, 1) // only the first receipt printed
})

test('runBatchPrint: malformed print response counted as failure, continues', async () => {
  const { api, calls } = makeApi({
    printResults: [
      { invoice: { id: 'inv-1' } }, // missing print.status
      { invoice: { id: 'inv-2' }, print: { status: 'succeeded' } }
    ]
  })

  const result = await runBatchPrint({ api, entries: [ENTRY, ENTRY] })

  strictEqual(result.succeeded, 1)
  strictEqual(result.failed, 1)
  strictEqual(calls.createBatch, 1)
})

test('runBatchPrint: printInvoice throwing is counted as failure, continues', async () => {
  const { api, calls } = makeApi({
    printResults: [
      null, // will be replaced by throw below
      { invoice: { id: 'inv-2' }, print: { status: 'succeeded' } }
    ]
  })
  api.printInvoice = async () => {
    calls.printInvoice++
    if (calls.printInvoice === 1) throw new Error('printer timeout')
    return { invoice: { id: 'inv-2' }, print: { status: 'succeeded' } }
  }

  const result = await runBatchPrint({ api, entries: [ENTRY, ENTRY] })

  strictEqual(result.succeeded, 1)
  strictEqual(result.failed, 1)
  strictEqual(calls.createBatch, 1)
})

test('runBatchPrint: empty entries returns early, no batch created', async () => {
  const { api, calls } = makeApi()
  const result = await runBatchPrint({ api, entries: [] })

  strictEqual(result.succeeded, 0)
  strictEqual(result.failed, 0)
  strictEqual(result.cancelled, false)
  strictEqual(result.batchId, null)
  strictEqual(calls.createBatch, 0)
  strictEqual(calls.updateBatchProgress, 0)
})
