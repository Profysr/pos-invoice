import { memo, useState } from 'react'
import {
  ActionIcon,
  Checkbox,
  Group,
  Modal,
  Paper,
  Stack,
  Table,
  Text,
  Tooltip
} from '@mantine/core'
import { IconAlertCircle, IconPencil } from '@tabler/icons-react'

export const PreviewTable = memo(function PreviewTable({
  rows,
  selected,
  onToggleRow,
  onEditStart
}) {
  // Error detail modal state: the row whose validation errors are being shown.
  const [errorRow, setErrorRow] = useState(null)

  const showError = (result) => {
    setErrorRow(result)
  }

  const hideError = () => setErrorRow(null)

  return (
    <>
      <Paper withBorder p="md" radius="sm" style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        <Text fw={600} size="sm" mb="sm">
          Receipt Preview
        </Text>
        <Table highlightOnHover verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th style={{ width: 40 }}>✓</Table.Th>
              <Table.Th>Date</Table.Th>
              <Table.Th>Tracking #</Table.Th>
              <Table.Th>Service</Table.Th>
              <Table.Th>Sender</Table.Th>
              <Table.Th>Destination</Table.Th>
              <Table.Th>Exp Delivery</Table.Th>
              <Table.Th style={{ textAlign: 'right' }}>Price</Table.Th>
              <Table.Th style={{ width: 90, textAlign: 'right' }}>Action</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((result) => {
              const entry = result.entry
              const rowNumber = result.rowNumber
              const isSelected = selected.has(rowNumber)
              const destination = [entry.destCity, entry.destState, entry.destZip]
                .filter(Boolean)
                .join(', ')
              return (
                <Table.Tr
                  key={rowNumber}
                  style={{ backgroundColor: result.isValid ? undefined : '#fee2e2' }}
                >
                  <Table.Td>
                    <Checkbox
                      checked={isSelected}
                      onChange={() => onToggleRow(rowNumber)}
                      disabled={!result.isValid}
                      size="xs"
                    />
                  </Table.Td>
                  <Table.Td>{entry.date ?? '-'}</Table.Td>
                  <Table.Td>{entry.trackingNumber ?? '-'}</Table.Td>
                  <Table.Td>{entry.service ?? '-'}</Table.Td>
                  <Table.Td>{entry.senderName ?? '-'}</Table.Td>
                  <Table.Td>{destination}</Table.Td>
                  <Table.Td>{entry.expectedDeliveryDate ?? '-'}</Table.Td>
                  <Table.Td style={{ textAlign: 'right' }}>{entry.price ?? '-'}</Table.Td>
                  <Table.Td>
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      {!result.isValid && (
                        <Tooltip label="Show Error" withArrow>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            size="sm"
                            aria-label={`Show Error ${entry.trackingNumber}`}
                            onClick={() => showError(result)}
                          >
                            <IconAlertCircle size={16} stroke={1.5} />
                          </ActionIcon>
                        </Tooltip>
                      )}
                      <Tooltip label="Edit" withArrow>
                        <ActionIcon
                          variant="subtle"
                          color="gray"
                          size="sm"
                          aria-label={`Edit ${entry.trackingNumber}`}
                          onClick={() => onEditStart(rowNumber)}
                        >
                          <IconPencil size={16} stroke={1.5} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              )
            })}
          </Table.Tbody>
        </Table>
      </Paper>

      {/* Small per-row error detail modal, opened from the "Show Error" button on invalid rows. */}
      {errorRow && (
        <Modal
          opened={true}
          onClose={hideError}
          title={`Row ${errorRow.rowNumber} — Errors`}
          size="400"
          centered
        >
          <Stack p="md" gap="sm">
            <Group wrap="nowrap">
              <IconAlertCircle size={16} stroke={1.5} color="#dc3545" style={{ flexShrink: 0 }} />
              <Text fw={600} size="xs">
                {errorRow.entry.trackingNumber || 'Unknown tracking'}
              </Text>
            </Group>
            <Stack gap="xs">
              {errorRow.errors.map((error, i) => (
                <Paper
                  key={i}
                  p="xs"
                  radius="sm"
                  withBorder
                  style={{ borderLeft: '3px solid #dc3545' }}
                >
                  <Text size="xs">{error}</Text>
                </Paper>
              ))}
            </Stack>
          </Stack>
        </Modal>
      )}
    </>
  )
})
