import { Link } from 'react-router-dom'
import Brand from '../components/Brand'
import { useAuth } from '../auth/authTypes'
import { useTitle } from '../hooks/useTitle'
import './PrivacyPage.css'

export default function PrivacyPage() {
  useTitle('Privacidad | Miga')
  const { token, restoring } = useAuth()
  const returnTo = token ? '/perfil' : '/'
  const returnLabel = token ? 'Volver a Perfil' : 'Volver al inicio'
  return (
    <div className="priv-page">

      <header className="priv-header">
        <Brand size={22} />
        {!token && !restoring && <nav className="priv-header__links" aria-label="Acceso a Miga">
          <Link to="/login" className="priv-nav-link">Iniciar sesión</Link>
          <Link to="/register" className="priv-nav-link priv-nav-link--primary">Crear cuenta</Link>
        </nav>}
      </header>

      <main className="priv-main">
        <div className="priv-inner">

          <Link to={returnTo} className="priv-back priv-nav-link"><span aria-hidden="true">←</span> {returnLabel}</Link>
          <div className="priv-hero">
            <p className="priv-hero__updated">Actualizado: diciembre 2026</p>
            <h1 className="priv-hero__title">Privacidad y términos</h1>
            <p className="priv-hero__sub">
              Miga es un proyecto personal. Tratamos tus datos con el mínimo necesario,
              los protegemos con las mejores prácticas disponibles y nunca los vendemos ni compartimos.
            </p>
          </div>

          <section className="priv-section">
            <h2 className="priv-section__title">Qué datos guardamos</h2>
            <div className="priv-section__body">
              <p>Solo recopilamos lo estrictamente necesario para que la app funcione:</p>
              <ul className="priv-list">
                <li><strong>Email</strong>: para identificarte y que puedas iniciar sesión.</li>
                <li><strong>Contraseña</strong>: almacenada con hash bcrypt. Nunca se guarda ni se transmite en texto plano.</li>
                <li><strong>Comentarios sobre Miga</strong>: los problemas y sugerencias que elegís enviar para mejorar la app. No incluyas datos personales ni información de salud.</li>
                <li><strong>Tu plan nutricional</strong>: las comidas, porciones e intercambios que vos cargás voluntariamente.</li>
              </ul>
              <p>No recopilamos datos biométricos, historial médico, información de pago ni datos de geolocalización.</p>
            </div>
          </section>

          <section className="priv-section">
            <h2 className="priv-section__title">Cómo protegemos tu información</h2>
            <div className="priv-section__body">
              <ul className="priv-list">
                <li>Todas las comunicaciones entre tu dispositivo y nuestros servidores usan <strong>HTTPS</strong> (cifrado en tránsito).</li>
                <li>Los datos se almacenan en servidores con <strong>cifrado en reposo</strong>.</li>
                <li>Las contraseñas se hashean con <strong>bcrypt</strong> y son irrecuperables, incluso para nosotros.</li>
                <li><strong>No compartimos</strong> tus datos con terceros con fines comerciales ni publicitarios.</li>
              </ul>
            </div>
          </section>

          <section className="priv-section">
            <h2 className="priv-section__title">Deslinde de responsabilidad</h2>
            <div className="priv-section__body">
              <p>
                Miga es una <strong>herramienta de apoyo</strong>, no un servicio médico ni nutricional.
                La app no interpreta, modifica ni valida el plan nutricional: lo que cargás es exactamente
                lo que se muestra.
              </p>
              <p>
                La responsabilidad del contenido del plan —sus indicaciones, porciones y equivalencias—
                es exclusiva del profesional que lo emitió. Ante cualquier duda sobre tu plan,
                consultá con tu nutricionista.
              </p>
            </div>
          </section>

          <section className="priv-section">
            <h2 className="priv-section__title">Tus derechos (Ley 18.331)</h2>
            <div className="priv-section__body">
              <p>
                De acuerdo con la Ley 18.331 de Protección de Datos Personales de Uruguay, tenés derecho a:
              </p>
              <ul className="priv-list">
                <li><strong>Acceso</strong>: saber qué datos tuyos tenemos guardados.</li>
                <li><strong>Rectificación</strong>: corregir datos incorrectos o desactualizados.</li>
                <li><strong>Cancelación</strong>: solicitar el borrado de tu cuenta y todos tus datos.</li>
                <li><strong>Oposición</strong>: oponerte al tratamiento de tus datos en cualquier momento.</li>
              </ul>
              <p>
                Para acceso, rectificación u oposición, escribinos a{' '}
                <a href="mailto:hola@miga.uy" className="priv-link">hola@miga.uy</a>.
              </p>
            </div>
          </section>

          <section className="priv-section">
            <h2 className="priv-section__title">Eliminación de cuenta</h2>
            <div className="priv-section__body">
              <p>
                Podés eliminar tu cuenta desde <Link to="/perfil" className="priv-link">Perfil</Link>,
                en la sección «Eliminar mi cuenta», confirmando con tu contraseña.
                Se eliminan tu cuenta, planes y versiones, reglas propias, notas, comidas,
                hábitos, registros y comentarios enviados. La eliminación es inmediata y no se puede deshacer.
              </p>
            </div>
          </section>

          <section className="priv-section">
            <h2 className="priv-section__title">Cambios en esta política</h2>
            <div className="priv-section__body">
              <p>
                Si realizamos cambios relevantes, te lo comunicamos por email con al menos 14 días
                de anticipación. La fecha de actualización al inicio de esta página siempre refleja
                la versión vigente.
              </p>
            </div>
          </section>

          <section className="priv-section priv-section--last">
            <h2 className="priv-section__title">Contacto</h2>
            <div className="priv-section__body">
              <p>
                Cualquier consulta sobre privacidad o términos la podés enviar a{' '}
                <a href="mailto:hola@miga.uy" className="priv-link">hola@miga.uy</a>.
              </p>
            </div>
          </section>

        </div>
      </main>

      <footer className="priv-footer">
        <Brand size={18} />
        <div className="priv-footer__links">
          <Link to={returnTo} className="priv-nav-link">{returnLabel}</Link>
          <p>Hecho en Uruguay.</p>
        </div>
      </footer>

    </div>
  )
}
