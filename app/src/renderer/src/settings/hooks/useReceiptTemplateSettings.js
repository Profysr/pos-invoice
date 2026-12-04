import { useCallback, useEffect, useState } from 'react'
import { notifications } from '@mantine/notifications'
import { DEFAULT_RECEIPT_TEMPLATE_ID } from '../../../../shared/receipt-templates.js'

function getErrorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

export function useReceiptTemplateSettings(enabled) {
  const [templateId, setTemplateId] = useState(DEFAULT_RECEIPT_TEMPLATE_ID)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // The state updates land in the promise callbacks, so the effect below never sets state synchronously.
  const request = useCallback(() => {
    const result = window.invoiceApi?.getReceiptTemplate
      ? window.invoiceApi.getReceiptTemplate()
      : Promise.reject(new Error('The application API is unavailable.'))

    result
      .then((value) => {
        setTemplateId(value || DEFAULT_RECEIPT_TEMPLATE_ID)
        setError('')
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (enabled) request()
  }, [enabled, request])

  const retry = useCallback(() => {
    setLoading(true)
    request()
  }, [request])

  const save = useCallback(async (id) => {
    setSaving(true)

    try {
      const saved = await window.invoiceApi.saveReceiptTemplate(id)
      setTemplateId(saved)

      notifications.show({
        color: 'green',
        title: 'Receipt template saved',
        message: 'New receipts will use the selected template.'
      })
    } catch (err) {
      notifications.show({
        color: 'red',
        title: 'Could not save the receipt template',
        message: getErrorMessage(err)
      })
    } finally {
      setSaving(false)
    }
  }, [])

  return {
    templateId,
    loading,
    saving,
    error,
    retry,
    save
  }
}
