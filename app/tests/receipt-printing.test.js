import assert from 'node:assert/strict'
import net from 'node:net'
import test from 'node:test'
import { NetTransport, encodeEscPos, profiles } from 'retail-print-kit'
import { UsbTransport } from 'retail-print-kit/usb'
import { FakeTransport } from '../tests/helpers/fake-transport.js'
import { makeReceiptData } from '../src/shared/invoice.js'
import {
  encodePrinterTest,
  encodeReceipt,
  sendReceipt
} from '../src/main/receipt-printing.js'
import { createPrinterTransport, listUsbPrinters, sendBytes, usbPrinterInterface } from '../src/main/printer-transport.js'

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
  cardName: 'MasterCard',
  accountMasked: 'XXXXXXXXXXXX2786',
  approval: '89905P',
  transaction: '614',
  aid: 'A0000000041010',
  applicationLabel: 'MASTERCARD',
  cardType: 'MASTERCARD',
  ufn: '055445-0660',
  receiptNumber: '840-59560144-1-8467728-2',
  clerk: '09'
}

const company = { name: 'Example', defaultCurrency: 'USD' }
const printer = { characterWidth: 42, paperWidthMm: 80, printableWidthMm: 72, dotDensity: 8 }
const profile = profiles['generic-escpos']

// --- Transport factory -----------------------------------------------------

test('createPrinterTransport builds a NetTransport for LAN', () => {
  const transport = createPrinterTransport({ connectionType: 'network', networkHost: '127.0.0.1', networkPort: 9100, timeoutMs: 5000 })
  assert.ok(transport instanceof NetTransport)
  assert.equal(transport.name, 'net')
  assert.equal(transport.port, 9100)
})

test('createPrinterTransport builds a UsbTransport for USB with the profile IDs', () => {
  const transport = createPrinterTransport({ connectionType: 'usb', usbVendorId: 0x04b8, usbProductId: 0x0123, timeoutMs: 3000 })
  assert.ok(transport instanceof UsbTransport)
  assert.equal(transport.name, 'usb')
  assert.equal(transport.options.vendorId, 0x04b8)
  assert.equal(transport.options.productId, 0x0123)
})

test('createPrinterTransport rejects unsupported connection types', () => {
  assert.throws(
    () => createPrinterTransport({ connectionType: 'system' }),
    /Unsupported printer connection type: system/
  )
})

// --- open → write → close lifecycle ---------------------------------------

test('sendBytes opens, writes, closes exactly once and reports bytes', async () => {
  const transport = new FakeTransport()
  const bytes = Buffer.from('ESC/POS payload')
  const result = await sendBytes(transport, bytes)

  assert.equal(transport.openCalls, 1)
  assert.equal(transport.writeCalls, 1)
  assert.equal(transport.closeCalls, 1)
  assert.equal(transport.opened, true)
  assert.equal(transport.closed, true)
  assert.deepEqual(transport.lastWritten, bytes)
  assert.equal(result.ok, true)
  assert.equal(result.bytes, bytes.length)
})

test('sendBytes runs close() on write failure and preserves the write error', async () => {
  const transport = new FakeTransport({ failWrite: true })
  await assert.rejects(() => sendBytes(transport, Buffer.from('x')), /write failed/)
  assert.equal(transport.openCalls, 1)
  assert.equal(transport.writeCalls, 1)
  assert.equal(transport.closeCalls, 1, 'close still runs after write failure')
  assert.equal(transport.closed, true)
})

test('sendBytes runs close() on open failure', async () => {
  const transport = new FakeTransport({ failOpen: true })
  await assert.rejects(() => sendBytes(transport, Buffer.from('x')), /open failed/)
  assert.equal(transport.openCalls, 1)
  assert.equal(transport.writeCalls, 0)
  assert.equal(transport.closeCalls, 1, 'close still runs after open failure')
})

// --- USB printer discovery -------------------------------------------------

test('listUsbPrinters returns [{ vendorId, productId }] entries', async () => {
  const printers = await listUsbPrinters()
  assert.ok(Array.isArray(printers))
  for (const printer of printers) {
    assert.ok(Number.isInteger(printer.vendorId))
    assert.ok(Number.isInteger(printer.productId))
  }
})

test('USB discovery accepts vendor-specific ESC/POS interfaces, not only class 7', () => {
  // The Epson TM-T88VI exposes a vendor-specific interface (class 255), so a
  // class-7-only filter hides it even though it is connected and claimable.
  const epson = {
    deviceDescriptor: { idVendor: 0x04b8 },
    configDescriptor: {
      interfaces: [
        [
          {
            bInterfaceClass: 255,
            endpoints: [
              { bEndpointAddress: 0x01, bmAttributes: 2 },
              { bEndpointAddress: 0x82, bmAttributes: 2 }
            ]
          }
        ]
      ]
    }
  }
  assert.equal(usbPrinterInterface(epson).bInterfaceClass, 255)
})

test('USB discovery ignores devices without a bulk OUT endpoint', () => {
  const inputOnly = {
    deviceDescriptor: { idVendor: 0x04b8 },
    configDescriptor: {
      interfaces: [[{ bInterfaceClass: 255, endpoints: [{ bEndpointAddress: 0x81, bmAttributes: 3 }] }]]
    }
  }
  assert.equal(usbPrinterInterface(inputOnly), null)
})

test('USB discovery ignores bulk OUT devices that are not printers', () => {
  // A wireless controller also exposes a bulk OUT endpoint but is neither
  // printer class nor a known printer vendor.
  const wireless = {
    deviceDescriptor: { idVendor: 0x8087 },
    configDescriptor: {
      interfaces: [[{ bInterfaceClass: 224, endpoints: [{ bEndpointAddress: 0x02, bmAttributes: 2 }] }]]
    }
  }
  assert.equal(usbPrinterInterface(wireless), null)
})

// --- ESC/POS encoding (canonical document) --------------------------------

test('encodeReceipt generates ESC/POS bytes without a logo', async () => {
  const bytes = await encodeReceipt(makeReceiptData(receipt), printer)
  assert.ok(Buffer.isBuffer(bytes))
  assert.ok(bytes.length > 0)
  assert.equal(bytes[0], 0x1b)
  assert.equal(bytes[1], 0x40) // ESC @ initialization
  const latin = bytes.toString('latin1')
  assert.ok(latin.includes('5800 Corporate Dr'), 'sender address present')
  assert.ok(latin.includes('Prepaid Mail'), 'product present')
  assert.ok(latin.includes('$65.22'), 'total present')
  assert.ok(latin.includes('Send tracking number to 28777'), 'footer present')
})

test('encodeReceipt prints the payment and receipt details', async () => {
  const bytes = await encodeReceipt(makeReceiptData(receipt), printer)
  const latin = bytes.toString('latin1')
  assert.ok(latin.includes('Card Name: MasterCard'), 'card name present')
  assert.ok(latin.includes('Account #: XXXXXXXXXXXX2786'), 'masked account present')
  assert.ok(latin.includes('AID: A0000000041010'), 'aid present')
  assert.ok(latin.includes('UFN: 055445-0660'), 'ufn present')
  assert.ok(latin.includes('Receipt #: 840-59560144-1-8467728-2'), 'receipt number present')
  assert.ok(latin.includes('Clerk: 09'), 'clerk present')
  assert.ok(!latin.includes('Prepaid Mail@'), 'no @ marker in output')
})

test('encodeReceipt includes the template logo raster', async () => {
  const bytes = await encodeReceipt(makeReceiptData(receipt), printer)
  assert.notEqual(bytes.indexOf(Buffer.from([0x1d, 0x76, 0x30, 0x00])), -1, 'GS raster command from the template image block')
})

// --- LAN send end-to-end via the direct transport -------------------------

function lanPrinter(overrides = {}) {
  return { connectionType: 'network', networkHost: '127.0.0.1', networkPort: 9100, timeoutMs: 2000, ...overrides }
}

test('sendReceipt prints to a controlled TCP server exactly once', async (t) => {
  let received = Buffer.alloc(0)
  let connections = 0
  let resolveClosed
  const closed = new Promise((resolve) => {
    resolveClosed = resolve
  })

  const server = net.createServer((socket) => {
    connections += 1
    socket.on('data', (data) => {
      received = Buffer.concat([received, data])
    })
    socket.on('close', () => resolveClosed())
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const { port } = server.address()

  const result = await sendReceipt(receipt, lanPrinter({ networkPort: port }))

  await Promise.race([
    closed,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('client socket was never closed')), 3000)
    )
  ])

  assert.equal(result.ok, true)
  assert.equal(connections, 1, 'exactly one connection — no duplicate print attempts')
  assert.equal(result.bytes, received.length, 'full payload delivered')
  assert.equal(received[0], 0x1b)
  assert.equal(received[1], 0x40, 'ESC @ initialization')
  assert.ok(received.toString('latin1').includes('Prepaid Mail'), 'receipt body delivered')
})

test('encodeReceipt prints the selected template', async () => {
  const purchase = await encodeReceipt(makeReceiptData(receipt), printer, 'label-purchase-receipt')
  const scan = await encodeReceipt(makeReceiptData(receipt), printer, 'label-scan-receipt')

  const purchaseText = purchase.toString('latin1')
  const scanText = scan.toString('latin1')

  assert.ok(purchaseText.includes('Insurance'), 'purchase receipt has the insurance section')
  assert.ok(!scanText.includes('Insurance'), 'scan receipt has no insurance section')
  assert.ok(scanText.includes('TO REPORT AN ISSUE'), 'scan receipt has its own footer')
})

test('encodePrinterTest sends two short lines instead of a full receipt', () => {
  const bytes = encodePrinterTest('USB 0x4b8:0x202')
  const text = bytes.toString('latin1')

  assert.equal(bytes[0], 0x1b)
  assert.equal(bytes[1], 0x40, 'ESC @ initialization')
  assert.ok(text.includes('PRINTER TEST OK'))
  assert.ok(text.includes('USB 0x4b8:0x202'))
  assert.equal(text.split('\n').filter(Boolean).length, 3, 'two text lines plus partial cut tail')
  assert.ok(bytes.includes(0x1d), 'GS present')
  assert.ok(bytes.includes(0x56), 'GS V cut present')
  assert.ok(bytes.includes(0x42), 'GS V 66 partial cut present')
  assert.ok(bytes.length < 60, 'test payload stays small')
})

test('encodeEscPos encodes raster ops for a logo-shaped op', () => {
  const bitmap = { width: 16, height: 2, bits: new Uint8Array([0b10100000, 0b01000000]) }
  const bytes = encodeEscPos([{ kind: 'raster', width: 16, height: 2, bits: bitmap.bits }], profile)
  assert.ok(Buffer.isBuffer(bytes))
  assert.ok(bytes.includes(0x1d), 'GS raster command present')
  assert.ok(bytes.includes(0x76), 'GS v command present')
})
