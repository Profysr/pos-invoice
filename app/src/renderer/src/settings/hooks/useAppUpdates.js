import { useEffect, useState } from 'react'
import { notifications } from '@mantine/notifications'

function getErrorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function upToDateMessage(currentVersion, latestVersion) {
  if (latestVersion && latestVersion !== currentVersion) {
    return `You are running version ${currentVersion}. Latest published version is ${latestVersion}.`
  }
  return `You are running version ${currentVersion}, which is the latest published version.`
}

export function useAppUpdates() {
  const [status, setStatus] = useState('idle')
  const [updateInfo, setUpdateInfo] = useState(null)
  const [currentVersion, setCurrentVersion] = useState('')
  const [latestVersion, setLatestVersion] = useState('')
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const [reason, setReason] = useState('')

  // Show the running version before the first check, so it is never a mystery.
  useEffect(() => {
    const loadVersion = async () => {
      try {
        const info = await window.invoiceApi?.getAppInfo?.()
        if (info?.version) setCurrentVersion(info.version)
      } catch {
        // The next update check reports the version instead.
      }
    }
    loadVersion()
  }, [])

  const checkForUpdates = async () => {
    setStatus('checking')
    setError('')
    setReason('')

    try {
      if (!window.invoiceApi?.checkForUpdates) {
        throw new Error('The application API is unavailable.')
      }

      const result = await window.invoiceApi.checkForUpdates()

      if (result.error) {
        throw new Error(result.error)
      }

      if (result.currentVersion) {
        setCurrentVersion(result.currentVersion)
      }

      if (result.latestVersion) {
        setLatestVersion(result.latestVersion)
      }

      if (result.available) {
        setUpdateInfo(result)
        setStatus('available')
        return
      }

      setUpdateInfo(null)

      if (result.reason) {
        setReason(result.reason)
        setStatus('unavailable')
        notifications.show({
          color: 'yellow',
          title: 'Updates unavailable',
          message: `${result.reason} You are running version ${result.currentVersion}.`
        })
        return
      }

      setStatus('uptodate')
      notifications.show({
        color: 'green',
        title: 'No updates available',
        message: upToDateMessage(result.currentVersion, result.latestVersion)
      })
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
    currentVersion,
    latestVersion,
    downloading,
    error,
    reason,
    checkForUpdates,
    downloadAndInstall
  }
}
