import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import ProfessionalTrialCard from './ProfessionalTrialCard'

const BETA = { state: 'BETA_INDEFINITE', startedAt: '2026-01-31T20:00:00Z', endsAt: null }
const TRIAL = { state: 'TRIAL_ACTIVE', startedAt: '2026-01-31T20:00:00Z', endsAt: '2026-04-30T20:00:00Z' }
let result: unknown
let fail: boolean
const fetchMock = vi.fn((_input: unknown, _init?: RequestInit) =>
  Promise.resolve(new Response(JSON.stringify(result), { status: fail ? 404 : 200 })))

beforeEach(() => {
  result = BETA
  fail = false
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('shows the beta without implying any expiry or charge', async () => {
  render(<ProfessionalTrialCard token="synthetic-token" />)
  expect(await screen.findByText('Beta gratuita')).toBeInTheDocument()
  expect(screen.getByText(/sin fecha de vencimiento/)).toBeInTheDocument()
  expect(fetchMock.mock.calls[0][0]).toContain('/api/v1/professional/trial')
  expect(fetchMock.mock.calls[0][1]).toMatchObject({
    cache: 'no-store', credentials: 'omit', headers: { Authorization: 'Bearer synthetic-token' },
  })
})

test('shows the calendar expiration in Uruguay and only server-confirmed state', async () => {
  result = TRIAL
  render(<ProfessionalTrialCard token="synthetic-token" />)
  expect(await screen.findByText('Prueba activa')).toBeInTheDocument()
  expect(screen.getByText(/30 de abril de 2026/)).toBeInTheDocument()
})

test('expiration copy explicitly says no automatic charge', async () => {
  result = { ...TRIAL, state: 'TRIAL_ENDED' }
  render(<ProfessionalTrialCard token="synthetic-token" />)
  expect(await screen.findByText('Prueba finalizada')).toBeInTheDocument()
  expect(screen.getByText(/No se realizó ningún cobro automático/)).toBeInTheDocument()
})

test('error or malformed response never claims a free trial', async () => {
  result = { state: 'BETA_INDEFINITE', startedAt: 'garbage', endsAt: null }
  render(<ProfessionalTrialCard token="synthetic-token" />)
  expect(await screen.findByText(/No pudimos consultar/)).toBeInTheDocument()
  expect(screen.queryByText('Beta gratuita')).not.toBeInTheDocument()
})

test('revalidation clears stale status on denied access and aborts previous requests on unmount', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const { unmount } = render(<ProfessionalTrialCard token="synthetic-token" />)
  expect(await screen.findByText('Beta gratuita')).toBeInTheDocument()
  fail = true
  await act(async () => { vi.advanceTimersByTime(15_000) })
  await waitFor(() => expect(screen.queryByText('Beta gratuita')).not.toBeInTheDocument())
  expect(screen.getByText(/No pudimos consultar/)).toBeInTheDocument()
  unmount()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})
