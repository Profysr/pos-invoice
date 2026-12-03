import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MantineProvider } from '@mantine/core'

async function loadControl(server) {
  const { default: UpdatesControl } = await server.ssrLoadModule(
    '/src/renderer/src/layout/UpdatesControl.jsx'
  )
  const { updateButtonState } = await server.ssrLoadModule(
    '/src/renderer/src/layout/updateButtonState.js'
  )
  return { UpdatesControl, updateButtonState }
}

test('the update button label follows the updater status', async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent'
  })
  t.after(() => server.close())
  const { updateButtonState } = await loadControl(server)

  assert.equal(updateButtonState('idle').label, 'Check for updates')
  assert.equal(updateButtonState('checking').label, 'Checking…')
  assert.equal(updateButtonState('available').label, 'Download update')
  assert.equal(updateButtonState('downloaded').label, 'Restart & install')
  assert.equal(updateButtonState('none').label, 'Check again')
  assert.equal(updateButtonState('error').label, 'Try again')
  assert.equal(updateButtonState('inactive').label, 'Updates unavailable')

  // The download percentage rides on the same label.
  assert.equal(updateButtonState('downloading', 42.4).label, 'Downloading 42%')
})

test('the update button is only clickable when there is something to do', async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent'
  })
  t.after(() => server.close())
  const { updateButtonState } = await loadControl(server)

  assert.equal(updateButtonState('idle').disabled, false)
  assert.equal(updateButtonState('available').disabled, false)
  assert.equal(updateButtonState('downloaded').disabled, false)
  assert.equal(updateButtonState('checking').disabled, true)
  assert.equal(updateButtonState('downloading').disabled, true)
  // An unpackaged build can never update, so the button stays dead.
  assert.equal(updateButtonState('inactive').disabled, true)
})

test('the sidebar control renders a check-for-updates button', async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent'
  })
  t.after(() => server.close())
  const { UpdatesControl } = await loadControl(server)

  const html = renderToString(
    createElement(MantineProvider, null, createElement(UpdatesControl, { collapsed: false }))
  ).replace(/<!-- -->/g, '')

  assert.match(html, /Check for updates/)
})
