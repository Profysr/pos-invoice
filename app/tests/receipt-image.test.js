import assert from 'node:assert/strict'
import test from 'node:test'
import { renderReceiptPng } from '../src/main/receipt-image.js'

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

const printer = { characterWidth: 42, paperWidthMm: 80, printableWidthMm: 72, dotDensity: 8 }

test('renderReceiptPng returns an anti-aliased 8-bit greyscale PNG of the receipt', () => {
  const png = renderReceiptPng(receipt, printer)

  assert.deepEqual(
    [...png.subarray(0, 8)],
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    'PNG signature'
  )
  assert.equal(png.subarray(24, 26)[0], 8, 'eight bits per pixel')
  assert.equal(png.subarray(24, 26)[1], 0, 'greyscale without colour')
  // Full paper width: 576 dots x 2 px per dot. The print-area margins are printer-only.
  assert.equal(png.readUInt32BE(16), 1152, 'width in pixels')
  assert.ok(png.length > 1000, 'receipt has content')
})

test('renderReceiptPng rejects a missing receipt', () => {
  assert.throws(() => renderReceiptPng(null, printer), /Missing receipt data/)
})

test('the PNG uses the template stored on the receipt', () => {
  // A reprint reproduces the layout the receipt was created with, so the
  // receipt row is the source of truth - not the current setting.
  const purchase = renderReceiptPng({ ...receipt, templateId: 'label-purchase-receipt' }, printer)
  const scan = renderReceiptPng({ ...receipt, templateId: 'label-scan-receipt' }, printer)

  assert.notEqual(Buffer.compare(purchase, scan), 0, 'the two layouts render differently')
})

test('a receipt whose template is gone refuses to render', () => {
  assert.throws(
    () => renderReceiptPng({ ...receipt, templateId: 'does-not-exist' }, printer),
    /Receipt template "does-not-exist" is not available/
  )
})
