import { useState } from 'react'
import { Button, Group, Radio, SimpleGrid, Stack, Text } from '@mantine/core'
import {
  DEFAULT_RECEIPT_TEMPLATE_ID,
  RECEIPT_TEMPLATES
} from '../../../../shared/receipt-templates.js'

/**
 * Receipt template selection: the layout every new receipt is printed with.
 *
 * The templates themselves live in src/templates and are picked by id, so
 * adding a template later only means adding it to the registry.
 */
function ReceiptTemplateSettingsSection({ templateId, saving = false, onSave }) {
  const [selected, setSelected] = useState(templateId || DEFAULT_RECEIPT_TEMPLATE_ID)

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        onSave(selected)
      }}
    >
      <Stack gap="md">
        <div>
          <Text fw={600} size="sm" mb="xs">
            Receipt template
          </Text>
          <Text size="xs" c="dimmed">
            The layout used for every receipt you print and download.
          </Text>
        </div>

        <Radio.Group value={selected} onChange={setSelected}>
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
            {RECEIPT_TEMPLATES.map((entry) => (
              <Radio.Card
                key={entry.id}
                value={entry.id}
                radius="md"
                className="receipt-template-card"
              >
                <Text fw={600} ta="center">
                  {entry.name}
                </Text>
              </Radio.Card>
            ))}
          </SimpleGrid>
        </Radio.Group>

        <Group justify="flex-end">
          <Button variant="light" size="sm" type="submit" loading={saving}>
            Save
          </Button>
        </Group>
      </Stack>
    </form>
  )
}

export default ReceiptTemplateSettingsSection
