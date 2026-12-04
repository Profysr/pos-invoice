import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_RECEIPT_TEMPLATE_ID,
  RECEIPT_TEMPLATES,
  getReceiptTemplate,
  getReceiptTemplateName,
  isReceiptTemplateId
} from '../src/shared/receipt-templates.js'
import { buildReceiptDocument } from '../src/shared/receipt.js'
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
  currency: 'USD'
}

function textOf(ops) {
  return ops
    .filter((op) => op.kind === 'text')
    .map((op) => op.text)
    .join('\n')
}

test('the registry holds both receipt templates', () => {
  assert.deepEqual(
    RECEIPT_TEMPLATES.map((entry) => entry.id),
    ['label-purchase-receipt', 'label-scan-receipt']
  )
  assert.deepEqual(
    RECEIPT_TEMPLATES.map((entry) => entry.name),
    ['Label Purchase Receipt', 'Label Scan Receipt']
  )
  for (const entry of RECEIPT_TEMPLATES) {
    assert.ok(Array.isArray(entry.template.blocks), `${entry.id} has blocks`)
    assert.ok(entry.template.blocks.length > 0, `${entry.id} is not empty`)
  }
})

test('the default template is the one the app printed before templates became selectable', () => {
  assert.equal(DEFAULT_RECEIPT_TEMPLATE_ID, 'label-purchase-receipt')
  assert.equal(getReceiptTemplate(undefined).id, DEFAULT_RECEIPT_TEMPLATE_ID)
})

test('an unknown template id is refused instead of silently changing the layout', () => {
  // A receipt that points at a removed template must not print in another
  // layout: the user has to choose a template in Settings first.
  assert.throws(
    () => getReceiptTemplate('does-not-exist'),
    /Receipt template "does-not-exist" is not available/
  )
  assert.equal(isReceiptTemplateId('does-not-exist'), false)
  assert.equal(isReceiptTemplateId('label-scan-receipt'), true)
})

test('the template name lookup never throws, so the History table can render', () => {
  assert.equal(getReceiptTemplateName('label-scan-receipt'), 'Label Scan Receipt')
  assert.equal(getReceiptTemplateName('label-purchase-receipt'), 'Label Purchase Receipt')
  // A removed template still shows something instead of breaking the table.
  assert.equal(getReceiptTemplateName('does-not-exist'), 'does-not-exist')
  assert.equal(getReceiptTemplateName(''), '')
})

test('buildReceiptDocument renders the template it was given', () => {
  const printer = { characterWidth: 42, paperWidthMm: 80 }
  const receiptData = makeReceiptData(receipt)

  const purchase = buildReceiptDocument({
    receiptData,
    printer,
    templateId: 'label-purchase-receipt'
  })
  const scan = buildReceiptDocument({ receiptData, printer, templateId: 'label-scan-receipt' })

  // The purchase receipt is the detailed one; the scan receipt is the short
  // "scan a label" layout without the insurance and feedback sections.
  assert.ok(textOf(purchase.ops).includes('Expected Delivery Date'))
  assert.ok(textOf(purchase.ops).includes('Insurance'))
  assert.ok(textOf(purchase.ops).includes('Tell us about your experience.'))
  assert.ok(!textOf(scan.ops).includes('Insurance'))
  assert.ok(!textOf(scan.ops).includes('Expected Delivery Date'))
  assert.ok(textOf(scan.ops).includes('TO REPORT AN ISSUE'))
  assert.ok(textOf(scan.ops).includes('TRACKING NUMBER'))
})

test('the scan receipt renders without the fields it does not have yet', () => {
  const printer = { characterWidth: 42, paperWidthMm: 80 }
  const { ops } = buildReceiptDocument({
    receiptData: makeReceiptData(receipt),
    printer,
    templateId: 'label-scan-receipt'
  })

  // shipping.acceptanceDate is empty here; the block must be skipped
  // instead of printing a blank "Acceptance Date" section.
  assert.ok(!textOf(ops).includes('Acceptance Date'))
  assert.ok(textOf(ops).includes('9201 9903 6700 7536 4099 45'))
})

test('the purchase receipt prints the payment and the receipt details only when they are included', () => {
  const printer = { characterWidth: 42, paperWidthMm: 80 }
  const { ops } = buildReceiptDocument({
    receiptData: makeReceiptData({ ...receipt, includePayment: false, includeReceipt: false }),
    printer,
    templateId: 'label-purchase-receipt'
  })

  const text = textOf(ops)
  assert.ok(!text.includes('Card Remit'))
  assert.ok(!text.includes('UFN'))
  // The rest of the receipt is untouched.
  assert.ok(text.includes('Expected Delivery Date'))
})

test('the scan receipt prints the acceptance date, the purchase receipt the expected delivery', () => {
  const printer = { characterWidth: 42, paperWidthMm: 80 }
  const data = makeReceiptData({ ...receipt, acceptanceDate: '2026-08-13' })

  const scan = textOf(
    buildReceiptDocument({ receiptData: data, printer, templateId: 'label-scan-receipt' }).ops
  )
  assert.ok(scan.includes('Acceptance Date'))
  assert.ok(scan.includes('Thu 08/13/2026'))

  const purchase = textOf(
    buildReceiptDocument({ receiptData: data, printer, templateId: 'label-purchase-receipt' }).ops
  )
  assert.ok(purchase.includes('Expected Delivery Date'))
  assert.ok(!purchase.includes('Acceptance Date'))
})
