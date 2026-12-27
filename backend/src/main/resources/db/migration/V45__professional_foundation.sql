-- Base aditiva de Miga Profesional. No asigna roles ni habilita acceso.
CREATE TABLE professional_profiles (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(12) NOT NULL CHECK (status IN ('PENDING', 'VERIFIED', 'SUSPENDED')),
    verified_at TIMESTAMPTZ,
    CHECK (status <> 'VERIFIED' OR verified_at IS NOT NULL)
);

CREATE TABLE professional_invitations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    professional_id BIGINT NOT NULL REFERENCES professional_profiles(user_id) ON DELETE CASCADE,
    recipient_digest VARCHAR(64),
    recipient_rate_digest VARCHAR(64),
    recipient_user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
    nonce VARCHAR(43),
    token_hash VARCHAR(64) UNIQUE,
    status VARCHAR(12) NOT NULL CHECK (status IN ('PENDING','ACCEPTED','DECLINED','CANCELLED','EXPIRED')),
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    CHECK (expires_at > created_at),
    CHECK (status <> 'PENDING' OR (recipient_digest IS NOT NULL AND recipient_rate_digest IS NOT NULL AND nonce IS NOT NULL AND token_hash IS NOT NULL)),
    UNIQUE (id, professional_id)
);
CREATE UNIQUE INDEX ux_professional_invitation_pending
    ON professional_invitations(professional_id, recipient_digest) WHERE status = 'PENDING';
CREATE INDEX ix_professional_invitation_created ON professional_invitations(professional_id, created_at);
CREATE INDEX ix_professional_invitation_recipient ON professional_invitations(recipient_digest, created_at);
CREATE INDEX ix_professional_invitation_global_rate ON professional_invitations(recipient_rate_digest, created_at);
CREATE INDEX ix_professional_invitation_recipient_user ON professional_invitations(recipient_user_id);
-- El mismo bearer nunca genera más de un trabajo; transacción conjunta con la invitación.
CREATE UNIQUE INDEX ux_professional_invite_outbox ON email_outbox(token_id)
    WHERE job_type = 'PROFESSIONAL_INVITE';

CREATE TABLE professional_consents (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    invitation_id BIGINT NOT NULL UNIQUE,
    professional_id BIGINT NOT NULL REFERENCES professional_profiles(user_id) ON DELETE CASCADE,
    patient_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    consent_version VARCHAR(32) NOT NULL,
    can_propose_plan BOOLEAN NOT NULL,
    can_share_summary BOOLEAN NOT NULL,
    can_view_plan BOOLEAN NOT NULL,
    can_view_meal_records BOOLEAN NOT NULL,
    accepted_at TIMESTAMPTZ NOT NULL,
    summary_from DATE NOT NULL,
    revoked_at TIMESTAMPTZ,
    CHECK (professional_id <> patient_id),
    CHECK (revoked_at IS NULL OR revoked_at >= accepted_at),
    FOREIGN KEY (invitation_id, professional_id)
        REFERENCES professional_invitations(id, professional_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX ux_professional_consent_active
    ON professional_consents(professional_id, patient_id) WHERE revoked_at IS NULL;
CREATE INDEX ix_professional_consent_patient ON professional_consents(patient_id);
