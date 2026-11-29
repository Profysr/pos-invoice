import { useState } from 'react'
import { Modal } from '@mantine/core'

import SettingsNavigation from './components/SettingsNavigation'
import PrinterSettingsPanel from './components/PrinterSettingsPanel'
import UpdatesSettingsPanel from './components/UpdatesSettingsPanel'

import { usePrinterSettings } from './hooks/usePrinterSettings'
import { useAppUpdates } from './hooks/useAppUpdates'

function SettingsModal({ opened, onClose }) {
  const [activeTab, setActiveTab] = useState('printer')

  const printerSettings = usePrinterSettings(opened && activeTab === 'printer')

  const appUpdates = useAppUpdates()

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
              id="settings-panel-updates"
              role="tabpanel"
              aria-labelledby="settings-tab-updates"
            >
              <UpdatesSettingsPanel
                {...appUpdates}
                onCheck={appUpdates.checkForUpdates}
                onDownload={appUpdates.downloadAndInstall}
              />
            </section>
          )}
        </div>
      </div>
    </Modal>
  )
}

export default SettingsModal
