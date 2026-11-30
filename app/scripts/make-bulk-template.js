// Generates the bulk-print spreadsheet template (prototype for the XLSX import flow).
//   node scripts/make-bulk-template.js [outputPath]
// Defaults to app/bulk-print-template.xlsx
//
// Column set mirrors the invoice form. The reference number is NOT a column:
// the app generates it (INV-2026-0001) when the row has no reference.
import ExcelJS from 'exceljs'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { US_STATE_CODES } from '../src/shared/us-states.js'
import { SHIPPING_SERVICES } from '../src/shared/shipping-services.js'

const VALIDATION_ROWS = 200
const ACCENT = 'FF2563EB'
const HEADER_FILL = 'FFEFF6FF'

const stateList = `"${US_STATE_CODES.join(',')}"`
const serviceList = `"${SHIPPING_SERVICES.join(',')}"`

const COLUMNS = [
  {
    header: 'date',
    width: 12,
    numFmt: 'yyyy-mm-dd',
    required: true,
    note: 'Receipt date (yyyy-mm-dd). Leave empty to use today.',
    example: () => new Date()
  },
  {
    header: 'time',
    width: 10,
    numFmt: 'h:mm',
    required: true,
    note: 'Receipt time (h:mm). Leave empty to use the current time.',
    example: () => new Date()
  },
  {
    header: 'trackingNumber',
    width: 24,
    text: true,
    required: true,
    note: 'USPS tracking number. Digits only — the cell is formatted as text so long numbers keep every digit.',
    example: () => '9201990367007536409945'
  },
  {
    header: 'price',
    width: 10,
    numFmt: '0.00',
    required: true,
    note: 'Price in dollars (up to two decimals).',
    example: () => 65.22,
    validation: {
      type: 'decimal',
      operator: 'greaterThanOrEqual',
      formulae: [0],
      allowBlank: false,
      showErrorMessage: true,
      errorTitle: 'Invalid price',
      error: 'Enter a non-negative amount, e.g. 65.22'
    }
  },
  {
    header: 'service',
    width: 24,
    required: true,
    note: 'Shipping service — pick one from the dropdown.',
    example: () => 'Prepaid Mail',
    validation: {
      type: 'list',
      allowBlank: false,
      formulae: [serviceList],
      showErrorMessage: true,
      errorTitle: 'Unknown service',
      error: `Pick one of: ${SHIPPING_SERVICES.join(', ')}`
    }
  },
  {
    header: 'senderName',
    width: 18,
    required: true,
    note: 'Sender (store) name — printed at the top of the receipt.',
    example: () => 'DE MOSS'
  },
  {
    header: 'senderStreet',
    width: 22,
    required: true,
    note: 'Sender street address.',
    example: () => '5800 Corporate Dr'
  },
  {
    header: 'senderCity',
    width: 16,
    required: true,
    note: 'Sender city.',
    example: () => 'Houston'
  },
  {
    header: 'senderState',
    width: 12,
    required: true,
    note: 'Sender state — pick the 2-letter code from the dropdown.',
    example: () => 'TX',
    validation: {
      type: 'list',
      allowBlank: false,
      formulae: [stateList],
      showErrorMessage: true,
      errorTitle: 'Unknown state',
      error: 'Pick a 2-letter state code from the dropdown'
    }
  },
  {
    header: 'senderZip',
    width: 12,
    text: true,
    required: true,
    note: 'Sender ZIP — formatted as text so leading zeros survive.',
    example: () => '77036'
  },
  {
    header: 'senderContact',
    width: 18,
    text: true,
    required: false,
    note: 'Sender phone (optional).',
    example: () => '(800)275-8777'
  },
  {
    header: 'destCity',
    width: 16,
    required: true,
    note: 'Destination city.',
    example: () => 'DANBURY'
  },
  {
    header: 'destState',
    width: 12,
    required: true,
    note: 'Destination state — pick the 2-letter code from the dropdown.',
    example: () => 'CT',
    validation: {
      type: 'list',
      allowBlank: false,
      formulae: [stateList],
      showErrorMessage: true,
      errorTitle: 'Unknown state',
      error: 'Pick a 2-letter state code from the dropdown'
    }
  },
  {
    header: 'destZip',
    width: 12,
    text: true,
    required: true,
    note: 'Destination ZIP — formatted as text so leading zeros survive.',
    example: () => '06810'
  },
  {
    header: 'weight',
    width: 14,
    text: true,
    required: false,
    note: 'Package weight (optional) — one value, e.g. "14 lb 6 oz".',
    example: () => '14 lb 6 oz'
  },
  {
    header: 'expectedDeliveryDate',
    width: 18,
    numFmt: 'yyyy-mm-dd',
    required: false,
    note: 'Expected delivery date (optional).',
    example: () => {
      const date = new Date()
      date.setDate(date.getDate() + 5)
      return date
    }
  }
]

function formatExample(column) {
  const value = column.example()
  if (!(value instanceof Date)) return String(value)
  const pad = (part) => String(part).padStart(2, '0')
  if (column.header === 'time') return `${pad(value.getHours())}:${pad(value.getMinutes())}`
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
}

function columnLetter(index) {  let letter = ''
  let value = index
  while (value > 0) {
    const remainder = (value - 1) % 26
    letter = String.fromCharCode(65 + remainder) + letter
    value = Math.floor((value - 1) / 26)
  }
  return letter
}

function buildSheet(workbook) {
  const sheet = workbook.addWorksheet('Receipts', {
    views: [{ state: 'frozen', ySplit: 1 }]
  })

  COLUMNS.forEach((column, index) => {
    sheet.getColumn(index + 1).width = column.width
  })

  const header = sheet.getRow(1)
  header.height = 22
  COLUMNS.forEach((column, index) => {
    const cell = header.getCell(index + 1)
    cell.value = column.header
    cell.font = { bold: true, color: { argb: 'FF1F2937' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } }
    cell.alignment = { vertical: 'middle', horizontal: 'left' }
    cell.border = {
      bottom: { style: 'thin', color: { argb: ACCENT } }
    }
    cell.note = `${column.required ? 'Required' : 'Optional'} — ${column.note}`
  })
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } }

  // Example row: shows the expected value and format for every column.
  const example = sheet.getRow(2)
  COLUMNS.forEach((column, index) => {
    const cell = example.getCell(index + 1)
    cell.value = column.example()
    if (column.text) cell.numFmt = '@'
    if (column.numFmt) cell.numFmt = column.numFmt
    cell.font = { color: { argb: 'FF6B7280' } }
  })

  // Dropdowns and numeric guards for every row the user is likely to type in.
  // The range is written straight into the validation model: ExcelJS's own
  // optimiser sorts addresses as strings, so per-cell validations produce
  // overlapping sqrefs (D2:D200 + D10:D200) that Excel may report as corrupt.
  COLUMNS.forEach((column, index) => {
    if (!column.validation) return
    const letter = columnLetter(index + 1)
    sheet.dataValidations.model[`${letter}2:${letter}${VALIDATION_ROWS}`] = { ...column.validation }
  })

  return sheet
}

function buildInstructions(workbook) {
  const sheet = workbook.addWorksheet('Instructions')
  sheet.getColumn(1).width = 22
  sheet.getColumn(2).width = 12
  sheet.getColumn(3).width = 40
  sheet.getColumn(4).width = 26

  const title = sheet.getRow(1)
  title.getCell(1).value = 'Bulk print spreadsheet — how to fill it in'
  title.getCell(1).font = { bold: true, size: 14 }

  const guide = [
    [],
    ['Column', 'Required', 'Format', 'Example'],
    ...COLUMNS.map((column) => [
      column.header,
      column.required ? 'Yes' : 'No',
      column.note,
      formatExample(column)
    ]),
    [],
    ['Reference number', 'No', 'Not a column — the app generates it (INV-2026-0001).', ''],
    ['Date / time', 'Yes', 'Pre-filled with today and the current time. Leave empty to use today / now.', ''],
    ['Weight', 'No', 'One column for both units, e.g. "14 lb 6 oz".', ''],
    ['States', 'Yes', 'Use the dropdown (2-letter code). Full names like "Texas" are also accepted.', ''],
    ['ZIP / tracking', 'Yes', 'Cells are pre-formatted as text so leading zeros and long numbers survive.', '']
  ]

  guide.forEach((values, rowIndex) => {
    values.forEach((value, colIndex) => {
      const cell = sheet.getRow(rowIndex + 1).getCell(colIndex + 1)
      if (value === '') return
      cell.value = value
      if (rowIndex === 1) {
        cell.font = { bold: true }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } }
      }
    })
  })

  return sheet
}

const outputPath = resolve(process.argv[2] ?? 'bulk-print-template.xlsx')
const workbook = new ExcelJS.Workbook()
workbook.creator = 'Invoice Generator'
buildSheet(workbook)
buildInstructions(workbook)
await writeFile(outputPath, await workbook.xlsx.writeBuffer())
console.log(`Wrote ${outputPath}`)
