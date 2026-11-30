// Column spec for the bulk-print import file.
//
// Single source of truth for: the generated .xlsx template, the .csv template,
// the importer's column checks, and the bulk preview table. The app and the
// spreadsheet can therefore never drift apart.
//
// Column names match the invoice form field names, so a row maps 1:1 onto the
// database columns (destination_city / destination_state / destination_zip ...).
// The reference number is NOT a column: the app generates it when a row has
// none (INV-2026-0001).
import { SHIPPING_SERVICES } from './shipping-services.js'
import { US_STATE_CODES } from './us-states.js'

const stateList = `"${US_STATE_CODES.join(',')}"`
const serviceList = `"${SHIPPING_SERVICES.join(',')}"`

export const BULK_TEMPLATE_COLUMNS = [
  {
    header: 'date',
    width: 12,
    numFmt: 'yyyy-mm-dd',
    required: true,
    note: 'Receipt date (yyyy-mm-dd). Leave empty to use today.',
    example: () => new Date()
  },
  {
    header: 'time',
    width: 10,
    numFmt: 'h:mm',
    required: true,
    note: 'Receipt time (h:mm). Leave empty to use the current time.',
    example: () => new Date()
  },
  {
    header: 'trackingNumber',
    width: 24,
    text: true,
    required: true,
    note: 'USPS tracking number. Digits only — the cell is formatted as text so long numbers keep every digit.',
    example: () => '9201990367007536409945'
  },
  {
    header: 'price',
    width: 10,
    numFmt: '0.00',
    required: true,
    note: 'Price in dollars (up to two decimals).',
    example: () => 65.22,
    validation: {
      type: 'decimal',
      operator: 'greaterThanOrEqual',
      formulae: [0],
      allowBlank: false,
      showErrorMessage: true,
      errorTitle: 'Invalid price',
      error: 'Enter a non-negative amount, e.g. 65.22'
    }
  },
  {
    header: 'service',
    width: 24,
    required: true,
    note: 'Shipping service — pick one from the dropdown.',
    example: () => 'Prepaid Mail',
    validation: {
      type: 'list',
      allowBlank: false,
      formulae: [serviceList],
      showErrorMessage: true,
      errorTitle: 'Unknown service',
      error: `Pick one of: ${SHIPPING_SERVICES.join(', ')}`
    }
  },
  {
    header: 'senderName',
    width: 18,
    required: true,
    note: 'Sender (store) name — printed at the top of the receipt.',
    example: () => 'DE MOSS'
  },
  {
    header: 'senderStreet',
    width: 22,
    required: true,
    note: 'Sender street address.',
    example: () => '5800 Corporate Dr'
  },
  {
    header: 'senderCity',
    width: 16,
    required: true,
    note: 'Sender city.',
    example: () => 'Houston'
  },
  {
    header: 'senderState',
    width: 12,
    required: true,
    note: 'Sender state — pick the 2-letter code from the dropdown.',
    example: () => 'TX',
    validation: {
      type: 'list',
      allowBlank: false,
      formulae: [stateList],
      showErrorMessage: true,
      errorTitle: 'Unknown state',
      error: 'Pick a 2-letter state code from the dropdown'
    }
  },
  {
    header: 'senderZip',
    width: 12,
    text: true,
    required: true,
    note: 'Sender ZIP — formatted as text so leading zeros survive.',
    example: () => '77036'
  },
  {
    header: 'senderContact',
    width: 18,
    text: true,
    required: false,
    note: 'Sender phone (optional).',
    example: () => '(800)275-8777'
  },
  {
    header: 'destCity',
    width: 16,
    required: true,
    note: 'Destination city.',
    example: () => 'DANBURY'
  },
  {
    header: 'destState',
    width: 12,
    required: true,
    note: 'Destination state — pick the 2-letter code from the dropdown.',
    example: () => 'CT',
    validation: {
      type: 'list',
      allowBlank: false,
      formulae: [stateList],
      showErrorMessage: true,
      errorTitle: 'Unknown state',
      error: 'Pick a 2-letter state code from the dropdown'
    }
  },
  {
    header: 'destZip',
    width: 12,
    text: true,
    required: true,
    note: 'Destination ZIP — formatted as text so leading zeros survive.',
    example: () => '06810'
  },
  {
    header: 'weight',
    width: 14,
    text: true,
    required: false,
    note: 'Package weight (optional) — one value, e.g. "14 lb 6 oz".',
    example: () => '14 lb 6 oz'
  },
  {
    header: 'expectedDeliveryDate',
    width: 18,
    numFmt: 'yyyy-mm-dd',
    required: false,
    note: 'Expected delivery date (optional).',
    example: () => {
      const date = new Date()
      date.setDate(date.getDate() + 5)
      return date
    }
  }
]

export const BULK_TEMPLATE_HEADERS = BULK_TEMPLATE_COLUMNS.map((column) => column.header)

export const REQUIRED_FIELDS = BULK_TEMPLATE_COLUMNS.filter((c) => c.required).map((c) => c.header)

export const OPTIONAL_FIELDS = BULK_TEMPLATE_COLUMNS.filter((c) => !c.required).map(
  (c) => c.header
)

// Older CSV exports shipped weightLb / weightOz and a required invoiceNumber.
// They still import: the extra columns are ignored and invoiceNumber is now
// optional (the app generates one when it is blank).
export const LEGACY_OPTIONAL_FIELDS = ['invoiceNumber', 'weightLb', 'weightOz']
