import { Link } from 'react-router-dom'
import { useAccreditation } from './useAccreditation'

export default function ProfessionalAccreditationEntry({ token }: { token: string }) {
  const { status } = useAccreditation(token)
  if (!status) return null
  return <ul className="perfil-card perfil-list"><li>
    <Link to={status.status === 'APPROVED' ? '/profesional' : '/acceso-profesional'}>
      <span><strong>{status.status === 'ADMIN' ? 'Revisar solicitudes profesionales' : 'Miga Profesional'}</strong><br />
        <span className="perfil-muted">{status.status === 'NONE' ? 'Solicitá acceso como nutricionista' :
          status.status === 'PENDING' ? 'Solicitud en revisión' : status.status === 'APPROVED' ? 'Ir a tus pacientes' :
          status.status === 'ADMIN' ? 'Acreditación manual' : 'Consultá tu solicitud'}</span></span>
      <span className="perfil-arrow" aria-hidden="true">›</span>
    </Link>
  </li></ul>
}
