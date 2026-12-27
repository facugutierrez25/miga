import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, test } from 'vitest'
import PrivacyPage from './PrivacyPage'

test('explica los datos del perfil y seguimiento, cómo funcionan las interpretaciones y quién recibe la exportación', () => {
  render(<MemoryRouter><PrivacyPage /></MemoryRouter>)
  expect(screen.getByText(/nombre, apellido y fecha de nacimiento/i)).toBeInTheDocument()
  expect(screen.getByText(/comidas, notas, hábitos y registros/i)).toBeInTheDocument()
  expect(screen.getByText(/servicios de alojamiento, almacenamiento y envío de emails/i)).toBeInTheDocument()
  expect(screen.getByText(/tu nutricionista no recibe tus registros automáticamente/i)).toBeInTheDocument()
  expect(screen.getByText(/propone interpretaciones/i)).toBeInTheDocument()
  expect(screen.getByText(/no borra archivos que hayas descargado o compartido/i)).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Contacto' }).closest('section')).toHaveAttribute('id', 'contacto')
})
