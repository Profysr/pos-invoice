import { ok, strictEqual, deepStrictEqual } from 'node:assert/strict'
import test from 'node:test'
import { buildTemplateBuffer, parseSpreadsheet } from '../src/main/spreadsheet.js'
import {
  REQUIRED_FIELDS,
  bulkColumnsForTemplate,
  compareSheetColumns
} from '../src/shared/bulk-template.js'
import { US_STATE_CODES } from '../src/shared/us-states.js'

async function readTemplate(templateId) {
  const buffer = await buildTemplateBuffer(templateId)
  return parseSpreadsheet(buffer)
}

test('spreadsheet template: header row matches the shared column spec', async () => {
  const { headers } = await readTemplate()
  deepStrictEqual(
    headers,
    bulkColumnsForTemplate().map((column) => column.header)
  )
})

test('spreadsheet template: the label purchase sheet keeps the expected delivery date and drops the acceptance date', async () => {
  const { headers } = await readTemplate('label-purchase-receipt')
  ok(headers.includes('expectedDeliveryDate'))
  ok(!headers.includes('acceptanceDate'))
})

test('spreadsheet template: the label scan sheet keeps the acceptance date and drops the expected delivery, payment and receipt details', async () => {
  const { headers } = await readTemplate('label-scan-receipt')
  ok(headers.includes('acceptanceDate'))
  const dropped = [
    'expectedDeliveryDate',
    'cardName',
    'accountMasked',
    'approval',
    'transaction',
    'aid',
    'applicationLabel',
    'cardType',
    'paymentMethod',
    'ufn',
    'receiptNumber',
    'clerk'
  ]
  const dead = dropped.filter((header) => headers.includes(header))
  deepStrictEqual(dead, [], 'these columns belong to the purchase sheet only')
})

test('spreadsheet template: the worksheet is named after the receipt template', async () => {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await buildTemplateBuffer('label-scan-receipt'))
  strictEqual(workbook.worksheets[0].name, 'Label Scan Receipt')
})

test('spreadsheet template: every required column is present', async () => {
  const { headers } = await readTemplate()
  REQUIRED_FIELDS.forEach((field) => ok(headers.includes(field), `${field} missing`))
})

test('spreadsheet template: no invoice-number column (the app generates it)', async () => {
  const { headers } = await readTemplate()
  ok(!headers.includes('invoiceNumber'))
})

test('spreadsheet template: example row keeps a leading-zero ZIP', async () => {
  const { rows } = await readTemplate()
  strictEqual(rows[0].destZip, '06810')
})

test('spreadsheet template: date and time cells are read back as yyyy-mm-dd / h:mm', async () => {
  const { rows } = await readTemplate()
  ok(/^\d{4}-\d{2}-\d{2}$/.test(rows[0].date), rows[0].date)
  ok(/^\d{1,2}:\d{2}$/.test(rows[0].time), rows[0].time)
})

test('spreadsheet template: weight is a single value', async () => {
  const { rows } = await readTemplate()
  strictEqual(rows[0].weight, '14 lb 6 oz')
})

test('spreadsheet template: dropdowns cover every state and the services', async () => {
  const buffer = await buildTemplateBuffer()
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(buffer)
  const sheet = workbook.worksheets[0]
  const validations = Object.values(sheet.dataValidations.model)
  const lists = validations.filter((v) => v.type === 'list')
  const stateList = lists.find((v) => v.formulae[0].includes('"AL,'))
  const serviceList = lists.find((v) => v.formulae[0].includes('Priority Mail'))
  ok(stateList, 'state dropdown missing')
  ok(serviceList, 'service dropdown missing')
  const stateCodes = stateList.formulae[0].replace(/"/g, '').split(',')
  deepStrictEqual(stateCodes, US_STATE_CODES)
  deepStrictEqual(serviceList.formulae[0].replace(/"/g, '').split(','), [
    'Priority Mail',
    'USPS Grnd Advtg',
    'Prepaid Mail'
  ])
})

test('parseSpreadsheet: empty workbook returns no headers or rows', async () => {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  const buffer = await workbook.xlsx.writeBuffer()
  deepStrictEqual(await parseSpreadsheet(buffer), { headers: [], rows: [] })
})

test('compareSheetColumns: a sheet built for its own template reports nothing', () => {
  const headers = bulkColumnsForTemplate('label-scan-receipt').map((column) => column.header)
  deepStrictEqual(compareSheetColumns(headers, 'label-scan-receipt'), {
    unexpectedOnly: [],
    missingOnly: []
  })
})

test('compareSheetColumns: a purchase sheet on the scan template reports the dead and the missing columns', () => {
  const headers = bulkColumnsForTemplate('label-purchase-receipt').map((column) => column.header)
  const { unexpectedOnly, missingOnly } = compareSheetColumns(headers, 'label-scan-receipt')
  ok(
    unexpectedOnly.includes('expectedDeliveryDate'),
    'expectedDeliveryDate is dead on a scan sheet'
  )
  ok(unexpectedOnly.includes('clerk'), 'clerk is dead on a scan sheet')
  ok(!unexpectedOnly.includes('trackingNumber'), 'trackingNumber belongs to both templates')
  deepStrictEqual(missingOnly, ['acceptanceDate'])
})

test('compareSheetColumns: a scan sheet on the purchase template reports the dead and the missing columns', () => {
  const headers = bulkColumnsForTemplate('label-scan-receipt').map((column) => column.header)
  const { unexpectedOnly, missingOnly } = compareSheetColumns(headers, 'label-purchase-receipt')
  deepStrictEqual(unexpectedOnly, ['acceptanceDate'])
  ok(missingOnly.includes('expectedDeliveryDate'), 'expectedDeliveryDate is missing')
  ok(missingOnly.includes('clerk'), 'clerk is missing')
})

test('compareSheetColumns: headers outside the spec are ignored', () => {
  const headers = bulkColumnsForTemplate('label-scan-receipt').map((column) => column.header)
  deepStrictEqual(compareSheetColumns([...headers, 'myNotes'], 'label-scan-receipt'), {
    unexpectedOnly: [],
    missingOnly: []
  })
})

test('compareSheetColumns: an unknown template id falls back to the default template', () => {
  const headers = bulkColumnsForTemplate('label-purchase-receipt').map((column) => column.header)
  deepStrictEqual(compareSheetColumns(headers, ''), { unexpectedOnly: [], missingOnly: [] })
})
