import { useEffect, useRef, useState } from 'react'
import { DemoError, readDemo, saveDemo, type DemoData, type DemoDocument } from '../../api/professionalDemo'
import { defaultDemo, demoAdminView } from './demoData'
import InternalPreviewDashboard from './InternalPreviewDashboard'
import { DemoPersonView } from './DemoPersonView'
import DemoEditor from './DemoEditor'
import { Overview } from './ProfessionalAdminOverview'
import './DemoWorkspace.css'

type Role = 'professional'|'free'|'admin'
export default function DemoWorkspace({ token, startEditing = false }: { token:string; startEditing?:boolean }) {
  const [doc,setDoc]=useState<DemoDocument|null>(null)
  const [retry,setRetry]=useState(0)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [editing,setEditing]=useState(startEditing)
  const [editMeal,setEditMeal]=useState<number|null>(null)
  const [role,setRole]=useState<Role>('professional')
  const [capture,setCapture]=useState(false)
  const [person,setPerson]=useState(0)
  const [notice,setNotice]=useState('')
  const action=useRef<AbortController|null>(null)
  useEffect(()=>{
    const controller=new AbortController()
    readDemo(token,controller.signal).then(value=>{
      if(!controller.signal.aborted){setDoc(value);setError('');setPerson(0)}
    }).catch(()=>{if(!controller.signal.aborted){setDoc(null);setError('No pudimos confirmar el acceso a la demo.')}})
    return ()=>{controller.abort();action.current?.abort()}
  },[token,retry])
  async function save(data:DemoData){
    if(!doc||busy||action.current)return false
    const controller=new AbortController();action.current=controller
    setBusy(true);setError('');setNotice('')
    try {
      const result=await saveDemo(token,doc.revision,data,controller.signal)
      if(!controller.signal.aborted){setDoc(result);setPerson(p=>Math.min(p,(result.data?.people.length??1)-1));setEditing(false);setNotice('Demo guardada.');return true}
      return false
    } catch(e) {
      if(!controller.signal.aborted)setError(e instanceof DemoError && e.status===409
        ? 'Otra persona modificó la demo. Volvé a cargarla antes de guardar.'
        : e instanceof DemoError && e.status===400
          ? 'Revisá las cantidades, nombres repetidos, grupos, fechas y totales. No se guardaron los cambios.'
          : 'No pudimos guardar la demo. Volvé a confirmar el acceso e intentá de nuevo.')
      return false
    } finally {
      if(action.current===controller) action.current=null
      if(!controller.signal.aborted)setBusy(false)
    }
  }
  function reload(){setEditMeal(null);setDoc(null);setError('');setNotice('');setRetry(n=>n+1)}
  if(!doc) return <section className="demo-controls">{error?<><p role="alert">{error}</p><button type="button" className="accreditation-secondary" onClick={reload}>Volver a cargar</button></>:<p role="status">Cargando demo…</p>}</section>
  const data=doc.data??defaultDemo()
  return <section className="demo-workspace" aria-label="Entorno de demostración">
    <div className="demo-controls">
      <p className="accreditation-muted">Entorno de demostración · sin acceso a usuarios reales</p>
      {capture ? <button type="button" className="accreditation-secondary" onClick={()=>setCapture(false)}>Salir del modo captura</button> : <nav className="admin-tabs" aria-label="Vistas de demostración">
        {([['free','Miga Gratis'],['professional','Profesional'],['admin','Administración']] as const).map(([value,label])=>
          <button type="button" key={value} disabled={editing||busy} aria-pressed={role===value} onClick={()=>{setRole(value);setEditMeal(null);setNotice('')}}>{label}</button>)}
      </nav>}
      {!editing&&!capture&&<div className="accreditation-actions"><button type="button" className="accreditation-secondary" disabled={busy} onClick={()=>{setEditMeal(null);setEditing(true);setNotice('')}}>Configurar demo</button><button type="button" className="accreditation-secondary" disabled={busy} onClick={reload}>Actualizar</button><button type="button" className="accreditation-secondary" disabled={busy} onClick={()=>setCapture(true)}>Modo captura</button></div>}
      {notice&&<p role="status">{notice}</p>}
      {error&&<div role="alert"><p>{error}</p><button type="button" className="accreditation-secondary" disabled={busy} onClick={reload}>Volver a cargar</button></div>}
    </div>
    {editing?<DemoEditor key={doc.revision} initial={data} initialPerson={person} initialMeal={editMeal} busy={busy} onSave={data=>void save(data)} onCancel={()=>{setError('');setEditing(false)}}/>:
      role==='professional'?<InternalPreviewDashboard key={doc.revision} data={data}/>:
        role==='free'?<div className="demo-controls"><label className="demo-person-picker">Persona de la demo<select value={person} onChange={e=>{setEditMeal(null);setPerson(Number(e.target.value))}}>{data.people.map((p,i)=><option value={i} key={i}>{p.name}</option>)}</select></label><DemoPersonView key={person} person={data.people[person]} busy={busy} startInPlan={editMeal!==null} configure={index=>{setEditMeal(index);setCapture(false);setEditing(true);setNotice('')}} save={p=>save({...data,people:data.people.map((v,i)=>i===person?p:v)})}/></div>:
        <div className="demo-admin-view"><h1>Administración de Miga</h1><Overview data={demoAdminView(data)}/></div>}
  </section>
}
