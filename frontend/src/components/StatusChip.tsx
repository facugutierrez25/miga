import { mealStatus } from '../lib/mealStatus'
import './StatusChip.css'

export default function StatusChip({ status, planned = true }: { status: string; planned?: boolean }) {
  const { kind, label } = mealStatus({ status, noteText: null })
  return <span className={`status-chip status-chip--${status === 'FLEXIBLE' ? 'flexible' : kind}`}>{!planned && status === 'SIN_ANOTAR' ? 'Opcional' : label}</span>
}
