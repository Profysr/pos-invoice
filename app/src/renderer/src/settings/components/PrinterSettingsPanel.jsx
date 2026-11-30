import { Alert, Button, Center, Loader } from '@mantine/core'
import { IconAlertCircle } from '@tabler/icons-react'
import PrinterSettingsSection from './PrinterSettingsSection'

function PrinterSettingsPanel({
  printer,
  loading,
  error,
  saving,
  testing,
  onRetry,
  onSave,
  onTest
}) {
  if (loading) {
    return (
      <Center mih={240}>
        <Loader size="sm" />
      </Center>
    )
  }

  if (error) {
    return (
      <Alert
        color="red"
        icon={<IconAlertCircle size={16} />}
        title="Could not load printer settings"
      >
        {error}

        <Button variant="light" size="xs" mt="sm" onClick={onRetry}>
          Try again
        </Button>
      </Alert>
    )
  }

  return (
    <PrinterSettingsSection
      initialData={printer}
      onSave={onSave}
      onTest={onTest}
      saving={saving}
      testing={testing}
    />
  )
}

export default PrinterSettingsPanel
