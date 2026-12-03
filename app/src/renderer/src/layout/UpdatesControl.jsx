import { useEffect, useState } from 'react'
import { Button, Loader, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconRefresh } from '@tabler/icons-react'

const LABELS = {
  idle: 'Check for updates',
  checking: 'Checking…',
  available: 'Download update',
  downloading: 'Downloading…',
  downloaded: 'Restart & install',
  none: 'Check again',
  error: 'Try again',
  inactive: 'Updates unavailable'
}

// Exported for tests: the button's label and whether it can be clicked.
export function updateButtonState(status, progress = 0) {
  return {
    label: status === 'downloading' ? `Downloading ${Math.round(progress)}%` : LABELS[status],
    disabled: status === 'checking' || status === 'downloading' || status === 'inactive'
  }
}

function UpdatesControl({ collapsed = false }) {
  const [status, setStatus] = useState('idle')
  const [version, setVersion] = useState(null)
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    const unsubscribe = window.invoiceApi?.onUpdateStatus?.((payload) => {
      setStatus(payload.status)
      if (payload.version) setVersion(payload.version)
      if (payload.status === 'downloading') setProgress(payload.progress ?? 0)

      // One toast per outcome, all from the event stream: the invoke promise
      // rejects too, so notifying there as well would double up.
      if (payload.status === 'none') {
        notifications.show({
          title: 'No updates available',
          message: `You are running the latest version${
            payload.version ? ` (v${payload.version})` : ''
          }.`,
          color: 'blue'
        })
      } else if (payload.status === 'downloaded') {
        notifications.show({
          title: 'Update ready to install',
          message: `Version ${payload.version} has been downloaded. Restart the app to install it.`,
          color: 'green',
          autoClose: false
        })
      } else if (payload.status === 'error') {
        notifications.show({
          title: 'Update failed',
          message: payload.error || 'Could not reach the update server.',
          color: 'red'
        })
      }
    })
    return unsubscribe || (() => {})
  }, [])

  const handleClick = async () => {
    try {
      if (status === 'available') {
        setStatus('downloading')
        setProgress(0)
        await window.invoiceApi.downloadAndInstall()
      } else if (status === 'downloaded') {
        await window.invoiceApi.installNow()
      } else if (status === 'idle' || status === 'none' || status === 'error') {
        setStatus('checking')
        const result = await window.invoiceApi.checkForUpdates()
        // The updater only runs in a packaged build; outside one nothing was
        // checked, so say so instead of leaving the button on "Checking…".
        if (result && result.active === false) {
          setStatus('inactive')
          if (result.version) setVersion(result.version)
        }
      }
    } catch {
      // The matching "Update failed" toast arrives on the error event; this
      // only keeps the button from getting stuck on "Checking…".
      setStatus((current) =>
        current === 'checking' || current === 'downloading' ? 'error' : current
      )
    }
  }

  const { label, disabled } = updateButtonState(status, progress)
  // The sidebar is collapsed by default, so the version goes in the tooltip.
  const title = version ? `${label} · v${version}` : label

  return (
    <div className="app-updates">
      <Button
        fullWidth
        size="xs"
        variant="light"
        px={collapsed ? 0 : undefined}
        leftSection={status === 'checking' ? <Loader size={14} /> : <IconRefresh size={14} />}
        disabled={disabled}
        onClick={handleClick}
        title={title}
        aria-label={title}
      >
        {collapsed ? null : label}
      </Button>
      {!collapsed && version && (
        <Text size="xs" c="dimmed" ta="center" mt={4}>
          v{version}
        </Text>
      )}
    </div>
  )
}

export default UpdatesControl
