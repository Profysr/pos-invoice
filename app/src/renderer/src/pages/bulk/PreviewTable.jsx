import { memo } from 'react'
import { Checkbox, Paper, Table, Text } from '@mantine/core'

export const PreviewTable = memo(function PreviewTable({ rows, selected, onToggleRow }) {
  return (
    <Paper withBorder p="md" radius="sm" style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
      <Text fw={600} size="sm" mb="sm">
        Receipt Preview
      </Text>
      <Table highlightOnHover verticalSpacing="xs">
        <Table.Thead>
          <Table.Tr>
            <Table.Th style={{ width: 40 }}>✓</Table.Th>
            <Table.Th>Reference #</Table.Th>
            <Table.Th>Date</Table.Th>
            <Table.Th>Tracking #</Table.Th>
            <Table.Th>Destination</Table.Th>
            <Table.Th style={{ textAlign: 'right' }}>Price</Table.Th>
            <Table.Th>Status</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((result) => {
            const entry = result.entry
            const isSelected = selected.has(result.rowNumber)
            const destination = [entry.destCity, entry.destState, entry.destZip]
              .filter(Boolean)
              .join(', ')
            const status = result.isValid
              ? { label: 'Valid', color: 'green' }
              : { label: 'Invalid', color: 'red' }
            return (
              <Table.Tr key={result.rowNumber}>
                <Table.Td>
                  <Checkbox
                    checked={isSelected}
                    onChange={() => onToggleRow(result.rowNumber)}
                    disabled={!result.isValid}
                    size="xs"
                  />
                </Table.Td>
                <Table.Td>{entry.invoiceNumber ?? ''}</Table.Td>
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
              </Table.Tr>
            )
          })}
        </Table.Tbody>
      </Table>
    </Paper>
  )
})
