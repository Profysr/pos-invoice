import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('invoiceApi', {
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  getBootstrap: () => ipcRenderer.invoke('invoice:bootstrap'),
  getPrinter: () => ipcRenderer.invoke('printer:get'),
  savePrinter: (values) => ipcRenderer.invoke('printer:save', values),
  listUsbPrinters: () => ipcRenderer.invoke('usb:list'),
  testPrinter: (values) => ipcRenderer.invoke('printer:test', values),
  getSpreadsheetTemplate: () => ipcRenderer.invoke('spreadsheet:template'),
  parseSpreadsheet: (buffer) => ipcRenderer.invoke('spreadsheet:parse', { buffer }),
  getReceiptTemplate: () => ipcRenderer.invoke('receipt-template:get'),
  saveReceiptTemplate: (id) => ipcRenderer.invoke('receipt-template:save', id),
  listInvoices: (options) => ipcRenderer.invoke('invoice:list', options),
  getInvoice: (id) => ipcRenderer.invoke('invoice:get', id),
  deleteInvoice: (id) => ipcRenderer.invoke('invoice:delete', id),
  printInvoice: (payload) => ipcRenderer.invoke('invoice:print', payload),
  saveInvoice: (payload) => ipcRenderer.invoke('invoice:save', payload),
  createBatch: (payload) => ipcRenderer.invoke('batch:create', payload),
  listBatches: (options) => ipcRenderer.invoke('batch:list', options),
  getBatch: (batchId) => ipcRenderer.invoke('batch:get', batchId),
  updateBatchProgress: (payload) => ipcRenderer.invoke('batch:update-progress', payload),
  linkBatchReceipt: (payload) => ipcRenderer.invoke('batch:link-receipt', payload),
  generatePng: (payload) => ipcRenderer.invoke('receipt:generate-png', payload),
  downloadPng: (payload) => ipcRenderer.invoke('batch:download-png', payload),
  downloadZip: (payload) => ipcRenderer.invoke('batch:download-zip', payload),
  reprintBatch: (batchId) => ipcRenderer.invoke('batch:reprint', batchId),
  retryFailedBatch: (batchId) => ipcRenderer.invoke('batch:retry-failed', batchId),
  // Updates: main owns electron-updater, the renderer only invokes and listens.
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  downloadAndInstall: () => ipcRenderer.invoke('updates:download-and-install'),
  installNow: () => ipcRenderer.invoke('updates:install-now'),
  // Returns an unsubscribe function, matching the other listener-style APIs.
  onUpdateStatus: (callback) => {
    const handler = (_event, payload) => callback(payload)
    ipcRenderer.on('updates:install', handler)
    return () => ipcRenderer.removeListener('updates:install', handler)
  }
})
