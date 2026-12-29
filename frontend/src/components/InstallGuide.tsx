import './InstallGuide.css'

/** Shared, opt-in help: browser menus vary by version. No install prompt or tracking. */
export type InstallPlatform = 'ios' | 'android'

export default function InstallGuide({ compact = false, platform, showBrowserHint = true }: { compact?: boolean; platform?: InstallPlatform; showBrowserHint?: boolean }) {
  return <div className={`install-guide${compact ? ' install-guide--compact' : ''}`}>
    <div className="install-guide__platforms">
      {(!platform || platform === 'ios') && <div className="install-guide__platform">
        <h3>iPhone · Safari</h3>
        <ol>
          <li>Abrí <strong>miga.uy</strong> en Safari.</li>
          <li>Tocá <strong>Compartir</strong> (el cuadrado con una flecha hacia arriba). Si no lo ves, abrí el menú de página.</li>
          <li>Buscá <strong>Agregar a Inicio</strong> o «Agregar a pantalla de inicio». Si no aparece, buscala en «Editar acciones».</li>
          <li>Si aparece, activá <strong>Abrir como app web</strong>. Tocá <strong>Agregar</strong>.</li>
        </ol>
      </div>}
      {(!platform || platform === 'android') && <div className="install-guide__platform">
        <h3>Android · Chrome</h3>
        <ol>
          <li>Abrí <strong>miga.uy</strong> en Chrome.</li>
          <li>Tocá los tres puntos del menú.</li>
          <li>Elegí <strong>Instalar aplicación</strong>, «Agregar a pantalla de inicio» o «Instalar y crear acceso directo», según tu versión.</li>
          <li>Confirmá con <strong>Instalar</strong> o <strong>Crear acceso directo</strong>.</li>
        </ol>
      </div>}
    </div>
    {showBrowserHint && <p className="install-guide__hint">Si llegaste desde Instagram u otra app, abrí el enlace en Safari o Chrome. Después buscá el ícono de Miga en tu inicio.</p>}
  </div>
}
