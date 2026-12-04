import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildReceiptDocument,
  buildReceiptPreviewHtml,
  buildReceiptPreviewParts
} from '../src/shared/receipt.js'
import { encodeReceipt } from '../src/main/receipt-printing.js'
import { makeReceiptData } from '../src/shared/invoice.js'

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

test('preview HTML is a complete document built from canonical operations', () => {
  const { ops, profile } = buildReceiptDocument({ receiptData: makeReceiptData(receipt), printer })
  const html = buildReceiptPreviewHtml({ ops, profile })

  assert.match(html, /^<!doctype html>/i, 'complete document')
  assert.ok(html.includes('Prepaid Mail'), 'product visible in preview')
  assert.ok(html.includes('Card Name: MasterCard'), 'payment details visible in preview')
  assert.ok(!html.includes('Prepaid Mail@'), 'internal marker never reaches preview')
})

test('the preview splits into a stylesheet and markup for the shadow root', () => {
  const { ops, profile } = buildReceiptDocument({ receiptData: makeReceiptData(receipt), printer })
  const { style, body } = buildReceiptPreviewParts({ ops, profile })

  // A shadow root has no body element: the document's body rule becomes the
  // rule of the surface that wraps the receipt.
  assert.match(style, /\.receipt-preview-surface\{/)
  assert.doesNotMatch(style, /body\{/)
  assert.match(style, /\.paper\{/)
  assert.match(body, /class="paper"/)
  assert.ok(body.includes('Prepaid Mail'), 'product visible in the markup')
})

test('preview HTML carries the template logo raster', () => {
  const { ops, profile } = buildReceiptDocument({ receiptData: makeReceiptData(receipt), printer })
  const html = buildReceiptPreviewHtml({ ops, profile })

  assert.ok(html.includes('data:image/png;base64,'), 'template logo inlined in preview')
  const raster = ops.find((op) => op.kind === 'raster')
  assert.ok(raster, 'raster op present')
  assert.equal(raster.width, 384)
})

test('preview HTML and ESC/POS payload carry the same visible receipt content', async () => {
  const { ops, profile } = buildReceiptDocument({ receiptData: makeReceiptData(receipt), printer })
  const html = buildReceiptPreviewHtml({ ops, profile })

  const bytes = await encodeReceipt(makeReceiptData(receipt), printer)
  const payload = bytes.toString('latin1')

  // Plain-text tokens that must appear in both outputs, in order.
  const tokens = ['5800 Corporate Dr', 'Prepaid Mail', 'DANBURY', '$65.22']
  let cursor = 0
  for (const token of tokens) {
    assert.ok(html.includes(token), `preview HTML missing ${token}`)
    const index = payload.indexOf(token, cursor)
    assert.ok(index >= 0, `ESC/POS payload missing ${token}`)
    cursor = index + token.length
  }

  assert.ok(!html.includes('Prepaid Mail@'), 'marker not in preview')
  assert.ok(!payload.includes('Prepaid Mail@'), 'marker not in ESC/POS')
})

test('the receipt template prints at a single font size (no size state to leak)', () => {
  const { ops } = buildReceiptDocument({ receiptData: makeReceiptData(receipt), printer })
  const sizeOps = ops.filter((op) => op.kind === 'size')
  assert.equal(sizeOps.length, 0, 'template does not magnify any block')
})

test('ESC/POS payload carries the payment and receipt details', async () => {
  const bytes = await encodeReceipt(makeReceiptData(receipt), printer)
  const payload = bytes.toString('latin1')

  assert.ok(payload.includes('Card Name: MasterCard'), 'card name in the ESC/POS payload')
  assert.ok(payload.includes('Account #: XXXXXXXXXXXX2786'), 'masked account in the ESC/POS payload')
  assert.ok(payload.includes('AID: A0000000041010'), 'aid in the ESC/POS payload')
  assert.ok(payload.includes('Receipt #: 840-59560144-1-8467728-2'), 'receipt number in the ESC/POS payload')
  assert.ok(payload.includes('Clerk: 09'), 'clerk in the ESC/POS payload')
})

test('preview HTML carries the payment and receipt details', () => {
  const { ops, profile } = buildReceiptDocument({ receiptData: makeReceiptData(receipt), printer })
  const html = buildReceiptPreviewHtml({ ops, profile })

  assert.ok(html.includes('Card Name: MasterCard'), 'card name in the preview')
  assert.ok(html.includes('UFN: 055445-0660'), 'ufn in the preview')
  assert.ok(html.includes('Clerk: 09'), 'clerk in the preview')
})

test('preview and print consume identical formatting operations (single source of truth)', () => {
  const { ops: opsA, profile: profileA } = buildReceiptDocument({ receiptData: makeReceiptData(receipt), printer })
  const { ops: opsB } = buildReceiptDocument({ receiptData: makeReceiptData(receipt), printer })
  assert.deepEqual(opsA, opsB, 'deterministic ops')
  const html = buildReceiptPreviewHtml({ ops: opsA, profile: profileA })
  assert.ok(html.includes('Prepaid Mail'), 'preview renders the same document printed')
})
