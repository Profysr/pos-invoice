import { Stack } from '@mantine/core'
import SavedInvoicesPage from './components/SavedInvoicesPage'
import PrintHistoryPage from './components/PrintHistoryPage'

/**
 * Merged history page: shows both Saved Invoices and Print Batches
 * as separate tables in one place.
 */
function HistoryPage({ onEdit }) {
  return (
    <Stack gap="md" style={{ height: '100%', overflowY: 'auto' }}>
      <SavedInvoicesPage onEdit={onEdit} />
      <PrintHistoryPage />
    </Stack>
  )
}

export default HistoryPage
