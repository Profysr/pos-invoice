// Shows what the app reads from the dummy workbooks and how the dropdowns are
// stored in the sheet XML.
//   node scripts/inspect-bulk-sample.js
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { parseSpreadsheet } from '../src/main/spreadsheet.js'

for (const name of ['bulk-print-sample.xlsx', 'bulk-print-sample-errors.xlsx']) {
  const bytes = await readFile(name)
  const { headers, rows } = await parseSpreadsheet(bytes)

  const zip = await JSZip.loadAsync(bytes)
  const xml = await zip.file('xl/worksheets/sheet1.xml').async('string')
  const section = xml.slice(xml.indexOf('<dataValidations'), xml.indexOf('</dataValidations>'))
  const sqrefs = [...section.matchAll(/sqref="([^"]+)"/g)].map((m) => m[1])

  console.log(`\n=== ${name} ===`)
  console.log('columns:', headers.length)
  console.log('dropdown ranges:', sqrefs.join(', ') || 'none')
  rows.forEach((row, index) => {
    console.log(
      `row ${index + 2}:`,
      JSON.stringify({
        date: row.date,
        time: row.time,
        tracking: row.trackingNumber,
        price: row.price,
        state: row.senderState,
        zip: row.senderZip,
        destState: row.destState,
        destZip: row.destZip,
        weight: row.weight,
        contact: row.senderContact
      })
    )
  })
}
