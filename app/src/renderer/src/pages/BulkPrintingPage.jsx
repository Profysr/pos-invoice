import { useCallback, useEffect, useRef } from 'react'
import { Button, Group, Menu, Modal, Paper, Progress, Stack, Text, ThemeIcon } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import {
  IconChevronDown,
  IconCloudUpload,
  IconFileTypeCsv,
  IconFileTypeXls,
  IconPrinter,
  IconRefresh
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
    // Printing side
    status,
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
    handleEditCancel
  } = useBulkPrinting(window.invoiceApi)

  const isPrinting = status === 'printing'
  const fileInputRef = useRef(null)
  const printProgressRef = useRef(null)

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
      notifications.show({ color: 'red', title: 'Bulk printing failed', message: result.error })
      return
    }
    if (result?.cancelled) {
      notifications.show({
        color: 'orange',
        title: 'Bulk printing cancelled',
        message: `${succeededCount} succeeded • ${failedCount} failed before cancellation.`
      })
      return
    }
    if (failedCount > 0) {
      notifications.show({
        color: 'yellow',
        title: 'Batch completed with failures',
        message: `${succeededCount} succeeded • ${failedCount} failed. Batch ${batchNumber} (${batchId}) saved.`
      })
    } else if (batchId) {
      notifications.show({
        color: 'green',
        title: 'Batch printing complete',
        message: `${succeededCount} receipts printed. Batch ${batchNumber} (${batchId}) saved.`
      })
    }
  }, [handlePrintAll, succeededCount, failedCount, batchId, batchNumber])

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
      className="bulk-printing-panel"
      style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}
    >
      <Stack gap="md" style={{ height: '100%', minHeight: 0, overflow: 'hidden' }}>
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

          <Menu shadow="md" width={220} position="bottom-end" disabled={isPrinting}>
            <Menu.Target>
              <Button
                variant="light"
                color="gray"
                size="sm"
                leftSection={<IconCloudUpload size={16} />}
                rightSection={<IconChevronDown size={14} />}
              >
                Download Template
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>Choose a format</Menu.Label>
              <Menu.Item
                leftSection={<IconFileTypeXls size={16} />}
                onClick={() => handleTemplateDownloadWithFeedback('xlsx')}
              >
                Excel spreadsheet (.xlsx)
              </Menu.Item>
              <Menu.Item
                leftSection={<IconFileTypeCsv size={16} />}
                onClick={() => handleTemplateDownloadWithFeedback('csv')}
              >
                CSV file (.csv)
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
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

        {/* Validation */}
        {validation && <ValidationPanel validation={validation} />}

        {/* Preview */}
        {validation && validation.rows.length > 0 && (
          <Stack gap="sm" style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <PreviewTable
              rows={validation.rows}
              selected={selectedRowNumbers}
              onToggleRow={handleToggleRow}
              onEditStart={handleEditStart}
            />
          </Stack>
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

        {/* Print results: shows the live queue while printing, then the summary + failed rows when done. */}
        {status !== 'idle' && (
          <Paper ref={printProgressRef} withBorder radius="md" p="md" style={{ overflowY: 'auto' }}>
            {status === 'printing' ? (
              <PrintProgress
                current={currentReceipt}
                total={totalReceipts}
                succeeded={succeededCount}
                failed={failedCount}
                progress={progress}
                status={status}
                onCancel={handleCancel}
                printQueue={printQueue}
                currentPrintingIndex={currentPrintingIndex}
              />
            ) : (
              <Stack gap="sm">
                <Group justify="space-between" wrap="nowrap">
                  <Text fw={600} size="sm">
                    Print results
                  </Text>
                  <Text size="sm">
                    {succeededCount} of {totalReceipts} printed
                  </Text>
                </Group>
                <Progress value={100} />

                {(() => {
                  const failedResults = printResults.filter((r) => r.status === 'failed')
                  if (failedResults.length === 0) return null
                  return (
                    <Stack gap="sm" style={{ maxHeight: 300, overflowY: 'auto' }}>
                      <Group justify="space-between" align="center">
                        <Text fw={600} size="sm" color="red">
                          Failed to print
                        </Text>
                        <Button
                          size="xs"
                          variant="subtle"
                          color="orange"
                          leftSection={<IconRefresh size={14} stroke={1.5} />}
                          onClick={handleRetryFailedWithFeedback}
                        >
                          Retry Failed ({failedResults.length})
                        </Button>
                      </Group>
                      {failedResults.map((result) => (
                        <Paper
                          key={result.rowNumber}
                          p="xs"
                          radius="sm"
                          withBorder
                          style={{ borderLeft: '3px solid #dc3545' }}
                        >
                          <Group wrap="nowrap" align="flex-start" gap="xs">
                            <Text size="xs" fw={600}>
                              Row {result.rowNumber}
                            </Text>
                            <Text size="xs" c="dimmed" style={{ flex: 1, minWidth: 0 }}>
                              {result.entry.trackingNumber || '—'}
                            </Text>
                          </Group>
                          <Text size="xs">{result.error || 'Print failed'}</Text>
                        </Paper>
                      ))}
                    </Stack>
                  )
                })()}
              </Stack>
            )}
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
      >
        {editingEntry && (
          <NewInvoiceEditor
            key={editingRowNumber}
            bootstrap={null}
            editInvoice={editInvoice}
            onPrint={handleEditModalSave}
            buttonLabel="Save"
          />
        )}
      </Modal>
    </Paper>
  )
}
