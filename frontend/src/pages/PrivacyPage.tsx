import { Link } from 'react-router-dom'
import Brand from '../components/Brand'
import { useTitle } from '../hooks/useTitle'
import './PrivacyPage.css'

export default function PrivacyPage() {
  useTitle('Privacidad | Miga')
  return (
    <div className="priv-page">

      <header className="land-nav">
        <Brand size={22} />
        <nav className="land-nav__links">
          <Link to="/login" className="land-nav__login">Iniciar sesión</Link>
          <Link to="/register" className="land-btn land-btn--primary land-btn--sm">Crear cuenta</Link>
        </nav>
      </header>

      <main className="priv-main">
        <div className="priv-inner">

          <div className="priv-hero">
            <p className="priv-hero__updated">Actualizado: diciembre 2026</p>
            <h1 className="priv-hero__title">Privacidad y términos</h1>
            <p className="priv-hero__sub">
              Miga es un proyecto personal para ayudarte a seguir tu plan. Acá te contamos
              qué información guardamos, para qué la usamos y cómo podés gestionarla.
            </p>
          </div>

          <section className="priv-section">
            <h2 className="priv-section__title">Qué datos guardamos</h2>
            <div className="priv-section__body">
              <p>Guardamos información para que puedas usar tu cuenta y hacer el seguimiento de tu plan:</p>
              <ul className="priv-list">
                <li><strong>Email</strong>: para identificarte y que puedas iniciar sesión.</li>
                <li><strong>Contraseña</strong>: almacenada con hash bcrypt, no como texto legible.</li>
                <li><strong>Comentarios sobre Miga</strong>: los problemas y sugerencias que elegís enviar para mejorar la app. No incluyas datos personales ni información de salud.</li>
                <li><strong>Perfil</strong>: tu nombre, apellido y fecha de nacimiento cuando los ingresás.</li>
                <li><strong>Tu plan nutricional</strong>: las comidas, porciones, equivalencias y reglas que vos cargás, incluidas sus versiones.</li>
                <li><strong>Seguimiento</strong>: las comidas, notas, hábitos y registros que ingresás para comparar tu día con el plan.</li>
                <li><strong>Sesiones</strong>: datos necesarios para mantener tu acceso a la cuenta.</li>
              </ul>
              <p>No te pedimos un historial médico, datos biométricos, información de pago ni tu ubicación. Lo que anotás sobre tu alimentación puede ser información personal sensible.</p>
            </div>
          </section>

          <section className="priv-section">
            <h2 className="priv-section__title">Cómo protegemos tu información</h2>
            <div className="priv-section__body">
              <ul className="priv-list">
                <li>Todas las comunicaciones entre tu dispositivo y nuestros servidores usan <strong>HTTPS</strong> (cifrado en tránsito).</li>
                <li>El acceso a tu cuenta y a tus registros requiere autenticación.</li>
                <li>Las contraseñas se protegen mediante <strong>bcrypt</strong>; no podemos leer tu contraseña original.</li>
                <li>No vendemos tu información ni la usamos para publicidad personalizada.</li>
              </ul>
            </div>
          </section>

          <section className="priv-section">
            <h2 className="priv-section__title">Cómo se comparte tu información</h2>
            <div className="priv-section__body">
              <p>
                Miga usa servicios de alojamiento, almacenamiento y envío de emails para funcionar.
                Estos servicios procesan la información necesaria para prestar su servicio.
              </p>
              <p>
                Podés exportar tu resumen semanal y elegir con quién compartirlo.
                Tu nutricionista no recibe tus registros automáticamente. Una vez que compartís
                un archivo, quien lo recibe puede conservar una copia.
              </p>
            </div>
          </section>

          <section className="priv-section">
            <h2 className="priv-section__title">Deslinde de responsabilidad</h2>
            <div className="priv-section__body">
              <p>
                Miga es una <strong>herramienta de apoyo</strong>, no un servicio médico ni nutricional.
                Miga propone interpretaciones de lo que registrás para compararlo con tu plan.
                Podés revisarlas y corregirlas. No prescribe ni valida indicaciones nutricionales.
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
                hábitos, registros y comentarios enviados. La eliminación de la cuenta no se puede deshacer.
                No borra archivos que hayas descargado o compartido fuera de Miga.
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

          <section id="contacto" className="priv-section priv-section--last">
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

      <footer className="land-footer">
        <Brand size={18} />
        <div className="land-footer__right">
          <Link to="/" className="land-footer__priv">Inicio</Link>
          <p className="land-footer__copy">Hecho en Uruguay.</p>
        </div>
      </footer>

    </div>
  )
}
