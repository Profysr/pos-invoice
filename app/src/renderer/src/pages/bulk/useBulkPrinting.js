import { useCallback, useRef, useState } from 'react'
import { validateImport, formatWeight, REQUIRED_FIELDS } from './validation.js'
import { compareSheetColumns } from '../../../../shared/bulk-template.js'
import { formatSenderContact } from '../../../../shared/invoice.js'
import { getReceiptTemplateName } from '../../../../shared/receipt-templates.js'
import { isPrintableProfile } from '../../../../shared/paper.js'
import { runBatchPrint, buildInvoicePayload } from './runBatch.js'

// A sheet built for another receipt template prints only part of its columns.
// Reported as a warning rather than an error: the import still works, the
// user just needs to know which columns will not reach the receipt.
function templateMismatchWarning(headers, templateId) {
  const { unexpectedOnly, missingOnly } = compareSheetColumns(headers, templateId)
  if (!unexpectedOnly.length && !missingOnly.length) return ''
  const parts = []
  if (unexpectedOnly.length) {
    parts.push(`On the sheet, will not print: ${unexpectedOnly.join(', ')}`)
  }
  if (missingOnly.length) {
    parts.push(`Not on the sheet, will print: ${missingOnly.join(', ')}`)
  }
  return `This sheet does not match the receipt template selected in Settings (${getReceiptTemplateName(
    templateId
  )}). ${parts.join('; ')}.`
}

// Two grouped state objects:
// file: selection, parsing, validation, per-row selection
// print: printing lifecycle (status, current/total, succeeded/failed)
export function useBulkPrinting(api, receiptTemplateId) {
  // --- File / validation state ---
  const [selectedFile, setSelectedFile] = useState(null)
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState({ headers: [], rows: [] })
  const [validation, setValidation] = useState(null) // null | { valid, errors, rows: [...] }
  const [selectedRowNumbers, setSelectedRowNumbers] = useState(new Set())

  // --- Edit state: row being edited via the invoice form modal ---
  const [editingRowNumber, setEditingRowNumber] = useState(null)

  // True while the file is read and validated: the table is not ready yet.
  const [processing, setProcessing] = useState(false)

  // --- Printing lifecycle state ---
  const [status, setStatus] = useState('idle') // idle | printing | completed | failed | partially_failed
  // True between asking the runner to stop and the run actually finishing.
  const [cancelling, setCancelling] = useState(false)
  const [currentReceipt, setCurrentReceipt] = useState(0)
  const [totalReceipts, setTotalReceipts] = useState(0)
  const [succeededCount, setSucceededCount] = useState(0)
  const [failedCount, setFailedCount] = useState(0)
  const [batchId, setBatchId] = useState(null)
  const [batchNumber, setBatchNumber] = useState('')
  const cancelledRef = useRef(false)

  // Per-row print queue: { rowNumber, entry, status: 'pending'|'printing'|'succeeded'|'failed', error, invoiceId }
  const [printQueue, setPrintQueue] = useState([])
  const [currentPrintingIndex, setCurrentPrintingIndex] = useState(-1)
  const [printResults, setPrintResults] = useState([]) // final per-entry outcomes after completion

  const validRows = validation ? validation.rows.filter((r) => r.isValid) : []
  const selectedValidRows = validRows.filter((r) => selectedRowNumbers.has(r.rowNumber))
  const canPrint = selectedValidRows.length > 0 && status === 'idle'
  const progress = totalReceipts > 0 ? Math.round((currentReceipt / totalReceipts) * 100) : 0

  const downloadBlob = useCallback((blob, fileName) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, [])

  const handleTemplateDownload = useCallback(async () => {
    const { buffer, fileName } = await api.getSpreadsheetTemplate()
    downloadBlob(
      new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      }),
      fileName
    )
  }, [api, downloadBlob])

  const processFile = useCallback(
    async (file) => {
      setProcessing(true)
      try {
        let parsedResult
        try {
          // Drag and drop bypasses the file picker's accept list, so the
          // extension is checked here too: ExcelJS reads nothing else.
          if (!/\.xlsx?$/i.test(String(file.name ?? ''))) {
            throw new Error('Only Excel files (.xlsx, .xlsm) are supported')
          }
          parsedResult = await api.parseSpreadsheet(await file.arrayBuffer())
        } catch (error) {
          setParsed({ headers: [], rows: [] })
          setValidation({
            valid: false,
            errors: [error instanceof Error ? error.message : String(error)],
            warnings: [],
            rows: [],
            truncated: false
          })
          setSelectedRowNumbers(new Set())
          return
        }

        setParsed(parsedResult)

        const validationResult = validateImport(parsedResult)
        // Skipped when the file already failed at the file level (a missing
        // required column): that error says it better than this warning.
        const mismatch =
          receiptTemplateId && validationResult.errors.length === 0
            ? templateMismatchWarning(parsedResult.headers, receiptTemplateId)
            : ''
        const result = mismatch
          ? { ...validationResult, warnings: [mismatch, ...validationResult.warnings] }
          : validationResult
        setValidation(result)

        if (result.valid) {
          const allRowNumbers = new Set(result.rows.map((r) => r.rowNumber))
          setSelectedRowNumbers(allRowNumbers)
        } else {
          setSelectedRowNumbers(new Set())
        }
      } finally {
        setProcessing(false)
      }
    },
    [api, receiptTemplateId]
  )

  const handleFileChange = useCallback(
    (event) => {
      const file = event.target.files?.[0]
      if (!file) return
      setSelectedFile(file)
      setFileName(file.name)
      setParsed({ headers: [], rows: [] })
      setValidation(null)
      setSelectedRowNumbers(new Set())
      processFile(file)
    },
    [processFile]
  )

  const handleDrop = useCallback(
    (event) => {
      event.preventDefault()
      const file = event.dataTransfer.files?.[0]
      if (!file) return
      setSelectedFile(file)
      setFileName(file.name)
      processFile(file)
    },
    [processFile]
  )

  const handleRemoveFile = useCallback(() => {
    setSelectedFile(null)
    setFileName('')
    setParsed({ headers: [], rows: [] })
    setValidation(null)
    setSelectedRowNumbers(new Set())
    // Remove is a full page reset: clear the print results too so a failed or
    // completed batch doesn't linger after the file picker is emptied.
    setStatus('idle')
    setCancelling(false)
    setCurrentReceipt(0)
    setTotalReceipts(0)
    setSucceededCount(0)
    setFailedCount(0)
    setBatchId(null)
    setBatchNumber('')
  }, [])

  const handleToggleRow = useCallback((rowNumber) => {
    setSelectedRowNumbers((prev) => {
      const next = new Set(prev)
      if (next.has(rowNumber)) next.delete(rowNumber)
      else next.add(rowNumber)
      return next
    })
  }, [])

  const handleToggleAll = useCallback(() => {
    const allValid = new Set(validRows.map((r) => r.rowNumber))
    const currentlyAll = validRows.every((r) => selectedRowNumbers.has(r.rowNumber))
    setSelectedRowNumbers(currentlyAll ? new Set() : allValid)
  }, [validRows, selectedRowNumbers])

  const handleEditStart = useCallback((rowNumber) => {
    const entry = validation.rows.find((r) => r.rowNumber === rowNumber)?.entry
    if (!entry) return
    setEditingRowNumber(rowNumber)
  }, [validation])

  const handleEditSave = useCallback(
    (rowNumber, values) => {
      setValidation((prev) => {
        if (!prev) return prev
        const row = prev.rows.find((r) => r.rowNumber === rowNumber)
        if (!row) return prev

        const updatedEntry = { ...row.entry, ...values }
        // The form edits pounds/ounces and the contact parts; the imported row
        // keeps them as single strings.
        updatedEntry.weight = formatWeight(updatedEntry.weightLb, updatedEntry.weightOz)
        const contactParts = [
          updatedEntry.senderContactArea,
          updatedEntry.senderContactPrefix,
          updatedEntry.senderContactLine
        ].some((part) => String(part ?? '').trim())
        if (contactParts) updatedEntry.senderContact = formatSenderContact(updatedEntry)

        // Re-validate through the importer so an edited row is held to exactly
        // the same rules as an imported one.
        const result = validateImport({
          headers: prev.headers ?? REQUIRED_FIELDS,
          rows: [updatedEntry]
        })
        const checked = result.rows[0]
        const errors = checked?.errors ?? []

        const nextRows = prev.rows.map((r) =>
          r.rowNumber === rowNumber
            ? { ...r, entry: checked?.entry ?? updatedEntry, errors, isValid: errors.length === 0 }
            : r
        )
        return { ...prev, rows: nextRows }
      })
      setEditingRowNumber(null)
    },
    [validation]
  )

  const handleEditCancel = useCallback(() => {
    setEditingRowNumber(null)
  }, [])

  const handleCancel = useCallback(() => {
    // While a batch is printing this only asks the runner to stop. The page
    // keeps the progress and the final counts until the run resolves, so the
    // user can still see how many receipts actually printed.
    if (status === 'printing') {
      cancelledRef.current = true
      setCancelling(true)
      return
    }
    // Nothing is running: clear the page so another file can be loaded.
    setSelectedFile(null)
    setFileName('')
    setParsed({ headers: [], rows: [] })
    setValidation(null)
    setSelectedRowNumbers(new Set())
    setStatus('idle')
    setCancelling(false)
    setCurrentReceipt(0)
    setTotalReceipts(0)
    setSucceededCount(0)
    setFailedCount(0)
    setBatchId(null)
    setBatchNumber('')
  }, [status])

  const handlePrintAll = useCallback(
    async (api) => {
      if (!canPrint) return

      setStatus('printing')
      setCurrentReceipt(0)
      setTotalReceipts(selectedValidRows.length)
      setSucceededCount(0)
      setFailedCount(0)
      setBatchNumber('')
      setBatchId(null)
      cancelledRef.current = false

      // Initialize the per-row print queue so the UI can show a live queue.
      setPrintQueue(
        selectedValidRows.map((r) => ({
          rowNumber: r.rowNumber,
          entry: r.entry,
          status: 'pending',
          error: undefined,
          invoiceId: undefined
        }))
      )
      setCurrentPrintingIndex(-1)
      setPrintResults([])

      let cancelled
      try {
        // The printer is checked before the first receipt: without one, no
        // receipt is saved and the batch stops before it starts. A legacy
        // profile that cannot print counts as no printer.
        const printer = await api.getPrinter()
        if (!isPrintableProfile(printer)) {
          setStatus('idle')
          return {
            error:
              'No printer configured. Open Settings and configure a printer before bulk printing.',
            reason: 'printer-not-configured'
          }
        }

        const entries = selectedValidRows.map((r) => r.entry)
        const onProgress = (outcome) => {
          setCurrentPrintingIndex(outcome.index)
          setPrintQueue((prev) =>
            prev.map((q, idx) => (idx === outcome.index ? { ...q, status: outcome.status, invoiceId: outcome.invoiceId, error: outcome.error } : q))
          )
          if (outcome.status === 'succeeded') {
            setSucceededCount((c) => c + 1)
          } else if (outcome.status === 'failed') {
            setFailedCount((c) => c + 1)
          }
          setCurrentReceipt(outcome.index + 1)
        }

        const result = await runBatchPrint({
          api,
          entries,
          printer,
          onCancelled: () => cancelledRef.current,
          onProgress
        })
        cancelled = result.cancelled
        setCancelling(false)
        // runBatchPrint reports the row index; the preview row number is what
        // the user recognizes, so carry it into every outcome.
        setPrintResults(
          (result.results ?? []).map((outcome) => ({
            ...outcome,
            rowNumber: selectedValidRows[outcome.index]?.rowNumber
          }))
        )
        // The counts come from the run, not from the state captured when the
        // button was clicked: the page reads them from this result.
        setBatchId(result.batchId ?? null)
        setBatchNumber(result.batchNumber || '')
        setSucceededCount(result.succeeded ?? 0)
        setFailedCount(result.failed ?? 0)
        setCurrentReceipt(result.results?.length ?? 0)

        // The runner owns the final status: it knows whether the run was
        // cancelled and how many receipts really made it into the batch.
        setStatus(result.status ?? 'idle')

        if (result.stopped) {
          // The printer went away mid-batch: the remaining receipts are saved
          // as failed so they stay in the batch and can be retried later.
          const reason = result.stopMessage || 'the printer is unavailable'
          const processed = result.receiptIds.length
          const notPrinted = entries.length - processed
          return {
            error:
              processed === 0
                ? `${reason} ${notPrinted} receipts were saved as failed.`
                : `Batch stopped after ${processed} of ${entries.length} receipts: ${reason}. ${notPrinted} receipts saved as failed — retry when the printer is back.`,
            reason:
              result.stopped === 'printer-not-configured'
                ? 'printer-not-configured'
                : 'printer-disconnected',
            succeeded: result.succeeded ?? 0,
            failed: result.failed ?? 0,
            batchId: result.batchId ?? null,
            batchNumber: result.batchNumber || ''
          }
        }
        return {
          cancelled,
          succeeded: result.succeeded ?? 0,
          failed: result.failed ?? 0,
          batchId: result.batchId ?? null,
          batchNumber: result.batchNumber || ''
        }
      } catch (error) {
        setCancelling(false)
        setStatus('idle')
        return { error: error instanceof Error ? error.message : String(error) }
      }
    },
    [canPrint, selectedValidRows]
  )

  // Retry only the receipts that failed in the last run. The batch owns the
  // receipt statuses, so the results are read back from it afterwards.
  const handleRetryFailed = useCallback(
    async (api) => {
      if (!batchId) return { error: 'No batch to retry.' }
      const failedResults = printResults.filter((r) => r.status === 'failed')
      if (failedResults.length === 0) return { error: 'No failed receipts to retry.' }

      const previousStatus = status
      setStatus('printing')
      setCurrentReceipt(0)
      setTotalReceipts(failedResults.length)
      setPrintQueue(
        failedResults.map((r) => ({
          rowNumber: r.rowNumber,
          entry: r.entry,
          status: 'printing',
          error: r.error,
          invoiceId: r.invoiceId
        }))
      )
      setCurrentPrintingIndex(-1)

      try {
        const result = await api.retryFailedBatch(batchId)
        const batch = await api.getBatch(batchId)
        const statuses = new Map(batch.receipts.map((r) => [r.id, r.printStatus]))
        const results = printResults.map((r) => {
          const receiptStatus = statuses.get(r.invoiceId)
          if (receiptStatus === 'succeeded') return { ...r, status: 'succeeded', error: undefined }
          if (receiptStatus === 'failed') return { ...r, status: 'failed' }
          return { ...r }
        })

        // A receipt that was never stored is not part of the batch, so it is
        // printed directly instead of staying failed forever.
        let recovered = result.success
        for (const row of results) {
          if (row.status !== 'failed' || statuses.has(row.invoiceId)) continue
          const payload = buildInvoicePayload({
            entry: row.entry,
            index: row.index,
            invoiceId: row.invoiceId
          })
          try {
            const printed = await api.printInvoice(payload)
            if (printed?.print?.status === 'succeeded') {
              row.status = 'succeeded'
              row.error = undefined
              recovered++
            }
          } catch {
            // Keeps the error that is already shown on the row.
          }
        }

        setPrintResults(results)
        const succeeded = results.filter((r) => r.status === 'succeeded').length
        const failed = results.filter((r) => r.status === 'failed').length
        setSucceededCount(succeeded)
        setFailedCount(failed)
        // The retry only covered the failed rows, so the totals go back to the
        // whole run before the summary is shown again.
        setTotalReceipts(printResults.length)
        setCurrentReceipt(printResults.length)
        setStatus(failed === 0 ? 'completed' : succeeded === 0 ? 'failed' : 'partially_failed')
        return { recovered, failed, succeeded }
      } catch (error) {
        setStatus(previousStatus)
        return { error: error instanceof Error ? error.message : String(error) }
      }
    },
    [batchId, printResults, status]
  )

  return {
    // File side
    selectedFile,
    fileName,
    parsed,
    validation,
    validRows,
    invalidRows: validation ? validation.rows.filter((r) => !r.isValid) : [],
    selectedRowNumbers,
    selectedValidRows,
    canPrint,
    // Edit side
    editingRowNumber,
    processing,
    // Printing side
    status,
    cancelling,
    currentReceipt,
    totalReceipts,
    succeededCount,
    failedCount,
    progress,
    batchId,
    batchNumber,
    printQueue,
    currentPrintingIndex,
    printResults,
    // Actions
    handleTemplateDownload,
    handleFileChange,
    handleDrop,
    handleRemoveFile,
    handleToggleRow,
    handleToggleAll,
    handleCancel,
    handlePrintAll,
    handleRetryFailed,
    handleEditStart,
    handleEditSave,
    handleEditCancel,
    setBatchNumber
  }
}
