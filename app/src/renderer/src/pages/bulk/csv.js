const BOM = /\uFEFF/

const LINE_BREAK = /\r\n|\r|\n/

const QUOTED_FIELD = /^"((?:[^"]|"")*)"$/

// RFC-4180 style CSV parser. Supports:
//   - UTF-8 BOM stripping
//   - CRLF / LF / CR line endings
//   - Quoted fields containing commas, line breaks, and escaped double-quotes ("")
//   - Trailing empty line ignored
export function parseCsv(text) {
  if (typeof text !== 'string') return { headers: [], rows: [] }

  const cleaned = String(text).replace(BOM, '')
  const rawLines = cleaned.split(LINE_BREAK)

  // Drop trailing empty line(s) produced by a final newline.
  while (rawLines.length > 0 && rawLines[rawLines.length - 1].trim() === '') {
    rawLines.pop()
  }

  if (rawLines.length === 0) return { headers: [], rows: [] }

  const headers = splitCsvLine(rawLines[0]).map((h) => h.trim())
  const rows = []

  for (let i = 1; i < rawLines.length; i++) {
    const line = rawLines[i]
    if (line.trim() === '') continue

    const values = splitCsvLine(line)
    const row = {}
    headers.forEach((header, index) => {
      row[header] = values[index] ?? ''
    })
    rows.push(row)
  }

  return { headers, rows }
}

// Split a single CSV line respecting quoted fields.
function splitCsvLine(line) {
  const fields = []
  let current = ''
  let inQuotes = false
  let i = 0

  while (i < line.length) {
    const char = line[i]

    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"'
          i += 2
          continue
        }
        inQuotes = false
        i++
        continue
      }
      current += char
      i++
      continue
    }

    if (char === '"') {
      inQuotes = true
      i++
      continue
    }

    if (char === ',') {
      fields.push(current)
      current = ''
      i++
      continue
    }

    current += char
    i++
  }

  fields.push(current)
  return fields
}

export function unquote(value) {
  if (typeof value !== 'string') return value
  const match = QUOTED_FIELD.exec(value)
  if (!match) return value
  return match[1].replace(/""/g, '"')
}
