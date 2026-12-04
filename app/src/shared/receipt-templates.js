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
 * Look up a template by id.
 *
 * An empty id means "nothing chosen yet" and resolves to the default. An
 * unknown id is an error: a receipt that points at a removed template must
 * not silently print in a different layout.
 */
export function getReceiptTemplate(id) {
  if (!id) {
    return RECEIPT_TEMPLATES.find((entry) => entry.id === DEFAULT_RECEIPT_TEMPLATE_ID)
  }
  const entry = RECEIPT_TEMPLATES.find((candidate) => candidate.id === id)
  if (!entry) {
    throw new Error(`Receipt template "${id}" is not available. Choose a template in Settings.`)
  }
  return entry
}

/**
 * The display name of a template id. Never throws: the History table has to render rows whose template was removed from the registry.
 */
export function getReceiptTemplateName(id) {
  return RECEIPT_TEMPLATES.find((entry) => entry.id === id)?.name ?? id ?? ''
}
