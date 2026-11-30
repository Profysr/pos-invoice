import { ok, strictEqual, deepStrictEqual } from 'node:assert/strict'
import test from 'node:test'
import { buildTemplateBuffer, parseSpreadsheet } from '../src/main/spreadsheet.js'
import { BULK_TEMPLATE_HEADERS, REQUIRED_FIELDS } from '../src/shared/bulk-template.js'
import { US_STATE_CODES } from '../src/shared/us-states.js'

async function readTemplate() {
  const buffer = await buildTemplateBuffer()
  return parseSpreadsheet(buffer)
}

test('spreadsheet template: header row matches the shared column spec', async () => {
  const { headers } = await readTemplate()
  deepStrictEqual(headers, BULK_TEMPLATE_HEADERS)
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
    'USPS Ground Advantage',
    'Prepaid Mail'
  ])
})

test('parseSpreadsheet: empty workbook returns no headers or rows', async () => {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  const buffer = await workbook.xlsx.writeBuffer()
  deepStrictEqual(await parseSpreadsheet(buffer), { headers: [], rows: [] })
})
