import { ok, strictEqual, deepStrictEqual } from 'node:assert/strict'
import test from 'node:test'
import {
  validateImport,
  normalizeEntry,
  parseWeight,
  formatWeight
} from '../src/renderer/src/pages/bulk/validation.js'
import { BULK_TEMPLATE_HEADERS } from '../src/shared/bulk-template.js'

const VALID_ROW = {
  date: '2026-01-01',
  time: '10:00',
  trackingNumber: 'T1',
  price: '10.00',
  service: 'Prepaid Mail',
  senderName: 'S',
  senderStreet: 'St',
  senderCity: 'C',
  senderState: 'TX',
  senderZip: '77036',
  destCity: 'DC',
  destState: 'NY',
  destZip: '06810'
}

test('validateImport: flags missing required columns', () => {
  const result = validateImport({
    headers: ['invoiceNumber'],
    rows: [{ invoiceNumber: 'INV-1' }]
  })
  strictEqual(result.valid, false)
  ok(result.errors.length > 0)
  ok(result.errors[0].includes('Missing required columns'))
})

test('validateImport: flags missing required fields per row', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, trackingNumber: '' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Tracking number is required')))
})

test('validateImport: accepts an alphanumeric tracking number', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, trackingNumber: 'AB123456789' }]
  })
  strictEqual(result.rows[0].isValid, true)
})

test('validateImport: accepts a 5+4 ZIP code', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, destZip: '06810-1234' }]
  })
  strictEqual(result.rows[0].isValid, true)
})

test('validateImport: weight stays optional', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, weight: '' }]
  })
  strictEqual(result.rows[0].isValid, true)
})

test('validateImport: defaults the payment type to Credit and uppercases card fields', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, cardType: 'mastercard', applicationLabel: 'visa' }]
  })
  strictEqual(result.rows[0].entry.paymentMethod, 'Credit')
  strictEqual(result.rows[0].entry.cardType, 'MASTERCARD')
  strictEqual(result.rows[0].entry.applicationLabel, 'VISA')
})

test('validateImport: keeps the exact account number of an imported row', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, accountMasked: '1234567890122786' }]
  })
  strictEqual(result.rows[0].entry.accountMasked, '1234567890122786')
})

test('validateImport: flags an unknown payment type', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, paymentMethod: 'Cash', includePayment: true }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Payment type')))
})

test('validateImport: invoice number is optional (the app generates it)', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [VALID_ROW]
  })
  strictEqual(result.rows[0].isValid, true)
})

test('validateImport: flags invalid price', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, price: 'abc' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Price')))
})

test('validateImport: flags invalid tracking number', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, trackingNumber: 'T-1' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Tracking')))
})

test('validateImport: flags a bad date format', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, date: '8/10/2026' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Date must be written as yyyy-mm-dd')))
})

test('validateImport: flags a bad time format', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, time: '10 am' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Time must be written as h:mm')))
})

test('validateImport: flags an unknown state', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, destState: 'ZZ' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Destination state')))
})

test('validateImport: accepts a full state name and normalizes it', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, destState: 'Texas' }]
  })
  strictEqual(result.rows[0].isValid, true)
  strictEqual(result.rows[0].entry.destState, 'TX')
})

test('validateImport: flags a malformed ZIP', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, destZip: '681' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Destination ZIP')))
})

test('validateImport: flags a bad weight', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, weight: '14 kg' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Weight must look like')))
})

test('validateImport: an invoiceNumber column is ignored (the app generates it)', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [
      { ...VALID_ROW, invoiceNumber: 'INV-1' },
      { ...VALID_ROW, invoiceNumber: 'INV-1' }
    ]
  })
  strictEqual(result.rows[0].isValid, true)
  strictEqual(result.rows[1].isValid, true)
})

test('validateImport: valid import returns all rows valid', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [VALID_ROW, { ...VALID_ROW }]
  })
  strictEqual(result.valid, true)
  strictEqual(result.rows[0].isValid, true)
  strictEqual(result.rows[1].isValid, true)
})

test('validateImport: zero rows with valid headers returns no row errors', () => {
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: []
  })
  strictEqual(result.valid, true)
  deepStrictEqual(result.rows, [])
})

test('validateImport: truncates rows beyond maxRows and warns', () => {
  const rows = []
  for (let i = 1; i <= 103; i++) {
    rows.push({ ...VALID_ROW, trackingNumber: `T${i}` })
  }
  const result = validateImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows,
    maxRows: 100
  })
  strictEqual(result.truncated, true)
  strictEqual(result.rows.length, 100)
  ok(result.warnings.some((w) => w.includes('only the first 100 are kept')))
})

test('normalizeEntry: empty date and time default to today and now', () => {
  const entry = normalizeEntry({ ...VALID_ROW, date: '', time: '' })
  ok(/^\d{4}-\d{2}-\d{2}$/.test(entry.date))
  ok(/^\d{1,2}:\d{2}$/.test(entry.time))
})

test('parseWeight: splits pounds and ounces', () => {
  deepStrictEqual(parseWeight('14 lb 6 oz'), { weightLb: '14', weightOz: '6' })
  deepStrictEqual(parseWeight('14 lb'), { weightLb: '14', weightOz: '' })
  deepStrictEqual(parseWeight('6 oz'), { weightLb: '', weightOz: '6' })
  deepStrictEqual(parseWeight('14'), { weightLb: '14', weightOz: '' })
  deepStrictEqual(parseWeight(''), { weightLb: '', weightOz: '' })
  strictEqual(parseWeight('14 kg'), null)
})

test('formatWeight: builds the stored package weight', () => {
  strictEqual(formatWeight('14', '6'), '14 lb 6 oz')
  strictEqual(formatWeight('14', ''), '14 lb')
  strictEqual(formatWeight('', ''), '')
})
