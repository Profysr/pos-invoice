import Papa from 'papaparse'

// Robust CSV parsing via PapaParse. Handles:
//   - UTF-8 BOM
//   - Quoted fields with embedded commas, line breaks, escaped quotes ("")
//   - CRLF / LF / CR line endings
//   - Ragged rows (missing trailing columns)
export function parseCsv(text) {
  if (typeof text !== 'string' || text.trim().length === 0) return { headers: [], rows: [] }

  const result = Papa.parse(text, {
    header: true,
    skipEmptyLines: true,
    trimHeader: true,
    dynamicTyping: false
  })

  if (result.errors && result.errors.length > 0) {
    // PapaParse is lenient; surface parse errors as a clear validation failure.
    throw new Error(result.errors.map((e) => e.message).join('; '))
  }

  const headers = result.meta.fields ?? []
  const rows = (result.data ?? []).map((row) => {
    const normalized = {}
    headers.forEach((header) => {
      normalized[header] = row[header] ?? ''
    })
    return normalized
  })

  return { headers, rows }
}

export function unquote(value) {
  return value
}
