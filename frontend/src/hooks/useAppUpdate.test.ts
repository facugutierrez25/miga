import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { hasNewAppVersion, useAppUpdate } from './useAppUpdate'

const html = (name: string) => `<script type="module" src="/assets/index-${name}.js"></script>`
const response = (body: string) => ({ ok: true, text: async () => body })
let script: HTMLScriptElement
const fetchMock = vi.fn()

beforeEach(() => {
  script = document.createElement('script')
  script.type = 'module'
  script.src = '/assets/index-old.js'
  document.head.append(script)
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
})

afterEach(() => {
  script.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  fetchMock.mockReset()
})

test('detecta un bundle nuevo sin cachear ni enviar credenciales', async () => {
  fetchMock.mockResolvedValue(response(html('new')))
  const signal = new AbortController().signal
  expect(await hasNewAppVersion(signal)).toBe(true)
  expect(fetchMock).toHaveBeenCalledWith('/app.html', { cache: 'no-store', credentials: 'omit', signal })
})

test('no ofrece recargar cuando la versión es igual', async () => {
  fetchMock.mockResolvedValue(response(html('old')))
  expect(await hasNewAppVersion(new AbortController().signal)).toBe(false)
})

test('ignora HTML inesperado y errores de red', async () => {
  fetchMock.mockResolvedValueOnce(response('<h1>Error</h1>')).mockRejectedValueOnce(new Error('Offline'))
  const signal = new AbortController().signal
  expect(await hasNewAppVersion(signal)).toBeNull()
  expect(await hasNewAppVersion(signal)).toBeNull()
})

test('no consulta en desarrollo', async () => {
  script.src = '/src/main.tsx'
  expect(await hasNewAppVersion(new AbortController().signal)).toBeNull()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('vuelve a consultar al retomar Perfil', async () => {
  fetchMock.mockResolvedValueOnce(response(html('old'))).mockResolvedValueOnce(response(html('new')))
  const { result } = renderHook(useAppUpdate)
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  expect(result.current).toBe(false)
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  await waitFor(() => expect(result.current).toBe(true))
})

test('cancela la consulta al salir de Perfil', async () => {
  fetchMock.mockImplementation(() => new Promise(() => {}))
  const { unmount } = renderHook(useAppUpdate)
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  const signal = fetchMock.mock.calls[0][1].signal
  unmount()
  expect(signal.aborted).toBe(true)
  document.dispatchEvent(new Event('visibilitychange'))
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('detecta también cambios en los estilos de entrada', async () => {
  const css = document.createElement('link')
  css.rel = 'stylesheet'
  css.href = '/assets/index-styleold.css'
  document.head.append(css)
  try {
    fetchMock.mockResolvedValue(response(html('old') + '<link rel="stylesheet" href="/assets/index-stylenew.css">'))
    expect(await hasNewAppVersion(new AbortController().signal)).toBe(true)
  } finally {
    css.remove()
  }
})
