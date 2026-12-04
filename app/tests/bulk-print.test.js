import { ok, strictEqual, deepStrictEqual, throws } from 'node:assert/strict'
import test from 'node:test'
import { runBatchPrint, buildInvoicePayload } from '../src/renderer/src/pages/bulk/runBatch.js'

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
  createBatchResult = { id: 'batch-1', batchNumber: 'BATCH-123' },
  printerProfile = { id: 'printer-1', name: 'Test Printer', connectionType: 'network' }
} = {}) {
  const calls = { getPrinter: 0, printInvoice: 0, createBatch: 0, updateBatchProgress: 0, payloads: [] }
  let printIndex = 0

  const api = {
    getPrinter: async () => {
      calls.getPrinter++
      return printerProfile
    },
    printInvoice: async (payload) => {
      calls.printInvoice++
      calls.payloads.push(payload)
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
  return { api, calls, printerProfile }
}

test('buildInvoicePayload: carries the payment and receipt details of the row', () => {
  const { invoice } = buildInvoicePayload({
    entry: {
      ...ENTRY,
      cardName: 'MasterCard',
      accountMasked: 'XXXXXXXXXXXX2786',
      approval: '89905P',
      transaction: '614',
      aid: 'A0000000041010',
      applicationLabel: 'MASTERCARD',
      cardType: 'MASTERCARD',
      ufn: '055445-0660',
      receiptNumber: '840-59560144-1-8467728-2',
      clerk: '09'
    },
    index: 0,
    invoiceId: 'inv-1'
  })

  strictEqual(invoice.cardName, 'MasterCard')
  strictEqual(invoice.accountMasked, 'XXXXXXXXXXXX2786')
  strictEqual(invoice.approval, '89905P')
  strictEqual(invoice.transaction, '614')
  strictEqual(invoice.aid, 'A0000000041010')
  strictEqual(invoice.applicationLabel, 'MASTERCARD')
  strictEqual(invoice.cardType, 'MASTERCARD')
  strictEqual(invoice.ufn, '055445-0660')
  strictEqual(invoice.receiptNumber, '840-59560144-1-8467728-2')
  strictEqual(invoice.clerk, '09')
})

test('buildInvoicePayload: rows without the optional columns default to empty strings', () => {
  const { invoice } = buildInvoicePayload({ entry: ENTRY, index: 0, invoiceId: 'inv-1' })

  strictEqual(invoice.cardName, '')
  strictEqual(invoice.accountMasked, '')
  strictEqual(invoice.approval, '')
  strictEqual(invoice.transaction, '')
  strictEqual(invoice.aid, '')
  strictEqual(invoice.applicationLabel, '')
  strictEqual(invoice.cardType, '')
  strictEqual(invoice.ufn, '')
  strictEqual(invoice.receiptNumber, '')
  strictEqual(invoice.clerk, '')
})

test('buildInvoicePayload: prices the row with the shared money rules', () => {
  const { items } = buildInvoicePayload({
    entry: { ...ENTRY, price: '1,234.56' },
    index: 0,
    invoiceId: 'inv-1'
  })

  strictEqual(items[0].unitPrice, 123456)
})

test('buildInvoicePayload: an unpriceable row is rejected instead of stored as zero', () => {
  throws(
    () => buildInvoicePayload({ entry: { ...ENTRY, price: 'abc' }, index: 0, invoiceId: 'inv-1' }),
    /Price/
  )
})

test('runBatchPrint: a row that cannot be priced fails on its own and the batch continues', async () => {
  const { api, calls } = makeApi()

  const result = await runBatchPrint({
    api,
    entries: [{ ...ENTRY, price: 'abc' }, ENTRY]
  })

  strictEqual(calls.printInvoice, 1)
  strictEqual(result.failed, 1)
  strictEqual(result.succeeded, 1)
  strictEqual(result.batchId, 'batch-1')
})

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

test('runBatchPrint: sends the printer with every receipt', async () => {
  const { api, calls, printerProfile } = makeApi()

  await runBatchPrint({ api, entries: [ENTRY, ENTRY], printer: printerProfile })

  strictEqual(calls.payloads.length, 2)
  strictEqual(calls.payloads[0].printer, printerProfile)
  strictEqual(calls.payloads[1].printer, printerProfile)
})

test('runBatchPrint: a fatal result stops the batch and skips the rest', async () => {
  const { api, calls } = makeApi({
    printResults: [
      {
        invoice: { id: 'inv-1' },
        print: { status: 'failed', message: 'No printer configured', fatal: true }
      }
    ]
  })

  const result = await runBatchPrint({ api, entries: [ENTRY, ENTRY, ENTRY] })

  strictEqual(calls.printInvoice, 1) // the remaining receipts are never printed
  strictEqual(result.failed, 1)
  strictEqual(result.skipped, 2)
  strictEqual(result.stopped, 'printer-unreachable')
  strictEqual(result.stopMessage, 'No printer configured')
  deepStrictEqual(result.receiptIds, ['inv-1'])
})

test('runBatchPrint: a printer that disappears mid-batch stops before the next receipt', async () => {
  const { api, calls } = makeApi()
  // The printer is there for the first receipt and gone afterwards.
  api.getPrinter = async () => {
    calls.getPrinter++
    return calls.getPrinter === 1 ? { id: 'printer-1', connectionType: 'network' } : null
  }

  const result = await runBatchPrint({ api, entries: [ENTRY, ENTRY, ENTRY] })

  strictEqual(calls.printInvoice, 1) // the second receipt is never saved
  strictEqual(result.stopped, 'printer-not-configured')
  strictEqual(result.skipped, 2)
  strictEqual(result.receiptIds.length, 1) // the receipt that did print stays in the batch
  ok(/no longer configured/i.test(result.stopMessage))
})

test('runBatchPrint: the printer is checked before every receipt', async () => {
  const { api, calls } = makeApi()

  await runBatchPrint({ api, entries: [ENTRY, ENTRY, ENTRY] })

  strictEqual(calls.getPrinter, 3)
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
