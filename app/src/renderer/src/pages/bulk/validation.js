// Validation for bulk imports (XLSX). Shared by the importer, the row editor
// and the sample generator.
//
// A row is normalized first (defaults, state names, weight split), then
// checked with the same rules the invoice form uses
// (src/shared/invoice-validation.js). Normalized rows use the invoice form's
// field names, so they map 1:1 onto the database columns.
import { REQUIRED_FIELDS, columnKeyFor } from '../../../../shared/bulk-template.js'
import { normalizeStateCode } from '../../../../shared/us-states.js'
import {
  DEFAULT_CARD_PAYMENT_TYPE,
  normalizePaymentMethod,
  toUpperCardText
} from '../../../../shared/invoice.js'
import { RECEIPT_VALIDATORS } from '../../../../shared/invoice-validation.js'

export { REQUIRED_FIELDS }

const MAX_ROWS_PER_BATCH = 200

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

  // Card brand labels are printed in uppercase.
  entry.applicationLabel = toUpperCardText(entry.applicationLabel)
  entry.cardType = toUpperCardText(entry.cardType)
  const paymentMethod = String(entry.paymentMethod ?? '').trim()
  // An unknown type is kept as it is so the shared rule can report it.
  entry.paymentMethod = paymentMethod
    ? normalizePaymentMethod(paymentMethod) || paymentMethod
    : DEFAULT_CARD_PAYMENT_TYPE

  // The weight column holds both units ("14 lb 6 oz"); the form edits them
  // separately, so both are kept on the entry.
  const weight = parseWeight(entry.weight)
  entry.weightLb = weight?.weightLb ?? ''
  entry.weightOz = weight?.weightOz ?? ''
  if (weight) entry.weight = formatWeight(weight.weightLb, weight.weightOz)

  return entry
}

// Validate the whole import. Returns { valid, errors, warnings, rows, truncated }
// where rows carries validation state per row: { rowNumber, entry, errors, isValid }.
export function validateImport({ headers, rows, maxRows = MAX_ROWS_PER_BATCH }) {
  // Normalize headers to internal field keys so display names from the sheet
  // match the internal names used by REQUIRED_FIELDS and validation rules.
  const normalizedHeaders = (headers ?? []).map((header) => columnKeyFor(header))
  const missing = REQUIRED_FIELDS.filter((field) => !normalizedHeaders.includes(field))
  if (missing.length > 0) {
    return {
      valid: false,
      errors: [`Missing required columns: ${missing.join(', ')}`],
      warnings: [],
      headers: normalizedHeaders,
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

  const results = []

  limitedRows.forEach((rawRow, index) => {
    const rowNumber = index + 2 // header is row 1
    const row = normalizeEntry(rawRow)
    const errors = []

    // The form and the sheet share one rule set, so both accept and reject
    // exactly the same values.
    for (const [field, validator] of Object.entries(RECEIPT_VALIDATORS)) {
      const error = validator(row[field], row)
      if (error) errors.push(error)
    }

    if (row.weight && !parseWeight(row.weight)) {
      errors.push('Weight must look like "14 lb 6 oz"')
    }

    results.push({
      rowNumber,
      entry: row,
      errors,
      isValid: errors.length === 0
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
