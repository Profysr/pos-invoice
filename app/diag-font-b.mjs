/**
 * Diagnostic: Font A (baseline) vs Font B on epson-tm-t88, plus Epson profile comparison.
 *
 * ISOLATED — does not import or modify production print pipeline files.
 * Reads production modules only as inputs (read-only).
 *
 * Run: node diag-font-b.mjs   (from the app/ directory)
 */
import assert from 'node:assert/strict'
import {
  encodeEscPos,
  profiles,
} from 'retail-print-kit'
import { buildReceiptDocument } from './src/shared/receipt.js'
import { makeReceiptData } from './src/shared/invoice.js'
import RECEIPT_TEMPLATE from './src/shared/receipt-template.json' with { type: 'json' }
import { render } from './node_modules/retail-print-kit/dist/template/render.js'
import { OpBuilder } from './node_modules/retail-print-kit/dist/core/builder.js'

const ESC = 0x1b
const GS = 0x1d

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

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const latin = (buf) => buf.toString('latin1')
function countCmd(buf, ...bytes) {
  let n = 0
  const l = latin(buf)
  for (let i = 0; i < l.length - bytes.length + 1; i++) {
    let match = true
    for (let k = 0; k < bytes.length; k++) {
      if (buf[i + k] !== bytes[k]) { match = false; break }
    }
    if (match) n++
  }
  return n
}
function findCmd(buf, ...bytes) {
  const l = latin(buf)
  for (let i = 0; i < l.length - bytes.length + 1; i++) {
    let match = true
    for (let k = 0; k < bytes.length; k++) {
      if (buf[i + k] !== bytes[k]) { match = false; break }
    }
    if (match) return i
  }
  return -1
}
function describe(buf) {
  const l = latin(buf)
  const out = []
  let i = 0
  while (i < l.length) {
    const ch = l[i]
    if (ch === '\x1b') {
      const n1 = l[i + 1]
      if (n1 === '@') { out.push(`${i.toString(16).padStart(4,'0')}: ESC @  (Init)`); i += 2; continue }
      if (n1 === 'E') { out.push(`${i.toString(16).padStart(4,'0')}: ESC E ${l[i+2]}  (Bold ${l[i+2]==='1'?'ON':'OFF'})`); i += 3; continue }
      if (n1 === '-') { out.push(`${i.toString(16).padStart(4,'0')}: ESC - ${l[i+2]}  (Underline)`); i += 3; continue }
      if (n1 === 'a') { out.push(`${i.toString(16).padStart(4,'0')}: ESC a ${l[i+2]}  (Align)`); i += 3; continue }
      if (n1 === 'd') { out.push(`${i.toString(16).padStart(4,'0')}: ESC d ${l.charCodeAt(i+2)}  (Feed)`); i += 3; continue }
      if (n1 === 't') { out.push(`${i.toString(16).padStart(4,'0')}: ESC t ${l.charCodeAt(i+2)}  (Codepage)`); i += 3; continue }
      if (n1 === 'M') { out.push(`${i.toString(16).padStart(4,'0')}: ESC M ${l[i+2]}  (Font ${l[i+2]==='0'?'A':'B'})`); i += 3; continue }
      out.push(`${i.toString(16).padStart(4,'0')}: ESC ${n1 ?? '?'}  (unhandled)`); i += 2; continue
    }
    if (ch === '\x1d') {
      const n1 = l[i + 1]
      if (n1 === 'V') { out.push(`${i.toString(16).padStart(4,'0')}: GS V ${l[i+2]===66?'66(partial)':'65(full)'} feed=${l.charCodeAt(i+3)}  (Cut)`); i += 4; continue }
      if (n1 === '!') { out.push(`${i.toString(16).padStart(4,'0')}: GS ! 0x${l[i+2].charCodeAt(0).toString(16)}  (Size)`); i += 3; continue }
      if (n1 === 'B') { out.push(`${i.toString(16).padStart(4,'0')}: GS B ${l[i+2]}  (Invert)`); i += 3; continue }
      out.push(`${i.toString(16).padStart(4,'0')}: GS ${n1 ?? '?'}  (unhandled)`); i += 2; continue
    }
    if (ch === '\n') { out.push(`${i.toString(16).padStart(4,'0')}: LF`); i += 1; continue }
    let j = i
    while (j < l.length && l[j] !== '\x1b' && l[j] !== '\x1d' && l[j] !== '\n') j++
    const text = l.slice(i, j)
    if (text.trim()) out.push(`${i.toString(16).padStart(4,'0')}: TEXT: ${JSON.stringify(text)}`)
    i = j
  }
  return out.join('\n')
}

// ---------------------------------------------------------------------------
// Font B variant: deep-clone template, add font:'b' to text-like blocks
// ---------------------------------------------------------------------------
function addFontB(blocks) {
  for (const block of blocks) {
    if (block.type === 'text') {
      block.font = 'b'
    }
    // row cells and table columns are the other text-bearing structures
    if (Array.isArray(block.cells)) {
      for (const cell of block.cells) cell.font = 'b'
    }
    if (Array.isArray(block.columns)) {
      for (const col of block.columns) col.font = 'b'
    }
    if (block.blocks) addFontB(block.blocks)
  }
}

const fontBTemplate = JSON.parse(JSON.stringify(RECEIPT_TEMPLATE))
addFontB(fontBTemplate.blocks)

// Report which blocks got font:'b'
let fontBTextBlocks = 0
function countFontB(blocks) {
  for (const block of blocks) {
    if (block.type === 'text' && block.font === 'b') fontBTextBlocks++
    if (Array.isArray(block.cells)) fontBTextBlocks += block.cells.filter((c) => c.font === 'b').length
    if (Array.isArray(block.columns)) fontBTextBlocks += block.columns.filter((c) => c.font === 'b').length
    if (block.blocks) countFontB(block.blocks)
  }
}
countFontB(fontBTemplate.blocks)
console.log(`Font B template: ${fontBTextBlocks} text-bearing blocks marked font:'b'`)

// ---------------------------------------------------------------------------
// 1. Epson profile comparison
// ---------------------------------------------------------------------------
console.log('\n================================================================')
console.log('EPSON PROFILE COMPARISON')
console.log('================================================================\n')
const epsonProfiles = ['epson-tm-t88', 'epson-tm-t20', 'epson-tm-m30']
for (const id of epsonProfiles) {
  const p = profiles[id]
  console.log(`[${id}] ${p.model}`)
  console.log(`  set: ${p.set} | paper: ${p.paper}mm | dots: ${p.dots}`)
  console.log(`  columns: A=${p.columns.a} B=${p.columns.b}`)
  console.log(`  encoding: ${p.encoding} | codepage: ${p.codepage}`)
  console.log(`  cut: ${p.cut}`)
  console.log(`  features: ${JSON.stringify(p.features)}`)
  console.log(`  drawer: ${JSON.stringify(p.drawer)}`)
}
const p88 = profiles['epson-tm-t88']
const p20 = profiles['epson-tm-t20']
const p30 = profiles['epson-tm-m30']
const norm = (p) => {
  const { id, model, usb, ...rest } = p
  return rest
}
const allIdentical =
  JSON.stringify(norm(p88)) === JSON.stringify(norm(p20)) &&
  JSON.stringify(norm(p88)) === JSON.stringify(norm(p30))
console.log(`\nAll three Epson profiles share identical settings (except id/model/usb): ${allIdentical}`)

// ---------------------------------------------------------------------------
// 2. Font A baseline (production path, unchanged)
// ---------------------------------------------------------------------------
console.log('\n================================================================')
console.log('FONT A BASELINE (production path, epson-tm-t88)')
console.log('================================================================')
const receiptData = makeReceiptData(receipt)
const { ops: opsA, profile: profileA } = buildReceiptDocument({ receiptData, printer })
const bytesA = encodeEscPos(opsA, profileA)
console.log(`Profile: ${profileA.id} (${profileA.model})`)
console.log(`Columns: A=${profileA.columns.a} B=${profileA.columns.b}`)
console.log(`Total ops: ${opsA.length} | Total encoded bytes: ${bytesA.length}`)
console.log(`ESC M 1 (Font B) commands: ${countCmd(bytesA, ESC, 0x4d, 0x01)}`)
console.log(`ESC M 0 (Font A) commands: ${countCmd(bytesA, ESC, 0x4d, 0x00)}`)

// ---------------------------------------------------------------------------
// 3. Font B variant (isolated template copy)
// ---------------------------------------------------------------------------
console.log('\n================================================================')
console.log('FONT B VARIANT (isolated template copy, font:"b" on text cells)')
console.log('================================================================')
const opsB = render(fontBTemplate, receiptData, profileA)
const bytesB = encodeEscPos(opsB, profileA)
console.log(`Profile: ${profileA.id} (${profileA.model}) — same profile, Font B template`)
console.log(`Columns: A=${profileA.columns.a} B=${profileA.columns.b}`)
console.log(`Total ops: ${opsB.length} | Total encoded bytes: ${bytesB.length}`)
const escM1B = countCmd(bytesB, ESC, 0x4d, 0x01)
const escM0B = countCmd(bytesB, ESC, 0x4d, 0x00)
console.log(`ESC M 1 (Font B) commands: ${escM1B}`)
console.log(`ESC M 0 (Font A) commands: ${escM0B}`)

// Confirm font ops present in ops
const fontOpsB = opsB.filter((o) => o.kind === 'font')
console.log(`Font ops in Font B op stream: ${fontOpsB.length}`)
const fontVals = [...new Set(fontOpsB.map((o) => o.font))]
console.log(`Font values used: ${JSON.stringify(fontVals)}`)

// ---------------------------------------------------------------------------
// 4. Column-count confirmation via OpBuilder
// ---------------------------------------------------------------------------
console.log('\n================================================================')
console.log('COLUMN COUNT (OpBuilder.columns)')
console.log('================================================================')
const builderA = new OpBuilder(profileA)
console.log(`Font A active columns: ${builderA.columns}`)
builderA.setFont('b')
console.log(`Font B active columns: ${builderA.columns}`)

// ---------------------------------------------------------------------------
// 5. Font B command byte verification
// ---------------------------------------------------------------------------
console.log('\n================================================================')
console.log('FONT B: ESC M 1 BYTE VERIFICATION')
console.log('================================================================')
const firstEscM1B = findCmd(bytesB, ESC, 0x4d, 0x01)
console.log(`First ESC M 1 at offset: ${firstEscM1B >= 0 ? firstEscM1B.toString(16).padStart(4,'0') : 'NOT FOUND'}`)
try {
  assert.equal(countCmd(bytesA, ESC, 0x4d, 0x01), 0, 'Font A baseline must contain zero ESC M 1 (0x01) commands')
  assert.equal(countCmd(bytesA, ESC, 0x4d, 0x00), 0, 'Font A baseline must contain zero ESC M 0 (0x00) commands')
  assert.equal(escM1B > 0, true, 'Font B variant must contain at least one ESC M 1 (0x01) command')
  if (firstEscM1B >= 0) {
    assert.equal(bytesB[firstEscM1B], ESC, 'byte 1 = ESC')
    assert.equal(bytesB[firstEscM1B + 1], 0x4d, 'byte 2 = M')
    assert.equal(bytesB[firstEscM1B + 2], 0x01, 'byte 3 = 0x01 (Font B)')
  }
  console.log('Byte verification PASSED: ESC M 1 (1B 4D 01) present in Font B, absent in Font A.')
} catch (e) {
  console.log(`Byte verification FAILED: ${e.message}`)
}

// ---------------------------------------------------------------------------
// 6. Font B command listing (first 70)
// ---------------------------------------------------------------------------
console.log('\n================================================================')
console.log('FONT B: COMMAND SEQUENCE (first 70)')
console.log('================================================================')
console.log(describe(bytesB).split('\n').slice(0, 70).join('\n'))

console.log('\n================================================================')
console.log('DIAGNOSTIC COMPLETE — no production files modified.')
console.log('Files created: diag-font-b.mjs (this diagnostic, isolated).')
console.log('Physical printing: see separate instructions.')
console.log('================================================================')
