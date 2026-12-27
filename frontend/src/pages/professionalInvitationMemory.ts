// Únicamente memoria de esta pestaña. Se lee antes de restaurar sesión y se
// vacía al montar la pantalla; nunca localStorage, sessionStorage ni query.
let initialHash = ''

export function captureInitialProfessionalInvitation() {
  if (typeof window === 'undefined' || window.location.pathname !== '/invitacion-profesional') return
  initialHash = window.location.hash
  if (window.location.hash || window.location.search) {
    window.history.replaceState(window.history.state, '', window.location.pathname)
  }
}

export function initialProfessionalInvitationHash() { return initialHash }
export function clearInitialProfessionalInvitation() { initialHash = '' }
