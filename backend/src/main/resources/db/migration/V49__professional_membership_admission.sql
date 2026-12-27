-- Aditiva; no concede capacidades ni modifica roles existentes.
CREATE TABLE professional_admin_capabilities (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE professional_beta_invitations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    issuer_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    recipient_digest CHAR(64) NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    status VARCHAR(12) NOT NULL CHECK (status IN ('OPEN','CLAIMED','ACTIVATED','REVOKED','DENIED','EXPIRED')),
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL CHECK (expires_at > created_at),
    claimant_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
    claimed_at TIMESTAMPTZ,
    closed_at TIMESTAMPTZ,
    CHECK ((status IN ('OPEN','CLAIMED')) = (closed_at IS NULL)),
    CHECK ((claimant_id IS NULL) = (claimed_at IS NULL)),
    CHECK (status NOT IN ('CLAIMED','ACTIVATED','DENIED') OR claimant_id IS NOT NULL)
);
CREATE UNIQUE INDEX ux_professional_beta_claim ON professional_beta_invitations(claimant_id)
    WHERE status IN ('CLAIMED','ACTIVATED');
CREATE INDEX ix_professional_beta_recipient ON professional_beta_invitations(recipient_digest,created_at);
CREATE INDEX ix_professional_beta_expiry ON professional_beta_invitations(expires_at);

-- Ampliación aditiva de estados para retiro voluntario; conservar versión
-- evita que una revisión vieja apruebe una solicitud posterior.
ALTER TABLE professional_accreditations DROP CONSTRAINT professional_accreditations_status_check,
    ADD CHECK (status IN ('PENDING','APPROVED','DENIED','SUSPENDED','CANCELLED'));
ALTER TABLE professional_accreditation_events DROP CONSTRAINT professional_accreditation_events_action_check,
    ADD CHECK (action IN ('REQUEST','APPROVE','DENY','SUSPEND','CANCEL'));

-- Los otorgamientos V46 existentes siguen intactos. El catálogo representa los
-- niveles (Premium no disponible), independientemente de permisos o cobros.
CREATE TABLE miga_membership_catalog (
    code VARCHAR(24) PRIMARY KEY CHECK (code IN ('FREE','PRO_BETA','PRO_TRIAL','PRO_PREMIUM')),
    available BOOLEAN NOT NULL
);
INSERT INTO miga_membership_catalog VALUES
    ('FREE',TRUE),('PRO_BETA',TRUE),('PRO_TRIAL',FALSE),('PRO_PREMIUM',FALSE);
-- Sólo las altas futuras normales usarán este parámetro. La beta invitada
-- ignora el plazo y la concesión se hace al acreditar, nunca al reclamar el link.
UPDATE professional_trial_policy SET duration_months=3 WHERE singleton AND duration_months IS NULL;
CREATE OR REPLACE FUNCTION grant_professional_trial() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
    months SMALLINT;
BEGIN
    IF NEW.status <> 'VERIFIED' OR EXISTS (
        SELECT 1 FROM professional_trials WHERE professional_id = NEW.user_id
    ) THEN RETURN NEW; END IF;
    IF EXISTS (SELECT 1 FROM professional_beta_invitations
        WHERE claimant_id=NEW.user_id AND status='ACTIVATED') THEN
        months := NULL;
    ELSE
        SELECT duration_months INTO STRICT months FROM professional_trial_policy WHERE singleton FOR SHARE;
    END IF;
    INSERT INTO professional_trials(professional_id, grant_kind, started_at, ends_at)
    VALUES (NEW.user_id, CASE WHEN months IS NULL THEN 'BETA_INDEFINITE' ELSE 'FIXED_TRIAL' END,
        NEW.verified_at, CASE WHEN months IS NULL THEN NULL ELSE
            ((NEW.verified_at AT TIME ZONE 'America/Montevideo') + make_interval(months => months))
                AT TIME ZONE 'America/Montevideo' END)
    ON CONFLICT (professional_id) DO NOTHING;
    RETURN NEW;
END;
$$;
-- Una pérdida de titularidad invalida el claim pendiente definitivamente.
CREATE FUNCTION invalidate_professional_beta_claim() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NOT NEW.email_verified OR NEW.email IS DISTINCT FROM OLD.email OR NEW.role <> 'PATIENT' THEN
        DELETE FROM professional_admin_capabilities WHERE user_id=NEW.id;
    END IF;
    IF NOT NEW.email_verified OR NEW.email IS DISTINCT FROM OLD.email OR NEW.role IS DISTINCT FROM OLD.role THEN
        UPDATE professional_beta_invitations SET status='REVOKED',closed_at=now()
        WHERE claimant_id=NEW.id AND status='CLAIMED';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER professional_beta_identity_changed AFTER UPDATE OF email_verified,email,role ON users
    FOR EACH ROW EXECUTE FUNCTION invalidate_professional_beta_claim();
