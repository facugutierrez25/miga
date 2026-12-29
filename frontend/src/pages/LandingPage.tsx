import { Link, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/authTypes'
import Brand from '../components/Brand'
import Miga from '../components/Miga'
import InstallGuide from '../components/InstallGuide'
import { useTitle } from '../hooks/useTitle'
import { LandingDemo, LandingHabits, StampGrid } from './landing/LandingExamples'
import './LandingPage.css'

export default function LandingPage() {
  useTitle('Miga | Seguí tu plan de alimentación')
  const { token } = useAuth()
  const location = useLocation()
  if (token) return <Navigate to="/hoy" replace />
  return <div className="land-page"><header className="land-container land-nav">
  <Brand />
  <div><Link className="land-login" to="/login">Iniciar sesión</Link><Link className="land-button land-button--primary land-button--small" to="/register">Crear cuenta</Link></div>
</header>

<main>
{location.state?.accountDeleted === true && <p role="status" className="land-container">Tu cuenta y todos tus datos fueron eliminados. Se cerró tu sesión.</p>}
  <div className="land-container land-hero">
    <div className="land-hero__text">
      <h1>Seguí tu plan sin complicarte<b>.</b></h1>
      <p className="land-lead">Organizá tus comidas, anotá lo que comiste como hablás y mirá cómo venís con tu plan. Porciones, hábitos y progreso, con o sin nutricionista.</p>
      <div className="land-hero__actions"><Link className="land-button land-button--primary" to="/register">Crear cuenta</Link><a className="land-button land-button--secondary" href="#profesionales">Soy nutricionista</a></div>
      <a className="land-install-link" href="#instalar">Cómo agregar Miga a tu inicio</a>
    </div>

    <LandingDemo />
  </div>

  <section className="land-container" aria-labelledby="landing-steps">
    <div className="land-heading"><h2 id="landing-steps">De tu plan a tu día, en tres pasos.</h2></div>
    <ol className="land-steps">
      <li className="land-step">
        <div className="land-step__visual">
          <p className="land-paper">Almuerzo<br />1 proteína · 1 cereal<br />1 grasa · 2 verduras</p>
          <span className="land-arrow">pasa a ser</span>
          <p className="land-portions"><span><i className="land-dot land-dot--protein" aria-hidden="true"></i>1 Proteínas</span><span><i className="land-dot land-dot--grain" aria-hidden="true"></i>1 Cereales</span><span><i className="land-dot land-dot--fat" aria-hidden="true"></i>1 Grasas</span><span><i className="land-dot land-dot--vegetable" aria-hidden="true"></i>2 Verduras</span></p>
        </div>
        <h3>Cargás tu plan</h3>
        <p>Importá un PDF con texto seleccionable o pegá el texto de tu plan; revisalo antes de guardarlo. También podés cargar tus comidas y porciones paso a paso.</p>
      </li>
      <li className="land-step">
        <div className="land-step__visual">
          <div className="land-input">tarta de zapallitos y ensalada<i></i></div>
          <span className="land-muted land-small">o lo dictás, o tocás lo de siempre</span>
        </div>
        <h3>Anotás como hablás</h3>
        <p>Escribí o dictá lo que comiste. Revisá y corregí cómo Miga lo entendió. Lo de siempre queda a un toque.</p>
      </li>
      <li className="land-step">
        <div className="land-step__visual">
          <ul className="land-states">
            <li><Miga aspect="full" />Como el plan</li>
            <li><Miga aspect="half" />Faltó 1 porción de Verduras</li>
            <li><Miga aspect="flexible" />Comida flexible</li>
          </ul>
        </div>
        <h3>Ves cómo vas</h3>
        <p>Cada comida es una miga: llena si salió como el plan, a medias si faltó o sobró algo. Y siempre te dice qué.</p>
      </li>
    </ol>
  </section>

  <section className="land-container land-week" aria-labelledby="landing-week">
    <div className="land-week__text">
      <h2 id="landing-week">Tu semana entra en una tarjeta.</h2>
      <p className="land-lead">Una fila por comida y una columna por día. De un vistazo ves qué días salieron como el plan y en qué comida se te complica.</p>
      <div className="land-export">
        <h3>Tu semana, lista para la consulta.</h3>
        <p>Descargá tu semana en Excel o PDF para compartirla vos. Si te vinculás con un profesional en Miga, elegís qué información puede consultar.</p>
      </div>
    </div>
    <div>
      <p className="land-summary" ><strong className="land-number">19<small> de 28</small></strong><span className="land-muted land-small">comidas como el plan esta semana</span></p>
      <div className="land-card land-stamps" role="img" aria-label="Tarjeta de la semana: una miga por comida y por día. 19 de 28 comidas salieron como el plan."><StampGrid /></div>
      <ul className="land-legend" aria-hidden="true"><li><Miga aspect="full" />Como el plan</li><li><Miga aspect="half" />Faltó o sobró algo</li><li><Miga aspect="flexible" />Flexible</li><li><Miga aspect="empty" />Sin anotar</li></ul>
    </div>
  </section>

  <section className="land-container land-habits" aria-labelledby="landing-habits">
    <LandingHabits />
    <div className="land-habits__text">
      <h2 id="landing-habits">Tus hábitos también se anotan.</h2>
      <p className="land-lead">Elegí qué hábitos querés seguir, configurá sus metas y anotalos con un toque. Probá estos dos ejemplos tocando las migas.</p>
    </div>
  </section>

  <section className="land-container land-install" id="instalar" aria-labelledby="landing-install">
    <div className="land-heading">
      <h2 id="landing-install">Miga en tu pantalla de inicio.</h2>
      <p className="land-lead">Agregala a tu celular y entrá desde su ícono, sin buscar la página cada vez. No necesitás descargarla de una tienda.</p>
    </div>
    <InstallGuide />
  </section>

  <section className="land-container land-professional" id="profesionales" aria-labelledby="landing-professional">
    <div className="land-professional__text">
      <p className="land-beta">Miga Profesional · Beta por invitación</p>
      <h2 id="landing-professional">Acompañá a tus pacientes entre consultas.</h2>
      <p className="land-lead">Un espacio para nutricionistas que quieren entender cómo sus pacientes llevan el plan en el día a día.</p>
      <ul className="land-professional__features">
        <li><strong>Plan vigente.</strong> Consultá las comidas y porciones que la persona comparte.</li>
        <li><strong>Registros y resumen.</strong> Revisá las anotaciones y la evolución de las porciones antes de la consulta.</li>
        <li><strong>Propuestas de cambios.</strong> Enviá ajustes del plan para que la persona los revise y acepte.</li>
      </ul>
      <p className="land-muted land-small">El acceso profesional requiere una invitación y verificar tu acreditación. Cada persona elige qué compartir.</p>
      <a className="land-button land-button--secondary" href="mailto:hola@miga.uy?subject=Miga%20Profesional%20Beta">Consultá por la beta</a>
    </div>
    <div className="land-card land-professional__preview" aria-label="Ejemplo de resumen en Miga Profesional">
      <div className="land-professional__patient">
        <span className="land-professional__avatar" aria-hidden="true">S</span>
        <div><h3>Sofía Martínez</h3><p className="land-muted land-small">Información compartida</p></div>
      </div>
      <div className="land-professional__tabs" aria-label="Secciones del ejemplo"><span>Plan vigente</span><strong>Resumen</strong><span>Anotaciones</span></div>
      <h3>Registros del período</h3>
      <ul className="land-professional__days" aria-label="Porciones registradas y meta">
        {[['Lun', 11], ['Mar', 13], ['Mié', 9]].map(([day, count]) => <li key={day}>
          <strong>{day}</strong><progress max={13} value={Number(count)} aria-label={count + ' registradas de una meta de 13'} /><span className="land-number">{count} de 13</span>
        </li>)}
      </ul>
      <p className="land-muted land-small">Vista de ejemplo con datos ficticios.</p>
    </div>
  </section>

  <section className="land-limits" aria-labelledby="landing-limits">
    <div className="land-container">
      <h2 id="landing-limits">Lo que Miga no hace<span className="land-period">.</span></h2>
      <ul>
        <li><strong>No prescribe dietas.</strong><span>Miga te ayuda a organizar y seguir el plan que cargaste. No reemplaza la orientación de un profesional.</span></li>
        <li><strong>No cuenta calorías.</strong><span>Trabaja con porciones e intercambios, como los planes de acá.</span></li>
        <li><strong>No te reta.</strong><span>Te muestra el dato, «Faltó 1 porción de verduras», y cómo lo entendió.</span></li>
        <li><strong>Vos decidís qué compartís.</strong><span>Un profesional solo puede consultar la información que autorizaste. Podés revocar ese acceso y borrar tu cuenta.</span><Link to="/privacidad">Conocé nuestra política de privacidad</Link></li>
      </ul>
    </div>
  </section>

  <section className="land-container" aria-labelledby="landing-origin">
    <figure className="land-origin">
      <h2 id="landing-origin" className="land-small land-muted" >Por qué existe</h2>
      <blockquote>Mi nutricionista me pedía anotar cada comida en una planilla. Anotar era fácil. Saber cómo venía con el plan, no. Miga es esa planilla, un paso más allá.</blockquote>
      <figcaption>Facu, que hace Miga en Uruguay.</figcaption>
    </figure>
  </section>

  <div className="land-container land-closing">
    <h2>Empezá a organizar tus comidas<span className="land-period">.</span></h2>
    <p className="land-lead">Cargá tu plan y empezá a anotar a tu ritmo.</p>
    <Link className="land-button land-button--primary" to="/register">Crear cuenta</Link>
  </div>
</main>

<footer><div className="land-container"><Brand /><span><Link to="/privacidad">Privacidad y términos</Link> · Hecho en Uruguay.</span></div></footer>

</div>
}
