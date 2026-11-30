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
  listInvoices: (options) => ipcRenderer.invoke('invoice:list', options),
  getInvoice: (id) => ipcRenderer.invoke('invoice:get', id),
  deleteInvoice: (id) => ipcRenderer.invoke('invoice:delete', id),
  printInvoice: (payload) => ipcRenderer.invoke('invoice:print', payload),
  saveInvoice: (payload) => ipcRenderer.invoke('invoice:save', payload),
  createBatch: (payload) => ipcRenderer.invoke('batch:create', payload),
  listBatches: (options) => ipcRenderer.invoke('batch:list', options),
  getBatch: (batchId) => ipcRenderer.invoke('batch:get', batchId),
  updateBatchProgress: (payload) => ipcRenderer.invoke('batch:update-progress', payload),
  generatePdf: (payload) => ipcRenderer.invoke('receipt:generate-pdf', payload),
  downloadPdf: (payload) => ipcRenderer.invoke('batch:download-pdf', payload),
  downloadZip: (payload) => ipcRenderer.invoke('batch:download-zip', payload),
  reprintBatch: (batchId) => ipcRenderer.invoke('batch:reprint', batchId),
  retryFailedBatch: (batchId) => ipcRenderer.invoke('batch:retry-failed', batchId),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  downloadAndInstallUpdate: () => ipcRenderer.invoke('updates:downloadInstall')
})
