import { useState } from 'react'
import { buildReceiptDocument, buildReceiptPreviewHtml } from '../../../shared/receipt.js'
import { PRINT_CONFIG } from '../../../shared/paper.js'

/** CSS px per dot at the preview's 96 dpi baseline (retail-print-kit uses 8px cells). */
const CELL_PX = 8

/**
 * ReceiptPreview — renders the canonical receipt document (the same operations
 * used for ESC/POS printing) as on-screen HTML inside an isolated iframe.
 *
 * The iframe keeps the library's preview CSS out of the app and makes the
 * preview truly independent of the app's styles. It is not a second layout
 * implementation: every line, alignment, bold run and logo raster comes from
 * `buildReceiptDocument`.
 *
 * Props:
 * - receiptData: template-ready data from makeReceiptData()
 * - printer: { paperWidthMm, characterWidth, ... }
 * - templateId: receipt template from the registry; defaults to the app's
 *   default template
 * - error: preview error message; shown instead of a receipt
 */
function ReceiptPreview({
  receiptData = {},
  printer = {},
  templateId,
  error = ''
}) {
  // Measured content height in px; 0 until the frame's first load.
  const [frameHeight, setFrameHeight] = useState(0)
  const paperWidthMm = Number(printer?.paperWidthMm) || PRINT_CONFIG.paperWidthMm

  let previewHtml = ''
  let maxCols = PRINT_CONFIG.characterWidth
  if (!error) {
    try {
      const { ops, profile } = buildReceiptDocument({ receiptData, printer, templateId })
      previewHtml = buildReceiptPreviewHtml({ ops, profile })
      // Paper must be wide enough for the largest font configuration (Font B has 64 cols on 80 mm).
      maxCols = Math.max(profile.columns.a, profile.columns.b)
    } catch (renderError) {
      error = renderError instanceof Error ? renderError.message : String(renderError)
      previewHtml = ''
    }
  }

  if (error) {
    return (
      <div className="receipt-preview-area" data-paper-width={paperWidthMm}>
        <div className="receipt-error" role="alert">
          Receipt preview unavailable: {error}
        </div>
      </div>
    )
  }

  const paperPx = Math.round(maxCols * CELL_PX)
  // First-paint placeholder: onLoad replaces it with the measured receipt height, so the frame never pops in at the default 150px.
  const iframeHeightPx = Math.max(500, Math.round(paperPx * 2.5))

  return (
    <div className="receipt-preview-area" data-paper-width={paperWidthMm}>
      <iframe
        className="receipt-preview-frame"
        title="Receipt preview"
        srcDoc={previewHtml}
        sandbox="allow-same-origin"
        onLoad={(event) => {
          const height = event.currentTarget.contentDocument?.documentElement?.scrollHeight
          if (height) setFrameHeight(height)
        }}
        style={{
          display: 'block',
          border: 'none',
          width: '100%',
          height: frameHeight || iframeHeightPx,
          // Match the inner canvas so the frame never flashes white on reload.
          background: '#777',
          // Display-only: wheel events fall through to the outer container, which stays the preview's single scrollbar.
          pointerEvents: 'none'
        }}
      />
    </div>
  )
}

export default ReceiptPreview
