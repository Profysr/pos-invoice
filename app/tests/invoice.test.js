import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildShippingReceiptFields,
  formatPrice,
  makeReceiptData,
  maskAccountNumber,
  normalizeShippingReceiptDraft,
  parseMoneyToMinorUnits,
  sanitizeMoneyInput,
  storedShippingReceiptToDraft
} from '../src/shared/invoice.js'

test('masks an account number down to its last four characters', () => {
  assert.equal(maskAccountNumber('1234567890122786'), 'XXXXXXXXXXXX2786')
  assert.equal(maskAccountNumber('XXXXXXXXXXXX2786'), 'XXXXXXXXXXXX2786')
  assert.equal(maskAccountNumber('1234-5678-9012-3456'), 'XXXXXXXXXXXXXXX3456')
  assert.equal(maskAccountNumber('2786'), '2786')
  assert.equal(maskAccountNumber(''), '')
})

test('the receipt never prints a raw account number', () => {
  const data = makeReceiptData({ accountMasked: '1234567890122786' })
  assert.equal(data.payment.accountMasked, 'XXXXXXXXXXXX2786')
})

test('the exact account number is what gets stored', () => {
  const { invoice } = normalizeShippingReceiptDraft(
    {
      invoiceNumber: 'INV-2026-0001',
      date: '2026-08-10',
      time: '18:06',
      trackingNumber: '9201990367007536409945',
      price: '65.22',
      accountMasked: '1234567890122786'
    },
    'receipt-1'
  )

  assert.equal(invoice.accountMasked, '1234567890122786')
  assert.equal(storedShippingReceiptToDraft(invoice).accountMasked, '1234567890122786')
})

test('sanitizes money input down to digits and two decimal places', () => {
  assert.equal(sanitizeMoneyInput('$76'), '76')
  assert.equal(sanitizeMoneyInput('1,234.56'), '1234.56')
  assert.equal(sanitizeMoneyInput('7.6.2'), '7.62')
  assert.equal(sanitizeMoneyInput('1.123'), '1.12')
  assert.equal(sanitizeMoneyInput('.5'), '.5')
  assert.equal(sanitizeMoneyInput('-1'), '')
  assert.equal(sanitizeMoneyInput('abc'), '')
})

test('parses money into integer minor units', () => {
  assert.equal(parseMoneyToMinorUnits('1234'), 123400)
  assert.equal(parseMoneyToMinorUnits('1,234.56'), 123456)
  assert.equal(parseMoneyToMinorUnits('1234.5'), 123450)
  assert.equal(parseMoneyToMinorUnits('.5'), 50)
  assert.equal(parseMoneyToMinorUnits('0.00'), 0)
  assert.throws(() => parseMoneyToMinorUnits('-1'), /non-negative/)
  assert.throws(() => parseMoneyToMinorUnits('1.999'), /two decimals/)
  assert.throws(() => parseMoneyToMinorUnits('abc'), /non-negative/)
})

test('formats price with thousands grouping and two decimals', () => {
  assert.equal(formatPrice(1750), '$17.50')
  assert.equal(formatPrice(6522), '$65.22')
  assert.equal(formatPrice(1234567), '$12,345.67')
})

test('builds structured shipping fields and combines the sender contact', () => {
  const fields = buildShippingReceiptFields({
    senderName: 'DE MOSS',
    senderStreet: '5800 Corporate Dr',
    senderCity: 'Houston',
    senderState: 'TX',
    senderZip: '77036',
    senderContactArea: '800',
    senderContactPrefix: '275',
    senderContactLine: '8777',
    destCity: 'DANBURY',
    destState: 'CT',
    destZip: '06810',
    weightLb: '14',
    weightOz: '6.0'
  })

  assert.equal(fields.senderContact, '(800)275-8777')
  assert.equal(fields.shippingFrom, 'DE MOSS\n5800 Corporate Dr Houston\nTX 77036\n(800)275-8777')
  assert.equal(fields.destinationAddress, 'DANBURY, CT 06810')
  assert.equal(fields.packageWeight, '14 lb 6.0 oz')
})

test('clears a stored sender contact when its input parts are emptied', () => {
  const draft = storedShippingReceiptToDraft({ senderContact: '(800)275-8777' })
  draft.senderContactArea = ''
  draft.senderContactPrefix = ''
  draft.senderContactLine = ''

  const fields = buildShippingReceiptFields(draft)
  assert.equal(fields.senderContact, '')
  assert.equal(fields.shippingFrom, '')
})

test('normalizes a shipping receipt draft for persistence', () => {
  const { invoice, items } = normalizeShippingReceiptDraft(
    {
      invoiceNumber: 'INV-2026-0001',
      date: '2026-08-10',
      time: '18:06',
      trackingNumber: '9201990367007536409945',
      price: '65.22',
      senderName: 'DE MOSS',
      senderStreet: '5800 Corporate Dr',
      senderCity: 'Houston',
      senderState: 'TX',
      senderZip: '77036',
      senderContact: '(800)275-8777',
      expectedDeliveryDate: '2026-08-13',
      service: 'Priority Mail',
      destCity: 'DANBURY',
      destState: 'CT',
      destZip: '06810',
      weightLb: '14',
      weightOz: '6.0',
      insuranceLabel: 'Up to $100.00 included',
      insuranceAmount: '25.00',
      currency: 'usd'
    },
    'receipt-1'
  )

  assert.equal(invoice.currency, 'USD')
  assert.equal(invoice.senderName, 'DE MOSS')
  assert.equal(invoice.senderStreet, '5800 Corporate Dr')
  assert.equal(invoice.senderCity, 'Houston')
  assert.equal(invoice.senderState, 'TX')
  assert.equal(invoice.senderZip, '77036')
  assert.equal(invoice.senderContact, '(800)275-8777')
  assert.equal(invoice.destinationCity, 'DANBURY')
  assert.equal(invoice.destinationState, 'CT')
  assert.equal(invoice.destinationZip, '06810')
  assert.equal(invoice.destinationAddress, 'DANBURY, CT 06810')
  assert.equal(invoice.packageWeight, '14 lb 6.0 oz')
  assert.equal(invoice.shippingFrom, 'DE MOSS\n5800 Corporate Dr Houston\nTX 77036\n(800)275-8777')
  assert.equal(invoice.insurance, 0)
  assert.equal('insuranceLabel' in invoice, false)
  assert.equal('insuranceAmount' in invoice, false)
  assert.equal(items.length, 1)
  assert.equal(items[0].description, 'Priority Mail')
  assert.equal(items[0].unitPrice, 6522)
})

test('rejects incomplete shipping receipt drafts', () => {
  assert.throws(
    () =>
      normalizeShippingReceiptDraft(
        {
          invoiceNumber: '',
          date: '2026-08-10',
          time: '18:06',
          trackingNumber: '1234',
          price: '65.22',
          shippingFrom: 'DE MOSS'
        },
        'receipt-1'
      ),
    /Reference number/
  )

  assert.throws(
    () =>
      normalizeShippingReceiptDraft(
        {
          invoiceNumber: 'INV-1',
          date: '2026-08-10',
          time: '18:06',
          trackingNumber: '1234',
          price: 'abc',
          shippingFrom: 'DE MOSS'
        },
        'receipt-1'
      ),
    /Price/
  )
})

test('makeReceiptData prepares every field the receipt template renders', () => {
  const data = makeReceiptData({
    date: '2026-12-02',
    time: '16:38',
    trackingNumber: '9505515815016336289701',
    price: '12.00',
    senderName: 'NORTH HIGHLANDS',
    senderStreet: '6483 WATT AVE',
    senderCity: 'NORTH HIGHLANDS',
    senderState: 'CA',
    senderZip: '95660-9998',
    service: 'Priority Mail',
    destCity: 'Pittsburgh',
    destState: 'CA',
    destZip: '94565',
    weightLb: '0',
    weightOz: '11.60',
    expectedDeliveryDate: '2026-12-07',
    cardName: 'MasterCard',
    accountMasked: 'XXXXXXXXXXXX2786',
    approval: '89905P',
    transaction: '614',
    aid: 'A0000000041010',
    applicationLabel: 'MASTERCARD',
    cardType: 'MASTERCARD',
    paymentMethod: 'Debit',
    ufn: '055445-0660',
    receiptNumber: '840-59560144-1-8467728-2',
    clerk: '09'
  })

  // The header date carries no weekday; the expected delivery date does.
  assert.equal(data.date, '12/02/2026')
  assert.equal(data.time, '04:38 PM')
  assert.equal(data.shipping.expectedDelivery, 'Mon 12/07/2026')

  // The printed tracking number is grouped; the QR needs the unspaced one.
  assert.equal(data.shipping.trackingNumber, '9505 5158 1501 6336 2897 01')
  assert.equal(data.shipping.trackingNumberRaw, '9505515815016336289701')

  assert.equal(data.payment.cardName, 'MasterCard')
  assert.equal(data.payment.accountMasked, 'XXXXXXXXXXXX2786')
  assert.equal(data.payment.approval, '89905P')
  assert.equal(data.payment.transaction, '614')
  assert.equal(data.payment.aid, 'A0000000041010')
  assert.equal(data.payment.applicationLabel, 'MASTERCARD')
  assert.equal(data.payment.cardType, 'MASTERCARD')
  assert.equal(data.payment.paymentMethod, 'Debit')

  assert.equal(data.receipt.ufn, '055445-0660')
  assert.equal(data.receipt.number, '840-59560144-1-8467728-2')
  assert.equal(data.receipt.clerk, '09')

  // The unit price column stays empty; only the price column is printed.
  assert.equal(data.items[0].unitPrice, '')
  assert.equal(data.items[0].price, '$12.00')

  // The receipt prints a hardcoded www.usps.com, so the sender phone is gone.
  assert.equal('contact' in data.store, false)

  // The switches that decide whether the payment and receipt details print.
  assert.equal(data.includePayment, true)
  assert.equal(data.includeReceipt, true)
})

test('the payment and receipt details switches travel with the receipt', () => {
  const { invoice } = normalizeShippingReceiptDraft(
    {
      invoiceNumber: 'INV-2026-0001',
      date: '2026-12-02',
      time: '16:38',
      trackingNumber: '9505515815016336289701',
      price: '12.00',
      includePayment: false,
      includeReceipt: false
    },
    'receipt-1'
  )

  assert.equal(invoice.includePayment, false)
  assert.equal(invoice.includeReceipt, false)

  const draft = storedShippingReceiptToDraft(invoice)
  assert.equal(draft.includePayment, false)
  assert.equal(draft.includeReceipt, false)
})

test('the payment and receipt details round-trip through the stored draft', () => {
  const { invoice } = normalizeShippingReceiptDraft(
    {
      invoiceNumber: 'INV-2026-0001',
      date: '2026-12-02',
      time: '16:38',
      trackingNumber: '9505515815016336289701',
      price: '12.00',
      senderName: 'NORTH HIGHLANDS',
      senderStreet: '6483 WATT AVE',
      senderCity: 'NORTH HIGHLANDS',
      senderState: 'CA',
      senderZip: '95660-9998',
      service: 'Priority Mail',
      destCity: 'Pittsburgh',
      destState: 'CA',
      destZip: '94565',
      weightLb: '0',
      weightOz: '11.60',
      cardName: 'MasterCard',
      accountMasked: 'XXXXXXXXXXXX2786',
      approval: '89905P',
      transaction: '614',
      aid: 'A0000000041010',
      applicationLabel: 'mastercard',
      cardType: 'visa',
      paymentMethod: 'debit',
      ufn: '055445-0660',
      receiptNumber: '840-59560144-1-8467728-2',
      clerk: '09'
    },
    'receipt-1'
  )

  assert.equal(invoice.cardName, 'MasterCard')
  assert.equal(invoice.receiptNumber, '840-59560144-1-8467728-2')
  assert.equal(invoice.clerk, '09')
  // Card brand labels are stored in uppercase.
  assert.equal(invoice.applicationLabel, 'MASTERCARD')
  assert.equal(invoice.cardType, 'VISA')
  assert.equal(invoice.paymentMethod, 'Debit')

  const draft = storedShippingReceiptToDraft(invoice)
  assert.equal(draft.cardName, 'MasterCard')
  assert.equal(draft.accountMasked, 'XXXXXXXXXXXX2786')
  assert.equal(draft.approval, '89905P')
  assert.equal(draft.transaction, '614')
  assert.equal(draft.aid, 'A0000000041010')
  assert.equal(draft.applicationLabel, 'MASTERCARD')
  assert.equal(draft.cardType, 'VISA')
  assert.equal(draft.paymentMethod, 'Debit')
  assert.equal(draft.ufn, '055445-0660')
  assert.equal(draft.receiptNumber, '840-59560144-1-8467728-2')
  assert.equal(draft.clerk, '09')
})

test('round-trips a stored receipt back into draft values', () => {
  const stored = {
    invoiceNumber: 'INV-2026-0001',
    invoiceDate: '2026-08-10',
    invoiceTime: '18:06',
    currency: 'USD',
    trackingNumber: '9201990367007536409945',
    subtotal: 6522,
    insurance: 0,
    senderName: 'DE MOSS',
    senderStreet: '5800 Corporate Dr',
    senderCity: 'Houston',
    senderState: 'TX',
    senderZip: '77036',
    senderContact: '(800)275-8777',
    expectedDeliveryDate: '2026-08-13',
    shippingService: 'Priority Mail',
    destinationCity: 'DANBURY',
    destinationState: 'CT',
    destinationZip: '06810',
    packageWeight: '14 lb 6.0 oz'
  }

  const draft = storedShippingReceiptToDraft(stored)
  assert.equal(draft.price, '65.22')
  assert.equal(draft.trackingNumber, '9201990367007536409945')
  assert.equal(draft.senderName, 'DE MOSS')
  assert.equal(draft.senderStreet, '5800 Corporate Dr')
  assert.equal(draft.senderCity, 'Houston')
  assert.equal(draft.senderState, 'TX')
  assert.equal(draft.senderZip, '77036')
  assert.equal(draft.senderContact, '(800)275-8777')
  assert.equal(draft.senderContactArea, '800')
  assert.equal(draft.senderContactPrefix, '275')
  assert.equal(draft.senderContactLine, '8777')
  assert.equal(draft.destCity, 'DANBURY')
  assert.equal(draft.destState, 'CT')
  assert.equal(draft.destZip, '06810')
  assert.equal(draft.weightLb, '14')
  assert.equal(draft.weightOz, '6.0')
  assert.equal('insuranceAmount' in draft, false)
})

test('the stored template travels with the receipt when it is edited and printed again', () => {
  const stored = {
    invoiceNumber: 'INV-2026-0002',
    invoiceDate: '2026-08-10',
    invoiceTime: '18:06',
    currency: 'USD',
    trackingNumber: '9201990367007536409945',
    subtotal: 6522,
    templateId: 'label-scan-receipt',
    destinationCity: 'DANBURY',
    destinationState: 'CT',
    destinationZip: '06810'
  }

  // Editing the receipt keeps the template it was created with, whatever the
  // template selected in Settings is now.
  const draft = storedShippingReceiptToDraft(stored)
  assert.equal(draft.templateId, 'label-scan-receipt')

  const payload = normalizeShippingReceiptDraft(draft, stored.id ?? 'invoice-template')
  assert.equal(payload.invoice.templateId, 'label-scan-receipt')

  // A receipt that was never given a template leaves it empty: the main
  // process stamps the template selected in Settings when it stores it.
  const fresh = normalizeShippingReceiptDraft(
    { ...draft, templateId: undefined },
    'invoice-new'
  )
  assert.equal(fresh.invoice.templateId, '')
})


