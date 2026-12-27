-- Propuestas privadas, inmutables y separadas del plan vigente.
CREATE TABLE professional_plan_proposals (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    consent_id BIGINT NOT NULL REFERENCES professional_consents(id) ON DELETE CASCADE,
    base_plan_id BIGINT,
    base_plan_version BIGINT,
    status VARCHAR(12) NOT NULL CHECK (status IN ('PENDING','ACCEPTED','REJECTED','EXPIRED','CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    decided_at TIMESTAMPTZ,
    CHECK ((base_plan_id IS NULL) = (base_plan_version IS NULL)),
    CHECK (expires_at > created_at),
    CHECK ((status = 'PENDING') = (decided_at IS NULL))
);
CREATE UNIQUE INDEX ux_professional_plan_proposal_pending ON professional_plan_proposals(consent_id) WHERE status='PENDING';
CREATE INDEX ix_professional_plan_proposal_expiry ON professional_plan_proposals(status, expires_at);
CREATE TABLE professional_proposed_meals (
    proposal_id BIGINT NOT NULL REFERENCES professional_plan_proposals(id) ON DELETE CASCADE,
    position SMALLINT NOT NULL CHECK (position BETWEEN 1 AND 12),
    name VARCHAR(100) NOT NULL,
    suggested_time TIME,
    weekdays SMALLINT NOT NULL CHECK (weekdays BETWEEN 1 AND 127),
    PRIMARY KEY (proposal_id,position)
);
CREATE TABLE professional_proposed_portions (
    proposal_id BIGINT NOT NULL,
    position SMALLINT NOT NULL,
    standard_key VARCHAR(40) NOT NULL CHECK (standard_key IN ('proteinas','cereales_tuberculos','frutas','lacteos','aceites_grasas','verduras')),
    portions NUMERIC(3,1) NOT NULL CHECK (portions BETWEEN 0 AND 10 AND mod(portions,0.5)=0),
    PRIMARY KEY(proposal_id,position,standard_key),
    FOREIGN KEY(proposal_id,position) REFERENCES professional_proposed_meals(proposal_id,position) ON DELETE CASCADE
);
-- Una revocación/suspensión invalida definitivamente la propuesta, incluso si se
-- vuelve a verificar al profesional. No queda contenido en propuestas terminales.
CREATE FUNCTION professional_drop_closed_proposal_content() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status <> 'PENDING' THEN
        DELETE FROM professional_proposed_meals WHERE proposal_id=NEW.id;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER professional_proposal_closed AFTER UPDATE OF status ON professional_plan_proposals
    FOR EACH ROW EXECUTE FUNCTION professional_drop_closed_proposal_content();
CREATE FUNCTION professional_cancel_revoked_proposals() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.revoked_at IS NOT NULL OR NOT NEW.can_propose_plan THEN
        UPDATE professional_plan_proposals SET status='CANCELLED',
            decided_at=greatest(created_at,coalesce(NEW.revoked_at,now()))
        WHERE consent_id=NEW.id AND status='PENDING';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER professional_proposal_consent_revoked AFTER UPDATE OF revoked_at,can_propose_plan ON professional_consents
    FOR EACH ROW EXECUTE FUNCTION professional_cancel_revoked_proposals();
CREATE FUNCTION professional_cancel_suspended_proposals() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status <> 'VERIFIED' OR NEW.verified_at IS DISTINCT FROM OLD.verified_at THEN
        UPDATE professional_plan_proposals SET status='CANCELLED', decided_at=greatest(created_at,now())
        WHERE status='PENDING' AND consent_id IN (SELECT id FROM professional_consents WHERE professional_id=NEW.user_id);
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER professional_proposal_profile_suspended AFTER UPDATE OF status,verified_at ON professional_profiles
    FOR EACH ROW EXECUTE FUNCTION professional_cancel_suspended_proposals();
-- También invalida si se cambia el rol o se pierde la verificación de cualquiera
-- de los actores, para que un cambio posterior no resucite contenido pendiente.
CREATE FUNCTION professional_cancel_identity_proposals() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NOT NEW.email_verified OR NEW.role IS DISTINCT FROM OLD.role OR NEW.email IS DISTINCT FROM OLD.email THEN
        UPDATE professional_plan_proposals SET status='CANCELLED', decided_at=greatest(created_at,now())
        WHERE status='PENDING' AND consent_id IN (SELECT id FROM professional_consents
            WHERE professional_id=NEW.id OR patient_id=NEW.id);
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER professional_proposal_identity_changed AFTER UPDATE OF role,email_verified,email ON users
    FOR EACH ROW EXECUTE FUNCTION professional_cancel_identity_proposals();
CREATE FUNCTION professional_forget_proposal_base() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status <> 'PENDING' THEN
        NEW.base_plan_id := NULL;
        NEW.base_plan_version := NULL;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER professional_proposal_forget_base BEFORE UPDATE OF status ON professional_plan_proposals
    FOR EACH ROW EXECUTE FUNCTION professional_forget_proposal_base();
