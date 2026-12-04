import { useCallback, useState } from 'react'
import { Alert, Box, Button, Divider, Group, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core'
import { useForm } from '@mantine/form'
import { PRINTABLE_CONNECTION_TYPES, PRINT_CONFIG } from '../../../../shared/paper.js'
import { PRINTER_VENDORS } from '../../../../shared/printer-vendors.js'

/**
 * Printer settings: LAN (TCP port 9100) and USB (native node-usb) connections.
 *
 * LAN: raw TCP socket to the printer's IP address (port 9100 by default). No
 * auto-discovery — the user types the IP from the printer's self-test page.
 * USB: native USB via node-usb. Devices are discovered with `usb:list` and
 * selected by vendorId/productId. Virtual COM Port printers are not supported.
 */
function PrinterSettingsSection({ initialData, onSave, onTest, saving = false, testing = false }) {
  const [usbDevices, setUsbDevices] = useState([])
  const [discoveringUsb, setDiscoveringUsb] = useState(false)
  const [usbError, setUsbError] = useState('')

  const vendorName = (id) => PRINTER_VENDORS[id] ?? `0x${id.toString(16)}`

  const deviceLabel = (device) => {
    const name = device.productName || vendorName(device.vendorId)
    return `${name} — 0x${device.vendorId.toString(16)}:0x${device.productId.toString(16)}`
  }

  const form = useForm({
    mode: 'uncontrolled',
    initialValues: {
      name: initialData.name || 'Counter Printer',
      // A legacy profile ('system') can no longer print: start on LAN so the
      // profile can be saved again.
      connectionType: PRINTABLE_CONNECTION_TYPES.includes(initialData.connectionType)
        ? initialData.connectionType
        : 'network',
      networkHost: initialData.networkHost || '',
      networkPort: Number(initialData.networkPort) || 9100,
      usbVendorId: initialData.usbVendorId ?? null,
      usbProductId: initialData.usbProductId ?? null,
      paperWidthMm: String(PRINT_CONFIG.paperWidthMm),
      printableWidthMm: Number(initialData.printableWidthMm) || PRINT_CONFIG.printableWidthMm,
      characterWidth: Number(initialData.characterWidth) || PRINT_CONFIG.characterWidth,
      dotDensity: Number(initialData.dotDensity) || 8,
      encoding: initialData.encoding || 'CP437',
      cutAfterPrint: initialData.cutAfterPrint ?? true,
      partialCut: initialData.partialCut ?? false,
      feedLinesAfterPrint: initialData.feedLinesAfterPrint ?? 2,
      // font: initialData.font ?? 'b',  // font setting disabled
      timeoutMs: Number(initialData.timeoutMs) || 5000
    }
  })

  const discoverUsb = useCallback(async () => {
    setDiscoveringUsb(true)
    setUsbError('')
    try {
      if (!window.invoiceApi?.listUsbPrinters) {
        throw new Error('The application API is unavailable.')
      }
      const devices = await window.invoiceApi.listUsbPrinters()
      setUsbDevices(devices)
      if (devices.length === 0) {
        setUsbError(
          'No USB devices with a writable endpoint found. If the printer is connected but missing, replace its driver with WinUSB (Zadig) — the Epson/Windows print driver hides it from native USB access.'
        )
      }
    } catch (err) {
      setUsbDevices([])
      setUsbError(err instanceof Error ? err.message : String(err))
    } finally {
      setDiscoveringUsb(false)
    }
  }, [])

  const selectUsbDevice = useCallback((device) => {
    form.setFieldValue('usbVendorId', device.vendorId)
    form.setFieldValue('usbProductId', device.productId)
  }, [form])

  const buildProfile = (values) => ({
    ...values,
    ...PRINT_CONFIG,
    // font: values.font,  // font setting disabled
    partialCut: values.partialCut === true || values.partialCut === 'true',
    ...(values.connectionType === 'network'
      ? {
          networkHost: values.networkHost,
          networkPort: values.networkPort,
          usbVendorId: null,
          usbProductId: null
        }
      : {
          networkHost: null,
          networkPort: null,
          usbVendorId: values.usbVendorId,
          usbProductId: values.usbProductId
        }
    )
  })

  const connectionType = form.values.connectionType
  const isUsb = connectionType === 'usb'

  return (
    <form onSubmit={form.onSubmit((values) => onSave(buildProfile(values)))}>
      <Stack gap="md">
        <Box>
          <Text fw={600} size="sm" mb="xs">
            Profile
          </Text>
          <TextInput
            label="Profile name"
            placeholder="Counter Printer"
            key={form.key('name')}
            {...form.getInputProps('name')}
          />
        </Box>

        <Divider />

        <Box>
          <Text fw={600} size="sm" mb="xs">
            Connection
          </Text>
          <Select
            label="Connection type"
            placeholder="Choose how the printer connects"
            data={[
              { value: 'network', label: 'LAN (Ethernet, port 9100)' },
              { value: 'usb', label: 'USB (native)' }
            ]}
            key={form.key('connectionType')}
            {...form.getInputProps('connectionType')}
          />
        </Box>

        {isUsb ? (
          <>
            <Box>
              <Text fw={600} size="sm" mb="xs">
                USB printer
              </Text>
              <Stack gap="sm">
                <Group>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={discoveringUsb}
                    onClick={discoverUsb}
                    leftSection={<span style={{ fontSize: 16 }}>🔍</span>}
                  >
                    {discoveringUsb ? 'Discovering…' : 'Discover USB printers'}
                  </Button>
                </Group>
                {usbDevices.length > 0 && (
                  <Stack gap="xs">
                    <Text size="xs" c="dimmed">
                      Discovered devices (vendorId : productId)
                    </Text>
                    <Select
                      placeholder="Select a USB printer"
                      data={usbDevices.map((d) => ({
                        value: `${d.vendorId}:${d.productId}`,
                        label: deviceLabel(d)
                      }))}
                      value={
                        form.values.usbVendorId != null
                          ? `${form.values.usbVendorId}:${form.values.usbProductId}`
                          : null
                      }
                      onChange={(value) => {
                        const [vendorId, productId] = value.split(':').map(Number)
                        selectUsbDevice({ vendorId, productId })
                      }}
                    />
                    {form.values.usbVendorId != null && (
                      <Text size="xs" c="dimmed">
                        Selected:{' '}
                        {deviceLabel({
                          vendorId: form.values.usbVendorId,
                          productId: form.values.usbProductId
                        })}
                      </Text>
                    )}
                  </Stack>
                )}
                {usbError && (
                  <Alert color="red" title="USB discovery failed">
                    {usbError}
                  </Alert>
                )}
              </Stack>
            </Box>
          </>
        ) : (
          <Box>
            <Text fw={600} size="sm" mb="xs">
              LAN printer (TCP)
            </Text>
            <Stack gap="sm">
              <TextInput
                label="Printer host / IP"
                description="The printer's IP address (read it from the printer's self-test page)"
                placeholder="192.168.1.50"
                required
                key={form.key('networkHost')}
                {...form.getInputProps('networkHost')}
              />
              <NumberInput
                label="Port"
                description="TCP port for raw ESC/POS printing"
                min={1}
                max={65535}
                key={form.key('networkPort')}
                {...form.getInputProps('networkPort')}
              />
            </Stack>
          </Box>
        )}

        <Divider />

        <Box>
          <Text fw={600} size="sm" mb="xs">
            Paper (80 mm only)
          </Text>
          <Text size="xs" c="dimmed">
            80 mm paper, 48 characters per line, 72 mm printable width.
          </Text>
        </Box>

        <Divider />

        <Box>
          <Text fw={600} size="sm" mb="xs">
            Cut mode
          </Text>
          <Select
            label="Full cut (ejects the receipt) or partial cut (leaves a small hinge)"
            data={[
              { value: 'false', label: 'Full cut' },
              { value: 'true', label: 'Partial cut' }
            ]}
            key={form.key('partialCut')}
            {...form.getInputProps('partialCut')}
          />
        </Box>

        {/* Font setting disabled
        <Box>
          <Text fw={600} size="sm" mb="xs">
            Receipt font
          </Text>
          <Text size="xs" c="dimmed">
            Font A is larger (48 chars/line). Font B is smaller (64 chars/line) for a more compact receipt.
          </Text>
          <Select
            label="Receipt font"
            data={[
              { value: 'a', label: 'Font A (larger)' },
              { value: 'b', label: 'Font B (smaller)' }
            ]}
            key={form.key('font')}
            {...form.getInputProps('font')}
          />
        </Box>
        */}

        <Text size="xs" c="dimmed">
          Tests the values above, including unsaved changes. Save them before printing receipts.
        </Text>
        <Group justify="flex-end">
          <Button
            variant="light"
            color="gray"
            size="sm"
            type="button"
            loading={testing}
            onClick={() => void onTest(buildProfile(form.getValues()))}
          >
            Test current settings
          </Button>
          <Button variant="light" size="sm" type="submit" loading={saving}>
            Save
          </Button>
        </Group>
      </Stack>
    </form>
  )
}

export default PrinterSettingsSection
