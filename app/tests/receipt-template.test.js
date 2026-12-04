import assert from 'node:assert/strict'
import test from 'node:test'
import { buildReceiptDocument, buildPrinterProfile } from '../src/shared/receipt.js'
import { getReceiptTemplate } from '../src/shared/receipt-templates.js'
import { encodeEscPos, profiles } from 'retail-print-kit'
import { makeReceiptData } from '../src/shared/invoice.js'
import iconv from 'iconv-lite'

const RECEIPT_TEMPLATE = getReceiptTemplate('label-purchase-receipt').template

const receipt = {
  senderName: 'DE MOSS',
  senderStreet: '5800 Corporate Dr',
  senderCity: 'Houston',
  senderState: 'TX',
  senderZip: '77036',
  invoiceDate: '2026-08-10',
  invoiceTime: '18:06',
  trackingNumber: '9201990367007536409945',
  subtotal: 6522,
  shippingService: 'Prepaid Mail',
  expectedDeliveryDate: '2026-08-13',
  destinationCity: 'DANBURY',
  destinationState: 'CT',
  destinationZip: '06810',
  currency: 'USD',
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
}

const printer = { characterWidth: 42, paperWidthMm: 80 }

function opsText(ops) {
  return ops
    .filter((op) => op.kind === 'text')
    .map((op) => op.text.replace(/\n$/, ''))
}

function render(receiptData, printerOverride) {
  return buildReceiptDocument({ receiptData, printer: printerOverride || printer }).ops
}

test('renders the full shipping receipt with all sections', () => {
  const ops = render(makeReceiptData(receipt))
  const text = opsText(ops)

  assert.ok(text.some((t) => t.includes('5800 Corporate Dr')), 'sender address present')
  assert.ok(text.some((t) => t.includes('8/10/2026')), 'date present')
  assert.ok(text.some((t) => t.includes('06:06 PM')), 'time present')
  assert.ok(text.some((t) => t.includes('TRACKING NUMBER')), 'tracking section present')
  assert.ok(text.some((t) => t.includes('Product')), 'table header present')
  assert.ok(text.some((t) => t.includes('Prepaid Mail')), 'product present')
  assert.ok(text.some((t) => t.includes('DANBURY')), 'destination present')
  assert.ok(text.some((t) => t.includes('Expected Delivery Date')), 'delivery present')
  assert.ok(text.some((t) => t.includes('Tracking #:')), 'tracking present')
  assert.ok(text.some((t) => t.includes('Up to $100.00 included')), 'fixed insurance present')
  assert.ok(text.some((t) => t.includes('$0.00')), 'fixed insurance amount present')
  assert.ok(text.some((t) => t.includes('$65.22')), 'total present')
  assert.ok(text.some((t) => t.includes('Credit Card Remit')), 'payment section present')
  assert.ok(text.some((t) => t.includes('Send tracking number to 28777')), 'footer present')

  const insuranceIndex = text.findIndex((t) => t.includes('Up to $100.00 included'))
  const totalIndex = text.findIndex((t) => t.includes('Total'))
  assert.ok(insuranceIndex >= 0 && insuranceIndex < totalIndex, 'insurance is printed before Total')
})

test('renders the payment and receipt details', () => {
  const text = opsText(render(makeReceiptData(receipt)))

  assert.ok(text.some((t) => t.includes('Card Name: MasterCard')), 'card name present')
  assert.ok(text.some((t) => t.includes('Account #: XXXXXXXXXXXX2786')), 'masked account present')
  assert.ok(text.some((t) => t.includes('Approval #: 89905P')), 'approval present')
  assert.ok(text.some((t) => t.includes('Transaction #: 614')), 'transaction present')
  assert.ok(
    text.some((t) => t.includes('AID: A0000000041010') && t.includes('Contactless')),
    'aid with contactless marker present'
  )
  assert.ok(text.some((t) => t.includes('AL: MASTERCARD')), 'application label present')
  assert.ok(text.some((t) => t.includes('UFN: 055445-0660')), 'ufn present')
  assert.ok(
    text.some((t) => t.includes('Receipt #: 840-59560144-1-8467728-2')),
    'receipt number present'
  )
  assert.ok(text.some((t) => t.includes('Clerk: 09')), 'clerk present')
})

test('encodes the tracking QR without the grouped spaces of the printed number', () => {
  const ops = render(makeReceiptData(receipt))
  const qr = ops.filter((op) => op.kind === 'qr')
  assert.ok(qr.length >= 1, 'tracking QR present')
  assert.ok(
    qr.some((op) => op.data.includes('tLabels=9201990367007536409945')),
    'QR carries the unspaced tracking number'
  )
  assert.ok(
    qr.every((op) => !op.data.includes(' ')),
    'no QR payload contains raw spaces'
  )
})

test('marks the product name with the registered trademark', () => {
  const text = opsText(render(makeReceiptData(receipt)))
  assert.ok(text.some((t) => t.includes('Prepaid Mail®')), 'product carries the ® mark')
})

test('date and time render on one row: date left, time right', () => {
  const ops = render(makeReceiptData(receipt))
  const text = opsText(ops)
  const dateTimeIndex = text.findIndex((t) => t.includes('8/10/2026'))
  assert.ok(dateTimeIndex >= 0, 'date/time row present')
  const row = text[dateTimeIndex]
  assert.ok(row.startsWith('08/10/2026'), 'date starts the row: ' + JSON.stringify(row))
  assert.ok(row.endsWith('06:06 PM'), 'time ends the row: ' + JSON.stringify(row))
})

test('table columns align to reference positions', () => {
  const ops = render(makeReceiptData(receipt))
  const text = opsText(ops)
  const header = text.find((t) => t.includes('Product'))
  assert.ok(header, 'header row present')
  assert.ok(header.startsWith('Product'), 'Product starts at left edge: ' + JSON.stringify(header))
  assert.ok(header.includes('Qty'), 'Qty column present')
  assert.ok(header.includes('Unit'), 'Unit Price column present')
  assert.ok(header.endsWith('Price'), 'Price ends the row: ' + JSON.stringify(header))
})

test('shipment section indentation matches reference levels', () => {
  const ops = render(makeReceiptData(receipt))
  const text = opsText(ops)
  const dest = text.find((t) => t.includes('DANBURY'))
  assert.ok(dest, 'destination present')
  assert.ok(dest.startsWith('    DANBURY'), 'destination indented ~4 spaces: ' + JSON.stringify(dest))
})

test('encodes to valid ESC/POS bytes for the 80 mm generic profile', () => {
  const ops = render(makeReceiptData(receipt))
  const bytes = encodeEscPos(ops, profiles['generic-escpos'])
  assert.ok(Buffer.isBuffer(bytes))
  assert.ok(bytes.length > 0)
  assert.ok(bytes.toString('latin1').includes('Prepaid Mail'))
})

test('omits optional shipping details while keeping fixed insurance', () => {
  const ops = render(
    makeReceiptData({ ...receipt, destinationCity: '', destinationState: '', destinationZip: '' })
  )
  const text = opsText(ops)
  assert.ok(!text.some((t) => t.includes('DANBURY')), 'destination omitted')
  assert.ok(text.some((t) => t.includes('Up to $100.00 included')), 'fixed insurance kept')
  assert.ok(text.some((t) => t.includes('$0.00')), 'fixed insurance amount kept')
})

test('keeps the fixed insurance row on one line at supported paper widths', () => {
  for (const characterWidth of [32, 42, 48]) {
    const text = opsText(
      render(makeReceiptData(receipt), { characterWidth, paperWidthMm: 80 })
    )
    const insuranceRow = text.find((t) => t.includes('Insurance'))
    assert.ok(insuranceRow, `insurance row present at ${characterWidth} columns`)
    assert.ok(
      insuranceRow.includes('$0.00'),
      `insurance amount is not on the row at ${characterWidth} columns: ${JSON.stringify(insuranceRow)}`
    )
    assert.ok(
      text.some((t) => t.includes('Up to $100.00 included')),
      `insurance label missing at ${characterWidth} columns`
    )
  }
})

test('wraps long product descriptions to the printer width', () => {
  const ops = render(
    makeReceiptData({ ...receipt, shippingService: 'A very long shipping service description that exceeds the line width' })
  )
  const lines = ops
    .filter((op) => op.kind === 'text')
    .flatMap((op) => op.text.replace(/\n$/, '').split('\n'))
  assert.ok(lines.some((t) => t.includes('very long')), 'long product text rendered')
})

test('maps a single stored line item onto the table columns', () => {
  const ops = render(makeReceiptData(receipt))
  const text = opsText(ops)
  const row = text.find((t) => t.includes('Prepaid Mail'))
  assert.ok(row, 'product description rendered')
  assert.ok(row.includes('$65.22'), `price rendered as money: ${JSON.stringify(row)}`)
  assert.equal(row.match(/\$65\.22/g)?.length, 1, 'unit price column is empty')
})

test('uses 58 mm profile when paper width is 58', () => {
  const ops = render(makeReceiptData(receipt), { characterWidth: 32, paperWidthMm: 58 })
  const bytes = encodeEscPos(ops, profiles['generic-escpos-58'])
  assert.ok(Buffer.isBuffer(bytes))
  assert.ok(bytes.length > 0)
})

test('template constant has version 1 and blocks', () => {
  assert.equal(RECEIPT_TEMPLATE.version, 1)
  assert.ok(Array.isArray(RECEIPT_TEMPLATE.blocks))
  assert.ok(RECEIPT_TEMPLATE.blocks.length > 0)
})

test('default printer profile encodes ® instead of falling back to ?', () => {
  const profile = buildPrinterProfile({})
  assert.equal(profile.encoding, 'cp850')
  assert.equal(profile.codepage, 2)
  // CP437 turns ® into `?` (0x3f); CP850 encodes it as 0xa9.
  assert.equal(iconv.encode('®', 'cp437').toString('hex'), '3f')
  assert.equal(iconv.encode('®', profile.encoding).toString('hex'), 'a9')
})
