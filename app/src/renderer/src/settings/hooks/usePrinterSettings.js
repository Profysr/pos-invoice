import { useCallback, useEffect, useState } from 'react'
import { notifications } from '@mantine/notifications'
import { defaultPrinterProfile } from '../../../../shared/paper.js'

const defaultPrinter = defaultPrinterProfile()

function getErrorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

export function usePrinterSettings(enabled) {
  const [printer, setPrinter] = useState(defaultPrinter)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      if (!window.invoiceApi?.getPrinter) {
        throw new Error('The application API is unavailable.')
      }

      const result = await window.invoiceApi.getPrinter()
      setPrinter(result || defaultPrinter)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (enabled) void load()
  }, [enabled, load])

  const save = useCallback(async (values) => {
    setSaving(true)

    try {
      const saved = await window.invoiceApi.savePrinter(values)
      setPrinter(saved)

      notifications.show({
        color: 'green',
        title: 'Printer settings saved',
        message: 'Your printer settings have been saved.'
      })
    } catch (err) {
      notifications.show({
        color: 'red',
        title: 'Could not save printer settings',
        message: getErrorMessage(err)
      })
    } finally {
      setSaving(false)
    }
  }, [])

  const test = useCallback(async (values) => {
    setTesting(true)

    try {
      const result = await window.invoiceApi.testPrinter(values)

      notifications.show({
        color: result.ok ? 'green' : 'red',
        title: result.ok ? 'Printer test succeeded' : 'Printer test failed',
        message: result.message
      })
    } catch (err) {
      notifications.show({
        color: 'red',
        title: 'Printer test failed',
        message: getErrorMessage(err)
      })
    } finally {
      setTesting(false)
    }
  }, [])

  const listUsbPrinters = useCallback(async () => {
    if (!window.invoiceApi?.listUsbPrinters) {
      throw new Error('The application API is unavailable.')
    }
    return window.invoiceApi.listUsbPrinters()
  }, [])

  return {
    printer,
    loading,
    saving,
    testing,
    error,
    load,
    save,
    test,
    listUsbPrinters
  }
}
