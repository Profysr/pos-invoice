import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { CARD_PAYMENT_TYPES, DEFAULT_CARD_PAYMENT_TYPE } from '../shared/invoice.js'
import { DEFAULT_RECEIPT_TEMPLATE_ID, isReceiptTemplateId } from '../shared/receipt-templates.js'

const DEFAULT_PAGE_SIZE = 15
const INVOICE_PRINT_STATUSES = ['not_printed', 'queued', 'printing', 'succeeded', 'failed']
const INVOICE_PRINT_TRANSITIONS = {
  // A receipt that was stored without ever reaching the printer can be marked failed right away: the bulk printer saves the receipts it could not print that way, so they stay in the batch and can be retried.
  not_printed: ['queued', 'printing', 'failed'],
  queued: ['printing', 'failed'],
  printing: ['succeeded', 'failed'],
  succeeded: ['printing'],
  failed: ['printing']
}

const migrations = [
  {
    version: 1,
    sql: `
      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE company_metadata (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        name TEXT NOT NULL,
        phone TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        default_currency TEXT NOT NULL DEFAULT 'USD',
        logo_path TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE printer_profiles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        connection_type TEXT NOT NULL CHECK (connection_type IN ('network', 'system')),
        network_host TEXT,
        network_port INTEGER CHECK (network_port BETWEEN 1 AND 65535),
        system_printer_name TEXT,
        paper_width_mm REAL NOT NULL,
        printable_width_mm REAL NOT NULL,
        character_width INTEGER NOT NULL,
        encoding TEXT NOT NULL DEFAULT 'CP437',
        cut_after_print INTEGER NOT NULL DEFAULT 1 CHECK (cut_after_print IN (0, 1)),
        feed_lines_after_print INTEGER NOT NULL DEFAULT 0 CHECK (feed_lines_after_print >= 0),
        timeout_ms INTEGER NOT NULL DEFAULT 5000 CHECK (timeout_ms >= 100),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE invoices (
        id TEXT PRIMARY KEY,
        invoice_number TEXT NOT NULL,
        invoice_date TEXT NOT NULL,
        invoice_time TEXT NOT NULL,
        customer_name TEXT NOT NULL DEFAULT '',
        customer_phone TEXT NOT NULL DEFAULT '',
        customer_email TEXT NOT NULL DEFAULT '',
        customer_address TEXT NOT NULL DEFAULT '',
        currency TEXT NOT NULL DEFAULT 'USD' CHECK (length(currency) = 3),
        subtotal INTEGER NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
        insurance INTEGER NOT NULL DEFAULT 0 CHECK (insurance >= 0),
        total INTEGER NOT NULL DEFAULT 0 CHECK (total >= 0),
        shipping_service TEXT NOT NULL DEFAULT '',
        destination_city TEXT NOT NULL DEFAULT '',
        destination_state TEXT NOT NULL DEFAULT '',
        destination_zip TEXT NOT NULL DEFAULT '',
        package_weight TEXT NOT NULL DEFAULT '',
        expected_delivery_date TEXT,
        tracking_number TEXT NOT NULL DEFAULT '',
        sender_name TEXT NOT NULL DEFAULT '',
        sender_street TEXT NOT NULL DEFAULT '',
        sender_city TEXT NOT NULL DEFAULT '',
        sender_state TEXT NOT NULL DEFAULT '',
        sender_zip TEXT NOT NULL DEFAULT '',
        sender_contact TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        print_status TEXT NOT NULL DEFAULT 'not_printed'
          CHECK (print_status IN ('not_printed', 'queued', 'printing', 'succeeded', 'failed')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE invoice_items (
        id TEXT PRIMARY KEY,
        invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        description TEXT NOT NULL,
        quantity_milli INTEGER NOT NULL CHECK (quantity_milli > 0),
        unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
        line_total INTEGER NOT NULL CHECK (line_total >= 0),
        UNIQUE (invoice_id, position)
      );

      CREATE TABLE print_history (
        id TEXT PRIMARY KEY,
        invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
        printer_id TEXT,
        printer_name TEXT NOT NULL,
        connection_method TEXT NOT NULL CHECK (connection_method IN ('network', 'system')),
        status TEXT NOT NULL CHECK (status IN ('succeeded', 'failed')),
        error_message TEXT,
        printed_at TEXT NOT NULL
      );

      CREATE INDEX invoices_created_at_idx ON invoices(created_at DESC);
      CREATE INDEX invoice_items_invoice_id_idx ON invoice_items(invoice_id);
      CREATE INDEX print_history_invoice_id_idx ON print_history(invoice_id);
    `
  },
  {
    version: 2,
    sql: `
      ALTER TABLE invoices ADD COLUMN insurance_label TEXT NOT NULL DEFAULT '';
      ALTER TABLE printer_profiles ADD COLUMN dot_density REAL NOT NULL DEFAULT 8;

      -- The shipping receipt is the only template now, so the old invoice rows go.
      DELETE FROM invoice_items;
      DELETE FROM print_history;
      DELETE FROM invoices;
    `
  },
  {
    version: 3,
    sql: `
      CREATE TABLE company_metadata_v3 (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        default_currency TEXT NOT NULL DEFAULT 'USD',
        logo_path TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      INSERT INTO company_metadata_v3 (id, default_currency, logo_path, created_at, updated_at)
      SELECT id, default_currency, logo_path, created_at, updated_at
      FROM company_metadata;

      DROP TABLE company_metadata;
      ALTER TABLE company_metadata_v3 RENAME TO company_metadata;
    `
  },
  {
    version: 4,
    sql: `
      -- Widen printer profile connection types to allow USB alongside the legacy
      -- system/network options, and persist USB vendor/product IDs. Existing
      -- rows (including legacy 'system' printers) are copied across unchanged.
      ALTER TABLE printer_profiles ADD COLUMN usb_vendor_id INTEGER;
      ALTER TABLE printer_profiles ADD COLUMN usb_product_id INTEGER;

      CREATE TABLE printer_profiles_new (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        connection_type TEXT NOT NULL CHECK (connection_type IN ('network', 'system', 'usb')),
        network_host TEXT,
        network_port INTEGER CHECK (network_port BETWEEN 1 AND 65535),
        system_printer_name TEXT,
        usb_vendor_id INTEGER,
        usb_product_id INTEGER,
        paper_width_mm REAL NOT NULL,
        printable_width_mm REAL NOT NULL,
        character_width INTEGER NOT NULL,
        encoding TEXT NOT NULL DEFAULT 'CP437',
        cut_after_print INTEGER NOT NULL DEFAULT 1 CHECK (cut_after_print IN (0, 1)),
        feed_lines_after_print INTEGER NOT NULL DEFAULT 0 CHECK (feed_lines_after_print >= 0),
        timeout_ms INTEGER NOT NULL DEFAULT 5000 CHECK (timeout_ms >= 100),
        dot_density REAL NOT NULL DEFAULT 8,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      INSERT INTO printer_profiles_new
        (id, name, connection_type, network_host, network_port, system_printer_name,
         usb_vendor_id, usb_product_id,
         paper_width_mm, printable_width_mm, character_width, dot_density, encoding,
         cut_after_print, feed_lines_after_print, timeout_ms, created_at, updated_at)
      SELECT
        id, name, connection_type, network_host, network_port, system_printer_name,
        NULL, NULL,
        paper_width_mm, printable_width_mm, character_width, dot_density, encoding,
        cut_after_print, feed_lines_after_print, timeout_ms, created_at, updated_at
      FROM printer_profiles;

      DROP TABLE printer_profiles;
      ALTER TABLE printer_profiles_new RENAME TO printer_profiles;

      -- Widen print history connection method to allow USB while preserving legacy 'system' rows.
      CREATE TABLE print_history_new (
        id TEXT PRIMARY KEY,
        invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
        printer_id TEXT,
        printer_name TEXT NOT NULL,
        connection_method TEXT NOT NULL CHECK (connection_method IN ('network', 'system', 'usb')),
        status TEXT NOT NULL CHECK (status IN ('succeeded', 'failed')),
        error_message TEXT,
        printed_at TEXT NOT NULL
      );

      INSERT INTO print_history_new SELECT * FROM print_history;
      DROP TABLE print_history;
      ALTER TABLE print_history_new RENAME TO print_history;
      CREATE INDEX print_history_invoice_id_idx ON print_history(invoice_id);
    `
  },
  {
    version: 5,
    sql: `
      -- Bulk printing batches and their link-only receipt relationships.
      -- No receipt data is duplicated; invoices remains the source of truth.
      CREATE TABLE print_batches (
        id TEXT PRIMARY KEY,
        batch_number TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        total_receipts INTEGER NOT NULL DEFAULT 0 CHECK (total_receipts >= 0),
        successful_prints INTEGER NOT NULL DEFAULT 0 CHECK (successful_prints >= 0),
        failed_prints INTEGER NOT NULL DEFAULT 0 CHECK (failed_prints >= 0),
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'printing', 'completed', 'partially_failed', 'failed'))
      );

      CREATE TABLE batch_receipts (
        id TEXT PRIMARY KEY,
        batch_id TEXT NOT NULL REFERENCES print_batches(id) ON DELETE CASCADE,
        receipt_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
        sequence_number INTEGER NOT NULL CHECK (sequence_number >= 0),
        print_status TEXT NOT NULL DEFAULT 'pending' CHECK (print_status IN ('pending', 'printing', 'succeeded', 'failed')),
        UNIQUE (batch_id, receipt_id)
      );

      CREATE INDEX print_batches_created_at_idx ON print_batches(created_at DESC);
      CREATE INDEX batch_receipts_batch_id_idx ON batch_receipts(batch_id);
      CREATE INDEX batch_receipts_receipt_id_idx ON batch_receipts(receipt_id);
    `
  },
  {
    version: 6,
    sql: `
      -- Partial vs full cut preference, stored alongside cut_after_print.
      ALTER TABLE printer_profiles ADD COLUMN partial_cut INTEGER NOT NULL DEFAULT 0 CHECK (partial_cut IN (0, 1));
    `
  },
  {
    version: 7,
    sql: `
      -- Receipt font selection (Font A / Font B), persisted per printer profile.
      ALTER TABLE printer_profiles ADD COLUMN font TEXT NOT NULL DEFAULT 'b' CHECK (font IN ('a', 'b'));
    `
  },
  {
    version: 8,
    sql: `
      -- Payment and receipt details printed by the receipt template.
      -- All optional: receipts stored before this migration keep empty values.
      ALTER TABLE invoices ADD COLUMN card_name TEXT NOT NULL DEFAULT '';
      ALTER TABLE invoices ADD COLUMN account_masked TEXT NOT NULL DEFAULT '';
      ALTER TABLE invoices ADD COLUMN approval TEXT NOT NULL DEFAULT '';
      ALTER TABLE invoices ADD COLUMN transaction_number TEXT NOT NULL DEFAULT '';
      ALTER TABLE invoices ADD COLUMN aid TEXT NOT NULL DEFAULT '';
      ALTER TABLE invoices ADD COLUMN application_label TEXT NOT NULL DEFAULT '';
      ALTER TABLE invoices ADD COLUMN card_type TEXT NOT NULL DEFAULT '';
      ALTER TABLE invoices ADD COLUMN ufn TEXT NOT NULL DEFAULT '';
      ALTER TABLE invoices ADD COLUMN receipt_number TEXT NOT NULL DEFAULT '';
      ALTER TABLE invoices ADD COLUMN clerk TEXT NOT NULL DEFAULT '';
    `
  },
  {
    version: 9,
    sql: `
      -- Credit or Debit, printed as "<type> Card Remit".
      ALTER TABLE invoices ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'Credit';
    `
  },
  {
    version: 10,
    sql: `
      -- Acceptance date, printed by the label scan receipt only.
      -- Nullable like expected_delivery_date: receipts stored before this
      -- migration have neither date.
      ALTER TABLE invoices ADD COLUMN acceptance_date TEXT;
    `
  },
  {
    version: 11,
    sql: `
      -- The receipt template the receipt is printed with. It is captured when
      -- the receipt is stored, so a reprint reproduces the same layout even
      -- after the setting in Settings changes. Receipts stored before this
      -- migration were printed with the label purchase receipt.
      ALTER TABLE invoices ADD COLUMN template_id TEXT NOT NULL DEFAULT 'label-purchase-receipt';
    `
  },
  {
    version: 12,
    sql: `
      -- Whether the receipt prints the payment details and the receipt
      -- details. Existing receipts keep both sections (1 = print).
      ALTER TABLE invoices ADD COLUMN include_payment INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE invoices ADD COLUMN include_receipt INTEGER NOT NULL DEFAULT 1;
    `
  }
]

function now() {
  return new Date().toISOString()
}

function requiredText(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${field} is required`)
  }
  return value.trim()
}

function updateInvoicePrintStatus(
  database,
  invoiceId,
  status,
  timestamp = now(),
  requiredStatus = null
) {
  if (!INVOICE_PRINT_STATUSES.includes(status)) {
    throw new Error('Invalid invoice print status')
  }

  const current = database
    .prepare('SELECT print_status FROM invoices WHERE id = ?')
    .get(invoiceId)?.print_status
  if (!current) return false
  if (requiredStatus && current !== requiredStatus) {
    throw new Error(`Invoice must be ${requiredStatus} to record a print result`)
  }
  if (current !== status && !INVOICE_PRINT_TRANSITIONS[current]?.includes(status)) {
    throw new Error(`Invalid invoice print status transition: ${current} -> ${status}`)
  }

  return (
    database
      .prepare(
        `UPDATE invoices SET print_status = ?, updated_at = ?
         WHERE id = ? AND print_status = ?`
      )
      .run(status, timestamp, invoiceId, current).changes > 0
  )
}

function optionalText(value, field) {
  if (value == null) return ''
  if (typeof value !== 'string') throw new Error(`${field} must be text`)
  return value.trim()
}

// ISO 4217 codes known to the runtime (ICU); no extra dependency needed.
const ISO_4217 =
  typeof Intl.supportedValuesOf === 'function'
    ? new Set(Intl.supportedValuesOf('currency'))
    : new Set()

// Every stored currency must be a real ISO 4217 code. The length check is only the fallback for runtimes that expose no code list.
function currencyCode(value, field) {
  const code = requiredText(value, field).toUpperCase()
  const unknown = ISO_4217.size > 0 ? !ISO_4217.has(code) : !/^[A-Z]{3}$/.test(code)
  if (unknown) throw new Error(`${code} is not a valid ISO 4217 currency code`)
  return code
}

function nonNegativeInteger(value, field) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${field} must be a non-negative integer`)
  }
  return value
}

function positiveInteger(value, field) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${field} must be a positive integer`)
  }
  return value
}

function positiveNumber(value, field) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`${field} must be a positive number`)
  }
  return value
}

function transaction(database, operation) {
  database.exec('BEGIN')
  try {
    const result = operation()
    database.exec('COMMIT')
    return result
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

export function createUserDataPaths(userDataPath) {
  return {
    database: join(userDataPath, 'database', 'invoices.sqlite'),
    uploads: join(userDataPath, 'uploads'),
    backups: join(userDataPath, 'backups')
  }
}

export function initializeUserData(userDataPath) {
  const paths = createUserDataPaths(userDataPath)
  mkdirSync(dirname(paths.database), { recursive: true })
  mkdirSync(paths.uploads, { recursive: true })
  mkdirSync(paths.backups, { recursive: true })
  return paths
}

export function openDatabase(databasePath) {
  mkdirSync(dirname(databasePath), { recursive: true })
  const database = new DatabaseSync(databasePath)
  database.exec('PRAGMA foreign_keys = ON')

  // Write-ahead logging. Bulk printing writes a row per receipt, so the
  // commits are frequent and each one used to cost an fsync. WAL keeps the
  // writes in a side file and lets them run without that fsync.
  // journal_mode is stored in the database header, so an existing database
  // switches over the next time it is opened; the data itself is untouched.
  database.exec('PRAGMA journal_mode = WAL')
  // NORMAL keeps the database consistent if the app crashes: a transaction is
  // either in the WAL or in the main file, never half of each. The trade-off
  // is that a power cut (not an app crash) can lose the transactions that are
  // still only in the WAL. They are recovered the next time the app opens the
  // database, but a copy of the .sqlite file taken at that moment would not
  // contain them.
  database.exec('PRAGMA synchronous = NORMAL')

  try {
    const current = Number(database.prepare('PRAGMA user_version').get().user_version)
    for (const migration of migrations) {
      if (migration.version <= current) continue
      transaction(database, () => {
        database.exec(migration.sql)
        database.exec(`PRAGMA user_version = ${migration.version}`)
      })
    }
  } catch (error) {
    database.close()
    throw error
  }

  return database
}

function mapCompany(row) {
  if (!row) return null
  return {
    defaultCurrency: row.default_currency,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapPrinter(row) {
  if (!row) return null
  return {
    id: row.id,
    name: row.name,
    connectionType: row.connection_type,
    networkHost: row.network_host,
    networkPort: row.network_port,
    systemPrinterName: row.system_printer_name,
    usbVendorId: row.usb_vendor_id,
    usbProductId: row.usb_product_id,
    paperWidthMm: row.paper_width_mm,
    printableWidthMm: row.printable_width_mm,
    characterWidth: row.character_width,
    dotDensity: row.dot_density ?? 8,
    encoding: row.encoding,
    cutAfterPrint: Boolean(row.cut_after_print),
    partialCut: Boolean(row.partial_cut),
    // font: row.font,  // let the printer choose its own default font
    feedLinesAfterPrint: row.feed_lines_after_print,
    timeoutMs: row.timeout_ms,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapInvoice(row, items = []) {
  if (!row) return null
  const destinationAddress = [
    row.destination_city,
    [row.destination_state, row.destination_zip].filter(Boolean).join(' ')
  ]
    .filter(Boolean)
    .join(', ')
  const shippingFrom = [
    row.sender_name,
    row.sender_street,
    row.sender_city,
    [row.sender_state, row.sender_zip].filter(Boolean).join(' '),
    row.sender_contact
  ]
    .filter(Boolean)
    .join('\n')

  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    invoiceDate: row.invoice_date,
    invoiceTime: row.invoice_time,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email,
    customerAddress: row.customer_address,
    currency: row.currency,
    subtotal: row.subtotal,
    insurance: row.insurance,
    total: row.total,
    shippingService: row.shipping_service,
    destinationCity: row.destination_city,
    destinationState: row.destination_state,
    destinationZip: row.destination_zip,
    destinationAddress,
    packageWeight: row.package_weight,
    expectedDeliveryDate: row.expected_delivery_date,
    acceptanceDate: row.acceptance_date || '',
    templateId: row.template_id || DEFAULT_RECEIPT_TEMPLATE_ID,
    trackingNumber: row.tracking_number,
    cardName: row.card_name || '',
    accountMasked: row.account_masked || '',
    approval: row.approval || '',
    transaction: row.transaction_number || '',
    aid: row.aid || '',
    applicationLabel: row.application_label || '',
    cardType: row.card_type || '',
    paymentMethod: row.payment_method || DEFAULT_CARD_PAYMENT_TYPE,
    ufn: row.ufn || '',
    receiptNumber: row.receipt_number || '',
    clerk: row.clerk || '',
    includePayment: row.include_payment !== 0,
    includeReceipt: row.include_receipt !== 0,
    senderName: row.sender_name,
    senderStreet: row.sender_street,
    senderCity: row.sender_city,
    senderState: row.sender_state,
    senderZip: row.sender_zip,
    senderContact: row.sender_contact,
    shippingFrom,
    insuranceLabel: row.insurance_label || '',
    notes: row.notes,
    printStatus: row.print_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items: items.map((item) => ({
      id: item.id,
      position: item.position,
      description: item.description,
      quantityMilli: item.quantity_milli,
      unitPrice: item.unit_price,
      lineTotal: item.line_total
    }))
  }
}

export function createDatabaseStore(databasePath) {
  const database = openDatabase(databasePath)

  const store = {
    getVersion() {
      return Number(database.prepare('PRAGMA user_version').get().user_version)
    },

    getSetting(key) {
      const row = database.prepare('SELECT value FROM settings WHERE key = ?').get(key)
      return row?.value ?? null
    },

    setSetting(key, value) {
      requiredText(key, 'Setting key')
      if (typeof value !== 'string') throw new Error('Setting value must be text')
      database
        .prepare(
          `INSERT INTO settings (key, value, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
        )
        .run(key, value, now())
    },

    nextInvoiceNumber() {
      const year = new Date().getFullYear()
      const key = `invoiceNumberSequence:${year}`
      // One statement: the increment and the read are atomic, so two callers can never be handed the same number.
      const row = database
        .prepare(
          `INSERT INTO settings (key, value, updated_at)
           VALUES (?, '1', ?)
           ON CONFLICT(key) DO UPDATE SET
             value = CAST(MAX(CAST(value AS INTEGER), 0) + 1 AS TEXT),
             updated_at = excluded.updated_at
           RETURNING value`
        )
        .get(key, now())
      return `INV-${year}-${String(Number(row.value)).padStart(4, '0')}`
    },

    getCompany() {
      return mapCompany(database.prepare('SELECT * FROM company_metadata WHERE id = 1').get())
    },

    saveCompany(input) {
      const defaultCurrency = currencyCode(input?.defaultCurrency, 'Default currency')
      const timestamp = now()
      const existing = store.getCompany()

      // created_at is set on first insert only; the UPDATE below never touches
      // it, so the original creation time survives every update.
      database
        .prepare(
          `INSERT INTO company_metadata
             (id, default_currency, created_at, updated_at)
           VALUES (1, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             default_currency = excluded.default_currency,
             updated_at = excluded.updated_at`
        )
        .run(defaultCurrency, existing?.createdAt ?? timestamp, timestamp)

      return store.getCompany()
    },

    listPrinters() {
      return database
        .prepare('SELECT * FROM printer_profiles ORDER BY created_at DESC')
        .all()
        .map(mapPrinter)
    },

    getPrinter(id) {
      return mapPrinter(database.prepare('SELECT * FROM printer_profiles WHERE id = ?').get(id))
    },

    savePrinter(input) {
      const id = requiredText(input?.id, 'Printer id')
      const name = requiredText(input?.name, 'Printer name')
      const connectionType = requiredText(input?.connectionType, 'Printer connection type')
      if (!['network', 'usb'].includes(connectionType)) {
        throw new Error('Printer connection type must be network or usb')
      }
      const networkHost = optionalText(input?.networkHost, 'Network host')
      const networkPort = input?.networkPort ?? 9100
      const usbVendorId = input?.usbVendorId == null ? null : Number(input.usbVendorId)
      const usbProductId = input?.usbProductId == null ? null : Number(input.usbProductId)
      if (connectionType === 'network' && !networkHost) {
        throw new Error('Network host is required')
      }
      if (connectionType === 'network' && (!Number.isInteger(networkPort) || networkPort < 1 || networkPort > 65535)) {
        throw new Error('Network port must be between 1 and 65535')
      }
      if (connectionType === 'usb') {
        if (!Number.isInteger(usbVendorId) || usbVendorId <= 0) {
          throw new Error('USB vendor ID is required')
        }
        if (!Number.isInteger(usbProductId) || usbProductId <= 0) {
          throw new Error('USB product ID is required')
        }
      }
      const paperWidthMm = positiveNumber(input?.paperWidthMm, 'Paper width')
      const printableWidthMm = positiveNumber(input?.printableWidthMm, 'Printable width')
      const characterWidth = positiveInteger(input?.characterWidth, 'Character width')
      const dotDensity = Number(input?.dotDensity) || 8
      if (dotDensity < 4 || dotDensity > 16) {
        throw new Error('Dot density must be between 4 and 16 dots per millimetre')
      }
      const encoding = requiredText(input?.encoding ?? 'CP437', 'Printer encoding')
      const cutAfterPrint = input?.cutAfterPrint ?? true
      const partialCut = input?.partialCut ?? false
      const feedLinesAfterPrint = input?.feedLinesAfterPrint ?? 0
      const timeoutMs = input?.timeoutMs ?? 5000
      if (typeof cutAfterPrint !== 'boolean')
        throw new Error('Cut after print must be true or false')
      if (typeof partialCut !== 'boolean')
        throw new Error('Partial cut must be true or false')
      const font = optionalText(input?.font, 'Receipt font')
      if (font !== undefined && !['a', 'b'].includes(font)) {
        throw new Error('Receipt font must be "a" or "b"')
      }
      if (!Number.isInteger(feedLinesAfterPrint) || feedLinesAfterPrint < 0) {
        throw new Error('Feed lines must be a non-negative integer')
      }
      if (!Number.isInteger(timeoutMs) || timeoutMs < 100) {
        throw new Error('Printer timeout must be at least 100 milliseconds')
      }
      const timestamp = now()
      const existing = store.getPrinter(id)

      database
        .prepare(
          `INSERT INTO printer_profiles
             (id, name, connection_type, network_host, network_port, system_printer_name,
              usb_vendor_id, usb_product_id,
              paper_width_mm, printable_width_mm, character_width, dot_density, encoding,
              cut_after_print, partial_cut, font, feed_lines_after_print, timeout_ms, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             connection_type = excluded.connection_type,
             network_host = excluded.network_host,
             network_port = excluded.network_port,
             system_printer_name = excluded.system_printer_name,
             usb_vendor_id = excluded.usb_vendor_id,
             usb_product_id = excluded.usb_product_id,
             paper_width_mm = excluded.paper_width_mm,
             printable_width_mm = excluded.printable_width_mm,
             character_width = excluded.character_width,
             dot_density = excluded.dot_density,
             encoding = excluded.encoding,
             cut_after_print = excluded.cut_after_print,
              partial_cut = excluded.partial_cut,
              font = excluded.font,
             feed_lines_after_print = excluded.feed_lines_after_print,
             timeout_ms = excluded.timeout_ms,
             updated_at = excluded.updated_at`
        )
        .run(
          id,
          name,
          connectionType,
          connectionType === 'network' ? networkHost : null,
          connectionType === 'network' ? networkPort : null,
          null,
          connectionType === 'usb' ? usbVendorId : null,
          connectionType === 'usb' ? usbProductId : null,
          paperWidthMm,
          printableWidthMm,
          characterWidth,
          dotDensity,
          encoding,
          cutAfterPrint ? 1 : 0,
          partialCut ? 1 : 0,
          font,
          feedLinesAfterPrint,
          timeoutMs,
          existing?.createdAt ?? timestamp,
          timestamp
        )

      return store.getPrinter(id)
    },

    listInvoices({ page = 1, pageSize = DEFAULT_PAGE_SIZE, search = '' } = {}) {
      const limit = Math.min(Math.max(Number(pageSize) || DEFAULT_PAGE_SIZE, 1), 100)
      const offset = (Math.max(Number(page) || 1, 1) - 1) * limit
      const query = String(search ?? '').trim()
      const filter = query
        ? 'WHERE instr(lower(invoice_number), lower(?)) > 0 OR instr(lower(tracking_number), lower(?)) > 0 OR instr(lower(destination_city), lower(?)) > 0 OR instr(lower(destination_state), lower(?)) > 0 OR instr(lower(destination_zip), lower(?)) > 0'
        : ''
      const params = query ? [query, query, query, query, query] : []
      const total = database
        .prepare(`SELECT COUNT(*) AS count FROM invoices ${filter}`)
        .get(...params).count
      const rows = database
        .prepare(`SELECT * FROM invoices ${filter} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
        .all(...params, limit, offset)
      return { rows: rows.map((row) => mapInvoice(row)), total }
    },

    getInvoice(id) {
      const row = database.prepare('SELECT * FROM invoices WHERE id = ?').get(id)
      if (!row) return null
      const items = database
        .prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY position')
        .all(id)
      return mapInvoice(row, items)
    },

    saveInvoice(input, items) {
      const id = requiredText(input?.id, 'Invoice id')
      const invoiceNumber = requiredText(input?.invoiceNumber, 'Invoice number')
      const invoiceDate = requiredText(input?.invoiceDate, 'Invoice date')
      const invoiceTime = requiredText(input?.invoiceTime, 'Invoice time')
      const currency = currencyCode(input?.currency ?? 'USD', 'Invoice currency')
      const paymentMethodInput = optionalText(input?.paymentMethod, 'Payment type')
      const paymentMethod = paymentMethodInput
        ? CARD_PAYMENT_TYPES.find((type) => type.toLowerCase() === paymentMethodInput.toLowerCase())
        : DEFAULT_CARD_PAYMENT_TYPE
      if (!paymentMethod) {
        throw new Error(`Payment type must be one of: ${CARD_PAYMENT_TYPES.join(', ')}`)
      }
      // The template the receipt is printed with. It is captured when the
      // receipt is stored, so a reprint reproduces the same layout.
      const templateId = input?.templateId
        ? requiredText(input.templateId, 'Receipt template')
        : DEFAULT_RECEIPT_TEMPLATE_ID
      if (!isReceiptTemplateId(templateId)) {
        throw new Error(
          `Receipt template "${templateId}" is not available. Choose a template in Settings.`
        )
      }
      if (!Array.isArray(items) || items.length === 0) {
        throw new Error('Invoice must contain at least one line item')
      }

      const normalizedItems = items.map((item, position) => {
        const itemId = requiredText(item?.id, 'Line item id')
        const description = requiredText(item?.description, 'Line item description')
        const quantityMilli = positiveInteger(item?.quantityMilli, 'Line item quantity')
        const unitPrice = nonNegativeInteger(item?.unitPrice, 'Line item unit price')
        const lineTotal = Math.round((quantityMilli * unitPrice) / 1000)
        return { id: itemId, position, description, quantityMilli, unitPrice, lineTotal }
      })
      const subtotal = normalizedItems.reduce((sum, item) => sum + item.lineTotal, 0)
      const insurance = 0
      const total = subtotal
      const existing = store.getInvoice(id)
      const timestamp = now()

      transaction(database, () => {
        database
          .prepare(
            `INSERT INTO invoices
               (id, invoice_number, invoice_date, invoice_time, customer_name, customer_phone,
                customer_email, customer_address, currency, subtotal, insurance, total,
                shipping_service, destination_city, destination_state, destination_zip,
                package_weight, expected_delivery_date, acceptance_date, tracking_number,
                card_name, account_masked, approval, transaction_number, aid,
                application_label, card_type, payment_method, ufn, receipt_number, clerk,
                include_payment, include_receipt,
                sender_name, sender_street, sender_city, sender_state, sender_zip, sender_contact,
                insurance_label, notes, template_id, print_status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?,
                     ?, ?, ?, ?, ?,
                     ?, ?, ?, ?, ?,
                     ?, ?, ?, ?, ?,
                     ?, ?, ?, ?, ?,
                     ?, ?, ?, ?, ?,
                     ?, ?, ?, ?, ?,
                     ?, ?, ?, ?, ?,
                     ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               invoice_number = excluded.invoice_number,
               invoice_date = excluded.invoice_date,
               invoice_time = excluded.invoice_time,
               customer_name = excluded.customer_name,
               customer_phone = excluded.customer_phone,
               customer_email = excluded.customer_email,
               customer_address = excluded.customer_address,
               currency = excluded.currency,
               subtotal = excluded.subtotal,
               insurance = excluded.insurance,
               total = excluded.total,
               shipping_service = excluded.shipping_service,
               destination_city = excluded.destination_city,
               destination_state = excluded.destination_state,
               destination_zip = excluded.destination_zip,
               package_weight = excluded.package_weight,
               expected_delivery_date = excluded.expected_delivery_date,
               acceptance_date = excluded.acceptance_date,
               tracking_number = excluded.tracking_number,
               card_name = excluded.card_name,
               account_masked = excluded.account_masked,
               approval = excluded.approval,
               transaction_number = excluded.transaction_number,
               aid = excluded.aid,
               application_label = excluded.application_label,
               card_type = excluded.card_type,
               payment_method = excluded.payment_method,
               ufn = excluded.ufn,
               receipt_number = excluded.receipt_number,
               clerk = excluded.clerk,
               include_payment = excluded.include_payment,
               include_receipt = excluded.include_receipt,
               sender_name = excluded.sender_name,
               sender_street = excluded.sender_street,
               sender_city = excluded.sender_city,
               sender_state = excluded.sender_state,
               sender_zip = excluded.sender_zip,
               sender_contact = excluded.sender_contact,
               insurance_label = excluded.insurance_label,
               notes = excluded.notes,
               template_id = excluded.template_id,
               print_status = excluded.print_status,
               updated_at = excluded.updated_at`
          )
          .run(
            id,
            invoiceNumber,
            invoiceDate,
            invoiceTime,
            optionalText(input?.customerName, 'Customer name'),
            optionalText(input?.customerPhone, 'Customer phone'),
            optionalText(input?.customerEmail, 'Customer email'),
            optionalText(input?.customerAddress, 'Customer address'),
            currency,
            subtotal,
            insurance,
            total,
            optionalText(input?.shippingService, 'Shipping service'),
            optionalText(input?.destinationCity, 'Destination city'),
            optionalText(input?.destinationState, 'Destination state'),
            optionalText(input?.destinationZip, 'Destination ZIP'),
            optionalText(input?.packageWeight, 'Package weight'),
            input?.expectedDeliveryDate
              ? optionalText(input.expectedDeliveryDate, 'Expected delivery date')
              : null,
            input?.acceptanceDate ? optionalText(input.acceptanceDate, 'Acceptance date') : null,
            optionalText(input?.trackingNumber, 'Tracking number'),
            optionalText(input?.cardName, 'Card name'),
            optionalText(input?.accountMasked, 'Account number'),
            optionalText(input?.approval, 'Approval code'),
            optionalText(input?.transaction, 'Transaction number'),
            optionalText(input?.aid, 'AID'),
            optionalText(input?.applicationLabel, 'Application label'),
            optionalText(input?.cardType, 'Card type'),
            paymentMethod,
            optionalText(input?.ufn, 'UFN'),
            optionalText(input?.receiptNumber, 'Receipt number'),
            optionalText(input?.clerk, 'Clerk'),
            input?.includePayment === false ? 0 : 1,
            input?.includeReceipt === false ? 0 : 1,
            optionalText(input?.senderName, 'Sender name'),
            optionalText(input?.senderStreet, 'Sender street'),
            optionalText(input?.senderCity, 'Sender city'),
            optionalText(input?.senderState, 'Sender state'),
            optionalText(input?.senderZip, 'Sender ZIP'),
            optionalText(input?.senderContact, 'Sender contact'),
            optionalText(input?.insuranceLabel, 'Insurance label'),
            optionalText(input?.notes, 'Invoice notes'),
            templateId,
            existing?.printStatus ?? 'not_printed',
            existing?.createdAt ?? timestamp,
            timestamp
          )

        database.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(id)
        const insertItem = database.prepare(
          `INSERT INTO invoice_items
             (id, invoice_id, position, description, quantity_milli, unit_price, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        for (const item of normalizedItems) {
          insertItem.run(
            item.id,
            id,
            item.position,
            item.description,
            item.quantityMilli,
            item.unitPrice,
            item.lineTotal
          )
        }
      })

      return store.getInvoice(id)
    },

    deleteInvoice(id) {
      throw new Error('Invoice deletion is disabled. Receipts are retained for batch history integrity.')
    },

    setInvoicePrintStatus(id, status) {
      const invoiceId = requiredText(id, 'Invoice id')
      return updateInvoicePrintStatus(database, invoiceId, status)
    },

    failInterruptedPrints() {
      return database
        .prepare(
          `UPDATE invoices SET print_status = 'failed', updated_at = ?
             WHERE print_status = 'printing'`
        )
        .run(now()).changes
    },

    addPrintHistory(input) {
      const id = requiredText(input?.id, 'Print history id')
      const invoiceId = input?.invoiceId ? requiredText(input.invoiceId, 'Invoice id') : null
      const printerId = input?.printerId ? optionalText(input.printerId, 'Printer id') : null
      const printerName = requiredText(input?.printerName, 'Printer name')
      const connectionMethod = requiredText(input?.connectionMethod, 'Connection method')
      if (!['network', 'system', 'usb'].includes(connectionMethod)) {
        throw new Error('Connection method must be network, system or usb')
      }
      const status = requiredText(input?.status, 'Print status')
      if (!['succeeded', 'failed'].includes(status)) {
        throw new Error('Print status must be succeeded or failed')
      }
      const errorMessage = input?.errorMessage
        ? optionalText(input.errorMessage, 'Error message')
        : null
      const printedAt = now()

      database
        .prepare(
          `INSERT INTO print_history
             (id, invoice_id, printer_id, printer_name, connection_method, status, error_message, printed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          invoiceId,
          printerId,
          printerName,
          connectionMethod,
          status,
          errorMessage,
          printedAt
        )

      return {
        id,
        invoiceId,
        printerId,
        printerName,
        connectionMethod,
        status,
        errorMessage,
        printedAt
      }
    },

    recordPrintResult(input) {
      const id = requiredText(input?.id, 'Print history id')
      const invoiceId = requiredText(input?.invoiceId, 'Invoice id')
      const printerId = input?.printerId ? optionalText(input.printerId, 'Printer id') : null
      const printerName = requiredText(input?.printerName, 'Printer name')
      const connectionMethod = requiredText(input?.connectionMethod, 'Connection method')
      if (!['network', 'system', 'usb'].includes(connectionMethod)) {
        throw new Error('Connection method must be network, system or usb')
      }
      const status = requiredText(input?.status, 'Print status')
      if (!['succeeded', 'failed'].includes(status)) {
        throw new Error('Print status must be succeeded or failed')
      }
      const errorMessage = input?.errorMessage
        ? optionalText(input.errorMessage, 'Error message')
        : null
      const printedAt = now()

      transaction(database, () => {
        if (!updateInvoicePrintStatus(database, invoiceId, status, printedAt, 'printing')) {
          throw new Error('Invoice not found')
        }
        database
          .prepare(
            `INSERT INTO print_history
               (id, invoice_id, printer_id, printer_name, connection_method, status, error_message, printed_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            id,
            invoiceId,
            printerId,
            printerName,
            connectionMethod,
            status,
            errorMessage,
            printedAt
          )
      })

      return {
        id,
        invoiceId,
        printerId,
        printerName,
        connectionMethod,
        status,
        errorMessage,
        printedAt
      }
    },

    listPrintHistory(invoiceId) {
      const rows = invoiceId
        ? database
            .prepare('SELECT * FROM print_history WHERE invoice_id = ? ORDER BY printed_at DESC')
            .all(invoiceId)
        : database.prepare('SELECT * FROM print_history ORDER BY printed_at DESC').all()
      return rows.map((row) => ({
        id: row.id,
        invoiceId: row.invoice_id,
        printerId: row.printer_id,
        printerName: row.printer_name,
        connectionMethod: row.connection_method,
        status: row.status,
        errorMessage: row.error_message,
        printedAt: row.printed_at
      }))
    },

    // The batch is created before the first receipt is printed (Option B).
    // `receiptIds` may be empty then: the receipts are linked into the batch
    // one by one while they print, and `options.totalReceipts` records how
    // many the batch is planned to hold.
    createBatch(batchNumber, receiptIds = [], options = {}) {
      const id = requiredText(batchNumber, 'Batch number')
      const ids = Array.isArray(receiptIds) ? receiptIds : []
      const planned =
        options.totalReceipts === undefined || options.totalReceipts === null
          ? ids.length
          : Math.max(Number(options.totalReceipts) || 0, 0)
      if (ids.length === 0 && planned === 0) {
        throw new Error('Batch must contain at least one receipt')
      }
      // A batch starts as pending or printing; the terminal statuses are
      // written by updateBatchProgress when the run ends.
      const status = options.status ?? 'pending'
      if (!['pending', 'printing'].includes(status)) {
        throw new Error('A new batch can only be pending or printing')
      }
      const timestamp = now()
      const batchId = randomUUID()

      return transaction(database, () => {
        database
          .prepare(
            `INSERT INTO print_batches
               (id, batch_number, created_at, total_receipts, successful_prints, failed_prints, status)
             VALUES (?, ?, ?, ?, 0, 0, ?)`
          )
          .run(batchId, id, timestamp, planned, status)

        if (ids.length > 0) {
          const insertLink = database.prepare(
            `INSERT INTO batch_receipts (id, batch_id, receipt_id, sequence_number)
             VALUES (?, ?, ?, ?)`
          )
          ids.forEach((receiptId, index) => {
            insertLink.run(randomUUID(), batchId, receiptId, index)
          })
        }

        return {
          id: batchId,
          batchNumber: id,
          createdAt: timestamp,
          totalReceipts: planned,
          successfulPrints: 0,
          failedPrints: 0,
          status
        }
      })
    },

    // Links one printed receipt into its batch and stores the running counters
    // in the same transaction, so a crash can never leave the counters behind
    // the receipts. Linking the same receipt twice is a no-op.
    linkReceiptToBatch(batchId, receiptId, sequenceNumber, successfulPrints, failedPrints) {
      const batchIdText = requiredText(batchId, 'Batch id')
      const receiptIdText = requiredText(receiptId, 'Receipt id')
      const sequence = Number(sequenceNumber)
      if (!Number.isInteger(sequence) || sequence < 0) {
        throw new Error('Sequence number must be a non-negative integer')
      }
      const successful = Math.max(Number(successfulPrints) || 0, 0)
      const failed = Math.max(Number(failedPrints) || 0, 0)

      return transaction(database, () => {
        database
          .prepare(
            `INSERT OR IGNORE INTO batch_receipts (id, batch_id, receipt_id, sequence_number)
             VALUES (?, ?, ?, ?)`
          )
          .run(randomUUID(), batchIdText, receiptIdText, sequence)

        database
          .prepare(
            `UPDATE print_batches
                SET successful_prints = ?, failed_prints = ?
              WHERE id = ?`
          )
          .run(successful, failed, batchIdText)

        return true
      })
    },

    // The batches that are still in a given status. Used to find the runs that
    // an app crash left behind.
    listBatchesByStatus(status) {
      const wanted = requiredText(status, 'Batch status')
      return database
        .prepare(
          `SELECT * FROM print_batches WHERE status = ? ORDER BY created_at ASC, id ASC`
        )
        .all(wanted)
        .map((row) => ({
          id: row.id,
          batchNumber: row.batch_number,
          createdAt: row.created_at,
          totalReceipts: row.total_receipts,
          successfulPrints: row.successful_prints,
          failedPrints: row.failed_prints,
          status: row.status
        }))
    },

    listBatches({ page = 1, pageSize = 15, search = '' } = {}) {
      const limit = Math.min(Math.max(Number(pageSize) || 15, 1), 100)
      const offset = (Math.max(Number(page) || 1, 1) - 1) * limit
      const query = String(search ?? '').trim()
      const filter = query ? 'WHERE instr(lower(batch_number), lower(?)) > 0' : ''
      const params = query ? [query] : []
      const total = database
        .prepare(`SELECT COUNT(*) AS count FROM print_batches ${filter}`)
        .get(...params).count
      const rows = database
        .prepare(
          `SELECT * FROM print_batches ${filter} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`
        )
        .all(...params, limit, offset)
      return {
        rows: rows.map((row) => ({
          id: row.id,
          batchNumber: row.batch_number,
          createdAt: row.created_at,
          totalReceipts: row.total_receipts,
          successfulPrints: row.successful_prints,
          failedPrints: row.failed_prints,
          status: row.status
        })),
        total
      }
    },

    getBatch(batchId) {
      const id = requiredText(batchId, 'Batch id')
      const batch = database
        .prepare('SELECT * FROM print_batches WHERE id = ?')
        .get(id)
      if (!batch) return null
      // One JOIN instead of one lookup per receipt: a 600-receipt batch used
      // to run 601 queries. The invoice row owns the print status - it is
      // written by every print attempt. batch_receipts.print_status was never
      // written and stayed at its 'pending' default, so it cannot be used to
      // find failed receipts.
      const receipts = database
        .prepare(
          `SELECT i.* FROM batch_receipts br
             JOIN invoices i ON i.id = br.receipt_id
            WHERE br.batch_id = ?
            ORDER BY br.sequence_number ASC`
        )
        .all(id)
        .map((row) => mapInvoice(row))
      return {
        id: batch.id,
        batchNumber: batch.batch_number,
        createdAt: batch.created_at,
        totalReceipts: batch.total_receipts,
        successfulPrints: batch.successful_prints,
        failedPrints: batch.failed_prints,
        status: batch.status,
        receipts
      }
    },

    // `totalReceipts` is optional: it is only written when the caller knows
    // the final size of the batch (a run that linked fewer receipts than it
    // planned, e.g. after a cancellation).
    updateBatchProgress(batchId, status, successfulPrints, failedPrints, totalReceipts) {
      const id = requiredText(batchId, 'Batch id')
      if (totalReceipts === undefined || totalReceipts === null) {
        database
          .prepare(
            `UPDATE print_batches
               SET status = ?, successful_prints = ?, failed_prints = ?
             WHERE id = ?`
          )
          .run(status, successfulPrints, failedPrints, id)
      } else {
        database
          .prepare(
            `UPDATE print_batches
               SET status = ?, successful_prints = ?, failed_prints = ?, total_receipts = ?
             WHERE id = ?`
          )
          .run(
            status,
            successfulPrints,
            failedPrints,
            Math.max(Number(totalReceipts) || 0, 0),
            id
          )
      }
      return true
    },

    close() {
      database.close()
    }
  }

  return store
}
