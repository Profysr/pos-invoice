import { useCallback, useEffect, useState } from 'react'
import {
  Button,
  Group,
  Paper,
  Pagination,
  Table,
  Text,
  TextInput
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import {
  IconDownload,
  IconPrinter,
  IconRefresh,
  IconSearch
} from '@tabler/icons-react'
import {
  buildReceiptDocument,
  buildReceiptPreviewHtml
} from '../../../shared/receipt.js'
import { makeReceiptData } from '../../../shared/invoice.js'
import { PRINT_CONFIG } from '../../../shared/paper.js'

const ROWS_PER_PAGE_DEFAULT = 15

const batchStatusBadge = {
  pending: { label: 'Pending', color: '#0d6efd' },
  printing: { label: 'Printing', color: '#0d6efd' },
  completed: { label: 'Completed', color: '#198754' },
  partially_failed: { label: 'Partially Failed', color: '#ffc107' },
  failed: { label: 'Failed', color: '#dc3545' }
}

function message(error) {
  return error instanceof Error ? error.message : String(error)
}

function formatPrice(minorUnits) {
  const dollars = (Number(minorUnits) / 100).toFixed(2)
  const [whole, fraction] = dollars.split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `$${grouped}.${fraction}`
}

function PrintHistoryPage() {
  const [batches, setBatches] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(ROWS_PER_PAGE_DEFAULT)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [viewing, setViewing] = useState(null)
  const [batchLoading, setBatchLoading] = useState(null)
  const [printingBatch, setPrintingBatch] = useState(null)

  const loadBatches = useCallback(async () => {
    setLoading(true)
    try {
      const result = await window.invoiceApi.listBatches({ page, pageSize, search })
      setBatches(result.rows)
      setTotal(result.total)
    } catch (error) {
      notifications.show({ color: 'red', title: 'Could not load batches', message: message(error) })
    } finally {
      setLoading(false)
    }
  }, [page, pageSize, search])

  useEffect(() => {
    loadBatches()
  }, [loadBatches])

  const handleViewBatch = useCallback(async (batchId) => {
    setViewing(null)
    setBatchLoading(batchId)
    try {
      const batch = await window.invoiceApi.getBatch(batchId)
      setViewing(batch)
    } catch (error) {
      notifications.show({ color: 'red', title: 'Could not load batch', message: message(error) })
    } finally {
      setBatchLoading(null)
    }
  }, [])

  const handleDownloadPdf = useCallback(async (invoice) => {
    try {
      const printer = await window.invoiceApi.getPrinter()
      if (!printer) {
        notifications.show({ color: 'red', title: 'No printer configured', message: 'Configure a printer in Settings.' })
        return
      }
      const receiptData = makeReceiptData(invoice)
      const { ops, profile } = buildReceiptDocument({ receiptData, printer })
      const html = buildReceiptPreviewHtml({ ops, profile })

      const fileName = `${invoice.invoiceNumber}.pdf`.replace(/[^a-zA-Z0-9._-]/g, '_')
      const result = await window.invoiceApi.downloadPdf({ html, filename: fileName })

      if (result.canceled) return
      if (!result.ok) {
        notifications.show({ color: 'red', title: 'PDF download failed', message: message(result) })
      }
    } catch (error) {
      notifications.show({ color: 'red', title: 'PDF generation failed', message: message(error) })
    }
  }, [])

  const handleDownloadZip = useCallback(async (batch) => {
    try {
      const printer = await window.invoiceApi.getPrinter()
      if (!printer) {
        notifications.show({ color: 'red', title: 'No printer configured', message: 'Configure a printer in Settings.' })
        return
      }
      const receipts = []
      for (const receipt of batch.receipts) {
        const receiptData = makeReceiptData(receipt)
        const { ops, profile } = buildReceiptDocument({ receiptData, printer })
        const html = buildReceiptPreviewHtml({ ops, profile })
        const fileName = `${receipt.invoiceNumber}.pdf`.replace(/[^a-zA-Z0-9._-]/g, '_')
        receipts.push({ html, receiptId: receipt.id, filename: fileName })
      }

      const result = await window.invoiceApi.downloadZip({
        batchNumber: batch.batchNumber,
        receipts
      })

      if (result.canceled) return
      if (!result.ok) {
        notifications.show({ color: 'red', title: 'ZIP download failed', message: message(result) })
      }
    } catch (error) {
      notifications.show({ color: 'red', title: 'ZIP generation failed', message: message(error) })
    }
  }, [])

  const handleReprintBatch = useCallback(async (batchId) => {
    setPrintingBatch(batchId)
    try {
      const result = await window.invoiceApi.reprintBatch(batchId)
      notifications.show({
        color: result.failed === 0 ? 'green' : 'blue',
        title: 'Batch reprint complete',
        message: `${result.success} succeeded, ${result.failed} failed`
      })
      loadBatches()
    } catch (error) {
      notifications.show({ color: 'red', title: 'Batch reprint failed', message: message(error) })
    } finally {
      setPrintingBatch(null)
    }
  }, [loadBatches])

  const handleRetryFailed = useCallback(async (batchId) => {
    setPrintingBatch(batchId)
    try {
      const result = await window.invoiceApi.retryFailedBatch(batchId)
      notifications.show({
        color: result.failed === 0 ? 'green' : 'blue',
        title: 'Retry failed complete',
        message: `${result.success} succeeded, ${result.failed} failed`
      })
      loadBatches()
    } catch (error) {
      notifications.show({ color: 'red', title: 'Retry failed', message: message(error) })
    } finally {
      setPrintingBatch(null)
    }
  }, [loadBatches])

  if (loading) {
    return (
      <Paper withBorder p="md" radius="sm" style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <Text size="sm" c="dimmed">Loading batches…</Text>
      </Paper>
    )
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  return (
    <Paper withBorder p="md" radius="sm" className="print-history-panel" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Stack gap="sm">
        <Text fw={600} size="lg">Print History</Text>
        <Text size="sm" c="dimmed">
          Previously created print batches. Open a batch to download receipts or reprint.
        </Text>

        <Group justify="space-between" align="center" wrap="nowrap" mb="sm">
          <TextInput
            placeholder="Search batch number"
            aria-label="Search batches"
            value={search}
            onChange={(event) => {
              setSearch(event.currentTarget.value)
              setPage(1)
            }}
            leftSection={<IconSearch size={14} stroke={1.5} />}
            size="xs"
            w={240}
          />
          <Button size="xs" leftSection={<IconRefresh size={14} stroke={1.5} />} onClick={loadBatches}>
            Refresh
          </Button>
        </Group>

        {batches.length === 0 ? (
          <Text size="sm" c="dimmed" py="lg" ta="center">
            {search.trim() ? `No batches match "${search.trim()}"` : 'No batches yet'}
          </Text>
        ) : (
          <>
            <Table highlightOnHover verticalSpacing="xs" horizontalSpacing="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Batch #</Table.Th>
                  <Table.Th>Created</Table.Th>
                  <Table.Th style={{ textAlign: 'center' }}>Total</Table.Th>
                  <Table.Th style={{ textAlign: 'center' }}>Succeeded</Table.Th>
                  <Table.Th style={{ textAlign: 'center' }}>Failed</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th style={{ textAlign: 'right' }}>Actions</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {batches.map((batch) => {
                  const status = batchStatusBadge[batch.status] ?? batchStatusBadge.pending
                  return (
                    <Table.Tr key={batch.id}>
                      <Table.Td>{batch.batchNumber}</Table.Td>
                      <Table.Td>{new Date(batch.createdAt).toLocaleString()}</Table.Td>
                      <Table.Td style={{ textAlign: 'center' }}>{batch.totalReceipts}</Table.Td>
                      <Table.Td style={{ textAlign: 'center' }}>{batch.successfulPrints}</Table.Td>
                      <Table.Td style={{ textAlign: 'center' }}>{batch.failedPrints}</Table.Td>
                      <Table.Td>
                        <span style={{ color: status.color, fontWeight: 600 }}>
                          {status.label}
                        </span>
                      </Table.Td>
                      <Table.Td style={{ textAlign: 'right' }}>
                        <Group gap={4} justify="flex-end" wrap="nowrap">
                          <Button
                            size="xs"
                            variant="subtle"
                            color="blue"
                            disabled={batchLoading === batch.id}
                            loading={batchLoading === batch.id}
                            onClick={() => handleViewBatch(batch.id)}
                          >
                            View
                          </Button>
                          {(batch.status === 'completed' || batch.status === 'partially_failed' || batch.status === 'failed') && (
                            <Button
                              size="xs"
                              variant="subtle"
                              color="green"
                              disabled={printingBatch === batch.id}
                              loading={printingBatch === batch.id}
                              leftSection={<IconDownload size={12} stroke={1.5} />}
                              onClick={() => handleDownloadZip(batch)}
                            >
                              ZIP
                            </Button>
                          )}
                          {(batch.status === 'partially_failed' || batch.status === 'failed') && (
                            <Button
                              size="xs"
                              variant="subtle"
                              color="orange"
                              disabled={printingBatch === batch.id}
                              loading={printingBatch === batch.id}
                              leftSection={<IconPrinter size={12} stroke={1.5} />}
                              onClick={() => handleRetryFailed(batch.id)}
                            >
                              Retry Failed
                            </Button>
                          )}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  )
                })}
              </Table.Tbody>
            </Table>

            <Group justify="space-between" mt="sm" gap="sm">
              <Text size="xs" c="dimmed">
                Page {Math.min(page, totalPages)} of {totalPages}
              </Text>
              {totalPages > 1 && (
                <Pagination
                  total={totalPages}
                  value={Math.min(page, totalPages)}
                  onChange={setPage}
                  size="sm"
                  siblings={1}
                  boundaries={1}
                  withEdges
                />
              )}
            </Group>
          </>
        )}

        {/* Batch details modal */}
        {viewing && (
          <Modal
            opened={Boolean(viewing)}
            onClose={() => setViewing(null)}
            title={`Batch ${viewing.batchNumber}`}
            size={720}
            centered
          >
            <Stack gap="sm">
              <Group justify="space-between" wrap="nowrap">
                <Stack>
                  <Text fw={600} size="sm">Batch details</Text>
                  <Text size="xs" c="dimmed">
                    {viewing.totalReceipts} receipts • {viewing.successfulPrints} succeeded • {viewing.failedPrints} failed
                  </Text>
                </Stack>
                <Group gap="xs">
                  {(viewing.status === 'partially_failed' || viewing.status === 'failed') && (
                    <Button
                      size="xs"
                      variant="subtle"
                      color="orange"
                      disabled={printingBatch === viewing.id}
                      loading={printingBatch === viewing.id}
                      leftSection={<IconPrinter size={12} stroke={1.5} />}
                      onClick={() => handleRetryFailed(viewing.id)}
                    >
                      Retry Failed
                    </Button>
                  )}
                  {(viewing.status === 'completed' || viewing.status === 'partially_failed' || viewing.status === 'failed') && (
                    <Button
                      size="xs"
                      variant="subtle"
                      color="green"
                      disabled={printingBatch === viewing.id}
                      loading={printingBatch === viewing.id}
                      leftSection={<IconDownload size={12} stroke={1.5} />}
                      onClick={() => handleDownloadZip(viewing)}
                    >
                      Download ZIP
                    </Button>
                  )}
                </Group>
              </Group>

              <Table highlightOnHover verticalSpacing="xs">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Reference #</Table.Th>
                    <Table.Th>Date</Table.Th>
                    <Table.Th>Tracking #</Table.Th>
                    <Table.Th>Destination</Table.Th>
                    <Table.Th style={{ textAlign: 'right' }}>Price</Table.Th>
                    <Table.Th style={{ textAlign: 'right' }}>Actions</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {viewing.receipts.map((receipt) => {
                    const destination = [
                      receipt.destinationCity,
                      [receipt.destinationState, receipt.destinationZip].filter(Boolean).join(' ')
                    ].filter(Boolean).join(', ')
                    return (
                      <Table.Tr key={receipt.id}>
                        <Table.Td>{receipt.invoiceNumber}</Table.Td>
                        <Table.Td>{receipt.invoiceDate}</Table.Td>
                        <Table.Td>{receipt.trackingNumber}</Table.Td>
                        <Table.Td>{destination}</Table.Td>
                        <Table.Td style={{ textAlign: 'right' }}>
                          {formatPrice(receipt.total)}
                        </Table.Td>
                        <Table.Td style={{ textAlign: 'right' }}>
                          <Group gap={4} justify="flex-end" wrap="nowrap">
                            <Button
                              size="xs"
                              variant="subtle"
                              color="blue"
                              onClick={() => handleDownloadPdf(receipt)}
                            >
                              <IconDownload size={12} stroke={1.5} />
                            </Button>
                          </Group>
                        </Table.Td>
                      </Table.Tr>
                    )
                  })}
                </Table.Tbody>
              </Table>
            </Stack>
          </Modal>
        )}
      </Stack>
    </Paper>
  )
}

export default PrintHistoryPage
