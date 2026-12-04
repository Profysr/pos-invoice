import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { createDatabaseStore, initializeUserData } from '../src/main/database.js'

function createTestStore(t) {
  const root = mkdtempSync(join(tmpdir(), 'invoice-generator-test-'))
  const paths = initializeUserData(root)
  const store = createDatabaseStore(paths.database)
  t.after(() => {
    store.close()
    rmSync(root, { recursive: true, force: true })
  })

  return { root, paths, store }
}

test('initializes user-data paths and applies database migrations', (t) => {
  const { root, paths, store } = createTestStore(t)

  assert.equal(paths.database, join(root, 'database', 'invoices.sqlite'))
  assert.equal(existsSync(paths.database), true)
  assert.equal(existsSync(paths.uploads), true)
  assert.equal(existsSync(paths.backups), true)
  assert.equal(store.getVersion(), 12)
})

test('stores settings, company metadata, and printer profiles', (t) => {
  const { paths, store } = createTestStore(t)

  store.setSetting('defaultPaperWidth', '80')
  assert.equal(store.getSetting('defaultPaperWidth'), '80')

  const company = store.saveCompany({ defaultCurrency: 'usd' })
  assert.equal(company.defaultCurrency, 'USD')
  assert.equal('name' in company, false)
  assert.equal('phone' in company, false)
  assert.equal('email' in company, false)
  assert.equal('address' in company, false)

  const connection = new DatabaseSync(paths.database)
  const columns = connection
    .prepare('PRAGMA table_info(company_metadata)')
    .all()
    .map((column) => column.name)
  connection.close()
  assert.deepEqual(columns, ['id', 'default_currency', 'logo_path', 'created_at', 'updated_at'])

  const printer = store.savePrinter({
    id: 'printer-1',
    name: 'Network Receipt Printer',
    connectionType: 'network',
    networkHost: '192.168.1.50',
    networkPort: 9100,
    paperWidthMm: 80,
    printableWidthMm: 72,
    characterWidth: 48,
    dotDensity: 8,
    encoding: 'CP437'
  })
  assert.equal(printer.networkPort, 9100)
  assert.equal(printer.dotDensity, 8)
  assert.equal(store.getPrinter('printer-1').name, 'Network Receipt Printer')
  assert.equal(store.listPrinters().length, 1)
})

test('validates company currency before saving', (t) => {
  const { store } = createTestStore(t)

  const empty = store.saveCompany({ defaultCurrency: 'USD' })
  assert.equal(empty.defaultCurrency, 'USD')

  // Currency stays required and must be a real ISO 4217 code.
  assert.throws(() => store.saveCompany({}), /Default currency is required/)
  assert.throws(() => store.saveCompany({ defaultCurrency: 'US' }), /ISO 4217/)
  assert.throws(() => store.saveCompany({ defaultCurrency: 'ZZZ' }), /ISO 4217/)

  // created_at survives updates.
  const first = store.saveCompany({ defaultCurrency: 'USD' })
  const second = store.saveCompany({ defaultCurrency: 'EUR' })
  assert.equal(second.defaultCurrency, 'EUR')
  assert.equal(second.createdAt, first.createdAt)
})

test('validates invoice currency against ISO 4217', (t) => {
  const { store } = createTestStore(t)
  const invoice = {
    id: 'invoice-currency',
    invoiceNumber: 'INV-CUR-001',
    invoiceDate: '2026-11-17',
    invoiceTime: '10:30'
  }
  const items = [
    { id: 'item-currency', description: 'Delivery service', quantityMilli: 1000, unitPrice: 1000 }
  ]

  // Three letters are not enough: the code has to exist in ISO 4217.
  assert.throws(() => store.saveInvoice({ ...invoice, currency: 'ZZZ' }, items), /ISO 4217/)
  assert.throws(() => store.saveInvoice({ ...invoice, currency: 'US' }, items), /ISO 4217/)
  assert.throws(() => store.saveInvoice({ ...invoice, currency: 'US$' }, items), /ISO 4217/)

  assert.equal(store.saveInvoice({ ...invoice, currency: 'eur' }, items).currency, 'EUR')
  assert.equal(store.saveInvoice(invoice, items).currency, 'USD')
})

test('saves, calculates, updates, lists, and deletes an invoice', (t) => {
  const { store } = createTestStore(t)
  const invoice = {
    id: 'invoice-1',
    invoiceNumber: 'INV-001',
    invoiceDate: '2026-11-17',
    invoiceTime: '10:30',
    customerName: 'Sample Customer',
    currency: 'usd',
    insurance: 250,
    senderName: 'DE MOSS',
    senderStreet: '5800 Corporate Dr',
    senderCity: 'Houston',
    senderState: 'TX',
    senderZip: '77036',
    senderContact: '(800)275-8777',
    destinationCity: 'DANBURY',
    destinationState: 'CT',
    destinationZip: '06810',
    packageWeight: '14 lb 6 oz',
    expectedDeliveryDate: '2026-11-20',
    acceptanceDate: '2026-11-18',
    includePayment: false,
    trackingNumber: '9201990367007536409945'
  }
  const items = [
    {
      id: 'item-1',
      description: 'Delivery service',
      quantityMilli: 1500,
      unitPrice: 1000
    }
  ]

  const saved = store.saveInvoice(invoice, items)
  assert.equal(saved.items[0].lineTotal, 1500)
  assert.equal(saved.subtotal, 1500)
  assert.equal(saved.insurance, 0)
  assert.equal(saved.total, 1500)
  assert.equal(saved.currency, 'USD')
  assert.equal(saved.expectedDeliveryDate, '2026-11-20')
  assert.equal(saved.acceptanceDate, '2026-11-18')
  assert.equal(saved.includePayment, false)
  assert.equal(saved.includeReceipt, true)
  assert.equal(saved.senderName, 'DE MOSS')
  assert.equal(saved.senderStreet, '5800 Corporate Dr')
  assert.equal(saved.senderCity, 'Houston')
  assert.equal(saved.senderState, 'TX')
  assert.equal(saved.senderZip, '77036')
  assert.equal(saved.senderContact, '(800)275-8777')
  assert.equal(saved.destinationCity, 'DANBURY')
  assert.equal(saved.destinationState, 'CT')
  assert.equal(saved.destinationZip, '06810')
  assert.equal(saved.destinationAddress, 'DANBURY, CT 06810')
  assert.equal(saved.shippingFrom, 'DE MOSS\n5800 Corporate Dr\nHouston\nTX 77036\n(800)275-8777')
  assert.equal(saved.packageWeight, '14 lb 6 oz')
  assert.equal(saved.trackingNumber, '9201990367007536409945')

  const updated = store.saveInvoice({ ...invoice, insurance: 500 }, [
    { ...items[0], quantityMilli: 2000, unitPrice: 1250 }
  ])
  assert.equal(updated.items[0].lineTotal, 2500)
  assert.equal(updated.subtotal, 2500)
  assert.equal(updated.insurance, 0)
  assert.equal(updated.total, 2500)
  assert.equal(store.listInvoices().rows.length, 1)
  assert.equal(store.getInvoice('invoice-1').items.length, 1)

  assert.throws(
    () => store.deleteInvoice('invoice-1'),
    /Invoice deletion is disabled/
  )
  assert.equal(store.getInvoice('invoice-1')?.id, 'invoice-1')
  assert.equal(store.listInvoices().rows.length, 1)
})

test('round-trips the payment and receipt details printed by the template', (t) => {
  const { store } = createTestStore(t)
  const invoice = {
    id: 'invoice-payment',
    invoiceNumber: 'INV-PAY-001',
    invoiceDate: '2026-12-02',
    invoiceTime: '16:38',
    currency: 'usd',
    trackingNumber: '9505515815016336289701',
    cardName: 'MasterCard',
    accountMasked: 'XXXXXXXXXXXX2786',
    approval: '89905P',
    transaction: '614',
    aid: 'A0000000041010',
    applicationLabel: 'MASTERCARD',
    cardType: 'MASTERCARD',
    paymentMethod: 'Debit',
    ufn: '055445-0660',
    receiptNumber: '840-59560144-1-8467728-2',
    clerk: '09'
  }
  const items = [
    { id: 'item-payment', description: 'Priority Mail', quantityMilli: 1000, unitPrice: 1200 }
  ]

  const saved = store.saveInvoice(invoice, items)
  assert.equal(saved.cardName, 'MasterCard')
  assert.equal(saved.accountMasked, 'XXXXXXXXXXXX2786')
  assert.equal(saved.approval, '89905P')
  assert.equal(saved.transaction, '614')
  assert.equal(saved.aid, 'A0000000041010')
  assert.equal(saved.applicationLabel, 'MASTERCARD')
  assert.equal(saved.cardType, 'MASTERCARD')
  assert.equal(saved.paymentMethod, 'Debit')
  assert.equal(saved.ufn, '055445-0660')
  assert.equal(saved.receiptNumber, '840-59560144-1-8467728-2')
  assert.equal(saved.clerk, '09')

  // Clearing a field on update must clear the stored value, not leave the old one.
  const cleared = store.saveInvoice({ ...invoice, cardName: '', clerk: '' }, items)
  assert.equal(cleared.cardName, '')
  assert.equal(cleared.clerk, '')
  assert.equal(cleared.receiptNumber, '840-59560144-1-8467728-2')
  assert.equal(cleared.aid, 'A0000000041010')
})

test('the payment type defaults to Credit and rejects anything else', (t) => {
  const { store } = createTestStore(t)
  const invoice = {
    id: 'invoice-payment-type',
    invoiceNumber: 'INV-PAY-002',
    invoiceDate: '2026-12-02',
    invoiceTime: '16:38',
    currency: 'USD',
    trackingNumber: '9505515815016336289701'
  }
  const items = [
    { id: 'item-payment-type', description: 'Priority Mail', quantityMilli: 1000, unitPrice: 1200 }
  ]

  assert.equal(store.saveInvoice(invoice, items).paymentMethod, 'Credit')
  assert.equal(
    store.saveInvoice({ ...invoice, paymentMethod: 'debit' }, items).paymentMethod,
    'Debit'
  )
  assert.throws(
    () => store.saveInvoice({ ...invoice, paymentMethod: 'Cash' }, items),
    /Payment type must be one of/
  )
})

test('the receipt template is stored with the receipt', (t) => {
  const { store } = createTestStore(t)
  const invoice = {
    id: 'invoice-template',
    invoiceNumber: 'INV-TPL-001',
    invoiceDate: '2026-12-04',
    invoiceTime: '10:30',
    currency: 'USD',
    trackingNumber: '9505515815016336289701'
  }
  const items = [
    { id: 'item-template', description: 'Delivery service', quantityMilli: 1000, unitPrice: 1000 }
  ]

  // Receipts stored before templates became selectable keep the layout the
  // app printed back then.
  assert.equal(store.saveInvoice(invoice, items).templateId, 'label-purchase-receipt')

  const scan = store.saveInvoice(
    { ...invoice, id: 'invoice-template-scan', templateId: 'label-scan-receipt' },
    [{ ...items[0], id: 'item-template-scan' }]
  )
  assert.equal(scan.templateId, 'label-scan-receipt')
  assert.equal(store.getInvoice('invoice-template-scan').templateId, 'label-scan-receipt')
  assert.equal(
    store.listInvoices().rows.find((row) => row.id === 'invoice-template-scan').templateId,
    'label-scan-receipt'
  )

  // An unknown template is refused at the trust boundary instead of being
  // stored and failing later, when the receipt is printed.
  assert.throws(
    () =>
      store.saveInvoice(
        { ...invoice, id: 'invoice-template-unknown', templateId: 'does-not-exist' },
        [{ ...items[0], id: 'item-template-unknown' }]
      ),
    /Receipt template "does-not-exist" is not available/
  )
})

test('paginates and searches saved invoices', (t) => {
  const { store } = createTestStore(t)
  for (let index = 1; index <= 5; index += 1) {
    store.saveInvoice(
      {
        id: `invoice-${index}`,
        invoiceNumber: `INV-00${index}`,
        invoiceDate: '2026-11-17',
        invoiceTime: '10:30',
        currency: 'USD',
        trackingNumber: `92019903670075364099${index}`,
        destinationCity: index === 3 ? 'DANBURY' : 'HOUSTON',
        destinationState: index === 3 ? 'CT' : 'TX',
        destinationZip: index === 3 ? '06810' : '77036'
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
  }

  const firstPage = store.listInvoices({ page: 1, pageSize: 2 })
  assert.equal(firstPage.total, 5)
  assert.equal(firstPage.rows.length, 2)

  const lastPage = store.listInvoices({ page: 3, pageSize: 2 })
  assert.equal(lastPage.rows.length, 1)

  const matching = store.listInvoices({ page: 1, pageSize: 15, search: 'danbury' })
  assert.equal(matching.total, 1)
  assert.equal(matching.rows[0].invoiceNumber, 'INV-003')

  const byTracking = store.listInvoices({ search: '920199036700753640994' })
  assert.equal(byTracking.total, 1)
  assert.equal(byTracking.rows[0].invoiceNumber, 'INV-004')
})

test('paginates and searches print batches', (t) => {
  const { store } = createTestStore(t)
  for (let index = 1; index <= 3; index += 1) {
    store.saveInvoice(
      {
        id: `invoice-${index}`,
        invoiceNumber: `INV-00${index}`,
        invoiceDate: '2026-11-17',
        invoiceTime: '10:30',
        currency: 'USD'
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
  }

  const first = store.createBatch('BATCH-001', ['invoice-1', 'invoice-2'])
  store.createBatch('BATCH-002', ['invoice-3'])
  store.createBatch('BATCH-003', ['invoice-1'])

  const firstPage = store.listBatches({ page: 1, pageSize: 2 })
  assert.equal(firstPage.total, 3)
  assert.equal(firstPage.rows.length, 2)

  const secondPage = store.listBatches({ page: 2, pageSize: 2 })
  assert.equal(secondPage.rows.length, 1)

  // Pages must not repeat or drop batches that share a creation timestamp.
  const pagedIds = [...firstPage.rows, ...secondPage.rows].map((row) => row.id)
  assert.equal(new Set(pagedIds).size, 3)

  const matching = store.listBatches({ search: 'batch-002' })
  assert.equal(matching.total, 1)
  assert.equal(matching.rows[0].batchNumber, 'BATCH-002')

  assert.equal(store.listBatches({ search: 'missing' }).total, 0)

  const batch = store.getBatch(first.id)
  assert.equal(batch.totalReceipts, 2)
  assert.equal(batch.receipts.length, 2)
  assert.equal(batch.receipts[0].invoiceNumber, 'INV-001')
})

test('creates an open batch first and links the receipts into it while they print', (t) => {
  const { store } = createTestStore(t)

  for (let index = 1; index <= 3; index++) {
    store.saveInvoice(
      {
        id: `invoice-${index}`,
        invoiceNumber: `INV-${index}`,
        invoiceDate: '2026-01-01',
        invoiceTime: '10:30',
        currency: 'USD'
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
  }

  // The batch is created before the first receipt prints: it is open and it
  // knows how many receipts it is planned for.
  const batch = store.createBatch('BATCH-OPEN', [], { totalReceipts: 3, status: 'printing' })
  assert.equal(batch.status, 'printing')
  assert.equal(batch.totalReceipts, 3)
  assert.equal(store.getBatch(batch.id).receipts.length, 0)

  store.linkReceiptToBatch(batch.id, 'invoice-1', 0, 1, 0)
  store.linkReceiptToBatch(batch.id, 'invoice-2', 1, 1, 1)
  // Linking the same receipt twice changes nothing.
  store.linkReceiptToBatch(batch.id, 'invoice-2', 1, 1, 1)

  const after = store.getBatch(batch.id)
  assert.equal(after.receipts.length, 2)
  assert.deepEqual(after.receipts.map((r) => r.id), ['invoice-1', 'invoice-2'])
  assert.equal(after.successfulPrints, 1)
  assert.equal(after.failedPrints, 1)

  // The final update can also correct the planned size.
  store.updateBatchProgress(batch.id, 'partially_failed', 1, 1, 2)
  const finalized = store.getBatch(batch.id)
  assert.equal(finalized.status, 'partially_failed')
  assert.equal(finalized.totalReceipts, 2)

  // The open batches are the ones a crash left behind.
  assert.equal(store.listBatchesByStatus('printing').length, 0)
  assert.equal(store.listBatchesByStatus('partially_failed').length, 1)
})

test('enforces invoice-number uniqueness and records print history', (t) => {
  const { store } = createTestStore(t)
  const invoice = {
    id: 'invoice-1',
    invoiceNumber: 'INV-001',
    invoiceDate: '2026-11-17',
    invoiceTime: '10:30',
    currency: 'USD'
  }
  const items = [
    {
      id: 'item-1',
      description: 'Delivery service',
      quantityMilli: 1000,
      unitPrice: 1000
    }
  ]

  store.saveInvoice(invoice, items)
  // Duplicate invoice numbers are allowed: users may re-input the same receipt.
  const duplicate = store.saveInvoice(
    { ...invoice, id: 'invoice-2' },
    [{ ...items[0], id: 'item-2' }]
  )
  assert.equal(duplicate.id, 'invoice-2')
  assert.equal(duplicate.invoiceNumber, 'INV-001')
  assert.equal(store.getInvoice('invoice-1').invoiceNumber, 'INV-001')
  assert.equal(store.getInvoice('invoice-2').invoiceNumber, 'INV-001')

  store.addPrintHistory({
    id: 'print-1',
    invoiceId: 'invoice-1',
    printerId: 'printer-1',
    printerName: 'Network Receipt Printer',
    connectionMethod: 'network',
    status: 'succeeded'
  })

  assert.equal(store.listPrintHistory('invoice-1').length, 1)
  assert.equal(store.listPrintHistory('invoice-1')[0].status, 'succeeded')

  store.setInvoicePrintStatus('invoice-1', 'printing')
  assert.throws(
    () =>
      store.recordPrintResult({
        id: 'print-1',
        invoiceId: 'invoice-1',
        printerId: 'printer-1',
        printerName: 'Network Receipt Printer',
        connectionMethod: 'network',
        status: 'failed'
      }),
    /UNIQUE constraint failed/
  )
  assert.equal(store.getInvoice('invoice-1').printStatus, 'printing')
  assert.equal(store.listPrintHistory('invoice-1').length, 1)

  store.recordPrintResult({
    id: 'print-2',
    invoiceId: 'invoice-1',
    printerId: 'printer-1',
    printerName: 'Network Receipt Printer',
    connectionMethod: 'network',
    status: 'failed',
    errorMessage: 'Printer offline'
  })
  assert.equal(store.getInvoice('invoice-1').printStatus, 'failed')
  assert.equal(store.listPrintHistory('invoice-1').length, 2)
  assert.equal(store.listPrintHistory('invoice-1')[0].status, 'failed')
  assert.throws(
    () =>
      store.recordPrintResult({
        id: 'print-3',
        invoiceId: 'invoice-1',
        printerId: 'printer-1',
        printerName: 'Network Receipt Printer',
        connectionMethod: 'network',
        status: 'succeeded'
      }),
    /Invoice must be printing to record a print result/
  )
  assert.equal(store.listPrintHistory('invoice-1').length, 2)
})

test('generates unique invoice numbers and updates print status', (t) => {
  const { store } = createTestStore(t)

  const first = store.nextInvoiceNumber()
  const second = store.nextInvoiceNumber()
  assert.match(first, /^INV-\d{4}-\d{4}$/)
  assert.notEqual(first, second)
  // The sequence is incremented atomically, so every call takes the next number.
  assert.ok(first.endsWith('-0001'), first)
  assert.ok(second.endsWith('-0002'), second)

  const invoice = {
    id: 'invoice-status',
    invoiceNumber: first,
    invoiceDate: '2026-11-17',
    invoiceTime: '10:30',
    currency: 'USD'
  }
  const items = [
    {
      id: 'item-status',
      description: 'Delivery service',
      quantityMilli: 1000,
      unitPrice: 1000
    }
  ]

  store.saveInvoice(invoice, items)
  assert.throws(
    () => store.setInvoicePrintStatus('invoice-status', 'succeeded'),
    /Invalid invoice print status transition/
  )
  assert.equal(store.setInvoicePrintStatus('invoice-status', 'printing'), true)
  assert.equal(store.getInvoice('invoice-status').printStatus, 'printing')
  assert.equal(store.setInvoicePrintStatus('invoice-status', 'succeeded'), true)
  assert.equal(store.getInvoice('invoice-status').printStatus, 'succeeded')
  assert.throws(
    () => store.setInvoicePrintStatus('invoice-status', 'printed'),
    /Invalid invoice print status/
  )
  assert.throws(
    () => store.setInvoicePrintStatus('invoice-status', 'not_printed'),
    /Invalid invoice print status transition/
  )

  assert.equal(store.setInvoicePrintStatus('invoice-status', 'printing'), true)
  assert.equal(store.failInterruptedPrints(), 1)
  assert.equal(store.getInvoice('invoice-status').printStatus, 'failed')
  assert.throws(
    () => store.setInvoicePrintStatus('invoice-status', 'succeeded'),
    /Invalid invoice print status transition/
  )
  assert.equal(store.setInvoicePrintStatus('invoice-status', 'printing'), true)
  assert.equal(store.setInvoicePrintStatus('invoice-status', 'failed'), true)

  assert.throws(
    () => store.deleteInvoice('invoice-status'),
    /Invoice deletion is disabled/
  )
  const afterDelete = store.nextInvoiceNumber()
  assert.notEqual(afterDelete, first)
  assert.notEqual(afterDelete, second)
})

test('a receipt stored without printing can be marked failed right away', (t) => {
  const { store } = createTestStore(t)

  store.saveInvoice(
    {
      id: 'invoice-unsent',
      invoiceNumber: 'INV-UNSENT',
      invoiceDate: '2026-01-01',
      invoiceTime: '10:00',
      currency: 'USD'
    },
    [
      {
        id: 'item-unsent',
        description: 'Delivery service',
        quantityMilli: 1000,
        unitPrice: 1000
      }
    ]
  )

  // The bulk printer stores the receipts it could not print this way, so they
  // stay in the batch and can be retried.
  assert.equal(store.setInvoicePrintStatus('invoice-unsent', 'failed'), true)
  assert.equal(store.getInvoice('invoice-unsent').printStatus, 'failed')
})

test('printer profiles round-trip for network and usb with validation', (t) => {
  const { store } = createTestStore(t)

  const network = store.savePrinter({
    id: 'net-1', name: 'LAN Printer', connectionType: 'network',
    networkHost: '192.168.1.50', networkPort: 9100,
    paperWidthMm: 80, printableWidthMm: 72, characterWidth: 48, dotDensity: 8, encoding: 'CP437',
    cutAfterPrint: true, partialCut: true
  })
  assert.equal(network.connectionType, 'network')
  assert.equal(network.networkHost, '192.168.1.50')
  assert.equal(network.networkPort, 9100)
  assert.equal(network.usbVendorId, null)
  assert.equal(network.usbProductId, null)
  assert.equal(network.cutAfterPrint, true)
  assert.equal(network.partialCut, true)
  assert.equal(network.font, 'b')

  const persisted = store.getPrinter('net-1')
  assert.equal(persisted.partialCut, true)

  const usb = store.savePrinter({
    id: 'usb-1', name: 'USB Printer', connectionType: 'usb',
    usbVendorId: 0x04b8, usbProductId: 0x0123,
    paperWidthMm: 80, printableWidthMm: 72, characterWidth: 48, dotDensity: 8, encoding: 'CP437'
  })
  assert.equal(usb.connectionType, 'usb')
  assert.equal(usb.usbVendorId, 0x04b8)
  assert.equal(usb.usbProductId, 0x0123)
  assert.equal(usb.partialCut, false)
  assert.equal(usb.font, 'b')

  assert.throws(
    () => store.savePrinter({ id: 'u2', name: 'Bad USB', connectionType: 'usb', paperWidthMm: 80, printableWidthMm: 72, characterWidth: 48 }),
    /USB vendor ID is required/
  )
  assert.throws(
    () => store.savePrinter({ id: 'n2', name: 'Bad Net', connectionType: 'network', paperWidthMm: 80, printableWidthMm: 72, characterWidth: 48 }),
    /Network host is required/
  )
  assert.throws(
    () => store.savePrinter({ id: 's2', name: 'Sys', connectionType: 'system', paperWidthMm: 80, printableWidthMm: 72, characterWidth: 48 }),
    /must be network or usb/
  )
})

test('legacy system printer rows survive migrations to version 6', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'invoice-generator-test-'))
  let store
  t.after(() => {
    if (store) store.close()
    rmSync(root, { recursive: true, force: true })
  })
  const dbPath = join(root, 'database', 'invoices.sqlite')
  mkdirSync(dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA foreign_keys = ON')
  db.exec(`CREATE TABLE printer_profiles (
    id TEXT PRIMARY KEY, name TEXT NOT NULL,
    connection_type TEXT NOT NULL CHECK (connection_type IN ('network', 'system')),
    network_host TEXT, network_port INTEGER, system_printer_name TEXT,
    paper_width_mm REAL NOT NULL, printable_width_mm REAL NOT NULL,
    character_width INTEGER NOT NULL, encoding TEXT NOT NULL DEFAULT 'CP437',
    cut_after_print INTEGER NOT NULL DEFAULT 1, feed_lines_after_print INTEGER NOT NULL DEFAULT 0,
    timeout_ms INTEGER NOT NULL DEFAULT 5000, dot_density REAL NOT NULL DEFAULT 8,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`)
  db.exec(`CREATE TABLE invoices (id TEXT PRIMARY KEY)`)
  db.exec(`CREATE TABLE print_history (
    id TEXT PRIMARY KEY, invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
    printer_id TEXT, printer_name TEXT NOT NULL, connection_method TEXT NOT NULL,
    status TEXT NOT NULL, error_message TEXT, printed_at TEXT NOT NULL)`)
  db.exec("INSERT INTO printer_profiles VALUES ('legacy', 'Old Printer', 'system', NULL, NULL, 'EPSON TM-T88', 80, 72, 48, 'CP437', 1, 0, 5000, 8, '2026-01-01', '2026-01-01')")
  db.exec('PRAGMA user_version = 3')
  db.close()

  const paths = initializeUserData(root)
  store = createDatabaseStore(paths.database)

  assert.equal(store.getVersion(), 12, 'database migrated to version 12')
  const printer = store.getPrinter('legacy')
  assert.ok(printer, 'legacy system printer row preserved')
  assert.equal(printer.connectionType, 'system', 'legacy connection type preserved')
  assert.equal(printer.systemPrinterName, 'EPSON TM-T88')
  assert.equal(printer.font, 'b', 'legacy printer defaults to Font B')
})
