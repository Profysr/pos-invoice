// USB vendor IDs of printer manufacturers the app can drive over native USB.
// Used to recognise vendor-specific ESC/POS printers (interface class 255),
// which do not advertise the USB printer class (7).
export const PRINTER_VENDORS = {
  0x04b8: 'Epson',
  0x0519: 'Star Micronics',
  0x1504: 'Bixolon',
  0x1d90: 'Citizen'
}
