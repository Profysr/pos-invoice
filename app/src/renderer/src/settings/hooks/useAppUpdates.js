import { useState } from 'react'
import { notifications } from '@mantine/notifications'

function getErrorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

export function useAppUpdates() {
  const [status, setStatus] = useState('idle')
  const [updateInfo, setUpdateInfo] = useState(null)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')

  const checkForUpdates = async () => {
    setStatus('checking')
    setError('')

    try {
      if (!window.invoiceApi?.checkForUpdates) {
        throw new Error('The application API is unavailable.')
      }

      const result = await window.invoiceApi.checkForUpdates()

      if (result.error) {
        throw new Error(result.error)
      }

      if (result.available) {
        setUpdateInfo(result)
        setStatus('available')
      } else {
        setUpdateInfo(null)
        setStatus('uptodate')

        notifications.show({
          color: 'green',
          title: 'No updates available',
          message: 'You are on the latest version.'
        })
      }
    } catch (err) {
      setStatus('error')
      setError(getErrorMessage(err))
    }
  }

  const downloadAndInstall = async () => {
    setDownloading(true)
    setError('')

    try {
      if (!window.invoiceApi?.downloadAndInstallUpdate) {
        throw new Error('The application API is unavailable.')
      }

      await window.invoiceApi.downloadAndInstallUpdate()

      notifications.show({
        color: 'green',
        title: 'Installing update',
        message: 'The application will restart to complete the update.'
      })
    } catch (err) {
      setDownloading(false)
      setStatus('error')
      setError(getErrorMessage(err))
    }
  }

  return {
    status,
    updateInfo,
    downloading,
    error,
    checkForUpdates,
    downloadAndInstall
  }
}
