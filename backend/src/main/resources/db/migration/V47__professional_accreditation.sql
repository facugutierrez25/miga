-- Aditiva; no crea administradores, no modifica roles ni perfiles existentes.
CREATE TABLE professional_accreditations (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    legal_name VARCHAR(160) NOT NULL CHECK (length(trim(legal_name)) >= 3),
    registration_number VARCHAR(32) NOT NULL CHECK (registration_number ~ '^[A-Z0-9]+$'),
    status VARCHAR(12) NOT NULL CHECK (status IN ('PENDING','APPROVED','DENIED','SUSPENDED')),
    revision BIGINT NOT NULL CHECK (revision > 0),
    submitted_at TIMESTAMPTZ NOT NULL,
    reviewed_at TIMESTAMPTZ,
    CHECK ((status = 'PENDING') = (reviewed_at IS NULL))
);
-- Varias solicitudes no comprobadas no reservan un número de registro público.
-- Una acreditación verificada/suspendida sí: no permitir otra cuenta automáticamente.
CREATE UNIQUE INDEX ux_professional_accredited_registration
    ON professional_accreditations(registration_number) WHERE status IN ('APPROVED','SUSPENDED');

CREATE TABLE professional_accreditation_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subject_id BIGINT NOT NULL REFERENCES professional_accreditations(user_id) ON DELETE CASCADE,
    actor_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    revision BIGINT NOT NULL CHECK (revision > 0),
    action VARCHAR(12) NOT NULL CHECK (action IN ('REQUEST','APPROVE','DENY','SUSPEND')),
    occurred_at TIMESTAMPTZ NOT NULL,
    reason VARCHAR(24) CHECK (reason IN ('MSP_NOT_CONFIRMED','IDENTITY_NOT_CONFIRMED','ACCOUNT_CONFLICT','ACCESS_REVIEW')),
    msp_checked BOOLEAN NOT NULL DEFAULT FALSE,
    holder_checked BOOLEAN NOT NULL DEFAULT FALSE,
    CHECK (action <> 'APPROVE' OR (msp_checked AND holder_checked AND reason IS NULL)),
    CHECK (action NOT IN ('DENY','SUSPEND') OR reason IS NOT NULL),
    UNIQUE (subject_id, revision)
);
