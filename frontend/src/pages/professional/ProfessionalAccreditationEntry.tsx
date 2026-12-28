import { Link } from 'react-router-dom'
import { useAccreditation } from './useAccreditation'

export default function ProfessionalAccreditationEntry({ token }: { token: string }) {
  const { status } = useAccreditation(token)
  if (!status) return null
  const label = status.membership === 'PRO_BETA' ? 'Miga Profesional Beta' :
    status.membership === 'PRO_TRIAL' ? 'Miga Profesional · Prueba' : 'Miga Gratis'
  return <ul className="perfil-card perfil-list">
    <li><span><strong>{label}</strong><br />
      <span className="perfil-muted">{status.membership === 'PRO_BETA' ? 'Beta gratuita sin vencimiento' :
        status.membership === 'PRO_TRIAL' ? 'Cuenta profesional' : 'Tu cuenta personal gratuita'}</span></span></li>
    {status.internalPreview === true && <li><Link to="/profesional-prueba">
      <span><strong>Entorno de demostración</strong><br />
        <span className="perfil-muted">Miga Gratis, Profesional y administración</span></span>
      <span className="perfil-arrow" aria-hidden="true">›</span>
    </Link></li>}
    {status.status !== 'NONE' && status.status !== 'CANCELLED' && <li><Link to={status.status === 'APPROVED' ? '/profesional' : '/acceso-profesional'}>
      <span><strong>{status.status === 'ADMIN' ? 'Administración de Miga' : status.status === 'APPROVED' ? 'Panel profesional' : 'Acceso profesional'}</strong><br />
        <span className="perfil-muted">{status.status === 'PENDING' ? 'Solicitud en revisión' :
          status.status === 'APPROVED' ? 'Ir a tus pacientes' :
          status.status === 'ADMIN' ? 'Invitaciones y acreditación manual' : 'Consultá tu solicitud'}</span></span>
      <span className="perfil-arrow" aria-hidden="true">›</span>
    </Link></li>}
  </ul>
}
