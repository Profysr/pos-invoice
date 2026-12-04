import {
  Button,
  Divider,
  Fieldset,
  Flex,
  Group,
  ScrollArea,
  Select,
  Stack,
  Text,
  TextInput,
  Title
} from '@mantine/core'
import { Fragment } from 'react'
import { IconPrinter } from '@tabler/icons-react'
import { SHIPPING_SERVICES } from '../../../shared/shipping-services.js'
import { US_STATE_OPTIONS } from '../../../shared/us-states.js'
import { CARD_PAYMENT_TYPES } from '../../../shared/invoice.js'

// Descriptions are kept in the field config for reference but are not rendered yet.
const SHOW_DESCRIPTIONS = false

// Strips non-digits and truncates; used by the disabled shipping-contact fields.
const digitsOnly = (value, max) => value.replace(/\D/g, '').slice(0, max)

const FIELDS = {
  senderName: {
    label: 'Sender name',
    placeholder: 'DE MOSS',
    required: true,
    style: { flex: '1 1 200px' }
  },
  senderStreet: {
    label: 'Street address',
    placeholder: '5800 Corporate Dr',
    required: true,
    style: { flex: '2 1 240px' }
  },
  senderCity: {
    label: 'City',
    placeholder: 'Houston',
    description: 'Sender city',
    required: true,
    style: { flex: '1 1 160px' }
  },
  senderState: {
    component: Select,
    label: 'State',
    data: US_STATE_OPTIONS,
    description: '2-letter US state code',
    searchable: true,
    allowDeselect: false,
    required: true,
    style: { flex: '1 1 180px' }
  },
  senderZip: {
    label: 'ZIP code',
    placeholder: '77036',
    description: '12345 or 12345-1234',
    inputMode: 'numeric',
    required: true,
    style: { flex: '1 1 120px' }
  },
  senderContactArea: {
    label: 'Area code',
    placeholder: '800',
    inputMode: 'numeric',
    maxLength: 3,
    style: { flex: '1 1 100px' },
    onChange: (form) => (event) =>
      form.setFieldValue('senderContactArea', digitsOnly(event.currentTarget.value, 3))
  },
  senderContactPrefix: {
    label: 'Prefix',
    placeholder: '275',
    inputMode: 'numeric',
    maxLength: 3,
    style: { flex: '1 1 100px' },
    onChange: (form) => (event) =>
      form.setFieldValue('senderContactPrefix', digitsOnly(event.currentTarget.value, 3))
  },
  senderContactLine: {
    label: 'Line number',
    placeholder: '8777',
    inputMode: 'numeric',
    maxLength: 4,
    style: { flex: '1 1 120px' },
    onChange: (form) => (event) =>
      form.setFieldValue('senderContactLine', digitsOnly(event.currentTarget.value, 4))
  },
  service: {
    component: Select,
    label: 'Service',
    data: SHIPPING_SERVICES,
    allowDeselect: false,
    required: true,
    style: { flex: '1 1 220px' }
  },
  date: {
    label: 'Date',
    type: 'date',
    required: true,
    style: { flex: '1 1 220px' }
  },
  time: {
    label: 'Time',
    type: 'time',
    required: true,
    style: { flex: '1 1 220px' }
  },
  trackingNumber: {
    label: 'Tracking number',
    placeholder: '9201990367007536409945',
    description: 'Letters and digits only',
    required: true,
    style: { flex: '2 1 280px' }
  },
  price: {
    label: 'Price',
    placeholder: '65.22',
    description: 'Up to two decimals',
    inputMode: 'decimal',
    required: true,
    style: { flex: '1 1 220px' }
  },
  destCity: {
    label: 'Destination city',
    placeholder: 'DANBURY',
    description: 'Street Address where the package is delivered',
    required: true,
    style: { flex: '1 1 180px' }
  },
  destState: {
    component: Select,
    label: 'State',
    data: US_STATE_OPTIONS,
    description: '2-letter US state code',
    searchable: true,
    allowDeselect: false,
    required: true,
    style: { flex: '1 1 180px' }
  },
  destZip: {
    label: 'ZIP code',
    placeholder: '06810',
    description: 'formats12345 or 12345-1234',
    inputMode: 'numeric',
    required: true,
    style: { flex: '1 1 120px' }
  },
  weightLb: {
    label: 'Weight (lb)',
    placeholder: '14',
    inputMode: 'numeric',
    style: { flex: '1 1 100px' }
  },
  weightOz: {
    label: 'Weight (oz)',
    placeholder: '6',
    description: '0 to 15',
    inputMode: 'decimal',
    style: { flex: '1 1 110px' }
  },
  expectedDeliveryDate: {
    label: 'Expected delivery',
    type: 'date'
  },
  paymentMethod: {
    component: Select,
    label: 'Payment type',
    description: 'Printed as "<type> Card Remit"',
    data: CARD_PAYMENT_TYPES,
    allowDeselect: false,
    required: true,
    style: { flex: '1 1 160px' }
  },
  cardName: {
    label: 'Card name',
    description: 'Card Holder Name, e.g. John Smith"',
    placeholder: 'MasterCard',
    style: { flex: '1 1 180px' }
  },
  accountMasked: {
    label: 'Account #',
    placeholder: '1234567890122786',
    description: 'Masked on the receipt',
    style: { flex: '2 1 240px' }
  },
  approval: {
    label: 'Approval #',
    placeholder: '89905P',
    style: { flex: '1 1 140px' }
  },
  transaction: {
    label: 'Transaction #',
    placeholder: '614',
    style: { flex: '1 1 120px' }
  },
  aid: {
    label: 'AID',
    placeholder: 'A0000000041010',
    style: { flex: '2 1 220px' }
  },
  applicationLabel: {
    label: 'Application label',
    placeholder: 'MASTERCARD',
    description: 'Stored in uppercase',
    style: { flex: '1 1 180px' }
  },
  cardType: {
    label: 'Card type',
    placeholder: 'MASTERCARD',
    description: 'Stored in uppercase',
    style: { flex: '1 1 180px' }
  },
  ufn: {
    label: 'UFN',
    placeholder: '055445-0660',
    style: { flex: '1 1 160px' }
  },
  receiptNumber: {
    label: 'Receipt #',
    placeholder: '840-59560144-1-8467728-2',
    style: { flex: '2 1 240px' }
  },
  clerk: {
    label: 'Clerk',
    placeholder: '09',
    style: { flex: '1 1 100px' }
  }
}

const SECTIONS = [
  {
    title: 'Sender Address',
    className: 'form-section',
    titleClassName: 'form-section-title',
    stack: {},
    blocks: [
      { type: 'row', fields: ['senderName', 'senderStreet'] },
      { type: 'row', fields: ['senderCity', 'senderState', 'senderZip'] },
      {
        // The sender phone is no longer printed: the receipt shows a hardcoded
        // www.usps.com in its place. Set disabled: false to restore the fields.
        type: 'fieldset',
        legend: 'Shipping contact (optional)',
        variant: 'default',
        disabled: true,
        fields: ['senderContactArea', 'senderContactPrefix', 'senderContactLine']
      }
    ]
  },
  {
    title: 'Shipment',
    className: 'form-section',
    titleClassName: 'form-section-title',
    blocks: [{ type: 'row', fields: ['service', 'date', 'time', 'trackingNumber', 'price'] }]
  },
  {
    title: 'Destination & Package',
    className: 'form-section',
    titleClassName: 'form-section-title',
    stack: {},
    blocks: [
      { type: 'row', fields: ['destCity', 'destState', 'destZip'] },
      {
        type: 'fieldset',
        legend: 'Package weight (optional)',
        variant: 'default',
        fields: ['weightLb', 'weightOz']
      },
      { type: 'fields', fields: ['expectedDeliveryDate'] }
    ]
  },
  {
    dividerBefore: true,
    title: 'Payment',
    stack: { mt: 6 },
    blocks: [
      { type: 'row', fields: ['paymentMethod', 'cardName', 'accountMasked'] },
      { type: 'row', fields: ['approval', 'transaction', 'aid'] },
      { type: 'row', fields: ['applicationLabel', 'cardType'] }
    ]
  },
  {
    dividerBefore: true,
    title: 'Receipt details',
    blocks: [{ type: 'row', props: { mt: 6 }, fields: ['ufn', 'receiptNumber', 'clerk'] }]
  }
]

function FormField({ name, form }) {
  const { component: Component = TextInput, description, onChange, ...props } = FIELDS[name]
  return (
    <Component
      {...props}
      {...form.getInputProps(name)}
      {...(SHOW_DESCRIPTIONS && description ? { description } : {})}
      {...(onChange ? { onChange: onChange(form) } : {})}
    />
  )
}

function renderBlock(block, form, key) {
  const fields = block.fields.map((name) => (
    <FormField key={form.key(name)} name={name} form={form} />
  ))
  if (block.type === 'fieldset') {
    return (
      <Fieldset key={key} legend={block.legend} variant={block.variant}>
        <Group gap="xs" wrap="wrap">
          {fields}
        </Group>
      </Fieldset>
    )
  }
  if (block.type === 'row') {
    return (
      <Flex key={key} gap="xs" wrap="wrap" {...block.props}>
        {fields}
      </Flex>
    )
  }
  return <Fragment key={key}>{fields}</Fragment>
}

function InvoiceForm({
  form,
  title = 'New receipt',
  onPrint,
  printing = false,
  buttonLabel = 'Print'
}) {
  return (
    <form
      onSubmit={(event) => event.preventDefault()}
      noValidate
      style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}
    >
      <Group justify="space-between" align="flex-start" gap="sm" mb="sm" wrap="nowrap">
        <div>
          <Title order={3}>{title}</Title>
          <Text size="xs" c="dimmed">
            Review the receipt preview, then print.
          </Text>
        </div>
        <Button
          type="button"
          leftSection={<IconPrinter size={16} />}
          onClick={onPrint}
          loading={printing}
        >
          {buttonLabel}
        </Button>
      </Group>

      <ScrollArea flex={1} mih={0} offsetScrollbars="y" scrollbarSize={8}>
        <Stack gap="md">
          {SECTIONS.map((section) => {
            const blocks = section.blocks
              .filter((block) => !block.disabled)
              .map((block, index) => renderBlock(block, form, index))
            return (
              <Fragment key={section.title}>
                {section.dividerBefore ? <Divider /> : null}
                <section className={section.className}>
                  <Title order={4} className={section.titleClassName}>
                    {section.title}
                  </Title>
                  {section.stack ? (
                    <Stack gap="xs" {...section.stack}>
                      {blocks}
                    </Stack>
                  ) : (
                    blocks
                  )}
                </section>
              </Fragment>
            )
          })}
        </Stack>
      </ScrollArea>
    </form>
  )
}

export default InvoiceForm
