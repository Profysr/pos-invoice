import { useState } from 'react'
import { Modal } from '@mantine/core'

import SettingsNavigation from './components/SettingsNavigation'
import PrinterSettingsPanel from './components/PrinterSettingsPanel'
import ReceiptTemplateSettingsPanel from './components/ReceiptTemplateSettingsPanel'

import { usePrinterSettings } from './hooks/usePrinterSettings'
import { useReceiptTemplateSettings } from './hooks/useReceiptTemplateSettings'

function SettingsModal({ opened, onClose }) {
  const [activeTab, setActiveTab] = useState('printer')

  const printerSettings = usePrinterSettings(opened && activeTab === 'printer')
  const receiptSettings = useReceiptTemplateSettings(opened && activeTab === 'receipt')

  const handleClose = () => {
    onClose()
  }

  return (
    <Modal
      opened={opened}
      onClose={handleClose}
      title="Settings"
      size={720}
      centered
      withCloseButton
      classNames={{ body: 'settings-modal-body' }}
    >
      <div className="settings-modal-layout">
        <SettingsNavigation activeTab={activeTab} onChange={setActiveTab} />

        <div className="settings-section-area">
          {activeTab === 'printer' ? (
            <section
              id="settings-panel-printer"
              role="tabpanel"
              aria-labelledby="settings-tab-printer"
            >
              <PrinterSettingsPanel
                {...printerSettings}
                onRetry={printerSettings.load}
                onSave={printerSettings.save}
                onTest={printerSettings.test}
              />
            </section>
          ) : (
            <section
              id="settings-panel-receipt"
              role="tabpanel"
              aria-labelledby="settings-tab-receipt"
            >
              <ReceiptTemplateSettingsPanel
                {...receiptSettings}
                onRetry={receiptSettings.retry}
                onSave={receiptSettings.save}
              />
            </section>
          )}
        </div>
      </div>
    </Modal>
  )
}

export default SettingsModal
