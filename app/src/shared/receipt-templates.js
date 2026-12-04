import LABEL_PURCHASE_RECEIPT from '../templates/label-purchase-receipt.json' with { type: 'json' }
import LABEL_SCAN_RECEIPT from '../templates/label-scan-receipt.json' with { type: 'json' }

/**
 * The receipt templates the app can print.
 *
 * Each entry pairs the layout document (app/src/templates/*.json, editable at
 * the retail-print-kit designer and re-imported without touching source code)
 * with the id the app stores in the settings table. The id is what travels
 * through the app; the template is what renders.
 */
export const RECEIPT_TEMPLATES = [
  {
    id: 'label-purchase-receipt',
    name: 'Label Purchase Receipt',
    template: LABEL_PURCHASE_RECEIPT
  },
  {
    id: 'label-scan-receipt',
    name: 'Label Scan Receipt',
    template: LABEL_SCAN_RECEIPT
  }
]

// The receipt layout the app printed before templates became selectable.
export const DEFAULT_RECEIPT_TEMPLATE_ID = 'label-purchase-receipt'

// Key of the settings row that holds the selected template.
export const RECEIPT_TEMPLATE_SETTING_KEY = 'receiptTemplateId'

export function isReceiptTemplateId(id) {
  return RECEIPT_TEMPLATES.some((entry) => entry.id === id)
}

/**
 * Look up a template by id. An unknown or missing id falls back to the
 * default, so a stale setting can never stop a receipt from printing.
 */
export function getReceiptTemplate(id) {
  return (
    RECEIPT_TEMPLATES.find((entry) => entry.id === id) ??
    RECEIPT_TEMPLATES.find((entry) => entry.id === DEFAULT_RECEIPT_TEMPLATE_ID)
  )
}
