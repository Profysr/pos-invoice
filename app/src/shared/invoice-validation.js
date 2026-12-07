// Field rules shared by the receipt form and the bulk importer.
//
// One rule set, one set of messages: the Mantine form (src/renderer) and the bulk importer both call these validators, so a value that is accepted in one place is accepted in the other.
import { CARD_PAYMENT_TYPES, parseMoneyToMinorUnits } from './invoice.js'
import { SHIPPING_SERVICES } from './shipping-services.js'
import { US_STATE_CODES } from './us-states.js'

const TRACKING_PATTERN = /^[A-Za-z0-9]+$/
const ZIP_PATTERN = /^\d{5}(-\d{4})?$/
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const TIME_PATTERN = /^([01]?\d|2[0-3]):[0-5]\d$/
const WEIGHT_PATTERN = /^\d+(\.\d{1,2})?$/

// Field labels, used in error messages and in the "fix these fields" summary.
export const RECEIPT_FIELD_LABELS = {
  date: 'Date',
  time: 'Time',
  trackingNumber: 'Tracking number',
  price: 'Price',
  service: 'Service',
  senderStreet: 'Sender street',
  senderCity: 'Sender city',
  senderState: 'Sender state',
  senderZip: 'Sender ZIP',
  destCity: 'Destination city',
  destState: 'Destination state',
  destZip: 'Destination ZIP',
  weightLb: 'Weight (lb)',
  weightOz: 'Weight (oz)',
  expectedDeliveryDate: 'Expected delivery',
  acceptanceDate: 'Acceptance date',
  paymentMethod: 'Payment type',
  cardName: 'Card name',
  accountMasked: 'Account number',
  approval: 'Approval code',
  transaction: 'Transaction number',
  aid: 'AID',
  applicationLabel: 'Application label',
  cardType: 'Card type',
  ufn: 'UFN',
  receiptNumber: 'Receipt number',
  clerk: 'Clerk'
}

function text(value) {
  return String(value ?? '').trim()
}

function required(value, label) {
  return text(value) ? null : `${label} is required`
}

// "2026-02-30" matches the pattern but is not a real date.
function isRealDate(value) {
  const match = DATE_PATTERN.exec(text(value))
  if (!match) return false
  const [year, month, day] = match.slice(1).map(Number)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

function priceError(value) {
  try {
    parseMoneyToMinorUnits(value, 'Price')
    return null
  } catch {
    return 'Price must be a non-negative amount with up to two decimals'
  }
}

function stateError(value, label) {
  return US_STATE_CODES.includes(text(value).toUpperCase())
    ? null
    : `${label} must be a 2-letter US state code`
}

function zipError(value, label) {
  return ZIP_PATTERN.test(text(value))
    ? null
    : `${label} must be 5 digits (12345) or 5+4 digits (12345-1234)`
}

function weightLbError(value) {
  if (!text(value)) return null
  return WEIGHT_PATTERN.test(text(value)) ? null : 'Weight (lb) must be a number'
}

function weightOzError(value) {
  const ounces = text(value)
  if (!ounces) return null
  if (!WEIGHT_PATTERN.test(ounces)) return 'Weight (oz) must be a number'
  if (Number(ounces) >= 16) return 'Weight (oz) must be less than 16'
  return null
}

// Every validator returns an error message, or null when the value is valid.
//
// Payment and receipt details are only required when their section toggle is
// on (includePayment / includeReceipt). The toggles default to on for the
// purchase receipt and are locked off for the scan receipt, so scan receipts
// never hit these required checks. Bulk-import rows never set the toggles, so
// they keep the previous optional behavior.
export const RECEIPT_VALIDATORS = {
  date: (value) =>
    required(value, 'Date') ??
    (isRealDate(value) ? null : 'Date must be written as yyyy-mm-dd (e.g. 2026-08-10)'),
  time: (value) =>
    required(value, 'Time') ??
    (TIME_PATTERN.test(text(value)) ? null : 'Time must be written as h:mm (e.g. 14:30)'),
  trackingNumber: (value) =>
    required(value, 'Tracking number') ??
    (TRACKING_PATTERN.test(text(value))
      ? null
      : 'Tracking number may only contain letters and digits'),
  price: (value) => required(value, 'Price') ?? priceError(value),
  service: (value) =>
    required(value, 'Service') ??
    (SHIPPING_SERVICES.includes(text(value))
      ? null
      : `Service must be one of: ${SHIPPING_SERVICES.join(', ')}`),
  senderStreet: (value) => required(value, 'Sender street'),
  senderCity: (value) => required(value, 'Sender city'),
  senderState: (value) => required(value, 'Sender state') ?? stateError(value, 'Sender state'),
  senderZip: (value) => required(value, 'Sender ZIP') ?? zipError(value, 'Sender ZIP'),
  destCity: (value) => required(value, 'Destination city'),
  destState: (value) =>
    required(value, 'Destination state') ?? stateError(value, 'Destination state'),
  destZip: (value) => required(value, 'Destination ZIP') ?? zipError(value, 'Destination ZIP'),
  weightLb: (value) => weightLbError(value),
  weightOz: (value) => weightOzError(value),
  expectedDeliveryDate: (value) =>
    text(value) === '' ? null : isRealDate(value) ? null : 'Expected delivery must be yyyy-mm-dd',
  acceptanceDate: (value) =>
    text(value) === '' ? null : isRealDate(value) ? null : 'Acceptance date must be yyyy-mm-dd',
  paymentMethod: (value, values) => {
    if (!values?.includePayment) return null
    const method = text(value)
    if (!method) return 'Payment type is required'
    return CARD_PAYMENT_TYPES.some((type) => type.toLowerCase() === method.toLowerCase())
      ? null
      : `Payment type must be one of: ${CARD_PAYMENT_TYPES.join(', ')}`
  },
  cardName: (value, values) =>
    !values?.includePayment ? null : required(value, 'Card name'),
  accountMasked: (value, values) =>
    !values?.includePayment ? null : required(value, 'Account number'),
  approval: (value, values) =>
    !values?.includePayment ? null : required(value, 'Approval code'),
  transaction: (value, values) =>
    !values?.includePayment ? null : required(value, 'Transaction number'),
  aid: (value, values) =>
    !values?.includePayment ? null : required(value, 'AID'),
  applicationLabel: (value, values) =>
    !values?.includePayment ? null : required(value, 'Application label'),
  cardType: (value, values) =>
    !values?.includePayment ? null : required(value, 'Card type'),
  ufn: (value, values) =>
    !values?.includeReceipt ? null : required(value, 'UFN'),
  receiptNumber: (value, values) =>
    !values?.includeReceipt ? null : required(value, 'Receipt number'),
  clerk: (value, values) =>
    !values?.includeReceipt ? null : required(value, 'Clerk')
}

// Validate a whole receipt-shaped object (form values or an imported row).
// Returns { field: errorMessage } for the fields that failed.
export function validateReceiptValues(values) {
  const errors = {}
  for (const [field, validator] of Object.entries(RECEIPT_VALIDATORS)) {
    const error = validator(values?.[field], values)
    if (error) errors[field] = error
  }
  return errors
}
