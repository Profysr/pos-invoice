import { useCallback, useState } from 'react'
import {
  Button,
  Group,
  Input,
  Modal,
  Paper,
  Progress,
  Stack,
  Table,
  Text
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconCloudUpload, IconPrinter, IconAlertCircle, IconCheck, IconX } from '@tabler/icons-react'

const CSV_TEMPLATE_HEADERS = [
  'invoiceNumber',
  'date',
  'time',
  'trackingNumber',
  'price',
  'service',
  'senderName',
  'senderStreet',
  'senderCity',
  'senderState',
  'senderZip',
  'senderContact',
  'destCity',
  'destState',
  'destZip',
  'weightLb',
  'weightOz',
  'expectedDeliveryDate'
]

const REQUIRED_FIELDS = [
  'invoiceNumber', 'date', 'time', 'trackingNumber', 'price', 'service',
  'senderName', 'senderStreet', 'senderCity', 'senderState', 'senderZip',
  'destCity', 'destState', 'destZip'
]

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0)
  if (lines.length === 0) return { headers: [], rows: [] }
  const headers = lines[0].split(',').map((h) => h.trim().replace(/"/g, ''))
  const rows = lines.slice(1).map((line) => {
    const values = line.split(',').map((v) => v.trim().replace(/"/g, ''))
    const row = {}
    headers.forEach((header, index) => {
      row[header] = values[index] ?? ''
    })
    return row
  })
  return { headers, rows }
}

function validateEntry(entry, rowNumber) {
  const errors = []
  REQUIRED_FIELDS.forEach((field) => {
    const value = String(entry[field] ?? '').trim()
    if (!value) {
      errors.push(`${field} is required`)
    }
  })
  const price = String(entry.price ?? '').trim()
  if (price && !/^\d+(\.\d{1,2})?$/.test(price)) {
    errors.push('Price must be a non-negative amount with up to two decimals')
  }
  const tracking = String(entry.trackingNumber ?? '').trim()
  if (tracking && !/^[A-Za-z0-9]+$/.test(tracking)) {
    errors.push('Tracking number may only contain letters and digits')
  }
  return { rowNumber, errors, isValid: errors.length === 0 }
}

function buildCsvTemplate() {
  return CSV_TEMPLATE_HEADERS.join(',') + '\n'
}

function BulkPrintingPage() {
  const [csvFile, setCsvFile] = useState(null)
  const [entries, setEntries] = useState([])
  const [validationResults, setValidationResults] = useState([])
  const [printing, setPrinting] = useState(false)
  const [progress, setProgress] = useState(0)
  const [currentReceipt, setCurrentReceipt] = useState(0)
  const [successCount, setSuccessCount] = useState(0)
  const [failedCount, setFailedCount] = useState(0)
  const [batchId, setBatchId] = useState(null)
  const [batchNumber, setBatchNumber] = useState('')

  const validCount = validationResults.filter((r) => r.isValid).length
  const invalidCount = validationResults.filter((r) => !r.isValid).length
  const canPrint = validationResults.length > 0 && validCount > 0 && !printing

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

  const handleFileChange = useCallback((event) => {
    const file = event.target.files?.[0]
    if (!file) return
    setCsvFile(file)
  }, [])

  const handleDrop = useCallback((event) => {
    event.preventDefault()
    const file = event.dataTransfer.files?.[0]
    if (!file) return
    setCsvFile(file)
    processFile(file)
  }, [processFile])

  const processFile = useCallback(async (file) => {
    const text = await file.text()
    const { headers, rows } = parseCsv(text)

    const missing = CSV_TEMPLATE_HEADERS.filter((h) => !headers.includes(h))
    if (missing.length > 0) {
      notifications.show({
        color: 'red',
        title: 'Invalid CSV',
        message: `Missing required columns: ${missing.join(', ')}`
      })
      return
    }

    const results = rows.map((row, index) => validateEntry(row, index + 2))
    setEntries(rows)
    setValidationResults(results)
  }, [])

  const handlePrintAll = useCallback(async () => {
    const validEntries = validationResults.filter((r) => r.isValid)
    if (validEntries.length === 0) return

    setPrinting(true)
    setProgress(0)
    setCurrentReceipt(0)
    setSuccessCount(0)
    setFailedCount(0)
    setBatchNumber(`BATCH-${Date.now().toString().slice(-6)}`)

    const printer = await window.invoiceApi.getPrinter()
    if (!printer) {
      notifications.show({
        color: 'red',
        title: 'No printer configured',
        message: 'Open Settings and configure a printer before bulk printing.'
      })
      setPrinting(false)
      return
    }

    const savedInvoiceIds = []
    let localSuccess = 0
    let localFailed = 0

    for (let i = 0; i < validEntries.length; i++) {
      const entry = validEntries[i]
      setCurrentReceipt(i + 1)
      setProgress(Math.round(((i + 1) / validEntries.length) * 100))

      try {
        const price = Math.round((Number(entry.price) || 0) * 100)
        const payload = {
          invoice: {
            id: entry.invoiceNumber || `inv-${Date.now()}-${i}`,
            invoiceNumber: entry.invoiceNumber,
            invoiceDate: entry.date,
            invoiceTime: entry.time,
            customerName: '',
            customerPhone: '',
            customerEmail: '',
            customerAddress: '',
            currency: 'USD',
            insurance: 0,
            shippingService: entry.service || 'Prepaid Mail',
            destinationCity: entry.destCity,
            destinationState: entry.destState,
            destinationZip: entry.destZip,
            packageWeight: [
              entry.weightLb && `${entry.weightLb} lb`,
              entry.weightOz && `${entry.weightOz} oz`
            ].filter(Boolean).join(' '),
            expectedDeliveryDate: entry.expectedDeliveryDate,
            trackingNumber: entry.trackingNumber,
            notes: '',
            senderName: entry.senderName,
            senderStreet: entry.senderStreet,
            senderCity: entry.senderCity,
            senderState: entry.senderState,
            senderZip: entry.senderZip,
            senderContact: entry.senderContact,
            insuranceLabel: ''
          },
          items: [{
            id: `${entry.invoiceNumber}-item-${i}`,
            description: entry.service || 'Prepaid Mail',
            quantityMilli: 1000,
            unitPrice: price
          }]
        }

        const result = await window.invoiceApi.printInvoice(payload)

        if (result.print.status === 'succeeded') {
          localSuccess++
          setSuccessCount(localSuccess)
          savedInvoiceIds.push(result.invoice.id)
        } else {
          localFailed++
          setFailedCount(localFailed)
          savedInvoiceIds.push(result.invoice.id)
        }
      } catch (error) {
        localFailed++
        setFailedCount(localFailed)
        notifications.show({
          color: 'red',
          title: `Entry ${entry.invoiceNumber} failed`,
          message: error instanceof Error ? error.message : String(error)
        })
      }
    }

    // Create batch record linking all invoices
    try {
      const batch = await window.invoiceApi.createBatch(batchNumber, savedInvoiceIds)
      setBatchId(batch.id)
      const status = localFailed === 0 ? 'completed' : localSuccess === 0 ? 'failed' : 'partially_failed'
      await window.invoiceApi.updateBatchProgress({
        batchId: batch.id,
        status,
        successfulPrints: localSuccess,
        failedPrints: localFailed
      })
      notifications.show({
        color: status === 'completed' ? 'green' : 'blue',
        title: 'Batch printing complete',
        message: `${localSuccess} succeeded, ${localFailed} failed. Batch ${batchNumber} saved.`
      })
    } catch (error) {
      notifications.show({
        color: 'red',
        title: 'Batch save failed',
        message: error instanceof Error ? error.message : String(error)
      })
    }

    setPrinting(false)
  }, [validationResults])

  const handleCancel = useCallback(() => {
    setCsvFile(null)
    setValidationResults([])
    setPrinting(false)
    setProgress(0)
    setCurrentReceipt(0)
    setSuccessCount(0)
    setFailedCount(0)
    setBatchId(null)
    setBatchNumber('')
  }, [])

  const invalidResults = validationResults.filter((r) => !r.isValid)

  return (
    <Paper withBorder p="md" radius="sm" className="bulk-printing-panel" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Stack gap="sm">
        <Text fw={600} size="lg">Bulk Printing</Text>
        <Text size="sm" c="dimmed">
          Upload a CSV file with multiple receipt entries, validate them, then print all valid receipts in one batch.
        </Text>

        {/* Upload area */}
        <Paper withBorder p="md" radius="sm" style={{ borderStyle: 'dashed' }} onDrop={handleDrop} onDragOver={(e) => e.preventDefault()}>
          <Group justify="space-between" align="center" wrap="nowrap">
            <Stack>
              <Text fw={600} size="sm">Upload CSV</Text>
              <Text size="xs" c="dimmed">
                Drag and drop a CSV file or click to browse
              </Text>
            </Stack>
            <Input type="file" accept=".csv" onChange={handleFileChange} />
          </Group>
          {csvFile && (
            <Group mt="sm" justify="space-between" wrap="nowrap">
              <Text size="xs" c="dimmed">{csvFile.name}</Text>
              <Button size="xs" variant="default" onClick={handleCancel} leftSection={<IconX size={14} stroke={1.5} />}>
                Remove
              </Button>
            </Group>
          )}
        </Paper>

        <Group gap="sm" wrap="wrap">
          <Button
            leftSection={<IconCloudUpload size={14} stroke={1.5} />}
            onClick={handleTemplateDownload}
            disabled={printing}
          >
            Download CSV Template
          </Button>
        </Group>

        {/* Validation summary */}
        {validationResults.length > 0 && (
          <Paper withBorder p="md" radius="sm">
            <Group justify="space-between" wrap="nowrap">
              <Stack>
                <Text fw={600} size="sm">Validation Summary</Text>
                <Text size="xs" c="dimmed">
                  {validationResults.total ?? validationResults.length} entries •
                  {validCount} valid • {invalidCount} invalid
                </Text>
              </Stack>
              <Group gap="xs">
                {invalidCount > 0 && (
                  <Button size="xs" color="red" onClick={() => setCurrentReceipt(0)}>
                    <IconAlertCircle size={14} stroke={1.5} />
                    {invalidCount} invalid
                  </Button>
                )}
                {validCount > 0 && (
                  <Button size="xs" color="green" onClick={() => setCurrentReceipt(0)}>
                    <IconCheck size={14} stroke={1.5} />
                    {validCount} valid
                  </Button>
                )}
              </Group>
            </Group>
          </Paper>
        )}

        {/* Preview table */}
        {validationResults.length > 0 && (
          <Paper withBorder p="md" radius="sm" style={{ flex: 1, overflow: 'auto' }}>
            <Text fw={600} size="sm" mb="sm">Receipt Preview</Text>
            <Table highlightOnHover verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Reference #</Table.Th>
                  <Table.Th>Date</Table.Th>
                  <Table.Th>Tracking #</Table.Th>
                  <Table.Th>Destination</Table.Th>
                  <Table.Th style={{ textAlign: 'right' }}>Price</Table.Th>
                  <Table.Th>Status</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {validationResults.map((result) => {
                  const entry = entries[result.rowNumber - 2] ?? {}
                  const status = result.isValid
                    ? { label: 'Valid', color: 'green' }
                    : { label: 'Invalid', color: 'red' }
                  return (
                    <Table.Tr key={result.rowNumber}>
                      <Table.Td>{entry.invoiceNumber ?? ''}</Table.Td>
                      <Table.Td>{entry.date ?? ''}</Table.Td>
                      <Table.Td>{entry.trackingNumber ?? ''}</Table.Td>
                      <Table.Td>{[entry.destCity, entry.destState, entry.destZip].filter(Boolean).join(', ')}</Table.Td>
                      <Table.Td style={{ textAlign: 'right' }}>{entry.price ?? ''}</Table.Td>
                      <Table.Td>
                        <span style={{ color: status.color === 'green' ? '#198754' : '#dc3545', fontWeight: 600 }}>
                          {status.label}
                        </span>
                      </Table.Td>
                    </Table.Tr>
                  )
                })}
              </Table.Tbody>
            </Table>
          </Paper>
        )}

        {/* Invalid row details */}
        {invalidResults.length > 0 && (
          <Paper withBorder p="md" radius="sm" style={{ overflow: 'auto', maxHeight: 200 }}>
            <Text fw={600} size="sm" mb="sm">Invalid Entries</Text>
            <Stack gap="xs">
              {invalidResults.map((result) => {
                const entry = entries[result.rowNumber - 2] ?? {}
                return (
                  <Paper p="xs" radius="sm" key={result.rowNumber} style={{ borderLeft: '3px solid #dc3545' }}>
                    <Text size="xs" fw={600}>Row {result.rowNumber}: {entry.invoiceNumber ?? 'Unknown'}</Text>
                    <Text size="xs" c="dimmed">{result.errors.join(', ')}</Text>
                  </Paper>
                )
              })}
            </Stack>
          </Paper>
        )}

        {/* Print All button */}
        <Group justify="flex-end" mt="md">
          <Button
            leftSection={<IconPrinter size={14} stroke={1.5} />}
            onClick={handlePrintAll}
            disabled={!canPrint}
            loading={printing}
          >
            {printing ? 'Printing…' : 'Print All'}
          </Button>
        </Group>

        {/* Printing progress */}
        {printing && (
          <Paper withBorder p="md" radius="sm">
            <Stack gap="sm">
              <Group justify="space-between" wrap="nowrap">
                <Text size="sm">Printing receipt {currentReceipt} of {validationResults.filter((r) => r.isValid).length}</Text>
                <Text size="sm">{successCount} succeeded • {failedCount} failed</Text>
              </Group>
              <Progress value={progress} />
            </Stack>
          </Paper>
        )}
      </Stack>
    </Paper>
  )
}

export default BulkPrintingPage
