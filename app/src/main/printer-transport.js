import { NetTransport } from 'retail-print-kit/net'
import { UsbTransport } from 'retail-print-kit/usb'
import { PRINTER_VENDORS } from '../shared/printer-vendors.js'

/** USB endpoint transfer type mask value for bulk transfers (bmAttributes & 0x03). */
const USB_ENDPOINT_BULK = 2
/** USB interface class 7 — the standard USB printer class. */
const USB_CLASS_PRINTER = 7
/** USB interface class 255 — vendor specific (Epson ESC/POS and clones). */
const USB_CLASS_VENDOR_SPECIFIC = 255

/**
 * Build the transport for a printer profile.
 *
 *   connectionType === 'network' → NetTransport (LAN, JetDirect port 9100)
 *   connectionType === 'usb'     → UsbTransport (selected by vendor/product ID)
 *
 * USB vendor/product IDs come from the profile; nothing is hardcoded here.
 */
export function createPrinterTransport(printerProfile) {
  const { connectionType } = printerProfile
  if (connectionType === 'network') {
    return new NetTransport(printerProfile.networkHost, {
      port: Number(printerProfile.networkPort) || 9100,
      timeout: Number(printerProfile.timeoutMs) || 5000
    })
  }
  if (connectionType === 'usb') {
    return new UsbTransport({
      vendorId: printerProfile.usbVendorId,
      productId: printerProfile.usbProductId,
      timeout: Number(printerProfile.timeoutMs) || 5000
    })
  }
  throw new Error(`Unsupported printer connection type: ${connectionType}`)
}

/**
 * Load node-usb lazily so the app still starts when the native module is
 * missing — it is only needed for USB printing.
 */
async function loadUsb() {
  try {
    const mod = await import('usb')
    return mod.default ?? mod
  } catch (err) {
    throw new Error(
      `USB support is unavailable: the "usb" package could not be loaded (${err.message}).`,
      { cause: err }
    )
  }
}

/**
 * The interface node-usb writes ESC/POS bytes to, or null when the device is
 * not a printer we can drive.
 *
 * Two shapes are accepted:
 *  - USB printer class (interface class 7), any vendor.
 *  - Vendor-specific ESC/POS printers (interface class 255) from a known
 *    printer vendor, e.g. the Epson TM-T88VI.
 *
 * Both must expose a bulk OUT endpoint — that is the endpoint the bytes go to.
 * Filtering on class 7 alone is too narrow (the Epson is invisible), and
 * filtering on "has a bulk OUT endpoint" alone is too wide (USB storage and
 * wireless controllers also have one).
 */
export function usbPrinterInterface(device) {
  const vendorId = device.deviceDescriptor?.idVendor
  const knownPrinter = Object.hasOwn(PRINTER_VENDORS, vendorId)
  const interfaces = device.configDescriptor?.interfaces ?? []

  for (const alternates of interfaces) {
    for (const iface of alternates) {
      const printerClass = iface.bInterfaceClass === USB_CLASS_PRINTER
      const vendorSpecific = iface.bInterfaceClass === USB_CLASS_VENDOR_SPECIFIC && knownPrinter
      if (!printerClass && !vendorSpecific) continue
      const hasBulkOut = (iface.endpoints ?? []).some(
        (ep) => (ep.bmAttributes & 0x03) === USB_ENDPOINT_BULK && !(ep.bEndpointAddress & 0x80)
      )
      if (hasBulkOut) return iface
    }
  }
  return null
}

/**
 * Best-effort USB product name ("TM-T88VI"). Reading string descriptors needs
 * the device open, so failures are ignored and the caller falls back to IDs.
 */
async function readProductName(device, descriptor) {
  if (!descriptor.iProduct) return ''
  try {
    device.open()
    const value = await new Promise((resolve, reject) => {
      device.getStringDescriptor(descriptor.iProduct, (err, name) =>
        err ? reject(err) : resolve(name)
      )
    })
    return value ?? ''
  } catch {
    return ''
  } finally {
    try {
      device.close()
    } catch {
      /* already closed */
    }
  }
}

/**
 * List attached USB printers that can receive ESC/POS data.
 * Returns [{ vendorId, productId, productName, interfaceClass }].
 */
export async function listUsbPrinters() {
  const usb = await loadUsb()
  const printers = []

  for (const device of usb.getDeviceList()) {
    const descriptor = device.deviceDescriptor
    if (!descriptor) continue
    const iface = usbPrinterInterface(device)
    if (!iface) continue
    printers.push({
      vendorId: descriptor.idVendor,
      productId: descriptor.idProduct,
      productName: await readProductName(device, descriptor),
      interfaceClass: iface.bInterfaceClass
    })
  }

  return printers
}

/**
 * Send ESC/POS bytes over a transport using the shared open → write → close
 * lifecycle. `close()` runs on success and on every failure so the socket or
 * USB interface is always released. The original open/write error is preserved
 * over any close error.
 */
export async function sendBytes(transport, bytes) {
  try {
    await transport.open()
    await transport.write(bytes)
  } finally {
    await transport.close()
  }
  return {
    ok: true,
    bytes: bytes.length,
    message: 'Data sent to printer. Physical output is not guaranteed.'
  }
}
