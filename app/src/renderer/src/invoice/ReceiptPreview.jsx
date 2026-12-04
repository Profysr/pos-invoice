import { useEffect, useMemo, useRef } from 'react'
import { buildReceiptDocument, buildReceiptPreviewParts } from '../../../shared/receipt.js'
import { PRINT_CONFIG } from '../../../shared/paper.js'

/**
 * ReceiptPreview — renders the canonical receipt document (the same operations
 * used for ESC/POS printing) as on-screen HTML inside a shadow root.
 *
 * The shadow root keeps the library's preview CSS out of the app, like the
 * iframe did, but without loading a document: the receipt is swapped in place
 * when the data changes. It is not a second layout implementation: every line,
 * alignment, bold run and logo raster comes from `buildReceiptDocument`.
 *
 * Props:
 * - receiptData: template-ready data from makeReceiptData()
 * - printer: { paperWidthMm, characterWidth, ... }
 * - templateId: receipt template from the registry; defaults to the app's
 *   default template
 * - error: preview error message; shown instead of a receipt
 */
function ReceiptPreview({ receiptData = {}, printer = {}, templateId, error = '' }) {
  const hostRef = useRef(null)
  const paperWidthMm = Number(printer?.paperWidthMm) || PRINT_CONFIG.paperWidthMm

  // The receipt document is built once per data change: typing in the form
  // does not rebuild it, it only changes when a field is left.
  const built = useMemo(() => {
    if (error) return { style: '', body: '', error }
    try {
      const { ops, profile } = buildReceiptDocument({ receiptData, printer, templateId })
      return { ...buildReceiptPreviewParts({ ops, profile }), error: '' }
    } catch (renderError) {
      return {
        style: '',
        body: '',
        error: renderError instanceof Error ? renderError.message : String(renderError)
      }
    }
  }, [receiptData, printer, templateId, error])

  useEffect(() => {
    const host = hostRef.current
    if (!host || built.error) return
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
    root.innerHTML = `<style>${built.style}</style><div class="receipt-preview-surface">${built.body}</div>`
  }, [built.style, built.body, built.error])

  if (built.error) {
    return (
      <div className="receipt-preview-area" data-paper-width={paperWidthMm}>
        <div className="receipt-error" role="alert">
          Receipt preview unavailable: {built.error}
        </div>
      </div>
    )
  }

  return (
    <div className="receipt-preview-area" data-paper-width={paperWidthMm}>
      <div className="receipt-preview-host" ref={hostRef} />
    </div>
  )
}

export default ReceiptPreview
