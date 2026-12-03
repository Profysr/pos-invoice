import { useState } from 'react'
import { Modal } from '@mantine/core'

import SettingsNavigation from './components/SettingsNavigation'
import PrinterSettingsPanel from './components/PrinterSettingsPanel'

import { usePrinterSettings } from './hooks/usePrinterSettings'

function SettingsModal({ opened, onClose }) {
  const [activeTab, setActiveTab] = useState('printer')

  const printerSettings = usePrinterSettings(opened && activeTab === 'printer')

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
        </div>
      </div>
    </Modal>
  )
}

export default SettingsModal
