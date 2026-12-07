// Spreadsheet support for bulk printing: builds the .xlsx template and reads .xlsx imports. Runs in the main process (ExcelJS is a Node library) and is exposed to the renderer over IPC.
import ExcelJS from 'exceljs'
import {
  bulkColumnsForTemplate,
  bulkTemplateId,
  columnKeyFor
} from '../shared/bulk-template.js'
import { getReceiptTemplate } from '../shared/receipt-templates.js'

const VALIDATION_ROWS = 500
const ACCENT = 'FF2563EB'
const HEADER_FILL = 'FFEFF6FF'

function columnLetter(index) {
  let letter = ''
  let value = index
  while (value > 0) {
    const remainder = (value - 1) % 26
    letter = String.fromCharCode(65 + remainder) + letter
    value = Math.floor((value - 1) / 26)
  }
  return letter
}

function formatExample(column) {
  const value = column.example()
  if (!(value instanceof Date)) return String(value)
  const pad = (part) => String(part).padStart(2, '0')
  if (column.header === 'time') return `${pad(value.getHours())}:${pad(value.getMinutes())}`
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
}

function buildReceiptsSheet(workbook, columns, sheetName) {
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 1 }]
  })

  columns.forEach((column, index) => {
    sheet.getColumn(index + 1).width = column.width
  })

  const header = sheet.getRow(1)
  header.height = 22
  columns.forEach((column, index) => {
    const cell = header.getCell(index + 1)
    cell.value = column.header
    cell.font = { bold: true, color: { argb: 'FF1F2937' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } }
    cell.alignment = { vertical: 'middle', horizontal: 'left' }
    cell.border = { bottom: { style: 'thin', color: { argb: ACCENT } } }
    cell.note = `${column.required ? 'Required' : 'Optional'} — ${column.note}`
  })
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columns.length }
  }

  // Example row: shows the expected value and format for every column.
  const example = sheet.getRow(2)
  columns.forEach((column, index) => {
    const cell = example.getCell(index + 1)
    cell.value = column.example()
    if (column.text) cell.numFmt = '@'
    if (column.numFmt) cell.numFmt = column.numFmt
    cell.font = { color: { argb: 'FF6B7280' } }
  })

  // Dropdowns and numeric guards for every row the user is likely to type in.
  // The range is written straight into the validation model: ExcelJS's own optimiser sorts addresses as strings, so per-cell validations produce overlapping sqrefs (D2:D200 + D10:D200) that Excel may report as corrupt.
  columns.forEach((column, index) => {
    if (!column.validation) return
    const letter = columnLetter(index + 1)
    sheet.dataValidations.model[`${letter}2:${letter}${VALIDATION_ROWS}`] = { ...column.validation }
  })

  return sheet
}

function buildInstructionsSheet(workbook, columns) {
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
    ...columns.map((column) => [
      column.header,
      column.required ? 'Yes' : 'No',
      column.note,
      formatExample(column)
    ]),
    [],
    ['Reference number', 'No', 'Not a column — the app generates it (INV-2026-0001).', ''],
    [
      'Date / time',
      'Yes',
      'Pre-filled with today and the current time. Leave empty to use today / now.',
      ''
    ],
    ['Weight', 'No', 'One column for both units, e.g. "14 lb 6 oz".', ''],
    [
      'States',
      'Yes',
      'Use the dropdown (2-letter code). Full names like "Texas" are also accepted.',
      ''
    ],
    [
      'ZIP / tracking',
      'Yes',
      'Cells are pre-formatted as text so leading zeros and long numbers survive.',
      ''
    ]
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

/**
 * Build the bulk-print workbook for one receipt template.
 *
 * The sheet carries only the columns that template prints, and the first
 * worksheet is named after the template so the file says what it is.
 */
export function buildTemplateWorkbook(templateId) {
  const id = bulkTemplateId(templateId)
  const columns = bulkColumnsForTemplate(id)
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Invoice Generator'
  buildReceiptsSheet(workbook, columns, getReceiptTemplate(id).name)
  buildInstructionsSheet(workbook, columns)
  return workbook
}

export async function buildTemplateBuffer(templateId) {
  return await buildTemplateWorkbook(templateId).xlsx.writeBuffer()
}

function pad(part) {
  return String(part).padStart(2, '0')
}

// ExcelJS does not apply the cell's number format to `cell.text` for date
// cells, so date/time cells are formatted here from their Date value.
function cellValue(cell, key) {
  const value = cell.value
  if (value instanceof Date) {
    if (key === 'time') return `${pad(value.getHours())}:${pad(value.getMinutes())}`
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
  }
  if (value && typeof value === 'object' && value.result !== undefined) {
    return String(value.result)
  }
  if (value === null || value === undefined) return ''
  return String(value)
}

/**
 * Read the first sheet of a workbook into { headers, rows }.
 * Values are strings; date cells are formatted as yyyy-mm-dd (h:mm for the
 * time column) so they can be validated and stored as-is.
 */
export async function parseSpreadsheet(buffer) {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(buffer)
  const sheet = workbook.worksheets[0]
  if (!sheet) return { headers: [], rows: [] }

  const headerRow = sheet.getRow(1)
  const rawHeaders = []
  headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    rawHeaders[colNumber - 1] = String(cell.text ?? '').trim()
  })
  while (rawHeaders.length && !rawHeaders[rawHeaders.length - 1]) rawHeaders.pop()
  if (!rawHeaders.length) return { headers: [], rows: [] }

  // Normalize visible headers to internal field keys so every consumer
  // (validation, forms, database mapping) works with one name.
  const headers = rawHeaders.map((header) => columnKeyFor(header))

  const rows = []
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber++) {
    const row = sheet.getRow(rowNumber)
    const values = headers.map((key, index) => cellValue(row.getCell(index + 1), key))
    if (values.every((value) => value === '')) continue
    const entry = {}
    headers.forEach((key, index) => {
      entry[key] = values[index]
    })
    rows.push(entry)
  }

  return { headers, rows }
}
