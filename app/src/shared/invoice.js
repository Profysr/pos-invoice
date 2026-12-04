const MONEY_PATTERN = /^(\d*)(?:\.(\d{1,2}))?$/

// Card payment types printed on the receipt ("Credit Card Remit" / "Debit Card Remit").
export const CARD_PAYMENT_TYPES = ['Credit', 'Debit']
export const DEFAULT_CARD_PAYMENT_TYPE = CARD_PAYMENT_TYPES[0]

// "credit" -> "Credit"; anything else -> ''.
export function normalizePaymentMethod(value) {
  const candidate = String(value ?? '')
    .trim()
    .toLowerCase()
  return CARD_PAYMENT_TYPES.find((type) => type.toLowerCase() === candidate) ?? ''
}

// Card brand labels are printed in uppercase.
export function toUpperCardText(value) {
  return String(value ?? '')
    .trim()
    .toUpperCase()
}

// Keep only the last four characters of an account number.
// "1234567890122786" -> "XXXXXXXXXXXX2786" (idempotent: masking twice is the same).
export function maskAccountNumber(value) {
  const text = String(value ?? '').trim()
  if (!text) return ''
  const visible = text.slice(-4)
  return 'X'.repeat(Math.max(text.length - visible.length, 0)) + visible
}

function requiredText(value, field) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) throw new Error(`${field} is required`)
  return text
}

function optionalText(value, field) {
  if (value == null) return ''
  if (typeof value !== 'string') throw new Error(`${field} must be text`)
  return value.trim()
}

// Keep only digits and one decimal point for the price input field.
export function sanitizeMoneyInput(value) {
  const raw = String(value ?? '')
  if (raw.trim().startsWith('-')) return ''
  const cleaned = raw.replace(/[^\d.]/g, '')
  const dot = cleaned.indexOf('.')
  if (dot === -1) return cleaned
  return cleaned.slice(0, dot + 1) + cleaned.slice(dot + 1).replace(/\./g, '').slice(0, 2)
}

// Parse a money string into integer minor units (cents) for database storage.
export function parseMoneyToMinorUnits(value, field = 'Amount') {
  const text = String(value ?? '')
    .trim()
    .replace(/,/g, '')
  const match = MONEY_PATTERN.exec(text)
  if (!match || (!match[1] && !match[2])) {
    throw new Error(`${field} must be a non-negative amount with up to two decimals`)
  }

  const whole = match[1] || '0'
  const fraction = (match[2] || '').padEnd(2, '0')
  const minorUnits = Number(whole) * 100 + Number(fraction)
  if (!Number.isSafeInteger(minorUnits)) throw new Error(`${field} is too large`)
  return minorUnits
}

// "9201990367007536409945" -> "9201 9903 6700 7536 4099 45"
export function groupTrackingNumber(value) {
  const text = String(value ?? '').trim();
  if (!text || !/^\d+$/.test(text)) return text;
  return text.replace(/(\d{4})(?=\d)/g, '$1 ');
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Parse "yyyy-mm-dd" without the UTC shift that new Date('2026-11-10') causes.
function parseLocalDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? '').trim());
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

function receiptDateParts(value) {
  const date = parseLocalDate(value);
  if (!date) return null;
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return { month, day, year: date.getFullYear(), weekday: WEEKDAYS[date.getDay()] };
}

// "2026-08-10" -> "Mon 08/10/2026"
export function formatReceiptDate(value) {
  const parts = receiptDateParts(value);
  if (!parts) return '';
  return `${parts.weekday} ${parts.month}/${parts.day}/${parts.year}`;
}

// "2026-08-10" -> "08/10/2026" — the receipt header date carries no weekday.
export function formatReceiptDateOnly(value) {
  const parts = receiptDateParts(value);
  if (!parts) return '';
  return `${parts.month}/${parts.day}/${parts.year}`;
}

// "18:06" -> "06:06 PM"
export function formatReceiptTime(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value ?? '').trim());
  if (!match) return '';
  const hours = Number(match[1]);
  if (hours > 23) return '';
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${String(hour12).padStart(2, '0')}:${match[2]} ${suffix}`;
}

// Format minor units as a dollar string with thousands grouping and two decimals.
// e.g. 6522 -> "$65.22", 1234567 -> "$12,345.67"
export function formatPrice(minorUnits) {
  const dollars = (Number(minorUnits) / 100).toFixed(2)
  const [whole, fraction] = dollars.split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `$${grouped}.${fraction}`
}

export function formatSenderContact(values) {
  const hasContactParts = ['senderContactArea', 'senderContactPrefix', 'senderContactLine'].some(
    (key) => values?.[key] != null
  )
  if (hasContactParts) {
    const area = optionalText(values?.senderContactArea, 'Sender contact area code')
    const prefix = optionalText(values?.senderContactPrefix, 'Sender contact prefix')
    const line = optionalText(values?.senderContactLine, 'Sender contact line number')
    return area || prefix || line ? `(${area})${prefix}-${line}` : ''
  }
  return optionalText(values?.senderContact, 'Sender contact')
}

export function buildShippingReceiptFields(values) {
  const senderName = optionalText(values?.senderName, 'Sender name')
  const senderStreet = optionalText(values?.senderStreet, 'Sender street')
  const senderCity = optionalText(values?.senderCity, 'Sender city')
  const senderState = optionalText(values?.senderState, 'Sender state')
  const senderZip = optionalText(values?.senderZip, 'Sender ZIP')
  const senderContact = formatSenderContact(values)
  const destinationCity = optionalText(values?.destCity, 'Destination city')
  const destinationState = optionalText(values?.destState, 'Destination state')
  const destinationZip = optionalText(values?.destZip, 'Destination ZIP')
  const weightLb = optionalText(values?.weightLb, 'Weight pounds')
  const weightOz = optionalText(values?.weightOz, 'Weight ounces')
  const destinationStateZip = [destinationState, destinationZip].filter(Boolean).join(' ')

  return {
    senderName,
    senderStreet,
    senderCity,
    senderState,
    senderZip,
    senderContact,
    destinationCity,
    destinationState,
    destinationZip,
    shippingFrom: [
      senderName,
      [senderStreet, senderCity].filter(Boolean).join(' '),
      [senderState, senderZip].filter(Boolean).join(' '),
      senderContact
    ]
      .filter(Boolean)
      .join('\n'),
    destinationAddress: [destinationCity, destinationStateZip].filter(Boolean).join(', '),
    packageWeight: [weightLb && `${weightLb} lb`, weightOz && `${weightOz} oz`]
      .filter(Boolean)
      .join(' ')
  }
}

function splitPackageWeight(value) {
  const match = String(value ?? '')
    .trim()
    .match(/^(\d+(?:\.\d+)?)\s+lb\s+(\d+(?:\.\d+)?)\s+oz$/i)
  return { weightLb: match?.[1] || '', weightOz: match?.[2] || '' }
}

export function splitSenderContact(value) {
  const match = String(value ?? '')
    .trim()
    .match(/^\(?(\d{3})\)?[\s.-]?(\d{3})[\s.-]?(\d{4})$/)
  return {
    senderContactArea: match?.[1] || '',
    senderContactPrefix: match?.[2] || '',
    senderContactLine: match?.[3] || ''
  }
}

export function normalizeShippingReceiptDraft(values, id) {
  const shipping = buildShippingReceiptFields(values)
  const invoice = {
    id: requiredText(id, 'Receipt id'),
    // The template the receipt is printed with. Empty means "not chosen yet": the main process stamps the template selected in Settings when it stores the receipt.
    templateId: optionalText(values?.templateId, 'Receipt template'),
    invoiceNumber: requiredText(values?.invoiceNumber, 'Reference number'),
    invoiceDate: requiredText(values?.date, 'Date'),
    invoiceTime: requiredText(values?.time, 'Time'),
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    customerAddress: '',
    currency: 'USD',
    insurance: 0,
    shippingService: optionalText(values?.service, 'Shipping service'),
    ...shipping,
    expectedDeliveryDate: optionalText(values?.expectedDeliveryDate, 'Expected delivery'),
    acceptanceDate: optionalText(values?.acceptanceDate, 'Acceptance date'),
    // The form switches that decide whether these sections are printed.
    includePayment: values?.includePayment !== false,
    includeReceipt: values?.includeReceipt !== false,
    trackingNumber: requiredText(values?.trackingNumber, 'Tracking number'),
    cardName: optionalText(values?.cardName, 'Card name'),
    accountMasked: optionalText(values?.accountMasked, 'Account number'),
    approval: optionalText(values?.approval, 'Approval code'),
    transaction: optionalText(values?.transaction, 'Transaction number'),
    aid: optionalText(values?.aid, 'AID'),
    applicationLabel: toUpperCardText(values?.applicationLabel),
    cardType: toUpperCardText(values?.cardType),
    paymentMethod: normalizePaymentMethod(values?.paymentMethod) || DEFAULT_CARD_PAYMENT_TYPE,
    ufn: optionalText(values?.ufn, 'UFN'),
    receiptNumber: optionalText(values?.receiptNumber, 'Receipt number'),
    clerk: optionalText(values?.clerk, 'Clerk'),
    notes: ''
  }

  const price = parseMoneyToMinorUnits(values?.price, 'Price')
  const items = [
    {
      id: `${invoice.id}-service`,
      description: invoice.shippingService || 'Prepaid Mail',
      quantityMilli: 1000,
      unitPrice: price
    }
  ]

  return { invoice, items }
}

/**
 * Build template-ready receipt data from raw invoice form values.
 *
 * This is the single data-preparation function used by both preview and
 * printing. It accepts raw form values (or a DB-shaped invoice) and returns
 * one predictable object whose field names match the placeholders in
 * new-template.json.
 *
 * Money is kept as integer minor units (the database representation) and
 * formatted only by the template's `money:$` filter at render time.
 * Dates and times are pre-formatted here (not by the template's locale-dependent
 * `date` filter) so preview and printing show identical, stable values:
 *   - date: "Mon 08/10/2026"
 *   - time: "6:06 PM"
 * Tracking numbers are grouped here because no template filter exists for that.
 *
 * @param {object} values - raw Mantine form values or DB-shaped invoice
 * @returns {object} template-ready data object
 */
export function makeReceiptData(values) {
  // Detect DB-shaped invoice (has invoiceDate) vs form values (has date)
  const isDbInvoice = values.invoiceDate !== undefined

  const senderContact = formatSenderContact(values)

  const shippingFrom = [
    values.senderName,
    [values.senderStreet, values.senderCity].filter(Boolean).join(' '),
    [values.senderState, values.senderZip].filter(Boolean).join(' '),
    senderContact
  ]
    .filter(Boolean)
    .join('\n')

  const destinationStateZip = [values.destState || values.destinationState, values.destZip || values.destinationZip]
    .filter(Boolean)
    .join(' ')
  const destinationAddress = [values.destCity || values.destinationCity, destinationStateZip]
    .filter(Boolean)
    .join(', ')

  const packageWeight = values.packageWeight
    ? values.packageWeight
    : [values.weightLb && `${values.weightLb} lb`, values.weightOz && `${values.weightOz} oz`]
        .filter(Boolean)
        .join(' ')

  let price = 0
  if (isDbInvoice) {
    price = Number(values.subtotal) || 0
  } else if (values.price) {
    try {
      price = parseMoneyToMinorUnits(values.price, 'Price')
    } catch {
      // Invalid price while typing — form validation will surface the error.
      // Default to 0 so render doesn't crash; preview shows $0.00 until fixed.
      price = 0
    }
  }

  const service = values.service || values.shippingService || 'Prepaid Mail'
  const item = {
    name: service,
    description: service,
    qty: '1',
    unitPrice: '',
    price: formatPrice(price)
  }

  return {
    store: {
      // The sender name is not collected anymore: the header shows the city.
      name: values.senderCity || '',
      address: values.senderStreet || '',
      city: values.senderCity || '',
      state: values.senderState || '',
      zip: values.senderZip || ''
      // contact: senderContact — the receipt prints a hardcoded www.usps.com
      // here, so the sender phone is no longer part of the template contract.
    },
    date: formatReceiptDateOnly(isDbInvoice ? values.invoiceDate : (values.date || '')),
    time: formatReceiptTime(isDbInvoice ? values.invoiceTime : (values.time || '')),
    items: [item],
    shipping: {
      destination: destinationAddress,
      expectedDelivery: formatReceiptDate(values.expectedDeliveryDate || ''),
      acceptanceDate: formatReceiptDate(values.acceptanceDate || ''),
      trackingNumber: groupTrackingNumber(values.trackingNumber || ''),
      // Unspaced copy: the tracking QR encodes a URL, which cannot carry the grouped spaces the printed tracking number uses.
      trackingNumberRaw: values.trackingNumber || '',
      weight: packageWeight
    },
    total: formatPrice(price),
    grandTotal: formatPrice(price),
    shippingFrom,
    destinationAddress,
    packageWeight,
    // Template switches: the receipt template prints the payment and the
    // receipt details only when these are on.
    includePayment: values.includePayment !== false,
    includeReceipt: values.includeReceipt !== false,
    payment: {
      cardName: values.cardName || '',
      accountMasked: maskAccountNumber(values.accountMasked),
      approval: values.approval || '',
      transaction: values.transaction || '',
      aid: values.aid || '',
      applicationLabel: toUpperCardText(values.applicationLabel),
      cardType: toUpperCardText(values.cardType),
      paymentMethod: normalizePaymentMethod(values.paymentMethod) || DEFAULT_CARD_PAYMENT_TYPE
    },
    receipt: {
      ufn: values.ufn || '',
      number: values.receiptNumber || '',
      clerk: values.clerk || ''
    }
  }
}

// Convert a stored receipt back into the editable draft values.
export function storedShippingReceiptToDraft(invoice) {
  if (!invoice) throw new Error('Receipt is missing')
  const weight = splitPackageWeight(invoice.packageWeight)
  const contact = splitSenderContact(invoice.senderContact || '')

  return {
    invoiceNumber: invoice.invoiceNumber,
    // The stored template travels with the draft: editing a receipt and printing it again must use the layout it was created with.
    templateId: invoice.templateId || '',
    date: invoice.invoiceDate,
    time: invoice.invoiceTime,
    currency: invoice.currency,
    trackingNumber: invoice.trackingNumber,
    price: ((Number(invoice.subtotal) || 0) / 100).toFixed(2),
    senderName: invoice.senderName || '',
    senderStreet: invoice.senderStreet || '',
    senderCity: invoice.senderCity || '',
    senderState: invoice.senderState || '',
    senderZip: invoice.senderZip || '',
    senderContact: invoice.senderContact || '',
    ...contact,
    expectedDeliveryDate: invoice.expectedDeliveryDate || '',
    acceptanceDate: invoice.acceptanceDate || '',
    includePayment: invoice.includePayment !== false,
    includeReceipt: invoice.includeReceipt !== false,
    service: invoice.shippingService || '',
    destCity: invoice.destinationCity || '',
    destState: invoice.destinationState || '',
    destZip: invoice.destinationZip || '',
    weightLb: weight.weightLb,
    weightOz: weight.weightOz,
    cardName: invoice.cardName || '',
    accountMasked: invoice.accountMasked || '',
    approval: invoice.approval || '',
    transaction: invoice.transaction || '',
    aid: invoice.aid || '',
    applicationLabel: toUpperCardText(invoice.applicationLabel),
    cardType: toUpperCardText(invoice.cardType),
    paymentMethod: normalizePaymentMethod(invoice.paymentMethod) || DEFAULT_CARD_PAYMENT_TYPE,
    ufn: invoice.ufn || '',
    receiptNumber: invoice.receiptNumber || '',
    clerk: invoice.clerk || ''
  }
}
