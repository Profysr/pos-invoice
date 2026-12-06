import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { promises as fs, createWriteStream } from 'node:fs'
import archiver from 'archiver'
// electron-updater is CommonJS: the named `autoUpdater` export is not visible
// to ESM named imports, so it has to come off the default.
import updater from 'electron-updater'
import icon from '../../resources/icon.png?asset'
import { createDatabaseStore, initializeUserData } from './database.js'
import { reprintBatch, retryFailedBatch, reconcileBatches } from './batch-printing.js'
import { encodePrinterTest, sendReceipt } from './receipt-printing.js'
import { createPrinterTransport, listUsbPrinters, sendBytes } from './printer-transport.js'
import { buildTemplateBuffer, parseSpreadsheet } from './spreadsheet.js'
import { renderReceiptPng } from './receipt-image.js'
import { defaultPrinterProfile, isPrintableProfile } from '../shared/paper.js'
import {
  DEFAULT_RECEIPT_TEMPLATE_ID,
  RECEIPT_TEMPLATE_SETTING_KEY,
  isReceiptTemplateId
} from '../shared/receipt-templates.js'

// TESTING: when true, every print sends a short test ESC job instead of the
// full receipt, so batch logic can be tested without wasting paper.
// Set to false to restore real receipt printing.
const TESTING = false

async function sendTestBytes(receipt, printer) {
  const target = printerTarget(printer)
  const bytes = encodePrinterTest(target)
  const transport = createPrinterTransport(printer)
  await sendBytes(transport, bytes)
  return { ok: true, bytes: bytes.length, message: `Test bytes sent to ${target}.` }
}

function batchSend() {
  return TESTING ? sendTestBytes : sendReceipt
}

const { autoUpdater } = updater
let database
let paths
let mainWindow

function defaultCompany() {
  return {
    defaultCurrency: 'USD'
  }
}

function defaultPrinter() {
  return defaultPrinterProfile()
}

// The stored printer profile, whatever its connection type. Used where the profile only supplies the paper layout (PNG/zip export).
function configuredPrinter() {
  const printer = database.getPrinter('default')
  if (!printer) throw new Error('No printer configured')
  return printer
}

// The printer to send bytes to, or null when there is none we can drive.
// A legacy 'system' profile counts as unconfigured: system printing was removed, so such a profile has to be set up again as LAN or USB.
function resolvePrinter(payloadPrinter) {
  const printer = payloadPrinter ?? database.getPrinter('default')
  return isPrintableProfile(printer) ? printer : null
}

// The receipt template the user selected in Settings. A setting that points at a template which is no longer in the registry falls back to the default, so the app stays usable; stored receipts keep their own template.
function receiptTemplateId() {
  const id = database.getSetting(RECEIPT_TEMPLATE_SETTING_KEY)
  return isReceiptTemplateId(id) ? id : DEFAULT_RECEIPT_TEMPLATE_ID
}

// Print one receipt with the template stored on the receipt. A receipt without one (never stored) falls back to the current setting.
function sendWithTemplate(receipt, printer) {
  return batchSend()(receipt, printer, receipt?.templateId || receiptTemplateId())
}

// The printer to print with, or a clear failure when the app has none. Used by every path that needs a real printer before it touches a single receipt.
function requirePrinter() {
  const printer = resolvePrinter()
  if (!printer) throw new Error('No printer configured')
  return printer
}

// Short description of the connection, printed on the test page.
function printerTarget(profile) {
  if (profile.connectionType === 'network') {
    return `${profile.networkHost}:${profile.networkPort}`
  }
  if (!profile.usbVendorId || !profile.usbProductId) {
    return 'USB printer'
  }
  return `USB 0x${Number(profile.usbVendorId).toString(16)}:0x${Number(profile.usbProductId).toString(16)}`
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

async function savePngToFile(pngBuffer, defaultName) {
  const result = await dialog.showSaveDialog({
    defaultPath: defaultName,
    filters: [{ name: 'PNG Files', extensions: ['png'] }]
  })
  if (result.canceled) return { canceled: true }
  await fs.writeFile(result.filePath, pngBuffer)
  return { ok: true, path: result.filePath }
}

// electron-updater lives entirely in main: the renderer only invokes actions and listens for status pushes. autoDownload and autoInstallOnAppQuit are both off, so the user decides when a build is pulled and installed — never the app on its own.
function registerUpdateHandlers() {
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false

  const send = (payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('updates:install', payload)
    }
  }

  autoUpdater.on('checking-for-update', () => send({ status: 'checking' }))
  autoUpdater.on('update-available', (info) => send({ status: 'available', version: info.version }))
  autoUpdater.on('update-not-available', (info) => send({ status: 'none', version: info.version }))
  autoUpdater.on('download-progress', (progress) =>
    send({ status: 'downloading', progress: progress.percent })
  )
  autoUpdater.on('update-downloaded', (info) =>
    send({ status: 'downloaded', version: info.version })
  )
  // Failures are emitted before the invoke promise rejects, so the UI hears about them either way.
  autoUpdater.on('error', (error) => send({ status: 'error', error: error.message }))

  ipcMain.handle('updates:check', async () => {
    // null means the updater never ran (dev build, no packaged update config).
    const result = await autoUpdater.checkForUpdates()
    return {
      active: result != null,
      version: result?.updateInfo?.version ?? app.getVersion()
    }
  })

  ipcMain.handle('updates:download-and-install', async () => {
    const paths = await autoUpdater.downloadUpdate()
    return { downloaded: paths }
  })

  ipcMain.handle('updates:install-now', async () => {
    autoUpdater.quitAndInstall()
    return {}
  })
}

function registerIpcHandlers() {
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    nodeVersion: process.versions.node,
    platform: process.platform,
    databaseVersion: database.getVersion()
  }))

  function companyRecord() {
    return database.getCompany() || defaultCompany()
  }

  // Shape check at the IPC boundary: a malformed invoke fails with a clear message instead of a TypeError from inside the DB layer.
  function assertInvoicePayload(payload) {
    if (!payload?.invoice || !Array.isArray(payload?.items)) {
      throw new Error('Malformed invoice payload: expected { invoice, items }')
    }
  }

  // Bulk imports have no reference-number column: the app generates one (INV-2026-0001) for every row that does not carry its own.
  function withInvoiceNumber(invoice) {
    if (!invoice) return invoice
    if (String(invoice.invoiceNumber ?? '').trim()) return invoice
    return { ...invoice, invoiceNumber: database.nextInvoiceNumber() }
  }

  // Stamp the template the receipt is printed with. A receipt that already carries one keeps it (editing a receipt never changes its layout); a new one captures the template selected in Settings at this moment.
  function withReceiptTemplate(invoice) {
    if (!invoice) return invoice
    if (invoice.templateId) return invoice
    return { ...invoice, templateId: receiptTemplateId() }
  }

  ipcMain.handle('invoice:bootstrap', async () => {
    const company = companyRecord()
    const printer = database.getPrinter('default')
    return {
      company,
      printer,
      invoiceNumber: database.nextInvoiceNumber(),
      receiptTemplateId: receiptTemplateId()
    }
  })

  // Receipt template selection (Settings > Receipt). The stored id is read by every render path, so switching templates changes what prints next.
  ipcMain.handle('receipt-template:get', () => receiptTemplateId())

  ipcMain.handle('receipt-template:save', (_event, id) => {
    if (!isReceiptTemplateId(id)) throw new Error('Unknown receipt template')
    database.setSetting(RECEIPT_TEMPLATE_SETTING_KEY, id)
    return id
  })

  // Null means the app has no printer profile yet; the caller decides whether that is fatal (printing) or just means "use the defaults" (settings).
  ipcMain.handle('printer:get', () => database.getPrinter('default'))

  ipcMain.handle('usb:list', async () => {
    const printers = await listUsbPrinters()
    return printers
  })

  // Bulk printing: spreadsheet template + .xlsx import.
  // The sheet follows the template selected in Settings: it carries the columns that template prints.
  ipcMain.handle('spreadsheet:template', async () => {
    const templateId = receiptTemplateId()
    return {
      buffer: await buildTemplateBuffer(templateId),
      fileName: `${templateId}.xlsx`
    }
  })
  ipcMain.handle('spreadsheet:parse', (_event, payload) => parseSpreadsheet(payload?.buffer))

  ipcMain.handle('printer:save', (_event, values) =>
    database.savePrinter({ ...values, id: 'default' })
  )

  // Runs the same code path as a real print with a two-line test job, without saving anything. Returns { ok, message } instead of throwing so the notification shows the raw transport error without an IPC prefix.
  ipcMain.handle('printer:test', async (_event, values) => {
    const profile = { ...defaultPrinter(), ...values }
    const target = printerTarget(profile)

    try {
      const bytes = encodePrinterTest(target)
      const transport = createPrinterTransport(profile)
      await sendBytes(transport, bytes)
      return { ok: true, message: `Sent ${bytes.length} bytes to ${target}.` }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  })

  ipcMain.handle('invoice:list', (_event, options) => database.listInvoices(options))

  ipcMain.handle('invoice:get', (_event, id) => database.getInvoice(id))

  ipcMain.handle('invoice:delete', (_event, id) => ({ deleted: database.deleteInvoice(id) }))

  ipcMain.handle('invoice:print', async (_event, payload) => {
    assertInvoicePayload(payload)
    const saved = database.saveInvoice(
      withReceiptTemplate(withInvoiceNumber(payload.invoice)),
      payload.items
    )
    database.setInvoicePrintStatus(saved.id, 'printing')

    // The renderer fetches the printer configuration once per batch and passes it along so we do not re-read SQLite on every receipt. Fall back to the stored printer for single-invoice callers that do not supply one.
    const printer = resolvePrinter(payload.printer)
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
          message,
          // Fatal: a batch must stop here instead of saving receipt after receipt that can never be printed.
          fatal: true
        }
      }
    }

    try {
      // One direct LAN/USB pipeline for every configured printer.
      const result = await sendWithTemplate(saved, printer)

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
      const reason = error instanceof Error ? error.message : String(error)
      // The printer could not be reached (offline, unplugged, wrong address).
      // Fatal for a batch: it stops instead of saving receipt after receipt that can never be printed.
      const message = `Printer could not be reached: ${reason}. Check the printer in Settings.`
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
          printerName: printer.name,
          fatal: true
        }
      }
    }
  })

  // Save an invoice without printing. Used by bulk printing so receipts can be stored first, edited if needed, and printed later (including crash recovery). `printStatus` optionally sets the invoice's print status (e.g. 'failed' for receipts saved after the printer went away).
  ipcMain.handle('invoice:save', async (_event, payload) => {
    assertInvoicePayload(payload)
    const saved = database.saveInvoice(
      withReceiptTemplate(withInvoiceNumber(payload.invoice)),
      payload.items
    )
    if (payload.printStatus) {
      database.setInvoicePrintStatus(saved.id, payload.printStatus)
    }
    return {
      invoice: database.getInvoice(saved.id)
    }
  })

  ipcMain.handle('batch:create', async (_event, payload) => {
    const { batchNumber, receiptIds, totalReceipts, status } = payload
    return database.createBatch(batchNumber, receiptIds ?? [], { totalReceipts, status })
  })

  ipcMain.handle('batch:list', async (_event, options) => {
    return database.listBatches(options)
  })

  ipcMain.handle('batch:get', async (_event, batchId) => {
    return database.getBatch(batchId)
  })

  ipcMain.handle('batch:update-progress', async (_event, payload) => {
    const { batchId, status, successfulPrints, failedPrints, totalReceipts } = payload
    return database.updateBatchProgress(
      batchId,
      status,
      successfulPrints,
      failedPrints,
      totalReceipts
    )
  })

  // Links one printed receipt into its batch and stores the running counters with it, so the batch always knows how far the run got.
  ipcMain.handle('batch:link-receipt', async (_event, payload) => {
    const { batchId, receiptId, sequenceNumber, successfulPrints, failedPrints } = payload
    return database.linkReceiptToBatch(
      batchId,
      receiptId,
      sequenceNumber,
      successfulPrints,
      failedPrints
    )
  })

  ipcMain.handle('receipt:generate-png', async (_event, payload) => {
    const printer = configuredPrinter()
    const pngBuffer = renderReceiptPng(payload?.receipt, printer)
    return { ok: true, pngData: pngBuffer.toString('base64') }
  })

  ipcMain.handle('batch:download-png', async (_event, payload) => {
    // The receipt is laid out for the configured printer, so nothing is rendered before we know there is one.
    const printer = configuredPrinter()
    const { receipt, filename } = payload
    const pngBuffer = renderReceiptPng(receipt, printer)
    return savePngToFile(pngBuffer, filename)
  })

  ipcMain.handle('batch:download-zip', async (_event, payload) => {
    // Same for the whole batch: no receipt is rendered before the check.
    const printer = configuredPrinter()
    const { batchNumber, receipts } = payload
    if (!Array.isArray(receipts)) {
      throw new Error('Malformed batch payload: expected { batchNumber, receipts }')
    }

    // Rendered up front so a cancelled dialog never leaves a half-written archive behind. Every receipt carries its own template.
    const images = receipts.map((receipt) => ({
      name: receipt.filename,
      png: renderReceiptPng(receipt.receipt, printer)
    }))

    const result = await dialog.showSaveDialog({
      defaultPath: `${batchNumber}.zip`,
      filters: [{ name: 'ZIP Files', extensions: ['zip'] }]
    })
    if (result.canceled) return { canceled: true }

    const output = createWriteStream(result.filePath)
    const archive = archiver('zip', { zlib: { level: 9 } })
    try {
      await new Promise((resolve, reject) => {
        output.on('close', resolve)
        output.on('error', reject)
        archive.on('error', reject)
        archive.pipe(output)
        for (const image of images) {
          archive.append(image.png, { name: image.name })
        }
        archive.finalize()
      })
    } catch (error) {
      // A partial archive is worse than none.
      await fs.unlink(result.filePath).catch(() => {})
      throw error
    }
    return { ok: true, path: result.filePath }
  })

  ipcMain.handle('batch:reprint', async (_event, batchId) => {
    return reprintBatch({ database, batchId, printer: requirePrinter(), send: sendWithTemplate })
  })

  ipcMain.handle('batch:retry-failed', async (_event, batchId) => {
    return retryFailedBatch({
      database,
      batchId,
      printer: requirePrinter(),
      send: sendWithTemplate
    })
  })
}

const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })

  app
    .whenReady()
    .then(() => {
      app.setAppUserModelId('com.invoicegenerator.desktop')
      paths = initializeUserData(app.getPath('userData'))
      database = createDatabaseStore(paths.database)
      database.failInterruptedPrints()
      // Close the batches that a crash left open, now that the receipts of the
      // interrupted run have their final print status.
      reconcileBatches({ database })
      registerIpcHandlers()
      createWindow()
      registerUpdateHandlers()

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow()
      })
    })
    .catch((error) => {
      console.error('APP_START_FAILED', error)
      app.quit()
    })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('will-quit', () => {
  database?.close()
})
