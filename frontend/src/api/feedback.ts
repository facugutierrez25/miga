import { apiRequest } from './client'

export type FeedbackCategory = 'BUG' | 'SUGGESTION'

export function sendFeedback(token: string, category: FeedbackCategory, message: string): Promise<void> {
  return apiRequest('/api/v1/feedback', {
    method: 'POST', token, body: { category, message },
    errorMessage: 'No se pudo enviar el comentario. Intentá de nuevo.',
  })
}
