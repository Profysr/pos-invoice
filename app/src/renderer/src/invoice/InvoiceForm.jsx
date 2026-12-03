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
import { IconPrinter } from '@tabler/icons-react'
import { SHIPPING_SERVICES } from '../../../shared/shipping-services.js'
import { US_STATE_OPTIONS } from '../../../shared/us-states.js'
import { CARD_PAYMENT_TYPES, sanitizeMoneyInput, toUpperCardText } from '../../../shared/invoice.js'

function InvoiceForm({ form, title = 'New receipt', onPrint, printing = false, buttonLabel = 'Print' }) {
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
          <section className="form-section">
            <Title order={4} className="form-section-title">
              Sender Address
            </Title>
            <Stack gap="xs">
              <Flex gap="xs" wrap="wrap">
                <TextInput
                  label="Sender name"
                  placeholder="DE MOSS"
                  required
                  style={{ flex: '1 1 200px' }}
                  key={form.key('senderName')}
                  {...form.getInputProps('senderName')}
                />
                <TextInput
                  label="Street address"
                  placeholder="5800 Corporate Dr"
                  required
                  style={{ flex: '2 1 240px' }}
                  key={form.key('senderStreet')}
                  {...form.getInputProps('senderStreet')}
                />
              </Flex>
              <Flex gap="xs" wrap="wrap">
                <TextInput
                  label="City"
                  placeholder="Houston"
                  required
                  style={{ flex: '1 1 160px' }}
                  key={form.key('senderCity')}
                  {...form.getInputProps('senderCity')}
                />
                <Select
                  label="State"
                  data={US_STATE_OPTIONS}
                  searchable
                  allowDeselect={false}
                  required
                  style={{ flex: '1 1 180px' }}
                  key={form.key('senderState')}
                  {...form.getInputProps('senderState')}
                />
                <TextInput
                  label="ZIP code"
                  placeholder="77036"
                  description="12345 or 12345-1234"
                  inputMode="numeric"
                  required
                  style={{ flex: '1 1 120px' }}
                  key={form.key('senderZip')}
                  {...form.getInputProps('senderZip')}
                />
              </Flex>
              {/* The sender phone is no longer printed: the receipt shows a hardcoded
                  www.usps.com in its place. Uncomment to restore the field.
                <Fieldset legend="Shipping contact (optional)" variant="default">
                  <Group gap="xs" wrap="wrap">
                    <TextInput
                      label="Area code"
                      placeholder="800"
                      inputMode="numeric"
                      maxLength={3}
                      style={{ flex: '1 1 100px' }}
                      key={form.key('senderContactArea')}
                      {...form.getInputProps('senderContactArea')}
                      onChange={(event) =>
                        form.setFieldValue(
                          'senderContactArea',
                          digitsOnly(event.currentTarget.value, 3)
                        )
                      }
                    />
                    <TextInput
                      label="Prefix"
                      placeholder="275"
                      inputMode="numeric"
                      maxLength={3}
                      style={{ flex: '1 1 100px' }}
                      key={form.key('senderContactPrefix')}
                      {...form.getInputProps('senderContactPrefix')}
                      onChange={(event) =>
                        form.setFieldValue(
                          'senderContactPrefix',
                          digitsOnly(event.currentTarget.value, 3)
                        )
                      }
                    />
                    <TextInput
                      label="Line number"
                      placeholder="8777"
                      inputMode="numeric"
                      maxLength={4}
                      style={{ flex: '1 1 120px' }}
                      key={form.key('senderContactLine')}
                      {...form.getInputProps('senderContactLine')}
                      onChange={(event) =>
                        form.setFieldValue(
                          'senderContactLine',
                          digitsOnly(event.currentTarget.value, 4)
                        )
                      }
                    />
                  </Group>
                </Fieldset>
              */}
            </Stack>
          </section>

          <section className="form-section">
            <Title order={4} className="form-section-title">
              Shipment
            </Title>
            <Flex gap="xs" wrap="wrap">
              <Select
                label="Service"
                data={SHIPPING_SERVICES}
                allowDeselect={false}
                required
                style={{ flex: '1 1 180px' }}
                key={form.key('service')}
                {...form.getInputProps('service')}
              />
              <TextInput
                label="Date"
                type="date"
                required
                style={{ flex: '1 1 140px' }}
                key={form.key('date')}
                {...form.getInputProps('date')}
              />
              <TextInput
                label="Time"
                type="time"
                required
                style={{ flex: '1 1 110px' }}
                key={form.key('time')}
                {...form.getInputProps('time')}
              />
              <TextInput
                label="Tracking number"
                placeholder="9201990367007536409945"
                description="Letters and digits only"
                required
                style={{ flex: '2 1 220px' }}
                key={form.key('trackingNumber')}
                {...form.getInputProps('trackingNumber')}
              />
              <TextInput
                label="Price"
                placeholder="65.22"
                description="Up to two decimals"
                inputMode="decimal"
                required
                style={{ flex: '1 1 110px' }}
                key={form.key('price')}
                {...form.getInputProps('price')}
                onChange={(event) =>
                  form.setFieldValue('price', sanitizeMoneyInput(event.currentTarget.value))
                }
              />
            </Flex>
          </section>

          <section className="form-section">
            <Title order={4} className="form-section-title">
              Destination & Package
            </Title>
            <Stack gap="xs">
              <Flex gap="xs" wrap="wrap">
                <TextInput
                  label="Destination city"
                  placeholder="DANBURY"
                  required
                  style={{ flex: '1 1 180px' }}
                  key={form.key('destCity')}
                  {...form.getInputProps('destCity')}
                />
                <Select
                  label="State"
                  data={US_STATE_OPTIONS}
                  searchable
                  allowDeselect={false}
                  required
                  style={{ flex: '1 1 180px' }}
                  key={form.key('destState')}
                  {...form.getInputProps('destState')}
                />
                <TextInput
                  label="ZIP code"
                  placeholder="06810"
                  description="12345 or 12345-1234"
                  inputMode="numeric"
                  required
                  style={{ flex: '1 1 120px' }}
                  key={form.key('destZip')}
                  {...form.getInputProps('destZip')}
                />
              </Flex>
              <Fieldset legend="Package weight (optional)" variant="default">
                <Group gap="xs" wrap="wrap">
                  <TextInput
                    label="Weight (lb)"
                    placeholder="14"
                    inputMode="numeric"
                    style={{ flex: '1 1 100px' }}
                    key={form.key('weightLb')}
                    {...form.getInputProps('weightLb')}
                  />
                  <TextInput
                    label="Weight (oz)"
                    placeholder="6"
                    description="0 to 15"
                    inputMode="decimal"
                    style={{ flex: '1 1 110px' }}
                    key={form.key('weightOz')}
                    {...form.getInputProps('weightOz')}
                  />
                </Group>
              </Fieldset>
              <TextInput
                label="Expected delivery"
                type="date"
                key={form.key('expectedDeliveryDate')}
                {...form.getInputProps('expectedDeliveryDate')}
              />
            </Stack>
          </section>

          <Divider />

          <section>
            <Title order={4}>Payment</Title>
            <Stack gap="xs" mt={6}>
              <Flex gap="xs" wrap="wrap">
                <Select
                  label="Payment type"
                  description={'Printed as "<type> Card Remit"'}
                  data={CARD_PAYMENT_TYPES}
                  allowDeselect={false}
                  required
                  style={{ flex: '1 1 160px' }}
                  key={form.key('paymentMethod')}
                  {...form.getInputProps('paymentMethod')}
                />
                <TextInput
                  label="Card name"
                  placeholder="MasterCard"
                  style={{ flex: '1 1 180px' }}
                  key={form.key('cardName')}
                  {...form.getInputProps('cardName')}
                />
                <TextInput
                  label="Account #"
                  placeholder="XXXXXXXXXXXX2786"
                  style={{ flex: '2 1 240px' }}
                  key={form.key('accountMasked')}
                  {...form.getInputProps('accountMasked')}
                />
              </Flex>
              <Flex gap="xs" wrap="wrap">
                <TextInput
                  label="Approval #"
                  placeholder="89905P"
                  style={{ flex: '1 1 140px' }}
                  key={form.key('approval')}
                  {...form.getInputProps('approval')}
                />
                <TextInput
                  label="Transaction #"
                  placeholder="614"
                  style={{ flex: '1 1 120px' }}
                  key={form.key('transaction')}
                  {...form.getInputProps('transaction')}
                />
                <TextInput
                  label="AID"
                  placeholder="A0000000041010"
                  style={{ flex: '2 1 220px' }}
                  key={form.key('aid')}
                  {...form.getInputProps('aid')}
                />
              </Flex>
              <Flex gap="xs" wrap="wrap">
                <TextInput
                  label="Application label"
                  placeholder="MASTERCARD"
                  description="Stored in uppercase"
                  style={{ flex: '1 1 180px' }}
                  key={form.key('applicationLabel')}
                  {...form.getInputProps('applicationLabel')}
                  onChange={(event) =>
                    form.setFieldValue(
                      'applicationLabel',
                      toUpperCardText(event.currentTarget.value)
                    )
                  }
                />
                <TextInput
                  label="Card type"
                  placeholder="MASTERCARD"
                  description="Stored in uppercase"
                  style={{ flex: '1 1 180px' }}
                  key={form.key('cardType')}
                  {...form.getInputProps('cardType')}
                  onChange={(event) =>
                    form.setFieldValue('cardType', toUpperCardText(event.currentTarget.value))
                  }
                />
              </Flex>
            </Stack>
          </section>

          <Divider />

          <section>
            <Title order={4}>Receipt details</Title>
            <Flex gap="xs" wrap="wrap" mt={6}>
              <TextInput
                label="UFN"
                placeholder="055445-0660"
                style={{ flex: '1 1 160px' }}
                key={form.key('ufn')}
                {...form.getInputProps('ufn')}
              />
              <TextInput
                label="Receipt #"
                placeholder="840-59560144-1-8467728-2"
                style={{ flex: '2 1 240px' }}
                key={form.key('receiptNumber')}
                {...form.getInputProps('receiptNumber')}
              />
              <TextInput
                label="Clerk"
                placeholder="09"
                style={{ flex: '1 1 100px' }}
                key={form.key('clerk')}
                {...form.getInputProps('clerk')}
              />
            </Flex>
          </section>
        </Stack>
      </ScrollArea>
    </form>
  )
}

export default InvoiceForm
