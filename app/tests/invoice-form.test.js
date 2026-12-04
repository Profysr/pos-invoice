import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MantineProvider } from '@mantine/core'
import { useForm } from '@mantine/form'

const INITIAL_VALUES = {
  service: 'Prepaid Mail',
  price: '0',
  expectedDeliveryDate: '2026-08-13',
  acceptanceDate: '2026-08-13',
  includePayment: true,
  includeReceipt: true
}

// Mantine renders the label right before the input it labels, so the first
// input after the label text belongs to that field.
function inputFor(html, label) {
  const index = html.indexOf(`>${label}</label>`)
  if (index === -1) return null
  const match = html.slice(index).match(/<input[^>]*>/)
  return match ? match[0] : null
}

async function renderInvoiceForm(t, templateId, initialValues = INITIAL_VALUES) {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent'
  })
  t.after(() => server.close())

  const { default: InvoiceForm } = await server.ssrLoadModule(
    '/src/renderer/src/invoice/InvoiceForm.jsx'
  )

  function Harness() {
    const form = useForm({ mode: 'controlled', initialValues })
    return createElement(InvoiceForm, { form, templateId, onPrint: () => {} })
  }

  return renderToString(createElement(MantineProvider, null, createElement(Harness)))
}

test('the label scan receipt asks for the acceptance date and locks the expected delivery date', async (t) => {
  const html = await renderInvoiceForm(t, 'label-scan-receipt')

  assert.doesNotMatch(inputFor(html, 'Acceptance date'), /disabled/)
  assert.match(inputFor(html, 'Expected delivery'), /disabled/)

  // The scan receipt has no payment or receipt details sections.
  assert.equal((html.match(/Not in this template/g) || []).length, 2)
  assert.equal(inputFor(html, 'Card name'), null)
  assert.equal(inputFor(html, 'UFN'), null)
})

test('the label purchase receipt asks for the expected delivery date and offers both switches', async (t) => {
  const html = await renderInvoiceForm(t, 'label-purchase-receipt')

  assert.doesNotMatch(inputFor(html, 'Expected delivery'), /disabled/)
  assert.match(inputFor(html, 'Acceptance date'), /disabled/)

  assert.match(html, /Include/)
  // Both sections are on by default, so their fields are there.
  assert.ok(inputFor(html, 'Card name'))
  assert.ok(inputFor(html, 'UFN'))
})

test('a switched-off section hides its fields', async (t) => {
  const html = await renderInvoiceForm(t, 'label-purchase-receipt', {
    ...INITIAL_VALUES,
    includePayment: false
  })

  assert.equal(inputFor(html, 'Card name'), null)
  assert.ok(inputFor(html, 'UFN'))
})
