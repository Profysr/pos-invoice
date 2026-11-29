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

// Validate the whole import. Returns { valid, errors, rows } where rows carries
// validation state per CSV row: { rowNumber, entry, errors, isValid, duplicate }.
// Duplicate detection is purely within this CSV (no DB), per user request.
export function validateCsvImport({ headers, rows }) {
  const missing = REQUIRED_FIELDS.filter((field) => !headers.includes(field))
  if (missing.length > 0) {
    return {
      valid: false,
      errors: [`Missing required columns: ${missing.join(', ')}`],
      rows: []
    }
  }

  const seen = new Map() // invoiceNumber -> first rowNumber
  const results = []

  rows.forEach((row, index) => {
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
  return {
    valid: !hasErrors,
    errors: [],
    rows: results
  }
}

export function csvTemplateHeaders() {
  return REQUIRED_FIELDS.concat(OPTIONAL_FIELDS)
}

export function buildCsvTemplate() {
  return csvTemplateHeaders().join(',') + '\n'
}
