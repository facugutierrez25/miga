import { expect, test } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { useDialogFocus } from './useDialogFocus'

function Dialog() {
  const ref = useDialogFocus<HTMLDivElement>(() => {})
  return <>
    <button type="button">Detrás</button>
    <div ref={ref} role="dialog" aria-modal="true">
      <h2 tabIndex={-1}>Título</h2>
      <button type="button">Primero</button>
      <button type="button">Último</button>
    </div>
  </>
}

test.each([[true, 'Último'], [false, 'Primero']])('con el foco en el título, Tab sigue dentro del diálogo (shift: %s)', (shiftKey, expected) => {
  render(<Dialog />)
  screen.getByRole('heading', { name: 'Título' }).focus()
  fireEvent.keyDown(document, { key: 'Tab', shiftKey })
  expect(screen.getByRole('button', { name: expected })).toHaveFocus()
})

function DisclosureDialog() {
  const ref=useDialogFocus<HTMLDivElement>(()=>{})
  return <>
    <button>Detrás</button>
    <div ref={ref} role="dialog" aria-modal="true">
      <button hidden>Oculto</button>
      <button tabIndex={-1}>Fuera del ciclo</button>
      <button>Primero</button>
      <details><summary>Más opciones</summary><button>Control adicional</button></details>
      <fieldset disabled><button>Deshabilitado por grupo</button></fieldset>
      <div style={{display:'none'}}><button>Invisible</button></div>
    </div>
  </>
}

test('el foco omite los controles ocultos, deshabilitados y con tabIndex negativo',()=>{
  render(<DisclosureDialog/>)
  const first=screen.getByRole('button',{name:'Primero'})
  const summary=screen.getByText('Más opciones')
  expect(first).toHaveFocus()
  fireEvent.keyDown(document,{key:'Tab',shiftKey:true})
  expect(summary).toHaveFocus()
  fireEvent.keyDown(document,{key:'Tab'})
  expect(first).toHaveFocus()
  const details=summary.closest('details')!
  details.open=true
  fireEvent.keyDown(document,{key:'Tab',shiftKey:true})
  expect(screen.getByRole('button',{name:'Control adicional'})).toHaveFocus()
  details.open=false
  fireEvent.keyDown(document,{key:'Tab'})
  expect(first).toHaveFocus()
})
