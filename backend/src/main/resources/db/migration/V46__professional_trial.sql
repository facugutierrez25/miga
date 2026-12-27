-- Configuración por instancia. NULL = beta gratuita indefinida; 3 = tres meses.
-- El parámetro se lee únicamente al otorgar el primer período de cada profesional.
CREATE TABLE professional_trial_policy (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    duration_months SMALLINT CHECK (duration_months BETWEEN 1 AND 24)
);
INSERT INTO professional_trial_policy(singleton, duration_months) VALUES (TRUE, NULL);

CREATE TABLE professional_trials (
    professional_id BIGINT PRIMARY KEY REFERENCES professional_profiles(user_id) ON DELETE CASCADE,
    grant_kind VARCHAR(20) NOT NULL CHECK (grant_kind IN ('BETA_INDEFINITE', 'FIXED_TRIAL')),
    started_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ,
    CHECK ((grant_kind = 'BETA_INDEFINITE' AND ends_at IS NULL)
        OR (grant_kind = 'FIXED_TRIAL' AND ends_at IS NOT NULL AND ends_at > started_at))
);

-- Un período se registra al verificar, no al ingresar por primera vez al panel.
-- Política capturada en la transacción de alta; no extender ni reducir períodos existentes.
CREATE FUNCTION grant_professional_trial() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
    months SMALLINT;
BEGIN
    IF NEW.status <> 'VERIFIED' OR EXISTS (
        SELECT 1 FROM professional_trials WHERE professional_id = NEW.user_id
    ) THEN
        RETURN NEW;
    END IF;
    SELECT duration_months INTO STRICT months FROM professional_trial_policy
        WHERE singleton = TRUE FOR SHARE;
    INSERT INTO professional_trials(professional_id, grant_kind, started_at, ends_at)
    VALUES (NEW.user_id,
        CASE WHEN months IS NULL THEN 'BETA_INDEFINITE' ELSE 'FIXED_TRIAL' END,
        NEW.verified_at,
        CASE WHEN months IS NULL THEN NULL ELSE
            ((NEW.verified_at AT TIME ZONE 'America/Montevideo') + make_interval(months => months))
                AT TIME ZONE 'America/Montevideo'
        END)
    ON CONFLICT (professional_id) DO NOTHING;
    RETURN NEW;
END;
$$;

CREATE TRIGGER professional_profile_grant_trial
    AFTER INSERT OR UPDATE OF status ON professional_profiles
    FOR EACH ROW EXECUTE FUNCTION grant_professional_trial();

-- Si existe algún perfil antes de instalar esta etapa, conservar su fecha de
-- verificación y derecho indefinido inicial, incluso si hoy está suspendido.
INSERT INTO professional_trials(professional_id, grant_kind, started_at, ends_at)
SELECT user_id, 'BETA_INDEFINITE', verified_at, NULL
FROM professional_profiles WHERE verified_at IS NOT NULL
ON CONFLICT (professional_id) DO NOTHING;
