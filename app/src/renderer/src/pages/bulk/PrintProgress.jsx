import { Button, Group, Progress, Stack, Text } from '@mantine/core'
import { IconX } from '@tabler/icons-react'

export function PrintProgress({ current, total, succeeded, failed, progress, status, onCancel }) {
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
