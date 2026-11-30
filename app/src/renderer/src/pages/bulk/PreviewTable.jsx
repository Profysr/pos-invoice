import { memo } from 'react'
import { Button, Checkbox, Paper, Table, Text } from '@mantine/core'

export const PreviewTable = memo(function PreviewTable({
  rows,
  selected,
  onToggleRow,
  onEditStart
}) {
  // New files have no reference-number column (the app generates one), so the
  // column is only shown when the file actually carries references.
  const showReference = rows.some((result) => result.entry.invoiceNumber)

  return (
    <Paper withBorder p="md" radius="sm" style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
      <Text fw={600} size="sm" mb="sm">
        Receipt Preview
      </Text>
      <Table highlightOnHover verticalSpacing="xs">
        <Table.Thead>
          <Table.Tr>
            <Table.Th style={{ width: 40 }}>✓</Table.Th>
            {showReference && <Table.Th>Reference #</Table.Th>}
            <Table.Th>Date</Table.Th>
            <Table.Th>Tracking #</Table.Th>
            <Table.Th>Destination</Table.Th>
            <Table.Th style={{ textAlign: 'right' }}>Price</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th style={{ width: 90 }}>Action</Table.Th>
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
            const status = result.isValid
              ? { label: 'Valid', color: 'green' }
              : { label: 'Invalid', color: 'red' }
            return (
              <Table.Tr key={rowNumber}>
                <Table.Td>
                  <Checkbox
                    checked={isSelected}
                    onChange={() => onToggleRow(rowNumber)}
                    disabled={!result.isValid}
                    size="xs"
                  />
                </Table.Td>
                {showReference && <Table.Td>{entry.invoiceNumber ?? ''}</Table.Td>}
                <Table.Td>{entry.date ?? ''}</Table.Td>
                <Table.Td>{entry.trackingNumber ?? ''}</Table.Td>
                <Table.Td>{destination}</Table.Td>
                <Table.Td style={{ textAlign: 'right' }}>{entry.price ?? ''}</Table.Td>
                <Table.Td>
                  <span
                    style={{
                      color: status.color === 'green' ? '#198754' : '#dc3545',
                      fontWeight: 600
                    }}
                  >
                    {status.label}
                  </span>
                </Table.Td>
                <Table.Td>
                  <Button size="xs" onClick={() => onEditStart(rowNumber)} disabled={!result.isValid}>
                    Edit
                  </Button>
                </Table.Td>
              </Table.Tr>
            )
          })}
        </Table.Tbody>
      </Table>
    </Paper>
  )
})
