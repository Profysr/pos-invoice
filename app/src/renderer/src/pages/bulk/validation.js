// Validation for bulk imports (CSV and XLSX share this code path).
//
// A row is normalized first (defaults, state names, weight split), then
// checked. Normalized rows use the invoice form's field names, so they map
// 1:1 onto the database columns.
import {
  BULK_TEMPLATE_HEADERS,
  LEGACY_OPTIONAL_FIELDS,
  OPTIONAL_FIELDS,
  REQUIRED_FIELDS
} from '../../../../shared/bulk-template.js'
import { US_STATE_CODES, normalizeStateCode } from '../../../../shared/us-states.js'

export { REQUIRED_FIELDS, OPTIONAL_FIELDS, LEGACY_OPTIONAL_FIELDS }

const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/
const TRACKING_PATTERN = /^[A-Za-z0-9]+$/
const ZIP_PATTERN = /^\d{5}(-\d{4})?$/
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const TIME_PATTERN = /^([01]?\d|2[0-3]):[0-5]\d$/

const MAX_ROWS_PER_BATCH = 100

function requiredValue(value) {
  return String(value ?? '').trim().length > 0
}

function isValidPrice(value) {
  const text = String(value ?? '').trim()
  if (!text) return false
  return PRICE_PATTERN.test(text)
}

function isValidTracking(value) {
  const text = String(value ?? '').trim()
  if (!text) return false
  return TRACKING_PATTERN.test(text)
}

function pad(part) {
  return String(part).padStart(2, '0')
}

function today() {
  const date = new Date()
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function currentTime() {
  const date = new Date()
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

// "14 lb 6 oz" -> { weightLb: '14', weightOz: '6' }. Also accepts "14 lb",
// "6 oz" and a bare number (pounds). Returns null when the text is not a weight.
export function parseWeight(value) {
  const text = String(value ?? '').trim()
  if (!text) return { weightLb: '', weightOz: '' }

  const parts = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(lbs?|pounds?|oz|ounces?)?/gi)]
  if (!parts.length) return null

  // Reject anything the pattern did not account for (e.g. "14 kg").
  const covered = parts
    .map((part) => part[0])
    .join(' ')
    .replace(/\s+/g, '')
  if (covered !== text.replace(/\s+/g, '')) return null

  let weightLb = ''
  let weightOz = ''
  for (const part of parts) {
    const unit = (part[2] || '').toLowerCase()
    if (unit.startsWith('o')) weightOz = part[1]
    else weightLb = part[1]
  }
  return { weightLb, weightOz }
}

// "14 lb 6 oz" — the format stored in the database.
export function formatWeight(weightLb, weightOz) {
  return [weightLb && `${weightLb} lb`, weightOz && `${weightOz} oz`].filter(Boolean).join(' ')
}

// Apply defaults and normalize a raw imported row into the app's row shape.
export function normalizeEntry(raw) {
  const entry = {}
  Object.keys(raw ?? {}).forEach((key) => {
    entry[key] = String(raw[key] ?? '').trim()
  })

  if (!entry.date) entry.date = today()
  if (!entry.time) entry.time = currentTime()

  if (entry.senderState) entry.senderState = normalizeStateCode(entry.senderState)
  if (entry.destState) entry.destState = normalizeStateCode(entry.destState)

  // Older files carry weightLb / weightOz instead of a single weight column.
  const weightSource = entry.weight || formatWeight(entry.weightLb, entry.weightOz)
  const weight = parseWeight(weightSource)
  entry.weightLb = weight?.weightLb ?? ''
  entry.weightOz = weight?.weightOz ?? ''
  entry.weight = weight ? formatWeight(weight.weightLb, weight.weightOz) : weightSource

  return entry
}

// Validate the whole import. Returns { valid, errors, warnings, rows, truncated }
// where rows carries validation state per row: { rowNumber, entry, errors, isValid, duplicate }.
// Duplicate detection is purely within this file (no DB), per user request.
export function validateCsvImport({ headers, rows, maxRows = MAX_ROWS_PER_BATCH }) {
  const missing = REQUIRED_FIELDS.filter((field) => !headers.includes(field))
  if (missing.length > 0) {
    return {
      valid: false,
      errors: [`Missing required columns: ${missing.join(', ')}`],
      warnings: [],
      headers,
      rows: [],
      truncated: false
    }
  }

  // Enforce a per-batch row cap so very large files don't block the UI.
  let truncated = false
  let limitedRows = rows
  if (rows.length > maxRows) {
    truncated = true
    limitedRows = rows.slice(0, maxRows)
  }

  const seen = new Map() // invoiceNumber -> first rowNumber
  const results = []

  limitedRows.forEach((rawRow, index) => {
    const rowNumber = index + 2 // header is row 1
    const row = normalizeEntry(rawRow)
    const errors = []

    REQUIRED_FIELDS.forEach((field) => {
      if (!requiredValue(row[field])) {
        errors.push(`${field} is required`)
      }
    })

    if (!isValidPrice(row.price)) {
      errors.push('Price must be a non-negative amount with up to two decimals')
    }

    if (!isValidTracking(row.trackingNumber)) {
      errors.push('Tracking number may only contain letters and digits')
    }

    if (!DATE_PATTERN.test(row.date)) {
      errors.push('Date must be written as yyyy-mm-dd')
    }

    if (!TIME_PATTERN.test(row.time)) {
      errors.push('Time must be written as h:mm (e.g. 14:30)')
    }

    if (row.senderState && !US_STATE_CODES.includes(row.senderState)) {
      errors.push('Sender state must be a 2-letter US state code')
    }

    if (row.destState && !US_STATE_CODES.includes(row.destState)) {
      errors.push('Destination state must be a 2-letter US state code')
    }

    if (row.senderZip && !ZIP_PATTERN.test(row.senderZip)) {
      errors.push('Sender ZIP must be 5 digits (e.g. 77036)')
    }

    if (row.destZip && !ZIP_PATTERN.test(row.destZip)) {
      errors.push('Destination ZIP must be 5 digits (e.g. 06810)')
    }

    if (row.weight && !parseWeight(row.weight)) {
      errors.push('Weight must look like "14 lb 6 oz"')
    }

    const invoiceNumber = String(row.invoiceNumber ?? '').trim()
    let duplicate = false
    if (invoiceNumber) {
      if (seen.has(invoiceNumber)) {
        duplicate = true
        errors.push(
          `Duplicate invoice number "${invoiceNumber}" (first seen at row ${seen.get(invoiceNumber)})`
        )
      } else {
        seen.set(invoiceNumber, rowNumber)
      }
    }

    results.push({
      rowNumber,
      entry: row,
      errors,
      isValid: errors.length === 0,
      duplicate
    })
  })

  const hasErrors = results.some((r) => !r.isValid)
  const warnings = []
  if (truncated) {
    warnings.push(
      `File has ${rows.length} entries; only the first ${maxRows} are kept for this batch.`
    )
  }

  return {
    valid: !hasErrors,
    errors: [],
    warnings,
    headers,
    rows: results,
    truncated
  }
}

// The CSV template mirrors the spreadsheet exactly: same columns, same order,
// same validation. Only the file format differs.
export function buildCsvTemplate() {
  return BULK_TEMPLATE_HEADERS.join(',') + '\n'
}
