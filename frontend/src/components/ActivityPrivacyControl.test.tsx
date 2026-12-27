import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import ActivityPrivacyControl from './ActivityPrivacyControl'
import { ACTIVITY_CONSENT_VERSION } from '../api/adminMetrics'
let preference = {enabled:true,optedIn:false,eligible:true}
const mock=vi.fn((_url:unknown,init?:RequestInit)=>{
  if(init?.method==='POST') preference={...preference,optedIn:JSON.parse(String(init.body)).optedIn}
  return Promise.resolve(new Response(JSON.stringify(preference),{status:200,headers:{'Content-Type':'application/json'}}))
})
beforeEach(()=>{preference={enabled:true,optedIn:false,eligible:true};mock.mockClear();vi.stubGlobal('fetch',mock)})
afterEach(()=>vi.unstubAllGlobals())
test('explicit opt-in records version; opt-out deletes without version even when collection paused',async()=>{
  render(<ActivityPrivacyControl token="synthetic"/>)
  expect(await screen.findByText(/ventana de 90 días/)).toBeInTheDocument()
  expect(mock.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0)
  fireEvent.click(screen.getByRole('button',{name:'Acepto compartir actividad diaria'}))
  expect(await screen.findByRole('button',{name:'Retirar autorización y borrar marcas'})).toBeInTheDocument()
  expect(JSON.parse(String(mock.mock.calls.find(([,init])=>init?.method==='POST')?.[1]?.body)))
    .toEqual({optedIn:true,consentVersion:ACTIVITY_CONSENT_VERSION})
  fireEvent.click(screen.getByRole('button',{name:'Retirar autorización y borrar marcas'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Acepto compartir actividad diaria'})).toBeInTheDocument())
  expect(JSON.parse(String(mock.mock.calls.filter(([,init])=>init?.method==='POST').at(-1)?.[1]?.body))).toEqual({optedIn:false})
})
test('paused tracking still offers opt-out for previous opt-in',async()=>{
  preference={enabled:false,optedIn:true,eligible:true}
  render(<ActivityPrivacyControl token="synthetic"/>)
  expect(await screen.findByText(/medición está pausada/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Retirar autorización y borrar marcas'}))
  await waitFor(()=>expect(screen.queryByRole('button')).not.toBeInTheDocument())
})
test('disabled or administrative account cannot opt in and sends no activity',async()=>{
  preference={enabled:true,optedIn:false,eligible:false}
  render(<ActivityPrivacyControl token="synthetic"/>)
  await waitFor(()=>expect(mock).toHaveBeenCalled())
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  expect(mock.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0)
})
