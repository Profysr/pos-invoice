import { useCallback, useEffect, useRef } from 'react'
import { useForm } from '@mantine/form'
import { Button, Group, Modal, Paper, Stack, Text, ThemeIcon } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconCloudUpload, IconFileTypeCsv, IconPrinter } from '@tabler/icons-react'
import InvoiceForm from '../invoice/InvoiceForm.jsx'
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
    handleEditCancel
  } = useBulkPrinting(window.invoiceApi)

  const isPrinting = status === 'printing'
  const fileInputRef = useRef(null)

  const editForm = useForm()
  const handleRemoveFileWithReset = useCallback(() => {
    handleRemoveFile()
    // Reset the native file input so re-picking the same file fires onChange again.
    if (fileInputRef.current) fileInputRef.current.value = ''
  }, [handleRemoveFile])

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

  // The entry currently being edited via the invoice form modal.
  const editingEntry = validation?.rows.find((r) => r.rowNumber === editingRowNumber)?.entry ?? null

  // Keep the modal form in sync with the row being edited.
  useEffect(() => {
    if (editingEntry) {
      editForm.setInitialValues(editingEntry)
    }
  }, [editingEntry, editForm])

  const handleEditModalSave = useCallback(() => {
    if (!editingRowNumber) return
    const formValidation = editForm.validate()
    if (formValidation.hasErrors) return
    const values = editForm.getValues()
    handleEditSave(editingRowNumber, values)
    editForm.reset()
  }, [editingRowNumber, handleEditSave, editForm])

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

          <Button
            variant="light"
            color="gray"
            size="sm"
            leftSection={<IconCloudUpload size={16} />}
            onClick={handleTemplateDownload}
            disabled={isPrinting}
          >
            Download CSV Template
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
            <ThemeIcon size={48} radius="xl" variant="light" color="blue">
              <IconCloudUpload size={25} />
            </ThemeIcon>

            <Stack align="center" gap={4}>
              <Text fw={600} size="sm">
                {csvFile ? 'CSV file selected' : 'Upload your CSV file'}
              </Text>
              <Text size="xs" c="dimmed" ta="center">
                Drag and drop your file here, or browse from your computer.
              </Text>
            </Stack>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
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
                      <IconFileTypeCsv size={20} />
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
              Supported format: CSV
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

        {/* Printing progress */}
        {isPrinting && (
          <Paper withBorder radius="md" p="md">
            <PrintProgress
              current={currentReceipt}
              total={totalReceipts}
              succeeded={succeededCount}
              failed={failedCount}
              progress={progress}
              status={status}
              onCancel={handleCancel}
            />
          </Paper>
        )}
      </Stack>

      {/* Edit receipt modal: opens the invoice form for the selected CSV row. */}
      <Modal
        opened={Boolean(editingRowNumber && editingEntry)}
        onClose={handleEditCancel}
        title={`Edit Row ${editingRowNumber}`}
        size="90vw"
        centered
      >
        {editingEntry && (
          <InvoiceForm
            form={editForm}
            title={`Edit receipt ${editingEntry.invoiceNumber || editingRowNumber}`}
            onPrint={handleEditModalSave}
            printing={false}
          />
        )}
      </Modal>
    </Paper>
  )
}
