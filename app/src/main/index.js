import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { promises as fs, createWriteStream } from 'node:fs'
import archiver from 'archiver'
// electron-updater is CommonJS: the named `autoUpdater` export is not visible
// to ESM named imports, so it has to come off the default.
import updater from 'electron-updater'
import icon from '../../resources/icon.png?asset'
import { createDatabaseStore, initializeUserData } from './database.js'
import { reprintBatch, retryFailedBatch } from './batch-printing.js'
import { encodePrinterTest, sendReceipt } from './receipt-printing.js'
import { createPrinterTransport, listUsbPrinters, sendBytes } from './printer-transport.js'
import { buildTemplateBuffer, parseSpreadsheet } from './spreadsheet.js'
import { defaultPrinterProfile, isPrintableProfile } from '../shared/paper.js'

const { autoUpdater } = updater
let database
let paths
let mainWindow
let pdfWindow = null

function defaultCompany() {
  return {
    defaultCurrency: 'USD'
  }
}

function defaultPrinter() {
  return defaultPrinterProfile()
}

// The stored printer profile, whatever its connection type. Used where the
// profile only supplies the paper layout (PDF/zip export).
function configuredPrinter() {
  const printer = database.getPrinter('default')
  if (!printer) throw new Error('No printer configured')
  return printer
}

// The printer to send bytes to, or null when there is none we can drive.
// A legacy 'system' profile counts as unconfigured: system printing was
// removed, so such a profile has to be set up again as LAN or USB.
function resolvePrinter(payloadPrinter) {
  const printer = payloadPrinter ?? database.getPrinter('default')
  return isPrintableProfile(printer) ? printer : null
}

// The printer to print with, or a clear failure when the app has none. Used by
// every path that needs a real printer before it touches a single receipt.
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

async function renderPdfFromHtml(html) {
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

// Serialize PDF jobs: the hidden window has a single navigation and a
// single-shot load handler, so overlapping calls would print each other's
// content. A failed job rejects its caller but never stalls the queue.
let pdfQueue = Promise.resolve()
function generatePdfFromHtml(html) {
  const job = pdfQueue.then(() => renderPdfFromHtml(html))
  pdfQueue = job.catch(() => {})
  return job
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

// electron-updater lives entirely in main: the renderer only invokes actions
// and listens for status pushes. autoDownload and autoInstallOnAppQuit are
// both off, so the user decides when a build is pulled and installed — never
// the app on its own.
function registerUpdateHandlers() {
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false

  const send = (payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('updates:install', payload)
    }
  }

  autoUpdater.on('checking-for-update', () => send({ status: 'checking' }))
  autoUpdater.on('update-available', (info) =>
    send({ status: 'available', version: info.version })
  )
  autoUpdater.on('update-not-available', (info) =>
    send({ status: 'none', version: info.version })
  )
  autoUpdater.on('download-progress', (progress) =>
    send({ status: 'downloading', progress: progress.percent })
  )
  autoUpdater.on('update-downloaded', (info) =>
    send({ status: 'downloaded', version: info.version })
  )
  // Failures are emitted before the invoke promise rejects, so the UI hears
  // about them either way.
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

  // Shape check at the IPC boundary: a malformed invoke fails with a clear
  // message instead of a TypeError from inside the DB layer.
  function assertInvoicePayload(payload) {
    if (!payload?.invoice || !Array.isArray(payload?.items)) {
      throw new Error('Malformed invoice payload: expected { invoice, items }')
    }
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
      invoiceNumber: database.nextInvoiceNumber()
    }
  })

  // Null means the app has no printer profile yet; the caller decides whether
  // that is fatal (printing) or just means "use the defaults" (settings).
  ipcMain.handle('printer:get', () => database.getPrinter('default'))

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
    const saved = database.saveInvoice(withInvoiceNumber(payload.invoice), payload.items)
    database.setInvoicePrintStatus(saved.id, 'printing')

    // The renderer fetches the printer configuration once per batch and passes it
    // along so we do not re-read SQLite on every receipt. Fall back to the stored
    // printer for single-invoice callers that do not supply one.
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
          // Fatal: a batch must stop here instead of saving receipt after
          // receipt that can never be printed.
          fatal: true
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
    assertInvoicePayload(payload)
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
    // The receipt is laid out for the configured printer, so nothing is
    // rendered before we know there is one.
    configuredPrinter()
    const { html, filename } = payload
    const pdfBuffer = await generatePdfFromHtml(html)
    return savePdfToFile(pdfBuffer, filename)
  })

  ipcMain.handle('batch:download-zip', async (_event, payload) => {
    // Same for the whole batch: no receipt is rendered before the check.
    configuredPrinter()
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
    return reprintBatch({ database, batchId, printer: requirePrinter(), send: sendReceipt })
  })

  ipcMain.handle('batch:retry-failed', async (_event, batchId) => {
    return retryFailedBatch({ database, batchId, printer: requirePrinter(), send: sendReceipt })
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
    registerUpdateHandlers()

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
