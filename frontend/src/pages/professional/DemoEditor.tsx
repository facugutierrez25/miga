import { useEffect, useRef, useState } from 'react'
import { DEMO_GROUPS, type DemoData, type DemoGroup, type DemoPerson, type DemoMeal, type DemoRecord, type DemoItem } from '../../api/professionalDemo'
import { defaultDemo } from './demoData'

const newMeal = (meals: DemoMeal[] = []): DemoMeal => {
  let name = 'Nueva comida'
  let suffix = 2
  while (meals.some(meal => meal.name.toLowerCase().trim() === name.toLowerCase())) name = `Nueva comida ${suffix++}`
  return { name, time: '12:00', portions: [{ group:'Cereales',portions:1 }] }
}
const dayLabel = (dayAgo: number) => dayAgo === 0 ? 'Hoy' : dayAgo === 1 ? 'Ayer' : `Hace ${dayAgo} días`
const newItem = (): DemoItem => ({ food:'Alimento',quantity:1,unit:'u',group:'Cereales',portions:1 })
function GroupSelect({ value, onChange }: { value: DemoGroup; onChange: (value:DemoGroup)=>void }) {
  return <select value={value} onChange={e=>onChange(e.target.value as DemoGroup)}>{DEMO_GROUPS.map(g=><option key={g}>{g}</option>)}</select>
}
function NumberField({ value, onChange, max=12, step=0.1 }: { value:number; onChange:(n:number)=>void; max?:number; step?:number }) {
  return <input type="number" required min={0} max={max} step={step} value={Number.isFinite(value)?value:''} onChange={e=>onChange(e.target.valueAsNumber)}/>
}
export default function DemoEditor({ initial, initialPerson = 0, initialMeal = null, busy, onSave, onCancel }: { initial:DemoData; initialPerson?:number; initialMeal?:number|null; busy:boolean; onSave:(data:DemoData)=>void; onCancel:()=>void }) {
  const [data,setData]=useState(()=>{
    const draft=structuredClone(initial)
    const meals=draft.people[initialPerson].meals
    if(initialMeal===meals.length&&meals.length<8)meals.push(newMeal(meals))
    return draft
  })
  const target=useRef<HTMLDetailsElement>(null)
  useEffect(()=>{
    if(initialMeal===null)return
    const summary=target.current?.querySelector('summary')
    summary?.focus({preventScroll:true})
    target.current?.scrollIntoView?.({block:'start'})
  },[initialMeal])
  const [personIndex,setPersonIndex]=useState(initialPerson)
  const person=data.people[personIndex]
  function changePerson(update:(current:DemoPerson)=>DemoPerson) {
    setData(d=>({...d,people:d.people.map((p,i)=>i===personIndex?update(p):p)}))
  }
  function changeMeal(index:number,update:(m:DemoMeal)=>DemoMeal) {
    changePerson(p=>({...p,meals:p.meals.map((m,i)=>i===index?update(m):m)}))
  }
  function changeRecord(index:number,update:(r:DemoRecord)=>DemoRecord) {
    changePerson(p=>({...p,records:p.records.map((r,i)=>i===index?update(r):r)}))
  }
  const vacant=Array.from({length:7},(_,dayAgo)=>person.meals.map((_,mealIndex)=>({dayAgo,mealIndex}))).flat()
    .find(x=>!person.records.some(r=>r.dayAgo===x.dayAgo&&r.mealIndex===x.mealIndex))
  return <form className="accreditation-card demo-editor" onSubmit={e=>{e.preventDefault();onSave(data)}}>
    <h2>Configurar demo</h2><p className="accreditation-muted">Usá sólo nombres y registros inventados. Los cambios se comparten exclusivamente en este entorno, no son cuentas ni métricas reales.</p>
    <fieldset disabled={busy} className="demo-fields">
      <label>Persona<select value={personIndex} onChange={e=>setPersonIndex(Number(e.target.value))}>{data.people.map((p,i)=><option value={i} key={i}>{p.name}</option>)}</select></label>
      <div className="accreditation-actions">
        <button type="button" className="accreditation-secondary" disabled={data.people.length>=5} onClick={()=>{setData(d=>({...d,people:[...d.people,{name:`Persona ${d.people.length+1}`,meals:[newMeal()],records:[]}]}));setPersonIndex(data.people.length)}}>Agregar persona</button>
        <button type="button" className="accreditation-secondary" disabled={data.people.length<=1} onClick={()=>{setData(d=>({...d,people:d.people.filter((_,i)=>i!==personIndex)}));setPersonIndex(0)}}>Quitar persona</button>
      </div>
      <label>Nombre<input required maxLength={80} value={person.name} onChange={e=>changePerson(p=>({...p,name:e.target.value}))}/></label>
      <details open={initialMeal!==null||undefined}><summary>Plan alimentario · {person.meals.length} {person.meals.length===1?'comida':'comidas'}</summary>
        {person.meals.map((meal,m)=><details key={m} className="demo-nested" open={personIndex===initialPerson&&m===initialMeal||undefined} ref={personIndex===initialPerson&&m===initialMeal?target:undefined}><summary>{meal.name}</summary>
          <label>Comida<input required maxLength={60} value={meal.name} onChange={e=>changeMeal(m,v=>({...v,name:e.target.value}))}/></label>
          <label>Hora<input type="time" required value={meal.time} onChange={e=>changeMeal(m,v=>({...v,time:e.target.value}))}/></label>
          {meal.portions.map((p,i)=><div className="demo-row" key={i}>
            <label>Grupo<GroupSelect value={p.group} onChange={group=>changeMeal(m,v=>({...v,portions:v.portions.map((q,j)=>j===i?{...q,group}:q)}))}/></label>
            <label>Porciones<NumberField value={p.portions} onChange={portions=>changeMeal(m,v=>({...v,portions:v.portions.map((q,j)=>j===i?{...q,portions}:q)}))}/></label>
            <button type="button" className="accreditation-secondary" disabled={meal.portions.length===1} onClick={()=>changeMeal(m,v=>({...v,portions:v.portions.filter((_,j)=>j!==i)}))}>Quitar grupo</button>
          </div>)}
          <button type="button" className="accreditation-secondary" disabled={meal.portions.length===6} onClick={()=>changeMeal(m,v=>({...v,portions:[...v.portions,{group:DEMO_GROUPS.find(g=>!v.portions.some(p=>p.group===g))!,portions:1}]}))}>Agregar grupo</button>
          <button type="button" className="accreditation-secondary" disabled={person.meals.length===1} onClick={()=>changePerson(p=>({...p,meals:p.meals.filter((_,i)=>i!==m),records:p.records.filter(r=>r.mealIndex!==m).map(r=>({...r,mealIndex:r.mealIndex>m?r.mealIndex-1:r.mealIndex}))}))}>Quitar comida y sus registros</button>
        </details>)}
        <button type="button" className="accreditation-secondary" disabled={person.meals.length>=8} onClick={()=>changePerson(p=>({...p,meals:[...p.meals,newMeal(p.meals)]}))}>Agregar comida</button>
      </details>
      <details><summary>Anotaciones · {person.records.length} {person.records.length===1?'registro':'registros'}</summary>
        {person.records.map((record,r)=><details key={r} className="demo-nested"><summary>{dayLabel(record.dayAgo)} · {person.meals[record.mealIndex]?.name}</summary>
          <label>Día<select value={record.dayAgo} onChange={e=>changeRecord(r,v=>({...v,dayAgo:Number(e.target.value)}))}>{Array.from({length:7},(_,i)=><option value={i} key={i}>{dayLabel(i)}</option>)}</select></label>
          <label>Comida<select value={record.mealIndex} onChange={e=>changeRecord(r,v=>({...v,mealIndex:Number(e.target.value)}))}>{person.meals.map((m,i)=><option value={i} key={i}>{m.name}</option>)}</select></label>
          <label>Anotación<textarea required maxLength={400} rows={3} value={record.note} onChange={e=>changeRecord(r,v=>({...v,note:e.target.value}))}/></label>
          {record.items.map((item,i)=><div className="demo-nested" key={i}>
            <label>Alimento<input required maxLength={80} value={item.food} onChange={e=>changeRecord(r,v=>({...v,items:v.items.map((a,j)=>j===i?{...a,food:e.target.value}:a)}))}/></label>
            <div className="demo-row">
              <label>Cantidad<NumberField max={10000} step={0.01} value={item.quantity} onChange={quantity=>changeRecord(r,v=>({...v,items:v.items.map((a,j)=>j===i?{...a,quantity}:a)}))}/></label>
              <label>Unidad<input required maxLength={16} value={item.unit} onChange={e=>changeRecord(r,v=>({...v,items:v.items.map((a,j)=>j===i?{...a,unit:e.target.value}:a)}))}/></label>
              <label>Grupo<GroupSelect value={item.group} onChange={group=>changeRecord(r,v=>({...v,items:v.items.map((a,j)=>j===i?{...a,group}:a)}))}/></label>
              <label>Porciones<NumberField value={item.portions} onChange={portions=>changeRecord(r,v=>({...v,items:v.items.map((a,j)=>j===i?{...a,portions}:a)}))}/></label>
            </div><button type="button" className="accreditation-secondary" onClick={()=>changeRecord(r,v=>({...v,items:v.items.filter((_,j)=>j!==i)}))}>Quitar alimento</button>
          </div>)}
          <button type="button" className="accreditation-secondary" disabled={record.items.length>=12} onClick={()=>changeRecord(r,v=>({...v,items:[...v.items,newItem()]}))}>Agregar alimento</button>
          <button type="button" className="accreditation-secondary" onClick={()=>changePerson(p=>({...p,records:p.records.filter((_,i)=>i!==r)}))}>Quitar anotación</button>
        </details>)}
        <button type="button" className="accreditation-secondary" disabled={!vacant} onClick={()=>vacant&&changePerson(p=>({...p,records:[...p.records,{...vacant,note:'Nueva anotación',items:[newItem()]}]}))}>Agregar anotación</button>
      </details>
      <details><summary>Indicadores de administración</summary>
        {([['accounts','Cuentas totales'],['verified','Email verificado'],['professionals','Nutricionistas activos'],['linked','Personas vinculadas']] as const).map(([key,label])=><label key={key}>{label}<NumberField max={1000000} step={1} value={data.metrics[key]} onChange={value=>setData(d=>({...d,metrics:{...d.metrics,[key]:value}}))}/></label>)}
        {data.metrics.weekly.map((value,i)=><label key={i}>Altas semana {i+1}<NumberField max={1000000} step={1} value={value} onChange={n=>setData(d=>({...d,metrics:{...d.metrics,weekly:d.metrics.weekly.map((v,j)=>j===i?n:v)}}))}/></label>)}
      </details>
      <button type="button" className="accreditation-secondary" onClick={()=>{setData(defaultDemo());setPersonIndex(0)}}>Restaurar ejemplo inicial</button>
      <div className="accreditation-actions"><button type="submit" className="accreditation-primary">Guardar demo</button><button type="button" className="accreditation-secondary" onClick={onCancel}>Cancelar</button></div>
    </fieldset>
  </form>
}
