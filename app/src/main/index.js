import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { promises as fs, createWriteStream } from 'node:fs'
import archiver from 'archiver'
import updater from 'electron-updater'
import icon from '../../resources/icon.png?asset'
import { createDatabaseStore, initializeUserData } from './database.js'
import { encodeReceipt, sendReceipt } from './receipt-printing.js'
import { createPrinterTransport, listUsbPrinters, sendBytes } from './printer-transport.js'
import { buildTemplateBuffer, parseSpreadsheet } from './spreadsheet.js'
import { defaultPrinterProfile } from '../shared/paper.js'

const { autoUpdater } = updater
let database
let paths
let mainWindow
let pdfWindow = null

const isProduction = process.env.NODE_ENV === 'production'
let updateChecker = null

if (isProduction) {
  autoUpdater.autoDownload = false
  autoUpdater.on('update-downloaded', () => {
    autoUpdater.quitAndInstall()
  })
  updateChecker = {
    check: () => autoUpdater.checkForUpdates(),
    downloadInstall: () => autoUpdater.downloadUpdate()
  }
}

function defaultCompany() {
  return {
    defaultCurrency: 'USD'
  }
}

function defaultPrinter() {
  return defaultPrinterProfile()
}

function localDateParts(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return {
    invoiceDate: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    invoiceTime: `${pad(date.getHours())}:${pad(date.getMinutes())}`
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault())
  mainWindow.once('ready-to-show', () => mainWindow.show())

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  if (process.env.INVOICE_APP_SMOKE_TEST === '1') {
    mainWindow.webContents.once('did-finish-load', () => {
      // Verify the preload bridge actually exists — a missing preload still loads the page.
      mainWindow.webContents
        .executeJavaScript('typeof window.invoiceApi')
        .then((apiType) => {
          console.log(
            apiType === 'object'
              ? `SMOKE_TEST_OK node=${process.versions.node}`
              : `SMOKE_TEST_FAIL invoiceApi=${apiType}`
          )
        })
        .catch((error) => console.log(`SMOKE_TEST_FAIL ${error.message}`))
        .finally(() => app.quit())
    })
  }
}

function ensurePdfWindow() {
  if (!pdfWindow) {
    pdfWindow = new BrowserWindow({
      show: false,
      webPreferences: {
        preload: join(__dirname, '../preload/index.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    })
  }
  return pdfWindow
}

async function generatePdfFromHtml(html) {
  const win = ensurePdfWindow()
  const tempHtml = join(tmpdir(), `receipt-${randomUUID()}.html`)
  await fs.writeFile(tempHtml, html)

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('PDF generation timeout')), 30000)
    const handler = () => {
      win.webContents.removeListener('did-finish-load', handler)
      clearTimeout(timeout)
      resolve()
    }
    win.webContents.once('did-finish-load', handler)
    win.webContents.loadFile(tempHtml).catch((err) => {
      win.webContents.removeListener('did-finish-load', handler)
      clearTimeout(timeout)
      reject(err)
    })
  })

  const pdfBuffer = await win.webContents.printToPDF({
    printBackground: true,
    landscape: false,
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    scale: 1,
    preferCSSPageSize: true,
    displayHeaderFooter: false
  })

  await fs.unlink(tempHtml).catch(() => {})
  return pdfBuffer
}

async function savePdfToFile(pdfBuffer, defaultName) {
  const result = await dialog.showSaveDialog({
    defaultPath: defaultName,
    filters: [{ name: 'PDF Files', extensions: ['pdf'] }]
  })
  if (result.canceled) return { canceled: true }
  await fs.writeFile(result.filePath, pdfBuffer)
  return { ok: true, path: result.filePath }
}

function registerIpcHandlers() {
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    nodeVersion: process.versions.node,
    platform: process.platform,
    databaseVersion: database.getVersion()
  }))

  ipcMain.handle('updates:check', async () => {
    if (!updateChecker) {
      return { available: false, reason: 'Updates are only available in the installed version.' }
    }
    try {
      const result = await updateChecker.check()
      const info = result?.updateInfo
      if (!info) return { available: false }
      return {
        available: true,
        version: info.version,
        releaseNotes: info.releaseNotes,
        files: info.files
      }
    } catch (error) {
      return {
        available: false,
        error: error instanceof Error ? error.message : String(error)
      }
    }
  })

  ipcMain.handle('updates:downloadInstall', async () => {
    if (!updateChecker) {
      throw new Error('Updates are only available in the installed version.')
    }
    // The update-downloaded listener above calls quitAndInstall() once the download finishes.
    await updateChecker.downloadInstall()
  })

  function companyRecord() {
    return database.getCompany() || defaultCompany()
  }

  // Bulk imports have no reference-number column: the app generates one
  // (INV-2026-0001) for every row that does not carry its own.
  function withInvoiceNumber(invoice) {
    if (!invoice) return invoice
    if (String(invoice.invoiceNumber ?? '').trim()) return invoice
    return { ...invoice, invoiceNumber: database.nextInvoiceNumber() }
  }

  ipcMain.handle('invoice:bootstrap', async () => {
    const company = companyRecord()
    const printer = database.getPrinter('default')
    return {
      company,
      printer,
      ...localDateParts(),
      invoiceNumber: database.nextInvoiceNumber()
    }
  })

  ipcMain.handle('printer:get', () => database.getPrinter('default') || defaultPrinter())

  ipcMain.handle('usb:list', async () => {
    const printers = await listUsbPrinters()
    return printers
  })

  // Bulk printing: spreadsheet template + .xlsx import.
  ipcMain.handle('spreadsheet:template', () => buildTemplateBuffer())
  ipcMain.handle('spreadsheet:parse', (_event, payload) => parseSpreadsheet(payload?.buffer))

  ipcMain.handle('printer:save', (_event, values) =>
    database.savePrinter({ ...values, id: 'default' })
  )

  // Runs the same code path as a real print with a short test job, without saving anything. Returns { ok, message } instead of throwing so the notification shows the raw transport error without an IPC prefix.
  ipcMain.handle('printer:test', async (_event, values) => {
    const profile = { ...defaultPrinter(), ...values }
    const testReceipt = {
      subtotal: 0,
      shippingFrom: 'PRINTER TEST',
      invoiceDate: '',
      invoiceTime: '',
      shippingService: `${profile.paperWidthMm} mm paper, ${profile.characterWidth} characters per line`,
      destinationAddress: '',
      packageWeight: '',
      expectedDeliveryDate: '',
      trackingNumber: '',
      currency: 'USD'
    }

    try {
      const bytes = await encodeReceipt(testReceipt, profile)
      const transport = createPrinterTransport(profile)
      await sendBytes(transport, bytes)
      const target =
        profile.connectionType === 'network'
          ? `${profile.networkHost}:${profile.networkPort}`
          : 'USB printer'
      return { ok: true, message: `Sent ${bytes.length} bytes to ${target}.` }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  })

  ipcMain.handle('invoice:list', (_event, options) => database.listInvoices(options))

  ipcMain.handle('invoice:get', (_event, id) => database.getInvoice(id))

  ipcMain.handle('invoice:delete', (_event, id) => ({ deleted: database.deleteInvoice(id) }))

  ipcMain.handle('invoice:print', async (_event, payload) => {
    const saved = database.saveInvoice(withInvoiceNumber(payload.invoice), payload.items)
    database.setInvoicePrintStatus(saved.id, 'printing')

    // The renderer fetches the printer configuration once per batch and passes it
    // along so we do not re-read SQLite on every receipt. Fall back to the stored
    // printer for single-invoice callers that do not supply one.
    const printer = payload.printer ?? database.getPrinter('default')
    if (!printer) {
      const message =
        'Receipt saved, but no printer is configured. Open Settings and choose a printer.'
      const fallbackPrinter = defaultPrinter()
      database.recordPrintResult({
        id: randomUUID(),
        invoiceId: saved.id,
        printerId: fallbackPrinter.id,
        printerName: fallbackPrinter.name,
        connectionMethod: fallbackPrinter.connectionType,
        status: 'failed',
        errorMessage: message
      })
      return {
        invoice: database.getInvoice(saved.id),
        print: {
          status: 'failed',
          message
        }
      }
    }

    try {
      // One direct LAN/USB pipeline for every configured printer.
      const result = await sendReceipt(saved, printer)

      database.recordPrintResult({
        id: randomUUID(),
        invoiceId: saved.id,
        printerId: printer.id,
        printerName: printer.name,
        connectionMethod: printer.connectionType,
        status: 'succeeded'
      })

      return {
        invoice: database.getInvoice(saved.id),
        print: {
          status: 'succeeded',
          message: result.message,
          printerName: printer.name
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      database.recordPrintResult({
        id: randomUUID(),
        invoiceId: saved.id,
        printerId: printer.id,
        printerName: printer.name,
        connectionMethod: printer.connectionType,
        status: 'failed',
        errorMessage: message
      })

      return {
        invoice: database.getInvoice(saved.id),
        print: {
          status: 'failed',
          message,
          printerName: printer.name
        }
      }
    }
  })

  // Save an invoice without printing. Used by bulk printing so receipts can be
  // stored first, edited if needed, and printed later (including crash recovery).
  ipcMain.handle('invoice:save', async (_event, payload) => {
    const saved = database.saveInvoice(withInvoiceNumber(payload.invoice), payload.items)
    return {
      invoice: database.getInvoice(saved.id)
    }
  })

  ipcMain.handle('batch:create', async (_event, payload) => {
    const { batchNumber, receiptIds } = payload
    return database.createBatch(batchNumber, receiptIds)
  })

  ipcMain.handle('batch:list', async (_event, options) => {
    return database.listBatches(options)
  })

  ipcMain.handle('batch:get', async (_event, batchId) => {
    return database.getBatch(batchId)
  })

  ipcMain.handle('batch:update-progress', async (_event, payload) => {
    const { batchId, status, successfulPrints, failedPrints } = payload
    return database.updateBatchProgress(batchId, status, successfulPrints, failedPrints)
  })

  ipcMain.handle('receipt:generate-pdf', async (_event, payload) => {
    const { html } = payload
    const pdfBuffer = await generatePdfFromHtml(html)
    return { ok: true, pdfData: pdfBuffer.toString('base64') }
  })

  ipcMain.handle('batch:download-pdf', async (_event, payload) => {
    const { html, filename } = payload
    const pdfBuffer = await generatePdfFromHtml(html)
    return savePdfToFile(pdfBuffer, filename)
  })

  ipcMain.handle('batch:download-zip', async (_event, payload) => {
    const { batchNumber, receipts } = payload
    const tempPdfs = []
    try {
      for (const receipt of receipts) {
        const pdfBuffer = await generatePdfFromHtml(receipt.html)
        const tempPdfPath = join(tmpdir(), `receipt-${receipt.receiptId}-${randomUUID()}.pdf`)
        await fs.writeFile(tempPdfPath, pdfBuffer)
        tempPdfs.push({ path: tempPdfPath, name: receipt.filename })
      }

      const zipPath = join(tmpdir(), `batch-${randomUUID()}.zip`)
      const output = createWriteStream(zipPath)
      const archive = archiver('zip', { zlib: { level: 9 } })

      await new Promise((resolve, reject) => {
        output.on('close', resolve)
        archive.on('error', reject)
        archive.pipe(output)
        for (const pdf of tempPdfs) {
          archive.file(pdf.path, { name: pdf.name })
        }
        archive.finalize()
      })

      const result = await dialog.showSaveDialog({
        defaultPath: `${batchNumber}.zip`,
        filters: [{ name: 'ZIP Files', extensions: ['zip'] }]
      })

      if (result.canceled) {
        await fs.unlink(zipPath).catch(() => {})
        return { canceled: true }
      }

      await fs.copyFile(zipPath, result.filePath)
      await fs.unlink(zipPath).catch(() => {})
      return { ok: true, path: result.filePath }
    } finally {
      for (const pdf of tempPdfs) {
        await fs.unlink(pdf.path).catch(() => {})
      }
    }
  })

  ipcMain.handle('batch:reprint', async (_event, batchId) => {
    const batch = database.getBatch(batchId)
    if (!batch) throw new Error('Batch not found')

    let success = 0
    let failed = 0

    for (const receipt of batch.receipts) {
      try {
        const printer = database.getPrinter('default')
        if (!printer) throw new Error('No printer configured')
        await sendReceipt(receipt, printer)
        success++
      } catch {
        failed++
      }
    }

    const status = failed === 0 ? 'completed' : success === 0 ? 'failed' : 'partially_failed'
    database.updateBatchProgress(batchId, status, success, failed)
    return { success, failed }
  })

  ipcMain.handle('batch:retry-failed', async (_event, batchId) => {
    const batch = database.getBatch(batchId)
    if (!batch) throw new Error('Batch not found')

    const printer = database.getPrinter('default')
    if (!printer) throw new Error('No printer configured')

    const failedReceipts = batch.receipts.filter((r) => r.printStatus === 'failed')
    let success = 0
    let failed = 0

    for (const receipt of failedReceipts) {
      try {
        database.setInvoicePrintStatus(receipt.id, 'printing')
        await sendReceipt(receipt, printer)
        database.recordPrintResult({
          id: randomUUID(),
          invoiceId: receipt.id,
          printerId: printer.id,
          printerName: printer.name,
          connectionMethod: printer.connectionType,
          status: 'succeeded'
        })
        success++
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        database.recordPrintResult({
          id: randomUUID(),
          invoiceId: receipt.id,
          printerId: printer.id,
          printerName: printer.name,
          connectionMethod: printer.connectionType,
          status: 'failed',
          errorMessage: message
        })
        failed++
      }
    }

    const status = failed === 0 ? 'completed' : success === 0 ? 'failed' : 'partially_failed'
    database.updateBatchProgress(batchId, status, success, failed)
    return { success, failed }
  })
}

app
  .whenReady()
  .then(() => {
    app.setAppUserModelId('com.invoicegenerator.desktop')
    paths = initializeUserData(app.getPath('userData'))
    database = createDatabaseStore(paths.database)
    database.failInterruptedPrints()
    registerIpcHandlers()
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
  .catch((error) => {
    console.error('APP_START_FAILED', error)
    app.quit()
  })

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('will-quit', () => {
  database?.close()
})
