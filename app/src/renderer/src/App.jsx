import { useCallback, useState } from 'react'
import AppSidebar from './layout/AppSidebar'
import AppToolbar from './layout/AppToolbar'
import NewInvoicePage from './pages/NewInvoicePage'
import BulkPrintingPage from './pages/BulkPrintingPage'
import HistoryPage from './pages/HistoryPage'
import SettingsModal from './settings/SettingsModal'

const viewNames = {
  'new-invoice': 'New Invoice',
  history: 'History',
  'bulk-printing': 'Bulk Printing'
}

function App() {
  const [activeView, setActiveView] = useState('new-invoice')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true)
  const [invoiceSession, setInvoiceSession] = useState(0)
  const [editInvoice, setEditInvoice] = useState(null)

  const handleNavigate = useCallback((view) => {
    setActiveView(view)
    if (view === 'new-invoice') {
      setEditInvoice(null)
      setInvoiceSession((value) => value + 1)
    }
  }, [])

  const handleEditInvoice = useCallback((invoice) => {
    setEditInvoice(invoice)
    setActiveView('new-invoice')
    setInvoiceSession((value) => value + 1)
  }, [])

  return (
    <div className="app-shell">
      <AppSidebar
        activeView={activeView}
        onNavigate={handleNavigate}
        onOpenSettings={() => setSettingsOpen(true)}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed((value) => !value)}
      />
      <div className="app-main">
        <AppToolbar viewName={viewNames[activeView]} />
        <main className="app-workspace">
          {activeView === 'new-invoice' ? (
            <NewInvoicePage key={invoiceSession} editInvoice={editInvoice} />
          ) : activeView === 'bulk-printing' ? (
            <BulkPrintingPage />
          ) : (
            <HistoryPage onEdit={handleEditInvoice} />
          )}
        </main>
      </div>
      <SettingsModal opened={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  )
}

export default App
