import userEvent from '@testing-library/user-event'
import { within } from '@testing-library/react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import * as api from '../../api/planRules'
import PlanRulesSection from './PlanRulesSection'
import FoodRuleForm from './FoodRuleForm'
import GroupsEditor from './GroupsEditor'

vi.mock('../../api/planRules')

const groups: api.PlanGroup[] = ['Proteínas', 'Cereales', 'Grasas'].map((name, i) => ({
  id: i + 1,
  uid: `group-${i}`,
  name,
  abbreviation: '',
  displayOrder: i,
  color: null,
  clave: null,
  preguntarSiFalta: false,
  opcional: false,
}))

const plan: api.PlanRules = {
  planId: 1,
  planVersion: 3,
  modoRegistro: 'LIBRE',
  grupos: groups,
  alimentos: [
    {
      uid: 'food',
      alcance: 'USUARIO',
      alimento: 'Manzana',
      sinonimos: [],
      tipo: 'LIBRE',
      groupUid: null,
      cantidadPorPorcion: null,
      unidad: null,
      porcionPorDefecto: 1,
      componentes: [],
      overridesRuleUid: null,
      textoRegla: 'Se anota pero no suma',
    },
  ],
  habitos: [
    {
      id: 1,
      uid: 'habit',
      name: 'Agua',
      habitType: 'CANTIDAD',
      unit: 'vasos',
      goal: 8,
      period: 'DIA',
      step: 0.5,
      displayOrder: 1,
    },
  ],
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.getPlanRules).mockResolvedValue(plan)
})

test('grupos suma las porciones de las comidas y no pide una meta diaria', () => {
  const { rerender } = render(<GroupsEditor token="tok" plan={plan} mutate={vi.fn()} meals={[
    { portions: [{ foodGroupId: 1, portions: 1.5 }] },
    { portions: [{ foodGroupId: 1, portions: 2 }, { foodGroupId: 2, portions: 1 }] },
  ]} />)
  expect(screen.getByText('3,5 por día')).toBeInTheDocument()
  expect(screen.getByText('1 por día')).toBeInTheDocument()
  expect(screen.getByText('0 por día')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Editar Proteínas' }))
  expect(screen.queryByLabelText('Meta diaria')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
  fireEvent.click(screen.getByRole('button', { name: 'Agregar grupo' }))
  expect(screen.queryByLabelText('Meta diaria')).not.toBeInTheDocument()
  rerender(<GroupsEditor token="tok" plan={plan} mutate={vi.fn()} meals={[]} />)
  expect(screen.getAllByText('0 por día')).toHaveLength(3)
})

async function open() {
  render(<PlanRulesSection token="tok" />)
  await screen.findByText('Proteínas')
}

test('carga grupos, alimentos y hábitos', async () => {
  await open()

  fireEvent.click(screen.getByRole('button', { name: 'Alimentos' }))

  expect(screen.getByText('Manzana')).toBeInTheDocument()

  expect(screen.getByText('Se anota pero no suma')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Hábitos' }))

  expect(screen.getByText('Agua')).toBeInTheDocument()
})

test('crea grupo con preguntar si falta y reemplaza el estado', async () => {
  vi.mocked(api.createGroup).mockResolvedValue({
    ...plan,
    planVersion: 4,
    grupos: [...groups, { ...groups[0], uid: 'new', name: 'Nuevo' }],
  })

  await open()
  fireEvent.click(screen.getByText('Agregar grupo'))

  fireEvent.change(screen.getByLabelText('Nombre del grupo'), { target: { value: 'Nuevo' } })

  fireEvent.click(screen.getByText('Más opciones'))
  fireEvent.click(screen.getByLabelText('Preguntar si falta'))

  fireEvent.click(screen.getByText('Guardar grupo'))

  await screen.findByText('Nuevo')

  expect(api.createGroup).toHaveBeenCalledWith(
    'tok',
    expect.objectContaining({ name: 'Nuevo', preguntarSiFalta: true, planVersion: 3 })
  )
})

test('reordena por uid', async () => {
  vi.mocked(api.reorderGroups).mockResolvedValue(plan)

  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Ordenar' }))
  fireEvent.click(screen.getByLabelText('Subir Cereales'))

  await waitFor(() =>
    expect(api.reorderGroups).toHaveBeenCalledWith('tok', {
      planVersion: 3,
      uids: ['group-1', 'group-0', 'group-2'],
    })
  )
})

test('muestra GROUP_IN_USE del backend', async () => {
  vi.mocked(api.deleteGroup).mockRejectedValue({
    code: 'GROUP_IN_USE',
    error: 'Se usa en dos comidas.',
  })

  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Editar Proteínas' }))
  fireEvent.click(screen.getByRole('button', { name: 'Borrar Proteínas' }))
  fireEvent.click(screen.getByText('Confirmar borrado'))

  expect(await screen.findByRole('alert')).toHaveTextContent('Se usa en dos comidas.')
})

test('un error transitorio al guardar un grupo no ofrece perder el borrador al recargar', async () => {
  vi.mocked(api.createGroup).mockRejectedValueOnce({ error: 'No se pudo guardar.' }).mockResolvedValue({
    ...plan, planVersion: 4, grupos: [...groups, { ...groups[0], uid: 'new', name: 'Verduras' }],
  })
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Agregar grupo' }))
  fireEvent.change(screen.getByLabelText('Nombre del grupo'), { target: { value: 'Verduras' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar grupo' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar.')
  expect(screen.queryByRole('button', { name: 'Recargar' })).not.toBeInTheDocument()
  expect(screen.getByLabelText('Nombre del grupo')).toHaveValue('Verduras')
  expect(screen.getByRole('button', { name: 'Guardar grupo' })).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar grupo' }))
  await screen.findByRole('button', { name: 'Editar Verduras' })
  expect(api.getPlanRules).toHaveBeenCalledTimes(1)
  expect(api.createGroup).toHaveBeenCalledTimes(2)
  expect(api.createGroup).toHaveBeenLastCalledWith('tok', expect.objectContaining({ name: 'Verduras', planVersion: 3 }))
})

test('un fallo inicial de carga de reglas permite reintentar', async () => {
  vi.mocked(api.getPlanRules).mockRejectedValueOnce({ error: 'No se pudo cargar.' }).mockResolvedValue(plan)
  render(<PlanRulesSection token="tok" />)
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar.')
  fireEvent.click(screen.getByRole('button', { name: 'Recargar' }))
  await screen.findByText('Proteínas')
  expect(api.getPlanRules).toHaveBeenCalledTimes(2)
})

test('si el plan cambió mientras se editaba un grupo, recargar explicita el descarte', async () => {
  vi.mocked(api.createGroup).mockRejectedValue({ code: 'VERSION_CONFLICT' })
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Agregar grupo' }))
  fireEvent.change(screen.getByLabelText('Nombre del grupo'), { target: { value: 'Verduras' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar grupo' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('El plan cambió en otra sesión.')
  expect(screen.getByLabelText('Nombre del grupo')).toHaveValue('Verduras')
  expect(screen.getByRole('button', { name: 'Guardar grupo' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Descartar y recargar' }))
  await screen.findByText('Proteínas')
  expect(screen.queryByLabelText('Nombre del grupo')).not.toBeInTheDocument()
  expect(api.getPlanRules).toHaveBeenCalledTimes(2)
})

test('conflicto bloquea cambios y permite recargar', async () => {
  vi.mocked(api.reorderGroups).mockRejectedValue({ code: 'VERSION_CONFLICT' })

  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Ordenar' }))
  fireEvent.click(screen.getByLabelText('Subir Cereales'))

  expect(await screen.findByRole('alert')).toHaveTextContent('El plan cambió en otra sesión.')

  fireEvent.click(screen.getByText('Recargar'))

  await waitFor(() => expect(api.getPlanRules).toHaveBeenCalledTimes(2))

  await screen.findByText('Proteínas')
})

test('compuesto valida grupos y envía componentes con vista previa', async () => {
  const save = vi.fn().mockResolvedValue(true)

  render(<FoodRuleForm groups={groups} onSave={save} onCancel={vi.fn()} />)

  fireEvent.change(screen.getByLabelText('Alimento'), { target: { value: 'barrita' } })

  fireEvent.click(screen.getByRole('radio', { name: 'Varios grupos' }))

  fireEvent.change(screen.getByLabelText('Grupo 1'), { target: { value: 'group-0' } })

  expect(screen.getByText('Guardar alimento')).toBeDisabled()

  fireEvent.change(screen.getByLabelText('Grupo 2'), { target: { value: 'group-1' } })

  fireEvent.click(screen.getByText('+ Agregar grupo'))

  fireEvent.change(screen.getByLabelText('Grupo 3'), { target: { value: 'group-2' } })

  expect(screen.getByText('1 barrita = 1 Proteínas + 1 Cereales + 1 Grasas')).toHaveAttribute(
    'aria-live',
    'polite'
  )

  fireEvent.click(screen.getByText('Guardar alimento'))

  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({
      tipo: 'COMPUESTO',
      componentes: groups.map((g) => ({ groupUid: g.uid, porciones: 1 })),
    })
  )
})

test('revisa un alimento del catálogo y sólo lo incorpora después de confirmar', async () => {
  vi.mocked(api.searchCatalog).mockResolvedValue([
    {
      uid: 'catalog',
      alcance: 'GLOBAL',
      alimento: 'Pera',
      sinonimos: [],
      tipo: 'LIBRE',
      groupUid: null,
      textoRegla: 'Libre',
      ajustadoPorUid: null,
    },
  ])

  vi.mocked(api.adjustFromCatalog).mockResolvedValue({
    ...plan,
    alimentos: [
      ...plan.alimentos,
      { ...plan.alimentos[0], uid: 'adjusted', alimento: 'Pera', overridesRuleUid: 'catalog' },
    ],
  })

  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Alimentos' }))

  fireEvent.change(screen.getByLabelText('Buscar alimentos'), { target: { value: 'pe' } })

  fireEvent.click(await screen.findByText('Ajustar para mi plan'))
  const confirm = screen.getByRole('group', { name: 'Confirmar incorporación de Pera' })
  expect(confirm).toHaveTextContent('¿Agregar Pera a tu plan?')
  expect(api.adjustFromCatalog).not.toHaveBeenCalled()
  fireEvent.click(within(confirm).getByRole('button', { name: 'Cancelar' }))
  expect(screen.queryByRole('group', { name: 'Confirmar incorporación de Pera' })).not.toBeInTheDocument()
  expect(api.adjustFromCatalog).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Ajustar para mi plan' }))
  fireEvent.keyDown(screen.getByRole('button', { name: 'Agregar y editar' }), { key: 'Escape' })
  expect(api.adjustFromCatalog).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Ajustar para mi plan' }))
  fireEvent.click(screen.getByRole('button', { name: 'Agregar y editar' }))

  await waitFor(() => expect(api.adjustFromCatalog).toHaveBeenCalledWith('tok', 'catalog', 3))

  expect(await screen.findByDisplayValue('Pera')).toBeInTheDocument()

  expect(screen.getByText('Ya ajustado')).toBeDisabled()
  expect(api.adjustFromCatalog).toHaveBeenCalledTimes(1)
})

test('crea hábito Cantidad por día con paso 0.5', async () => {
  vi.mocked(api.createHabit).mockResolvedValue(plan)

  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Hábitos' }))
  fireEvent.click(screen.getByText('Agregar hábito'))

  fireEvent.change(screen.getByLabelText('Nombre del hábito'), { target: { value: 'Agua' } })

  fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'CANTIDAD' } })

  fireEvent.change(screen.getByLabelText('Paso'), { target: { value: '0.5' } })

  fireEvent.click(screen.getByText('Guardar hábito'))

  await waitFor(() =>
    expect(api.createHabit).toHaveBeenCalledWith(
      'tok',
      expect.objectContaining({
        name: 'Agua',
        habitType: 'CANTIDAD',
        period: 'DIA',
        step: 0.5,
        planVersion: 3,
      })
    )
  )
})

test('Compuesto muestra nombres legibles y empieza con dos filas', () => {
  render(<FoodRuleForm groups={groups} onSave={vi.fn()} onCancel={vi.fn()} />)
  fireEvent.click(screen.getByRole('radio', { name: 'Varios grupos' }))
  expect(screen.queryByText('COMPUESTO')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Grupo 1')).toBeInTheDocument()
  expect(screen.getByLabelText('Grupo 2')).toBeInTheDocument()
  expect(screen.queryByLabelText('Grupo 3')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Quitar grupo/ })).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Alimento'), { target: { value: 'barrita' } })
  fireEvent.change(screen.getByLabelText('Grupo 1'), { target: { value: 'group-0' } })
  fireEvent.change(screen.getByLabelText('Porciones 1'), { target: { value: '0.5' } })
  fireEvent.change(screen.getByLabelText('Grupo 2'), { target: { value: 'group-1' } })
  expect(screen.getByText('1 barrita = 0,5 Proteínas + 1 Cereales')).toBeInTheDocument()
})

test('borrar hábito pide confirmación y conserva los registros', async () => {
  vi.mocked(api.deleteHabit).mockResolvedValue({ ...plan, habitos: [] })
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Hábitos' }))
  fireEvent.click(screen.getByRole('button', { name: 'Editar Agua' }))
  fireEvent.click(screen.getByRole('button', { name: 'Borrar Agua' }))
  expect(api.deleteHabit).not.toHaveBeenCalled()
  expect(
    screen.getByText(
      'Si tiene registros, se archiva y deja de mostrarse. Se conservan los registros.'
    )
  ).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar borrado' }))
  await waitFor(() => expect(api.deleteHabit).toHaveBeenCalledWith('tok', 'habit', 3))
})

test('editar grupo abre el formulario dentro de su tarjeta y enfoca el nombre', async () => {
  await open()
  const trigger = screen.getByRole('button', { name: 'Editar Proteínas' })
  trigger.focus()
  fireEvent.click(trigger)
  const input = screen.getByLabelText('Nombre del grupo')
  expect(input).toHaveFocus()
  expect(trigger.closest('li')).toContainElement(input)
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
  await waitFor(() => expect(trigger).toHaveFocus())
})


test('compuesto muestra cantidad y unidad, valida el par y conserva los valores al guardar', async () => {
  const onSave = vi.fn().mockResolvedValue(true)
  render(<FoodRuleForm groups={groups} onSave={onSave} onCancel={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Alimento'), { target: { value: 'Tarta' } })
  fireEvent.click(screen.getByRole('radio', { name: 'Varios grupos' }))
  fireEvent.change(screen.getByLabelText('Grupo 1'), { target: { value: 'group-0' } })
  fireEvent.change(screen.getByLabelText('Grupo 2'), { target: { value: 'group-1' } })
  const quantity = screen.getByLabelText('Cantidad por porci\u00f3n')
  const unit = screen.getByLabelText('Unidad')
  const save = screen.getByRole('button', { name: 'Guardar alimento' })
  expect(save).toBeEnabled()
  fireEvent.change(quantity, { target: { value: '150' } })
  expect(save).toBeDisabled()
  expect(quantity).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('alert')).toHaveTextContent('Complet\u00e1 la cantidad y la unidad juntas')
  fireEvent.change(unit, { target: { value: 'g' } })
  expect(save).toBeEnabled()
  fireEvent.change(quantity, { target: { value: '' } })
  expect(save).toBeDisabled()
  fireEvent.change(quantity, { target: { value: '150' } })
  fireEvent.click(save)
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
    tipo: 'COMPUESTO', cantidadPorPorcion: 150, unidad: 'g', groupUid: null,
  })))
})

test('un compuesto viejo con unidad y sin cantidad se puede editar y guardar', async () => {
  const onSave = vi.fn().mockResolvedValue(true)
  const legacy: api.FoodRule = {
    uid: 'rule-legacy', alcance: 'USUARIO', textoRegla: '', alimento: 'Barrita', sinonimos: [], tipo: 'COMPUESTO',
    groupUid: null, cantidadPorPorcion: null, unidad: 'u', porcionPorDefecto: 1, overridesRuleUid: null,
    componentes: [{ groupUid: 'group-0', porciones: 1 }, { groupUid: 'group-1', porciones: 1 }],
  }
  render(<FoodRuleForm groups={groups} rule={legacy} onSave={onSave} onCancel={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Alimento'), { target: { value: 'Barrita de cereal' } })
  const save = screen.getByRole('button', { name: 'Guardar alimento' })
  expect(save).toBeEnabled()
  fireEvent.click(save)
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
    alimento: 'Barrita de cereal', cantidadPorPorcion: null, unidad: null,
  })))
})

test('ofrece diez colores y preselecciona el primero libre', () => {
  const coloredPlan = { ...plan, grupos: groups.map((g, i) => ({ ...g, color: ['#C0704A', '#A8822E', '#B5627A'][i] })) }
  render(<GroupsEditor token="tok" plan={coloredPlan} mutate={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Agregar grupo' }))
  expect(screen.getAllByRole('radio')).toHaveLength(10)
  expect(screen.getByRole('radio', { name: 'Azul' })).toBeChecked()
  fireEvent.click(screen.getByRole('radio', { name: 'Coral' }))
  expect(screen.getByRole('radio', { name: 'Coral' })).toBeChecked()
})

test('Ordenar muestra controles operables con teclado y Listo los oculta', async () => {
  const user = userEvent.setup()
  vi.mocked(api.reorderGroups).mockResolvedValue(plan)
  await open()
  expect(screen.queryByRole('button', { name: 'Subir Cereales' })).not.toBeInTheDocument()
  screen.getByRole('button', { name: 'Ordenar' }).focus()
  await user.keyboard('{Enter}')
  screen.getByRole('button', { name: 'Subir Cereales' }).focus()
  await user.keyboard(' ')
  await waitFor(() => expect(api.reorderGroups).toHaveBeenCalledTimes(1))
  screen.getByRole('button', { name: 'Listo' }).focus()
  await user.keyboard('{Enter}')
  expect(screen.queryByRole('button', { name: 'Subir Cereales' })).not.toBeInTheDocument()
})

test('una sola búsqueda muestra el plan y el catálogo y exige dos caracteres', async () => {
  vi.mocked(api.searchCatalog).mockResolvedValue([{
    uid: 'catalog', alcance: 'GLOBAL', alimento: 'Manzana verde', sinonimos: [], tipo: 'LIBRE',
    groupUid: null, textoRegla: 'Libre', ajustadoPorUid: null,
  }])
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Alimentos' }))
  expect(screen.getAllByRole('searchbox')).toHaveLength(1)
  const search = screen.getByRole('searchbox', { name: 'Buscar alimentos' })
  fireEvent.change(search, { target: { value: 'm' } })
  expect(screen.getByText(/al menos 2 caracteres/)).toBeInTheDocument()
  expect(api.searchCatalog).not.toHaveBeenCalled()
  fireEvent.change(search, { target: { value: 'man' } })
  expect(screen.getByRole('heading', { name: 'En tu plan' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Del catálogo' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Editar Manzana' })).toBeInTheDocument()
  expect(await screen.findByText('Manzana verde')).toBeInTheDocument()
  expect(api.searchCatalog).toHaveBeenCalledWith('tok', 'man')
  fireEvent.change(search, { target: { value: 'x' } })
  expect(screen.queryByText('Manzana verde')).not.toBeInTheDocument()
})

test('fila de alimento abre editor, Escape devuelve el foco y borrar se confirma adentro', async () => {
  const user = userEvent.setup()
  vi.mocked(api.deleteFood).mockResolvedValue({ ...plan, alimentos: [] })
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Alimentos' }))
  expect(screen.queryByRole('button', { name: 'Borrar Manzana' })).not.toBeInTheDocument()
  const row = screen.getByRole('button', { name: 'Editar Manzana' })
  await user.click(row)
  expect(screen.getByLabelText('Alimento')).toHaveFocus()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(row).toHaveFocus())
  await user.click(row)
  await user.click(screen.getByRole('button', { name: 'Borrar Manzana' }))
  expect(api.deleteFood).not.toHaveBeenCalled()
  const confirmation = screen.getByRole('group', { name: 'Confirmar borrado' })
  await user.keyboard('{Escape}')
  expect(confirmation).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Borrar Manzana' })).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'Borrar Manzana' }))
  await user.click(within(screen.getByRole('group', { name: 'Confirmar borrado' })).getByRole('button', { name: 'Confirmar borrado' }))
  await waitFor(() => expect(api.deleteFood).toHaveBeenCalledWith('tok', 'food', 3))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar alimento' })).toHaveFocus())
})

test('Más opciones y la ayuda de tipos se despliegan a pedido', async () => {
  const user = userEvent.setup()
  render(<FoodRuleForm groups={groups} onSave={vi.fn()} onCancel={vi.fn()} />)
  const options = screen.getByText('Más opciones').closest('details')!
  expect(options).not.toHaveAttribute('open')
  await user.click(screen.getByText('Más opciones'))
  expect(options).toHaveAttribute('open')
  expect(within(options).getByLabelText('Sinónimos separados por comas')).toBeVisible()
  expect(within(options).getByLabelText('Porción por defecto')).toBeVisible()
  const help = screen.getByRole('button', { name: 'Ayuda sobre tipos de alimento' })
  expect(help).toHaveAttribute('aria-expanded', 'false')
  await user.click(help)
  expect(help).toHaveAttribute('aria-expanded', 'true')
  expect(document.getElementById(help.getAttribute('aria-describedby')!)).toHaveTextContent('Suma a varios grupos')
})

test('grupos y hábitos vacíos explican su uso y permiten agregar', async () => {
  vi.mocked(api.getPlanRules).mockResolvedValue({ ...plan, grupos: [], habitos: [] })
  render(<PlanRulesSection token="tok" />)
  expect(await screen.findByText(/Todavía no tenés grupos/)).toHaveTextContent('Agregar grupo')
  fireEvent.click(screen.getByRole('button', { name: 'Agregar grupo' }))
  expect(screen.getByLabelText('Nombre del grupo')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
  fireEvent.click(screen.getByRole('button', { name: 'Hábitos' }))
  expect(screen.getByText(/Todavía no tenés hábitos/)).toHaveTextContent('Agregar hábito')
  fireEvent.click(screen.getByRole('button', { name: 'Agregar hábito' }))
  expect(screen.getByLabelText('Nombre del hábito')).toBeInTheDocument()
})


test('hábitos muestran meta, paso, período y destino según D11 y P2', async () => {
  vi.mocked(api.getPlanRules).mockResolvedValue({ ...plan, habitos: [
    plan.habitos[0],
    { ...plan.habitos[0], uid: 'weekly', name: 'Entrenar', period: 'SEMANA' },
    { ...plan.habitos[0], uid: 'auto', name: 'Flexibles', countsFlexibleMeals: true, period: 'SEMANA' },
  ] })
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Hábitos' }))
  expect(screen.getByRole('button', { name: 'Editar Agua' })).toHaveTextContent('Meta 8 vasos · de a 0,5 vasos · por día')
  expect(screen.getByRole('button', { name: 'Editar Entrenar' })).toHaveTextContent('por semanaSe anota en Hoy')
  expect(screen.getByRole('button', { name: 'Editar Flexibles' })).toHaveTextContent('Se ve en Semana')
})

test('la hoja anticipa migas, más de seis pasos, sin meta y período semanal en vivo', async () => {
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Hábitos' }))
  fireEvent.click(screen.getByRole('button', { name: 'Editar Agua' }))
  const dialog = screen.getByRole('dialog', { name: 'Editar Agua' })
  const preview = within(dialog).getByRole('region', { name: 'Vista previa en Hoy' })
  expect(preview).toHaveTextContent('más de 6 pasos')
  expect(within(preview).getAllByRole('button')).toHaveLength(2)
  fireEvent.change(screen.getByLabelText('Meta'), { target: { value: '3' } })
  expect(within(preview).getAllByRole('button')).toHaveLength(7)
  fireEvent.click(within(preview).getByRole('button', { name: 'Agua: 0,5 vasos' }))
  expect(preview).toHaveTextContent('0,5 de 3 vasos')
  fireEvent.change(screen.getByLabelText('Paso'), { target: { value: '1' } })
  expect(within(preview).getAllByRole('button')).toHaveLength(4)
  fireEvent.change(screen.getByLabelText('Meta'), { target: { value: '' } })
  expect(within(preview).getAllByRole('button')).toHaveLength(2)
  fireEvent.click(screen.getByRole('radio', { name: 'Por semana' }))
  expect(within(preview).getAllByRole('button')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
  expect(screen.getByText(/Tenés cambios sin guardar/)).toBeInTheDocument()
})

test('el hábito automático permite guardar únicamente otra meta', async () => {
  const automatic = { ...plan.habitos[0], countsFlexibleMeals: true, period: 'SEMANA' as const }
  vi.mocked(api.getPlanRules).mockResolvedValue({ ...plan, habitos: [automatic] })
  vi.mocked(api.updateHabit).mockResolvedValue(plan)
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Hábitos' }))
  fireEvent.click(screen.getByRole('button', { name: 'Editar Agua' }))
  for (const label of ['Nombre del hábito', 'Cuenta comidas flexibles', 'Tipo', 'Unidad', 'Paso']) {
    expect(screen.getByLabelText(label)).toBeDisabled()
  }
  expect(screen.getByRole('radio', { name: 'Por día' })).toBeDisabled()
  expect(screen.queryByRole('region', { name: 'Vista previa en Hoy' })).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Meta'), { target: { value: '4' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar hábito' }))
  await waitFor(() => expect(api.updateHabit).toHaveBeenCalledWith('tok', 'habit', { ...automatic, goal: 4, planVersion: 3 }))
})

test('sí o no oculta meta y paso y guarda sin meta con una sola miga', async () => {
  vi.mocked(api.updateHabit).mockResolvedValue(plan)
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Hábitos' }))
  fireEvent.click(screen.getByRole('button', { name: 'Editar Agua' }))
  fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'SI_NO' } })
  expect(screen.queryByLabelText('Meta')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Paso')).not.toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Vista previa en Hoy' })).getAllByRole('button')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Guardar hábito' }))
  await waitFor(() => expect(api.updateHabit).toHaveBeenCalledWith('tok', 'habit', expect.objectContaining({ habitType: 'SI_NO', goal: null, step: 1 })))
})

test('alimentos abre con buscador y cada fila muestra conteo y origen', async () => {
  vi.mocked(api.getPlanRules).mockResolvedValue({ ...plan, alimentos: [
    plan.alimentos[0], { ...plan.alimentos[0], uid: 'imported', alcance: 'PLAN', alimento: 'Pera' },
  ] })
  vi.mocked(api.searchCatalog).mockResolvedValue([{ uid: 'catalog', alcance: 'GLOBAL', alimento: 'Manzana verde', sinonimos: [], tipo: 'LIBRE', groupUid: null, textoRegla: 'Libre', ajustadoPorUid: null }])
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Alimentos' }))
  const search = screen.getByRole('searchbox', { name: 'Buscar alimentos' })
  expect(search.compareDocumentPosition(screen.getByRole('button', { name: 'Editar Manzana' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Editar Manzana' })).toHaveTextContent('Se anota pero no sumaTuyo')
  expect(screen.getByRole('button', { name: 'Editar Pera' })).toHaveTextContent('De tu plan')
  fireEvent.change(search, { target: { value: 'manzana' } })
  const item = (await screen.findByText('Manzana verde')).closest('article')!
  expect(item).toHaveTextContent('LibreCatálogo')
})

test('grupos muestran color, total por día incluso cero y pregunta si falta', () => {
  render(<GroupsEditor token="tok" plan={{ ...plan, grupos: [{ ...groups[0], color: '#123456', preguntarSiFalta: true }] }} mutate={vi.fn()} />)
  const row = screen.getByRole('button', { name: 'Editar Proteínas' })
  expect(row).toHaveTextContent('0 por día')
  expect((row.querySelector('.rules-dot') as HTMLElement).style.background).toBe('rgb(18, 52, 86)')
  expect(screen.getByText('Pregunta si falta')).toBeInTheDocument()
})


test.each(['Recargar', 'Cancelar', 'Cerrar', 'Escape', 'Fondo'])('el conflicto de hábito permite salir desde la hoja con %s', async (action) => {
  vi.mocked(api.updateHabit).mockRejectedValue({ code: 'VERSION_CONFLICT' })
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Hábitos' }))
  fireEvent.click(screen.getByRole('button', { name: 'Editar Agua' }))
  fireEvent.change(screen.getByLabelText('Meta'), { target: { value: '4' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar hábito' }))
  const dialog = screen.getByRole('dialog')
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('El plan cambió en otra sesión.')
  expect(within(dialog).getByLabelText('Meta')).toBeDisabled()
  expect(within(dialog).getByRole('button', { name: 'Guardar hábito' })).toBeDisabled()
  expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeEnabled()
  expect(within(dialog).getByRole('button', { name: 'Descartar y recargar' })).toBeEnabled()
  if (action === 'Escape') fireEvent.keyDown(document, { key: 'Escape' })
  else if (action === 'Fondo') fireEvent.click(dialog.parentElement!)
  else fireEvent.click(within(dialog).getByRole('button', { name: action === 'Recargar' ? 'Descartar y recargar' : action }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.queryByText(/Tenés cambios sin guardar/)).not.toBeInTheDocument()
  if (action === 'Recargar') {
    await waitFor(() => expect(api.getPlanRules).toHaveBeenCalledTimes(2))
    expect(await screen.findByRole('button', { name: 'Editar Agua' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Editar Agua' }))
    expect(screen.getByLabelText('Meta')).toHaveValue(8)
  }
})

test.each(['crear', 'editar', 'borrar'])('el error al %s un hábito aparece dentro de la hoja y permite reintentar sin perder el borrador', async (action) => {
  const operation = action === 'crear' ? api.createHabit : action === 'editar' ? api.updateHabit : api.deleteHabit
  vi.mocked(operation).mockRejectedValueOnce({ error: 'No se pudo guardar el hábito.' }).mockResolvedValue(plan)
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Hábitos' }))
  fireEvent.click(screen.getByRole('button', { name: action === 'crear' ? 'Agregar hábito' : 'Editar Agua' }))
  fireEvent.change(screen.getByLabelText('Nombre del hábito'), { target: { value: 'Agua con limón' } })
  const dialog = screen.getByRole('dialog')
  if (action === 'borrar') fireEvent.click(within(dialog).getByRole('button', { name: 'Borrar Agua' }))
  const retry = () => fireEvent.click(within(dialog).getByRole('button', { name: action === 'borrar' ? 'Confirmar borrado' : 'Guardar hábito' }))
  retry()
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('No se pudo guardar el hábito.')
  expect(within(dialog).getByLabelText('Nombre del hábito')).toHaveValue('Agua con limón')
  expect(within(dialog).getByLabelText('Nombre del hábito')).toBeEnabled()
  expect(within(dialog).getByRole('button', { name: action === 'borrar' ? 'Confirmar borrado' : 'Guardar hábito' })).toBeEnabled()
  retry()
  await waitFor(() => expect(operation).toHaveBeenCalledTimes(2))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  if (action !== 'borrar') expect(vi.mocked(operation).mock.calls[1]).toContainEqual(expect.objectContaining({ name: 'Agua con limón' }))
})


test.each(['NORMAL', 'COMPUESTO'] as const)('guarda y edita la marca flexible para %s', async tipo => {
  const onSave = vi.fn().mockResolvedValue(true)
  const rule = { ...plan.alimentos[0], tipo, groupUid: groups[0].uid, countsFlexible: true,
    componentes: tipo === 'COMPUESTO' ? [{ groupUid: groups[0].uid, porciones: 1 }, { groupUid: groups[1].uid, porciones: 2 }] : [] }
  render(<FoodRuleForm groups={groups} rule={rule} onSave={onSave} onCancel={vi.fn()} />)
  const checkbox = screen.getByRole('checkbox', { name: 'También cuenta como comida flexible' })
  expect(checkbox).toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar alimento' }))
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ tipo, countsFlexible: true })))
  fireEvent.click(checkbox)
  fireEvent.click(screen.getByRole('button', { name: 'Guardar alimento' }))
  await waitFor(() => expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ countsFlexible: false })))
  fireEvent.click(screen.getByRole('radio', { name: 'Flexible' }))
  expect(screen.queryByRole('checkbox', { name: 'También cuenta como comida flexible' })).not.toBeInTheDocument()
})


test('un alimento nuevo permite sumar su grupo y contar como flexible', async () => {
  const onSave = vi.fn().mockResolvedValue(true)
  render(<FoodRuleForm groups={groups} onSave={onSave} onCancel={vi.fn()} />)
  fireEvent.change(screen.getByRole('textbox', { name: 'Alimento' }), { target: { value: 'Pizza' } })
  fireEvent.change(screen.getByRole('combobox', { name: 'Grupo' }), { target: { value: groups[0].uid } })
  fireEvent.click(screen.getByRole('checkbox', { name: 'También cuenta como comida flexible' }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar alimento' }))
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ alimento: 'Pizza', tipo: 'NORMAL', groupUid: groups[0].uid, countsFlexible: true })))
})

test('busca alimentos del plan por nombre o sinónimo sin tildes, mayúsculas ni espacios exteriores', async () => {
  vi.mocked(api.getPlanRules).mockResolvedValue({ ...plan, alimentos: [
    { ...plan.alimentos[0], alimento: 'Jamón', sinonimos: ['Fiambre cocído'], textoRegla: '90.000 g = 1 porcion' },
    { ...plan.alimentos[0], uid: 'other', alimento: 'Manzana' },
  ] })
  vi.mocked(api.searchCatalog).mockResolvedValue([])
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Alimentos' }))
  const search = screen.getByRole('searchbox', { name: 'Buscar alimentos' })
  for (const value of ['  JAMON  ', 'fiambre cocido']) {
    fireEvent.change(search, { target: { value } })
    expect(screen.getByRole('button', { name: 'Editar Jamón' })).toHaveTextContent('90 g = 1 porción')
    expect(screen.queryByRole('button', { name: 'Editar Manzana' })).not.toBeInTheDocument()
  }
  fireEvent.change(search, { target: { value: 'pera' } })
  expect(screen.getByText('No encontré alimentos de tu plan con esa búsqueda.')).toBeVisible()
  expect(await screen.findByText('No encontré alimentos en el catálogo. Probá con otro nombre.')).toBeVisible()
  fireEvent.change(search, { target: { value: '' } })
  expect(screen.getByRole('button', { name: 'Editar Manzana' })).toBeVisible()
  expect(screen.queryByText(/No encontré alimentos/)).not.toBeInTheDocument()
})

test('el catálogo muestra error y permite reintentar sin volver a escribir', async () => {
  vi.mocked(api.searchCatalog).mockRejectedValueOnce(new Error('sin red')).mockResolvedValueOnce([
    { uid: 'catalog', alcance: 'GLOBAL', alimento: 'Pera', sinonimos: [], tipo: 'LIBRE', groupUid: null, textoRegla: '0.500 porcion', ajustadoPorUid: null },
  ])
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Alimentos' }))
  const search = screen.getByRole('searchbox', { name: 'Buscar alimentos' })
  fireEvent.change(search, { target: { value: 'pera' } })
  expect(screen.getByText('Buscando…')).toBeVisible()
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo buscar.')
  expect(screen.queryByText(/No encontré alimentos en el catálogo/)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Volver a buscar' }))
  expect(await screen.findByText('Pera')).toBeVisible()
  expect(screen.getByText('0,5 porción')).toBeVisible()
  expect(search).toHaveValue('pera')
  expect(api.searchCatalog).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('una regla heredada del plan también requiere confirmación antes de copiarla', async () => {
  const inherited = { ...plan.alimentos[0], uid: 'inherited', alimento: 'Yogur', alcance: 'PLAN' }
  const source = { ...plan, alimentos: [inherited] }
  vi.mocked(api.getPlanRules).mockResolvedValue(source)
  vi.mocked(api.adjustFromCatalog).mockResolvedValue({
    ...source, planVersion: 4, alimentos: [...source.alimentos, { ...inherited, uid: 'adjusted', alcance: 'USUARIO', overridesRuleUid: inherited.uid }],
  })
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Alimentos' }))
  fireEvent.click(screen.getByRole('button', { name: 'Editar Yogur' }))
  fireEvent.click(screen.getByRole('button', { name: 'Ajustar para mi plan' }))
  const confirmation = screen.getByRole('group', { name: 'Confirmar incorporación de Yogur' })
  expect(api.adjustFromCatalog).not.toHaveBeenCalled()
  fireEvent.click(within(confirmation).getByRole('button', { name: 'Cancelar' }))
  expect(api.adjustFromCatalog).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Ajustar para mi plan' }))
  fireEvent.click(screen.getByRole('button', { name: 'Agregar y editar' }))
  await waitFor(() => expect(api.adjustFromCatalog).toHaveBeenCalledWith('tok', 'inherited', 3))
  expect(await screen.findByDisplayValue('Yogur')).toBeInTheDocument()
  expect(api.adjustFromCatalog).toHaveBeenCalledTimes(1)
})

test('un borrador de alimento no se pierde al buscar ni iniciar otro ajuste', async () => {
  vi.mocked(api.searchCatalog).mockResolvedValue([{
    uid: 'catalog', alcance: 'GLOBAL', alimento: 'Pera', sinonimos: [],
    tipo: 'LIBRE', groupUid: null, textoRegla: 'Libre', ajustadoPorUid: null,
  }])
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Alimentos' }))
  const search = screen.getByRole('searchbox', { name: 'Buscar alimentos' })
  fireEvent.change(search, { target: { value: 'pe' } })
  const adjust = await screen.findByRole('button', { name: 'Ajustar para mi plan' })
  fireEvent.click(adjust)
  fireEvent.click(screen.getByRole('button', { name: 'Agregar alimento' }))
  const name = screen.getByLabelText('Alimento')
  fireEvent.change(name, { target: { value: 'Mi borrador' } })
  expect(screen.getByRole('button', { name: 'Agregar y editar' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Agregar alimento' })).toBeDisabled()
  fireEvent.keyDown(search, { key: 'Escape' })
  expect(name).toHaveValue('Mi borrador')
  fireEvent.change(search, { target: { value: '' } })
  expect(screen.getByRole('button', { name: 'Editar Manzana' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Editar Manzana' }))
  expect(name).toHaveValue('Mi borrador')
  fireEvent.click(within(name.closest('form')!).getByRole('button', { name: 'Cancelar' }))
  expect(screen.getByText('Tenés cambios sin guardar. ¿Querés descartarlos?')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }))
  expect(name).toHaveValue('Mi borrador')
  fireEvent.click(within(name.closest('form')!).getByRole('button', { name: 'Cancelar' }))
  fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }))
  expect(screen.getByRole('button', { name: 'Editar Manzana' })).toBeEnabled()
  expect(api.adjustFromCatalog).not.toHaveBeenCalled()
  expect(api.createFood).not.toHaveBeenCalled()
})

test('un borrador de grupo impide cambiar de editor u ordenar hasta resolverlo', async () => {
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Ordenar' }))
  fireEvent.click(screen.getByRole('button', { name: 'Editar Proteínas' }))
  const name = screen.getByLabelText('Nombre del grupo')
  fireEvent.change(name, { target: { value: 'Mi grupo' } })
  expect(screen.getByRole('button', { name: 'Editar Cereales' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Agregar grupo' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Bajar Proteínas' })).toBeDisabled()
  fireEvent.keyDown(screen.getByRole('button', { name: 'Listo' }), { key: 'Escape' })
  expect(name).toHaveValue('Mi grupo')
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
  fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }))
  expect(screen.getByRole('button', { name: 'Editar Cereales' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Bajar Proteínas' })).toBeEnabled()
  expect(api.reorderGroups).not.toHaveBeenCalled()
  expect(api.updateGroup).not.toHaveBeenCalled()
})
