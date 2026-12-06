// Writes dummy-entry workbooks so the bulk import can be exercised end to end.
//
//   node scripts/make-bulk-sample.js
//
// Produces (next to the app folder):
//   bulk-print-sample.xlsx         8 valid entries — import, preview and print
//   bulk-print-sample-errors.xlsx  10 entries, each triggering one validation error
//
// Both files use the real template (same columns, dropdowns and cell formats),
// so importing them exercises the same code path as a hand-filled sheet.
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { buildTemplateWorkbook, parseSpreadsheet } from '../src/main/spreadsheet.js'
import { bulkColumnsForTemplate } from '../src/shared/bulk-template.js'
import { validateCsvImport } from '../src/renderer/src/pages/bulk/validation.js'

// The same columns the workbook below is built from: the rows have to be
// written into the columns the sheet actually has.
const COLUMNS = bulkColumnsForTemplate()

// A complete, valid row — every override below stays valid except where noted.
const BASE = {
  date: new Date(2026, 0, 12),
  time: new Date(2026, 0, 12, 14, 30),
  trackingNumber: '9201990367007536409945',
  price: 65.22,
  service: 'Priority Mail',
  senderName: 'DE MOSS',
  senderStreet: '5800 Corporate Dr',
  senderCity: 'Houston',
  senderState: 'TX',
  senderZip: '77036',
  senderContact: '(800) 275-8777',
  destCity: 'DANBURY',
  destState: 'CT',
  destZip: '06810',
  weight: '14 lb 6 oz',
  expectedDeliveryDate: new Date(2026, 0, 17)
}

const VALID_ROWS = [
  { ...BASE },
  {
    ...BASE,
    trackingNumber: '9400111899223856928499',
    price: 12.5,
    senderState: 'NY',
    senderZip: '02108',
    destCity: 'ALBANY',
    destState: 'MA',
    destZip: '00501',
    service: 'USPS Grnd Advtg'
  },
  {
    // Empty date/time fall back to today / now; optional columns may stay empty.
    ...BASE,
    trackingNumber: '9274892700534601000013',
    date: '',
    time: '',
    senderContact: '',
    weight: '',
    expectedDeliveryDate: '',
    destCity: 'MIAMI',
    destState: 'FL',
    destZip: '33101'
  },
  {
    ...BASE,
    price: 4.25,
    service: 'Prepaid Mail',
    senderState: 'IL',
    senderZip: '60601',
    destCity: 'NEW YORK',
    destState: 'NY',
    destZip: '10001',
    weight: '6 oz'
  },
  {
    ...BASE,
    trackingNumber: '9405511899223197428491',
    price: 123.45,
    senderState: 'CA',
    senderZip: '90001',
    destCity: 'SEATTLE',
    destState: 'WA',
    destZip: '98101',
    weight: '1 lb 12 oz'
  },
  {
    ...BASE,
    trackingNumber: '1Z999AA10123456784',
    price: 0.99,
    senderState: 'WA',
    senderZip: '98109',
    destCity: 'AUSTIN',
    destState: 'TX',
    destZip: '73301',
    weight: '2 lb'
  },
  {
    ...BASE,
    trackingNumber: '9274892700534601000012',
    price: 89.99,
    senderState: 'GA',
    senderZip: '30301',
    destCity: 'WASHINGTON',
    destState: 'DC',
    destZip: '20001',
    weight: '14 lb 6 oz'
  },
  {
    ...BASE,
    trackingNumber: '9400111899223856928502',
    price: 18,
    senderState: 'OH',
    senderZip: '44114',
    destCity: 'CLEVELAND',
    destState: 'OH',
    destZip: '44113'
  }
]

// Each row breaks exactly one rule; the expected message is asserted after the
// file is written.
const ERROR_ROWS = [
  { row: { senderState: 'ZZ' }, expected: 'Sender state must be a 2-letter US state code' },
  {
    row: { destState: 'XX' },
    expected: 'Destination state must be a 2-letter US state code'
  },
  { row: { senderZip: '1234' }, expected: 'Sender ZIP must be 5 digits' },
  { row: { destZip: 'ABCDE' }, expected: 'Destination ZIP must be 5 digits' },
  { row: { date: '8/10/2026' }, expected: 'Date must be written as yyyy-mm-dd' },
  { row: { time: '10 am' }, expected: 'Time must be written as h:mm' },
  { row: { weight: '14 kg' }, expected: 'Weight must look like' },
  { row: { trackingNumber: '' }, expected: 'trackingNumber is required' },
  { row: { price: 'abc' }, expected: 'Price must be a non-negative amount' },
  { row: { senderCity: '' }, expected: 'senderCity is required' }
]

// Writes the rows over the template's example row, keeping the per-column cell
// formats (text for ZIP/tracking, date formats for dates).
function writeRows(sheet, rows) {
  rows.forEach((values, index) => {
    const row = sheet.getRow(index + 2)
    COLUMNS.forEach((column, colIndex) => {
      const cell = row.getCell(colIndex + 1)
      cell.value = values[column.header] ?? null
      if (column.text) cell.numFmt = '@'
      if (column.numFmt) cell.numFmt = column.numFmt
      cell.font = { color: { argb: 'FF000000' } }
    })
  })
}

async function buildSample(rows) {
  const workbook = buildTemplateWorkbook()
  writeRows(workbook.worksheets[0], rows)
  return await workbook.xlsx.writeBuffer()
}

async function writeFileNamed(name, buffer) {
  const path = resolve(name)
  await writeFile(path, buffer)
  console.log(`Wrote ${path}`)
}

// --- valid file -------------------------------------------------------------
const validBuffer = await buildSample(VALID_ROWS)
await writeFileNamed('bulk-print-sample.xlsx', validBuffer)

const validResult = validateCsvImport(await parseSpreadsheet(validBuffer))
if (!validResult.valid) {
  validResult.rows
    .filter((row) => !row.isValid)
    .forEach((row) => console.error(`  row ${row.rowNumber}: ${row.errors.join('; ')}`))
  throw new Error('Sample file was expected to validate cleanly')
}
console.log(`  ${validResult.rows.length} entries, all valid`)

// --- error file -------------------------------------------------------------
const errorBuffer = await buildSample(
  ERROR_ROWS.map((entry, index) => ({
    ...BASE,
    // Unique per row so the printed receipts can be told apart.
    trackingNumber: `${BASE.trackingNumber.slice(0, 20)}${String(index).padStart(2, '0')}`,
    ...entry.row
  }))
)
await writeFileNamed('bulk-print-sample-errors.xlsx', errorBuffer)

const errorResult = validateCsvImport(await parseSpreadsheet(errorBuffer))
errorResult.rows.forEach((row, index) => {
  const expected = ERROR_ROWS[index].expected
  const hit = row.errors.some((message) => message.includes(expected))
  console.log(`  row ${row.rowNumber}: ${hit ? 'OK' : 'UNEXPECTED'} — ${row.errors.join('; ')}`)
  if (!hit) throw new Error(`Row ${row.rowNumber} did not report "${expected}"`)
})
