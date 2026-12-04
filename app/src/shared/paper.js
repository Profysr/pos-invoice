// Single source of truth for print/paper configuration.
// Only 80 mm thermal paper is supported. Change dimensions here and they
// propagate everywhere paperPreset() / PRINT_CONFIG is used.
export const PRINT_CONFIG = {
  paperWidthMm: 80,
  printableWidthMm: 72,
  characterWidth: 48,
  // font: 'b',  // let the printer choose its own default font
}

export const PAPER_PRESETS = {
  80: PRINT_CONFIG
}

// Unknown widths fall back to the 80 mm grid.
export function paperPreset(paperWidthMm) {
  return PAPER_PRESETS[Number(paperWidthMm)] || PRINT_CONFIG
}

// The connection types the app can print with. A legacy 'system' profile
// (migration v4 kept those rows) is not one of them: system printing was
// removed, so such a profile has to be set up again as LAN or USB.
export const PRINTABLE_CONNECTION_TYPES = ['network', 'usb']

export function isPrintableProfile(profile) {
  return !!profile && PRINTABLE_CONNECTION_TYPES.includes(profile.connectionType)
}

// Complete default printer profile. The single place to change default printer values (paper, connection, encoding, timeouts, …). Every consumer that needs a default printer calls this instead of hardcoding the shape.
export function defaultPrinterProfile() {
  return {
    id: 'default',
    name: 'Counter Printer',
    connectionType: 'network',
    networkHost: '',
    networkPort: 9100,
    systemPrinterName: '',
    ...PRINT_CONFIG,
    // dotDensity: 8,
    encoding: 'CP437',
    // cutAfterPrint: true,
    // partialCut: false,
    // feedLinesAfterPrint: 2,
    timeoutMs: 5000
  }
}
