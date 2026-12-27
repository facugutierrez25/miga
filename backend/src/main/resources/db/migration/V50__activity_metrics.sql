-- Sólo consentimiento explícito y una marca de día por cuenta. Sin ruta, IP,
-- dispositivo, sesión, datos alimentarios ni eventos individuales.
CREATE TABLE app_activity_consents (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    opted_in_at TIMESTAMPTZ NOT NULL,
    consent_version VARCHAR(32) NOT NULL CHECK (consent_version = 'miga-activity-v1')
);
CREATE TABLE app_activity_days (
    user_id BIGINT NOT NULL REFERENCES app_activity_consents(user_id) ON DELETE CASCADE,
    activity_day DATE NOT NULL,
    PRIMARY KEY(user_id,activity_day)
);
CREATE INDEX ix_activity_day ON app_activity_days(activity_day,user_id);
CREATE INDEX ix_users_created_for_metrics ON users(created_at);
CREATE INDEX ix_beta_created_for_metrics ON professional_beta_invitations(created_at);
