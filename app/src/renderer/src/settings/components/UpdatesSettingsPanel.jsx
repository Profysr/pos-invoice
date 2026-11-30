import { Alert, Button, Group, Loader, Stack, Text } from '@mantine/core'
import { IconCloudDownload } from '@tabler/icons-react'

function UpdatesSettingsPanel({ status, updateInfo, downloading, error, onCheck, onDownload }) {
  return (
    <Stack gap="md">
      <div>
        <Text fw={600} size="sm">
          Application updates
        </Text>
        <Text size="xs" c="dimmed" mt={4}>
          Check for the latest application improvements and fixes.
        </Text>
      </div>

      {status === 'checking' && (
        <Group gap="xs">
          <Loader size="xs" />
          <Text size="sm" c="dimmed">
            Checking for updates...
          </Text>
        </Group>
      )}

      {status === 'available' && (
        <Alert color="blue" title="Update available">
          Version {updateInfo?.version} is ready to download.
        </Alert>
      )}

      {status === 'uptodate' && (
        <Alert color="green" title="You're up to date">
          You are running the latest application version.
        </Alert>
      )}

      {status === 'error' && (
        <Alert color="red" title="Update operation failed">
          {error}
        </Alert>
      )}

      <Group>
        {status === 'available' ? (
          <Button
            variant="light"
            size="sm"
            leftSection={<IconCloudDownload size={16} />}
            loading={downloading}
            disabled={downloading}
            onClick={onDownload}
          >
            Download & install
          </Button>
        ) : (
          <Button
            variant="light"
            color="gray"
            size="sm"
            leftSection={<IconCloudDownload size={16} />}
            loading={status === 'checking'}
            disabled={status === 'checking' || downloading}
            onClick={onCheck}
          >
            Check for updates
          </Button>
        )}

        {status === 'error' && (
          <Button variant="subtle" onClick={onCheck}>
            Retry
          </Button>
        )}
      </Group>
    </Stack>
  )
}

export default UpdatesSettingsPanel
