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
    recipient_digest VARCHAR(64) NOT NULL,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    status VARCHAR(12) NOT NULL CHECK (status IN ('PENDING','ACCEPTED','DECLINED','CANCELLED','EXPIRED')),
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    CHECK (expires_at > created_at),
    UNIQUE (id, professional_id)
);
CREATE UNIQUE INDEX ux_professional_invitation_pending
    ON professional_invitations(professional_id, recipient_digest) WHERE status = 'PENDING';
CREATE INDEX ix_professional_invitation_created ON professional_invitations(professional_id, created_at);
CREATE INDEX ix_professional_invitation_recipient ON professional_invitations(recipient_digest, created_at);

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
