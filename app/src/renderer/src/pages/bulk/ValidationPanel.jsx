import { memo } from 'react'
import { Button, Group, Paper, Stack, Text } from '@mantine/core'
import { IconAlertCircle, IconCheck, IconInfoCircle } from '@tabler/icons-react'

export const ValidationPanel = memo(function ValidationPanel({ validation }) {
  if (!validation) return null

  const validRows = validation.rows.filter((r) => r.isValid)
  const invalidRows = validation.rows.filter((r) => !r.isValid)

  return (
    <>
      <Paper withBorder p="md" radius="sm">
        <Group justify="space-between" wrap="nowrap">
          <Stack>
            <Text fw={600} size="sm">
              Validation Summary
            </Text>
            <Text size="xs" c="dimmed">
              {validation.rows.length} entries • {validRows.length} valid • {invalidRows.length}{' '}
              invalid
            </Text>
          </Stack>
          <Group gap="xs">
            {invalidRows.length > 0 && (
              <Button
                size="xs"
                color="red"
                leftSection={<IconAlertCircle size={14} stroke={1.5} />}
              >
                {invalidRows.length} invalid
              </Button>
            )}
            {validRows.length > 0 && (
              <Button size="xs" color="green" leftSection={<IconCheck size={14} stroke={1.5} />}>
                {validRows.length} valid
              </Button>
            )}
          </Group>
        </Group>
      </Paper>

      {/* File-level problems: unreadable file, missing columns, truncated rows. */}
      {validation.errors?.map((error) => (
        <Paper
          key={error}
          withBorder
          p="sm"
          radius="sm"
          style={{ borderLeft: '3px solid #dc3545' }}
        >
          <Group gap="xs" wrap="nowrap" align="flex-start">
            <IconAlertCircle size={16} stroke={1.5} color="#dc3545" style={{ flexShrink: 0 }} />
            <Text size="xs">{error}</Text>
          </Group>
        </Paper>
      ))}

      {validation.warnings?.map((warning) => (
        <Paper
          key={warning}
          withBorder
          p="sm"
          radius="sm"
          style={{ borderLeft: '3px solid #f08c00' }}
        >
          <Group gap="xs" wrap="nowrap" align="flex-start">
            <IconInfoCircle size={16} stroke={1.5} color="#f08c00" style={{ flexShrink: 0 }} />
            <Text size="xs">{warning}</Text>
          </Group>
        </Paper>
      ))}
    </>
  )
})
