-- Comentarios sobre Miga. Nunca se guardan automáticamente notas, planes ni datos del dispositivo.
CREATE TABLE feedback (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category VARCHAR(20) NOT NULL CHECK (category IN ('BUG', 'SUGGESTION')),
    message VARCHAR(2000) NOT NULL CHECK (length(btrim(message)) > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'REVIEWED', 'IMPLEMENTED', 'DISMISSED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_feedback_pending ON feedback(status, created_at, id);
CREATE INDEX idx_feedback_user_id ON feedback(user_id);

-- Bandeja interna de revisión. No expone el identificador de la cuenta.
CREATE VIEW feedback_inbox AS
SELECT id, category, message, status, created_at FROM feedback;
