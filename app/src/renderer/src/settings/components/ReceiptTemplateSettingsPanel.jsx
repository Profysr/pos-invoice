import { Alert, Button, Center, Loader } from '@mantine/core'
import { IconAlertCircle } from '@tabler/icons-react'
import ReceiptTemplateSettingsSection from './ReceiptTemplateSettingsSection'

function ReceiptTemplateSettingsPanel({ templateId, loading, error, saving, onRetry, onSave }) {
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
        title="Could not load receipt settings"
      >
        {error}

        <Button variant="light" size="xs" mt="sm" onClick={onRetry}>
          Try again
        </Button>
      </Alert>
    )
  }

  return <ReceiptTemplateSettingsSection templateId={templateId} onSave={onSave} saving={saving} />
}

export default ReceiptTemplateSettingsPanel
