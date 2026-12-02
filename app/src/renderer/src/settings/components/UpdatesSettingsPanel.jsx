import { Alert, Button, Group, Loader, Stack, Text } from '@mantine/core'
import { IconCloudDownload } from '@tabler/icons-react'

function UpdatesSettingsPanel({
  status,
  updateInfo,
  currentVersion,
  latestVersion,
  downloading,
  error,
  reason,
  onCheck,
  onDownload
}) {
  return (
    <Stack gap="md">
      <div>
        <Text fw={600} size="sm">
          Application updates
        </Text>
        <Text size="xs" c="dimmed" mt={4}>
          Check for the latest application improvements and fixes.
        </Text>
        {currentVersion && (
          <Text size="xs" c="dimmed" mt={4}>
            Current version: {currentVersion}
          </Text>
        )}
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
          Version {updateInfo?.version} is ready to download. You are running version{' '}
          {updateInfo?.currentVersion || currentVersion}.
        </Alert>
      )}

      {status === 'uptodate' && (
        <Alert color="green" title={`You're up to date — version ${currentVersion}`}>
          {latestVersion && latestVersion !== currentVersion
            ? `You are running version ${currentVersion}. Latest published version is ${latestVersion}.`
            : `You are running version ${currentVersion}, which is the latest published version.`}
        </Alert>
      )}

      {status === 'unavailable' && (
        <Alert color="yellow" title="Updates unavailable">
          {reason}. You are running version {currentVersion}.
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
