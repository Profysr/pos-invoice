import { useCallback, useRef, useState } from 'react'
import { parseCsv } from './csv.js'
import {
  validateCsvImport,
  buildCsvTemplate,
  REQUIRED_FIELDS,
  requiredValue,
  isValidPrice,
  isValidTracking
} from './validation.js'
import { runBatchPrint } from './runBatch.js'

// Two grouped state objects:
//   csv: file selection, parsing, validation, per-row selection
//   print: printing lifecycle (status, current/total, succeeded/failed)
export function useBulkPrinting() {
  // --- CSV / validation state ---
  const [csvFile, setCsvFile] = useState(null)
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState({ headers: [], rows: [] })
  const [validation, setValidation] = useState(null) // null | { valid, errors, rows: [...] }
  const [selectedRowNumbers, setSelectedRowNumbers] = useState(new Set())

  // --- Edit state: row being edited via the invoice form modal ---
  const [editingRowNumber, setEditingRowNumber] = useState(null)

  // --- Printing lifecycle state ---
  const [status, setStatus] = useState('idle') // idle | printing | completed | failed | partially_failed
  const [currentReceipt, setCurrentReceipt] = useState(0)
  const [totalReceipts, setTotalReceipts] = useState(0)
  const [succeededCount, setSucceededCount] = useState(0)
  const [failedCount, setFailedCount] = useState(0)
  const [batchId, setBatchId] = useState(null)
  const [batchNumber, setBatchNumber] = useState('')
  const cancelledRef = useRef(false)

  const validRows = validation ? validation.rows.filter((r) => r.isValid) : []
  const selectedValidRows = validRows.filter((r) => selectedRowNumbers.has(r.rowNumber))
  const canPrint = selectedValidRows.length > 0 && status === 'idle'
  const progress = totalReceipts > 0 ? Math.round((currentReceipt / totalReceipts) * 100) : 0

  const handleTemplateDownload = useCallback(() => {
    const content = buildCsvTemplate()
    const blob = new Blob([content], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'batch-print-template.csv'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, [])

  const processFile = useCallback(async (file) => {
    const text = await file.text()
    const parsedResult = parseCsv(text)
    setParsed(parsedResult)

    const validationResult = validateCsvImport(parsedResult)
    setValidation(validationResult)

    if (validationResult.valid) {
      const allRowNumbers = new Set(validationResult.rows.map((r) => r.rowNumber))
      setSelectedRowNumbers(allRowNumbers)
    } else {
      setSelectedRowNumbers(new Set())
    }
  }, [])

  const handleFileChange = useCallback(
    (event) => {
      const file = event.target.files?.[0]
      if (!file) return
      setCsvFile(file)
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
      setCsvFile(file)
      setFileName(file.name)
      processFile(file)
    },
    [processFile]
  )

  const handleRemoveFile = useCallback(() => {
    setCsvFile(null)
    setFileName('')
    setParsed({ headers: [], rows: [] })
    setValidation(null)
    setSelectedRowNumbers(new Set())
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
        // Re-validate this single row so validity reflects the edits.
        const errors = []
        REQUIRED_FIELDS.forEach((field) => {
          if (!requiredValue(updatedEntry[field])) {
            errors.push(`${field} is required`)
          }
        })
        if (!isValidPrice(updatedEntry.price)) {
          errors.push('Price must be a non-negative amount with up to two decimals')
        }
        if (!isValidTracking(updatedEntry.trackingNumber)) {
          errors.push('Tracking number may only contain letters and digits')
        }
        const nextRows = prev.rows.map((r) =>
          r.rowNumber === rowNumber
            ? { ...r, entry: updatedEntry, errors, isValid: errors.length === 0 }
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
    cancelledRef.current = true
    setCsvFile(null)
    setFileName('')
    setParsed({ headers: [], rows: [] })
    setValidation(null)
    setSelectedRowNumbers(new Set())
    setStatus('idle')
    setCurrentReceipt(0)
    setTotalReceipts(0)
    setSucceededCount(0)
    setFailedCount(0)
    setBatchId(null)
    setBatchNumber('')
  }, [])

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

      let cancelled
      try {
        const printer = await api.getPrinter()
        if (!printer) {
          setStatus('idle')
          return {
            error:
              'No printer configured. Open Settings and configure a printer before bulk printing.'
          }
        }

        const entries = selectedValidRows.map((r) => r.entry)
        const result = await runBatchPrint({
          api,
          entries,
          onCancelled: () => cancelledRef.current
        })
        cancelled = result.cancelled
        if (!cancelled) {
          setBatchId(result.batchId)
          setBatchNumber(result.batchNumber || '')
          setCurrentReceipt(result.receiptIds.length)
          setSucceededCount(result.succeeded)
          setFailedCount(result.failed)

          const statusResult =
            result.failed === 0
              ? 'completed'
              : result.succeeded === 0
                ? 'failed'
                : 'partially_failed'
          setStatus(statusResult)
        }
        return { cancelled }
      } catch (error) {
        setStatus('idle')
        return { error: error instanceof Error ? error.message : String(error) }
      }
    },
    [canPrint, selectedValidRows]
  )

  return {
    // CSV side
    csvFile,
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
    // Printing side
    status,
    currentReceipt,
    totalReceipts,
    succeededCount,
    failedCount,
    progress,
    batchId,
    batchNumber,
    // Actions
    handleTemplateDownload,
    handleFileChange,
    handleDrop,
    handleRemoveFile,
    handleToggleRow,
    handleToggleAll,
    handleCancel,
    handlePrintAll,
    handleEditStart,
    handleEditSave,
    handleEditCancel,
    setBatchNumber
  }
}
