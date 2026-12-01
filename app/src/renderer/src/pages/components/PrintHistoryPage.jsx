import { useCallback, useEffect, useState } from 'react'
import { useDebouncedValue } from '@mantine/hooks'
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  CloseButton,
  Group,
  Modal,
  Pagination,
  Paper,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import {
  IconAlertCircle,
  IconDownload,
  IconPrinter,
  IconRefresh,
  IconSearch
} from '@tabler/icons-react'
import { buildReceiptDocument, buildReceiptPreviewHtml } from '../../../../shared/receipt.js'
import { formatPrice, makeReceiptData } from '../../../../shared/invoice.js'

const ROWS_PER_PAGE_DEFAULT = 15
const PAGE_SIZE_OPTIONS = ['15', '30', '50', '100'].map((size) => ({
  value: size,
  label: `${size} / page`
}))

const batchStatusBadge = {
  pending: { label: 'Pending', color: 'blue' },
  printing: { label: 'Printing', color: 'blue' },
  completed: { label: 'Completed', color: 'green' },
  partially_failed: { label: 'Partially Failed', color: 'yellow' },
  failed: { label: 'Failed', color: 'red' }
}

const DOWNLOADABLE_STATUSES = ['completed', 'partially_failed', 'failed']
const RETRYABLE_STATUSES = ['partially_failed', 'failed']

function message(error) {
  return error instanceof Error ? error.message : String(error)
}

function PrintHistoryPage() {
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [settledKey, setSettledKey] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(ROWS_PER_PAGE_DEFAULT)
  const [viewing, setViewing] = useState(null)
  const [batchLoading, setBatchLoading] = useState(null)
  const [reprintingBatch, setReprintingBatch] = useState(null)
  const [retryingBatch, setRetryingBatch] = useState(null)
  const [downloadingBatch, setDownloadingBatch] = useState(null)
  const [debouncedSearch, , { flush }] = useDebouncedValue(search, 250)

  // Loading is derived from the request key so the effect never sets state synchronously.
  const requestKey = `${page}|${pageSize}|${debouncedSearch}|${reloadKey}`
  const loading = settledKey !== requestKey

  useEffect(() => {
    let active = true
    const request = window.invoiceApi
      ? window.invoiceApi.listBatches({ page, pageSize, search: debouncedSearch })
      : Promise.reject(new Error('The application API is unavailable.'))

    request
      .then((result) => {
        if (!active) return
        setRows(result.rows)
        setTotal(result.total)
        setLoadError('')
        setSettledKey(requestKey)
        const lastPage = Math.max(1, Math.ceil(result.total / pageSize))
        if (page > lastPage) {
          // The last page was deleted or filtered away; the next fetch owns the loading state.
          setPage(lastPage)
        }
      })
      .catch((loadFailure) => {
        if (!active) return
        setLoadError(message(loadFailure))
        setSettledKey(requestKey)
      })

    return () => {
      active = false
    }
  }, [page, pageSize, debouncedSearch, reloadKey, requestKey])

  const refresh = useCallback(() => setReloadKey((value) => value + 1), [])

  // Keep an open batch modal in sync after a reprint or retry changed the stored batch.
  const reloadViewedBatch = useCallback(
    async (batchId) => {
      if (viewing?.id !== batchId) return
      try {
        setViewing(await window.invoiceApi.getBatch(batchId))
      } catch {
        // Keep the currently displayed batch when the refreshed copy cannot be read.
      }
    },
    [viewing]
  )

  const handleViewBatch = useCallback(async (batchId) => {
    setBatchLoading(batchId)
    try {
      const batch = await window.invoiceApi.getBatch(batchId)
      if (!batch) throw new Error('Batch not found')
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
        notifications.show({
          color: 'red',
          title: 'No printer configured',
          message: 'Configure a printer in Settings.'
        })
        return
      }
      const receiptData = makeReceiptData(invoice)
      const { ops, profile } = buildReceiptDocument({ receiptData, printer })
      const html = buildReceiptPreviewHtml({ ops, profile })

      const fileName = `${invoice.trackingNumber || invoice.invoiceNumber}.pdf`.replace(
        /[^a-zA-Z0-9._-]/g,
        '_'
      )
      const result = await window.invoiceApi.downloadPdf({ html, filename: fileName })

      if (result.canceled) return
      if (!result.ok) {
        notifications.show({ color: 'red', title: 'PDF download failed', message: message(result) })
      }
    } catch (error) {
      notifications.show({ color: 'red', title: 'PDF generation failed', message: message(error) })
    }
  }, [])

  const handleDownloadZip = useCallback(async (batchId) => {
    setDownloadingBatch(batchId)
    try {
      const printer = await window.invoiceApi.getPrinter()
      if (!printer) {
        notifications.show({
          color: 'red',
          title: 'No printer configured',
          message: 'Configure a printer in Settings.'
        })
        return
      }
      // List rows do not carry their receipts, so the batch is loaded before archiving.
      const batch = await window.invoiceApi.getBatch(batchId)
      if (!batch) throw new Error('Batch not found')
      const receipts = []
      for (const receipt of batch.receipts) {
        const receiptData = makeReceiptData(receipt)
        const { ops, profile } = buildReceiptDocument({ receiptData, printer })
        const html = buildReceiptPreviewHtml({ ops, profile })
        const fileName = `${receipt.trackingNumber || receipt.invoiceNumber}.pdf`.replace(
          /[^a-zA-Z0-9._-]/g,
          '_'
        )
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
    } finally {
      setDownloadingBatch(null)
    }
  }, [])

  const handleReprintBatch = useCallback(
    async (batchId) => {
      setReprintingBatch(batchId)
      try {
        const result = await window.invoiceApi.reprintBatch(batchId)
        notifications.show({
          color: result.failed === 0 ? 'green' : 'blue',
          title: 'Batch reprint complete',
          message: `${result.success} succeeded, ${result.failed} failed`
        })
        refresh()
        await reloadViewedBatch(batchId)
      } catch (error) {
        notifications.show({ color: 'red', title: 'Batch reprint failed', message: message(error) })
      } finally {
        setReprintingBatch(null)
      }
    },
    [refresh, reloadViewedBatch]
  )

  const handleRetryFailed = useCallback(
    async (batchId) => {
      setRetryingBatch(batchId)
      try {
        const result = await window.invoiceApi.retryFailedBatch(batchId)
        notifications.show({
          color: result.failed === 0 ? 'green' : 'blue',
          title: 'Retry failed complete',
          message: `${result.success} succeeded, ${result.failed} failed`
        })
        refresh()
        await reloadViewedBatch(batchId)
      } catch (error) {
        notifications.show({ color: 'red', title: 'Retry failed', message: message(error) })
      } finally {
        setRetryingBatch(null)
      }
    },
    [refresh, reloadViewedBatch]
  )

  if (loadError) {
    return (
      <Alert color="red" icon={<IconAlertCircle size={16} />} title="Could not load print history">
        {loadError}
        <Button variant="light" size="xs" mt="sm" onClick={refresh}>
          Retry
        </Button>
      </Alert>
    )
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  return (
    <Paper withBorder p="md" radius="sm">
      <Stack gap="sm">
        <div>
          <Text fw={600} size="lg">
            Batch History
          </Text>
          <Text size="sm" c="dimmed">
            Previously created print batches. Open a batch to download receipts, retry failures or
            reprint.
          </Text>
        </div>

        <Group justify="space-between" align="center" gap="sm" mb="sm" wrap="nowrap">
          <TextInput
            placeholder="Search batch number"
            aria-label="Search batches"
            value={search}
            onChange={(event) => {
              setSearch(event.currentTarget.value)
              setPage(1)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') flush()
            }}
            leftSection={<IconSearch size={16} stroke={1.5} />}
            rightSection={
              search ? (
                <CloseButton
                  size="xs"
                  variant="transparent"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearch('')
                    setPage(1)
                  }}
                />
              ) : undefined
            }
            rightSectionPointerEvents="all"
            loading={loading}
            loadingPosition="left"
            size="xs"
            w={240}
          />
          <Group gap="xs" wrap="nowrap">
            <Select
              size="xs"
              aria-label="Batches per page"
              data={PAGE_SIZE_OPTIONS}
              value={String(pageSize)}
              onChange={(value) => {
                setPageSize(Number(value) || ROWS_PER_PAGE_DEFAULT)
                setPage(1)
              }}
              allowDeselect={false}
              w={92}
            />
            <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
              {total} batch{total === 1 ? '' : 'es'}
            </Text>
            <Button
              size="xs"
              variant="default"
              leftSection={<IconRefresh size={14} stroke={1.5} />}
              onClick={refresh}
              disabled={loading}
            >
              Refresh
            </Button>
          </Group>
        </Group>

        {rows.length === 0 ? (
          <Text size="sm" c="dimmed" py="lg" ta="center">
            {loading
              ? 'Loading batches…'
              : search.trim()
                ? `No batches match "${search.trim()}"`
                : 'No batches yet'}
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
                {rows.map((batch) => {
                  const status = batchStatusBadge[batch.status] ?? batchStatusBadge.pending
                  return (
                    <Table.Tr key={batch.id}>
                      <Table.Td>{batch.batchNumber}</Table.Td>
                      <Table.Td>{new Date(batch.createdAt).toLocaleString()}</Table.Td>
                      <Table.Td style={{ textAlign: 'center' }}>{batch.totalReceipts}</Table.Td>
                      <Table.Td style={{ textAlign: 'center' }}>{batch.successfulPrints}</Table.Td>
                      <Table.Td style={{ textAlign: 'center' }}>{batch.failedPrints}</Table.Td>
                      <Table.Td>
                        <Badge color={status.color} variant="light" size="sm">
                          {status.label}
                        </Badge>
                      </Table.Td>
                      <Table.Td style={{ textAlign: 'right' }}>
                        <Group gap={4} justify="flex-end" wrap="nowrap">
                          <Button
                            size="xs"
                            variant="subtle"
                            color="blue"
                            disabled={Boolean(batchLoading)}
                            loading={batchLoading === batch.id}
                            onClick={() => handleViewBatch(batch.id)}
                          >
                            View
                          </Button>
                          {DOWNLOADABLE_STATUSES.includes(batch.status) && (
                            <Button
                              size="xs"
                              variant="subtle"
                              color="green"
                              disabled={Boolean(downloadingBatch)}
                              loading={downloadingBatch === batch.id}
                              leftSection={<IconDownload size={12} stroke={1.5} />}
                              onClick={() => handleDownloadZip(batch.id)}
                            >
                              ZIP
                            </Button>
                          )}
                          {RETRYABLE_STATUSES.includes(batch.status) && (
                            <Button
                              size="xs"
                              variant="subtle"
                              color="orange"
                              disabled={Boolean(retryingBatch)}
                              loading={retryingBatch === batch.id}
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
        <Modal
          opened={Boolean(viewing)}
          onClose={() => setViewing(null)}
          title={viewing ? `Batch ${viewing.batchNumber}` : 'Batch'}
          size={720}
          centered
        >
          {viewing && (
            <Stack gap="sm">
              <Group justify="space-between" wrap="nowrap">
                <Stack>
                  <Text fw={600} size="sm">
                    Batch details
                  </Text>
                  <Text size="xs" c="dimmed">
                    {viewing.totalReceipts} receipts • {viewing.successfulPrints} succeeded •{' '}
                    {viewing.failedPrints} failed
                  </Text>
                </Stack>
                <Group gap="xs">
                  {DOWNLOADABLE_STATUSES.includes(viewing.status) && (
                    <Button
                      size="xs"
                      variant="subtle"
                      color="blue"
                      disabled={Boolean(reprintingBatch) || Boolean(retryingBatch)}
                      loading={reprintingBatch === viewing.id}
                      leftSection={<IconRefresh size={12} stroke={1.5} />}
                      onClick={() => handleReprintBatch(viewing.id)}
                    >
                      Reprint
                    </Button>
                  )}
                  {RETRYABLE_STATUSES.includes(viewing.status) && (
                    <Button
                      size="xs"
                      variant="subtle"
                      color="orange"
                      disabled={Boolean(reprintingBatch) || Boolean(retryingBatch)}
                      loading={retryingBatch === viewing.id}
                      leftSection={<IconPrinter size={12} stroke={1.5} />}
                      onClick={() => handleRetryFailed(viewing.id)}
                    >
                      Retry Failed
                    </Button>
                  )}
                  {DOWNLOADABLE_STATUSES.includes(viewing.status) && (
                    <Button
                      size="xs"
                      variant="subtle"
                      color="green"
                      disabled={Boolean(downloadingBatch)}
                      loading={downloadingBatch === viewing.id}
                      leftSection={<IconDownload size={12} stroke={1.5} />}
                      onClick={() => handleDownloadZip(viewing.id)}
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
                    ]
                      .filter(Boolean)
                      .join(', ')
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
                            <Tooltip label={`Download ${receipt.invoiceNumber}`} withArrow>
                              <ActionIcon
                                variant="subtle"
                                color="gray"
                                size="sm"
                                aria-label={`Download ${receipt.invoiceNumber}`}
                                onClick={() => handleDownloadPdf(receipt)}
                              >
                                <IconDownload size={16} stroke={1.5} />
                              </ActionIcon>
                            </Tooltip>
                          </Group>
                        </Table.Td>
                      </Table.Tr>
                    )
                  })}
                </Table.Tbody>
              </Table>
            </Stack>
          )}
        </Modal>
      </Stack>
    </Paper>
  )
}

export default PrintHistoryPage
