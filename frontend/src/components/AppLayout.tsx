import React, { lazy, Suspense, useState } from 'react'
import { Link, Outlet, useMatch } from 'react-router-dom'
import Brand from './Brand'
import { LoadingSkeleton } from './Skeleton'
import { useAuth } from '../auth/authTypes'
import type { DraftStore } from '../pages/today/MealNoteSection'
import './AppLayout.css'

const ActivityTracker = import.meta.env.VITE_ACTIVITY_METRICS_ENABLED === 'true' ? lazy(() => import('./AppActivityTracker')) : null

function IcToday() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
    </svg>
  )
}

function IcWeek() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M16 2v4M8 2v4M3 10h18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
    </svg>
  )
}

function IcPlan() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="9" y="3" width="6" height="4" rx="1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M9 12h6M9 16h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
    </svg>
  )
}

function IcProfile() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.8"/>
      <path d="M4 20c0-4 3.58-7 8-7s8 3 8 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
    </svg>
  )
}

function IcMenu() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M2.5 4.5h13M2.5 9h13M2.5 13.5h13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
    </svg>
  )
}

const NAV_ITEMS = [
  { to: '/hoy',     label: 'Hoy',     Icon: IcToday     },
  { to: '/semana',  label: 'Semana',  Icon: IcWeek  },
  { to: '/mi-plan', label: 'Mi plan', Icon: IcPlan    },
  { to: '/perfil',  label: 'Perfil',  Icon: IcProfile  },
]

function NavItem({ to, label, Icon }: { to: string; label: string; Icon: () => React.ReactElement }) {
  const match = useMatch({ path: to, end: false })
  const active = !!match
  return (
    <Link
      to={to}
      className={`nav-item${active ? ' nav-item--active' : ''}`}
      aria-current={active ? 'page' : undefined}
      title={label}
    >
      <Icon />
      <span className="nav-item__label">{label}</span>
    </Link>
  )
}

export default function AppLayout() {
  const { token, email } = useAuth()
  // La sesión nueva jamás reutiliza borradores del layout anterior.
  return <SessionLayout key={JSON.stringify([email, token])} />
}

function SessionLayout() {
  // Sólo memoria del layout autenticado: sobrevive a navegar, no a salir ni recargar.
  const [mealDrafts] = useState<DraftStore>(() => new Map())
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('nav-collapsed') === 'true'
  )

  function toggleNav() {
    const next = !collapsed
    setCollapsed(next)
    localStorage.setItem('nav-collapsed', String(next))
  }

  return (
    <div className={`app-layout${collapsed ? ' app-layout--collapsed' : ''}`}>
      {ActivityTracker && <Suspense fallback={null}><ActivityTracker/></Suspense>}
      <div className="app-body">

        <nav className="app-nav" aria-label="Navegación principal">
          {/* Logo y botón para contraer: solo en escritorio */}
          <div className="app-nav__brand">
            <Brand size={20} />
            <button
              className="app-nav__toggle"
              onClick={toggleNav}
              aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'}
            >
              <IcMenu />
            </button>
          </div>

          <div className="app-nav__items">
            {NAV_ITEMS.map(item => (
              <NavItem key={item.to} {...item} />
            ))}
          </div>
        </nav>

        <main className="app-layout__main" tabIndex={-1}>
          <Suspense fallback={<LoadingSkeleton label="Cargando…" />}><Outlet context={mealDrafts} /></Suspense>
        </main>

      </div>
    </div>
  )
}
