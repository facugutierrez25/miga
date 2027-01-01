import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { DemoPerson } from '../../api/professionalDemo'
import { DEMO_GROUPS } from '../../api/professionalDemo'
import type { MealDto } from '../../api/plans'
import type { MealDayDto, MealStatusCode } from '../../api/records'
import type { WeekSummaryDto } from '../../api/week'
import { GROUP_PALETTE } from '../../groupColors'
import { portionDifferenceText } from '../../lib/mealStatus'
import { formatPortions, type CrumbRow } from '../../components/crumbSlots'
import { DayStrip } from '../today/DayStrip'
import { dateLabel, formatLongDate } from '../today/helpers'
import { DayDetail, WeekCard, WeekSheet } from '../WeekPage'
import { MealRecordsView } from '../ProfessionalPage'
import StatusChip from '../../components/StatusChip'
import BottomSheet from '../../components/BottomSheet'
import Segmented from '../../components/Segmented'
import { demoDay, demoPersonView, demoToday } from './demoData'
import '../TodayPage.css'
import '../MyPlanPage.css'

function mealStatus(person: DemoPerson, mealIndex: number, dayAgo: number): MealStatusCode {
  const record = person.records.find(r => r.mealIndex === mealIndex && r.dayAgo === dayAgo)
  if (!record) return 'SIN_ANOTAR'
  if (!record.items.length) return 'REGISTRADA'
  const diffs = DEMO_GROUPS.map(group =>
    Math.round(10*((record.items.filter(i=>i.group===group).reduce((s,i)=>s+i.portions,0)) -
      (person.meals[mealIndex].portions.find(p=>p.group===group)?.portions??0))))
  return diffs.every(d=>d===0) ? 'EN_PLAN' : diffs.some(d=>d<0) && diffs.some(d=>d>0) ? 'MIXED' : diffs.some(d=>d<0) ? 'CASI' : 'DE_MAS'
}

export function DemoPersonView({ person, configure, save, busy, startInPlan=false }: { person: DemoPerson; configure:(index:number)=>void; startInPlan?:boolean; save:(p:DemoPerson)=>Promise<boolean>; busy:boolean }) {
  const [screen, setScreen] = useState<'today'|'week'|'plan'>(startInPlan?'plan':'today')
  const [dayAgo,setDayAgo]=useState(0)
  const [mealIndex,setMealIndex]=useState(0)
  const [weekView,setWeekView]=useState<'day'|'sheet'>('day')
  const [open,setOpen]=useState(false)
  const [drafts,setDrafts]=useState<Record<string,string>>({})
  const noteRef=useRef<HTMLTextAreaElement>(null)
  const editRef=useRef<HTMLButtonElement>(null)
  const pendingFocus=useRef<{key:string;target:'editor'|'edit'}|null>(null)
  const draftKey=`${dayAgo}-${mealIndex}`
  const draft=drafts[draftKey]??null
  useLayoutEffect(()=>{
    const pending=pendingFocus.current
    if(!pending)return
    pendingFocus.current=null
    if(screen==='today'&&pending.key===draftKey){
      if(pending.target==='editor')noteRef.current?.focus()
      else editRef.current?.focus()
    }
  })
  function setDraft(text:string|null){
    setDrafts(current=>{
      if(text!==null)return {...current,[draftKey]:text}
      const next={...current}
      delete next[draftKey]
      return next
    })
  }
  const [totals,setTotals]=useState(false)
  const date=demoToday(), selectedDate=demoDay(date,dayAgo)
  const view=demoPersonView(person,date)
  const dayRecords=person.records.filter(r=>r.dayAgo===dayAgo)
  const meals: MealDto[]=person.meals.map((meal,index)=>({id:index+1,name:meal.name,suggestedTime:meal.time,displayOrder:index,
    portions:meal.portions.map(p=>({foodGroupId:DEMO_GROUPS.indexOf(p.group)+1,portions:p.portions}))}))
  const records: MealDayDto[]=dayRecords.map(r=>({mealId:r.mealIndex+1,status:mealStatus(person,r.mealIndex,dayAgo),
    noteId:null,noteVersion:null,noteText:r.note,items:[],comparison:[]}))
  const rows: CrumbRow[]=DEMO_GROUPS.map((name,index)=>({id:index+1,name,color:`var(${GROUP_PALETTE[index].token})`,
    total:person.meals.reduce((sum,m)=>sum+(m.portions.find(p=>p.group===name)?.portions??0),0),
    done:dayRecords.reduce((sum,r)=>sum+r.items.filter(i=>i.group===name).reduce((s,i)=>s+i.portions,0),0)})).filter(row=>row.total>0||row.done>0)
  const week: WeekSummaryDto={weekStart:demoDay(date,6),weekEnd:date,habits:[],days:view.summary.map((d,index)=>({
    date:d.date,hasData:d.hasData,totalRecorded:d.totalRecorded,totalGoal:d.totalGoal??0,habitLogs:[],
    meals:person.meals.map((m,i)=>({mealId:i+1,name:m.name,noteText:person.records.find(r=>r.dayAgo===6-index&&r.mealIndex===i)?.note??null,
      status:mealStatus(person,i,6-index),planned:m.portions.some(p=>p.portions>0)})),
  }))}
  const active=person.meals[mealIndex]??person.meals[0]
  const activeRecord=view.records.find(r=>r.date===selectedDate&&r.meal===active.name)
  const allMeals=week.days.flatMap(d=>d.meals??[]).filter(m=>m.planned!==false)
  const next=meals.find(m=>m.suggestedTime&&m.portions.some(p=>p.portions>0)&&!records.some(r=>r.mealId===m.id))?.id
  return <section className="demo-person" aria-label="Vista de Miga Gratis">
    <nav className="admin-tabs" aria-label="Pantallas de Miga Gratis">
      <button type="button" aria-pressed={screen==='today'} onClick={()=>setScreen('today')}>Hoy</button>
      <button type="button" aria-pressed={screen==='week'} onClick={()=>setScreen('week')}>Semana</button>
      <button type="button" aria-pressed={screen==='plan'} onClick={()=>setScreen('plan')}>Mi plan</button>
    </nav>
    {screen==='today' ? <div className="hoy-page demo-patient-page"><header className="hoy-header">
      <div className="hoy-header__top"><span>{selectedDate}</span><nav className="hoy-fecha-nav" aria-label="Navegación por fecha">
        <button type="button" className="hoy-fecha-nav__btn" disabled={dayAgo===6} onClick={()=>{setDayAgo(d=>d+1)}} aria-label="Día anterior">‹</button>
        <span className="hoy-fecha-nav__label">{dateLabel(selectedDate,date)}</span>
        <button type="button" className="hoy-fecha-nav__btn" disabled={dayAgo===0} onClick={()=>{setDayAgo(d=>d-1)}} aria-label="Día siguiente">›</button>
      </nav></div>
      <h1 className="hoy-header__titulo">{dayAgo===0?<>Hola, {person.name.split(' ')[0]}<span className="punto-miga">.</span></>:formatLongDate(selectedDate,date)}</h1></header>
      <div className="hoy-body">
        {dayAgo>0&&<button type="button" className="hoy-return-today" onClick={()=>setDayAgo(0)}>Volver a hoy</button>}
        <DayStrip meals={meals} records={records} selectedId={mealIndex+1} nextId={dayAgo===0?next:undefined} onSelect={id=>{setMealIndex((id??1)-1)}}
          total={rows.reduce((s,r)=>s+r.total,0)} done={rows.reduce((s,r)=>s+r.done,0)} rows={rows}/>
        <section className="comida" aria-label={active.name}>
          <div className="comida__cab"><h2>{active.name}</h2><span className="comida__hora">{active.time}</span><StatusChip status={mealStatus(person,mealIndex,dayAgo)} planned={active.portions.some(p=>p.portions>0)}/></div>
          <div className="nota-body">
            {(!activeRecord||draft!==null)&&<p className="toca" aria-label="Te toca">{active.portions.some(p=>p.portions>0)?active.portions.filter(p=>p.portions>0).map(p=><span key={p.group}><i className="nota-item__dot" aria-hidden="true" style={{background:`var(${GROUP_PALETTE[DEMO_GROUPS.indexOf(p.group)].token})`}}/>{formatPortions(p.portions)} {p.group}</span>):'Para lo que comas fuera de las comidas de tu plan.'}</p>}
            {activeRecord&&draft===null?<><p className="comida__texto">{activeRecord.noteText}</p>{activeRecord.items.length===0&&<p className="accreditation-muted">Anotación guardada, sin alimentos confirmados.</p>}<ul className="dif">
              {DEMO_GROUPS.map(g=>{const delta=Math.round(10*((activeRecord.items.filter(i=>i.group===g).reduce((s,i)=>s+(i.portions??0),0))-(active.portions.find(p=>p.group===g)?.portions??0)))/10
                return delta!==0&&activeRecord.items.length>0?<li key={g}><i className="nota-item__dot" aria-hidden="true" style={{background:`var(${GROUP_PALETTE[DEMO_GROUPS.indexOf(g)].token})`}}/>{portionDifferenceText(Math.abs(delta),g,delta>0)}</li>:null})}
              </ul><div className="fila-links"><button type="button" className="nota-link" ref={editRef} onClick={()=>{pendingFocus.current={key:draftKey,target:'editor'};setDraft(activeRecord.noteText??'')}}>Editar</button><button type="button" className="nota-link" onClick={()=>setOpen(true)}>Así lo entendí</button></div>
            </>:<><label htmlFor="demo-note" className="nota-label">¿Qué comiste?</label><textarea ref={noteRef} id="demo-note" className="nota-textarea" maxLength={400} rows={3} disabled={busy} value={draft??''} onChange={e=>setDraft(e.target.value)} placeholder="Anotá lo que comiste…"/>
              <div className="nota-acciones"><button type="button" className="nota-btn-guardar" disabled={busy||!draft?.trim()} onClick={async()=>{
                if(!draft?.trim())return
                const editor=noteRef.current
                const existing=person.records.find(r=>r.dayAgo===dayAgo&&r.mealIndex===mealIndex)
                const note=draft.trim()
                // La demo no interpreta texto: no atribuir al texto nuevo los alimentos del anterior.
                const items=existing?.note===note?existing.items:[]
                const saved=await save({...person,records:[...person.records.filter(r=>r!==existing),{dayAgo,mealIndex,note,items}]})
                if(saved){
                  const active=document.activeElement
                  if(editor&&editor===noteRef.current&&(active===document.body||active===editor||
                    (active instanceof HTMLElement&&active.classList.contains('nota-btn-guardar')&&editor.closest('.nota-body')?.contains(active))))
                    pendingFocus.current={key:draftKey,target:'edit'}
                  setDraft(null)
                }
              }}>Guardar</button>{draft!==null&&<button type="button" className="nota-btn-cancelar" disabled={busy} onClick={()=>{pendingFocus.current={key:draftKey,target:activeRecord?'edit':'editor'};setDraft(null)}}>{activeRecord?'Cancelar':'Descartar borrador'}</button>}</div>
              <p className="accreditation-muted">La demo no interpreta el texto. Ajustá los alimentos en el editor.</p></>}
          </div>
        </section>
      </div>
      {open&&activeRecord&&<BottomSheet title="Así lo entendí" onClose={()=>setOpen(false)}><MealRecordsView data={[activeRecord]}/></BottomSheet>}
    </div> : screen==='week' ? <div className="semana-page demo-patient-page"><div className="semana-header"><h1 className="semana-title">Semana</h1></div><div className="semana-body">
      <p className="semana-resumen__texto"><span className="semana-resumen__num">{allMeals.filter(m=>m.status==='EN_PLAN').length}<small> de {allMeals.length}</small></span><span>comidas como el plan esta semana</span></p>
      <Segmented label="Vista de la semana" value={weekView} onChange={setWeekView} options={[{value:'day',label:'Tarjeta'},{value:'sheet',label:'Planilla'}]}/>
      {weekView==='day'?<><WeekCard week={week} todayISO={date} selected={selectedDate} onSelect={d=>setDayAgo(week.days.length-1-week.days.findIndex(v=>v.date===d))}/>
        <DayDetail day={week.days.find(d=>d.date===selectedDate)!} week={week} todayISO={date} openDay={()=>setScreen('today')}/></>:<WeekSheet week={week} todayISO={date}/>}
    </div></div>:<div className="mi-plan-page"><header className="mi-plan-header"><h1 className="mi-plan-header__title">Mi plan</h1></header><div className="mi-plan-body">
      <p className="plan-updated">Actualizado el {demoDay(date,6)}</p><section className="plan-section"><h2>Tus comidas</h2><p className="plan-hint">Tocá una comida para editarla.</p>
      <div className="meal-list">{person.meals.map((m,i)=><button type="button" className="plan-comida" key={i} disabled={busy} onClick={()=>configure(i)}><span className="plan-meal-heading"><strong>{m.name}</strong><span className="plan-meal-meta">{m.time}</span></span><span className="plan-chevron" aria-hidden="true">›</span><span className="plan-portions">{m.portions.some(p=>p.portions>0)?m.portions.filter(p=>p.portions>0).map(p=><span key={p.group} className="plan-portion" style={{'--chip-dot':`var(${GROUP_PALETTE[DEMO_GROUPS.indexOf(p.group)].token})`} as CSSProperties}>{formatPortions(p.portions)} {p.group}</span>):<span>Sin porciones</span>}</span></button>)}
      <button type="button" className="btn-agregar" disabled={busy||person.meals.length>=8} onClick={()=>configure(person.meals.length)}>+ Agregar comida</button></div></section>
      <section className="plan-section"><h2 className="plan-totals-title"><button type="button" aria-expanded={totals} onClick={()=>setTotals(v=>!v)}>Tu día completo<span className="plan-chevron" aria-hidden="true">{totals?'⌄':'›'}</span></button></h2>
      {totals&&<div className="plan-totals">{rows.map(r=><div key={r.id}><span className="plan-portion" style={{'--chip-dot':r.color} as CSSProperties}>{r.name}</span><strong>{formatPortions(r.total)}</strong></div>)}</div>}</section>
    </div></div>}
  </section>
}
