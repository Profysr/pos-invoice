// Industry-standard character grid for the supported paper width.
// printableWidthMm = paper − 8 mm margins; characterWidth is the Font A grid.
// Only 80 mm paper is supported; 58 mm is intentionally removed.
export const PAPER_PRESETS = {
  80: { paperWidthMm: 80, printableWidthMm: 72, characterWidth: 48 }
}

// Unknown widths fall back to the 80 mm grid.
export function paperPreset(paperWidthMm) {
  return PAPER_PRESETS[Number(paperWidthMm)] || PAPER_PRESETS[80]
}
