import { useCallback } from 'react'
import { Button, Group, Input, Paper, Stack, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconAlertCircle, IconCloudUpload, IconPrinter } from '@tabler/icons-react'
import { useBulkPrinting } from './bulk/useBulkPrinting.js'
import { PreviewTable } from './bulk/PreviewTable.jsx'
import { ValidationPanel } from './bulk/ValidationPanel.jsx'
import { PrintProgress } from './bulk/PrintProgress.jsx'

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
    handlePrintAll
  } = useBulkPrinting(window.invoiceApi)

  const isPrinting = status === 'printing'

  const handleRemoveFileWithReset = useCallback(
    (event) => {
      handleRemoveFile()
      // Reset the native file input so re-picking the same file fires onChange again.
      const input = event.currentTarget.querySelector('input[type="file"]')
      if (input) input.value = ''
    },
    [handleRemoveFile]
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

  return (
    <Paper
      withBorder
      p="md"
      radius="sm"
      className="bulk-printing-panel"
      style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}
    >
      <Stack gap="sm" style={{ minHeight: 0, overflow: 'auto' }}>
        <Text fw={600} size="lg">
          Bulk Printing
        </Text>
        <Text size="sm" c="dimmed">
          Upload a CSV file, validate entries, choose which to print, then print them in one batch.
        </Text>

        {/* Upload area */}
        <Paper
          withBorder
          p="md"
          radius="sm"
          style={{ borderStyle: 'dashed' }}
          onDrop={handleDrop}
          onDragOver={(e) => e.preventDefault()}
        >
          <Group justify="space-between" align="center" wrap="nowrap">
            <Stack>
              <Text fw={600} size="sm">
                Upload CSV
              </Text>
              <Text size="xs" c="dimmed">
                Drag and drop a CSV file or click to browse
              </Text>
            </Stack>
            <Input type="file" accept=".csv" onChange={handleFileChange} disabled={isPrinting} />
          </Group>
          {csvFile && (
            <Group mt="sm" justify="space-between" wrap="nowrap">
              <Text size="xs" c="dimmed">
                {fileName}
              </Text>
              <Button
                size="xs"
                variant="default"
                onClick={handleRemoveFileWithReset}
                disabled={isPrinting}
                leftSection={<IconAlertCircle size={14} stroke={1.5} />}
              >
                Remove
              </Button>
            </Group>
          )}
        </Paper>

        <Group gap="sm" wrap="wrap">
          <Button
            leftSection={<IconCloudUpload size={14} stroke={1.5} />}
            onClick={handleTemplateDownload}
            disabled={isPrinting}
          >
            Download CSV Template
          </Button>
        </Group>

        {validation && <ValidationPanel validation={validation} />}

        {validation && validation.rows.length > 0 && (
          <Stack gap="sm" style={{ flex: 1, minHeight: 0 }}>
            <PreviewTable
              rows={validation.rows}
              selected={selectedRowNumbers}
              onToggleRow={handleToggleRow}
            />
          </Stack>
        )}

        {/* Select-all / print controls */}
        {validRows.length > 0 && (
          <Group gap="sm" wrap="wrap" mt="sm">
            <Button size="xs" onClick={handleToggleAll} disabled={isPrinting}>
              {selectedValidRows.length === validRows.length ? 'Uncheck all' : 'Check all valid'}
            </Button>
            <Button
              leftSection={<IconPrinter size={14} stroke={1.5} />}
              onClick={handlePrintAllWithFeedback}
              disabled={!canPrint}
              loading={isPrinting}
            >
              {isPrinting ? 'Printing…' : 'Print All'}
            </Button>
          </Group>
        )}

        {/* Printing progress */}
        {isPrinting && (
          <Paper withBorder p="md" radius="sm">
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
    </Paper>
  )
}
