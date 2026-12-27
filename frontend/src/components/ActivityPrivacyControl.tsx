import { useEffect, useRef, useState } from 'react'
import { ACTIVITY_CONSENT_TEXT, getActivityPreference, setActivityPreference, type ActivityPreference } from '../api/adminMetrics'

export const ACTIVITY_PREFERENCE_EVENT = 'miga-activity-preference'
export default function ActivityPrivacyControl({ token }: { token: string }) {
  const [data, setData] = useState<ActivityPreference | null>(null)
  const [busy, setBusy] = useState(false), [error, setError] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController(); request.current = controller
    getActivityPreference(token,controller.signal).then(value => { if(!controller.signal.aborted)setData(value) })
      .catch(()=>{/* optional; no disruption */}).finally(()=>{if(request.current===controller)request.current=null})
    return()=>{controller.abort();request.current?.abort();request.current=null}
  },[token])
  async function change(optedIn: boolean) {
    if(request.current || busy) return
    const controller=new AbortController();request.current=controller;setBusy(true);setError(false)
    try{
      const value=await setActivityPreference(token,optedIn,controller.signal)
      if(!controller.signal.aborted){setData(value);window.dispatchEvent(new Event(ACTIVITY_PREFERENCE_EVENT))}
    }catch{if(!controller.signal.aborted)setError(true)}
    finally{if(!controller.signal.aborted)setBusy(false);if(request.current===controller)request.current=null}
  }
  if(!data || (!data.optedIn && (!data.enabled || !data.eligible)))return null
  return <section className="perfil-card activity-preference" data-no-activity aria-label="Medición de uso opcional">
    <strong>Ayudá a entender el uso de Miga</strong>
    <p className="perfil-muted">{ACTIVITY_CONSENT_TEXT}</p>
    {data.optedIn && !data.enabled && <p className="perfil-muted">La medición está pausada. Igual podés retirar tu autorización.</p>}
    <button className="btn-cerrar-sesion" type="button" disabled={busy} onClick={()=>void change(!data.optedIn)}>
      {data.optedIn?'Retirar autorización y borrar marcas':'Acepto compartir actividad diaria'}
    </button>
    {error&&<p role="alert">No pudimos confirmar el cambio. Intentá de nuevo.</p>}
  </section>
}
