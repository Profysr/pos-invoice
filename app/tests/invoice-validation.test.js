import assert from 'node:assert/strict'
import test from 'node:test'
import { RECEIPT_VALIDATORS, validateReceiptValues } from '../src/shared/invoice-validation.js'

const VALID_VALUES = {
  date: '2026-08-10',
  time: '18:06',
  trackingNumber: '9201990367007536409945',
  price: '65.22',
  service: 'Prepaid Mail',
  senderName: 'DE MOSS',
  senderStreet: '5800 Corporate Dr',
  senderCity: 'Houston',
  senderState: 'TX',
  senderZip: '77036',
  destCity: 'DANBURY',
  destState: 'CT',
  destZip: '06810',
  weightLb: '14',
  weightOz: '6',
  expectedDeliveryDate: '2026-08-13',
  paymentMethod: 'Credit'
}

test('a complete receipt passes every shared rule', () => {
  assert.deepEqual(validateReceiptValues(VALID_VALUES), {})
})

test('tracking numbers may be alphanumeric but nothing else', () => {
  assert.equal(RECEIPT_VALIDATORS.trackingNumber('AB123456789'), null)
  assert.match(RECEIPT_VALIDATORS.trackingNumber('T-1'), /letters and digits/)
  assert.match(RECEIPT_VALIDATORS.trackingNumber(''), /required/)
})

test('ZIP codes accept 5 digits or 5+4 digits', () => {
  assert.equal(RECEIPT_VALIDATORS.senderZip('77036'), null)
  assert.equal(RECEIPT_VALIDATORS.senderZip('77036-1234'), null)
  assert.match(RECEIPT_VALIDATORS.senderZip('7703'), /5 digits/)
  assert.match(RECEIPT_VALIDATORS.destZip('06810-123'), /5 digits/)
})

test('weight is optional but must be a number when given', () => {
  assert.equal(RECEIPT_VALIDATORS.weightLb(''), null)
  assert.equal(RECEIPT_VALIDATORS.weightOz(''), null)
  assert.equal(RECEIPT_VALIDATORS.weightLb('14.5'), null)
  assert.match(RECEIPT_VALIDATORS.weightLb('heavy'), /must be a number/)
  assert.match(RECEIPT_VALIDATORS.weightOz('16'), /less than 16/)
})

test('dates and times must use the receipt formats', () => {
  assert.equal(RECEIPT_VALIDATORS.date('2026-08-10'), null)
  assert.match(RECEIPT_VALIDATORS.date('8/10/2026'), /yyyy-mm-dd/)
  assert.match(RECEIPT_VALIDATORS.date('2026-02-30'), /yyyy-mm-dd/)
  assert.equal(RECEIPT_VALIDATORS.time('18:06'), null)
  assert.match(RECEIPT_VALIDATORS.time('10 am'), /h:mm/)
})

test('the acceptance date is optional but must be a real date', () => {
  assert.equal(RECEIPT_VALIDATORS.acceptanceDate(''), null)
  assert.equal(RECEIPT_VALIDATORS.acceptanceDate(undefined), null)
  assert.equal(RECEIPT_VALIDATORS.acceptanceDate('2026-08-13'), null)
  assert.match(RECEIPT_VALIDATORS.acceptanceDate('8/13/2026'), /yyyy-mm-dd/)
  assert.match(RECEIPT_VALIDATORS.acceptanceDate('2026-02-30'), /yyyy-mm-dd/)
})

test('the sender name is no longer collected, so an empty one passes', () => {
  assert.equal(RECEIPT_VALIDATORS.senderName, undefined)
  assert.deepEqual(validateReceiptValues({ ...VALID_VALUES, senderName: '' }), {})
})

test('the payment type must be Credit or Debit', () => {
  const withPayment = { includePayment: true }
  assert.equal(RECEIPT_VALIDATORS.paymentMethod('Credit', withPayment), null)
  assert.equal(RECEIPT_VALIDATORS.paymentMethod('debit', withPayment), null)
  assert.equal(RECEIPT_VALIDATORS.paymentMethod('', withPayment), 'Payment type is required')
  assert.match(RECEIPT_VALIDATORS.paymentMethod('Cash', withPayment), /Credit, Debit/)
  // Section off: no validation
  assert.equal(RECEIPT_VALIDATORS.paymentMethod('', {}), null)
  assert.equal(RECEIPT_VALIDATORS.paymentMethod('Cash', {}), null)
})

test('every validator tolerates a missing value', () => {
  for (const validator of Object.values(RECEIPT_VALIDATORS)) {
    assert.doesNotThrow(() => validator(undefined))
  }
})
