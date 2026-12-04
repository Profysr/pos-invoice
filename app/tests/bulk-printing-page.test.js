import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MantineProvider } from '@mantine/core'

// The page reads the preload bridge while rendering.
globalThis.window = { invoiceApi: {} }

test('renders the bulk printing page without crashing', async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent'
  })
  t.after(() => server.close())

  const { default: BulkPrintingPage } = await server.ssrLoadModule(
    '/src/renderer/src/pages/BulkPrintingPage.jsx'
  )
  const html = renderToString(
    createElement(MantineProvider, null, createElement(BulkPrintingPage))
  )
  assert.match(html, /Bulk Printing/)
  assert.match(html, /Upload your file/)
})
