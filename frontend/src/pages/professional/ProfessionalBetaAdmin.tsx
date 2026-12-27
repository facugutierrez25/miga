import { useEffect, useRef, useState, type FormEvent } from 'react'
import { issueBetaInvitation, listBetaInvitations, revokeBetaInvitation, type BetaPage } from '../../api/professionalAccreditation'
const labels = { OPEN: 'Disponible', CLAIMED: 'En revisión', ACTIVATED: 'Activada', REVOKED: 'Revocada', DENIED: 'No aprobada', EXPIRED: 'Vencida' }
function date(value: string) { return new Date(value).toLocaleDateString('es-UY', { timeZone: 'America/Montevideo', day: 'numeric', month: 'short', year: 'numeric' }) }

export default function ProfessionalBetaAdmin({token}: {token: string}) {
  const [email,setEmail] = useState('')
  const [created,setCreated] = useState<{id:number; link:string; expiresAt:string} | null>(null)
  const [copied,setCopied] = useState(false)
  const [page,setPage] = useState<BetaPage|null>(null)
  const [after,setAfter] = useState(0)
  const [previous,setPrevious] = useState<number[]>([])
  const [revision,setRevision] = useState(0)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState(false)
  const [revoke,setRevoke] = useState<number|null>(null)
  const request = useRef<AbortController|null>(null)
  useEffect(()=>{
    const c=new AbortController()
    request.current=c
    listBetaInvitations(token,after,c.signal).then(value=>{
      if (!c.signal.aborted) setPage(value)
    }).catch(()=>{if(!c.signal.aborted){setPage(null);setError(true)}}).finally(()=>{if(request.current===c)request.current=null})
    return ()=>{c.abort();request.current?.abort();request.current=null}
  },[token,after,revision])
  async function issue(event: FormEvent) {
    event.preventDefault()
    if(request.current || busy || created || !email.trim())return
    const c=new AbortController();request.current=c;setBusy(true);setError(false)
    try {
      const value=await issueBetaInvitation(token,email.trim(),c.signal)
      if(!c.signal.aborted){
        if(!/^[A-Za-z0-9_-]{43}$/.test(value.token))throw new Error('Invalid link')
        setCreated({id:value.id,link:window.location.origin+'/acceso-profesional#beta='+value.token,expiresAt:value.expiresAt})
        setEmail('');setCopied(false)
      }
    } catch {if(!c.signal.aborted)setError(true)}
    finally {if(!c.signal.aborted){setBusy(false);setRevision(v=>v+1)}if(request.current===c)request.current=null}
  }
  async function confirmRevoke(id:number) {
    if(request.current||busy)return
    const c=new AbortController();request.current=c;setBusy(true);setError(false)
    try{await revokeBetaInvitation(token,id,c.signal);if(!c.signal.aborted&&created?.id===id)setCreated(null)}
    catch{if(!c.signal.aborted)setError(true)}
    finally{if(!c.signal.aborted){setBusy(false);setRevoke(null);setRevision(v=>v+1)}if(request.current===c)request.current=null}
  }
  async function copy() {
    if(!created)return
    try {await navigator.clipboard.writeText(created.link);setCopied(true)} catch {setCopied(false)}
  }
  function paginate(next:number,back=false){
    setPage(null);setError(false);setRevoke(null);setPrevious(p=>back?p.slice(0,-1):[...p,after]);setAfter(next)
  }
  return <section className="accreditation-card">
    <h2>Invitaciones a la beta</h2>
    {page?.admissionEnabled === false && <p role="status"><strong>Admisión cerrada.</strong> Podés preparar enlaces, pero todavía no se pueden usar para solicitar ni aprobar acceso.</p>}
    <p>Invitá a un nutricionista a Miga Profesional Beta, gratis y sin vencimiento. El enlace sirve una vez y solo para ese email; caduca a los 7 días. La membresía empieza cuando aprobás su acreditación.</p>
    {!created ? <form className="accreditation-form" onSubmit={issue}>
      <label htmlFor="beta-recipient">Email del nutricionista</label>
      <input id="beta-recipient" type="email" autoComplete="off" required maxLength={254} value={email} disabled={busy} onChange={e=>setEmail(e.target.value)} />
      <button type="submit" className="accreditation-primary" disabled={busy||!page}>{busy?'Creando…':'Crear enlace de beta'}</button>
    </form> : <div className="accreditation-form">
      <p role="status"><strong>Enlace #{created.id} listo.</strong> Vence el {date(created.expiresAt)}. Copialo ahora; no se puede recuperar después.</p>
      <label htmlFor="beta-link">Enlace privado</label><input id="beta-link" readOnly value={created.link} onFocus={e=>e.target.select()} />
      <button type="button" className="accreditation-primary" onClick={()=>void copy()}>{copied?'Copiado':'Copiar enlace'}</button>
      <button type="button" className="accreditation-secondary" onClick={()=>{setCreated(null);setCopied(false)}}>Cerrar enlace</button>
      <p className="accreditation-muted">Compartilo solo con la persona invitada. Miga no envió ningún correo.</p>
    </div>}
    {error&&<p role="alert" className="accreditation-error">No pudimos confirmar la operación. Revisá la lista antes de volver a intentar.</p>}
    {!page&&!error&&<p role="status">Consultando invitaciones…</p>}
    {!page&&error&&<button type="button" className="accreditation-secondary" onClick={()=>{setError(false);setRevision(v=>v+1)}}>Volver a intentar</button>}
    {page&&<>
      {page.invitations.length===0&&<p className="accreditation-muted">No hay invitaciones en esta página.</p>}
      {page.invitations.map(item=><article className="accreditation-review" key={item.id}>
        <div className="accreditation-review-title"><h3>Enlace #{item.id}</h3><span className="accreditation-chip">{labels[item.status]}</span></div>
        <p className="accreditation-muted">Creado el {date(item.createdAt)} · Vencimiento del enlace: {date(item.expiresAt)}</p>
        {(item.status==='OPEN'||item.status==='CLAIMED')&&(revoke!==item.id?
          <button type="button" className="accreditation-secondary" disabled={busy} onClick={()=>setRevoke(item.id)}>Revocar enlace #{item.id}</button>:
          <div className="accreditation-confirm"><p>No se podrá utilizar este enlace ni aprobar una solicitud que lo haya usado.</p>
            <button type="button" className="accreditation-danger" disabled={busy} onClick={()=>void confirmRevoke(item.id)}>Confirmar revocación</button>
            <button type="button" className="accreditation-secondary" disabled={busy} onClick={()=>setRevoke(null)}>Cancelar</button></div>)}
      </article>)}
      <div className="accreditation-actions">
        {!!previous.length&&<button type="button" className="accreditation-secondary" disabled={busy} onClick={()=>paginate(previous.at(-1)!,true)}>Anterior</button>}
        {page.nextCursor!==null&&<button type="button" className="accreditation-secondary" disabled={busy} onClick={()=>paginate(page.nextCursor!)}>Siguiente</button>}
      </div>
    </>}
  </section>
}
