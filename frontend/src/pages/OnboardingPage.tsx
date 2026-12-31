import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Brand from '../components/Brand'
import { useTitle } from '../hooks/useTitle'
import { useAuth } from '../auth/authTypes'
import { updateMe } from '../api/users'
import './OnboardingPage.css'
import './RegisterPage.css'

const TOTAL_STEPS = 3

const SUGGESTED_NAMES = [
  'Desayuno', 'Almuerzo', 'Merienda', 'Cena', 'Colación', 'Cena tardía', 'Media mañana',
]

interface MealDraft {
  name: string
  time: string
}

function ProgressBar({ step }: { step: number }) {
  return (
    <div className="ob-progress">
      <div className="ob-progress__bar">
        <div className="ob-progress__fill" style={{ width: `${(step / TOTAL_STEPS) * 100}%` }} />
      </div>
      <span className="ob-progress__label">{step} de {TOTAL_STEPS}</span>
    </div>
  )
}

function Step0({
  onNext, firstName, setFirstName, lastName, setLastName, birthDate, setBirthDate, loading, error,
}: {
  onNext: (e: React.FormEvent) => void
  firstName: string; setFirstName: (v: string) => void
  lastName: string; setLastName: (v: string) => void
  birthDate: string; setBirthDate: (v: string) => void
  loading: boolean; error: string | null
}) {
  return (
    <form className="ob-step" onSubmit={onNext} noValidate aria-busy={loading}>
      <div className="ob-step__content">
        <h1 className="ob-step__title" tabIndex={-1}>¿Cómo te llamás?</h1>
        <p className="ob-step__example">
          Usamos tu nombre para personalizar la app.
        </p>
        <div className="register-field">
          <label htmlFor="ob-first-name">Nombre <span aria-hidden="true">*</span></label>
          <input
            id="ob-first-name"
            type="text"
            value={firstName}
            onChange={e => setFirstName(e.target.value)}
            autoComplete="given-name"
            disabled={loading}
            required
          />
        </div>
        <div className="register-field">
          <label htmlFor="ob-last-name">Apellido</label>
          <input
            id="ob-last-name"
            type="text"
            value={lastName}
            onChange={e => setLastName(e.target.value)}
            autoComplete="family-name"
            disabled={loading}
          />
        </div>
        <div className="register-field">
          <label htmlFor="ob-birth-date">Fecha de nacimiento</label>
          <input
            id="ob-birth-date"
            type="date"
            value={birthDate}
            onChange={e => setBirthDate(e.target.value)}
            autoComplete="bday"
            disabled={loading}
          />
        </div>
        {error && <p className="register-error" role="alert">{error}</p>}
      </div>
      <div className="ob-step__actions">
        <button type="submit" className="btn-primary ob-btn" disabled={!firstName.trim() || loading}>
          {loading ? 'Guardando…' : 'Continuar'}
        </button>
      </div>
    </form>
  )
}

function Step1({ onNext, onSkip, onImport }: { onNext: () => void; onSkip: () => void; onImport: () => void }) {
  return (
    <div className="ob-step">
      <div className="ob-step__content">
        <h1 className="ob-step__title" tabIndex={-1}>Vamos a cargar tu plan juntos</h1>
        <p className="ob-step__example">
          Si tenés un plan, tenelo a mano.
        </p>
      </div>
      <div className="ob-step__actions">
        <button className="btn-primary ob-btn" onClick={onNext}>Empezar</button>
        <button className="btn-secondary ob-btn" onClick={onImport}>Importar plan desde PDF o texto</button>
        <button className="btn-skip" onClick={onSkip}>Cargar yo solo</button>
      </div>
    </div>
  )
}

function Step2({
  count, onChange, onNext, onBack,
}: { count: number; onChange: (n: number) => void; onNext: () => void; onBack: () => void }) {
  return (
    <div className="ob-step">
      <ProgressBar step={1} />
      <div className="ob-step__content">
        <h1 className="ob-step__title" tabIndex={-1}>¿Cuántas comidas tiene tu plan?</h1>
        <p className="ob-step__example">
          Incluí las colaciones. Si son más de 7, agregá el resto en Mi plan.
        </p>
        <div className="ob-stepper">
          <button
            className="ob-stepper__btn"
            onClick={() => onChange(Math.max(1, count - 1))}
            disabled={count <= 1}
            aria-label="Menos comidas"
          >−</button>
          <output className="ob-stepper__value" aria-label="Cantidad de comidas" aria-live="polite">{count}</output>
          <button
            className="ob-stepper__btn"
            onClick={() => onChange(Math.min(7, count + 1))}
            disabled={count >= 7}
            aria-label="Más comidas"
          >+</button>
        </div>
      </div>
      <div className="ob-step__actions">
        <button className="btn-primary ob-btn" onClick={onNext}>Siguiente</button>
        <button className="btn-secondary ob-btn" onClick={onBack}>Atrás</button>
      </div>
    </div>
  )
}

function Step3({
  meals, onChange, onNext, onBack,
}: {
  meals: MealDraft[]
  onChange: (i: number, field: keyof MealDraft, value: string) => void
  onNext: () => void
  onBack: () => void
}) {
  const allNamed = meals.every(m => m.name.trim().length > 0)
  return (
    <div className="ob-step">
      <ProgressBar step={2} />
      <div className="ob-step__content">
        <h1 className="ob-step__title" tabIndex={-1}>¿Cómo se llaman tus comidas?</h1>
        <p className="ob-step__example">
          Poneles nombres que reconozcas. La hora es opcional.
        </p>
        <div className="ob-meals">
          {meals.map((m, i) => (
            <div key={i} className="ob-meal-row">
              <input
                className="ob-meal-row__name"
                type="text"
                value={m.name}
                placeholder={SUGGESTED_NAMES[i] ?? `Comida ${i + 1}`}
                maxLength={100}
                onChange={e => onChange(i, 'name', e.target.value)}
                aria-label={`Nombre de la comida ${i + 1}`}
              />
              <input
                className="ob-meal-row__time"
                type="time"
                value={m.time}
                onChange={e => onChange(i, 'time', e.target.value)}
                aria-label={`Hora de la comida ${i + 1}`}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="ob-step__actions">
        <button className="btn-primary ob-btn" onClick={onNext} disabled={!allNamed}>Siguiente</button>
        <button className="btn-secondary ob-btn" onClick={onBack}>Atrás</button>
      </div>
    </div>
  )
}

function Step4({ meals, onNext, onBack }: { meals: MealDraft[]; onNext: () => void; onBack: () => void }) {
  return (
    <div className="ob-step">
      <ProgressBar step={3} />
      <div className="ob-step__content">
        <h1 className="ob-step__title" tabIndex={-1}>Ahora cargá las porciones</h1>
        <p className="ob-step__example">
          Tocá cada comida y cargá sus porciones tal como figuran en tu plan.
          <br /><br />
          Ejemplo: 2 porciones de proteínas en el almuerzo → 2 en Proteínas. Si tenés equivalencias de tu nutricionista, usalas.
        </p>
        <ul className="ob-meal-preview">
          {meals.map((m, i) => (
            <li key={i} className="ob-meal-preview__item">
              <span className="ob-meal-preview__dot" />
              <span className="ob-meal-preview__name">{m.name || SUGGESTED_NAMES[i]}</span>
              {m.time && <span className="ob-meal-preview__time">{m.time}</span>}
            </li>
          ))}
        </ul>
      </div>
      <div className="ob-step__actions">
        <button className="btn-primary ob-btn" onClick={onNext}>Cargar porciones</button>
        <button className="btn-secondary ob-btn" onClick={onBack}>Atrás</button>
      </div>
    </div>
  )
}

export default function OnboardingPage() {
  useTitle('Cargar mi plan | Miga')
  const navigate = useNavigate()
  const auth = useAuth()
  const [step, setStep] = useState(auth.firstName ? 1 : 0)
  const pageRef = useRef<HTMLDivElement>(null)
  const [mealCount, setMealCount] = useState(4)
  const [meals, setMeals] = useState<MealDraft[]>(() =>
    Array.from({ length: 4 }, (_, i) => ({ name: SUGGESTED_NAMES[i] ?? '', time: '' }))
  )
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const profilePending = useRef(false)
  const [profileError, setProfileError] = useState<string | null>(null)

  useEffect(() => {
    pageRef.current?.querySelector<HTMLElement>('h1')?.focus()
  }, [step])

  function handleCountChange(n: number) {
    setMealCount(n)
    setMeals(prev => {
      // Si vuelve a aumentar la cantidad, recuperar los nombres y horarios que ya escribió.
      const next = Array.from({ length: Math.max(n, prev.length) }, (_, i) => ({
        name: prev[i]?.name ?? SUGGESTED_NAMES[i] ?? '',
        time: prev[i]?.time ?? '',
      }))
      return next
    })
  }

  function handleMealChange(i: number, field: keyof MealDraft, value: string) {
    setMeals(prev => prev.map((m, idx) => idx === i ? { ...m, [field]: value } : m))
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault()
    if (profilePending.current || !firstName.trim() || !auth.token) return
    profilePending.current = true
    setSavingProfile(true)
    setProfileError(null)
    try {
      await updateMe(auth.token, {
        firstName: firstName.trim(),
        lastName: lastName.trim() || undefined,
        birthDate: birthDate || undefined,
      })
      auth.setFirstName(firstName.trim())
      setStep(1)
    } catch {
      setProfileError('No se pudo guardar. Intentá de nuevo.')
    } finally {
      profilePending.current = false
      setSavingProfile(false)
    }
  }

  function goToMyPlan() {
    navigate('/mi-plan', {
      state: {
        meals: meals.slice(0, mealCount).map((m, i) => ({
          name: m.name.trim() || SUGGESTED_NAMES[i] || `Comida ${i + 1}`,
          suggestedTime: m.time || null,
        })),
      },
    })
  }

  return (
    <div className="ob-page" ref={pageRef}>
      <div className="ob-header">
        <Brand size={22} />
      </div>
      <div className="ob-body">
        {step === 0 && (
          <Step0
            onNext={handleSaveProfile}
            firstName={firstName} setFirstName={setFirstName}
            lastName={lastName} setLastName={setLastName}
            birthDate={birthDate} setBirthDate={setBirthDate}
            loading={savingProfile} error={profileError}
          />
        )}
        {step === 1 && (
          <Step1
            onNext={() => setStep(2)}
            onSkip={() => navigate('/mi-plan')}
            onImport={() => navigate('/mi-plan', { state: { importPlan: true } })}
          />
        )}
        {step === 2 && (
          <Step2
            count={mealCount}
            onChange={handleCountChange}
            onNext={() => setStep(3)}
            onBack={() => setStep(1)}
          />
        )}
        {step === 3 && (
          <Step3
            meals={meals.slice(0, mealCount)}
            onChange={handleMealChange}
            onNext={() => setStep(4)}
            onBack={() => setStep(2)}
          />
        )}
        {step === 4 && (
          <Step4
            meals={meals.slice(0, mealCount)}
            onNext={goToMyPlan}
            onBack={() => setStep(3)}
          />
        )}
      </div>
    </div>
  )
}
