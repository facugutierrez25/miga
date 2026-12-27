import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { expect, test, vi } from 'vitest'
import OnboardingPage from './OnboardingPage'

vi.mock('../auth/authTypes', () => ({ useAuth: () => ({ firstName: 'Ana', token: 'token' }) }))

test('lleva el foco al título al avanzar y volver entre pasos', () => {
  render(<MemoryRouter><OnboardingPage /></MemoryRouter>)
  expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: 'Empezar' }))
  expect(screen.getByRole('heading', { name: '¿Cuántas comidas tiene tu plan?' })).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  expect(screen.getByRole('heading', { name: '¿Cómo se llaman tus comidas?' })).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
  expect(screen.getByRole('heading', { name: '¿Cuántas comidas tiene tu plan?' })).toHaveFocus()
})

function PlanPreview() {
  const { state } = useLocation()
  return <pre data-testid="plan-draft">{JSON.stringify(state.meals)}</pre>
}

function renderWizard() {
  render(<MemoryRouter initialEntries={['/onboarding']}><Routes>
    <Route path="/onboarding" element={<OnboardingPage />} />
    <Route path="/mi-plan" element={<PlanPreview />} />
  </Routes></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Empezar' }))
}

test('recupera nombres y horarios al reducir y volver a aumentar la cantidad', () => {
  renderWizard()
  expect(screen.getByText('1 de 3')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  expect(screen.getByText('2 de 3')).toBeVisible()
  fireEvent.change(screen.getByRole('textbox', { name: 'Nombre de la comida 4' }), { target: { value: 'Cena especial' } })
  fireEvent.change(screen.getByLabelText('Hora de la comida 4'), { target: { value: '21:15' } })
  fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
  fireEvent.click(screen.getByRole('button', { name: 'Menos comidas' }))
  fireEvent.click(screen.getByRole('button', { name: 'Más comidas' }))
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  expect(screen.getByLabelText('Nombre de la comida 4')).toHaveValue('Cena especial')
  expect(screen.getByLabelText('Hora de la comida 4')).toHaveValue('21:15')
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  expect(screen.getByText('3 de 3')).toBeVisible()
  expect(screen.getByText(/Usá las equivalencias que te dio tu nutricionista/)).toBeVisible()
  expect(screen.queryByText(/100.*g de pollo/)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cargar porciones' }))
  expect(JSON.parse(screen.getByTestId('plan-draft').textContent!)).toHaveLength(4)
  expect(JSON.parse(screen.getByTestId('plan-draft').textContent!)[3]).toEqual({ name: 'Cena especial', suggestedTime: '21:15' })
})

test('permite cargar una sola comida y no envía las comidas ocultas', () => {
  renderWizard()
  for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: 'Menos comidas' }))
  expect(screen.getByLabelText('Cantidad de comidas')).toHaveTextContent('1')
  expect(screen.getByRole('button', { name: 'Menos comidas' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  expect(screen.getAllByRole('textbox')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cargar porciones' }))
  expect(JSON.parse(screen.getByTestId('plan-draft').textContent!)).toEqual([{ name: 'Desayuno', suggestedTime: null }])
})

test('permite abrir el importador sin transportar contenido en el historial', () => {
  function ImportTarget() {
    const { state } = useLocation()
    return <pre>{JSON.stringify(state)}</pre>
  }
  render(<MemoryRouter initialEntries={['/onboarding']}><Routes>
    <Route path="/onboarding" element={<OnboardingPage />} />
    <Route path="/mi-plan" element={<ImportTarget />} />
  </Routes></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Importar plan desde PDF o texto' }))
  expect(screen.getByText('{"importPlan":true}')).toBeVisible()
})
