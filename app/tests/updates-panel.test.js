import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MantineProvider } from '@mantine/core'

async function loadPanel(server) {
  const { default: UpdatesSettingsPanel } = await server.ssrLoadModule(
    '/src/renderer/src/settings/components/UpdatesSettingsPanel.jsx'
  )
  return (props) =>
    renderToString(
      createElement(
        MantineProvider,
        null,
        createElement(UpdatesSettingsPanel, {
          onCheck: () => {},
          onDownload: () => {},
          ...props
        })
      )
    ).replace(/<!-- -->/g, '')
}

test('the updates panel shows the running version and the available update version', async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent'
  })
  t.after(() => server.close())
  const renderPanel = await loadPanel(server)

  const upToDate = renderPanel({
    status: 'uptodate',
    currentVersion: '1.0.4',
    latestVersion: '1.0.4'
  })
  assert.match(upToDate, /Current version: 1\.0\.4/)
  assert.match(upToDate, /version 1\.0\.4, which is the latest published version/)

  const available = renderPanel({
    status: 'available',
    currentVersion: '1.0.4',
    updateInfo: { version: '1.0.5', currentVersion: '1.0.4' }
  })
  assert.match(available, /Version 1\.0\.5 is ready to download/)
  assert.match(available, /You are running version 1\.0\.4/)

  const unavailable = renderPanel({
    status: 'unavailable',
    currentVersion: '1.0.4',
    reason: 'Updates are only available in the installed version.'
  })
  assert.match(unavailable, /Updates are only available in the installed version\./)
  assert.match(unavailable, /Current version: 1\.0\.4/)
})
