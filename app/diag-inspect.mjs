/**
 * Diagnostic: inspect rendered ops and encoded ESC/POS bytes for the receipt
 * table header. Read-only — no implementation code is modified.
 *
 * Run: node diag-inspect.mjs   (from the app/ directory)
 */
import {
  encodeEscPos,
  profiles,
} from 'retail-print-kit'
import { buildReceiptDocument } from './src/shared/receipt.js'
import { makeReceiptData } from './src/shared/invoice.js'

const receipt = {
  senderName: 'DE MOSS',
  senderStreet: '5800 Corporate Dr',
  senderCity: 'Houston',
  senderState: 'TX',
  senderZip: '77036',
  invoiceDate: '2026-08-10',
  invoiceTime: '18:06',
  trackingNumber: '9201990367007536409945',
  subtotal: 6522,
  shippingService: 'Prepaid Mail',
  expectedDeliveryDate: '2026-08-13',
  destinationCity: 'DANBURY',
  destinationState: 'CT',
  destinationZip: '06810',
  currency: 'USD',
}
const printer = {
  characterWidth: 42,
  paperWidthMm: 80,
  printableWidthMm: 72,
  dotDensity: 8,
}

const receiptData = makeReceiptData(receipt)
const { ops, profile } = buildReceiptDocument({ receiptData, printer })

// ---------- Step 1: ops around the table header ----------
console.log('=== STEP 1: RENDERED OPERATIONS ===\n')
const headerIdx = ops.findIndex(
  (o) => o.kind === 'text' && /Product/.test(o.text)
)
// find the row-style block: a sequence of style/print/style/print ... ending in text('')
let start = headerIdx
while (start > 0 && ops[start - 1].kind !== 'newline' && ops[start - 1].kind !== 'line') start--
let end = headerIdx
while (end < ops.length - 1 && ops[end + 1].kind !== 'newline' && ops[end + 1].kind !== 'line') end++
console.log(`ops span for header block: index ${start}..${end} (of ${ops.length})\n`)
for (let i = start; i <= end; i++) {
  const o = ops[i]
  let extra = ''
  if (o.kind === 'style') extra = JSON.stringify(o.style)
  if (o.kind === 'print') extra = JSON.stringify(o.text)
  if (o.kind === 'text') extra = JSON.stringify(o.text)
  console.log(`  [${i}] kind=${o.kind.padEnd(8)} ${extra}`)
}

// ---------- Step 2: encode and hex ----------
const bytes = encodeEscPos(ops, profile)
console.log(`\n=== STEP 2: ENCODED ESC/POS BYTES (${bytes.length} bytes) ===\n`)
const latin = bytes.toString('latin1')
function hexAt(offset, n = 16) {
  const chunk = bytes.subarray(offset, offset + n)
  return chunk.toString('hex').match(/.{1,2}/g).join(' ')
}
function descAt(offset) {
  const ch = latin[offset]
  const next = latin[offset + 1] ?? ''
  if (ch === '\x1b' && next === 'E') return `ESC E bold=${latin[offset + 2]}`
  if (ch === '\x1b' && next === '@') return 'ESC @ init'
  if (ch === '\x1b' && next === 'a') return `ESC a align=${latin[offset + 2]}`
  if (ch === '\n') return 'LF'
  return ''
}
// Full hex dump
console.log('--- full hex ---')
for (let i = 0; i < bytes.length; i += 16) {
  const addr = i.toString(16).padStart(4, '0')
  const hex = bytes.subarray(i, i + 16).toString('hex').match(/.{1,2}/g).join(' ')
  const asc = latin.slice(i, i + 16).replace(/[\x00-\x1f\x7f-\xff]/g, '.')
  console.log(`${addr}  ${hex.padEnd(48)}  ${asc}`)
}

// ---------- Bold command locations ----------
console.log('\n--- Bold command scan (1B 45 01 / 1B 45 00) ---')
let boldCount = 0
for (let i = 0; i < bytes.length - 2; i++) {
  if (bytes[i] === 0x1b && bytes[i + 1] === 0x45) {
    boldCount++
    const onOff = bytes[i + 2] === 1 ? 'ON ' : 'OFF'
    const before = latin.slice(Math.max(0, i - 12), i)
    const after = latin.slice(i + 3, i + 3 + 12)
    console.log(`  offset ${i}: ESC E ${onOff} | before:[${before.replace(/\n/g, '\\n')}] | after:[${after.replace(/\n/g, '\\n')}]`)
  }
}
console.log(`total bold commands: ${boldCount}\n`)

// ---------- Step 3: text/cell positioning ----------
console.log('=== STEP 3: TEXT & CELL POSITIONING ===')
// Find offsets of Product, Qty, Unit Price, Price in the byte stream
for (const label of ['Product', 'Qty', 'Unit P', 'Price', 'Total', 'Grand Total:']) {
  const idx = latin.indexOf(label)
  if (idx === -1) {
    console.log(`  "${label}": NOT FOUND in byte stream`)
    continue
  }
  // show surrounding bytes
  const s = Math.max(0, idx - 6)
  const e = Math.min(bytes.length, idx + label.length + 6)
  console.log(`  "${label}" at byte offset ${idx}: ${hexAt(s, e - s)}  ascii:[${latin.slice(s, e).replace(/\n/g, '\\n')}]`)
}

// Check newlines between header cells
console.log('\n--- Header row: are cells separated by LF? ---')
const productIdx = latin.indexOf('Product')
const priceIdx = latin.indexOf('Price', productIdx)
const between = latin.slice(productIdx, priceIdx + 5)
console.log(`  from "Product" to end of "Price": [${between.replace(/\n/g, '\\n')}]`)
console.log(`  contains LF between cells? ${between.includes('\n')}`)

// Show the raw ops for the header row in detail (style/print pairs)
console.log('\n--- Header row ops (kind + style + text) ---')
for (let i = start; i <= end; i++) {
  const o = ops[i]
  if (o.kind === 'style') console.log(`  [${i}] style -> ${JSON.stringify(o.style)}`)
  if (o.kind === 'print') console.log(`  [${i}] print  -> ${JSON.stringify(o.text)}`)
  if (o.kind === 'text' && o.text === '') console.log(`  [${i}] text   -> '' (row terminator, appends LF)`)
}
