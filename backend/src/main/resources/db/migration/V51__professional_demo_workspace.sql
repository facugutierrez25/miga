-- Configuración de una demostración aislada. Sin usuarios, vínculos, ni datos clínicos.
CREATE TABLE professional_demo_workspace (
    id smallint PRIMARY KEY CHECK (id = 1),
    revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
    payload jsonb CHECK (payload IS NULL OR (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 131072))
);
INSERT INTO professional_demo_workspace (id) VALUES (1);
