// Writes the bulk-print template to disk for inspection.
//   node scripts/make-bulk-template.js [outputPath]
// Defaults to app/bulk-print-template.xlsx
//
// The app builds the same workbook at runtime (src/main/spreadsheet.js) — this
// script only exists so the file can be opened and reviewed outside the app.
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { buildTemplateBuffer } from '../src/main/spreadsheet.js'

const outputPath = resolve(process.argv[2] ?? 'bulk-print-template.xlsx')
await writeFile(outputPath, await buildTemplateBuffer())
console.log(`Wrote ${outputPath}`)
