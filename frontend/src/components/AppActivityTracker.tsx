import { useEffect } from 'react'
import { useAuth } from '../auth/authTypes'
import { getActivityPreference, markActivityDay } from '../api/adminMetrics'
import { ACTIVITY_PREFERENCE_EVENT } from './ActivityPrivacyControl'

/** Only a trusted foreground interaction in the personal application shell.
 * No route/element text/device/time travels to server. The server computes day
 * and enforces consent, opt-out, unique key and rate limit on every mark. */
function Tracker({ token }: { token: string }) {
  useEffect(()=>{
    let disposed=false, allowed=false, last=0
    let checking: AbortController|null=null, marking: AbortController|null=null
    function refresh(){
      allowed=false
      checking?.abort()
      if(disposed || document.visibilityState==='hidden')return
      const c=new AbortController();checking=c
      getActivityPreference(token,c.signal).then(pref=>{
        if(!disposed&&!c.signal.aborted)allowed=pref.enabled&&pref.optedIn&&pref.eligible
      }).catch(()=>{/* fail closed */}).finally(()=>{if(checking===c)checking=null})
    }
    function hide(){allowed=false;checking?.abort();marking?.abort()}
    function visibility(){if(document.visibilityState==='hidden')hide();else refresh()}
    function mark(event: Event){
      if(!allowed||disposed||!event.isTrusted||document.visibilityState!=='visible'||!document.hasFocus())return
      if(event.target instanceof Element && event.target.closest('[data-no-activity]'))return
      const now=Date.now()
      if(marking||now-last<15*60*1000)return
      last=now
      const c=new AbortController();marking=c
      markActivityDay(token,c.signal).catch(()=>{/* optional */}).finally(()=>{if(marking===c)marking=null})
    }
    refresh()
    window.addEventListener(ACTIVITY_PREFERENCE_EVENT,refresh)
    window.addEventListener('focus',refresh);window.addEventListener('blur',hide)
    window.addEventListener('pagehide',hide);window.addEventListener('pageshow',refresh)
    document.addEventListener('visibilitychange',visibility)
    document.addEventListener('pointerdown',mark,{passive:true})
    document.addEventListener('keydown',mark)
    return()=>{
      disposed=true;hide()
      window.removeEventListener(ACTIVITY_PREFERENCE_EVENT,refresh)
      window.removeEventListener('focus',refresh);window.removeEventListener('blur',hide)
      window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',refresh)
      document.removeEventListener('visibilitychange',visibility)
      document.removeEventListener('pointerdown',mark);document.removeEventListener('keydown',mark)
    }
  },[token])
  return null
}

export default function AppActivityTracker(){
  const {token}=useAuth();return token ? <Tracker key={token} token={token}/> : null
}
