import { useState } from 'react'

import SettingsNavigation from './components/SettingsNavigation'
import PrinterSettingsPanel from './components/PrinterSettingsPanel'
import ReceiptTemplateSettingsPanel from './components/ReceiptTemplateSettingsPanel'

import { usePrinterSettings } from './hooks/usePrinterSettings'
import { useReceiptTemplateSettings } from './hooks/useReceiptTemplateSettings'

/**
 * Settings page: a side-nav of settings sections with one section mounted at
 * a time, so the printer form and the receipt template picker never share a
 * page (and never show two Save buttons).
 */
function SettingsPage() {
  const [activeTab, setActiveTab] = useState('printer')

  const printerSettings = usePrinterSettings(activeTab === 'printer')
  const receiptSettings = useReceiptTemplateSettings(activeTab === 'receipt')

  return (
    <div className="settings-page-layout">
      <SettingsNavigation activeTab={activeTab} onChange={setActiveTab} />

      <div className="settings-section-area">
        {activeTab === 'printer' ? (
          <section id="settings-panel-printer" role="tabpanel" aria-labelledby="settings-tab-printer">
            <PrinterSettingsPanel
              {...printerSettings}
              onRetry={printerSettings.load}
              onSave={printerSettings.save}
              onTest={printerSettings.test}
            />
          </section>
        ) : (
          <section id="settings-panel-receipt" role="tabpanel" aria-labelledby="settings-tab-receipt">
            <ReceiptTemplateSettingsPanel
              {...receiptSettings}
              onRetry={receiptSettings.retry}
              onSave={receiptSettings.save}
            />
          </section>
        )}
      </div>
    </div>
  )
}

export default SettingsPage
