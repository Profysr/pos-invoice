import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Button,
  Flex,
  Group,
  Loader,
  Modal,
  Paper,
  Stack,
  Text,
  ThemeIcon
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import {
  IconCloudUpload,
  IconFileTypeCsv,
  IconFileTypeXls,
  IconPrinter
} from '@tabler/icons-react'
import { parseMoneyToMinorUnits } from '../../../shared/invoice.js'
import { NewInvoiceEditor } from './NewInvoicePage.jsx'
import { useBulkPrinting } from './bulk/useBulkPrinting.js'
import { PreviewTable } from './bulk/PreviewTable.jsx'
import { ValidationPanel } from './bulk/ValidationPanel.jsx'
import { PrintProgress } from './bulk/PrintProgress.jsx'

function formatFileSize(bytes) {
  if (!bytes) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function BulkPrintingPage() {
  const {
    // CSV side
    csvFile,
    fileName,
    validation,
    validRows,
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
    printQueue,
    currentPrintingIndex,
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
    handleEditCancel
  } = useBulkPrinting(window.invoiceApi)

  const isPrinting = status === 'printing'
  const fileInputRef = useRef(null)
  const printProgressRef = useRef(null)

  // Bulk receipts use the template selected in Settings; the preview has to show the same layout that will print.
  const [receiptTemplateId, setReceiptTemplateId] = useState('')
  useEffect(() => {
    let active = true
    const request = window.invoiceApi?.getReceiptTemplate
      ? window.invoiceApi.getReceiptTemplate()
      : Promise.resolve('')
    request
      .then((id) => {
        if (active) setReceiptTemplateId(id || '')
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  // Scroll the print progress container into view when printing starts.
  useEffect(() => {
    if (isPrinting && printProgressRef.current) {
      printProgressRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [isPrinting])

  const handleRemoveFileWithReset = useCallback(() => {
    handleRemoveFile()
    // Reset the native file input so re-picking the same file fires onChange again.
    if (fileInputRef.current) fileInputRef.current.value = ''
  }, [handleRemoveFile])

  const handleTemplateDownloadWithFeedback = useCallback(
    async (format) => {
      try {
        await handleTemplateDownload(format)
      } catch (error) {
        notifications.show({
          color: 'red',
          title: 'Template download failed',
          message: error instanceof Error ? error.message : String(error)
        })
      }
    },
    [handleTemplateDownload]
  )

  const handlePrintAllWithFeedback = useCallback(async () => {
    const result = await handlePrintAll(window.invoiceApi)
    if (result?.error) {
      notifications.show({
        color: 'red',
        title:
          result.reason === 'printer-not-configured'
            ? 'Printer not configured'
            : result.reason === 'printer-disconnected'
              ? 'Printer disconnected'
              : 'Bulk printing failed',
        message: result.error
      })
      return
    }
    // The counts come from the run itself. Reading them from the component state here would report the values captured when the button was clicked.
    if (result?.cancelled) {
      notifications.show({
        color: 'orange',
        title: 'Bulk printing cancelled',
        message: `${result.succeeded} succeeded • ${result.failed} failed before cancellation.`
      })
      return
    }
    if (result.failed > 0) {
      notifications.show({
        color: 'yellow',
        title: 'Batch completed with failures',
        message: `${result.succeeded} succeeded • ${result.failed} failed. Batch ${result.batchNumber} (${result.batchId}) saved.`
      })
      return
    }
    notifications.show({
      color: 'green',
      title: 'Batch printing complete',
      message: `${result.succeeded} receipts printed. Batch ${result.batchNumber} (${result.batchId}) saved.`
    })
  }, [handlePrintAll])

  const handleRetryFailedWithFeedback = useCallback(async () => {
    const result = await handleRetryFailed(window.invoiceApi)
    if (result?.error) {
      notifications.show({ color: 'red', title: 'Retry failed', message: result.error })
      return
    }
    notifications.show({
      color: result.failed === 0 ? 'green' : 'orange',
      title: 'Retry complete',
      message: `${result.recovered} recovered • ${result.failed} still failing.`
    })
  }, [handleRetryFailed])

  // The entry currently being edited via the invoice form modal.
  const editingEntry = validation?.rows.find((r) => r.rowNumber === editingRowNumber)?.entry ?? null

  // Build a DB-shaped invoice so NewInvoiceEditor (the same component the
  // invoice page uses) pre-fills its form from this bulk row.
  const editInvoice = editingEntry
    ? {
        id: `bulk-row-${editingRowNumber}`,
        invoiceNumber: editingEntry.invoiceNumber || '',
        invoiceDate: editingEntry.date,
        invoiceTime: editingEntry.time,
        subtotal: parseMoneyToMinorUnits(editingEntry.price),
        trackingNumber: editingEntry.trackingNumber,
        senderName: editingEntry.senderName,
        senderStreet: editingEntry.senderStreet,
        senderCity: editingEntry.senderCity,
        senderState: editingEntry.senderState,
        senderZip: editingEntry.senderZip,
        senderContact: editingEntry.senderContact,
        shippingService: editingEntry.service,
        destinationCity: editingEntry.destCity,
        destinationState: editingEntry.destState,
        destinationZip: editingEntry.destZip,
        packageWeight: editingEntry.weight || '',
        expectedDeliveryDate: editingEntry.expectedDeliveryDate || '',
        acceptanceDate: editingEntry.acceptanceDate || '',
        currency: 'USD',
        cardName: editingEntry.cardName || '',
        accountMasked: editingEntry.accountMasked || '',
        approval: editingEntry.approval || '',
        transaction: editingEntry.transaction || '',
        aid: editingEntry.aid || '',
        applicationLabel: editingEntry.applicationLabel || '',
        cardType: editingEntry.cardType || '',
        paymentMethod: editingEntry.paymentMethod || 'Credit',
        ufn: editingEntry.ufn || '',
        receiptNumber: editingEntry.receiptNumber || '',
        clerk: editingEntry.clerk || ''
      }
    : null

  const handleEditModalSave = useCallback(
    (values) => {
      if (!editingRowNumber) return
      handleEditSave(editingRowNumber, values)
    },
    [editingRowNumber, handleEditSave]
  )

  return (
    <Paper
      withBorder
      p="md"
      radius="sm"
      className="app-page"
      style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}
    >
      <Stack gap="md" style={{ minHeight: 0 }}>
        {/* Header */}
        <Group justify="space-between" align="center">
          <Stack gap={2}>
              <Text fw={700} size="lg">
              Bulk Printing
            </Text>
            <Text size="sm" c="dimmed">
              Import, review, and print multiple receipts in one batch.
            </Text>
          </Stack>

          <Button
            variant="light"
            color="gray"
            size="sm"
            leftSection={<IconCloudUpload size={16} />}
            disabled={isPrinting}
            onClick={() => handleTemplateDownloadWithFeedback('xlsx')}
          >
            Download Template
          </Button>
        </Group>

        {/* Upload card */}
        <Paper
          withBorder
          radius="md"
          p="lg"
          style={{
            borderStyle: 'dashed',
            borderWidth: 1,
            background: 'var(--mantine-color-default-hover)'
          }}
          onDrop={handleDrop}
          onDragOver={(e) => e.preventDefault()}
        >
          <Stack align="center" gap="sm">
            <ThemeIcon size={48} radius="xl" variant="light">
              <IconCloudUpload size={25} />
            </ThemeIcon>

            <Stack align="center" gap={4}>
              <Text fw={600} size="sm">
                {csvFile ? 'File selected' : 'Upload your file'}
              </Text>
              <Text size="xs" c="dimmed" ta="center">
                Drag and drop your file here, or browse from your computer.
              </Text>
            </Stack>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xlsm,.csv,text/csv"
              onChange={handleFileChange}
              disabled={isPrinting}
              hidden
            />

            {!csvFile ? (
              <Button
                size="sm"
                variant="light"
                onClick={() => fileInputRef.current?.click()}
                disabled={isPrinting}
              >
                Browse Files
              </Button>
            ) : (
              <Paper withBorder radius="md" p="sm" w="100%" maw={420}>
                <Group justify="space-between" wrap="nowrap">
                  <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                    <ThemeIcon variant="light" color="green" size="lg">
                      {/\.xlsx?$/i.test(fileName) ? (
                        <IconFileTypeXls size={20} />
                      ) : (
                        <IconFileTypeCsv size={20} />
                      )}
                    </ThemeIcon>
                    <Stack gap={2} style={{ minWidth: 0 }}>
                      <Text size="sm" fw={600} truncate>
                        {fileName}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {formatFileSize(csvFile.size)} • Ready for validation
                      </Text>
                    </Stack>
                  </Group>

                  <Button
                    size="xs"
                    variant="subtle"
                    color="red"
                    onClick={handleRemoveFileWithReset}
                    disabled={isPrinting}
                  >
                    Remove
                  </Button>
                </Group>
              </Paper>
            )}

            <Text size="xs" c="dimmed">
              Supported formats: Excel (.xlsx) and CSV — same columns in both
            </Text>
          </Stack>
        </Paper>

        {/* Reading the file: the table is not ready yet. */}
        {processing && (
          <Paper withBorder radius="md" p="lg">
            <Flex justify="center" align="center" gap="sm">
              <Loader size="sm" />
              <Text size="sm" c="dimmed">
                Reading the file and preparing the table preview…
              </Text>
            </Flex>
          </Paper>
        )}

        {/* Validation */}
        {validation && !processing && <ValidationPanel validation={validation} />}

        {/* Preview */}
        {validation && !processing && validation.rows.length > 0 && (
          <Stack gap="sm" style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <PreviewTable
              rows={validation.rows}
              selected={selectedRowNumbers}
              onToggleRow={handleToggleRow}
              onEditStart={handleEditStart}
            />
          </Stack>
        )}

        {/* Print progress/results */}
        {status !== 'idle' && (
          <div ref={printProgressRef}>
            <PrintProgress
              current={currentReceipt}
              total={totalReceipts}
              succeeded={succeededCount}
              failed={failedCount}
              progress={progress}
              status={status}
              cancelling={cancelling}
              queue={printQueue}
              currentPrintingIndex={currentPrintingIndex}
              onCancel={handleCancel}
              onRetry={handleRetryFailedWithFeedback}
            />
          </div>
        )}

        {/* Printing actions */}
        {validRows.length > 0 && (
          <Paper withBorder radius="md" p="sm">
            <Group justify="space-between" align="center">
              <Button
                size="xs"
                variant="subtle"
                color="gray"
                onClick={handleToggleAll}
                disabled={isPrinting}
              >
                {selectedValidRows.length === validRows.length ? 'Unselect all' : 'Select all valid'}
              </Button>

              <Group gap="sm">
                <Text size="xs" c="dimmed">
                  {selectedValidRows.length} of {validRows.length} selected
                </Text>

                <Button
                  size="sm"
                  leftSection={<IconPrinter size={16} />}
                  onClick={handlePrintAllWithFeedback}
                  disabled={!canPrint}
                  loading={isPrinting}
                >
                  {isPrinting ? 'Printing...' : 'Print Selected'}
                </Button>
              </Group>
            </Group>
          </Paper>
        )}
      </Stack>

      {/* Edit receipt modal: opens the invoice form (with preview) for the selected CSV row. */}
      <Modal
        opened={Boolean(editingRowNumber && editingEntry)}
        onClose={handleEditCancel}
        title={`Edit Row ${editingRowNumber}`}
        size="90vw"
        centered
        styles={{
          // The editor fills the modal like it fills the invoice page: the form body and the receipt preview scroll on their own instead of the whole modal scrolling as one block.
          content: { height: '90dvh', display: 'flex', flexDirection: 'column', overflow: 'hidden' },
          body: { flex: 1, minHeight: 0, overflow: 'hidden', padding: 0 }
        }}
      >
        {editingEntry && (
          <NewInvoiceEditor
            key={editingRowNumber}
            bootstrap={{ receiptTemplateId }}
            editInvoice={editInvoice}
            onPrint={handleEditModalSave}
            buttonLabel="Save"
          />
        )}
      </Modal>
    </Paper>
  )
}
