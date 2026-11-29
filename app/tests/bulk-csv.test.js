import { ok, strictEqual, deepStrictEqual } from 'node:assert/strict'
import test from 'node:test'
import { parseCsv, unquote } from '../src/renderer/src/pages/bulk/csv.js'
import { validateCsvImport, buildCsvTemplate } from '../src/renderer/src/pages/bulk/validation.js'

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

test('unquote: returns plain value unchanged when not quoted', () => {
  strictEqual(unquote('plain'), 'plain')
})

test('buildCsvTemplate: returns header row only', () => {
  const template = buildCsvTemplate()
  ok(template.startsWith('invoiceNumber,date,time,'))
  ok(!template.includes('\n\n'))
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
    headers: [
      'invoiceNumber',
      'date',
      'time',
      'trackingNumber',
      'price',
      'service',
      'senderName',
      'senderStreet',
      'senderCity',
      'senderState',
      'senderZip',
      'destCity',
      'destState',
      'destZip'
    ],
    rows: [
      {
        invoiceNumber: '',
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
    ]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('invoiceNumber is required')))
})

test('validateCsvImport: flags invalid price', () => {
  const result = validateCsvImport({
    headers: [
      'invoiceNumber',
      'date',
      'time',
      'trackingNumber',
      'price',
      'service',
      'senderName',
      'senderStreet',
      'senderCity',
      'senderState',
      'senderZip',
      'destCity',
      'destState',
      'destZip'
    ],
    rows: [
      {
        invoiceNumber: 'INV-1',
        date: '2026-01-01',
        time: '10:00',
        trackingNumber: 'T1',
        price: 'abc',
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
    ]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Price')))
})

test('validateCsvImport: flags invalid tracking number', () => {
  const result = validateCsvImport({
    headers: [
      'invoiceNumber',
      'date',
      'time',
      'trackingNumber',
      'price',
      'service',
      'senderName',
      'senderStreet',
      'senderCity',
      'senderState',
      'senderZip',
      'destCity',
      'destState',
      'destZip'
    ],
    rows: [
      {
        invoiceNumber: 'INV-1',
        date: '2026-01-01',
        time: '10:00',
        trackingNumber: 'T-1',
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
    ]
  })
  strictEqual(result.rows[0].isValid, false)
  ok(result.rows[0].errors.some((e) => e.includes('Tracking')))
})

test('validateCsvImport: flags duplicate invoice numbers within the CSV', () => {
  const base = {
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
  const result = validateCsvImport({
    headers: [
      'invoiceNumber',
      'date',
      'time',
      'trackingNumber',
      'price',
      'service',
      'senderName',
      'senderStreet',
      'senderCity',
      'senderState',
      'senderZip',
      'destCity',
      'destState',
      'destZip'
    ],
    rows: [
      { ...base, invoiceNumber: 'INV-1' },
      { ...base, invoiceNumber: 'INV-1' }
    ]
  })
  strictEqual(result.rows[0].duplicate, false)
  strictEqual(result.rows[1].duplicate, true)
  ok(result.rows[1].errors.some((e) => e.includes('Duplicate')))
})

test('validateCsvImport: valid import returns all rows valid', () => {
  const base = {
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
  const result = validateCsvImport({
    headers: [
      'invoiceNumber',
      'date',
      'time',
      'trackingNumber',
      'price',
      'service',
      'senderName',
      'senderStreet',
      'senderCity',
      'senderState',
      'senderZip',
      'destCity',
      'destState',
      'destZip'
    ],
    rows: [
      { ...base, invoiceNumber: 'INV-1' },
      { ...base, invoiceNumber: 'INV-2' }
    ]
  })
  strictEqual(result.valid, true)
  strictEqual(result.rows[0].isValid, true)
  strictEqual(result.rows[1].isValid, true)
})

test('validateCsvImport: zero rows with valid headers returns no row errors', () => {
  const result = validateCsvImport({
    headers: [
      'invoiceNumber',
      'date',
      'time',
      'trackingNumber',
      'price',
      'service',
      'senderName',
      'senderStreet',
      'senderCity',
      'senderState',
      'senderZip',
      'destCity',
      'destState',
      'destZip'
    ],
    rows: []
  })
  strictEqual(result.valid, true)
  deepStrictEqual(result.rows, [])
})

test('validateCsvImport: truncates rows beyond maxRows and warns', () => {
  const base = {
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
  const rows = []
  for (let i = 1; i <= 103; i++) {
    rows.push({ ...base, invoiceNumber: `INV-${i}` })
  }
  const result = validateCsvImport({
    headers: [
      'invoiceNumber',
      'date',
      'time',
      'trackingNumber',
      'price',
      'service',
      'senderName',
      'senderStreet',
      'senderCity',
      'senderState',
      'senderZip',
      'destCity',
      'destState',
      'destZip'
    ],
    rows,
    maxRows: 100
  })
  strictEqual(result.truncated, true)
  strictEqual(result.rows.length, 100)
  ok(result.warnings.some((w) => w.includes('only the first 100 are kept')))
})
