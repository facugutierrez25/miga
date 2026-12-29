import { Link, Navigate } from 'react-router-dom'
import Brand from '../../components/Brand'
import { useAuth } from '../../auth/authTypes'
import { useTitle } from '../../hooks/useTitle'
import { useAccreditation } from './useAccreditation'
import DemoWorkspace from './DemoWorkspace'
import '../ProfessionalPage.css'

function AuthorizedPreview({ token }: { token: string }) {
  const { status, unavailable } = useAccreditation(token)
  if (unavailable) return <main className="pro-page"><p role="alert">No pudimos confirmar tu acceso.</p><Link to="/perfil">Volver a Perfil</Link></main>
  if (!status) return <main className="pro-page" role="status">Confirmando acceso…</main>
  if (status.internalPreview !== true) return <Navigate to="/perfil" replace />
  return <main className="pro-shell">
    <header className="pro-topbar"><span className="pro-brand"><Brand size={24}/><span>Demo</span></span><Link to="/perfil">Volver a Perfil</Link></header>
    <DemoWorkspace token={token}/>
  </main>
}

export default function ProfessionalPreviewPage() {
  const { token, restoring } = useAuth()
  useTitle('Acceso interno · Miga Profesional')
  if (!token && restoring) return <main className="pro-page" role="status">Abriendo tu sesión…</main>
  if (!token) return <Navigate to="/login" replace />
  return <AuthorizedPreview key={token} token={token}/>
}
