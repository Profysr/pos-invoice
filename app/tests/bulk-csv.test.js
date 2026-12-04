import { ok, strictEqual, deepStrictEqual } from 'node:assert/strict'
import test from 'node:test'
import { parseCsv, unquote } from '../src/renderer/src/pages/bulk/csv.js'
import {
  validateCsvImport,
  buildCsvTemplate,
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

test('parseCsv: empty input returns empty headers and rows', () => {
  const result = parseCsv('')
  deepStrictEqual(result, { headers: [], rows: [] })
})

test('parseCsv: strips UTF-8 BOM from first header', () => {
  const result = parseCsv('\uFEFFinvoiceNumber,date\nINV-1,2026-01-01\n')
  strictEqual(result.headers[0], 'invoiceNumber')
  strictEqual(result.rows.length, 1)
  strictEqual(result.rows[0].invoiceNumber, 'INV-1')
})

test('parseCsv: handles quoted fields with embedded commas', () => {
  const result = parseCsv('invoiceNumber,date,notes\nINV-1,2026-01-01,"Hello, world"\n')
  strictEqual(result.rows[0].notes, 'Hello, world')
})

test('parseCsv: handles escaped double-quotes ("") inside quoted fields', () => {
  const result = parseCsv('invoiceNumber,notes\nINV-1,"She said ""hi"""\n')
  strictEqual(result.rows[0].notes, 'She said "hi"')
})

test('parseCsv: handles CRLF and LF line endings', () => {
  const result = parseCsv('invoiceNumber,date\r\nINV-1,2026-01-01\r\nINV-2,2026-01-02\n')
  strictEqual(result.rows.length, 2)
  strictEqual(result.rows[1].invoiceNumber, 'INV-2')
})

test('parseCsv: ignores trailing empty lines', () => {
  const result = parseCsv('invoiceNumber,date\nINV-1,2026-01-01\n\n\n')
  strictEqual(result.rows.length, 1)
})

test('unquote: returns plain value unchanged when unquoted', () => {
  strictEqual(unquote('plain'), 'plain')
})

test('buildCsvTemplate: same columns as the spreadsheet, same order', () => {
  const template = buildCsvTemplate()
  strictEqual(template.trim(), BULK_TEMPLATE_HEADERS.join(','))
  ok(template.startsWith('date,time,trackingNumber,price,service,'))
})

test('validateCsvImport: flags missing required columns', () => {
  const result = validateCsvImport({
    headers: ['invoiceNumber'],
    rows: [{ invoiceNumber: 'INV-1' }]
  })
  strictEqual(result.valid, false)
  ok(result.errors.length > 0)
  ok(result.errors[0].includes('Missing required columns'))
})

test('validateCsvImport: flags missing required fields per row', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, trackingNumber: '' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Tracking number is required')))
})

test('validateCsvImport: accepts an alphanumeric tracking number', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, trackingNumber: 'AB123456789' }]
  })
  strictEqual(result.rows[0].isValid, true)
})

test('validateCsvImport: accepts a 5+4 ZIP code', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, destZip: '06810-1234' }]
  })
  strictEqual(result.rows[0].isValid, true)
})

test('validateCsvImport: weight stays optional', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, weight: '' }]
  })
  strictEqual(result.rows[0].isValid, true)
})

test('validateCsvImport: defaults the payment type to Credit and uppercases card fields', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, cardType: 'mastercard', applicationLabel: 'visa' }]
  })
  strictEqual(result.rows[0].entry.paymentMethod, 'Credit')
  strictEqual(result.rows[0].entry.cardType, 'MASTERCARD')
  strictEqual(result.rows[0].entry.applicationLabel, 'VISA')
})

test('validateCsvImport: keeps the exact account number of an imported row', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, accountMasked: '1234567890122786' }]
  })
  strictEqual(result.rows[0].entry.accountMasked, '1234567890122786')
})

test('validateCsvImport: flags an unknown payment type', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, paymentMethod: 'Cash' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Payment type')))
})

test('validateCsvImport: invoice number is optional (the app generates it)', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [VALID_ROW]
  })
  strictEqual(result.rows[0].isValid, true)
})

test('validateCsvImport: flags invalid price', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, price: 'abc' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Price')))
})

test('validateCsvImport: flags invalid tracking number', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, trackingNumber: 'T-1' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Tracking')))
})

test('validateCsvImport: flags a bad date format', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, date: '8/10/2026' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Date must be written as yyyy-mm-dd')))
})

test('validateCsvImport: flags a bad time format', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, time: '10 am' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Time must be written as h:mm')))
})

test('validateCsvImport: flags an unknown state', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, destState: 'ZZ' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Destination state')))
})

test('validateCsvImport: accepts a full state name and normalizes it', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, destState: 'Texas' }]
  })
  strictEqual(result.rows[0].isValid, true)
  strictEqual(result.rows[0].entry.destState, 'TX')
})

test('validateCsvImport: flags a malformed ZIP', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, destZip: '681' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Destination ZIP')))
})

test('validateCsvImport: flags a bad weight', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [{ ...VALID_ROW, weight: '14 kg' }]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Weight must look like')))
})

test('validateCsvImport: an invoiceNumber column is ignored (the app generates it)', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [
      { ...VALID_ROW, invoiceNumber: 'INV-1' },
      { ...VALID_ROW, invoiceNumber: 'INV-1' }
    ]
  })
  strictEqual(result.rows[0].isValid, true)
  strictEqual(result.rows[1].isValid, true)
})

test('validateCsvImport: valid import returns all rows valid', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: [VALID_ROW, { ...VALID_ROW }]
  })
  strictEqual(result.valid, true)
  strictEqual(result.rows[0].isValid, true)
  strictEqual(result.rows[1].isValid, true)
})

test('validateCsvImport: zero rows with valid headers returns no row errors', () => {
  const result = validateCsvImport({
    headers: BULK_TEMPLATE_HEADERS,
    rows: []
  })
  strictEqual(result.valid, true)
  deepStrictEqual(result.rows, [])
})

test('validateCsvImport: truncates rows beyond maxRows and warns', () => {
  const rows = []
  for (let i = 1; i <= 103; i++) {
    rows.push({ ...VALID_ROW, trackingNumber: `T${i}` })
  }
  const result = validateCsvImport({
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
