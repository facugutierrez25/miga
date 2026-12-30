import { useId } from 'react'
import type { GroupStatusDto } from '../../api/records'

interface Props {
  questions: GroupStatusDto[]
  answerSaving: boolean
  handleAnswer: (foodGroupId: number, consumed: boolean) => Promise<void>
}

export function MealQuestions({ questions, answerSaving, handleAnswer }: Props) {
  const id = useId()
  return <>
    {questions.map(p => (
      <div key={p.foodGroupId} className="nota-pregunta pregunta" role="group" aria-labelledby={`${id}-${p.foodGroupId}`}>
        <span className="nota-pregunta__texto" id={`${id}-${p.foodGroupId}`}>
          ¿Comiste <strong>{p.name}</strong>?
        </span>
        <div className="nota-pregunta__acciones">
          <button disabled={answerSaving} className="nota-pregunta__si" aria-label={`Sí, comí ${p.name}`} onClick={() => handleAnswer(p.foodGroupId, true)}>Sí</button>
          <button disabled={answerSaving} className="nota-pregunta__no" aria-label={`No, no comí ${p.name}`} onClick={() => handleAnswer(p.foodGroupId, false)}>No</button>
        </div>
      </div>
    ))}
  </>
}
