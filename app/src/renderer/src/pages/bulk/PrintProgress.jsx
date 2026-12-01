import { Button, Group, Progress, Stack, Text, Badge } from '@mantine/core'
import { IconX } from '@tabler/icons-react'

const statusLabel = {
  pending: 'Pending',
  printing: 'Printing…',
  succeeded: 'Printed',
  failed: 'Failed'
}

const statusColor = {
  pending: 'gray',
  printing: 'blue',
  succeeded: 'green',
  failed: 'red'
}

export function PrintProgress({ current, total, succeeded, failed, progress, status, onCancel, printQueue, currentPrintingIndex }) {
  return (
    <Stack gap="sm">
      <Group justify="space-between" wrap="nowrap">
        <Text size="sm">
          Printing receipt {current} of {total}
        </Text>
        <Text size="sm">
          {succeeded} succeeded • {failed} failed
        </Text>
      </Group>
      <Progress value={progress} />

      {printQueue.length > 0 && (
        <Stack gap="xs">
          <Text size="xs" fw={600} c="dimmed">
            Queue
          </Text>
          {printQueue.map((row, index) => {
            const isCurrent = index === currentPrintingIndex && status === 'printing'
            return (
              <Group
                key={row.rowNumber}
                gap="xs"
                wrap="nowrap"
                align="center"
                style={{
                  opacity: isCurrent ? 1 : 0.85,
                  fontSize: '0.85rem',
                  paddingLeft: index === currentPrintingIndex ? 4 : 0
                }}
              >
                <Badge
                  size="xs"
                  color={statusColor[row.status]}
                  style={{ width: 20, textAlign: 'center', flexShrink: 0 }}
                >
                  {row.status === 'succeeded' ? '✓' : row.status === 'failed' ? '✗' : row.status === 'printing' ? '↻' : '○'}
                </Badge>
                <Text size="xs" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  Row {row.rowNumber} • {row.entry.trackingNumber || '—'}
                </Text>
                <Badge size="xs" color={statusColor[row.status]}>
                  {statusLabel[row.status]}
                </Badge>
                {isCurrent && <Text size="xs" c="blue">current</Text>}
              </Group>
            )
          })}
        </Stack>
      )}

      {status === 'printing' && (
        <Button
          size="xs"
          color="red"
          onClick={onCancel}
          leftSection={<IconX size={14} stroke={1.5} />}
        >
          Cancel
        </Button>
      )}
    </Stack>
  )
}
