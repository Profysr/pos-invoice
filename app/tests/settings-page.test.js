import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MantineProvider } from '@mantine/core'

// The settings page is a side-nav of pages: only the active page is mounted,
// so the printer form and the receipt template picker never share a page.
test('the settings page shows one settings page at a time', async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent'
  })
  t.after(() => server.close())

  const { default: SettingsPage } = await server.ssrLoadModule(
    '/src/renderer/src/settings/SettingsPage.jsx'
  )
  const { default: theme } = await server.ssrLoadModule('/src/renderer/src/theme.js')
  const html = renderToString(
    createElement(MantineProvider, { theme }, createElement(SettingsPage, {}))
  )

  // The printer panel is mounted, the receipt panel is not (the side-nav
  // still points at it with aria-controls).
  assert.match(html, /<section id="settings-panel-printer"/)
  assert.doesNotMatch(html, /<section id="settings-panel-receipt"/)
  // The receipt template picker is a separate page, not part of the printer one.
  assert.doesNotMatch(html, /Label Purchase Receipt/)
})

// The receipt template picker offers one large square card per template,
// not a dropdown.
test('the receipt template picker offers one square card per template', async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent'
  })
  t.after(() => server.close())

  const { default: ReceiptTemplateSettingsPanel } = await server.ssrLoadModule(
    '/src/renderer/src/settings/components/ReceiptTemplateSettingsPanel.jsx'
  )
  const html = renderToString(
    createElement(MantineProvider, null, createElement(ReceiptTemplateSettingsPanel, {
      templateId: 'label-scan-receipt',
      loading: false,
      error: '',
      saving: false,
      onRetry: () => {},
      onSave: () => {}
    }))
  )

  assert.match(html, /Label Purchase Receipt/)
  assert.match(html, /Label Scan Receipt/)
  // Cards, not a dropdown.
  assert.equal((html.match(/role="radio"/g) || []).length, 2)
  assert.doesNotMatch(html, /role="combobox"/)
  assert.match(html, /receipt-template-card/)
})
