import { useCallback, useEffect, useMemo, useState } from 'react'
import { useForm } from '@mantine/form'
import { Alert, Button, Flex, Loader, ScrollArea } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconAlertCircle } from '@tabler/icons-react'
import InvoiceForm from '../invoice/InvoiceForm.jsx'
import ReceiptPreview from '../invoice/ReceiptPreview.jsx'
import {
  DEFAULT_CARD_PAYMENT_TYPE,
  makeReceiptData,
  normalizeShippingReceiptDraft,
  sanitizeMoneyInput,
  storedShippingReceiptToDraft,
  toUpperCardText
} from '../../../shared/invoice.js'
import { RECEIPT_FIELD_LABELS, RECEIPT_VALIDATORS } from '../../../shared/invoice-validation.js'
import { PRINT_CONFIG } from '../../../shared/paper.js'

function createId() {
  return (
    globalThis.crypto?.randomUUID?.() ?? `row-${Date.now()}-${Math.random().toString(36).slice(2)}`
  )
}

function localDateParts(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`
  }
}

function createInitialValues(bootstrap) {
  const now = localDateParts()
  return {
    invoiceNumber: bootstrap?.invoiceNumber || '',
    date: now.date,
    time: now.time,
    trackingNumber: '',
    price: '',
    senderName: '',
    senderStreet: '',
    senderCity: '',
    senderState: '',
    senderZip: '',
    senderContact: '',
    senderContactArea: '',
    senderContactPrefix: '',
    senderContactLine: '',
    expectedDeliveryDate: now.date,
    service: 'Prepaid Mail',
    destCity: '',
    destState: '',
    destZip: '',
    weightLb: '',
    weightOz: '',
    cardName: '',
    accountMasked: '',
    approval: '',
    transaction: '',
    aid: '',
    applicationLabel: '',
    cardType: '',
    paymentMethod: DEFAULT_CARD_PAYMENT_TYPE,
    ufn: '',
    receiptNumber: '',
    clerk: ''
  }
}

// function safeMoney(value) {
//   try {
//     return parseMoneyToMinorUnits(value)
//   } catch {
//     return 0
//   }
// }

// Fields whose value is normalized while it is typed.
const FIELD_TRANSFORMS = {
  price: sanitizeMoneyInput,
  applicationLabel: toUpperCardText,
  cardType: toUpperCardText
}

// Text inputs hand over an event, selects hand over the value itself.
function rawFieldValue(value) {
  return value && typeof value === 'object' && 'currentTarget' in value
    ? value.currentTarget.value
    : value
}

// Scroll to the first field that failed validation and focus it.
function focusFirstInvalidField() {
  const field = document.querySelector('input[aria-invalid="true"], textarea[aria-invalid="true"]')
  field?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  field?.focus()
}

export function NewInvoiceEditor({
  bootstrap,
  editInvoice = null,
  onPrint,
  buttonLabel = 'Print'
}) {
  const initialValues = editInvoice
    ? { ...createInitialValues(bootstrap), ...storedShippingReceiptToDraft(editInvoice) }
    : createInitialValues(bootstrap)

  const form = useForm({
    mode: 'controlled',
    initialValues,
    // The same rules the bulk sheet importer uses (src/shared/invoice-validation.js).
    validate: RECEIPT_VALIDATORS,
    // Errors appear when a field is left and on Print; a field that already
    // shows an error is re-checked on every keystroke so it clears as soon as
    // the value is fixed.
    validateInputOnBlur: true,
    enhanceGetInputProps: ({ inputProps, field, form: currentForm }) => ({
      ...inputProps,
      onChange: (value) => {
        const transform = FIELD_TRANSFORMS[field]
        inputProps.onChange(transform ? transform(rawFieldValue(value)) : value)
        if (currentForm.errors[field]) currentForm.validateField(field)
      }
    })
  })

  const [invoiceId, setInvoiceId] = useState(() => editInvoice?.id ?? createId())
  const [printing, setPrinting] = useState(false)

  const receiptData = useMemo(() => makeReceiptData(form.values), [form.values])

  const handlePrint = useCallback(async () => {
    const validation = form.validate()
    if (validation.hasErrors) {
      const fields = Object.keys(validation.errors)
      const labels = fields.map((field) => RECEIPT_FIELD_LABELS[field] ?? field)
      const summary = labels.slice(0, 4).join(', ')
      notifications.show({
        color: 'red',
        title: 'Check the receipt',
        message:
          labels.length > 4
            ? `${summary} and ${labels.length - 4} more field(s) need attention.`
            : `Fix: ${summary}.`
      })
      requestAnimationFrame(focusFirstInvalidField)
      return
    }

    // When a caller supplies onPrint (e.g. bulk edit), hand off the values and skip the actual print. Otherwise print through the app API as before.
    if (onPrint) {
      onPrint(form.getValues())
      return
    }

    let payload
    try {
      payload = normalizeShippingReceiptDraft(form.getValues(), invoiceId)
    } catch (error) {
      notifications.show({
        color: 'red',
        title: 'Receipt is not ready',
        message: error instanceof Error ? error.message : String(error)
      })
      return
    }

    setPrinting(true)
    try {
      const result = await window.invoiceApi.printInvoice(payload)
      if (result.invoice?.id) setInvoiceId(result.invoice.id)

      if (result.print.status === 'succeeded') {
        notifications.show({
          color: 'green',
          title: 'Receipt saved; print job sent',
          message: `${result.print.printerName}: ${result.print.message}`
        })
      } else {
        notifications.show({
          color: 'red',
          title: 'Print failed',
          message: result.print.message
        })
      }
    } catch (error) {
      notifications.show({
        color: 'red',
        title: 'Print failed',
        message: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setPrinting(false)
    }
  }, [form, invoiceId, onPrint])

  return (
    <Flex gap="sm" mih={0} style={{ height: '100%' }}>
      <Flex
        component="section"
        className="app-content-panel"
        p="sm"
        mih={0}
        style={{ flex: '0 0 57%', minWidth: 0, alignSelf: 'stretch' }}
      >
        <InvoiceForm
          form={form}
          title={editInvoice ? 'Edit receipt' : 'New receipt'}
          onPrint={handlePrint}
          printing={printing}
          buttonLabel={buttonLabel}
        />
      </Flex>

      <Flex
        component="section"
        mih={0}
        style={{ flex: '1 1 auto', minWidth: 0, alignSelf: 'stretch' }}
      >
        <ScrollArea style={{ width: '100%' }} offsetScrollbars="y">
          <ReceiptPreview receiptData={receiptData} printer={bootstrap?.printer || PRINT_CONFIG} />
        </ScrollArea>
      </Flex>
    </Flex>
  )
}

function NewInvoicePage({ editInvoice = null }) {
  const [bootstrap, setBootstrap] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    const request = window.invoiceApi?.getBootstrap
      ? window.invoiceApi.getBootstrap()
      : Promise.reject(new Error('The application API is unavailable.'))

    request
      .then((data) => {
        if (active) setBootstrap(data)
      })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : String(loadError))
      })

    return () => {
      active = false
    }
  }, [attempt])

  if (error) {
    return (
      <Alert
        color="red"
        icon={<IconAlertCircle size={16} />}
        title="Could not load the receipt workspace"
      >
        {error}
        <Button
          variant="light"
          size="xs"
          mt="sm"
          onClick={() => {
            setError('')
            setAttempt((value) => value + 1)
          }}
        >
          Retry
        </Button>
      </Alert>
    )
  }

  if (!bootstrap) {
    return (
      <Flex justify="center" align="center" mih={300}>
        <Loader size="sm" />
      </Flex>
    )
  }

  return (
    <NewInvoiceEditor
      key={`${bootstrap.invoiceNumber}-${attempt}-${editInvoice?.id ?? 'new'}`}
      bootstrap={bootstrap}
      editInvoice={editInvoice}
    />
  )
}

export default NewInvoicePage
