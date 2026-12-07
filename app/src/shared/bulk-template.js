// Column spec for the bulk-print import file.
//
// Single source of truth for: the generated .xlsx template, the importer's
// column checks, and the bulk preview table. The app and the spreadsheet can
// therefore never drift apart.
//
// The .xlsx template follows the receipt template selected in Settings: a
// column marked with `templates` only appears on the sheets of those templates.
//
// Column names match the invoice form field names, so a row maps 1:1 onto the
// database columns (destination_city / destination_state / destination_zip ...).
// The reference number is NOT a column: the app generates it when a row has
// none (INV-2026-0001).
import { SHIPPING_SERVICES } from './shipping-services.js'
import { US_STATE_CODES } from './us-states.js'
import { CARD_PAYMENT_TYPES } from './invoice.js'
import { DEFAULT_RECEIPT_TEMPLATE_ID, isReceiptTemplateId } from './receipt-templates.js'

const stateList = `"${US_STATE_CODES.join(',')}"`
const serviceList = `"${SHIPPING_SERVICES.join(',')}"`
const paymentTypeList = `"${CARD_PAYMENT_TYPES.join(',')}"`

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
    note: 'USPS tracking number. Letters and digits only — the cell is formatted as text so long numbers keep every digit.',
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
    note: 'Sender ZIP — 5 digits (12345) or 5+4 (12345-1234). Formatted as text so leading zeros survive.',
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
    note: 'Destination ZIP — 5 digits (12345) or 5+4 (12345-1234). Formatted as text so leading zeros survive.',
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
    templates: ['label-purchase-receipt'],
    note: 'Expected delivery date (optional, yyyy-mm-dd). Only printed by the Label Purchase receipt.',
    example: () => {
      const date = new Date()
      date.setDate(date.getDate() + 5)
      return date
    }
  },
  {
    // Placed with the other date columns. The importer matches columns by
    // header name, so spreadsheets saved with an older column order still
    // import.
    header: 'acceptanceDate',
    width: 18,
    numFmt: 'yyyy-mm-dd',
    required: false,
    templates: ['label-scan-receipt'],
    note: 'Acceptance date (optional, yyyy-mm-dd). Only printed by the Label Scan receipt.',
    example: () => {
      const date = new Date()
      date.setDate(date.getDate() + 5)
      return date
    }
  },
  // Payment and receipt details, printed by the Label Purchase receipt only.
  // Appended (never inserted) so spreadsheets saved with older column orders
  // keep working: every existing column keeps its position.
  {
    header: 'cardName',
    width: 18,
    required: false,
    templates: ['label-purchase-receipt'],
    note: 'Card holder name (optional).',
    example: () => 'MasterCard'
  },
  {
    header: 'accountMasked',
    width: 20,
    text: true,
    required: false,
    templates: ['label-purchase-receipt'],
    note: 'Account Number (optional).',
    example: () => 'XXXXXXXXXXXX2786'
  },
  {
    header: 'approval',
    width: 12,
    text: true,
    required: false,
    templates: ['label-purchase-receipt'],
    note: 'Card approval code (optional).',
    example: () => '89905P'
  },
  {
    header: 'transaction',
    width: 12,
    text: true,
    required: false,
    templates: ['label-purchase-receipt'],
    note: 'Card transaction number (optional).',
    example: () => '614'
  },
  {
    header: 'aid',
    width: 20,
    text: true,
    required: false,
    templates: ['label-purchase-receipt'],
    note: 'Card AID (optional).',
    example: () => 'A0000000041010'
  },
  {
    header: 'applicationLabel',
    width: 18,
    required: false,
    templates: ['label-purchase-receipt'],
    note: 'Card application label (optional).',
    example: () => 'MASTERCARD'
  },
  {
    header: 'cardType',
    width: 18,
    required: false,
    templates: ['label-purchase-receipt'],
    note: 'Card type (optional).',
    example: () => 'MASTERCARD'
  },
  {
    header: 'ufn',
    width: 14,
    text: true,
    required: false,
    templates: ['label-purchase-receipt'],
    note: 'Receipt UFN (optional).',
    example: () => '055445-0660'
  },
  {
    header: 'receiptNumber',
    width: 26,
    text: true,
    required: false,
    templates: ['label-purchase-receipt'],
    note: 'Receipt number (optional).',
    example: () => '840-59560144-1-8467728-2'
  },
  {
    header: 'clerk',
    width: 10,
    text: true,
    required: false,
    templates: ['label-purchase-receipt'],
    note: 'Clerk number (optional).',
    example: () => '09'
  },
  // Appended (never inserted) like the columns above: spreadsheets saved with an older column order keep every existing value in place.
  {
    header: 'paymentMethod',
    width: 16,
    required: false,
    templates: ['label-purchase-receipt'],
    note: 'Card payment type (optional) — Credit or Debit. Leave empty for Credit.',
    example: () => 'Credit',
    validation: {
      type: 'list',
      allowBlank: true,
      formulae: [paymentTypeList],
      showErrorMessage: true,
      errorTitle: 'Unknown payment type',
      error: `Pick one of: ${CARD_PAYMENT_TYPES.join(', ')}`
    }
  }
]

export const BULK_TEMPLATE_HEADERS = BULK_TEMPLATE_COLUMNS.map((column) => column.header)

export const REQUIRED_FIELDS = BULK_TEMPLATE_COLUMNS.filter((c) => c.required).map((c) => c.header)

/**
 * The receipt template a sheet belongs to. An empty or unknown id falls back to
 * the default template, the same way a receipt pointing at a removed template
 * falls back instead of failing.
 */
export function bulkTemplateId(templateId) {
  return isReceiptTemplateId(templateId) ? templateId : DEFAULT_RECEIPT_TEMPLATE_ID
}

/**
 * The columns of the sheet for one receipt template.
 *
 * A sheet carries only what its template prints: the Label Scan receipt prints
 * the acceptance date and no payment or receipt details, the Label Purchase
 * receipt prints the expected delivery date, the payment details and the
 * receipt details.
 */
export function bulkColumnsForTemplate(templateId) {
  const id = bulkTemplateId(templateId)
  return BULK_TEMPLATE_COLUMNS.filter(
    (column) => !column.templates || column.templates.includes(id)
  )
}

/**
 * Compare a sheet's header row with the columns the selected receipt template
 * prints.
 *
 * A column the sheet has but the template does not print is dead on that sheet,
 * and a column the template prints but the sheet has no such column is filled
 * with nothing. Either means the sheet was built for another template.
 *
 * Headers outside the spec are ignored: the importer drops them anyway.
 *
 * @param {string[]} headers - header row as read from the sheet
 * @param {string} templateId - receipt template the sheet will be printed with
 * @returns {{ unexpectedOnly: string[], missingOnly: string[] }}
 */
export function compareSheetColumns(headers, templateId) {
  const onSheet = new Set(
    (headers ?? []).filter((header) => BULK_TEMPLATE_HEADERS.includes(header))
  )
  const printed = new Set(bulkColumnsForTemplate(templateId).map((column) => column.header))
  // Walked in sheet order so the reported columns keep the order they have in
  // the template, not the order they happen to appear in the file.
  return {
    unexpectedOnly: BULK_TEMPLATE_HEADERS.filter(
      (header) => onSheet.has(header) && !printed.has(header)
    ),
    missingOnly: BULK_TEMPLATE_HEADERS.filter(
      (header) => !onSheet.has(header) && printed.has(header)
    )
  }
}
