import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MantineProvider } from '@mantine/core'

test('renders the print history page without crashing', async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent'
  })
  t.after(() => server.close())

  const { default: PrintHistoryPage } = await server.ssrLoadModule(
    '/src/renderer/src/pages/components/PrintHistoryPage.jsx'
  )
  const html = renderToString(
    createElement(MantineProvider, null, createElement(PrintHistoryPage))
  )
  assert.match(html, /Batch History/)
  // The first render has no settled request yet, so the derived loading state is shown.
  assert.match(html, /Loading batches/)
})
