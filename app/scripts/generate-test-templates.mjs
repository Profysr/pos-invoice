import ExcelJS from 'exceljs'
import { writeFileSync, mkdirSync } from 'node:fs'
import {
  BULK_TEMPLATE_COLUMNS,
  bulkColumnsForTemplate
} from '../src/shared/bulk-template.js'

const OUT = 'tests/fixtures'
mkdirSync(OUT, { recursive: true })

const SERVICES = ['Priority Mail', 'USPS Grnd Advtg', 'Prepaid Mail']
const STATES = ['TX', 'CA', 'NY', 'FL', 'IL', 'PA', 'OH', 'GA', 'NC', 'MI']
const PAYMENT_TYPES = ['Credit', 'Debit']

function pad(n) {
  return String(n).padStart(2, '0')
}

// Build a data row keyed by internal field names.
function rowData(i) {
  const month = pad((i % 12) + 1)
  const day = pad((i % 28) + 1)
  const year = 2026
  const date = `${year}-${month}-${day}`
  const hour = pad(8 + (i % 12))
  const minute = pad(10 + (i % 50))
  const time = `${hour}:${minute}`
  const tracking = `920199036700753640${String(i + 1).padStart(2, '0')}`
  const price = String(((i + 1) * 5.25).toFixed(2))
  const service = SERVICES[i % SERVICES.length]
  const senderState = STATES[i % STATES.length]
  const destState = STATES[(i + 3) % STATES.length]
  const paymentType = PAYMENT_TYPES[i % PAYMENT_TYPES.length]

  const senderZip = `770${String(30 + (i % 70)).padStart(2, '0')}`
  const destZip = `068${String(10 + (i % 90)).padStart(2, '0')}`

  return {
    date,
    time,
    trackingNumber: tracking,
    price,
    service,
    senderStreet: `${100 + i} Main St`,
    senderCity: `City${i}`,
    senderState,
    senderZip,
    destCity: `DestCity${i}`,
    destState,
    destZip,
    weight: i % 2 === 0 ? `${1 + (i % 10)} lb ${i % 15} oz` : '',
    expectedDeliveryDate:
      i % 3 === 0 ? `${year}-${pad((i % 12) + 1)}-${pad((i % 28) + 1)}` : '',
    acceptanceDate: i % 5 === 0 ? `${year}-${pad((i % 12) + 1)}-${pad((i % 28) + 1)}` : '',
    paymentMethod: i % 4 === 0 ? paymentType : '',
    cardName: i % 4 === 0 ? 'MasterCard' : '',
    accountMasked:
      i % 4 === 0 ? `XXXXXXXXXXXX${String(2700 + i).padStart(4, '0')}` : '',
    approval: i % 4 === 0 ? `8990${String(i).padStart(2, '0')}` : '',
    transaction: i % 4 === 0 ? `614${i}` : '',
    aid: i % 4 === 0 ? `A000000004101${i % 10}` : '',
    applicationLabel: i % 4 === 0 ? 'MASTERCARD' : '',
    cardType: i % 4 === 0 ? 'MASTERCARD' : '',
    ufn: i % 4 === 0 ? `055445-066${i % 10}` : '',
    receiptNumber: i % 4 === 0 ? `840-59560144-1-8467728-${i}` : '',
    clerk: i % 4 === 0 ? String(10 + (i % 90)).padStart(2, '0') : ''
  }
}

const TEXT_COLUMNS = new Set([
  'trackingNumber',
  'senderZip',
  'destZip',
  'accountMasked',
  'ufn',
  'receiptNumber'
])

async function build(filename, templateId) {
  const columns = bulkColumnsForTemplate(templateId)
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Receipts')
  sheet.views = [{ state: 'frozen', ySplit: 1 }]

  // Header row: display names (what shows in Excel)
  const headerRow = sheet.getRow(1)
  headerRow.height = 22
  columns.forEach((column, idx) => {
    const cell = headerRow.getCell(idx + 1)
    cell.value = column.header // display name in Excel
    cell.font = { bold: true, color: { argb: 'FF1F2937' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } }
    cell.border = { bottom: { style: 'thin', color: { argb: 'FF2563EB' } } }
    sheet.getColumn(idx + 1).width = column.header.length + 8
  })

  // 15 data rows: values keyed by internal field names
  const ROW_COUNT = 15
  for (let i = 0; i < ROW_COUNT; i++) {
    const row = sheet.getRow(i + 2)
    const data = rowData(i)
    columns.forEach((column, idx) => {
      const cell = row.getCell(idx + 1)
      cell.value = data[column.key] // internal key for data lookup
      if (column.header === 'Shipping Date' || column.header === 'Expected Delivery Date' || column.header === 'Acceptance Date') {
        cell.numFmt = 'yyyy-mm-dd'
      }
      if (column.header === 'Shipping Time') {
        cell.numFmt = 'h:mm'
      }
      if (column.header === 'Price') {
        cell.numFmt = '0.00'
      }
      if (TEXT_COLUMNS.has(column.key)) {
        cell.numFmt = '@'
      }
    })
  }

  const buf = await workbook.xlsx.writeBuffer()
  writeFileSync(`${OUT}/${filename}`, Buffer.from(buf))
  console.log(
    `Wrote ${OUT}/${filename} with ${ROW_COUNT} rows and ${columns.length} columns (template: ${templateId})`
  )
}

await build('bulk-test-purchase-receipt.xlsx', 'label-purchase-receipt')
await build('bulk-test-scan-receipt.xlsx', 'label-scan-receipt')

console.log('Done')
