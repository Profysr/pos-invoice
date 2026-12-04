import { Button, Group, Paper, Progress, Stack, Text, Badge } from '@mantine/core'
import { IconRefresh, IconX } from '@tabler/icons-react'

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

const statusMark = {
  pending: '○',
  printing: '↻',
  succeeded: '✓',
  failed: '✗'
}

export function PrintProgress({
  current,
  total,
  succeeded,
  failed,
  progress,
  status,
  cancelling,
  queue,
  currentPrintingIndex,
  onCancel,
  onRetry
}) {
  const running = status === 'printing'

  return (
    <Paper withBorder p="md" radius="sm">
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap">
          <Text fw={600} size="sm">
            {running ? (cancelling ? 'Cancelling…' : 'Printing receipts') : 'Print results'}
          </Text>
          <Text size="sm">
            {succeeded} printed • {failed} failed
          </Text>
        </Group>

        <Progress value={progress} animated={running} />

        <Text size="xs" c="dimmed" style={{ wordBreak: 'break-all' }}>
          {running ? `Receipt ${current} of ${total}` : `Finished: ${succeeded} of ${total} printed`}
        </Text>

        {queue.length > 0 && (
          <Stack gap="xs" style={{ maxHeight: 220, overflowY: 'auto' }}>
            <Text size="xs" fw={600} c="dimmed">
              Queue
            </Text>
            {queue.map((row, index) => {
              const isCurrent = index === currentPrintingIndex && running
              return (
                <Group
                  key={row.rowNumber}
                  gap="xs"
                  wrap="nowrap"
                  align="center"
                  style={{
                    opacity: row.status === 'pending' ? 0.7 : 1,
                    fontSize: '0.85rem'
                  }}
                >
                  <Badge
                    size="xs"
                    color={statusColor[row.status]}
                    style={{ width: 20, textAlign: 'center', flexShrink: 0 }}
                  >
                    {statusMark[row.status]}
                  </Badge>
                  <Text
                    size="xs"
                    style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    Row {row.rowNumber} • {row.entry?.trackingNumber || '—'}
                  </Text>
                  {row.error && (
                    <Text size="xs" c="red" style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {row.error}
                    </Text>
                  )}
                  <Badge size="xs" color={statusColor[row.status]}>
                    {statusLabel[row.status]}
                  </Badge>
                  {isCurrent && <Text size="xs" c="blue">current</Text>}
                </Group>
              )
            })}
          </Stack>
        )}

        {running && (
          <Button
            size="xs"
            color="red"
            onClick={onCancel}
            disabled={cancelling}
            leftSection={<IconX size={14} stroke={1.5} />}
            style={{ flexShrink: 0 }}
          >
            {cancelling ? 'Cancelling…' : 'Cancel'}
          </Button>
        )}

        {!running && (
          <Group gap="xs">
            {failed > 0 && onRetry && (
              <Button
                size="xs"
                color="red"
                onClick={onRetry}
                leftSection={<IconRefresh size={14} stroke={1.5} />}
              >
                Retry {failed} failed
              </Button>
            )}
            {onCancel && (
              <Button size="xs" variant="subtle" color="gray" onClick={onCancel}>
                Clear
              </Button>
            )}
          </Group>
        )}
      </Stack>
    </Paper>
  )
}
