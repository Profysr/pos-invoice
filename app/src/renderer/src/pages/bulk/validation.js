const REQUIRED_FIELDS = [
  'invoiceNumber',
  'date',
  'time',
  'trackingNumber',
  'price',
  'service',
  'senderName',
  'senderStreet',
  'senderCity',
  'senderState',
  'senderZip',
  'destCity',
  'destState',
  'destZip'
]

const OPTIONAL_FIELDS = ['expectedDeliveryDate', 'weightLb', 'weightOz', 'senderContact']

const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/
const TRACKING_PATTERN = /^[A-Za-z0-9]+$/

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

export { REQUIRED_FIELDS, requiredValue, isValidPrice, isValidTracking }

const MAX_ROWS_PER_BATCH = 100

// Validate the whole import. Returns { valid, errors, rows, truncated } where rows carries
// validation state per CSV row: { rowNumber, entry, errors, isValid, duplicate }.
// Duplicate detection is purely within this CSV (no DB), per user request.
export function validateCsvImport({ headers, rows, maxRows = MAX_ROWS_PER_BATCH }) {
  const missing = REQUIRED_FIELDS.filter((field) => !headers.includes(field))
  if (missing.length > 0) {
    return {
      valid: false,
      errors: [`Missing required columns: ${missing.join(', ')}`],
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

  limitedRows.forEach((row, index) => {
    const rowNumber = index + 2 // header is row 1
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
    rows: results,
    truncated
  }
}

export function csvTemplateHeaders() {
  return REQUIRED_FIELDS.concat(OPTIONAL_FIELDS)
}

export function buildCsvTemplate() {
  return csvTemplateHeaders().join(',') + '\n'
}
