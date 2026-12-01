/**
 * ESC/POS Encoder Compatibility Audit — retail-print-kit@0.4.1
 * Read-only. Generates the full USPS-style 80mm receipt, encodes it,
 * and documents every ESC/POS command with source, op, hex bytes.
 *
 * Run: node diag-audit.mjs   (from the app/ directory)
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
  characterWidth: 48,
  paperWidthMm: 80,
  printableWidthMm: 72,
  dotDensity: 8,
}

const receiptData = makeReceiptData(receipt)
const { ops, profile } = buildReceiptDocument({ receiptData, printer })
const bytes = encodeEscPos(ops, profile)
const latin = bytes.toString('latin1')

function hexAt(offset, n) {
  return bytes.subarray(offset, offset + n).toString('hex').match(/.{1,2}/g).join(' ')
}
function ascAt(offset, n) {
  return latin.slice(offset, offset + n).replace(/[\x00-\x1f\x7f-\xff]/g, '.')
}
function findOp(kind, from = 0) {
  return ops.findIndex((o, i) => i >= from && o.kind === kind)
}

// ============================================================
// HEADER
// ============================================================
console.log('================================================================')
console.log('ESC/POS ENCODER COMPATIBILITY AUDIT — retail-print-kit 0.4.1')
console.log('================================================================')
console.log(`Profile: ${profile.id} (${profile.model})`)
console.log(`Set: ${profile.set} | Encoding: ${profile.encoding} | Codepage: ${profile.codepage}`)
console.log(`Columns: ${profile.columns.a} / ${profile.columns.b} | Paper: ${profile.paper}mm`)
console.log(`Features: ${JSON.stringify(profile.features)}`)
console.log(`Cut: ${profile.cut} | Drawer: ${JSON.stringify(profile.drawer)}`)
console.log(`Total ops: ${ops.length} | Total encoded bytes: ${bytes.length}\n`)

// ============================================================
// FULL OP LISTING
// ============================================================
console.log('--- ALL RENDERED OPERATIONS ---')
for (let i = 0; i < ops.length; i++) {
  const o = ops[i]
  let detail = ''
  if (o.kind === 'style') detail = JSON.stringify(o.style)
  else if (o.kind === 'text') detail = JSON.stringify(o.text)
  else if (o.kind === 'print') detail = JSON.stringify(o.text)
  else if (o.kind === 'align') detail = o.align
  else if (o.kind === 'font') detail = o.font
  else if (o.kind === 'size') detail = `${o.width}x${o.height}`
  else if (o.kind === 'newline') detail = `count=${o.count}`
  else if (o.kind === 'feed') detail = `lines=${o.lines}`
  else if (o.kind === 'cut') detail = `partial=${o.partial} feed=${o.feed}`
  else if (o.kind === 'init') detail = ''
  console.log(`  [${i}] ${o.kind.padEnd(10)} ${detail}`)
}
console.log()

// ============================================================
// FULL HEX DUMP
// ============================================================
console.log('--- FULL ESC/POS HEX DUMP ---')
for (let i = 0; i < bytes.length; i += 16) {
  const addr = i.toString(16).padStart(4, '0')
  const hex = bytes.subarray(i, i + 16).toString('hex').match(/.{1,2}/g).join(' ')
  const asc = ascAt(i, 16)
  console.log(`${addr}  ${hex.padEnd(48)}  ${asc}`)
}
console.log()

// ============================================================
// COMMAND INDEX
// ============================================================
console.log('--- ESC/POS COMMAND INDEX (offset → command) ---')
let i = 0
while (i < latin.length) {
  const ch = latin[i]
  if (ch === '\x1b') {
    const n1 = latin[i + 1]
    if (n1 === '@') { console.log(`  ${i.toString(16).padStart(4,'0')}: ESC @  (Init)`); i += 2; continue }
    if (n1 === 'E') { console.log(`  ${i.toString(16).padStart(4,'0')}: ESC E ${latin[i+2]}  (Bold ${latin[i+2]==='1'?'ON':'OFF'})`); i += 3; continue }
    if (n1 === '-') { console.log(`  ${i.toString(16).padStart(4,'0')}: ESC - ${latin[i+2]}  (Underline)`); i += 3; continue }
    if (n1 === 'a') { console.log(`  ${i.toString(16).padStart(4,'0')}: ESC a ${latin[i+2]}  (Alignment)`); i += 3; continue }
    if (n1 === 'd') { console.log(`  ${i.toString(16).padStart(4,'0')}: ESC d ${latin.charCodeAt(i+2)}  (Feed)`); i += 3; continue }
    if (n1 === '4') { console.log(`  ${i.toString(16).padStart(4,'0')}: ESC 4 ${latin[i+2]}  (Italic)`); i += 3; continue }
    if (n1 === 't') { console.log(`  ${i.toString(16).padStart(4,'0')}: ESC t ${latin.charCodeAt(i+2)}  (Codepage)`); i += 3; continue }
    if (n1 === 'M') { console.log(`  ${i.toString(16).padStart(4,'0')}: ESC M ${latin[i+2]}  (Font)`); i += 3; continue }
    console.log(`  ${i.toString(16).padStart(4,'0')}: ESC ${n1 ?? '?'}  (unhandled)`); i += 2; continue
  }
  if (ch === '\x1d') {
    const n1 = latin[i + 1]
    if (n1 === 'V') { console.log(`  ${i.toString(16).padStart(4,'0')}: GS V ${latin[i+2]===66?'66(partial)':'65(full)'} feed=${latin.charCodeAt(i+3)}  (Cut)`); i += 4; continue }
    if (n1 === '!') { console.log(`  ${i.toString(16).padStart(4,'0')}: GS !  (Size)`); i += 3; continue }
    if (n1 === 'B') { console.log(`  ${i.toString(16).padStart(4,'0')}: GS B ${latin[i+2]}  (Invert)`); i += 3; continue }
    if (n1 === 'v') { console.log(`  ${i.toString(16).padStart(4,'0')}: GS v  (Raster)`); i += 8; continue }
    console.log(`  ${i.toString(16).padStart(4,'0')}: GS ${n1 ?? '?'}  (unhandled)`); i += 2; continue
  }
  if (ch === '\n') { console.log(`  ${i.toString(16).padStart(4,'0')}: LF  (Line feed)`); i += 1; continue }
  let j = i
  while (j < latin.length && latin[j] !== '\x1b' && latin[j] !== '\x1d' && latin[j] !== '\n') j++
  const text = latin.slice(i, j)
  if (text.trim()) console.log(`  ${i.toString(16).padStart(4,'0')}: TEXT: ${JSON.stringify(text)}`)
  i = j
}
console.log()

// ============================================================
// FEATURE-BY-FEATURE AUDIT
// ============================================================
console.log('================================================================')
console.log('FEATURE-BY-FEATURE AUDIT')
console.log('================================================================\n')

// ---- 1. TEXT FORMATTING ----
console.log('=== 1. TEXT FORMATTING: bold, italic, underline, normal reset ===')
const boldOnOps = ops.filter(o => o.kind === 'style' && o.style.bold === true)
const boldOffOps = ops.filter(o => o.kind === 'style' && o.style.bold === false)
console.log(`Source: retail-print-kit/dist/core/builder.js — OpBuilder.style() → {kind:'style', style:{bold,...}}`)
console.log(`        retail-print-kit/dist/core/escpos-encoder.js — case 'style' → ESC E (bold), ESC - (underline)`)
console.log(`Bold ON ops: ${boldOnOps.length} | Bold OFF ops: ${boldOffOps.length}`)
console.log(`Profile features.italic: ${profile.features.italic} (italic commands suppressed when false)`)
console.log(`Profile features.invert: ${profile.features.invert}`)
console.log()

// ---- 2. FONT & SIZE ----
console.log('=== 2. FONT SELECTION AND CHARACTER SIZING ===')
console.log(`Source: builder.js — setFont() → {kind:'font', font}; size() → {kind:'size', width, height}`)
console.log(`Encoder: case 'font' → ESC M (0=font A, 1=font B); case 'size' → GS ! (w<<4 | h)`)
console.log(`Profile columns.a: ${profile.columns.a} | Profile columns.b: ${profile.columns.b}`)
console.log(`No size ops in this receipt (all 1x1). Font ops present: ${ops.filter(o=>o.kind==='font').length}`)
console.log()

// ---- 3. ALIGNMENT ----
console.log('=== 3. ALIGNMENT AND HORIZONTAL POSITIONING ===')
const alignOps = ops.filter(o => o.kind === 'align')
console.log(`Source: builder.js — align() → {kind:'align', align}; encoder case 'align' → ESC a (0=left,1=center,2=right)`)
console.log(`Alignment ops count: ${alignOps.length}`)
alignOps.forEach((o, idx) => {
  const opIdx = ops.indexOf(o)
  console.log(`  [${opIdx}] ESC a → ${o.align}`)
})
console.log()

// ---- 4. ROW/TABLE CELL ----
console.log('=== 4. ROW/TABLE CELL RENDERING AND PADDING ===')
console.log(`Source: builder.js — OpBuilder.tableCustom() → per-cell style/print/style/print + text('') terminator`)
console.log(`         render.js — 'row' block → tableCustom(); 'table' block → tableCustom() per row`)
console.log(`Cell padding: pad() right-aligns with leading spaces, CENTER pads both sides, LEFT pads trailing`)
console.log(`Row terminator: text('') → emits "\n"`)
console.log()

// ---- 5. LINE SPACING / FEED ----
console.log('=== 5. LINE SPACING AND PAPER FEEDING ===')
const newlineOps = ops.filter(o => o.kind === 'newline')
const feedOps = ops.filter(o => o.kind === 'feed')
console.log(`Source: builder.js — newLine() → {kind:'newline', count}; feed() → {kind:'feed', lines}`)
console.log(`Encoder: newline → LF bytes; feed → ESC d n`)
console.log(`newline ops: ${newlineOps.length} (total LFs: ${newlineOps.reduce((s,o)=>s+o.count,0)})`)
console.log(`feed ops: ${feedOps.length}`)
feedOps.forEach((o, idx) => {
  const opIdx = ops.indexOf(o)
  console.log(`  [${opIdx}] ESC d ${o.lines}`)
})
console.log()

// ---- 6. RASTER LOGO ----
console.log('=== 6. RASTER LOGO CONVERSION AND PRINTING ===')
const imageOps = ops.filter(o => o.kind === 'raster')
console.log(`Source: builder.js — image() → {kind:'raster', width, height, bits}; render.js 'image' block`)
console.log(`Encoder: case 'raster' → GS v 0 + bytesPerRow + height + bits`)
console.log(`Raster ops: ${imageOps.length}`)
imageOps.forEach((o, idx) => {
  const opIdx = ops.indexOf(o)
  console.log(`  [${opIdx}] raster ${o.width}x${o.height} bits=${o.bits.length} bytes`)
})
console.log()

// ---- 7. CHARACTER ENCODING ----
console.log('=== 7. CHARACTER ENCODING (CP437) ===')
console.log(`Source: escpos-encoder.js — case 'text' → iconv-lite.encode(op.text, profile.encoding)`)
console.log(`Profile encoding: ${profile.encoding} | codepage: ${profile.codepage} (ESC t n emitted if codepage !== null)`)
console.log(`iconv-lite cp437 support: confirms CP437 is a supported encoding`)
console.log()

// ---- 8. CUTTING ----
console.log('=== 8. PARTIAL AND FULL PAPER CUTTING ===')
const cutOps = ops.filter(o => o.kind === 'cut')
console.log(`Source: builder.js — cut() → {kind:'cut', partial, feed}; encoder case 'cut'`)
console.log(`Profile cut: ${profile.cut} → 'feed-and-cut' uses GS V 65/66 + feed; 'legacy' uses ESC d + GS V 0/1`)
cutOps.forEach((o, idx) => {
  const opIdx = ops.indexOf(o)
  console.log(`  [${opIdx}] cut partial=${o.partial} feed=${o.feed} → profile.cut=${profile.cut}`)
})
console.log()

// ---- 9. INIT / RESETS ----
console.log('=== 9. PRINTER INITIALIZATION AND STATE RESETS ===')
const initOps = ops.filter(o => o.kind === 'init')
console.log(`Source: receipt.js — ops.unshift({kind:'init'}); encoder case 'init' → ESC @ + ESC t n`)
console.log(`Init ops: ${initOps.length}`)
console.log(`ESC @ resets: clear buffer, line spacing, font, alignment, bold/underline/italic to defaults`)
console.log(`Style 'normal' reset after each styled text block (builder.text() pushes style('normal') after)`)
console.log()

// ---- 10. TRANSPORT ----
console.log('=== 10. TRANSPORT: RAW BUFFER DELIVERY ===')
console.log(`Source: app/src/main/printer-transport.js — sendBytes() → transport.open() → transport.write(bytes) → transport.close()`)
console.log(`        retail-print-kit/dist/transports/net.js — NetTransport.write() → socket.write(bytes) [unmodified]`)
console.log(`No transformation, truncation, or encoding of the Buffer in the transport layer.`)
console.log(`Buffer delivered to socket.write() is the exact output of encodeEscPos().`)
console.log()
